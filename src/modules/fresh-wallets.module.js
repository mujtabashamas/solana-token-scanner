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

const CONFIG = require("../config");
const { calculateWalletRiskScore } = require("../utils/wallet-analyzer");
const { getFreshWalletFundingData } = require("../utils/helius-helpers");

// WSOL mint used for SOL historical pricing queries
const WSOL_MINT = 'So11111111111111111111111111111111111111112';

async function fetchSolPriceAtTimestamp(timestampUnix) {
  try {
    if (!CONFIG.SOL_TRACKER_API_KEY) return null;
    const url = `https://data.solanatracker.io/price/history/timestamp?token=${WSOL_MINT}&timestamp=${timestampUnix}`;
    const res = await fetch(url, { headers: { 'x-api-key': CONFIG.SOL_TRACKER_API_KEY } });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data.price !== 'number') return null;
    return data.price; // price in USD per SOL at given timestamp
  } catch (_) { return null; }
}

// Fetch wallet/token specific PnL data
async function fetchWalletTokenPnl(wallet, token) {
  if (!CONFIG.SOL_TRACKER_API_KEY) return null;
  const base = `https://data.solanatracker.io/pnl/${wallet}/${token}`;
  try {
    const res = await fetch(base, { headers: { 'x-api-key': CONFIG.SOL_TRACKER_API_KEY } });
    if (!res.ok) return null;
    const data = await res.json();
    return data || null;
  } catch (_) { return null; }
}

/**
 * Fresh Wallets types
 *
 * @typedef {Object} FreshWalletRecord
 * @property {string} wallet
 * @property {number} funded
 * @property {number} fundedUsd
 * @property {string} from
 * @property {string} fromAddress
 * @property {string|Date} date
 * @property {number} ageInDays
 * @property {{ held: number, holding: number, value: number, invested: number, realized: number, unrealized: number, pnl: number }} tokenPosition
 * @property {number} transactionCount
 * @property {number} suspiciousScore
 */
/**
 * @typedef {Object} FreshWalletsAnalytics
 * @property {number} totalFreshWallets
 * @property {number} totalFunded
 * @property {number} totalInvested
 * @property {number} averageAge
 * @property {number} highSuspicionCount
 */
/**
 * @typedef {Object} FreshWalletsResult
 * @property {FreshWalletRecord[]} wallets
 * @property {FreshWalletsAnalytics} analytics
 * @property {Date} analyzed_at
 */

const FRESH_WALLET_MAX_AGE_DAYS =
  CONFIG.WALLET_CLASSIFICATION.FRESH_WALLET_AGE_DAYS || 7;

/**
 * Gets fresh wallets that hold the token
 * @param {string} tokenAddress - The token address to check
 * @param {number} maxAgeDays - Maximum age in days to be considered fresh
 * @returns {Promise<Array>} Array of fresh wallet data
 */
/**
 * Identify fresh wallets holding a token and return analytics.
 * @param {string} tokenAddress
 * @param {number} [maxAgeDays=FRESH_WALLET_MAX_AGE_DAYS]
 * @param {{ pageLimit?: number, maxPages?: number, concurrency?: number }} [options]
 * @returns {Promise<FreshWalletsResult>}
 */
async function getFreshWallets(tokenAddress, maxAgeDays = FRESH_WALLET_MAX_AGE_DAYS, options = {}) {
  try {
    console.log(
      `[fresh-wallets] Identifying fresh wallets for token ${tokenAddress}`
    );
    const paginationLimit = options.pageLimit || 5000; // items per page
    const maxPages = options.maxPages || 2000000; // safety cap
    const holderFetchConcurrency = options.concurrency || 10; // wallet enrichment concurrency

    const allHolders = await fetchAllTokenHoldersPaginated(tokenAddress, paginationLimit, maxPages);

    if (!allHolders.length) {
      console.log(`[fresh-wallets] No holder data available for ${tokenAddress}`);
      return createEmptyFreshWalletData();
    }

    // Enrich & classify fresh wallets in batches to avoid RPC overload
    const freshWallets = [];
    for (let i = 0; i < allHolders.length; i += holderFetchConcurrency) {
      const batch = allHolders.slice(i, i + holderFetchConcurrency);
      const results = await Promise.allSettled(
        batch.map((h) => checkIfFresh(tokenAddress, h, maxAgeDays))
      );
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) freshWallets.push(r.value);
      }
    }

    freshWallets.sort((a, b) => new Date(b.date) - new Date(a.date));
    console.log(`[fresh-wallets] Found ${freshWallets.length} fresh wallets (scanned ${allHolders.length} holders)`);

    return {
      wallets: freshWallets,
      analytics: getFreshWalletStats(freshWallets),
      analyzed_at: new Date(),
    };
  } catch (error) {
    console.error(
      `[fresh-wallets] Error identifying fresh wallets for ${tokenAddress}:`,
      error
    );
    return createEmptyFreshWalletData();
  }
}

/**
 * Checks if a holder is a fresh wallet
 * @param {string} tokenAddress - Token address
 * @param {Object} holder - Holder data
 * @param {number} maxAgeDays - Maximum age in days
 * @returns {Promise<FreshWalletRecord|null>} Fresh wallet data or null
 */
