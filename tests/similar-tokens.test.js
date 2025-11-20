/*
  Unit tests for Similar Tokens module (offline synthetic)
  - Validate scoring, deduplication, and analytics aggregation
*/

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const {
  calculateSimilarityScore,
  deduplicateAndScore,
  getSimilarTokensAnalytics,
  createEmptySimilarTokensData,
} = require('../src/modules/similar-tokens.module');

// Synthetic reference token
const reference = {
  id: 'REF',
  name: 'Alpha Protocol',
  symbol: 'ALPHA',
  image: '',
  age: '3M',
  ageInMs: 90 * 24 * 60 * 60 * 1000,
  migrated: false,
  marketCapUsd: 1_000_000,
  liquidityUsd: 200_000,
  volume24hUsd: 50_000,
  holders: 5000,
  currentPrice: 1.23,
  similarity: { score: 0, reasons: [] },
};

// Candidate tokens with overlapping reasons
const candidatesRaw = [
  { id: 'T1', name: 'Alpha Finance', symbol: 'ALPHA', marketCapUsd: 950_000, liquidityUsd: 180_000, ageInMs: reference.ageInMs * 0.95, similarityReason: 'Symbol match' },
  { id: 'T1', name: 'Alpha Finance', symbol: 'ALPHA', marketCapUsd: 950_000, liquidityUsd: 180_000, ageInMs: reference.ageInMs * 0.95, similarityReason: 'Similar market cap' }, // duplicate with different reason
  { id: 'T2', name: 'Beta Protocol', symbol: 'BETA', marketCapUsd: 400_000, liquidityUsd: 60_000, ageInMs: reference.ageInMs * 1.1, similarityReason: 'Similar age' },
  { id: 'T3', name: 'Gamma Token', symbol: 'GAM', marketCapUsd: 1_600_000, liquidityUsd: 350_000, ageInMs: reference.ageInMs * 0.4, similarityReason: 'Similar liquidity' },
];

// Enrich minimal fields required by scoring
function expand(raw) {
  return {
    id: raw.id,
    name: raw.name,
    symbol: raw.symbol,
    image: '',
    age: 'X',
    ageInMs: raw.ageInMs,
    migrated: false,
    marketCapUsd: raw.marketCapUsd,
    liquidityUsd: raw.liquidityUsd,
    volume24hUsd: 0,
    holders: 0,
    currentPrice: 0,
    similarityReason: raw.similarityReason,
  };
}

(async () => {
  const expanded = candidatesRaw.map(expand);
  let dedupedScored = deduplicateAndScore(expanded, reference);
  // Sort after scoring (module sorts in main function; here we replicate)
  dedupedScored.sort((a,b) => b.similarity.score - a.similarity.score);

  const t1 = dedupedScored.find(t => t.id === 'T1');
  assert(t1.similarity.reasons.length === 2, 'T1 reasons merge failed');
  for (let i = 1; i < dedupedScored.length; i++) {
    assert(dedupedScored[i-1].similarity.score >= dedupedScored[i].similarity.score, 'Scores not sorted after explicit sort');
  }
  assert(t1.similarity.score <= 100 && t1.similarity.score > 0, 'T1 score out of bounds');
  const analytics = getSimilarTokensAnalytics(dedupedScored);
  assert(analytics.total === dedupedScored.length, 'Analytics total mismatch');
  assert(analytics.averageScore > 0, 'Average score should be > 0');

  const emptyAnalytics = getSimilarTokensAnalytics([]);
  assert(emptyAnalytics.total === 0 && emptyAnalytics.averageScore === 0, 'Empty analytics mismatch');

  console.log('Similar Tokens module unit tests: PASS');
})().catch(e => {
  console.error('Similar Tokens module unit tests: FAIL');
  console.error(e);
  process.exit(1);
});
