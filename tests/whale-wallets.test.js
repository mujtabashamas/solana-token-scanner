/*
  Unit tests for Whale Wallets module (offline synthetic)
  - Validate getWhaleWalletStats aggregation logic on synthetic dataset
*/

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const { getWhaleWalletStats } = require('../src/modules/whale-wallets.module');

  // supplyAmount represents raw token units; supplyPct removed, use supply
  const whales = [
    { supply: 1.5, supplyAmount: 1000, value: 50000, invested: 40000, roi: 25, whaleInfo: { portfolioValue: 1000000, tier: 'mega', tokenCount: 40, avgPositionSize: 25000 }, realized: 5000, unrealized: 10000, pnl: 15000 },
    { supply: 0.75, supplyAmount: 500, value: 25000, invested: 20000, roi: 15, whaleInfo: { portfolioValue: 600000, tier: 'large', tokenCount: 30, avgPositionSize: 20000 }, realized: 2000, unrealized: 3000, pnl: 5000 },
    { supply: 0.5, supplyAmount: 400, value: 20000, invested: 15000, roi: 33.33, whaleInfo: { portfolioValue: 55000, tier: 'medium', tokenCount: 10, avgPositionSize: 5500 }, realized: 500, unrealized: 4500, pnl: 5000 },
  ];

  const stats = getWhaleWalletStats(whales);

  assert(stats.totalWhales === 3, 'totalWhales mismatch');
  assert(stats.megaWhales === 1, 'megaWhales mismatch');
  assert(stats.largeWhales === 1, 'largeWhales mismatch');
  assert(stats.mediumWhales === 1, 'mediumWhales mismatch');
  assert(stats.totalSupplyPct === Number((1.5+0.75+0.5).toFixed(4)), 'totalSupplyPct mismatch');
  assert(stats.totalSupplyAmount === Number((1000+500+400).toFixed(2)), 'totalSupplyAmount mismatch');
  assert(stats.totalValue === Number((50000+25000+20000).toFixed(2)), 'totalValue mismatch');
  assert(stats.totalInvested === Number((40000+20000+15000).toFixed(2)), 'totalInvested mismatch');
  assert(stats.totalPortfolioValue === Number((1000000+600000+55000).toFixed(2)), 'totalPortfolioValue mismatch');
  assert(stats.averageROI === Number(((25+15+33.33)/3).toFixed(2)), 'averageROI mismatch');

  console.log('Whale Wallets module unit tests: PASS');
})().catch(e => {
  console.error('Whale Wallets module unit tests: FAIL');
  console.error(e);
  process.exit(1);
});
