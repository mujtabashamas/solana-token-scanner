# Real-Time Scanner Bridge Architecture

## Overview

This document describes the architecture for integrating scanner data with real-time WebSocket updates from SolanaTracker. The system provides **bi-directional data flow**:

1. **Enrichment (Scanner → Real-time)**: Tag incoming transactions with wallet classifications from all 9 scanner modules
2. **Updates (Real-time → Scanner)**: Update scanner cache based on live events (new snipers, holder changes, etc.)

---

## Module Coverage Matrix

| Module | Enriches Transactions? | Updates from Real-time? | Details |
|--------|------------------------|------------------------|---------|
| **bundle-checker** | ✅ Yes | ✅ Yes | Sniper/insider tags; update from `snipers`/`insiders` channels |
| **top-holders** | ✅ Yes | ✅ Yes | Top holder tag; recalculate on large trades |
| **whale-wallets** | ✅ Yes | ✅ Yes | Whale tag; promote/demote based on trade size |
| **fresh-wallets** | ✅ Yes | ⚠️ Partial | Fresh wallet tag; can detect new fresh wallets |
| **kol-wallets** | ✅ Yes | ❌ No | KOL tag + name/followers; static data |
| **tracked-wallets** | ✅ Yes | ❌ No | User watchlist tag + label; managed separately |
| **early-buyers** | ✅ Yes | ⚠️ Partial | Early buyer tag; detect if token still young |
| **dev-history** | ✅ Yes | ❌ No | Dev wallet tag; static after scan |
| **similar-tokens** | ❌ No | ❌ No | Token-level data, not wallet-level |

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
│                    BI-DIRECTIONAL REAL-TIME FLOW                            │
└─────────────────────────────────────────────────────────────────────────────┘

                                   ENRICHMENT FLOW (Scanner → Real-time)
                                   =====================================
  SolanaTracker WS          Update Handlers        Scanner Bridge        Frontend
       │                          │                      │                   │
       │  transaction event       │                      │                   │
       ├─────────────────────────>│                      │                   │
       │                          │  Enrich transaction  │                   │
       │                          ├─────────────────────>│                   │
       │                          │                      │  Lookup wallet    │
       │                          │                      │  (all 8 modules)  │
       │                          │  Enriched tx with    │                   │
       │                          │  ALL wallet tags     │                   │
       │                          │<─────────────────────│                   │
       │                          │  Broadcast enriched tx                   │
       │                          ├──────────────────────────────────────────>│


                                   UPDATE FLOW (Real-time → Scanner)
                                   ==================================
  SolanaTracker WS          Update Handlers        Scanner Bridge      Scan Cache
       │                          │                      │                   │
       │  snipers event           │                      │                   │
       ├─────────────────────────>│  Update sniper index │                   │
       │                          ├─────────────────────>│                   │
       │                          │                      │  Add new snipers  │
       │                          │                      ├──────────────────>│
       │                          │                      │                   │
       │  large trade event       │                      │                   │
       ├─────────────────────────>│  Check whale status  │                   │
       │                          ├─────────────────────>│                   │
       │                          │                      │  Promote/demote   │
       │                          │                      │  whale status     │
       │                          │                      ├──────────────────>│
       │                          │                      │                   │
       │  holders change          │                      │                   │
       ├─────────────────────────>│  Recalc top holders  │                   │
       │                          ├─────────────────────>│                   │
       │                          │                      │  Update rankings  │
       │                          │                      ├──────────────────>│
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
  SNIPER:      0b00000001,  // 1  - From bundle-checker
  INSIDER:     0b00000010,  // 2  - From bundle-checker
  WHALE:       0b00000100,  // 4  - From whale-wallets
  FRESH:       0b00001000,  // 8  - From fresh-wallets
  KOL:         0b00010000,  // 16 - From kol-wallets
  TOP_HOLDER:  0b00100000,  // 32 - From top-holders
  TRACKED:     0b01000000,  // 64 - From tracked-wallets
  DEV:         0b10000000,  // 128 - From dev-history
  EARLY_BUYER: 0b100000000, // 256 - From early-buyers
};

