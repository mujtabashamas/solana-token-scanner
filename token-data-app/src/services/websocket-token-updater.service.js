// All imports at the top
const { Datastream } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const tokenStreamManager = require("./token-stream-manager.service");
const tokenScannerEvents = require("./event-emitter.service");
const tokenService = require("./token.service");
const tokenAlerts = require("./token-alerts.service");
const { scannerRealtimeBridge } = require("./scanner-realtime-bridge.service");
const { createLogger } = require("../utils/logger");
const {
  handleTransactionData,
  storeTransactionInCache,
  extractHoldersCount,
  logPrimaryUpdate,
  logSnipersUpdate,
  logInsidersUpdate,
  logDevHoldingUpdate,
  logTop10Update,
  logStatsUpdate,
  logHoldersUpdate,
} = require("../utils/update-handlers");

// Initialize logger
const logger = createLogger("WEBSOCKET-TOKEN-UPDATER");

/**
 * Advanced WebSocket-based Token Updater for Token Scanner App
 *
 * This service manages real-time subscriptions for individual token pages
 * Unlike the explorer app which manages token lists, this focuses on detailed token data
 */
class TokenScannerWebSocketUpdater {
  constructor() {
    this.connection = null;
    this.activeSubscriptions = new Map();

    // Connection management
    this.isInitialized = false;
    this.isReconnecting = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;

    // Heartbeat to keep connection alive
    this.heartbeatInterval = null;
    this.lastActivityTime = Date.now();
    this.HEARTBEAT_INTERVAL = 30000; // 30 seconds
    this.ACTIVITY_TIMEOUT = 60000; // 60 seconds without activity triggers reconnect

    // Statistics
    this.stats = {
      totalTokensTracked: 0,
      totalUpdatesReceived: 0,
      connectionActive: false,
      lastUpdateTime: null,
      apiCallsSaved: 0,
      subscriptionTypes: {
        transactions: 0,
        prices: 0,
        stats: 0,
        snipers: 0,
        insiders: 0,
        devHoldings: 0,
        top10: 0,
      },
    };

    logger.info("Token Scanner WebSocket Updater initializing");
  }

  /**
   * Initialize WebSocket connection
   */
  async initialize() {
    if (this.isInitialized) {
      logger.warn("Already initialized");
      return;
    }

    logger.info("Initializing WebSocket connection");

    try {
      await this.createConnection();
      this.startSubscriptionManager();
      this.isInitialized = true;
      this.startStatsLogging();

      logger.info("Successfully initialized");
    } catch (error) {
      logger.error("Failed to initialize", { error: error.message });
      throw error;
    }
  }

  /**
   * Create WebSocket connection
   */
  async createConnection() {
    try {
      const dataStream = new Datastream({
        wsUrl: CONFIG.SOL_TRACKER_WS_URL,
        apiKey: CONFIG.SOL_TRACKER_API_KEY,
      });

      // Connection event handlers
      dataStream.on("connected", () => this.handleConnected());
      dataStream.on("disconnected", () => this.handleDisconnected());
      dataStream.on("error", (error) => this.handleConnectionError(error));

      // Connect to WebSocket
      await dataStream.connect();
      this.connection = dataStream;

      logger.info("Connection ready");
    } catch (error) {
      logger.error("Failed to create connection", { error: error.message });
      throw error;
    }
  }

  /**
   * Handle connection established
   */
  handleConnected() {
    logger.info("Connection established");
    this.stats.connectionActive = true;
    this.reconnectAttempts = 0;
    this.lastActivityTime = Date.now();
    this.startHeartbeat();
  }

  /**
   * Start heartbeat to monitor connection health
   */
  startHeartbeat() {
    // Clear existing heartbeat
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }

    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();
      const timeSinceActivity = now - this.lastActivityTime;

