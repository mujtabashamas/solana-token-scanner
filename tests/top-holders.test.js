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
