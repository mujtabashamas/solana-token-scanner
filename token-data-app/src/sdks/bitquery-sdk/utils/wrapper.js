const axios = require('axios');
const CONFIG = require('../config');

const BITQUERY_ENDPOINT = CONFIG.BITQUERY_ENDPOINT;
const BITQUERY_ACCESS_TOKEN = CONFIG.BITQUERY_ACCESS_TOKEN;

const executeQuery = async (query, variables) => {
  try {
    const response = await axios.post(
      BITQUERY_ENDPOINT,
      {
        query,
        variables
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${BITQUERY_ACCESS_TOKEN}`
        }
      }
    );

    if (response.data.errors) {
      throw new Error(JSON.stringify(response.data.errors, null, 2));
    }

    return {
      data: response.data.data.Solana,
      message: "Data fetched successfully",
      error: null
    }
  } catch (error) {
    console.error('Error executing GraphQL query:', error?.response?.data || error);
    return {
      status: false,
      message: error?.response?.data?.message || error,
      data: null
    }
  }
};

module.exports = {
  executeQuery
};
