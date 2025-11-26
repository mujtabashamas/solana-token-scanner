const BitqueryWebSocket = require('../../utils/websocket-wrapper');
const QUERIES = require('./queries');

let bitqueryInstance = null;

const setupBitqueryConnection = (token) => {
  if (!bitqueryInstance) {
    bitqueryInstance = new BitqueryWebSocket(token);
    bitqueryInstance.connect();
  }

  // Subscribe to new token creation
  bitqueryInstance.subscribe('moonshot-new-tokens', QUERIES.MOONSHOT_NEW_TOKENS, (data) => {
  });

  // Subscribe to pool status updates
  bitqueryInstance.subscribe('moonshot-pool-status', QUERIES.MOONSHOT_POOL_STATUS, (data) => {
    const poolData = data.Solana.DEXPools[0]?.Pool;
    if (poolData) {
    }
  });

  // Subscribe to Raydium migration events
  bitqueryInstance.subscribe('moonshot-raydium-migration', QUERIES.MOONSHOT_RAYDIUM_MIGRATION, (data) => {
  });

  return bitqueryInstance;
};

const stopSubscription = () => {
  if (bitqueryInstance) {
    bitqueryInstance.unsubscribe('moonshot-new-tokens');
    bitqueryInstance.unsubscribe('moonshot-pool-status');
    bitqueryInstance.unsubscribe('moonshot-raydium-migration');
  }
};

module.exports = {
  setupBitqueryConnection,
  stopSubscription
};
