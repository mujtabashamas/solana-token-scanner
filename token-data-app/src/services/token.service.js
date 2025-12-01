/**
 * Token Service - Refactored Version
 * Handles token data fetching, formatting, and database operations
 *
 * IMPROVEMENTS:
 * - All imports at top
 * - Using shared utility modules
 * - Better error handling
 * - Clearer function separation
 * - Reduced code duplication
 */

// ============================================================================
// IMPORTS - All at the top for clarity
// ============================================================================

// External dependencies
const { Client } = require("@solana-tracker/data-api");

// Internal utilities
const { getIpfsMetadata } = require("../utils/ipfs");
const { formatNumber } = require("../utils/formatters");
const { validateTokenAddress } = require("../utils/validators");
const { createLogger } = require("../utils/logger");
const {
  calculateTokenPriceFromLiquidity,
  calculateMarketCapFromPool,
  selectMainPool,
  extractLaunchpadInfo,
  prepareTokenDataForDatabase,
  minimizeTokenData,
} = require("../utils/token-helpers");

// Database
const { AppDataSource } = require("./postgres.service");
const Token = require("../entities/token.entity");

// Configuration
const CONFIG = require("../config");

// SDKs (currently unused but kept for future use)
const dexscreenerSDK = require("../sdks/dexscreener-sdk");
const bitquerySDK = require("../sdks/bitquery-sdk");
const walletSDK = require("../sdks/wallet-sdk");

// ============================================================================
// INITIALIZATION
// ============================================================================

const logger = createLogger("TOKEN-SERVICE");

// Initialize Solana Tracker client
const client = new Client({
  apiKey: CONFIG.SOL_TRACKER_API_KEY,
});

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Initialize token data structure with default values
 * @param {Object} oldData - Previous token data (optional)
 * @returns {Object} - Initialized token data structure
 */
function initializeTokenData(oldData = null) {
  return {
    _v: oldData?._v || 1,
    tokenAddress: null,
    token: null,
    socials: {},
    launchPadName: null,
    marketName: null,
    pools: [],
    pool: null,
    verified: false,
    age: 0,
    createdAt: null,
    tokenSupply: {
      displayValue: oldData?.tokenSupply?.displayValue || 0,
      value: oldData?.tokenSupply?.value || 0,
    },
    priceInSol: {
      displayValue: oldData?.priceInSol?.displayValue || 0,
      value: oldData?.priceInSol?.value || 0,
    },
    priceInUsd: {
      displayValue: oldData?.priceInUsd?.displayValue || 0,
      value: oldData?.priceInUsd?.value || 0,
    },
    price: {
      displayValue: oldData?.price?.displayValue || 0,
      value: oldData?.price?.value || 0,
      change: oldData?.price?.change || 0,
    },
    liquidity: {
      displayValue: oldData?.liquidity?.displayValue || 0,
      value: oldData?.liquidity?.value || 0,
      change: oldData?.liquidity?.change || 0,
    },
    volume: {
      displayValue: oldData?.volume?.displayValue || 0,
      value: oldData?.volume?.value || 0,
      change: oldData?.volume?.change || 0,
    },
    marketCap: {
      displayValue: oldData?.marketCap?.displayValue || 0,
      value: oldData?.marketCap?.value || 0,
      change: oldData?.marketCap?.change || 0,
    },
    risk: null,
    buys: 0,
    sells: 0,
    txns: 0,
    percentages: {
      oneMin: oldData?.percentages?.oneMin || 0,
      fiveMin: oldData?.percentages?.fiveMin || 0,
      fifteenMin: oldData?.percentages?.fifteenMin || 0,
      thirtyMin: oldData?.percentages?.thirtyMin || 0,
      oneHour: oldData?.percentages?.oneHour || 0,
      twoHour: oldData?.percentages?.twoHour || 0,
      threeHour: oldData?.percentages?.threeHour || 0,
      fourHour: oldData?.percentages?.fourHour || 0,
      fiveHour: oldData?.percentages?.fiveHour || 0,
      sixHour: oldData?.percentages?.sixHour || 0,
      twelveHour: oldData?.percentages?.twelveHour || 0,
      twentyFourHour: oldData?.percentages?.twentyFourHour || 0,
    },
    holdersCount: 0,
    topHoldersCount: 0,
    holdersPercentage: 0,
    topTenHoldersPercentage: null,
    devAddress: null,
    devHoldings: {
      displayValue: oldData?.devHoldings?.displayValue || 0,
      value: oldData?.devHoldings?.value || 0,
    },
    devHoldingsPercentage: 0,
    dexScreener: null,
    volume24h: {
      displayValue: oldData?.volume24h?.displayValue || 0,
      value: oldData?.volume24h?.value || 0,
    },
    snipers: null,
    insiders: null,
    rugged: false,
  };
}

/**
 * Process token info from API response
 * @param {Object} tokenInfoResult - Token info from Solana Tracker
 * @param {Object} data - Token data object to populate
 */
