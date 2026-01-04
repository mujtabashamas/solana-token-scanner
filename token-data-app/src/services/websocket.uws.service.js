/**
 * uWebSockets.js-based WebSocket Service for Token Data App
 * High-performance WebSocket server using uWS instead of 'ws' library
 */

const CONFIG = require("../config");
const tokenStreamManager = require("./token-stream-manager.service");
const tokenScannerEvents = require("./event-emitter.service");
const { Client } = require("@solana-tracker/data-api");
const { AppDataSource } = require("./postgres.service");
const Token = require("../entities/token.entity");
const TokenWatchlist = require("../entities/tokenWatchlist.entity");
const tokenService = require("./token.service");
const tokenScanner = require("./token-scanner.service");
const { getWalletListsForScan } = require("./wallet-lists.service");
const TokenScannerWebSocketUpdater = require("./websocket-token-updater.service");
const periodicTokenDataService = require("./periodic-token-data.service");
const { getAggregatedHolders } = require("./holders.service");
const watchlistManager = require("./watchlist-manager.service");
const { formatNumber } = require("../utils/formatters");

// Initialize Solana Tracker client
const client = new Client({
  apiKey: CONFIG.SOL_TRACKER_API_KEY,
});

let wsTokenUpdater;
const clients = new Map(); // clientId -> { ws, subscriptions: Set }
const watchlistSubscribers = new Map(); // userId -> Set of clientIds

/**
 * Safely send a message to a WebSocket client
 * Checks if client exists and handles closed connection errors
 * @param {Object} client - Client object with ws property
 * @param {string} message - JSON string message to send
 * @param {boolean} isBinary - Whether message is binary
 * @param {boolean} compress - Whether to compress
 * @returns {boolean} - True if sent successfully, false otherwise
 */
const safeSend = (client, message, isBinary = false, compress = false) => {
  if (!client || !client.ws) {
    return false;
  }

  try {
    // In uWS, we can't check readyState, so we just try to send
    // If the socket is closed, it will throw an error which we catch
    client.ws.send(message, isBinary, compress);
    return true;
  } catch (error) {
    // Connection is closed or invalid
    // uWS throws "Invalid access of closed uWS.WebSocket/SSLWebSocket" when closed
    if (
      error.message &&
      (error.message.includes("closed") ||
        error.message.includes("Invalid access"))
    ) {
      // Silently ignore - connection already closed, will be cleaned up by close handler
      return false;
    }
    // Re-throw unexpected errors
    throw error;
  }
};

/**
 * Initialize uWebSockets.js WebSocket server for token data streaming
 * @param {uWS.App} app - uWebSockets.js app instance
 */
const initializeWebSocket = async (app) => {
  try {
    app.ws("/ws", {
      compression: 1,
      maxPayloadLength: 16 * 1024 * 1024, // 16MB
      idleTimeout: 120,

      upgrade: (res, req, context) => {
        const secWebSocketKey = req.getHeader("sec-websocket-key");
        const secWebSocketProtocol = req.getHeader("sec-websocket-protocol");
        const secWebSocketExtensions = req.getHeader(
          "sec-websocket-extensions"
        );

        const clientId = generateClientId();

        res.upgrade(
          {
            clientId,
            subscriptions: new Set(),
            messageCount: 0,
            messageWindow: Date.now(),
            rateLimited: false,
          },
          secWebSocketKey,
          secWebSocketProtocol,
          secWebSocketExtensions,
          context
        );
      },

      open: (ws) => {
        // Store client
        clients.set(ws.clientId, {
          ws,
          subscriptions: ws.subscriptions,
          messageCount: ws.messageCount,
          messageWindow: ws.messageWindow,
          rateLimited: ws.rateLimited,
          lastPing: Date.now(), // Track last ping time
        });

        console.log(
          `[TOKEN-SCANNER-WS] New WebSocket Client Connected: ${ws.clientId}`
        );

        // Send connection confirmation
        ws.send(
          JSON.stringify({
            type: "connection",
            message: "Connected to Token Scanner WebSocket server",
            service: "token-scanner",
            clientId: ws.clientId,
          }),
          false,
          false
        );
      },

      message: async (ws, message, isBinary) => {
        await handleClientMessage(ws.clientId, message);
      },

      close: (ws, code, message) => {
        handleClientDisconnect(ws.clientId);
      },

      drain: (ws) => {
        // Handle backpressure
      },
    });

    console.log("[TOKEN-SCANNER-WS] uWS WebSocket Server Initialized at /ws");

    // Initialize advanced WebSocket token updater
    wsTokenUpdater = new TokenScannerWebSocketUpdater();
    await wsTokenUpdater.initialize();
    console.log("[TOKEN-SCANNER-WS] Advanced token updater initialized");

    // Start periodic token data service
    periodicTokenDataService.start();
    console.log("[TOKEN-SCANNER-WS] Periodic token data service started");

    // Set up event listeners
    setupEventListeners();

    // Set up periodic cleanup
    setupPeriodicCleanup();

    // Start ping timeout checker (check every 30 seconds)
    setInterval(() => {
      checkInactiveConnections();
    }, 30000);

    console.log(
      "[TOKEN-SCANNER-WS] WebSocket Server Ready - Listening for connections"
    );
  } catch (error) {
    console.error("[TOKEN-SCANNER-WS] WebSocket Initialization Error:", error);
    throw error;
  }
};

/**
 * Handle client message
 * @param {string} clientId - Client identifier
 * @param {ArrayBuffer} message - Raw message
 */
const handleClientMessage = async (clientId, message) => {
  const client = clients.get(clientId);
  if (!client) return;

  try {
    // Rate limiting check
    const now = Date.now();
    if (now - client.messageWindow > 60000) {
      client.messageCount = 0;
      client.messageWindow = now;
      client.rateLimited = false;
    }

    client.messageCount++;
    if (client.messageCount > 50) {
      if (!client.rateLimited) {
        client.rateLimited = true;
        client.ws.send(
          JSON.stringify({
            type: "error",
            message: "Rate limit exceeded. Max 50 messages per minute.",
          }),
          false,
          false
        );
      }
      return;
    }

    // Convert ArrayBuffer to string
    const messageStr = Buffer.from(message).toString("utf8");

    // Validate message size
    if (messageStr.length > 2048) {
      client.ws.send(
        JSON.stringify({ type: "error", message: "Message too large" }),
        false,
        false
      );
      return;
    }

    // Parse JSON
    let parsedMessage;
    try {
      parsedMessage = JSON.parse(messageStr);
    } catch (parseError) {
      client.ws.send(
        JSON.stringify({ type: "error", message: "Invalid JSON format" }),
        false,
        false
      );
      return;
    }

    const { type, action, tokenAddress, userId } = parsedMessage;

    // Validate required fields
    if (!type || typeof type !== "string") {
      client.ws.send(
        JSON.stringify({
          type: "error",
          message: "Missing or invalid type field",
        }),
        false,
        false
      );
      return;
    }

    console.log(
      `[TOKEN-SCANNER-WS] Client ${clientId} message: ${type}${action ? `:${action}` : ""
      } ${tokenAddress ? `for ${tokenAddress.slice(0, 8)}...` : ""}`
    );

    // Handle different message types
    if (type === "subscribe") {
      await handleSubscribeMessage(clientId, parsedMessage);
    } else if (type === "unsubscribe") {
      await handleUnsubscribeMessage(clientId, parsedMessage);
    } else if (type === "request") {
      await handleRequestMessage(clientId, parsedMessage);
    } else if (type === "requestUpdate") {
      await handleRequestUpdateMessage(clientId, parsedMessage);
    } else if (type === "keepalive") {
      await handleKeepAliveMessage(clientId, parsedMessage);
    } else if (type === "ping") {
      // Update last ping time
      if (client) {
        client.lastPing = Date.now();
      }
      client.ws.send(
        JSON.stringify({ type: "pong", timestamp: Date.now() }),
        false,
        false
      );
    } else if (type === "getWatchlist") {
      await handleGetWatchlist(clientId, parsedMessage);
    } else if (type === "watchlist:subscribe") {
      await handleWatchlistSubscribe(clientId, parsedMessage);
    } else if (type === "watchlist:unsubscribe") {
      await handleWatchlistUnsubscribe(clientId, parsedMessage);
    } else {
      client.ws.send(
        JSON.stringify({
          type: "error",
          message: `Unknown message type: ${type}`,
        }),
        false,
        false
      );
    }
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error processing message for client ${clientId}:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Failed to process request",
      }),
      false,
      false
    );
  }
};

