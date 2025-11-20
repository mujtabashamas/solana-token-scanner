const { PublicKey } = require("@solana/web3.js");
const CONFIG = require("../config");

// Helius-only implementation: no fallback to non-archive RPC.
let HELIUS_WARNED = false;

// ------------------------------
// Helius direct transaction API
// ------------------------------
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
    return data.result || null;
  } catch (e) {
    return null;
  }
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
  } catch (_) {}
  return { funded: 0, from: 'Unknown', fromAddress: 'Unknown' };
}

async function heliusFreshScan(walletAddress, maxAgeDays) {
  if (!CONFIG.HELIUS_RPC_URL) {
    if (!HELIUS_WARNED) {
      console.warn('[fresh-wallets] HELIUS_API_KEY missing; cannot classify freshness');
      HELIUS_WARNED = true;
    }
    return null;
  }
  let pubkey;
  try { pubkey = new PublicKey(walletAddress); } catch (e) { return null; }
  const nowSec = Math.floor(Date.now() / 1000);
  const thresholdTimeSec = nowSec - Math.floor(maxAgeDays * 24 * 60 * 60);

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

  // Phase 2: fetch earliest transaction overall (ascending, limit 1) to derive funding + age
  const earliestResult = await heliusRpcRequest('getTransactionsForAddress', [
    walletAddress,
    {
      transactionDetails: 'full',
      sortOrder: 'asc',
      limit: 1
    }
  ]);

  if (!earliestResult || !Array.isArray(earliestResult.data) || earliestResult.data.length === 0) {
    return null; // no transactions at all (could be an unfunded brand-new wallet) treat as not fresh relevance
  }
  const earliestTx = earliestResult.data[0];
  // console.log(earliestTx)
  const blockTime = earliestTx?.blockTime;
  if (!blockTime) return null; // can't classify without time

  // Validate that earliest transaction lies within freshness window (should be since no older tx found)
  if (blockTime < thresholdTimeSec) return null;

  const funding = parseFundingFromHeliusTx(earliestTx, walletAddress);

  const ageInDays = (Date.now() / 1000 - blockTime) / (60 * 60 * 24);
  return {
    funded: funding.funded,
    fromAddress: funding.fromAddress,
    date: new Date(blockTime * 1000).toISOString(),
    ageInDays,
  };
}

/**
 * Assess whether a wallet is "fresh" based on absence of activity before the maxAgeDays threshold.
 * If any signature exists older than the threshold => not fresh (returns null).
 * Otherwise returns funding info from the earliest signature within the threshold window.
 * @param {string} walletAddress
 * @param {number} maxAgeDays
 * @param {{batchLimit?:number,maxBatches?:number}} options
 * @returns {Promise<null|{funded:number,fromAddress:string,date:string,ageInDays:number}>}
 */
async function getFreshWalletFundingData(walletAddress, maxAgeDays) {
  return heliusFreshScan(walletAddress, maxAgeDays);
}

module.exports = {
  getFreshWalletFundingData,
};
