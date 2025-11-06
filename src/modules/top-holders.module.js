/**
 * Top Holders Module
 *
 * Retrieves and analyzes top token holders with their position data.
 *
 * Expected Output:
 * [
 *   {
 *     wallet: 'wallet_address',
 *     held: 1000000,              // tokens held
 *     realized: 5000,             // USD realized profit
 *     totalInvested: 10000,       // USD invested
 *     holdingPercent: 2.5,        // % of supply
 *     currentValue: 15000,        // USD current value
 *     sold: 500000,               // tokens sold
 *     rank: 1
 *   },
 *   ...
 * ]
 */

const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const {
  calculateProfitability,
  classifyWallet,
  calculateWalletRiskScore,
  analyzeTradingBehavior,
} = require("../utils/wallet-analyzer");

const client = new Client(CONFIG.SOL_TRACKER_API_KEY);

async function getTopHolders(tokenAddress, limit = null) {
  const effectiveLimit = limit || CONFIG.LIMITS.TOP_HOLDERS;

  try {
    console.log(`[top-holders] Fetching top holders for ${tokenAddress}`);

    const holders = await client.getTokenTopTraders(tokenAddress);

    if (!holders || !Array.isArray(holders)) {
      console.log(`[top-holders] No holder data available for ${tokenAddress}`);
      return [];
    }

    const processedHolders = holders
      .map((holder, index) => processHolderData(holder, index + 1))
      .filter((holder) => holder.held > 0)
      .slice(0, effectiveLimit);

    console.log(
      `[top-holders] Retrieved ${processedHolders.length} top holders for ${tokenAddress}`
    );

    return processedHolders;
  } catch (error) {
    console.error(
      `[top-holders] Error fetching top holders for ${tokenAddress}:`,
      error
    );
    return [];
  }
}

function processHolderData(holder, rank) {
  // Use utility functions for profitability and classification
  const profitability = calculateProfitability(holder);
  const classification = classifyWallet(holder);
  const riskScore = calculateWalletRiskScore(holder);
  const tradingBehavior = analyzeTradingBehavior(holder);

  return {
    wallet: holder.wallet || holder.address,
    held: Number(holder.holding || holder.currentHolding || 0),
    realized: Number(holder.realized || holder.realizedProfit || 0),
    totalInvested: Number(holder.totalInvested || holder.invested || 0),
    holdingPercent: Number(holder.holdingPercent || holder.supplyPercent || 0),
    currentValue: Number(holder.currentValue || holder.holdingValue || 0),
    sold: Number(holder.sold || holder.totalSold || 0),
    avgBuyPrice: Number(holder.avgBuyPrice || 0),
    avgSellPrice: Number(holder.avgSellPrice || 0),
    buyVolume: Number(holder.buyVolume || 0),
    sellVolume: Number(holder.sellVolume || 0),
    lastTradeTime: holder.lastTradeTime || holder.lastTrade || null,
    rank,
    // Enhanced with utility functions
    ...profitability,
    walletType: classification,
    riskScore,
    tradingPattern: tradingBehavior.pattern,
    tradingFrequency: tradingBehavior.tradingFrequency,
  };
}

function getHolderStats(holders) {
  if (!holders || holders.length === 0) {
    return {
      totalHolders: 0,
      totalHeld: 0,
      totalInvested: 0,
      totalRealized: 0,
      averageHolding: 0,
      averageInvestment: 0,
    };
  }

  const totalHeld = holders.reduce((sum, h) => sum + h.held, 0);
  const totalInvested = holders.reduce((sum, h) => sum + h.totalInvested, 0);
  const totalRealized = holders.reduce((sum, h) => sum + h.realized, 0);

  return {
    totalHolders: holders.length,
    totalHeld: Number(totalHeld.toFixed(2)),
    totalInvested: Number(totalInvested.toFixed(2)),
    totalRealized: Number(totalRealized.toFixed(2)),
    averageHolding: Number((totalHeld / holders.length).toFixed(2)),
    averageInvestment: Number((totalInvested / holders.length).toFixed(2)),
  };
}

module.exports = {
  getTopHolders,
  processHolderData,
  getHolderStats,
};