/**
 * Handle subscribe message
 * @param {string} clientId - Client identifier
 * @param {Object} message - Parsed message
 */
const handleSubscribeMessage = async (clientId, message) => {
  const { tokenAddress } = message;
  const client = clients.get(clientId);

  if (!tokenAddress || !client) {
    client?.ws.send(
      JSON.stringify({
        type: "error",
        message: "Missing tokenAddress for subscription",
      }),
      false,
      false
    );
    return;
  }

  // Validate token address format
  if (!isValidSolanaAddress(tokenAddress)) {
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Invalid token address format",
      }),
      false,
      false
    );
    return;
  }

  try {
    // Subscribe client to token updates
    const success = tokenStreamManager.subscribeClientToToken(
      clientId,
      client.ws,
      tokenAddress
    );

    if (success) {
      client.subscriptions.add(tokenAddress);

      // Check if token is already being scanned and send status
      const isScanActive = tokenScanner.isScanActive(tokenAddress);
      const scanResults = await tokenScanner.getScanResults(tokenAddress);

      // Send scan status to client
      if (isScanActive) {
        safeSend(
          client,
          JSON.stringify({
            type: "scanStatus",
            tokenAddress,
            status: "scanning",
            message: "Token scan in progress",
          }),
          false,
          false
        );
      } else if (scanResults) {
        safeSend(
          client,
          JSON.stringify({
            type: "scanStatus",
            tokenAddress,
            status: scanResults.status,
            scanData: scanResults,
            message: `Token scan status: ${scanResults.status}`,
          }),
          false,
          false
        );
      }

      // Check if this is the first client subscribing to this token
      const tokenClients = tokenStreamManager.getTokenClients(tokenAddress);
      const isFirstClient = tokenClients.size === 1;

      // Start scanning if this is the first client and scan is not already active
      if (isFirstClient && !isScanActive) {
        console.log(
          `[TOKEN-SCANNER-WS] 🚀 First client subscribed to ${tokenAddress.slice(0, 8)}..., starting scan`
        );

        // Fetch KOL and tracked wallet lists, then start scan
        getWalletListsForScan()
          .then(({ kolList, trackedList }) => {
            console.log(
              `[TOKEN-SCANNER-WS] Starting scan with ${kolList.length} KOL wallets, ${trackedList.length} tracked wallets`
            );
            // Force rescan to ensure we get real-time module progress events
            return tokenScanner.scanToken(tokenAddress, { skipIfActive: true, forceRescan: true, kolList, trackedList });
          })
          .then((result) => {
            console.log(
              `[TOKEN-SCANNER-WS] ✅ Scan completed for ${tokenAddress.slice(0, 8)}...`,
              { status: result.status }
            );
            // Note: Individual module events are already broadcast via event emitter
            // This just broadcasts the final status
            if (result.status === 'success' || result.status === 'completed') {
              broadcastScanStatus(tokenAddress, {
                status: 'completed',
                scanResults: result.scanResults,
                message: result.message,
              });
            }
          })
          .catch((error) => {
            console.error(
              `[TOKEN-SCANNER-WS] ❌ Scan failed for ${tokenAddress.slice(0, 8)}...`,
              error
            );
            broadcastScanStatus(tokenAddress, {
              status: "failed",
              error: error.message,
              message: "Scan failed",
            });
          });
      } else {
        console.log(
          `[TOKEN-SCANNER-WS] ℹ️  Scan not triggered for ${tokenAddress.slice(0, 8)}...`,
          { isFirstClient, isScanActive, scanResults: !!scanResults }
        );
      }

      // Send structured initial data separately
      await sendStructuredInitialData(clientId, tokenAddress);

      // Confirm subscription (check if client still exists)
      const currentClient = clients.get(clientId);
      if (currentClient) {
        safeSend(
          currentClient,
          JSON.stringify({
            type: "subscribed",
            tokenAddress,
            message: `Subscribed to token ${tokenAddress.slice(0, 8)}...`,
          }),
          false,
          false
        );
      }

      // Subscribe to advanced real-time updates for this token
      if (wsTokenUpdater) {
        await wsTokenUpdater.subscribeToToken(tokenAddress);
      } else {
        // Fallback to basic subscription
        await startTokenWebSocketSubscription(tokenAddress);
      }
    } else {
      client.ws.send(
        JSON.stringify({
          type: "error",
          message: "Failed to subscribe to token",
        }),
        false,
        false
      );
    }
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error subscribing client ${clientId} to token ${tokenAddress}:`,
      error
    );
    const currentClient = clients.get(clientId);
    if (currentClient) {
      safeSend(
        currentClient,
        JSON.stringify({
          type: "error",
          message: "Subscription failed",
        }),
        false,
        false
      );
    }
  }
};

/**
 * Handle unsubscribe message
 * @param {string} clientId - Client identifier
 * @param {Object} message - Parsed message
 */
const handleUnsubscribeMessage = async (clientId, message) => {
  const { tokenAddress } = message;
  const client = clients.get(clientId);

  if (!tokenAddress || !client) {
    client?.ws.send(
      JSON.stringify({
        type: "error",
        message: "Missing tokenAddress for unsubscription",
      }),
      false,
      false
    );
    return;
  }

  try {
    const success = tokenStreamManager.unsubscribeClientFromToken(
      clientId,
      tokenAddress
    );

    if (success) {
      client.subscriptions.delete(tokenAddress);

      client.ws.send(
        JSON.stringify({
          type: "unsubscribed",
          tokenAddress,
          message: `Unsubscribed from token ${tokenAddress.slice(0, 8)}...`,
        }),
        false,
        false
      );

      // Check if any clients are still subscribed to this token
      const tokenClients = tokenStreamManager.getTokenClients(tokenAddress);
      if (tokenClients.size === 0 && wsTokenUpdater) {
        await wsTokenUpdater.unsubscribeFromToken(tokenAddress);
      }
    } else {
      client.ws.send(
        JSON.stringify({
          type: "error",
          message: "Failed to unsubscribe from token",
        }),
        false,
        false
      );
    }
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error unsubscribing client ${clientId} from token ${tokenAddress}:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Unsubscription failed",
      }),
      false,
      false
    );
  }
};

/**
 * Handle watchlist subscribe
 */
const handleWatchlistSubscribe = async (clientId, message) => {
  const { userId } = message;
  const client = clients.get(clientId);

  if (!userId || !client) {
    client?.ws.send(
      JSON.stringify({
        type: "error",
        message: "Missing userId for watchlist subscription",
      }),
      false,
      false
    );
    return;
  }

  try {
    if (!watchlistSubscribers.has(userId)) {
      watchlistSubscribers.set(userId, new Set());
    }
    watchlistSubscribers.get(userId).add(clientId);

    // Send initial watchlist data
    const watchlist = await watchlistManager.getUserWatchlist(userId);

    client.ws.send(
      JSON.stringify({
        type: "watchlist:initial",
        data: watchlist,
        timestamp: Date.now(),
      }),
      false,
      false
    );

    console.log(
      `[TOKEN-SCANNER-WS] Client ${clientId} subscribed to watchlist for user ${userId}`
    );
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error subscribing to watchlist for user ${userId}:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Failed to subscribe to watchlist",
      }),
      false,
      false
    );
  }
};

/**
 * Handle watchlist unsubscribe
 */
const handleWatchlistUnsubscribe = (clientId, message) => {
  const { userId } = message;
  const client = clients.get(clientId);

  if (userId && watchlistSubscribers.has(userId)) {
    watchlistSubscribers.get(userId).delete(clientId);
    if (watchlistSubscribers.get(userId).size === 0) {
      watchlistSubscribers.delete(userId);
    }
  }
};

/**
 * Handle request message (for immediate data fetch)
 * @param {string} clientId - Client identifier
 * @param {Object} message - Parsed message
 */
const handleRequestMessage = async (clientId, message) => {
  const { action, tokenAddress } = message;
  const client = clients.get(clientId);

  if (!client) return;

  try {
    switch (action) {
      case "tokenData":
        if (!tokenAddress) {
          client.ws.send(
            JSON.stringify({
              type: "error",
              message: "Missing tokenAddress for data request",
            }),
            false,
            false
          );
          return;
        }

        await sendStructuredInitialData(clientId, tokenAddress);
        break;

      case "stats":
        const stats = getWebSocketStats();
        client.ws.send(
          JSON.stringify({
            type: "stats",
            data: stats,
            timestamp: Date.now(),
          }),
          false,
          false
        );
        break;

      default:
        client.ws.send(
          JSON.stringify({
            type: "error",
            message: `Unknown request action: ${action}`,
          }),
          false,
          false
        );
        break;
    }
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error handling request from ${clientId}:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Request failed",
      }),
      false,
      false
    );
  }
};

/**
 * Handle request update message (for manual comprehensive data updates)
 * @param {string} clientId - Client identifier
 * @param {Object} message - Parsed message
 */
const handleRequestUpdateMessage = async (clientId, message) => {
  const { tokenAddress } = message;
  const client = clients.get(clientId);

  if (!tokenAddress || !client) {
    client?.ws.send(
      JSON.stringify({
        type: "error",
        message: "Missing tokenAddress for update request",
      }),
      false,
      false
    );
    return;
  }

  // Validate token address format
  if (!isValidSolanaAddress(tokenAddress)) {
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Invalid token address format",
      }),
      false,
      false
    );
    return;
  }

  try {
    // Trigger manual update through periodic service
    await periodicTokenDataService.triggerUpdate(tokenAddress);

    // Send confirmation
    client.ws.send(
      JSON.stringify({
        type: "updateRequested",
        tokenAddress,
        message: `Manual update triggered for token ${tokenAddress.slice(
          0,
          8
        )}...`,
        timestamp: Date.now(),
      }),
      false,
      false
    );
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error handling update request from ${clientId}:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Update request failed",
      }),
      false,
      false
    );
  }
};

/**
 * Handle keepalive message
 * @param {string} clientId - Client identifier
 * @param {Object} message - Parsed message
 */
const handleKeepAliveMessage = async (clientId, message) => {
  const { tokenAddress } = message;
  const client = clients.get(clientId);

  if (!tokenAddress || !client) {
    client?.ws.send(
      JSON.stringify({
        type: "error",
        message: "Missing tokenAddress for keepalive",
      }),
      false,
      false
    );
    return;
  }

  // Validate token address format
  if (!isValidSolanaAddress(tokenAddress)) {
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Invalid token address format",
      }),
      false,
      false
    );
    return;
  }

  try {
    // Update token's last activity time
    const tokenInfo = tokenStreamManager.activeTokens?.get(tokenAddress);
    if (tokenInfo) {
      tokenInfo.lastUpdate = Date.now();
    } else {
      // If token is not in stream, add it (client might have reconnected)
      tokenStreamManager.addToken(tokenAddress);
      tokenStreamManager.subscribeClientToToken(
        clientId,
        client.ws,
        tokenAddress
      );
    }

    // Send keepalive acknowledgment
    client.ws.send(
      JSON.stringify({
        type: "keepalive_ack",
        tokenAddress,
        timestamp: Date.now(),
        message: `Keepalive received for token ${tokenAddress.slice(0, 8)}...`,
      }),
      false,
      false
    );
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error handling keepalive from ${clientId}:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Keepalive failed",
      }),
      false,
      false
    );
  }
};

/**
 * Handle get watchlist request - fetch user's watchlist via WebSocket
 * @param {string} clientId - Client identifier
 * @param {Object} message - Parsed message with { userId }
 */
const handleGetWatchlist = async (clientId, message) => {
  const client = clients.get(clientId);
  const { userId } = message;

  if (!client) return;

  const startTime = Date.now();
  console.log(
    `[WATCHLIST] 📋 Getting watchlist for user ${userId?.slice(0, 8)}...`
  );

  if (!userId) {
    console.log(`[WATCHLIST] ❌ Missing userId in request`);
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Missing userId for watchlist",
      }),
      false,
      false
    );
    return;
  }

  try {
    // Fetch watchlist from database
    const TokenWatchlist = require("../entities/tokenWatchlist.entity");
    const watchlistRepo = AppDataSource.getRepository(TokenWatchlist);

    const watchlist = await watchlistRepo.findOne({ where: { userId } });
    const watchlistTokens = watchlist?.tokens || [];

    if (watchlistTokens.length === 0) {
      console.log(
        `[WATCHLIST] ❌ No tokens found in watchlist for user ${userId.slice(
          0,
          8
        )}`
      );
      client.ws.send(
        JSON.stringify({
          type: "watchlist",
          data: [],
          timestamp: Date.now(),
        }),
        false,
        false
      );
      return;
    }

    console.log(
      `[WATCHLIST] 📊 Found ${watchlistTokens.length
      } tokens in watchlist for user ${userId.slice(0, 8)}`
    );

    // Get enriched watchlist data - fetch from DB if not in memory
    const Token = require("../entities/token.entity");
    const tokenRepo = AppDataSource.getRepository(Token);

    console.log(
      `[WATCHLIST] 🔍 Fetching data for ${watchlistTokens.length} tokens...`
    );
    const fetchStartTime = Date.now();
    const dataSourceStats = { memory: 0, database: 0, service: 0, fallback: 0 };

    const watchlistData = await Promise.all(
      watchlistTokens.map(async (tokenAddress) => {
        // Try to get from memory first (fastest - includes real-time data and percentages)
        const tokenMetadata =
          tokenStreamManager.activeTokens?.get(tokenAddress);

        // If in memory, use the real-time data (most accurate)
        if (tokenMetadata && tokenMetadata.initialData) {
          dataSourceStats.memory++;
          const tokenInfo = tokenMetadata.initialData.tokenInfo;
          const poolData = tokenMetadata.initialData.poolData;
          const statsData = tokenMetadata.initialData.statsData;
          const holdersData = tokenMetadata.initialData.holdersData;

          // Get createdAt for frontend to calculate age
          const createdAt = tokenInfo?.createdAt || poolData?.createdAt || null;

          return {
            tokenAddress,
            token: {
              name: tokenInfo?.name || null,
              symbol: tokenInfo?.symbol || null,
              image: tokenInfo?.image || null,
              mint: tokenAddress,
            },
            price: poolData?.price || tokenInfo?.price || 0,
            marketCap: poolData?.marketCap || tokenInfo?.marketCap || 0,
            priceInUsd: poolData?.priceInUsd || tokenInfo?.priceInUsd || 0,
            liquidity: poolData?.liquidity || tokenInfo?.liquidity || 0,
            volume: poolData?.volume || tokenInfo?.volume || 0,
            // Percentage changes with ALL timeframes (from initial data)
            priceChange: {
              percentages: normalizePercentages(
                poolData?.percentages || tokenInfo?.percentages
              ),
              values: buildAllTimeframeValues(
                poolData?.price || tokenInfo?.price || 0
              ),
            },
            volumeChange: {
              percentages: normalizePercentages(
                poolData?.percentages || tokenInfo?.percentages
              ),
              values: buildAllTimeframeValues(
                poolData?.volume || tokenInfo?.volume || 0
              ),
            },
            marketCapChange:
              poolData?.marketCapChange || tokenInfo?.marketCapChange || 0,
            liquidityChange:
              poolData?.liquidityChange || tokenInfo?.liquidityChange || 0,
            createdAt: createdAt,
            holders: tokenInfo?.holdersCount || holdersData?.length || 0,
          };
        }

        // If not in memory, try database
        const tokenFromDB = await tokenRepo.findOne({
          where: { tokenAddress },
        });

        if (tokenFromDB && tokenFromDB.token) {
          dataSourceStats.database++;
          const normalizedPercentages = normalizePercentages(
            tokenFromDB.percentages
          );

          // Get createdAt for frontend to calculate age
          const createdAt = tokenFromDB.createdAt || null;

          return {
            tokenAddress,
            token: {
              name: tokenFromDB.token.name || null,
              symbol: tokenFromDB.token.symbol || null,
              image: tokenFromDB.token.image || null,
              mint: tokenAddress,
            },
            price: tokenFromDB.price || 0,
            marketCap: tokenFromDB.marketCap || 0,
            priceInUsd: tokenFromDB.priceInUsd || 0,
            liquidity: tokenFromDB.liquidity || 0,
            volume: tokenFromDB.volume || 0,
            // Percentage changes with ALL timeframes (from DB)
            priceChange: {
              percentages: normalizedPercentages,
              values: buildAllTimeframeValues(tokenFromDB.price || 0),
            },
            volumeChange: {
              percentages: normalizedPercentages,
              values: buildAllTimeframeValues(tokenFromDB.volume || 0),
            },
            marketCapChange: tokenFromDB.marketCapChange || 0,
            liquidityChange: tokenFromDB.liquidityChange || 0,
            createdAt: createdAt,
            holders: 0, // Default to 0, will be updated when holders data arrives
          };
        }

        // If not in DB either, fetch from token service
        console.log(
          `[WATCHLIST] 🔍 Token ${tokenAddress.slice(
            0,
            8
          )}... not in memory or DB, fetching from service...`
        );
        try {
          const tokenDataResult = await tokenService.fetchTokenData(
            tokenAddress
          );
          const tokenData = tokenDataResult?.data;

          if (tokenData && tokenData.token) {
            dataSourceStats.service++;
            const normalizedPercentages = normalizePercentages(
              tokenData.priceChange || tokenData.percentages
            );

            return {
              tokenAddress,
              token: {
                name: tokenData.token?.name || null,
                symbol: tokenData.token?.symbol || null,
                image: tokenData.token?.image || null,
                mint: tokenAddress,
              },
              price: tokenData.price?.value || tokenData.price || 0,
              marketCap: tokenData.marketCap?.value || tokenData.marketCap || 0,
              priceInUsd:
                tokenData.priceInUsd?.value || tokenData.priceInUsd || 0,
              liquidity: tokenData.liquidity?.value || tokenData.liquidity || 0,
              volume: tokenData.volume?.value || tokenData.volume || 0,
              // Percentage changes with ALL timeframes (from service)
              priceChange: {
                percentages: normalizedPercentages,
                values: buildAllTimeframeValues(
                  tokenData.price?.value || tokenData.price || 0
                ),
              },
              volumeChange: {
                percentages: normalizedPercentages,
                values: buildAllTimeframeValues(
                  tokenData.volume?.value || tokenData.volume || 0
                ),
              },
              marketCapChange: tokenData.marketCapChange || 0,
              liquidityChange: tokenData.liquidityChange || 0,
              createdAt: tokenData.createdAt || null,
              holders: tokenData.holders?.total || 0,
            };
          }
        } catch (error) {
          console.error(
            `[WATCHLIST] ❌ Error fetching token ${tokenAddress}:`,
            error
          );
        }

        // Fallback: return minimal data with zero percentages
        dataSourceStats.fallback++;
        const zeroPercentages = buildAllTimeframeValues(0);

        return {
          tokenAddress,
          token: {
            name: null,
            symbol: null,
            image: null,
            mint: tokenAddress,
          },
          price: 0,
          marketCap: 0,
          priceInUsd: 0,
          liquidity: 0,
          volume: 0,
          // Percentage changes with ALL timeframes (fallback zeros)
          priceChange: {
            percentages: zeroPercentages,
            values: buildAllTimeframeValues(0),
          },
          volumeChange: {
            percentages: zeroPercentages,
            values: buildAllTimeframeValues(0),
          },
          marketCapChange: 0,
          liquidityChange: 0,
          createdAt: null,
          holders: 0,
        };
      })
    );

    const fetchTime = Date.now() - fetchStartTime;
    console.log(
      `[WATCHLIST] ⚡ Data fetched in ${fetchTime}ms - Sources: Memory:${dataSourceStats.memory} DB:${dataSourceStats.database} Service:${dataSourceStats.service} Fallback:${dataSourceStats.fallback}`
    );

    // Register client for watchlist price updates
    if (!watchlistSubscribers.has(userId)) {
      watchlistSubscribers.set(userId, new Set());
      console.log(
        `[WATCHLIST] 📝 Created new subscriber set for user ${userId.slice(
          0,
          8
        )}...`
      );
    }
    watchlistSubscribers.get(userId).add(clientId);
    console.log(
      `[WATCHLIST] ✅ Registered client ${clientId} for user ${userId.slice(
        0,
        8
      )}... watchlist updates`
    );
    console.log(
      `[WATCHLIST] 📊 User ${userId.slice(0, 8)}... now has ${watchlistSubscribers.get(userId).size
      } subscribed client(s)`
    );

    // Ensure watchlist manager is subscribed to this user's tokens for price updates
    if (watchlistTokens.length > 0) {
      console.log(
        `[WATCHLIST] 🔔 Subscribing watchlist manager to ${watchlistTokens.length
        } tokens for user ${userId.slice(0, 8)}...`
      );
      const watchlistManagerStartTime = Date.now();
      // This will subscribe to any new tokens that aren't already being tracked
      await watchlistManager.updateUserWatchlist(userId, watchlistTokens);
      console.log(
        `[WATCHLIST] ✅ Watchlist manager subscribed in ${Date.now() - watchlistManagerStartTime
        }ms`
      );

      // Subscribe each token to Solana Tracker WebSocket for real-time updates
      console.log(
        `[WATCHLIST] 🌐 Subscribing ${watchlistTokens.length} tokens to Solana Tracker WebSocket...`
      );
      const wsSubscribeStartTime = Date.now();
      let subscribeCount = 0;
      for (const tokenAddress of watchlistTokens) {
        if (wsTokenUpdater) {
          await wsTokenUpdater.subscribeToToken(tokenAddress);
          subscribeCount++;
        } else {
          // Fallback to basic subscription
          await startTokenWebSocketSubscription(tokenAddress);
          subscribeCount++;
        }
      }
      console.log(
        `[WATCHLIST] ✅ Subscribed ${subscribeCount}/${watchlistTokens.length
        } tokens to real-time updates in ${Date.now() - wsSubscribeStartTime}ms`
      );
    }

    // Send response
    client.ws.send(
      JSON.stringify({
        type: "watchlist",
        data: watchlistData,
        timestamp: Date.now(),
        message: "Watchlist retrieved successfully",
      }),
      false,
      false
    );

    // Initialize lastWatchlistData in watchlist manager cache for each token
    const tokenDataCache = watchlistManager.getTokenDataCache();
    for (const tokenData of watchlistData) {
      const tokenAddress = tokenData.tokenAddress;
      const cached = tokenDataCache.get(tokenAddress) || {};
      if (!cached.lastWatchlistData) {
        tokenDataCache.set(tokenAddress, {
          ...cached,
          lastWatchlistData: tokenData, // Store initial watchlist data
        });
        console.log(
          `[WATCHLIST] 📝 Initialized cache for token ${tokenAddress.slice(
            0,
            8
          )}...`
        );
      }
    }

    const totalTime = Date.now() - startTime;
    console.log(
      `[WATCHLIST] ✅ Sent watchlist for user ${userId.slice(0, 8)}... (${watchlistData.length
      } tokens) to client ${clientId} - Total time: ${totalTime}ms`
    );
  } catch (error) {
    console.error(
      `[WATCHLIST] ❌ Error getting watchlist for user ${userId?.slice(
        0,
        8
      )}...:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Failed to get watchlist",
        error: error.message,
      }),
      false,
      false
    );
  }
};

