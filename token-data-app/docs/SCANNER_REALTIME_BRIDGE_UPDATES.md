# Scanner Realtime Bridge - Complete Documentation

**Changelog from commit `0fd5111` to `0b7e37e`**

This document describes the Scanner Realtime Bridge feature from initial implementation through all subsequent updates.

---

## Summary of Changes

| Commit | Description |
|--------|-------------|
| `0fd5111` | **Initial implementation** - Scanner Realtime Bridge for transaction enrichment |
| `4e2dc45` | Add test output directories to gitignore |
| `7b72229` | Add mock fixtures for scanner bridge tests |
| `dabf101` | Add unit tests for scanner realtime bridge |
| `838b4ac` | Add live websocket tests for scanner realtime bridge |
| `4ec81e3` | Add integration test for scanner bridge with mock transactions |
| `0f127f9` | Add mockTransaction handler for testing transaction enrichment |
| `0b7e37e` | Add isLargeTrade flag and make wallet tags permanent (except top holders) |

---

## Initial Implementation (Commit `0fd5111`)

**Date:** December 12, 2025  
**Files Added:** 5 files, +1,814 lines

### Overview

The Scanner Realtime Bridge connects the Token Scanner module with real-time WebSocket transaction updates. It enriches incoming transactions with wallet classification data from token scans.

### Files Created/Modified

| File | Line Range | Lines Changed | Purpose |
|------|------------|---------------|---------|
| `token-data-app/src/services/scanner-realtime-bridge.service.js` | 1-979 | +979 (new file) | Core bridge service |
| `token-data-app/src/services/scan-cache-manager.service.js` | 1-170 | +170 (new file) | Scan data caching |
| `token-data-app/test/scanner-realtime-bridge.test.js` | 1-609 | +609 (new file) | Unit tests |
| `token-data-app/index.js` | 16-17, 477-480, 631 | +6 | Bridge initialization |
| `token-data-app/src/services/websocket-token-updater.service.js` | 17, 334-336, 365-392, 397-414, 488-500, 514-526, 559-571 | +53/-3 | Bridge integration |

### Core Components

#### 1. Scanner Realtime Bridge Service (`scanner-realtime-bridge.service.js`)

**Key Features:**
- **Wallet Classification Engine**: Enriches transactions with wallet type flags
- **Bi-directional Updates**: Scan data updates real-time view; large trades can trigger rescans
- **Configurable Thresholds**: Environment-variable based configuration

**Wallet Flags (Bit Flags):**
```javascript
const WalletFlags = {
  SNIPER: 1 << 0,      // 1  - Bought in first block
  INSIDER: 1 << 1,     // 2  - Bundled with dev
  WHALE: 1 << 2,       // 4  - Holds > threshold %
  TOP_HOLDER: 1 << 3,  // 8  - In top N holders
  KOL: 1 << 4,         // 16 - Key Opinion Leader
  FRESH: 1 << 5,       // 32 - New wallet
  TRACKED: 1 << 6,     // 64 - Tracked wallet
  DEV: 1 << 7,         // 128 - Developer wallet
  EARLY_BUYER: 1 << 8, // 256 - Early buyer
};
```

**Configuration (Environment Variables):**
```javascript
const BRIDGE_CONFIG = {
  maxWalletsPerToken: parseInt(process.env.BRIDGE_MAX_WALLETS) || 10000,
  whaleThresholdPct: parseFloat(process.env.BRIDGE_WHALE_THRESHOLD_PCT) || 1.0,
  topHoldersCount: parseInt(process.env.BRIDGE_TOP_HOLDERS_COUNT) || 10,
  largeTradePct: parseFloat(process.env.BRIDGE_LARGE_TRADE_PCT) || 0.5,
  largeTradeUsd: parseFloat(process.env.BRIDGE_LARGE_TRADE_USD) || 1000,
  enableBidirectional: process.env.BRIDGE_ENABLE_BIDIRECTIONAL !== "false",
};
```

**Key Methods:**

