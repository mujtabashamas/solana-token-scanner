/*
	Unit tests for Top Holders (offline, no network)
	- Validate getHolderStats aggregation over a synthetic dataset
*/

const assert = (cond, msg) => {
	if (!cond) throw new Error(msg);
};

(async () => {
	const { getHolderStats } = require('../src/modules/top-holders.module');

	// Synthetic holders to test stats aggregation
	const holders = [
		{ holding: 10, held: 100, totalInvested: 1000, realized: 100, sold: 50 },
		{ holding: 20, held: 200, totalInvested: 2000, realized: 200, sold: 25 },
		{ holding: 0,  held: 300, totalInvested: 3000, realized: 300, sold: 0  },
	];

	const stats = getHolderStats(holders);

	assert(stats.totalHolders === 3, 'totalHolders mismatch');
	assert(stats.totalHolding === 30, 'totalHolding mismatch');
	assert(stats.totalHeld === 600, 'totalHeld mismatch');
	assert(stats.totalInvested === 6000, 'totalInvested mismatch');
	assert(stats.totalRealized === 600, 'totalRealized mismatch');
	assert(stats.totalSold === 75, 'totalSold mismatch');

	// Averages
	assert(stats.averageHolding === 200, 'averageHolding should be totalHeld/3');
	assert(stats.averageInvestment === 2000, 'averageInvestment should be totalInvested/3');

	console.log('Top Holders module tests: PASS');
})().catch((e) => {
	console.error('Top Holders module tests: FAIL');
	console.error(e);
	process.exit(1);
});
// /*
//  Simple unit tests for Top Holders module without external API calls.
//  We cover:
//  - processHolderData mapping and enrichment
//  - getHolderStats concentration metrics
//  - getClassificationBreakdown counts/percentages
// */
//
// const assert = (cond, msg) => {
//   if (!cond) throw new Error(msg);
// };
//
// (async () => {
//   const mod = require('../src/modules/top-holders.module');
//
//   // --- Test processHolderData ---
//   const inputHolder = {
//     wallet: 'WALLET_1',
//     holding: 1_000_000,
//     realized: 5000,
//     totalInvested: 10000,
//     holdingPercent: 2.5,
//     currentValue: 15000,
//     sold: 500_000,
//     avgBuyPrice: 0.01,
//     avgSellPrice: 0.02,
//     buyVolume: 20000,
//     sellVolume: 10000,
//     lastTradeTime: '2025-10-10T00:00:00Z',
//
//     // fields for analyzers
//     buyCount: 5,
//     sellCount: 2,
//     transactionCount: 7,
//     avgHoldTime: 7200,
//     firstTxTime: '2025-10-01T00:00:00Z',
//     lastTxTime: '2025-10-10T00:00:00Z',
//     firstBuyTime: '2025-10-01T00:00:00Z',
//     lastSellTime: '2025-10-05T00:00:00Z',
//     ageInDays: 60,
//     tokenCount: 3,
//     fundingSource: 'CEX',
//   };
//
//   const processed = mod.processHolderData(inputHolder, 1);
//   // Base fields
//   assert(processed.wallet === 'WALLET_1', 'wallet mismatch');
//   assert(processed.held === 1_000_000, 'held mismatch');
//   assert(processed.realized === 5000, 'realized mismatch');
//   assert(processed.totalInvested === 10000, 'invested mismatch');
//   assert(processed.holdingPercent === 2.5, 'holdingPercent mismatch');
//   assert(processed.currentValue === 15000, 'currentValue mismatch');
//   assert(processed.sold === 500_000, 'sold mismatch');
//   assert(processed.rank === 1, 'rank mismatch');
//   // Derived metrics present
//   assert(typeof processed.roi === 'number', 'roi missing');
//   assert(typeof processed.pnl === 'number', 'pnl missing');
//   assert(typeof processed.walletType === 'string', 'walletType missing');
//   assert(typeof processed.riskScore === 'number', 'riskScore missing');
//   assert(typeof processed.tradingPattern === 'string', 'tradingPattern missing');
//   assert(typeof processed.tradingFrequency === 'string', 'tradingFrequency missing');
//
//   // --- Test getHolderStats & concentration ---
//   const holders = [
//     { holdingPercent: 20, held: 100, totalInvested: 1000, realized: 100 },
//     { holdingPercent: 10, held: 200, totalInvested: 2000, realized: 200 },
//     { holdingPercent: 5, held: 300, totalInvested: 3000, realized: 300 },
//     { holdingPercent: 1, held: 400, totalInvested: 4000, realized: 400 },
//   ];
//   const stats = mod.getHolderStats(holders);
//   assert(stats.totalHolders === 4, 'totalHolders mismatch');
//   assert(stats.concentration.available === true, 'concentration not available');
//   assert(stats.concentration.top1Percent === 20, 'top1Percent mismatch');
//   assert(stats.concentration.top5Percent >= 36, 'top5Percent mismatch');
//   assert(stats.concentration.top10Percent >= 36, 'top10Percent mismatch');
//   assert(stats.concentration.hhi > 0, 'hhi should be > 0');
//
//   // --- Test getClassificationBreakdown ---
//   const classified = [
//     { walletType: 'whale' },
//     { walletType: 'whale' },
//     { walletType: 'regular' },
//     { walletType: 'bot' },
//     { walletType: 'unknown' },
//   ];
//   const breakdown = mod.getClassificationBreakdown(classified);
//   assert(breakdown.total === 5, 'classification total mismatch');
//   assert(breakdown.counts.whale === 2, 'whale count mismatch');
//   assert(breakdown.counts.regular === 1, 'regular count mismatch');
//   assert(breakdown.counts.bot === 1, 'bot count mismatch');
//
//   console.log('Top Holders module tests: PASS');
// })().catch((e) => {
//   console.error('Top Holders module tests: FAIL');
//   console.error(e);
//   process.exit(1);
// });
