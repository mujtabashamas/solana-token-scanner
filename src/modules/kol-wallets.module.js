/**
 * KOL Wallets Module
 *
 * Identifies Key Opinion Leader (KOL) wallets holding the token.
 * Standardized output pattern: { wallets, analytics, analyzed_at }.
 *
 * Input: tokenAddress (string), kolList (Array of objects with at least an `address` field)
 *
 * KOL Wallet Record Shape (KolWalletRecord):
 * {
 *   wallet: string,
 *   supply: number,            // % of token supply held
 *   supplyAmount: number,      // raw token units held
 *   avgEntry: number,          // USD cost basis per token
 *   value: number,             // current USD value of position
 *   invested: number,          // total USD invested
 *   realized: number,          // realized PnL USD
 *   unrealized: number,        // unrealized PnL USD
 *   pnl: number,               // total PnL (realized + unrealized)
 *   roi: number,               // percent ROI
 *   profitability: string,     // qualitative profitability classification
 *   kolInfo: {
 *     name?: string,
 *     twitter?: string,
 *     winRate?: number,
 *     totalTrades?: number,
 *     reputation?: 'high'|'medium'|'low',
 *     avgProfit?: number,
 *     totalProfit?: number,
 *     followers?: number,
 *     verified?: boolean
 *   },
 *   buyCount?: number,
 *   sellCount?: number,
 *   totalTransactions?: number,
 *   firstBuyTime?: string|Date|null,
 *   lastActivity?: string|Date|null
 * }
 */

const CONFIG = require("../config");
const { calculateProfitability } = require("../utils/wallet-analyzer");
const { fetchAllTokenHoldersPaginated } = require("./fresh-wallets.module");

/**
 * @typedef {Object} KolWalletRecord
 * @property {string} wallet
 * @property {number} supply
 * @property {number} supplyAmount
 * @property {number} avgEntry
 * @property {number} value
 * @property {number} invested
 * @property {number} realized
 * @property {number} unrealized
 * @property {number} pnl
 * @property {number} roi
 * @property {string} profitability
 * @property {{ name?: string, twitter?: string, winRate?: number, totalTrades?: number, reputation?: string, avgProfit?: number, totalProfit?: number, followers?: number, verified?: boolean }} kolInfo
 * @property {number} [buyCount]
 * @property {number} [sellCount]
 * @property {number} [totalTransactions]
 * @property {string|Date|null} [firstBuyTime]
 * @property {string|Date|null} [lastActivity]
 */
/**
 * @typedef {Object} KolWalletsAnalytics
 * @property {number} totalKOLs
 * @property {number} totalSupplyPct
 * @property {number} totalSupplyAmount
 * @property {number} totalValue
 * @property {number} totalInvested
 * @property {number} totalPnl
 * @property {number} averageROI
 * @property {number} highRepCount
 * @property {number} verifiedCount
 * @property {number} averageWinRate
 */
/**
 * @typedef {Object} KolWalletsResult
 * @property {KolWalletRecord[]} wallets
 * @property {KolWalletsAnalytics} analytics
 * @property {Date} analyzed_at
 */

/**
 * Fetch token-specific PnL for a wallet (same endpoint pattern as whale wallets).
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
 * Create empty result object.
 * @returns {KolWalletsResult}
 */
function createEmptyKOLWalletData() {
  return {
    wallets: [],
    analytics: {
      totalKOLs: 0,
      totalSupplyPct: 0,
      totalSupplyAmount: 0,
      totalValue: 0,
      totalInvested: 0,
      totalPnl: 0,
      averageROI: 0,
      highRepCount: 0,
      verifiedCount: 0,
      averageWinRate: 0,
    },
    analyzed_at: new Date(),
  };
}

/**
 * Aggregate analytics for KOL wallets.
 * @param {KolWalletRecord[]} wallets
 * @returns {KolWalletsAnalytics}
 */
function getKOLWalletStats(wallets) {
  if (!wallets || wallets.length === 0) {
    return {
      totalKOLs: 0,
      totalSupplyPct: 0,
      totalSupplyAmount: 0,
      totalValue: 0,
      totalInvested: 0,
      totalPnl: 0,
      averageROI: 0,
      highRepCount: 0,
      verifiedCount: 0,
      averageWinRate: 0,
    };
  }
  let supplyPctSum = 0, supplyAmountSum = 0, valueSum = 0, investedSum = 0, pnlSum = 0, roiSum = 0, winRateSum = 0;
  let highRepCount = 0, verifiedCount = 0;
  for (const w of wallets) {
    supplyPctSum += w.supply || 0;
    supplyAmountSum += w.supplyAmount || 0;
    valueSum += w.value || 0;
    investedSum += w.invested || 0;
    pnlSum += w.pnl || 0;
    roiSum += w.roi || 0;
    winRateSum += w.kolInfo?.winRate || 0;
    if (w.kolInfo?.reputation === 'high') highRepCount++;
    if (w.kolInfo?.verified) verifiedCount++;
  }
  return {
    totalKOLs: wallets.length,
    totalSupplyPct: Number(supplyPctSum.toFixed(4)),
    totalSupplyAmount: Number(supplyAmountSum.toFixed(2)),
    totalValue: Number(valueSum.toFixed(2)),
    totalInvested: Number(investedSum.toFixed(2)),
    totalPnl: Number(pnlSum.toFixed(2)),
    averageROI: Number((roiSum / wallets.length).toFixed(2)),
    highRepCount,
    verifiedCount,
    averageWinRate: Number((winRateSum / wallets.length).toFixed(2)),
  };
}