/**
 * Handle client disconnect
 * @param {string} clientId - Client identifier
 */
const handleClientDisconnect = (clientId) => {
  console.log(`[TOKEN-SCANNER-WS] Client ${clientId} disconnected`);

  // Remove from stream manager
  tokenStreamManager.removeClient(clientId);

  // Remove from watchlist subscribers and cleanup tokens if needed
  for (const [userId, clientSet] of watchlistSubscribers.entries()) {
    if (clientSet.has(clientId)) {
      clientSet.delete(clientId);
      if (clientSet.size === 0) {
        watchlistSubscribers.delete(userId);
        // All clients for this user disconnected - cleanup watchlist tokens
        const watchlistManager = require("./watchlist-manager.service");
        watchlistManager.handleUserDisconnect(userId).catch((error) => {
          console.error(
            `[TOKEN-SCANNER-WS] Error cleaning up watchlist for user ${userId}:`,
            error
          );
        });
      }
    }
  }

  // Remove from clients map
  clients.delete(clientId);
};

/**
 * Check for inactive connections and disconnect them
 * Disconnects clients that haven't pinged in 60 seconds
 */
const checkInactiveConnections = () => {
  const now = Date.now();
  const PING_TIMEOUT_MS = 60000; // 60 seconds
  const inactiveClients = [];

  for (const [clientId, client] of clients.entries()) {
    if (!client.ws) {
      inactiveClients.push(clientId);
      continue;
    }

    // Check if WebSocket is still open (uWS specific check)
    try {
      if (client.ws.getRemoteAddressAsText() === undefined) {
        inactiveClients.push(clientId);
        continue;
      }
    } catch (error) {
      // Connection is closed
      inactiveClients.push(clientId);
      continue;
    }

    const timeSinceLastPing = now - (client.lastPing || 0);
    if (timeSinceLastPing > PING_TIMEOUT_MS) {
      console.log(
        `[TOKEN-SCANNER-WS] Disconnecting inactive client ${clientId} (no ping for ${Math.round(
          timeSinceLastPing / 1000
        )}s)`
      );
      inactiveClients.push(clientId);
    }
  }

  // Disconnect inactive clients
  for (const clientId of inactiveClients) {
    const client = clients.get(clientId);
    if (client && client.ws) {
      try {
        client.ws.end(1000, Buffer.from("Inactive connection timeout"));
      } catch (error) {
        // Connection might already be closed
      }
    }
    handleClientDisconnect(clientId);
  }

  if (inactiveClients.length > 0) {
    console.log(
      `[TOKEN-SCANNER-WS] Disconnected ${inactiveClients.length} inactive client(s)`
    );
  }
};

