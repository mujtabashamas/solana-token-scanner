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

const client = new Client(CONFIG.SOL_TRACKER_API_KEY);

async function getDevHistory(
  devAddress,
  currentTokenAddress = null,
  limit = null
) {
  const effectiveLimit = limit || CONFIG.LIMITS.DEV_HISTORY;

  try {
    if (!devAddress) {
      console.log(`[dev-history] No developer address provided`);
      return [];
    }

    console.log(
      `[dev-history] Fetching token history for developer ${devAddress}`
    );

    let tokens = await client.getTokensByDeployer(devAddress);

    if (!tokens || !Array.isArray(tokens)) {
      console.log(`[dev-history] No token history available for ${devAddress}`);
      return [];
    }

    if (currentTokenAddress) {
      tokens = tokens.filter(
        (t) => (t.address || t.tokenAddress || t.mint) !== currentTokenAddress
      );
    }

    const processedTokens = tokens
      .slice(0, effectiveLimit)
      .map((token) => processTokenData(token));

    processedTokens.sort((a, b) => b.ageInMs - a.ageInMs);

    console.log(
      `[dev-history] Retrieved ${processedTokens.length} tokens for developer ${devAddress}`
    );

    return processedTokens;
  } catch (error) {
    console.error(
      `[dev-history] Error fetching dev history for ${devAddress}:`,
      error
    );
    return [];
  }
}

function processTokenData(token) {
  const tokenAddress = token.address || token.tokenAddress || token.mint;

  const creationTime =
    token.creation?.timestamp ||
    token.createdAt ||
    token.timestamp ||
    token.createdAtTimestamp;
  const ageInMs = creationTime
    ? Date.now() - new Date(creationTime).getTime()
    : 0;
  const age = formatAge(ageInMs);

  return {
    id: tokenAddress,
    name: token.name || token.tokenName || "Unknown",
    symbol: token.symbol || token.tokenSymbol || "UNKNOWN",
    image: token.image || token.logo || token.imageUri || "/placeholder.svg",
    age,
    ageInMs,
    migrated:
      token.migrated ||
      token.graduated ||
      token.status === "graduated" ||
      false,
    marketCapUsd: Number(token.marketCapUsd || token.marketCap || 0),
    liquidityUsd: Number(token.liquidityUsd || token.liquidity || 0),
    volume24hUsd: Number(
      token.volume24hUsd || token.volume24h || token.volume_24h || 0
    ),
    creation: {
      timestamp: creationTime,
      signature: token.creation?.signature || token.signature || null,
      creator:
        token.creation?.creator || token.creator || token.deployer || null,
    },
    currentPrice: Number(token.price || token.priceUsd || 0),
    priceChange24h: Number(token.priceChange24h || 0),
    holders: token.holders || token.holderCount || 0,
    supply: Number(token.supply || token.totalSupply || 0),
    isRugged: isRugged(token),
    isAbandoned: isAbandoned(token, ageInMs),
  };
}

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
  const liquidity = token.liquidityUsd || token.liquidity || 0;
  const marketCap = token.marketCapUsd || token.marketCap || 0;
  const volume24h =
    token.volume24hUsd || token.volume24h || token.volume_24h || 0;

  return (
    (liquidity < 100 && volume24h > 1000) ||
    (marketCap < 100 && volume24h > 1000)
  );
}

function isAbandoned(token, ageInMs) {
  const thirtyDaysInMs = 30 * 24 * 60 * 60 * 1000;
  const volume24h =
    token.volume24hUsd || token.volume24h || token.volume_24h || 0;
  const liquidity = token.liquidityUsd || token.liquidity || 0;

  return ageInMs > thirtyDaysInMs && volume24h === 0 && liquidity < 500;
}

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
