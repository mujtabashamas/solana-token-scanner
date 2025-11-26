/**
 * Update Handler Utilities
 * Centralized handlers for different types of token updates
 */

const { createLogger } = require("./logger");
const { formatNumber } = require("./formatters");

// Initialize logger
const logger = createLogger("UPDATE-HANDLERS");

/**
 * Handle transaction update data
 * @param {string} tokenAddress - Token address
 * @param {Object} transaction - Transaction data
 * @param {Object} tokenMetadata - Token metadata from stream manager
 * @returns {Object} - Enhanced transaction with market cap
 */
const handleTransactionData = (tokenAddress, transaction, tokenMetadata) => {
  const currentTokenInfo = tokenMetadata?.initialData?.tokenInfo;
  const currentMarketCap =
    currentTokenInfo?.marketCap || transaction.marketCap || null;

  // Create enhanced transaction with marketCap at the time of transaction
  const enhancedTransaction = {
    ...transaction,
    marketCap: currentMarketCap,
  };

  // Log market cap for debugging
  const mcDisplay = currentMarketCap
    ? typeof currentMarketCap === "object"
      ? `${currentMarketCap.displayValue} (raw: ${currentMarketCap.value})`
      : currentMarketCap
    : "NULL";

  logger.info("Transaction with market cap", {
    tokenAddress: tokenAddress.slice(0, 8) + "...",
    type: transaction.type,
    amount: transaction.amount,
    marketCap: mcDisplay,
  });

  return enhancedTransaction;
};

/**
 * Store transaction in cached data
 * @param {Object} tokenMetadata - Token metadata
 * @param {Object} enhancedTransaction - Enhanced transaction
 * @param {string} tokenAddress - Token address
 */
const storeTransactionInCache = (
  tokenMetadata,
  enhancedTransaction,
  tokenAddress
) => {
  if (!tokenMetadata?.initialData) {
    return;
  }

  // Initialize or convert transactionsData to array if needed
  if (!tokenMetadata.initialData.transactionsData) {
    tokenMetadata.initialData.transactionsData = [];
  } else if (!Array.isArray(tokenMetadata.initialData.transactionsData)) {
    logger.warn("transactionsData is not an array, converting", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      type: typeof tokenMetadata.initialData.transactionsData,
    });

    // Try to extract transactions array from object structure
    if (tokenMetadata.initialData.transactionsData.transactions) {
      tokenMetadata.initialData.transactionsData = Array.isArray(
        tokenMetadata.initialData.transactionsData.transactions
      )
        ? tokenMetadata.initialData.transactionsData.transactions
        : [];
    } else {
      tokenMetadata.initialData.transactionsData = [];
    }
  }

  // Ensure it's an array before trying to add to it
  if (!Array.isArray(tokenMetadata.initialData.transactionsData)) {
    logger.error("transactionsData is still not an array after conversion", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      type: typeof tokenMetadata.initialData.transactionsData,
    });
    tokenMetadata.initialData.transactionsData = [];
  }

  // Add to the beginning of the array (newest first)
  tokenMetadata.initialData.transactionsData.unshift(enhancedTransaction);

  // Limit to last 100 transactions to prevent memory bloat
  if (tokenMetadata.initialData.transactionsData.length > 100) {
    tokenMetadata.initialData.transactionsData =
      tokenMetadata.initialData.transactionsData.slice(0, 100);
  }

  logger.info("Stored transaction in cache", {
    tokenAddress: tokenAddress.slice(0, 8) + "...",
    totalCached: tokenMetadata.initialData.transactionsData.length,
  });
};

/**
 * Extract holders count from holders data
 * @param {*} holdersData - Holders data from WebSocket
 * @returns {number|null} - Holders count or null
 */
const extractHoldersCount = (holdersData) => {
  if (!holdersData) {
    return null;
  }

  if (typeof holdersData === "number") {
    return holdersData;
  }

  if (holdersData.total) {
    return holdersData.total;
  }

  if (holdersData.count) {
    return holdersData.count;
  }

  if (Array.isArray(holdersData)) {
    return holdersData.length;
  }

  return null;
};

