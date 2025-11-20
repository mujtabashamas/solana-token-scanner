const { getKOLWallets } = require('../src');
require('dotenv').config();

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  if (!process.env.SOL_TRACKER_API_KEY) {
    console.log('[LIVE TEST] Skipping KOL wallets: SOL_TRACKER_API_KEY not set.');
    process.exit(0);
  }

  const tokenMint = process.env.TEST_TOKEN_MINT || '11111111111111111111111111111111'; // sample WIF mint
  const kolList = [
    { address: '11111111111111111111111111111111', name: 'Example KOL 1', winRate: 75, reputation: 'high', verified: true },
    { address: '11111111111111111111111111111111', name: 'Example KOL 2', winRate: 68, reputation: 'medium', verified: false },
  ];

  console.log(`[LIVE TEST] Fetching KOL wallets for ${tokenMint} ...`);
  const result = await getKOLWallets(tokenMint, kolList, { pageLimit: 10, maxPages: 3 });

  assert(result && typeof result === 'object', 'result should be object');
  assert(Array.isArray(result.wallets), 'result.wallets should be array');
  assert(result.analytics && typeof result.analytics === 'object', 'analytics should be object');

  console.log('[LIVE TEST] KOL analytics:', result.analytics);
  console.log('[LIVE TEST] Sample KOL wallets:', result.wallets.slice(0, 5));

  console.log('KOL Wallets live integration test: PASS');
})().catch(e => {
  console.error('KOL Wallets live integration test: FAIL');
  console.error(e);
  process.exit(1);
});
