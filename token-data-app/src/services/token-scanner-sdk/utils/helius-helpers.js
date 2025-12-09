const { PublicKey } = require("@solana/web3.js");
const CONFIG = require("../config");

// Helius-only implementation: no fallback to non-archive RPC.
let HELIUS_WARNED = false;

// ------------------------------
// Helius direct transaction API
// ------------------------------

/**
 * Make a JSON-RPC request to Helius enhanced API.
 * @param {string} method - RPC method name
 * @param {any[]} params - RPC parameters
 * @returns {Promise<any|null>} Result or null on error
 */
async function heliusRpcRequest(method, params) {
  if (!CONFIG.HELIUS_RPC_URL) return null;
  try {
    const res = await fetch(CONFIG.HELIUS_RPC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.error) {
      console.error(`[helius] API error: ${data.error.message}`);
      return null;
    }
    return data.result ?? null;
  } catch (e) {
    console.error(`[helius] Request error: ${e.message}`);
    return null;
  }
}

/**
 * Fetch wallet transactions via Helius enhanced API (getTransactionsForAddress).
 * Paginates automatically when limit > 100 (Helius max per request).
 * @param {string} wallet - Wallet address
 * @param {{ sortOrder?: 'asc'|'desc', limit?: number, beforeBlockTime?: number, afterBlockTime?: number }} opts
 * @returns {Promise<any[]>} Array of transactions
 */
async function fetchWalletTransactions(wallet, opts = {}) {
  const { sortOrder = "asc", limit = 100, beforeBlockTime, afterBlockTime } = opts;
  const HELIUS_MAX_LIMIT = 100;
  
  // Build base filters (Helius expects blockTime in seconds)
  const baseFilters = {};
  if (beforeBlockTime) {
    const btSeconds = beforeBlockTime > 1e12 ? Math.floor(beforeBlockTime / 1000) : beforeBlockTime;
    baseFilters.blockTime = { ...(baseFilters.blockTime || {}), lte: btSeconds };
  }
  if (afterBlockTime) {
    const atSeconds = afterBlockTime > 1e12 ? Math.floor(afterBlockTime / 1000) : afterBlockTime;
    baseFilters.blockTime = { ...(baseFilters.blockTime || {}), gte: atSeconds };
  }
  
  const allTransactions = [];
  let remaining = limit;
  let cursor = null;
  
  while (remaining > 0) {
    const pageLimit = Math.min(remaining, HELIUS_MAX_LIMIT);
    const requestParams = {
      transactionDetails: "full",
      sortOrder,
      limit: pageLimit,
      ...(Object.keys(baseFilters).length ? { filters: baseFilters } : {}),
    };
    
    // Helius pagination: pass cursor separately as third element in params array
    const params = cursor ? [wallet, requestParams, cursor] : [wallet, requestParams];
    const result = await heliusRpcRequest("getTransactionsForAddress", params);
    const transactions = Array.isArray(result?.data) ? result.data : [];
    
    if (transactions.length === 0) break;
    
    allTransactions.push(...transactions);
    remaining -= transactions.length;
    
    // Get cursor for next page from response
    cursor = result?.cursor || null;
    
    // If no cursor or we got fewer than requested, no more data available
    if (!cursor || transactions.length < pageLimit) break;
  }
  
  return allTransactions;
}

/**
 * Extract SPL token transfers from Helius transaction data.
 * Uses delta calculation to find recipients (accounts with positive balance change).
 * @param {any[]} txs - Array of Helius transactions
 * @param {string} tokenMint - Token mint address to filter
 * @param {string} senderWallet - Sender wallet to filter transfers from
 * @returns {{ recipient: string, amount: number, blockTime: number }[]}
 */
function extractTokenTransfers(txs, tokenMint, senderWallet) {
  const transfers = [];
  for (const tx of txs) {
    const blockTime = tx.blockTime || 0;
    const tokenBalances = tx.meta?.postTokenBalances || [];
    const preBalances = tx.meta?.preTokenBalances || [];
    
    // Build map of account owner -> delta for this token
    const deltaMap = new Map();
    for (const post of tokenBalances) {
      if (post.mint !== tokenMint) continue;
      const owner = post.owner;
      const postAmt = Number(post.uiTokenAmount?.uiAmount ?? 0);
      deltaMap.set(owner, (deltaMap.get(owner) || 0) + postAmt);
    }
    for (const pre of preBalances) {
      if (pre.mint !== tokenMint) continue;
      const owner = pre.owner;
      const preAmt = Number(pre.uiTokenAmount?.uiAmount ?? 0);
      deltaMap.set(owner, (deltaMap.get(owner) || 0) - preAmt);
    }
    
    // Recipients are those with positive delta (excluding sender)
    for (const [owner, delta] of deltaMap) {
      if (owner === senderWallet) continue;
      if (delta > 0) {
        transfers.push({ recipient: owner, amount: delta, blockTime });
      }
    }
  }
  return transfers;
}

// Parse funding (first inbound system transfer) from a Helius transaction object
function parseFundingFromHeliusTx(tx, walletAddress) {
  // SOL-only: derive inbound lamport increase and its source; ignore tokens.
  try {
    const accountKeys = tx?.transaction?.message?.accountKeys || [];
    const preBalances = tx?.meta?.preBalances || [];
    const postBalances = tx?.meta?.postBalances || [];
    const idx = accountKeys.findIndex(k => k === walletAddress);
    if (idx === -1) return { funded: 0, from: 'Unknown', fromAddress: 'Unknown' };
    const pre = Number(preBalances[idx] || 0);
    const post = Number(postBalances[idx] || 0);
    const diff = post - pre;
    if (diff > 0) {
      let sourceIdx = -1;
      let largestDecrease = 0;
      for (let i = 0; i < preBalances.length; i++) {
        if (i === idx) continue;
        const preI = Number(preBalances[i] || 0);
        const postI = Number(postBalances[i] || 0);
        const delta = preI - postI;
        if (delta > largestDecrease) { largestDecrease = delta; sourceIdx = i; }
      }
      const fundedSol = diff / 1e9;
      return {
        funded: Number(fundedSol.toFixed(9)),
        fromAddress: sourceIdx !== -1 ? accountKeys[sourceIdx] : 'Unknown'
      };
    }
  } catch (err) {
    console.debug('[helius-helpers] parseFundingFromHeliusTx error:', err.message);
  }
  return { funded: 0, from: 'Unknown', fromAddress: 'Unknown' };
}

