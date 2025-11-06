# @app/token-scanner

> Modular token scanner for Solana blockchain analysis

A comprehensive, standalone package for analyzing Solana tokens. Detects wallet bundles, analyzes holders, tracks early buyers, examines developer history, and provides advanced wallet/transaction analysis utilities.

## Features

- **🔍 Bundle Detection** - Identify coordinated wallet groups with advanced pattern matching
- **👥 Holder Analysis** - Analyze top holders with profitability, risk, and behavior metrics
- **🎯 Early Buyer Tracking** - Track and categorize first buyers and their trading behavior
- **📜 Developer History** - Examine developer's track record and previous token launches
- **🛠️ Utility Functions** - Rich set of wallet and transaction analysis utilities
- **⚙️ Configurable** - Highly customizable thresholds and parameters
- **🚀 Fast & Reliable** - Built on Solana Tracker Data API with graceful error handling

## Installation

```bash
npm install
# or
yarn install
```

## Quick Start

### 1. Setup Environment

Copy `.env.example` to `.env` and add your API keys:

```bash
cp .env.example .env
```

Edit `.env`:
```bash
# Required
SOL_TRACKER_API_KEY=your_solana_tracker_api_key_here

# Optional
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
RPCFAST_X_TOKEN=your_rpcfast_token_here
```

Get your Solana Tracker API key from: https://data.solana-tracker.io

### 2. Basic Usage

```javascript
const scanner = require('@app/token-scanner');

const tokenAddress = 'YourTokenAddressHere';

// Detect wallet bundles
const bundles = await scanner.detectBundles(tokenAddress);
console.log(`Found ${bundles.totalBundlesFound} bundles`);

// Get top holders
const holders = await scanner.getTopHolders(tokenAddress, 20);
console.log(`Top holder: ${holders[0].wallet}`);

// Analyze early buyers
const earlyBuyers = await scanner.getEarlyBuyers(tokenAddress);
console.log(`${earlyBuyers.stats.hold} early buyers still holding`);

// Get developer history
const devHistory = await scanner.getDevHistory('DevWalletAddress');
console.log(`Developer launched ${devHistory.length} tokens`);
```

### 3. Comprehensive Scan

```javascript
const results = await scanner.scanToken(tokenAddress, {
  topHoldersLimit: 20,
  earlyBuyersLimit: 20,
  devAddress: 'DevWalletAddress',  // Optional
  devHistoryLimit: 10
});

console.log('Scan results:', results);
```

## Modules

### Bundle Checker
Detects coordinated wallet bundles using multi-factor analysis:
- Timing correlation
- Amount similarity
- Funding source matching

```javascript
const bundleData = await scanner.detectBundles(tokenAddress);

console.log(`${bundleData.totalBundlesFound} bundles detected`);
console.log(`${bundleData.bundledTotal}% of supply bundled`);
console.log(`${bundleData.highConfidenceBundles} high-confidence bundles`);
```

### Top Holders
Analyzes top token holders with enhanced metrics:
- Holdings and position data
- Profitability (ROI, P&L)
- Wallet classification (whale, fresh, bot, etc.)
- Risk scoring
- Trading behavior

```javascript
const holders = await scanner.getTopHolders(tokenAddress, 10);

holders.forEach(holder => {
  console.log(`${holder.wallet}: ${holder.holdingPercent}% supply`);
  console.log(`  Type: ${holder.walletType}, Risk: ${holder.riskScore}/10`);
  console.log(`  ROI: ${holder.roi}%, P&L: $${holder.pnl}`);
});
```

### Early Buyers
Tracks first buyers and categorizes their behavior:
- **Hold**: Still holding initial purchase
- **Sold Part**: Partially sold position
- **Got More**: Accumulated additional tokens
- **Sell All**: Fully exited

```javascript
const earlyBuyersData = await scanner.getEarlyBuyers(tokenAddress);

console.log('Early Buyer Stats:');
console.log(`  Hold: ${earlyBuyersData.stats.hold}`);
console.log(`  Sold Part: ${earlyBuyersData.stats.soldPart}`);
console.log(`  Got More: ${earlyBuyersData.stats.gotMore}`);
console.log(`  Sell All: ${earlyBuyersData.stats.sellAll}`);
```

### Developer History
Examines developer's previous token launches:
- Success indicators (migrations, market cap)
- Failure indicators (rugs, abandonment)
- Track record statistics

```javascript
const history = await scanner.getDevHistory('DevWalletAddress');
const stats = scanner.getDevStats(history);

console.log(`${stats.totalTokens} tokens launched`);
console.log(`${stats.migratedCount} successful (${stats.successRate}%)`);
console.log(`${stats.ruggedCount} rugs, ${stats.abandonedCount} abandoned`);
```

## Utilities

The scanner includes powerful utility functions for advanced analysis:

### Wallet Analysis
```javascript
const { utils } = scanner;

// Calculate risk score
const riskScore = utils.calculateWalletRiskScore(walletData);

// Classify wallet type
const type = utils.classifyWallet(walletData); // whale, fresh, bot, etc.

// Detect whale wallets
const whaleInfo = utils.detectWhaleWallet(walletData);

// Analyze trading behavior
const behavior = utils.analyzeTradingBehavior(walletData);

// Calculate profitability
const metrics = utils.calculateProfitability(walletData);
```

### Transaction Analysis
```javascript
// Analyze patterns
const patterns = utils.analyzeTransactionPatterns(transactions);

// Detect suspicious activity
const rapid = utils.detectRapidTrading(transactions);
const wash = utils.detectWashTrading(transactions);
const coordinated = utils.detectCoordinatedActivity(transactions);

// Find clusters
const clusters = utils.findTransactionClusters(transactions);
```

### Bundle Analysis
```javascript
// Analyze bundle patterns
const bundleAnalysis = utils.analyzeBundlePatterns(wallets, transactions);
```

## Configuration

Customize scanner behavior via environment variables:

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

## Examples

### Run Test Scanner
```bash
npm test
# or
node examples/test-scanner.js
```

### Run Advanced Examples
```bash
node examples/advanced-usage.js
```

See `examples/` directory for more usage examples.

## Documentation

Comprehensive documentation available in the `docs/` directory:

- **[MODULES.md](./docs/MODULES.md)** - Detailed module documentation with API references
- **[UTILITIES.md](./docs/UTILITIES.md)** - Complete utility function reference
- **[EXAMPLES.md](./docs/EXAMPLES.md)** - Usage examples and patterns (if available)

## API Reference

### Main Functions

#### `detectBundles(tokenAddress)`
Detects coordinated wallet bundles.

**Returns:** Bundle analysis object with detected bundles and statistics

#### `getTopHolders(tokenAddress, limit?)`
Retrieves top token holders with enhanced metrics.

**Returns:** Array of holder objects with position and analysis data

#### `getEarlyBuyers(tokenAddress, limit?)`
Analyzes first buyers and their behavior.

**Returns:** Object with buyers array and aggregate statistics

#### `getDevHistory(devAddress, currentTokenAddress?, limit?)`
Retrieves developer's token launch history.

**Returns:** Array of previous token objects

#### `scanToken(tokenAddress, options?)`
Runs all scanner modules in parallel.

**Returns:** Comprehensive scan results object

### Utility Functions

See [UTILITIES.md](./docs/UTILITIES.md) for complete utility function reference.

## Error Handling

All modules use graceful error handling:
- Return empty/default values instead of throwing errors
- Log errors with module-specific prefixes
- Continue execution even if individual modules fail

```javascript
// Module returns safe defaults on error
const bundles = await scanner.detectBundles('invalid_address');
// Returns: { totalBundlesFound: 0, bundles: [], ... }
```

## Requirements

- Node.js 16.x or higher
- Solana Tracker Data API key (get from https://data.solana-tracker.io)
- Optional: RPCFast token for enhanced RPC access

## Dependencies

- `@solana-tracker/data-api` - Solana token data
- `@solana/web3.js` - Solana blockchain interaction
- `dotenv` - Environment configuration (dev)

## Project Structure

```
app-token-scanner/
├── src/
│   ├── config/              # Configuration management
│   │   ├── index.js         # Main config
│   │   └── rpc-connection.js # RPC setup
│   ├── modules/             # Scanner modules
│   │   ├── bundle-checker.module.js
│   │   ├── top-holders.module.js
│   │   ├── early-buyers.module.js
│   │   └── dev-history.module.js
│   ├── utils/               # Utility functions
│   │   ├── bundle-analyzer.js
│   │   ├── wallet-analyzer.js
│   │   ├── transaction-analyzer.js
│   │   └── index.js
│   └── index.js             # Main entry point
├── docs/                    # Documentation
│   ├── MODULES.md
│   └── UTILITIES.md
├── examples/                # Usage examples
│   ├── test-scanner.js
│   └── advanced-usage.js
├── .env.example             # Environment template
├── package.json
└── README.md
```

## Development

### Adding New Modules

1. Create module file in `src/modules/`
2. Follow existing module patterns
3. Export main functions
4. Update `src/index.js` to include new module
5. Document in `docs/MODULES.md`

### Adding New Utilities

1. Add utility functions to appropriate analyzer file in `src/utils/`
2. Export from `src/utils/index.js`
3. Document in `docs/UTILITIES.md`

## License

MIT

## Support

For issues, questions, or contributions:
- GitHub Issues: (Add your repository URL)
- Documentation: See `docs/` directory
- Examples: See `examples/` directory

## Credits

Built by APP team for the Solana community.

Powered by:
- [Solana Tracker Data API](https://data.solana-tracker.io)
- [Solana Web3.js](https://solana-labs.github.io/solana-web3.js/)

---

**Note:** This is a standalone package extracted from the APP platform. It can be used independently in any Node.js project for Solana token analysis.