/**
 * Send structured initial data with caching (matching original implementation)
 * @param {string} clientId - Client identifier
 * @param {string} tokenAddress - Token address
 */
const sendStructuredInitialData = async (clientId, tokenAddress) => {
  const client = clients.get(clientId);
  if (!client || !client.ws) {
    console.log(
      `[TOKEN-SCANNER-WS] Client ${clientId} not found or disconnected, skipping initial data send`
    );
    return;
  }

  try {
    // Check if we have cached data in token-stream-manager
    const tokenMetadata = tokenStreamManager.activeTokens?.get(tokenAddress);
    let structuredDataResult;

    // Check if token is already in memory (either cached or being updated)
    if (
      tokenMetadata &&
      tokenMetadata.initialData &&
      tokenMetadata.initialData.tokenInfo
    ) {
      // Token is in memory - use the data (it's being updated in real-time)
      console.log(
        `[TOKEN-SCANNER-WS] ⚡ Using in-memory data for token ${tokenAddress.slice(
          0,
          8
        )}... (live updated, instant)`
      );

      // Merge initial data with latest real-time updates
      const liveData = { ...tokenMetadata.initialData };

      // Log transaction count for debugging
      const txCount = Array.isArray(liveData.transactionsData)
        ? liveData.transactionsData.length
        : liveData.transactionsData?.transactions?.length || 0;
      console.log(
        `[TOKEN-SCANNER-WS] 📊 Cached data has ${txCount} transactions stored`
      );

      // If we have real-time updates, merge them in
      if (tokenMetadata.lastUpdateData) {
        console.log(
          `[TOKEN-SCANNER-WS] 📊 Merged with ${tokenMetadata.updateCount || 0
          } real-time updates`
        );
      }

      structuredDataResult = {
        statusCode: 200,
        data: liveData,
        message: "success",
        error: false,
      };
    } else {
      // Fetch fresh data and cache it (first time)
      const startTime = Date.now();
      structuredDataResult = await fetchTokenDataDirect(tokenAddress);
      const fetchTime = Date.now() - startTime;

      // Cache the initial data in token-stream-manager
      if (structuredDataResult.statusCode === 200 && tokenMetadata) {
        tokenMetadata.initialData = structuredDataResult.data;
        tokenMetadata.updateCount = 0;
      }
    }

    if (structuredDataResult.statusCode !== 200) {
      throw new Error(structuredDataResult.message);
    }

    const {
      tokenInfo,
      transactionsData,
      statsData,
      topTradersData,
      holdersData,
      holdersChartData,
    } = structuredDataResult.data;

    // 0. Send complete initial data in one message (init-token)
    if (
      !safeSend(
        client,
        JSON.stringify({
          type: "init-token",
          tokenAddress,
          data: {
            tokenInfo,
            transactionsData,
            statsData,
            topTradersData,
            holdersData,
            holdersChartData,
          },
          timestamp: Date.now(),
        }),
        false,
        false
      )
    ) {
      return; // Client disconnected, stop sending
    }

    // 1. Send initial token info immediately
    if (tokenInfo) {
      if (
        !safeSend(
          client,
          JSON.stringify({
            type: "initialTokenInfo",
            tokenAddress,
            data: tokenInfo,
            timestamp: Date.now(),
          }),
          false,
          false
        )
      ) {
        return; // Client disconnected
      }
    }

    // 2-6. Send other data types with delays (matching original)
    setTimeout(() => {
      const currentClient = clients.get(clientId);
      if (transactionsData && currentClient) {
        safeSend(
          currentClient,
          JSON.stringify({
            type: "initialTransactionsData",
            tokenAddress,
            data: transactionsData,
            timestamp: Date.now(),
          }),
          false,
          false
        );
      }
    }, 200);

    setTimeout(() => {
      const currentClient = clients.get(clientId);
      if (statsData && currentClient) {
        safeSend(
          currentClient,
          JSON.stringify({
            type: "initialStatsData",
            tokenAddress,
            data: statsData,
            timestamp: Date.now(),
          }),
          false,
          false
        );
      }
    }, 300);

    setTimeout(() => {
      const currentClient = clients.get(clientId);
      if (topTradersData && currentClient) {
        safeSend(
          currentClient,
          JSON.stringify({
            type: "initialTopTradersData",
            tokenAddress,
            data: topTradersData,
            timestamp: Date.now(),
          }),
          false,
          false
        );
      }
    }, 400);

    setTimeout(() => {
      const currentClient = clients.get(clientId);
      if (holdersData && currentClient) {
        safeSend(
          currentClient,
          JSON.stringify({
            type: "initialHoldersData",
            tokenAddress,
            data: holdersData,
            timestamp: Date.now(),
          }),
          false,
          false
        );
      }
    }, 500);

    setTimeout(() => {
      const currentClient = clients.get(clientId);
      if (holdersChartData && currentClient) {
        safeSend(
          currentClient,
          JSON.stringify({
            type: "initialHoldersChartData",
            tokenAddress,
            data: holdersChartData,
            timestamp: Date.now(),
          }),
          false,
          false
        );
      }
    }, 600);
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error sending structured initial data for ${tokenAddress}:`,
      error
    );

    // Send error message to client (if still connected)
    const currentClient = clients.get(clientId);
    if (currentClient) {
      safeSend(
        currentClient,
        JSON.stringify({
          type: "error",
          message: "Failed to fetch initial data",
          tokenAddress,
        }),
        false,
        false
      );
    }
  }
};

/**
 * Fetch structured initial data for token page (matching original implementation)
 * @param {string} tokenAddress - Token address
 * @returns {Object} - Structured token data response
 */
const fetchTokenDataDirect = async (tokenAddress) => {
  try {
    const structuredData = {
      tokenInfo: null,
      transactionsData: null,
      statsData: null,
      topTradersData: null,
      holdersData: null,
      holdersChartData: null,
    };

    // Fetch core token info first
    const tokenInfo = await tokenService.fetchTokenData(tokenAddress, null);
    if (tokenInfo.data) {
      structuredData.tokenInfo = tokenInfo.data;
    }

    // Fetch initial transactions data
    try {
      const transactionsResult = await client.getTokenTrades(tokenAddress);
      if (transactionsResult) {
        let transactions = null;
        if (Array.isArray(transactionsResult)) {
          transactions = transactionsResult;
        } else if (
          transactionsResult.trades &&
          Array.isArray(transactionsResult.trades)
        ) {
          transactions = transactionsResult.trades;
        } else {
          transactions = transactionsResult;
        }

        // Add calculated marketCap to each transaction
        // NOTE: Add an calculation here
        if (Array.isArray(transactions)) {
          const MEME_COIN_SUPPLY = 1000000000; // 1 billion
          transactions = transactions.map((tx) => {
            const priceUsd = tx.priceUsd || 0;
            const marketCapValue = MEME_COIN_SUPPLY * priceUsd;

            return {
              ...tx,
              marketCap: {
                value: marketCapValue,
                displayValue: formatNumber(marketCapValue),
                change: 0,
              },
            };
          });
        }

        structuredData.transactionsData = transactions;
      }
    } catch (error) {
      console.error(`[TOKEN-SCANNER-WS] Error fetching transactions:`, error);
    }

    // Fetch initial stats data
    try {
      const statsResult = await client.getTokenStats(tokenAddress);
      if (statsResult) {
        structuredData.statsData = statsResult;
      }
    } catch (error) {
      console.error(`[TOKEN-SCANNER-WS] Error fetching stats:`, error);
    }

    // Fetch top traders data
    try {
      const topTradersResult = await client.getTokenTopTraders(tokenAddress);
      if (topTradersResult) {
        if (Array.isArray(topTradersResult)) {
          structuredData.topTradersData = topTradersResult;
        } else if (
          topTradersResult.traders ||
          topTradersResult.accounts ||
          topTradersResult.data
        ) {
          structuredData.topTradersData =
            topTradersResult.traders ||
            topTradersResult.accounts ||
            topTradersResult.data;
        } else {
          structuredData.topTradersData = topTradersResult;
        }
      }
    } catch (error) {
      console.error(`[TOKEN-SCANNER-WS] Error fetching top traders:`, error);
    }

    // Fetch holders data
    try {
      const holdersResult = await client.getTokenHolders(tokenAddress);
      if (holdersResult) {
        if (Array.isArray(holdersResult)) {
          structuredData.holdersData = holdersResult;
        } else if (holdersResult.accounts) {
          structuredData.holdersData = holdersResult.accounts;
        } else if (holdersResult.data) {
          structuredData.holdersData = holdersResult.data;
        } else {
          structuredData.holdersData = holdersResult;
        }
      }
    } catch (error) {
      console.error(`[TOKEN-SCANNER-WS] Error fetching holders:`, error);
    }

    // Fetch holders chart data
    const tokenCreatedAt =
      structuredData.tokenInfo?.createdAt ||
      structuredData.tokenInfo?.pool?.createdAt ||
      structuredData.tokenInfo?.token?.creation?.created_time ||
      null;

    let actualHoldersCount = null;
    if (structuredData.holdersData) {
      if (Array.isArray(structuredData.holdersData)) {
        actualHoldersCount = structuredData.holdersData.length;
      } else if (structuredData.holdersData.total) {
        actualHoldersCount = structuredData.holdersData.total;
      } else if (structuredData.holdersData.accounts) {
        actualHoldersCount = structuredData.holdersData.accounts.length;
      }
    }

    const holdersChartResult = await getAggregatedHolders(
      tokenAddress,
      tokenCreatedAt,
      actualHoldersCount
    );
    if (holdersChartResult.data) {
      structuredData.holdersChartData = holdersChartResult.data;
    }

    return {
      statusCode: 200,
      data: structuredData,
      message: "success",
      error: false,
    };
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error fetching structured token data for ${tokenAddress}:`,
      error
    );
    return {
      statusCode: 500,
      data: null,
      message: "error",
      error: true,
    };
  }
};

