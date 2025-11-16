/*
  Unit tests for Dev History (offline, no network)
  - Validate formatAge formatting
  - Validate getDevStats aggregation
*/

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

(async () => {
  const {
    formatAge,
    getDevStats,
  } = require("../src/modules/dev-history.module");

  // --- formatAge ---
  const threeMonthsMs = 3 * 30 * 24 * 60 * 60 * 1000; // approx 3 months
  const oneYearMs = 365 * 24 * 60 * 60 * 1000;
  assert(formatAge(threeMonthsMs).includes("month"), "formatAge months failed");
  assert(formatAge(oneYearMs).includes("year"), "formatAge years failed");

  // --- getDevStats ---
  const tokens = [
    { migrated: true, isRugged: false, isAbandoned: false, marketCapUsd: 100000, volume24hUsd: 2000 },
    { migrated: false, isRugged: true, isAbandoned: false, marketCapUsd: 50000, volume24hUsd: 500 },
    { migrated: false, isRugged: false, isAbandoned: true, marketCapUsd: 25000, volume24hUsd: 0 },
    { migrated: true, isRugged: false, isAbandoned: false, marketCapUsd: 200000, volume24hUsd: 10000 },
  ];

  const stats = getDevStats(tokens);
  assert(stats.totalTokens === 4, "totalTokens mismatch");
  assert(stats.migratedCount === 2, "migratedCount mismatch");
  assert(stats.ruggedCount === 1, "ruggedCount mismatch");
  assert(stats.abandonedCount === 1, "abandonedCount mismatch");
  assert(stats.successRate === 50, "successRate mismatch (2/4 * 100)");
  assert(stats.averageMarketCap === 93750, "averageMarketCap mismatch");
  assert(stats.totalVolume === 12500, "totalVolume mismatch");

  console.log("Dev History module tests: PASS");
})().catch((e) => {
  console.error("Dev History module tests: FAIL");
  console.error(e);
  process.exit(1);
});
