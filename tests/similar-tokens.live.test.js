/*
  Live test for Similar Tokens module
  - Executes getSimilarTokens against real API
  NOTE: Requires SOL_TRACKER_API_KEY set in environment.
*/

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const { getSimilarTokens } = require('../src/modules/similar-tokens.module');

  const tokenAddress = process.env.TEST_SIMILAR_TOKEN_ADDRESS || 'So11111111111111111111111111111111111111112'; // SOL wrapped default as placeholder
  const referenceData = {
    name: 'Wrapped SOL',
    symbol: 'SOL',
    creator: '11111111111111111111111111111111',
    marketCapUsd: 1000000000,
    liquidityUsd: 50000000,
    createdAt: Date.now() - (120 * 24 * 60 * 60 * 1000), // ~4 months ago synthetic
  };

  const result = await getSimilarTokens(tokenAddress, referenceData, { limit: 10 });

  // Sample output log (first 3 tokens) for inspection
  const sample = (result.tokens || []).slice(0, 3).map(t => ({
    id: t.id,
    name: t.name,
    symbol: t.symbol,
    marketCapUsd: t.marketCapUsd,
    liquidityUsd: t.liquidityUsd,
    age: t.age,
    holders: t.holders,
    similarity: t.similarity
  }));
  console.log('[LIVE TEST] Similar Tokens sample:', JSON.stringify(sample, null, 2));
  console.log("[LIVE TEST] Similar Tokens analytics:", result.analytics);

  assert(result && result.tokens && Array.isArray(result.tokens), 'Result tokens array missing');
  assert(result.analytics && typeof result.analytics.total === 'number', 'Analytics missing');
  console.log('[LIVE TEST] Similar Tokens module live test: PASS (tokens:', result.tokens.length, ')');
})().catch(e => {
  console.error('Similar Tokens module live test: FAIL');
  console.error(e);
  process.exit(1);
});
