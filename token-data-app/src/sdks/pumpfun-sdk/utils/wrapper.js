const axios = require('axios');
const CONFIG = require('../config');

const PUMPFUN_API_URL = CONFIG.PUMPFUN_API_URL;

module.exports = {
  request: async function (endpoint, method = 'GET', data = null) {
    try {
      const config = {
        method,
        url: `${PUMPFUN_API_URL}${endpoint}`,
        headers: {}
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
      console.error('PumpFun API Error:', error?.response?.data?.message || error.message);
      return {
        data: null,
        message: error?.response?.data?.message || error.message,
        error: error?.response?.data || error
      }
    }
  }
}