| Method | Description |
|--------|-------------|
| `processScanResult(tokenAddress, scanData)` | Ingest scan data and build wallet index |
| `enrichTransaction(tokenAddress, transaction)` | Add wallet tags to a transaction |
| `isLargeTrade(transaction, tokenAddress)` | Check if transaction exceeds thresholds |
| `handleTransactionForWhaleUpdate(tokenAddress, transaction)` | Update whale status on large buys |
| `getTokenStats(tokenAddress)` | Get indexed wallet counts by type |
| `clearToken(tokenAddress)` | Remove token from index |

**Wallet Extraction Paths:**
The bridge extracts wallets from various nested structures in scan data:

```javascript
// Snipers from bundle pools
bundle_data.pools[].snipers[] -> wallet addresses

// Top holders
top_holder_wallets.holders[].address

// Fresh wallets
early_buyers.early_buyers[].wallet (where isNewWallet === true)

// Whale wallets
whale_wallets.whale_holders[].address

// KOL wallets
kol_wallets.kol_holders[].address

// Tracked wallets
tracked_wallets.tracked_holders[].address

// Dev wallet
dev_history.current_dev_wallet
```

#### 2. Scan Cache Manager Service (`scan-cache-manager.service.js`)

**Purpose:** Manages cached scan data for tokens with TTL-based expiration.

**Key Features:**
- LRU-like caching with configurable max size
- TTL-based automatic expiration
- Memory-efficient storage

#### 3. WebSocket Integration (`websocket-token-updater.service.js`)

**Modifications (Lines 387-401):**
- Import scanner realtime bridge
- Call `enrichTransaction()` on every incoming transaction
- Call `isLargeTrade()` to detect significant trades
- Call `handleTransactionForWhaleUpdate()` for bi-directional updates

**Transaction Flow:**
```
Solana Tracker WS → Transaction → enrichTransaction() → walletTags added → Broadcast to clients
                                       ↓
                               isLargeTrade() check
                                       ↓
                       handleTransactionForWhaleUpdate() if large
```

---

## Subsequent Updates

### File Changes

### 1. `.gitignore`

**Lines added:** 4 new lines at end of file

```diff
+# Test output files
+test/output/
+token-data-app/test/output/
```

**Purpose:** Exclude test output directories from version control.

---

### 2. `token-data-app/src/services/websocket.service.js`

**Commit:** `0f127f9`  
**Total Lines Modified:** 14, 237-247, 781-846

#### Change 1: Import scanner realtime bridge (Line 14)
```javascript
const { scannerRealtimeBridge } = require("./scanner-realtime-bridge.service");
```

#### Change 2: Add mockTransaction case handler (Lines 237-242)
```javascript
case "mockTransaction":
  // Handle mock transaction for testing - enrich and broadcast
  await handleMockTransactionMessage(clientId, parsedMessage);
  break;
```

#### Change 3: New function `handleMockTransactionMessage` (Lines 781-846)
```javascript
/**
 * Handle mock transaction message (for testing enrichment)
 * @param {string} clientId - Client identifier
 * @param {Object} message - Parsed message with tokenAddress and transaction data
 */
const handleMockTransactionMessage = async (clientId, message) => {
  const { tokenAddress, data } = message;
  const client = clients.get(clientId);

  if (!tokenAddress || !data || !client) {
    client?.ws.send(
      JSON.stringify({
        type: "error",
        message: "Missing tokenAddress or data for mock transaction",
      })
    );
    return;
  }

  try {
    console.log(
      `[TOKEN-SCANNER-WS] Mock transaction from ${clientId} for ${tokenAddress.slice(0, 8)}... wallet: ${data.wallet?.slice(0, 12)}...`
    );

    // Enrich the transaction through the bridge service
    const enrichedTx = scannerRealtimeBridge.enrichTransaction(tokenAddress, data);
    
    console.log(
      `[TOKEN-SCANNER-WS] Enriched mock tx: wallet=${data.wallet?.slice(0, 12)}... tags=${JSON.stringify(enrichedTx.walletTags || {})}`
    );

    // Broadcast to all clients watching this token
    broadcastTransactionUpdate(tokenAddress, enrichedTx);
    console.log(`[TOKEN-SCANNER-WS] Broadcasted mock transaction to clients`);

    // Also send confirmation back to the sender
    client.ws.send(
      JSON.stringify({
        type: "mockTransactionAck",
        tokenAddress,
        wallet: data.wallet,
        enriched: !!enrichedTx.walletTags && Object.values(enrichedTx.walletTags).some(v => v === true),
        timestamp: Date.now(),
      })
    );

  } catch (error) {
    console.error(
      `[TOKEN-SCANNER-WS] Error processing mock transaction from ${clientId}:`,
      error
    );
    client.ws.send(
      JSON.stringify({
        type: "error",
        message: "Failed to process mock transaction",
      })
    );
  }
};
```

