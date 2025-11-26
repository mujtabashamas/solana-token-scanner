// All imports at the top
const tokenScannerEvents = require("./event-emitter.service");
const { formatNumber } = require("../utils/formatters");
const { isWebSocketOpen } = require("../utils/websocket-helpers");
const { createLogger } = require("../utils/logger");

// Initialize logger
const logger = createLogger("TOKEN-STREAM-MANAGER");

/**
 * Token Stream Manager for Token Scanner App
 * Manages active token subscriptions and WebSocket connections
 * Unlike the explorer app, this manages individual token page data streams
 */
class TokenStreamManager {
  constructor() {
    // Track active tokens being watched
    this.activeTokens = new Map(); // tokenAddress -> { clients: Set, lastUpdate: timestamp, data: tokenData }

    // Track WebSocket clients
    this.clients = new Map(); // clientId -> { ws: WebSocket, tokens: Set }

    // Statistics
    this.stats = {
      activeTokens: 0,
      connectedClients: 0,
      totalRequests: 0,
      lastActivity: null,
    };

    // Cleanup interval for inactive tokens
    this.cleanupInterval = null;
    
    // Track scheduled token removals to prevent duplicates
    this.scheduledRemovals = new Map(); // tokenAddress -> timeoutId

    this.startCleanupProcess();

    logger.info("Token Stream Manager initialized");
  }

  /**
   * Add a token to the active stream
   * @param {string} tokenAddress - Token address to track
   * @param {Object} initialData - Initial token data (optional)
   * @returns {boolean} - Whether token was added (false if already exists)
   */
  addToken(tokenAddress, initialData = null) {
    if (this.activeTokens.has(tokenAddress)) {
      // Update last access time
      const tokenInfo = this.activeTokens.get(tokenAddress);
      tokenInfo.lastUpdate = Date.now();
      return false;
    }

    this.activeTokens.set(tokenAddress, {
      clients: new Set(),
      lastUpdate: Date.now(),
      data: initialData,
      subscriptionActive: false,
    });

    this.stats.activeTokens++;
    this.stats.lastActivity = Date.now();

    logger.info(`Added token to active stream`, {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      totalTokens: this.stats.activeTokens,
    });

    // Emit event for potential WebSocket subscription
    tokenScannerEvents.emitTokenDataRequest({ tokenAddress, initialData });

    return true;
  }

  /**
   * Remove a token from the active stream
   * @param {string} tokenAddress - Token address to remove
   * @returns {boolean} - Whether token was removed
   */
  removeToken(tokenAddress) {
    if (!this.activeTokens.has(tokenAddress)) {
      return false;
    }

    const tokenInfo = this.activeTokens.get(tokenAddress);

    // Cancel any scheduled removal
    this.cancelScheduledRemoval(tokenAddress);

    // Notify all clients watching this token
    for (const clientId of tokenInfo.clients) {
      const client = this.clients.get(clientId);
      if (client) {
        client.tokens.delete(tokenAddress);
      }
    }

    this.activeTokens.delete(tokenAddress);
    this.stats.activeTokens--;

    logger.info(`Removed token from active stream`, {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      totalTokens: this.stats.activeTokens,
    });

    return true;
  }

  /**
   * Subscribe a client to a token's updates
   * @param {string} clientId - Client identifier
   * @param {WebSocket} ws - WebSocket connection
   * @param {string} tokenAddress - Token address to subscribe to
   * @returns {boolean} - Success status
   */
  subscribeClientToToken(clientId, ws, tokenAddress) {
    // Ensure token is in active stream
    if (!this.activeTokens.has(tokenAddress)) {
      this.addToken(tokenAddress);
    } else {
      // Cancel any scheduled removal if token is being resubscribed
      this.cancelScheduledRemoval(tokenAddress);
    }

    // Ensure client is tracked
    if (!this.clients.has(clientId)) {
      this.clients.set(clientId, {
        ws,
        tokens: new Set(),
      });
      this.stats.connectedClients++;
    }

    const tokenInfo = this.activeTokens.get(tokenAddress);
    const clientInfo = this.clients.get(clientId);

    // Add client to token's subscriber list
    tokenInfo.clients.add(clientId);
    clientInfo.tokens.add(tokenAddress);

    return true;
  }

