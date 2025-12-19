# Token Scanner Service Integration Guide

## Overview

The Token Scanner Service provides an entry point for scanning tokens and storing comprehensive analysis data. It integrates seamlessly with the existing Token Data App architecture, leveraging in-memory token data, database storage, and real-time updates.

## Architecture Integration

### Service Location
- **Service File**: `src/services/token-scanner.service.js`
- **Entity**: `src/entities/token-scan.entity.js`
- **Integration Point**: `index.js`

### Data Flow

```
┌─────────────────┐
│  Client Connects │ (WebSocket)
│  & Subscribes    │
└────────┬────────┘
         │
         ▼
┌─────────────────────────┐
│  WebSocket Service      │
│  - handleSubscribe()    │
│  - Checks scan status   │
└────────┬────────────────┘
         │
         ├─────────────────┐
         │                 │
         ▼                 ▼
┌─────────────────────────┐  ┌──────────────────┐
│  token-scanner.service  │  │  Broadcast Status│
│  - scanToken()          │  │  to All Clients  │
│  - executeScanModules() │  └──────────────────┘
└────────┬────────────────┘
         │
         ├─────────────────┐
         │                 │
         ▼                 ▼
┌─────────────────┐  ┌──────────────────┐
│  Token Memory   │  │  Database (PG)   │
│  (Real-time)    │  │  TokenScan Entity │
└─────────────────┘  └──────────────────┘
```

## Key Features

### 1. **Entry Point Functions**

#### `scanToken(tokenAddress, options)`
Main entry point to start scanning a token.

```javascript
const tokenScanner = require('./src/services/token-scanner.service');

// Basic scan
const result = await tokenScanner.scanToken('So11111111111111111111111111111111111111112');

// With options
const result = await tokenScanner.scanToken(tokenAddress, {
  forceRescan: false,    // Force rescan even if already scanned
  skipIfActive: true,    // Skip if scan is already in progress
});
```

**Returns:**
```javascript
{
  status: "success" | "already_scanned" | "already_scanning" | "error",
  tokenAddress: "So111...",
  scanResults: { /* scan data */ },
  message: "Token scan completed successfully"
}
```

#### `scanMultipleTokens(tokenAddresses, options)`
Scan multiple tokens in batch.

```javascript
const results = await tokenScanner.scanMultipleTokens([
  'token1...',
  'token2...',
  'token3...'
], options);

// Returns:
// {
//   successful: ['token1...', 'token2...'],
//   failed: [{ tokenAddress: 'token3...', error: '...' }],
//   skipped: []
// }
```

### 2. **Token Memory Access**

The scanner can access real-time token data from memory (token-stream-manager).

#### `getTokenDataFromMemory(tokenAddress)`
Get token data directly from memory cache.

```javascript
const memoryData = tokenScanner.getTokenDataFromMemory(tokenAddress);

// Returns:
// {
//   initialData: { /* full structured token data */ },
//   data: { /* partial updates */ },
//   lastUpdate: 1234567890,
//   updateCount: 42,
//   subscriptionActive: true,
//   clientCount: 5,
//   formattedData: { /* formatted data from stream manager */ }
// }
```

**Data Structure:**
- `initialData`: Complete token data structure including:
  - `tokenInfo`: Token metadata (name, symbol, image, etc.)
  - `poolData`: Pool/liquidity information
  - `statsData`: Trading statistics
  - `holdersData`: Holder information
  - `transactionsData`: Transaction history
  - `price`, `volume`, `marketCap`, `liquidity`: Market data
- `data`: Partial updates (if any)
- `lastUpdate`: Timestamp of last update
- `updateCount`: Number of real-time updates received
- `subscriptionActive`: Whether WebSocket subscription is active
- `clientCount`: Number of clients watching this token

#### `isTokenInMemory(tokenAddress)`
Check if token is currently in memory.

```javascript
if (tokenScanner.isTokenInMemory(tokenAddress)) {
  // Token is being actively tracked
  const data = tokenScanner.getTokenDataFromMemory(tokenAddress);
}
```

#### `getTokenDataWithFallback(tokenAddress)`
Get token data with automatic fallback: memory → database → service.

```javascript
const result = await tokenScanner.getTokenDataWithFallback(tokenAddress);

// Returns:
// {
//   source: "memory" | "database" | "service" | null,
//   data: { /* token data */ },
//   metadata: { /* additional metadata */ }
// }
```

**Fallback Strategy:**
1. **Memory** (fastest, most up-to-date) - Real-time data from token-stream-manager
2. **Database** (fast, persistent) - Stored token data from PostgreSQL
3. **Service** (slowest, always available) - Fresh fetch from token service

### 3. **Database Operations**

