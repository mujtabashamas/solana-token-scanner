require("dotenv").config();

const BITQUERY_ENDPOINT = process.env.BITQUERY_ENDPOINT;
const BITQUERY_ACCESS_TOKEN = process.env.BITQUERY_ACCESS_TOKEN;

module.exports = {
  BITQUERY_ENDPOINT,
  BITQUERY_ACCESS_TOKEN
};
