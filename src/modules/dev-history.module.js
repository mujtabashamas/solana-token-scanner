/**
 * Dev History Module
 *
 * Retrieves the token creation history of a developer/deployer.
 * Shows all previous tokens launched by the same developer.
 *
 * Expected Output:
 * [
 *   {
 *     id: 'token_address',
 *     name: 'Token Name',
 *     symbol: 'SYMBOL',
 *     image: 'image_url',
 *     age: '3 months',
 *     ageInMs: 7776000000,
 *     migrated: true/false,
 *     marketCapUsd: 872000,
 *     liquidityUsd: 108000,
 *     volume24hUsd: 45000,
 *     creation: {
 *       timestamp: '2024-01-01T00:00:00Z',
 *       signature: 'tx_signature'
 *     },
 *     currentPrice: 0.001,
 *     holders: 1500
 *   },
 *   ...
 * ]
 */

const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");

// Initialize Solana Tracker client with config object (align with other modules)
const solanaTrackerClient = new Client({ apiKey: CONFIG.SOL_TRACKER_API_KEY });

/**
 * Dev History types
 *
 * @typedef {Object} DevTokenRecord
 * @property {string} id - Token mint/address
 * @property {string} name - Token name
 * @property {string} symbol - Token symbol
 * @property {string} image - Image URL
 * @property {string} age - Human readable age (e.g., "3 months")
 * @property {number} ageInMs - Age in milliseconds
 * @property {boolean} migrated - Whether token migrated/graduated
 * @property {number} marketCapUsd - Market cap in USD
 * @property {number} liquidityUsd - Liquidity in USD
 * @property {number} volume24hUsd - 24h volume in USD
 * @property {{ timestamp: string|Date|null, signature: string|null, creator: string|null }} creation - Creation metadata
 * @property {number} currentPrice - Current price in USD
 * @property {number} holders - Holder count
 * @property {boolean} isRugged - Heuristic rug flag
 * @property {boolean} isAbandoned - Heuristic abandonment flag
 */

/**
 * @typedef {Object} DevHistoryAnalytics
 * @property {number} totalTokens
 * @property {number} migratedCount
 * @property {number} ruggedCount
 * @property {number} abandonedCount
 * @property {number} successRate - Percentage [0-100]
 * @property {number} averageMarketCap
 * @property {number} totalVolume
 */

/**
 * @typedef {Object} DevHistoryResult
 * @property {DevTokenRecord[]} tokens
 * @property {DevHistoryAnalytics} analytics
 * @property {Date} analyzed_at
 */


/**
 * Retrieve developer token history and analytics.
 *
 * @param {string} devAddress - Developer/deployer address.
 * @param {string|null} [currentTokenAddress=null] - If provided, exclude this token from results.
 * @param {number|null} [limit=null] - Max number of tokens to return (defaults to config).
 * @returns {{ tokens: Array, analytics: Object, analyzed_at: Date }} Object with tokens, analytics, and timestamp.
 */
async function getDevHistory(
  devAddress,
  currentTokenAddress = null,
  limit = null
) {
  const effectiveLimit = limit || CONFIG.LIMITS.DEV_HISTORY;

  try {
    if (!devAddress) {
      console.log(`[dev-history] No developer address provided`);
      return {
        tokens: [],
        analytics: getDevStats([]),
        analyzed_at: new Date(),
      };
    }

    console.log(
      `[dev-history] Fetching token history for developer ${devAddress}`
    );

    let tokens = await fetchTokensByDeployer(devAddress);

    if (!tokens || !Array.isArray(tokens) || tokens.length === 0) {
      console.log(`[dev-history] No token history available for ${devAddress}`);
      return {
        tokens: [],
        analytics: getDevStats([]),
        analyzed_at: new Date(),
      };
    }

    if (currentTokenAddress) {
      tokens = tokens.filter((t) => t.mint !== currentTokenAddress);
    }

    const processedTokens = tokens
      .slice(0, effectiveLimit)
      .map((token) => processTokenData(token));

    processedTokens.sort((a, b) => b.ageInMs - a.ageInMs);

    console.log(
      `[dev-history] Retrieved ${processedTokens.length} tokens for developer ${devAddress}`
    );

    return {
      tokens: processedTokens,
      analytics: getDevStats(processedTokens),
      analyzed_at: new Date(),
    };
  } catch (error) {
    console.error(
      `[dev-history] Error fetching dev history for ${devAddress}:`,
      error
    );
    return {
      tokens: [],
      analytics: getDevStats([]),
      analyzed_at: new Date(),
    };
  }
}

