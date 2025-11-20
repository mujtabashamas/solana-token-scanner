/**
 * Similar Tokens Module
 *
 * Identifies tokens similar to a reference token via multiple independent search dimensions.
 * Standardized output pattern: { tokens, analytics, analyzed_at }
 *
 * Dimensions Queried (independent /search calls):
 *   - Same creator/deployer
 *   - Symbol match (exact)
 *   - Name partial match
 *   - Market cap range (+/- rangePct)
 *   - Liquidity range (+/- rangePct)
 *   - Creation time window (± creationDaysWindow days)
 *
 * SimilarToken shape (Expected):
 * {
 *   id: string,                // token address
 *   name: string,
 *   symbol: string,
 *   image: string,
 *   age: string,               // human readable (e.g. '3M')
 *   ageInMs: number,
 *   migrated: boolean,
 *   marketCapUsd: number,
 *   liquidityUsd: number,
 *   volume24hUsd: number,
 *   holders: number,
 *   currentPrice: number,
 *   similarity: { score: number, reasons: string[] }
 * }
 *
 * SimilarTokensAnalytics:
 * {
 *   total: number,
 *   averageScore: number,
 *   highSimilarityCount: number,      // score >= 80
 *   mediumSimilarityCount: number,    // 50 <= score < 80
 *   lowSimilarityCount: number,       // score < 50
 * }
 */

const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");

const client = new Client(CONFIG.SOL_TRACKER_API_KEY);

// Internal configuration defaults
const DEFAULT_RANGE_PCT = 0.3; // ±30% for marketCap/liquidity searches
const DEFAULT_CREATION_DAYS_WINDOW = 14; // ±14 days around creation
const DEFAULT_LIMIT = 20;

/**
 * @typedef {Object} SimilarToken
 * @property {string} id
 * @property {string} name
 * @property {string} symbol
 * @property {string} image
 * @property {string} age
 * @property {number} ageInMs
 * @property {boolean} migrated
 * @property {number} marketCapUsd
 * @property {number} liquidityUsd
 * @property {number} volume24hUsd
 * @property {number} holders
 * @property {number} currentPrice
 * @property {{ score: number, reasons: string[] }} similarity
 */

/**
 * @typedef {Object} SimilarTokensAnalytics
 * @property {number} total
 * @property {number} averageScore
 * @property {number} highSimilarityCount
 * @property {number} mediumSimilarityCount
 * @property {number} lowSimilarityCount
 */

/**
 * @typedef {Object} SimilarTokensResult
 * @property {SimilarToken[]} tokens
 * @property {SimilarTokensAnalytics} analytics
 * @property {Date} analyzed_at
 */

/**
 * Create empty standardized result.
 * @returns {SimilarTokensResult}
 */
function createEmptySimilarTokensData() {
  return {
    tokens: [],
    analytics: {
      total: 0,
      averageScore: 0,
      highSimilarityCount: 0,
      mediumSimilarityCount: 0,
      lowSimilarityCount: 0,
    },
    analyzed_at: new Date(),
  };
}

/**
 * Compute analytics summary.
 * @param {SimilarToken[]} tokens
 * @returns {SimilarTokensAnalytics}
 */
function getSimilarTokensAnalytics(tokens) {
  if (!tokens.length) {
    return {
      total: 0,
      averageScore: 0,
      highSimilarityCount: 0,
      mediumSimilarityCount: 0,
      lowSimilarityCount: 0,
    };
  }
  let sum = 0, high = 0, med = 0, low = 0;
  for (const t of tokens) {
    const s = t.similarity?.score || 0;
    sum += s;
    if (s >= 80) high++; else if (s >= 50) med++; else low++;
  }
  return {
    total: tokens.length,
    averageScore: Number((sum / tokens.length).toFixed(2)),
    highSimilarityCount: high,
    mediumSimilarityCount: med,
    lowSimilarityCount: low,
  };
}

/**
 * Fetch tokens from /search endpoint.
 * @param {Object} params - query parameters
 * @returns {Promise<any[]>}
 */
