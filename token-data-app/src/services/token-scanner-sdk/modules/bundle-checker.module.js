/**
 * Bundle Checker Module
 *
 * Unified analysis for detecting coordinated token activity:
 * 1. Bundles - Multiple wallets buying in the same block (slot)
 * 2. Insiders - Wallets receiving tokens from the deployer chain
 * 3. Snipers - Wallets buying immediately after pool creation
 *
 * All three analyses share initial data fetches for efficiency.
 *
 * @typedef {Object} BundleRecord
 * @property {number} slot - Block slot where bundle occurred
 * @property {string|null} poolAddress - Pool address where bundle occurred
 * @property {string[]} wallets - Wallet addresses in this bundle
 * @property {string[]} transactions - Transaction signatures in this bundle
 * @property {number} totalAmount - Total tokens traded in bundle
 * @property {number} totalVolume - Total USD volume
 * @property {number} totalPriceUsd - Sum of trade.priceUsd
 * @property {number} totalVolumeSol - Sum of trade.volumeSol
 * @property {string|null} program - AMM program (from trade.program)
 * @property {number} supplyPct - Percent of pool totalSupply that totalAmount takes
 * @property {number} remainingSupplyPct - 100% - supplyPct (remaining after bundle buys)
 * @property {number} soldSupplyPct - Percent of pool totalSupply sold in this bundle
 * @property {number} holdingPct - Current holdings as % of supply
 * @property {number} tradeCount - Number of trades in bundle
 * @property {number} buyCount - Number of buy trades
 * @property {number} sellCount - Number of sell trades
 *
 * @typedef {Object} InsiderRecord
 * @property {string} wallet - Insider wallet address
 * @property {string} receivedFrom - Address tokens received from
 * @property {number} depth - Depth in insider chain (1 = direct from deployer)
 * @property {number} amount - Token amount received
 * @property {number} blockTime - When tokens were received
 * @property {number} holdingPct - Current holdings as % of supply
 *
 * @typedef {Object} SniperRecord
 * @property {string} wallet - Sniper wallet address
 * @property {number} buyTime - Timestamp of buy
 * @property {number} delayMs - Milliseconds after pool creation
 * @property {string[]} transactions - Transaction signatures
 * @property {number} amount - Token amount bought
 * @property {number} supplyPct - Percent of pool totalSupply bought
 * @property {number} volumeUsd - USD volume
 * @property {number} holdingPct - Current holdings as % of supply
 *
 * @typedef {Object} PoolBundleSummary
 * @property {string} poolAddress - Pool address
 * @property {BundleRecord[]} bundles - Bundles in this pool
 * @property {number} bundleCount - Number of bundles in this pool
 * @property {number} bundledWallets - Unique wallets involved in bundles
 * @property {number} bundledHoldingPct - Combined holding percentage
 * @property {number} bundleTotal - Sum of all bundles supplyPct
 * @property {number} bundleSold - Sum of all bundles soldSupplyPct
 * @property {number} bundleRemaining - Average remaining supply (100 - bundleTotal)
 *
 * @typedef {Object} BundleAnalytics
 * @property {number} totalBundles
 * @property {number} bundledWallets
 * @property {number} bundledHoldingPct
 * @property {number} bundleTotal - Sum of all bundles supplyPct
 * @property {number} bundleSold - Sum of all bundles soldSupplyPct
 * @property {number} bundleRemaining - 100 - bundleTotal
 * @property {PoolBundleSummary[]} byPool - Bundles grouped by pool
 *
 * @typedef {Object} PoolAnalytics
 * @property {string} poolAddress
 * @property {string|null} deployer
 * @property {number|null} createdAt
 * @property {string|null} program
 * @property {number} totalInsiders
 * @property {number} insiderHoldingPct
 * @property {number} maxInsiderDepth
 * @property {number} totalSnipers
 * @property {number} sniperHoldingPct
 * @property {number} snipersSupplyPct - Sum of all snipers supplyPct
 * @property {InsiderRecord[]} insiders
 * @property {SniperRecord[]} snipers
 *
 * @typedef {Object} BundleAnalysisResult
 * @property {BundleRecord[]} bundles
 * @property {BundleAnalytics} bundleAnalytics
 * @property {PoolAnalytics[]} pools
 * @property {Date} analyzed_at
 */

