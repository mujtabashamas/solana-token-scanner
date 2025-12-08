/**
 * Early Buyers Module
 *
 * Analyzes early buyers of a token and their current positions.
 * Categorizes buyers into: Hold, Sold Part, Got More, Sell All
 *
 * Expected Output:
 * {
 *   buyers: [
 *     {
 *       wallet: 'wallet_address',
 *       firstBuy: {
 *         amount: 1000000,
 *         price: 0.0001,
 *         timestamp: '2024-01-01T00:00:00Z',
 *         txHash: 'transaction_hash'
 *       },
 *       held: 1000000,
 *       sold: 0,
 *       holding: 1000000,
 *       totalInvested: 100,
 *       soldUsd: 0,
 *       currentValue: 500,
 *       status: 'hold',  // 'hold' | 'soldPart' | 'gotMore' | 'sellAll'
 *       roi: 400,        // percentage
 *       pnl: 400         // USD
 *     },
 *     ...
 *   ],
 *   stats: {
 *     hold: 5,
 *     soldPart: 3,
 *     gotMore: 2,
 *     sellAll: 1,
 *     totalBought: 11,
 *     totalBoughtValue: 50000,
 *     totalSold: 4,
 *     totalSoldValue: 20000,
 *     totalHeld: 8,
 *     totalHeldValue: 40000,
 *     totalHolding: 7,
 *     totalHoldingValue: 35000
 *   }
 * }
 */

const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const {
  calculateProfitability,
  classifyWallet,
} = require("../utils/wallet-analyzer");

const solanaTrackerClient = new Client({ apiKey: CONFIG.SOL_TRACKER_API_KEY });

/**
 * Early Buyers types
 *
 * @typedef {Object} EarlyBuyerRecord
 * @property {string} wallet
 * @property {{ amount: number, price: number, timestamp: string|Date|null, txHash: string|null }} firstBuy
 * @property {number} held
 * @property {number} sold
 * @property {number} holding
 * @property {number} totalInvested
 * @property {number} soldUsd
 * @property {number} currentValue
 * @property {('hold'|'soldPart'|'gotMore'|'sellAll')} status
 * @property {number} [roi]
 * @property {number} [pnl]
 * @property {string} [walletType]
 * @property {number} [buyCount]
 * @property {number} [sellCount]
 * @property {string|Date|null} [lastActivity]
 */

/**
 * @typedef {Object} EarlyBuyersAnalytics
 * @property {number} hold
 * @property {number} soldPart
 * @property {number} gotMore
 * @property {number} sellAll
 * @property {number} totalBought
 * @property {number} totalBoughtValue
 * @property {number} totalSold
 * @property {number} totalSoldValue
 * @property {number} totalHeld
 * @property {number} totalHeldValue
 * @property {number} totalHolding
 * @property {number} totalHoldingValue
 */

/**
 * @typedef {Object} EarlyBuyersResult
 * @property {EarlyBuyerRecord[]} buyers
 * @property {EarlyBuyersAnalytics} analytics
 * @property {Date} analyzed_at
 */

/**
 * Retrieve early buyers for a token and aggregate analytics.
 * @param {string} tokenAddress
 * @param {number|null} [limit]
 * @returns {Promise<EarlyBuyersResult>}
 */
async function getEarlyBuyers(tokenAddress, limit = null) {
  const effectiveLimit = limit || CONFIG.LIMITS.EARLY_BUYERS;

  try {
    console.log(`[early-buyers] Fetching early buyers for ${tokenAddress}`);

    const earlyBuyers = await fetchFirstBuyers(tokenAddress);

    if (!earlyBuyers || !Array.isArray(earlyBuyers)) {
      console.log(
        `[early-buyers] No early buyer data available for ${tokenAddress}`
      );
      return createEmptyEarlyBuyerData();
    }

    let buyers = earlyBuyers
      .slice(0, effectiveLimit)
      .map((buyer) => processBuyerData(buyer));

    const analytics = calculateEarlyBuyerStats(buyers);

    console.log(
      `[early-buyers] Retrieved ${buyers.length} early buyers for ${tokenAddress}`
    );

    return {
      buyers,
      analytics,
      analyzed_at: new Date(),
    };
  } catch (error) {
    console.error(
      `[early-buyers] Error fetching early buyers for ${tokenAddress}:`,
      error
    );
    return createEmptyEarlyBuyerData();
  }
}