async function processTokenInfo(tokenInfoResult, data) {
  // Handle missing image - fetch from IPFS if needed
  if (!tokenInfoResult.token?.image && tokenInfoResult.token?.uri) {
    try {
      const ipfsMetadata = await getIpfsMetadata(tokenInfoResult.token.uri);
      if (ipfsMetadata?.image) {
        tokenInfoResult.token.image = ipfsMetadata.image;
      }
    } catch (error) {
      logger.warn("Error fetching IPFS metadata", { error: error.message });
    }
  }

  // Set token data
  data.token = tokenInfoResult.token;

  // Extract socials
  if (data.token?.strictSocials) {
    data.socials = { ...data.token.socials };
  }
  if (data.token?.extensions) {
    data.socials = { ...data.token.extensions };
  }

  // Set basic properties
  data.verified = tokenInfoResult.hasFileMetaData;
  data.risk = tokenInfoResult.risk;
  data.buys = tokenInfoResult?.buys || 0;
  data.sells = tokenInfoResult?.sells || 0;
  data.txns = tokenInfoResult?.txns || 0;
  data.holdersCount = tokenInfoResult?.holders || 0;

  // Process percentages
  data.percentages = {
    oneMin:
      Math.round(tokenInfoResult?.events["1m"]?.priceChangePercentage || 0) ||
      0,
    fiveMin:
      Math.round(tokenInfoResult?.events["5m"]?.priceChangePercentage || 0) ||
      0,
    fifteenMin:
      Math.round(tokenInfoResult?.events["15m"]?.priceChangePercentage || 0) ||
      0,
    thirtyMin:
      Math.round(tokenInfoResult?.events["30m"]?.priceChangePercentage || 0) ||
      0,
    oneHour:
      Math.round(tokenInfoResult?.events["1h"]?.priceChangePercentage || 0) ||
      0,
    twoHour:
      Math.round(tokenInfoResult?.events["2h"]?.priceChangePercentage || 0) ||
      0,
    threeHour:
      Math.round(tokenInfoResult?.events["3h"]?.priceChangePercentage || 0) ||
      0,
    fourHour:
      Math.round(tokenInfoResult?.events["4h"]?.priceChangePercentage || 0) ||
      0,
    fiveHour:
      Math.round(tokenInfoResult?.events["5h"]?.priceChangePercentage || 0) ||
      0,
    sixHour:
      Math.round(tokenInfoResult?.events["6h"]?.priceChangePercentage || 0) ||
      0,
    twelveHour:
      Math.round(tokenInfoResult?.events["12h"]?.priceChangePercentage || 0) ||
      0,
    twentyFourHour:
      Math.round(tokenInfoResult?.events["24h"]?.priceChangePercentage || 0) ||
      0,
  };
}

/**
 * Process pool data and calculate derived values
 * @param {Object} data - Token data object
 * @param {Object} oldData - Previous token data for change calculation
 */
function processPoolData(data, oldData) {
  if (!data.pool) return;

  const pool = data.pool;
  data.devAddress = pool.deployer;

  // Calculate prices
  let priceInSolValue = parseFloat(pool?.price?.sol || 0);
  let priceInUsdValue = parseFloat(pool?.price?.usd || 0);

  // If price is 0, try to calculate from liquidity
  if (priceInUsdValue === 0) {
    priceInUsdValue = calculateTokenPriceFromLiquidity(pool);

    // Also calculate SOL price if possible
    if (priceInUsdValue > 0 && pool.meteoraDynV2?.quoteLiquidity?.quote) {
      const quoteSol = pool.meteoraDynV2.quoteLiquidity.quote;
      const quoteUsd = pool.meteoraDynV2.quoteLiquidity.usd;
      const solPrice = quoteUsd / quoteSol;
      priceInSolValue = priceInUsdValue / solPrice;
    }
  }

  // Set price data
  data.priceInSol = {
    displayValue: formatNumber(priceInSolValue),
    value: priceInSolValue,
  };
  data.priceInUsd = {
    displayValue: formatNumber(priceInUsdValue),
    value: priceInUsdValue,
  };
  data.price.displayValue = formatNumber(priceInUsdValue);
  data.price.value = priceInUsdValue;
  data.price.change = Math.round(
    ((data.price.value - (oldData?.price?.value || 0)) /
      (oldData?.price?.value || 1)) *
      100
  );

  // Calculate market cap
  let marketCapValue = parseFloat(pool?.marketCap?.usd || 0);
  if (marketCapValue === 0 && priceInUsdValue > 0) {
    marketCapValue = calculateMarketCapFromPool(pool, priceInUsdValue);
  }

  data.marketCap.displayValue = formatNumber(marketCapValue);
  data.marketCap.value = marketCapValue;
  data.marketCap.change = Math.round(
    ((data.marketCap.value - (oldData?.marketCap?.value || 0)) /
      (oldData?.marketCap?.value || 1)) *
      100
  );

  // Set liquidity
  data.liquidity.displayValue = formatNumber(
    parseInt(pool?.liquidity?.usd || 0)
  );
  data.liquidity.value = parseFloat(pool?.liquidity?.usd || 0);
  data.liquidity.change = Math.round(
    ((data.liquidity.value - (oldData?.liquidity?.value || 0)) /
      (oldData?.liquidity?.value || 1)) *
      100
  );

  // Set volume
  if (pool?.txns) {
    data.volume.displayValue = formatNumber(parseInt(pool?.txns?.volume || 0));
    data.volume.value = parseFloat(pool?.txns?.volume || 0);
    data.volume.change = Math.round(
      ((data.volume.value - (oldData?.volume?.value || 0)) /
        (oldData?.volume?.value || 1)) *
        100
    );
  }

  // Set volume24h and token supply
  const volume24hValue = parseFloat(pool?.txns?.volume24h || 0);
  const tokenSupplyValue = parseInt(pool?.tokenSupply || 0);

  data.volume24h = {
    displayValue: formatNumber(volume24hValue),
    value: volume24hValue,
  };
  data.tokenSupply = {
    displayValue: formatNumber(tokenSupplyValue),
    value: tokenSupplyValue,
  };

  // Calculate age and createdAt
  let createdAt = null;
  if (pool?.createdAt) {
    createdAt = pool.createdAt;
  } else if (data.token?.creation?.created_time) {
    createdAt = data.token.creation.created_time;
  } else {
    createdAt = Math.floor(Date.now() / 1000);
    logger.warn("No creation time found, using current timestamp", {
      tokenAddress: data.tokenAddress,
    });
  }

  const createdTimeMs = createdAt < 1e10 ? createdAt * 1000 : createdAt;
  data.age = Math.floor((Date.now() - createdTimeMs) / 1000);
  data.createdAt = createdTimeMs;

  // Store creation metadata
  if (data.token?.creation) {
    data.creation = {
      creator: data.token.creation.creator,
      created_tx: data.token.creation.created_tx,
      created_time: data.token.creation.created_time,
    };
  }

  // Extract launchpad info
  const launchpadInfo = extractLaunchpadInfo(data.pools, data.pool);
  data.launchPadName = launchpadInfo.launchPadName;
  data.marketName = launchpadInfo.marketName;
}

