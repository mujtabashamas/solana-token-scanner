/**
 * WebSocket Authentication Utility
 * Handles JWT and API key validation for WebSocket connections
 */

const jwt = require("jsonwebtoken");
const CONFIG = require("../config");
const { createLogger } = require("./logger");

const logger = createLogger("WS-AUTH");

/**
 * Verify JWT token
 * @param {string} token - JWT token
 * @returns {Object|null} - Decoded token payload or null if invalid
 */
function verifyJWT(token) {
  if (!token) return null;

  try {
    const decoded = jwt.verify(token, CONFIG.JWT_SECRET);
    return decoded;
  } catch (error) {
    logger.debug("JWT verification failed", { error: error.message });
    return null;
  }
}

/**
 * Verify API key
 * @param {string} apiKey - API key
 * @returns {boolean} - Whether API key is valid
 */
function verifyAPIKey(apiKey) {
  if (!apiKey) return false;
  return apiKey === CONFIG.API_SECRET_KEY;
}

/**
 * Extract auth credentials from WebSocket upgrade request
 * Supports multiple auth methods:
 * 1. Query parameter: ?token=xxx or ?apiKey=xxx
 * 2. Header: Authorization: Bearer xxx or X-API-Key: xxx
 * 3. Sec-WebSocket-Protocol header (for browsers that can't set custom headers)
 *
 * @param {Object} req - uWebSockets request object
 * @returns {Object} - { token, apiKey, userId, isAuthenticated, authMethod }
 */
function extractAuthFromRequest(req) {
  const result = {
    token: null,
    apiKey: null,
    userId: null,
    isAuthenticated: false,
    authMethod: null,
  };

  try {
    // 1. Check query parameters
    const queryString = req.getQuery();
    const params = new URLSearchParams(queryString);

    const queryToken = params.get("token");
    const queryApiKey = params.get("apiKey") || params.get("api_key");

    // 2. Check headers
    const authHeader = req.getHeader("authorization");
    const apiKeyHeader = req.getHeader("x-api-key");
    const wsProtocol = req.getHeader("sec-websocket-protocol");

    // Extract token from Authorization header (Bearer xxx)
    let headerToken = null;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      headerToken = authHeader.substring(7);
    }

    // 3. Check Sec-WebSocket-Protocol for auth (format: "auth-token.xxx" or "auth-apikey.xxx")
    let protocolToken = null;
    let protocolApiKey = null;
    if (wsProtocol) {
      const protocols = wsProtocol.split(",").map((p) => p.trim());
      for (const protocol of protocols) {
        if (protocol.startsWith("auth-token.")) {
          protocolToken = protocol.substring(11);
        } else if (protocol.startsWith("auth-apikey.")) {
          protocolApiKey = protocol.substring(12);
        }
      }
    }

    // Prioritize: query > header > protocol
    result.token = queryToken || headerToken || protocolToken;
    result.apiKey = queryApiKey || apiKeyHeader || protocolApiKey;

    // Verify JWT token
    if (result.token) {
      const decoded = verifyJWT(result.token);
      if (decoded) {
        result.userId = decoded.userId;
        result.isAuthenticated = true;
        result.authMethod = "jwt";
        logger.debug("JWT auth successful", { userId: decoded.userId });
      }
    }

    // Verify API key (if JWT not valid)
    if (!result.isAuthenticated && result.apiKey) {
      if (verifyAPIKey(result.apiKey)) {
        result.isAuthenticated = true;
        result.authMethod = "apiKey";
        logger.debug("API key auth successful");
      }
    }
  } catch (error) {
    logger.error("Error extracting auth from request", {
      error: error.message,
    });
  }

  return result;
}

/**
 * Authenticate WebSocket message (for post-connection auth)
 * @param {Object} message - Parsed WebSocket message
 * @returns {Object} - { isAuthenticated, userId, authMethod }
 */
function authenticateMessage(message) {
  const result = {
    isAuthenticated: false,
    userId: null,
    authMethod: null,
  };

  if (!message) return result;

  // Check for auth in message
  const { token, apiKey } = message;

  if (token) {
    const decoded = verifyJWT(token);
    if (decoded) {
      result.userId = decoded.userId;
      result.isAuthenticated = true;
      result.authMethod = "jwt";
    }
  }

  if (!result.isAuthenticated && apiKey) {
    if (verifyAPIKey(apiKey)) {
      result.isAuthenticated = true;
      result.authMethod = "apiKey";
    }
  }

  return result;
}

/**
 * Check if endpoint requires authentication
 * @param {string} path - WebSocket path
 * @returns {boolean} - Whether auth is required
 */
function isAuthRequired(path) {
  // If global auth is disabled, no auth required
  if (!CONFIG.WS_AUTH_REQUIRED) {
    return false;
  }

  // Check if path is in public endpoints list
  const publicEndpoints = CONFIG.WS_PUBLIC_ENDPOINTS || [];
  return !publicEndpoints.some((endpoint) => path.startsWith(endpoint));
}

/**
 * Generate a simple API key for testing
 * @returns {string} - Generated API key
 */
function generateAPIKey() {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let result = "";
  for (let i = 0; i < 32; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

module.exports = {
  verifyJWT,
  verifyAPIKey,
  extractAuthFromRequest,
  authenticateMessage,
  isAuthRequired,
  generateAPIKey,
};