  /**
   * Unsubscribe a client from a token's updates
   * @param {string} clientId - Client identifier
   * @param {string} tokenAddress - Token address to unsubscribe from
   * @returns {boolean} - Success status
   */
  unsubscribeClientFromToken(clientId, tokenAddress) {
    const tokenInfo = this.activeTokens.get(tokenAddress);
    const clientInfo = this.clients.get(clientId);

    if (!tokenInfo || !clientInfo) {
      return false;
    }

    tokenInfo.clients.delete(clientId);
    clientInfo.tokens.delete(tokenAddress);

    logger.info(`Client unsubscribed from token`, {
      clientId,
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      remainingClients: tokenInfo.clients.size,
    });

    // If no clients are watching this token, schedule removal
    if (tokenInfo.clients.size === 0) {
      this.scheduleTokenRemoval(tokenAddress);
    }

    return true;
  }

  /**
   * Schedule token removal after grace period
   * @param {string} tokenAddress - Token address
   */
  scheduleTokenRemoval(tokenAddress) {
    // Cancel existing scheduled removal if any
    if (this.scheduledRemovals.has(tokenAddress)) {
      clearTimeout(this.scheduledRemovals.get(tokenAddress));
      this.scheduledRemovals.delete(tokenAddress);
    }

    logger.info(`No clients watching token - scheduling removal`, {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      gracePeriod: "10 minutes",
    });

    const timeoutId = setTimeout(() => {
      this.scheduledRemovals.delete(tokenAddress);
      const currentTokenInfo = this.activeTokens.get(tokenAddress);
      if (currentTokenInfo && currentTokenInfo.clients.size === 0) {
        logger.info(`Removing token after grace period`, {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
        });
        this.removeToken(tokenAddress);
      } else if (currentTokenInfo) {
        logger.info(`Token kept alive - clients reconnected`, {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
          clients: currentTokenInfo.clients.size,
        });
      }
    }, 10 * 60 * 1000); // 10 minute grace period

    this.scheduledRemovals.set(tokenAddress, timeoutId);
  }

