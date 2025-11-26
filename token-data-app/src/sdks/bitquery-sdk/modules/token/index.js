const { API_QUERIS } = require('./queries');
const { executeQuery } = require('../../utils/wrapper');

// Get token information by token address
async function getDevHoldings(devAddress, tokenAddress) {
  return executeQuery(API_QUERIS.DEV_HOLDINGS, {
    dev: devAddress,
    token: tokenAddress
  });
}

async function getEarlyBuyers(tokenAddress) {
  return executeQuery(API_QUERIS.EARLY_BUYERS, {
    token: tokenAddress
  });
}

async function getEarlyBuyersStatus(tokenAddress, walletAddresses) {
  return executeQuery(API_QUERIS.EARLY_BUYERS_STATUS, {
    token: tokenAddress,
    walletAddresses: walletAddresses
  });
}

module.exports = {
  getDevHoldings,
  getEarlyBuyers,
  getEarlyBuyersStatus
};