/**
 * Bundle Checker Module
 *
 * Detects and analyzes wallet bundles for a given token.
 * Bundles are groups of wallets that exhibit coordinated behavior,
 * often indicating potential manipulation or orchestrated buying.
 *
 * Expected Output:
 * {
 *   totalBundlesFound: 5,
 *   bundledTotal: 55.8,        // % of supply
 *   bundleSold: 26.8,          // % of supply
 *   bundleRemaining: 29.0,     // % of supply
 *   bundles: [
 *     {
 *       id: 1,
 *       wallets: ['wallet1', 'wallet2', ...],
 *       totalSupply: 14,         // % of supply
 *       remainingSupply: 10,     // % of supply
 *       soldSupply: 4,           // % of supply
 *       totalValue: 50000,       // USD
 *       remainingValue: 35000,   // USD
 *     },
 *     ...
 *   ]
 * }
 */

const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const {
  analyzeBundlePatterns: analyzeAdvancedBundles,
} = require("../utils/bundle-analyzer");

const client = new Client(CONFIG.SOL_TRACKER_API_KEY);

/**
 * Detects wallet bundles based on coordinated behavior
 * Uses advanced multi-factor analysis from bundle-analyzer utility
 * @param {string} tokenAddress - The token address to analyze
 * @returns {Promise<Object>} Bundle analysis data
 */
async function detectBundles(tokenAddress, limit = CONFIG.LIMITS.BUNDLE_CHECKER || 25) {
  try {
    console.log(
      `[bundle-checker] Starting bundle detection for ${tokenAddress}`
    );

    // Get top traders/holders for the token
    let traders = await client.getTokenTopTraders(tokenAddress);

    if (!traders || !Array.isArray(traders)) {
      console.log(
        `[bundle-checker] No trader data available for ${tokenAddress}`
      );
      return createEmptyBundleData();
    }

    // Use advanced bundle analysis with transaction patterns
    // Note: Could fetch transactions here for even more accurate detection
    const advancedAnalysis = analyzeAdvancedBundles(traders, []);

    console.log(
      `[bundle-checker] Advanced analysis found ${advancedAnalysis.totalBundles} high-confidence bundles`
    );

    // Format bundles for output
    const formattedBundlesFull = advancedAnalysis.bundles.map((bundle) => ({
      id: bundle.id,
      wallets: bundle.wallets,
      totalSupply: bundle.metrics?.totalSupply || 0,
      remainingSupply: bundle.metrics?.totalSupply || 0, // Simplified for now
      soldSupply: 0,
      totalValue: bundle.metrics?.totalValue || 0,
      remainingValue: bundle.metrics?.totalValue || 0,
      soldValue: 0,
      walletCount: bundle.wallets.length,
      confidence: bundle.confidence,
      patterns: bundle.patterns,
      riskScore: bundle.riskScore,
    }));
    const formattedBundles = formattedBundlesFull.slice(0, limit);

    // Calculate aggregate statistics
    const stats = calculateBundleStats(formattedBundles);

    console.log(
      `[bundle-checker] Found ${stats.totalBundlesFound} bundles for ${tokenAddress}`
    );

    return {
      totalBundlesFound: stats.totalBundlesFound,
      bundledTotal: stats.bundledTotal,
      bundleSold: stats.bundleSold,
      bundleRemaining: stats.bundleRemaining,
      bundles: formattedBundles,
      highConfidenceBundles: advancedAnalysis.highConfidenceBundles,
      patterns: advancedAnalysis.patterns,
      analyzed_at: new Date(),
    };
  } catch (error) {
    console.error(
      `[bundle-checker] Error detecting bundles for ${tokenAddress}:`,
      error
    );
    return createEmptyBundleData();
  }
}

function calculateBundleStats(bundles) {
  if (bundles.length === 0) {
    return {
      totalBundlesFound: 0,
      bundledTotal: 0,
      bundleSold: 0,
      bundleRemaining: 0,
    };
  }

  const bundledTotal = bundles.reduce((sum, b) => sum + b.totalSupply, 0);
  const bundleSold = bundles.reduce((sum, b) => sum + b.soldSupply, 0);
  const bundleRemaining = bundles.reduce(
    (sum, b) => sum + b.remainingSupply,
    0
  );

  return {
    totalBundlesFound: bundles.length,
    bundledTotal: Number(bundledTotal.toFixed(2)),
    bundleSold: Number(bundleSold.toFixed(2)),
    bundleRemaining: Number(bundleRemaining.toFixed(2)),
  };
}

function createEmptyBundleData() {
  return {
    totalBundlesFound: 0,
    bundledTotal: 0,
    bundleSold: 0,
    bundleRemaining: 0,
    bundles: [],
    analyzed_at: new Date(),
  };
}

module.exports = {
  detectBundles,
  calculateBundleStats,
};
