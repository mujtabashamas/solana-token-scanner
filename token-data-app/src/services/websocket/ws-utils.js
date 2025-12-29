/**
 * WebSocket Utilities
 * 
 * Shared utility functions for WebSocket operations.
 */

/**
 * Generate unique client identifier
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
 * @returns {Object} Normalized percentages with all timeframes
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
 * Parse message safely from WebSocket buffer
 * @param {Buffer|string} msg - Raw message
 * @returns {Object|null} Parsed message or null
 */
const parseMessage = (msg) => {
  try {
    const messageStr = msg.toString();
    return JSON.parse(messageStr);
  } catch (error) {
    return null;
  }
};

/**
 * Send JSON message to client safely
 * @param {WebSocket} ws - WebSocket connection
 * @param {Object} data - Data to send
 * @returns {boolean} Whether send was successful
 */
const sendJson = (ws, data) => {
  try {
    if (ws && ws.readyState === 1) { // WebSocket.OPEN = 1
      ws.send(JSON.stringify(data));
      return true;
    }
    return false;
  } catch (error) {
    return false;
  }
};

module.exports = {
  generateClientId,
  isValidSolanaAddress,
  ALL_TIMEFRAMES,
  buildAllTimeframeValues,
  normalizePercentages,
  parseMessage,
  sendJson,
};
