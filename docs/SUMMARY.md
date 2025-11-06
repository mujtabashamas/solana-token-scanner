# Token Scanner Package Summary

## Overview

This is a standalone, production-ready token scanner package extracted from the APP platform. It provides comprehensive Solana token analysis capabilities through modular, configurable components.

## Package Structure

### Core Components

1. **Configuration (`src/config/`)**

   - Centralized config management
   - Environment variable handling
   - RPC connection setup with optional authentication
   - Validation and default values

2. **Scanner Modules (`src/modules/`)** - 9 Total

   - `bundle-checker.module.js` - Detects coordinated wallet bundles
   - `top-holders.module.js` - Analyzes top token holders
   - `early-buyers.module.js` - Tracks first buyers and their behavior
   - `dev-history.module.js` - Examines developer's previous tokens
   - `fresh-wallets.module.js` - Identifies newly created wallets
   - `whale-wallets.module.js` - Detects large portfolio holders
   - `similar-tokens.module.js` - Finds related tokens
   - `kol-wallets.module.js` - Tracks influential trader positions
   - `tracked-wallets.module.js` - Monitors custom wallet watchlists

3. **Utilities (`src/utils/`)**

   - `bundle-analyzer.js` - Advanced bundle detection algorithms
   - `wallet-analyzer.js` - Wallet classification, risk scoring, profitability
   - `transaction-analyzer.js` - Transaction pattern detection
   - `index.js` - Unified utility exports

4. **Main Entry (`src/index.js`)**
   - Module exports and orchestration
   - Comprehensive `scanToken()` function
   - Configuration validation

## Key Features

### Bundle Detection

- **Multi-factor Analysis**: Timing, amount similarity, funding sources
- **Confidence Scoring**: 0-1 scale for bundle likelihood
- **Risk Assessment**: 0-10 scale for manipulation risk
- **Pattern Detection**: Identifies coordinated buying, same funding, similar amounts

### Holder Analysis

- **Position Metrics**: Holdings, ROI, P&L calculations
- **Wallet Classification**: Whale, fresh, bot, diamond hands, paper hands
- **Risk Scoring**: Multi-factor risk assessment (0-10)
- **Trading Behavior**: Pattern and frequency analysis

### Early Buyer Tracking

- **Status Categorization**: Hold, Sold Part, Got More, Sell All
- **First Buy Data**: Amount, price, timestamp, transaction hash
- **Profitability Metrics**: ROI, P&L, realized/unrealized gains
- **Aggregate Statistics**: Counts and values for each category

### Developer History

- **Track Record**: All previous token launches
- **Success Indicators**: Migrations, market cap, holders
- **Failure Detection**: Rugs, abandonment
- **Statistics**: Success rate, average market cap, total volume

### Fresh Wallet Detection

- **Age Identification**: Newly created wallets (< 7 days by default)
- **Funding Analysis**: CEX detection, funding sources
- **Suspicious Scoring**: 0-10 scale for sybil/manipulation risk
- **Activity Metrics**: Transaction count, investment patterns

### Whale Identification

- **Portfolio Analysis**: Total holdings across multiple tokens
- **Tier Classification**: Mega ($1M+), Large ($500K+), Medium ($50K+)
- **Position Tracking**: Specific token holdings and performance
- **Value Estimation**: USD portfolio calculations

### Similar Token Finding

- **Creator Matching**: Tokens by same developer
- **Market Similarity**: Similar market cap, volume, liquidity
- **Similarity Scoring**: 0-100 scale with detailed reasons
- **Pattern Detection**: Name patterns, timing correlation

### KOL Wallet Tracking

- **Reputation System**: High, medium, low reputation tiers
- **Performance Metrics**: Win rate, total trades, profitability
- **Social Integration**: Twitter handles, follower counts
- **Verification Status**: Verified/unverified KOLs

### Tracked Wallet Monitoring

- **Custom Watchlists**: User-defined wallet lists
- **Position Tracking**: Holdings across tracked addresses
- **Label System**: User-friendly wallet naming
- **Aggregate Stats**: Total positions, profitability metrics

### Utility Functions

**Wallet Analysis:**

- Risk score calculation (0-10)
- Wallet type classification
- Similarity comparison between wallets
- Whale detection with tier classification
- Trading behavior analysis
- Profitability metrics

**Transaction Analysis:**

- Pattern detection (rapid trading, wash trading, coordinated activity)
- Suspicious activity flagging
- Transaction clustering
- Statistical aggregation

**Bundle Analysis:**

- Coordinated behavior detection
- Confidence scoring
- Risk assessment

## Configuration

All modules are highly configurable through environment variables:

```bash
# API Keys (Required)
SOL_TRACKER_API_KEY=required
SOLANA_RPC_URL=optional
RPCFAST_X_TOKEN=optional

# Module Limits
TOP_HOLDERS_LIMIT=20
EARLY_BUYERS_LIMIT=20
DEV_HISTORY_LIMIT=20

# Bundle Detection Thresholds
BUNDLE_MIN_WALLETS=3
BUNDLE_TIMING_THRESHOLD_MS=5000
BUNDLE_AMOUNT_SIMILARITY_THRESHOLD=0.15
BUNDLE_CONFIDENCE_THRESHOLD=0.7

# Wallet Classification
WHALE_THRESHOLD_USD=50000
FRESH_WALLET_AGE_DAYS=30
HIGH_FREQUENCY_TRADING_THRESHOLD=10
```

## Data Sources

- **Primary**: Solana Tracker Data API (@solana-tracker/data-api)
- **Optional**: Solana RPC (for on-chain queries)
- **Optional**: RPCFast (for enhanced RPC performance)

