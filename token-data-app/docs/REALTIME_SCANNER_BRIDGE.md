# Real-Time Scanner Bridge Architecture

## Overview

This document describes the architecture for integrating scanner data with real-time WebSocket updates from SolanaTracker. The goal is to enrich incoming real-time transactions with scanner context (sniper/insider/whale/KOL classification) and keep scanner data up-to-date with live events.

---

## Data Flow Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           INITIAL SCAN PHASE                                │
└─────────────────────────────────────────────────────────────────────────────┘

  Client Request                Scanner Service              Scan Cache
       │                              │                          │
       │  POST /scanner/scan          │                          │
       ├─────────────────────────────>│                          │
       │                              │                          │
       │                              │  Execute 9 Modules       │
       │                              │  (bundle, top-holders,   │
       │                              │   early-buyers, etc.)    │
       │                              │                          │
       │                              │  Store Results           │
       │                              ├─────────────────────────>│
       │                              │                          │
       │  Return scan results         │                          │
       │<─────────────────────────────│                          │
       │                              │                          │


┌─────────────────────────────────────────────────────────────────────────────┐
│                         REAL-TIME UPDATE PHASE                              │
└─────────────────────────────────────────────────────────────────────────────┘

  SolanaTracker WS          Update Handlers        Scanner Bridge        Frontend
       │                          │                      │                   │
       │  transaction event       │                      │                   │
       ├─────────────────────────>│                      │                   │
       │                          │                      │                   │
       │                          │  Enrich transaction  │                   │
       │                          ├─────────────────────>│                   │
       │                          │                      │                   │
       │                          │                      │  Lookup wallet    │
       │                          │                      │  in scan cache    │
       │                          │                      │                   │
       │                          │  Enriched tx with    │                   │
       │                          │  wallet tags         │                   │
       │                          │<─────────────────────│                   │
       │                          │                      │                   │
       │                          │  Broadcast enriched tx                   │
       │                          ├──────────────────────────────────────────>│
       │                          │                      │                   │
       │  snipers/insiders event  │                      │                   │
       ├─────────────────────────>│                      │                   │
       │                          │                      │                   │
       │                          │  Update scan cache   │                   │
       │                          ├─────────────────────>│                   │
       │                          │                      │                   │
```

---

## Data Sources

### SolanaTracker WebSocket Channels

| Channel | Data | Usage |
|---------|------|-------|
| `transaction:{token}` | Individual swap/trade transactions | **Primary** - Enrich with scanner tags |
| `price:{token}` | Price updates | Pass through (no enrichment needed) |
| `holders:{token}` | Holder count changes | Pass through |
| `snipers:{token}` | New sniper detections | **Update** scanner cache |
| `insiders:{token}` | Insider wallet activity | **Update** scanner cache |

### Transaction Event Structure (from SolanaTracker)

```javascript
{
  wallet: "ABC123...",           // Wallet address that made the trade
  type: "buy" | "sell",         // Transaction type
  tokenAmount: 1000000,         // Token amount
  solAmount: 0.5,               // SOL amount
  priceUsd: 0.00001234,         // Price at time of tx
  marketCapUsd: 50000,          // Market cap at time of tx
  signature: "5xYz...",         // Transaction signature
  timestamp: 1702100000000      // Unix timestamp
}
```

---

## Scanner Cache Structure

### Current Scan Data (from `scan-cache-manager.service.js`)

```javascript
{
  tokenAddress: "PUMP123...",
  scanData: {
    // Bundle/Sniper Data
    bundle_data: {
      pools: [{
        snipers: [
          { wallet: "ABC...", amount: 1000, delayMs: 150, holdingPct: 2.5 }
        ],
        insiders: [
          { wallet: "DEF...", amount: 5000, holdingPct: 5.0 }
        ]
      }]
    },
    
    // Whale Wallets
    whale_wallets: {
      wallets: [
        { address: "GHI...", balance: 100000, percentage: 10 }
      ]
    },
    
    // Fresh Wallets
    fresh_wallets: {
      wallets: [
        { address: "JKL...", walletAge: 2, tokenAge: 1 }
      ]
    },
    
    // KOL Wallets
    kol_wallets: {
      wallets: [
        { address: "MNO...", name: "Famous Trader", followers: 50000 }
      ]
    },
    
    // Top Holders
    top_holder_wallets: {
      wallets: [
        { address: "PQR...", balance: 50000, percentage: 5 }
      ]
    },
    
    // Tracked Wallets (user watchlist)
    tracked_wallets: {
      wallets: [
        { address: "STU...", label: "My Wallet" }
      ]
    }
  },
  lastScan: Date.now(),
  isScanning: false
}
```

---

## Wallet Index Design

### Token-Scoped Nested Map with Bit Flags

```javascript
// Memory-efficient wallet classification using bit flags
const WalletFlags = {
  SNIPER:    0b00000001,  // 1
  INSIDER:   0b00000010,  // 2
  WHALE:     0b00000100,  // 4
  FRESH:     0b00001000,  // 8
  KOL:       0b00010000,  // 16
  TOP_HOLDER: 0b00100000, // 32
  TRACKED:   0b01000000,  // 64
  DEV:       0b10000000   // 128
};