const CONFIG = require("../config");
const { apiGet, fetchTokenHoldersPaginated } = require("../utils/solanatracker-api");
const { heliusRpcRequest, fetchWalletTransactions, extractTokenTransfers } = require("../utils/helius-helpers");
const { buildHoldersMap } = require("../utils/wallet-analyzer");

// ---------------------------------------------------------------------------
// Configuration defaults
// ---------------------------------------------------------------------------
const BUNDLE_MIN_WALLETS = CONFIG.BUNDLE_DETECTION?.MIN_WALLETS || 2;
const SNIPER_WINDOW_MS = CONFIG.BUNDLE_DETECTION?.SNIPER_WINDOW_MS || 30000; // 30s default
const INSIDER_MAX_DEPTH = CONFIG.BUNDLE_DETECTION?.INSIDER_MAX_DEPTH || 3;
const INSIDER_TX_LIMIT = CONFIG.BUNDLE_DETECTION?.INSIDER_TX_LIMIT || 200;
const GLOBAL_CONCURRENCY = CONFIG.LIMITS?.GLOBAL_CONCURRENCY || 10;

// ---------------------------------------------------------------------------
// SolanaTracker trades fetch (paginated, ascending)
// ---------------------------------------------------------------------------
/**
 * Fetch all trades for a token in ascending order.
 * @param {string} tokenAddress
 * @param {number} [maxPages=50]
 * @returns {Promise<any[]>}
 */
async function fetchTokenTradesAsc(tokenAddress, maxPages = 50) {
  const all = [];
  let cursor = null;
  for (let page = 0; page < maxPages; page++) {
    const params = { sortDirection: "ASC" };
    if (cursor) params.cursor = cursor;
    const res = await apiGet(`/trades/${tokenAddress}`, params);
    if (!res || !Array.isArray(res.trades)) break;
    all.push(...res.trades);
    if (!res.hasNextPage || !res.nextCursor) break;
    cursor = res.nextCursor;
  }
  return all;
}

// ---------------------------------------------------------------------------
// Token info fetch (pool, deployer, creation time)
// ---------------------------------------------------------------------------
/**
 * @typedef {Object} PoolInfo
 * @property {string} poolAddress - Pool address
 * @property {string|null} deployer - Pool deployer address
 * @property {number|null} createdAt - Pool creation timestamp
 * @property {string} [program] - AMM program (raydium, orca, pumpfun, etc.)
 * @property {number} totalSupply - Total token supply in pool
 */

/**
 * Fetch token info including all pools.
 * @param {string} tokenAddress
 * @returns {Promise<{ token: any, pools: PoolInfo[] }>}
 */
async function fetchTokenInfo(tokenAddress) {
  const res = await apiGet(`/tokens/${tokenAddress}`);
  if (!res || !res.token) return { token: null, pools: [] };

  const rawPools = Array.isArray(res.pools) ? res.pools : [];
  const pools = rawPools.map((p) => ({
    poolAddress: p.poolId || null,
    deployer: p.deployer || null,
    createdAt: p.createdAt || null,
    program: p.market || p.curve || null,
    totalSupply: p.tokenSupply || res.token?.supply || 0,
  })).filter((p) => p.poolAddress);

  // Sort by createdAt ascending (earliest pool first)
  pools.sort((a, b) => (a.createdAt || Infinity) - (b.createdAt || Infinity));

  return {
    token: res.token,
    pools,
  };
}

// ---------------------------------------------------------------------------
// 1. Bundle Detection
// ---------------------------------------------------------------------------
/**
 * Detect bundles: group trades by slot (block), filter groups >= minWallets.
 * Includes both buys and sells - coordinated selling is also bundle activity.
 * @param {any[]} trades
 * @param {Map<string,number>} holdersMap
 * @param {number} minWallets
 * @param {number} [totalSupply=0] - Pool total supply for percentage calculations
 * @returns {BundleRecord[]}
 */
