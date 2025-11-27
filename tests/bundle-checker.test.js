const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const {
    getBundleAnalytics,
    createEmptyBundleAnalysis,
    detectBundles,
    detectSnipers,
    buildHoldersMap,
    computeBundleAnalytics,
    computePoolAnalytics,
  } = require("../src/modules/bundle-checker.module");

  // -------------------------------------------------------------------------
  // Test: createEmptyBundleAnalysis
  // -------------------------------------------------------------------------
  const empty = createEmptyBundleAnalysis();
  assert(Array.isArray(empty.bundles) && empty.bundles.length === 0, "empty.bundles should be []");
  assert(Array.isArray(empty.pools) && empty.pools.length === 0, "empty.pools should be []");
  assert(empty.bundleAnalytics.totalBundles === 0, "empty bundleAnalytics.totalBundles should be 0");
  assert(empty.bundleAnalytics.bundledWallets === 0, "empty bundleAnalytics.bundledWallets should be 0");
  assert(empty.bundleAnalytics.bundledHoldingPct === 0, "empty bundleAnalytics.bundledHoldingPct should be 0");
  assert(empty.analyzed_at instanceof Date, "analyzed_at should be Date");

  // -------------------------------------------------------------------------
  // Test: buildHoldersMap
  // -------------------------------------------------------------------------
  const holders = [
    { wallet: "WalletA", percentage: 10 },
    { wallet: "WalletB", percentage: 5 },
    { address: "WalletC", pct: 2 },
  ];
  const holdersMap = buildHoldersMap(holders);
  assert(holdersMap.get("WalletA") === 10, "WalletA holdingPct should be 10");
  assert(holdersMap.get("WalletB") === 5, "WalletB holdingPct should be 5");
  assert(holdersMap.get("WalletC") === 2, "WalletC holdingPct should be 2");
  assert(holdersMap.get("Unknown") === undefined, "Unknown wallet should be undefined");

  // -------------------------------------------------------------------------
  // Test: detectBundles (includes both buys AND sells, with new fields)
  // -------------------------------------------------------------------------
  // Simulate trades in same slot (slot = floor(time / 400))
  const baseTime = 1000000000;
  const trades = [
    { type: "buy", wallet: "W1", time: baseTime, amount: 100, volume: 50, tx: "tx1", priceUsd: 0.01, volumeSol: 0.5, program: "raydium", pools: ["pool1"] },
    { type: "buy", wallet: "W2", time: baseTime + 100, amount: 200, volume: 100, tx: "tx2", priceUsd: 0.02, volumeSol: 1.0, program: "raydium", pools: ["pool1"] }, // same slot
    { type: "buy", wallet: "W3", time: baseTime + 200, amount: 150, volume: 75, tx: "tx3", priceUsd: 0.015, volumeSol: 0.75, program: "raydium", pools: ["pool1"] },  // same slot
    { type: "buy", wallet: "W4", time: baseTime + 1000, amount: 50, volume: 25, tx: "tx4", priceUsd: 0.005, volumeSol: 0.25, program: "raydium", pools: ["pool2"] },  // different slot, different pool
    { type: "sell", wallet: "W5", time: baseTime, amount: 10, volume: 5, tx: "tx5", priceUsd: 0.001, volumeSol: 0.05, program: "raydium", pools: ["pool1"] },         // sell in same slot
  ];
  const tradeHolders = [
    { wallet: "W1", percentage: 1 },
    { wallet: "W2", percentage: 2 },
    { wallet: "W3", percentage: 3 },
    { wallet: "W4", percentage: 0.5 },
    { wallet: "W5", percentage: 0.2 },
  ];
  const tradeHoldersMap = buildHoldersMap(tradeHolders);
  const totalSupply = 1000000; // 1M tokens
  const bundles = detectBundles(trades, tradeHoldersMap, 2, totalSupply);
  assert(bundles.length >= 1, "Should detect at least 1 bundle");
  const bundle = bundles[0];
  assert(bundle.wallets.length >= 2, "Bundle should have >= 2 wallets");
  assert(bundle.totalAmount > 0, "Bundle totalAmount should be > 0");
  assert(bundle.holdingPct > 0, "Bundle holdingPct should be > 0");
  assert(typeof bundle.buyCount === "number", "Bundle should have buyCount");
  assert(typeof bundle.sellCount === "number", "Bundle should have sellCount");
  
  // Test new fields
  assert(Array.isArray(bundle.transactions), "Bundle should have transactions array");
  assert(bundle.transactions.length > 0, "Bundle should have at least one transaction");
  assert(typeof bundle.totalPriceUsd === "number", "Bundle should have totalPriceUsd");
  assert(typeof bundle.totalVolumeSol === "number", "Bundle should have totalVolumeSol");
  assert(bundle.program !== undefined, "Bundle should have program field");
  assert(typeof bundle.supplyPct === "number", "Bundle should have supplyPct");
  assert(typeof bundle.remainingSupplyPct === "number", "Bundle should have remainingSupplyPct");
  assert(typeof bundle.soldSupplyPct === "number", "Bundle should have soldSupplyPct");
  
  // The first bundle should have 4 wallets (W1,W2,W3,W5 in same slot) with 3 buys and 1 sell
  const mainBundle = bundles.find(b => b.wallets.includes("W1") && b.wallets.includes("W5"));
  if (mainBundle) {
    assert(mainBundle.buyCount === 3, "Main bundle should have 3 buys");
    assert(mainBundle.sellCount === 1, "Main bundle should have 1 sell");
    assert(mainBundle.transactions.length === 4, "Main bundle should have 4 transactions");
    assert(mainBundle.program === "raydium", "Main bundle program should be raydium");
    assert(Array.isArray(mainBundle.poolAddresses), "Main bundle poolAddresses should be array");
    assert(mainBundle.poolAddresses.includes("pool1"), "Main bundle poolAddresses should include pool1");
    // Buy amount: 100+200+150 = 450, supplyPct = (450/1000000)*100 = 0.045%
    assert(mainBundle.supplyPct === 0.045, `supplyPct should be 0.045, got ${mainBundle.supplyPct}`);
    // Sell amount: 10, soldSupplyPct = (10/1000000)*100 = 0.001%
    assert(mainBundle.soldSupplyPct === 0.001, `soldSupplyPct should be 0.001, got ${mainBundle.soldSupplyPct}`);
    // remainingSupplyPct = 100 - 0.045 = 99.955%
    assert(mainBundle.remainingSupplyPct === 99.955, `remainingSupplyPct should be 99.955, got ${mainBundle.remainingSupplyPct}`);
  }

  // -------------------------------------------------------------------------
  // Test: detectSnipers (with transactions and supplyPct)
  // -------------------------------------------------------------------------
  // createdAt in ms (like API returns); trades time also in ms
  const createdAtMs = 1700000000000; // ms timestamp
  const sniperTotalSupply = 1000000; // 1M tokens
  const sniperTrades = [
    { type: "buy", wallet: "S1", time: createdAtMs + 5000, amount: 100, volume: 50, tx: "sniper_tx1" },   // 5s after
    { type: "buy", wallet: "S1", time: createdAtMs + 6000, amount: 50, volume: 25, tx: "sniper_tx2" },    // S1 buys again
    { type: "buy", wallet: "S2", time: createdAtMs + 15000, amount: 200, volume: 100, tx: "sniper_tx3" }, // 15s after
    { type: "buy", wallet: "S3", time: createdAtMs + 40000, amount: 300, volume: 150, tx: "sniper_tx4" }, // 40s after (outside 30s window)
    { type: "sell", wallet: "S4", time: createdAtMs + 1000, amount: 50, volume: 25, tx: "sniper_tx5" },   // sell, ignored
  ];
  const sniperHolders = [
    { wallet: "S1", percentage: 1.5 },
    { wallet: "S2", percentage: 2.5 },
    { wallet: "S3", percentage: 3.0 },
  ];
  const sniperHoldersMap = buildHoldersMap(sniperHolders);
  const snipers = detectSnipers(sniperTrades, createdAtMs, sniperHoldersMap, 30000, sniperTotalSupply);
  assert(snipers.length === 2, "Should detect 2 snipers within 30s window");
  assert(snipers[0].wallet === "S1", "First sniper should be S1 (earliest)");
  assert(snipers[0].delayMs === 5000, "S1 delayMs should be 5000");
  assert(snipers[1].wallet === "S2", "Second sniper should be S2");
  assert(snipers[1].delayMs === 15000, "S2 delayMs should be 15000");
  
  // Test new fields: transactions and supplyPct
  assert(Array.isArray(snipers[0].transactions), "Sniper should have transactions array");
  assert(snipers[0].transactions.length === 2, "S1 should have 2 transactions (bought twice)");
  assert(snipers[0].transactions.includes("sniper_tx1"), "S1 transactions should include sniper_tx1");
  assert(snipers[0].transactions.includes("sniper_tx2"), "S1 transactions should include sniper_tx2");
  assert(snipers[0].amount === 150, "S1 amount should be 150 (100+50)");
  // S1 supplyPct = (150 / 1000000) * 100 = 0.015%
  assert(snipers[0].supplyPct === 0.015, `S1 supplyPct should be 0.015, got ${snipers[0].supplyPct}`);
  // S2 supplyPct = (200 / 1000000) * 100 = 0.02%
  assert(snipers[1].supplyPct === 0.02, `S2 supplyPct should be 0.02, got ${snipers[1].supplyPct}`);

  // -------------------------------------------------------------------------
  // Test: getBundleAnalytics (legacy combined analytics helper)
  // -------------------------------------------------------------------------
  const testBundles = [
    { slot: 1, poolAddresses: ["poolA"], wallets: ["A", "B"], totalAmount: 100, totalVolume: 50, holdingPct: 5, tradeCount: 2, buyCount: 2, sellCount: 0, supplyPct: 2, soldSupplyPct: 0 },
    { slot: 2, poolAddresses: ["poolA"], wallets: ["C", "D", "E"], totalAmount: 200, totalVolume: 100, holdingPct: 8, tradeCount: 3, buyCount: 2, sellCount: 1, supplyPct: 3, soldSupplyPct: 0.5 },
  ];
  const testInsiders = [
    { wallet: "I1", receivedFrom: "Deployer", depth: 1, amount: 500, blockTime: 1000, holdingPct: 3 },
    { wallet: "I2", receivedFrom: "I1", depth: 2, amount: 200, blockTime: 1100, holdingPct: 1 },
  ];
  const testSnipers = [
    { wallet: "S1", buyTime: 1000, delayMs: 500, amount: 100, volumeUsd: 50, holdingPct: 2, supplyPct: 1.5 },
    { wallet: "S2", buyTime: 1100, delayMs: 600, amount: 200, volumeUsd: 100, holdingPct: 3, supplyPct: 2.5 },
  ];
  const analytics = getBundleAnalytics(testBundles, testInsiders, testSnipers);
  assert(analytics.totalBundles === 2, "totalBundles should be 2");
  assert(analytics.bundledWallets === 5, "bundledWallets should be 5 (A,B,C,D,E)");
  assert(analytics.bundledHoldingPct === 13, "bundledHoldingPct should be 13");
  assert(analytics.totalInsiders === 2, "totalInsiders should be 2");
  assert(analytics.insiderHoldingPct === 4, "insiderHoldingPct should be 4");
  assert(analytics.maxInsiderDepth === 2, "maxInsiderDepth should be 2");
  assert(analytics.totalSnipers === 2, "totalSnipers should be 2");
  assert(analytics.sniperHoldingPct === 5, "sniperHoldingPct should be 5 (2+3)");
  assert(analytics.snipersSupplyPct === 4, "snipersSupplyPct should be 4 (1.5+2.5)");

  // -------------------------------------------------------------------------
  // Test: computeBundleAnalytics (bundles only, with per-pool grouping)
  // -------------------------------------------------------------------------
  const bundleAnalytics = computeBundleAnalytics(testBundles);
  assert(bundleAnalytics.totalBundles === 2, "computeBundleAnalytics totalBundles should be 2");
  assert(bundleAnalytics.bundledWallets === 5, "computeBundleAnalytics bundledWallets should be 5");
  assert(bundleAnalytics.bundledHoldingPct === 13, "computeBundleAnalytics bundledHoldingPct should be 13");
  assert(bundleAnalytics.bundleTotal === 5, "computeBundleAnalytics bundleTotal should be 5 (2+3)");
  assert(bundleAnalytics.bundleSold === 0.5, "computeBundleAnalytics bundleSold should be 0.5");
  assert(bundleAnalytics.bundleRemaining === 95, "computeBundleAnalytics bundleRemaining should be 95 (100-5)");
  assert(Array.isArray(bundleAnalytics.byPool), "computeBundleAnalytics should have byPool array");
  assert(bundleAnalytics.byPool.length === 1, "computeBundleAnalytics byPool should have 1 pool");
  assert(bundleAnalytics.byPool[0].poolAddress === "poolA", "byPool[0].poolAddress should be poolA");
  assert(bundleAnalytics.byPool[0].bundleCount === 2, "byPool[0].bundleCount should be 2");
  assert(bundleAnalytics.byPool[0].bundleTotal === 5, "byPool[0].bundleTotal should be 5");

  // -------------------------------------------------------------------------
  // Test: computePoolAnalytics (insiders & snipers for one pool)
  // -------------------------------------------------------------------------
  const poolAnalytics = computePoolAnalytics(testInsiders, testSnipers);
  assert(poolAnalytics.totalInsiders === 2, "computePoolAnalytics totalInsiders should be 2");
  assert(poolAnalytics.insiderHoldingPct === 4, "computePoolAnalytics insiderHoldingPct should be 4");
  assert(poolAnalytics.maxInsiderDepth === 2, "computePoolAnalytics maxInsiderDepth should be 2");
  assert(poolAnalytics.totalSnipers === 2, "computePoolAnalytics totalSnipers should be 2");
  assert(poolAnalytics.sniperHoldingPct === 5, "computePoolAnalytics sniperHoldingPct should be 5");
  assert(poolAnalytics.snipersSupplyPct === 4, "computePoolAnalytics snipersSupplyPct should be 4 (1.5+2.5)");

  console.log("Bundle Checker module tests: PASS");
})().catch((e) => {
  console.error("Bundle Checker module tests: FAIL");
  console.error(e);
  process.exit(1);
});
