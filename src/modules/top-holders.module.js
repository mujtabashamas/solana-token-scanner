/**
 * Top Holders Module
 *
 * Retrieves and analyzes top token holders with their position data.
 *
 * Expected Output:
 * [
 *   {
 *     wallet: 'wallet_address',
 *     holding: 1000000,           // tokens holding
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

const CONFIG = require("../config");
const { Client } = require("@solana-tracker/data-api");
const {
  calculateProfitability,
  classifyWallet,
  calculateWalletRiskScore,
  analyzeTradingBehavior,
} = require("../utils/wallet-analyzer");

const solanaTrackerClient = new Client({ apiKey: CONFIG.SOL_TRACKER_API_KEY });

/**
 * Top Holders types
 *
 * @typedef {Object} HolderRecord
 * @property {string} wallet
 * @property {number} holding
 * @property {number} held
 * @property {number} realized
 * @property {number} totalInvested
 * @property {number} holdingPercent
 * @property {number} currentValue
 * @property {number} sold
 * @property {number} rank
 * @property {number} [avgBuyPrice]
 * @property {number} [avgSellPrice]
 * @property {number} [buyVolume]
 * @property {number} [sellVolume]
 * @property {string|Date|null} [lastTradeTime]
 * @property {number} [roi]
 * @property {number} [pnl]
 * @property {string} [walletType]
 * @property {number} [riskScore]
 * @property {string} [tradingPattern]
 * @property {string} [tradingFrequency]
 */

/**
 * @typedef {Object} HoldersAnalytics
 * @property {number} totalHolders
 * @property {number} totalHolding
 * @property {number} totalHeld
 * @property {number} totalInvested
 * @property {number} totalRealized
 * @property {number} totalSold
 * @property {number} averageHolding
 * @property {number} averageInvestment
 */

/**
 * @typedef {Object} TopHoldersResult
 * @property {HolderRecord[]} holders
 * @property {HoldersAnalytics} analytics
 * @property {Date} analyzed_at
 */

async function fetchTokenHolders(tokenAddress) {
  try {
    const res = await solanaTrackerClient.getTokenHolders(tokenAddress);
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.accounts)) return res.accounts;
    return [];
  } catch (e) {
    console.error("[top-holders] getTopHolders error:", e.message);
    return [];
  }
}

/**
 * Retrieve top holders for a token and compute analytics.
 * @param {string} tokenAddress
 * @param {number|null} [limit]
 * @returns {Promise<TopHoldersResult|{holders: HolderRecord[], analytics: HoldersAnalytics, analyzed_at: Date} | {holders: [], analytics: HoldersAnalytics, analyzed_at: Date}>}
 */
async function getTopHolders(tokenAddress, limit = null) {
  const effectiveLimit = limit || CONFIG.LIMITS.TOP_HOLDERS;

  try {
    console.log(`[top-holders] Fetching top holders for ${tokenAddress}`);

    const apiHolders = await fetchTokenHolders(tokenAddress);

    if (!apiHolders || !Array.isArray(apiHolders) || apiHolders.length === 0) {
      console.log(`[top-holders] No holder data available for ${tokenAddress}`);
      return {
        holders: [],
        analytics: getHolderStats([]),
        analyzed_at: new Date(),
      };
    }

    let processedHolders = apiHolders
      .slice(0, effectiveLimit)
      .map((holder, index) => processHolderData(holder, index + 1));

    // Enrich each holder with PnL/Investment details from the PnL endpoint
    processedHolders = await enrichHoldersWithPnL(tokenAddress, processedHolders);

    console.log(
      `[top-holders] Retrieved ${processedHolders.length} top holders for ${tokenAddress}`
    );

    return {
      holders: processedHolders,
      analytics: getHolderStats(processedHolders),
      analyzed_at: new Date(),
    };
  } catch (error) {
    console.error(
      `[top-holders] Error fetching top holders for ${tokenAddress}:`,
      error
    );
    return {
      holders: [],
      analytics: getHolderStats([]),
      analyzed_at: new Date(),
    };
  }
}