      // If no activity for too long, connection might be stale
      if (timeSinceActivity > this.ACTIVITY_TIMEOUT) {
        logger.warn("No activity detected, connection may be stale", {
          timeSinceActivity: Math.round(timeSinceActivity / 1000) + "s",
          activeSubscriptions: this.activeSubscriptions.size,
        });

        // If we have active subscriptions but no activity, try to reconnect
        if (this.activeSubscriptions.size > 0 && this.stats.connectionActive) {
          logger.info("Triggering reconnection due to inactivity");
          this.stats.connectionActive = false;
          this.handleConnectionReconnect();
        }
      } else if (this.activeSubscriptions.size > 0) {
        logger.debug("Heartbeat check - connection healthy", {
          timeSinceActivity: Math.round(timeSinceActivity / 1000) + "s",
          activeSubscriptions: this.activeSubscriptions.size,
        });
      }
    }, this.HEARTBEAT_INTERVAL);

    logger.info("Heartbeat monitoring started");
  }

  /**
   * Stop heartbeat monitoring
   */
  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  /**
   * Update last activity time (called when we receive any update)
   */
  updateActivity() {
    this.lastActivityTime = Date.now();
  }

  /**
   * Handle connection disconnected
   */
  handleDisconnected() {
    logger.warn("Connection disconnected");
    this.stats.connectionActive = false;
    this.handleConnectionReconnect();
  }

  /**
   * Handle connection error
   * @param {Error} error - Error object
   */
  handleConnectionError(error) {
    logger.error("Connection error", { error: error.message });
    this.handleConnectionReconnect();
  }

  /**
   * Subscribe to comprehensive token updates
   * @param {string} tokenAddress - Token address to subscribe to
   * @returns {boolean} - Success status
   */
  async subscribeToToken(tokenAddress) {
    if (!this.connection || this.activeSubscriptions.has(tokenAddress)) {
      return false;
    }

    try {
      const subscriptions = this.createTokenSubscriptions(tokenAddress);

      // Store all subscriptions
      this.activeSubscriptions.set(tokenAddress, subscriptions);
      this.updateSubscriptionStats(subscriptions, 1);

      logger.info("Subscribed to token", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        subscriptionTypes: Object.keys(subscriptions).join(", "),
      });

      return true;
    } catch (error) {
      logger.error("Failed to subscribe to token", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Create token subscriptions
   * @param {string} tokenAddress - Token address
   * @returns {Object} - Subscription objects
   */
  createTokenSubscriptions(tokenAddress) {
    return {
      // 1. Transaction updates
      transactions: this.connection.subscribe.tx
        .token(tokenAddress)
        .on((transaction) =>
          this.handleTransactionUpdate(tokenAddress, transaction)
        ),

      // 2. Primary pool updates
      primary: this.connection.subscribe
        .token(tokenAddress)
        .primary()
        .on((tokenData) => this.handlePrimaryUpdate(tokenAddress, tokenData)),

      // 3. Snipers updates
      snipers: this.connection.subscribe
        .snipers(tokenAddress)
        .on((sniperData) => this.handleSnipersUpdate(tokenAddress, sniperData)),

      // 4. Insiders updates
      insiders: this.connection.subscribe
        .insiders(tokenAddress)
        .on((insiderData) =>
          this.handleInsidersUpdate(tokenAddress, insiderData)
        ),

      // 5. Developer holdings updates
      devHolding: this.connection.subscribe
        .token(tokenAddress)
        .dev.holding()
        .on((devData) => this.handleDevHoldingUpdate(tokenAddress, devData)),

      // 6. Top 10 holders updates
      top10: this.connection.subscribe
        .token(tokenAddress)
        .top10()
        .on((top10Data) => this.handleTop10Update(tokenAddress, top10Data)),

      // 7. Live stats updates
      stats: this.connection.subscribe.stats
        .token(tokenAddress)
        .on((statsData) => this.handleStatsUpdate(tokenAddress, statsData)),

      // 8. Holders count updates
      holders: this.connection.subscribe
        .holders(tokenAddress)
        .on((holdersData) =>
          this.handleHoldersUpdate(tokenAddress, holdersData)
        ),

      // 9. Metadata updates
      metadata: this.connection.subscribe
        .metadata(tokenAddress)
        .on((metadataData) =>
          this.handleMetadataUpdate(tokenAddress, metadataData)
        ),
    };
  }

  /**
   * Update subscription statistics
   * @param {Object} subscriptions - Subscription objects
   * @param {number} delta - Change amount (+1 or -1)
   */
  updateSubscriptionStats(subscriptions, delta) {
    this.stats.totalTokensTracked += delta;

    Object.keys(subscriptions).forEach((type) => {
      if (this.stats.subscriptionTypes[type] !== undefined) {
        this.stats.subscriptionTypes[type] += delta;
      }
    });
  }

  /**
   * Unsubscribe from token updates
   * @param {string} tokenAddress - Token address to unsubscribe from
   * @returns {boolean} - Success status
   */
  async unsubscribeFromToken(tokenAddress) {
    if (!this.connection || !this.activeSubscriptions.has(tokenAddress)) {
      return false;
    }

    try {
      const subscriptions = this.activeSubscriptions.get(tokenAddress);

      // Unsubscribe from all subscription types
      Object.values(subscriptions).forEach((subscription) => {
        if (subscription && subscription.unsubscribe) {
          subscription.unsubscribe();
        }
      });

      // Update tracking
      this.activeSubscriptions.delete(tokenAddress);
      this.updateSubscriptionStats(subscriptions, -1);

      return true;
    } catch (error) {
      logger.error("Failed to unsubscribe from token", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Handle transaction updates
   * @param {string} tokenAddress - Token address
   * @param {Object} transaction - Transaction data
   */
  handleTransactionUpdate(tokenAddress, transaction) {
    try {
      // Update activity timestamp
      this.updateActivity();

      const tokenMetadata = tokenStreamManager.activeTokens?.get(tokenAddress);

      if (!tokenMetadata) {
        logger.warn("No metadata found for token, skipping storage", {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
        });

        // Still broadcast the transaction (with enrichment if available)
        const enrichedTransaction = scannerRealtimeBridge.enrichTransaction(
          tokenAddress,
          transaction
        );
        this.broadcastUpdate(tokenAddress, "transactionUpdate", enrichedTransaction);

        // Process alerts even without metadata
        tokenAlerts.processTransaction(tokenAddress, transaction);
        return;
      }

      // Handle and enhance transaction data
      let enhancedTransaction = handleTransactionData(
        tokenAddress,
        transaction,
        tokenMetadata
      );

      // Enrich with scanner data (wallet tags)
      enhancedTransaction = scannerRealtimeBridge.enrichTransaction(
        tokenAddress,
        enhancedTransaction
      );

      // Check if this is a large trade and mark it
      const isLargeTrade = scannerRealtimeBridge.isLargeTrade(transaction, tokenAddress);
      if (isLargeTrade) {
        enhancedTransaction.isLargeTrade = true;
        
        // Trigger whale status update for large trades
        scannerRealtimeBridge.handleTransactionForWhaleUpdate(tokenAddress, transaction);
      }

      // Store in cache
      storeTransactionInCache(tokenMetadata, enhancedTransaction, tokenAddress);

      // Process transaction for alerts (whale activity, etc.)
      tokenAlerts.processTransaction(tokenAddress, enhancedTransaction);

      // Broadcast update
      this.broadcastUpdate(
        tokenAddress,
        "transactionUpdate",
        enhancedTransaction
      );

      // Check for fresh wallet (async, debounced)
      scannerRealtimeBridge.handleTransactionForFreshWallet(
        tokenAddress,
        transaction,
        this.checkWalletAge?.bind(this)
      );

      this.updateStats();
    } catch (error) {
      logger.error("Error handling transaction update", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }

  /**
   * Handle primary pool updates
   * @param {string} tokenAddress - Token address
   * @param {Object} tokenData - Token data
   */
  handlePrimaryUpdate(tokenAddress, tokenData) {
    try {
      // Update activity timestamp
      this.updateActivity();

      logPrimaryUpdate(tokenAddress, tokenData);

      // Process alerts (migration, liquidity, risks, price movements)
      tokenAlerts.processPrimaryUpdate(tokenAddress, tokenData);

      // Broadcast the full primary update
      this.broadcastUpdate(tokenAddress, "primaryUpdate", tokenData);

      // Also broadcast a simplified priceUpdate for chart components
      // Extract price from various possible formats
      let priceUsd = null;
      if (tokenData.price?.usd !== undefined) {
        priceUsd = parseFloat(tokenData.price.usd);
      } else if (tokenData.priceUsd !== undefined) {
        priceUsd = parseFloat(tokenData.priceUsd);
      } else if (typeof tokenData.price === "number") {
        priceUsd = tokenData.price;
      }

      if (priceUsd !== null && !isNaN(priceUsd)) {
        this.broadcastUpdate(tokenAddress, "priceUpdate", {
          price: priceUsd,
          poolId: tokenData.poolId || tokenData.pool,
          volume: tokenData.volume || 0,
          timestamp: Date.now(),
        });
      }

      // Update chart cache if available
      if (tokenData.price && tokenData.poolId) {
        try {
          const chartCacheManager = require("./chart-cache-manager.service");
          chartCacheManager.updateChartWithPrice(
            tokenAddress,
            tokenData.poolId,
            {
              price: tokenData.price,
              volume: tokenData.volume || 0,
            }
          );
        } catch (error) {
          // Chart cache manager might not be available, ignore
        }
      }

      this.updateStats();
    } catch (error) {
      logger.error("Error handling primary update", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }

  /**
   * Handle snipers updates
   * @param {string} tokenAddress - Token address
   * @param {Object} sniperData - Sniper data
   */
  handleSnipersUpdate(tokenAddress, sniperData) {
    try {
      this.updateActivity();
      logSnipersUpdate(tokenAddress, sniperData);

      // Update scanner bridge with new snipers
      if (sniperData && Array.isArray(sniperData.snipers)) {
        scannerRealtimeBridge.handleLiveSniperUpdate(tokenAddress, sniperData.snipers);
      }

      // Process alerts for sniper activity
      tokenAlerts.processSnipersUpdate(tokenAddress, sniperData);

      this.broadcastUpdate(tokenAddress, "snipers", sniperData);
      this.updateStats();
    } catch (error) {
      logger.error("Error handling snipers update", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }

  /**
   * Handle insiders updates
   * @param {string} tokenAddress - Token address
   * @param {Object} insiderData - Insider data
   */
  handleInsidersUpdate(tokenAddress, insiderData) {
    try {
      this.updateActivity();
      logInsidersUpdate(tokenAddress, insiderData);

      // Update scanner bridge with new insiders
      if (insiderData && Array.isArray(insiderData.insiders)) {
        scannerRealtimeBridge.handleLiveInsiderUpdate(tokenAddress, insiderData.insiders);
      }

      // Process alerts for insider activity
      tokenAlerts.processInsidersUpdate(tokenAddress, insiderData);

      this.broadcastUpdate(tokenAddress, "insiders", insiderData);
      this.updateStats();
    } catch (error) {
      logger.error("Error handling insiders update", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }

  /**
   * Handle developer holdings updates
   * @param {string} tokenAddress - Token address
   * @param {Object} devData - Developer data
   */
  handleDevHoldingUpdate(tokenAddress, devData) {
    try {
      this.updateActivity();
      logDevHoldingUpdate(tokenAddress, devData);

      // Process alerts for dev wallet activity
      tokenAlerts.processDevUpdate(tokenAddress, devData);

      this.broadcastUpdate(tokenAddress, "devHolding", devData);
      this.updateStats();
    } catch (error) {
      logger.error("Error handling dev holding update", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }

  /**
   * Handle top 10 holders updates
   * @param {string} tokenAddress - Token address
   * @param {Object} top10Data - Top 10 data
   */
  handleTop10Update(tokenAddress, top10Data) {
    try {
      this.updateActivity();
      logTop10Update(tokenAddress, top10Data);
      this.broadcastUpdate(tokenAddress, "top10Update", top10Data);
      this.updateStats();
    } catch (error) {
      logger.error("Error handling top 10 update", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }

  /**
   * Handle stats updates
   * @param {string} tokenAddress - Token address
   * @param {Object} statsData - Stats data
   */
  handleStatsUpdate(tokenAddress, statsData) {
    try {
      this.updateActivity();
      logStatsUpdate(tokenAddress, statsData);
      this.broadcastUpdate(tokenAddress, "statsUpdate", statsData);
      this.updateStats();
    } catch (error) {
      logger.error("Error handling stats update", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }

  /**
   * Handle holders count updates
   * @param {string} tokenAddress - Token address
   * @param {Object} holdersData - Holders count data
   */
  async handleHoldersUpdate(tokenAddress, holdersData) {
    try {
      this.updateActivity();
      logHoldersUpdate(tokenAddress, holdersData);

      const actualHoldersCount = extractHoldersCount(holdersData);

      // Update cache manager with holders count
      if (actualHoldersCount !== null) {
        try {
          const holdersCacheManager = require("./holders-cache-manager.service");

          // Get token creation time for proper tracking
          const tokenInfo = await tokenService.fetchTokenData(
            tokenAddress,
            null
          );
          const tokenCreatedAt =
            tokenInfo?.data?.createdAt ||
            tokenInfo?.data?.pool?.createdAt ||
            tokenInfo?.data?.token?.creation?.created_time ||
            null;

          holdersCacheManager.updateHoldersCount(
            tokenAddress,
            {
              holders: actualHoldersCount,
              count: actualHoldersCount,
              total: actualHoldersCount,
            },
            tokenCreatedAt
          );

          // If we're manually tracking, get the chart data and broadcast immediately
          // This ensures real-time updates for new tokens before API data is available
          const chartResult = await holdersCacheManager.getHoldersChartData(
            tokenAddress,
            false,
            tokenCreatedAt,
            actualHoldersCount // Pass current holders count
          );

          if (
            chartResult.data &&
            !chartResult.error &&
            chartResult.manuallyTracked
          ) {
            // We're manually tracking - broadcast immediately
            this.broadcastUpdate(
              tokenAddress,
              "holdersChartUpdate",
              chartResult.data
            );
            logger.debug("Broadcasted manually tracked holders chart", {
              tokenAddress: tokenAddress.slice(0, 8) + "...",
              current: chartResult.data.current,
              manuallyTracked: true,
            });
          }
        } catch (error) {
          logger.error("Error updating holders cache", {
            tokenAddress: tokenAddress.slice(0, 8) + "...",
            error: error.message,
          });
        }
      }

      // Fetch and broadcast holders chart data (will use cache if available)
      await this.fetchAndBroadcastHoldersChart(
        tokenAddress,
        actualHoldersCount
      );

      // Broadcast holders count update
      if (actualHoldersCount !== null) {
        this.broadcastUpdate(tokenAddress, "holdersUpdate", {
          total: actualHoldersCount,
          count: actualHoldersCount,
        });
      }

      // ALWAYS trigger periodic service to fetch detailed holders and top traders data
      // This ensures we get fresh data on every holders update (not just when count changes)
      logger.debug("📢 Emitting holdersChanged event (every update)", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        holdersCount: actualHoldersCount,
      });
      tokenScannerEvents.emitHoldersChanged({
        tokenAddress,
        holdersCount: actualHoldersCount,
      });

      this.updateStats();
    } catch (error) {
      logger.error("Error handling holders update", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }

  /**
   * Handle metadata updates
   * @param {string} tokenAddress - Token address
   * @param {Object} metadataData - Metadata data
   */
  handleMetadataUpdate(tokenAddress, metadataData) {
    try {
      logger.info("Metadata update", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        name: metadataData.name,
        symbol: metadataData.symbol,
        hasImage: !!metadataData.image,
      });

      this.broadcastUpdate(tokenAddress, "metadataUpdate", metadataData);
      this.updateStats();
    } catch (error) {
      logger.error("Error handling metadata update", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }

  /**
   * Fetch and broadcast holders chart data
   * @param {string} tokenAddress - Token address
   * @param {number} actualHoldersCount - Actual holders count
   */
  async fetchAndBroadcastHoldersChart(tokenAddress, actualHoldersCount) {
    try {
      // Get token creation time
      const tokenInfo = await tokenService.fetchTokenData(tokenAddress, null);
      const tokenCreatedAt =
        tokenInfo?.data?.createdAt ||
        tokenInfo?.data?.pool?.createdAt ||
        tokenInfo?.data?.token?.creation?.created_time ||
        null;

      // Use cache manager - it handles manual tracking for new tokens
      const holdersCacheManager = require("./holders-cache-manager.service");

      // Update cache with latest holders count first (for manual tracking)
      if (actualHoldersCount !== null) {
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

      // Get holders chart data from cache manager (will use manual tracking if API has no data)
      const holdersChartResult = await holdersCacheManager.getHoldersChartData(
        tokenAddress,
        false, // Don't force refresh - use cache if fresh
        tokenCreatedAt,
        actualHoldersCount // Pass current holders count for manual tracking
      );

      // Always broadcast if we have data (even if manually tracked)
      if (holdersChartResult.data && !holdersChartResult.error) {
        logger.debug("Broadcasting holders chart update", {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
          current: holdersChartResult.data.current,
          frames: Object.keys(holdersChartResult.data.frames || {}).length,
          manuallyTracked: holdersChartResult.manuallyTracked || false,
          cached: holdersChartResult.cached || false,
        });

        this.broadcastUpdate(
          tokenAddress,
          "holdersChartUpdate",
          holdersChartResult.data
        );
      } else {
        // If cache manager has no data, try direct API call as fallback
        const tokenDataAPI = require("./token-data-api.service");
        const apiChartResult = await tokenDataAPI.fetchHoldersChartData(
          tokenAddress,
          tokenCreatedAt,
          actualHoldersCount
        );

        if (apiChartResult.statusCode === 200 && apiChartResult.data) {
          logger.debug("Broadcasting holders chart update (from API)", {
            tokenAddress: tokenAddress.slice(0, 8) + "...",
            current: apiChartResult.data.current,
            frames: Object.keys(apiChartResult.data.frames || {}).length,
          });

          this.broadcastUpdate(
            tokenAddress,
            "holdersChartUpdate",
            apiChartResult.data
          );
        }
      }
    } catch (error) {
      logger.error("Error fetching holders chart", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }

  /**
   * Broadcast update to stream manager and emit event
   * @param {string} tokenAddress - Token address
   * @param {string} type - Update type
   * @param {Object} data - Update data
   */
  broadcastUpdate(tokenAddress, type, data) {
    // Update stream manager
    tokenStreamManager.updateTokenData(tokenAddress, {
      type,
      data,
      timestamp: Date.now(),
    });

    // Emit event
    // logger.info("Emitting tokenUpdate event", {
    //   tokenAddress: tokenAddress.slice(0, 8) + "...",
    //   type,
    // });
    tokenScannerEvents.emitTokenUpdate({
      tokenAddress,
      type,
      data,
    });
  }

  /**
   * Update internal statistics
   */
  updateStats() {
    this.stats.totalUpdatesReceived++;
    this.stats.lastUpdateTime = Date.now();
    this.stats.apiCallsSaved++;
  }

  /**
   * Handle connection reconnection
   */
  async handleConnectionReconnect() {
    if (this.isReconnecting) {
      return;
    }

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      logger.error("Max reconnect attempts reached", {
        attempts: this.reconnectAttempts,
      });
      this.stats.connectionActive = false;
      return;
    }

    this.isReconnecting = true;
    this.reconnectAttempts++;

    const delay = Math.min(
      1000 * Math.pow(2, this.reconnectAttempts - 1),
      30000
    );

    logger.info("Reconnecting", {
      attempt: this.reconnectAttempts,
      maxAttempts: this.maxReconnectAttempts,
      delayMs: delay,
    });

    setTimeout(async () => {
      try {
        if (this.connection) {
          try {
            this.connection.disconnect();
          } catch (err) {
            // Ignore disconnect errors
          }
        }

        await this.createConnection();
        await this.resubscribeAllTokens();

        this.isReconnecting = false;
        logger.info("Successfully reconnected");
      } catch (error) {
        logger.error("Reconnection failed", { error: error.message });
        this.isReconnecting = false;
        this.handleConnectionReconnect();
      }
    }, delay);
  }

  /**
   * Resubscribe to all tokens after reconnection
   */
  async resubscribeAllTokens() {
    const tokensToResubscribe = Array.from(this.activeSubscriptions.keys());

    logger.info("Resubscribing to tokens", {
      count: tokensToResubscribe.length,
    });

    // Clear old subscriptions
    this.activeSubscriptions.clear();
    this.stats.totalTokensTracked = 0;

    // Reset subscription type counts
    Object.keys(this.stats.subscriptionTypes).forEach((type) => {
      this.stats.subscriptionTypes[type] = 0;
    });

    // Resubscribe
    for (const tokenAddress of tokensToResubscribe) {
      await this.subscribeToToken(tokenAddress);
    }
  }

  /**
   * Start subscription management
   */
  startSubscriptionManager() {
    setInterval(() => {
      this.syncWithActiveTokens();
    }, 30000);

    logger.info("Subscription manager started");
  }

  /**
   * Sync subscriptions with active tokens from stream manager
   */
  async syncWithActiveTokens() {
    try {
      const activeTokens = tokenStreamManager.getActiveTokens();
      const currentSubscriptions = new Set(this.activeSubscriptions.keys());

      let newSubscriptions = 0;
      let removedSubscriptions = 0;

      // Subscribe to new active tokens
      for (const tokenAddress of activeTokens) {
        if (!currentSubscriptions.has(tokenAddress)) {
          if (await this.subscribeToToken(tokenAddress)) {
            newSubscriptions++;
          }
        }
      }

      // Unsubscribe from inactive tokens
      const activeTokensSet = new Set(activeTokens);
      for (const tokenAddress of currentSubscriptions) {
        if (!activeTokensSet.has(tokenAddress)) {
          if (await this.unsubscribeFromToken(tokenAddress)) {
            removedSubscriptions++;
          }
        }
      }

      if (newSubscriptions > 0 || removedSubscriptions > 0) {
        logger.info("Subscription sync complete", {
          added: newSubscriptions,
          removed: removedSubscriptions,
          active: this.stats.totalTokensTracked,
        });
      }
    } catch (error) {
      logger.error("Error syncing subscriptions", { error: error.message });
    }
  }

  /**
   * Start periodic statistics logging
   */
  startStatsLogging() {
    setInterval(() => {
      const subscriptionDetails = Object.entries(this.stats.subscriptionTypes)
        .map(([type, count]) => `${type}:${count}`)
        .join(" ");

      logger.info("WebSocket Updater Stats", {
        tokens: this.stats.totalTokensTracked,
        subscriptions: subscriptionDetails,
        updates: this.stats.totalUpdatesReceived,
        apiCallsSaved: this.stats.apiCallsSaved,
        connectionActive: this.stats.connectionActive,
      });
    }, 60000); // Every minute
  }

  /**
   * Get current statistics
   * @returns {Object} - Current statistics
   */
  getStats() {
    return {
      ...this.stats,
      activeTokens: Array.from(this.activeSubscriptions.keys()),
      subscriptionDetails: Object.fromEntries(
        Array.from(this.activeSubscriptions.entries()).map(
          ([tokenAddress, subs]) => [tokenAddress, Object.keys(subs)]
        )
      ),
    };
  }

  /**
   * Gracefully shutdown
   */
  async shutdown() {
    logger.info("Shutting down");

    try {
      // Stop heartbeat
      this.stopHeartbeat();

      // Unsubscribe from all tokens
      const tokens = Array.from(this.activeSubscriptions.keys());
      for (const tokenAddress of tokens) {
        await this.unsubscribeFromToken(tokenAddress);
      }

      // Close connection
      if (this.connection) {
        this.connection.disconnect();
        logger.info("Connection closed");
      }

      // Clear data
      this.connection = null;
      this.activeSubscriptions.clear();
      this.isInitialized = false;

      logger.info("Shutdown complete");
    } catch (error) {
      logger.error("Error during shutdown", { error: error.message });
    }
  }
}

module.exports = TokenScannerWebSocketUpdater;
