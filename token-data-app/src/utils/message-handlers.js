/**
 * WebSocket Message Handler Utilities
 * Centralized message handling logic
 */

const { sendError, validateMessageFields } = require("./websocket-helpers");
const { isValidSolanaAddress } = require("./validators");

/**
 * Validate subscribe message
 * @param {Object} message - Parsed message
 * @param {WebSocket} ws - WebSocket connection
 * @returns {Object} - { valid: boolean, tokenAddress: string }
 */
const validateSubscribeMessage = (message, ws) => {
  const { tokenAddress } = message;

  if (!tokenAddress) {
    sendError(ws, "Missing tokenAddress for subscription");
    return { valid: false };
  }

  if (!isValidSolanaAddress(tokenAddress)) {
    sendError(ws, "Invalid token address format");
    return { valid: false };
  }

  return { valid: true, tokenAddress };
};

/**
 * Validate unsubscribe message
 * @param {Object} message - Parsed message
 * @param {WebSocket} ws - WebSocket connection
 * @returns {Object} - { valid: boolean, tokenAddress: string }
 */
const validateUnsubscribeMessage = (message, ws) => {
  const { tokenAddress } = message;

  if (!tokenAddress) {
    sendError(ws, "Missing tokenAddress for unsubscription");
    return { valid: false };
  }

  return { valid: true, tokenAddress };
};

/**
 * Validate keepalive message
 * @param {Object} message - Parsed message
 * @param {WebSocket} ws - WebSocket connection
 * @returns {Object} - { valid: boolean, tokenAddress: string }
 */
const validateKeepAliveMessage = (message, ws) => {
  const { tokenAddress } = message;

  if (!tokenAddress) {
    sendError(ws, "Missing tokenAddress for keepalive");
    return { valid: false };
  }

  if (!isValidSolanaAddress(tokenAddress)) {
    sendError(ws, "Invalid token address format");
    return { valid: false };
  }

  return { valid: true, tokenAddress };
};

/**
 * Validate request update message
 * @param {Object} message - Parsed message
 * @param {WebSocket} ws - WebSocket connection
 * @returns {Object} - { valid: boolean, tokenAddress: string }
 */
const validateRequestUpdateMessage = (message, ws) => {
  const { tokenAddress } = message;

  if (!tokenAddress) {
    sendError(ws, "Missing tokenAddress for update request");
    return { valid: false };
  }

  if (!isValidSolanaAddress(tokenAddress)) {
    sendError(ws, "Invalid token address format");
    return { valid: false };
  }

  return { valid: true, tokenAddress };
};

/**
 * Validate request message
 * @param {Object} message - Parsed message
 * @param {WebSocket} ws - WebSocket connection
 * @returns {Object} - { valid: boolean, action: string, tokenAddress: string }
 */
const validateRequestMessage = (message, ws) => {
  const { action, tokenAddress } = message;

  if (action === "tokenData" && !tokenAddress) {
    sendError(ws, "Missing tokenAddress for data request");
    return { valid: false };
  }

  return { valid: true, action, tokenAddress };
};

/**
 * Validate get watchlist message
 * @param {Object} message - Parsed message
 * @param {WebSocket} ws - WebSocket connection
 * @returns {Object} - { valid: boolean, userId: string }
 */
const validateGetWatchlistMessage = (message, ws) => {
  const { userId } = message;

  if (!userId) {
    sendError(ws, "Missing userId for watchlist");
    return { valid: false };
  }

  return { valid: true, userId };
};

/**
 * Create message type router
 * @param {Object} handlers - Map of message type to handler function
 * @returns {Function} - Router function
 */
const createMessageRouter = (handlers) => {
  return async (clientId, message) => {
    const { type } = message;

    if (!type || typeof type !== "string") {
      return { error: "Missing or invalid type field" };
    }

    const handler = handlers[type];
    if (!handler) {
      return { error: `Unknown message type: ${type}` };
    }

    try {
      return await handler(clientId, message);
    } catch (error) {
      console.error(`[MESSAGE-ROUTER] Error handling ${type}:`, error);
      return { error: "Failed to process request" };
    }
  };
};

module.exports = {
  validateSubscribeMessage,
  validateUnsubscribeMessage,
  validateKeepAliveMessage,
  validateRequestUpdateMessage,
  validateRequestMessage,
  validateGetWatchlistMessage,
  createMessageRouter,
};
