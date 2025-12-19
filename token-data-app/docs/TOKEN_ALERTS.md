# Token Alerts Documentation

## Overview

The Token Data App includes an intelligent alert system that monitors tokens and emits events when important conditions are detected. This document covers all alert types and their data structures.

---

## Alert Event

### tokenAlert

**Event Name:** `tokenAlert`

**When Emitted:** Important token event detected (migration, liquidity issues, risks, whale activity)

**Payload Structure:**
```javascript
{
  tokenAddress: string,
  alertType: string,
  severity: 'info' | 'warning' | 'critical',
  data: object,
  timestamp: number
}
```

**WebSocket Type:** `alert`

---

## Alert Types

### 1. MIGRATION_COMPLETE

**Severity:** `info`

**When:** Token graduates from bonding curve to DEX (e.g., PumpFun → Raydium)

**Data:**
```javascript
{
  message: 'Token has graduated from bonding curve to DEX',
  previousMarket: 'pumpfun',
  newMarket: 'raydium',
  bondingProgress: 100,
  liquidity: 25000
}
```

**Example:**
```json
{
  "tokenAddress": "11111111111111111111111111111111",
  "alertType": "MIGRATION_COMPLETE",
  "severity": "info",
  "data": {
    "message": "Token has graduated from bonding curve to DEX",
    "previousMarket": "pumpfun",
    "newMarket": "raydium",
    "bondingProgress": 100,
    "liquidity": 25000
  },
  "timestamp": 1702387200000
}
```

---

### 2. NEAR_MIGRATION

**Severity:** `info`

**When:** Token bonding curve progress reaches 85%+

**Data:**
```javascript
{
  message: 'Token is 85.5% to migration',
  bondingProgress: 85.5,
  remainingToMigration: 14.5
}
```

**Example:**
```json
{
  "tokenAddress": "11111111111111111111111111111111",
  "alertType": "NEAR_MIGRATION",
  "severity": "info",
  "data": {
    "message": "Token is 87.3% to migration",
    "bondingProgress": 87.3,
    "remainingToMigration": 12.7
  },
  "timestamp": 1702387200000
}
```

---

### 3. LOW_LIQUIDITY

**Severity:** `warning`

**When:** Liquidity drops below $5,000

**Data:**
```javascript
{
  message: 'Liquidity dropped below $5,000',
  liquidity: 4500,
  threshold: 5000,
  change: -15.5
}
```

**Example:**
```json
{
  "tokenAddress": "11111111111111111111111111111111",
  "alertType": "LOW_LIQUIDITY",
  "severity": "warning",
  "data": {
    "message": "Liquidity dropped below $5,000",
    "liquidity": 4500,
    "threshold": 5000,
    "change": -15.5
  },
  "timestamp": 1702387200000
}
```

---

### 4. CRITICAL_LIQUIDITY

**Severity:** `critical`

**When:** Liquidity drops below $1,000

**Data:**
```javascript
{
  message: 'Critical: Liquidity below $1,000',
  liquidity: 850,
  threshold: 1000
}
```

**Example:**
```json
{
  "tokenAddress": "11111111111111111111111111111111",
  "alertType": "CRITICAL_LIQUIDITY",
  "severity": "critical",
  "data": {
    "message": "Critical: Liquidity below $1,000",
    "liquidity": 850,
    "threshold": 1000
  },
  "timestamp": 1702387200000
}
```

---

### 5. PRICE_PUMP

**Severity:** `info`

**When:** Price increases 20%+ in 5 minutes

**Data:**
```javascript
{
  message: 'Price increased 25% in 5 minutes',
  priceChange: 25.3,
  timeWindow: 300,
  currentPrice: 0.00156,
  previousPrice: 0.00125
}
```

**Example:**
```json
{
  "tokenAddress": "11111111111111111111111111111111",
  "alertType": "PRICE_PUMP",
  "severity": "info",
  "data": {
    "message": "Price increased 25.3% in 5 minutes",
    "priceChange": 25.3,
    "timeWindow": 300,
    "currentPrice": 0.00156,
    "previousPrice": 0.00125
  },
  "timestamp": 1702387200000
}
```

