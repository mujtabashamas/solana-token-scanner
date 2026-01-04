/**
 * Portfolio Service
 * 
 * Fetches tracked wallets from portfolio database for use in token scanning.
 * Tracked wallets are user-defined wallets they want to monitor.
 */

const SharedDB = require('./shared-db.service');
const { createLogger } = require('../utils/logger');

const logger = createLogger('PORTFOLIO-SERVICE');

// Cache for tracked wallets
let trackedWalletsCache = null;
let trackedWalletsCacheTime = 0;
const CACHE_TTL_MS = 60 * 1000; // 1 minute cache

/**
 * Get tracked wallet addresses from portfolio database
 * @param {boolean} forceRefresh - Force refresh the cache
 * @returns {Promise<string[]>} - Array of wallet addresses
 */
async function getTrackedWallets(forceRefresh = false) {
  try {
    // Check cache
    const now = Date.now();
    if (!forceRefresh && trackedWalletsCache && (now - trackedWalletsCacheTime) < CACHE_TTL_MS) {
      logger.debug('Returning cached tracked wallets', { count: trackedWalletsCache.length });
      return trackedWalletsCache;
    }

    // Find portfolio database
    const databases = SharedDB.getConfiguredDatabases();
    const portfolioDb = databases.find((db) => db.includes('portfolio'));

    if (!portfolioDb) {
      logger.warn('Portfolio database not configured in POSTGRES_SHARED_DB, returning empty list');
      return [];
    }

    // Get connection and query
    const db = await SharedDB.get(portfolioDb);

    const wallets = await db.query(
      `SELECT address
       FROM wallet
       WHERE "walletTracker" IS NOT NULL 
         AND "walletTracker" != '[]'::jsonb
         AND address IS NOT NULL
         AND address != ''
       ORDER BY updated_at DESC`
    );

    // Extract just the addresses
    const walletAddresses = wallets
      .map(w => w.address)
      .filter(addr => addr && addr.length > 0);

    // Update cache
    trackedWalletsCache = walletAddresses;
    trackedWalletsCacheTime = now;

    logger.info('Fetched tracked wallets from portfolio database', { count: walletAddresses.length });
    
    return walletAddresses;
  } catch (error) {
    logger.error('Error fetching tracked wallets', { error: error.message });
    
    // Return cached data if available, otherwise empty array
    if (trackedWalletsCache) {
      logger.warn('Returning stale cached tracked wallets due to error');
      return trackedWalletsCache;
    }
    
    return [];
  }
}

/**
 * Get tracked wallets with full metadata
 * @returns {Promise<Array<Object>>} - Array of wallet objects with all fields
 */
async function getTrackedWalletsWithMetadata() {
  try {
    const databases = SharedDB.getConfiguredDatabases();
    const portfolioDb = databases.find((db) => db.includes('portfolio'));

    if (!portfolioDb) {
      logger.warn('Portfolio database not configured');
      return [];
    }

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
  } catch (error) {
    logger.error('Error fetching tracked wallets with metadata', { error: error.message });
    return [];
  }
}

/**
 * Clear the tracked wallets cache
 */
function clearTrackedCache() {
  trackedWalletsCache = null;
  trackedWalletsCacheTime = 0;
  logger.info('Tracked wallets cache cleared');
}

/**
 * Get cache statistics
 */
function getCacheStats() {
  return {
    cached: !!trackedWalletsCache,
    count: trackedWalletsCache?.length || 0,
    ageMs: trackedWalletsCache ? Date.now() - trackedWalletsCacheTime : null,
    ttlMs: CACHE_TTL_MS,
  };
}

module.exports = { 
  getTrackedWallets,
  getTrackedWalletsWithMetadata,
  clearTrackedCache,
  getCacheStats,
};


