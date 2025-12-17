// All imports at the top
const { WebSocketServer } = require("ws");
const CONFIG = require("../config");
const tokenStreamManager = require("./token-stream-manager.service");
const tokenScannerEvents = require("./event-emitter.service");
const { Client } = require("@solana-tracker/data-api");
const { AppDataSource } = require("./postgres.service");
const Token = require("../entities/token.entity");
const TokenWatchlist = require("../entities/tokenWatchlist.entity");
const tokenService = require("./token.service");
const TokenScannerWebSocketUpdater = require("./websocket-token-updater.service");
const periodicTokenDataService = require("./periodic-token-data.service");
const { getAggregatedHolders } = require("./holders.service");
const watchlistManager = require("./watchlist-manager.service");
const tokenScanner = require("./token-scanner.service");
const { scannerRealtimeBridge } = require("./scanner-realtime-bridge.service");

// Initialize Solana Tracker client
const client = new Client({
  apiKey: CONFIG.SOL_TRACKER_API_KEY,
});

/**
 * WebSocket Service for Token Scanner App
 * Provides real-time token page data updates
 * Different from explorer app - focuses on individual token data streaming
 */

let wss;
const clients = new Map(); // clientId -> { ws, subscriptions: Set }
let wsTokenUpdater = null; // Advanced WebSocket token updater instance
const watchlistSubscribers = new Map(); // userId -> Set of clientIds

/**
 * Initialize WebSocket server for token data streaming
 * @param {Object} server - HTTP server instance
 */
const initializeWebSocket = async (server) => {
  try {
    wss = new WebSocketServer({
      server,
      path: "/ws", // WebSocket endpoint path
    });

    console.log(
      "[TOKEN-SCANNER-WS] WebSocket Server Initialized for Token Scanner at /ws"
    );

    wss.on("connection", (ws, request) => {
      const clientIP = request.socket.remoteAddress;
      const clientId = generateClientId();

      console.log(
        `[TOKEN-SCANNER-WS] New WebSocket Client Connected: ${clientId} from ${clientIP}`
      );

      // Initialize client
      clients.set(clientId, {
        ws,
        subscriptions: new Set(),
        messageCount: 0,
        messageWindow: Date.now(),
        rateLimited: false,
        lastPing: Date.now(), // Track last ping time
      });

      ws.clientId = clientId;

      ws.on("message", async (msg) => {
        await handleClientMessage(clientId, msg);
      });

      ws.on("close", () => {
        handleClientDisconnect(clientId);
      });

      ws.on("error", (error) => {
        console.error(
          `[TOKEN-SCANNER-WS] WebSocket Client Error for ${clientId}:`,
          error
        );
        handleClientDisconnect(clientId);
      });

      // Send connection confirmation
      ws.send(
        JSON.stringify({
          type: "connection",
          message: "Connected to Token Scanner WebSocket server",
          service: "token-scanner",
          clientId,
        })
      );
    });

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

    console.log(
      "[TOKEN-SCANNER-WS] WebSocket Server Ready - Listening for connections"
    );
  } catch (error) {
    console.error("[TOKEN-SCANNER-WS] WebSocket Initialization Error:", error);
    throw error;
  }
};

/**
 * Handle incoming client messages
 * @param {string} clientId - Client identifier
 * @param {Buffer} msg - Raw message from client
 */
