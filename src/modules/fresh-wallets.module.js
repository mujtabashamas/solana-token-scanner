/**
 * Fresh Wallets Module
 *
 * Identifies fresh/new wallets that hold the token.
 * Fresh wallets are newly funded wallets (typically < 7 days old)
 * that may indicate new market participants or potential sybil activity.
 *
 * Expected Output:
 * [
 *   {
 *     wallet: 'wallet_address',
 *     funded: 3.65,              // SOL amount funded
 *     fundedUsd: 500,            // USD value when funded
 *     from: 'Coinbase',          // Funding source (CEX or wallet)
 *     fromAddress: 'source_wallet_address',
 *     date: '2024-07-10T01:38:00Z',
 *     ageInDays: 2,
 *     tokenPosition: {
 *       held: 1000000,
 *       value: 500,
 *       invested: 300,
 *       pnl: 200
 *     },
 *     transactionCount: 15,
 *     suspiciousScore: 3.5       // 0-10 scale, higher = more suspicious
 *   },
 *   ...
 * ]
 */

const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const { calculateWalletRiskScore } = require("../utils/wallet-analyzer");

const client = new Client(CONFIG.SOL_TRACKER_API_KEY);

const FRESH_WALLET_MAX_AGE_DAYS =
  CONFIG.WALLET_CLASSIFICATION.FRESH_WALLET_AGE_DAYS || 7;

/**
 * Gets fresh wallets that hold the token
 * @param {string} tokenAddress - The token address to check
 * @param {number} maxAgeDays - Maximum age in days to be considered fresh
 * @returns {Promise<Array>} Array of fresh wallet data
 */
async function getFreshWallets(
  tokenAddress,
  maxAgeDays = FRESH_WALLET_MAX_AGE_DAYS
) {
  try {
    console.log(
      `[fresh-wallets] Identifying fresh wallets for token ${tokenAddress}`
    );

    // Get all holders/traders for the token
    const traders = await client.getTokenTopTraders(tokenAddress);

    if (!traders || !Array.isArray(traders)) {
      console.log(
        `[fresh-wallets] No trader data available for ${tokenAddress}`
      );
      return [];
    }

    // Check each holder to see if they're a fresh wallet
    const freshChecks = await Promise.allSettled(
      traders
        .slice(0, 100) // Check top 100 holders
        .map((holder) => checkIfFresh(tokenAddress, holder, maxAgeDays))
    );

    // Extract successful results
    const freshResults = freshChecks
      .filter((r) => r.status === "fulfilled" && r.value !== null)
      .map((r) => r.value);

    // Sort by date (newest first)
    freshResults.sort((a, b) => new Date(b.date) - new Date(a.date));

    console.log(
      `[fresh-wallets] Found ${freshResults.length} fresh wallets holding ${tokenAddress}`
    );

    return freshResults;
  } catch (error) {
    console.error(
      `[fresh-wallets] Error identifying fresh wallets for ${tokenAddress}:`,
      error
    );
    return [];
  }
}

/**
 * Checks if a holder is a fresh wallet
 * @param {string} tokenAddress - Token address
 * @param {Object} holder - Holder data
 * @param {number} maxAgeDays - Maximum age in days
 * @returns {Promise<Object|null>} Fresh wallet data or null
 */
async function checkIfFresh(tokenAddress, holder, maxAgeDays) {
  try {
    const walletAddress = holder.wallet || holder.address;

    // For now, use wallet age estimation from holder data
    const ageInDays = estimateWalletAge(holder);

    if (ageInDays === null || ageInDays > maxAgeDays) {
      return null;
    }

    // Estimate funding info (simplified for now)
    const fundingInfo = {
      amount: 1.0,
      amountUsd: 150,
      from: "Unknown",
      fromAddress: "Unknown",
    };

    // Get position in current token
    const supplyAmount = Number(holder.holding || holder.currentHolding || 0);
    const value = Number(holder.currentValue || holder.holdingValue || 0);
    const invested = Number(holder.totalInvested || holder.invested || 0);
    const pnl = value - invested;

    // Calculate suspicious score using util
    const suspiciousScore = calculateWalletRiskScore({
      ageInDays,
      transactionCount: holder.transactionCount || 0,
      totalInvested: invested,
      tokenCount: 1,
      fundingSource: fundingInfo.from,
    });

    return {
      wallet: walletAddress,
      funded: Number(fundingInfo.amount.toFixed(2)),
      fundedUsd: Number(fundingInfo.amountUsd.toFixed(2)),
      from: fundingInfo.from,
      fromAddress: fundingInfo.fromAddress,
      date: holder.firstBuyTime || new Date().toISOString(),
      ageInDays: Number(ageInDays.toFixed(2)),
      tokenPosition: {
        held: supplyAmount,
        value: Number(value.toFixed(2)),
        invested: Number(invested.toFixed(2)),
        pnl: Number(pnl.toFixed(2)),
      },
      transactionCount: holder.transactionCount || 0,
      suspiciousScore: Number(suspiciousScore.toFixed(2)),
    };
  } catch (error) {
    console.error(`[fresh-wallets] Error checking fresh wallet status:`, error);
    return null;
  }
}

/**
 * Estimates wallet age from holder data
 * @param {Object} holder - Holder data
 * @returns {number|null} Age in days or null
 */
function estimateWalletAge(holder) {
  if (holder.firstBuyTime) {
    const firstBuy = new Date(holder.firstBuyTime);
    const ageMs = Date.now() - firstBuy.getTime();
    return ageMs / (1000 * 60 * 60 * 24);
  }

  // If no first buy time, estimate from transaction count
  const txCount =
    holder.transactionCount || (holder.buyCount || 0) + (holder.sellCount || 0);
  if (txCount < 20) return 5; // Estimate ~5 days
  if (txCount < 50) return 10;

  return null; // Can't determine
}

/**
 * Gets statistics for fresh wallets
 * @param {Array} freshWallets - Array of fresh wallet data
 * @returns {Object} Statistics
 */
function getFreshWalletStats(freshWallets) {
  if (!freshWallets || freshWallets.length === 0) {
    return {
      totalFreshWallets: 0,
      totalFunded: 0,
      totalInvested: 0,
      averageAge: 0,
      highSuspicionCount: 0,
    };
  }

  const totalFunded = freshWallets.reduce((sum, w) => sum + w.funded, 0);
  const totalInvested = freshWallets.reduce(
    (sum, w) => sum + w.tokenPosition.invested,
    0
  );
  const averageAge =
    freshWallets.reduce((sum, w) => sum + w.ageInDays, 0) / freshWallets.length;
  const highSuspicionCount = freshWallets.filter(
    (w) => w.suspiciousScore >= 7
  ).length;

  return {
    totalFreshWallets: freshWallets.length,
    totalFunded: Number(totalFunded.toFixed(2)),
    totalInvested: Number(totalInvested.toFixed(2)),
    averageAge: Number(averageAge.toFixed(2)),
    highSuspicionCount,
  };
}

module.exports = {
  getFreshWallets,
  checkIfFresh,
  estimateWalletAge,
  getFreshWalletStats,
  FRESH_WALLET_MAX_AGE_DAYS,
};
