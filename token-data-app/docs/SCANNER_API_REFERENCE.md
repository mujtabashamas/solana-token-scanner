# Token Scanner API Reference

Complete API documentation for the Token Scanner integration.

> **Note:** The scanner is designed to work primarily through **WebSocket**. When a client subscribes to a token, scanning starts automatically and results are delivered via WebSocket events. REST APIs are available for admin/debugging purposes.

---

## Table of Contents

- [WebSocket Integration](#websocket-integration) ⭐ Primary
  - [Automatic Scanning on Subscribe](#automatic-scanning-on-subscribe)
  - [scanStatus Event](#scanstatus-event)
  - [Request Scan Message](#request-scan-message)
  - [init-token Event](#init-token-event)
- [REST API Endpoints](#rest-api-endpoints) (Admin/Debug)
  - [Get Scanner Metrics](#get-scanner-metrics)
  - [Get Scanner Health](#get-scanner-health)
  - [Scan Token](#scan-token)
  - [Get Scan Results](#get-scan-results)
- [Service API](#service-api)
  - [TokenScannerService](#tokenscannerservice)
  - [ScanCacheManager](#scancachemanager)
  - [ScannerMetrics](#scannermetrics)

---

## WebSocket Integration

The scanner is fully integrated with the WebSocket server. **No REST API calls are needed** for normal operation.

### Automatic Scanning on Subscribe

When a client subscribes to a token via WebSocket, the scanner automatically:
1. Checks if scan data exists in cache
2. If first client subscribing, triggers a full scan
3. Broadcasts scan status and results to all subscribed clients

```javascript
// Connect and subscribe - scanning starts automatically
const ws = new WebSocket('ws://localhost:3000/ws');

ws.onopen = () => {
  ws.send(JSON.stringify({
    type: 'subscribe',
    tokenAddress: 'So11111111111111111111111111111111111111112'
  }));
};

ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  
  switch (message.type) {
    case 'init-token':
      // Initial data including scan results (if available)
      console.log('Scan Data:', message.data.scanData);
      console.log('Scan Status:', message.data.scanStatus);
      break;
      
    case 'scanStatus':
      // Scan progress/completion updates
      if (message.status === 'completed') {
        console.log('Scan Results:', message.scanResults);
      }
      break;
  }
};
```

### init-token Event

When subscribing, you receive an `init-token` event with all token data including scanner results:

```json
{
  "type": "init-token",
  "tokenAddress": "So11111111111111111111111111111111111111112",
  "data": {
    "tokenInfo": { /* token metadata */ },
    "transactionsData": { /* recent transactions */ },
    "statsData": { /* trading stats */ },
    "topTradersData": { /* top traders */ },
    "holdersData": { /* holder info */ },
    "holdersChartData": { /* holder chart */ },
    "scanData": {
      "bundle_data": { /* bundle analysis */ },
      "top_holder_wallets": [ /* top holders with PnL */ ],
      "early_buyer_wallets": [ /* early buyers */ ],
      "fresh_wallets": [ /* fresh wallets */ ],
      "whale_wallets": [ /* whales */ ],
      "kol_wallets": [ /* KOL matches */ ],
      "tracked_wallets": [ /* tracked wallets */ ],
      "dev_tokens_history": [ /* dev history */ ],
      "similar_tokens": [ /* similar tokens */ ]
    },
    "scanStatus": {
      "status": "completed",
      "source": "cache",
      "lastScan": 1704067200000,
      "scanCount": 3
    }
  },
  "timestamp": 1704067200000
}
```

### scanStatus Event

Broadcasted to all clients subscribed to a token when scan status changes:

```json
{
  "type": "scanStatus",
  "tokenAddress": "So11111111111111111111111111111111111111112",
  "status": "completed",
  "scanResults": { /* full scan results */ },
  "message": "Token scan completed successfully",
  "timestamp": 1704067200000
}
```

**Status Values:**
| Status | Description |
|--------|-------------|
| `scanning` | Scan in progress |
| `completed` | Scan completed successfully |
| `failed` | Scan failed (includes `error` field) |
| `pending` | Scan queued but not started |
| `stale` | Cached data is stale, rescan recommended |

### Request Scan Message

Clients can explicitly request a fresh scan via WebSocket:

```javascript
// Request a fresh scan
ws.send(JSON.stringify({
  type: 'requestScan',
  tokenAddress: 'So11111111111111111111111111111111111111112',
  forceRescan: false  // Set true to bypass cache
}));
```

**Response:**
```json
{
  "type": "scanRequestResponse",
  "tokenAddress": "So11111111111111111111111111111111111111112",
  "status": "accepted",
  "message": "Scan request accepted, starting scan...",
  "timestamp": 1704067200000
}
```

**Response Status Values:**
| Status | Description |
|--------|-------------|
| `accepted` | Scan request accepted, scan starting |
| `already_scanning` | Scan already in progress |
| `rate_limited` | Too many requests, wait before retrying |

---

## REST API Endpoints

> **Note:** REST APIs are available for admin/debugging purposes. For normal operation, use WebSocket.

Base URL: `http://localhost:3000`

### Get Scanner Metrics

Get comprehensive performance metrics.

```
GET /api/scanner/metrics
```

**Response:**
```json
{
  "status": true,
  "data": {
    "uptime": 3600000,
    "scans": { "total": 150, "successful": 140, "successRate": 93 },
    "modules": { /* per-module stats */ },
    "rateLimiters": { /* rate limiter status */ }
  }
}
```

---

### Get Scanner Health

Health check endpoint for monitoring.

```
GET /api/scanner/health
```

**Response:**
```json
{
  "status": true,
  "data": {
    "status": "healthy",
    "uptime": 3600000,
    "activeScans": 2,
    "issues": []
  }
}
```

---

### Scan Token

Trigger a scan for a single token (admin use).

```
POST /api/scanner/scan
```

**Request Body:**
```json
{
  "tokenAddress": "So11111111111111111111111111111111111111112",
  "options": {
    "forceRescan": false,
    "skipIfActive": true
  }
}
```

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tokenAddress` | string | Yes | Solana token mint address |
| `options.forceRescan` | boolean | No | Force rescan even if recently scanned (default: false) |
| `options.skipIfActive` | boolean | No | Skip if scan already in progress (default: true) |

**Response:**
```json
{
  "status": "success",
  "tokenAddress": "So11111111111111111111111111111111111111112",
  "scanResults": {
    "bundle_data": { /* ... */ },
    "tracked_wallets": [],
    "kol_wallets": [],
    "whale_wallets": [],
    "fresh_wallets": [],
    "top_holder_wallets": [],
    "early_buyer_wallets": [],
    "dev_tokens_history": [],
    "similar_tokens": []
  },
  "message": "Token scan completed successfully"
}
```

**Status Values:**
- `success` - Scan completed successfully
- `already_scanned` - Token was recently scanned (cached result returned)
- `already_scanning` - Scan is currently in progress
- `error` - Scan failed

---

### Get Scan Results

Retrieve stored scan results for a token.

```
GET /api/scanner/results/:tokenAddress
```

**Response:**
```json
{
  "status": true,
  "data": {
    "id": "uuid",
    "token_address": "So11111111111111111111111111111111111111112",
    "bundle_data": { /* ... */ },
    "tracked_wallets": [],
    "kol_wallets": [],
    "whale_wallets": [],
    "fresh_wallets": [],
    "top_holder_wallets": [],
    "early_buyer_wallets": [],
    "dev_tokens_history": [],
    "similar_tokens": [],
    "status": "completed",
    "updated_at": "2024-01-01T00:00:00.000Z"
  }
}
```

**Error Response (404):**
```json
{
  "status": false,
  "message": "Scan results not found"
}
```



---

## Service API

### TokenScannerService

Location: `src/services/token-scanner.service.js`

#### Methods

##### `scanToken(tokenAddress, options)`
Main entry point to scan a token.

```javascript
const result = await tokenScanner.scanToken(tokenAddress, {
  forceRescan: false,
  skipIfActive: true,
});
```

##### `scanTokenForce(tokenAddress)`
Force a full rescan of a token (bypasses cache).

```javascript
const result = await tokenScanner.scanTokenForce(tokenAddress);
```

##### `scanMultipleTokens(tokenAddresses, options)`
Scan multiple tokens in batch.

```javascript
const results = await tokenScanner.scanMultipleTokens([
  'token1...',
  'token2...',
], options);
```

##### `getScanResults(tokenAddress)`
Get scan results from database.

```javascript
const results = await tokenScanner.getScanResults(tokenAddress);
```

##### `isScanActive(tokenAddress)`
Check if a scan is currently running for a token.

```javascript
if (tokenScanner.isScanActive(tokenAddress)) {
  console.log('Scan in progress');
}
```

##### `getActiveScans()`
Get list of all tokens currently being scanned.

```javascript
const activeTokens = tokenScanner.getActiveScans();
// ['token1...', 'token2...']
```

##### `getTokenDataFromMemory(tokenAddress)`
Get token data from in-memory cache.

```javascript
const data = tokenScanner.getTokenDataFromMemory(tokenAddress);
```

##### `isTokenInMemory(tokenAddress)`
Check if token is in memory cache.

```javascript
if (tokenScanner.isTokenInMemory(tokenAddress)) {
  const data = tokenScanner.getTokenDataFromMemory(tokenAddress);
}
```

---

### ScanCacheManager

Location: `src/services/scan-cache-manager.service.js`

LRU cache with priority-based scan scheduling.

#### Methods

##### `get(tokenAddress)`
Get cached scan results.

```javascript
const entry = scanCacheManager.get(tokenAddress);
if (entry && !entry.isStale()) {
  return entry.data;
}
```

##### `set(tokenAddress, data, options)`
Cache scan results.

```javascript
scanCacheManager.set(tokenAddress, scanResults, {
  ttl: 300000, // 5 minutes
  priority: 10,
});
```

##### `queueScan(tokenAddress, options)`
Add token to scan queue with priority.

```javascript
scanCacheManager.queueScan(tokenAddress, {
  priority: 'high', // 'critical', 'high', 'normal', 'low'
  reason: 'client_request',
});
```

##### `getStats()`
Get cache statistics.

```javascript
const stats = scanCacheManager.getStats();
// { cacheHits: 100, cacheMisses: 20, scansQueued: 5, ... }
```

---

### ScannerMetrics

Location: `src/services/scanner-metrics.service.js`

Performance metrics and rate limiting.

#### Methods

##### `canCallAPI(api)`
Check if API call is allowed under rate limit.

```javascript
if (scannerMetrics.canCallAPI('helius')) {
  // Make API call
}
```

##### `recordAPICall(api, success)`
Record an API call.

```javascript
try {
  const result = await heliusApi.call();
  scannerMetrics.recordAPICall('helius', true);
} catch (error) {
  scannerMetrics.recordAPICall('helius', false);
}
```

##### `recordScanStart(tokenAddress)`
Record scan start for metrics.

```javascript
scannerMetrics.recordScanStart(tokenAddress);
```

##### `recordScanEnd(tokenAddress, duration, status)`
Record scan completion.

```javascript
scannerMetrics.recordScanEnd(tokenAddress, 4500, 'success');
// status: 'success', 'failed', 'cached', 'rate_limited'
```

##### `recordModuleExecution(moduleName, duration, success)`
Record scanner module execution.

```javascript
const start = Date.now();
try {
  await runModule();
  scannerMetrics.recordModuleExecution('bundle-checker', Date.now() - start, true);
} catch (error) {
  scannerMetrics.recordModuleExecution('bundle-checker', Date.now() - start, false);
}
```

##### `getMetrics()`
Get all metrics.

```javascript
const metrics = scannerMetrics.getMetrics();
```

##### `getHealthCheck()`
Get health check data.

```javascript
const health = scannerMetrics.getHealthCheck();
// { status: 'healthy', issues: [], metrics: {...} }
```

##### `withRetry(fn, options)`
Execute function with exponential backoff retry.

```javascript
const result = await scannerMetrics.withRetry(
  () => fetchData(tokenAddress),
  {
    maxRetries: 3,
    baseDelay: 1000,
    shouldRetry: (error) => error.code !== 'INVALID_TOKEN',
  }
);
```

##### `withRateLimit(api, fn)`
Wrap function with rate limiting.

```javascript
const rateLimitedFetch = scannerMetrics.withRateLimit('helius', fetchFromHelius);
const result = await rateLimitedFetch(tokenAddress);
```

---

## Scanner Modules

The scanner executes 9 analysis modules:

| Module | Description | Output Field |
|--------|-------------|--------------|
| `bundle-checker` | Bundle/sniper/insider detection | `bundle_data` |
| `top-holders` | Top holder analysis with PnL | `top_holder_wallets` |
| `early-buyers` | Early buyer detection | `early_buyer_wallets` |
| `fresh-wallets` | Fresh wallet identification | `fresh_wallets` |
| `whale-wallets` | Whale wallet tracking | `whale_wallets` |
| `kol-wallets` | KOL wallet detection | `kol_wallets` |
| `tracked-wallets` | User-tracked wallet monitoring | `tracked_wallets` |
| `dev-history` | Developer token history | `dev_tokens_history` |
| `similar-tokens` | Similar token detection | `similar_tokens` |

---

## Error Handling

### Error Response Format
```json
{
  "status": false,
  "message": "Human-readable error message",
  "error": "Technical error details"
}
```

### Common Error Codes
| HTTP Status | Description |
|-------------|-------------|
| 400 | Bad request (missing/invalid parameters) |
| 404 | Resource not found |
| 429 | Rate limited |
| 500 | Internal server error |
| 503 | Service unavailable (health check failed) |

---

## Rate Limiting

The scanner implements sliding window rate limiting for external APIs:

| API | Default Limit | Window |
|-----|---------------|--------|
| Helius | 100 requests | 1 minute |
| SolanaTracker | 60 requests | 1 minute |
| Default | 50 requests | 1 minute |

Configure via environment variables:
```bash
SCANNER_RATE_LIMIT_HELIUS=100
SCANNER_RATE_LIMIT_SOLANATRACKER=60
SCANNER_RATE_LIMIT_DEFAULT=50
```
