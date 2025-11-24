/**
 * Tracked Wallets Module
 *
 * Standardized output pattern: { wallets, analytics, analyzed_at }
 * Given a token address and user-provided list of tracked wallets (watchlist),
 * returns enriched position/PnL data for those that hold the token.
 *
 * TrackedWalletRecord shape:
 * {
 *   wallet: string,
 *   supply: number,            // % of token supply held
 *   supplyAmount: number,      // raw token units held
 *   avgEntry: number,          // USD cost basis per token
 *   value: number,             // current USD value
 *   invested: number,          // total USD invested
 *   realized: number,          // realized PnL USD
 *   unrealized: number,        // unrealized PnL USD
 *   pnl: number,               // total PnL
 *   roi: number,               // percent ROI
 *   profitability: string,     // qualitative profitability classification
 *   label?: string|null,
 *   tracked_at?: string|Date,
 *   buyCount?: number,
 *   sellCount?: number,
 *   totalTransactions?: number,
 *   firstBuyTime?: string|Date|null,
 *   lastActivity?: string|Date|null
 * }
 */

const CONFIG = require("../config");
const { calculateProfitability } = require("../utils/wallet-analyzer");
const { fetchWalletTokenPnl, fetchTokenHoldersPaginated } = require("../utils/solanatracker-api");

/** @typedef {Object} TrackedWalletDescriptor
 * @property {string} address
 * @property {string} [label]
 * @property {string|Date} [tracked_at]
 */
/** @typedef {Object} TrackedWalletRecord */
/** @typedef {Object} TrackedWalletsAnalytics
 * @property {number} totalTracked
 * @property {number} totalSupplyPct
 * @property {number} totalSupplyAmount
 * @property {number} totalValue
 * @property {number} totalInvested
 * @property {number} totalPnl
 * @property {number} averageROI
 * @property {number} profitableCount
 */
/** @typedef {Object} TrackedWalletsResult
 * @property {TrackedWalletRecord[]} wallets
 * @property {TrackedWalletsAnalytics} analytics
 * @property {Date} analyzed_at
 */


function createEmptyTrackedWalletData() {
  return {
    wallets: [],
    analytics: {
      totalTracked: 0,
      totalSupplyPct: 0,
      totalSupplyAmount: 0,
      totalValue: 0,
      totalInvested: 0,
      totalPnl: 0,
      averageROI: 0,
      profitableCount: 0,
    },
    analyzed_at: new Date(),
  };
}

function getTrackedWalletStats(wallets) {
  if (!wallets || wallets.length === 0) {
    return {
      totalTracked: 0,
      totalSupplyPct: 0,
      totalSupplyAmount: 0,
      totalValue: 0,
      totalInvested: 0,
      totalPnl: 0,
      averageROI: 0,
      profitableCount: 0,
    };
  }
  let supplyPctSum = 0, supplyAmountSum = 0, valueSum = 0, investedSum = 0, pnlSum = 0, roiSum = 0;
  let profitableCount = 0;
  for (const w of wallets) {
    supplyPctSum += w.supply || 0;
    supplyAmountSum += w.supplyAmount || 0;
    valueSum += w.value || 0;
    investedSum += w.invested || 0;
    pnlSum += w.pnl || 0;
    roiSum += w.roi || 0;
    if (w.pnl > 0) profitableCount++;
  }
  return {
    totalTracked: wallets.length,
    totalSupplyPct: Number(supplyPctSum.toFixed(4)),
    totalSupplyAmount: Number(supplyAmountSum.toFixed(2)),
    totalValue: Number(valueSum.toFixed(2)),
    totalInvested: Number(investedSum.toFixed(2)),
    totalPnl: Number(pnlSum.toFixed(2)),
    averageROI: Number((roiSum / wallets.length).toFixed(2)),
    profitableCount,
  };
}

function buildTrackedWalletRecord(holder, descriptor, pnl) {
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
    label: descriptor.label || null,
    tracked_at: descriptor.tracked_at || new Date(),
    buyCount: pnl?.buyCount || 0,
    sellCount: pnl?.sellCount || 0,
    totalTransactions: pnl?.total_transactions || pnl?.totalTransactions || 0,
    firstBuyTime: pnl?.firstBuyTime || null,
    lastActivity: pnl?.lastTrade || pnl?.lastActivity || null,
  };
}

/**
 * Identify tracked wallets; supports pre-fetched holders via options.holders.
 * @param {string} tokenAddress
 * @param {Array<TrackedWalletDescriptor>} trackedList
 * @param {{ pageLimit?: number, maxPages?: number, concurrency?: number, holders?: Array }} [options]
 * @returns {Promise<TrackedWalletsResult>}
 */
