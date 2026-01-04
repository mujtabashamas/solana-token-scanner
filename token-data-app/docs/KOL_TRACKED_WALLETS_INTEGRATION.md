# KOL and Tracked Wallets Integration

## Overview

This document describes the implementation of KOL (Key Opinion Leader) and Tracked wallet detection in the token-data-app. These features allow the scanner to identify when token holders or traders are known KOL wallets or user-tracked wallets.

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        WebSocket Client                              │
│                    (subscribes to token)                             │
└─────────────────────────────────────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│                     websocket.service.js                             │
│              (fetches wallet lists before scan)                      │
└─────────────────────────────────────────────────────────────────────┘
                                  │
                    ┌─────────────┴─────────────┐
                    ▼                           ▼
┌────────────────────────────┐   ┌────────────────────────────────────┐
│    wallet-lists.service    │   │      scan-cache-manager.service    │
│   (combined fetcher)       │   │      (also fetches wallet lists)   │
└────────────────────────────┘   └────────────────────────────────────┘
           │                                    │
    ┌──────┴──────┐                            │
    ▼             ▼                            ▼
┌─────────┐  ┌──────────────┐         ┌───────────────────┐
│ kol     │  │ portfolio    │         │ token-scanner     │
│ service │  │ service      │         │ service           │
└─────────┘  └──────────────┘         └───────────────────┘
    │              │                           │
    ▼              ▼                           ▼
┌─────────┐  ┌──────────────┐         ┌───────────────────┐
│ token   │  │ portfolio    │         │ kol-wallets &     │
│ prod_db │  │ prod_db      │         │ tracked-wallets   │
│ (KOLs)  │  │ (wallets)    │         │ modules           │
└─────────┘  └──────────────┘         └───────────────────┘
```

## Database Sources

### KOL Wallets
- **Database**: `token_prod_db`
- **Entity**: `KolsWallets` (`src/entities/kols-wallets.entity.js`)
- **Table**: `kols_wallets`
- **Fields**: `id`, `wallet`, `username`, `ranking`, `createdAt`, `updatedAt`

### Tracked Wallets
- **Database**: `portfolio_prod_db`
- **Table**: `wallet`
- **Connection**: Via `SharedDB.getConnection('portfolio_prod_db')`

## Services

### 1. kol.service.js

**Location**: `src/services/kol.service.js`

Fetches KOL wallet addresses from the database with caching.

```javascript
const { getKolWallets, clearKolCache, getCacheStats } = require('./kol.service');

// Get all KOL wallet addresses
const kolWallets = await getKolWallets();
// Returns: ['wallet1', 'wallet2', ...]

// Clear the cache (e.g., when KOLs are updated)
clearKolCache();

// Get cache statistics
const stats = getCacheStats();
// Returns: { size: 1, ttl: 30000, lastFetch: Date }
```

**Features**:
- 30-second cache TTL
- Graceful error handling (returns empty array on failure)
- Logging via structured logger

### 2. portfolio.service.js

**Location**: `src/services/portfolio.service.js`

Fetches tracked wallet addresses from the portfolio database.

```javascript
const { getTrackedWallets, clearTrackedCache } = require('./portfolio.service');

// Get all tracked wallet addresses
const trackedWallets = await getTrackedWallets();
// Returns: ['wallet1', 'wallet2', ...]

// Clear the cache
clearTrackedCache();
```

**Features**:
- 30-second cache TTL
- Uses SharedDB for cross-database connection
- Graceful error handling

### 3. wallet-lists.service.js

**Location**: `src/services/wallet-lists.service.js`

Combined service that fetches both KOL and tracked wallet lists in parallel.

```javascript
const { getWalletListsForScan, clearAllCaches, getCacheStats } = require('./wallet-lists.service');

// Get both lists for scanning
const { kolList, trackedList } = await getWalletListsForScan();

// Clear all wallet caches
clearAllCaches();

// Get combined cache stats
const stats = getCacheStats();
```

## Scanner Integration

### WebSocket Scan Trigger

When a client subscribes to a token, the WebSocket service:

1. Fetches wallet lists from database
2. Passes lists to `scanToken()` function
3. Modules use lists to identify KOL/Tracked holders

**websocket.service.js** (lines 343-350):
```javascript
// Fetch wallet lists for scan
const { kolList, trackedList } = await getWalletListsForScan();
console.log(`[TOKEN-SCANNER-WS] Starting scan with ${kolList.length} KOL wallets, ${trackedList.length} tracked wallets`);

