const { getWhaleWallets } = require('../src');
require('dotenv').config();

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  if (!process.env.SOL_TRACKER_API_KEY) {
    console.log('[LIVE TEST] Skipping whale wallets: SOL_TRACKER_API_KEY not set.');
    process.exit(0);
  }

  const tokenMint = process.env.TEST_TOKEN_MINT || '11111111111111111111111111111111'; // WIF sample
  console.log(`[LIVE TEST] Fetching whale wallets for ${tokenMint} ...`);

  const result = await getWhaleWallets(tokenMint, undefined, { pageLimit: 10, maxPages: 2 });

  assert(result && typeof result === 'object', 'result should be object');
  assert(Array.isArray(result.wallets), 'result.wallets should be array');
  assert(result.analytics && typeof result.analytics === 'object', 'analytics should be object');

  // Print summary
  console.log('[LIVE TEST] Whale analytics:', result.analytics);
  console.log('[LIVE TEST] Sample whales:', result.wallets.slice(0, 5));

  console.log('Whale Wallets live integration test: PASS');
})().catch(e => {
  console.error('Whale Wallets live integration test: FAIL');
  console.error(e);
  process.exit(1);
});
