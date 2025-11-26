const { API_QUERIES, NEW_API_QUERIES } = require('./queries');
const { executeQuery } = require('../../utils/wrapper');

/**
 * Get token trading statistics
 * @param {Object} variables
 * @param {string} variables.token - Token mint address
 * @param {string} variables.side_token - Paired token mint address (usually SOL)
 * @param {string} variables.pair_address - Market address
 * @param {string} variables.time_5min_ago - ISO timestamp for 5min metrics
 * @param {string} variables.time_1h_ago - ISO timestamp for 1h metrics
 */
const getTokenTradingStats = async (variables) => {
  return executeQuery(API_QUERIES.TOKEN_STATS, variables);
};

/**
 * Get token metrics (market cap, liquidity, volume)
 * @param {Object} variables
 * @param {string} variables.token - Token mint address
 * @param {string} variables.side - Paired token mint address (usually USDC)
 * @param {string} variables.time_1h_ago - ISO timestamp for 1h ago
 */
const getTokenMetrics = async (variables) => {
  return executeQuery(API_QUERIES.TOKEN_METRICS, variables);
};

/**
 * Get token creation details
 * @param {Object} variables
 * @param {string} variables.tokenMint - Token mint address
 */
const getTokenCreation = async (variables) => {
  return executeQuery(API_QUERIES.TOKEN_CREATION, variables);
};

/**
 * Get OHLC data for a token
 * @param {Object} variables
 * @param {string} variables.tokenMint - Token mint address
 * @param {number} variables.interval - Time interval in minutes
 * @param {number} variables.limit - Number of candles to return
 */
const getTokenOHLC = async (variables) => {
  return executeQuery(API_QUERIES.TOKEN_OHLC, variables);
};

/**
 * Get top token holders
 * @param {Object} variables
 * @param {string} variables.tokenMint - Token mint address
 * @param {number} variables.limit - Number of holders to return (default: 10)
 */
const getTopHolders = async (variables) => {
  return executeQuery(API_QUERIES.TOP_HOLDERS, variables);
};

/**
 * Get developer's token holdings
 * @param {Object} variables
 * @param {string} variables.devAddress - Developer's wallet address
 * @param {string} variables.tokenMint - Token mint address
 */
const getTokenDevHoldings = async (variables) => {
  return executeQuery(API_QUERIES.DEV_HOLDINGS, variables);
};

/**
 * Get holdings for a list of buyers
 * @param {Object} variables
 * @param {string[]} variables.owners - Array of wallet addresses
 * @param {string} variables.tokenMint - Token mint address
 */
const getBuyerHoldings = async (variables) => {
  return executeQuery(API_QUERIES.BUYER_HOLDINGS, variables);
};

/**
 * Get top traders for a token
 * @param {Object} variables
 * @param {string} variables.tokenMint - Token mint address
 * @param {number} variables.limit - Number of traders to return (default: 100)
 */
const getTopTraders = async (variables) => {
  return executeQuery(API_QUERIES.TOP_TRADERS, variables);
};

/**
 * Get all tokens created by a specific address
 * @param {Object} variables
 * @param {string} variables.creatorAddress - Creator's wallet address
 */
const getCreatorTokens = async (variables) => {
  return executeQuery(API_QUERIES.CREATOR_TOKENS, variables);
};

/**
 * Get token holder balances for a list of addresses
 * @param {Object} variables
 * @param {string[]} variables.owners - Array of wallet addresses
 * @param {string} variables.tokenMint - Token mint address
 */
const getTokenHolderBalances = async (variables) => {
  return executeQuery(API_QUERIES.HOLDER_BALANCES, variables);
};

/**
 * Get token price change
 * @param {Object} variables
 * @param {string} variables.fromTime - ISO timestamp for start time
 */
const getTokenPriceChange = async (variables) => {
  return executeQuery(API_QUERIES.TOKEN_PRICE_CHANGE, variables);
};

/**
 * Get traded pairs for a token
 * @param {Object} variables
 * @param {string} variables.tokenMint - Token mint address
 */
const getTradedPairs = async (variables) => {
  return executeQuery(API_QUERIES.GET_TRADED_PAIRS, variables);
};

/**
 * Get token price
 * @param {Object} variables
 * @param {string} variables.tokenMint - Token mint address
 */
const getTokenPrice = async (variables) => {
  return executeQuery(API_QUERIES.GET_TOKEN_PRICE, variables);
};

const getTradeVolumes = async (variables) => {
  return executeQuery(API_QUERIES.GET_TRADE_VOLUMES, variables);
};

const getTokenLiquidity = async (variables) => {
  return executeQuery(API_QUERIES.GET_TOKEN_LIQUIDITY, variables);
};

const getPumpFunCreator = async (variables) => {
  return executeQuery(NEW_API_QUERIES.PUMPFUN_CREATOR, variables);
};

const getDevHoldings = async (variables) => {
  return executeQuery(NEW_API_QUERIES.DEV_HOLDINGS, variables);
};

const getEarlyBuyers = async (variables) => {
  return executeQuery(NEW_API_QUERIES.EARLY_BUYERS, variables);
};

const getEarlyBuyersStatus = async (variables) => {
  return executeQuery(NEW_API_QUERIES.EARLY_BUYERS_STATUS, variables);
};


module.exports = {
  executeQuery,
  getTokenTradingStats,
  getTokenMetrics,
  getTokenCreation,
  getTokenOHLC,
  getTopHolders,
  getTokenDevHoldings,
  getBuyerHoldings,
  getTopTraders,
  getCreatorTokens,
  getTokenHolderBalances,
  getTokenPriceChange,
  getTradedPairs,
  getTokenPrice,
  getTradeVolumes,
  getTokenLiquidity,
  getPumpFunCreator,
  getDevHoldings,
  getEarlyBuyers,
  getEarlyBuyersStatus
};
