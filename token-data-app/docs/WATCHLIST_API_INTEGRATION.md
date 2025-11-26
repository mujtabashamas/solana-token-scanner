# Token Watchlist API & WebSocket Integration

## Overview

Watchlist allows users to track specific tokens and receive real-time price updates. Tokens are added/updated via REST API, and watchlist data is retrieved via WebSocket for optimal performance.

**Key Features:**

- Add/update tokens via REST API
- Get watchlist via WebSocket (ultra-fast, in-memory)
- Real-time price updates via WebSocket
- Updates from two sources: "primary" (direct price) and "stats" (aggregated stats)

---

## REST API Endpoints

**Base URL:** `${api_url}/api/v1/watchlist`

### 1. Add/Update Watchlist

**POST** `${api_url}/api/v1/watchlist`

**Request:**

```json
{
  "tokens": [
    "11111111111111111111111111111111",
    "11111111111111111111111111111111"
  ]
}
```

**Response:**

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

**Note:** This replaces the entire watchlist. To add a token, include all existing tokens plus the new one.

---

### 2. Get Watchlist with Token Data

**GET** `${api_url}/api/v1/watchlist`

**Response:**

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

**GET** `${api_url}/api/v1/watchlist/positions`

**Response:**

```json
{
  "statusCode": 200,
  "message": "Token positions and watchlist retrieved successfully",
  "data": {
    "positions": [...],
    "watchlist": [...]
  },
  "error": null
}
```

---

## WebSocket Integration

**WebSocket URL:** `${ws_url}/ws`

### Get Watchlist

**Send:**

```json
{
  "type": "getWatchlist",
  "userId": "user-uuid-here"
}
```

**Receive (Connection Confirmation):**

```json
{
  "type": "connection",
  "clientId": "client-uuid",
  "service": "token-data"
}
```

**Receive (Watchlist Response):**

```json
{
  "type": "watchlist",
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
      "marketCap": 40417.17162534088,
      "priceInUsd": "0.00004041717162534089",
      "liquidity": 20900.09640550353,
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
        },
        "values": {
          "1m": 0.00004041717162534089,
          "5m": 0.00004041717162534089
        }
      },
      "volumeChange": {
        "percentages": {
          "1m": 15,
          "5m": -19
        },
        "values": {
          "1m": 9522,
          "5m": 9522
        }
      },
      "marketCapChange": 0,
      "liquidityChange": 0
    }
  ],
  "timestamp": 1762988886007,
  "message": "Watchlist retrieved successfully"
}
```

**Notes:**

- After requesting watchlist, you automatically subscribe to real-time updates
- Empty watchlist returns: `{ "type": "watchlist", "data": [], "timestamp": ... }`

---

### Real-Time Updates

**Receive (Watchlist Update):**

```json
{
  "type": "watchlistUpdate",
  "tokenAddress": "11111111111111111111111111111111",
  "data": {
    "tokenAddress": "11111111111111111111111111111111",
    "token": {
      "name": "Privacy Ponzi",
      "symbol": "PP",
      "image": "https://...",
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

**Update Sources:**

- `"primary"` - Direct price updates from Solana Tracker WebSocket
- `"stats"` - Aggregated statistics updates

**Notes:**

- Updates are sent automatically when token data changes
- Each update includes full token data
- Updates come from both sources independently
- Update frequency depends on token activity

---

### Keep Connection Alive

**Send ping every 30 seconds:**

```json
{
  "type": "ping"
}
```

**Receive:**

```json
{
  "type": "pong",
  "timestamp": 1762988886007
}
```

---

## Complete Watchlist Token Data Structure

```json
{
  "tokenAddress": "11111111111111111111111111111111",
  "token": {
    "name": "Privacy Ponzi",
    "symbol": "PP",
    "image": "https://image.solanatracker.io/proxy?url=...",
    "mint": "11111111111111111111111111111111"
  },
  "price": 0.00004041717162534089,
  "marketCap": 40417.17162534088,
  "priceInUsd": "0.00004041717162534089",
  "liquidity": 20900.09640550353,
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
    },
    "values": {
      "1m": 0.00004041717162534089,
      "5m": 0.00004041717162534089,
      "15m": 0.00004041717162534089,
      "30m": 0.00004041717162534089,
      "1h": 0.00004041717162534089,
      "2h": 0.00004041717162534089,
      "3h": 0.00004041717162534089,
      "4h": 0.00004041717162534089,
      "5h": 0.00004041717162534089,
      "6h": 0.00004041717162534089,
      "12h": 0.00004041717162534089,
      "24h": 0.00004041717162534089
    }
  },
  "volumeChange": {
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
    },
    "values": {
      "1m": 9522,
      "5m": 9522,
      "15m": 9522,
      "30m": 9522,
      "1h": 9522,
      "2h": 9522,
      "3h": 9522,
      "4h": 9522,
      "5h": 9522,
      "6h": 9522,
      "12h": 9522,
      "24h": 9522
    }
  },
  "marketCapChange": 0,
  "liquidityChange": 0
}
```

---

## Field Reference

### Token Info

- `tokenAddress` - Token mint address
- `token.name` - Token name
- `token.symbol` - Token symbol
- `token.image` - Token image URL
- `token.mint` - Token mint address (same as tokenAddress)

### Price Data

- `price` - Current price (number)
- `priceInUsd` - Current price as string
- `marketCap` - Market capitalization
- `liquidity` - Liquidity amount
- `volume` - 24h volume

### Price Changes

- `priceChange.percentages` - Percentage changes by timeframe (1m, 5m, 15m, 30m, 1h, 2h, 3h, 4h, 5h, 6h, 12h, 24h)
- `priceChange.values` - Price values by timeframe
- `volumeChange.percentages` - Volume percentage changes by timeframe
- `volumeChange.values` - Volume values by timeframe
- `marketCapChange` - Market cap change percentage
- `liquidityChange` - Liquidity change percentage

### Update Sources

- `"primary"` - Real-time price updates from Solana Tracker
- `"stats"` - Aggregated statistics and metrics updates

---

## Integration Flow

1. **Connect to WebSocket:** `${ws_url}/ws`

2. **Request watchlist:**

   - Send: `{ "type": "getWatchlist", "userId": "user-uuid" }`
   - Receive: `{ "type": "watchlist", "data": [...] }`

3. **Automatically receive updates:**

   - Receive: `{ "type": "watchlistUpdate", "tokenAddress": "...", "data": {...}, "source": "primary" }`

4. **Add/update tokens via API:**

   - `POST {api_url}/api/v1/watchlist`
   - Body: `{ "tokens": ["address1", "address2"] }`

5. **Request watchlist again** to get updated list with new tokens

**Notes:**

- WebSocket automatically subscribes to updates after `getWatchlist`
- Updates are sent when token data changes (price, volume, etc.)
- Both "primary" and "stats" sources send updates independently
- Keep connection alive with ping every 30 seconds