/**
 * Process risk data (snipers, insiders, dev holdings, top 10)
 * @param {Object} tokenInfoResult - Token info from API
 * @param {Object} data - Token data object
 */
function processRiskData(tokenInfoResult, data) {
  // Risk data is at root level of API response, not inside "data"
  const riskData = tokenInfoResult?.risk || tokenInfoResult?.data?.risk;
  if (!riskData) return;

  // Transform snipers data (always include even if count is 0)
  const snipersData = riskData.snipers;
  data.snipers =
    snipersData !== undefined && snipersData !== null
      ? {
          count: snipersData.count || 0,
          totalBalance: snipersData.totalBalance || 0,
          totalPercentage: snipersData.totalPercentage || 0,
          wallets: snipersData.wallets || [],
        }
      : {
          count: 0,
          totalBalance: 0,
          totalPercentage: 0,
          wallets: [],
        };

  // Transform insiders data (always include even if count is 0)
  const insidersData = riskData.insiders;
  data.insiders =
    insidersData !== undefined && insidersData !== null
      ? {
          count: insidersData.count || 0,
          totalBalance: insidersData.totalBalance || 0,
          totalPercentage: insidersData.totalPercentage || 0,
          wallets: insidersData.wallets || [],
        }
      : {
          count: 0,
          totalBalance: 0,
          totalPercentage: 0,
          wallets: [],
        };

  // Top 10 holders percentage (API returns as percentage, e.g., 16.8575 = 16.86%)
  const top10 = riskData.top10 || 0;
  data.topTenHoldersPercentage = top10 && !isNaN(top10) ? Math.round(top10) : 0;

  // Dev holdings
  const devHoldingsValue = parseFloat(riskData.dev?.amount || 0);
  data.devHoldings = {
    displayValue: formatNumber(devHoldingsValue),
    value: devHoldingsValue,
  };
  data.devHoldingsPercentage = Math.round(riskData.dev?.percentage || 0);

  // Rugged status
  data.rugged = riskData.rugged;
}

// ============================================================================
// MAIN FUNCTIONS
// ============================================================================

/**
 * Fetch comprehensive token data from Solana Tracker API
 * @param {string} tokenAddress - Token address to fetch
 * @param {Object} oldData - Previous token data for change calculation
 * @returns {Promise<Object>} - Token data response
 */
