/**
 * Whale Wallets Module
 *
 * Identifies whale wallets (large holders with significant portfolios)
 * holding the token. Whales are wallets with high net worth across multiple tokens.
 *
 * Expected Output:
 * [
 *   {
 *     address: 'wallet_address',
 *     supply: 4.17,              // % of this token's supply
 *     supplyAmount: 41700000,    // tokens held
 *     avgEntry: 0.0001,          // USD
 *     value: 5200,               // USD value in this token
 *     invested: 4000,            // USD invested in this token
 *     pnl: 1200,                 // USD
 *     roi: 30,                   // percentage
 *     whaleInfo: {
 *       totalPortfolioValue: 5000000,  // USD across all tokens
 *       tokenCount: 50,                // number of tokens held
 *       avgPositionSize: 100000,       // USD
 *       tier: 'mega'                   // 'mega' | 'large' | 'medium'
 *     }
 *   },
 *   ...
 * ]
 */

const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const {
  detectWhaleWallet,
  calculateProfitability,
} = require("../utils/wallet-analyzer");

const client = new Client(CONFIG.SOL_TRACKER_API_KEY);

// Whale tier thresholds (in USD)
const WHALE_TIERS = {
  MEGA: 1000000, // $1M+
  LARGE: 500000, // $500K+
  MEDIUM: CONFIG.WALLET_CLASSIFICATION.WHALE_THRESHOLD_USD || 50000, // $50K+
};

/**
 * Gets whale wallets that hold the token
 * @param {string} tokenAddress - The token address to check
 * @param {number} minPortfolioValue - Minimum portfolio value to be considered a whale (USD)
 * @returns {Promise<Array>} Array of whale wallet positions
 */
async function getWhaleWallets(
  tokenAddress,
  minPortfolioValue = WHALE_TIERS.MEDIUM
) {
  try {
    console.log(
      `[whale-wallets] Identifying whale wallets for token ${tokenAddress}`
    );

    const traders = await client.getTokenTopTraders(tokenAddress);

    if (!traders || !Array.isArray(traders)) {
      console.log(
        `[whale-wallets] No trader data available for ${tokenAddress}`
      );
      return [];
    }

    const whaleChecks = await Promise.allSettled(
      traders
        .slice(0, 50) // Check top 50 holders
        .map((holder) => checkIfWhale(tokenAddress, holder, minPortfolioValue))
    );

    const whaleResults = whaleChecks
      .filter((r) => r.status === "fulfilled" && r.value !== null)
      .map((r) => r.value);

    whaleResults.sort(
      (a, b) =>
        b.whaleInfo.totalPortfolioValue - a.whaleInfo.totalPortfolioValue
    );

    console.log(
      `[whale-wallets] Found ${whaleResults.length} whale wallets holding ${tokenAddress}`
    );

    return whaleResults;
  } catch (error) {
    console.error(
      `[whale-wallets] Error identifying whale wallets for ${tokenAddress}:`,
      error
    );
    return [];
  }
}

/**
 * Checks if a holder is a whale
 * @param {string} tokenAddress - Token address
 * @param {Object} holder - Holder data
 * @param {number} minPortfolioValue - Minimum portfolio value
 * @returns {Promise<Object|null>} Whale data or null if not a whale
 */
async function checkIfWhale(tokenAddress, holder, minPortfolioValue) {
  try {
    const walletAddress = holder.wallet || holder.address;
    const estimatedPortfolioValue = (holder.currentValue || 0) * 10;

    const whaleDetection = detectWhaleWallet(
      {
        portfolioValue: estimatedPortfolioValue,
        tokenCount: holder.tokenCount || 5,
      },
      minPortfolioValue
    );

    if (!whaleDetection.isWhale) {
      return null;
    }

    const whaleInfo = {
      totalPortfolioValue: whaleDetection.portfolioValue,
      tokenCount: whaleDetection.tokenCount,
      avgPositionSize: whaleDetection.avgPositionSize,
      tier: whaleDetection.tier,
      lastUpdated: new Date(),
    };

    const supplyAmount = Number(holder.holding || holder.currentHolding || 0);
    const supply = Number(holder.holdingPercent || holder.supplyPercent || 0);
    const value = Number(holder.currentValue || holder.holdingValue || 0);
    const invested = Number(holder.totalInvested || holder.invested || 0);
    const avgEntry =
      invested > 0 && supplyAmount > 0 ? invested / supplyAmount : 0;

    const profitability = calculateProfitability(holder);

    return {
      address: walletAddress,
      supply: Number(supply.toFixed(2)),
      supplyAmount,
      avgEntry: Number(avgEntry.toFixed(6)),
      value: Number(value.toFixed(2)),
      invested: Number(invested.toFixed(2)),
      ...profitability,
      whaleInfo,
      buyCount: holder.buyCount || 0,
      sellCount: holder.sellCount || 0,
      firstBuyTime: holder.firstBuyTime || null,
      lastActivity: holder.lastActivity || holder.lastTrade || null,
    };
  } catch (error) {
    console.error(`[whale-wallets] Error checking whale status:`, error);
    return null;
  }
}

/**
 * Gets statistics for whale wallets
 * @param {Array} whales - Array of whale data
 * @returns {Object} Statistics
 */
function getWhaleStats(whales) {
  if (!whales || whales.length === 0) {
    return {
      totalWhales: 0,
      totalSupply: 0,
      totalValue: 0,
      totalPortfolioValue: 0,
      megaWhales: 0,
      largeWhales: 0,
      mediumWhales: 0,
      averageROI: 0,
    };
  }

  const totalSupply = whales.reduce((sum, w) => sum + w.supply, 0);
  const totalValue = whales.reduce((sum, w) => sum + w.value, 0);
  const totalPortfolioValue = whales.reduce(
    (sum, w) => sum + w.whaleInfo.totalPortfolioValue,
    0
  );
  const averageROI = whales.reduce((sum, w) => sum + w.roi, 0) / whales.length;

  const megaWhales = whales.filter((w) => w.whaleInfo.tier === "mega").length;
  const largeWhales = whales.filter((w) => w.whaleInfo.tier === "large").length;
  const mediumWhales = whales.filter(
    (w) => w.whaleInfo.tier === "medium"
  ).length;

  return {
    totalWhales: whales.length,
    totalSupply: Number(totalSupply.toFixed(2)),
    totalValue: Number(totalValue.toFixed(2)),
    totalPortfolioValue: Number(totalPortfolioValue.toFixed(2)),
    megaWhales,
    largeWhales,
    mediumWhales,
    averageROI: Number(averageROI.toFixed(2)),
  };
}

module.exports = {
  getWhaleWallets,
  checkIfWhale,
  getWhaleStats,
  WHALE_TIERS,
};
