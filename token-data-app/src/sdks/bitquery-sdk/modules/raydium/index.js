const BitqueryWebSocket = require('../../utils/websocket-wrapper');
const QUERIES = require('./queries');

let bitqueryInstance = null;

const processPoolData = (data) => {
  const instruction = data.Solana.Instructions[0]?.Instruction;
  if (!instruction) return null;

  const accounts = instruction.Accounts;
  return {
    poolAddress: accounts[4]?.Address,  // Pool address is the 5th account
    tokenA: accounts[8]?.Address,       // First token is the 9th account
    tokenB: accounts[9]?.Address,       // Second token is the 10th account
    timestamp: data.Solana.Instructions[0]?.Block?.Time,
    signature: data.Solana.Instructions[0]?.Transaction?.Signature
  };
};

const setupBitqueryConnection = (token) => {
  if (!bitqueryInstance) {
    bitqueryInstance = new BitqueryWebSocket(token);
    bitqueryInstance.connect();
  }

  // Subscribe to new Raydium pool creation
  bitqueryInstance.subscribe('raydium-new-pools', QUERIES.RAYDIUM_NEW_POOLS, (data) => {
    // console.log(data)
  });

  return bitqueryInstance;
};

const stopSubscription = () => {
  if (bitqueryInstance) {
    bitqueryInstance.unsubscribe('raydium-new-pools');
  }
};

module.exports = {
  setupBitqueryConnection,
  stopSubscription
}; 