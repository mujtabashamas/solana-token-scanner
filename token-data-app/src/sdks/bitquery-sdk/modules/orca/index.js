const BitqueryWebSocket = require('../../utils/websocket-wrapper');
const QUERIES = require('./queries');

let bitqueryInstance = null;

const processPoolData = (data) => {
  const instruction = data.Solana.Instructions[0]?.Instruction;
  if (!instruction) return null;

  const accounts = instruction.Accounts;
  return {
    tokenA: accounts[1]?.Address,      // First token is the 2nd account
    tokenB: accounts[2]?.Address,      // Second token is the 3rd account
    poolAddress: accounts[4]?.Address, // Pool address is the 5th account
    timestamp: data.Solana.Instructions[0]?.Block?.Time,
    signature: data.Solana.Instructions[0]?.Transaction?.Signature
  };
};

const setupBitqueryConnection = (token) => {
  if (!bitqueryInstance) {
    bitqueryInstance = new BitqueryWebSocket(token);
    bitqueryInstance.connect();
  }

  // Subscribe to new Orca Whirlpool creation
  bitqueryInstance.subscribe('orca-new-pools', QUERIES.ORCA_NEW_POOLS, (data) => {
    const poolData = processPoolData(data);

  });

  return bitqueryInstance;
};

const stopSubscription = () => {
  if (bitqueryInstance) {
    bitqueryInstance.unsubscribe('orca-new-pools');
  }
};

module.exports = {
  setupBitqueryConnection,
  stopSubscription
}; 