// Structure: Map<tokenAddress, Map<walletAddress, {flags, metadata}>>
const walletIndex = new Map();

// Example entry:
// walletIndex.get("PUMP123").get("ABC...") = {
//   flags: 0b00100011,  // SNIPER + INSIDER + TOP_HOLDER
//   metadata: {
//     sniperDelayMs: 150,
//     insiderHoldingPct: 5.0,
//     topHolderRank: 3,
//     topHolderPct: 8.5,
//     kolName: null,
//     kolFollowers: null,
//     trackedLabel: null,
//     earlyBuyerBlock: null,
//     whaleBalance: null,
//     whalePct: null
//   }
// }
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
  
  // Scanner enrichment - ALL modules
  walletTags: {
    isSniper: true,
    isInsider: false,
    isWhale: true,
    isFresh: false,
    isKol: false,
    isTopHolder: true,
    isTracked: false,
    isDev: false,
    isEarlyBuyer: true
  },
  
  // Detailed context from each module
  walletContext: {
    // From bundle-checker
    sniperDelayMs: 150,
    insiderHoldingPct: null,
    
    // From whale-wallets
    whaleBalance: 100000,
    whalePct: 10,
    
    // From top-holders
    topHolderRank: 3,
    topHolderPct: 8.5,
    
    // From kol-wallets
    kolName: null,
    kolFollowers: null,
    
    // From tracked-wallets
    trackedLabel: null,
    
    // From early-buyers
    earlyBuyerBlock: 5,
    earlyBuyerDelayMs: 2500,
    
    // From fresh-wallets
    walletAgeDays: null,
    
    // From dev-history
    isDevWallet: false
  }
}
```

---

## Bi-Directional Update Logic

### Direction 1: Scanner → Transaction Enrichment

When a transaction arrives, we check the wallet against **all 8 wallet-based modules**:

```javascript
enrichTransaction(tokenAddress, tx) {
  const walletData = this.walletIndex.get(tokenAddress)?.get(tx.wallet);
  
  if (!walletData) {
    return { ...tx, walletTags: null, enrichmentStatus: 'unknown_wallet' };
  }
  
  const { flags, metadata } = walletData;
  
  return {
    ...tx,
    walletTags: {
      isSniper: !!(flags & WalletFlags.SNIPER),
      isInsider: !!(flags & WalletFlags.INSIDER),
      isWhale: !!(flags & WalletFlags.WHALE),
      isFresh: !!(flags & WalletFlags.FRESH),
      isKol: !!(flags & WalletFlags.KOL),
      isTopHolder: !!(flags & WalletFlags.TOP_HOLDER),
      isTracked: !!(flags & WalletFlags.TRACKED),
      isDev: !!(flags & WalletFlags.DEV),
      isEarlyBuyer: !!(flags & WalletFlags.EARLY_BUYER)
    },
    walletContext: metadata,
    enrichmentStatus: 'enriched'
  };
}
```

### Direction 2: Real-time Events → Scanner Cache Updates

| Event Type | Update Logic | Modules Affected |
|------------|--------------|------------------|
| `snipers` channel | Add new snipers to index | bundle-checker |
| `insiders` channel | Add new insiders to index | bundle-checker |
| Large BUY tx | Check if wallet becomes whale/top-holder | whale-wallets, top-holders |
| Large SELL tx | Check if wallet loses whale/top-holder status | whale-wallets, top-holders |
| New wallet tx | Check if wallet is fresh (< X days old) | fresh-wallets |
| Early tx (young token) | Check if qualifies as early buyer | early-buyers |

#### Update Handler: New Sniper Detection

```javascript
handleSnipersUpdate(tokenAddress, newSnipers) {
  const tokenIndex = this.walletIndex.get(tokenAddress) || new Map();
  
  for (const sniper of newSnipers) {
    const existing = tokenIndex.get(sniper.wallet) || { flags: 0, metadata: {} };
    
    tokenIndex.set(sniper.wallet, {
      flags: existing.flags | WalletFlags.SNIPER,
      metadata: {
        ...existing.metadata,
        sniperDelayMs: sniper.delayMs,
        sniperAmount: sniper.amount
      }
    });
  }
  
  this.walletIndex.set(tokenAddress, tokenIndex);
  
  // Also update scan cache for persistence
  this.scanCacheManager.updateSnipers(tokenAddress, newSnipers);
}
```

#### Update Handler: Whale Status Change

```javascript
handleTransactionForWhaleUpdate(tokenAddress, tx) {
  const { wallet, type, tokenAmount, solAmount } = tx;
  
  // Get current token price and supply
  const tokenData = this.tokenDataCache.get(tokenAddress);
  if (!tokenData) return;
  
  // Calculate new holding after this trade
  const currentHolding = this.getWalletHolding(tokenAddress, wallet);
  const newHolding = type === 'buy' 
    ? currentHolding + tokenAmount 
    : currentHolding - tokenAmount;
  
  const holdingPct = (newHolding / tokenData.totalSupply) * 100;
  const WHALE_THRESHOLD = 2; // 2% = whale
  
  const tokenIndex = this.walletIndex.get(tokenAddress);
  if (!tokenIndex) return;
  
  const existing = tokenIndex.get(wallet) || { flags: 0, metadata: {} };
  const wasWhale = !!(existing.flags & WalletFlags.WHALE);
  const isNowWhale = holdingPct >= WHALE_THRESHOLD;
  
  if (wasWhale !== isNowWhale) {
    // Status changed - update index
    const newFlags = isNowWhale
      ? existing.flags | WalletFlags.WHALE
      : existing.flags & ~WalletFlags.WHALE;
    
    tokenIndex.set(wallet, {
      flags: newFlags,
      metadata: {
        ...existing.metadata,
        whaleBalance: newHolding,
        whalePct: holdingPct
      }
    });
    
    // Emit event for frontend notification
    this.emitWhaleStatusChange(tokenAddress, wallet, isNowWhale, holdingPct);
  }
}
```

#### Update Handler: Top Holders Recalculation

```javascript
handleHoldersUpdate(tokenAddress, holdersData) {
  // holdersData contains updated holder list with balances
  const tokenIndex = this.walletIndex.get(tokenAddress);
  if (!tokenIndex) return;
  
  // Sort by balance descending
  const sortedHolders = [...holdersData].sort((a, b) => b.balance - a.balance);
  const TOP_N = 20;
  
  // Clear old TOP_HOLDER flags
  for (const [wallet, data] of tokenIndex) {
    if (data.flags & WalletFlags.TOP_HOLDER) {
      tokenIndex.set(wallet, {
        flags: data.flags & ~WalletFlags.TOP_HOLDER,
        metadata: { ...data.metadata, topHolderRank: null, topHolderPct: null }
      });
    }
  }
  
  // Set new TOP_HOLDER flags
  for (let i = 0; i < Math.min(TOP_N, sortedHolders.length); i++) {
    const holder = sortedHolders[i];
    const existing = tokenIndex.get(holder.wallet) || { flags: 0, metadata: {} };
    
    tokenIndex.set(holder.wallet, {
      flags: existing.flags | WalletFlags.TOP_HOLDER,
      metadata: {
        ...existing.metadata,
        topHolderRank: i + 1,
        topHolderPct: holder.percentage
      }
    });
  }
}
```

#### Update Handler: Fresh Wallet Detection (On-the-fly)

```javascript
async handleTransactionForFreshWallet(tokenAddress, tx) {
  const tokenIndex = this.walletIndex.get(tokenAddress);
  if (!tokenIndex) return;
  
  // Skip if wallet already indexed
  if (tokenIndex.has(tx.wallet)) return;
  
  // Check wallet age via Helius (debounced/batched)
  const walletAge = await this.checkWalletAge(tx.wallet);
  const FRESH_THRESHOLD_DAYS = 7;
  
  if (walletAge && walletAge.ageDays <= FRESH_THRESHOLD_DAYS) {
    tokenIndex.set(tx.wallet, {
      flags: WalletFlags.FRESH,
      metadata: {
        walletAgeDays: walletAge.ageDays,
        walletCreatedAt: walletAge.createdAt
      }
    });
    
    // Update scan cache
    this.scanCacheManager.addFreshWallet(tokenAddress, {
      address: tx.wallet,
      walletAge: walletAge.ageDays
    });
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
  // ============ INDEX MANAGEMENT ============
  
  // Build index when scan completes (extracts from ALL modules)
  buildWalletIndex(tokenAddress, scanData)
  
  // Cleanup when token is unsubscribed
  clearTokenIndex(tokenAddress)
  
  // ============ ENRICHMENT (Scanner → Real-time) ============
  
  // Enrich a transaction with ALL wallet tags
  enrichTransaction(tokenAddress, transaction)
  
  // ============ UPDATES (Real-time → Scanner) ============
  
  // From snipers/insiders WebSocket channels
  handleLiveSniperUpdate(tokenAddress, sniperData)
  handleLiveInsiderUpdate(tokenAddress, insiderData)
  
  // From transaction events - recalculate dynamic data
  handleTransactionForWhaleUpdate(tokenAddress, tx)
  handleTransactionForTopHolderUpdate(tokenAddress, tx)
  handleTransactionForFreshWallet(tokenAddress, tx)
  
  // From holders channel
  handleHoldersUpdate(tokenAddress, holdersData)
}
```

### 2. Update Handlers Integration

**File:** `src/utils/update-handlers.js`

**Changes:**
- Import scanner bridge service
- Call `enrichTransaction()` in `handleTransactionUpdate()`
- Call `handleTransactionForWhaleUpdate()` and `handleTransactionForTopHolderUpdate()` for large trades
- Call `handleTransactionForFreshWallet()` for new wallets
- Call `handleLiveSniperUpdate()` in `handleSnipersUpdate()`
- Call `handleLiveInsiderUpdate()` in `handleInsidersUpdate()`
- Call `handleHoldersUpdate()` in `handleHoldersUpdate()`

### 3. Scan Cache Manager Integration

**File:** `src/services/scan-cache-manager.service.js`

**Changes:**
- Emit event when scan completes
- Scanner bridge listens and builds index
- Add methods to update individual module data:
  - `updateSnipers(tokenAddress, newSnipers)`
  - `updateInsiders(tokenAddress, newInsiders)`
  - `updateWhaleWallets(tokenAddress, wallets)`
  - `updateTopHolders(tokenAddress, holders)`
  - `addFreshWallet(tokenAddress, wallet)`

---

## Event Flow Details

### Flow 1: Initial Scan → Index Build (All Modules)

```
1. Client calls POST /scanner/scan/{tokenAddress}
2. TokenScannerService executes all 9 modules
3. Results stored in ScanCacheManager
4. ScanCacheManager emits 'scanComplete' event
5. ScannerRealtimeBridge receives event
6. ScannerRealtimeBridge.buildWalletIndex() extracts wallets from:
   - bundle_data.pools[].snipers → SNIPER flag
   - bundle_data.pools[].insiders → INSIDER flag
   - whale_wallets.wallets → WHALE flag
   - fresh_wallets.wallets → FRESH flag
   - kol_wallets.wallets → KOL flag + name/followers
   - top_holder_wallets.wallets → TOP_HOLDER flag + rank
   - tracked_wallets.wallets → TRACKED flag + label
   - dev_history.devWallet → DEV flag
   - early_buyers.wallets → EARLY_BUYER flag
7. Real-time updates now enrichable with ALL tags
```

### Flow 2: Transaction → Enrichment → Broadcast

```
1. SolanaTracker WS sends transaction event
2. handleTransactionUpdate() receives event
3. Calls ScannerRealtimeBridge.enrichTransaction(token, tx)
4. Bridge looks up wallet in index: O(1)
5. If found: attach ALL walletTags (9 flags) + metadata to transaction
6. Broadcast enriched transaction to subscribed clients
7. ALSO: Trigger bi-directional updates (whale check, fresh wallet check, etc.)
```

### Flow 3: Live Sniper/Insider → Cache Update

```
1. SolanaTracker WS sends snipers/insiders event
2. handleSnipersUpdate() or handleInsidersUpdate() receives
3. Calls ScannerRealtimeBridge.handleLiveSniperUpdate(token, data)
4. Bridge adds new wallets to index with SNIPER/INSIDER flag
5. Updates ScanCacheManager for persistence
6. Future transactions from these wallets will be tagged
7. Optionally: Broadcast sniper/insider alert to frontend
```

### Flow 4: Large Trade → Whale/Top Holder Recalculation

```
1. SolanaTracker WS sends transaction event with large amount
2. handleTransactionUpdate() detects large trade (> threshold)
3. Calls ScannerRealtimeBridge.handleTransactionForWhaleUpdate(token, tx)
4. Bridge calculates new holding percentage
5. If crosses WHALE_THRESHOLD (e.g., 2%):
   - Promote: Add WHALE flag
   - Demote: Remove WHALE flag
6. Similarly for TOP_HOLDER based on ranking
7. Update ScanCacheManager
8. Emit wallet status change event to frontend
```

### Flow 5: New Wallet → Fresh Wallet Check

```
1. SolanaTracker WS sends transaction from unknown wallet
2. handleTransactionUpdate() sees wallet not in index
3. Calls ScannerRealtimeBridge.handleTransactionForFreshWallet(token, tx)
4. Bridge queries Helius for wallet age (batched/debounced)
5. If wallet age < FRESH_THRESHOLD (e.g., 7 days):
   - Add to index with FRESH flag
   - Update fresh_wallets in ScanCacheManager
6. Future transactions from this wallet tagged as fresh
```

### Flow 6: Holders Update → Top Holders Recalculation

```
1. SolanaTracker WS sends holders channel update
2. handleHoldersUpdate() receives new holder data
3. Calls ScannerRealtimeBridge.handleHoldersUpdate(token, holdersData)
4. Bridge sorts holders by balance
5. Clears old TOP_HOLDER flags
6. Assigns TOP_HOLDER flag to top N holders (e.g., top 20)
7. Updates metadata with rank and percentage
8. Update ScanCacheManager
```

---

## Configuration Options

```javascript
// In config or environment
const BRIDGE_CONFIG = {
  // ============ ENRICHMENT CONFIG ============
  
  // Whether to include detailed wallet context (not just flags)
  includeWalletContext: true,
  
  // ============ BI-DIRECTIONAL UPDATE CONFIG ============
  
  // Thresholds for dynamic classification
  whaleThresholdPct: 2,           // 2% of supply = whale
  topHoldersCount: 20,            // Top 20 holders tracked
  freshWalletAgeDays: 7,          // Wallet < 7 days old = fresh
  earlyBuyerBlockThreshold: 50,   // First 50 blocks = early buyer
  
  // Large trade detection (triggers whale/top-holder recalc)
  largeTradeThresholdUsd: 1000,   // $1000+ trade = large
  largeTradeThresholdPct: 0.5,    // 0.5% of supply = large
  
  // Debounce batch updates (ms)
  batchUpdateDebounceMs: 5000,
  freshWalletCheckDebounceMs: 2000,
  
  // ============ MEMORY CONFIG ============
  
  // Max wallets to index per token (memory limit)
  maxWalletsPerToken: 10000,
  
  // Auto-cleanup tokens not accessed for X ms
  tokenIndexTtlMs: 30 * 60 * 1000, // 30 minutes
  
  // ============ FEATURE FLAGS ============
  
  // Enable/disable specific bi-directional updates
  enableLiveSniperUpdates: true,
  enableLiveInsiderUpdates: true,
  enableDynamicWhaleUpdates: true,
  enableDynamicTopHolderUpdates: true,
  enableFreshWalletDetection: true,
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

1. `buildWalletIndex()` - Correctly extracts wallets from ALL 8 modules
2. `enrichTransaction()` - Returns correct flags for known wallets
3. `enrichTransaction()` - Returns null tags for unknown wallets
4. `handleLiveSniperUpdate()` - Adds SNIPER flag correctly
5. `handleLiveInsiderUpdate()` - Adds INSIDER flag correctly
6. `handleTransactionForWhaleUpdate()` - Promotes/demotes whale status
7. `handleHoldersUpdate()` - Recalculates TOP_HOLDER rankings
8. `handleTransactionForFreshWallet()` - Detects fresh wallets

### Integration Tests

1. Full flow: Scan → Subscribe → Transaction → Enriched broadcast
2. Live sniper: Scan → New sniper detected → Index updated → Next tx tagged
3. Whale promotion: Large buy → Whale threshold crossed → Status updated
4. Top holder shift: Large trade → Rankings recalculated
5. Memory: Index cleanup after TTL expiry

### E2E Tests

1. WebSocket client receives enriched transactions with ALL tags
2. Frontend displays correct wallet badges
3. Real-time whale alert when status changes
4. Sniper notification when new sniper detected

---

## Future Enhancements

1. **Historical Enrichment**: Enrich past transactions on-demand
2. **Wallet Score**: Aggregate risk score based on flags (sniper+insider+fresh = high risk)
3. **Alert System**: Notify when whale/sniper makes large trade
4. **Cross-Token Tracking**: Track wallets across multiple tokens (global whale detection)
5. **Persistence**: Store enriched transactions in database
6. **Machine Learning**: Predict wallet behavior based on patterns
7. **Social Integration**: Link KOL wallets to social profiles for richer context

---

## Summary: What Gets Enriched from Each Module

| Module | Flag | Metadata Included |
|--------|------|-------------------|
| **bundle-checker** | `SNIPER`, `INSIDER` | delayMs, amount, holdingPct |
| **whale-wallets** | `WHALE` | balance, percentage |
| **top-holders** | `TOP_HOLDER` | rank (1-20), percentage |
| **fresh-wallets** | `FRESH` | walletAgeDays, tokenAgeDays |
| **kol-wallets** | `KOL` | name, followers, platform |
| **tracked-wallets** | `TRACKED` | label (user-defined) |
| **early-buyers** | `EARLY_BUYER` | blockNumber, delayMs |
| **dev-history** | `DEV` | (boolean only) |
| **similar-tokens** | N/A | Not wallet-based |

---

## Summary: What Gets Updated Bi-Directionally

| Real-time Event | Scanner Data Updated | How |
|-----------------|---------------------|-----|
| `snipers` channel | bundle_data.snipers | Add new sniper wallets |
| `insiders` channel | bundle_data.insiders | Add new insider wallets |
| Large buy tx | whale_wallets | Promote wallet to whale if > threshold |
| Large sell tx | whale_wallets | Demote wallet from whale if < threshold |
| Any tx + holders update | top_holder_wallets | Recalculate rankings |
| New wallet tx | fresh_wallets | Detect and add if wallet is fresh |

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
2. ✅ Add `buildWalletIndex()` method - extract from ALL 8 modules
3. ✅ Add `enrichTransaction()` method - return ALL 9 flags + metadata
4. ✅ Integrate with `update-handlers.js` for enrichment
5. ✅ Add `handleLiveSniperUpdate()` and `handleLiveInsiderUpdate()`
6. ✅ Add `handleTransactionForWhaleUpdate()` for dynamic whale detection
7. ✅ Add `handleHoldersUpdate()` for top holder recalculation
8. ✅ Add `handleTransactionForFreshWallet()` for fresh wallet detection
9. ✅ Add TTL cleanup and memory management
10. ✅ Update `ScanCacheManager` with module-specific update methods
11. ✅ Write unit tests for all handlers
12. ✅ Write integration tests for bi-directional flows
13. ✅ Test E2E with real tokens
