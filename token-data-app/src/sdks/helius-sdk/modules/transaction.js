const HELIUS_WRAPPER = require('../utils/wrapper');

async function getTransactions(address, type = "SWAP") {
  return HELIUS_WRAPPER.request(`/v0/addresses/${address}/transactions?type=${type}`);
}

async function getAllTransactions(address, type = "SWAP", lastSignature = '') {
  return HELIUS_WRAPPER.request(`/v0/addresses/${address}/transactions?type=${type}${lastSignature}`);
}

async function getTransactionByTxID(txID) {
  return HELIUS_WRAPPER.request(
    `/v0/transactions/`,
    'POST',
    {
      transactions: [
        txID
      ]
    }
  );
}

async function getAllSignatures(param) {
  // console.log("param", param);
  return HELIUS_WRAPPER.request(
    '/',
    'POST',
    {
      "jsonrpc": "2.0",
      "id": "1",
      "method": "getSignaturesForAddress",
      "params": [
        param
      ]
    }
  );
}

async function getBalance(address) {
  return HELIUS_WRAPPER.request(
    '/',
    'POST',
    {
      "jsonrpc": "2.0",
      "id": "1",
      "method": "getBalance",
      "params": [
        address
      ]
    }
  );
}

async function getTokenAccountsByOwner(walletAddress, tokenAddress) {
  return HELIUS_WRAPPER.request(
    '/',
    'POST',
    {
      "jsonrpc": "2.0",
      "id": "1",
      "method": "getTokenAccountsByOwner",
      "params": [
        walletAddress,
        {
          "mint": tokenAddress
        },
        {
          "encoding": "jsonParsed",
        }
      ]
    }
  );
}

async function getTokenAccountBalance(tokenAccount) {
  return HELIUS_WRAPPER.request(
    '/',
    'POST',
    {
      "jsonrpc": "2.0",
      "id": "1",
      "method": "getCompressedTokenAccountBalance",
      "params": {
        "address": tokenAccount
      }
    }
  );
}

module.exports = {
  getTransactions,
  getAllTransactions,
  getAllSignatures,
  getBalance,
  getTokenAccountsByOwner,
  getTokenAccountBalance,
  getTransactionByTxID
};