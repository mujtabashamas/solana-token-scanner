/*
  Unit tests for KOL Wallets module (offline synthetic)
  - Validate getKOLWalletStats aggregation logic on synthetic dataset
*/

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const { getKOLWalletStats } = require('../src/modules/kol-wallets.module');

  const kolWallets = [
    {
      wallet: 'WalletA',
      supply: 1.25,
      supplyAmount: 1250000,
      value: 60000,
      invested: 40000,
      realized: 5000,
      unrealized: 15000,
      pnl: 20000,
      roi: 50,
      kolInfo: { winRate: 70, reputation: 'high', verified: true },
    },
    {
      wallet: 'WalletB',
      supply: 0.75,
      supplyAmount: 750000,
      value: 30000,
      invested: 25000,
      realized: 2000,
      unrealized: 3000,
      pnl: 5000,
      roi: 20,
      kolInfo: { winRate: 55, reputation: 'medium', verified: false },
    },
    {
      wallet: 'WalletC',
      supply: 0.5,
      supplyAmount: 500000,
      value: 20000,
      invested: 15000,
      realized: 1000,
      unrealized: 4000,
      pnl: 5000,
      roi: 33.33,
      kolInfo: { winRate: 80, reputation: 'high', verified: false },
    },
  ];

  const stats = getKOLWalletStats(kolWallets);

  assert(stats.totalKOLs === 3, 'totalKOLs mismatch');
  assert(stats.totalSupplyPct === Number((1.25+0.75+0.5).toFixed(4)), 'totalSupplyPct mismatch');
  assert(stats.totalSupplyAmount === Number((1250000+750000+500000).toFixed(2)), 'totalSupplyAmount mismatch');
  assert(stats.totalValue === Number((60000+30000+20000).toFixed(2)), 'totalValue mismatch');
  assert(stats.totalInvested === Number((40000+25000+15000).toFixed(2)), 'totalInvested mismatch');
  assert(stats.totalPnl === Number((20000+5000+5000).toFixed(2)), 'totalPnl mismatch');
  assert(stats.averageROI === Number(((50+20+33.33)/3).toFixed(2)), 'averageROI mismatch');
  assert(stats.highRepCount === 2, 'highRepCount mismatch');
  assert(stats.verifiedCount === 1, 'verifiedCount mismatch');
  assert(stats.averageWinRate === Number(((70+55+80)/3).toFixed(2)), 'averageWinRate mismatch');

  console.log('KOL Wallets module unit tests: PASS');
})().catch(e => {
  console.error('KOL Wallets module unit tests: FAIL');
  console.error(e);
  process.exit(1);
});
