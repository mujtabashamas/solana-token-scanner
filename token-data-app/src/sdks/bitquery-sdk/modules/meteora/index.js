const BitqueryWebSocket = require('../../utils/websocket-wrapper');
const QUERIES = require('./queries');
let bitqueryInstance = null;

const PROGRAM_IDS = {
  DLMM: '11111111111111111111111111111111',
  DYNAMIC_AMM: '11111111111111111111111111111111'
};

const processPoolData = (data) => {
  const instruction = data.Solana.Instructions[0]?.Instruction;
  if (!instruction) return null;

  return {
    programType: instruction.Program.Address === PROGRAM_IDS.DLMM ? 'DLMM' : 'Dynamic AMM',
    programAddress: instruction.Program.Address,
    method: instruction.Program.Method,
    accounts: instruction.Accounts.map(account => ({
      address: account.Address,
      isWritable: account.IsWritable,
      tokenInfo: account.Token ? {
        mint: account.Token.Mint,
        owner: account.Token.Owner,
        programId: account.Token.ProgramId
      } : null
    })),
    timestamp: data.Solana.Instructions[0]?.Block?.Time,
    signature: data.Solana.Instructions[0]?.Transaction?.Signature
  };
};

const setupBitqueryConnection = (token) => {
  if (!bitqueryInstance) {
    bitqueryInstance = new BitqueryWebSocket(token);
    bitqueryInstance.connect();
  }

  // Subscribe to new Meteora pool creation
  bitqueryInstance.subscribe('meteora-new-pools', QUERIES.METEORA_NEW_POOLS, (data) => {

  });

  return bitqueryInstance;
};

const stopSubscription = () => {
  if (bitqueryInstance) {
    bitqueryInstance.unsubscribe('meteora-new-pools');
  }
};

module.exports = {
  setupBitqueryConnection,
  stopSubscription
}; 