/**
 * Start token WebSocket subscription (fallback)
 */
const startTokenWebSocketSubscription = async (tokenAddress) => {
  // Fallback implementation
  console.log(
    `[TOKEN-SCANNER-WS] Starting fallback subscription for ${tokenAddress}`
  );
};

/**
 * Broadcast scan status to all clients watching a token
 * @param {string} tokenAddress - Token address
 * @param {object} scanStatus - Scan status object
 */
const broadcastScanStatus = async (tokenAddress, scanStatus) => {
  const tokenClients = tokenStreamManager.getTokenClients(tokenAddress);

  console.log(`[TOKEN-SCANNER-WS] 📤 Broadcasting scan status`, {
    tokenAddress: tokenAddress?.slice(0, 8) + '...',
    status: scanStatus.status,
    clientCount: tokenClients.size,
  });

  if (tokenClients.size === 0) {
    console.log(`[TOKEN-SCANNER-WS] ⚠️  No clients watching token ${tokenAddress?.slice(0, 8)}...`);
    return;
  }

  // If scan is completed, fetch the full scan data from database
  let fullScanData = scanStatus.scanResults;
  if (scanStatus.status === 'completed' && !fullScanData) {
    try {
      const scanData = await tokenScanner.getScanResults(tokenAddress);
      if (scanData) {
        fullScanData = {
          bundle_data: scanData.bundle_data,
          tracked_wallets: scanData.tracked_wallets,
          kol_wallets: scanData.kol_wallets,
          whale_wallets: scanData.whale_wallets,
          fresh_wallets: scanData.fresh_wallets,
          top_holder_wallets: scanData.top_holder_wallets,
          early_buyer_wallets: scanData.early_buyer_wallets,
          dev_tokens_history: scanData.dev_tokens_history,
          similar_tokens: scanData.similar_tokens,
        };
      }
    } catch (error) {
      console.error(`[TOKEN-SCANNER-WS] Error fetching scan data:`, error);
    }
  }

  const message = JSON.stringify({
    type: "scanStatus",
    tokenAddress,
    status: scanStatus.status,
    message: scanStatus.message,
    error: scanStatus.error,
    scanResults: fullScanData,
    timestamp: Date.now(),
  });

  let successCount = 0;
  const deadClients = new Set();

  for (const clientId of tokenClients) {
    const client = clients.get(clientId);
    if (!client || !client.ws) {
      deadClients.add(clientId);
      continue;
    }

    try {
      if (safeSend(client, message, false, false)) {
        successCount++;
      } else {
        deadClients.add(clientId);
      }
    } catch (error) {
      console.error(
        `[TOKEN-SCANNER-WS] Error sending scan status to client ${clientId}:`,
        error
      );
      deadClients.add(clientId);
    }
  }

  // Clean up dead clients
  for (const clientId of deadClients) {
    handleClientDisconnect(clientId);
  }

  if (successCount > 0) {
    console.log(
      `[TOKEN-SCANNER-WS] Broadcasted scan status for token ${tokenAddress.slice(
        0,
        8
      )}... to ${successCount} clients`
    );
  }
};

