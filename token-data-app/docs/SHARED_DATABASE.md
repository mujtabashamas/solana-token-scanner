# Shared Database Guide

Simple guide for accessing other services' databases in a read-only manner.

## Quick Setup

### 1. Configure Environment

```bash
# .env
POSTGRES_MASTER_URL=postgres://user:pass@host:5432
POSTGRES_REPLICA_URL=postgres://user:pass@replica:5432
POSTGRES_MAIN_DB=token_prod
POSTGRES_SHARED_DB=wallet_prod,game_prod
```

### 2. Docker Compose

```yaml
environment:
  POSTGRES_MASTER_URL: ${POSTGRES_MASTER_URL}
  POSTGRES_REPLICA_URL: ${POSTGRES_REPLICA_URL}
  POSTGRES_MAIN_DB: token_${DB_PREFIX}
  POSTGRES_SHARED_DB: wallet_${DB_PREFIX},game_${DB_PREFIX}
```

## Usage

### Basic Query (Raw SQL)

```javascript
const SharedDB = require('./services/shared-db.service');

// Get connection
const walletDB = await SharedDB.get('wallet_prod');

// Query
const users = await walletDB.query('SELECT * FROM users WHERE id = $1', [
  userId,
]);
```

### With TypeORM Entity

```javascript
const User = require('./entities/user.entity');

// Single record
const user = await SharedDB.query('wallet_prod', User, {
  where: { id: userId },
});

// Multiple records
const users = await SharedDB.queryMany('wallet_prod', User, {
  where: { isActive: true },
});
```

### Multiple Databases

```javascript
// Get user from wallet service
const walletDB = await SharedDB.get('wallet_prod');
const user = await walletDB.query('SELECT * FROM users WHERE id = $1', [
  userId,
]);

// Get game stats from game service
const gameDB = await SharedDB.get('game_prod');
const stats = await gameDB.query(
  'SELECT * FROM user_stats WHERE user_id = $1',
  [userId]
);
```

## Common Use Cases

### Check User's Watchlist

```javascript
async function isInWatchlist(userId, tokenAddress) {
  const walletDB = await SharedDB.get('wallet_prod');
  const result = await walletDB.query(
    'SELECT EXISTS(SELECT 1 FROM watchlists WHERE user_id = $1 AND token_address = $2)',
    [userId, tokenAddress]
  );
  return result[0].exists;
}
```

### Get User Preferences

```javascript
async function getUserPreferences(userId) {
  const walletDB = await SharedDB.get('wallet_prod');
  const result = await walletDB.query(
    'SELECT notification_settings FROM users WHERE id = $1',
    [userId]
  );
  return result[0]?.notification_settings || {};
}
```

## Utility Methods

```javascript
// Get list of configured databases
const databases = SharedDB.getConfiguredDatabases();
// Returns: ['wallet_prod', 'game_prod']

// Check if a database is shared
const isShared = SharedDB.isDatabaseShared('wallet_prod');
// Returns: true

// Close all connections (during shutdown)
await SharedDB.closeAll();
```

## Service Configuration

| Service        | Main DB        | Shared DBs                                     |
| -------------- | -------------- | ---------------------------------------------- |
| wallet-app     | wallet_prod    | token, game, portfolio, trades, alpha, generic |
| token-data-app | token_prod     | wallet                                         |
| game-app       | game_prod      | wallet                                         |
| portfolio-app  | portfolio_prod | wallet                                         |
| token-swap-app | trades_prod    | wallet                                         |
| alpha-app      | alpha_prod     | wallet, token                                  |

## Testing

```bash
# Test shared DB connections
node test/test-shared-db.js
```

## Features

✅ **Multiple Databases** - Connect to any number of shared databases  
✅ **Entity Support** - Optional TypeORM entities or raw SQL  
✅ **Connection Pooling** - Automatic caching and reuse  
✅ **Replica Support** - Uses replica URLs automatically  
✅ **Security** - Whitelist-based access control

## Notes

- **Read-Only**: Shared databases are for reading only
- **Whitelist**: Only databases in `POSTGRES_SHARED_DB` can be accessed
- **Caching**: Connections are cached and reused automatically
- **Entities**: Optional - use them when you need TypeORM features