// Structure: Map<tokenAddress, Map<walletAddress, flags>>
const walletIndex = new Map();

// Example:
// walletIndex.get("PUMP123").get("ABC...") = 0b00000011 (SNIPER + INSIDER)
```

### Why Token-Scoped?

A wallet can be a sniper on Token A but not on Token B. The classification is **per-token**, not global.

---

## Enriched Transaction Output

### Before Enrichment (raw from SolanaTracker)

```javascript
{
  wallet: "ABC123...",
  type: "buy",
  tokenAmount: 1000000,
  solAmount: 0.5,
  priceUsd: 0.00001234,
  signature: "5xYz..."
}
```

### After Enrichment (sent to frontend)

```javascript
{
  wallet: "ABC123...",
  type: "buy",
  tokenAmount: 1000000,
  solAmount: 0.5,
  priceUsd: 0.00001234,
  signature: "5xYz...",
  
  // Scanner enrichment
  walletTags: {
    isSniper: true,
    isInsider: false,
    isWhale: true,
    isFresh: false,
    isKol: false,
    isTopHolder: true,
    isTracked: false,
    isDev: false
  },
  
  // Optional: Additional context
  walletContext: {
    sniperDelayMs: 150,        // If sniper
    whalePercentage: 10,       // If whale
    kolName: null,             // If KOL
    trackedLabel: null         // If tracked
  }
}
```

---

## Implementation Components

### 1. Scanner Realtime Bridge Service

**File:** `src/services/scanner-realtime-bridge.service.js`

**Responsibilities:**
- Build and maintain wallet index from scan cache
- Provide fast O(1) wallet lookups
- Enrich transactions with scanner tags
- Handle live updates to scanner data

**Key Methods:**

```javascript
class ScannerRealtimeBridgeService {
  // Build index when scan completes
  buildWalletIndex(tokenAddress, scanData)
  
  // Enrich a transaction with scanner tags
  enrichTransaction(tokenAddress, transaction)
  
  // Update index with live sniper/insider data
  handleLiveSniperUpdate(tokenAddress, sniperData)
  handleLiveInsiderUpdate(tokenAddress, insiderData)
  
