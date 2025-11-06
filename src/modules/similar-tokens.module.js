/**
 * Similar Tokens Module
 *
 * Finds tokens similar to the current token based on various criteria:
 * - Same creator/developer
 * - Similar name/ticker patterns
 * - Similar market metrics
 *
 * Expected Output:
 * [
 *   {
 *     id: 'token_address',
 *     name: 'Token Name',
 *     symbol: 'SYMBOL',
 *     image: 'image_url',
 *     age: '3M',
 *     ageInMs: 7776000000,
 *     migrated: true/false,
 *     marketCapUsd: 872000,
 *     liquidityUsd: 108000,
 *     volume24hUsd: 45000,
 *     similarity: {
 *       score: 85,               // 0-100
 *       reasons: ['Same creator', 'Similar market cap']
 *     },
 *     priceChange24h: 15.5,
 *     holders: 1500
 *   },
 *   ...
 * ]
 */

const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");

const client = new Client(CONFIG.SOL_TRACKER_API_KEY);

/**
 * Finds similar tokens
 * @param {string} tokenAddress - The reference token address
 * @param {Object} tokenData - The reference token data
 * @param {number} limit - Maximum number of similar tokens to return
 * @returns {Promise<Array>} Array of similar tokens
 */
async function getSimilarTokens(tokenAddress, tokenData, limit = 20) {
  try {
    console.log(`[similar-tokens] Finding similar tokens for ${tokenAddress}`);

    const similarTokens = [];

    // Strategy 1: Find tokens by same creator
    if (tokenData.creation?.creator || tokenData.devAddress) {
      const creatorAddress =
        tokenData.creation?.creator || tokenData.devAddress;
      const creatorTokens = await findTokensByCreator(
        creatorAddress,
        tokenAddress
      );
      similarTokens.push(
        ...creatorTokens.map((t) => ({
          ...t,
          similarityReason: "Same creator",
        }))
      );
    }

    // Remove duplicates and calculate similarity scores
    const uniqueTokens = deduplicateAndScore(similarTokens, tokenData);

    // Sort by similarity score
    uniqueTokens.sort((a, b) => b.similarity.score - a.similarity.score);

    console.log(`[similar-tokens] Found ${uniqueTokens.length} similar tokens`);

    return uniqueTokens.slice(0, limit);
  } catch (error) {
    console.error(
      `[similar-tokens] Error finding similar tokens for ${tokenAddress}:`,
      error
    );
    return [];
  }
}

/**
 * Finds tokens created by the same developer
 */
async function findTokensByCreator(creatorAddress, excludeToken) {
  try {
    const tokens = await client.getTokensByDeployer(creatorAddress);

    if (!tokens || !Array.isArray(tokens)) {
      return [];
    }

    return tokens
      .filter((t) => (t.address || t.tokenAddress) !== excludeToken)
      .map((t) => processTokenData(t));
  } catch (error) {
    console.error("[similar-tokens] Error finding tokens by creator:", error);
    return [];
  }
}

/**
 * Processes raw token data into standardized format
 */
function processTokenData(token) {
  const creationTime =
    token.creation?.timestamp || token.createdAt || token.timestamp;
  const ageInMs = creationTime
    ? Date.now() - new Date(creationTime).getTime()
    : 0;

  return {
    id: token.address || token.tokenAddress,
    name: token.name || token.tokenName || "Unknown",
    symbol: token.symbol || token.tokenSymbol || "UNKNOWN",
    image: token.image || token.logo || token.imageUri || "/placeholder.svg",
    age: formatAge(ageInMs),
    ageInMs,
    migrated: token.migrated || token.graduated || false,
    marketCapUsd: Number(token.marketCapUsd || token.marketCap || 0),
    liquidityUsd: Number(token.liquidityUsd || token.liquidity || 0),
    volume24hUsd: Number(token.volume24hUsd || token.volume24h || 0),
    priceChange24h: Number(token.priceChange24h || 0),
    holders: token.holders || token.holderCount || 0,
    currentPrice: Number(token.price || token.priceUsd || 0),
  };
}

/**
 * Formats age in milliseconds to human-readable string
 */
function formatAge(ageInMs) {
  if (ageInMs === 0) return "Unknown";

  const days = Math.floor(ageInMs / (1000 * 60 * 60 * 24));
  const months = Math.floor(days / 30);
  const years = Math.floor(days / 365);

  if (years > 0) return `${years}y`;
  if (months > 0) return `${months}M`;
  if (days > 0) return `${days}d`;

  const hours = Math.floor(ageInMs / (1000 * 60 * 60));
  return `${hours}h`;
}

/**
 * Removes duplicates and calculates similarity scores
 */
function deduplicateAndScore(tokens, referenceToken) {
  const tokenMap = new Map();

  tokens.forEach((token) => {
    const id = token.id;

    if (tokenMap.has(id)) {
      const existing = tokenMap.get(id);
      if (!existing.similarityReasons.includes(token.similarityReason)) {
        existing.similarityReasons.push(token.similarityReason);
      }
    } else {
      tokenMap.set(id, {
        ...token,
        similarityReasons: [token.similarityReason],
      });
    }
  });

  return Array.from(tokenMap.values()).map((token) => {
    const score = calculateSimilarityScore(token, referenceToken);

    return {
      ...token,
      similarity: {
        score,
        reasons: token.similarityReasons,
      },
    };
  });
}

/**
 * Calculates similarity score between two tokens
 */
function calculateSimilarityScore(token, referenceToken) {
  let score = 0;

  // Same creator: +40 points
  if (token.similarityReasons.includes("Same creator")) {
    score += 40;
  }

  // Market cap similarity (max +30 points)
  if (referenceToken.marketCapUsd > 0 && token.marketCapUsd > 0) {
    const mcRatio =
      Math.min(token.marketCapUsd, referenceToken.marketCapUsd) /
      Math.max(token.marketCapUsd, referenceToken.marketCapUsd);
    score += mcRatio * 30;
  }

  // Age similarity (max +30 points)
  if (token.ageInMs > 0 && referenceToken.ageInMs > 0) {
    const ageRatio =
      Math.min(token.ageInMs, referenceToken.ageInMs) /
      Math.max(token.ageInMs, referenceToken.ageInMs);
    score += ageRatio * 30;
  }

  return Math.min(Math.round(score), 100);
}

module.exports = {
  getSimilarTokens,
  findTokensByCreator,
  calculateSimilarityScore,
};
