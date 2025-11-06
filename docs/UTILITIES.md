# Scanner Utilities Documentation

Comprehensive documentation for all utility functions used across scanner modules.

## Table of Contents

1. [Bundle Analyzer](#bundle-analyzer)
2. [Wallet Analyzer](#wallet-analyzer)
3. [Transaction Analyzer](#transaction-analyzer)

---

## Bundle Analyzer

**Module:** `src/utils/bundle-analyzer.js`  
**Purpose:** Advanced algorithms for detecting coordinated wallet bundles

### analyzeBundlePatterns(wallets, transactions)

Analyzes wallet data to detect coordinated bundles using multi-factor analysis.

#### Parameters

- `wallets` (Array): Array of wallet objects with trading data
- `transactions` (Array, optional): Transaction history for enhanced analysis

#### Returns

```javascript
{
  bundles: [/* bundle objects */],
  totalBundles: 3,
  highConfidenceBundles: 2,
  patterns: {
    coordinatedBuying: 2,
    sameFunding: 1,
    similarAmounts: 2,
    simultaneousActivity: 1
  }
}
```

#### Usage

```javascript
const { analyzeBundlePatterns } = require("@app/token-scanner").utils;

const analysis = analyzeBundlePatterns(walletsData, transactionsData);
console.log(`Found ${analysis.totalBundles} potential bundles`);
```

### calculateBundleConfidence(candidate)

Calculates confidence score (0-1) for a bundle candidate.

#### Factors

- Number of patterns detected (timing, amount, funding)
- Number of wallets in bundle
- Pattern strength

---

## Wallet Analyzer

**Module:** `src/utils/wallet-analyzer.js`  
**Purpose:** Common functions for analyzing wallet behavior and patterns

### calculateWalletRiskScore(wallet, options)

Calculates a risk score (0-10) based on wallet characteristics.

#### Risk Factors

- Wallet age (newer = higher risk)
- Transaction count vs investment amount
- Token diversity
- Funding source transparency
- Investment velocity

#### Parameters

- `wallet` (Object): Wallet data
- `options` (Object, optional): Analysis options

#### Returns

- Number (0-10): Risk score

#### Usage

```javascript
const { calculateWalletRiskScore } = require("@app/token-scanner").utils;

const riskScore = calculateWalletRiskScore(walletData);
console.log(`Wallet risk score: ${riskScore}/10`);

if (riskScore > 7) {
  console.log("⚠️ High-risk wallet detected");
}
```

### classifyWallet(wallet)

Classifies wallet type based on behavior patterns.

#### Classifications

- `whale`: High-value holdings (>$50k by default)
- `fresh`: Very new wallet (<7 days)
- `bot`: High frequency, low hold time
- `diamond_hands`: Long hold time, no sells
- `paper_hands`: Sold quickly
- `regular`: Standard trader

#### Returns

- String: Wallet classification

#### Usage

```javascript
const { classifyWallet } = require("@app/token-scanner").utils;

const type = classifyWallet(walletData);
console.log(`Wallet type: ${type}`);

if (type === "whale") {
  console.log("🐋 Whale wallet detected!");
}
```

### calculateWalletSimilarity(wallet1, wallet2)

Calculates similarity score (0-1) between two wallets.

#### Factors

- Investment amount similarity
- Timing correlation
- Funding source matching

#### Returns

- Number (0-1): Similarity score

#### Usage

```javascript
const { calculateWalletSimilarity } = require("@app/token-scanner").utils;

const similarity = calculateWalletSimilarity(wallet1, wallet2);

if (similarity > 0.8) {
  console.log("⚠️ Highly similar wallets - possible coordination");
}
```

### detectWhaleWallet(wallet, threshold)

Detects if a wallet is a whale and categorizes by tier.

#### Tiers

- `mega`: ≥$1,000,000
- `large`: ≥$500,000
- `medium`: ≥$50,000 (or custom threshold)

#### Parameters

- `wallet` (Object): Wallet data
- `threshold` (Number, optional): Custom whale threshold in USD

#### Returns

```javascript
{
  isWhale: true,
  tier: 'mega',
  portfolioValue: 1500000,
  tokenCount: 25,
  avgPositionSize: 60000
}
```

#### Usage

```javascript
const { detectWhaleWallet } = require("@app/token-scanner").utils;

const whaleInfo = detectWhaleWallet(walletData);

if (whaleInfo.isWhale) {
  console.log(`🐋 ${whaleInfo.tier} whale with $${whaleInfo.portfolioValue}`);
}
```

### analyzeTradingBehavior(wallet)

Analyzes trading patterns and frequency.

#### Patterns

- `inactive`: No trades
- `accumulator`: Mostly buying (>80% buys)
- `distributor`: Mostly selling (>80% sells)
- `active_trader`: High trade count
- `balanced`: Mixed trading

#### Frequency

- `none`: 0 trades
- `low`: 1-19 trades
- `medium`: 20-49 trades
- `high`: 50-99 trades
- `very_high`: 100+ trades

#### Returns

```javascript
{
  pattern: 'accumulator',
  buyRatio: 0.85,
  sellRatio: 0.15,
  tradingFrequency: 'high',
  totalTrades: 75
}
```

### calculateProfitability(wallet)

Calculates comprehensive profitability metrics.

#### Returns

```javascript
{
  roi: 150.5,                    // Return on investment %
  pnl: 5025,                     // Total P&L USD
  unrealizedPnl: 3500,           // Unrealized P&L
  realizedPnl: 1525,             // Realized P&L
  profitability: 'highly_profitable' // Category
}
```

#### Profitability Categories

- `highly_profitable`: ROI > 50%
- `profitable`: ROI > 10%
- `neutral`: ROI between -10% and 10%
- `loss`: ROI < -10%
- `heavy_loss`: ROI < -50%

#### Usage

```javascript
const { calculateProfitability } = require("@app/token-scanner").utils;

const metrics = calculateProfitability(walletData);
console.log(`ROI: ${metrics.roi}%`);
console.log(`P&L: $${metrics.pnl}`);
console.log(`Status: ${metrics.profitability}`);
```

---

## Transaction Analyzer

**Module:** `src/utils/transaction-analyzer.js`  
**Purpose:** Functions for analyzing transaction patterns and history

### analyzeTransactionPatterns(transactions)

Comprehensive analysis of transaction patterns for suspicious activity.

#### Detects

- Rapid trading (high-frequency patterns)
- Wash trading (buy-sell-buy-sell cycles)
- Coordinated activity (clustered transactions)

#### Returns

```javascript
{
  totalTransactions: 150,
  patterns: [
    {
      detected: true,
      type: 'rapid_trading',
      ratio: 0.35,
      count: 52,
      suspicious: false
    },
    {
      detected: true,
      type: 'coordinated_activity',
      maxClusterSize: 8,
      clusterCount: 3,
      suspicious: true
    }
  ],
  suspiciousActivity: true,
  riskScore: 6
}
```

#### Usage

```javascript
const { analyzeTransactionPatterns } = require("@app/token-scanner").utils;

const analysis = analyzeTransactionPatterns(transactions);

if (analysis.suspiciousActivity) {
  console.log("⚠️ Suspicious transaction patterns detected");
  console.log(`Risk score: ${analysis.riskScore}/10`);
}
```

### detectRapidTrading(transactions)

Detects rapid trading patterns (high-frequency trading).

#### Returns

```javascript
{
  detected: true,
  type: 'rapid_trading',
  ratio: 0.35,              // % of rapid trades
  count: 52,                // Number of rapid trades
  suspicious: false         // >50% rapid = suspicious
}
```

### detectWashTrading(transactions)

Detects buy-sell-buy-sell patterns with similar amounts.

#### Returns

```javascript
{
  detected: true,
  type: 'wash_trading',
  count: 3,                 // Number of patterns found
  suspicious: true          // >2 patterns = suspicious
}
```

### detectCoordinatedActivity(transactions)

Detects unusual clustering of transactions in time windows.

#### Returns

```javascript
{
  detected: true,
  type: 'coordinated_activity',
  maxClusterSize: 12,       // Largest cluster
  clusterCount: 5,          // Number of clusters
  suspicious: true          // >10 in cluster = suspicious
}
```

### getTransactionStats(transactions)

Calculates aggregate transaction statistics.

#### Returns

```javascript
{
  total: 150,
  buys: 90,
  sells: 60,
  avgAmount: 1250.5,
  totalVolume: 187575,
  buyRatio: 0.6
}
```

### findTransactionClusters(transactions, timeWindow)

Finds clusters of transactions within time windows.

#### Parameters

- `transactions` (Array): Transaction history
- `timeWindow` (Number, optional): Time window in ms (default: from config)

#### Returns

```javascript
[
  {
    transactions: [
      /* tx objects */
    ],
    startTime: Date,
    endTime: Date,
    count: 8,
  },
  // ... more clusters
];
```

#### Usage

```javascript
const { findTransactionClusters } = require("@app/token-scanner").utils;

// Find clusters within 5-second windows
const clusters = findTransactionClusters(transactions, 5000);

console.log(`Found ${clusters.length} transaction clusters`);
clusters.forEach((cluster, i) => {
  if (cluster.count > 5) {
    console.log(
      `Cluster ${i + 1}: ${cluster.count} transactions in ${
        cluster.endTime - cluster.startTime
      }ms`
    );
  }
});
```

---

## Using Utilities in Your Code

### Import All Utilities

```javascript
const { utils } = require("@app/token-scanner");

// Access any utility
const riskScore = utils.calculateWalletRiskScore(wallet);
const patterns = utils.analyzeTransactionPatterns(txs);
```

### Import Specific Utilities

```javascript
const { calculateWalletRiskScore, analyzeTradingBehavior, detectWhaleWallet } =
  require("@app/token-scanner").utils;
```

### Import Utility Modules

```javascript
const { walletAnalyzer, transactionAnalyzer } =
  require("@app/token-scanner").utils;

const risk = walletAnalyzer.calculateWalletRiskScore(wallet);
const patterns = transactionAnalyzer.analyzeTransactionPatterns(txs);
```

---

## Configuration

Utilities respect configuration from `.env`:

```bash
# Wallet Classification
WHALE_THRESHOLD_USD=50000
FRESH_WALLET_AGE_DAYS=30
HIGH_FREQUENCY_TRADING_THRESHOLD=10

# Bundle Detection (used by bundle-analyzer)
BUNDLE_MIN_WALLETS=3
BUNDLE_TIMING_THRESHOLD_MS=5000
BUNDLE_AMOUNT_SIMILARITY_THRESHOLD=0.15
```

---

## Next Steps

- See [MODULES.md](./MODULES.md) for module documentation
- See [EXAMPLES.md](./EXAMPLES.md) for usage examples
- See [README.md](../README.md) for setup instructions
