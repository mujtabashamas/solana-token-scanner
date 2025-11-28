# Token Scanner Modules Reference

This document describes all analysis modules in the app-token-scanner project. Each module provides specific insights about a Solana token.

---

## 1. Bundle Checker Module

**File:** `src/modules/bundle-checker.module.js`

### Purpose
Detects coordinated trading activity including **bundles** (multiple wallets trading in the same block), **insiders** (wallets receiving tokens from the deployer), and **snipers** (wallets buying immediately after pool creation).

### Input

```javascript
getBundleAnalysis(tokenAddress, options?)
```

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tokenAddress` | `string` | ✅ | Solana token mint address |
| `options.bundleMinWallets` | `number` | ❌ | Minimum wallets to form a bundle (default: 2) |
| `options.sniperWindowMs` | `number` | ❌ | Time window after pool creation for snipers (default: 30000ms) |
| `options.insiderMaxDepth` | `number` | ❌ | Max recursion depth for insider detection (default: 3) |
| `options.holders` | `any[]` | ❌ | Pre-fetched holders array (optimization) |
| `options.tradesMaxPages` | `number` | ❌ | Max pages of trades to fetch (default: 50) |
| `options.tokenInfo` | `object` | ❌ | Pre-fetched token info `{ token, pools }` (optimization) |

### Output: `BundleAnalysisResult`

```typescript
{
  bundles: BundleRecord[];           // All detected bundles
  bundleAnalytics: BundleAnalytics;  // Aggregated bundle statistics
  pools: PoolAnalytics[];            // Per-pool analysis (insiders, snipers)
  analyzed_at: Date;
}
```

#### BundleRecord
| Field | Type | Description |
|-------|------|-------------|
| `slot` | `number` | Solana block slot |
| `poolAddresses` | `string[]` | Pool addresses involved |
| `wallets` | `string[]` | Wallet addresses in bundle |
| `transactions` | `string[]` | Transaction signatures |
| `totalAmount` | `number` | Total tokens traded |
| `totalVolume` | `number` | Total USD volume |
| `totalVolumeSol` | `number` | Total SOL volume |
| `program` | `string` | AMM program (raydium, pump, etc.) |
| `supplyPct` | `number` | % of supply bought |
| `soldSupplyPct` | `number` | % of supply sold |
| `holdingPct` | `number` | Current holding % |
| `buyCount` / `sellCount` | `number` | Trade counts |

#### InsiderRecord
| Field | Type | Description |
|-------|------|-------------|
| `wallet` | `string` | Insider wallet address |
| `receivedFrom` | `string` | Who sent tokens |
| `depth` | `number` | Hops from deployer (1 = direct) |
| `amount` | `number` | Tokens received |
| `blockTime` | `number` | Transfer timestamp |
| `holdingPct` | `number` | Current holding % |

#### SniperRecord
| Field | Type | Description |
|-------|------|-------------|
| `wallet` | `string` | Sniper wallet address |
| `buyTime` | `number` | First buy timestamp |
| `delayMs` | `number` | Delay after pool creation |
| `transactions` | `string[]` | Transaction signatures |
| `amount` | `number` | Tokens bought |
| `supplyPct` | `number` | % of supply bought |
| `holdingPct` | `number` | Current holding % |

### Data Sources
- **SolanaTracker API:** `/trades/{token}`, `/tokens/{token}`, `/tokens/{token}/holders/paginated`
- **Helius RPC:** `getTransactionsForAddress` (for insider detection)

---

## 2. Top Holders Module

**File:** `src/modules/top-holders.module.js`

### Purpose
Fetches and analyzes the top token holders with their trading activity, PnL, and risk scores.

### Input

```javascript
getTopHolders(tokenAddress, limit?)
```

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tokenAddress` | `string` | ✅ | Solana token mint address |
| `limit` | `number` | ❌ | Number of holders to return (default: 100) |

### Output: `TopHoldersResult`

```typescript
{
  holders: HolderRecord[];
  analytics: HoldersAnalytics;
  analyzed_at: Date;
}
```

