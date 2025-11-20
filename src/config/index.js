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
  },

  // Bundle Detection Configuration
  BUNDLE_DETECTION: {
    MIN_WALLETS: parseInt(process.env.BUNDLE_MIN_WALLETS) || 3,
    TIMING_THRESHOLD_MS:
      parseInt(process.env.BUNDLE_TIMING_THRESHOLD_MS) || 5000,
    AMOUNT_SIMILARITY_THRESHOLD:
      parseFloat(process.env.BUNDLE_AMOUNT_SIMILARITY_THRESHOLD) || 0.15,
    CONFIDENCE_THRESHOLD:
      parseFloat(process.env.BUNDLE_CONFIDENCE_THRESHOLD) || 0.7,
  },

  // Wallet Classification Thresholds
  WALLET_CLASSIFICATION: {
    WHALE_THRESHOLD_USD: parseInt(process.env.WHALE_THRESHOLD_USD) || 50000,
    FRESH_WALLET_AGE_DAYS: parseInt(process.env.FRESH_WALLET_AGE_DAYS) || 30,
    HIGH_FREQUENCY_TRADING_THRESHOLD:
      parseInt(process.env.HIGH_FREQUENCY_TRADING_THRESHOLD) || 10,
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
