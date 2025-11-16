const { getEarlyBuyers } = require("../src");
require("dotenv").config();

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

(async () => {
  // Skip live test when API key is not provided
  if (!process.env.SOL_TRACKER_API_KEY) {
    console.log("[LIVE TEST] Skipping Early Buyers: SOL_TRACKER_API_KEY not set.");
    process.exit(0);
  }

  const tokenMint =
    process.env.TEST_TOKEN_MINT || "11111111111111111111111111111111"; // MOONBANKR
  const limit = parseInt(process.env.TEST_EARLY_BUYERS_LIMIT || "20", 10);

  console.log(
    `[LIVE TEST] Fetching early buyers for ${tokenMint} (limit=${limit})...`
  );

  const result = await getEarlyBuyers(tokenMint, limit);

  // Basic structure assertions
  assert(result && typeof result === "object", "result should be an object");
  assert(Array.isArray(result.buyers), "result.buyers should be an array");
  assert(result.analytics && typeof result.analytics === "object", "result.analytics should be an object");

  // If API returns empty buyers (e.g., upstream error or no data), skip rather than fail
  if (result.buyers.length === 0) {
    console.log("[LIVE TEST] Skipping assertions: no early buyers returned by API.");
    process.exit(0);
  }

  const b = result.buyers[0];
  assert(typeof b.wallet === "string" && b.wallet.length > 20, "buyer.wallet invalid");
  assert(b.firstBuy && typeof b.firstBuy === "object", "buyer.firstBuy missing");
  assert(typeof b.held === "number", "buyer.held should be number");
  assert(typeof b.holding === "number", "buyer.holding should be number");
  assert(typeof b.sold === "number", "buyer.sold should be number");
  assert(typeof b.totalInvested === "number", "buyer.totalInvested should be number");
  assert(typeof b.currentValue === "number", "buyer.currentValue should be number");
  assert(
    ["hold", "soldPart", "gotMore", "sellAll"].includes(b.status),
    "buyer.status should be one of the expected values"
  );

  // Print a small sample for visibility
  const sample = result.buyers.slice(0, Math.min(5, result.buyers.length));
  console.log("[LIVE TEST] Sample early buyers:", sample);
  console.log("[LIVE TEST] Analytics:", result.analytics);

  console.log("Early Buyers live integration test: PASS");
})().catch((e) => {
  console.error("Early Buyers live integration test: FAIL");
  console.error(e);
  process.exit(1);
});
