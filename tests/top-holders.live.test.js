const { getTopHolders, getHolderStats } = require("../src");
require("dotenv").config();

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

(async () => {
  // Gracefully skip if API key isn't set to avoid false negatives in CI/local
  if (!process.env.SOL_TRACKER_API_KEY) {
    console.log("[LIVE TEST] Skipping: SOL_TRACKER_API_KEY not set.");
    process.exit(0);
  }

  const tokenMint =
    process.env.TEST_TOKEN_MINT || "11111111111111111111111111111111"; // WIF
  const limit = parseInt(process.env.TEST_TOP_HOLDERS_LIMIT || "20", 10);

  console.log(
    `[LIVE TEST] Fetching top holders for ${tokenMint} (limit=${limit})...`
  );

  const holders = await getTopHolders(tokenMint, limit);

  // Basic structure assertions
  assert(holders && typeof holders === "object", "holders should be an object (array)");
  assert(Array.isArray(holders), "holders should be an array");

  // Expect at least 1 holder for a popular token like WIF
  assert(holders.length >= 1, "holders should not be empty");

  // Validate first holder shape
  const h = holders[0];
  assert(
    typeof h.wallet === "string" && h.wallet.length > 20,
    "holder.wallet invalid"
  );
  assert(typeof h.held === "number", "holder.held should be number");
  assert(
    typeof h.holdingPercent === "number" || Number.isNaN(h.holdingPercent) === false,
    "holder.holdingPercent should be number"
  );
  assert(
    typeof h.currentValue === "number",
    "holder.currentValue should be number"
  );
  assert(
    typeof h.rank === "number" && h.rank >= 1,
    "holder.rank should be a positive number"
  );

  const stats = await getHolderStats(holders);

  // Print a small summary for visibility
  const sample = holders.slice(0, Math.min(5, holders.length)).map(
    ({ wallet, holding, held, holdingPercent, currentValue, rank }) => ({
      wallet,
      holding,
      held,
      holdingPercent,
      currentValue,
      rank,
    })
  );
  console.log("[LIVE TEST] Sample holders:", sample);
  console.log("[LIVE TEST] Stats:", stats);

  console.log("Top Holders live integration test: PASS");
})().catch((e) => {
  console.error("Top Holders live integration test: FAIL");
  console.error(e);
  process.exit(1);
});