async function getTrackedWallets(tokenAddress, trackedList = [], options = {}) {
  try {
    if (!Array.isArray(trackedList) || trackedList.length === 0) {
      console.log('[tracked-wallets] Empty trackedList provided');
      return createEmptyTrackedWalletData();
    }
    const rawPageLimit = options.pageLimit || CONFIG.LIMITS.HOLDER_PAGE_SIZE;
    const pageLimit = Math.min(rawPageLimit, CONFIG.LIMITS.HOLDER_PAGE_SIZE);
    const rawMaxPages = options.maxPages || CONFIG.LIMITS.HOLDER_MAX_PAGES;
    const maxPages = Math.min(rawMaxPages, CONFIG.LIMITS.HOLDER_MAX_PAGES);
    const rawConcurrency = options.concurrency || CONFIG.LIMITS.GLOBAL_CONCURRENCY;
    const concurrency = Math.min(rawConcurrency, CONFIG.LIMITS.GLOBAL_CONCURRENCY);
    const effectiveLimit = options.limit || CONFIG.LIMITS.TRACKED_WALLETS || 100;
    const provided = Array.isArray(options.holders) ? options.holders : null;
    let holders;
    if (provided) {
      console.log(`[tracked-wallets] Using pre-fetched holders (count=${provided.length}) for ${tokenAddress}`);
      holders = provided;
    } else {
      console.log(`[tracked-wallets] Fetching holders for ${tokenAddress}`);
      holders = await fetchTokenHoldersPaginated(tokenAddress, pageLimit, maxPages);
    }
    if (!holders.length) {
      console.log('[tracked-wallets] No holders fetched');
      return createEmptyTrackedWalletData();
    }
    const full = await classifyTrackedWallets(tokenAddress, trackedList, holders, { concurrency });
    const wallets = full.slice(0, effectiveLimit);
    return { wallets, analytics: getTrackedWalletStats(wallets), analyzed_at: new Date() };
  } catch (e) {
    console.error('[tracked-wallets] Error identifying tracked wallets:', e.message || e);
    return createEmptyTrackedWalletData();
  }
}

/**
 * Classify existing holders array for tracked wallet matches only.
 * @param {string} tokenAddress
 * @param {Array<TrackedWalletDescriptor>} trackedList
 * @param {Array} holders
 * @param {{ concurrency?: number }} [options]
 * @returns {Promise<TrackedWalletRecord[]>}
 */
async function classifyTrackedWallets(tokenAddress, trackedList, holders, options = {}) {
  const rawConcurrency = options.concurrency || CONFIG.LIMITS.GLOBAL_CONCURRENCY;
  const concurrency = Math.min(rawConcurrency, CONFIG.LIMITS.GLOBAL_CONCURRENCY);
  const holderMap = new Map();
  for (const h of holders) holderMap.set(h.wallet, h);
  const matched = trackedList.filter(t => holderMap.has(t.address));
  if (!matched.length) return [];
  const records = [];
  for (let i = 0; i < matched.length; i += concurrency) {
    const batch = matched.slice(i, i + concurrency);
    const results = await Promise.allSettled(batch.map(async (tw) => {
      const holder = holderMap.get(tw.address);
      const pnl = await fetchWalletTokenPnl(tw.address, tokenAddress);
      return buildTrackedWalletRecord(holder, tw, pnl);
    }));
    for (const r of results) if (r.status === 'fulfilled' && r.value) records.push(r.value);
  }
  records.sort((a,b) => b.value - a.value);
  console.log(`[tracked-wallets] classifyTrackedWallets: ${records.length} tracked holders out of ${holders.length}`);
  return records;
}

function createTrackedWallet({ address, label = null, tracked_at = new Date() }) {
  return { address, label, tracked_at };
}

async function checkWalletPosition(tokenAddress, walletAddress) {
  try {
    const descriptor = createTrackedWallet({ address: walletAddress });
    const res = await getTrackedWallets(tokenAddress, [descriptor]);
    return res.wallets[0] || null;
  } catch (e) {
    console.error('[tracked-wallets] Error checking wallet position:', e.message || e);
    return null;
  }
}

async function getMultipleWalletPositions(tokenAddress, walletAddresses) {
  const list = walletAddresses.map(address => createTrackedWallet({ address }));
  const res = await getTrackedWallets(tokenAddress, list);
  return res.wallets;
}

module.exports = {
  getTrackedWallets,
  classifyTrackedWallets,
  getTrackedWalletStats,
  createEmptyTrackedWalletData,
  fetchWalletTokenPnl,
  buildTrackedWalletRecord,
  createTrackedWallet,
  checkWalletPosition,
  getMultipleWalletPositions,
};