async function fetchTokenData(tokenAddress, oldData) {
  try {
    // Validate token address
    const validation = validateTokenAddress(tokenAddress);
    if (!validation.valid) {
      logger.error("Invalid token address", {
        tokenAddress,
        error: validation.error,
      });
      return {
        status: false,
        message: validation.error,
        data: null,
        error: validation.error,
      };
    }

    // Initialize data structure
    const data = initializeTokenData(oldData);
    data.tokenAddress = tokenAddress;

    // Fetch token info from Solana Tracker
    let tokenInfoResult;
    try {
      tokenInfoResult = await client.getTokenInfo(tokenAddress);
      // console.log(tokenInfoResult);
    } catch (error) {
      logger.error("Error calling getTokenInfo", {
        tokenAddress,
        error: error.message,
      });
      return {
        status: false,
        message: `Error fetching token info: ${error.message}`,
        data: null,
      };
    }

    if (!tokenInfoResult) {
      return {
        status: false,
        message: "No data returned from Solana Tracker",
        data: null,
      };
    }

    // Process token info
    await processTokenInfo(tokenInfoResult, data);

    // Find and process pools
    data.pools = tokenInfoResult.pools || [];
    data.pool = selectMainPool(data.pools);

    // Process pool data
    processPoolData(data, oldData);

    // Process risk data
    logger.debug("Before processRiskData", {
      tokenAddress,
      hasRiskData: !!tokenInfoResult?.data?.risk,
      riskData: tokenInfoResult?.data?.risk,
    });
    processRiskData(tokenInfoResult, data);
    logger.debug("After processRiskData", {
      tokenAddress,
      snipers: data.snipers,
      insiders: data.insiders,
      topTenHoldersPercentage: data.topTenHoldersPercentage,
      devHoldings: data.devHoldings,
      devHoldingsPercentage: data.devHoldingsPercentage,
    });

    // Save to database
    await upsertToken(data);

    // console.log(JSON.stringify(minimizeTokenData(data), null, 2));
    return {
      data: minimizeTokenData(data),
      message: "Token info fetched successfully",
      error: null,
    };
  } catch (error) {
    logger.error("Error fetching token data", {
      tokenAddress,
      error: error.message,
    });
    return {
      data: null,
      message: error?.message || "Something went wrong",
      error: error,
    };
  }
}

/**
 * Format new token data from WebSocket/stream
 * @param {Object} newToken - New token data from stream
 * @returns {Promise<Object>} - Formatted token data
 */
async function formatNewTokenData(newToken) {
  try {
    // Validate input
    if (!newToken || !newToken.token || !newToken.token.mint) {
      logger.error("Invalid newToken structure", {
        hasToken: !!newToken?.token,
      });
      return {
        status: false,
        message: "Invalid token structure - missing token.mint",
        data: null,
        error: "Invalid token structure",
      };
    }

    const tokenAddress = newToken.token.mint;

    // Validate token address
    const validation = validateTokenAddress(tokenAddress);
    if (!validation.valid) {
      logger.error("Invalid token address in newToken", {
        tokenAddress,
        error: validation.error,
      });
      return {
        status: false,
        message: validation.error,
        data: null,
        error: validation.error,
      };
    }

    // Initialize data structure
    const data = initializeTokenData();
    data.tokenAddress = tokenAddress;

    // Process token info (newToken already has the structure from API)
    await processTokenInfo(newToken, data);

    // Find and process pools
    data.pools = newToken.pools || [];
    data.pool = selectMainPool(data.pools);

    // Process pool data
    processPoolData(data, null);

    // Process risk data
    processRiskData(newToken, data);

    // Add curve percentage for bonding curve tokens
    data.curvePercentage =
      data.pools.find((pool) => pool.curvePercentage)?.curvePercentage || 0;

    // Save to database
    await upsertToken(data);

    return {
      data: minimizeTokenData(data),
      message: "Token info formatted successfully",
      error: null,
    };
  } catch (error) {
    logger.error("Error formatting new token data", { error: error.message });
    return {
      data: null,
      message: error?.message || "Something went wrong",
      error: error,
    };
  }
}

/**
 * Upsert (insert or update) a token in the database
 * Uses database-level conflict resolution to prevent race conditions
 * @param {Object} tokenData - Token data to save
 * @returns {Promise<Object|null>} - Upserted token or null
 */
async function upsertToken(tokenData) {
  try {
    const tokenRepo = AppDataSource.getRepository(Token);

    // Prepare data for database storage
    const dbData = prepareTokenDataForDatabase(tokenData);

    // Use PostgreSQL's ON CONFLICT to handle race conditions
    const queryBuilder = tokenRepo
      .createQueryBuilder()
      .insert()
      .into(Token)
      .values(dbData)
      .orUpdate(
        Object.keys(dbData).filter(
          (key) => key !== "id" && key !== "tokenAddress"
        ),
        ["tokenAddress"]
      )
      .returning("*");

    const result = await queryBuilder.execute();
    return result.raw[0];
  } catch (error) {
    // Handle duplicate key errors with fallback
    if (error.code === "23505") {
      try {
        const tokenRepo = AppDataSource.getRepository(Token);
        let existing = await tokenRepo.findOneBy({
          tokenAddress: tokenData.tokenAddress,
        });

        if (existing) {
          await tokenRepo.update(existing.id, tokenData);
          return await tokenRepo.findOneBy({ id: existing.id });
        }

        // Token might have been created by another process
        existing = await tokenRepo.findOneBy({
          tokenAddress: tokenData.tokenAddress,
        });
        if (existing) {
          await tokenRepo.update(existing.id, tokenData);
          return await tokenRepo.findOneBy({ id: existing.id });
        }
      } catch (fallbackError) {
        logger.warn("Fallback upsert failed (likely race condition)", {
          tokenAddress: tokenData.tokenAddress,
        });
        return null;
      }
    } else {
      logger.error("Error upserting token", {
        tokenAddress: tokenData.tokenAddress,
        error: error.message,
      });
    }
    return null;
  }
}

