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
 *     totalHeld: 7,
 *     totalHeldValue: 35000
 *   }
 * }
 */

const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const {
  calculateProfitability,
  classifyWallet,
} = require("../utils/wallet-analyzer");

const client = new Client(CONFIG.SOL_TRACKER_API_KEY);

async function getEarlyBuyers(tokenAddress, limit = null) {
  const effectiveLimit = limit || CONFIG.LIMITS.EARLY_BUYERS;

  try {
    console.log(`[early-buyers] Fetching early buyers for ${tokenAddress}`);

    const earlyBuyers = await client.getFirstBuyers(tokenAddress);

    if (!earlyBuyers || !Array.isArray(earlyBuyers)) {
      console.log(
        `[early-buyers] No early buyer data available for ${tokenAddress}`
      );
      return createEmptyEarlyBuyerData();
    }

    const buyers = earlyBuyers
      .map((buyer) => processBuyerData(buyer))
      .slice(0, effectiveLimit);

    const stats = calculateEarlyBuyerStats(buyers);

    console.log(
      `[early-buyers] Retrieved ${buyers.length} early buyers for ${tokenAddress}`
    );

    return {
      buyers,
      stats,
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
  const held = Number(buyer.held || buyer.holding || buyer.currentHolding || 0);
  const sold = Number(buyer.sold || buyer.totalSold || 0);
  const holding = Number(buyer.holding || held);
  const firstBuyAmount = buyer.firstBuy?.amount || buyer.firstBuyAmount || 0;

  const status = determineStatus(held, sold, holding, firstBuyAmount);

  // Use utility functions for enhanced analysis
  const profitability = calculateProfitability(buyer);
  const classification = classifyWallet(buyer);

  return {
    wallet: buyer.wallet || buyer.address,
    firstBuy: {
      amount: Number(firstBuyAmount),
      price: Number(buyer.firstBuy?.price || buyer.firstBuyPrice || 0),
      timestamp: buyer.firstBuy?.timestamp || buyer.firstBuyTime || null,
      txHash: buyer.firstBuy?.txHash || buyer.firstBuyTx || null,
    },
    held,
    sold,
    holding,
    totalInvested: Number(buyer.totalInvested || buyer.invested || 0),
    soldUsd: Number(buyer.soldUsd || buyer.soldValue || 0),
    currentValue: Number(buyer.currentValue || buyer.holdingValue || 0),
    status,
    // Enhanced with utility functions
    ...profitability,
    walletType: classification,
    buyCount: buyer.buyCount || buyer.totalBuys || 0,
    sellCount: buyer.sellCount || buyer.totalSells || 0,
    lastActivity: buyer.lastActivity || buyer.lastTrade || null,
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
  };

  buyers.forEach((buyer) => {
    stats[buyer.status]++;
    stats.totalBoughtValue += buyer.totalInvested;

    if (buyer.sold > 0) {
      stats.totalSold++;
      stats.totalSoldValue += buyer.soldUsd;
    }

    if (buyer.held > 0) {
      stats.totalHeld++;
      stats.totalHeldValue += buyer.currentValue;
    }
  });

  stats.totalBoughtValue = Number(stats.totalBoughtValue.toFixed(2));
  stats.totalSoldValue = Number(stats.totalSoldValue.toFixed(2));
  stats.totalHeldValue = Number(stats.totalHeldValue.toFixed(2));

  return stats;
}

function createEmptyEarlyBuyerData() {
  return {
    buyers: [],
    stats: {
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
    },
    analyzed_at: new Date(),
  };
}

module.exports = {
  getEarlyBuyers,
  processBuyerData,
  calculateEarlyBuyerStats,
  determineStatus,
};
