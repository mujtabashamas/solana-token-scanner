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
const { fetchWalletTokenPnl, fetchPriceAtTimestamp, fetchTokenHoldersPaginated, fetchTokenHoldersTop, fetchTokenInfo } = require("../utils/solanatracker-api");
const cexWallets = require("../config/cex-wallets.json");

// WSOL mint used for SOL historical pricing queries
const WSOL_MINT = 'So11111111111111111111111111111111111111112';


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
/**
 * Identify fresh wallets, optionally using pre-fetched holders.
 * If options.holders provided, skips internal holders fetch.
 * 
 * Freshness threshold modes (in priority order):
 * 1. beforeTimestamp - wallet must not have transactions before this Unix timestamp
 * 2. maxAgeDays - wallet must be younger than X days from now
 * 3. Default - fetches token creation time and uses that as threshold
 * 
 * @param {string} tokenAddress
 * @param {{ pageLimit?: number, maxPages?: number, concurrency?: number, holders?: Array, maxAgeDays?: number, beforeTimestamp?: number, tokenInfo?: { creationTimestamp?: number }, holdersFetchMode?: 'paginated' | 'top100' }} [options]
 * @returns {Promise<FreshWalletsResult>}
 */
async function getFreshWallets(tokenAddress, options = {}) {
  try {
    const rawPageLimit = options.pageLimit || CONFIG.LIMITS.HOLDER_PAGE_SIZE;
    const paginationLimit = Math.min(rawPageLimit, CONFIG.LIMITS.HOLDER_PAGE_SIZE);
    const rawMaxPages = options.maxPages || CONFIG.LIMITS.HOLDER_MAX_PAGES;
    const maxPages = Math.min(rawMaxPages, CONFIG.LIMITS.HOLDER_MAX_PAGES);
    const rawConcurrency = options.concurrency || CONFIG.LIMITS.GLOBAL_CONCURRENCY;
    const concurrency = Math.min(rawConcurrency, CONFIG.LIMITS.GLOBAL_CONCURRENCY);
    const effectiveLimit = options.limit || CONFIG.LIMITS.FRESH_WALLETS || 50;
    const provided = Array.isArray(options.holders) ? options.holders : null;
    const holdersFetchMode = options.holdersFetchMode || 'paginated';
    
    // Determine freshness threshold
    let freshnessOptions = {};
    if (options.beforeTimestamp !== undefined) {
      freshnessOptions.thresholdTimestamp = options.beforeTimestamp;
      console.log(`[fresh-wallets] Using beforeTimestamp: ${options.beforeTimestamp} (${new Date(options.beforeTimestamp * 1000).toISOString()})`);
    } else if (options.maxAgeDays !== undefined) {
      freshnessOptions.maxAgeDays = options.maxAgeDays;
      console.log(`[fresh-wallets] Using maxAgeDays: ${options.maxAgeDays}`);
    } else {
      // Use provided tokenInfo or fetch token creation time as default threshold
      // Support both direct creationTimestamp and full tokenInfo object with pools
      let creationTimestamp = options.tokenInfo?.creationTimestamp || options.tokenInfo?.pools?.[0]?.createdAt;
      if (!creationTimestamp) {
        console.log(`[fresh-wallets] No threshold provided, fetching token creation time for ${tokenAddress}`);
        const tokenInfo = await fetchTokenInfo(tokenAddress);
        creationTimestamp = tokenInfo.creationTimestamp || tokenInfo.pools?.[0]?.createdAt;
      } else {
        console.log(`[fresh-wallets] Using pre-fetched tokenInfo creation time`);
      }
      
      if (creationTimestamp) {
        freshnessOptions.thresholdTimestamp = creationTimestamp;
        console.log(`[fresh-wallets] Using token creation time: ${creationTimestamp} (${new Date(creationTimestamp * 1000).toISOString()})`);
      } else {
        // Fallback to default maxAgeDays if token creation time not available
        freshnessOptions.maxAgeDays = FRESH_WALLET_MAX_AGE_DAYS;
        console.log(`[fresh-wallets] Token creation time not available, falling back to maxAgeDays: ${FRESH_WALLET_MAX_AGE_DAYS}`);
      }
    }
    
    let holders;
    if (provided) {
      console.log(`[fresh-wallets] Using pre-fetched holders (count=${provided.length}) for ${tokenAddress}`);
      holders = provided;
    } else if (holdersFetchMode === 'top100') {
      console.log(`[fresh-wallets] Fetching top 100 holders for ${tokenAddress}`);
      holders = await fetchTokenHoldersTop(tokenAddress);
    } else {
      console.log(`[fresh-wallets] Fetching paginated holders for ${tokenAddress}`);
      holders = await fetchTokenHoldersPaginated(tokenAddress, paginationLimit, maxPages);
    }
    if (!holders.length) {
      console.log(`[fresh-wallets] No holder data available for ${tokenAddress}`);
      return createEmptyFreshWalletData();
    }
    const walletsFull = await classifyFreshWallets(tokenAddress, holders, freshnessOptions, { concurrency });
    const wallets = walletsFull.slice(0, effectiveLimit);
    return { wallets, analytics: getFreshWalletStats(wallets), analyzed_at: new Date() };
  } catch (error) {
    console.error(`[fresh-wallets] Error identifying fresh wallets for ${tokenAddress}:`, error);
    return createEmptyFreshWalletData();
  }
}