async function checkIfFresh(tokenAddress, holder, maxAgeDays) {
  try {
    const walletAddress = holder.wallet || holder.address;

    // Use unified fresh scan (Helius filtered first, fallback to legacy signature scan)
    const rpc = await getFreshWalletFundingData(walletAddress, maxAgeDays);

    if (!rpc) return null;

    const ageInDays = rpc.ageInDays;
    if (ageInDays === null || ageInDays > maxAgeDays) return null;

    // Fetch token-specific PnL for more accurate position metrics
    const pnlData = await fetchWalletTokenPnl(walletAddress, tokenAddress);
    const invested = pnlData ? Number(pnlData.total_invested || 0) : 0;
    const value = holder.value.usd;
    const realized = pnlData ? Number(pnlData.realized || 0) : 0;
    const unrealized = pnlData ? Number(pnlData.unrealized || (value - invested)) : (value - invested);
    const pnl = realized + unrealized;

    // TODO: fetch common CEXs and map
    const fundingSource = 'Unknown';

    // Calculate suspicious score using util
    const txCount = pnlData ? Number(pnlData.total_transactions || 0) : 0;
    const suspiciousScore = calculateWalletRiskScore({
      ageInDays,
      transactionCount: txCount,
      totalInvested: invested,
      tokenCount: 1,
      fundingSource,
    });

    // Historical SOL price at funding time
    const fundingTs = Math.floor(new Date(rpc.date).getTime() / 1000);
    const solPrice = rpc.funded > 0 ? await fetchSolPriceAtTimestamp(fundingTs) : null;
    const fundedUsd = solPrice ? Number((rpc.funded * solPrice).toFixed(2)) : 0;

    return {
      wallet: walletAddress,
      funded: rpc.funded,
      fundedUsd,
      from: fundingSource,
      fromAddress: rpc.fromAddress,
      date: rpc.date,
      ageInDays: Number(rpc.ageInDays.toFixed(2)),
      tokenPosition: {
        held: Number(((pnlData?.held ?? holder.amount ?? 0)).toFixed(2)),
        holding: Number(((holder.amount ?? holder.holding ?? holder.currentHolding ?? 0)).toFixed(2)),
        value: Number(value.toFixed(2)),
        invested: Number((pnlData?.total_invested ?? 0).toFixed(2)),
        realized: Number(realized.toFixed(2)),
        unrealized: Number(unrealized.toFixed(2)),
        pnl: Number(pnl.toFixed(2)),
      },
      transactionCount: txCount,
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
/**
 * Aggregate analytics for fresh wallets.
 * @param {FreshWalletRecord[]} freshWallets
 * @returns {FreshWalletsAnalytics}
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

function createEmptyFreshWalletData() {
  return {
    wallets: [],
    analytics: {
      totalFreshWallets: 0,
      totalFunded: 0,
      totalInvested: 0,
      averageAge: 0,
      highSuspicionCount: 0,
    },
    analyzed_at: new Date(),
  };
}

module.exports = {
  getFreshWallets,
  checkIfFresh,
  estimateWalletAge,
  getFreshWalletStats,
  createEmptyFreshWalletData,
  FRESH_WALLET_MAX_AGE_DAYS,
};

// ------------------------------
// Pagination: Token Holders API
// ------------------------------
/**
 * Fetch all token holders via paginated SolanaTracker endpoint not exposed by SDK.
 * @param {string} tokenAddress
 * @param {number} pageLimit
 * @param {number} maxPages Safety cap to avoid infinite loops
 * @returns {Promise<Array>} Complete holders array
 */
async function fetchAllTokenHoldersPaginated(tokenAddress, pageLimit = 5000, maxPages = 200) {
  const baseUrl = `https://data.solanatracker.io/tokens/${tokenAddress}/holders/paginated`;
  const apiKey = CONFIG.SOL_TRACKER_API_KEY;
  if (!apiKey) {
    console.warn('[fresh-wallets] SOL_TRACKER_API_KEY missing; cannot fetch holders');
    return [];
  }

  let cursor = null;
  let page = 0;
  const all = [];

  try {
    while (page < maxPages) {
      const url = new URL(baseUrl);
      url.searchParams.set('limit', String(pageLimit));
      if (cursor) url.searchParams.set('cursor', cursor);
      const res = await fetch(url.toString(), {
        headers: { 'x-api-key': apiKey },
      });

      if (!res.ok) {
        console.error('[fresh-wallets] Holder page fetch failed', res.status, res.statusText);
        break;
      }
      const data = await res.json();
      if (!data || !Array.isArray(data.accounts)) break;
      // Normalize account entries
      all.push(...data.accounts)
      page += 1;
      if (!data.hasMore || !data.cursor) break;
      cursor = data.cursor;
    }
  } catch (e) {
    console.error('[fresh-wallets] Pagination error:', e.message || e);
  }
  return all;
}

module.exports.fetchAllTokenHoldersPaginated = fetchAllTokenHoldersPaginated;