/**
 * Log primary update details
 * @param {string} tokenAddress - Token address
 * @param {Object} tokenData - Token data
 */
const logPrimaryUpdate = (tokenAddress, tokenData) => {
  const mcValue = tokenData.marketCap?.usd || tokenData.marketCapUsd || "N/A";
  const priceValue = tokenData.price?.usd || tokenData.priceUsd || "N/A";

  // logger.info("Primary pool update", {
  //   tokenAddress: tokenAddress.slice(0, 8) + "...",
  //   price: `$${priceValue}`,
  //   marketCap:
  //     typeof mcValue === "number" ? `$${mcValue.toLocaleString()}` : mcValue,
  // });
};

/**
 * Log snipers update details
 * @param {string} tokenAddress - Token address
 * @param {Object} sniperData - Sniper data
 */
const logSnipersUpdate = (tokenAddress, sniperData) => {
  const preview = sniperData
    ? JSON.stringify(sniperData).substring(0, 100) + "..."
    : "No data";

  logger.info("Snipers update", {
    tokenAddress: tokenAddress.slice(0, 8) + "...",
    preview,
  });
};

/**
 * Log insiders update details
 * @param {string} tokenAddress - Token address
 * @param {Object} insiderData - Insider data
 */
const logInsidersUpdate = (tokenAddress, insiderData) => {
  const preview = insiderData
    ? JSON.stringify(insiderData).substring(0, 100) + "..."
    : "No data";

  logger.info("Insiders update", {
    tokenAddress: tokenAddress.slice(0, 8) + "...",
    preview,
  });
};

/**
 * Log dev holding update details
 * @param {string} tokenAddress - Token address
 * @param {Object} devData - Dev data
 */
const logDevHoldingUpdate = (tokenAddress, devData) => {
  const preview = devData
    ? JSON.stringify(devData).substring(0, 100) + "..."
    : "No data";

  logger.info("Dev holding update", {
    tokenAddress: tokenAddress.slice(0, 8) + "...",
    preview,
  });
};

/**
 * Log top 10 update details
 * @param {string} tokenAddress - Token address
 * @param {Object} top10Data - Top 10 data
 */
const logTop10Update = (tokenAddress, top10Data) => {
  const preview = top10Data
    ? JSON.stringify(top10Data).substring(0, 100) + "..."
    : "No data";

  logger.info("Top 10 holders update", {
    tokenAddress: tokenAddress.slice(0, 8) + "...",
    preview,
  });
};

/**
 * Log stats update details
 * @param {string} tokenAddress - Token address
 * @param {Object} statsData - Stats data
 */
const logStatsUpdate = (tokenAddress, statsData) => {
  logger.info("Stats update", {
    tokenAddress: tokenAddress.slice(0, 8) + "...",
    timeframes: Object.keys(statsData || {}).length,
  });
};

/**
 * Log holders update details
 * @param {string} tokenAddress - Token address
 * @param {Object} holdersData - Holders data
 */
const logHoldersUpdate = (tokenAddress, holdersData) => {
  const count = holdersData
    ? holdersData.total || holdersData.count || holdersData.length || "N/A"
    : "No data";

  logger.debug("Holders count update", {
    tokenAddress: tokenAddress.slice(0, 8) + "...",
    holders: count,
  });
};

/**
 * Log metadata update details
 * @param {string} tokenAddress - Token address
 * @param {Object} metadataData - Metadata data
 */
const logMetadataUpdate = (tokenAddress, metadataData) => {
  logger.info("Metadata update", {
    tokenAddress: tokenAddress.slice(0, 8) + "...",
    name: metadataData.name,
    symbol: metadataData.symbol,
    hasImage: !!metadataData.image,
  });
};

module.exports = {
  handleTransactionData,
  storeTransactionInCache,
  extractHoldersCount,
  logPrimaryUpdate,
  logSnipersUpdate,
  logInsidersUpdate,
  logDevHoldingUpdate,
  logTop10Update,
  logStatsUpdate,
  logHoldersUpdate,
  logMetadataUpdate,
};
