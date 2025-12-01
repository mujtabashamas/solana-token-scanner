/**
 * Shared token data helper utilities
 * Common operations for token data manipulation
 */

const { formatNumber } = require("./formatters");

/**
 * Calculate token price from pool liquidity (for pools with 0 price)
 * @param {Object} pool - Pool data with liquidity information
 * @returns {number} - Calculated token price in USD
 */
function calculateTokenPriceFromLiquidity(pool) {
  try {
    // For Meteora Dynamic V2 pools
    if (pool.meteoraDynV2) {
      const baseLiquidity = pool.meteoraDynV2.baseLiquidity?.base || 0;
      const quoteLiquidityUsd = pool.meteoraDynV2.quoteLiquidity?.usd || 0;

      if (baseLiquidity > 0 && quoteLiquidityUsd > 0) {
        return quoteLiquidityUsd / baseLiquidity;
      }
    }

    // For other pools, try to calculate from general liquidity data
    if (pool.liquidity?.usd && pool.tokenSupply) {
      // Estimate: liquidity USD / (tokenSupply / 2) for AMM pools
      // This is a rough estimate assuming 50/50 split
      return (pool.liquidity.usd * 2) / pool.tokenSupply;
    }

    return 0;
  } catch (error) {
    console.error(
      "[TOKEN-HELPERS] Error calculating price from liquidity:",
      error
    );
    return 0;
  }
}

/**
 * Calculate market cap from pool data
 * @param {Object} pool - Pool data
 * @param {number} priceUsd - Token price in USD
 * @returns {number} - Calculated market cap in USD
 */
function calculateMarketCapFromPool(pool, priceUsd) {
  try {
    const tokenSupply = pool.tokenSupply || 0;
    if (tokenSupply > 0 && priceUsd > 0) {
      return tokenSupply * priceUsd;
    }
    return 0;
  } catch (error) {
    console.error("[TOKEN-HELPERS] Error calculating market cap:", error);
    return 0;
  }
}

/**
 * Select main pool from list of pools (highest liquidity)
 * @param {Array} pools - Array of pool objects
 * @returns {Object|null} - Main pool or null
 */
function selectMainPool(pools) {
  if (!pools || !Array.isArray(pools) || pools.length === 0) {
    return null;
  }

  return (
    pools
      .filter((p) => p.liquidity?.usd > 0)
      .sort((a, b) => b.liquidity.usd - a.liquidity.usd)[0] || pools[0]
  );
}

/**
 * Calculate token age in seconds
 * @param {number} createdAt - Token creation timestamp (seconds or milliseconds)
 * @returns {number|null} - Token age in seconds or null if invalid
 */
function calculateTokenAge(createdAt) {
  if (!createdAt) return null;

  // Convert to seconds if in milliseconds
  const createdSec =
    createdAt < 1e10 ? createdAt : Math.floor(createdAt / 1000);
  const now = Math.floor(Date.now() / 1000);
  return now - createdSec;
}

/**
 * Extract launchpad name from pools
 * @param {Array} pools - Array of pool objects
 * @param {Object} mainPool - Main pool object
 * @returns {{launchPadName: string|null, marketName: string|null}}
 */
function extractLaunchpadInfo(pools, mainPool) {
  try {
    // Search all pools for launchpad data
    if (pools && Array.isArray(pools)) {
      for (const pool of pools) {
        if (pool.launchpad?.name) {
          return {
            launchPadName: pool.launchpad.name.toLowerCase(),
            marketName: pool.market.toLowerCase(),
          };
        } else if (pool.meteoraCurve?.name) {
          return {
            launchPadName: pool.meteoraCurve.name.toLowerCase(),
            marketName: pool.market.toLowerCase(),
          };
        }
      }
    }

    // Fallback to main pool
    if (mainPool) {
      return {
        launchPadName: mainPool.market.toLowerCase(),
        marketName: mainPool.market.toLowerCase(),
      };
    }

    return { launchPadName: null, marketName: null };
  } catch (error) {
    console.error("[TOKEN-HELPERS] Error extracting launchpad info:", error);
    return { launchPadName: null, marketName: null };
  }
}

