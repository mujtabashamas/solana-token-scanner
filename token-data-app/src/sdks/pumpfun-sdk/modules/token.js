const PUMPFUN_WRAPPER = require('../utils/wrapper');

// Get token information by token address
async function getKothInfo() {
  const koth = "king-of-the-hill";
  return PUMPFUN_WRAPPER.request(`/coins/${koth}`);
}

module.exports = {
  getKothInfo,
};