/**
 * Broadcast scan module progress to all clients watching a token
 * @param {string} tokenAddress - Token address
 * @param {object} moduleProgress - Module progress data
 */
const broadcastScanModuleProgress = async (tokenAddress, moduleProgress) => {
  const tokenClients = tokenStreamManager.getTokenClients(tokenAddress);

  console.log(`[TOKEN-SCANNER-WS] 📤 Broadcasting module progress`, {
    tokenAddress: tokenAddress?.slice(0, 8) + '...',
    module: moduleProgress.module,
    status: moduleProgress.success ? "completed" : "failed",
    duration: moduleProgress.duration,
    clientCount: tokenClients.size,
  });

  if (tokenClients.size === 0) {
    console.log(`[TOKEN-SCANNER-WS] ⚠️  No clients watching token ${tokenAddress?.slice(0, 8)}... for module ${moduleProgress.module}`);
    return;
  }

  // Fetch the module data from database if completed successfully
  let moduleData = null;
  if (moduleProgress.success && moduleProgress.resultKey) {
    try {
      const scanData = await tokenScanner.getScanResults(tokenAddress);
      if (scanData && scanData[moduleProgress.resultKey]) {
        moduleData = scanData[moduleProgress.resultKey];
      }
    } catch (error) {
      console.error(`[TOKEN-SCANNER-WS] Error fetching module data:`, error);
    }
  }

  const message = JSON.stringify({
    type: "scanProgress",
    tokenAddress,
    module: moduleProgress.module,
    resultKey: moduleProgress.resultKey,
    status: moduleProgress.success ? "completed" : "failed",
    duration: moduleProgress.duration,
    error: moduleProgress.error || null,
    data: moduleData,
    timestamp: Date.now(),
  });

  let successCount = 0;
  const deadClients = new Set();

  for (const clientId of tokenClients) {
    const client = clients.get(clientId);
    if (!client || !client.ws) {
      deadClients.add(clientId);
      continue;
    }

    try {
      if (safeSend(client, message, false, false)) {
        successCount++;
      } else {
        deadClients.add(clientId);
      }
    } catch (error) {
      console.error(
        `[TOKEN-SCANNER-WS] Error sending scan progress to client ${clientId}:`,
        error
      );
      deadClients.add(clientId);
    }
  }

  // Clean up dead clients
  for (const clientId of deadClients) {
    handleClientDisconnect(clientId);
  }

  if (successCount > 0) {
    console.log(
      `[TOKEN-SCANNER-WS] ✅ Broadcasted module progress (${moduleProgress.module}) to ${successCount} clients`
    );
  }
};