---

### 6. PRICE_DUMP

**Severity:** `warning`

**When:** Price decreases 15%+ in 5 minutes

**Data:**
```javascript
{
  message: 'Price decreased 18% in 5 minutes',
  priceChange: -18.2,
  timeWindow: 300,
  currentPrice: 0.00102,
  previousPrice: 0.00125
}
```

**Example:**
```json
{
  "tokenAddress": "11111111111111111111111111111111",
  "alertType": "PRICE_DUMP",
  "severity": "warning",
  "data": {
    "message": "Price decreased 18.2% in 5 minutes",
    "priceChange": -18.2,
    "timeWindow": 300,
    "currentPrice": 0.00102,
    "previousPrice": 0.00125
  },
  "timestamp": 1702387200000
}
```

---

### 7. WHALE_TRANSACTION

**Severity:** `info`

**When:** Transaction over $10,000 detected

**Data:**
```javascript
{
  message: 'Large transaction detected: $15,000',
  transactionType: 'buy' | 'sell',
  amountUsd: 15000,
  wallet: '11111111111111111111111111111111',
  signature: '5QmZ...'
}
```

**Example:**
```json
{
  "tokenAddress": "11111111111111111111111111111111",
  "alertType": "WHALE_TRANSACTION",
  "severity": "info",
  "data": {
    "message": "Large buy detected: $15,000",
    "transactionType": "buy",
    "amountUsd": 15000,
    "wallet": "11111111111111111111111111111111",
    "signature": "5QmZ..."
  },
  "timestamp": 1702387200000
}
```

---

### 8. LARGE_TRANSACTION

**Severity:** `info`

**When:** Transaction over $5,000 detected

**Data:**
```javascript
{
  message: 'Large transaction detected: $7,500',
  transactionType: 'buy' | 'sell',
  amountUsd: 7500,
  wallet: string,
  signature: string
}
```

---

### 9. HIGH_CONCENTRATION

**Severity:** `warning`

**When:** Top 10 holders control more than 50% of supply

**Data:**
```javascript
{
  message: 'Top 10 holders control 65% of supply',
  concentration: 65,
  threshold: 50
}
```

**Example:**
```json
{
  "tokenAddress": "11111111111111111111111111111111",
  "alertType": "HIGH_CONCENTRATION",
  "severity": "warning",
  "data": {
    "message": "Top 10 holders control 65% of supply",
    "concentration": 65,
    "threshold": 50
  },
  "timestamp": 1702387200000
}
```

---

### 10. DEV_DUMP

**Severity:** `critical`

**When:** Developer sells significant portion of holdings

**Data:**
```javascript
{
  message: 'Developer sold 15% of holdings',
  devWallet: '11111111111111111111111111111111',
  amountSold: 1000000,
  percentageOfHoldings: 15,
  remainingHoldings: 5666667
}
```

**Example:**
```json
{
  "tokenAddress": "11111111111111111111111111111111",
  "alertType": "DEV_DUMP",
  "severity": "critical",
  "data": {
    "message": "Developer sold 15% of holdings",
    "devWallet": "11111111111111111111111111111111",
    "amountSold": 1000000,
    "percentageOfHoldings": 15,
    "remainingHoldings": 5666667
  },
  "timestamp": 1702387200000
}
```

---

## Alert Configuration

**Location:** `src/services/token-alerts.service.js`

### Thresholds

```javascript
const THRESHOLDS = {
  // Liquidity (USD)
  LOW_LIQUIDITY: 5000,
  CRITICAL_LIQUIDITY: 1000,

  // Price movement (%)
  PRICE_PUMP: 20,
  PRICE_DUMP: -15,

  // Transactions (USD)
  WHALE_TRANSACTION: 10000,
  LARGE_TRANSACTION: 5000,

  // Holders (%)
  TOP_HOLDER_CONCENTRATION: 50,
  DEV_HOLDINGS_HIGH: 10,

  // Bonding curve (%)
  MIGRATION_THRESHOLD: 95,
  NEAR_MIGRATION: 85,

  // Time windows (seconds)
  PRICE_WINDOW: 300,      // 5 minutes
  COOLDOWN: 60            // 1 minute between same alerts
};
```

