/**
 * Watchlist Helper Utilities
 * Centralized helper functions for watchlist operations
 */

const { createLogger } = require("./logger");

// Initialize logger
const logger = createLogger("WATCHLIST-HELPERS");

// All timeframes in order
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
 * Build all timeframes with default value
 * @param {*} value - Default value for all timeframes
 * @returns {Object} - Object with all timeframes
 */
const buildAllTimeframeValues = (value) => {
  const result = {};
  for (const timeframe of ALL_TIMEFRAMES) {
    result[timeframe] = value;
  }
  return result;
};

/**
 * Extract all timeframes from stats data with cascading fallback
 * @param {Object} statsData - Stats data object
 * @returns {Object} - Stats object with all timeframes filled
 */
const extractAllTimeframes = (statsData) => {
  // Helper to get value with cascading fallback
  const getValue = (timeframe, property, fallbackValue = null) => {
    // Try current timeframe first
    if (
      statsData[timeframe]?.[property] !== undefined &&
      statsData[timeframe]?.[property] !== null
    ) {
      return statsData[timeframe][property];
    }

    // Find the index of current timeframe
    const currentIndex = ALL_TIMEFRAMES.indexOf(timeframe);
    if (currentIndex === -1) return fallbackValue;

    // Try shorter timeframes (earlier in the array)
    for (let i = currentIndex - 1; i >= 0; i--) {
      const fallbackTimeframe = ALL_TIMEFRAMES[i];
      if (
        statsData[fallbackTimeframe]?.[property] !== undefined &&
        statsData[fallbackTimeframe]?.[property] !== null
      ) {
        return statsData[fallbackTimeframe][property];
      }
    }

    return fallbackValue;
  };

  // Helper to get volume total with fallback
  const getVolumeTotal = (timeframe) => {
    if (
      statsData[timeframe]?.volume?.total !== undefined &&
      statsData[timeframe]?.volume?.total !== null
    ) {
      return statsData[timeframe].volume.total;
    }

    const currentIndex = ALL_TIMEFRAMES.indexOf(timeframe);
    if (currentIndex === -1) return null;

    for (let i = currentIndex - 1; i >= 0; i--) {
      const fallbackTimeframe = ALL_TIMEFRAMES[i];
      if (
        statsData[fallbackTimeframe]?.volume?.total !== undefined &&
        statsData[fallbackTimeframe]?.volume?.total !== null
      ) {
        return statsData[fallbackTimeframe].volume.total;
      }
    }

    return null;
  };

  // Build object with all timeframes
  const result = {};
  for (const timeframe of ALL_TIMEFRAMES) {
    result[timeframe] = {
      priceChangePercentage: getValue(timeframe, "priceChangePercentage", 0),
      price: getValue(timeframe, "price", null),
      volume: {
        total: getVolumeTotal(timeframe),
      },
    };
  }

  return result;
};

/**
 * Create default watchlist data structure
 * @param {string} tokenAddress - Token address
 * @returns {Object} - Default watchlist data
 */
const createDefaultWatchlistData = (tokenAddress) => {
  return {
    tokenAddress,
    token: {
      name: null,
      symbol: null,
      image: null,
      mint: tokenAddress,
      createdAt: null,
    },
    price: 0,
    marketCap: 0,
    priceInUsd: 0,
    liquidity: 0,
    volume: 0,
    priceChange: {
      percentages: buildAllTimeframeValues(0),
      values: buildAllTimeframeValues(0),
    },
    volumeChange: {
      percentages: buildAllTimeframeValues(0),
      values: buildAllTimeframeValues(0),
    },
    marketCapChange: 0,
    liquidityChange: 0,
    createdAt: null,
    tokenAge: null,
  };
};

/**
 * Calculate token age from creation timestamp
 * @param {string|number} createdAt - Creation timestamp
 * @returns {number|null} - Token age in seconds or null
 */
const calculateTokenAge = (createdAt) => {
  if (!createdAt) return null;

  try {
    return Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000);
  } catch (error) {
    logger.error("Error calculating token age", { error: error.message });
    return null;
  }
};

/**
 * Calculate market cap change percentage
 * @param {number} newMarketCap - New market cap
 * @param {number} oldMarketCap - Old market cap
 * @param {number} fallback - Fallback value
 * @returns {number} - Market cap change percentage
 */
const calculateMarketCapChange = (newMarketCap, oldMarketCap, fallback = 0) => {
  if (!newMarketCap || !oldMarketCap) return fallback;
  return ((newMarketCap - oldMarketCap) / oldMarketCap) * 100;
};

/**
 * Calculate price change percentage
 * @param {number} newPrice - New price
 * @param {number} oldPrice - Old price
 * @returns {number} - Price change percentage
 */
const calculatePriceChange = (newPrice, oldPrice) => {
  if (!newPrice || !oldPrice) return 0;
  return ((newPrice - oldPrice) / oldPrice) * 100;
};

/**
 * Extract market cap from primary update data
 * @param {Object} data - Primary update data
 * @returns {number|null} - Market cap or null
 */
const extractMarketCap = (data) => {
  let marketCap = data?.marketCap?.usd || null;

  // Calculate from price * supply if not provided
  if (!marketCap && data?.price?.usd && data?.tokenSupply) {
    marketCap = data.price.usd * data.tokenSupply;
  }

  return marketCap;
};

