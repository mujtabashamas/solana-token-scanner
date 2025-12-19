/**
 * Get tracked wallets from portfolio database
 */

const SharedDB = require('./shared-db.service');

async function getTrackedWallets() {
  // Find portfolio database
  const databases = SharedDB.getConfiguredDatabases();
  const portfolioDb = databases.find((db) => db.includes('portfolio'));

  if (!portfolioDb) {
    throw new Error('Portfolio database not configured in POSTGRES_SHARED_DB');
  }

  // Get connection and query
  const db = await SharedDB.get(portfolioDb);

  const wallets = await db.query(
    `SELECT 
      id,
      address,
      name,
      "userId",
      balance_sol,
      balance_usd,
      "winRate",
      "totalPnl",
      pnl,
      "lastTradeTime",
      "lastTradeToken",
      "walletTracker",
      alert,
      created_at,
      updated_at
    FROM wallet
    WHERE "walletTracker" IS NOT NULL 
      AND "walletTracker" != '[]'::jsonb
    ORDER BY updated_at DESC`
  );

  return wallets;
}

module.exports = { getTrackedWallets };

