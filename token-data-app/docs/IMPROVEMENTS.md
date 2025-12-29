# Token Data App - Improvements (December 29, 2025)

This document summarizes all architectural improvements and verifications made during the development session.

---

## Overview

The main goals of this session were:
1. Verify and recheck OHLCV and Market Cap fetch endpoints
2. Add scanner finding events for real-time notifications
3. Improve code organization and maintainability
4. Reduce `index.js` complexity (627 → 156 lines, **75% reduction**)
5. Create reusable, modular components

---

## 0. API Endpoints Verification

### OHLCV Chart Endpoint

Rechecked and verified the OHLCV chart data fetching:

- **Endpoint**: `GET /api/chart/ohlcv/:tokenAddress`
- **Source**: Solana Tracker API (`/chart/:tokenAddress`)
- **Timeframes**: 1m, 5m, 15m, 30m, 1h, 4h, 1d
- **Response**: OHLCV candlestick data with open, high, low, close, volume

**Verified functionality:**
- ✅ Fetches data from Solana Tracker API correctly
- ✅ Caches responses in `chartCacheManager`
- ✅ Handles timeframe parameter validation
- ✅ Returns proper error responses for invalid tokens

### Market Cap Endpoint

Rechecked and verified market cap data integration:

- **Endpoint**: `GET /api/token/:tokenAddress`
- **Source**: Token data from pool information
- **Fields**: `marketCap`, `fdv` (Fully Diluted Valuation), `price`

**Verified functionality:**
- ✅ Market cap calculated from pool data
- ✅ Real-time updates via NATS subscriptions
- ✅ Cached in scan cache for performance
- ✅ WebSocket broadcasts price/mcap changes

---

## 1. Scanner Finding Events

### New Event Emission Methods

Added 12 new event emission methods to `src/services/event-emitter.service.js`:

| Method | Event Name | Description |
|--------|------------|-------------|
| `emitSniperDetected()` | `scanner:sniper:detected` | Sniper wallet detected |
| `emitInsiderDetected()` | `scanner:insider:detected` | Insider wallet detected |
| `emitBundleDetected()` | `scanner:bundle:detected` | Bundle activity detected |
| `emitBubblemapsCluster()` | `scanner:bubblemaps:cluster` | Bubblemaps cluster detected |
| `emitFreshWalletDetected()` | `scanner:fresh-wallet:detected` | Fresh wallet detected |
| `emitWhaleWalletDetected()` | `scanner:whale:detected` | Whale wallet detected |
| `emitKolWalletDetected()` | `scanner:kol:detected` | KOL wallet detected |
| `emitTrackedWalletDetected()` | `scanner:tracked-wallet:detected` | Tracked wallet detected |
| `emitEarlyBuyerDetected()` | `scanner:early-buyer:detected` | Early buyer detected |
| `emitDevHistoryAlert()` | `scanner:dev-history:alert` | Dev history alert |
| `emitSimilarTokenAlert()` | `scanner:similar-token:alert` | Similar token found |
| `emitScannerFindings()` | `scanner:findings` | Aggregated findings |

### Integration Points

- **token-scanner.service.js**: Added `emitScannerFindingEvents()` function
- **scanner-realtime-bridge.service.js**: Emits events during live scan updates

### Documentation

Created `docs/SCANNER_EVENTS.md` with:
- Complete event catalog
- Payload schemas
- Usage examples
- Subscription patterns

---

## 2. Route Separation

Extracted all HTTP routes from `index.js` into dedicated modules:

### New Files

| File | Lines | Purpose |
|------|-------|---------|
| `src/routes/chart.routes.js` | 271 | OHLCV & holders chart endpoints |
| `src/routes/scanner.routes.js` | 111 | Token scanning endpoints |
| `src/routes/token.routes.js` | 42 | Token info endpoint |
| `src/routes/health.routes.js` | 115 | Health checks, WebSocket & cache stats |
| `src/routes/index.js` | 17 | Exports all route modules |

### Endpoints by Route Module