// Scan with wallet lists
const scanResults = await scanToken(tokenAddress, {
  kolList,
  trackedList,
});
```

### Scan Cache Manager

The `scan-cache-manager.service.js` also fetches wallet lists for scheduled re-scans:

```javascript
const { kolList, trackedList } = await getWalletListsForScan();
const results = await scanToken(tokenAddress, { kolList, trackedList });
```

## Scanner Modules

### kol-wallets.module.js

**Location**: `src/modules/kol-wallets.module.js` (in app-token-scanner)

Identifies which token holders are KOL wallets.

**Input**:
- `tokenAddress`: Token to scan
- `options.kolList`: Array of KOL wallet addresses
- `options.holders`: Pre-fetched holder data (optional)

**Output**:
```javascript
{
  wallets: [
    {
      address: 'wallet123...',
      username: '@GAPP',
      ranking: 1,
      balance: 1000000,
      percentage: 5.5,
      isHolder: true
    }
  ],
  analytics: {
    totalKolHolders: 1,
    totalKolBalance: 1000000,
    kolHoldingPercentage: 5.5
  }
}
```

### tracked-wallets.module.js

**Location**: `src/modules/tracked-wallets.module.js` (in app-token-scanner)

Identifies which token holders are user-tracked wallets.

**Input**:
- `tokenAddress`: Token to scan
- `options.trackedList`: Array of tracked wallet addresses
- `options.holders`: Pre-fetched holder data (optional)

**Output**:
```javascript
{
  wallets: [
    {
      address: 'wallet456...',
      balance: 500000,
      percentage: 2.5,
      isHolder: true
    }
  ],
  analytics: {
    totalTrackedHolders: 2,
    totalTrackedBalance: 750000,
    trackedHoldingPercentage: 3.75
  }
}
```

## Live Transaction Enrichment

### Scanner Realtime Bridge

The `scanner-realtime-bridge.service.js` enriches live transactions with KOL/Tracked flags.

**Wallet Flags**:
```javascript
const WalletFlags = {
  NONE: 0b000000000,
  SNIPER: 0b000000001,
  INSIDER: 0b000000010,
  WHALE: 0b000000100,
  FRESH: 0b000001000,
  KOL: 0b000010000,        // Flag for KOL wallets
  TOP_HOLDER: 0b000100000,
  TRACKED: 0b001000000,    // Flag for Tracked wallets
  DEV: 0b010000000,
  EARLY_BUYER: 0b100000000,
};
```

### Token Index Building

When a scan completes, the realtime bridge builds a token index with KOL and tracked wallets:

```javascript
// Extract KOL wallets from scan data
_extractKolWallets(scanData) {
  const kolWallets = scanData?.kol_wallets?.wallets;
  if (!kolWallets || !Array.isArray(kolWallets)) return [];
  return kolWallets.map(w => w.address).filter(Boolean);
}

// Extract tracked wallets from scan data
_extractTrackedWallets(scanData) {
  const trackedWallets = scanData?.tracked_wallets?.wallets;
  if (!trackedWallets || !Array.isArray(trackedWallets)) return [];
  return trackedWallets.map(w => w.address).filter(Boolean);
}
```

### Transaction Enrichment

The `enrichTransaction()` method returns KOL/Tracked markers:

```javascript
const enriched = scannerRealtimeBridge.enrichTransaction(tokenAddress, txData);

// Returns:
{
  status: 'enriched',
  tags: {
    isSniper: false,
    isInsider: false,
    isWhale: false,
    isFresh: false,
    isKol: true,          // True if wallet is a KOL
    isTopHolder: false,
    isTracked: true,      // True if wallet is tracked
    isDev: false,
    isEarlyBuyer: false
  }
}
```

## WebSocket Events

### Scan Results

When scan completes, clients receive:

```javascript
{
  type: 'scanComplete',
  tokenAddress: 'FPSwWy3J...',
  data: {
    kol_wallets: {
      wallets: [...],
      analytics: {...}
    },
    tracked_wallets: {
      wallets: [...],
      analytics: {...}
    },
    // ... other scan results
  }
}
```

### Live Transaction Updates

Enriched transactions include:

```javascript
{
  type: 'transaction',
  tokenAddress: 'FPSwWy3J...',
  data: {
    // ... transaction data
    tags: {
      isKol: true,
      isTracked: false,
      // ... other flags
    }
  }
}
```

## Testing

### Unit Tests

**Location**: `test/test-kol-tracked-wallets.js`

```bash
cd token-data-app && node test/test-kol-tracked-wallets.js
```

**Tests**:
1. `kol.service.js` - getKolWallets() returns array
2. `kol.service.js` - getKolWallets() returns valid addresses
3. `kol.service.js` - caching works correctly
4. `portfolio.service.js` - getTrackedWallets() returns array
5. `portfolio.service.js` - handles missing DB gracefully
6. `wallet-lists.service.js` - getWalletListsForScan() returns both lists
7. `wallet-lists.service.js` - combined caching works
8. `scanner-realtime-bridge` - KOL flag exists
9. `scanner-realtime-bridge` - enrichTransaction returns KOL/Tracked tags

### Live Integration Test

**Location**: `test/test-live-kol-tracked.js`

```bash
# Start server first
cd token-data-app && npm start

