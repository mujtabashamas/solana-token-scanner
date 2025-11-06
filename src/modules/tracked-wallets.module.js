/**
 * Tracked Wallets Module
 *
 * Checks if any tracked wallets (user's watchlist) hold the token.
 * Returns their positions and values.
 *
 * Note: This module is designed to work with a custom list of wallets.
 * Pass your tracked wallets as a parameter.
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
 *     label: 'My Wallet',        // user-defined label
 *     tracked_at: '2024-01-01T00:00:00Z'
 *   },
 *   ...
 * ]
 */

const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const { calculateProfitability } = require("../utils/wallet-analyzer");

const client = new Client(CONFIG.SOL_TRACKER_API_KEY);

/**
 * Gets tracked wallets that hold the token
 * @param {string} tokenAddress - The token address to check
 * @param {Array} trackedWallets - Array of tracked wallet objects
 * @returns {Promise<Array>} Array of tracked wallet positions
 */
async function getTrackedWallets(tokenAddress, trackedWallets = []) {
  try {
    console.log(
      `[tracked-wallets] Checking tracked wallets for token ${tokenAddress}`
    );

    if (!trackedWallets || trackedWallets.length === 0) {
      console.log(`[tracked-wallets] No tracked wallets provided`);
      return [];
    }

    // Check each wallet's position in the token
    const positions = await Promise.allSettled(
      trackedWallets.map((wallet) => getWalletPosition(tokenAddress, wallet))
    );

    // Filter out wallets with no position
    const activePositions = positions
      .filter((r) => r.status === "fulfilled" && r.value !== null)
      .map((r) => r.value)
      .filter((p) => p.supplyAmount > 0);

    // Sort by value (highest first)
    activePositions.sort((a, b) => b.value - a.value);

    console.log(
      `[tracked-wallets] Found ${activePositions.length} tracked wallets holding ${tokenAddress}`
    );

    return activePositions;
  } catch (error) {
    console.error(
      `[tracked-wallets] Error fetching tracked wallets for ${tokenAddress}:`,
      error
    );
    return [];
  }
}

/**
 * Gets a wallet's position in a token
 * @param {string} tokenAddress - Token address
 * @param {Object} wallet - Wallet data
 * @returns {Promise<Object|null>} Wallet position data or null
 */
async function getWalletPosition(tokenAddress, wallet) {
  try {
    // Get trader data for this wallet
    const position = await client.getTokenPnL({
      wallet: wallet.address,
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
      wallet: wallet.address,
      supply: Number(supply.toFixed(2)),
      supplyAmount,
      value: Number(value.toFixed(2)),
      avgEntry: Number(avgEntry.toFixed(6)),
      invested: Number(invested.toFixed(2)),
      ...profitability,
      label: wallet.label || wallet.name || null,
      tracked_at: wallet.tracked_at || wallet.createdAt || new Date(),
      buyCount: position.buyCount || 0,
      sellCount: position.sellCount || 0,
      firstBuyTime: position.firstBuyTime || null,
      lastActivity: position.lastActivity || position.lastTrade || null,
    };
  } catch (error) {
    console.error(
      `[tracked-wallets] Error fetching position for wallet ${wallet.address}:`,
      error
    );
    return null;
  }
}

/**
 * Gets statistics for tracked wallets
 * @param {Array} positions - Array of wallet positions
 * @returns {Object} Statistics
 */
function getTrackedWalletStats(positions) {
  if (!positions || positions.length === 0) {
    return {
      totalWallets: 0,
      totalSupply: 0,
      totalValue: 0,
      totalInvested: 0,
      totalPnl: 0,
      averageRoi: 0,
      profitableCount: 0,
    };
  }

  const totalSupply = positions.reduce((sum, p) => sum + p.supply, 0);
  const totalValue = positions.reduce((sum, p) => sum + p.value, 0);
  const totalInvested = positions.reduce((sum, p) => sum + p.invested, 0);
  const totalPnl = positions.reduce((sum, p) => sum + p.pnl, 0);
  const averageRoi =
    positions.reduce((sum, p) => sum + p.roi, 0) / positions.length;
  const profitableCount = positions.filter((p) => p.pnl > 0).length;

  return {
    totalWallets: positions.length,
    totalSupply: Number(totalSupply.toFixed(2)),
    totalValue: Number(totalValue.toFixed(2)),
    totalInvested: Number(totalInvested.toFixed(2)),
    totalPnl: Number(totalPnl.toFixed(2)),
    averageRoi: Number(averageRoi.toFixed(2)),
    profitableCount,
  };
}

/**
 * Creates a tracked wallet object
 * @param {Object} params - Wallet parameters
 * @returns {Object} Tracked wallet object
 */
function createTrackedWallet({
  address,
  label = null,
  tracked_at = new Date(),
}) {
  return {
    address,
    label,
    tracked_at,
  };
}

/**
 * Checks if a specific wallet holds the token
 * @param {string} tokenAddress - Token address
 * @param {string} walletAddress - Wallet address to check
 * @returns {Promise<Object|null>} Position data or null
 */
async function checkWalletPosition(tokenAddress, walletAddress) {
  try {
    const wallet = createTrackedWallet({ address: walletAddress });
    return await getWalletPosition(tokenAddress, wallet);
  } catch (error) {
    console.error(`[tracked-wallets] Error checking wallet position:`, error);
    return null;
  }
}

/**
 * Gets positions for multiple wallet addresses
 * @param {string} tokenAddress - Token address
 * @param {Array<string>} walletAddresses - Array of wallet addresses
 * @returns {Promise<Array>} Array of positions
 */
async function getMultipleWalletPositions(tokenAddress, walletAddresses) {
  const trackedWallets = walletAddresses.map((address) =>
    createTrackedWallet({ address })
  );
  return await getTrackedWallets(tokenAddress, trackedWallets);
}

module.exports = {
  getTrackedWallets,
  getWalletPosition,
  getTrackedWalletStats,
  createTrackedWallet,
  checkWalletPosition,
  getMultipleWalletPositions,
};
