const { getFreshWallets } = require("../src");
require("dotenv").config();

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  if (!process.env.SOL_TRACKER_API_KEY) {
    console.log("[LIVE TEST] Skipping: SOL_TRACKER_API_KEY not set.");
    process.exit(0);
  }

  const token = process.env.TEST_TOKEN_ADDRESS || "11111111111111111111111111111111"; // WIF
  if (!token) {
    console.log("[LIVE TEST] Skipping: TEST_TOKEN_ADDRESS not set.");
    process.exit(0);
  }

  const result = await getFreshWallets(token, 7, { pageLimit: 10, maxPages: 2});
  assert(result && typeof result === "object", "result should be an object");
  assert(Array.isArray(result.wallets), "result.wallets should be an array");
  assert(result.analytics && typeof result.analytics === "object", "result.analytics should be an object");
  assert(result.analyzed_at, "result.analyzed_at missing");

  console.log("[LIVE TEST] Fresh wallets sample:", result.wallets.slice(0, 5));
  console.log("[LIVE TEST] Fresh wallets analytics:", result.analytics);
  console.log("Fresh Wallets live integration test: PASS");
})().catch((e) => {
  console.error("Fresh Wallets live integration test: FAIL");
  console.error(e);
  process.exit(1);
});
