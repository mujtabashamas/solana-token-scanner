/**
 * Wallet Analyzer Utility
 *
 * Common functions for analyzing wallet behavior and patterns
 */

const CONFIG = require("../config");

/**
 * Calculate wallet risk score (0-10)
 * @param {Object} wallet - Wallet data
 * @param {Object} options - Analysis options
 * @returns {number} Risk score
 */
function calculateWalletRiskScore(wallet, options = {}) {
  let risk = 0;

  // New wallet risk
  if (wallet.ageInDays && wallet.ageInDays < 7) {
    risk += 2;
  }

  // Low transaction count but high investment
  if (
    wallet.transactionCount &&
    wallet.transactionCount < 10 &&
    wallet.totalInvested > 1000
  ) {
    risk += 3;
  }

  // Single token holder
  if (wallet.tokenCount === 1 || !wallet.tokenCount) {
    risk += 1;
  }

  // Unknown funding source
  if (wallet.fundingSource === "Unknown" || !wallet.fundingSource) {
    risk += 2;
  }

  // Very high investment for wallet age
  if (wallet.ageInDays && wallet.totalInvested) {
    const investmentPerDay =
      wallet.totalInvested / Math.max(wallet.ageInDays, 0.1);
    if (investmentPerDay > 10000) {
      risk += 2;
    }
  }

  return Math.min(risk, 10);
}

/**
 * Classify wallet type based on behavior
 * @param {Object} wallet - Wallet data
 * @returns {string} Wallet classification
 */
function classifyWallet(wallet) {
  const holdings = wallet.currentValue || wallet.holdingValue || 0;
  const invested = wallet.totalInvested || wallet.invested || 0;
  const age = wallet.ageInDays || 999;

  // Whale: High value holdings (configurable)
  if (holdings > CONFIG.WALLET_CLASSIFICATION.WHALE_THRESHOLD_USD)
    return "whale";

  // Fresh: Very new wallet (configurable)
  if (age < CONFIG.WALLET_CLASSIFICATION.FRESH_WALLET_AGE_DAYS / 4)
    return "fresh";

  // Bot: High frequency, low hold time
  if (
    wallet.transactionCount >
      CONFIG.WALLET_CLASSIFICATION.HIGH_FREQUENCY_TRADING_THRESHOLD * 10 &&
    wallet.avgHoldTime < 3600
  )
    return "bot";

  // Diamond hands: Long hold time, no sells
  if (
    wallet.sellCount === 0 &&
    age > CONFIG.WALLET_CLASSIFICATION.FRESH_WALLET_AGE_DAYS
  )
    return "diamond_hands";

  // Paper hands: Sold quickly
  if (wallet.sellCount > wallet.buyCount && age < 7) return "paper_hands";

  // Regular trader
  return "regular";
}

/**
 * Calculate wallet similarity score (0-1)
 * @param {Object} wallet1 - First wallet
 * @param {Object} wallet2 - Second wallet
 * @returns {number} Similarity score
 */
function calculateWalletSimilarity(wallet1, wallet2) {
  let similarity = 0;
  let factors = 0;

  // Amount similarity
  if (wallet1.totalInvested && wallet2.totalInvested) {
    const amount1 = wallet1.totalInvested;
    const amount2 = wallet2.totalInvested;
    const amountDiff = Math.abs(amount1 - amount2) / Math.max(amount1, amount2);
    similarity += 1 - amountDiff;
    factors++;
  }

  // Timing similarity
  if (wallet1.firstBuyTime && wallet2.firstBuyTime) {
    const time1 = new Date(wallet1.firstBuyTime).getTime();
    const time2 = new Date(wallet2.firstBuyTime).getTime();
    const timeDiff = Math.abs(time1 - time2);
    const timeSimilarity = Math.max(0, 1 - timeDiff / (60 * 60 * 1000)); // Within 1 hour
    similarity += timeSimilarity;
    factors++;
  }

  // Funding source similarity
  if (
    wallet1.fundingSource &&
    wallet2.fundingSource &&
    wallet1.fundingSource === wallet2.fundingSource
  ) {
    similarity += 1;
    factors++;
  }

  return factors > 0 ? similarity / factors : 0;
}