### Cooldown System

To prevent alert spam, each alert type has a 60-second cooldown per token. If the same alert type is triggered multiple times within 60 seconds, only the first one is emitted.

---

## Usage Examples

### Backend - Listen to Alerts

```javascript
const tokenScannerEvents = require('./services/event-emitter.service');

tokenScannerEvents.on('tokenAlert', (alert) => {
  console.log(`Alert: ${alert.alertType}`);
  console.log(`Severity: ${alert.severity}`);
  console.log(`Token: ${alert.tokenAddress}`);
  console.log(`Message: ${alert.data.message}`);

  // Handle specific alert types
  switch (alert.alertType) {
    case 'MIGRATION_COMPLETE':
      console.log(`Token graduated to ${alert.data.newMarket}`);
      break;

    case 'CRITICAL_LIQUIDITY':
      console.log(`URGENT: Liquidity at $${alert.data.liquidity}`);
      break;

    case 'DEV_DUMP':
      console.log(`WARNING: Dev sold ${alert.data.percentageOfHoldings}%`);
      break;

    case 'WHALE_TRANSACTION':
      console.log(`Whale ${alert.data.transactionType}: $${alert.data.amountUsd}`);
      break;
  }
});
```

### Backend - Emit Custom Alert

```javascript
const tokenScannerEvents = require('./services/event-emitter.service');

// Emit custom alert
tokenScannerEvents.emit('tokenAlert', {
  tokenAddress: '11111111111111111111111111111111',
  alertType: 'CUSTOM_ALERT',
  severity: 'info',
  data: {
    message: 'Custom condition detected',
    customField: 'value',
  },
  timestamp: Date.now(),
});
```

### Frontend - WebSocket Client

```javascript
const ws = new WebSocket('ws://localhost:3000/ws');

ws.onopen = () => {
  // Subscribe to token
  ws.send(
    JSON.stringify({
      type: 'subscribe',
      tokenAddress: '11111111111111111111111111111111',
    })
  );
};

ws.onmessage = (event) => {
  const message = JSON.parse(event.data);

  if (message.type === 'alert') {
    const alert = message.data;

    // Show notification
    showNotification({
      title: getAlertTitle(alert.alertType),
      message: alert.data.message,
      severity: alert.severity,
      icon: getAlertIcon(alert.alertType),
    });

    // Update UI based on alert
    if (alert.alertType === 'MIGRATION_COMPLETE') {
      updateTokenBadge('Graduated');
      refreshTokenData();
    }

    if (alert.severity === 'critical') {
      highlightToken(alert.tokenAddress, 'red');
    }
  }
};

// Helper functions
function getAlertTitle(alertType) {
  const titles = {
    MIGRATION_COMPLETE: '🎓 Token Graduated',
    NEAR_MIGRATION: '📈 Near Migration',
    LOW_LIQUIDITY: '⚠️ Low Liquidity',
    CRITICAL_LIQUIDITY: '🚨 Critical Liquidity',
    PRICE_PUMP: '🚀 Price Pump',
    PRICE_DUMP: '📉 Price Dump',
    WHALE_TRANSACTION: '🐋 Whale Activity',
    HIGH_CONCENTRATION: '⚠️ High Concentration',
    DEV_DUMP: '🚨 Developer Dump',
  };
  return titles[alertType] || 'Alert';
}

function getAlertIcon(alertType) {
  const icons = {
    MIGRATION_COMPLETE: '🎓',
    NEAR_MIGRATION: '📈',
    LOW_LIQUIDITY: '⚠️',
    CRITICAL_LIQUIDITY: '🚨',
    PRICE_PUMP: '🚀',
    PRICE_DUMP: '📉',
    WHALE_TRANSACTION: '🐋',
    HIGH_CONCENTRATION: '⚠️',
    DEV_DUMP: '🚨',
  };
  return icons[alertType] || '🔔';
}
```

