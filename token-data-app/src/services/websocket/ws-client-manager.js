/**
 * WebSocket Client Manager
 * 
 * Manages WebSocket client connections, subscriptions, and rate limiting.
 */

const { generateClientId, sendJson } = require("./ws-utils");

// ============================================================================
// CLIENT STATE
// ============================================================================

// Client connections: clientId -> ClientData
const clients = new Map();

// Watchlist subscribers: userId -> Set of clientIds
const watchlistSubscribers = new Map();

// Rate limiting config
const RATE_LIMIT = {
  maxMessagesPerMinute: 100,
  windowMs: 60000,
};

// Ping/Pong timeout (ms)
const PING_TIMEOUT = 60000;

// ============================================================================
// CLIENT MANAGEMENT
// ============================================================================

/**
 * Register a new client connection
 * @param {WebSocket} ws - WebSocket connection
 * @returns {string} Client ID
 */
const registerClient = (ws) => {
  const clientId = generateClientId();
  
  clients.set(clientId, {
    ws,
    subscriptions: new Set(),
    messageCount: 0,
    messageWindow: Date.now(),
    rateLimited: false,
    lastPing: Date.now(),
  });
  
  ws.clientId = clientId;
  
  return clientId;
};

/**
 * Get client by ID
 * @param {string} clientId - Client ID
 * @returns {Object|undefined} Client data
 */
const getClient = (clientId) => {
  return clients.get(clientId);
};

/**
 * Get all clients
 * @returns {Map} All clients
 */
const getAllClients = () => {
  return clients;
};

/**
 * Get connected clients count
 * @returns {number} Number of connected clients
 */
const getConnectedCount = () => {
  return clients.size;
};

/**
 * Remove client and clean up subscriptions
 * @param {string} clientId - Client ID
 */
const removeClient = (clientId) => {
  const client = clients.get(clientId);
  if (!client) return;

  // Clean up watchlist subscriptions
  for (const [userId, subscribers] of watchlistSubscribers.entries()) {
    subscribers.delete(clientId);
    if (subscribers.size === 0) {
      watchlistSubscribers.delete(userId);
    }
  }

  clients.delete(clientId);
};

/**
 * Add subscription for client
 * @param {string} clientId - Client ID
 * @param {string} tokenAddress - Token to subscribe to
 */
const addSubscription = (clientId, tokenAddress) => {
  const client = clients.get(clientId);
  if (client) {
    client.subscriptions.add(tokenAddress);
  }
};

/**
 * Remove subscription for client
 * @param {string} clientId - Client ID
 * @param {string} tokenAddress - Token to unsubscribe from
 */
const removeSubscription = (clientId, tokenAddress) => {
  const client = clients.get(clientId);
  if (client) {
    client.subscriptions.delete(tokenAddress);
  }
};

/**
 * Check if client is subscribed to token
 * @param {string} clientId - Client ID
 * @param {string} tokenAddress - Token address
 * @returns {boolean}
 */
const isSubscribed = (clientId, tokenAddress) => {
  const client = clients.get(clientId);
  return client ? client.subscriptions.has(tokenAddress) : false;
};

/**
 * Get all clients subscribed to a token
 * @param {string} tokenAddress - Token address
 * @returns {Array} Array of client IDs
 */
const getTokenSubscribers = (tokenAddress) => {
  const subscribers = [];
  for (const [clientId, client] of clients.entries()) {
    if (client.subscriptions.has(tokenAddress)) {
      subscribers.push(clientId);
    }
  }
  return subscribers;
};

/**
 * Get count of subscribers for a token
 * @param {string} tokenAddress - Token address
 * @returns {number} Subscriber count
 */
const getSubscriberCount = (tokenAddress) => {
  let count = 0;
  for (const client of clients.values()) {
    if (client.subscriptions.has(tokenAddress)) {
      count++;
    }
  }
  return count;
};

// ============================================================================
// WATCHLIST SUBSCRIPTIONS
// ============================================================================

/**
 * Subscribe client to watchlist updates
 * @param {string} clientId - Client ID
 * @param {string} userId - User ID
 */
const subscribeToWatchlist = (clientId, userId) => {
  if (!watchlistSubscribers.has(userId)) {
    watchlistSubscribers.set(userId, new Set());
  }
  watchlistSubscribers.get(userId).add(clientId);
};

/**
 * Unsubscribe client from watchlist updates
 * @param {string} clientId - Client ID
 * @param {string} userId - User ID
 */
