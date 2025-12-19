# Token Data App - Complete Technical Specification

**Version**: 1.0.0  
**Last Updated**: November 17, 2025  
**Service**: token-data-app

---

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [WebSocket Integration](#websocket-integration)
4. [Event Types & Examples](#event-types--examples)
5. [REST API Endpoints](#rest-api-endpoints)
6. [Data Structures](#data-structures)
7. [Service Components](#service-components)
8. [Client Integration Guide](#client-integration-guide)

## 📚 Additional Documentation

- **[NEW_EVENTS.md](./NEW_EVENTS.md)** - New event system documentation ⭐ NEW
- **[TOKEN_SCANNER_INTEGRATION.md](./TOKEN_SCANNER_INTEGRATION.md)** - Scanner system integration
- **[TOKEN_SCANNER_FRONTEND_INTEGRATION.md](./TOKEN_SCANNER_FRONTEND_INTEGRATION.md)** - Frontend integration guide
- **[WATCHLIST_API_INTEGRATION.md](./WATCHLIST_API_INTEGRATION.md)** - Watchlist API documentation
- **[CHART_API_INTEGRATION.md](./CHART_API_INTEGRATION.md)** - Chart API documentation
- **[HOLDERS_CHART_WEBSOCKET.md](./HOLDERS_CHART_WEBSOCKET.md)** - Holders chart WebSocket guide

---

## Overview

The **Token Data App** provides real-time and historical data for Solana tokens through WebSocket and REST API interfaces. It aggregates data from multiple sources (Solana Tracker, DexScreener, Helius, PumpFun) and delivers unified, formatted responses.

### Key Features

- **Real-time Token Updates**: Price, liquidity, market cap, volume via WebSocket
- **Multi-Token Support**: Subscribe to multiple tokens simultaneously
- **Watchlist Management**: Track favorite tokens with real-time updates
- **Holders Chart Data**: Historical holder count across 8 timeframes
- **Transaction Tracking**: Real-time buy/sell transactions
- **Statistics**: Buyers, sellers, volume across multiple timeframes
- **Top Traders & Holders**: Track whale activity and holder distribution
- **Caching**: Intelligent caching for charts and holder data
- **Deduplication**: Prevents duplicate updates across multiple WebSocket rooms

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     Token Data App                           │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  ┌──────────────┐      ┌──────────────────────────┐        │
│  │   WebSocket  │◄────►│  Token Stream Manager    │        │
│  │   Service    │      │  (Multi-token tracking)  │        │
│  └──────────────┘      └──────────────────────────┘        │
│         │                         │                          │
│         │                         │                          │
│  ┌──────▼──────────────────┬─────▼──────────────────┐      │
│  │  Watchlist Manager      │  WebSocket Token       │      │
│  │  (User watchlists)      │  Updater (6 rooms)     │      │
│  └─────────────────────────┴────────────────────────┘      │
│         │                         │                          │
│         │                         │                          │
│  ┌──────▼──────────────────┬─────▼──────────────────┐      │
│  │  Chart Cache Manager    │  Holders Cache         │      │
│  │  (OHLCV data)           │  Manager               │      │
│  └─────────────────────────┴────────────────────────┘      │
│         │                         │                          │
│         └──────────┬──────────────┘                          │
│                    │                                         │
│         ┌──────────▼──────────────┐                         │
│         │  @solana-tracker/       │                         │
│         │  data-api               │                         │
│         └─────────────────────────┘                         │
└─────────────────────────────────────────────────────────────┘
```

### Data Flow

1. **Client connects** → Receives `connection` event
2. **Client subscribes** to token → Receives `subscribed` confirmation
3. **Initial data** → Receives `init-token` with complete token data
4. **Real-time updates** → Receives specific update events as data changes
5. **Client requests watchlist** → Receives `watchlist` with all tracked tokens
6. **Watchlist updates** → Receives `watchlistUpdate` for each token change

---

## WebSocket Integration

### Connection

**WebSocket URL**: `ws://localhost:4321/ws` (or your deployed URL)

**Connection Event**:

```json
{
  "type": "connection",
  "clientId": "REDACTED",
  "service": "token-data",
  "timestamp": 1731884400000
}
```

---

### Subscribe to Token

**Send**:

```json
{
  "type": "subscribe",
  "userId": "user-550e8400-e29b-41d4-a716",
  "tokenAddress": "11111111111111111111111111111111"
}
```

**Receive (Confirmation)**:

```json
{
  "type": "subscribed",
  "tokenAddress": "11111111111111111111111111111111",
  "timestamp": 1731884400000
}
```

**Receive (Initial Data)**:

```json
{
  "type": "init-token",
  "tokenAddress": "11111111111111111111111111111111",
  "data": {
    "tokenInfo": {
      /* Complete token metadata */
    },
    "chartData": {
      /* OHLCV chart data */
    },
    "transactionsData": {
      /* Recent transactions */
    },
    "statsData": {
      /* Trading statistics */
    },
    "topTradersData": {
      /* Top traders by PnL */
    },
    "holdersData": {
      /* Holder distribution */
    },
    "holdersChartData": {
      /* Holder count over time */
    }
  },
  "timestamp": 1731884400000
}
```

---

### Unsubscribe from Token

**Send**:

```json
{
  "type": "unsubscribe",
  "userId": "user-550e8400-e29b-41d4-a716",
  "tokenAddress": "11111111111111111111111111111111"
}
```

**Receive**:

```json
{
  "type": "unsubscribed",
  "tokenAddress": "11111111111111111111111111111111",
  "timestamp": 1731884400000
}
```

---

### Get Watchlist

**Send**:

```json
{
  "type": "getWatchlist",
  "userId": "user-550e8400-e29b-41d4-a716"
}
```

**Receive**:

```json
{
  "type": "watchlist",
  "data": [
    {
      "tokenAddress": "11111111111111111111111111111111",
      "token": {
        "name": "Privacy Ponzi",
        "symbol": "PP",
        "image": "https://image.solanatracker.io/...",
        "mint": "11111111111111111111111111111111"
      },
      "price": 0.00004041717162534089,
      "marketCap": 40417.17,
      "liquidity": 20900.09,
      "volume": 9522,
      "priceChange": {
        "percentages": {
          "1m": 15,
          "5m": -19,
          "15m": -19,
          "30m": -19,
          "1h": -19,
          "2h": -19,
          "3h": -19,
          "4h": -19,
          "5h": -19,
          "6h": -19,
          "12h": -19,
          "24h": -19
        }
      }
    }
  ],
  "timestamp": 1731884400000,
  "message": "Watchlist retrieved successfully"
}
```

---

### Keep-Alive (Ping/Pong)

**Send** (every 30 seconds):

```json
{
  "type": "ping"
}
```

**Receive**:

```json
{
  "type": "pong",
  "timestamp": 1731884400000
}
```

---

## Event Types & Examples

### 1. Primary Update (Price, Liquidity, Market Cap)

**Type**: `primaryUpdate`  
**Frequency**: ~1-5 seconds (during active trading)  
**Source**: Solana Tracker WebSocket - "primary" room

**Example** (from real test data):

```json
{
  "timestamp": 1763160703730,
  "type": "primaryUpdate",
  "data": {
    "liquidity": {
      "displayValue": "50.8K",
      "value": 50773.57491349443
    },
    "price": {
      "displayValue": "0.0₃256",
      "value": 0.00025681346667466055,
      "change": 0
    },
    "tokenSupply": 1000000000,
    "lpBurn": 100,
    "tokenAddress": "11111111111111111111111111111111",
    "marketCap": {
      "displayValue": "256.8K",
      "value": 256813.46667466054,
      "change": 0
    },
    "decimals": 6,
    "security": {
      "freezeAuthority": null,
      "mintAuthority": null
    },
    "quoteToken": "So11111111111111111111111111111111111111112",
    "market": "pumpfun-amm",
    "pumpfun-amm": {
      "isMayhemMode": false,
      "tokenProgram": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
    },
    "deployer": "11111111111111111111111111111111",
    "lastUpdated": 1763160705472,
    "createdAt": 1763159908204
  }
}
```

**Fields**:

- `liquidity` - Current liquidity pool value
- `price` - Token price in SOL and display format
- `marketCap` - Market capitalization
- `tokenSupply` - Total token supply
- `lpBurn` - Percentage of LP tokens burned
- `security` - Mint/freeze authority status
- `market` - Market identifier (pumpfun-amm, raydium, etc.)

---

### 2. Statistics Update (Buyers, Sellers, Volume)

**Type**: `statsUpdate`  
**Frequency**: ~5-10 seconds  
**Source**: Solana Tracker WebSocket - "stats" room

**Example** (from real test data):

```json
{
  "timestamp": 1763160707797,
  "type": "statsUpdate",
  "data": {
    "1m": {
      "buyers": 38,
      "sellers": 27,
      "volume": {
        "buys": 1549.2399428418805,
        "sells": 1069.756534065991,
        "total": 2618.9964769078715
      },
      "transactions": 61,
      "buys": 35,
      "sells": 26,
      "wallets": 62,
      "price": 0.0002485406426778017,
      "priceChangePercentage": 3.2089007906592073
    },
    "5m": {
      "buyers": 153,
      "sellers": 113,
      "volume": {
        "buys": 5616.953513642777,
        "sells": 4055.9812748456584,
        "total": 9672.934788488436
      },
      "transactions": 143,
      "buys": 73,
      "sells": 70,
      "wallets": 231,
      "price": 0.00018596052711434869,
      "priceChangePercentage": 37.94113692099038
    },
    "15m": {
      /* similar structure */
    },
    "30m": {
      /* similar structure */
    },
    "1h": {
      /* similar structure */
    },
    "2h": {
      /* similar structure */
    },
    "3h": {
      /* similar structure */
    },
    "4h": {
      /* similar structure */
    },
    "5h": {
      /* similar structure */
    },
    "6h": {
      /* similar structure */
    },
    "12h": {
      /* similar structure */
    },
    "24h": {
      /* similar structure */
    }
  }
}
```

**Timeframes**: `1m`, `5m`, `15m`, `30m`, `1h`, `2h`, `3h`, `4h`, `5h`, `6h`, `12h`, `24h`

**Fields per timeframe**:

- `buyers` - Unique buyer count
- `sellers` - Unique seller count
- `volume` - Buy/sell/total volume in USD
- `transactions` - Total transaction count
- `buys` - Buy transaction count
- `sells` - Sell transaction count
- `wallets` - Unique wallet count
- `price` - Average price in this timeframe
- `priceChangePercentage` - Price change %

---

### 3. Transaction Update (Real-time Trades)

**Type**: `transactionUpdate`  
**Frequency**: Every trade (can be hundreds per minute for active tokens)  
**Source**: Solana Tracker WebSocket - "transaction" room

**Example** (from real test data):

```json
{
  "timestamp": 1763160703655,
  "type": "transactionUpdate",
  "data": {
    "tx": "5AjwV6j1g5aTfVWWYMpeaMr6w4ANLwPcgY1viqg9kThsaGBHiHbGSePbzH2WGxFy3YmHMDGrFL8LFiTSUyc4sj4R",
    "amount": 380292.433709,
    "priceUsd": 0.00026300556421216995,
    "solVolume": 0.710418031,
    "volume": 100.01902609325478,
    "type": "buy",
    "wallet": "11111111111111111111111111111111",
    "time": 1763160705836,
    "program": "dflow",
    "token": {
      "from": {
        "name": "Wrapped SOL",
        "symbol": "SOL",
        "image": "https://image.solanatracker.io/...",
        "decimals": 9,
        "amount": 0.710418031,
        "address": "So11111111111111111111111111111111111111112",
        "price": {
          "usd": 140.78897455976139
        }
      },
      "to": {
        "name": "Wojak's Brother",
        "symbol": "OKAYGUY",
        "image": "https://image.solanatracker.io/...",
        "decimals": 6,
        "amount": 380292.433709,
        "address": "11111111111111111111111111111111",
        "price": {
          "usd": 0.00026300556421216995
        }
      }
    },
    "marketCap": {
      "displayValue": "256.5K",
      "value": 256516.06532579914,
      "change": 25651607
    }
  }
}
```

**Fields**:

- `tx` - Transaction signature
- `amount` - Token amount traded
- `priceUsd` - Price in USD at time of trade
- `solVolume` - SOL volume
- `volume` - USD volume
- `type` - "buy" or "sell"
- `wallet` - Trader wallet address
- `time` - Unix timestamp
- `program` - DEX program used
- `token.from` - Source token details
- `token.to` - Destination token details
- `marketCap` - Market cap at time of trade

---

### 4. Holders Update

**Type**: `holdersUpdate`  
**Frequency**: ~10-30 seconds (when holder count changes)  
**Source**: Solana Tracker WebSocket - "holders" room

**Example** (from real test data):

```json
{
  "timestamp": 1763160704564,
  "type": "holdersUpdate",
  "data": {
    "total": 588,
    "count": 588
  }
}
```

**Fields**:

- `total` - Total holder count
- `count` - Current holder count (same as total)

---

### 5. Holders Chart Update

**Type**: `holdersChartUpdate`  
**Frequency**: ~30-60 seconds  
**Source**: Processed from holders updates

**Example Structure**:

```json
{
  "timestamp": 1763160800000,
  "type": "holdersChartUpdate",
  "data": {
    "current": 588,
    "currentFmt": "588",
    "frames": {
      "1M": {
        "label": "1M",
        "now": 588,
        "nowFmt": "588",
        "change": 12,
        "changeFmt": "+12",
        "changePct": 2.08,
        "changePctFmt": "+2.08%",
        "series": [
          { "t": 1763160200, "v": 576, "vFmt": "576", "label": "9m" },
          { "t": 1763160260, "v": 578, "vFmt": "578", "label": "8m" },
          { "t": 1763160320, "v": 580, "vFmt": "580", "label": "7m" },
          { "t": 1763160380, "v": 582, "vFmt": "582", "label": "6m" },
          { "t": 1763160440, "v": 584, "vFmt": "584", "label": "5m" },
          { "t": 1763160500, "v": 585, "vFmt": "585", "label": "4m" },
          { "t": 1763160560, "v": 586, "vFmt": "586", "label": "3m" },
          { "t": 1763160620, "v": 587, "vFmt": "587", "label": "2m" },
          { "t": 1763160680, "v": 587, "vFmt": "587", "label": "1m" },
          { "t": 1763160740, "v": 588, "vFmt": "588", "label": "now" }
        ]
      },
      "5M": {
        /* similar structure */
      },
      "15M": {
        /* similar structure */
      },
      "1H": {
        /* similar structure */
      },
      "4H": {
        /* similar structure */
      },
      "1D": {
        /* similar structure */
      },
      "7D": {
        /* similar structure */
      },
      "30D": {
        /* similar structure */
      }
    }
  }
}
```

**Timeframes**: `1M`, `5M`, `15M`, `1H`, `4H`, `1D`, `7D`, `30D`

**Frame Structure**:

- `label` - Timeframe identifier
- `now` - Current holder count
- `change` - Change from first to last point
- `changePct` - Percentage change
- `series` - Array of 10 data points (oldest to newest)

**Series Point**:

- `t` - Unix timestamp
- `v` - Holder count value
- `vFmt` - Formatted display value
- `label` - Display label (e.g., "9m", "now")

See [HOLDERS_CHART_WEBSOCKET.md](./HOLDERS_CHART_WEBSOCKET.md) for complete details.

---

### 6. Snipers Update (Early Buyers)

**Type**: `snipers`  
**Frequency**: ~10-30 seconds  
**Source**: Solana Tracker WebSocket - "snipers" room

**Example** (from real test data):

```json
{
  "timestamp": 1763160726381,
  "type": "snipers",
  "data": {
    "amount": "318115091310",
    "percentage": 0.03181,
    "previousAmount": 366480.436024,
    "previousPercentage": 0.03665,
    "tokenAmount": 318115.09131,
    "totalInsiderPercentage": 0,
    "totalSniperPercentage": 1.05546,
    "wallet": "11111111111111111111111111111111"
  }
}
```

**Fields**:

- `amount` - Raw token amount (string to handle large numbers)
- `percentage` - Current percentage of supply
- `previousAmount` - Previous holding amount
- `previousPercentage` - Previous percentage
- `tokenAmount` - Formatted token amount
- `totalInsiderPercentage` - Total insider holdings %
- `totalSniperPercentage` - Total sniper holdings %
- `wallet` - Sniper wallet address

---

### 7. Top 10 Holders Update

**Type**: `top10Update`  
**Frequency**: ~30-60 seconds  
**Source**: Solana Tracker WebSocket - "top10" room

**Example** (from real test data):

```json
{
  "timestamp": 1763160709414,
  "type": "top10Update",
  "data": {
    "holders": [
      {
        "address": "11111111111111111111111111111111",
        "balance": 15550316.234367,
        "percentage": 1.555
      },
      {
        "address": "11111111111111111111111111111111",
        "balance": 14330570.807318,
        "percentage": 1.4331
      },
      {
        "address": "11111111111111111111111111111111",
        "balance": 13132075.872952,
        "percentage": 1.3132
      }
      /* ... 7 more holders ... */
    ],
    "previousPercentage": 13.2203,
    "timestamp": 1763160711548,
    "token": "11111111111111111111111111111111",
    "totalPercentage": 13.1909
  }
}
```

**Fields**:

- `holders` - Array of top 10 holders
  - `address` - Wallet address
  - `balance` - Token balance
  - `percentage` - % of total supply
- `previousPercentage` - Previous top 10 total %
- `totalPercentage` - Current top 10 total %
- `token` - Token address

---

### 8. Top Traders Update

**Type**: `topTradersUpdate`  
**Frequency**: ~60 seconds  
**Source**: Solana Tracker WebSocket - "top-traders" room

**Example** (from real test data - showing first 3 of 100):

```json
{
  "timestamp": 1763160705088,
  "type": "topTradersUpdate",
  "data": [
    {
      "wallet": "11111111111111111111111111111111",
      "held": 232524217.54954502,
      "sold": 232524217.54954502,
      "holding": 2835824.350708,
      "realized": 7721.862556120604,
      "unrealized": 614.4735463875609,
      "total": 8336.336102508165,
      "total_invested": 497.82557819407947,
      "tx_counts": {
        "buys": 2,
        "sells": 28
      }
    },
    {
      "wallet": "11111111111111111111111111111111",
      "held": 195545459.936711,
      "sold": 166251950.039902,
      "holding": 7418196.728658,
      "realized": 4656.974170331801,
      "unrealized": 1842.64913606587,
      "total": 6499.6233063976715,
      "total_invested": 1102.6139426043824,
      "tx_counts": {
        "buys": 5,
        "sells": 22
      }
    },
    {
      "wallet": "11111111111111111111111111111111",
      "held": 12677050.434876,
      "sold": 3030964.807897,
      "holding": 12677050.434876,
      "realized": 547.6025524575327,
      "unrealized": 3280.8569986436814,
      "total": 3828.459551101214,
      "total_invested": 0,
      "tx_counts": {
        "buys": 0,
        "sells": 4
      }
    }
    /* ... 97 more traders ... */
  ]
}
```

**Fields per trader**:

- `wallet` - Trader wallet address
- `held` - Total tokens ever held
- `sold` - Total tokens sold
- `holding` - Current holding
- `realized` - Realized PnL (USD)
- `unrealized` - Unrealized PnL (USD)
- `total` - Total PnL (realized + unrealized)
- `total_invested` - Total USD invested
- `tx_counts` - Buy/sell transaction counts

---

### 9. Watchlist Update

**Type**: `watchlistUpdate`  
**Frequency**: ~1-5 seconds per token  
**Source**: Combined from primary and stats updates

**Example**:

```json
{
  "type": "watchlistUpdate",
  "tokenAddress": "11111111111111111111111111111111",
  "data": {
    "tokenAddress": "11111111111111111111111111111111",
    "token": {
      "name": "Privacy Ponzi",
      "symbol": "PP",
      "image": "https://image.solanatracker.io/...",
      "mint": "11111111111111111111111111111111"
    },
    "price": 0.000059535136221986936,
    "marketCap": 59535.13622198694,
    "priceInUsd": 0.000059535136221986936,
    "liquidity": 25348.226399481886,
    "volume": 86578.2540875833,
    "priceChange": {
      "percentages": {
        "1m": 10.26,
        "5m": 54.14,
        "15m": 27.73,
        "30m": 27.73,
        "1h": 27.73,
        "2h": 27.73,
        "3h": 27.73,
        "4h": 27.73,
        "5h": 27.73,
        "6h": 27.73,
        "12h": 27.73,
        "24h": 27.73
      },
      "values": {
        "1m": 0.000057649974426503885,
        "5m": 0.00004123853090452257
      }
    },
    "volumeChange": {
      "percentages": {
        "1m": 15,
        "5m": -19
      },
      "values": {
        "1m": 0,
        "5m": 8235.13
      }
    },
    "marketCapChange": 0,
    "liquidityChange": 0
  },
  "source": "primary",
  "timestamp": 1762988886849
}
```

**Sources**:

- `"primary"` - Direct price/liquidity updates
- `"stats"` - Statistics and volume updates

See [WATCHLIST_API_INTEGRATION.md](./WATCHLIST_API_INTEGRATION.md) for complete details.

---

## REST API Endpoints

### Base URL

`http://localhost:4321/api/v1` (or your deployed URL)

---

### 1. Add/Update Watchlist

**POST** `/watchlist`

**Request**:

```json
{
  "tokens": [
    "11111111111111111111111111111111",
    "11111111111111111111111111111111"
  ]
}
```

**Response**:

```json
{
  "statusCode": 200,
  "message": "Watchlist updated successfully",
  "data": {
    "tokens": [
      "11111111111111111111111111111111",
      "11111111111111111111111111111111"
    ]
  },
  "error": null
}
```

**Note**: This replaces the entire watchlist.

---

### 2. Get Watchlist

**GET** `/watchlist`

**Response**:

```json
{
  "statusCode": 200,
  "message": "Watchlist retrieved successfully",
  "data": [
    {
      "tokenAddress": "11111111111111111111111111111111",
      "token": {
        "name": "Privacy Ponzi",
        "symbol": "PP",
        "image": "https://...",
        "mint": "11111111111111111111111111111111"
      },
      "price": 0.00004041717162534089,
      "marketCap": 40417.17,
      "liquidity": 20900.09,
      "volume": 9522
    }
  ],
  "error": null
}
```

---

### 3. Get Watchlist + Token Positions

**GET** `/watchlist/positions`

**Response**:

```json
{
  "statusCode": 200,
  "message": "Token positions and watchlist retrieved successfully",
  "data": {
    "positions": [
      /* user's token holdings */
    ],
    "watchlist": [
      /* watchlist tokens */
    ]
  },
  "error": null
}
```

---

## Data Structures

### Token Info (Complete)

```typescript
interface TokenInfo {
  tokenAddress: string;
  name: string;
  symbol: string;
  description?: string;
  image: string;
  decimals: number;
  supply: number;
  price: {
    value: number;
    displayValue: string;
    change: number;
  };
  marketCap: {
    value: number;
    displayValue: string;
    change: number;
  };
  liquidity: {
    value: number;
    displayValue: string;
  };
  volume: number;
  lpBurn: number;
  security: {
    freezeAuthority: string | null;
    mintAuthority: string | null;
  };
  market: string; // "pumpfun-amm", "raydium", etc.
  deployer: string;
  createdAt: number; // Unix timestamp
  lastUpdated: number; // Unix timestamp

  // Optional fields depending on market
  bondingCurvePercentage?: number;
  kingOfTheHillTimestamp?: number;
  raydiumPool?: string;
  // ... other market-specific fields
}
```

---

### Statistics Data

```typescript
interface StatsData {
  [timeframe: string]: {
    // "1m", "5m", "15m", etc.
    buyers: number;
    sellers: number;
    volume: {
      buys: number;
      sells: number;
      total: number;
    };
    transactions: number;
    buys: number;
    sells: number;
    wallets: number;
    price: number;
    priceChangePercentage: number;
  };
}
```

---

### Transaction Data

```typescript
interface Transaction {
  tx: string; // Transaction signature
  amount: number; // Token amount
  priceUsd: number;
  solVolume: number;
  volume: number; // USD volume
  type: 'buy' | 'sell';
  wallet: string;
  time: number; // Unix timestamp
  program: string; // DEX program
  token: {
    from: TokenDetail;
    to: TokenDetail;
  };
  marketCap: {
    displayValue: string;
    value: number;
    change: number;
  };
}

interface TokenDetail {
  name: string;
  symbol: string;
  image: string;
  decimals: number;
  amount: number;
  address: string;
  price: {
    usd: number;
  };
}
```

---

### Holders Chart Data

```typescript
interface HoldersChartData {
  current: number;
  currentFmt: string;
  frames: {
    [timeframe: string]: HoldersChartFrame; // "1M", "5M", etc.
  };
}

interface HoldersChartFrame {
  label: string;
  now: number;
  nowFmt: string;
  change: number;
  changeFmt: string;
  changePct: number;
  changePctFmt: string;
  series: HoldersChartPoint[];
}

interface HoldersChartPoint {
  t: number; // Unix timestamp
  v: number; // Holder count
  vFmt: string; // Formatted display
  label: string; // "9m", "8m", ..., "now"
}
```

---

### Top Traders Data

```typescript
interface TopTrader {
  wallet: string;
  held: number; // Total ever held
  sold: number; // Total sold
  holding: number; // Current holding
  realized: number; // Realized PnL (USD)
  unrealized: number; // Unrealized PnL (USD)
  total: number; // Total PnL
  total_invested: number; // Total USD invested
  tx_counts: {
    buys: number;
    sells: number;
  };
}
```

---

## Service Components

### 1. WebSocket Service

**Location**: `src/services/websocket.service.js`

**Responsibilities**:

- Manage WebSocket connections
- Handle subscribe/unsubscribe requests
- Broadcast updates to connected clients
- Client connection tracking

**Key Functions**:

- `setupWebSocketServer(server)` - Initialize WSS
- `sendInitialData(ws, tokenAddress)` - Send init-token event
- `broadcastUpdate(tokenAddress, type, data)` - Broadcast to subscribers

---

### 2. Token Stream Manager

**Location**: `src/services/token-stream-manager.service.js`

**Responsibilities**:

- Track multiple token subscriptions
- Coordinate updates across services
- Manage token lifecycle

**Key Functions**:

- `subscribeToToken(tokenAddress, userId)` - Add subscription
- `unsubscribeFromToken(tokenAddress, userId)` - Remove subscription
- `getActiveTokens()` - Get all subscribed tokens

---

### 3. WebSocket Token Updater

**Location**: `src/services/websocket-token-updater.service.js`

**Responsibilities**:

- Subscribe to Solana Tracker WebSocket rooms (6 per token)
- Process incoming updates
- Emit formatted events

**Rooms per Token**:

1. `primary` - Price, liquidity, market cap
2. `stats` - Buyers, sellers, volume
3. `transaction` - Real-time trades
4. `holders` - Holder count
5. `snipers` - Early buyer tracking
6. `top10` - Top 10 holders

**Key Functions**:

- `subscribeToToken(tokenAddress)` - Subscribe to all 6 rooms
- `unsubscribeFromToken(tokenAddress)` - Unsubscribe from all rooms
- `handleUpdate(room, data)` - Process and emit updates

---

### 4. Watchlist Manager

**Location**: `src/services/watchlist-manager.service.js`

**Responsibilities**:

- Manage user watchlists
- Track watchlist tokens
- Emit watchlist updates

**Key Functions**:

- `getWatchlist(userId)` - Get user's watchlist with current data
- `updateWatchlist(userId, tokens)` - Update watchlist tokens
- `subscribeToWatchlist(userId)` - Auto-subscribe to watchlist updates

---

### 5. Chart Cache Manager

**Location**: `src/services/chart-cache-manager.service.js`

**Responsibilities**:

- Cache OHLCV chart data
- Update chart data on price changes
- Provide fast chart data access

---

### 6. Holders Cache Manager

**Location**: `src/services/holders-cache-manager.service.js`

**Responsibilities**:

- Cache holder distribution data
- Generate holders chart data
- Track holder count changes over time

---

## Client Integration Guide

### JavaScript/TypeScript Example

```typescript
class TokenDataClient {
  private ws: WebSocket;
  private userId: string;

  constructor(wsUrl: string, userId: string) {
    this.ws = new WebSocket(wsUrl);
    this.userId = userId;
    this.setupEventHandlers();
  }

  private setupEventHandlers() {
    this.ws.onopen = () => {
      console.log('Connected to Token Data Service');
    };

    this.ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      this.handleMessage(message);
    };

    this.ws.onerror = (error) => {
      console.error('WebSocket error:', error);
    };

    this.ws.onclose = () => {
      console.log('Disconnected from Token Data Service');
      // Implement reconnection logic
    };
  }

  private handleMessage(message: any) {
    switch (message.type) {
      case 'connection':
        console.log('Connected with clientId:', message.clientId);
        break;

      case 'subscribed':
        console.log('Subscribed to:', message.tokenAddress);
        break;

      case 'init-token':
        this.handleInitialData(message);
        break;

      case 'primaryUpdate':
        this.handlePriceUpdate(message);
        break;

      case 'statsUpdate':
        this.handleStatsUpdate(message);
        break;

      case 'transactionUpdate':
        this.handleTransaction(message);
        break;

      case 'holdersUpdate':
        this.handleHoldersUpdate(message);
        break;

      case 'holdersChartUpdate':
        this.handleHoldersChartUpdate(message);
        break;

      case 'top10Update':
        this.handleTop10Update(message);
        break;

      case 'topTradersUpdate':
        this.handleTopTradersUpdate(message);
        break;

      case 'snipers':
        this.handleSnipersUpdate(message);
        break;

      case 'watchlist':
        this.handleWatchlist(message);
        break;

      case 'watchlistUpdate':
        this.handleWatchlistUpdate(message);
        break;

      case 'pong':
        // Keep-alive response
        break;

      default:
        console.log('Unknown message type:', message.type);
    }
  }

  // Public API methods

  subscribeToToken(tokenAddress: string) {
    this.send({
      type: 'subscribe',
      userId: this.userId,
      tokenAddress,
    });
  }

  unsubscribeFromToken(tokenAddress: string) {
    this.send({
      type: 'unsubscribe',
      userId: this.userId,
      tokenAddress,
    });
  }

  getWatchlist() {
    this.send({
      type: 'getWatchlist',
      userId: this.userId,
    });
  }

  startKeepAlive() {
    setInterval(() => {
      this.send({ type: 'ping' });
    }, 30000); // Every 30 seconds
  }

  private send(data: any) {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  // Event handlers (implement based on your UI needs)

  private handleInitialData(message: any) {
    console.log('Initial token data:', message.data);
    // Update your UI with complete token data
  }

  private handlePriceUpdate(message: any) {
    console.log('Price update:', message.data.price);
    // Update price display
  }

  private handleStatsUpdate(message: any) {
    console.log('Stats update:', message.data);
    // Update statistics charts/displays
  }

  private handleTransaction(message: any) {
    console.log('New transaction:', message.data);
    // Add to transaction feed
  }

  private handleHoldersUpdate(message: any) {
    console.log('Holders:', message.data.count);
    // Update holder count display
  }

  private handleHoldersChartUpdate(message: any) {
    console.log('Holders chart update:', message.data);
    // Update holders chart
  }

  private handleTop10Update(message: any) {
    console.log('Top 10 holders:', message.data.holders);
    // Update top holders table
  }

  private handleTopTradersUpdate(message: any) {
    console.log('Top traders:', message.data);
    // Update top traders leaderboard
  }

  private handleSnipersUpdate(message: any) {
    console.log('Snipers update:', message.data);
    // Update snipers display
  }

  private handleWatchlist(message: any) {
    console.log('Watchlist:', message.data);
    // Display watchlist tokens
  }

  private handleWatchlistUpdate(message: any) {
    console.log('Watchlist update:', message.tokenAddress, message.data);
    // Update specific token in watchlist
  }
}

// Usage
const client = new TokenDataClient('ws://localhost:4321/ws', 'user-123');
client.startKeepAlive();

// Subscribe to a token
client.subscribeToToken('11111111111111111111111111111111');

// Get watchlist
client.getWatchlist();

// Later, unsubscribe
client.unsubscribeFromToken('11111111111111111111111111111111');
```

---

### React Hook Example

```typescript
import { useEffect, useState, useRef } from 'react';

interface TokenData {
  price?: number;
  marketCap?: number;
  liquidity?: number;
  holders?: number;
  // ... other fields
}

export function useTokenData(tokenAddress: string, userId: string) {
  const [tokenData, setTokenData] = useState<TokenData>({});
  const [isConnected, setIsConnected] = useState(false);
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    // Connect
    ws.current = new WebSocket('ws://localhost:4321/ws');

    ws.current.onopen = () => {
      setIsConnected(true);
      // Subscribe to token
      ws.current?.send(
        JSON.stringify({
          type: 'subscribe',
          userId,
          tokenAddress,
        })
      );
    };

    ws.current.onmessage = (event) => {
      const message = JSON.parse(event.data);

      switch (message.type) {
        case 'init-token':
          setTokenData(message.data);
          break;

        case 'primaryUpdate':
          setTokenData((prev) => ({
            ...prev,
            price: message.data.price.value,
            marketCap: message.data.marketCap.value,
            liquidity: message.data.liquidity.value,
          }));
          break;

        case 'holdersUpdate':
          setTokenData((prev) => ({
            ...prev,
            holders: message.data.count,
          }));
          break;

        // Handle other update types...
      }
    };

    ws.current.onclose = () => {
      setIsConnected(false);
    };

    // Cleanup
    return () => {
      if (ws.current) {
        ws.current.send(
          JSON.stringify({
            type: 'unsubscribe',
            userId,
            tokenAddress,
          })
        );
        ws.current.close();
      }
    };
  }, [tokenAddress, userId]);

  return { tokenData, isConnected };
}
```

---

## Performance & Best Practices

### Update Frequency

- **Primary Updates**: 1-5 seconds during active trading
- **Stats Updates**: 5-10 seconds
- **Transaction Updates**: Real-time (can be 100s per minute)
- **Holders Updates**: 10-30 seconds
- **Chart Updates**: 30-60 seconds
- **Top Traders**: ~60 seconds

### Client Best Practices

1. **Debounce UI Updates**: Don't update UI on every transaction
2. **Use Keep-Alive**: Send ping every 30 seconds
3. **Handle Reconnection**: Implement exponential backoff
4. **Unsubscribe When Done**: Clean up subscriptions
5. **Batch Updates**: Group rapid updates for rendering
6. **Error Handling**: Handle WebSocket errors gracefully

### Rate Limiting

**Message Rate Limits**:

- **100 messages per minute** per WebSocket connection
- Message size limited to **2KB maximum**
- Rate limit resets every 60 seconds
- Clients receive error message when limit exceeded

**Token Subscription Limits**:

- **No limit** on number of tokens a user can subscribe to simultaneously
- Each token subscribes to 6 WebSocket rooms (primary, stats, transaction, holders, snipers, top10)
- Watchlist limited to **50 tokens per user** (database constraint)

**Validation**:

- Token address format validation (valid Solana address)
- JSON format validation
- Required field validation

---

## Support & Troubleshooting

### Common Issues

**Issue**: Not receiving updates  
**Solution**: Ensure you've sent a `subscribe` message after connecting

**Issue**: Connection drops frequently  
**Solution**: Implement keep-alive (ping/pong) every 30 seconds

**Issue**: Duplicate updates  
**Solution**: Updates from different rooms (primary, stats) are intentional; use timestamps to deduplicate if needed

**Issue**: Missing initial data  
**Solution**: Wait for `init-token` event after subscription confirmation

---

**End of Specification**
