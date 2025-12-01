# 📋 Token Scanner Integration - Complete Task List

## Overview

You have **9 scanner modules** in `/src/modules/` that need to be integrated into the `token-data-app`. The integration point is `token-scanner.service.js` which currently has placeholder TODOs.

---

## Phase 1: Foundation Setup ✅ (Done)

### 1.1 ✅ Scanner Modules Ready
- [x] `bundle-checker.module.js` - Bundle/sniper detection
- [x] `top-holders.module.js` - Top holder analysis
- [x] `early-buyers.module.js` - Early buyer detection
- [x] `fresh-wallets.module.js` - Fresh wallet identification
- [x] `whale-wallets.module.js` - Whale wallet tracking
- [x] `kol-wallets.module.js` - KOL wallet detection
- [x] `tracked-wallets.module.js` - Tracked wallet monitoring
- [x] `dev-history.module.js` - Developer token history
- [x] `similar-tokens.module.js` - Similar token detection

### 1.2 ✅ Database Entity Ready
- [x] `TokenScan` entity with JSONB columns for all 9 modules

### 1.3 ✅ CEX Wallets Mapping
- [x] `cex-wallets.json` created with wallet → name mapping

---

## Phase 2: Core Integration 🔧

### 2.1 Import Scanner Modules into token-data-app
**File:** `token-data-app/src/services/token-scanner.service.js`

```javascript
// Add at top of file
const scanner = require('../../../src'); // or create symlink/copy
```

**Tasks:**
- [ ] **Task 2.1.1**: Decide module import strategy:
  - **Option A**: Symlink `/src` modules into `token-data-app/src/scanner/`
  - **Option B**: Copy modules into token-data-app
  - **Option C**: Create npm workspace/monorepo
  - **Option D**: Relative import `require('../../../src')`

- [ ] **Task 2.1.2**: Update `token-data-app/package.json` with any missing dependencies from root `package.json`

### 2.2 Implement `executeScanModules()` Function
**File:** `token-data-app/src/services/token-scanner.service.js`

**Tasks:**
- [ ] **Task 2.2.1**: Implement bundle detection call
- [ ] **Task 2.2.2**: Implement top holders call
- [ ] **Task 2.2.3**: Implement early buyers call
- [ ] **Task 2.2.4**: Implement fresh wallets call
- [ ] **Task 2.2.5**: Implement whale wallets call
- [ ] **Task 2.2.6**: Implement KOL wallets call
- [ ] **Task 2.2.7**: Implement tracked wallets call
- [ ] **Task 2.2.8**: Implement dev history call
- [ ] **Task 2.2.9**: Implement similar tokens call

**Key Decision:** Run modules in parallel or sequential?
- **Parallel**: Faster, but more API load
- **Sequential**: Slower, but controlled rate limiting
- **Semi**: Part of calls (like fetch holders) - sequential, others parallel

### 2.3 Optimize Module Calls to Share Data
**Reduce duplicate API calls by sharing fetched data between modules**

**Tasks:**
- [ ] **Task 2.3.1**: Fetch `tokenInfo` once and pass to all modules via `options.tokenInfo`
- [ ] **Task 2.3.2**: Fetch holders once and pass to modules that need it:
  - `top-holders` (needs holders)
  - `fresh-wallets` (needs holders)
  - `whale-wallets` (needs holders)
  - `early-buyers` (needs holders or transactions)
- [ ] **Task 2.3.3**: Create shared data fetching layer

---

## Phase 3: Reactive Scanning (Re-scan on Updates) 🔄

### 3.1 Listen to Token Stream Updates
**Subscribe to real-time data and trigger re-scans when needed**

**Tasks:**
- [ ] **Task 3.1.1**: Subscribe to `tokenScannerEvents` for token updates
- [ ] **Task 3.1.2**: Define re-scan triggers:
  - New transaction (affects: early-buyers, fresh-wallets)
  - Holder count change (affects: top-holders, whale-wallets)
  - Price change threshold (optional)
  - Time-based (every X minutes for active tokens)