async function searchTokens(params) {
  const apiKey = CONFIG.SOL_TRACKER_API_KEY;
  if (!apiKey) return [];
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    qs.append(k, String(v));
  }
  const url = `https://data.solanatracker.io/search?${qs.toString()}`;
  try {
    const res = await fetch(url, { headers: { 'x-api-key': apiKey } });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.data) ? json.data : [];
  } catch (_) { return []; }
}

/**
 * Build min/max range around a value.
 * @param {number} value
 * @param {number} pct
 * @returns {{min:number,max:number}}
 */
function buildRange(value, pct) {
  if (!value || value <= 0) return { min: undefined, max: undefined };
  const delta = value * pct;
  return { min: Math.max(value - delta, 0), max: value + delta };
}

/**
 * Main similar tokens fetch (standardized result)
 * @param {string} tokenAddress
 * @param {Object} tokenData
 * @param {{ limit?: number, rangePct?: number, creationDaysWindow?: number }} [options]
 * @returns {Promise<SimilarTokensResult>}
 */
async function getSimilarTokens(tokenAddress, tokenData = {}, options = {}) {
  try {
    console.log(`[similar-tokens] Finding similar tokens for ${tokenAddress}`);
    const limit = options.limit || DEFAULT_LIMIT;
    const rangePct = options.rangePct ?? DEFAULT_RANGE_PCT;
    const creationDaysWindow = options.creationDaysWindow || DEFAULT_CREATION_DAYS_WINDOW;

    const tasks = [];
    const reasons = [];

    // Creator / deployer tokens
    const creatorAddress = tokenData.creation?.creator || tokenData.devAddress || tokenData.deployer || tokenData.creator;
    if (creatorAddress) {
      tasks.push(findTokensByCreator(creatorAddress, tokenAddress));
      reasons.push('Same creator');
    }

    // Symbol exact match search
    if (tokenData.symbol) {
      tasks.push(searchTokens({ symbol: tokenData.symbol, limit: 500 }));
      reasons.push('Symbol match');
    }

    // Name based searches: full name + each qualifying word (>=3 chars)
    if (tokenData.name) {
      const words = tokenData.name.split(/\s+/).filter(Boolean);
      const uniqueWords = Array.from(new Set(words.map(w => w.trim())));
      // Full name search (if longer than 3 chars total)
      const fullName = tokenData.name.trim();
      if (fullName.length >= 3) {
        tasks.push(searchTokens({ query: fullName, limit: 500 }));
        reasons.push('Name similarity');
      }
      // First word retained as legacy 'Name similarity'
      const first = uniqueWords[0];
      if (first && first.length >= 3) {
        tasks.push(searchTokens({ query: first, limit: 500 }));
        reasons.push('Name similarity');
      }
      // Remaining words (excluding first) each as independent word similarity searches
      for (const w of uniqueWords.slice(1)) {
        if (w.length < 3) continue;
        tasks.push(searchTokens({ query: w, limit: 500 }));
        reasons.push(`Name similarity`);
      }
    }

    // Market cap range search
    const mcRange = buildRange(Number(tokenData.marketCapUsd), rangePct);
    if (mcRange.min !== undefined) {
      tasks.push(searchTokens({ minMarketCap: mcRange.min, maxMarketCap: mcRange.max, limit: 500 }));
      reasons.push('Similar market cap');
    }

    // Liquidity range search
    const liqRange = buildRange(Number(tokenData.liquidityUsd), rangePct);
    if (liqRange.min !== undefined) {
      tasks.push(searchTokens({ minLiquidity: liqRange.min, maxLiquidity: liqRange.max, limit: 500 }));
      reasons.push('Similar liquidity');
    }

    // Creation time window search
    const creationTs = tokenData.creation?.timestamp || tokenData.createdAt || tokenData.timestamp;
    if (creationTs) {
      const ts = typeof creationTs === 'number' ? creationTs : new Date(creationTs).getTime();
      if (ts > 0) {
        const windowMs = creationDaysWindow * 24 * 60 * 60 * 1000;
        tasks.push(searchTokens({ minCreatedAt: ts - windowMs, maxCreatedAt: ts + windowMs, limit: 500 }));
        reasons.push('Similar age');
      }
    }

    const results = await Promise.allSettled(tasks);
    const aggregate = [];
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      const reason = reasons[i];
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        aggregate.push(...r.value.map(t => ({ ...processTokenData(t), similarityReason: reason })));
      }
    }

    // Exclude reference token itself
    const filtered = aggregate.filter(t => t.id !== tokenAddress);
    const scored = deduplicateAndScore(filtered);
    scored.sort((a,b) => b.similarity.score - a.similarity.score);
    const finalTokens = scored.slice(0, limit);
    console.log(`[similar-tokens] Found ${finalTokens.length} similar tokens (raw candidates: ${filtered.length})`);
    return { tokens: finalTokens, analytics: getSimilarTokensAnalytics(finalTokens), analyzed_at: new Date() };
  } catch (error) {
    console.error(`[similar-tokens] Error finding similar tokens for ${tokenAddress}:`, error);
    return createEmptySimilarTokensData();
  }
}