// ============================================================================
// WEBSOCKET UPDATE FUNCTIONS
// ============================================================================

/**
 * Merge old token data with new WebSocket token update data
 * @param {Object} oldTokenData - Existing token data
 * @param {Object} wsTokenData - New data from WebSocket
 * @returns {Object} - Merged token data
 */
function mergeTokenDataWithWebSocketUpdate(oldTokenData, wsTokenData) {
  if (!oldTokenData || !wsTokenData) {
    logger.warn("Invalid data provided to merge function");
    return oldTokenData;
  }

  try {
    const mergedData = { ...oldTokenData };

    // Increment version counter
    mergedData._v = (oldTokenData._v || 0) + 1;

    // Update price
    if (wsTokenData.price?.usd !== undefined) {
      const newValue = parseFloat(wsTokenData.price.usd);
      const oldValue = oldTokenData.price?.value || 0;
      mergedData.priceInSol = formatNumber(wsTokenData.price?.sol || 0);
      mergedData.priceInUsd = formatNumber(newValue);
      mergedData.price = {
        displayValue: formatNumber(newValue),
        value: newValue,
        change: oldValue
          ? Math.round(((newValue - oldValue) / oldValue) * 100)
          : 0,
      };
    }

    // Update marketCap
    if (wsTokenData.marketCap?.usd !== undefined) {
      const newValue = parseFloat(wsTokenData.marketCap.usd);
      const oldValue = oldTokenData.marketCap?.value || 0;
      mergedData.marketCap = {
        displayValue: formatNumber(newValue),
        value: newValue,
        change: oldValue
          ? Math.round(((newValue - oldValue) / oldValue) * 100)
          : 0,
      };
    }

    // Update liquidity
    if (wsTokenData.liquidity?.usd !== undefined) {
      const newValue = parseFloat(wsTokenData.liquidity.usd);
      const oldValue = oldTokenData.liquidity?.value || 0;
      mergedData.liquidity = {
        displayValue: formatNumber(newValue),
        value: newValue,
        change: oldValue
          ? Math.round(((newValue - oldValue) / oldValue) * 100)
          : 0,
      };
    }

    // Update transaction data
    if (wsTokenData.txns) {
      if (wsTokenData.txns.buys !== undefined)
        mergedData.buys = wsTokenData.txns.buys;
      if (wsTokenData.txns.sells !== undefined)
        mergedData.sells = wsTokenData.txns.sells;
      if (wsTokenData.txns.total !== undefined)
        mergedData.txns = wsTokenData.txns.total;

      if (wsTokenData.txns.volume !== undefined) {
        const newValue = parseFloat(wsTokenData.txns.volume);
        const oldValue = oldTokenData.volume?.value || 0;
        mergedData.volume = {
          displayValue: formatNumber(newValue),
          value: newValue,
          change: oldValue
            ? Math.round(((newValue - oldValue) / oldValue) * 100)
            : 0,
        };
      }

      if (wsTokenData.txns.volume24h !== undefined) {
        const volume24hValue = parseFloat(wsTokenData.txns.volume24h);
        mergedData.volume24h = {
          displayValue: formatNumber(volume24hValue),
          value: volume24hValue,
        };
      }
    }

    // Update token supply
    if (wsTokenData.tokenSupply !== undefined) {
      const tokenSupplyValue = parseInt(wsTokenData.tokenSupply || 0);
      mergedData.tokenSupply = {
        displayValue: formatNumber(tokenSupplyValue),
        value: tokenSupplyValue,
      };
    }

    // Update LP burn
    if (wsTokenData.lpBurn !== undefined) {
      mergedData.lpBurn = wsTokenData.lpBurn;
    }

    // Update pool and market info
    if (wsTokenData.poolId) mergedData.poolId = wsTokenData.poolId;
    if (wsTokenData.market) {
      mergedData.marketName = wsTokenData.market;
      mergedData.launchPadName = wsTokenData.market;
    }

    // Update security info
    if (wsTokenData.security) {
      mergedData.security = { ...mergedData.security, ...wsTokenData.security };
    }

    // Update timestamps
    mergedData.lastUpdated = wsTokenData.lastUpdated || Date.now();
    if (wsTokenData.createdAt) {
      mergedData.createdAt = wsTokenData.createdAt;
    }

    // Recalculate age
    if (mergedData.createdAt) {
      const createdTimeMs =
        mergedData.createdAt < 1e10
          ? mergedData.createdAt * 1000
          : mergedData.createdAt;
      mergedData.age = Math.floor((Date.now() - createdTimeMs) / 1000);
    }

    // Preserve fields that WebSocket doesn't provide
    const preserveFields = [
      "token",
      "socials",
      "verified",
      "holdersCount",
      "topTenHoldersPercentage",
      "devHoldings",
      "devHoldingsPercentage",
      "percentages",
      "risk",
      "snipers",
      "insiders",
      "tokenAddress",
      "devAddress",
      "launchPadName",
      "marketName",
      "pools",
      "pool",
      "creation",
    ];

    preserveFields.forEach((field) => {
      if (
        mergedData[field] === undefined &&
        oldTokenData[field] !== undefined
      ) {
        mergedData[field] = oldTokenData[field];
      }
    });

    return mergedData;
  } catch (error) {
    logger.error("Error merging token data with WebSocket update", {
      error: error.message,
    });
    return oldTokenData;
  }
}

