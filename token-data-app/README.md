# Token-Data-App (Token Scanner)

Real-time token data streaming service with WebSocket support for Solana tokens.

---

## 📖 Overview

This service provides real-time token data to clients via WebSocket connections. It efficiently manages subscriptions to Solana Tracker data streams and serves multiple clients from a single data source per token.

### Key Features

- **Real-time Updates**: 8 different WebSocket streams per token
- **Efficient Resource Usage**: Single subscription per token, shared across all clients
- **Memory Retention**: 5-minute cache for tokens after clients disconnect
- **Periodic Data**: Chart data, top traders, and holders fetched every 15 seconds
- **User Tracking**: Associates subscriptions with user IDs for analytics
- **Shared Database Access**: ⭐ Read-only access to other services' databases (wallet, etc.)

---

## 🚀 Quick Start

### Installation

```bash
npm install
```

### Configuration

Create a `.env` file with required variables (see `.env.example`)

### Run

```bash
# Production
npm start

# Development (with auto-reload)
npm run dev
```

### Testing

```bash
# Test WebSocket connection
npm run test:ws

# See test/ folder for more options
```

---

## 🏗️ Architecture

```
┌─────────────┐
│   Clients   │ (Multiple users, multiple connections)
└──────┬──────┘
       │
       │ WebSocket connections
       ▼
┌──────────────────────────────────┐
│   WebSocket Service              │
│   - Handles client connections   │
│   - Manages subscriptions        │
│   - Broadcasts updates           │
└──────┬───────────────────────────┘
       │
       │ Requests token data
       ▼
┌──────────────────────────────────┐
│   Token Stream Manager           │
│   - Tracks active tokens         │
│   - Manages client interests     │
│   - Handles cleanup (5min)       │
└──────┬───────────────────────────┘
       │
       │ Creates subscriptions
       ▼
┌──────────────────────────────────┐
│   WebSocket Token Updater        │
│   - 8 Solana Tracker streams     │
│   - Single sub per token         │
│   - Emits updates via events     │
└──────┬───────────────────────────┘
       │
       │ Real-time data
       ▼
┌──────────────────────────────────┐
│   Solana Tracker Datastream      │
└──────────────────────────────────┘

       +

┌──────────────────────────────────┐
│   Periodic Token Data Service    │
│   - Chart data (5 intervals)     │
│   - Top traders                  │
│   - Holders                      │
│   - Fetched every 15s            │
└──────────────────────────────────┘
```

---

## 📊 Data Streams

### Real-Time (WebSocket from Solana Tracker)

1. **Transactions** - Buy/sell trades
2. **Price** - Price updates
3. **Primary** - Pool/liquidity data
4. **Snipers** - Sniper activity
5. **Insiders** - Insider trading
6. **Dev Holding** - Developer holdings
7. **Top 10** - Top 10 holders
8. **Stats** - Trading statistics

### Periodic (REST API, every 15s)

9. **Chart Data** - OHLCV (1m, 5m, 15m, 1h, 1d)
10. **Top Traders** - Top traders list
11. **Holders** - Token holders list

---

## 📁 Project Structure

```
token-data-app/
├── index.js                    # Entry point
├── package.json                # Dependencies & scripts
├── src/
│   ├── config/                 # Configuration
│   ├── controllers/            # API controllers
│   ├── services/               # Business logic
│   │   ├── websocket.service.js              # WebSocket server
│   │   ├── token-stream-manager.service.js   # Subscription manager
│   │   ├── websocket-token-updater.service.js # Solana Tracker subs
│   │   ├── periodic-token-data.service.js    # Periodic data fetcher
│   │   ├── event-emitter.service.js          # Event system
│   │   └── token.service.js                  # Token data API
│   ├── routes/                 # API routes
│   └── test/                   # Old test files
└── test/                       # Test suite
    ├── test-websocket.js       # Main WebSocket test
    ├── data/                   # Test output (gitignored)
    │   └── .gitignore
    ├── docs/                   # Documentation
    │   ├── INDEX.md
    │   ├── WEBSOCKET_SUBSCRIPTIONS_AND_EMISSIONS.md
    │   ├── TOKEN_WEBSOCKET_ANALYSIS.md
    │   ├── STREAMING_DATA_IMPLEMENTATION.md
    │   └── TEST_README.md
    └── README.md               # Test guide
```

---

## 🧪 Testing

See the [test/README.md](test/README.md) for comprehensive testing guide.

### Quick Test

```bash
npm run test:ws
```

This will:

1. Connect to the WebSocket server
2. Subscribe to a token (configurable)
3. Log all updates to console
4. Save one example of each event type to `test/data/`
5. Display statistics on exit (Ctrl+C)

