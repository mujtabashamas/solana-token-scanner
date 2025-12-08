/**
 * Scanner Configuration
 *
 * Centralized configuration for the token scanner package.
 * All configurable values should be managed here.
 */

require("dotenv").config();

module.exports = {
  // API Keys
  SOL_TRACKER_API_KEY: process.env.SOL_TRACKER_API_KEY,
  HELIUS_API_KEY: process.env.HELIUS_API_KEY,

  // RPC Configuration
  SOLANA_RPC_URL:
    process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
  HELIUS_RPC_URL: process.env.HELIUS_API_KEY
    ? `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`
    : null,
  RPCFAST_X_TOKEN: process.env.RPCFAST_X_TOKEN,
  RPCFAST_YELLOWSTONE_GRPC: process.env.RPCFAST_YELLOWSTONE_GRPC,
  RPCFAST_SHREDSTREAM_GRPC: process.env.RPCFAST_SHREDSTREAM_GRPC,

  // Scanner Limits
  LIMITS: {
    TOP_HOLDERS: parseInt(process.env.TOP_HOLDERS_LIMIT) || 20,
    EARLY_BUYERS: parseInt(process.env.EARLY_BUYERS_LIMIT) || 20,
    DEV_HISTORY: parseInt(process.env.DEV_HISTORY_LIMIT) || 20,
    FRESH_WALLETS: parseInt(process.env.FRESH_WALLETS_LIMIT) || 50,
    WHALE_WALLETS: parseInt(process.env.WHALE_WALLETS_LIMIT) || 50,
    KOL_WALLETS: parseInt(process.env.KOL_WALLETS_LIMIT) || 50,
    TRACKED_WALLETS: parseInt(process.env.TRACKED_WALLETS_LIMIT) || 100,
    SIMILAR_TOKENS: parseInt(process.env.SIMILAR_TOKENS_LIMIT) || 20,
    BUNDLE_CHECKER: parseInt(process.env.BUNDLE_CHECKER_LIMIT) || 25,
    GLOBAL_CONCURRENCY: parseInt(process.env.GLOBAL_CONCURRENCY_LIMIT) || 10,
    HOLDER_PAGE_SIZE: parseInt(process.env.HOLDER_PAGE_SIZE) || 5000,
    HOLDER_MAX_PAGES: parseInt(process.env.HOLDER_MAX_PAGES) || 50,
    MAX_PNL_CALLS_PER_RUN: parseInt(process.env.MAX_PNL_CALLS_PER_RUN) || 500,
  },

  // Bundle Detection Configuration
  BUNDLE_DETECTION: {
    MIN_WALLETS: parseInt(process.env.BUNDLE_MIN_WALLETS) || 2,
    SNIPER_WINDOW_MS: parseInt(process.env.SNIPER_WINDOW_MS) || 30000,
    INSIDER_MAX_DEPTH: parseInt(process.env.INSIDER_MAX_DEPTH) || 3,
    INSIDER_TX_LIMIT: parseInt(process.env.INSIDER_TX_LIMIT) || 200,
    TRADES_MAX_PAGES: parseInt(process.env.BUNDLE_TRADES_MAX_PAGES) || 50,
  },

  // Wallet Classification Thresholds
  WALLET_CLASSIFICATION: {
    WHALE_THRESHOLD_USD: parseInt(process.env.WHALE_THRESHOLD_USD) || 50000,
    FRESH_WALLET_AGE_DAYS: parseInt(process.env.FRESH_WALLET_AGE_DAYS) || 30,
    HIGH_FREQUENCY_TRADING_THRESHOLD:
      parseInt(process.env.HIGH_FREQUENCY_TRADING_THRESHOLD) || 10,
  },

  // API Reliability (timeouts & retries)
  API: {
    REQUEST_TIMEOUT_MS: parseInt(process.env.API_REQUEST_TIMEOUT_MS) || 8000,
    MAX_RETRIES: parseInt(process.env.API_MAX_RETRIES) || 3,
    BACKOFF_BASE_MS: parseInt(process.env.API_BACKOFF_BASE_MS) || 300,
    BACKOFF_FACTOR: parseFloat(process.env.API_BACKOFF_FACTOR) || 2,
  },

  // Validation
  validate() {
    if (!this.SOL_TRACKER_API_KEY) {
      throw new Error(
        "SOL_TRACKER_API_KEY is required. Please set it in your .env file."
      );
    }
    return true;
  },
};