/**
 * Setup event listeners
 */
const setupEventListeners = () => {
  // Listen for token updates and broadcast to WebSocket clients
  tokenScannerEvents.on("tokenUpdate", (payload) => {
    const { tokenAddress, type, data } = payload;

    // Get clients watching this token
    const tokenClients = tokenStreamManager.getTokenClients(tokenAddress);

    if (tokenClients.size === 0) {
      return;
    }

    // Prepare message
    const message = JSON.stringify({
      type,
      tokenAddress,
      data,
      timestamp: Date.now(),
    });

    // Broadcast to all clients watching this token
    let successCount = 0;
    const deadClients = new Set();

    for (const clientId of tokenClients) {
      const client = clients.get(clientId);
      if (!client || !client.ws) {
        deadClients.add(clientId);
        continue;
      }

      try {
        if (safeSend(client, message, false, false)) {
          successCount++;
        } else {
          // Connection closed
          deadClients.add(clientId);
        }
      } catch (error) {
        console.error(
          `[TOKEN-SCANNER-WS] Error sending ${type} to client ${clientId}:`,
          error
        );
        deadClients.add(clientId);
      }
    }

    // Clean up dead clients
    for (const clientId of deadClients) {
      handleClientDisconnect(clientId);
    }
  });

  // Listen for token data requests
  tokenScannerEvents.on("tokenDataRequest", (data) => {
    // Event listener for token data requests
  });

  // Listen for scan status updates and broadcast to WebSocket clients
  tokenScannerEvents.on("scanStatusUpdate", (payload) => {
    const { tokenAddress, status, scanResults, error, message } = payload;
    console.log(`[TOKEN-SCANNER-WS] 📨 Received scanStatusUpdate event`, {
      tokenAddress: tokenAddress?.slice(0, 8) + '...',
      status,
      message,
    });
    broadcastScanStatus(tokenAddress, {
      status,
      scanResults,
      error,
      message,
    });
  });

  // Listen for individual scan module completion events
  tokenScannerEvents.on("scanModuleCompleted", (payload) => {
    const { tokenAddress, module, resultKey, duration, success, error } = payload;

    console.log(`[TOKEN-SCANNER-WS] 📨 Received scanModuleCompleted event`, {
      tokenAddress: tokenAddress?.slice(0, 8) + '...',
      module,
      resultKey,
      duration,
      success,
    });

    // Broadcast module progress to subscribed clients
    broadcastScanModuleProgress(tokenAddress, {
      module,
      resultKey,
      duration,
      success,
      error,
    });
  });

  // Listen for unified watchlist updates (from both primary and stats sources)
  console.log("[WATCHLIST] 🎧 Registering watchlistUpdate event listener");
  tokenScannerEvents.on("watchlistUpdate", (payload) => {
    const { tokenAddress, data, userIds, source } = payload;

    console.log(
      `[WATCHLIST] 📡 Update for ${tokenAddress.slice(
        0,
        8
      )}... from ${source} - Broadcasting to ${userIds.length} users`
    );

    // Sanitize data to ensure all numeric values are valid (not null/undefined)
    const sanitizedData = {
      ...data,
      price: data.price ?? 0,
      marketCap: data.marketCap ?? 0,
      priceInUsd: data.priceInUsd ?? 0,
      liquidity: data.liquidity ?? 0,
      volume: data.volume ?? 0,
      marketCapChange: data.marketCapChange ?? 0,
      liquidityChange: data.liquidityChange ?? 0,
      createdAt: data.createdAt ?? null,
      priceChange: {
        percentages: data.priceChange?.percentages || {},
        values: data.priceChange?.values || {},
      },
      volumeChange: {
        percentages: data.volumeChange?.percentages || {},
        values: data.volumeChange?.values || {},
      },
    };

    // Ensure all timeframe values are numbers (not null/undefined)
    const ALL_TIMEFRAMES = [
      "1m",
      "5m",
      "15m",
      "30m",
      "1h",
      "2h",
      "3h",
      "4h",
      "5h",
      "6h",
      "12h",
      "24h",
    ];
    for (const timeframe of ALL_TIMEFRAMES) {
      if (sanitizedData.priceChange.percentages[timeframe] == null) {
        sanitizedData.priceChange.percentages[timeframe] = 0;
      }
      if (sanitizedData.priceChange.values[timeframe] == null) {
        sanitizedData.priceChange.values[timeframe] = 0;
      }
      if (sanitizedData.volumeChange.percentages[timeframe] == null) {
        sanitizedData.volumeChange.percentages[timeframe] = 0;
      }
      if (sanitizedData.volumeChange.values[timeframe] == null) {
        sanitizedData.volumeChange.values[timeframe] = 0;
      }
    }

    // Broadcast to all subscribed users
    let totalClientsSent = 0;
    for (const userId of userIds) {
      const subscriberClients = watchlistSubscribers.get(userId);

      if (subscriberClients) {
        for (const clientId of subscriberClients) {
          const client = clients.get(clientId);
          if (client && client.ws) {
            try {
              const message = JSON.stringify({
                type: "watchlistUpdate",
                tokenAddress,
                data: sanitizedData,
                source, // 'primary' or 'stats'
                timestamp: Date.now(),
              });
              if (safeSend(client, message, false, false)) {
                totalClientsSent++;
              }
            } catch (error) {
              console.error(
                `[WATCHLIST] ❌ Error sending update to ${clientId}:`,
                error
              );
            }
          }
        }
      }
    }
    console.log(
      `[WATCHLIST] ✅ Update broadcasted for ${tokenAddress.slice(
        0,
        8
      )}... (source: ${source}) to ${totalClientsSent} clients`
    );
  });

  // Listen for errors
  tokenScannerEvents.on("error", (errorData) => {
    console.error(
      `[TOKEN-SCANNER-WS] Service error from ${errorData.service}:`,
      errorData.error.message
    );
  });
};