function detectBundles(trades, holdersMap, minWallets = BUNDLE_MIN_WALLETS, totalSupply = 0) {
  // Group by slot (derived from time or explicit slot if available)
  // Solana slot duration ~400ms, but API gives time in ms; approximate slot grouping
  // If trade.slot exists, use it; otherwise approximate: floor(time / 400)
  const slotMap = new Map();
  for (const t of trades) {
    const slot = t.slot ?? Math.floor(t.time / 400);
    if (!slotMap.has(slot)) slotMap.set(slot, []);
    slotMap.get(slot).push(t);
  }

  const bundles = [];
  for (const [slot, group] of slotMap) {
    const uniqueWallets = [...new Set(group.map((t) => t.wallet))];
    if (uniqueWallets.length < minWallets) continue;

    const buys = group.filter((t) => t.type === "buy");
    const sells = group.filter((t) => t.type === "sell");

    // Collect transaction signatures
    const transactions = group.map((t) => t.tx).filter(Boolean);

    // Calculate amounts and volumes
    const totalAmount = group.reduce((s, t) => s + (t.amount || 0), 0);
    const totalVolume = group.reduce((s, t) => s + (t.volume || 0), 0);
    const totalPriceUsd = group.reduce((s, t) => s + (t.priceUsd || 0), 0);
    const totalVolumeSol = group.reduce((s, t) => s + (t.volumeSol || 0), 0);
    const holdingPct = uniqueWallets.reduce((s, w) => s + (holdersMap.get(w) || 0), 0);

    // Get program from first trade (all trades in slot should be same program)
    const program = group[0]?.program || null;

    // Get pool addresses from trades (pools is an array)
    // Collect all unique pool addresses across all trades in the bundle
    const poolAddresses = [...new Set(
      group.flatMap((t) => Array.isArray(t.pools) ? t.pools : (t.pool ? [t.pool] : []))
    )];

    // Calculate supply percentages
    const buyAmount = buys.reduce((s, t) => s + (t.amount || 0), 0);
    const sellAmount = sells.reduce((s, t) => s + (t.amount || 0), 0);
    const supplyPct = totalSupply > 0 ? Number(((buyAmount / totalSupply) * 100).toFixed(4)) : 0;
    const remainingSupplyPct = Number((100 - supplyPct).toFixed(4));
    const soldSupplyPct = totalSupply > 0 ? Number(((sellAmount / totalSupply) * 100).toFixed(4)) : 0;

    bundles.push({
      slot,
      poolAddresses,
      wallets: uniqueWallets,
      transactions,
      totalAmount,
      totalVolume,
      totalPriceUsd: Number(totalPriceUsd.toFixed(4)),
      totalVolumeSol: Number(totalVolumeSol.toFixed(4)),
      program,
      supplyPct,
      remainingSupplyPct,
      soldSupplyPct,
      holdingPct: Number(holdingPct.toFixed(4)),
      tradeCount: group.length,
      buyCount: buys.length,
      sellCount: sells.length,
    });
  }
  // Sort by holdingPct desc
  bundles.sort((a, b) => b.holdingPct - a.holdingPct);
  return bundles;
}

// ---------------------------------------------------------------------------
// 2. Insider Detection (recursive token transfer chain from deployer)
// ---------------------------------------------------------------------------

/**
 * Recursively detect insiders starting from deployer.
 * @param {string} tokenMint
 * @param {string} deployer
 * @param {number} createdAt - pool creation blockTime
 * @param {Map<string,number>} holdersMap
 * @param {number} maxDepth
 * @returns {Promise<InsiderRecord[]>}
 */
async function detectInsiders(tokenMint, deployer, createdAt, holdersMap, maxDepth = INSIDER_MAX_DEPTH) {
  if (!deployer || !CONFIG.HELIUS_RPC_URL) return [];
  const insiders = [];
  const visited = new Set([deployer]); // deployer itself is NOT an insider
  const queue = [{ wallet: deployer, depth: 0, afterTime: createdAt }];

  while (queue.length > 0) {
    // Process in batches for concurrency
    const batch = queue.splice(0, GLOBAL_CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map(async ({ wallet, depth, afterTime }) => {
        if (depth >= maxDepth) return [];
        const txs = await fetchWalletTransactions(wallet, { sortOrder: "asc", limit: INSIDER_TX_LIMIT, afterBlockTime: afterTime });
        return { wallet, depth, txs };
      })
    );
    for (const r of results) {
      if (r.status !== "fulfilled" || !r.value) continue;
      const { wallet, depth, txs } = r.value;
      const transfers = extractTokenTransfers(txs, tokenMint, wallet);
      for (const t of transfers) {
        if (visited.has(t.recipient)) continue;
        visited.add(t.recipient);
        const record = {
          wallet: t.recipient,
          receivedFrom: wallet,
          depth: depth + 1,
          amount: t.amount,
          blockTime: t.blockTime,
          holdingPct: Number((holdersMap.get(t.recipient) || 0).toFixed(4)),
        };
        insiders.push(record);
        if (depth + 1 < maxDepth) {
          queue.push({ wallet: t.recipient, depth: depth + 1, afterTime: t.blockTime });
        }
      }
    }
  }
  // Sort by depth asc, then holdingPct desc
  insiders.sort((a, b) => a.depth - b.depth || b.holdingPct - a.holdingPct);
  return insiders;
}