# In another terminal
cd token-data-app && node test/test-live-kol-tracked.js
```

**Test Steps**:
1. Fetch KOL wallets from database
2. Connect to WebSocket server
3. Subscribe to a token
4. Wait for scan completion
5. Verify scan includes KOL/Tracked wallet results
6. Test mock transaction enrichment

## Configuration

### Environment Variables

```env
# Database (required)
POSTGRES_MASTER_URL=postgres://user:pass@host:5432
POSTGRES_REPLICA_URL=postgres://user:pass@host:5432
POSTGRES_MAIN_DB=token_prod_db
POSTGRES_SHARED_DB=wallet_prod_db,portfolio_prod_db
```

### Cache Configuration

| Service | TTL | Notes |
|---------|-----|-------|
| kol.service | 30 seconds | Cached in memory |
| portfolio.service | 30 seconds | Cached in memory |

## Files Modified/Created

### Created
- `src/services/kol.service.js` - KOL wallet fetching service
- `src/services/wallet-lists.service.js` - Combined wallet lists service
- `test/test-kol-tracked-wallets.js` - Unit tests
- `test/test-live-kol-tracked.js` - Live integration test
- `docs/KOL_TRACKED_WALLETS_INTEGRATION.md` - This documentation

### Modified
- `src/services/portfolio.service.js` - Added caching and error handling
- `src/services/websocket.service.js` - Added wallet list fetching before scan
- `src/services/websocket.uws.service.js` - Added wallet list fetching before scan
- `src/services/scan-cache-manager.service.js` - Added wallet list fetching for re-scans

### Already Existing (Not Modified)
- `src/services/scanner-realtime-bridge.service.js` - Already had KOL/Tracked flags and enrichment logic
- `src/entities/kols-wallets.entity.js` - KOL wallets entity
- `src/modules/kol-wallets.module.js` - KOL wallets scanner module (in app-token-scanner)
- `src/modules/tracked-wallets.module.js` - Tracked wallets scanner module (in app-token-scanner)

## Troubleshooting

### KOL wallets not found in scan

1. Check database has KOL entries:
   ```sql
   SELECT * FROM kols_wallets LIMIT 10;
   ```

2. Verify database connection:
   ```javascript
   const { getKolWallets } = require('./src/services/kol.service');
   const kols = await getKolWallets();
   console.log('KOL count:', kols.length);
   ```

3. Check logs for errors:
   ```bash
   grep "KOL-SERVICE" /tmp/server.log
   ```

### Tracked wallets not found

1. Verify portfolio database connection:
   ```javascript
   const SharedDB = require('./src/services/shared-db.service');
   const conn = await SharedDB.getConnection('portfolio_prod_db');
   ```

2. Check logs:
   ```bash
   grep "PORTFOLIO-SERVICE" /tmp/server.log
   ```

### Enrichment not returning KOL/Tracked flags

1. Ensure scan completed before transaction:
   - The token index is built when scan completes
   - Transactions before scan completion won't have enrichment

2. Check token index:
   ```javascript
   const stats = scannerRealtimeBridge.getIndexStats();
   console.log('Indexed tokens:', stats.indexedTokens);
   ```

## Future Improvements

1. **Redis caching**: Move from in-memory to Redis for multi-instance support
2. **Real-time KOL updates**: Subscribe to KOL table changes
3. **User-specific tracked wallets**: Filter tracked wallets by user ID
4. **KOL ranking in enrichment**: Include KOL username/ranking in transaction enrichment