/**
 * Classify an existing holders array for freshness only (no fetch).
 * @param {string} tokenAddress
 * @param {Array} holders
 * @param {{ maxAgeDays?: number, thresholdTimestamp?: number }} [freshnessOptions]
 * @param {{ concurrency?: number }} [options]
 * @returns {Promise<FreshWalletRecord[]>}
 */
async function classifyFreshWallets(tokenAddress, holders, freshnessOptions = {}, options = {}) {
  // Handle legacy call signature: classifyFreshWallets(token, holders, maxAgeDays, options)
  if (typeof freshnessOptions === 'number') {
    freshnessOptions = { maxAgeDays: freshnessOptions };
  }
  
  // Default to FRESH_WALLET_MAX_AGE_DAYS if no options provided
  if (!freshnessOptions.maxAgeDays && !freshnessOptions.thresholdTimestamp) {
    freshnessOptions.maxAgeDays = FRESH_WALLET_MAX_AGE_DAYS;
  }
  
  const rawConcurrency = options.concurrency || CONFIG.LIMITS.GLOBAL_CONCURRENCY;
  const concurrency = Math.min(rawConcurrency, CONFIG.LIMITS.GLOBAL_CONCURRENCY);
  const pnlBudget = { calls: 0, limit: CONFIG.LIMITS.MAX_PNL_CALLS_PER_RUN };
  const fresh = [];
  for (let i = 0; i < holders.length; i += concurrency) {
    if (pnlBudget.calls >= pnlBudget.limit) {
      console.log('[fresh-wallets] PnL call budget reached, stopping classification early');
      break;
    }
    const batch = holders.slice(i, i + concurrency);
    const results = await Promise.allSettled(batch.map(h => checkIfFresh(tokenAddress, h, freshnessOptions, pnlBudget)));
    for (const r of results) if (r.status === 'fulfilled' && r.value) fresh.push(r.value);
  }
  fresh.sort((a,b) => new Date(b.date) - new Date(a.date));
  console.log(`[fresh-wallets] classifyFreshWallets: ${fresh.length} fresh wallets out of ${holders.length}`);
  return fresh;
}

/**
 * Checks if a holder is a fresh wallet
 * @param {string} tokenAddress - Token address
 * @param {Object} holder - Holder data
 * @param {{ maxAgeDays?: number, thresholdTimestamp?: number }} freshnessOptions - Freshness threshold options
 * @returns {Promise<FreshWalletRecord|null>} Fresh wallet data or null
 */
async function checkIfFresh(tokenAddress, holder, freshnessOptions, budget) {
  try {
    const walletAddress = holder.wallet || holder.address;

    // Use unified fresh scan (Helius filtered first, fallback to legacy signature scan)
    const rpc = await getFreshWalletFundingData(walletAddress, freshnessOptions);

    if (!rpc) return null;

    const ageInDays = rpc.ageInDays;
    // For maxAgeDays mode, also validate age (thresholdTimestamp mode already validated in heliusFreshScan)
    if (freshnessOptions.maxAgeDays !== undefined && (ageInDays === null || ageInDays > freshnessOptions.maxAgeDays)) return null;

    // Fetch token-specific PnL for more accurate position metrics
    if (budget && budget.calls >= budget.limit) return null;
    budget && (budget.calls++);
    const pnlData = await fetchWalletTokenPnl(walletAddress, tokenAddress);
    const invested = pnlData ? Number(pnlData.total_invested || 0) : 0;
    const value = holder.value.usd;
    const realized = pnlData ? Number(pnlData.realized || 0) : 0;
    const unrealized = pnlData ? Number(pnlData.unrealized || (value - invested)) : (value - invested);
    const pnl = realized + unrealized;

    // Identify funding source from CEX wallets mapping
    const fundingSource = cexWallets.wallets[rpc.fromAddress] || 'Unknown';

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
    const solPrice = rpc.funded > 0 ? await fetchPriceAtTimestamp(WSOL_MINT, fundingTs) : null;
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
  classifyFreshWallets,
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
// Backward-compatible export wrapper for pagination util
async function fetchAllTokenHoldersPaginated(tokenAddress, pageLimit = CONFIG.LIMITS.HOLDER_PAGE_SIZE, maxPages = CONFIG.LIMITS.HOLDER_MAX_PAGES) {
  const pl = Math.min(pageLimit, CONFIG.LIMITS.HOLDER_PAGE_SIZE);
  const mp = Math.min(maxPages, CONFIG.LIMITS.HOLDER_MAX_PAGES);
  return fetchTokenHoldersPaginated(tokenAddress, pl, mp);
}
module.exports.fetchAllTokenHoldersPaginated = fetchAllTokenHoldersPaginated;
