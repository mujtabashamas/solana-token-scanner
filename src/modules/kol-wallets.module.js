/**
 * KOL Wallets Module
 *
 * Identifies Key Opinion Leader (KOL) wallets holding the token.
 * KOLs are influential wallets known for successful trades.
 *
 * Note: This module requires a database of known KOL wallets.
 * It includes hardcoded fallback KOLs for standalone usage.
 *
 * Expected Output:
 * [
 *   {
 *     wallet: 'wallet_address',
 *     supply: 2.84,              // % of supply
 *     supplyAmount: 28400000,    // tokens held
 *     value: 7500,               // USD value
 *     avgEntry: 0.0001,          // USD
 *     invested: 5000,            // USD
 *     pnl: 2500,                 // USD
 *     roi: 50,                   // percentage
 *     kolInfo: {
 *       name: 'KOL Name',
 *       twitter: '@kolhandle',
 *       winRate: 75,             // percentage
 *       totalTrades: 500,
 *       reputation: 'high'       // 'high' | 'medium' | 'low'
 *     }
 *   },
 *   ...
 * ]
 */

const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const { calculateProfitability } = require("../utils/wallet-analyzer");

const client = new Client(CONFIG.SOL_TRACKER_API_KEY);

/**
 * Gets KOL wallets that hold the token
 * @param {string} tokenAddress - The token address to check
 * @param {Array} customKOLs - Optional custom list of KOL wallets
 * @returns {Promise<Array>} Array of KOL wallet positions
 */
async function getKOLWallets(tokenAddress, customKOLs = null) {
  try {
    console.log(`[kol-wallets] Checking KOL wallets for token ${tokenAddress}`);

    // Get KOL wallets (custom or hardcoded)
    const kolWallets = customKOLs || getHardcodedKOLs();

    if (!kolWallets || kolWallets.length === 0) {
      console.log(`[kol-wallets] No KOL wallets provided`);
      return [];
    }

    // Check each KOL's position in the token
    const positions = await Promise.allSettled(
      kolWallets.map((kol) => getKOLPosition(tokenAddress, kol))
    );

    // Filter out KOLs with no position
    const activePositions = positions
      .filter((r) => r.status === "fulfilled" && r.value !== null)
      .map((r) => r.value)
      .filter((p) => p.supplyAmount > 0);

    // Sort by value (highest first)
    activePositions.sort((a, b) => b.value - a.value);

    console.log(
      `[kol-wallets] Found ${activePositions.length} KOL wallets holding ${tokenAddress}`
    );

    return activePositions;
  } catch (error) {
    console.error(
      `[kol-wallets] Error fetching KOL wallets for ${tokenAddress}:`,
      error
    );
    return [];
  }
}

/**
 * Gets a KOL's position in a token
 * @param {string} tokenAddress - Token address
 * @param {Object} kol - KOL data
 * @returns {Promise<Object|null>} KOL position data or null
 */
async function getKOLPosition(tokenAddress, kol) {
  try {
    // Try to get trader data for this KOL
    const position = await client.getTokenPnL({
      wallet: kol.address,
      tokenAddress: tokenAddress,
      holdingCheck: true,
    });

    if (!position) {
      return null;
    }

    // Calculate metrics
    const supplyAmount = Number(position.held || position.holding || 0);
    if (supplyAmount === 0) return null;

    const supply = Number(position.holdingPercent || 0);
    const value = Number(position.currentValue || 0);
    const invested = Number(position.totalInvested || 0);
    const avgEntry =
      invested > 0 && supplyAmount > 0 ? invested / supplyAmount : 0;

    // Use utility for profitability
    const profitability = calculateProfitability(position);

    return {
      wallet: kol.address,
      supply: Number(supply.toFixed(2)),
      supplyAmount,
      value: Number(value.toFixed(2)),
      avgEntry: Number(avgEntry.toFixed(6)),
      invested: Number(invested.toFixed(2)),
      ...profitability,
      kolInfo: {
        name: kol.name,
        twitter: kol.twitter,
        winRate: kol.winRate,
        totalTrades: kol.totalTrades,
        reputation: kol.reputation,
        avgProfit: kol.avgProfit || 0,
        totalProfit: kol.totalProfit || 0,
        followers: kol.followers || 0,
        verified: kol.verified || false,
      },
      buyCount: position.buyCount || 0,
      sellCount: position.sellCount || 0,
      firstBuyTime: position.firstBuyTime || null,
      lastActivity: position.lastActivity || position.lastTrade || null,
    };
  } catch (error) {
    console.error(
      `[kol-wallets] Error fetching position for KOL ${kol.address}:`,
      error
    );
    return null;
  }
}