#### `getScanResults(tokenAddress)`
Retrieve scan results from database.

```javascript
const scanResults = await tokenScanner.getScanResults(tokenAddress);

// Returns TokenScan entity:
// {
//   id: "uuid",
//   token_address: "So111...",
//   bundle_data: { /* ... */ },
//   tracked_wallets: [ /* ... */ ],
//   kol_wallets: [ /* ... */ ],
//   whale_wallets: [ /* ... */ ],
//   fresh_wallets: [ /* ... */ ],
//   top_holder_wallets: [ /* ... */ ],
//   early_buyer_wallets: [ /* ... */ ],
//   dev_tokens_history: [ /* ... */ ],
//   similar_tokens: [ /* ... */ ],
//   status: "completed",
//   updated_at: "2024-01-01T00:00:00Z"
// }
```

#### `updateScanResults(tokenAddress, scanResults)`
Update scan results in database.

```javascript
await tokenScanner.updateScanResults(tokenAddress, {
  bundle_data: { /* ... */ },
  tracked_wallets: [ /* ... */ ],
  kol_wallets: [ /* ... */ ],
  // ... other fields
});
```

### 4. **Reactive Updates**

The scanner updates automatically when new token data arrives via WebSocket. No periodic scanning is needed - the scanner reacts to real-time data updates from the token stream manager.

When new data arrives:
- Scanner can access updated data from memory using `getTokenDataFromMemory()`
- Scan modules can be triggered to update specific fields
- Results are saved to the database automatically

## WebSocket Integration

The scanner is **automatically integrated with WebSocket subscriptions**. When clients subscribe to a token via WebSocket, scanning starts automatically.

### How It Works

1. **Client Subscribes** → WebSocket receives subscription message
2. **First Client Check** → If this is the first client subscribing, scan starts automatically
3. **Status Broadcast** → All clients watching the token receive scan status updates
4. **Real-time Updates** → Scan progress and completion broadcasted via WebSocket

### WebSocket Events

#### `scanStatus` Event (sent to all clients watching a token)

```javascript
{
  type: "scanStatus",
  tokenAddress: "So11111111111111111111111111111111111111112",
  status: "scanning" | "completed" | "failed" | "pending" | "already_scanned",
  scanResults: { /* scan data */ }, // if completed
  scanData: { /* database record */ }, // if available
  error: "error message", // if failed
  message: "Status message",
  timestamp: 1234567890
}
```

### Client Integration Example

```javascript
// Connect to WebSocket
const ws = new WebSocket('ws://localhost:3000/ws');

ws.on('open', () => {
  // Subscribe to token - this will trigger scanning if first client
  ws.send(JSON.stringify({
    type: 'subscribe',
    tokenAddress: 'So11111111111111111111111111111111111111112',
    userId: 'your_user_id'
  }));
});

ws.on('message', (data) => {
  const message = JSON.parse(data.toString());
  
  switch (message.type) {
    case 'subscribed':
      console.log('Subscribed to token');
      break;
      
    case 'scanStatus':
      console.log(`Scan Status: ${message.status}`);
      
      if (message.status === 'scanning') {
        console.log('Scan in progress...');
      } else if (message.status === 'completed') {
        console.log('Scan completed!', message.scanResults);
      } else if (message.status === 'failed') {
        console.error('Scan failed:', message.error);
      }
      break;
      
    // Other events: transactionUpdate, priceUpdate, etc.
  }
});
```

### Multiple Clients Scenario

When multiple clients subscribe to the same token:

1. **First Client** → Triggers scan start, receives `scanStatus: "scanning"`
2. **Subsequent Clients** → Receive current scan status immediately:
   - If scanning: `scanStatus: "scanning"`
   - If completed: `scanStatus: "completed"` with scan data
   - If failed: `scanStatus: "failed"` with error
3. **All Clients** → Receive scan completion/failure updates in real-time

### Multiple Token Management

Different clients can subscribe to different tokens simultaneously:

- Each token scan starts independently when first client subscribes
- Clients only receive scan status for tokens they're subscribed to
- Multiple tokens can be scanned concurrently

### Testing

Run the test script:

```bash
npm run test:scanner:ws
```

The test covers:
- **Scenario 1**: Multiple clients subscribing to the same token
- **Scenario 2**: Different clients subscribing to different tokens

Test verifies:
- Scan starts automatically
- All clients receive scan status updates
- Multiple tokens can be managed independently

## Implementing Scan Modules

### Extending `executeScanModules()`

The `executeScanModules()` function is where you implement your scanning logic:

```javascript
// In token-scanner.service.js
const executeScanModules = async (tokenAddress, scanRecord) => {
  const results = {
    bundle_data: scanRecord.bundle_data || null,
    tracked_wallets: scanRecord.tracked_wallets || null,
    kol_wallets: scanRecord.kol_wallets || null,
    whale_wallets: scanRecord.whale_wallets || null,
    fresh_wallets: scanRecord.fresh_wallets || null,
    top_holder_wallets: scanRecord.top_holder_wallets || null,
    early_buyer_wallets: scanRecord.early_buyer_wallets || null,
    dev_tokens_history: scanRecord.dev_tokens_history || null,
    similar_tokens: scanRecord.similar_tokens || null,
  };

  // Get token data from memory (fastest, most up-to-date)
  const memoryData = getTokenDataFromMemory(tokenAddress);
  
  // Or use fallback to get data from any source
  const tokenData = await getTokenDataWithFallback(tokenAddress);

  // Example: Scan bundle data
  try {
    if (memoryData?.initialData) {
      results.bundle_data = {
        tokenInfo: memoryData.initialData.tokenInfo,
        poolData: memoryData.initialData.poolData,
        statsData: memoryData.initialData.statsData,
        lastUpdate: memoryData.lastUpdate,
      };
    }
  } catch (error) {
    logger.warn(`Bundle data scan failed: ${error.message}`);
  }

  // Example: Scan tracked wallets
  try {
    if (tokenData.data?.holdersData) {
      results.tracked_wallets = await scanTrackedWallets(
        tokenAddress,
        tokenData.data.holdersData
      );
    }
  } catch (error) {
    logger.warn(`Tracked wallets scan failed: ${error.message}`);
  }

  // Add more scan modules...

  return results;
};
```

### Using Token Memory Data

When implementing scan modules, you can leverage in-memory token data:

```javascript
// Get real-time token data from memory
const memoryData = tokenScanner.getTokenDataFromMemory(tokenAddress);

if (memoryData && memoryData.initialData) {
  // Access structured data
  const tokenInfo = memoryData.initialData.tokenInfo;
  const poolData = memoryData.initialData.poolData;
  const statsData = memoryData.initialData.statsData;
  const holdersData = memoryData.initialData.holdersData;
  const transactionsData = memoryData.initialData.transactionsData;

  // Use the data for scanning
  // Example: Analyze holders
  if (holdersData && holdersData.holders) {
    const topHolders = holdersData.holders.slice(0, 10);
    // Process top holders...
  }

  // Example: Analyze transactions
  if (transactionsData && transactionsData.transactions) {
    const recentTxs = transactionsData.transactions.slice(0, 100);
    // Process transactions...
  }
}
```

## Scan Status Flow

```
pending → scanning → completed
              ↓
           failed
              ↓
         (retry) → scanning → completed
```

### Status Constants:
- `SCAN_STATUS.PENDING` - Scan queued but not started
- `SCAN_STATUS.SCANNING` - Scan in progress
- `SCAN_STATUS.COMPLETED` - Scan completed successfully
- `SCAN_STATUS.FAILED` - Scan failed

## Best Practices

### 1. **Use Memory Data When Available**
Always check memory first for fastest access to real-time data:

```javascript
const memoryData = tokenScanner.getTokenDataFromMemory(tokenAddress);
if (memoryData) {
  // Use memory data (fastest, most up-to-date)
} else {
  // Fallback to database or service
  const tokenData = await tokenScanner.getTokenDataWithFallback(tokenAddress);
}
```

### 2. **Handle Errors Gracefully**
Wrap scan modules in try-catch to prevent one failure from stopping the entire scan:

```javascript
try {
  results.bundle_data = await scanBundleData(tokenAddress);
} catch (error) {
  logger.warn(`Bundle data scan failed: ${error.message}`);
  // Continue with other scans
}
```

### 3. **Update Incrementally**
When updating scan results, only update fields that have new data:

```javascript
const scanResults = await executeScanModules(tokenAddress, scanRecord);
await tokenScanner.updateScanResults(tokenAddress, scanResults);
```

### 4. **Monitor Active Scans**
Use utility functions to monitor and manage scans:

```javascript
// Check if scan is active
if (tokenScanner.isScanActive(tokenAddress)) {
  logger.info('Scan already in progress');
}

// Get all active scans
const activeScans = tokenScanner.getActiveScans();
logger.info(`Active scans: ${activeScans.length}`);

// Cancel a scan if needed
tokenScanner.cancelScan(tokenAddress);
```

## Example: Complete Implementation

### WebSocket Client Integration