// ---------------------------------------------------------------------------
// 3. Sniper Detection
// ---------------------------------------------------------------------------
/**
 * Detect snipers: wallets that bought within sniperWindowMs of pool creation.
 * @param {any[]} trades
 * @param {number} createdAt - pool creation timestamp (seconds or ms)
 * @param {Map<string,number>} holdersMap
 * @param {number} sniperWindowMs
 * @param {number} [totalSupply=0] - Pool total supply for percentage calculations
 * @returns {SniperRecord[]}
 */
function detectSnipers(trades, createdAt, holdersMap, sniperWindowMs = SNIPER_WINDOW_MS, totalSupply = 0) {
  if (!createdAt) return [];
  // Normalize createdAt to ms
  const createdAtMs = createdAt < 1e12 ? createdAt * 1000 : createdAt;
  const cutoff = createdAtMs + sniperWindowMs;

  const sniperMap = new Map();
  for (const t of trades) {
    if (t.type !== "buy") continue;
    const buyTime = t.time; // assumed ms
    if (buyTime > cutoff) continue;
    const delayMs = buyTime - createdAtMs;
    if (delayMs < 0) continue; // bought before pool? skip
    const wallet = t.wallet;
    if (!sniperMap.has(wallet)) {
      sniperMap.set(wallet, {
        wallet,
        buyTime,
        delayMs,
        transactions: t.tx ? [t.tx] : [],
        amount: t.amount || 0,
        volumeUsd: t.volume || 0,
        holdingPct: Number((holdersMap.get(wallet) || 0).toFixed(4)),
      });
    } else {
      // Accumulate if multiple buys
      const existing = sniperMap.get(wallet);
      if (t.tx) existing.transactions.push(t.tx);
      existing.amount += t.amount || 0;
      existing.volumeUsd += t.volume || 0;
    }
  }

  // Calculate supplyPct for each sniper
  const snipers = [...sniperMap.values()].map((s) => ({
    ...s,
    supplyPct: totalSupply > 0 ? Number(((s.amount / totalSupply) * 100).toFixed(4)) : 0,
  }));

  snipers.sort((a, b) => a.delayMs - b.delayMs);
  return snipers;
}

// ---------------------------------------------------------------------------
// Analytics aggregation
// ---------------------------------------------------------------------------
/**
 * Compute bundle-only analytics (global across all trades).
 * Groups bundles by pool and calculates summary statistics.
 * @param {BundleRecord[]} bundles
 * @returns {BundleAnalytics}
 */
