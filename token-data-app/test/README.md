# Token Data App Tests

This folder contains all tests for the Token Data App, including WebSocket integration tests for the scanner.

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
   # Full scanner E2E test (recommended for first-time)
   npm run test:scanner:e2e

   # Interactive scanner test
   npm run test:scanner:ws

   # General WebSocket test  
   npm run test:ws
   ```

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

- **transactionUpdate** 💰 - New buy/sell transactions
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
- All unique update types are saved to JSON files for inspection

### Example Output

```
================================================================================
Real-Time Updates Test
================================================================================
WebSocket URL: ws://localhost:4324/ws
Token: 6BHTF2qS...
Duration: 60s
================================================================================

✅ Connected
📤 Subscribing to token...

📦 Received initialTokenInfo
📦 Received initialTransactionsData
📦 Received initialStatsData
📦 Received initialTopTradersData
📦 Received initialHoldersData
📦 Received initialHoldersChartData
✅ Subscription confirmed

🔄 Monitoring real-time updates...

💰 transactionUpdate (+5.3s)
   BUY | 1250000 tokens | $0.000012 | 5x7Gh9...
🏊 primaryUpdate (+5.4s)
   Price: $0.00001234 | MC: $12345 | Liq: $5678
📊 statsUpdate (+10.2s)
   Stats for: 5m, 15m, 1h, 4h, 24h

...

================================================================================
📊 Test Summary
================================================================================

⏱️  Timing:
  Test duration:           60.0s
  Time to first update:    5.3s
  Total messages:          25
  Total updates:           18
  Updates per second:      0.30

📈 Updates by Type:
  💰 transactionUpdate      12 (66.7%)
  🏊 primaryUpdate           3 (16.7%)
  📊 statsUpdate             2 (11.1%)
  👥 holdersUpdate           1 (5.6%)

💾 Saving Samples:
  ✓ transactionUpdate.json (12 total)
  ✓ primaryUpdate.json (3 total)
  ✓ statsUpdate.json (2 total)
  ✓ holdersUpdate.json (1 total)

Location: test/data/updates/

================================================================================
✅ Updates received successfully!
================================================================================
```

## test-initial-data.js

Tests initial data loading when subscribing to a token. Saves all initial data messages to the `test/initial/` directory.

### Usage

```bash
node test/test-initial-data.js <TOKEN_ADDRESS>
```