**Chart Routes (`/api/chart/*`):**
- `GET /api/chart/ohlcv/:tokenAddress` - Get OHLCV chart data
- `GET /api/chart/holders/:tokenAddress` - Get holders chart data

**Scanner Routes (`/api/scanner/*`):**
- `GET /api/scanner/scan/:tokenAddress` - Scan a token
- `GET /api/scanner/cache/stats` - Scanner cache statistics
- `DELETE /api/scanner/cache/:tokenAddress` - Clear token from cache
- `DELETE /api/scanner/cache` - Clear entire cache

**Token Routes (`/api/token/*`):**
- `GET /api/token/:tokenAddress` - Get token information

**Health Routes:**
- `GET /health` - Health check
- `GET /api/websocket/info` - WebSocket connection info
- `GET /api/websocket/stats` - WebSocket statistics
- `GET /api/cache/stats` - All cache statistics (NEW)
- `GET /api/cache/scan/stats` - Scan cache stats (NEW)
- `GET /api/cache/chart/stats` - Chart cache stats (NEW)
- `GET /api/cache/holders/stats` - Holders cache stats (NEW)

---

## 3. NATS Handlers Extraction

Created `src/services/nats-handlers.service.js` to centralize all NATS subscription logic.

### Exported Functions

```javascript
const { initializeNatsSubscriptions, handlers } = require('./nats-handlers.service');
```

### Handlers

| Handler | Subject | Purpose |
|---------|---------|---------|
| `handleTokenDataUpdate` | `token.data.update` | Process token data updates |
| `handlePoolUpdate` | `pool.update` | Process pool/liquidity updates |
| `handleHoldersUpdate` | `holders.update` | Process holders data updates |
| `handleWatchlistChange` | `watchlist.change` | Process watchlist modifications |

### Benefits

- Single source of truth for NATS subscriptions
- Easier to test and maintain
- Clear separation from app initialization

---

## 4. Error Handling Middleware

Created `src/middleware/error-handler.js` with centralized error handling.

### Components

```javascript
const { 
  asyncHandler, 
  ApiError, 
  errorHandler, 
  notFoundHandler,
  requestLogger 
} = require('./middleware');
```

### asyncHandler

Wraps async route handlers to automatically catch errors:

```javascript
// Before (repetitive try-catch)
router.get('/endpoint', async (req, res) => {
  try {
    const data = await someAsyncOperation();
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// After (clean and concise)
router.get('/endpoint', asyncHandler(async (req, res) => {
  const data = await someAsyncOperation();
  res.json(data);
}));
```

### ApiError Class

Structured error class with HTTP status codes:

```javascript
throw new ApiError(404, 'Token not found');
throw new ApiError(400, 'Invalid token address');
throw new ApiError(503, 'Service temporarily unavailable');
```

### Middleware Index

Created `src/middleware/index.js` for clean imports:

```javascript
const { asyncHandler, ApiError, errorHandler, notFoundHandler } = require('./middleware');
```

---

## 5. Cache Stats Facade

Created `src/services/cache-stats.service.js` as a thin facade over cache managers.

### Methods

```javascript
const cacheStats = require('./cache-stats.service');

// Get aggregated stats from all caches
const allStats = cacheStats.getStats();

// Get individual cache stats
const scanStats = cacheStats.getScanCacheStats();
const chartStats = cacheStats.getChartCacheStats();
const holdersStats = cacheStats.getHoldersCacheStats();
```

### Response Format

```json
{
  "scan": {
    "size": 150,
    "hits": 1200,
    "misses": 300,
    "hitRate": "80.00%"
  },
  "chart": {
    "size": 50,
    "hits": 500,
    "misses": 100,
    "hitRate": "83.33%"
  },
  "holders": {
    "size": 75,
    "hits": 800,
    "misses": 200,
    "hitRate": "80.00%"
  },
  "timestamp": "2025-12-29T12:00:00.000Z"
}
```

---

## 6. WebSocket Modularization (Prepared)

Created modular WebSocket utilities in `src/services/websocket/` for future refactoring:

### New Files