/**
 * Update token with sniper data from WebSocket
 * @param {Object} existingTokenData - Current token data
 * @param {Object} sniperData - Sniper update from WebSocket
 * @returns {Object} - Updated token data
 */
function updateTokenWithSniperData(existingTokenData, sniperData) {
  try {
    const updatedData = { ...existingTokenData };

    // Update sniper information
    if (updatedData.snipers === null || updatedData.snipers === undefined) {
      updatedData.snipers = sniperData.totalSniperPercentage || 0;
    } else if (typeof updatedData.snipers === "number") {
      updatedData.snipers =
        sniperData.totalSniperPercentage || updatedData.snipers;
    }

    // Update insiders as well
    if (updatedData.insiders === null || updatedData.insiders === undefined) {
      updatedData.insiders = sniperData.totalInsiderPercentage || 0;
    } else if (typeof updatedData.insiders === "number") {
      updatedData.insiders =
        sniperData.totalInsiderPercentage || updatedData.insiders;
    }

    // Update risk object
    if (updatedData.risk) {
      if (updatedData.risk.snipers !== undefined) {
        updatedData.risk.snipers =
          sniperData.totalSniperPercentage || updatedData.risk.snipers;
      }
      if (updatedData.risk.insiders !== undefined) {
        updatedData.risk.insiders =
          sniperData.totalInsiderPercentage || updatedData.risk.insiders;
      }
    }

    return updatedData;
  } catch (error) {
    logger.error("Error updating token with sniper data", {
      error: error.message,
    });
    return existingTokenData;
  }
}

/**
 * Update token with insider data from WebSocket
 * @param {Object} existingTokenData - Current token data
 * @param {Object} insiderData - Insider update from WebSocket
 * @returns {Object} - Updated token data
 */
function updateTokenWithInsiderData(existingTokenData, insiderData) {
  try {
    const updatedData = { ...existingTokenData };

    // Update insider information
    if (updatedData.insiders === null || updatedData.insiders === undefined) {
      updatedData.insiders = insiderData.totalInsiderPercentage || 0;
    } else if (typeof updatedData.insiders === "number") {
      updatedData.insiders =
        insiderData.totalInsiderPercentage || updatedData.insiders;
    }

    // Update snipers as well
    if (updatedData.snipers === null || updatedData.snipers === undefined) {
      updatedData.snipers = insiderData.totalSniperPercentage || 0;
    } else if (typeof updatedData.snipers === "number") {
      updatedData.snipers =
        insiderData.totalSniperPercentage || updatedData.snipers;
    }

    // Update risk object
    if (updatedData.risk) {
      if (updatedData.risk.insiders !== undefined) {
        updatedData.risk.insiders =
          insiderData.totalInsiderPercentage || updatedData.risk.insiders;
      }
      if (updatedData.risk.snipers !== undefined) {
        updatedData.risk.snipers =
          insiderData.totalSniperPercentage || updatedData.risk.snipers;
      }
    }

    return updatedData;
  } catch (error) {
    logger.error("Error updating token with insider data", {
      error: error.message,
    });
    return existingTokenData;
  }
}

/**
 * Update token with developer holding data from WebSocket
 * @param {Object} existingTokenData - Current token data
 * @param {Object} devData - Developer holding update from WebSocket
 * @returns {Object} - Updated token data
 */
function updateTokenWithDevData(existingTokenData, devData) {
  try {
    const updatedData = { ...existingTokenData };

    // Update developer holdings
    if (devData.amount !== undefined) {
      updatedData.devHoldings = parseFloat(devData.amount || 0);
    }

    if (devData.percentage !== undefined) {
      updatedData.devHoldingsPercentage = Math.round(devData.percentage || 0);
    }

    // Update risk object
    if (updatedData.risk && updatedData.risk.dev) {
      if (devData.amount !== undefined) {
        updatedData.risk.dev.amount = devData.amount;
      }
      if (devData.percentage !== undefined) {
        updatedData.risk.dev.percentage = devData.percentage;
      }
    }

    // Store creator address
    if (devData.creator && !updatedData.devAddress) {
      updatedData.devAddress = devData.creator;
    }

    return updatedData;
  } catch (error) {
    logger.error("Error updating token with dev data", {
      error: error.message,
    });
    return existingTokenData;
  }
}

/**
 * Update token with top 10 holders data from WebSocket
 * @param {Object} existingTokenData - Current token data
 * @param {Object} top10Data - Top 10 holders update from WebSocket
 * @returns {Object} - Updated token data
 */
function updateTokenWithTop10Data(existingTokenData, top10Data) {
  try {
    const updatedData = { ...existingTokenData };

    // Update top 10 holders percentage
    if (top10Data.totalPercentage !== undefined) {
      updatedData.topTenHoldersPercentage =
        Math.round(top10Data.totalPercentage) || 0;
    }

    // Store detailed holders data
    if (top10Data.holders && Array.isArray(top10Data.holders)) {
      updatedData.topHoldersCount = top10Data.holders.length;
      updatedData.topHoldersDetails = top10Data.holders;
    }

    // Update risk object
    if (updatedData.risk && top10Data.totalPercentage !== undefined) {
      updatedData.risk.top10 = top10Data.totalPercentage;
    }

    return updatedData;
  } catch (error) {
    logger.error("Error updating token with top10 data", {
      error: error.message,
    });
    return existingTokenData;
  }
}

