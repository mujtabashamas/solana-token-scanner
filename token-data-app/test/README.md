# Token Data App Tests

This folder contains all tests for the Token Data App, including WebSocket integration tests and scanner bridge tests.

---

## 🚀 Quick Start

### Prerequisites

1. **Start Docker** (for NATS messaging):
   ```bash
   # Start Docker Desktop first, then:
   cd token-data-app
   docker compose up -d nats-server-app nats-server-worker
   ```

2. **Start the server**:
   ```bash
   npm start
   ```

3. **Run tests** (in another terminal):
   ```bash
   # Scanner bridge tests
   npm run test:scanner:bridge:unit        # Unit tests (no server needed)
   npm run test:scanner:bridge:integration # Integration tests
   npm run test:scanner:bridge:live        # Live WebSocket tests
   
   # General scanner tests
   npm run test:scanner:e2e                # E2E test
   npm run test:scanner:ws                 # Interactive test
   
   # WebSocket tests
   npm run test:ws                         # General WebSocket test
   ```

---

## 🧪 Scanner Bridge Tests

### test-scanner-bridge-unit.js (No Server Required)

**Unit test for scanner bridge with mock data:**

```bash
npm run test:scanner:bridge:unit
# or
node test/test-scanner-bridge-unit.js
```

Tests:
- ✅ Wallet index building from scan data
- ✅ Transaction enrichment with wallet tags
- ✅ All 9 wallet flags (Sniper, Insider, Whale, Fresh, KOL, Top Holder, Tracked, Dev, Early Buyer)
- ✅ Enrichment status handling

**No server required** - Uses mock fixtures from `test/fixtures/`

### test-scanner-bridge-integration.js

**Integration test with real server and mock transactions:**

```bash
npm run test:scanner:bridge:integration
# or
node test/test-scanner-bridge-integration.js [tokenAddress] [durationMs]
```

Example:
```bash
node test/test-scanner-bridge-integration.js 11111111111111111111111111111111 25000
```

Tests:
- ✅ Connect to running server
- ✅ Subscribe to token and wait for scan
- ✅ Extract real wallet addresses from scan data
- ✅ Send mock transactions using real wallets
- ✅ Verify enrichment works correctly
- ✅ Report enrichment rates and tag distributions

### test-scanner-bridge-live-websocket.js

**Live WebSocket test tracking real transactions:**

```bash
npm run test:scanner:bridge:live
# or
node test/test-scanner-bridge-live-websocket.js [tokenAddress]
```

Tests:
- ✅ Real-time transaction enrichment
- ✅ Enrichment rate tracking
- ✅ Wallet tag distribution
- ✅ Large trade detection
- ✅ Saves results to `test/output/`

### test-scanner-bridge-live-with-scan.js

**Live test with scan tracking and mock transactions:**

```bash
node test/test-scanner-bridge-live-with-scan.js [tokenAddress] [durationSecs]
```

Example:
```bash
node test/test-scanner-bridge-live-with-scan.js 11111111111111111111111111111111 60
```

Tests:
- ✅ Scan completion tracking
- ✅ Wallet counts per category
- ✅ Mock transaction testing
- ✅ Enrichment verification

### scanner-realtime-bridge.test.js

**Comprehensive unit tests for scanner bridge service:**

```bash
node test/scanner-realtime-bridge.test.js
```

Tests all scanner bridge functionality with detailed assertions.

---

## 🧪 Scanner WebSocket Tests

### test-scanner-e2e.js (Recommended)

**End-to-end test of the complete scanner flow:**

```bash
npm run test:scanner:e2e
```

Tests the full WebSocket flow:
1. ✅ Connect to WebSocket server
2. ✅ Subscribe to token (triggers automatic scan)
3. ✅ Receive scan status updates
4. ✅ Receive init-token with scan data
5. ✅ Verify scanner modules produce results
6. ✅ Test manual rescan request

### test-scanner-websocket.js

**Interactive scanner test with detailed logging:**

```bash
npm run test:scanner:ws
```

Features:
- Real-time event logging with colors
- Saves event samples to `test/data/scanner/`
- Statistics summary on exit (Ctrl+C)

---

## test-realtime-updates.js

Tests real-time WebSocket updates for token data.

### Usage

