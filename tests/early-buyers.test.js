/*
  Unit tests for Early Buyers (offline, no network)
  - Validate determineStatus rules
  - Validate calculateEarlyBuyerStats aggregation
*/

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

(async () => {
  const {
    determineStatus,
    calculateEarlyBuyerStats,
  } = require("../src/modules/early-buyers.module");

  // --- determineStatus cases ---
  assert(determineStatus(100, 0, 100, 100) === "hold", "hold case failed");
  assert(
    determineStatus(0, 50, 0, 100) === "sellAll",
    "sellAll case failed"
  );
  assert(
    determineStatus(50, 50, 100, 100) === "soldPart",
    "soldPart case failed"
  );
  assert(
    determineStatus(150, 50, 150, 100) === "gotMore",
    "gotMore case failed"
  );

  // --- stats aggregation ---
  const buyers = [
    { status: "hold", totalInvested: 100, sold: 0, soldUsd: 0, held: 50, holding: 50, currentValue: 200 },
    { status: "sellAll", totalInvested: 150, sold: 150, soldUsd: 300, held: 0, holding: 0, currentValue: 0 },
    { status: "soldPart", totalInvested: 200, sold: 50, soldUsd: 150, held: 50, holding: 50, currentValue: 120 },
    { status: "gotMore", totalInvested: 50, sold: 10, soldUsd: 30, held: 90, holding: 90, currentValue: 180 },
  ];

  const stats = calculateEarlyBuyerStats(buyers);
  assert(stats.hold === 1, "hold count mismatch");
  assert(stats.soldPart === 1, "soldPart count mismatch");
  assert(stats.gotMore === 1, "gotMore count mismatch");
  assert(stats.sellAll === 1, "sellAll count mismatch");
  assert(stats.totalBought === 4, "totalBought mismatch");
  assert(stats.totalBoughtValue === 500, "totalBoughtValue mismatch");
  assert(stats.totalSold === 3, "totalSold mismatch (sold>0) ");
  assert(stats.totalSoldValue === 480, "totalSoldValue mismatch");
  assert(stats.totalHeld === 3, "totalHeld mismatch (held>0)");
  assert(stats.totalHeldValue === 190, "totalHeldValue mismatch");
  assert(stats.totalHolding === 3, "totalHolding mismatch (holding>0)");
  assert(stats.totalHoldingValue === 500, "totalHoldingValue mismatch");

  console.log("Early Buyers module tests: PASS");
})().catch((e) => {
  console.error("Early Buyers module tests: FAIL");
  console.error(e);
  process.exit(1);
});