  /**
   * Cancel scheduled token removal (if token gets resubscribed)
   * @param {string} tokenAddress - Token address
   */
  cancelScheduledRemoval(tokenAddress) {
    if (this.scheduledRemovals.has(tokenAddress)) {
      clearTimeout(this.scheduledRemovals.get(tokenAddress));
      this.scheduledRemovals.delete(tokenAddress);
      logger.debug(`Cancelled scheduled removal for token`, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });
    }
  }

  /**
   * Remove a client and all its subscriptions
   * @param {string} clientId - Client identifier
   * @returns {boolean} - Success status
   */
  removeClient(clientId) {
    const clientInfo = this.clients.get(clientId);
    if (!clientInfo) {
      return false;
    }

    // Unsubscribe from all tokens
    for (const tokenAddress of clientInfo.tokens) {
      this.unsubscribeClientFromToken(clientId, tokenAddress);
    }

    this.clients.delete(clientId);
    this.stats.connectedClients--;

    logger.info(`Removed client`, {
      clientId,
      remainingClients: this.stats.connectedClients,
    });

    return true;
  }

  /**
   * Update token data and broadcast to subscribers
   * @param {string} tokenAddress - Token address
   * @param {Object} newData - Updated token data (should include type, data, timestamp)
   */
  updateTokenData(tokenAddress, newData) {
    const tokenInfo = this.activeTokens.get(tokenAddress);
    if (!tokenInfo) {
      return;
    }

    // Track update count and store latest update
    tokenInfo.updateCount = (tokenInfo.updateCount || 0) + 1;
    tokenInfo.lastUpdateData = newData;
    tokenInfo.data = newData;
    tokenInfo.lastUpdate = Date.now();

    // Transform and merge updates with cached data
    const broadcastData = this.transformUpdateData(tokenInfo, newData);

    // Broadcast to all subscribed clients
    const result = this.broadcastUpdate(
      tokenInfo,
      tokenAddress,
      newData.type,
      broadcastData,
      newData.timestamp
    );

    // Clean up dead clients
    for (const clientId of result.deadClients) {
      this.removeClient(clientId);
    }

    // Note: Event emission is handled by websocket-token-updater.service.js
    // to avoid duplicate broadcasts
  }

  /**
   * Transform update data based on type
   * @param {Object} tokenInfo - Token info from activeTokens
   * @param {Object} newData - New update data
   * @returns {Object} - Transformed data for broadcasting
   */
  transformUpdateData(tokenInfo, newData) {
    let broadcastData = newData.data || newData;

    if (!tokenInfo.initialData?.tokenInfo) {
      return broadcastData;
    }

    const updateData = newData.data;
    const cachedTokenInfo = tokenInfo.initialData.tokenInfo;

    switch (newData.type) {
      case "primaryUpdate":
        return this.transformPrimaryUpdate(cachedTokenInfo, updateData);

      case "snipers":
        return this.transformSnipersUpdate(cachedTokenInfo, updateData);

      case "insiders":
        return this.transformInsidersUpdate(cachedTokenInfo, updateData);

      case "devHolding":
        return this.transformDevHoldingUpdate(cachedTokenInfo, updateData);

      case "top10Update":
        return this.transformTop10Update(cachedTokenInfo, updateData);

      default:
        return broadcastData;
    }
  }

  /**
   * Transform primary update data
   * @param {Object} cachedTokenInfo - Cached token info
   * @param {Object} updateData - Update data
   * @returns {Object} - Transformed data
   */
  transformPrimaryUpdate(cachedTokenInfo, updateData) {
    const transformedData = { ...updateData };

    // Update market cap
    if (updateData.marketCap?.usd !== undefined) {
      const newValue = parseFloat(updateData.marketCap.usd);
      const oldValue = cachedTokenInfo.marketCap?.value || 0;
      const formattedMarketCap = {
        displayValue: formatNumber(newValue),
        value: newValue,
        change: oldValue
          ? Math.round(((newValue - oldValue) / oldValue) * 100)
          : 0,
      };
      cachedTokenInfo.marketCap = formattedMarketCap;
      transformedData.marketCap = formattedMarketCap;
    }

    // Update price
    if (updateData.price?.usd !== undefined) {
      const newValue = parseFloat(updateData.price.usd);
      const oldValue = cachedTokenInfo.price?.value || 0;
      const formattedPrice = {
        displayValue: formatNumber(newValue),
        value: newValue,
        change: oldValue
          ? Math.round(((newValue - oldValue) / oldValue) * 100)
          : 0,
      };
      cachedTokenInfo.priceInUsd = {
        displayValue: formatNumber(newValue),
        value: newValue,
      };
      cachedTokenInfo.price = formattedPrice;
      transformedData.price = formattedPrice;
    }

    // Update liquidity
    if (updateData.liquidity?.usd !== undefined) {
      const newValue = parseFloat(updateData.liquidity.usd);
      const formattedLiquidity = {
        displayValue: formatNumber(newValue),
        value: newValue,
      };
      cachedTokenInfo.liquidity = formattedLiquidity;
      transformedData.liquidity = formattedLiquidity;
    }

    // Update volume
    if (updateData.volume !== undefined) {
      const newValue = parseFloat(updateData.volume);
      const formattedVolume = {
        displayValue: formatNumber(newValue),
        value: newValue,
      };
      cachedTokenInfo.volume = formattedVolume;
      transformedData.volume = formattedVolume;
    }

    // Update lpBurn if present
    if (updateData.lpBurn !== undefined) {
      cachedTokenInfo.lpBurn = updateData.lpBurn;
      if (cachedTokenInfo.pool) {
        cachedTokenInfo.pool.lpBurn = updateData.lpBurn;
      }
    }

    return transformedData;
  }

  /**
   * Transform snipers update data
   * @param {Object} cachedTokenInfo - Cached token info
   * @param {Object} updateData - Update data
   * @returns {Object} - Update data
   */
  transformSnipersUpdate(cachedTokenInfo, updateData) {
    if (
      updateData.percentage !== undefined ||
      updateData.amount !== undefined
    ) {
      const snipersData = {
        totalPercentage: updateData.percentage || 0,
        amount: updateData.amount || 0,
      };
      cachedTokenInfo.snipers = snipersData;
      if (cachedTokenInfo.risk) {
        cachedTokenInfo.risk.snipers = snipersData;
      }
    }
    return updateData;
  }

  /**
   * Transform insiders update data
   * @param {Object} cachedTokenInfo - Cached token info
   * @param {Object} updateData - Update data
   * @returns {Object} - Update data
   */
  transformInsidersUpdate(cachedTokenInfo, updateData) {
    if (
      updateData.percentage !== undefined ||
      updateData.amount !== undefined
    ) {
      const insidersData = {
        totalPercentage: updateData.percentage || 0,
        amount: updateData.amount || 0,
      };
      cachedTokenInfo.insiders = insidersData;
      if (cachedTokenInfo.risk) {
        cachedTokenInfo.risk.insiders = insidersData;
      }
    }
    return updateData;
  }

  /**
   * Transform dev holding update data
   * @param {Object} cachedTokenInfo - Cached token info
   * @param {Object} updateData - Update data
   * @returns {Object} - Update data
   */
  transformDevHoldingUpdate(cachedTokenInfo, updateData) {
    if (updateData.percentage !== undefined) {
      cachedTokenInfo.devHoldings = updateData.percentage;
      cachedTokenInfo.devHoldingsPercentage = updateData.percentage;
    }
    return updateData;
  }

  /**
   * Transform top 10 update data
   * @param {Object} cachedTokenInfo - Cached token info
   * @param {Object} updateData - Update data
   * @returns {Object} - Update data
   */
  transformTop10Update(cachedTokenInfo, updateData) {
    if (updateData.totalPercentage !== undefined) {
      cachedTokenInfo.topTenHoldersPercentage = updateData.totalPercentage;
    }
    if (updateData.holders && Array.isArray(updateData.holders)) {
      cachedTokenInfo.topHoldersDetails = updateData.holders;
    }
    return updateData;
  }

  /**
   * Broadcast update to all subscribed clients
   * @param {Object} tokenInfo - Token info
   * @param {string} tokenAddress - Token address
   * @param {string} type - Update type
   * @param {Object} data - Data to broadcast
   * @param {number} timestamp - Timestamp
   * @returns {Object} - { successCount, deadClients }
   */
  broadcastUpdate(tokenInfo, tokenAddress, type, data, timestamp) {
    const message = JSON.stringify({
      type: type || "tokenUpdate",
      tokenAddress,
      data,
      timestamp: timestamp || Date.now(),
    });

    let successCount = 0;
    const deadClients = new Set();

    for (const clientId of tokenInfo.clients) {
      const clientInfo = this.clients.get(clientId);
      if (!clientInfo || !clientInfo.ws) {
        deadClients.add(clientId);
        continue;
      }

      try {
        if (isWebSocketOpen(clientInfo.ws)) {
          clientInfo.ws.send(message);
          successCount++;
        } else {
          deadClients.add(clientId);
        }
      } catch (error) {
        logger.error(`Error sending to client`, {
          clientId,
          error: error.message,
        });
        deadClients.add(clientId);
      }
    }

    return { successCount, deadClients };
  }

  /**
   * Get current token data
   * @param {string} tokenAddress - Token address
   * @returns {Object|null} - Token data or null if not found
   */
  getTokenData(tokenAddress) {
    const tokenInfo = this.activeTokens.get(tokenAddress);
    return tokenInfo ? tokenInfo.data : null;
  }

  /**
   * Get list of active tokens
   * @returns {Array} - Array of token addresses
   */
  getActiveTokens() {
    return Array.from(this.activeTokens.keys());
  }

  /**
   * Get clients watching a specific token
   * @param {string} tokenAddress - Token address
   * @returns {Set} - Set of client IDs
   */
  getTokenClients(tokenAddress) {
    const tokenInfo = this.activeTokens.get(tokenAddress);
    return tokenInfo ? tokenInfo.clients : new Set();
  }

  /**
   * Start cleanup process for inactive tokens
   */
  startCleanupProcess() {
    this.cleanupInterval = setInterval(() => {
      this.cleanupInactiveTokens();
    }, 30000); // Run every 30 seconds

    logger.info("Cleanup process started - checking every 30 seconds");
  }

  /**
   * Clean up inactive tokens
   * Only removes tokens that have no clients AND haven't been updated recently
   */
  cleanupInactiveTokens() {
    const now = Date.now();
    const inactiveTokens = [];
    const INACTIVE_THRESHOLD = 10 * 60 * 1000; // 10 minutes

    for (const [tokenAddress, tokenInfo] of this.activeTokens.entries()) {
      // Only remove if:
      // 1. No clients are watching it
      // 2. Hasn't been updated in the threshold time
      if (
        tokenInfo.clients.size === 0 &&
        now - tokenInfo.lastUpdate > INACTIVE_THRESHOLD
      ) {
        inactiveTokens.push(tokenAddress);
        logger.info(`Token marked for removal - no clients and inactive`, {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
          inactiveMinutes: Math.floor((now - tokenInfo.lastUpdate) / 60000),
        });
      }
    }

    for (const tokenAddress of inactiveTokens) {
      // Cancel scheduled removal if exists (cleanup will handle it)
      this.cancelScheduledRemoval(tokenAddress);
      this.removeToken(tokenAddress);
    }

    if (inactiveTokens.length > 0) {
      logger.info(`Cleaned up inactive tokens`, {
        count: inactiveTokens.length,
      });
    }
  }

  /**
   * Stop cleanup process
   */
  stopCleanupProcess() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
      logger.info("Cleanup process stopped");
    }

    // Clear all scheduled removals
    for (const [tokenAddress, timeoutId] of this.scheduledRemovals.entries()) {
      clearTimeout(timeoutId);
    }
    this.scheduledRemovals.clear();
  }

  /**
   * Get current statistics
   * @returns {Object} - Current statistics
   */
  getStats() {
    return {
      ...this.stats,
      activeTokensDetails: Array.from(this.activeTokens.entries()).map(
        ([tokenAddress, info]) => ({
          tokenAddress,
          clientCount: info.clients.size,
          lastUpdate: info.lastUpdate,
          hasData: !!info.data,
        })
      ),
      clientsDetails: Array.from(this.clients.entries()).map(
        ([clientId, info]) => ({
          clientId,
          tokenCount: info.tokens.size,
          tokens: Array.from(info.tokens),
        })
      ),
    };
  }

  /**
   * Shutdown the stream manager
   */
  shutdown() {
    this.stopCleanupProcess();
    this.activeTokens.clear();
    this.clients.clear();
    this.stats = {
      activeTokens: 0,
      connectedClients: 0,
      totalRequests: 0,
      lastActivity: null,
    };
    logger.info("Token Stream Manager shutdown complete");
  }
}

// Export singleton instance
const tokenStreamManager = new TokenStreamManager();
module.exports = tokenStreamManager;
