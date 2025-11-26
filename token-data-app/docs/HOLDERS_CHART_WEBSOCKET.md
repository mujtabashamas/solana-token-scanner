# Holders Chart Data WebSocket Integration

## Overview

Holders chart data provides real-time token holder count information across multiple timeframes. Data is initialized when subscribing to a token and updated automatically via WebSocket when holder counts change.

**Key Features:**

- Initial holders chart data sent when subscribing to a token
- Real-time updates when holder count changes
- Multiple timeframe views (1M, 5M, 15M, 1H, 4H, 1D, 7D, 30D)
- Cached data for fast initial load

---

## WebSocket Integration

**WebSocket URL:** `${ws_url}/ws`

### Subscribe to Token

**Send:**

```json
{
  "type": "subscribe",
  "userId": "user-uuid-here",
  "tokenAddress": "11111111111111111111111111111111"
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

**Receive (Subscribed Confirmation):**

```json
{
  "type": "subscribed",
  "tokenAddress": "11111111111111111111111111111111"
}
```

---

### Initial Holders Chart Data

After subscribing, you receive holders chart data in two ways:

#### 1. In Complete Initial Data (`init-token`)

**Receive:**

```json
{
  "type": "init-token",
  "tokenAddress": "11111111111111111111111111111111",
  "data": {
    "tokenInfo": {...},
    "chartData": {...},
    "transactionsData": {...},
    "statsData": {...},
    "topTradersData": {...},
    "holdersData": {...},
    "holdersChartData": {
      "current": 1234,
      "currentFmt": "1.2K",
      "frames": {
        "1M": {
          "label": "1M",
          "now": 1234,
          "nowFmt": "1.2K",
          "change": 50,
          "changeFmt": "+50",
          "changePct": 4.2,
          "changePctFmt": "+4.2%",
          "series": [
            { "t": 1704067200, "v": 1184, "vFmt": "1.2K", "label": "9m" },
            { "t": 1704067260, "v": 1190, "vFmt": "1.2K", "label": "8m" },
            { "t": 1704067320, "v": 1200, "vFmt": "1.2K", "label": "7m" },
            { "t": 1704067380, "v": 1210, "vFmt": "1.2K", "label": "6m" },
            { "t": 1704067440, "v": 1220, "vFmt": "1.2K", "label": "5m" },
            { "t": 1704067500, "v": 1225, "vFmt": "1.2K", "label": "4m" },
            { "t": 1704067560, "v": 1230, "vFmt": "1.2K", "label": "3m" },
            { "t": 1704067620, "v": 1232, "vFmt": "1.2K", "label": "2m" },
            { "t": 1704067680, "v": 1233, "vFmt": "1.2K", "label": "1m" },
            { "t": 1704067740, "v": 1234, "vFmt": "1.2K", "label": "now" }
          ]
        },
        "5M": {...},
        "15M": {...},
        "1H": {...},
        "4H": {...},
        "1D": {...},
        "7D": {...},
        "30D": {...}
      }
    }
  },
  "timestamp": 1704067740000
}
```

#### 2. Separate Initial Message (`initialHoldersChartData`)

**Receive:**

```json
{
  "type": "initialHoldersChartData",
  "tokenAddress": "11111111111111111111111111111111",
  "data": {
    "current": 1234,
    "currentFmt": "1.2K",
    "frames": {
      "1M": {...},
      "5M": {...},
      "15M": {...},
      "1H": {...},
      "4H": {...},
      "1D": {...},
      "7D": {...},
      "30D": {...}
    }
  },
  "timestamp": 1704067740000
}
```

---

### Real-Time Updates

When holder count changes, you receive updates:

#### Holders Chart Update (`holdersChartUpdate`)

**Receive:**

```json
{
  "type": "holdersChartUpdate",
  "tokenAddress": "11111111111111111111111111111111",
  "data": {
    "current": 1250,
    "currentFmt": "1.3K",
    "frames": {
      "1M": {
        "label": "1M",
        "now": 1250,
        "nowFmt": "1.3K",
        "change": 66,
        "changeFmt": "+66",
        "changePct": 5.6,
        "changePctFmt": "+5.6%",
        "series": [
          { "t": 1704067200, "v": 1184, "vFmt": "1.2K", "label": "9m" },
          { "t": 1704067260, "v": 1190, "vFmt": "1.2K", "label": "8m" },
          { "t": 1704067320, "v": 1200, "vFmt": "1.2K", "label": "7m" },
          { "t": 1704067380, "v": 1210, "vFmt": "1.2K", "label": "6m" },
          { "t": 1704067440, "v": 1220, "vFmt": "1.2K", "label": "5m" },
          { "t": 1704067500, "v": 1230, "vFmt": "1.2K", "label": "4m" },
          { "t": 1704067560, "v": 1240, "vFmt": "1.2K", "label": "3m" },
          { "t": 1704067620, "v": 1245, "vFmt": "1.2K", "label": "2m" },
          { "t": 1704067680, "v": 1248, "vFmt": "1.2K", "label": "1m" },
          { "t": 1704067740, "v": 1250, "vFmt": "1.3K", "label": "now" }
        ]
      },
      "5M": {...},
      "15M": {...},
      "1H": {...},
      "4H": {...},
      "1D": {...},
      "7D": {...},
      "30D": {...}
    }
  },
  "timestamp": 1704067800000
}
```

#### Holders Update (`holdersUpdate`)

**Receive:**

```json
{
  "type": "holdersUpdate",
  "tokenAddress": "11111111111111111111111111111111",
  "data": {
    "count": 1250,
    "chartData": {
      "current": 1250,
      "currentFmt": "1.3K",
      "frames": {...}
    }
  },
  "timestamp": 1704067800000
}
```

**Notes:**

- `holdersChartUpdate` - Full chart data structure (preferred for chart rendering)
- `holdersUpdate` - Includes count and chartData (useful for quick updates)
- Updates are sent automatically when holder count changes
- All frames are updated with the latest "now" value

---

## Data Structure

### Holders Chart Data

```json
{
  "current": 1234,
  "currentFmt": "1.2K",
  "frames": {
    "1M": {...},
    "5M": {...},
    "15M": {...},
    "1H": {...},
    "4H": {...},
    "1D": {...},
    "7D": {...},
    "30D": {...}
  }
}
```

### Frame Structure

Each frame contains:

```json
{
  "label": "1M",
  "now": 1234,
  "nowFmt": "1.2K",
  "change": 50,
  "changeFmt": "+50",
  "changePct": 4.2,
  "changePctFmt": "+4.2%",
  "series": [
    {
      "t": 1704067200,
      "v": 1184,
      "vFmt": "1.2K",
      "label": "9m"
    },
    {
      "t": 1704067740,
      "v": 1234,
      "vFmt": "1.2K",
      "label": "now"
    }
  ]
}
```

### Field Reference

**Root Level:**

- `current` - Current holder count (number)
- `currentFmt` - Formatted current count (string, e.g., "1.2K", "5.3M")
- `frames` - Object containing all timeframe data

**Frame Level:**

- `label` - Frame identifier ("1M", "5M", "15M", "1H", "4H", "1D", "7D", "30D")
- `now` - Latest holder count in this timeframe (number)
- `nowFmt` - Formatted latest count (string)
- `change` - Change from first to last bucket (number)
- `changeFmt` - Formatted change with sign (string, e.g., "+50", "-20")
- `changePct` - Percentage change (number)
- `changePctFmt` - Formatted percentage with sign (string, e.g., "+4.2%", "-1.5%")
- `series` - Array of 10 data points (oldest to newest)

**Series Point:**

- `t` - Unix timestamp (number)
- `v` - Holder count at this time (number)
- `vFmt` - Formatted holder count (string)
- `label` - Display label (string, e.g., "9m", "8m", "now")

### Available Timeframes

| Frame | Description      | Window      | Bucket Size |
| ----- | ---------------- | ----------- | ----------- |
| `1M`  | Last 10 minutes  | 10 minutes  | 1 minute    |
| `5M`  | Last 50 minutes  | 50 minutes  | 5 minutes   |
| `15M` | Last 150 minutes | 150 minutes | 15 minutes  |
| `1H`  | Last 10 hours    | 10 hours    | 1 hour      |
| `4H`  | Last 40 hours    | 40 hours    | 4 hours     |
| `1D`  | Last 10 days     | 10 days     | 1 day       |
| `7D`  | Last 7 days      | 7 days      | ~16.8 hours |
| `30D` | Last 30 days     | 30 days     | 3 days      |

**Notes:**

- Each frame contains exactly 10 data points (buckets)
- Series array is ordered oldest → newest (left → right on chart)
- Last point in series has `label: "now"`
- Data points use carry-forward: if no data in a bucket, last known value is used

---

## Integration Flow

1. **Connect to WebSocket:** `${ws_url}/ws`

2. **Subscribe to token:**

   - Send: `{ "type": "subscribe", "userId": "user-uuid", "tokenAddress": "..." }`
   - Receive: `{ "type": "subscribed", "tokenAddress": "..." }`

3. **Receive initial data:**

   - Receive: `{ "type": "init-token", "data": { "holdersChartData": {...} } }`
   - Or: `{ "type": "initialHoldersChartData", "data": {...} }`

4. **Receive real-time updates:**
   - Receive: `{ "type": "holdersChartUpdate", "data": {...} }`
   - Or: `{ "type": "holdersUpdate", "data": { "count": ..., "chartData": {...} } }`

**Notes:**

- Initial data is cached and sent immediately if available
- Updates are sent automatically when holder count changes
- All frames are updated with the latest "now" value
- Series data points are updated incrementally as new data arrives

---

## Example Usage

```javascript
// Connect to WebSocket
const ws = new WebSocket(`${ws_url}/ws`);

ws.onopen = () => {
  // Subscribe to token
  ws.send(
    JSON.stringify({
      type: "subscribe",
      userId: "user-uuid",
      tokenAddress: "11111111111111111111111111111111",
    })
  );
};

ws.onmessage = (event) => {
  const message = JSON.parse(event.data);

  switch (message.type) {
    case "init-token":
      // Initial complete data
      const holdersChartData = message.data.holdersChartData;
      console.log("Current holders:", holdersChartData.current);
      console.log("1M frame:", holdersChartData.frames["1M"]);
      break;

    case "initialHoldersChartData":
      // Initial holders chart data
      console.log("Holders chart:", message.data);
      break;

    case "holdersChartUpdate":
      // Real-time chart update
      console.log("Updated holders:", message.data.current);
      updateChart(message.data);
      break;

    case "holdersUpdate":
      // Quick update with count
      console.log("Holder count:", message.data.count);
      if (message.data.chartData) {
        updateChart(message.data.chartData);
      }
      break;
  }
};
```
