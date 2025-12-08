/**
 * @app/token-scanner
 *
 * Modular token scanner for Solana blockchain analysis
 *
 * Main entry point for the scanner package
 */

const CONFIG = require("./config");

// Validate configuration on import
try {
  CONFIG.validate();
} catch (error) {
  console.error("[TOKEN-SCANNER] Configuration error:", error.message);
  console.error(
    "[TOKEN-SCANNER] Please check your .env file and ensure SOL_TRACKER_API_KEY is set."
  );
}

// Import scanner modules (active)
const bundleChecker = require("./modules/bundle-checker.module");
const topHolders = require("./modules/top-holders.module");
const earlyBuyers = require("./modules/early-buyers.module");
const devHistory = require("./modules/dev-history.module");

// Import additional modules (available)
const freshWallets = require("./modules/fresh-wallets.module");
const whaleWallets = require("./modules/whale-wallets.module");
const similarTokens = require("./modules/similar-tokens.module");
const kolWallets = require("./modules/kol-wallets.module");
const trackedWallets = require("./modules/tracked-wallets.module");

// Import utilities
const utils = require("./utils");

/**
 * Main scanner export
 * Provides direct access to all scanner modules and utilities
 */
module.exports = {
  // Configuration
  config: CONFIG,

  // Bundle Detection
  bundleChecker,
  getBundleAnalysis: bundleChecker.getBundleAnalysis,
  getBundleAnalytics: bundleChecker.getBundleAnalytics,
  detectBundles: bundleChecker.detectBundles,
  detectSnipers: bundleChecker.detectSnipers,

  // Top Holders Analysis
  topHolders,
  getTopHolders: topHolders.getTopHolders,
  getHolderStats: topHolders.getHolderStats,

  // Early Buyers Analysis
  earlyBuyers,
  getEarlyBuyers: earlyBuyers.getEarlyBuyers,

  // Developer History
  devHistory,
  getDevHistory: devHistory.getDevHistory,
  getDevStats: devHistory.getDevStats,

  // Additional Modules (Available)
  freshWallets,
  getFreshWallets: freshWallets.getFreshWallets,
  getFreshWalletStats: freshWallets.getFreshWalletStats,

  whaleWallets,
  getWhaleWallets: whaleWallets.getWhaleWallets,
  getWhaleStats: whaleWallets.getWhaleStats,

  similarTokens,
  getSimilarTokens: similarTokens.getSimilarTokens,

  kolWallets,
  getKOLWallets: kolWallets.getKOLWallets,
  getKOLWalletStats: kolWallets.getKOLWalletStats,

  trackedWallets,
  getTrackedWallets: trackedWallets.getTrackedWallets,
  getTrackedWalletStats: trackedWallets.getTrackedWalletStats,

  // Utilities
  utils,

  // Helper function to run all active modules
  async scanToken(tokenAddress, options = {}) {
    console.log(
      `[TOKEN-SCANNER] Starting comprehensive scan for ${tokenAddress}`
    );

    const results = {
      tokenAddress,
      timestamp: new Date(),
      modules: {},
    };

    // Run all modules in parallel
    const [bundles, holders, buyers, history] = await Promise.allSettled([
      this.getBundleAnalysis(tokenAddress, options.bundleOptions),
      this.getTopHolders(tokenAddress, options.topHoldersLimit),
      this.getEarlyBuyers(tokenAddress, options.earlyBuyersLimit),
      options.devAddress
        ? this.getDevHistory(
            options.devAddress,
            tokenAddress,
            options.devHistoryLimit
          )
        : Promise.resolve([]),
    ]);

    // Process results
    if (bundles.status === "fulfilled") {
      results.modules.bundles = bundles.value;
    } else {
      console.error("[TOKEN-SCANNER] Bundle detection failed:", bundles.reason);
      results.modules.bundles = null;
    }

    if (holders.status === "fulfilled") {
      results.modules.topHolders = holders.value;
    } else {
      console.error(
        "[TOKEN-SCANNER] Top holders analysis failed:",
        holders.reason
      );
      results.modules.topHolders = [];
    }

    if (buyers.status === "fulfilled") {
      results.modules.earlyBuyers = buyers.value;
    } else {
      console.error(
        "[TOKEN-SCANNER] Early buyers analysis failed:",
        buyers.reason
      );
      results.modules.earlyBuyers = null;
    }

    if (history.status === "fulfilled") {
      results.modules.devHistory = history.value;
    } else {
      if (options.devAddress) {
        console.error(
          "[TOKEN-SCANNER] Dev history analysis failed:",
          history.reason
        );
      }
      results.modules.devHistory = [];
    }

    console.log(`[TOKEN-SCANNER] Scan completed for ${tokenAddress}`);
    return results;
  },
};