**Purpose:** Allow testing of transaction enrichment by sending mock transactions via WebSocket.

---

### 3. `token-data-app/src/services/websocket-token-updater.service.js`

**Commit:** `0b7e37e`  
**Lines Modified:** 387-406 (net +9 lines)

#### Change: Add `isLargeTrade` flag to transactions (Lines 387-406)

**Before:**
```javascript
// Store in cache
storeTransactionInCache(tokenMetadata, enhancedTransaction, tokenAddress);

// Broadcast update
this.broadcastUpdate(
  tokenAddress,
  "transactionUpdate",
  enhancedTransaction
);

// Trigger bi-directional updates if this is a large trade
if (scannerRealtimeBridge.isLargeTrade(transaction, tokenAddress)) {
  scannerRealtimeBridge.handleTransactionForWhaleUpdate(tokenAddress, transaction);
}
```

**After:**
```javascript
// Check if this is a large trade and mark it
const isLargeTrade = scannerRealtimeBridge.isLargeTrade(transaction, tokenAddress);
if (isLargeTrade) {
  enhancedTransaction.isLargeTrade = true;
  
  // Trigger whale status update for large trades
  scannerRealtimeBridge.handleTransactionForWhaleUpdate(tokenAddress, transaction);
}

// Store in cache
storeTransactionInCache(tokenMetadata, enhancedTransaction, tokenAddress);

// Broadcast update
this.broadcastUpdate(
  tokenAddress,
  "transactionUpdate",
  enhancedTransaction
);
```

**Purpose:** 
- Mark large trades with `isLargeTrade: true` in the transaction object
- Move the large trade check before caching/broadcasting so the flag is included
- Large trade thresholds: `> $1,000 USD` OR `> 0.5% of supply`

---

### 4. `token-data-app/src/services/scanner-realtime-bridge.service.js`

**Commit:** `0b7e37e`  
**Lines Modified:** 675-720 (whale status), 737 (comment)

#### Change 1: Make whale status permanent (Lines 675-720)

**Before:**
```javascript
const wasWhale = !!(existing.flags & WalletFlags.WHALE);
const isNowWhale = holdingPct >= BRIDGE_CONFIG.whaleThresholdPct;

if (wasWhale !== isNowWhale) {
  // Status changed - update index
  const newFlags = isNowWhale
    ? existing.flags | WalletFlags.WHALE
    : existing.flags & ~WalletFlags.WHALE;
  
  // ... update and emit events for both promotion AND demotion
}
```

**After:**
```javascript
const wasWhale = !!(existing.flags & WalletFlags.WHALE);
const isNowWhale = holdingPct >= BRIDGE_CONFIG.whaleThresholdPct;

// Only PROMOTE to whale - never demote (flags are permanent once set)
if (!wasWhale && isNowWhale) {
  // Promote to whale
  const newFlags = existing.flags | WalletFlags.WHALE;
  
  // ... update and emit promotion event only
  
} else if (wasWhale) {
  // Already a whale - just update metadata (balance/pct may have changed)
  // Keep all existing flags
}
```

**Purpose:** Whale status is now **permanent** - once a wallet is promoted to whale, it stays a whale forever. Only metadata (balance, percentage) is updated.

#### Change 2: Clarify top holders recalculation comment (Line 737)

**Before:**
```javascript
// Clear old TOP_HOLDER flags
```

**After:**
```javascript
// Clear old TOP_HOLDER flags (top holders are recalculated dynamically)
```

