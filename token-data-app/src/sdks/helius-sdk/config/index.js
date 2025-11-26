require("dotenv").config();

const MAX_RETRIES = process.env.MAX_RETRIES || 3;
const RETRY_DELAY = process.env.RETRY_DELAY || 1000;

const HELIUS_API_SERVER = process.env.HELIUS_API_SERVER;
const HELIUS_API_KEY = process.env.HELIUS_API_KEY;

module.exports = {
  MAX_RETRIES,
  RETRY_DELAY,
  HELIUS_API_SERVER,
  HELIUS_API_KEY
};