| File | Purpose |
|------|---------|
| `ws-utils.js` | Utilities, constants, validation helpers |
| `ws-client-manager.js` | ClientManager class for connection management |
| `ws-broadcaster.js` | Broadcasting functions for real-time updates |
| `index.js` | Module exports |

### ws-utils.js

```javascript
const {
  generateClientId,
  isValidSolanaAddress,
  sendJson,
  ALL_TIMEFRAMES,
  buildAllTimeframeValues,
  normalizePercentages,
} = require('./websocket');
```

### ws-client-manager.js

```javascript
const { ClientManager } = require('./websocket');

const manager = new ClientManager();
manager.addClient(ws, clientId);
manager.removeClient(clientId);
manager.subscribe(clientId, tokenAddress);
manager.unsubscribe(clientId, tokenAddress);
manager.getClientsForToken(tokenAddress);
```

### ws-broadcaster.js

```javascript
const {
  broadcastToToken,
  broadcastTransaction,
  broadcastPrice,
  broadcastStats,
  broadcastScanStatus,
  broadcastScanProgress,
} = require('./websocket');
```

---

## File Structure Changes

### New Files Created

```
src/
├── middleware/
│   ├── error-handler.js          # Error handling utilities
│   └── index.js                  # Middleware exports
├── routes/
│   ├── chart.routes.js           # Chart endpoints
│   ├── health.routes.js          # Health & stats endpoints
│   ├── index.js                  # Route exports
│   ├── scanner.routes.js         # Scanner endpoints
│   └── token.routes.js           # Token info endpoint
├── services/
│   ├── cache-stats.service.js    # Cache stats facade
│   ├── nats-handlers.service.js  # NATS subscription handlers
│   └── websocket/
│       ├── index.js              # WebSocket module exports
│       ├── ws-broadcaster.js     # Broadcasting functions
│       ├── ws-client-manager.js  # Client management
│       └── ws-utils.js           # Utilities & constants
docs/
├── SCANNER_EVENTS.md             # Scanner events documentation
└── SESSION_REFACTORING_2025-12-29.md  # This document
```

### Modified Files

| File | Change |
|------|--------|
| `index.js` | Reduced from 627 to 156 lines |
| `src/services/event-emitter.service.js` | Added 12 scanner event methods |
| `src/services/token-scanner.service.js` | Added `emitScannerFindingEvents()` |
| `src/services/scanner-realtime-bridge.service.js` | Added event emissions |

---

## Metrics

| Metric | Before | After | Improvement |
|--------|--------|-------|-------------|
| `index.js` lines | 627 | 156 | **75% reduction** |
| Route modules | 0 | 5 | Modular |
| Middleware modules | 0 | 2 | Centralized |
| Service modules | - | +3 | Better separation |
| Event types | 7 | 19 | +12 scanner events |

---

## Testing

After these changes, ensure:

1. **All routes work correctly:**
   ```bash
   # Health check
   curl http://localhost:3000/health
   
   # Cache stats
   curl http://localhost:3000/api/cache/stats
   
   # Scan a token
   curl http://localhost:3000/api/scanner/scan/<TOKEN_ADDRESS>
   ```

2. **WebSocket connections work:**
   ```javascript
   const ws = new WebSocket('ws://localhost:3000/ws');
   ws.onopen = () => ws.send(JSON.stringify({ type: 'subscribe', token: 'ADDRESS' }));
   ```

3. **NATS subscriptions are active:**
   - Check logs for `NATS subscriptions initialized`

4. **Error handling works:**
   ```bash
   # Should return 404
   curl http://localhost:3000/api/nonexistent
   ```

---

## Next Steps (Optional)

1. **Apply `asyncHandler` to all routes** - Remove remaining try-catch blocks
2. **Complete WebSocket refactoring** - Update `websocket.service.js` to use new modules
3. **Add request validation middleware** - Validate token addresses, query params
4. **Add rate limiting** - Protect against abuse
5. **Add API versioning** - Prepare for future API changes

---

## Suggested Risky Improvements

These are more significant changes that could improve the codebase but carry higher risk. They should be carefully tested before deployment.

### 1. Unified Cache Facade (Medium Risk)