function processBuyerData(buyer) {
  const held = Number(buyer.held || 0);
  const sold = Number(buyer.sold || 0);
  const holding = Number(buyer.holding || 0);
  const firstBuyAmount = Number(buyer.first_buy.amount || 0);

  const status = determineStatus(held, sold, holding, firstBuyAmount);

  // Use utility functions for enhanced analysis
  const profitability = calculateProfitability(buyer);
  const classification = classifyWallet(buyer);

  return {
    wallet: buyer.wallet,
    firstBuy: {
      amount: firstBuyAmount,
      price: Number(buyer.first_buy?.volume_usd || 0),
      timestamp: buyer.first_buy?.time || buyer.first_buy_time || null,
      txHash: buyer.first_buy?.signature || null,
    },
    held,
    sold,
    holding,
    totalInvested: Number(buyer.total_invested || 0),
    soldUsd: Number(buyer.sold_usd || 0),
    currentValue: Number(buyer.current_value || 0),
    status,
    // Enhanced with utility functions
    ...profitability,
    walletType: classification,
    buyCount: buyer.buy_transactions || 0,
    sellCount: buyer.sell_transactions || 0,
    lastActivity: buyer.last_transaction_time || null,
  };
}

function determineStatus(held, sold, holding, firstBuyAmount) {
  if (sold === 0 && held > 0) {
    return "hold";
  } else if (sold > 0 && held === 0) {
    return "sellAll";
  } else if (sold > 0 && held > 0) {
    if (holding > firstBuyAmount * 1.1) {
      return "gotMore";
    }
    return "soldPart";
  }
  return "hold";
}

function calculateEarlyBuyerStats(buyers) {
  if (!buyers || buyers.length === 0) {
    return {
      hold: 0,
      soldPart: 0,
      gotMore: 0,
      sellAll: 0,
      totalBought: 0,
      totalBoughtValue: 0,
      totalSold: 0,
      totalSoldValue: 0,
      totalHeld: 0,
      totalHeldValue: 0,
      totalHolding: 0,
      totalHoldingValue: 0,
    };
  }

  const stats = {
    hold: 0,
    soldPart: 0,
    gotMore: 0,
    sellAll: 0,
    totalBought: buyers.length,
    totalBoughtValue: 0,
    totalSold: 0,
    totalSoldValue: 0,
    totalHeld: 0,
    totalHeldValue: 0,
    totalHolding: 0,
    totalHoldingValue: 0,
  };

  buyers.forEach((buyer) => {
    stats[buyer.status]++;
    stats.totalBoughtValue += buyer.totalInvested;

    if (buyer.sold > 0) {
      stats.totalSold++;
      stats.totalSoldValue += buyer.soldUsd;
    }

    if (buyer.holding > 0) {
      stats.totalHolding++;
      stats.totalHoldingValue += buyer.currentValue;
    }

    if (buyer.held > 0) {
      stats.totalHeld++;
      stats.totalHeldValue += buyer.held;
    }
  });

  stats.totalBoughtValue = Number(stats.totalBoughtValue.toFixed(2));
  stats.totalSoldValue = Number(stats.totalSoldValue.toFixed(2));
  stats.totalHoldingValue = Number(stats.totalHoldingValue.toFixed(2));
  stats.totalHeldValue = Number(stats.totalHeldValue.toFixed(2));

  return stats;
}

function createEmptyEarlyBuyerData() {
  return {
    buyers: [],
    analytics: {
      hold: 0,
      soldPart: 0,
      gotMore: 0,
      sellAll: 0,
      totalBought: 0,
      totalBoughtValue: 0,
      totalSold: 0,
      totalSoldValue: 0,
      totalHeld: 0,
      totalHeldValue: 0,
      totalHolding: 0,
      totalHoldingValue: 0,
    },
    analyzed_at: new Date(),
  };
}

async function fetchFirstBuyers(tokenAddress) {
  try {
    const res = await solanaTrackerClient.getFirstBuyers(tokenAddress);
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.buyers)) return res.buyers;
    return [];
  } catch (e) {
    console.error("[early-buyers] getFirstBuyers error:", e.message);
    return [];
  }
}

module.exports = {
  getEarlyBuyers,
  calculateEarlyBuyerStats,
  determineStatus,
};