/**
 * Calculates reputation tier from score
 * @param {number} score - Reputation score (0-100)
 * @returns {string} Reputation tier
 */
function calculateReputation(score) {
  if (score >= 80) return "high";
  if (score >= 50) return "medium";
  return "low";
}

/**
 * Gets hardcoded list of known KOL wallets (fallback)
 *
 * In production, you should:
 * 1. Maintain a database of known KOLs
 * 2. Pass a custom list via customKOLs parameter
 * 3. Use an external KOL tracking service
 *
 * @returns {Array} Array of known KOL wallets
 */
function getHardcodedKOLs() {
  return [
    {
      address: "11111111111111111111111111111111",
      name: "Example KOL 1",
      twitter: "@examplekol1",
      winRate: 75,
      totalTrades: 500,
      reputationScore: 85,
      reputation: "high",
      verified: true,
      avgProfit: 5000,
      totalProfit: 250000,
      followers: 50000,
    },
    {
      address: "11111111111111111111111111111111",
      name: "Example KOL 2",
      twitter: "@examplekol2",
      winRate: 68,
      totalTrades: 350,
      reputationScore: 72,
      reputation: "medium",
      verified: false,
      avgProfit: 3500,
      totalProfit: 122500,
      followers: 25000,
    },
    // Add more known KOLs here
  ];
}

/**
 * Gets statistics for KOL wallets
 * @param {Array} positions - Array of KOL positions
 * @returns {Object} Statistics
 */
function getKOLWalletStats(positions) {
  if (!positions || positions.length === 0) {
    return {
      totalKOLs: 0,
      totalSupply: 0,
      totalValue: 0,
      totalInvested: 0,
      totalPnl: 0,
      averageRoi: 0,
      highRepCount: 0,
      verifiedCount: 0,
    };
  }

  const totalSupply = positions.reduce((sum, p) => sum + p.supply, 0);
  const totalValue = positions.reduce((sum, p) => sum + p.value, 0);
  const totalInvested = positions.reduce((sum, p) => sum + p.invested, 0);
  const totalPnl = positions.reduce((sum, p) => sum + p.pnl, 0);
  const averageRoi =
    positions.reduce((sum, p) => sum + p.roi, 0) / positions.length;
  const highRepCount = positions.filter(
    (p) => p.kolInfo.reputation === "high"
  ).length;
  const verifiedCount = positions.filter((p) => p.kolInfo.verified).length;

  return {
    totalKOLs: positions.length,
    totalSupply: Number(totalSupply.toFixed(2)),
    totalValue: Number(totalValue.toFixed(2)),
    totalInvested: Number(totalInvested.toFixed(2)),
    totalPnl: Number(totalPnl.toFixed(2)),
    averageRoi: Number(averageRoi.toFixed(2)),
    highRepCount,
    verifiedCount,
  };
}

/**
 * Creates a KOL wallet object
 * @param {Object} params - KOL parameters
 * @returns {Object} KOL wallet object
 */
function createKOL({
  address,
  name,
  twitter = null,
  winRate = 0,
  totalTrades = 0,
  reputationScore = 0,
  avgProfit = 0,
  totalProfit = 0,
  followers = 0,
  verified = false,
}) {
  return {
    address,
    name,
    twitter,
    winRate,
    totalTrades,
    reputationScore,
    reputation: calculateReputation(reputationScore),
    avgProfit,
    totalProfit,
    followers,
    verified,
  };
}

module.exports = {
  getKOLWallets,
  getKOLPosition,
  getKOLWalletStats,
  calculateReputation,
  getHardcodedKOLs,
  createKOL,
};