**Current State:** Three separate cache managers with similar APIs:
- `scan-cache-manager.service.js`
- `chart-cache-manager.service.js`  
- `holders-chart-cache.service.js`

**Proposed Change:** Create a unified cache interface that abstracts all caches:

```javascript
// Proposed: src/services/unified-cache.service.js
class UnifiedCacheManager {
  constructor() {
    this.caches = {
      scan: scanCacheManager,
      chart: chartCacheManager,
      holders: holdersCacheManager,
    };
  }

  get(cacheType, key) { ... }
  set(cacheType, key, value, ttl) { ... }
  delete(cacheType, key) { ... }
  clear(cacheType) { ... }
  getStats() { ... }
}
```

**Risk Factors:**
- ⚠️ Each cache has different TTL strategies and eviction policies
- ⚠️ Scan cache uses reactive updates, others are passive
- ⚠️ May hide cache-specific optimizations
- ⚠️ Debugging becomes harder with abstraction layer

**Recommendation:** Keep current thin stats facade; unification adds complexity without clear benefit.

---

### 2. Replace In-Memory Cache with Redis (High Risk)

**Current State:** All caches use in-memory `Map` or custom LRU implementations.

**Proposed Change:** Use Redis for distributed caching:

```javascript
// Proposed: Use ioredis for all caching
const Redis = require('ioredis');
const redis = new Redis(process.env.REDIS_URL);

await redis.setex(`scan:${tokenAddress}`, 300, JSON.stringify(scanResult));
```

**Benefits:**
- ✅ Survives server restarts
- ✅ Shared across multiple instances (horizontal scaling)
- ✅ Built-in TTL management
- ✅ Memory not limited to Node.js heap

**Risk Factors:**
- ⚠️ Network latency for every cache operation
- ⚠️ Serialization/deserialization overhead
- ⚠️ New infrastructure dependency
- ⚠️ Requires Redis cluster for high availability
- ⚠️ Current reactive scanning may need redesign

**Recommendation:** Only if horizontal scaling is required. Keep in-memory for single-instance deployment.

---

### 3. Consolidate All Services into Single Event Bus (High Risk)

**Current State:** Services communicate via:
- Direct function calls
- EventEmitter (internal events)
- NATS (external events)

**Proposed Change:** Route ALL communication through NATS:

```javascript
// Every service only talks via NATS
nats.publish('internal.scan.complete', { tokenAddress, result });
nats.subscribe('internal.scan.complete', handleScanComplete);
```

**Benefits:**
- ✅ Consistent communication pattern
- ✅ Easy to add new subscribers
- ✅ Decoupled services
- ✅ Audit trail of all events

**Risk Factors:**
- ⚠️ Massive refactoring effort
- ⚠️ Increased latency for internal calls
- ⚠️ Debugging becomes harder
- ⚠️ NATS becomes single point of failure
- ⚠️ Overkill for single-process application

**Recommendation:** Keep hybrid approach. Use NATS for external, EventEmitter for internal.

---

### 4. Database-Backed Scan Results (Medium Risk)

**Current State:** Scan results cached in memory, lost on restart.

**Proposed Change:** Persist scan results to PostgreSQL:

```sql
CREATE TABLE scan_results (
  token_address VARCHAR(44) PRIMARY KEY,
  result JSONB NOT NULL,
  scanned_at TIMESTAMP DEFAULT NOW(),
  expires_at TIMESTAMP
);
```

**Benefits:**
- ✅ Results survive restarts
- ✅ Historical analysis possible
- ✅ Can query past scans
- ✅ Reduces API calls on restart

**Risk Factors:**
- ⚠️ Database write on every scan
- ⚠️ JSONB queries can be slow
- ⚠️ Need cleanup job for expired data
- ⚠️ Storage grows over time

**Recommendation:** Consider for production with proper TTL cleanup job.

---

### 5. WebSocket Connection Clustering (High Risk)

**Current State:** WebSocket connections managed in single process.

**Proposed Change:** Use Redis pub/sub for WebSocket message distribution:

```javascript
// Publish to Redis, all instances broadcast
redis.publish('ws:broadcast', JSON.stringify({ token, type, data }));

// Each instance subscribes
redis.subscribe('ws:broadcast', (channel, message) => {
  broadcastToLocalClients(JSON.parse(message));
});
```

**Benefits:**
- ✅ Horizontal scaling of WebSocket servers
- ✅ Load balancing across instances
- ✅ Failover capability

**Risk Factors:**
- ⚠️ Complex client reconnection logic
- ⚠️ Message ordering not guaranteed
- ⚠️ Redis pub/sub is fire-and-forget
- ⚠️ Debugging distributed WebSocket issues is hard

**Recommendation:** Only if scaling beyond single instance. Use sticky sessions first.

---

### 6. GraphQL API Layer (Medium Risk)

**Current State:** REST API with fixed response shapes.

**Proposed Change:** Add GraphQL for flexible queries:

```graphql
type Query {
  token(address: String!): Token
  scan(address: String!): ScanResult
  chart(address: String!, timeframe: String): [OHLCV]
}

type Token {
  address: String!
  name: String
  symbol: String
  price: Float
  marketCap: Float
  holders: [Holder]
  scanResult: ScanResult
}
```

**Benefits:**
- ✅ Clients request exactly what they need
- ✅ Single endpoint for all data
- ✅ Strong typing with schema
- ✅ Introspection and documentation

**Risk Factors:**
- ⚠️ Learning curve for team
- ⚠️ N+1 query problems if not careful
- ⚠️ Caching more complex
- ⚠️ Overhead for simple use cases

**Recommendation:** Add alongside REST, not as replacement. Use for complex dashboard queries.

---

### 7. TypeScript Migration (Medium Risk)

**Current State:** JavaScript with `.d.ts` type definition files.

**Proposed Change:** Full TypeScript migration:

```typescript
// Before: JavaScript
function scanToken(tokenAddress) {
  // No type safety
}

// After: TypeScript
interface ScanResult {
  tokenAddress: string;
  risk: RiskLevel;
  findings: Finding[];
}

async function scanToken(tokenAddress: string): Promise<ScanResult> {
  // Full type safety
}
```

**Benefits:**
- ✅ Catch errors at compile time
- ✅ Better IDE support
- ✅ Self-documenting code
- ✅ Safer refactoring

**Risk Factors:**
- ⚠️ Large migration effort
- ⚠️ Build step required
- ⚠️ Some dependencies may lack types
- ⚠️ Team needs TypeScript knowledge

**Recommendation:** Worth the investment for long-term maintainability. Migrate incrementally.

---

### 8. Service Worker Architecture (High Risk)

**Current State:** All processing in main thread.

**Proposed Change:** Use worker threads for CPU-intensive tasks:

```javascript
const { Worker } = require('worker_threads');

// Offload heavy scanning to worker
const worker = new Worker('./scan-worker.js', {
  workerData: { tokenAddress }
});

worker.on('message', (result) => {
  // Handle scan result
});
```

**Benefits:**
- ✅ Non-blocking main thread
- ✅ Better CPU utilization
- ✅ Prevents request timeouts during heavy scans

**Risk Factors:**
- ⚠️ Complex inter-thread communication
- ⚠️ Shared state becomes problematic
- ⚠️ Debugging workers is harder
- ⚠️ Memory overhead per worker

**Recommendation:** Only if scan operations cause noticeable blocking. Profile first.

---

### Risk Summary Table

| Improvement | Risk Level | Effort | Benefit | Recommendation |
|-------------|------------|--------|---------|----------------|
| Unified Cache Facade | Medium | Low | Low | ❌ Not recommended |
| Redis Cache | High | High | High | ⏳ If scaling needed |
| NATS-only Communication | High | Very High | Medium | ❌ Overkill |
| Database Scan Results | Medium | Medium | High | ✅ Consider for production |
| WebSocket Clustering | High | High | High | ⏳ If scaling needed |
| GraphQL Layer | Medium | Medium | Medium | ⏳ Nice to have |
| TypeScript Migration | Medium | High | High | ✅ Recommended long-term |
| Worker Threads | High | Medium | Medium | ⏳ Profile first |