/**
 * Update token with live stats data from WebSocket
 * @param {Object} existingTokenData - Current token data
 * @param {Object} statsData - Live stats update from WebSocket
 * @returns {Object} - Updated token data
 */
function updateTokenWithStatsData(existingTokenData, statsData) {
  try {
    const updatedData = { ...existingTokenData };

    // Update transaction counts from most recent timeframe
    if (statsData["1m"]) {
      if (statsData["1m"].buys !== undefined)
        updatedData.buys = statsData["1m"].buys;
      if (statsData["1m"].sells !== undefined)
        updatedData.sells = statsData["1m"].sells;
      if (statsData["1m"].transactions !== undefined)
        updatedData.txns = statsData["1m"].transactions;

      if (
        statsData["1m"].volume &&
        statsData["1m"].volume.total !== undefined
      ) {
        updatedData.volume = {
          ...updatedData.volume,
          value: formatNumber(statsData["1m"].volume.total),
        };
      }
    }

    // Update 24h volume
    if (
      statsData["24h"] &&
      statsData["24h"].volume &&
      statsData["24h"].volume.total !== undefined
    ) {
      updatedData.volume24h = parseFloat(statsData["24h"].volume.total);
    }

    // Update percentages from stats data
    if (updatedData.percentages) {
      const timeframeMap = {
        "1m": "oneMin",
        "5m": "fiveMin",
        "15m": "fifteenMin",
        "30m": "thirtyMin",
        "1h": "oneHour",
        "2h": "twoHour",
        "3h": "threeHour",
        "4h": "fourHour",
        "6h": "sixHour",
        "12h": "twelveHour",
        "24h": "twentyFourHour",
      };

      Object.entries(timeframeMap).forEach(([apiKey, dataKey]) => {
        if (statsData[apiKey]?.priceChangePercentage !== undefined) {
          updatedData.percentages[dataKey] =
            Math.round(statsData[apiKey].priceChangePercentage) || 0;
        }
      });
    }

    // Store complete live stats
    updatedData.liveStats = {
      ...statsData,
      lastUpdate: new Date().toISOString(),
    };

    return updatedData;
  } catch (error) {
    logger.error("Error updating token with stats data", {
      error: error.message,
    });
    return existingTokenData;
  }
}

// ============================================================================
// CHART DATA FUNCTIONS
// ============================================================================

/**
 * Get chart data for a token with all latest API parameters
 * @param {string} tokenAddress - Token address
 * @param {string|null} poolId - Pool ID (optional, uses dynamicPools if not provided)
 * @param {Object} options - Chart options
 * @param {string} [options.type='1h'] - Time interval (1s, 1m, 5m, 15m, 30m, 1h, 4h, 1d, etc.)
 * @param {number} [options.time_from] - Start time (Unix timestamp)
 * @param {number} [options.time_to] - End time (Unix timestamp)
 * @param {boolean} [options.marketCap=false] - Return market cap chart instead of price
 * @param {boolean} [options.removeOutliers=true] - Remove outlier data points
 * @param {boolean} [options.dynamicPools=true] - Dynamically pick main pool over time
 * @param {string} [options.timezone] - Timezone for chart data
 * @param {boolean} [options.fastCache=true] - Use fast cache for better performance
 * @returns {Promise<Object>} - Chart data response
 */