/**
 * Scan wallet for freshness based on a threshold timestamp.
 * @param {string} walletAddress - Wallet to scan
 * @param {number} thresholdTimestamp - Unix timestamp (seconds). Wallet is fresh if no activity before this time.
 * @returns {Promise<{funded: number, fromAddress: string, date: string, ageInDays: number}|null>}
 */
async function heliusFreshScan(walletAddress, thresholdTimestamp) {
  if (!CONFIG.HELIUS_RPC_URL) {
    if (!HELIUS_WARNED) {
      console.warn('[fresh-wallets] HELIUS_API_KEY missing; cannot classify freshness');
      HELIUS_WARNED = true;
    }
    return null;
  }
  let pubkey;
  try {
    pubkey = new PublicKey(walletAddress);
  } catch (err) {
    console.debug('[helius-helpers] Invalid wallet address:', walletAddress, err.message);
    return null;
  }
  
  // thresholdTimestamp is already in seconds
  const thresholdTimeSec = thresholdTimestamp;

  // Phase 1: explicit query for any transaction strictly older than threshold.
  const olderResult = await heliusRpcRequest('getTransactionsForAddress', [
    walletAddress,
    {
      transactionDetails: 'full',
      sortOrder: 'asc',
      limit: 1,
      filters: { blockTime: { gte: 0, lte: thresholdTimeSec - 1 } }
    }
  ]);

  if (olderResult && Array.isArray(olderResult.data) && olderResult.data.length > 0) {
    return null; // has activity before threshold => not fresh
  }

  // Phase 2: fetch earliest transactions (ascending) to find the funding transaction
  // Look at first 100 transactions to find one with SOL balance increase (max allowed with transactionDetails: 'full')
  const SCAN_LIMIT = 100;
  const earliestResult = await heliusRpcRequest('getTransactionsForAddress', [
    walletAddress,
    {
      transactionDetails: 'full',
      sortOrder: 'asc',
      limit: SCAN_LIMIT
    }
  ]);

  if (!earliestResult || !Array.isArray(earliestResult.data) || earliestResult.data.length === 0) {
    return null; // no transactions at all (could be an unfunded brand-new wallet) treat as not fresh relevance
  }

  const transactions = earliestResult.data;
  const firstTx = transactions[0];
  const blockTime = firstTx?.blockTime;
  if (!blockTime) return null; // can't classify without time

  // Validate that earliest transaction lies within freshness window
  if (blockTime < thresholdTimeSec) return null;

  // Find the first transaction that actually funded the wallet with SOL
  let funding = { funded: 0, fromAddress: 'Unknown' };
  let fundingBlockTime = blockTime;
  
  for (const tx of transactions) {
    const txFunding = parseFundingFromHeliusTx(tx, walletAddress);
    if (txFunding.funded > 0) {
      funding = txFunding;
      fundingBlockTime = tx.blockTime || blockTime;
      break;
    }
  }

  // Calculate age from the first transaction (wallet creation), not funding transaction
  const ageInDays = (Date.now() / 1000 - blockTime) / (60 * 60 * 24);
  
  return {
    funded: funding.funded,
    fromAddress: funding.fromAddress,
    date: new Date(fundingBlockTime * 1000).toISOString(),
    ageInDays,
  };
}

/**
 * Assess whether a wallet is "fresh" based on absence of activity before a threshold.
 * Supports two modes:
 * 1. maxAgeDays - wallet must be younger than X days from now
 * 2. thresholdTimestamp - wallet must not have activity before this Unix timestamp (seconds)
 * 
 * If any signature exists older than the threshold => not fresh (returns null).
 * Otherwise returns funding info from the earliest signature within the threshold window.
 * @param {string} walletAddress
 * @param {{ maxAgeDays?: number, thresholdTimestamp?: number }} options
 * @returns {Promise<null|{funded:number,fromAddress:string,date:string,ageInDays:number}>}
 */
async function getFreshWalletFundingData(walletAddress, options = {}) {
  const { maxAgeDays, thresholdTimestamp } = options;
  
  let thresholdSec;
  if (thresholdTimestamp !== undefined) {
    // Use provided timestamp directly (normalize to seconds if in ms)
    thresholdSec = thresholdTimestamp > 1e12 ? Math.floor(thresholdTimestamp / 1000) : thresholdTimestamp;
  } else if (maxAgeDays !== undefined) {
    // Calculate threshold from maxAgeDays
    const nowSec = Math.floor(Date.now() / 1000);
    thresholdSec = nowSec - Math.floor(maxAgeDays * 24 * 60 * 60);
  } else {
    // No threshold provided - caller should handle this case
    console.warn('[fresh-wallets] getFreshWalletFundingData called without maxAgeDays or thresholdTimestamp');
    return null;
  }
  
  return heliusFreshScan(walletAddress, thresholdSec);
}

module.exports = {
  heliusRpcRequest,
  fetchWalletTransactions,
  extractTokenTransfers,
  parseFundingFromHeliusTx,
  getFreshWalletFundingData,
};
