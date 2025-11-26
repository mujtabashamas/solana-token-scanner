// All imports at the top
const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const holdersService = require("./holders.service");
const { createLogger } = require("../utils/logger");

// Initialize logger
const logger = createLogger("TOKEN-DATA-API");

// Initialize Solana Tracker client
const client = new Client({
  apiKey: CONFIG.SOL_TRACKER_API_KEY,
});

/**
 * Token Data API Service
 * Provides API functions for fetching token-related data
 * This service avoids circular dependencies by being separate from websocket services
 */

/**
 * Create standard API response
 * @param {number} statusCode - HTTP status code
 * @param {*} data - Response data
 * @param {string} message - Response message
 * @param {boolean} error - Error flag
 * @returns {Object} - Standard API response
 */
const createApiResponse = (statusCode, data, message, error) => {
  return {
    statusCode,
    data,
    message,
    error,
  };
};

/**
 * Handle API errors consistently
 * @param {string} operation - Operation name
 * @param {string} tokenAddress - Token address
 * @param {Error} error - Error object
 * @returns {Object} - Error response
 */
const handleApiError = (operation, tokenAddress, error) => {
  logger.error(`Error in ${operation}`, {
    tokenAddress: tokenAddress.slice(0, 8) + "...",
    error: error.message,
    stack: error.stack,
  });

  return createApiResponse(500, null, "error", true);
};

/**
 * Fetch top traders data (called only on top 10 holdings updates)
 * @param {string} tokenAddress - Token address
 * @returns {Object} - Top traders data response
 */
const fetchTopTradersData = async (tokenAddress) => {
  try {
    const topTradersResult = await client.getTokenTopTraders(tokenAddress);

    logger.info("Fetched top traders data", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      hasData: !!topTradersResult,
    });

    return createApiResponse(200, topTradersResult, "success", false);
  } catch (error) {
    return handleApiError("fetchTopTradersData", tokenAddress, error);
  }
};

/**
 * Fetch holders data (called only on transaction updates)
 * @param {string} tokenAddress - Token address
 * @returns {Object} - Holders data response
 */
const fetchHoldersData = async (tokenAddress) => {
  try {
    const holdersResult = await client.getTokenHolders(tokenAddress);

    logger.info("Fetched holders data", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      hasData: !!holdersResult,
    });

    return createApiResponse(200, holdersResult, "success", false);
  } catch (error) {
    return handleApiError("fetchHoldersData", tokenAddress, error);
  }
};

/**
 * Fetch holders chart data (called after holders data is updated)
 * @param {string} tokenAddress - Token address
 * @param {number} [tokenCreatedAt] - Token creation timestamp (optional)
 * @param {number} [actualHoldersCount] - Actual current holders count (optional)
 * @returns {Object} - Holders chart data response
 */
const fetchHoldersChartData = async (
  tokenAddress,
  tokenCreatedAt = null,
  actualHoldersCount = null
) => {
  try {
    const holdersChartResult = await holdersService.getAggregatedHolders(
      tokenAddress,
      tokenCreatedAt,
      actualHoldersCount
    );

    if (holdersChartResult.error) {
      logger.error("Error fetching holders chart", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        message: holdersChartResult.message,
      });

      return createApiResponse(
        500,
        null,
        holdersChartResult.message || "error",
        true
      );
    }

    logger.debug("Fetched holders chart data", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      hasData: !!holdersChartResult.data,
    });

    return createApiResponse(200, holdersChartResult.data, "success", false);
  } catch (error) {
    return handleApiError("fetchHoldersChartData", tokenAddress, error);
  }
};

/**
 * Fetch token trades/transactions
 * @param {string} tokenAddress - Token address
 * @returns {Object} - Trades data response
 */
const fetchTokenTrades = async (tokenAddress) => {
  try {
    const tradesResult = await client.getTokenTrades(tokenAddress);

    // Normalize the structure - API can return either array or { trades: array }
    let normalizedTrades = null;
    if (Array.isArray(tradesResult)) {
      normalizedTrades = tradesResult;
    } else if (tradesResult.trades && Array.isArray(tradesResult.trades)) {
      normalizedTrades = tradesResult.trades;
    } else {
      normalizedTrades = tradesResult;
    }

    logger.info("Fetched token trades", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      count: Array.isArray(normalizedTrades) ? normalizedTrades.length : "N/A",
    });

    return createApiResponse(200, normalizedTrades, "success", false);
  } catch (error) {
    return handleApiError("fetchTokenTrades", tokenAddress, error);
  }
};

/**
 * Fetch token stats
 * @param {string} tokenAddress - Token address
 * @returns {Object} - Stats data response
 */
const fetchTokenStats = async (tokenAddress) => {
  try {
    const statsResult = await client.getTokenStats(tokenAddress);

    logger.info("Fetched token stats", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      hasData: !!statsResult,
    });

    return createApiResponse(200, statsResult, "success", false);
  } catch (error) {
    return handleApiError("fetchTokenStats", tokenAddress, error);
  }
};

module.exports = {
  fetchTopTradersData,
  fetchHoldersData,
  fetchHoldersChartData,
  fetchTokenTrades,
  fetchTokenStats,
};