const handleClientMessage = async (clientId, msg) => {
  const client = clients.get(clientId);
  if (!client) return;

  try {
    // Rate limiting check
    const now = Date.now();
    if (now - client.messageWindow > 60000) {
      // Reset every minute
      client.messageCount = 0;
      client.messageWindow = now;
      client.rateLimited = false;
    }

    client.messageCount++;
    if (client.messageCount > 100) {
      // Max 100 messages per minute
      if (!client.rateLimited) {
        client.rateLimited = true;
        client.ws.send(
          JSON.stringify({
            type: "error",
            message: "Rate limit exceeded. Max 100 messages per minute.",
          })
        );
        console.warn(
          `[TOKEN-SCANNER-WS] Rate limit exceeded for client ${clientId}`
        );
      }
      return;
    }

    // Validate message size
    if (msg.length > 2048) {
      // 2KB limit
      console.warn("[TOKEN-SCANNER-WS] Message too large, ignoring");
      client.ws.send(
        JSON.stringify({ type: "error", message: "Message too large" })
      );
      return;
    }

    const messageStr = msg.toString();

    // Validate JSON
    let parsedMessage;
    try {
      parsedMessage = JSON.parse(messageStr);
    } catch (parseError) {
      console.warn(
        "[TOKEN-SCANNER-WS] Invalid JSON received:",
        parseError.message
      );
      client.ws.send(
        JSON.stringify({ type: "error", message: "Invalid JSON format" })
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
        })
      );
      return;
    }

    console.log(
      `[TOKEN-SCANNER-WS] Client ${clientId} message: ${type}${action ? `:${action}` : ""
      } ${tokenAddress ? `for ${tokenAddress.slice(0, 8)}...` : ""}`
    );

    // Handle different message types
    switch (type) {
      case "subscribe":
        await handleSubscribeMessage(clientId, parsedMessage);
        break;

      case "unsubscribe":
        await handleUnsubscribeMessage(clientId, parsedMessage);
        break;

      case "request":
        await handleRequestMessage(clientId, parsedMessage);
        break;

      case "requestUpdate":
        await handleRequestUpdateMessage(clientId, parsedMessage);
        break;

      case "keepalive":
        await handleKeepAliveMessage(clientId, parsedMessage);
        break;

      case "ping":
        // Update last ping time
        if (client) {
          client.lastPing = Date.now();
        }
        client.ws.send(JSON.stringify({ type: "pong", timestamp: Date.now() }));
        break;

      case "getWatchlist":
        await handleGetWatchlist(clientId, parsedMessage);
        break;

      case "requestScan":
        await handleRequestScanMessage(clientId, parsedMessage);
        break;

      case "mockTransaction":
        // Handle mock transaction for testing - enrich and broadcast
        await handleMockTransactionMessage(clientId, parsedMessage);
        break;

      default:
        client.ws.send(
          JSON.stringify({
            type: "error",
            message: `Unknown message type: ${type}`,
          })
        );
        break;
    }
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error processing message from ${clientId}:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Failed to process request",
      })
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
      })
    );
    return;
  }

  // Validate token address format
  if (!isValidSolanaAddress(tokenAddress)) {
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Invalid token address format",
      })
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
        client.ws.send(
          JSON.stringify({
            type: "scanStatus",
            tokenAddress,
            status: "scanning",
            message: "Token scan in progress",
          })
        );
      } else if (scanResults) {
        client.ws.send(
          JSON.stringify({
            type: "scanStatus",
            tokenAddress,
            status: scanResults.status,
            scanData: scanResults,
            message: `Token scan status: ${scanResults.status}`,
          })
        );
      }

      // Check if this is the first client subscribing to this token
      // (check before we added this client, so size should be 1)
      const tokenClients = tokenStreamManager.getTokenClients(tokenAddress);
      const isFirstClient = tokenClients.size === 1;

      // Start scanning if this is the first client and scan is not already active
      if (isFirstClient && !isScanActive) {
        console.log(
          `[TOKEN-SCANNER-WS] 🚀 First client subscribed to ${tokenAddress.slice(0, 8)}..., starting scan`
        );

        // Start scan asynchronously (don't wait)
        // Force rescan to ensure we get real-time module progress events
        tokenScanner.scanToken(tokenAddress, { skipIfActive: true, forceRescan: true })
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

      // Confirm subscription
      client.ws.send(
        JSON.stringify({
          type: "subscribed",
          tokenAddress,
          message: `Subscribed to token ${tokenAddress.slice(0, 8)}...`,
        })
      );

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
        })
      );
    }
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error subscribing client ${clientId} to token ${tokenAddress}:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Subscription failed",
      })
    );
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
      })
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
        })
      );
    } else {
      client.ws.send(
        JSON.stringify({
          type: "error",
          message: "Failed to unsubscribe from token",
        })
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
      })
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
      })
    );
    return;
  }

  // Validate token address format
  if (!isValidSolanaAddress(tokenAddress)) {
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Invalid token address format",
      })
    );
    return;
  }

  try {
    // console.log(
    //   `[TOKEN-SCANNER-WS] Keepalive received from client ${clientId} for token ${tokenAddress.slice(
    //     0,
    //     8
    //   )}...`
    // );

    // Update token's last activity time
    const tokenInfo = tokenStreamManager.activeTokens?.get(tokenAddress);
    if (tokenInfo) {
      tokenInfo.lastUpdate = Date.now();
      // console.log(
      //   `[TOKEN-SCANNER-WS] Updated last activity for token ${tokenAddress.slice(
      //     0,
      //     8
      //   )}...`
      // );
    } else {
      // If token is not in stream, add it (client might have reconnected)
      tokenStreamManager.addToken(tokenAddress);
      tokenStreamManager.subscribeClientToToken(
        clientId,
        client.ws,
        tokenAddress
      );
      // console.log(
      //   `[TOKEN-SCANNER-WS] Re-added token ${tokenAddress.slice(
      //     0,
      //     8
      //   )}... to stream via keepalive`
      // );
    }

    // Send keepalive acknowledgment
    client.ws.send(
      JSON.stringify({
        type: "keepalive_ack",
        tokenAddress,
        timestamp: Date.now(),
        message: `Keepalive received for token ${tokenAddress.slice(0, 8)}...`,
      })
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
      })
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
      })
    );
    return;
  }

  // Validate token address format
  if (!isValidSolanaAddress(tokenAddress)) {
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Invalid token address format",
      })
    );
    return;
  }

  try {
    // console.log(
    //   `[TOKEN-SCANNER-WS] Manual comprehensive update requested by client ${clientId} for token ${tokenAddress.slice(
    //     0,
    //     8
    //   )}...`
    // );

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
      })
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
      })
    );
  }
};

/**
 * Handle requestScan message - client-triggered token scan
 * Allows clients to request a fresh scan of a token's scanner data
 * 
 * Message format:
 * { type: 'requestScan', tokenAddress: string, modules?: string[], forceRescan?: boolean }
 * 
 * @param {string} clientId - Client identifier
 * @param {Object} message - Parsed message
 */
