/*
  Unit tests for Tracked Wallets module (offline synthetic)
  - Validate getTrackedWalletStats aggregation logic on synthetic dataset
*/

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const { getTrackedWalletStats } = require('../src/modules/tracked-wallets.module');

  const tracked = [
    { wallet: 'A', supply: 1.1, supplyAmount: 1100000, value: 40000, invested: 30000, realized: 2000, unrealized: 8000, pnl: 10000, roi: 33.33 },
    { wallet: 'B', supply: 0.9, supplyAmount: 900000, value: 25000, invested: 20000, realized: 1000, unrealized: 4000, pnl: 5000, roi: 25 },
    { wallet: 'C', supply: 0.5, supplyAmount: 500000, value: 15000, invested: 18000, realized: 0, unrealized: -3000, pnl: -3000, roi: -16.67 },
  ];

  const stats = getTrackedWalletStats(tracked);

  assert(stats.totalTracked === 3, 'totalTracked mismatch');
  assert(stats.totalSupplyPct === Number((1.1+0.9+0.5).toFixed(4)), 'totalSupplyPct mismatch');
  assert(stats.totalSupplyAmount === Number((1100000+900000+500000).toFixed(2)), 'totalSupplyAmount mismatch');
  assert(stats.totalValue === Number((40000+25000+15000).toFixed(2)), 'totalValue mismatch');
  assert(stats.totalInvested === Number((30000+20000+18000).toFixed(2)), 'totalInvested mismatch');
  assert(stats.totalPnl === Number((10000+5000-3000).toFixed(2)), 'totalPnl mismatch');
  assert(stats.averageROI === Number(((33.33+25-16.67)/3).toFixed(2)), 'averageROI mismatch');
  assert(stats.profitableCount === 2, 'profitableCount mismatch');

  console.log('Tracked Wallets module unit tests: PASS');
})().catch(e => {
  console.error('Tracked Wallets module unit tests: FAIL');
  console.error(e);
  process.exit(1);
});