### Configure Test

Edit `test/test-websocket.js`:

```javascript
const CONFIG = {
  WS_URL: 'ws://localhost:3000/ws',
  USER_ID: 'your_user_id',
  TOKEN_ADDRESS: 'token_mint_address',
};
```

---

## 📚 Documentation

### WebSocket & Real-time Streaming

Comprehensive documentation is available in the `test/docs/` folder:

- **[test/docs/INDEX.md](test/docs/INDEX.md)** - Documentation index
- **[test/docs/WEBSOCKET_SUBSCRIPTIONS_AND_EMISSIONS.md](test/docs/WEBSOCKET_SUBSCRIPTIONS_AND_EMISSIONS.md)** - Complete WebSocket event reference
- **[test/docs/TOKEN_WEBSOCKET_ANALYSIS.md](test/docs/TOKEN_WEBSOCKET_ANALYSIS.md)** - Architecture deep-dive
- **[test/docs/STREAMING_DATA_IMPLEMENTATION.md](test/docs/STREAMING_DATA_IMPLEMENTATION.md)** - Implementation details

### Shared Database Access ⭐ NEW

Documentation for accessing other services' databases:

- **[../../SHARED_DATABASE.md](../../SHARED_DATABASE.md)** - Simple guide for shared database usage

---

## 🔌 Client Integration

### Connect to WebSocket

```javascript
const ws = new WebSocket('ws://localhost:3000/ws');
```

### Subscribe to Token

```javascript
ws.send(
  JSON.stringify({
    type: 'subscribe',
    tokenAddress: 'So11111111111111111111111111111111111111112',
    userId: 'your_user_id', // Optional but recommended
  })
);
```

### Receive Updates

```javascript
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);

  switch (message.type) {
    case 'transactionUpdate':
      // Handle new trade
      console.log('New trade:', message.data);
      break;

    case 'priceUpdate':
      // Handle price change
      console.log('Price:', message.data.price);
      break;

    // ... handle other events
  }
};
```

### Keepalive (recommended)

```javascript
// Send keepalive every 60 seconds
setInterval(() => {
  ws.send(
    JSON.stringify({
      type: 'keepalive',
      tokenAddress: 'token_address',
    })
  );
}, 60000);
```

See [test/docs/WEBSOCKET_SUBSCRIPTIONS_AND_EMISSIONS.md](test/docs/WEBSOCKET_SUBSCRIPTIONS_AND_EMISSIONS.md) for complete event structures.

---

## 🎯 Key Concepts

### Single Subscription Model

- Only **one** Solana Tracker subscription per token
- Multiple clients share the same data stream
- Efficient use of WebSocket connections and API credits

### Memory Retention

- Tokens remain in memory for **5 minutes** after last client disconnects
- Prevents unnecessary re-subscriptions for brief client disconnections
- Configurable in `token-stream-manager.service.js`

### User Tracking

- Each subscription can include a `userId`
- Server tracks which users are interested in which tokens
- Enables future features like user-specific filtering or analytics

---

## 🛠️ Available Scripts

```bash
npm start              # Start production server
npm run dev            # Start with nodemon (auto-reload)
npm test               # Run all tests
npm run test:ws        # Test WebSocket connection
npm run test:ws:old    # Old WebSocket test
npm run test:chart     # Test chart data
npm run test:frontend  # Frontend integration test
npm run test:cleanup   # Token cleanup timing test
npm run live           # Live data viewer
npm run live:chart     # Live chart viewer
```

---

## 🐛 Troubleshooting

### WebSocket Won't Connect

- Check if service is running: `npm start`
- Verify port 3000 is available
- Check firewall settings

### No Data Received

- Verify token address is valid
- Check Solana Tracker connection
- Review server logs for errors
- Run `npm run test:ws` to debug

### Memory Issues

- Adjust token cache time in `token-stream-manager.service.js`
- Monitor active subscriptions via logs
- Check for memory leaks with multiple clients

---

## 📈 Performance

### Metrics

- **Memory per Token**: ~5-10 MB (including chart data)
- **Subscriptions per Token**: 8 Solana Tracker streams
- **Periodic Fetch Interval**: 15 seconds
- **Cache Duration**: 5 minutes (configurable)

### Optimization Tips

- Increase cache duration for frequently accessed tokens
- Batch chart data requests
- Use Redis for distributed deployment
- Monitor Solana Tracker rate limits

---

## 🤝 Contributing

1. Read the documentation in `test/docs/`
2. Run tests to ensure nothing breaks: `npm test`
3. Add tests for new features
4. Update documentation as needed

---

## 📝 License

ISC

---

**For detailed testing and development information, see [test/README.md](test/README.md)**