```bash
# Test with default token (60 seconds)
node test/test-realtime-updates.js

# Test with specific token
node test/test-realtime-updates.js <TOKEN_ADDRESS>

# Test with custom duration (in milliseconds)
node test/test-realtime-updates.js <TOKEN_ADDRESS> 120000
```

### What It Tests

This test monitors all real-time update types:

- **transactionUpdate** 💰 - New buy/sell transactions (now with wallet tags!)
- **priceUpdate** 💵 - Price changes
- **primaryUpdate** 🏊 - Primary pool data (price, liquidity, market cap)
- **metadataUpdate** 📝 - Token metadata updates
- **holdersUpdate** 👥 - Current holders list updates
- **holdersChartUpdate** 📈 - Holders chart time series data
- **statsUpdate** 📊 - Token stats across timeframes (5m, 15m, 1h, etc.)
- **snipers** 🎯 - Sniper wallet updates
- **insiders** 🔒 - Insider wallet updates
- **devHolding** 👨‍💻 - Developer holdings updates
- **top10Update** 🔟 - Top 10 holders updates
- **topTradersData** 🏆 - Top traders updates

### Output

The test will:

1. Connect to the WebSocket server
2. Subscribe to the specified token
3. Monitor and log all updates in real-time
4. Save sample data for each update type to `test/data/updates/`
5. Generate a comprehensive summary at the end

### Expected Behavior

**No updates received:**

- This is **normal** for tokens with low trading activity
- Updates only occur when there's actual activity (transactions, price changes, etc.)
- Try testing with a more actively traded token or increase the duration

**Updates received:**

- The test will show each update with:
  - Icon and colored label
  - Timestamp (time elapsed since start)
  - Key data points from the update
  - **NEW:** Wallet tags for transactions (isSniper, isWhale, etc.)
- All unique update types are saved to JSON files for inspection

---

## test-initial-data.js

Tests initial data loading when subscribing to a token. Saves all initial data messages to the `test/initial/` directory.

### Usage

```bash
node test/test-initial-data.js <TOKEN_ADDRESS>
```

---

## 📁 Test Fixtures

### fixtures/mock-scan-data.json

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

### fixtures/mock-transactions.json

20 mock transactions for testing enrichment:
- Various wallet types (sniper, whale, KOL, insider, fresh, dev, tracked, top holder, early buyer, unknown)
- Mix of buy and sell transactions
- Realistic amounts and timestamps

---

## 📊 Test Output

Tests save output to:
- `test/data/updates/` - Real-time update samples
- `test/data/scanner/` - Scanner event samples
- `test/output/` - Scanner bridge test results
- `test/fixtures/` - Mock data for unit tests

---

## 🎯 Wallet Tag Testing

The scanner bridge enriches transactions with 9 wallet types:

| Tag | Description | Permanent? |
|-----|-------------|------------|
| `isSniper` | Bought in first block | ✅ Yes |
| `isInsider` | Bundled with dev | ✅ Yes |
| `isWhale` | Holds > threshold % | ✅ Yes (promoted, never demoted) |
| `isTopHolder` | In top N holders | ❌ No (recalculated) |
| `isKol` | Key Opinion Leader | ✅ Yes |
| `isFresh` | New wallet | ✅ Yes |
| `isTracked` | User watchlist | ✅ Yes |
| `isDev` | Developer wallet | ✅ Yes |
| `isEarlyBuyer` | Early buyer | ✅ Yes |

Additional flags:
- `isLargeTrade` - Transaction > $1,000 OR > 0.5% supply

---

## 🔧 NPM Scripts

Add these to `package.json`:

```json
{
  "scripts": {
    "test:scanner:bridge:unit": "node test/test-scanner-bridge-unit.js",
    "test:scanner:bridge:integration": "node test/test-scanner-bridge-integration.js",
    "test:scanner:bridge:live": "node test/test-scanner-bridge-live-websocket.js",
    "test:scanner:bridge:live-scan": "node test/test-scanner-bridge-live-with-scan.js"
  }
}
```

---

## 📚 Related Documentation

- `../docs/REALTIME_SCANNER_BRIDGE.md` - Full architecture documentation
- `../docs/SCANNER_REALTIME_BRIDGE_UPDATES.md` - Complete changelog
- `../docs/SCANNER_BRIDGE_UPDATE_SUMMARY.md` - Integration summary
- `TESTING.md` - Quick testing guide
