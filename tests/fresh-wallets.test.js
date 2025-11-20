const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const { getFreshWalletStats } = require("../src/modules/fresh-wallets.module");

  // calculates analytics on synthetic fresh wallets
  const sample = [
    {
      wallet: "WalletA",
      funded: 10,
      fundedUsd: 20,
      from: "SomeSource",
      fromAddress: "SourceA",
      date: new Date().toISOString(),
      ageInDays: 1,
      tokenPosition: { held: 100, value: 50, invested: 30, pnl: 20 },
      transactionCount: 2,
      suspiciousScore: 90,
    },
    {
      wallet: "WalletB",
      funded: 5,
      fundedUsd: 10,
      from: "SomeSource",
      fromAddress: "SourceB",
      date: new Date().toISOString(),
      ageInDays: 2,
      tokenPosition: { held: 50, value: 25, invested: 15, pnl: 10 },
      transactionCount: 1,
      suspiciousScore: 3,
    },
  ];

  const analytics = getFreshWalletStats(sample);

  assert(analytics.totalFreshWallets === 2, "totalFreshWallets should be 2");
  assert(Math.abs(analytics.totalFunded - 15) < 1e-6, "totalFunded mismatch");
  assert(Math.abs(analytics.totalInvested - 45) < 1e-6, "totalInvested mismatch");
  assert(Math.abs(analytics.averageAge - 1.5) < 1e-6, "averageAge mismatch");
  assert(analytics.highSuspicionCount === 1, "highSuspicionCount mismatch");

  const empty = getFreshWalletStats([]);
  assert(empty.totalFreshWallets === 0, "empty totalFreshWallets should be 0");
  assert(empty.totalFunded === 0, "empty totalFunded should be 0");
  assert(empty.totalInvested === 0, "empty totalInvested should be 0");
  assert(empty.averageAge === 0, "empty averageAge should be 0");
  assert(empty.highSuspicionCount === 0, "empty highSuspicionCount should be 0");

  console.log("Fresh Wallets module tests: PASS");
})().catch((e) => {
  console.error("Fresh Wallets module tests: FAIL");
  console.error(e);
  process.exit(1);
});
