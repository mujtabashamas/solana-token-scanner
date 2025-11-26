const axios = require('axios');
const CONFIG = require('../config');

const MAX_RETRIES = CONFIG.MAX_RETRIES;
const RETRY_DELAY = CONFIG.RETRY_DELAY;

const HELIUS_API_SERVER = CONFIG.HELIUS_API_SERVER;
const HELIUS_API_KEY = CONFIG.HELIUS_API_KEY;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = {
  request: async function (endpoint, method = 'GET', data = null) {
    let retries = 0;

    while (retries < MAX_RETRIES) {
      try {
        const config = {
          method,
          url: `${HELIUS_API_SERVER}${endpoint}${endpoint.includes('?') ? '&' : '?'}api-key=${HELIUS_API_KEY}`,
          headers: {}
        };

        if (data) {
          config.data = data;
        }

        const response = await axios.request(config);
        return {
          data: response.data,
          message: "Data fetched successfully",
          error: null
        }
      } catch (error) {
        if (error.response?.status === 429) {
          // Rate limit hit
          // console.log(`Rate limit hit, waiting ${RETRY_DELAY / 1000} seconds before retry ${retries + 1}/${MAX_RETRIES}`);
          await sleep(RETRY_DELAY);
          retries++;

          if (retries === MAX_RETRIES) {
            throw new Error('Max retries reached for rate limit');
          }
        } else {
          console.error(error);
          console.error('Helius API Error:', error?.response?.data?.message || error.message);
          return {
            data: null,
            message: error?.response?.data?.message || error.message,
            error: error?.response?.data || error
          }
        }
      }
    }
  }
};