function computeBundleAnalytics(bundles) {
  const bundledWalletsSet = new Set();
  for (const b of bundles) for (const w of b.wallets) bundledWalletsSet.add(w);
  const bundledHoldingPct = bundles.reduce((s, b) => s + b.holdingPct, 0);

  // Calculate global totals
  const bundleTotal = bundles.reduce((s, b) => s + (b.supplyPct || 0), 0);
  const bundleSold = bundles.reduce((s, b) => s + (b.soldSupplyPct || 0), 0);
  const bundleRemaining = Number((100 - bundleTotal).toFixed(4));

  // Group bundles by pool (bundles can belong to multiple pools)
  const poolMap = new Map();
  for (const b of bundles) {
    // Handle both old poolAddress and new poolAddresses format
    const pools = Array.isArray(b.poolAddresses) && b.poolAddresses.length > 0
      ? b.poolAddresses
      : (b.poolAddress ? [b.poolAddress] : ["unknown"]);
    for (const poolAddr of pools) {
      if (!poolMap.has(poolAddr)) {
        poolMap.set(poolAddr, []);
      }
      poolMap.get(poolAddr).push(b);
    }
  }

  // Build per-pool summaries
  const byPool = [];
  for (const [poolAddress, poolBundles] of poolMap) {
    const poolWalletsSet = new Set();
    for (const b of poolBundles) for (const w of b.wallets) poolWalletsSet.add(w);

    const poolHoldingPct = poolBundles.reduce((s, b) => s + b.holdingPct, 0);
    const poolBundleTotal = poolBundles.reduce((s, b) => s + (b.supplyPct || 0), 0);
    const poolBundleSold = poolBundles.reduce((s, b) => s + (b.soldSupplyPct || 0), 0);
    const poolBundleRemaining = Number((100 - poolBundleTotal).toFixed(4));

    byPool.push({
      poolAddress,
      bundles: poolBundles,
      bundleCount: poolBundles.length,
      bundledWallets: poolWalletsSet.size,
      bundledHoldingPct: Number(poolHoldingPct.toFixed(4)),
      bundleTotal: Number(poolBundleTotal.toFixed(4)),
      bundleSold: Number(poolBundleSold.toFixed(4)),
      bundleRemaining: poolBundleRemaining,
    });
  }

  // Sort pools by bundleTotal desc
  byPool.sort((a, b) => b.bundleTotal - a.bundleTotal);

  return {
    totalBundles: bundles.length,
    bundledWallets: bundledWalletsSet.size,
    bundledHoldingPct: Number(bundledHoldingPct.toFixed(4)),
    bundleTotal: Number(bundleTotal.toFixed(4)),
    bundleSold: Number(bundleSold.toFixed(4)),
    bundleRemaining,
    byPool,
  };
}

/**
 * Compute per-pool analytics for insiders and snipers.
 * @param {InsiderRecord[]} insiders
 * @param {SniperRecord[]} snipers
 * @returns {{ insiderHoldingPct: number, maxInsiderDepth: number, sniperHoldingPct: number, snipersSupplyPct: number, totalInsiders: number, totalSnipers: number }}
 */
function computePoolAnalytics(insiders, snipers) {
  const insiderHoldingPct = insiders.reduce((s, i) => s + i.holdingPct, 0);
  const maxInsiderDepth = insiders.length ? Math.max(...insiders.map((i) => i.depth)) : 0;
  const sniperHoldingPct = snipers.reduce((s, s2) => s + s2.holdingPct, 0);
  const snipersSupplyPct = snipers.reduce((s, s2) => s + (s2.supplyPct || 0), 0);

  return {
    totalInsiders: insiders.length,
    insiderHoldingPct: Number(insiderHoldingPct.toFixed(4)),
    maxInsiderDepth,
    totalSnipers: snipers.length,
    sniperHoldingPct: Number(sniperHoldingPct.toFixed(4)),
    snipersSupplyPct: Number(snipersSupplyPct.toFixed(4)),
  };
}

/**
 * Legacy combined analytics (for backward compatibility / testing).
 * @param {BundleRecord[]} bundles
 * @param {InsiderRecord[]} insiders
 * @param {SniperRecord[]} snipers
 * @returns {Object}
 */
function computeAnalytics(bundles, insiders, snipers) {
  const bundleAnalytics = computeBundleAnalytics(bundles);
  const poolAnalytics = computePoolAnalytics(insiders, snipers);
  return { ...bundleAnalytics, ...poolAnalytics };
}

// ---------------------------------------------------------------------------
// Main unified function
// ---------------------------------------------------------------------------
/**
 * Perform comprehensive bundle analysis: bundles (global), insiders & snipers (per pool).
 * @param {string} tokenAddress
 * @param {{ bundleMinWallets?: number, sniperWindowMs?: number, insiderMaxDepth?: number, holders?: any[], tradesMaxPages?: number, tokenInfo?: { token: any, pools: PoolInfo[] } }} [options]
 * @returns {Promise<BundleAnalysisResult>}
 */