/**
 * Finds tokens created by the same developer
 */
async function findTokensByCreator(creatorAddress, excludeToken) {
  try {
    if (!creatorAddress) return [];
    const raw = await searchTokens({ creator: creatorAddress, limit: 500 });

    if (!Array.isArray(raw)) return [];
    return raw
      .filter(t => t.mint && t.mint !== excludeToken);
  } catch (error) {
    console.error("[similar-tokens] Error finding tokens by creator:", error?.message || error);
    return [];
  }
}

/**
 * Processes raw token data into standardized format
 */
function processTokenData(token) {
  const creationTime = token.createdAt;
  const ageInMs = creationTime
    ? Date.now() - new Date(creationTime).getTime()
    : 0;

  return {
    id: token.mint,
    name: token.name || "Unknown",
    symbol: token.symbol || "UNKNOWN",
    image: token.image || "/placeholder.svg",
    age: formatAge(ageInMs),
    ageInMs,
    migrated: token.status === "graduated" || token.graduated || false,
    marketCapUsd: Number(token.marketCapUsd || 0),
    liquidityUsd: Number(token.liquidityUsd || 0),
    volume24hUsd: Number(token.volume_24h || 0),
    holders: token.holders || 0,
    currentPrice: Number(token.priceUsd || 0),
  };
}

/**
 * Formats age in milliseconds to human-readable string
 */
function formatAge(ageInMs) {
  if (ageInMs === 0) return "Unknown";

  const days = Math.floor(ageInMs / (1000 * 60 * 60 * 24));
  const months = Math.floor(days / 30);
  const years = Math.floor(days / 365);

  if (years > 0) return `${years}y`;
  if (months > 0) return `${months}M`;
  if (days > 0) return `${days}d`;

  const hours = Math.floor(ageInMs / (1000 * 60 * 60));
  return `${hours}h`;
}

/**
 * Removes duplicates and calculates similarity scores
 */
function deduplicateAndScore(tokens) {
  const tokenMap = new Map();
  tokens.forEach(token => {
    const id = token.id;
    if (!id) return;
    if (tokenMap.has(id)) {
      const existing = tokenMap.get(id);
      if (token.similarityReason && !existing.similarityReasons.includes(token.similarityReason)) {
        existing.similarityReasons.push(token.similarityReason);
      }
    } else {
      tokenMap.set(id, {
        ...token,
        similarityReasons: token.similarityReason ? [token.similarityReason] : [],
      });
    }
  });

  return Array.from(tokenMap.values()).map(token => {
    const score = calculateSimilarityScore(token);
    return {
      ...token,
      similarity: { score, reasons: token.similarityReasons },
    };
  });
}
function calculateSimilarityScore(token) {
  let score = 0;

  const reasons = token.similarityReasons || [];
  if (reasons.includes('Same creator')) score += 30;
  if (reasons.includes('Symbol match')) score += 10;
  if (reasons.includes('Name similarity')) score += 10;
  if (reasons.includes('Similar market cap')) score += 15; // ratio adjustment below
  if (reasons.includes('Similar liquidity')) score += 15; // ratio adjustment below
  if (reasons.includes('Similar age')) score += 20; // ratio adjustment below

  return score;
}

module.exports = {
  getSimilarTokens,
  findTokensByCreator,
  calculateSimilarityScore,
  deduplicateAndScore,
  createEmptySimilarTokensData,
  getSimilarTokensAnalytics,
  buildRange,
  searchTokens,
};
