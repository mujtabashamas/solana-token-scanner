require("dotenv").config();

const DEXSCREENER_API_URL = process.env.DEXSCREENER_API_URL;
const DEXSCREENER_API_KEY = process.env.DEXSCREENER_API_KEY;

const ZENROWS_API_KEY = process.env.ZENROWS_API_KEY;

module.exports = {
  DEXSCREENER_API_URL,
  DEXSCREENER_API_KEY,
  ZENROWS_API_KEY
};