async function getTokenChartData(tokenAddress, poolId = null, options = {}) {
  try {
    // Validate token address
    const validation = validateTokenAddress(tokenAddress);
    if (!validation.valid) {
      logger.error("Invalid token address for chart data", {
        tokenAddress,
        error: validation.error,
      });
      return {
        status: false,
        message: validation.error,
        data: null,
        error: validation.error,
      };
    }

    const {
      type = "1h",
      time_from,
      time_to,
      marketCap = false,
      removeOutliers = true,
      dynamicPools = true,
      timezone,
      fastCache = true,
    } = options;

    // Build request options for Solana Tracker API
    const chartOptions = {
      tokenAddress: tokenAddress,
      type: type,
      timeFrom: time_from,
      timeTo: time_to,
      marketCap: marketCap,
      removeOutliers: removeOutliers,
      dynamicPools: dynamicPools,
      fastCache: fastCache,
    };

    // Add pool address if specified
    if (poolId) {
      chartOptions.poolAddress = poolId;
    }

    // Add timezone if specified
    if (timezone) {
      chartOptions.timezone = timezone;
    }

    logger.debug("Fetching chart data", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      type,
      poolId: poolId ? poolId.slice(0, 8) + "..." : "dynamic",
      dynamicPools,
      fastCache,
    });

    let chartData;

    // Use getPoolChartData when specific pool is provided, otherwise use getChartData with dynamicPools
    if (poolId) {
      // Pool-specific chart data
      chartData = await client.getPoolChartData({
        tokenAddress: tokenAddress,
        poolAddress: poolId,
        type: type,
        timeFrom: time_from,
        timeTo: time_to,
        marketCap: marketCap,
        removeOutliers: removeOutliers,
        timezone: timezone,
        fastCache: fastCache,
      });
    } else {
      // Dynamic pool chart data
      chartData = await client.getChartData(chartOptions);
    }

    logger.debug("Chart data response received", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      type,
      hasData: !!chartData,
      isArray: Array.isArray(chartData),
      dataType: typeof chartData,
      keys: chartData ? Object.keys(chartData) : [],
    });

    if (!chartData) {
      logger.warn("No chart data returned from API", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        type,
      });
      return {
        status: true,
        message: "No chart data available",
        data: { oclhv: [] },
      };
    }

    // Normalize response format - handle various API response structures
    let normalizedData;
    if (Array.isArray(chartData)) {
      normalizedData = chartData;
    } else if (chartData.oclhv && Array.isArray(chartData.oclhv)) {
      normalizedData = chartData.oclhv;
    } else if (chartData.data && Array.isArray(chartData.data)) {
      normalizedData = chartData.data;
    } else if (chartData.data?.oclhv && Array.isArray(chartData.data.oclhv)) {
      normalizedData = chartData.data.oclhv;
    } else {
      // Try to use the data as-is if it has the expected structure
      normalizedData = chartData;
    }

    if (
      !normalizedData ||
      (Array.isArray(normalizedData) && normalizedData.length === 0)
    ) {
      logger.warn("Empty chart data after normalization", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        type,
      });
      return {
        status: true,
        message: "No chart data available",
        data: { oclhv: [] },
      };
    }

    logger.debug("Chart data normalized", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      type,
      count: Array.isArray(normalizedData) ? normalizedData.length : "N/A",
    });

    return {
      status: true,
      message: "Chart data fetched successfully",
      data: { oclhv: normalizedData },
    };
  } catch (error) {
    logger.error("Error fetching chart data", {
      tokenAddress,
      poolId,
      error: error.message,
    });
    return {
      status: false,
      message: error.message || "Failed to fetch chart data",
      data: null,
      error: error.message,
    };
  }
}

/**
 * Get market cap chart data for a token
 * @param {string} tokenAddress - Token address
 * @param {string|null} poolId - Pool ID (optional)
 * @param {Object} options - Chart options
 * @returns {Promise<Object>} - Market cap chart data response
 */
async function getTokenMarketCapChart(
  tokenAddress,
  poolId = null,
  options = {}
) {
  return getTokenChartData(tokenAddress, poolId, {
    ...options,
    marketCap: true,
  });
}

// ============================================================================
// WALLET TRADES FUNCTION
// ============================================================================

/**
 * Get trades for a specific wallet on a token/pool
 * Used for chart markers showing user's buy/sell points
 * @param {string} tokenAddress - Token address
 * @param {string} poolId - Pool address
 * @param {string} walletAddress - Wallet address to get trades for
 * @returns {Object} - Trades data response
 */
async function getWalletTrades(tokenAddress, poolId, walletAddress) {
  try {
    if (!tokenAddress || !walletAddress) {
      return {
        status: false,
        message: "Missing required parameters",
        trades: [],
      };
    }

    logger.info("Fetching wallet trades", {
      token: tokenAddress.slice(0, 8) + "...",
      pool: poolId?.slice(0, 8) + "...",
      wallet: walletAddress.slice(0, 8) + "...",
    });

    // Use the Solana Tracker API to get wallet trades for this token
    // The API endpoint is: /trades/{tokenAddress}/{poolAddress}/{walletAddress}
    const tradesResult = await client.getWalletTokenTrades(
      tokenAddress,
      poolId,
      walletAddress
    );

    // Normalize the response
    let trades = [];
    if (Array.isArray(tradesResult)) {
      trades = tradesResult;
    } else if (tradesResult?.trades && Array.isArray(tradesResult.trades)) {
      trades = tradesResult.trades;
    } else if (tradesResult) {
      trades = [tradesResult];
    }

    logger.info("Wallet trades fetched", {
      wallet: walletAddress.slice(0, 8) + "...",
      count: trades.length,
    });

    return {
      status: true,
      trades: trades,
      message: "Trades fetched successfully",
    };
  } catch (error) {
    logger.error("Error fetching wallet trades", {
      error: error.message,
      wallet: walletAddress?.slice(0, 8) + "...",
    });

    // Return empty trades on error (don't break the chart)
    return {
      status: true,
      trades: [],
      message: "No trades found",
    };
  }
}

// ============================================================================
// EXPORTS
// ============================================================================

module.exports = {
  fetchTokenData,
  formatNewTokenData,
  upsertToken,
  mergeTokenDataWithWebSocketUpdate,
  updateTokenWithSniperData,
  updateTokenWithInsiderData,
  updateTokenWithDevData,
  updateTokenWithTop10Data,
  updateTokenWithStatsData,
  getTokenChartData,
  getTokenMarketCapChart,
  getWalletTrades,
};