/**
 * Build KolWalletRecord from holder + kol descriptor + pnl data.
 * @param {Object} holder
 * @param {Object} kol
 * @param {Object|null} pnl
 * @returns {KolWalletRecord|null}
 */
function buildKOLRecord(holder, kol, pnl) {
  const walletAddress = holder.wallet;
  const supplyAmount = Number(holder.amount ?? 0);
  if (!walletAddress || supplyAmount <= 0) return null;
  const supplyPct = Number(((holder.percentage ?? 0)).toFixed(4));
  const value = Number((holder.value?.usd ?? 0).toFixed(2));
  const invested = Number((pnl?.total_invested ?? 0).toFixed(2));
  const realized = Number((pnl?.realized ?? 0).toFixed(2));
  const unrealized = Number((pnl?.unrealized ?? (value - invested)).toFixed(2));
  const pnlTotal = realized + unrealized;
  const avgEntry = invested > 0 && supplyAmount > 0 ? invested / supplyAmount : 0;
  const roi = invested > 0 ? (pnlTotal / invested) * 100 : 0;
  const profitability = calculateProfitability({ totalInvested: invested, currentValue: value, realized });
  const reputation = kol.reputation || deriveReputation(kol.winRate, kol.reputationScore);
  return {
    wallet: walletAddress,
    supply: supplyPct,
    supplyAmount: supplyAmount,
    avgEntry: Number(avgEntry.toFixed(8)),
    value,
    invested,
    realized,
    unrealized,
    pnl: Number(pnlTotal.toFixed(2)),
    roi: Number(roi.toFixed(2)),
    profitability: profitability.profitability,
    kolInfo: {
      name: kol.name || null,
      twitter: kol.twitter || null,
      winRate: kol.winRate || 0,
      totalTrades: kol.totalTrades || 0,
      reputation,
      avgProfit: kol.avgProfit || 0,
      totalProfit: kol.totalProfit || 0,
      followers: kol.followers || 0,
      verified: kol.verified || false,
    },
    buyCount: pnl?.buyCount || 0,
    sellCount: pnl?.sellCount || 0,
    totalTransactions: pnl?.total_transactions || pnl?.totalTransactions || 0,
    firstBuyTime: pnl?.firstBuyTime || null,
    lastActivity: pnl?.lastTrade || pnl?.lastActivity || null,
  };
}

/**
 * Derive reputation tier.
 * @param {number} winRate
 * @param {number} reputationScore
 * @returns {string}
 */
function deriveReputation(winRate = 0, reputationScore = 0) {
  const score = reputationScore || winRate; // fallback heuristic
  if (score >= 80) return 'high';
  if (score >= 50) return 'medium';
  return 'low';
}

/**
 * Identify KOL wallets holding a token and enrich with PnL metrics.
 * @param {string} tokenAddress
 * @param {Array<Object>} kolList Array of KOL descriptors (must include `address`)
 * @param {{ pageLimit?: number, maxPages?: number, concurrency?: number }} [options]
 * @returns {Promise<KolWalletsResult>}
 */
async function getKOLWallets(tokenAddress, kolList = [], options = {}) {
  try {
    if (!Array.isArray(kolList) || kolList.length === 0) {
      console.log('[kol-wallets] Empty kolList provided');
      return createEmptyKOLWalletData();
    }
    console.log(`[kol-wallets] Scanning KOL wallets for token ${tokenAddress}`);
    const pageLimit = options.pageLimit || 5000;
    const maxPages = options.maxPages || 2000000; // effectively "no limit" with huge safety cap
    const concurrency = options.concurrency || 10;
    const holders = await fetchAllTokenHoldersPaginated(tokenAddress, pageLimit, maxPages);
    if (!holders.length) {
      console.log('[kol-wallets] No holders fetched');
      return createEmptyKOLWalletData();
    }

    // Fast lookup map of holders
    const holderMap = new Map();
    for (const h of holders) holderMap.set(h.wallet, h);

    // Filter KOLs that actually hold the token
    const matched = kolList.filter(k => holderMap.has(k.address));
    if (!matched.length) {
      console.log('[kol-wallets] No KOL wallets hold this token');
      return createEmptyKOLWalletData();
    }

    const records = [];
    for (let i = 0; i < matched.length; i += concurrency) {
      const batch = matched.slice(i, i + concurrency);
      const results = await Promise.allSettled(batch.map(async (kol) => {
        const holder = holderMap.get(kol.address);
        const pnl = await fetchWalletTokenPnl(kol.address, tokenAddress);
        return buildKOLRecord(holder, kol, pnl);
      }));
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) records.push(r.value);
      }
    }
    // Sort by portfolio value (value field descending)
    records.sort((a,b) => b.value - a.value);
    console.log(`[kol-wallets] Found ${records.length} KOL holders (scanned ${holders.length} holders)`);
    return { wallets: records, analytics: getKOLWalletStats(records), analyzed_at: new Date() };
  } catch (e) {
    console.error('[kol-wallets] Error identifying KOL wallets:', e.message || e);
    return createEmptyKOLWalletData();
  }
}

module.exports = {
  getKOLWallets,
  getKOLWalletStats,
  createEmptyKOLWalletData,
  fetchWalletTokenPnl,
  buildKOLRecord,
  deriveReputation,
};
