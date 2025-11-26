const BitqueryWebSocket = require('../../utils/websocket-wrapper');
const { SUBSCRIPTION_QUERIES, API_QUERIES } = require('./queries');

let bitqueryInstance = null;
const activeSubscriptions = new Set();

const SUBSCRIPTION_TYPES = {
  NEW_TOKENS: 'new-tokens',
  BONDING_CURVE: 'bonding-curve',
  RAYDIUM_MIGRATION: 'raydium-migration'
};

/**
 * Calculate bonding curve progress
 * @param {number} balance - Current token balance
 * @returns {number} - Progress percentage
 */
const calculateBondingCurveProgress = (balance) => {
  const reservedTokens = 206900000;
  const initialRealTokenReserves = 793100000; // 1,000,000,000 - 206,900,000
  const leftTokens = balance - reservedTokens;
  return 100 - ((leftTokens * 100) / initialRealTokenReserves);
};

/**
 * Setup bitquery connection and subscriptions based on type
 * @param {string} type - The subscription type to setup (from SUBSCRIPTION_TYPES)
 * @param {Function} onData - Callback function to handle subscription data
 * @returns {Object} - Bitquery instance
 */
const setupBitqueryConnection = (type, onData) => {
  if (!bitqueryInstance) {
    bitqueryInstance = new BitqueryWebSocket();
    bitqueryInstance.connect();
  }

  // Setup appropriate subscription based on type
  switch (type) {
    case SUBSCRIPTION_TYPES.NEW_TOKENS:
      if (!activeSubscriptions.has(SUBSCRIPTION_TYPES.NEW_TOKENS)) {
        bitqueryInstance.subscribe('pumpfun-new-tokens', SUBSCRIPTION_QUERIES.PUMPFUN_NEW_TOKENS, async (data) => {
          // console.log('New tokens created');
          if (onData && typeof onData === 'function') {
            // Extract token addresses from subscription data
            if (data?.Solana?.TokenSupplyUpdates) {
              for (let token of data.Solana.TokenSupplyUpdates) {
                const tokenAddress = token.TokenSupplyUpdate.Currency.MintAddress;
                onData(tokenAddress, token);
              }
            }
          }
        });
        activeSubscriptions.add(SUBSCRIPTION_TYPES.NEW_TOKENS);
      }
      break;

    case SUBSCRIPTION_TYPES.BONDING_CURVE:
      if (!activeSubscriptions.has(SUBSCRIPTION_TYPES.BONDING_CURVE)) {
        bitqueryInstance.subscribe('pumpfun-bonding-curve', SUBSCRIPTION_QUERIES.PUMPFUN_HIGH_BONDING_CURVE, async (data) => {
          // console.log('Bonding curve update received');
          if (onData && typeof onData === 'function') {
            // Process bonding curve data
            if (data?.Solana?.DEXPools && data.Solana.DEXPools.length > 0) {
              for (let pool of data.Solana.DEXPools) {
                const tokenAddress = pool.Pool.Market.BaseCurrency.MintAddress;
                const balance = parseFloat(pool.Pool.Base.PostAmount);
                const progress = calculateBondingCurveProgress(balance);
                onData(tokenAddress, { ...pool, bondingCurveProgress: progress });
              }
            }
          }
        });
        activeSubscriptions.add(SUBSCRIPTION_TYPES.BONDING_CURVE);
      }
      break;

    case SUBSCRIPTION_TYPES.RAYDIUM_MIGRATION:
      if (!activeSubscriptions.has(SUBSCRIPTION_TYPES.RAYDIUM_MIGRATION)) {
        bitqueryInstance.subscribe('pumpfun-raydium-migration', SUBSCRIPTION_QUERIES.PUMPFUN_RAYDIUM_MIGRATION, async (data) => {
          // console.log('Raydium migration event received');
          if (onData && typeof onData === 'function') {
            // Process raydium migration data
            if (data?.Solana?.TokenTransfers) {
              onData(data.Solana.TokenTransfers);
            }
          }
        });
        activeSubscriptions.add(SUBSCRIPTION_TYPES.RAYDIUM_MIGRATION);
      }
      break;

    default:
      console.warn(`Unknown subscription type: ${type}`);
  }

  return bitqueryInstance;
};

/**
 * Stop specific subscription or all subscriptions
 * @param {string} type - Optional subscription type to stop (from SUBSCRIPTION_TYPES)
 */
const stopSubscription = (type) => {
  if (!bitqueryInstance) return;

  if (type) {
    // Stop specific subscription
    switch (type) {
      case SUBSCRIPTION_TYPES.NEW_TOKENS:
        bitqueryInstance.unsubscribe('pumpfun-new-tokens');
        activeSubscriptions.delete(SUBSCRIPTION_TYPES.NEW_TOKENS);
        break;
      case SUBSCRIPTION_TYPES.BONDING_CURVE:
        bitqueryInstance.unsubscribe('pumpfun-bonding-curve');
        activeSubscriptions.delete(SUBSCRIPTION_TYPES.BONDING_CURVE);
        break;
      case SUBSCRIPTION_TYPES.RAYDIUM_MIGRATION:
        bitqueryInstance.unsubscribe('pumpfun-raydium-migration');
        activeSubscriptions.delete(SUBSCRIPTION_TYPES.RAYDIUM_MIGRATION);
        break;
      default:
        console.warn(`Unknown subscription type: ${type}`);
    }
  } else {
    // Stop all subscriptions
    bitqueryInstance.unsubscribe('pumpfun-new-tokens');
    bitqueryInstance.unsubscribe('pumpfun-bonding-curve');
    bitqueryInstance.unsubscribe('pumpfun-raydium-migration');
    activeSubscriptions.clear();
  }
};

/**
 * Get current active subscriptions
 * @returns {Set} - Set of active subscription types
 */
const getActiveSubscriptions = () => {
  return activeSubscriptions;
};

module.exports = {
  setupBitqueryConnection,
  stopSubscription,
  getActiveSubscriptions,
  SUBSCRIPTION_TYPES,
  calculateBondingCurveProgress
};
