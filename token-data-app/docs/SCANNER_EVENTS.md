# Scanner Events Documentation

This document describes the events emitted by the scanner service when detecting significant findings during token scans and real-time bridge updates.

## Event Sources

Events can be emitted from two sources:

1. **`scan`** - Emitted during full token scan (from `token-scanner.service.js`)
2. **`bridge`** - Emitted in real-time from the scanner-realtime-bridge (from `scanner-realtime-bridge.service.js`)

## Scanner Finding Events

### `sniperDetected`

Emitted when a sniper wallet is detected.

```javascript
{
  tokenAddress: string,     // Token mint address
  wallet: string,           // Sniper wallet address
  delayMs: number,          // Delay from pool creation (ms)
  amount: number,           // Token amount purchased
  holdingPct: number,       // Percentage of supply held
  source: "scan" | "bridge",
  timestamp: number,        // Unix timestamp
  eventType: "sniperDetected"
}
```

### `insiderDetected`

Emitted when an insider wallet is detected.

```javascript
{
  tokenAddress: string,
  wallet: string,
  holdingPct: number,       // Percentage of supply held
  amount: number,           // Token amount held
  source: "scan" | "bridge",
  timestamp: number,
  eventType: "insiderDetected"
}
```

### `bundleDetected`

Emitted when a bundle of coordinated wallets is detected.

```javascript
{
  tokenAddress: string,
  bundleId: string,         // Unique bundle identifier
  walletCount: number,      // Number of wallets in bundle
  totalHoldingPct: number,  // Combined holding percentage
  source: "scan" | "bridge",
  timestamp: number,
  eventType: "bundleDetected"
}
```

### `bubblemapsCluster`

Emitted when high-risk bubblemaps clusters are detected.

```javascript
{
  tokenAddress: string,
  clusterRisk: number,      // Cluster risk score
  totalRisk: number,        // Overall risk score
  clusters: array,          // Cluster details
  source: "scan" | "bridge",
  timestamp: number,
  eventType: "bubblemapsCluster"
}
```

### `freshWalletDetected`

Emitted when a fresh (newly created) wallet is detected holding tokens.

```javascript
{
  tokenAddress: string,
  wallet: string,
  walletAgeDays: number,    // Wallet age in days
  holdingPct: number,       // Percentage of supply held
  source: "scan" | "bridge",
  timestamp: number,
  eventType: "freshWalletDetected"
}
```

### `whaleWalletDetected`

Emitted when a whale wallet is detected.

```javascript
{
  tokenAddress: string,
  wallet: string,
  holdingPct: number,       // Percentage of supply held
  balanceUsd: number,       // USD value of holdings
  source: "scan" | "bridge",
  timestamp: number,
  eventType: "whaleWalletDetected"
}
```

### `kolWalletDetected`

Emitted when a KOL (Key Opinion Leader) wallet is detected.

```javascript
{
  tokenAddress: string,
  wallet: string,
  kolName: string,          // Name/label of the KOL
  holdingPct: number,       // Percentage of supply held
  source: "scan" | "bridge",
  timestamp: number,
  eventType: "kolWalletDetected"
}
```

### `trackedWalletDetected`

Emitted when a user-tracked wallet is detected.

```javascript
{
  tokenAddress: string,
  wallet: string,
  label: string,            // User's label for the wallet
  holdingPct: number,       // Percentage of supply held
  source: "scan" | "bridge",
  timestamp: number,
  eventType: "trackedWalletDetected"
}
```

### `earlyBuyerDetected`

Emitted when an early buyer is detected.

```javascript
{
  tokenAddress: string,
  wallet: string,
  buySignature: string,     // Transaction signature
  status: string,           // "holding" | "sold" | "partial"
  pnlPercent: number,       // Profit/loss percentage
  source: "scan" | "bridge",
  timestamp: number,
  eventType: "earlyBuyerDetected"
}
```

### `devHistoryAlert`

Emitted when concerning developer history is detected (e.g., previous rugs).

```javascript
{
  tokenAddress: string,
  devAddress: string,       // Developer wallet address
  rugCount: number,         // Number of rugged tokens
  totalTokens: number,      // Total tokens created by dev
  source: "scan" | "bridge",
  timestamp: number,
  eventType: "devHistoryAlert"
}
```

### `similarTokenAlert`

Emitted when similar tokens are detected.

```javascript
{
  tokenAddress: string,
  similarTokens: array,     // Array of similar token data
  ruggedCount: number,      // Number of similar tokens that were rugged
  source: "scan" | "bridge",
  timestamp: number,
  eventType: "similarTokenAlert"
}
```

### `scannerFindings`

Emitted as a summary when any significant findings are detected.

```javascript
{
  tokenAddress: string,
  findings: {
    sniperCount: number,
    insiderCount: number,
    bundleCount: number,
    freshWalletCount: number,
    whaleCount: number,
    kolCount: number,
    trackedWalletCount: number,
    earlyBuyerCount: number,
    devAlertsCount: number,
    similarTokenCount: number,
  },
  riskScore: number,        // Calculated risk score (0-100)
  source: "scan" | "bridge",
  timestamp: number,
  eventType: "scannerFindings"
}
```

## Usage Example

### Subscribing to Events

```javascript
const tokenScannerEvents = require('./services/event-emitter.service');

// Subscribe to sniper detections
tokenScannerEvents.on('sniperDetected', (data) => {
  console.log(`Sniper detected on ${data.tokenAddress}:`, data.wallet);
  // Send WebSocket notification to frontend
  // Log to analytics
  // Trigger alerts
});

// Subscribe to all scanner findings
tokenScannerEvents.on('scannerFindings', (data) => {
  if (data.riskScore > 50) {
    console.log(`High risk token detected: ${data.tokenAddress} (score: ${data.riskScore})`);
  }
});

// Subscribe to dev history alerts
tokenScannerEvents.on('devHistoryAlert', (data) => {
  if (data.rugCount > 0) {
    console.log(`WARNING: Dev has ${data.rugCount} previous rugs!`);
  }
});
```

### Using with WebSockets

```javascript
const tokenScannerEvents = require('./services/event-emitter.service');
const websocketService = require('./services/websocket.service');

// Forward scanner events to WebSocket clients
const SCANNER_EVENTS = [
  'sniperDetected',
  'insiderDetected',
  'bundleDetected',
  'bubblemapsCluster',
  'freshWalletDetected',
  'whaleWalletDetected',
  'kolWalletDetected',
  'trackedWalletDetected',
  'earlyBuyerDetected',
  'devHistoryAlert',
  'similarTokenAlert',
  'scannerFindings',
];

for (const eventName of SCANNER_EVENTS) {
  tokenScannerEvents.on(eventName, (data) => {
    websocketService.broadcastToToken(data.tokenAddress, {
      type: eventName,
      data,
    });
  });
}
```

## Risk Score Calculation

The `scannerFindings` event includes a `riskScore` calculated as follows:

- Snipers: +10 per sniper
- Insiders: +15 per insider
- Bundles: +20 per bundle
- Fresh wallets: +5 per fresh wallet
- Dev alerts (rugs): +25 per alert

The score is capped at 100.

## Event Statistics

You can retrieve event statistics using:

```javascript
const stats = tokenScannerEvents.getStats();
console.log(stats.listeners); // Shows listener counts for each event
```
