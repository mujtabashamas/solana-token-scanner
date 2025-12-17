# Scanner Realtime Bridge - Updates Documentation

**Changelog from commit `0fd5111` to `0b7e37e`**

This document describes all updates made to the Scanner Realtime Bridge feature since the initial implementation.

---

## Summary of Changes

| Commit | Description |
|--------|-------------|
| `4e2dc45` | Add test output directories to gitignore |
| `7b72229` | Add mock fixtures for scanner bridge tests |
| `dabf101` | Add unit tests for scanner realtime bridge |
| `838b4ac` | Add live websocket tests for scanner realtime bridge |
| `4ec81e3` | Add integration test for scanner bridge with mock transactions |
| `0f127f9` | Add mockTransaction handler for testing transaction enrichment |
| `0b7e37e` | Add isLargeTrade flag and make wallet tags permanent (except top holders) |

---

## File Changes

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

**Lines modified:** 14, 237-242, 781-846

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

**Lines modified:** 387-401

#### Change: Add `isLargeTrade` flag to transactions (Lines 387-401)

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

**Lines modified:** 675-720, 737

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

#### `token-data-app/test/fixtures/mock-scan-data.json` (167 lines)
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

#### `token-data-app/test/fixtures/mock-transactions.json` (226 lines)
20 mock transactions for testing enrichment:
- Various wallet types (sniper, whale, KOL, insider, fresh, dev, tracked, top holder, early buyer, unknown)
- Mix of buy and sell transactions
- Realistic amounts and timestamps

#### `token-data-app/test/test-scanner-bridge-unit.js` (329 lines)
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

#### `token-data-app/test/test-scanner-bridge-live-websocket.js` (386 lines)
Live WebSocket test that:
- Connects to running server
- Subscribes to a token
- Tracks transaction enrichment in real-time
- Writes results to output files

**Usage:**
```bash
node test/test-scanner-bridge-live-websocket.js [tokenAddress]
```

#### `token-data-app/test/test-scanner-bridge-live-with-scan.js` (766 lines)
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

#### `token-data-app/test/test-scanner-bridge-integration.js` (676 lines)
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
