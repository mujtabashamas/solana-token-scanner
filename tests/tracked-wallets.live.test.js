const { getTrackedWallets } = require('../src');
require('dotenv').config();

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  if (!process.env.SOL_TRACKER_API_KEY) {
    console.log('[LIVE TEST] Skipping tracked wallets: SOL_TRACKER_API_KEY not set.');
    process.exit(0);
  }

  const tokenMint = process.env.TEST_TOKEN_MINT || '11111111111111111111111111111111'; // sample WIF mint
  const trackedList = [
    { address: '11111111111111111111111111111111', label: 'Watch A' },
    { address: '11111111111111111111111111111111', label: 'Watch B' },
  ];

  console.log(`[LIVE TEST] Fetching tracked wallets for ${tokenMint} ...`);
  const result = await getTrackedWallets(tokenMint, trackedList, { pageLimit: 10, maxPages: 3 });

  assert(result && typeof result === 'object', 'result should be object');
  assert(Array.isArray(result.wallets), 'result.wallets should be array');
  assert(result.analytics && typeof result.analytics === 'object', 'analytics should be object');

  console.log('[LIVE TEST] Tracked analytics:', result.analytics);
  console.log('[LIVE TEST] Sample tracked wallets:', result.wallets.slice(0, 5));

  console.log('Tracked Wallets live integration test: PASS');
})().catch(e => {
  console.error('Tracked Wallets live integration test: FAIL');
  console.error(e);
  process.exit(1);
});