#### HolderRecord
| Field | Type | Description |
|-------|------|-------------|
| `wallet` | `string` | Wallet address |
| `rank` | `number` | Holder rank by supply |
| `holding` | `number` | Current token balance |
| `holdingPercent` | `number` | % of supply held |
| `held` | `number` | Total tokens ever held |
| `sold` | `number` | Total tokens sold |
| `totalInvested` | `number` | Total USD invested |
| `realized` | `number` | Realized PnL |
| `currentValue` | `number` | Current position value |
| `roi` | `number` | Return on investment % |
| `pnl` | `number` | Total profit/loss |
| `walletType` | `string` | Classification (whale, fresh, etc.) |
| `riskScore` | `number` | 0-10 risk score |
| `tradingPattern` | `string` | accumulator, distributor, etc. |

#### HoldersAnalytics
| Field | Type | Description |
|-------|------|-------------|
| `totalHolders` | `number` | Count of holders |
| `totalHolding` | `number` | Total tokens held |
| `totalInvested` | `number` | Sum of investments |
| `totalRealized` | `number` | Sum of realized PnL |
| `averageHolding` | `number` | Average tokens per holder |

### Data Sources
- **SolanaTracker API:** `/tokens/{token}/holders`, `/pnl/{wallet}/{token}`

---

## 3. Early Buyers Module

**File:** `src/modules/early-buyers.module.js`

### Purpose
Identifies wallets that bought early and tracks their current status (holding, sold, accumulated more).

### Input

```javascript
getEarlyBuyers(tokenAddress, limit?)
```

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tokenAddress` | `string` | ✅ | Solana token mint address |
| `limit` | `number` | ❌ | Number of early buyers to analyze |

### Output: `EarlyBuyersResult`

```typescript
{
  buyers: EarlyBuyerRecord[];
  analytics: EarlyBuyersAnalytics;
  analyzed_at: Date;
}
```

#### EarlyBuyerRecord
| Field | Type | Description |
|-------|------|-------------|
| `wallet` | `string` | Wallet address |
| `firstBuy` | `object` | First purchase details (amount, price, timestamp, txHash) |
| `held` | `number` | Total tokens held |
| `sold` | `number` | Tokens sold |
| `holding` | `number` | Current balance |
| `totalInvested` | `number` | USD invested |
| `soldUsd` | `number` | USD from sales |
| `currentValue` | `number` | Current position value |
| `status` | `string` | `hold` / `soldPart` / `gotMore` / `sellAll` |
| `roi` | `number` | Return on investment |
| `pnl` | `number` | Profit/loss |

#### EarlyBuyersAnalytics
| Field | Type | Description |
|-------|------|-------------|
| `hold` | `number` | Count still holding |
| `soldPart` | `number` | Count sold partially |
| `gotMore` | `number` | Count accumulated more |
| `sellAll` | `number` | Count exited completely |
| `totalBought` / `totalSold` | `number` | Volume metrics |

### Data Sources
- **SolanaTracker API:** `/trades/{token}`, `/pnl/{wallet}/{token}`

---

## 4. Fresh Wallets Module

**File:** `src/modules/fresh-wallets.module.js`

### Purpose
Detects newly created wallets holding the token. Fresh wallets can indicate bot activity or organized buying.

### Input

```javascript
getFreshWallets(tokenAddress, options?)
```

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tokenAddress` | `string` | ✅ | Solana token mint address |
| `options.maxAgeDays` | `number` | ❌ | Maximum wallet age in days |
| `options.beforeTimestamp` | `number` | ❌ | Unix timestamp - wallet must not have activity before this |
| `options.pageLimit` | `number` | ❌ | Holders per page |
| `options.maxPages` | `number` | ❌ | Max pages to fetch |
| `options.concurrency` | `number` | ❌ | Parallel requests |
| `options.holders` | `any[]` | ❌ | Pre-fetched holders (optimization) |
| `options.tokenInfo` | `object` | ❌ | Pre-fetched token info `{ creationTimestamp }` (optimization) |
| `options.holdersFetchMode` | `string` | ❌ | `'paginated'` (default) or `'top100'` |