### React Component Example

```javascript
import { useEffect, useState } from 'react';

function TokenAlerts({ tokenAddress }) {
  const [alerts, setAlerts] = useState([]);
  const ws = useRef(null);

  useEffect(() => {
    ws.current = new WebSocket('ws://localhost:3000/ws');

    ws.current.onopen = () => {
      ws.current.send(
        JSON.stringify({
          type: 'subscribe',
          tokenAddress,
        })
      );
    };

    ws.current.onmessage = (event) => {
      const message = JSON.parse(event.data);

      if (message.type === 'alert') {
        setAlerts((prev) => [message.data, ...prev].slice(0, 10));
      }
    };

    return () => {
      ws.current?.close();
    };
  }, [tokenAddress]);

  return (
    <div className="alerts-container">
      <h3>Recent Alerts</h3>
      {alerts.map((alert, index) => (
        <div
          key={index}
          className={`alert alert-${alert.severity}`}
        >
          <div className="alert-icon">{getAlertIcon(alert.alertType)}</div>
          <div className="alert-content">
            <div className="alert-type">{alert.alertType}</div>
            <div className="alert-message">{alert.data.message}</div>
            <div className="alert-time">
              {new Date(alert.timestamp).toLocaleTimeString()}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
```

---

## Alert Severity Levels

### info
- Normal informational alerts
- Examples: MIGRATION_COMPLETE, NEAR_MIGRATION, PRICE_PUMP, WHALE_TRANSACTION

### warning
- Potentially concerning events
- Examples: LOW_LIQUIDITY, PRICE_DUMP, HIGH_CONCENTRATION

### critical
- Urgent issues requiring immediate attention
- Examples: CRITICAL_LIQUIDITY, DEV_DUMP

---

## WebSocket Message Format

When alerts are sent via WebSocket, they follow this format:

```json
{
  "type": "alert",
  "tokenAddress": "11111111111111111111111111111111",
  "data": {
    "alertType": "MIGRATION_COMPLETE",
    "severity": "info",
    "data": {
      "message": "Token has graduated from bonding curve to DEX",
      "previousMarket": "pumpfun",
      "newMarket": "raydium",
      "bondingProgress": 100,
      "liquidity": 25000
    },
    "timestamp": 1702387200000
  },
  "timestamp": 1702387200000
}
```

---

## Alert Summary Table

| Alert Type           | Severity | Threshold           | Cooldown |
| -------------------- | -------- | ------------------- | -------- |
| MIGRATION_COMPLETE   | info     | 100% bonding        | N/A      |
| NEAR_MIGRATION       | info     | 85% bonding         | 60s      |
| LOW_LIQUIDITY        | warning  | < $5,000            | 60s      |
| CRITICAL_LIQUIDITY   | critical | < $1,000            | 60s      |
| PRICE_PUMP           | info     | +20% in 5min        | 60s      |
| PRICE_DUMP           | warning  | -15% in 5min        | 60s      |
| WHALE_TRANSACTION    | info     | > $10,000           | 60s      |
| LARGE_TRANSACTION    | info     | > $5,000            | 60s      |
| HIGH_CONCENTRATION   | warning  | Top 10 > 50%        | 60s      |
| DEV_DUMP             | critical | Dev sells holdings  | 60s      |

---

## Related Documentation

- [TOKEN_DATA_APP_SPECIFICATION.md](./TOKEN_DATA_APP_SPECIFICATION.md) - Complete technical specification
- [TOKEN_SCANNER_INTEGRATION.md](./TOKEN_SCANNER_INTEGRATION.md) - Scanner system
- [TOKEN_SCANNER_FRONTEND_INTEGRATION.md](./TOKEN_SCANNER_FRONTEND_INTEGRATION.md) - Frontend guide

---

**Service Location:** `src/services/token-alerts.service.js`  
**Event Emitter:** `src/services/event-emitter.service.js`  
**Last Updated:** December 12, 2025