const unsubscribeFromWatchlist = (clientId, userId) => {
  const subscribers = watchlistSubscribers.get(userId);
  if (subscribers) {
    subscribers.delete(clientId);
    if (subscribers.size === 0) {
      watchlistSubscribers.delete(userId);
    }
  }
};

/**
 * Get all watchlist subscribers for a user
 * @param {string} userId - User ID
 * @returns {Set} Set of client IDs
 */
const getWatchlistSubscribers = (userId) => {
  return watchlistSubscribers.get(userId) || new Set();
};

// ============================================================================
// RATE LIMITING
// ============================================================================

/**
 * Check and update rate limit for client
 * @param {string} clientId - Client ID
 * @returns {boolean} Whether client is rate limited
 */
const checkRateLimit = (clientId) => {
  const client = clients.get(clientId);
  if (!client) return true;

  const now = Date.now();
  
  // Reset window if expired
  if (now - client.messageWindow > RATE_LIMIT.windowMs) {
    client.messageCount = 0;
    client.messageWindow = now;
    client.rateLimited = false;
  }

  client.messageCount++;
  
  if (client.messageCount > RATE_LIMIT.maxMessagesPerMinute) {
    if (!client.rateLimited) {
      client.rateLimited = true;
      sendJson(client.ws, {
        type: "error",
        message: "Rate limit exceeded. Max 100 messages per minute.",
      });
    }
    return true;
  }

  return false;
};

/**
 * Update client's last ping time
 * @param {string} clientId - Client ID
 */
const updatePingTime = (clientId) => {
  const client = clients.get(clientId);
  if (client) {
    client.lastPing = Date.now();
  }
};

/**
 * Check for inactive connections and disconnect them
 * @param {Function} onDisconnect - Callback when client is disconnected
 * @returns {number} Number of clients disconnected
 */
const cleanupInactiveConnections = (onDisconnect) => {
  const now = Date.now();
  let disconnected = 0;

  for (const [clientId, client] of clients.entries()) {
    if (now - client.lastPing > PING_TIMEOUT) {
      console.log(`[WS-CLIENT] Disconnecting inactive client: ${clientId}`);
      
      try {
        client.ws.close(1000, "Inactive connection");
      } catch (e) {
        // Ignore close errors
      }
      
      if (onDisconnect) {
        onDisconnect(clientId);
      }
      
      removeClient(clientId);
      disconnected++;
    }
  }

  return disconnected;
};

// ============================================================================
// BROADCASTING
// ============================================================================

/**
 * Broadcast message to all clients subscribed to a token
 * @param {string} tokenAddress - Token address
 * @param {Object} message - Message to broadcast
 * @returns {number} Number of clients messaged
 */
const broadcastToToken = (tokenAddress, message) => {
  let count = 0;
  
  for (const [clientId, client] of clients.entries()) {
    if (client.subscriptions.has(tokenAddress)) {
      if (sendJson(client.ws, message)) {
        count++;
      }
    }
  }
  
  return count;
};

/**
 * Broadcast message to all connected clients
 * @param {Object} message - Message to broadcast
 * @returns {number} Number of clients messaged
 */
const broadcastToAll = (message) => {
  let count = 0;
  
  for (const client of clients.values()) {
    if (sendJson(client.ws, message)) {
      count++;
    }
  }
  
  return count;
};

/**
 * Send message to specific client
 * @param {string} clientId - Client ID
 * @param {Object} message - Message to send
 * @returns {boolean} Whether send was successful
 */
const sendToClient = (clientId, message) => {
  const client = clients.get(clientId);
  if (!client) return false;
  return sendJson(client.ws, message);
};

module.exports = {
  // Client management
  registerClient,
  getClient,
  getAllClients,
  getConnectedCount,
  removeClient,
  
  // Subscriptions
  addSubscription,
  removeSubscription,
  isSubscribed,
  getTokenSubscribers,
  getSubscriberCount,
  
  // Watchlist
  subscribeToWatchlist,
  unsubscribeFromWatchlist,
  getWatchlistSubscribers,
  
  // Rate limiting
  checkRateLimit,
  updatePingTime,
  cleanupInactiveConnections,
  
  // Broadcasting
  broadcastToToken,
  broadcastToAll,
  sendToClient,
  
  // Constants
  PING_TIMEOUT,
  RATE_LIMIT,
};