/**
 * Prepare token data for database storage by extracting raw numeric values
 * @param {Object} tokenData - The token data with nested display/value objects
 * @returns {Object} - Token data with raw values for database columns
 */
function prepareTokenDataForDatabase(tokenData) {
  const dbData = { ...tokenData };

  // Extract raw values from nested objects for database storage
  const fieldsToExtract = [
    "tokenSupply",
    "priceInSol",
    "priceInUsd",
    "devHoldings",
    "volume24h",
    "price",
    "liquidity",
    "volume",
    "marketCap",
  ];

  fieldsToExtract.forEach((field) => {
    if (dbData[field]?.value !== undefined) {
      dbData[field] = dbData[field].value;
    } else if (
      typeof dbData[field] === "object" &&
      dbData[field] !== null &&
      dbData[field].displayValue !== undefined
    ) {
      // If it has displayValue but no value, use displayValue as fallback
      dbData[field] = parseFloat(dbData[field].displayValue) || 0;
    }
  });

  return dbData;
}

/**
 * Minimize token data for WebSocket transmission
 * @param {Object} tokenData - Full token data
 * @returns {Object} - Minimized token data
 */
function minimizeTokenData(tokenData) {
  // Minimize pools array to include only essential fields for chart
  const minimizedPools =
    tokenData.pools?.map((pool) => ({
      poolId: pool.poolId,
      tokenAddress: pool.tokenAddress,
      market: pool.market,
      tokenSupply: pool.tokenSupply,
      liquidity: pool.liquidity,
      price: pool.price,
      createdAt: pool.createdAt,
    })) || [];

  return {
    _v: tokenData._v || 1,
    id: tokenData.tokenAddress,
    tokenAddress: tokenData.tokenAddress,
    token: tokenData.token,
    launchPadName: tokenData.launchPadName,
    marketName: tokenData.marketName,
    poolsMarket: tokenData.pools?.map((pool) => pool.market) || [],
    pools: minimizedPools, // Include minimized pools array for chart components
    pool: tokenData.pool,
    age: tokenData.age,
    createdAt: tokenData.createdAt,
    timestamp: tokenData.createdAt,
    creation: tokenData.creation,
    tokenSupply: tokenData.tokenSupply?.displayValue || tokenData.tokenSupply,
    priceInSol: tokenData.priceInSol?.displayValue || tokenData.priceInSol,
    priceInUsd: tokenData.priceInUsd?.displayValue || tokenData.priceInUsd,
    price: tokenData.price,
    liquidity: tokenData.liquidity,
    volume: tokenData.volume,
    marketCap: tokenData.marketCap,
    buys: tokenData.buys,
    sells: tokenData.sells,
    txns: tokenData.txns,
    percentages: tokenData.percentages,
    holdersCount: tokenData.holdersCount,
    topHoldersCount: tokenData.topHoldersCount,
    holdersPercentage: tokenData.holdersPercentage,
    topTenHoldersPercentage: tokenData.topTenHoldersPercentage,
    devAddress: tokenData.devAddress,
    devHoldings: tokenData.devHoldings?.displayValue || tokenData.devHoldings,
    devHoldingsPercentage: tokenData.devHoldingsPercentage,
    dexScreener: tokenData.dexScreener,
    volume24h:
      tokenData.volume24h?.displayValue || formatNumber(tokenData.volume24h),
    snipers: tokenData.snipers,
    insiders: tokenData.insiders,
    rugged: tokenData.rugged,
    bundled: tokenData.bundled,
    kol: tokenData.kol,
    bubbleMap: tokenData.bubbleMap,
    bubbleMapCluster: tokenData.bubbleMapCluster,
    bundleCount: tokenData.bundleCount,
  };
}

module.exports = {
  calculateTokenPriceFromLiquidity,
  calculateMarketCapFromPool,
  selectMainPool,
  calculateTokenAge,
  extractLaunchpadInfo,
  prepareTokenDataForDatabase,
  minimizeTokenData,
};