async function getBundleAnalysis(tokenAddress, options = {}) {
  const bundleMinWallets = options.bundleMinWallets ?? BUNDLE_MIN_WALLETS;
  const sniperWindowMs = options.sniperWindowMs ?? SNIPER_WINDOW_MS;
  const insiderMaxDepth = options.insiderMaxDepth ?? INSIDER_MAX_DEPTH;
  const tradesMaxPages = options.tradesMaxPages ?? 50;

  try {
    console.log(`[bundle-checker] Starting analysis for ${tokenAddress}`);

    // 1. Fetch token info (all pools with deployers and creation times) or use provided
    let tokenInfo;
    if (options.tokenInfo && options.tokenInfo.pools) {
      tokenInfo = options.tokenInfo;
      console.log(`[bundle-checker] Using pre-fetched tokenInfo (${tokenInfo.pools.length} pools)`);
    } else {
      tokenInfo = await fetchTokenInfo(tokenAddress);
    }
    const { pools: rawPools } = tokenInfo;
    console.log(`[bundle-checker] Found ${rawPools.length} pools for ${tokenAddress}`);

    // 2. Fetch trades in ascending order (shared for bundles & snipers)
    const trades = await fetchTokenTradesAsc(tokenAddress, tradesMaxPages);
    console.log(`[bundle-checker] Fetched ${trades.length} trades for ${tokenAddress}`);

    // 3. Fetch or use provided holders for holdingPct lookups
    let holders = options.holders;
    if (!Array.isArray(holders)) {
      holders = await fetchTokenHoldersPaginated(tokenAddress, CONFIG.LIMITS?.HOLDER_PAGE_SIZE, CONFIG.LIMITS?.HOLDER_MAX_PAGES);
    }
    const holdersMap = buildHoldersMap(holders);

    // 4. Detect bundles (global - uses all trades regardless of pool)
    // Use first pool's totalSupply for percentage calculations (most relevant for single-pool tokens)
    const primaryTotalSupply = rawPools[0]?.totalSupply || 0;
    const bundles = detectBundles(trades, holdersMap, bundleMinWallets, primaryTotalSupply);
    const bundleAnalytics = computeBundleAnalytics(bundles);
    console.log(`[bundle-checker] Detected ${bundles.length} bundles`);

    // 5. Analyze each pool separately for insiders and snipers
    const poolResults = [];
    for (const pool of rawPools) {
      // Detect insiders for this pool
      const insiders = pool.deployer
        ? await detectInsiders(tokenAddress, pool.deployer, pool.createdAt, holdersMap, insiderMaxDepth)
        : [];

      // Detect snipers for this pool
      const snipers = pool.createdAt
        ? detectSnipers(trades, pool.createdAt, holdersMap, sniperWindowMs, pool.totalSupply)
        : [];

      const analytics = computePoolAnalytics(insiders, snipers);

      poolResults.push({
        poolAddress: pool.poolAddress,
        deployer: pool.deployer,
        createdAt: pool.createdAt,
        program: pool.program,
        ...analytics,
        insiders,
        snipers,
      });

      console.log(`[bundle-checker] Pool ${pool.poolAddress}: ${insiders.length} insiders, ${snipers.length} snipers`);
    }

    return {
      bundles,
      bundleAnalytics,
      pools: poolResults,
      analyzed_at: new Date(),
    };
  } catch (error) {
    console.error(`[bundle-checker] Error analyzing ${tokenAddress}:`, error);
    return createEmptyBundleAnalysis();
  }
}

/**
 * Creates empty result structure.
 * @returns {BundleAnalysisResult}
 */
function createEmptyBundleAnalysis() {
  return {
    bundles: [],
    bundleAnalytics: {
      totalBundles: 0,
      bundledWallets: 0,
      bundledHoldingPct: 0,
    },
    pools: [],
    analyzed_at: new Date(),
  };
}

/**
 * Compute analytics from external data (for unit testing).
 * @param {BundleRecord[]} bundles
 * @param {InsiderRecord[]} insiders
 * @param {SniperRecord[]} snipers
 * @returns {Object}
 */
function getBundleAnalytics(bundles, insiders, snipers) {
  return computeAnalytics(bundles, insiders, snipers);
}

module.exports = {
  getBundleAnalysis,
  getBundleAnalytics,
  createEmptyBundleAnalysis,
  detectBundles,
  detectSnipers,
  // Exported for advanced use / testing
  fetchTokenTradesAsc,
  fetchTokenInfo,
  buildHoldersMap,
  extractTokenTransfers,
  detectInsiders,
  computeAnalytics,
  computeBundleAnalytics,
  computePoolAnalytics,
};