**Purpose:** Clarify that top holder status IS recalculated dynamically (unlike whale which is permanent).

---

### 5. New Test Files

**Commits:** `7b72229`, `dabf101`, `838b4ac`, `4ec81e3`

#### `token-data-app/test/fixtures/mock-scan-data.json`
- **Lines:** 1-167 (167 lines total)
- **Commit:** `7b72229`

Mock token scan data including:
- Token info (name, symbol, decimals, supply)
- Bundle data with snipers and insiders
- Whale wallets
- Fresh wallets
- KOL wallets
- Top holder wallets
- Tracked wallets
- Dev history
- Early buyers

#### `token-data-app/test/fixtures/mock-transactions.json`
- **Lines:** 1-226 (226 lines total)
- **Commit:** `7b72229`

20 mock transactions for testing enrichment:
- Various wallet types (sniper, whale, KOL, insider, fresh, dev, tracked, top holder, early buyer, unknown)
- Mix of buy and sell transactions
- Realistic amounts and timestamps

#### `token-data-app/test/test-scanner-bridge-unit.js`
- **Lines:** 1-329 (329 lines total)
- **Commit:** `dabf101`

Unit test that:
- Loads mock data from fixtures
- Builds wallet index
- Processes transactions through the bridge
- Writes enriched results to output files
- No server required

**Usage:**
```bash
node test/test-scanner-bridge-unit.js
```

#### `token-data-app/test/test-scanner-bridge-live-websocket.js`
- **Lines:** 1-386 (386 lines total)
- **Commit:** `838b4ac`

Live WebSocket test that:
- Connects to running server
- Subscribes to a token
- Tracks transaction enrichment in real-time
- Writes results to output files

**Usage:**
```bash
node test/test-scanner-bridge-live-websocket.js [tokenAddress]
```

#### `token-data-app/test/test-scanner-bridge-live-with-scan.js`
- **Lines:** 1-766 (766 lines total)
- **Commit:** `838b4ac`

Live WebSocket test with scan tracking that:
- Connects to running server
- Subscribes to a token and waits for scan to complete
- Logs wallet counts per category
- Sends mock transactions for testing
- Tracks enrichment rates

**Usage:**
```bash
node test/test-scanner-bridge-live-with-scan.js [tokenAddress] [durationSecs]
```

#### `token-data-app/test/test-scanner-bridge-integration.js`
- **Lines:** 1-676 (676 lines total)
- **Commit:** `4ec81e3`

Integration test that:
- Connects to running server
- Subscribes to a token
- Extracts real wallet addresses from scan data
- Sends mock transactions using real wallets
- Verifies enrichment works correctly
- Reports enrichment rates and tag distributions

**Usage:**
```bash
node test/test-scanner-bridge-integration.js [tokenAddress] [durationMs]
```

**Example:**
```bash
node test/test-scanner-bridge-integration.js 11111111111111111111111111111111 25000
```

---

## Wallet Tag Behavior Summary

| Tag | Permanent? | Notes |
|-----|------------|-------|
| `isSniper` | ✅ Yes | From initial scan |
| `isInsider` | ✅ Yes | From initial scan |
| `isWhale` | ✅ Yes | Promoted dynamically, never demoted |
| `isTopHolder` | ❌ No | Recalculated on each holders update |
| `isKol` | ✅ Yes | From initial scan |
| `isFresh` | ✅ Yes | Detected dynamically, permanent once set |
| `isTracked` | ✅ Yes | From initial scan |
| `isDev` | ✅ Yes | From initial scan |
| `isEarlyBuyer` | ✅ Yes | From initial scan |

---

## Transaction Flags

| Flag | Trigger | Description |
|------|---------|-------------|
| `isLargeTrade` | Trade > $1,000 OR > 0.5% supply | Marks significant transactions |

---

## How to Run Tests

```bash
cd token-data-app

# Unit test (no server needed)
node test/test-scanner-bridge-unit.js

# Integration test (requires running server)
node test/test-scanner-bridge-integration.js 11111111111111111111111111111111 25000
```