/**
 * Detect whale wallet based on portfolio
 * @param {Object} wallet - Wallet data with portfolio
 * @param {number} threshold - Whale threshold in USD (optional, uses config default)
 * @returns {Object} Whale detection result
 */
function detectWhaleWallet(wallet, threshold = null) {
  const whaleThreshold =
    threshold || CONFIG.WALLET_CLASSIFICATION.WHALE_THRESHOLD_USD;
  const portfolioValue = wallet.portfolioValue || wallet.totalValue || 0;

  if (portfolioValue < whaleThreshold) {
    return { isWhale: false, tier: null };
  }

  let tier = "medium";
  if (portfolioValue >= 1000000) {
    tier = "mega";
  } else if (portfolioValue >= 500000) {
    tier = "large";
  }

  return {
    isWhale: true,
    tier,
    portfolioValue,
    tokenCount: wallet.tokenCount || 0,
    avgPositionSize:
      wallet.tokenCount > 0 ? portfolioValue / wallet.tokenCount : 0,
  };
}

/**
 * Analyze trading behavior
 * @param {Object} wallet - Wallet data
 * @returns {Object} Behavior analysis
 */
function analyzeTradingBehavior(wallet) {
  const buyCount = wallet.buyCount || 0;
  const sellCount = wallet.sellCount || 0;
  const totalTrades = buyCount + sellCount;

  if (totalTrades === 0) {
    return {
      pattern: "inactive",
      buyRatio: 0,
      sellRatio: 0,
      tradingFrequency: "none",
    };
  }

  const buyRatio = buyCount / totalTrades;
  const sellRatio = sellCount / totalTrades;

  let pattern = "balanced";
  if (buyRatio > 0.8) pattern = "accumulator";
  else if (sellRatio > 0.8) pattern = "distributor";
  else if (totalTrades > 50) pattern = "active_trader";

  let frequency = "low";
  if (totalTrades > 100) frequency = "very_high";
  else if (totalTrades > 50) frequency = "high";
  else if (totalTrades > 20) frequency = "medium";

  return {
    pattern,
    buyRatio: Number(buyRatio.toFixed(2)),
    sellRatio: Number(sellRatio.toFixed(2)),
    tradingFrequency: frequency,
    totalTrades,
  };
}

/**
 * Calculate wallet profitability metrics
 * @param {Object} wallet - Wallet data
 * @returns {Object} Profitability metrics
 */
function calculateProfitability(wallet) {
  const invested = wallet.totalInvested || wallet.invested || 0;
  const currentValue = wallet.currentValue || wallet.holdingValue || 0;
  const realized = wallet.realized || wallet.realizedProfit || 0;

  if (invested === 0) {
    return {
      roi: 0,
      pnl: 0,
      unrealizedPnl: 0,
      realizedPnl: realized,
      profitability: "unknown",
    };
  }

  const unrealizedPnl = currentValue - invested;
  const totalPnl = unrealizedPnl + realized;
  const roi = (totalPnl / invested) * 100;

  let profitability = "neutral";
  if (roi > 50) profitability = "highly_profitable";
  else if (roi > 10) profitability = "profitable";
  else if (roi < -50) profitability = "heavy_loss";
  else if (roi < -10) profitability = "loss";

  return {
    roi: Number(roi.toFixed(2)),
    pnl: Number(totalPnl.toFixed(2)),
    unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
    realizedPnl: Number(realized.toFixed(2)),
    profitability,
  };
}

/**
 * Build wallet -> holdingPct map from holders array.
 * Handles multiple holder data formats for compatibility.
 * @param {any[]} holders - Array of holder objects
 * @returns {Map<string, number>} Map of wallet address to holding percentage
 */
function buildHoldersMap(holders) {
  const map = new Map();
  for (const h of holders) {
    const wallet = h.wallet || h.address || h.owner;
    const pct = h.percentage ?? h.pct ?? h.holdingPercentage ?? h.amount ?? 0;
    if (wallet) map.set(wallet, pct);
  }
  return map;
}

module.exports = {
  calculateWalletRiskScore,
  classifyWallet,
  calculateWalletSimilarity,
  detectWhaleWallet,
  analyzeTradingBehavior,
  calculateProfitability,
  buildHoldersMap,
};
