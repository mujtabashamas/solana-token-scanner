const { getBundleAnalysis } = require("../src/modules/bundle-checker.module");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  if (!process.env.SOL_TRACKER_API_KEY) {
    console.log("[LIVE TEST] Skipping: SOL_TRACKER_API_KEY not set.");
    process.exit(0);
  }

  // Use a known token for testing (WIF or user-provided)
  const token = process.env.TEST_TOKEN_ADDRESS || "11111111111111111111111111111111";

  console.log(`[LIVE TEST] Running bundle analysis for token: ${token}`);

  const result = await getBundleAnalysis(token, {
    bundleMinWallets: 2,
    sniperWindowMs: 60000, // 1 minute window for testing
    insiderMaxDepth: 2,
    tradesMaxPages: 5, // limit for faster test
  });

  // console.log(result)

  // Validate result structure
  assert(result && typeof result === "object", "result should be an object");
  assert(Array.isArray(result.bundles), "result.bundles should be an array");
  assert(Array.isArray(result.pools), "result.pools should be an array");
  assert(result.bundleAnalytics && typeof result.bundleAnalytics === "object", "result.bundleAnalytics should be an object");
  assert(result.analyzed_at instanceof Date, "result.analyzed_at should be Date");

  // Validate bundle analytics structure
  const ba = result.bundleAnalytics;
  assert(typeof ba.totalBundles === "number", "bundleAnalytics.totalBundles should be number");
  assert(typeof ba.bundledWallets === "number", "bundleAnalytics.bundledWallets should be number");
  assert(typeof ba.bundledHoldingPct === "number", "bundleAnalytics.bundledHoldingPct should be number");

  // console.log("\n[LIVE TEST] Bundle Analytics:", JSON.stringify(ba, null, 2));
  console.log(`[LIVE TEST] Bundles found: ${result.bundles.length}`);
  console.log(`[LIVE TEST] Pools analyzed: ${result.pools.length}`);

  // Validate each pool structure
  for (const pool of result.pools) {
    assert(typeof pool.poolAddress === "string", "pool.poolAddress should be string");
    assert(Array.isArray(pool.insiders), "pool.insiders should be an array");
    assert(Array.isArray(pool.snipers), "pool.snipers should be an array");
    assert(typeof pool.totalInsiders === "number", "pool.totalInsiders should be number");
    assert(typeof pool.insiderHoldingPct === "number", "pool.insiderHoldingPct should be number");
    assert(typeof pool.maxInsiderDepth === "number", "pool.maxInsiderDepth should be number");
    assert(typeof pool.totalSnipers === "number", "pool.totalSnipers should be number");
    assert(typeof pool.sniperHoldingPct === "number", "pool.sniperHoldingPct should be number");

    console.log(`\n[LIVE TEST] Pool ${pool.poolAddress}:`);
    console.log(`  - Program: ${pool.program}`);
    console.log(`  - Deployer: ${pool.deployer}`);
    console.log(`  - Insiders: ${pool.insiders.length} (${pool.insiderHoldingPct}% holding)`);
    console.log(`  - Snipers: ${pool.snipers.length} (${pool.sniperHoldingPct}% holding)`);
  }

  if (result.bundles.length > 0) {
    console.log("\n[LIVE TEST] Sample bundle:", JSON.stringify(result.bundles[0], null, 2));
  }
  if (result.pools.length > 0 && result.pools[0].insiders.length > 0) {
    console.log("[LIVE TEST] Sample insider:", JSON.stringify(result.pools[0].insiders[0], null, 2));
  }
  if (result.pools.length > 0 && result.pools[0].snipers.length > 0) {
    console.log("[LIVE TEST] Sample sniper:", JSON.stringify(result.pools[0].snipers[0], null, 2));
  }

  // Write full result to text file
  const outputPath = path.join(__dirname, "bundle-checker-result.json");
  const outputData = {
    ...result,
    analyzed_at: result.analyzed_at.toISOString(),
  };
  fs.writeFileSync(outputPath, JSON.stringify(outputData, null, 2), "utf-8");
  console.log(`\n[LIVE TEST] Full result written to: ${outputPath}`);

  console.log("\nBundle Checker live integration test: PASS");
})().catch((e) => {
  console.error("Bundle Checker live integration test: FAIL");
  console.error(e);
  process.exit(1);
});
