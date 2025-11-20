/**
 * Whale Wallets Module
 *
 * Identifies large portfolio holders ("whales") with significant market influence.
 * Standardized output pattern matches other modules: { wallets, analytics, analyzed_at }.
 *
 * Whale Tiers (by total portfolio USD value):
 *   - mega:  >= $1,000,000
 *   - large: >= $500,000
 *   - medium: >= $50,000 (configurable via WALLET_CLASSIFICATION.WHALE_THRESHOLD_USD)
 *
 * Current Wallet Record Shape (WhaleWalletRecord):
 * {
 *   wallet: string,
 *   supply: number,             // % of token supply held
 *   supplyAmount: number,       // raw token amount held (units)
 *   avgEntry: number,           // USD cost basis per token
 *   value: number,              // current USD value
 *   invested: number,           // total USD invested
 *   realized: number,           // realized PnL USD
 *   unrealized: number,         // unrealized PnL USD
 *   pnl: number,                // total PnL (realized + unrealized)
 *   roi: number,                // percent ROI
 *   whaleInfo: {
 *     portfolioValue: number,
 *     tokenCount: number,
 *     avgPositionSize: number,
 *     tier: 'mega'|'large'|'medium',
 *     lastUpdated: Date
 *   },
 *   profitability: string       // qualitative profitability classification
 * }
 */

const CONFIG = require("../config");
const { detectWhaleWallet, calculateProfitability } = require("../utils/wallet-analyzer");
const { fetchAllTokenHoldersPaginated } = require("./fresh-wallets.module");

// Whale tier thresholds (in USD)
const WHALE_TIERS = {
  MEGA: 1000000, // $1M+
  LARGE: 500000, // $500K+
  MEDIUM: CONFIG.WALLET_CLASSIFICATION.WHALE_THRESHOLD_USD || 50000, // $50K+
};

/**
 * Whale wallet record typedef
 * @typedef {Object} WhaleWalletRecord
 * @property {string} wallet
 * @property {number} supply        Percentage of token supply held
 * @property {number} supplyAmount   Raw token amount held (units)
 * @property {number} avgEntry
 * @property {number} value
 * @property {number} invested
 * @property {number} realized
 * @property {number} unrealized
 * @property {number} pnl
 * @property {number} roi
 * @property {{ portfolioValue: number, tokenCount: number, avgPositionSize: number, tier: string, lastUpdated: Date }} whaleInfo
 * @property {number} buyCount
 * @property {number} sellCount
 * @property {number} totalTransactions
 * @property {string|Date|null} firstBuyTime
 * @property {string|Date|null} lastActivity
 */

/**
 * Whale wallets analytics typedef
 * @typedef {Object} WhaleWalletsAnalytics
 * @property {number} totalWhales
 * @property {number} megaWhales
 * @property {number} largeWhales
 * @property {number} mediumWhales
 * @property {number} totalSupplyPct
 * @property {number} totalSupplyAmount
 * @property {number} totalValue
 * @property {number} totalInvested
 * @property {number} totalPortfolioValue
 * @property {number} averageROI
 */

/**
 * Whale wallets result typedef
 * @typedef {Object} WhaleWalletsResult
 * @property {WhaleWalletRecord[]} wallets
 * @property {WhaleWalletsAnalytics} analytics
 * @property {Date} analyzed_at
 */

/**
 * Fetch basic wallet portfolio info.
 * @param {string} wallet
 * @returns {Promise<Object|null>}
 */
async function fetchWalletBasic(wallet) {
  if (!CONFIG.SOL_TRACKER_API_KEY) return null;
  const url = `https://data.solanatracker.io/wallet/${wallet}/basic`;
  try {
    const res = await fetch(url, { headers: { 'x-api-key': CONFIG.SOL_TRACKER_API_KEY } });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) { return null; }
}

/**
 * Fetch token-specific PnL for a wallet.
 * @param {string} wallet
 * @param {string} token
 * @returns {Promise<Object|null>}
 */
async function fetchWalletTokenPnl(wallet, token) {
  if (!CONFIG.SOL_TRACKER_API_KEY) return null;
  const url = `https://data.solanatracker.io/pnl/${wallet}/${token}`;
  try {
    const res = await fetch(url, { headers: { 'x-api-key': CONFIG.SOL_TRACKER_API_KEY } });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) { return null; }
}

/**
 * Create empty whale wallet data result.
 * @returns {WhaleWalletsResult}
 */
function createEmptyWhaleWalletData() {
  return {
    wallets: [],
    analytics: {
      totalWhales: 0,
      megaWhales: 0,
      largeWhales: 0,
      mediumWhales: 0,
      totalSupplyPct: 0,
      totalSupplyAmount: 0,
      totalValue: 0,
      totalInvested: 0,
      totalPortfolioValue: 0,
      averageROI: 0,
    },
    analyzed_at: new Date(),
  };
}

/**
 * Aggregate analytics for whale wallets.
 * @param {WhaleWalletRecord[]} whales
 * @returns {WhaleWalletsAnalytics}
 */