- [ ] **Task 3.1.3**: Implement debounced re-scan logic (don't scan on every update)

### 3.2 Incremental Updates vs Full Re-scan
**Tasks:**
- [ ] **Task 3.2.1**: Design incremental update strategy:
  - Which modules can update incrementally?
  - Which need full re-scan?
- [ ] **Task 3.2.2**: Implement partial update methods for applicable modules

---

## Phase 4: Memory & Caching Layer 💾

### 4.1 In-Memory Token Scan Cache
**Tasks:**
- [ ] **Task 4.1.1**: Create `ScanCacheManager` service
- [ ] **Task 4.1.2**: Define cache structure:
  ```javascript
  scanCache = Map<tokenAddress, {
    scanData: { bundle_data, fresh_wallets, ... },
    lastScan: timestamp,
    lastUpdate: timestamp,
    scanCount: number,
    isScanning: boolean
  }>
  ```
- [ ] **Task 4.1.3**: Implement cache TTL and eviction policy
- [ ] **Task 4.1.4**: Sync cache with PostgreSQL on intervals

### 4.2 Smart Scan Scheduling
**Tasks:**
- [ ] **Task 4.2.1**: Prioritize tokens by:
  - Active client count (more clients = higher priority)
  - Last scan age
  - Token activity level (trading volume)
- [ ] **Task 4.2.2**: Implement scan queue with priority
- [ ] **Task 4.2.3**: Rate limit scans per token (e.g., max 1 scan per 30 sec)

---

## Phase 5: WebSocket Broadcasting 📡

### 5.1 Broadcast Scan Results to Clients
**Tasks:**
- [ ] **Task 5.1.1**: Define WebSocket event types:
  ```javascript
  { type: 'scanStarted', tokenAddress, modules: [...] }
  { type: 'scanProgress', tokenAddress, module: 'bundle_data', status: 'completed' }
  { type: 'scanCompleted', tokenAddress, data: {...} }
  { type: 'scanUpdate', tokenAddress, module: 'fresh_wallets', data: {...} }
  ```
- [ ] **Task 5.1.2**: Broadcast to subscribed clients only
- [ ] **Task 5.1.3**: Add scan data to initial token subscription (`init-token` event)

### 5.2 Client-Triggered Scans
**Tasks:**
- [ ] **Task 5.2.1**: Handle WebSocket message:
  ```javascript
  { type: 'requestScan', tokenAddress, modules: ['bundle_data', 'fresh_wallets'] }
  ```
- [ ] **Task 5.2.2**: Validate client permissions (rate limiting per user)

---

## Phase 6: Auto-Scan New Tokens 🚀

### 6.1 NATS Integration for New Tokens
**Already partially implemented in `index.js`**

**Tasks:**
- [ ] **Task 6.1.1**: Verify NATS subscription to `SUBJECTS.MANAGER.LATEST`
- [ ] **Task 6.1.2**: Configure which modules to run for new tokens (fast modules only?)
- [ ] **Task 6.1.3**: Add scan delay after token creation (wait for initial trades?)

### 6.2 Graduated Scanning Strategy
**Different scan intensity based on token age/activity**

**Tasks:**
- [ ] **Task 6.2.1**: Define scan levels:
  | Level | Trigger | Modules |
  |-------|---------|---------|
  | Quick | New token | bundle_data, top_holders |
  | Standard | 5 min old | + early_buyers, fresh_wallets |
  | Full | 30 min old | All 9 modules |
  | Periodic | Every hour | Re-scan all |

- [ ] **Task 6.2.2**: Implement graduated scan scheduler

---

## Phase 7: API Enhancements 🔌

### 7.1 REST API Improvements
**File:** `token-data-app/index.js`

**Tasks:**
- [ ] **Task 7.1.1**: Add endpoint: `GET /api/scanner/:tokenAddress/module/:moduleName`
- [ ] **Task 7.1.2**: Add endpoint: `POST /api/scanner/scan` with module selection
- [ ] **Task 7.1.3**: Add endpoint: `GET /api/scanner/queue` - view scan queue
- [ ] **Task 7.1.4**: Add endpoint: `GET /api/scanner/stats` - scanning statistics

### 7.2 NATS API Enhancements
**Tasks:**
- [ ] **Task 7.2.1**: Add subject for partial scan: `TOKEN_SCANNER.SCAN_MODULE`
- [ ] **Task 7.2.2**: Add subject for scan status: `TOKEN_SCANNER.STATUS`

---

## Phase 8: Performance & Monitoring 📊

### 8.1 Rate Limiting & Throttling
**Tasks:**
- [ ] **Task 8.1.1**: Implement global rate limiter for Helius RPC calls
- [ ] **Task 8.1.2**: Implement global rate limiter for SolanaTracker API calls
- [ ] **Task 8.1.3**: Add retry logic with exponential backoff
- [ ] **Task 8.1.4**: Track API usage per module

### 8.2 Logging & Metrics
**Tasks:**
- [ ] **Task 8.2.1**: Add structured logging with scan durations
- [ ] **Task 8.2.2**: Track metrics:
  - Scans per minute/hour
  - Average scan duration per module
  - Cache hit/miss ratio
  - API call counts
- [ ] **Task 8.2.3**: Add health check for scanner service

### 8.3 Error Handling
**Tasks:**
- [ ] **Task 8.3.1**: Graceful degradation (skip failed modules, continue others)
- [ ] **Task 8.3.2**: Retry failed modules separately
- [ ] **Task 8.3.3**: Dead letter queue for consistently failing tokens

---

## Phase 9: Testing 🧪

### 9.1 Integration Tests
**Tasks:**
- [ ] **Task 9.1.1**: Test scanner service with mock data
- [ ] **Task 9.1.2**: Test WebSocket scan broadcasting
- [ ] **Task 9.1.3**: Test NATS integration
- [ ] **Task 9.1.4**: Load test with multiple concurrent scans

### 9.2 Live Tests
**Tasks:**
- [ ] **Task 9.2.1**: Create `test/test-scanner-integration.js`
- [ ] **Task 9.2.2**: Test full scan flow end-to-end

---

## Phase 10: Documentation 📚

### 10.1 Update Documentation
**Tasks:**
- [ ] **Task 10.1.1**: Update `token-data-app/README.md` with scanner features
- [ ] **Task 10.1.2**: Document WebSocket scan events in `docs/`
- [ ] **Task 10.1.3**: Document REST API scanner endpoints
- [ ] **Task 10.1.4**: Create architecture diagram

---

## Priority Order (Recommended)

| Priority | Phase | Est. Time | Impact |
|----------|-------|-----------|--------|
| 🔴 P0 | Phase 2 (Core Integration) | 4-6 hours | Required |
| 🔴 P0 | Phase 5.1 (WebSocket Broadcast) | 2-3 hours | Required |
| 🟠 P1 | Phase 4.1 (Memory Cache) | 2-3 hours | High |
| 🟠 P1 | Phase 3.1 (Reactive Scan) | 3-4 hours | High |
| 🟡 P2 | Phase 6 (Auto-scan) | 2-3 hours | Medium |
| 🟡 P2 | Phase 8.1 (Rate Limiting) | 2-3 hours | Medium |
| 🟢 P3 | Phase 7 (API Enhancements) | 2-3 hours | Nice to have |
| 🟢 P3 | Phase 9 (Testing) | 3-4 hours | Nice to have |
| ⚪ P4 | Phase 10 (Documentation) | 2-3 hours | Nice to have |

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              TOKEN DATA APP                                  │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌──────────────────┐     ┌──────────────────┐     ┌──────────────────────┐ │
│  │  WebSocket Server│     │  REST API Server │     │  NATS Subscriber     │ │
│  │  (Real-time)     │     │  (HTTP endpoints)│     │  (New tokens stream) │ │
│  └────────┬─────────┘     └────────┬─────────┘     └──────────┬───────────┘ │
│           │                        │                          │              │
│           └────────────────────────┼──────────────────────────┘              │
│                                    │                                         │
│                                    ▼                                         │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                      TOKEN SCANNER SERVICE                              ││
│  │  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────────────┐  ││
│  │  │ Scan Queue      │  │ Scan Cache      │  │ Active Scans Tracker    │  ││
│  │  │ (Priority-based)│  │ (In-memory)     │  │ (Prevent duplicates)    │  ││
│  │  └────────┬────────┘  └────────┬────────┘  └────────────┬────────────┘  ││
│  │           │                    │                        │               ││
│  │           └────────────────────┼────────────────────────┘               ││
│  │                                │                                        ││
│  │                                ▼                                        ││
│  │  ┌─────────────────────────────────────────────────────────────────┐   ││
│  │  │                    SCANNER MODULES                               │   ││
│  │  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐            │   ││
│  │  │  │ Bundle   │ │ Top      │ │ Early    │ │ Fresh    │            │   ││
│  │  │  │ Checker  │ │ Holders  │ │ Buyers   │ │ Wallets  │            │   ││
│  │  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘            │   ││
│  │  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────┐ │   ││
│  │  │  │ Whale    │ │ KOL      │ │ Tracked  │ │ Dev      │ │Similar │ │   ││
│  │  │  │ Wallets  │ │ Wallets  │ │ Wallets  │ │ History  │ │Tokens  │ │   ││
│  │  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └────────┘ │   ││
│  │  └─────────────────────────────────────────────────────────────────┘   ││
│  └─────────────────────────────────────────────────────────────────────────┘│
│                                    │                                         │
│                                    ▼                                         │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                         DATA LAYER                                      ││
│  │  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────────────┐  ││
│  │  │ PostgreSQL      │  │ Redis Cache     │  │ Solana Tracker API      │  ││
│  │  │ (TokenScan)     │  │ (Optional)      │  │ + Helius RPC            │  ││
│  │  └─────────────────┘  └─────────────────┘  └─────────────────────────┘  ││
│  └─────────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## Quick Start: First 3 Tasks

1. **Task 2.1.1**: Choose module import strategy (recommended: Option D - relative import)
2. **Task 2.2.1-2.2.9**: Implement all module calls in `executeScanModules()`
3. **Task 5.1.3**: Add scan data to `init-token` WebSocket event

---

## Module Dependencies & Shared Data

To optimize API calls, modules can share fetched data:

```
┌─────────────────────────────────────────────────────────────────┐
│                    SHARED DATA LAYER                            │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  tokenInfo (fetch once) ────────────────────────────────────┐   │
│      │                                                       │   │
│      ├─► bundle-checker (needs: poolAddresses, deployer)    │   │
│      ├─► fresh-wallets (needs: creationTimestamp)           │   │
│      ├─► dev-history (needs: deployer)                      │   │
│      └─► similar-tokens (needs: deployer)                   │   │
│                                                              │   │
│  holders (fetch once) ──────────────────────────────────────┤   │
│      │                                                       │   │
│      ├─► top-holders (primary consumer)                     │   │
│      ├─► fresh-wallets (options.holders)                    │   │
│      ├─► whale-wallets (options.holders)                    │   │
│      └─► kol-wallets (options.holders)                      │   │
│                                                              │   │
│  transactions (fetch once) ─────────────────────────────────┤   │
│      │                                                       │   │
│      ├─► bundle-checker (primary consumer)                  │   │
│      └─► early-buyers (primary consumer)                    │   │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Database Schema Reference

```sql
CREATE TABLE token_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_address VARCHAR NOT NULL UNIQUE,
  
  -- Scanner module results (JSONB for flexibility)
  bundle_data JSONB DEFAULT NULL,
  tracked_wallets JSONB DEFAULT NULL,
  kol_wallets JSONB DEFAULT NULL,
  whale_wallets JSONB DEFAULT NULL,
  fresh_wallets JSONB DEFAULT NULL,
  top_holder_wallets JSONB DEFAULT NULL,
  early_buyer_wallets JSONB DEFAULT NULL,
  dev_tokens_history JSONB DEFAULT NULL,
  similar_tokens JSONB DEFAULT NULL,
  
  -- Status tracking
  status VARCHAR DEFAULT NULL,  -- pending, scanning, completed, failed
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indices for fast lookups
CREATE INDEX idx_token_scan_address ON token_scans(token_address);
CREATE INDEX idx_token_scan_status ON token_scans(status);
CREATE INDEX idx_token_scan_updated_at ON token_scans(updated_at);
```