## Error Handling

- **Graceful Degradation**: Modules return empty/default values on errors
- **No Throwing**: Errors are logged but don't crash the application
- **Independent Modules**: One module failure doesn't affect others
- **Detailed Logging**: Module-prefixed logs for easy debugging

## Usage Patterns

### Basic Usage

```javascript
const scanner = require('@app/token-scanner');

// Core analysis
const bundles = await scanner.detectBundles(tokenAddress);
const holders = await scanner.getTopHolders(tokenAddress, 20);
const buyers = await scanner.getEarlyBuyers(tokenAddress);
const history = await scanner.getDevHistory(devAddress);

// Wallet detection
const freshWallets = await scanner.getFreshWallets(tokenAddress);
const whales = await scanner.getWhaleWallets(tokenAddress);

// Custom tracking
const kolList = [{ address: '...', name: '...', winRate: 75, ...}];
const kols = await scanner.getKOLWallets(tokenAddress, kolList);

const myWallets = [{ address: '...', label: 'Main Wallet' }];
const tracked = await scanner.getTrackedWallets(tokenAddress, myWallets);

// Similar tokens
const similar = await scanner.getSimilarTokens(tokenAddress, tokenData);
```

### Comprehensive Scan

```javascript
const results = await scanner.scanToken(tokenAddress, {
  topHoldersLimit: 20,
  earlyBuyersLimit: 20,
  devAddress: "DevWalletAddress",
  devHistoryLimit: 10,
});
```

### Utility Usage

```javascript
const { utils } = scanner;
const riskScore = utils.calculateWalletRiskScore(walletData);
const type = utils.classifyWallet(walletData);
```

## Development Guidelines

### Module Development

1. Use JSDoc comments with expected output format
2. Handle errors gracefully (return empty, don't throw)
3. Log progress with `[module-name]` prefix
4. Return consistent data structures
5. Use utilities for common operations
6. Respect configuration from config

### Utility Development

1. Pure functions when possible
2. Comprehensive parameter documentation
3. Return consistent data types
4. Include usage examples in docs
5. Test edge cases

## Documentation

- **README.md**: Setup, quick start, API overview
- **MODULES.md**: Detailed module documentation with examples
- **UTILITIES.md**: Complete utility function reference
- **SUMMARY.md**: This file - package overview

## Examples

- **test-scanner.js**: Basic module testing
- **advanced-usage.js**: Advanced analysis patterns

## Dependencies

### Production

- `@solana-tracker/data-api`: Token data retrieval
- `@solana/web3.js`: Blockchain interaction

### Development

- `dotenv`: Environment configuration

## Integration Notes

### Standalone Usage

The package is completely standalone and can be used in any Node.js project:

```bash
npm install
# Configure .env
node your-script.js
```

### Integration with Existing Systems

To integrate into an existing codebase:

1. Copy the package or install as dependency
2. Configure environment variables
3. Import and use: `const scanner = require('@app/token-scanner')`

### API Service Integration

Can be wrapped in an API service:

```javascript
app.get("/scan/:token", async (req, res) => {
  const results = await scanner.scanToken(req.params.token);
  res.json(results);
});
```

## Performance Considerations

- **Parallel Execution**: `scanToken()` runs all modules in parallel
- **Caching**: Consider implementing caching for frequently accessed tokens
- **Rate Limiting**: Respect API rate limits (handle in calling code)
- **Timeout Handling**: Large scans may take time (consider async patterns)

## Security Considerations

- **API Keys**: Keep `SOL_TRACKER_API_KEY` secure, never commit to git
- **Input Validation**: Validate token addresses before scanning
- **Rate Limiting**: Implement rate limiting in production use
- **Error Exposure**: Don't expose detailed errors to end users

## Package Statistics

- **Total Modules**: 9 complete scanner modules
- **Total Utilities**: 20+ helper functions
- **Documentation**: 1,200+ lines across 3 comprehensive guides
- **Examples**: 2 working examples (basic + advanced)
- **Total Code**: ~4,500 lines (modules + utilities + config)

## Module Categories

### Core Analysis (4 modules)

1. Bundle Checker
2. Top Holders
3. Early Buyers
4. Dev History

### Wallet Detection (3 modules)

5. Fresh Wallets
6. Whale Wallets
7. KOL Wallets

### Portfolio Tracking (1 module)

8. Tracked Wallets

### Token Analysis (1 module)

9. Similar Tokens

## Testing

Run the test scanner:

```bash
# Edit TOKEN_ADDRESS in examples/test-scanner.js
npm test
```

Or use the advanced examples:

```bash
# Edit TOKEN_ADDRESS in examples/advanced-usage.js
node examples/advanced-usage.js
```

## Deployment

For production deployment:

1. Set all required environment variables
2. Install production dependencies only: `npm install --production`
3. Consider implementing caching layer
4. Set up monitoring and logging
5. Implement rate limiting
6. Use process manager (PM2, etc.)

## Support & Maintenance

- Configuration is centralized in `src/config/`
- All thresholds are configurable via `.env`
- Modules are independent and can be updated separately
- Comprehensive documentation for onboarding new developers

## Key Takeaways for Developers

1. **Start with README.md** - Setup and quick start
2. **Read MODULES.md** - Understand what each module does
3. **Check UTILITIES.md** - Learn available helper functions
4. **Run examples/** - See it in action
5. **Customize .env** - Tune for your use case
6. **Check logs** - Module-prefixed for easy debugging

---

**Package Status**: ✅ Production Ready

This package is fully functional, documented, and ready for handoff to other developers or for standalone use in production environments.
