/**
 * WebSocket Broadcaster
 * 
 * Handles broadcasting updates to subscribed WebSocket clients.
 * Provides typed broadcast functions for different update types.
 */

const clientManager = require("./ws-client-manager");
const { normalizePercentages, buildAllTimeframeValues } = require("./ws-utils");

// ============================================================================
// TRANSACTION BROADCASTING
// ============================================================================

/**
 * Broadcast transaction update to all clients watching a token
 * @param {string} tokenAddress - Token address
 * @param {Object} transaction - Transaction data (may be enriched with wallet tags)
 * @returns {number} Number of clients notified
 */
const broadcastTransaction = (tokenAddress, transaction) => {
  const message = {
    type: "transaction",
    tokenAddress,
    data: transaction,
    timestamp: Date.now(),
  };

  return clientManager.broadcastToToken(tokenAddress, message);
};

// ============================================================================
// PRICE BROADCASTING
// ============================================================================

/**
 * Broadcast price update to all clients watching a token
 * @param {string} tokenAddress - Token address
 * @param {Object} priceData - Price data with percentages
 * @returns {number} Number of clients notified
 */
const broadcastPrice = (tokenAddress, priceData) => {
  // Normalize percentages to consistent format
  const normalizedData = {
    ...priceData,
    priceChangePercentages: normalizePercentages(priceData.priceChangePercentages),
  };

  const message = {
    type: "price",
    tokenAddress,
    data: normalizedData,
    timestamp: Date.now(),
  };

  return clientManager.broadcastToToken(tokenAddress, message);
};

// ============================================================================
// STATS BROADCASTING
// ============================================================================

/**
 * Broadcast stats update to all clients watching a token
 * @param {string} tokenAddress - Token address
 * @param {Object} statsData - Token statistics
 * @returns {number} Number of clients notified
 */
const broadcastStats = (tokenAddress, statsData) => {
  const message = {
    type: "stats",
    tokenAddress,
    data: statsData,
    timestamp: Date.now(),
  };

  return clientManager.broadcastToToken(tokenAddress, message);
};

// ============================================================================
// SCANNER BROADCASTING
// ============================================================================

/**
 * Broadcast scan status update
 * @param {string} tokenAddress - Token address
 * @param {Object} scanStatus - Scan status data
 * @returns {number} Number of clients notified
 */
const broadcastScanStatus = (tokenAddress, scanStatus) => {
  const message = {
    type: "scanStatus",
    tokenAddress,
    ...scanStatus,
    timestamp: Date.now(),
  };

  return clientManager.broadcastToToken(tokenAddress, message);
};

/**
 * Broadcast scan module progress
 * @param {string} tokenAddress - Token address
 * @param {Object} moduleProgress - Module completion data
 * @returns {number} Number of clients notified
 */
const broadcastScanModuleProgress = (tokenAddress, moduleProgress) => {
  const message = {
    type: "scanModuleProgress",
    tokenAddress,
    ...moduleProgress,
    timestamp: Date.now(),
  };

  return clientManager.broadcastToToken(tokenAddress, message);
};

/**
 * Broadcast scanner finding event (sniper, insider, etc.)
 * @param {string} tokenAddress - Token address
 * @param {string} findingType - Type of finding
 * @param {Object} findingData - Finding details
 * @returns {number} Number of clients notified
 */
const broadcastScannerFinding = (tokenAddress, findingType, findingData) => {
  const message = {
    type: "scannerFinding",
    findingType,
    tokenAddress,
    data: findingData,
    timestamp: Date.now(),
  };

  return clientManager.broadcastToToken(tokenAddress, message);
};

// ============================================================================
// HOLDERS BROADCASTING
// ============================================================================

/**
 * Broadcast holders update
 * @param {string} tokenAddress - Token address
 * @param {Object} holdersData - Holders data
 * @returns {number} Number of clients notified
 */
const broadcastHolders = (tokenAddress, holdersData) => {
  const message = {
    type: "holders",
    tokenAddress,
    data: holdersData,
    timestamp: Date.now(),
  };

  return clientManager.broadcastToToken(tokenAddress, message);
};

// ============================================================================
// WATCHLIST BROADCASTING
// ============================================================================

/**
 * Broadcast watchlist price update to subscribed users
 * @param {string} userId - User ID
 * @param {Object} priceData - Price update data
 * @returns {number} Number of clients notified
 */
const broadcastWatchlistPrice = (userId, priceData) => {
  const subscribers = clientManager.getWatchlistSubscribers(userId);
  let count = 0;

  const message = {
    type: "watchlistPrice",
    data: priceData,
    timestamp: Date.now(),
  };

  for (const clientId of subscribers) {
    if (clientManager.sendToClient(clientId, message)) {
      count++;
    }
  }

  return count;
};

// ============================================================================
// GENERIC BROADCASTING
// ============================================================================

/**
 * Broadcast custom message to token subscribers
 * @param {string} tokenAddress - Token address
 * @param {string} type - Message type
 * @param {Object} data - Message data
 * @returns {number} Number of clients notified
 */
const broadcastCustom = (tokenAddress, type, data) => {
  const message = {
    type,
    tokenAddress,
    data,
    timestamp: Date.now(),
  };

  return clientManager.broadcastToToken(tokenAddress, message);
};

/**
 * Broadcast system message to all clients
 * @param {string} messageType - Type of system message
 * @param {Object} data - Message data
 * @returns {number} Number of clients notified
 */
const broadcastSystem = (messageType, data) => {
  const message = {
    type: "system",
    messageType,
    data,
    timestamp: Date.now(),
  };

  return clientManager.broadcastToAll(message);
};

module.exports = {
  // Transaction
  broadcastTransaction,
  
  // Price
  broadcastPrice,
  
  // Stats
  broadcastStats,
  
  // Scanner
  broadcastScanStatus,
  broadcastScanModuleProgress,
  broadcastScannerFinding,
  
  // Holders
  broadcastHolders,
  
  // Watchlist
  broadcastWatchlistPrice,
  
  // Generic
  broadcastCustom,
  broadcastSystem,
};