```javascript
// Client-side WebSocket integration
const ws = new WebSocket('ws://localhost:3000/ws');

ws.on('open', () => {
  // Subscribe to token - scanning starts automatically
  ws.send(JSON.stringify({
    type: 'subscribe',
    tokenAddress: 'So11111111111111111111111111111111111111112',
    userId: 'user_123'
  }));
});

ws.on('message', (data) => {
  const message = JSON.parse(data.toString());
  
  if (message.type === 'scanStatus') {
    console.log(`Scan Status: ${message.status}`);
    
    if (message.status === 'completed') {
      console.log('Scan Results:', message.scanResults);
      console.log('Scan Data:', message.scanData);
    }
  }
});
```

### Server-Side Usage (For Scan Module Implementation)

```javascript
const tokenScanner = require('./src/services/token-scanner.service');

// Access token data from memory (used in scan modules)
const memoryData = tokenScanner.getTokenDataFromMemory(tokenAddress);
if (memoryData) {
  // Use real-time token data for scanning
  const tokenInfo = memoryData.initialData.tokenInfo;
  const poolData = memoryData.initialData.poolData;
  // ... process data
}

// Get scan results from database
const scanData = await tokenScanner.getScanResults(tokenAddress);
console.log('Scan data:', scanData);
```

## Database Schema

The scanner uses the `TokenScan` entity with the following structure:

```javascript
{
  id: "uuid",
  token_address: "So111...", // Unique, indexed
  bundle_data: {}, // JSONB
  tracked_wallets: [], // JSONB
  kol_wallets: [], // JSONB
  whale_wallets: [], // JSONB
  fresh_wallets: [], // JSONB
  top_holder_wallets: [], // JSONB
  early_buyer_wallets: [], // JSONB
  dev_tokens_history: [], // JSONB
  similar_tokens: [], // JSONB
  status: "completed", // Indexed
  updated_at: "2024-01-01T00:00:00Z" // Indexed
}
```

## Performance Considerations

1. **Memory Access**: Fastest (microseconds) - Use for real-time data
2. **Database Access**: Fast (milliseconds) - Use for persistent data
3. **Service Access**: Slowest (seconds) - Use as fallback only

Always prefer memory → database → service in that order.

### Scan Status Details

The scanner broadcasts `scanStatus` events to all clients watching a token:

#### Status Types:
- **`scanning`** - Scan has started and is in progress
- **`completed`** - Scan completed successfully (includes `scanResults`)
- **`failed`** - Scan failed (includes `error` message)
- **`pending`** - Scan is queued but not started yet
- **`already_scanned`** - Token was already scanned (includes `scanData`)

#### Event Flow:

```
Client 1 subscribes → scanStatus: "scanning" → scanStatus: "completed"
Client 2 subscribes → scanStatus: "completed" (immediate, scan already done)
Client 3 subscribes → scanStatus: "scanning" (if scan still in progress)
```

#### Scan Data Structure:

When scan completes, clients receive:

```javascript
{
  type: "scanStatus",
  tokenAddress: "So111...",
  status: "completed",
  scanResults: {
    bundle_data: { /* ... */ },
    tracked_wallets: [ /* ... */ ],
    kol_wallets: [ /* ... */ ],
    whale_wallets: [ /* ... */ ],
    fresh_wallets: [ /* ... */ ],
    top_holder_wallets: [ /* ... */ ],
    early_buyer_wallets: [ /* ... */ ],
    dev_tokens_history: [ /* ... */ ],
    similar_tokens: [ /* ... */ ],
  },
  scanData: {
    id: "uuid",
    token_address: "So111...",
    status: "completed",
    updated_at: "2024-01-01T00:00:00Z",
  },
  message: "Token scan completed successfully",
  timestamp: 1234567890
}
```

## Troubleshooting

### Scan Not Starting
- Verify WebSocket connection is established
- Check if subscription message is properly formatted: `{ type: 'subscribe', tokenAddress: '...', userId: '...' }`
- Verify token address is valid (Solana address format)
- Check server logs for errors
- Ensure this is the first client subscribing (scan starts automatically)

### Scan Status Not Received
- Verify client is subscribed to the token (check for `subscribed` event)
- Check WebSocket connection is still open
- Verify scan actually started (check server logs)
- Ensure you're listening for `scanStatus` message type

### Memory Data Not Available
- Token may not be actively tracked via WebSocket
- Check if token is in memory: `tokenScanner.isTokenInMemory(tokenAddress)`
- Use fallback: `tokenScanner.getTokenDataWithFallback(tokenAddress)`
- Ensure client has subscribed to token via WebSocket first

### Scan Failing
- Check server logs for specific error messages
- Verify database connection
- Ensure TokenScan entity is properly initialized
- Check if scan modules are implemented correctly in `executeScanModules()`

## Next Steps

1. Implement scan modules in `executeScanModules()`
2. Add custom scanning logic for each data field
3. Integrate with external services as needed
4. Set up monitoring and alerting for scan failures
5. Scanner updates reactively when new token data arrives - no periodic updates needed