/**
 * Setup periodic cleanup
 */
const setupPeriodicCleanup = () => {
  // Clean up dead connections every 30 seconds
  setInterval(() => {
    const deadClients = [];

    for (const [clientId, client] of clients.entries()) {
      // Check if WebSocket is still valid (uWS doesn't have readyState)
      if (!client || !client.ws) {
        deadClients.push(clientId);
      }
    }

    for (const clientId of deadClients) {
      handleClientDisconnect(clientId);
    }

    if (deadClients.length > 0) {
      console.log(
        `[TOKEN-SCANNER-WS] Cleaned up ${deadClients.length} dead connections`
      );
    }
  }, 30000);

  // Log stats every minute
  setInterval(() => {
    console.log(
      `[TOKEN-SCANNER-WS] Active connections: ${clients.size
      }, Tracked tokens: ${tokenStreamManager.activeTokens?.size || 0}`
    );
  }, 60000); // Every minute
};

/**
 * All timeframes in order
 */
const ALL_TIMEFRAMES = [
  "1m",
  "5m",
  "15m",
  "30m",
  "1h",
  "2h",
  "3h",
  "4h",
  "5h",
  "6h",
  "12h",
  "24h",
];

/**
 * Build values object with all timeframes using the same value
 * @param {*} value - Value to use for all timeframes
 * @returns {Object} Values object with all timeframes
 */
const buildAllTimeframeValues = (value) => {
  const result = {};
  for (const timeframe of ALL_TIMEFRAMES) {
    result[timeframe] = value;
  }
  return result;
};

/**
 * Normalize percentages from old format (oneMin, fiveMin, etc.) to all timeframes format
 * @param {Object} percentages - Percentages object with old or new format
 * @returns {Object} Normalized percentages with all timeframes: 1m, 5m, 15m, 30m, 1h, 2h, 3h, 4h, 5h, 6h, 12h, 24h
 */
const normalizePercentages = (percentages) => {
  if (!percentages || typeof percentages !== "object") {
    return buildAllTimeframeValues(0);
  }

  // Mapping from old format to new format
  const mapping = {
    "1m": percentages.oneMin || percentages["1m"] || 0,
    "5m": percentages.fiveMin || percentages["5m"] || 0,
    "15m": percentages.fifteenMin || percentages["15m"] || 0,
    "30m": percentages.thirtyMin || percentages["30m"] || 0,
    "1h": percentages.oneHour || percentages["1h"] || 0,
    "2h": percentages.twoHour || percentages["2h"] || 0,
    "3h": percentages.threeHour || percentages["3h"] || 0,
    "4h": percentages.fourHour || percentages["4h"] || 0,
    "5h": percentages.fiveHour || percentages["5h"] || 0,
    "6h": percentages.sixHour || percentages["6h"] || 0,
    "12h": percentages.twelveHour || percentages["12h"] || 0,
    "24h": percentages.twentyFourHour || percentages["24h"] || 0,
  };

  return mapping;
};

/**
 * Generate unique client ID
 */
const generateClientId = () => {
  return `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

/**
 * Validate Solana address format
 */
const isValidSolanaAddress = (address) => {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address);
};

/**
 * Get connected clients count
 */
const getConnectedClientsCount = () => {
  return clients.size;
};

/**
 * Get WebSocket statistics
 */
const getWebSocketStats = () => {
  return {
    connectedClients: clients.size,
    activeTokens:
      tokenStreamManager.stats?.activeTokens ||
      tokenStreamManager.activeTokens?.size ||
      0,
    trackedTokens: tokenStreamManager.activeTokens?.size || 0,
    watchlistSubscribers: watchlistSubscribers.size,
    protocol: "uWebSockets.js",
    streamManagerStats: tokenStreamManager.getStats
      ? tokenStreamManager.getStats()
      : null,
    eventStats: tokenScannerEvents.getStats
      ? tokenScannerEvents.getStats()
      : null,
    advancedUpdaterStats: wsTokenUpdater ? wsTokenUpdater.getStats() : null,
    periodicDataStats: periodicTokenDataService.getStats
      ? periodicTokenDataService.getStats()
      : null,
  };
};

/**
 * Close WebSocket server
 */
const closeWebSocket = async () => {
  try {
    // Shutdown periodic token data service
    periodicTokenDataService.stop();
    console.log("[TOKEN-SCANNER-WS] Periodic token data service stopped");

    // Shutdown advanced token updater
    if (wsTokenUpdater) {
      await wsTokenUpdater.shutdown();
      console.log("[TOKEN-SCANNER-WS] Advanced token updater shutdown");
    }

    // Clear all client connections (uWS handles connection cleanup automatically)
    // The close handler will clean up via handleClientDisconnect when connections close
    clients.clear();

    // Shutdown stream manager
    if (tokenStreamManager.shutdown) {
      tokenStreamManager.shutdown();
    }

    console.log("[TOKEN-SCANNER-WS] WebSocket server closed");
  } catch (error) {
    console.error("[TOKEN-SCANNER-WS] WebSocket Close Error:", error);
    throw error;
  }
};

/**
 * Get the WebSocket token updater instance
 * @returns {TokenScannerWebSocketUpdater|null} The token updater instance or null if not initialized
 */
const getWsTokenUpdater = () => {
  return wsTokenUpdater || null;
};

module.exports = {
  initializeWebSocket,
  getConnectedClientsCount,
  getWebSocketStats,
  closeWebSocket,
  getWsTokenUpdater,
};
