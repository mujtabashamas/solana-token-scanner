/**
 * SolanaTracker API Utilities
 * Centralizes all direct HTTP calls to data.solanatracker.io endpoints
 * to avoid duplication across modules.
 */

const CONFIG = require('../config');

// Base URLs (explicit for clarity; adjust here if domain changes)
const BASE_URL = 'https://data.solanatracker.io';

// Extract reliability config
const {
  API: {
    REQUEST_TIMEOUT_MS,
    MAX_RETRIES,
    BACKOFF_BASE_MS,
    BACKOFF_FACTOR,
  } = {},
} = CONFIG;

function shouldRetry(status, error) {
  if (error) return true; // network/timeout
  if (!status) return true;
  if (status === 429) return true; // rate limiting
  if (status >= 500) return true; // server errors
  return false; // do not retry on 4xx except 429
}

async function resilientFetch(url, options = {}) {
  const apiKey = CONFIG.SOL_TRACKER_API_KEY;
  if (!apiKey) return null;
  let attempt = 0;
  let lastError = null;
  while (attempt <= (MAX_RETRIES || 0)) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS || 8000);
    try {
      const res = await fetch(url, {
        ...options,
        headers: { 'x-api-key': apiKey, ...(options.headers || {}) },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) {
        if (attempt < (MAX_RETRIES || 0) && shouldRetry(res.status)) {
          attempt += 1;
          const backoff = (BACKOFF_BASE_MS || 300) * Math.pow((BACKOFF_FACTOR || 2), attempt - 1);
          await new Promise(r => setTimeout(r, backoff));
          continue;
        }
        return null;
      }
      return await res.json();
    } catch (e) {
      clearTimeout(timeout);
      lastError = e;
      if (attempt < (MAX_RETRIES || 0)) {
        attempt += 1;
        const backoff = (BACKOFF_BASE_MS || 300) * Math.pow((BACKOFF_FACTOR || 2), attempt - 1);
        await new Promise(r => setTimeout(r, backoff));
        continue;
      }
      return null;
    }
  }
  if (lastError) return null;
  return null;
}

/**
 * Perform a GET request with API key handling + timeout/retries.
 * @param {string} pathOrUrl - path fragment (starting with /) or full URL
 * @param {Object} [query] - key/value pairs appended as query string
 * @returns {Promise<any|null>} Parsed JSON or null
 */
async function apiGet(pathOrUrl, query = {}) {
  const apiKey = CONFIG.SOL_TRACKER_API_KEY;
  if (!apiKey) return null;
  let url;
  if (/^https?:/.test(pathOrUrl)) {
    url = new URL(pathOrUrl);
    Object.entries(query).forEach(([k,v]) => { if (v !== undefined && v !== null) url.searchParams.set(k, String(v)); });
  } else {
    url = new URL(BASE_URL + pathOrUrl);
    Object.entries(query).forEach(([k,v]) => { if (v !== undefined && v !== null) url.searchParams.set(k, String(v)); });
  }
  return resilientFetch(url.toString());
}

/**
 * Fetch basic wallet portfolio summary.
 * @param {string} wallet
 * @returns {Promise<Object|null>}
 */
async function fetchWalletBasic(wallet) {
  return apiGet(`/wallet/${wallet}/basic`);
}

/**
 * Fetch token-specific PnL for a wallet.
 * @param {string} wallet
 * @param {string} token
 * @returns {Promise<Object|null>}
 */
async function fetchWalletTokenPnl(wallet, token) {
  return apiGet(`/pnl/${wallet}/${token}`);
}

/**
 * Fetch historical price at a timestamp for a given token (e.g. WSOL).
 * @param {string} tokenMint
 * @param {number} timestampUnix - seconds
 * @returns {Promise<number|null>} price in USD or null
 */
async function fetchPriceAtTimestamp(tokenMint, timestampUnix) {
  const data = await apiGet(`/price/history/timestamp`, { token: tokenMint, timestamp: timestampUnix });
  if (!data || typeof data.price !== 'number') return null;
  return data.price;
}

/**
 * Paginated token holders fetch (unified).
 * @param {string} tokenAddress
 * @param {number} pageLimit
 * @param {number} maxPages
 * @returns {Promise<Array>} holders array
 */
async function fetchTokenHoldersPaginated(tokenAddress, pageLimit = 5000, maxPages = 200) {
  const apiKey = CONFIG.SOL_TRACKER_API_KEY;
  if (!apiKey) return [];
  let cursor = null;
  let page = 0;
  const all = [];
  try {
    while (page < maxPages) {
      const params = { limit: pageLimit };
      if (cursor) params.cursor = cursor;
      const res = await apiGet(`/tokens/${tokenAddress}/holders/paginated`, params);
      if (!res || !Array.isArray(res.accounts)) break;
      all.push(...res.accounts);
      page += 1;
      if (!res.hasMore || !res.cursor) break;
      cursor = res.cursor;
    }
  } catch (e) {
    console.error('[solanatracker-api] Pagination error:', e.message || e);
  }
  return all;
}

/**
 * Fetch top token holders (limited to ~100, non-paginated).
 * Uses /tokens/{token}/holders endpoint.
 * @param {string} tokenAddress
 * @returns {Promise<Array>} holders array (up to 100)
 */
async function fetchTokenHoldersTop(tokenAddress) {
  const res = await apiGet(`/tokens/${tokenAddress}/holders`);
  if (!res) return [];
  if (Array.isArray(res)) return res;
  if (res && Array.isArray(res.accounts)) return res.accounts;
  return [];
}

/**
 * General /search endpoint wrapper.
 * @param {Object} params
 * @returns {Promise<any[]>}
 */
async function searchTokens(params) {
  const data = await apiGet('/search', params);
  if (!data) return [];
  return Array.isArray(data.data) ? data.data : [];
}

/**
 * Fetch token info including creation time.
 * @param {string} tokenAddress
 * @returns {Promise<{ token: any, creationTimestamp: number|null }>}
 */
async function fetchTokenInfo(tokenAddress) {
  const res = await apiGet(`/tokens/${tokenAddress}`);
  if (!res || !res.token) return { token: null, creationTimestamp: null };
  
  // Extract creation timestamp from token.creation.created_time
  const creationTimestamp = res.token?.creation?.created_time || null;
  
  return {
    token: res.token,
    creationTimestamp,
  };
}

module.exports = {
  apiGet,
  fetchWalletBasic,
  fetchWalletTokenPnl,
  fetchPriceAtTimestamp,
  fetchTokenHoldersPaginated,
  fetchTokenHoldersTop,
  searchTokens,
  fetchTokenInfo,
};