function getWhaleWalletStats(whales) {
  if (!whales || whales.length === 0) {
    return {
      totalWhales: 0,
      megaWhales: 0,
      largeWhales: 0,
      mediumWhales: 0,
      totalSupplyPct: 0,
      totalSupplyAmount: 0,
      totalValue: 0,
      totalInvested: 0,
      totalPortfolioValue: 0,
      averageROI: 0,
    };
  }
  let mega = 0, large = 0, medium = 0;
  let supplyPctSum = 0, supplyAmountSum = 0, valueSum = 0, investedSum = 0, portfolioSum = 0, roiSum = 0;
  for (const w of whales) {
    supplyPctSum += w.supply || 0;
    supplyAmountSum += w.supplyAmount || 0; // raw token units
    valueSum += w.value || 0;
    investedSum += w.invested || 0;
    portfolioSum += w.whaleInfo?.portfolioValue || 0;
    roiSum += w.roi || 0;
    const tier = w.whaleInfo?.tier;
    if (tier === 'mega') mega++; else if (tier === 'large') large++; else if (tier === 'medium') medium++;
  }
  return {
    totalWhales: whales.length,
    megaWhales: mega,
    largeWhales: large,
    mediumWhales: medium,
    totalSupplyPct: Number(supplyPctSum.toFixed(4)),
    totalSupplyAmount: Number(supplyAmountSum.toFixed(2)),
    totalValue: Number(valueSum.toFixed(2)),
    totalInvested: Number(investedSum.toFixed(2)),
    totalPortfolioValue: Number(portfolioSum.toFixed(2)),
    averageROI: Number((roiSum / whales.length).toFixed(2)),
  };
}

/**
 * Determine if holder qualifies as whale and build record.
 * @param {string} tokenAddress
 * @param {Object} holder
 * @param {number} minPortfolioValue
 * @returns {Promise<WhaleWalletRecord|null>}
 */
async function checkIfWhale(tokenAddress, holder, minPortfolioValue) {
  try {
    const walletAddress = holder.wallet;
    if (!walletAddress) return null;
    const [basic, pnl] = await Promise.all([
      fetchWalletBasic(walletAddress),
      fetchWalletTokenPnl(walletAddress, tokenAddress),
    ]);

    const portfolioValue = Number(basic?.total || 0);
    const tokenCount = basic?.tokens.length || 0;

    const whaleDetection = detectWhaleWallet({
      portfolioValue,
      tokenCount,
    }, minPortfolioValue);
    if (!whaleDetection.isWhale) return null;

    // Position metrics from holder + pnl
    const supplyAmount = Number(holder.amount ?? 0); // raw token units
    const invested = Number(pnl?.total_invested ?? 0);
    const value = Number(holder.value.usd ?? 0);
    const realized = Number(pnl?.realized ?? 0);
    const unrealized = Number(pnl?.unrealized ?? 0);
    const pnlTotal = realized + unrealized;
    const avgEntry = invested > 0 && supplyAmount > 0 ? invested / supplyAmount : 0;
    const roi = invested > 0 ? (pnlTotal / invested) * 100 : 0;

    const profitability = calculateProfitability({
      totalInvested: invested,
      currentValue: value,
      realized,
    });

    const supplyVal = Number((holder.percentage ?? 0).toFixed(4));
    return {
      wallet: walletAddress,
      supply: supplyVal,
      supplyAmount: supplyAmount,
      avgEntry: Number(avgEntry.toFixed(8)),
      value: Number(value.toFixed(2)),
      invested: Number(invested.toFixed(2)),
      realized: Number(realized.toFixed(2)),
      unrealized: Number(unrealized.toFixed(2)),
      pnl: Number(pnlTotal.toFixed(2)),
      roi: Number(roi.toFixed(2)),
      whaleInfo: {
        portfolioValue: Number(whaleDetection.portfolioValue.toFixed(2)),
        tokenCount: whaleDetection.tokenCount,
        avgPositionSize: Number(whaleDetection.avgPositionSize.toFixed(2)),
        tier: whaleDetection.tier,
        lastUpdated: new Date(),
      },
      profitability: profitability.profitability,
    };
  } catch (e) {
    console.error('[whale-wallets] Error checking whale status:', e.message || e);
    return null;
  }
}

/**
 * Get whale wallets (standardized result)
 * @param {string} tokenAddress
 * @param {number} [minPortfolioValue=WHALE_TIERS.MEDIUM]
 * @param {{ pageLimit?: number, maxPages?: number, concurrency?: number }} [options]
 * @returns {Promise<WhaleWalletsResult>}
 */
async function getWhaleWallets(tokenAddress, minPortfolioValue = WHALE_TIERS.MEDIUM, options = {}) {
  try {
    console.log(`[whale-wallets] Identifying whale wallets for token ${tokenAddress}`);
    const pageLimit = options.pageLimit || 5000;
    const maxPages = options.maxPages || 50;
    const concurrency = options.concurrency || 10;
    const holders = await fetchAllTokenHoldersPaginated(tokenAddress, pageLimit, maxPages);
    console.log(holders[0])
    if (!holders.length) {
      console.log(`[whale-wallets] No holder data available for ${tokenAddress}`);
      return createEmptyWhaleWalletData();
    }

    const whales = [];
    for (let i = 0; i < holders.length; i += concurrency) {
      const batch = holders.slice(i, i + concurrency);
      const results = await Promise.allSettled(batch.map(h => checkIfWhale(tokenAddress, h, minPortfolioValue)));
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) whales.push(r.value);
      }
    }
    whales.sort((a,b) => (b.whaleInfo.portfolioValue - a.whaleInfo.portfolioValue));
    console.log(`[whale-wallets] Found ${whales.length} whale wallets (scanned ${holders.length} holders)`);
    return { wallets: whales, analytics: getWhaleWalletStats(whales), analyzed_at: new Date() };
  } catch (error) {
    console.error(`[whale-wallets] Error identifying whale wallets for ${tokenAddress}:`, error);
    return createEmptyWhaleWalletData();
  }
}

module.exports = {
  getWhaleWallets,
  checkIfWhale,
  getWhaleWalletStats,
  createEmptyWhaleWalletData,
  fetchWalletBasic,
  fetchWalletTokenPnl,
  WHALE_TIERS,
};