/**
 * Extract current price from stats data with fallback chain
 * @param {Object} allStats - All stats data
 * @param {number} fallback - Fallback value
 * @returns {number} - Current price
 */
const extractCurrentPriceFromStats = (allStats, fallback = 0) => {
  return (
    allStats["24h"]?.price ||
    allStats["12h"]?.price ||
    allStats["6h"]?.price ||
    allStats["1h"]?.price ||
    allStats["5m"]?.price ||
    fallback
  );
};

/**
 * Build price change data from stats
 * @param {Object} allStats - All stats data
 * @param {Object} lastWatchlistData - Last watchlist data
 * @returns {Object} - Price change data with percentages and values
 */
const buildPriceChangeFromStats = (allStats, lastWatchlistData) => {
  const percentages = {};
  const values = {};

  for (const timeframe of ALL_TIMEFRAMES) {
    if (allStats[timeframe]?.priceChangePercentage !== undefined) {
      percentages[timeframe] = allStats[timeframe].priceChangePercentage;
    } else {
      percentages[timeframe] =
        lastWatchlistData.priceChange?.percentages?.[timeframe] || 0;
    }

    if (
      allStats[timeframe]?.price !== undefined &&
      allStats[timeframe]?.price !== null
    ) {
      values[timeframe] = allStats[timeframe].price;
    } else {
      values[timeframe] =
        lastWatchlistData.priceChange?.values?.[timeframe] || 0;
    }
  }

  return { percentages, values };
};

/**
 * Build volume change data from stats
 * @param {Object} allStats - All stats data
 * @param {Object} lastWatchlistData - Last watchlist data
 * @returns {Object} - Volume change data with percentages and values
 */
const buildVolumeChangeFromStats = (allStats, lastWatchlistData) => {
  const values = {};

  for (const timeframe of ALL_TIMEFRAMES) {
    if (
      allStats[timeframe]?.volume?.total !== undefined &&
      allStats[timeframe]?.volume?.total !== null
    ) {
      values[timeframe] = allStats[timeframe].volume.total;
    } else {
      values[timeframe] =
        lastWatchlistData.volumeChange?.values?.[timeframe] || 0;
    }
  }

  return {
    percentages: lastWatchlistData.volumeChange?.percentages || {},
    values,
  };
};

/**
 * Merge primary update data with existing watchlist data
 * @param {Object} lastWatchlistData - Last watchlist data
 * @param {Object} primaryData - Primary update data
 * @param {Object} tokenMetadata - Token metadata
 * @param {number} marketCapChange - Market cap change percentage
 * @returns {Object} - Merged watchlist data
 */
const mergePrimaryUpdateData = (
  lastWatchlistData,
  primaryData,
  tokenMetadata,
  marketCapChange
) => {
  const { priceUsd, marketCap, liquidity, volume24h, createdAt, tokenAge } =
    primaryData;

  return {
    ...lastWatchlistData,
    token: tokenMetadata,
    price:
      priceUsd !== null && priceUsd !== undefined
        ? priceUsd
        : lastWatchlistData.price,
    marketCap:
      marketCap !== null && marketCap !== undefined
        ? marketCap
        : lastWatchlistData.marketCap,
    priceInUsd:
      priceUsd !== null && priceUsd !== undefined
        ? priceUsd
        : lastWatchlistData.priceInUsd,
    liquidity:
      liquidity !== null && liquidity !== undefined
        ? liquidity
        : lastWatchlistData.liquidity,
    volume:
      volume24h !== null && volume24h !== undefined
        ? volume24h
        : lastWatchlistData.volume,
    marketCapChange,
    createdAt,
    tokenAge,
  };
};

/**
 * Merge stats update data with existing watchlist data
 * @param {Object} lastWatchlistData - Last watchlist data
 * @param {Object} allStats - All stats data
 * @param {number} currentPrice - Current price from stats
 * @param {number} tokenAge - Token age
 * @returns {Object} - Merged watchlist data
 */
const mergeStatsUpdateData = (
  lastWatchlistData,
  allStats,
  currentPrice,
  tokenAge
) => {
  const priceChange = buildPriceChangeFromStats(allStats, lastWatchlistData);
  const volumeChange = buildVolumeChangeFromStats(allStats, lastWatchlistData);

  return {
    ...lastWatchlistData,
    price: currentPrice !== null ? currentPrice : lastWatchlistData.price,
    priceInUsd:
      currentPrice !== null ? currentPrice : lastWatchlistData.priceInUsd,
    volume:
      allStats["24h"]?.volume?.total !== undefined &&
      allStats["24h"]?.volume?.total !== null
        ? allStats["24h"].volume.total
        : lastWatchlistData.volume,
    priceChange,
    volumeChange,
    tokenAge,
  };
};

module.exports = {
  ALL_TIMEFRAMES,
  buildAllTimeframeValues,
  extractAllTimeframes,
  createDefaultWatchlistData,
  calculateTokenAge,
  calculateMarketCapChange,
  calculatePriceChange,
  extractMarketCap,
  extractCurrentPriceFromStats,
  buildPriceChangeFromStats,
  buildVolumeChangeFromStats,
  mergePrimaryUpdateData,
  mergeStatsUpdateData,
};