function processHolderData(holder, rank) {

  // Use utility functions for profitability and classification
  const profitability = calculateProfitability(holder);
  const classification = classifyWallet(holder);
  const riskScore = calculateWalletRiskScore(holder);
  const tradingBehavior = analyzeTradingBehavior(holder);

  return {
    wallet: holder.wallet,
    holding: Number(holder.amount || 0),
    held: Number(holder.held || 0),
    realized: Number(holder.realized || 0),
    totalInvested: Number(holder.totalInvested || 0),
    holdingPercent: Number(holder.percentage || 0),
    currentValue: Number(holder.value.usd || 0),
    sold: Number(holder.sold || 0),
    avgBuyPrice: Number(holder.avgBuyPrice || 0),
    avgSellPrice: Number(holder.avgSellPrice || 0),
    buyVolume: Number(holder.buyVolume || 0),
    sellVolume: Number(holder.sellVolume || 0),
    lastTradeTime: holder.lastTradeTime|| null,
    rank,
    // Enhanced with utility functions
    ...profitability,
    walletType: classification,
    riskScore,
    tradingPattern: tradingBehavior.pattern,
    tradingFrequency: tradingBehavior.tradingFrequency,
  };
}

// -------------------------------
// Enrichment: PnL and Sold amounts
// -------------------------------

const ENRICH_CONCURRENCY = 5;

function mapPnLFields(pnl, existing) {
  if (!pnl) return existing;

  return {
    ...existing,
    realized: pnl.realized,
    totalInvested: pnl.total_invested,
    sold: pnl.sold,
    held: pnl.held,
  };
}

async function fetchTokenPnL(wallet, tokenAddress) {
  try {
    const res = await solanaTrackerClient.getTokenPnL(wallet, tokenAddress, true);
    if (Array.isArray(res)) {
      return res[0] || null;
    }
    return res || null;
  } catch (e) {
    return null;
  }
}

async function enrichHoldersWithPnL(tokenAddress, holders) {
  if (!holders || holders.length === 0) return holders;

  const result = holders.slice();
  let i = 0;
  while (i < result.length) {
    const batch = result.slice(i, i + ENRICH_CONCURRENCY);
    const enrichedBatch = await Promise.all(
      batch.map(async (h) => {
        const pnl = await fetchTokenPnL(h.wallet, tokenAddress);
        return mapPnLFields(pnl, h);
      })
    );
    for (let j = 0; j < enrichedBatch.length; j++) {
      result[i + j] = enrichedBatch[j];
    }
    i += ENRICH_CONCURRENCY;
  }
  return result;
}

function getHolderStats(holders) {
  if (!holders || holders.length === 0) {
    return {
      totalHolders: 0,
      totalHolding: 0,
      totalHeld: 0,
      totalInvested: 0,
      totalRealized: 0,
      totalSold: 0,
      averageHolding: 0,
      averageInvestment: 0,
    };
  }

  const totalHolding = holders.reduce((sum, h) => sum + h.holding, 0);
  const totalHeld = holders.reduce((sum, h) => sum + h.held, 0);
  const totalInvested = holders.reduce((sum, h) => sum + h.totalInvested, 0);
  const totalRealized = holders.reduce((sum, h) => sum + h.realized, 0);
  const totalSold = holders.reduce((sum, h) => sum + h.sold, 0);

  return {
    totalHolders: holders.length,
    totalHolding: Number(totalHolding.toFixed(2)),
    totalHeld: Number(totalHeld.toFixed(2)),
    totalInvested: Number(totalInvested.toFixed(2)),
    totalRealized: Number(totalRealized.toFixed(2)),
    totalSold: Number(totalSold.toFixed(2)),
    averageHolding: Number((totalHeld / holders.length).toFixed(2)),
    averageInvestment: Number((totalInvested / holders.length).toFixed(2)),
  };
}

module.exports = {
  getTopHolders,
  getHolderStats,
};
