const axios = require('axios');
const CONFIG = require('../config');

// Helper method to create authenticated request
module.exports = {
  request: async function (endpoint, method = 'GET', data = null) {
    try {

      const headers = {};
      if (CONFIG.DEXSCREENER_API_KEY && CONFIG.DEXSCREENER_API_KEY !== '') {
        headers['x-api-key'] = CONFIG.DEXSCREENER_API_KEY;
      }

      const config = {
        method,
        url: `${CONFIG.DEXSCREENER_API_URL}${endpoint}`,
        headers
      };

      if (data) {
        config.data = data;
      }

      const response = await axios(config);
      return {
        data: response.data,
        message: "Data fetched successfully",
        error: null
      }
    } catch (error) {
      console.error(error);
      console.error('Dex Screener API Error:', error?.response?.data?.message || error.message);
      return {
        data: null,
        message: error?.response?.data?.message || error.message,
        error: error?.response?.data || error
      }
    }
  }
}