const handleRequestScanMessage = async (clientId, message) => {
  const { tokenAddress, modules, forceRescan = false } = message;
  const client = clients.get(clientId);

  if (!tokenAddress || !client) {
    client?.ws.send(
      JSON.stringify({
        type: "error",
        message: "Missing tokenAddress for scan request",
      })
    );
    return;
  }

  // Validate token address format
  if (!isValidSolanaAddress(tokenAddress)) {
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Invalid token address format",
      })
    );
    return;
  }

  try {
    console.log(
      `[TOKEN-SCANNER-WS] Scan requested by client ${clientId} for token ${tokenAddress.slice(
        0,
        8
      )}...${modules ? ` modules: ${modules.join(", ")}` : " (all modules)"}${forceRescan ? " (force)" : ""}`
    );

    // Check if scan is already in progress
    const isScanActive = tokenScanner.isScanActive(tokenAddress);
    if (isScanActive && !forceRescan) {
      client.ws.send(
        JSON.stringify({
          type: "scanRequestResponse",
          tokenAddress,
          status: "already_scanning",
          message: "Scan already in progress for this token",
          timestamp: Date.now(),
        })
      );
      return;
    }

    // Rate limiting check using cache manager
    const cacheStats = tokenScanner.getCacheStats();

    // Check if client is rate-limited (simple per-client rate limiting)
    const now = Date.now();
    const clientScanTracking = client.scanRequests || {};
    const lastScanRequest = clientScanTracking[tokenAddress] || 0;
    const MIN_CLIENT_SCAN_INTERVAL = 30000; // 30 seconds between scan requests per client per token

    if (now - lastScanRequest < MIN_CLIENT_SCAN_INTERVAL && !forceRescan) {
      const waitTime = Math.ceil((MIN_CLIENT_SCAN_INTERVAL - (now - lastScanRequest)) / 1000);
      client.ws.send(
        JSON.stringify({
          type: "scanRequestResponse",
          tokenAddress,
          status: "rate_limited",
          message: `Please wait ${waitTime}s before requesting another scan for this token`,
          timestamp: Date.now(),
        })
      );
      return;
    }

    // Update client scan tracking
    if (!client.scanRequests) client.scanRequests = {};
    client.scanRequests[tokenAddress] = now;

    // Send acknowledgment
    client.ws.send(
      JSON.stringify({
        type: "scanRequestResponse",
        tokenAddress,
        status: "accepted",
        message: "Scan request accepted, starting scan...",
        timestamp: Date.now(),
      })
    );

    // Broadcast scan started to all clients watching this token
    broadcastScanStatus(tokenAddress, {
      status: "scanning",
      message: "Token scan started",
      requestedBy: clientId.slice(0, 8) + "...",
      modules: modules || ["all"],
    });

    // Start the scan asynchronously
    tokenScanner.scanToken(tokenAddress, {
      forceRescan: forceRescan || false,
      skipIfActive: !forceRescan,
      modulesToRun: modules || undefined, // Future: selective module scanning
    })
      .then((result) => {
        console.log(
          `[TOKEN-SCANNER-WS] Scan completed for ${tokenAddress.slice(0, 8)}... status: ${result.status}`
        );

        // Broadcast scan completion with results
        broadcastScanStatus(tokenAddress, {
          status: result.status === "success" ? "completed" : result.status,
          scanResults: result.scanResults || result.scanData,
          message: result.message,
        });
      })
      .catch((error) => {
        console.error(
          `[TOKEN-SCANNER-WS] Scan failed for ${tokenAddress.slice(0, 8)}...:`,
          error.message
        );

        // Broadcast scan failure
        broadcastScanStatus(tokenAddress, {
          status: "failed",
          error: error.message,
          message: "Scan failed",
        });
      });

  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error handling scan request from ${clientId}:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Scan request failed",
      })
    );
  }
};

/**
 * Handle mock transaction message (for testing enrichment)
 * @param {string} clientId - Client identifier
 * @param {Object} message - Parsed message with tokenAddress and transaction data
 */