#### Freshness Threshold Modes (in priority order)
1. **`beforeTimestamp`** - Wallet is fresh if it has no transactions before this Unix timestamp
2. **`maxAgeDays`** - Wallet is fresh if it's younger than X days from now
3. **Default** - Automatically fetches token creation time and uses that as threshold

```javascript
// Mode 1: Wallets created in last 7 days
await getFreshWallets(token, { maxAgeDays: 7 });

// Mode 2: Wallets created after specific timestamp
await getFreshWallets(token, { beforeTimestamp: 1737122459 });

// Mode 3: Wallets created after token launch (auto-detected)
await getFreshWallets(token);
```

### Output: `FreshWalletsResult`

```typescript
{
  wallets: FreshWalletRecord[];
  analytics: FreshWalletsAnalytics;
  analyzed_at: Date;
}
```

#### FreshWalletRecord
| Field | Type | Description |
|-------|------|-------------|
| `wallet` | `string` | Wallet address |
| `funded` | `number` | Initial SOL funding |
| `fundedUsd` | `number` | Funding in USD |
| `from` / `fromAddress` | `string` | Funding source |
| `date` | `string` | Wallet creation date |
| `ageInDays` | `number` | Wallet age |
| `tokenPosition` | `object` | Holding details (held, value, pnl) |
| `transactionCount` | `number` | Total transactions |
| `suspiciousScore` | `number` | 0-10 suspicion score |

#### FreshWalletsAnalytics
| Field | Type | Description |
|-------|------|-------------|
| `totalFreshWallets` | `number` | Count of fresh wallets |
| `totalFunded` | `number` | Total SOL used for funding |
| `totalInvested` | `number` | Total USD invested |
| `averageAge` | `number` | Average wallet age |
| `highSuspicionCount` | `number` | Wallets with high suspicion |

### Data Sources
- **Helius RPC:** `getTransactionsForAddress` (for wallet age detection)
- **SolanaTracker API:** `/tokens/{token}` (for creation time), `/tokens/{token}/holders/paginated`, `/pnl/{wallet}/{token}`

---

## 5. Whale Wallets Module

**File:** `src/modules/whale-wallets.module.js`

### Purpose
Identifies large portfolio holders ("whales") that own the token, based on their total portfolio value.

### Input

```javascript
getWhaleWallets(tokenAddress, minPortfolioValue?, options?)
```

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tokenAddress` | `string` | ✅ | Solana token mint address |
| `minPortfolioValue` | `number` | ❌ | Min portfolio value in USD (default: 100000) |
| `options.pageLimit` | `number` | ❌ | Holders per page |
| `options.maxPages` | `number` | ❌ | Max pages to fetch |

### Output: `WhaleWalletsResult`

```typescript
{
  wallets: WhaleWalletRecord[];
  analytics: WhaleWalletsAnalytics;
  analyzed_at: Date;
}
```

#### WhaleWalletRecord
| Field | Type | Description |
|-------|------|-------------|
| `wallet` | `string` | Wallet address |
| `supply` | `number` | % of token supply held |
| `supplyAmount` | `number` | Raw token units |
| `value` | `number` | Position value in USD |
| `invested` | `number` | Total invested |
| `pnl` | `number` | Profit/loss |
| `roi` | `number` | Return on investment |
| `whaleInfo.portfolioValue` | `number` | Total portfolio value |
| `whaleInfo.tokenCount` | `number` | Tokens in portfolio |
| `whaleInfo.tier` | `string` | `mega` (>$1M) / `large` (>$500K) / `medium` |

#### WhaleWalletsAnalytics
| Field | Type | Description |
|-------|------|-------------|
| `totalWhales` | `number` | Count of whales |
| `megaWhales` / `largeWhales` / `mediumWhales` | `number` | Tier counts |
| `totalSupplyPct` | `number` | % of supply held by whales |
| `totalPortfolioValue` | `number` | Combined portfolio value |
| `averageROI` | `number` | Average whale ROI |

### Data Sources
- **SolanaTracker API:** `/wallet/{wallet}/basic`, `/tokens/{token}/holders/paginated`, `/pnl/{wallet}/{token}`

---

## 6. KOL Wallets Module

**File:** `src/modules/kol-wallets.module.js`

### Purpose
Checks if known Key Opinion Leaders (influencers) hold the token and their position details.

### Input

```javascript
getKOLWallets(tokenAddress, kolList?, options?)
```

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tokenAddress` | `string` | ✅ | Solana token mint address |
| `kolList` | `KOLDescriptor[]` | ❌ | List of KOL addresses to check |
| `options.concurrency` | `number` | ❌ | Parallel requests |

