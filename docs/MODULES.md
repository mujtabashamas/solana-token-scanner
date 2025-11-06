# Scanner Modules Documentation

Comprehensive documentation for all token scanner modules.

## Table of Contents

1. [Bundle Checker](#bundle-checker)
2. [Top Holders](#top-holders)
3. [Early Buyers](#early-buyers)
4. [Dev History](#dev-history)
5. [Fresh Wallets](#fresh-wallets)
6. [Whale Wallets](#whale-wallets)
7. [Similar Tokens](#similar-tokens)
8. [KOL Wallets](#kol-wallets)
9. [Tracked Wallets](#tracked-wallets)

---

## Bundle Checker

**Module:** `bundle-checker.module.js`  
**Purpose:** Detects coordinated wallet bundles that may indicate manipulation

### What It Does

Analyzes token holders to identify groups of wallets (bundles) that exhibit coordinated behavior patterns:

- Similar investment timing
- Similar investment amounts
- Common funding sources
- Coordinated buying/selling patterns

### Function: `detectBundles(tokenAddress)`

#### Parameters

- `tokenAddress` (string, required): The Solana token address to analyze

#### Returns

```javascript
{
  totalBundlesFound: 5,              // Number of bundles detected
  bundledTotal: 55.8,                // Total % of supply in bundles
  bundleSold: 26.8,                  // % of bundled supply that was sold
  bundleRemaining: 29.0,             // % of bundled supply still held
  highConfidenceBundles: 3,          // Number of high-confidence bundles
  bundles: [
    {
      id: 1,                         // Bundle ID
      wallets: ['addr1', 'addr2'],   // Wallet addresses in bundle
      walletCount: 5,                // Number of wallets
      totalSupply: 14.0,             // % of total supply
      remainingSupply: 10.0,         // % still held
      soldSupply: 4.0,               // % sold
      totalValue: 50000,             // USD value
      remainingValue: 35000,         // USD value still held
      soldValue: 15000,              // USD value sold
      confidence: 0.85,              // Confidence score (0-1)
      patterns: ['timing', 'amount'], // Detected patterns
      riskScore: 7.5                 // Risk score (0-10)
    }
  ],
  patterns: {
    coordinatedBuying: 3,            // Number of timing-coordinated bundles
    sameFunding: 2,                  // Number with same funding source
    similarAmounts: 3,               // Number with similar amounts
    simultaneousActivity: 2          // Number with multiple patterns
  },
  analyzed_at: "2024-11-06T..."      // Analysis timestamp
}
```

#### Usage Example

```javascript
const scanner = require("@app/token-scanner");

const tokenAddress = "YourTokenAddressHere";
const bundleData = await scanner.detectBundles(tokenAddress);

console.log(`Found ${bundleData.totalBundlesFound} bundles`);
console.log(`${bundleData.bundledTotal}% of supply is bundled`);

// Check high-risk bundles
const highRiskBundles = bundleData.bundles.filter((b) => b.riskScore > 7);
console.log(`${highRiskBundles.length} high-risk bundles detected`);
```

#### Configuration

Bundle detection behavior can be configured in `.env`:

```bash
BUNDLE_MIN_WALLETS=3                        # Minimum wallets to form a bundle
BUNDLE_TIMING_THRESHOLD_MS=5000             # Time window for timing correlation (ms)
BUNDLE_AMOUNT_SIMILARITY_THRESHOLD=0.15     # Amount variance threshold (0-1)
BUNDLE_CONFIDENCE_THRESHOLD=0.7             # Minimum confidence for high-confidence bundles
```

---

## Top Holders

**Module:** `top-holders.module.js`  
**Purpose:** Retrieves and analyzes top token holders with comprehensive position data

### What It Does

Fetches top token holders and enriches the data with:

- Position metrics (holdings, ROI, PnL)
- Wallet classification (whale, fresh, bot, etc.)
- Trading behavior analysis
- Risk assessment

### Function: `getTopHolders(tokenAddress, limit?)`

#### Parameters

- `tokenAddress` (string, required): The Solana token address
- `limit` (number, optional): Number of holders to retrieve (default: from config, default 20)

#### Returns

```javascript
[
  {
    wallet: "wallet_address",
    rank: 1,

    // Holdings
    held: 1000000, // Tokens currently held
    sold: 500000, // Tokens sold
    holdingPercent: 2.5, // % of total supply

    // Financial Metrics
    totalInvested: 10000, // USD invested
    currentValue: 15000, // USD current holding value
    realized: 5000, // USD realized profit

    // ROI & PnL (from wallet-analyzer utility)
    roi: 150.0, // Return on investment %
    pnl: 10000, // Total profit/loss USD
    unrealizedPnl: 5000, // Unrealized P&L
    realizedPnl: 5000, // Realized P&L
    profitability: "highly_profitable", // Category

    // Trading Data
    avgBuyPrice: 0.01,
    avgSellPrice: 0.015,
    buyVolume: 12000,
    sellVolume: 7500,
    lastTradeTime: "2024-11-06...",

    // Wallet Analysis (from utilities)
    walletType: "whale", // Classification
    riskScore: 3, // Risk score (0-10)
    tradingPattern: "accumulator", // Trading behavior
    tradingFrequency: "medium", // Trading frequency
  },
  // ... more holders
];
```

#### Usage Example

```javascript
const scanner = require("@app/token-scanner");

const holders = await scanner.getTopHolders("YourTokenAddress", 10);

// Find whales
const whales = holders.filter((h) => h.walletType === "whale");
console.log(`${whales.length} whale wallets detected`);

// Calculate average ROI
const avgRoi = holders.reduce((sum, h) => sum + h.roi, 0) / holders.length;
console.log(`Average holder ROI: ${avgRoi.toFixed(2)}%`);

// Get holder statistics
const stats = scanner.getHolderStats(holders);
console.log("Holder stats:", stats);
```

### Function: `getHolderStats(holders)`

Calculates aggregate statistics for a list of holders.

#### Returns

```javascript
{
  totalHolders: 20,
  totalHeld: 15000000,
  totalInvested: 250000,
  totalRealized: 125000,
  averageHolding: 750000,
  averageInvestment: 12500
}
```

---

## Early Buyers

**Module:** `early-buyers.module.js`  
**Purpose:** Analyzes the first buyers of a token and tracks their behavior

### What It Does

Identifies and categorizes the earliest buyers of a token:

- **Hold**: Still holding all initial purchase
- **Sold Part**: Sold some, still holding
- **Got More**: Accumulated more after initial buy
- **Sell All**: Completely exited position

### Function: `getEarlyBuyers(tokenAddress, limit?)`

#### Parameters

- `tokenAddress` (string, required): The Solana token address
- `limit` (number, optional): Number of early buyers to retrieve (default: from config, default 20)

#### Returns

```javascript
{
  buyers: [
    {
      wallet: 'wallet_address',

      // First Buy Info
      firstBuy: {
        amount: 1000000,
        price: 0.0001,
        timestamp: '2024-11-06T...',
        txHash: 'transaction_hash'
      },

      // Position Data
      held: 1000000,                // Currently held
      sold: 0,                      // Amount sold
      holding: 1000000,             // Current holdings
      totalInvested: 100,           // USD invested
      soldUsd: 0,                   // USD from sales
      currentValue: 500,            // Current USD value

      // Status & Metrics
      status: 'hold',               // hold|soldPart|gotMore|sellAll
      roi: 400,                     // ROI %
      pnl: 400,                     // P&L USD
      unrealizedPnl: 400,
      realizedPnl: 0,
      profitability: 'highly_profitable',

      // Wallet Info
      walletType: 'regular',
      buyCount: 1,
      sellCount: 0,
      lastActivity: '2024-11-06...'
    },
    // ... more buyers
  ],
  stats: {
    hold: 5,                        // Count still holding
    soldPart: 3,                    // Count partially sold
    gotMore: 2,                     // Count accumulated more
    sellAll: 1,                     // Count fully exited
    totalBought: 11,                // Total early buyers
    totalBoughtValue: 50000,        // Total USD invested
    totalSold: 4,                   // Count who sold any
    totalSoldValue: 20000,          // Total USD sold
    totalHeld: 7,                   // Count still holding any
    totalHeldValue: 35000           // Total USD still held
  },
  analyzed_at: '2024-11-06T...'
}
```

#### Usage Example

```javascript
const scanner = require("@app/token-scanner");

const earlyBuyersData = await scanner.getEarlyBuyers("YourTokenAddress");

console.log("Early Buyer Statistics:");
console.log(`${earlyBuyersData.stats.hold} still holding`);
console.log(`${earlyBuyersData.stats.sellAll} sold everything`);
console.log(`${earlyBuyersData.stats.gotMore} accumulated more`);

// Find diamond hands (still holding 100%)
const diamondHands = earlyBuyersData.buyers.filter(
  (b) => b.status === "hold" && b.roi > 100
);
console.log(`${diamondHands.length} profitable diamond hands`);

// Calculate average early buyer ROI
const avgRoi =
  earlyBuyersData.buyers.reduce((sum, b) => sum + b.roi, 0) /
  earlyBuyersData.buyers.length;
console.log(`Average early buyer ROI: ${avgRoi.toFixed(2)}%`);
```

---

## Dev History

**Module:** `dev-history.module.js`  
**Purpose:** Retrieves the token creation history of a developer/deployer

### What It Does

Analyzes a developer's track record by fetching all tokens they've previously launched:

- Success indicators (migrations, market cap)
- Failure indicators (rugs, abandonment)
- Age and timing analysis
- Overall developer statistics

### Function: `getDevHistory(devAddress, currentTokenAddress?, limit?)`

#### Parameters

- `devAddress` (string, required): The developer's wallet address
- `currentTokenAddress` (string, optional): Exclude this token from results
- `limit` (number, optional): Number of tokens to retrieve (default: from config, default 20)

#### Returns

```javascript
[
  {
    id: "token_address",
    name: "Token Name",
    symbol: "SYMBOL",
    image: "image_url",

    // Age Info
    age: "3 months", // Human-readable age
    ageInMs: 7776000000, // Age in milliseconds

    // Market Data
    migrated: true, // Graduated/migrated status
    marketCapUsd: 872000,
    liquidityUsd: 108000,
    volume24hUsd: 45000,
    currentPrice: 0.001,
    priceChange24h: -5.2,
    holders: 1500,
    supply: 1000000000,

    // Creation Info
    creation: {
      timestamp: "2024-08-01T...",
      signature: "tx_signature",
      creator: "creator_address",
    },

    // Analysis Flags
    isRugged: false, // Suspected rug pull
    isAbandoned: false, // Likely abandoned project
  },
  // ... more tokens
];
```

#### Usage Example

```javascript
const scanner = require("@app/token-scanner");

const devAddress = "DeveloperWalletAddress";
const history = await scanner.getDevHistory(devAddress);

console.log(`Developer has launched ${history.length} tokens`);

// Count successes (migrated tokens)
const migrated = history.filter((t) => t.migrated).length;
console.log(`${migrated} successful migrations`);

// Find suspicious tokens
const rugged = history.filter((t) => t.isRugged);
const abandoned = history.filter((t) => t.isAbandoned);
console.log(`${rugged.length} suspected rugs, ${abandoned.length} abandoned`);

// Get developer statistics
const stats = scanner.getDevStats(history);
console.log("Developer Stats:", stats);
```

### Function: `getDevStats(tokens)`

Calculates aggregate statistics for a developer's token history.

#### Returns

```javascript
{
  totalTokens: 15,
  migratedCount: 3,               // Successful migrations
  ruggedCount: 2,                 // Suspected rugs
  abandonedCount: 5,              // Abandoned projects
  successRate: 20.0,              // % migrated
  averageMarketCap: 125000,       // Average market cap
  totalVolume: 850000             // Total 24h volume across all tokens
}
```

---

## Fresh Wallets

**Module:** `fresh-wallets.module.js`  
**Purpose:** Identifies newly created wallets holding the token

### What It Does

Detects fresh/new wallets that may indicate:

- New market participants
- Potential sybil activity
- CEX withdrawals
- Suspicious coordinated activity

### Function: `getFreshWallets(tokenAddress, maxAgeDays?)`

#### Parameters

- `tokenAddress` (string, required): The Solana token address
- `maxAgeDays` (number, optional): Maximum age in days (default: 7)

#### Returns

```javascript
[
  {
    wallet: "wallet_address",
    funded: 3.65, // SOL amount funded
    fundedUsd: 500, // USD value when funded
    from: "Coinbase", // Funding source (CEX or wallet)
    fromAddress: "source_address",
    date: "2024-07-10T01:38:00Z",
    ageInDays: 2,
    tokenPosition: {
      held: 1000000,
      value: 500,
      invested: 300,
      pnl: 200,
    },
    transactionCount: 15,
    suspiciousScore: 3.5, // 0-10 scale, higher = more suspicious
  },
  // ... more fresh wallets
];
```

#### Usage Example

```javascript
const scanner = require("@app/token-scanner");

const freshWallets = await scanner.getFreshWallets(tokenAddress, 7);

console.log(`Found ${freshWallets.length} fresh wallets`);

// Find high-suspicion wallets
const suspicious = freshWallets.filter((w) => w.suspiciousScore >= 7);
console.log(`${suspicious.length} high-suspicion wallets`);

// Get statistics
const stats = scanner.getFreshWalletStats(freshWallets);
console.log("Fresh wallet stats:", stats);
```

---

## Whale Wallets

**Module:** `whale-wallets.module.js`  
**Purpose:** Identifies large portfolio holders (whales)

### What It Does

Detects wallets with significant holdings across multiple tokens:

- Portfolio value estimation
- Tier classification (mega/large/medium)
- Position tracking in specific tokens

### Function: `getWhaleWallets(tokenAddress, minPortfolioValue?)`

#### Parameters

- `tokenAddress` (string, required): The Solana token address
- `minPortfolioValue` (number, optional): Minimum USD value (default: 50000)

#### Returns

```javascript
[
  {
    address: "wallet_address",
    supply: 4.17, // % of token supply
    supplyAmount: 41700000,
    avgEntry: 0.0001, // USD
    value: 5200, // USD in this token
    invested: 4000,
    pnl: 1200,
    roi: 30,
    whaleInfo: {
      totalPortfolioValue: 5000000, // USD across all tokens
      tokenCount: 50,
      avgPositionSize: 100000,
      tier: "mega", // 'mega' | 'large' | 'medium'
      lastUpdated: "2024-11-06T...",
    },
    buyCount: 3,
    sellCount: 1,
    firstBuyTime: "2024-10-01T...",
    lastActivity: "2024-11-05T...",
  },
  // ... more whales
];
```

#### Usage Example

```javascript
const scanner = require("@app/token-scanner");

const whales = await scanner.getWhaleWallets(tokenAddress);

// Group by tier
const megaWhales = whales.filter((w) => w.whaleInfo.tier === "mega");
console.log(`${megaWhales.length} mega whales ($1M+) detected`);

// Get statistics
const stats = scanner.getWhaleStats(whales);
console.log(`Total whale holdings: ${stats.totalSupply}% of supply`);
```

---

## Similar Tokens

**Module:** `similar-tokens.module.js`  
**Purpose:** Finds tokens similar to the current token

### What It Does

Identifies related tokens based on:

- Same creator/developer
- Similar market metrics
- Name patterns
- Similarity scoring

### Function: `getSimilarTokens(tokenAddress, tokenData, limit?)`

#### Parameters

- `tokenAddress` (string, required): The reference token address
- `tokenData` (Object, required): Token metadata (must include creator/devAddress)
- `limit` (number, optional): Maximum results (default: 20)

#### Returns

```javascript
[
  {
    id: "token_address",
    name: "Token Name",
    symbol: "SYMBOL",
    image: "image_url",
    age: "3M",
    ageInMs: 7776000000,
    migrated: true,
    marketCapUsd: 872000,
    liquidityUsd: 108000,
    volume24hUsd: 45000,
    similarity: {
      score: 85, // 0-100
      reasons: ["Same creator", "Similar market cap"],
    },
    priceChange24h: 15.5,
    holders: 1500,
    currentPrice: 0.001,
  },
  // ... more similar tokens
];
```

#### Usage Example

```javascript
const scanner = require("@app/token-scanner");

const tokenData = {
  creation: { creator: "DevAddress..." },
  marketCapUsd: 500000,
};

const similar = await scanner.getSimilarTokens(tokenAddress, tokenData, 10);

console.log(`Found ${similar.length} similar tokens`);

// Filter high similarity
const highSimilarity = similar.filter((t) => t.similarity.score >= 70);
console.log(`${highSimilarity.length} highly similar tokens`);
```

---

## KOL Wallets

**Module:** `kol-wallets.module.js`  
**Purpose:** Tracks Key Opinion Leader (influential trader) positions

### What It Does

Monitors positions of known influential traders:

- Reputation and verification tracking
- Win rate and performance metrics
- Social media integration (Twitter)

**Note:** Requires custom KOL list for production use.

### Function: `getKOLWallets(tokenAddress, customKOLs?)`

#### Parameters

- `tokenAddress` (string, required): The Solana token address
- `customKOLs` (Array, optional): Custom KOL list (uses hardcoded fallback if not provided)

#### Custom KOL Format

```javascript
const kol = scanner.kolWallets.createKOL({
  address: "wallet_address",
  name: "KOL Name",
  twitter: "@handle",
  winRate: 75, // percentage
  totalTrades: 500,
  reputationScore: 85, // 0-100
  avgProfit: 5000,
  totalProfit: 250000,
  followers: 50000,
  verified: true,
});
```

#### Returns

```javascript
[
  {
    wallet: "wallet_address",
    supply: 2.84,
    supplyAmount: 28400000,
    value: 7500,
    avgEntry: 0.0001,
    invested: 5000,
    pnl: 2500,
    roi: 50,
    kolInfo: {
      name: "KOL Name",
      twitter: "@kolhandle",
      winRate: 75,
      totalTrades: 500,
      reputation: "high", // 'high' | 'medium' | 'low'
      avgProfit: 5000,
      totalProfit: 250000,
      followers: 50000,
      verified: true,
    },
    buyCount: 3,
    sellCount: 1,
    firstBuyTime: "2024-10-15T...",
    lastActivity: "2024-11-05T...",
  },
  // ... more KOLs
];
```

#### Usage Example

```javascript
const scanner = require("@app/token-scanner");

// Use custom KOL list
const myKOLs = [
  scanner.kolWallets.createKOL({
    address: "8BnEgHoW...",
    name: "Top Trader",
    twitter: "@trader",
    winRate: 75,
    totalTrades: 500,
    reputationScore: 85,
  }),
  // ... more KOLs
];

const kols = await scanner.getKOLWallets(tokenAddress, myKOLs);

console.log(`${kols.length} KOLs hold this token`);

// Filter high-reputation KOLs
const topKOLs = kols.filter((k) => k.kolInfo.reputation === "high");
console.log(`${topKOLs.length} high-reputation KOLs`);

// Get statistics
const stats = scanner.getKOLWalletStats(kols);
console.log(`KOLs control ${stats.totalSupply}% of supply`);
```

---

## Tracked Wallets

**Module:** `tracked-wallets.module.js`  
**Purpose:** Monitors custom wallet watchlists

### What It Does

Checks positions for user-defined wallet lists:

- Portfolio tracking for specific addresses
- User-defined labels
- Aggregated statistics

### Function: `getTrackedWallets(tokenAddress, trackedWallets)`

#### Parameters

- `tokenAddress` (string, required): The Solana token address
- `trackedWallets` (Array, required): Array of wallet objects

#### Wallet Format

```javascript
const wallet = scanner.trackedWallets.createTrackedWallet({
  address: "wallet_address",
  label: "My Main Wallet",
  tracked_at: new Date(),
});
```

#### Returns

```javascript
[
  {
    wallet: "wallet_address",
    supply: 2.84,
    supplyAmount: 28400000,
    value: 7500,
    avgEntry: 0.0001,
    invested: 5000,
    pnl: 2500,
    roi: 50,
    label: "My Wallet",
    tracked_at: "2024-01-01T00:00:00Z",
    buyCount: 3,
    sellCount: 1,
    firstBuyTime: "2024-10-15T...",
    lastActivity: "2024-11-05T...",
  },
  // ... more tracked wallets
];
```

#### Usage Example

```javascript
const scanner = require("@app/token-scanner");

// Define wallets to track
const myWallets = [
  { address: "wallet1...", label: "Main Wallet" },
  { address: "wallet2...", label: "Trading Wallet" },
  { address: "wallet3...", label: "HODLing Wallet" },
];

const tracked = await scanner.getTrackedWallets(tokenAddress, myWallets);

console.log(`${tracked.length} of your wallets hold this token`);

// Calculate total position
const totalValue = tracked.reduce((sum, w) => sum + w.value, 0);
console.log(`Total position value: $${totalValue.toFixed(2)}`);

// Get statistics
const stats = scanner.getTrackedWalletStats(tracked);
console.log(
  `${stats.profitableCount}/${stats.totalWallets} wallets profitable`
);
```

#### Helper Functions

```javascript
// Check single wallet
const position = await scanner.trackedWallets.checkWalletPosition(
  tokenAddress,
  "wallet_address"
);

// Check multiple addresses (simplified)
const addresses = ["addr1...", "addr2...", "addr3..."];
const positions = await scanner.trackedWallets.getMultipleWalletPositions(
  tokenAddress,
  addresses
);
```

---

## Configuration

All modules respect configuration from `.env` or `src/config/index.js`:

```bash
# Module Limits
TOP_HOLDERS_LIMIT=20
EARLY_BUYERS_LIMIT=20
DEV_HISTORY_LIMIT=20

# Bundle Detection
BUNDLE_MIN_WALLETS=3
BUNDLE_TIMING_THRESHOLD_MS=5000
BUNDLE_AMOUNT_SIMILARITY_THRESHOLD=0.15
BUNDLE_CONFIDENCE_THRESHOLD=0.7

# Wallet Classification
WHALE_THRESHOLD_USD=50000
FRESH_WALLET_AGE_DAYS=30
HIGH_FREQUENCY_TRADING_THRESHOLD=10
```

## Error Handling

All modules follow graceful error handling:

- Return empty/default values instead of throwing
- Log errors with module prefix (e.g., `[bundle-checker]`)
- Continue execution even if one module fails

```javascript
// Module returns empty data on error, never throws
const bundles = await scanner.detectBundles("invalid_address");
// Returns: { totalBundlesFound: 0, bundles: [], ... }
```

## Next Steps

- See [UTILITIES.md](./UTILITIES.md) for utility function documentation
- See [EXAMPLES.md](./EXAMPLES.md) for complete usage examples
- See [README.md](../README.md) for setup instructions