/**
 * Normalize a raw API token record into a consistent shape for consumers.
 *
 * @param {any} token - Raw token data from the API.
 * @returns {{
 *   id: string,
 *   name: string,
 *   symbol: string,
 *   image: string,
 *   age: string,
 *   ageInMs: number,
 *   migrated: boolean,
 *   marketCapUsd: number,
 *   liquidityUsd: number,
 *   volume24hUsd: number,
 *   creation: { timestamp: Date|null, signature: string|null, creator: string|null },
 *   currentPrice: number,
 *   holders: number,
 *   isRugged: boolean,
 *   isAbandoned: boolean,
 * }} Normalized token record.
 */
function processTokenData(token) {

  const ageInMs = token.createdAt
    ? Date.now() - new Date(token.createdAt).getTime()
    : 0;
  const age = formatAge(ageInMs);

  return {
    id: token.mint,
    name: token.name || "Unknown",
    symbol: token.symbol || "UNKNOWN",
    image: token.image || "/placeholder.svg",
    age,
    ageInMs,
    migrated: token.status === "graduated" || false,
    marketCapUsd: token.marketCapUsd || 0,
    liquidityUsd: token.liquidityUsd || 0,
    volume24hUsd: token.volume_24h || 0,
    creation: {
      timestamp: new Date(token.createdAt),
      signature: token.tokenDetails?.tx || null,
      creator: token.tokenDetails?.creator || null,
    },
    currentPrice: token.priceUsd || 0,
    holders: token.holders || 0,
    isRugged: isRugged(token),
    isAbandoned: isAbandoned(token, ageInMs),
  };
}

/**
 * Convert a duration in milliseconds into a human-readable age string.
 *
 * @param {number} ageInMs - Duration in milliseconds.
 * @returns {string} Human-readable age (e.g., "3 months").
 */
function formatAge(ageInMs) {
  if (ageInMs === 0) return "Unknown";

  const seconds = Math.floor(ageInMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const months = Math.floor(days / 30);
  const years = Math.floor(days / 365);

  if (years > 0) return `${years} year${years > 1 ? "s" : ""}`;
  if (months > 0) return `${months} month${months > 1 ? "s" : ""}`;
  if (days > 0) return `${days} day${days > 1 ? "s" : ""}`;
  if (hours > 0) return `${hours} hour${hours > 1 ? "s" : ""}`;
  if (minutes > 0) return `${minutes} minute${minutes > 1 ? "s" : ""}`;
  return `${seconds} second${seconds !== 1 ? "s" : ""}`;
}

function isRugged(token) {
  const liquidity = token.liquidityUsd || 0;
  const marketCap = token.marketCapUsd || 0;
  const volume24h = token.volume_24h || 0;

  return (
    (liquidity < 100 && volume24h > 1000) ||
    (marketCap < 100 && volume24h > 1000)
  );
}

function isAbandoned(token, ageInMs) {
  const thirtyDaysInMs = 30 * 24 * 60 * 60 * 1000;
  const volume24h = token.volume_24h || 0;
  const liquidity = token.liquidityUsd || 0;

  return ageInMs > thirtyDaysInMs && volume24h === 0 && liquidity < 500;
}

/**
 * Compute aggregate analytics for developer tokens.
 *
 * @param {Array} tokens - Array of normalized token records (from processTokenData).
 * @returns {{
 *   totalTokens: number,
 *   migratedCount: number,
 *   ruggedCount: number,
 *   abandonedCount: number,
 *   successRate: number,
 *   averageMarketCap: number,
 *   totalVolume: number,
 * }} Aggregate developer stats.
 */
function getDevStats(tokens) {
  if (!tokens || tokens.length === 0) {
    return {
      totalTokens: 0,
      migratedCount: 0,
      ruggedCount: 0,
      abandonedCount: 0,
      successRate: 0,
      averageMarketCap: 0,
      totalVolume: 0,
    };
  }

  const migratedCount = tokens.filter((t) => t.migrated).length;
  const ruggedCount = tokens.filter((t) => t.isRugged).length;
  const abandonedCount = tokens.filter((t) => t.isAbandoned).length;
  const successRate = (migratedCount / tokens.length) * 100;
  const averageMarketCap =
    tokens.reduce((sum, t) => sum + t.marketCapUsd, 0) / tokens.length;
  const totalVolume = tokens.reduce((sum, t) => sum + t.volume24hUsd, 0);

  return {
    totalTokens: tokens.length,
    migratedCount,
    ruggedCount,
    abandonedCount,
    successRate: Number(successRate.toFixed(2)),
    averageMarketCap: Number(averageMarketCap.toFixed(2)),
    totalVolume: Number(totalVolume.toFixed(2)),
  };
}

module.exports = {
  getDevHistory,
  processTokenData,
  formatAge,
  getDevStats,
};

// -------------------------------
// Helpers: API normalization & wrappers
// -------------------------------

async function fetchTokensByDeployer(devAddress) {
  try {
    const res = await solanaTrackerClient.getTokensByDeployer(devAddress);
    if (Array.isArray(res.data)) return res.data;
    return [];
  } catch (e) {
    console.error("[dev-history] getTokensByDeployer error:", e.message);
    return [];
  }
}