const handleMockTransactionMessage = async (clientId, message) => {
  const { tokenAddress, data } = message;
  const client = clients.get(clientId);

  if (!tokenAddress || !data || !client) {
    client?.ws.send(
      JSON.stringify({
        type: "error",
        message: "Missing tokenAddress or data for mock transaction",
      })
    );
    return;
  }

  try {
    console.log(
      `[TOKEN-SCANNER-WS] Mock transaction from ${clientId} for ${tokenAddress.slice(0, 8)}... wallet: ${data.wallet?.slice(0, 12)}...`
    );

    // Enrich the transaction through the bridge service
    const enrichedTx = scannerRealtimeBridge.enrichTransaction(tokenAddress, data);
    
    console.log(
      `[TOKEN-SCANNER-WS] Enriched mock tx: wallet=${data.wallet?.slice(0, 12)}... tags=${JSON.stringify(enrichedTx.walletTags || {})}`
    );

    // Broadcast to all clients watching this token
    broadcastTransactionUpdate(tokenAddress, enrichedTx);
    console.log(`[TOKEN-SCANNER-WS] Broadcasted mock transaction to clients`);

    // Also send confirmation back to the sender
    client.ws.send(
      JSON.stringify({
        type: "mockTransactionAck",
        tokenAddress,
        wallet: data.wallet,
        enriched: !!enrichedTx.walletTags && Object.values(enrichedTx.walletTags).some(v => v === true),
        timestamp: Date.now(),
      })
    );

  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error processing mock transaction from ${clientId}:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Failed to process mock transaction",
      })
    );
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
            })
          );
          return;
        }

        // Use structured data approach for manual requests too
        // console.log(
        //   `[TOKEN-SCANNER-WS] Manual token data request for ${tokenAddress.slice(
        //     0,
        //     8
        //   )}... - using structured approach`
        // );

        await sendStructuredInitialData(clientId, tokenAddress);
        break;

      case "stats":
        const stats = getWebSocketStats();
        client.ws.send(
          JSON.stringify({
            type: "stats",
            data: stats,
            timestamp: Date.now(),
          })
        );
        break;

      default:
        client.ws.send(
          JSON.stringify({
            type: "error",
            message: `Unknown request action: ${action}`,
          })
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
      })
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
    if (!client.ws || client.ws.readyState !== client.ws.OPEN) {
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
        client.ws.close(1000, "Inactive connection timeout");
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
 * Start WebSocket subscription for a token using Solana Tracker SDK
 * @param {string} tokenAddress - Token address to subscribe to
 */
const startTokenWebSocketSubscription = async (tokenAddress) => {
  // Check if already subscribed
  const activeTokens = tokenStreamManager.getActiveTokens();
  const tokenInfo = tokenStreamManager.activeTokens?.get(tokenAddress);

  if (tokenInfo?.subscriptionActive) {
    return; // Already subscribed
  }

  try {
    console.log(
      `[TOKEN-SCANNER-WS] Starting WebSocket subscription for token ${tokenAddress.slice(
        0,
        8
      )}...`
    );

    // Mark as subscription active
    if (tokenInfo) {
      tokenInfo.subscriptionActive = true;
    }

    // DISABLED: Old streaming mechanisms - using new structured streaming instead
    // await startRealTimeSubscriptions(tokenAddress);
    // startPeriodicTokenUpdates(tokenAddress);

    // console.log(
    //   `[TOKEN-SCANNER-WS] Using new structured streaming for token ${tokenAddress.slice(
    //     0,
    //     8
    //   )}... - old mechanisms disabled`
    // );
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error starting WebSocket subscription for ${tokenAddress}:`,
      error
    );
  }
};

/**
 * Start real-time subscriptions using Solana Tracker SDK
 * @param {string} tokenAddress - Token address
 */
const startRealTimeSubscriptions = async (tokenAddress) => {
  try {
    // Check if we have a global Datastream connection
    // If not available, we'll rely on periodic updates
    if (!global.tokenScannerDatastream) {
      // console.log(
      //   `[TOKEN-SCANNER-WS] No global Datastream connection available for token ${tokenAddress.slice(
      //     0,
      //     8
      //   )}... - using periodic updates only`
      // );
      return;
    }

    const datastream = global.tokenScannerDatastream;

    // console.log(
    //   `[TOKEN-SCANNER-WS] Setting up real-time subscriptions for token ${tokenAddress.slice(
    //     0,
    //     8
    //   )}...`
    // );

    // DISABLED: Old direct broadcast subscriptions - using websocket-token-updater instead
    /*
    datastream.subscribe.tx.token(tokenAddress).on((transaction) => {
      console.log(
        `[TOKEN-SCANNER-WS] Transaction received for token ${tokenAddress.slice(
          0,
          8
        )}...: ${transaction.type} ${transaction.amount}`
      );

      // Broadcast transaction to all clients watching this token
      broadcastTransactionUpdate(tokenAddress, transaction);
    });

    datastream.subscribe.price.token(tokenAddress).on((priceData) => {
      console.log(
        `[TOKEN-SCANNER-WS] Price update for token ${tokenAddress.slice(
          0,
          8
        )}...: $${priceData.price}`
      );

      // Broadcast price update to clients
      broadcastPriceUpdate(tokenAddress, priceData);
    });

    datastream.subscribe.stats.token(tokenAddress).on((statsData) => {
      console.log(
        `[TOKEN-SCANNER-WS] Stats update for token ${tokenAddress.slice(
          0,
          8
        )}...`
      );

      // Broadcast stats update to clients
      broadcastStatsUpdate(tokenAddress, statsData);
    });
    */

    // console.log(
    //   `[TOKEN-SCANNER-WS] Old direct subscriptions disabled for token ${tokenAddress.slice(
    //     0,
    //     8
    //   )}... - using websocket-token-updater instead`
    // );

    // console.log(
    //   `[TOKEN-SCANNER-WS] Real-time subscriptions active for token ${tokenAddress.slice(
    //     0,
    //     8
    //   )}...`
    // );
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error setting up real-time subscriptions for ${tokenAddress}:`,
      error
    );
  }
};

/**
 * Broadcast transaction update to clients
 * @param {string} tokenAddress - Token address
 * @param {Object} transaction - Transaction data
 */
const broadcastTransactionUpdate = (tokenAddress, transaction) => {
  const tokenClients = tokenStreamManager.getTokenClients(tokenAddress);

  if (tokenClients.size === 0) {
    return;
  }

  const message = JSON.stringify({
    type: "transactionUpdate",
    tokenAddress,
    data: transaction,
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
      if (client.ws.readyState === client.ws.OPEN) {
        client.ws.send(message);
        successCount++;
      } else {
        deadClients.add(clientId);
      }
    } catch (error) {
      console.error(
        `[TOKEN-SCANNER-WS] Error sending transaction to client ${clientId}:`,
        error
      );
      deadClients.add(clientId);
    }
  }

  // Clean up dead clients
  for (const clientId of deadClients) {
    handleClientDisconnect(clientId);
  }

  // if (successCount > 0) {
  //   console.log(
  //     `[TOKEN-SCANNER-WS] Broadcasted transaction for token ${tokenAddress.slice(
  //       0,
  //       8
  //     )}... to ${successCount} clients`
  //   );
  // }
};

/**
 * Broadcast price update to clients
 * @param {string} tokenAddress - Token address
 * @param {Object} priceData - Price data
 */
const broadcastPriceUpdate = (tokenAddress, priceData) => {
  const tokenClients = tokenStreamManager.getTokenClients(tokenAddress);

  if (tokenClients.size === 0) {
    return;
  }

  const message = JSON.stringify({
    type: "priceUpdate",
    tokenAddress,
    data: priceData,
    timestamp: Date.now(),
  });

  let successCount = 0;
  for (const clientId of tokenClients) {
    const client = clients.get(clientId);
    if (client && client.ws && client.ws.readyState === client.ws.OPEN) {
      try {
        client.ws.send(message);
        successCount++;
      } catch (error) {
        console.error(
          `[TOKEN-SCANNER-WS] Error sending price update to client ${clientId}:`,
          error
        );
      }
    }
  }

  // if (successCount > 0) {
  // console.log(
  //   `[TOKEN-SCANNER-WS] Broadcasted price update for token ${tokenAddress.slice(
  //     0,
  //     8
  //   )}... to ${successCount} clients`
  // );
  // }
};

/**
 * Broadcast stats update to clients
 * @param {string} tokenAddress - Token address
 * @param {Object} statsData - Stats data
 */
const broadcastStatsUpdate = (tokenAddress, statsData) => {
  const tokenClients = tokenStreamManager.getTokenClients(tokenAddress);

  if (tokenClients.size === 0) {
    return;
  }

  const message = JSON.stringify({
    type: "statsUpdate",
    tokenAddress,
    data: statsData,
    timestamp: Date.now(),
  });

  let successCount = 0;
  for (const clientId of tokenClients) {
    const client = clients.get(clientId);
    if (client && client.ws && client.ws.readyState === client.ws.OPEN) {
      try {
        client.ws.send(message);
        successCount++;
      } catch (error) {
        console.error(
          `[TOKEN-SCANNER-WS] Error sending stats update to client ${clientId}:`,
          error
        );
      }
    }
  }

  // if (successCount > 0) {
  // console.log(
  //   `[TOKEN-SCANNER-WS] Broadcasted stats update for token ${tokenAddress.slice(
  //     0,
  //     8
  //   )}... to ${successCount} clients`
  // );
  // }
};

/**
 * DISABLED: Old periodic updates for a token (fallback method)
 * Now using periodic-token-data.service.js with structured data instead
 * @param {string} tokenAddress - Token address
 */
const startPeriodicTokenUpdates = (tokenAddress) => {
  // DISABLED - using new structured streaming system
  // console.log(
  //   `[TOKEN-SCANNER-WS] Old periodic updates disabled for token ${tokenAddress.slice(
  //     0,
  //     8
  //   )}... - using periodic-token-data.service instead`
  // );
  /*
  const interval = setInterval(async () => {
    try {
      const clients = tokenStreamManager.getTokenClients(tokenAddress);
      if (clients.size === 0) {
        clearInterval(interval);
        return;
      }

      // Fetch fresh token data directly
      const tokenData = await fetchTokenDataDirect(tokenAddress);

      if (tokenData.statusCode === 200) {
        tokenStreamManager.updateTokenData(tokenAddress, tokenData.data);
      }
    } catch (error) {
      console.error(
        `[TOKEN-SCANNER-WS] Error in periodic update for ${tokenAddress}:`,
        error
      );
    }
  }, 30000); // Update every 30 seconds

  console.log(
    `[TOKEN-SCANNER-WS] Started periodic updates for token ${tokenAddress.slice(
      0,
      8
    )}... (every 30 seconds)`
  );
  */
};

/**
 * Broadcast scan status to all clients watching a token
 * @param {string} tokenAddress - Token address
 * @param {object} scanStatus - Scan status data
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
      if (client.ws.readyState === client.ws.OPEN) {
        client.ws.send(message);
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
 * Provides real-time updates as each scanner module completes
 * @param {string} tokenAddress - Token address
 * @param {object} moduleProgress - Module progress data
 * @param {string} moduleProgress.module - Module name (e.g., 'bundle-checker')
 * @param {string} moduleProgress.resultKey - Result key (e.g., 'bundle_data')
 * @param {number} moduleProgress.duration - Time taken in ms
 * @param {boolean} moduleProgress.success - Whether module succeeded
 * @param {string} [moduleProgress.error] - Error message if failed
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
      if (client.ws.readyState === client.ws.OPEN) {
        client.ws.send(message);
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
 * Broadcast scan data update for a specific module
 * Used when a module's data is refreshed (e.g., during reactive scanning)
 * @param {string} tokenAddress - Token address
 * @param {string} moduleName - Module name (e.g., 'fresh_wallets')
 * @param {object} data - Updated module data
 */
const broadcastScanDataUpdate = (tokenAddress, moduleName, data) => {
  const tokenClients = tokenStreamManager.getTokenClients(tokenAddress);

  if (tokenClients.size === 0) {
    return;
  }

  const message = JSON.stringify({
    type: "scanUpdate",
    tokenAddress,
    module: moduleName,
    data,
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
      if (client.ws.readyState === client.ws.OPEN) {
        client.ws.send(message);
        successCount++;
      } else {
        deadClients.add(clientId);
      }
    } catch (error) {
      console.error(
        `[TOKEN-SCANNER-WS] Error sending scan update to client ${clientId}:`,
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
      `[TOKEN-SCANNER-WS] Broadcasted scan update (${moduleName}) for token ${tokenAddress.slice(
        0,
        8
      )}... to ${successCount} clients`
    );
  }
};

/**
 * Setup event listeners
 */
const setupEventListeners = () => {
  // Listen for token data requests
  tokenScannerEvents.on("tokenDataRequest", (data) => {
    // console.log(
    //   `[TOKEN-SCANNER-WS] Token data request received: ${data.tokenAddress?.slice(
    //     0,
    //     8
    //   )}...`
    // );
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
  // Broadcasts real-time progress updates as each module completes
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

  // Listen for token updates and broadcast to WebSocket clients
  // Register tokenUpdate event listener for broadcasting to clients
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
        if (client.ws.readyState === client.ws.OPEN) {
          client.ws.send(message);
          successCount++;
        } else {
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
          if (client && client.ws.readyState === client.ws.OPEN) {
            try {
              const message = JSON.stringify({
                type: "watchlistUpdate",
                tokenAddress,
                data: sanitizedData,
                source, // 'primary' or 'stats'
                timestamp: Date.now(),
              });
              client.ws.send(message);
              totalClientsSent++;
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
 * Setup periodic cleanup tasks
 */
const setupPeriodicCleanup = () => {
  // Clean up dead connections every 30 seconds
  setInterval(() => {
    const deadClients = [];

    for (const [clientId, client] of clients.entries()) {
      if (client.ws.readyState !== client.ws.OPEN) {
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
};

/**
 * Fetch structured initial data for token page
 * @param {string} tokenAddress - Token address
 * @returns {Object} - Structured token data response
 */
const fetchTokenDataDirect = async (tokenAddress) => {
  try {
    // console.log(
    //   `[TOKEN-SCANNER-WS] Fetching structured initial data for token ${tokenAddress.slice(
    //     0,
    //     8
    //   )}...`
    // );

    // Structure data according to requirements
    const structuredData = {
      // 1. Initial token info (sent immediately)
      tokenInfo: null,

      // 2. Initial transactions data (sent separately)
      transactionsData: null,

      // 3. Initial stats data (sent separately)
      statsData: null,

      // 4. Top traders data (sent separately)
      topTradersData: null,

      // 5. Holders data (sent separately)
      holdersData: null,

      // 6. Holders chart data (sent separately)
      holdersChartData: null,
    };

    // Fetch core token info first (this will be sent immediately)
    const tokenInfo = await tokenService.fetchTokenData(tokenAddress, null);
    if (tokenInfo.data) {
      structuredData.tokenInfo = tokenInfo.data;
    }

    // Fetch initial transactions data (sent separately)
    try {
      // According to library docs: getTokenTrades(tokenAddress) - no options parameter
      const transactionsResult = await client.getTokenTrades(tokenAddress);
      if (transactionsResult) {
        // Normalize the structure - API can return either array or { trades: array }
        if (Array.isArray(transactionsResult)) {
          structuredData.transactionsData = transactionsResult;
        } else if (
          transactionsResult.trades &&
          Array.isArray(transactionsResult.trades)
        ) {
          structuredData.transactionsData = transactionsResult.trades;
        } else {
          // Fallback: store as-is and let downstream handle it
          structuredData.transactionsData = transactionsResult;
        }
      }
    } catch (error) {
      console.error(`[TOKEN-SCANNER-WS] Error fetching transactions:`, {
        message: error.message,
        stack: error.stack,
        error: error,
      });
    }

    // Fetch initial stats data (sent separately)
    try {
      const statsResult = await client.getTokenStats(tokenAddress);
      if (statsResult) {
        structuredData.statsData = statsResult;
      }
    } catch (error) {
      console.error(`[TOKEN-SCANNER-WS] Error fetching stats:`, {
        message: error.message,
        stack: error.stack,
        error: error,
      });
    }

    // Fetch top traders data (sent separately)
    try {
      // According to library docs: getTokenTopTraders(tokenAddress)
      const topTradersResult = await client.getTokenTopTraders(tokenAddress);
      if (topTradersResult) {
        // Handle different response structures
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
      console.error(`[TOKEN-SCANNER-WS] Error fetching top traders:`, {
        message: error.message,
        stack: error.stack,
        error: error,
      });
    }

    // Fetch holders data (sent separately)
    try {
      const holdersResult = await client.getTokenHolders(tokenAddress);
      if (holdersResult) {
        // Handle different response structures - library might return { accounts: [...] } or array directly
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
      console.error(`[TOKEN-SCANNER-WS] Error fetching holders:`, {
        message: error.message,
        stack: error.stack,
        error: error,
      });
    }

    // Fetch holders chart data (sent separately)
    // Use cache manager which handles manual tracking for new tokens
    // Pass token creation time if available to optimize data fetching
    // Also pass the actual holders count from the holders list for accuracy
    const tokenCreatedAt =
      structuredData.tokenInfo?.createdAt ||
      structuredData.tokenInfo?.pool?.createdAt ||
      structuredData.tokenInfo?.token?.creation?.created_time ||
      null;

    // Get actual holders count from holders data (most accurate)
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

    // Use cache manager - it will manually build data for new tokens if API returns nothing
    const holdersCacheManager = require("./holders-cache-manager.service");
    const holdersChartResult = await holdersCacheManager.getHoldersChartData(
      tokenAddress,
      false, // Don't force refresh on initial fetch
      tokenCreatedAt,
      actualHoldersCount // Pass current holders count for manual tracking
    );

    // If we have manually tracked data or API data, use it
    if (holdersChartResult.data && !holdersChartResult.error) {
      structuredData.holdersChartData = holdersChartResult.data;

      // If we have actual holders count but cache doesn't have it, update cache
      if (actualHoldersCount !== null && holdersChartResult.manuallyTracked) {
        holdersCacheManager.updateHoldersCount(
          tokenAddress,
          {
            holders: actualHoldersCount,
            count: actualHoldersCount,
            total: actualHoldersCount,
          },
          tokenCreatedAt
        );
      }
    } else {
      // If cache manager returns error/no data, try direct API call as fallback
      // But also initialize manual tracking if we have holders count
      if (actualHoldersCount !== null && actualHoldersCount > 0) {
        // Initialize manual tracking with current holders count
        holdersCacheManager.updateHoldersCount(
          tokenAddress,
          {
            holders: actualHoldersCount,
            count: actualHoldersCount,
            total: actualHoldersCount,
          },
          tokenCreatedAt
        );

        // Get the manually built chart data
        const manualChartResult = await holdersCacheManager.getHoldersChartData(
          tokenAddress,
          false,
          tokenCreatedAt,
          actualHoldersCount // Pass current holders count
        );
        if (manualChartResult.data && !manualChartResult.error) {
          structuredData.holdersChartData = manualChartResult.data;
        }
      }
    }

    // console.log(
    //   `[TOKEN-SCANNER-WS] Successfully fetched structured data for token ${tokenAddress.slice(
    //     0,
    //     8
    //   )}...`
    // );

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
 * Send structured initial data separately as requested
 * @param {string} clientId - Client identifier
 * @param {string} tokenAddress - Token address
 */
const sendStructuredInitialData = async (clientId, tokenAddress) => {
  const client = clients.get(clientId);
  if (!client) return;

  try {
    // console.log(
    //   `[TOKEN-SCANNER-WS] Sending structured initial data for token ${tokenAddress.slice(
    //     0,
    //     8
    //   )}... to client ${clientId}`
    // );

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
        // Keep the structure but update with latest info if available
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
      // console.log(
      //   `[TOKEN-SCANNER-WS] 🔄 Fetching fresh initial data for token ${tokenAddress.slice(
      //     0,
      //     8
      //   )}... (first subscriber)`
      // );
      structuredDataResult = await fetchTokenDataDirect(tokenAddress);
      const fetchTime = Date.now() - startTime;

      // Cache the initial data in token-stream-manager
      if (structuredDataResult.statusCode === 200 && tokenMetadata) {
        tokenMetadata.initialData = structuredDataResult.data;
        tokenMetadata.updateCount = 0;
        // console.log(
        //   `[TOKEN-SCANNER-WS] 💾 Cached initial data for token ${tokenAddress.slice(
        //     0,
        //     8
        //   )}... (fetched in ${fetchTime}ms, now in memory for instant access)`
        // );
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

    // Fetch scan data from cache (fast, non-blocking)
    let scanData = null;
    let scanStatus = null;
    try {
      const cachedScan = await tokenScanner.getScanDataFromCache(tokenAddress);
      if (cachedScan && cachedScan.data) {
        scanData = cachedScan.data;
        scanStatus = {
          status: cachedScan.stale ? "stale" : "completed",
          source: cachedScan.source,
          lastScan: cachedScan.lastScan,
          scanCount: cachedScan.scanCount,
        };
      } else {
        // Check if scan is in progress
        const isScanActive = tokenScanner.isScanActive(tokenAddress);
        scanStatus = {
          status: isScanActive ? "scanning" : "pending",
          source: null,
          lastScan: null,
          scanCount: 0,
        };
      }
    } catch (error) {
      console.error(
        `[TOKEN-SCANNER-WS] Error fetching scan data for init-token:`,
        error.message
      );
      scanStatus = { status: "error", error: error.message };
    }

    // 0. Send complete initial data in one message (init-token)
    // Now includes scanData and scanStatus for immediate display
    client.ws.send(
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
          // Scanner data included in init-token
          scanData,
          scanStatus,
        },
        timestamp: Date.now(),
      })
    );

    // 1. Send initial token info immediately
    if (tokenInfo) {
      client.ws.send(
        JSON.stringify({
          type: "initialTokenInfo",
          tokenAddress,
          data: tokenInfo,
          timestamp: Date.now(),
        })
      );
      // console.log(
      //   `[TOKEN-SCANNER-WS] Sent initial token info for ${tokenAddress.slice(
      //     0,
      //     8
      //   )}...`
      // );
    }

    // 2. Send initial transactions data separately (after a small delay)
    setTimeout(() => {
      if (transactionsData && clients.get(clientId)) {
        client.ws.send(
          JSON.stringify({
            type: "initialTransactionsData",
            tokenAddress,
            data: transactionsData,
            timestamp: Date.now(),
          })
        );
        // console.log(
        //   `[TOKEN-SCANNER-WS] Sent initial transactions data for ${tokenAddress.slice(
        //     0,
        //     8
        //   )}...`
        // );
      }
    }, 200);

    // 3. Send initial stats data separately (after a small delay)
    setTimeout(() => {
      if (statsData && clients.get(clientId)) {
        client.ws.send(
          JSON.stringify({
            type: "initialStatsData",
            tokenAddress,
            data: statsData,
            timestamp: Date.now(),
          })
        );
        // console.log(
        //   `[TOKEN-SCANNER-WS] Sent initial stats data for ${tokenAddress.slice(
        //     0,
        //     8
        //   )}...`
        // );
      }
    }, 300);

    // 4. Send initial top traders data separately (after a small delay)
    setTimeout(() => {
      if (topTradersData && clients.get(clientId)) {
        client.ws.send(
          JSON.stringify({
            type: "initialTopTradersData",
            tokenAddress,
            data: topTradersData,
            timestamp: Date.now(),
          })
        );
        // console.log(
        //   `[TOKEN-SCANNER-WS] Sent initial top traders data for ${tokenAddress.slice(
        //     0,
        //     8
        //   )}...`
        // );
      }
    }, 400);

    // 5. Send initial holders data separately (after a small delay)
    setTimeout(() => {
      if (holdersData && clients.get(clientId)) {
        client.ws.send(
          JSON.stringify({
            type: "initialHoldersData",
            tokenAddress,
            data: holdersData,
            timestamp: Date.now(),
          })
        );
        // console.log(
        //   `[TOKEN-SCANNER-WS] Sent initial holders data for ${tokenAddress.slice(
        //     0,
        //     8
        //   )}...`
        // );
      }
    }, 500);

    // 6. Send initial holders chart data separately (after a small delay)
    // Always send holders chart data if available (even if manually tracked)
    setTimeout(async () => {
      if (clients.get(clientId)) {
        // If we have holdersChartData, send it
        if (holdersChartData) {
          client.ws.send(
            JSON.stringify({
              type: "initialHoldersChartData",
              tokenAddress,
              data: holdersChartData,
              timestamp: Date.now(),
            })
          );
        } else {
          // If no holdersChartData was fetched, try to get it from cache manager
          // This handles the case where API returned nothing but we have manually tracked data
          try {
            const holdersCacheManager = require("./holders-cache-manager.service");
            const tokenCreatedAt =
              tokenInfo?.createdAt ||
              tokenInfo?.pool?.createdAt ||
              tokenInfo?.token?.creation?.created_time ||
              null;

            const cachedChartResult =
              await holdersCacheManager.getHoldersChartData(
                tokenAddress,
                false,
                tokenCreatedAt,
                null // No current holders count available at this point
              );

            if (cachedChartResult.data && !cachedChartResult.error) {
              client.ws.send(
                JSON.stringify({
                  type: "initialHoldersChartData",
                  tokenAddress,
                  data: cachedChartResult.data,
                  timestamp: Date.now(),
                  manuallyTracked: cachedChartResult.manuallyTracked || false,
                })
              );
            }
          } catch (error) {
            console.error(
              `[TOKEN-SCANNER-WS] Error fetching holders chart from cache:`,
              error
            );
          }
        }
      }
    }, 600);
  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error sending structured initial data for ${tokenAddress}:`,
      error
    );

    // Send error message to client
    if (client.ws.readyState === client.ws.OPEN) {
      client.ws.send(
        JSON.stringify({
          type: "error",
          message: "Failed to fetch initial data",
          tokenAddress,
        })
      );
    }
  }
};

/**
 * Generate unique client ID
 * @returns {string} - Unique client identifier
 */
const generateClientId = () => {
  return `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

/**
 * Validate Solana address format
 * @param {string} address - Address to validate
 * @returns {boolean} - Whether address is valid
 */
const isValidSolanaAddress = (address) => {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address);
};

/**
 * Get WebSocket statistics
 * @returns {Object} - Current statistics
 */
const getWebSocketStats = () => {
  return {
    connectedClients: clients.size,
    activeTokens: tokenStreamManager.stats.activeTokens,
    streamManagerStats: tokenStreamManager.getStats(),
    eventStats: tokenScannerEvents.getStats(),
    advancedUpdaterStats: wsTokenUpdater ? wsTokenUpdater.getStats() : null,
    periodicDataStats: periodicTokenDataService.getStats(),
  };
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
 * Handle get watchlist request - fetch user's watchlist via WebSocket
 * This is ULTRA FAST because watchlist data is in-memory
 * @param {string} clientId - Client identifier
 * @param {Object} message - Parsed message with { userId }
 */
const handleGetWatchlist = async (clientId, message) => {
  const client = clients.get(clientId);
  const { userId } = message;

  if (!client) return;

  const startTime = Date.now();
  console.log(
    `[WATCHLIST] 📋 Getting watchlist for user ${userId.slice(0, 8)}...`
  );

  if (!userId) {
    console.log(`[WATCHLIST] ❌ Missing userId in request`);
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Missing userId for watchlist",
      })
    );
    return;
  }

  try {
    // Fetch watchlist from database (same DB as token-scanner-app)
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
        })
      );
      return;
    }

    console.log(
      `[WATCHLIST] 📊 Found ${watchlistTokens.length
      } tokens in watchlist for user ${userId.slice(0, 8)}`
    );

    // Get enriched watchlist data - fetch from DB if not in memory
    const tokenRepo = AppDataSource.getRepository(Token);

    console.log(
      `[WATCHLIST] 🔍 Fetching data for ${watchlistTokens.length} tokens...`
    );
    const fetchStartTime = Date.now();
    const dataSourceStats = { memory: 0, database: 0, service: 0, fallback: 0 };

    const watchlistData = await Promise.all(
      watchlistTokens.map(async (tokenAddress) => {
        // Try to get from memory first (fastest - includes real-time data and percentages)
        const tokenMetadata = tokenStreamManager.activeTokens.get(tokenAddress);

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
            holders: tokenInfo?.holdersCount || holdersData?.length || 0, // Use holdersCount from tokenInfo first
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

          console.log(
            `[WATCHLIST] 📦 Service returned data for ${tokenAddress.slice(
              0,
              8
            )}...:`,
            {
              hasData: !!tokenData,
              hasToken: !!tokenData?.token,
              tokenName: tokenData?.token?.name,
              tokenSymbol: tokenData?.token?.symbol,
            }
          );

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
              holders: tokenData.holders?.total || 0, // Just the count
            };
          } else {
            console.warn(
              `[WATCHLIST] ⚠️ Service data invalid for ${tokenAddress.slice(
                0,
                8
              )}... - hasData: ${!!tokenData}, hasToken: ${!!tokenData?.token}`
            );
          }
        } catch (error) {
          console.error(
            `[WATCHLIST] ❌ Error fetching token ${tokenAddress}:`,
            error
          );
        }

        // Fallback: return minimal data with zero percentages
        dataSourceStats.fallback++;
        console.warn(
          `[WATCHLIST] ⚠️ Using fallback data for token ${tokenAddress.slice(
            0,
            8
          )}...`
        );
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
      })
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
      `[WATCHLIST] ❌ Error getting watchlist for user ${userId.slice(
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
      })
    );
  }
};

/**
 * Get count of connected WebSocket clients
 * @returns {number} Number of connected clients
 */
const getConnectedClientsCount = () => {
  return clients.size;
};

/**
 * Close WebSocket server and all connections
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

    // Close all client connections
    for (const [clientId, client] of clients.entries()) {
      if (client.ws.readyState === client.ws.OPEN) {
        client.ws.close();
      }
    }
    clients.clear();

    // Shutdown stream manager
    tokenStreamManager.shutdown();

    if (wss) {
      wss.close();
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