  // Cleanup when token is unsubscribed
  clearTokenIndex(tokenAddress)
}
```

### 2. Update Handlers Integration

**File:** `src/utils/update-handlers.js`

**Changes:**
- Import scanner bridge service
- Call `enrichTransaction()` in `handleTransactionUpdate()`
- Call update methods in `handleSnipersUpdate()` and `handleInsidersUpdate()`

### 3. Scan Cache Manager Integration

**File:** `src/services/scan-cache-manager.service.js`

**Changes:**
- Emit event when scan completes
- Scanner bridge listens and builds index

---

## Event Flow Details

### Flow 1: Initial Scan → Index Build

```
1. Client calls POST /scanner/scan/{tokenAddress}
2. TokenScannerService executes all 9 modules
3. Results stored in ScanCacheManager
4. ScanCacheManager emits 'scanComplete' event
5. ScannerRealtimeBridge receives event
6. ScannerRealtimeBridge.buildWalletIndex() creates fast lookup map
7. Real-time updates now enrichable
```

### Flow 2: Transaction → Enrichment → Broadcast

```
1. SolanaTracker WS sends transaction event
2. handleTransactionUpdate() receives event
3. Calls ScannerRealtimeBridge.enrichTransaction(token, tx)
4. Bridge looks up wallet in index: O(1)
5. If found: attach walletTags to transaction
6. Broadcast enriched transaction to subscribed clients
```

### Flow 3: Live Sniper/Insider → Cache Update

```
1. SolanaTracker WS sends snipers/insiders event
2. handleSnipersUpdate() or handleInsidersUpdate() receives
3. Calls ScannerRealtimeBridge.handleLiveSniperUpdate(token, data)
4. Bridge updates wallet index with new flags
5. Future transactions will reflect updated classifications
6. Optionally: Broadcast sniper/insider alert to frontend
```

---

## Configuration Options

```javascript
// In config or environment
const BRIDGE_CONFIG = {
  // Whether to include detailed wallet context (not just flags)
  includeWalletContext: true,
  
  // Debounce batch updates to scanner cache (ms)
  batchUpdateDebounceMs: 5000,
  
  // Max wallets to index per token (memory limit)
  maxWalletsPerToken: 10000,
  
  // Auto-cleanup tokens not accessed for X ms
  tokenIndexTtlMs: 30 * 60 * 1000, // 30 minutes
};
```

---

## Memory Considerations

### Estimated Memory Usage

| Component | Per Token | 1000 Tokens |
|-----------|-----------|-------------|
| Wallet Index (1000 wallets) | ~80 KB | ~80 MB |
| Wallet Index (5000 wallets) | ~400 KB | ~400 MB |
| Full Scan Data Cache | ~50 KB | ~50 MB |

### Mitigation Strategies

1. **TTL-based cleanup**: Remove indexes for tokens not accessed recently
2. **Max wallet limit**: Cap indexed wallets per token
3. **Bit flags**: Use 1 byte per wallet instead of object
4. **Lazy indexing**: Only build index when first tx arrives (not on scan complete)

---

## Error Handling

### Scenario: Transaction arrives before scan completes

```javascript
enrichTransaction(tokenAddress, tx) {
  const tokenIndex = this.walletIndex.get(tokenAddress);
  
  if (!tokenIndex) {
    // No scan data yet - return unenriched transaction
    return {
      ...tx,
      walletTags: null,
      enrichmentStatus: 'pending_scan'
    };
  }
  
  // ... normal enrichment
}
```

### Scenario: Scan fails or times out

```javascript
// Transaction still broadcasts, just without enrichment
// Frontend handles walletTags: null gracefully
```

---

## Testing Strategy

### Unit Tests

1. `buildWalletIndex()` - Correctly extracts all wallet types
2. `enrichTransaction()` - Returns correct flags for known wallets
3. `enrichTransaction()` - Returns null tags for unknown wallets
4. `handleLiveSniperUpdate()` - Updates index correctly

### Integration Tests

1. Full flow: Scan → Subscribe → Transaction → Enriched broadcast
2. Live update: Scan → New sniper detected → Index updated
3. Memory: Index cleanup after TTL expiry

### E2E Tests

1. WebSocket client receives enriched transactions
2. Frontend displays correct wallet badges

---

## Future Enhancements

1. **Historical Enrichment**: Enrich past transactions on-demand
2. **Wallet Score**: Aggregate risk score based on flags
3. **Alert System**: Notify when whale/sniper makes large trade
4. **Cross-Token Tracking**: Track wallets across multiple tokens
5. **Persistence**: Store enriched transactions in database

---

## Files to Create/Modify

| File | Action | Description |
|------|--------|-------------|
| `src/services/scanner-realtime-bridge.service.js` | **CREATE** | New bridge service |
| `src/utils/update-handlers.js` | MODIFY | Add enrichment calls |
| `src/services/scan-cache-manager.service.js` | MODIFY | Emit scanComplete event |
| `src/services/websocket-token-updater.service.js` | MODIFY | Initialize bridge on subscribe |
| `tests/scanner-realtime-bridge.test.js` | **CREATE** | Unit tests |

---

## Implementation Order

1. ✅ Create `ScannerRealtimeBridgeService` with wallet index
2. ✅ Add `buildWalletIndex()` method
3. ✅ Add `enrichTransaction()` method
4. ✅ Integrate with `update-handlers.js`
5. ✅ Add live update handlers for snipers/insiders
6. ✅ Add TTL cleanup and memory management
7. ✅ Write tests
8. ✅ Test E2E with real tokens
