/**
 * WebSocket Helper Utilities
 * Centralized helper functions for WebSocket operations
 */

/**
 * Generate unique client ID
 * @returns {string} - Unique client identifier
 */
const generateClientId = () => {
  return `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

/**
 * Check if WebSocket is open and ready
 * @param {WebSocket} ws - WebSocket connection
 * @returns {boolean} - Whether WebSocket is open
 */
const isWebSocketOpen = (ws) => {
  return ws && ws.readyState === ws.OPEN;
};

/**
 * Send JSON message to WebSocket client
 * @param {WebSocket} ws - WebSocket connection
 * @param {Object} message - Message object to send
 * @returns {boolean} - Success status
 */
const sendMessage = (ws, message) => {
  if (!isWebSocketOpen(ws)) {
    return false;
  }

  try {
    ws.send(JSON.stringify(message));
    return true;
  } catch (error) {
    console.error("[WS-HELPER] Error sending message:", error);
    return false;
  }
};

/**
 * Send error message to WebSocket client
 * @param {WebSocket} ws - WebSocket connection
 * @param {string} message - Error message
 * @param {Object} [context] - Additional context
 * @returns {boolean} - Success status
 */
const sendError = (ws, message, context = {}) => {
  return sendMessage(ws, {
    type: "error",
    message,
    ...context,
  });
};

/**
 * Broadcast message to multiple clients
 * @param {Map} clients - Map of clientId -> client info
 * @param {Set} clientIds - Set of client IDs to broadcast to
 * @param {Object} message - Message to broadcast
 * @returns {Object} - { successCount, failedClients }
 */
const broadcastToClients = (clients, clientIds, message) => {
  let successCount = 0;
  const failedClients = new Set();
  const messageStr = JSON.stringify(message);

  for (const clientId of clientIds) {
    const client = clients.get(clientId);
    if (!client || !client.ws) {
      failedClients.add(clientId);
      continue;
    }

    try {
      if (isWebSocketOpen(client.ws)) {
        client.ws.send(messageStr);
        successCount++;
      } else {
        failedClients.add(clientId);
      }
    } catch (error) {
      console.error(
        `[WS-HELPER] Error broadcasting to client ${clientId}:`,
        error
      );
      failedClients.add(clientId);
    }
  }

  return { successCount, failedClients };
};

/**
 * Validate message size
 * @param {Buffer} message - Message buffer
 * @param {number} [maxSize=2048] - Maximum size in bytes
 * @returns {boolean} - Whether message is within size limit
 */
const isValidMessageSize = (message, maxSize = 2048) => {
  return message.length <= maxSize;
};

/**
 * Parse JSON message safely
 * @param {string} messageStr - Message string
 * @returns {Object|null} - Parsed message or null if invalid
 */
const parseMessage = (messageStr) => {
  try {
    return JSON.parse(messageStr);
  } catch (error) {
    console.warn("[WS-HELPER] Invalid JSON received:", error.message);
    return null;
  }
};

/**
 * Validate required message fields
 * @param {Object} message - Parsed message
 * @param {Array<string>} requiredFields - Required field names
 * @returns {Object} - { valid: boolean, missingFields: Array<string> }
 */
const validateMessageFields = (message, requiredFields) => {
  const missingFields = [];

  for (const field of requiredFields) {
    if (!message[field]) {
      missingFields.push(field);
    }
  }

  return {
    valid: missingFields.length === 0,
    missingFields,
  };
};

/**
 * Create rate limiter for client
 * @param {number} maxMessages - Max messages per window
 * @param {number} windowMs - Time window in milliseconds
 * @returns {Object} - Rate limiter object with check method
 */
const createRateLimiter = (maxMessages = 100, windowMs = 60000) => {
  return {
    messageCount: 0,
    messageWindow: Date.now(),
    rateLimited: false,
    maxMessages,
    windowMs,

    check() {
      const now = Date.now();

      // Reset window if expired
      if (now - this.messageWindow > this.windowMs) {
        this.messageCount = 0;
        this.messageWindow = now;
        this.rateLimited = false;
      }

      this.messageCount++;

      if (this.messageCount > this.maxMessages) {
        this.rateLimited = true;
        return false;
      }

      return true;
    },

    reset() {
      this.messageCount = 0;
      this.messageWindow = Date.now();
      this.rateLimited = false;
    },
  };
};

/**
 * Build timeframe values object
 * @param {*} value - Value to use for all timeframes
 * @returns {Object} - Values object with all timeframes
 */
const buildAllTimeframeValues = (value) => {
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

  const result = {};
  for (const timeframe of ALL_TIMEFRAMES) {
    result[timeframe] = value;
  }
  return result;
};

/**
 * Normalize percentages from old format to new format
 * @param {Object} percentages - Percentages object
 * @returns {Object} - Normalized percentages
 */
const normalizePercentages = (percentages) => {
  if (!percentages || typeof percentages !== "object") {
    return buildAllTimeframeValues(0);
  }

  return {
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
};

/**
 * Sanitize watchlist data to ensure all numeric values are valid
 * @param {Object} data - Watchlist data
 * @returns {Object} - Sanitized data
 */
const sanitizeWatchlistData = (data) => {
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

  const sanitized = {
    ...data,
    price: data.price ?? 0,
    marketCap: data.marketCap ?? 0,
    priceInUsd: data.priceInUsd ?? 0,
    liquidity: data.liquidity ?? 0,
    volume: data.volume ?? 0,
    marketCapChange: data.marketCapChange ?? 0,
    liquidityChange: data.liquidityChange ?? 0,
    tokenAge: data.tokenAge ?? null,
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

  // Ensure all timeframe values are numbers
  for (const timeframe of ALL_TIMEFRAMES) {
    if (sanitized.priceChange.percentages[timeframe] == null) {
      sanitized.priceChange.percentages[timeframe] = 0;
    }
    if (sanitized.priceChange.values[timeframe] == null) {
      sanitized.priceChange.values[timeframe] = 0;
    }
    if (sanitized.volumeChange.percentages[timeframe] == null) {
      sanitized.volumeChange.percentages[timeframe] = 0;
    }
    if (sanitized.volumeChange.values[timeframe] == null) {
      sanitized.volumeChange.values[timeframe] = 0;
    }
  }

  return sanitized;
};

module.exports = {
  generateClientId,
  isWebSocketOpen,
  sendMessage,
  sendError,
  broadcastToClients,
  isValidMessageSize,
  parseMessage,
  validateMessageFields,
  createRateLimiter,
  buildAllTimeframeValues,
  normalizePercentages,
  sanitizeWatchlistData,
};