#### KOLDescriptor
```typescript
{
  address: string;
  name?: string;
  twitter?: string;
  winRate?: number;
  reputation?: 'high' | 'medium' | 'low';
  verified?: boolean;
}
```

### Output: `KolWalletsResult`

```typescript
{
  wallets: KolWalletRecord[];
  analytics: KolWalletsAnalytics;
  analyzed_at: Date;
}
```

#### KolWalletRecord
| Field | Type | Description |
|-------|------|-------------|
| `wallet` | `string` | Wallet address |
| `supply` | `number` | % of supply held |
| `value` | `number` | Position value |
| `pnl` | `number` | Profit/loss |
| `roi` | `number` | Return on investment |
| `kolInfo.name` | `string` | KOL name |
| `kolInfo.twitter` | `string` | Twitter handle |
| `kolInfo.winRate` | `number` | Historical win rate |
| `kolInfo.reputation` | `string` | Reputation tier |

### Data Sources
- **SolanaTracker API:** `/pnl/{wallet}/{token}`
- **User-provided:** KOL list

---

## 7. Tracked Wallets Module

**File:** `src/modules/tracked-wallets.module.js`

### Purpose
Monitors specific user-defined wallets and their positions in the token.

### Input

```javascript
getTrackedWallets(tokenAddress, trackedList?, options?)
```

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tokenAddress` | `string` | ✅ | Solana token mint address |
| `trackedList` | `TrackedWalletDescriptor[]` | ❌ | Wallets to track |

#### TrackedWalletDescriptor
```typescript
{
  address: string;
  label?: string;
  tracked_at?: Date;
}
```

### Output: `TrackedWalletsResult`

```typescript
{
  wallets: TrackedWalletRecord[];
  analytics: TrackedWalletsAnalytics;
  analyzed_at: Date;
}
```

#### TrackedWalletRecord
| Field | Type | Description |
|-------|------|-------------|
| `wallet` | `string` | Wallet address |
| `label` | `string` | User-defined label |
| `supply` | `number` | % of supply held |
| `value` | `number` | Position value |
| `invested` | `number` | Total invested |
| `pnl` | `number` | Profit/loss |
| `roi` | `number` | Return on investment |

### Data Sources
- **SolanaTracker API:** `/pnl/{wallet}/{token}`
- **User-provided:** Tracked wallet list

---

## 8. Dev History Module

**File:** `src/modules/dev-history.module.js`

### Purpose
Analyzes the token creator's (developer's) history of previous token launches, including success rate, rugs, and abandons.

### Input

```javascript
getDevHistory(devAddress, currentTokenAddress?, limit?)
```

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `devAddress` | `string` | ✅ | Developer wallet address |
| `currentTokenAddress` | `string` | ❌ | Current token to exclude from results |
| `limit` | `number` | ❌ | Max tokens to return |

### Output: `DevHistoryResult`

```typescript
{
  tokens: DevTokenRecord[];
  analytics: DevHistoryAnalytics;
  analyzed_at: Date;
}
```

#### DevTokenRecord
| Field | Type | Description |
|-------|------|-------------|
| `id` | `string` | Token mint address |
| `name` / `symbol` | `string` | Token identity |
| `image` | `string` | Token logo URL |
| `age` | `string` | Human-readable age |
| `ageInMs` | `number` | Age in milliseconds |
| `migrated` | `boolean` | Migrated to Raydium |
| `marketCapUsd` | `number` | Current market cap |
| `liquidityUsd` | `number` | Pool liquidity |
| `isRugged` | `boolean` | Rug pull detected |
| `isAbandoned` | `boolean` | Abandoned (no activity) |

#### DevHistoryAnalytics
| Field | Type | Description |
|-------|------|-------------|
| `totalTokens` | `number` | Tokens created by dev |
| `migratedCount` | `number` | Successfully migrated |
| `ruggedCount` | `number` | Rugged tokens |
| `abandonedCount` | `number` | Abandoned tokens |
| `successRate` | `number` | Success percentage (0-100) |
| `averageMarketCap` | `number` | Average market cap |

### Data Sources
- **SolanaTracker API:** `/search` with creator filter

---

## 9. Similar Tokens Module

**File:** `src/modules/similar-tokens.module.js`

### Purpose
Finds tokens with similar characteristics (market cap, liquidity, creation time, same creator) for comparison.

### Input

```javascript
getSimilarTokens(tokenAddress, tokenData?, options?)
```

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tokenAddress` | `string` | ✅ | Token to find similar matches for |
| `tokenData` | `any` | ❌ | Pre-fetched token data |
| `options.limit` | `number` | ❌ | Max results (default: 20) |
| `options.rangePct` | `number` | ❌ | Range for matching (default: 0.3 = 30%) |
| `options.creationDaysWindow` | `number` | ❌ | Days window for creation time (default: 14) |

### Output: `SimilarTokensResult`

```typescript
{
  tokens: SimilarToken[];
  analytics: SimilarTokensAnalytics;
  analyzed_at: Date;
}
```

#### SimilarToken
| Field | Type | Description |
|-------|------|-------------|
| `id` | `string` | Token mint address |
| `name` / `symbol` | `string` | Token identity |
| `marketCapUsd` | `number` | Market cap |
| `liquidityUsd` | `number` | Liquidity |
| `holders` | `number` | Holder count |
| `migrated` | `boolean` | Migration status |
| `similarity.score` | `number` | 0-1 similarity score |
| `similarity.reasons` | `string[]` | Why similar |

#### SimilarTokensAnalytics
| Field | Type | Description |
|-------|------|-------------|
| `total` | `number` | Total similar tokens |
| `averageScore` | `number` | Average similarity score |
| `highSimilarityCount` | `number` | Very similar tokens |

### Data Sources
- **SolanaTracker API:** `/search` with various filters

---

## Summary Table

| Module | Main Function | Key Detections |
|--------|---------------|----------------|
| **Bundle Checker** | `getBundleAnalysis()` | Bundles, Insiders, Snipers |
| **Top Holders** | `getTopHolders()` | Holder rankings, PnL |
| **Early Buyers** | `getEarlyBuyers()` | First buyers, status |
| **Fresh Wallets** | `getFreshWallets()` | New wallets, suspicion |
| **Whale Wallets** | `getWhaleWallets()` | Big portfolio holders |
| **KOL Wallets** | `getKOLWallets()` | Influencer positions |
| **Tracked Wallets** | `getTrackedWallets()` | User-defined wallets |
| **Dev History** | `getDevHistory()` | Developer track record |
| **Similar Tokens** | `getSimilarTokens()` | Comparable tokens |

---

## Common Data Sources

| API | Endpoint | Used For |
|-----|----------|----------|
| **SolanaTracker** | `/tokens/{token}` | Token info, pools |
| **SolanaTracker** | `/tokens/{token}/holders` | Holder list |
| **SolanaTracker** | `/trades/{token}` | Trade history |
| **SolanaTracker** | `/pnl/{wallet}/{token}` | Wallet PnL |
| **SolanaTracker** | `/wallet/{wallet}/basic` | Wallet portfolio |
| **SolanaTracker** | `/search` | Token search |
| **Helius RPC** | `getTransactionsForAddress` | Wallet history, transfers |
