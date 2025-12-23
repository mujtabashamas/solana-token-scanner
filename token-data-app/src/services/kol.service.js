/**
 * KOL (Key Opinion Leader) Wallets Service
 * 
 * Fetches KOL wallet addresses from the database for use in token scanning.
 * KOL wallets are used to identify when influencers/traders are buying/selling tokens.
 */

const { AppDataSource } = require('./postgres.service');
const { createLogger } = require('../utils/logger');

const logger = createLogger('KOL-SERVICE');

// Cache for KOL wallets to avoid repeated DB queries
let kolWalletsCache = null;
let kolWalletsCacheTime = 0;
const CACHE_TTL_MS = 60 * 1000; // 1 minute cache

/**
 * Get all KOL wallet addresses from database
 * @param {boolean} forceRefresh - Force refresh the cache
 * @returns {Promise<string[]>} - Array of wallet addresses
 */
async function getKolWallets(forceRefresh = false) {
  try {
    // Check cache
    const now = Date.now();
    if (!forceRefresh && kolWalletsCache && (now - kolWalletsCacheTime) < CACHE_TTL_MS) {
      logger.debug('Returning cached KOL wallets', { count: kolWalletsCache.length });
      return kolWalletsCache;
    }

    // Check if database is initialized
    if (!AppDataSource.isInitialized) {
      logger.warn('Database not initialized, returning empty KOL list');
      return [];
    }

    const kolRepo = AppDataSource.getRepository('KolsWallets');
    
    // Fetch all KOL wallets with valid addresses
    const kols = await kolRepo.find({
      select: ['walletAddress', 'username', 'followerCount'],
      where: {},
    });

    // Filter to only valid wallet addresses
    const walletAddresses = kols
      .map(kol => kol.walletAddress)
      .filter(addr => addr && addr.length > 0);

    // Update cache
    kolWalletsCache = walletAddresses;
    kolWalletsCacheTime = now;

    logger.info('Fetched KOL wallets from database', { count: walletAddresses.length });
    
    return walletAddresses;
  } catch (error) {
    logger.error('Error fetching KOL wallets', { error: error.message });
    
    // Return cached data if available, otherwise empty array
    if (kolWalletsCache) {
      logger.warn('Returning stale cached KOL wallets due to error');
      return kolWalletsCache;
    }
    
    return [];
  }
}

/**
 * Get KOL wallets with metadata (for detailed display)
 * @returns {Promise<Array<{address: string, username: string, followers: number}>>}
 */
async function getKolWalletsWithMetadata() {
  try {
    if (!AppDataSource.isInitialized) {
      logger.warn('Database not initialized, returning empty KOL list');
      return [];
    }

    const kolRepo = AppDataSource.getRepository('KolsWallets');
    
    const kols = await kolRepo.find({
      select: ['walletAddress', 'username', 'followerCount', 'rank', 'hitRate'],
      order: { rank: 'ASC' },
    });

    return kols
      .filter(kol => kol.walletAddress && kol.walletAddress.length > 0)
      .map(kol => ({
        address: kol.walletAddress,
        username: kol.username,
        followers: kol.followerCount || 0,
        rank: kol.rank,
        hitRate: kol.hitRate,
      }));
  } catch (error) {
    logger.error('Error fetching KOL wallets with metadata', { error: error.message });
    return [];
  }
}

/**
 * Clear the KOL wallets cache
 * Useful when KOL list is updated externally
 */
function clearKolCache() {
  kolWalletsCache = null;
  kolWalletsCacheTime = 0;
  logger.info('KOL wallets cache cleared');
}

/**
 * Get cache statistics
 * @returns {Object} - Cache stats
 */
function getCacheStats() {
  return {
    cached: !!kolWalletsCache,
    count: kolWalletsCache?.length || 0,
    ageMs: kolWalletsCache ? Date.now() - kolWalletsCacheTime : null,
    ttlMs: CACHE_TTL_MS,
  };
}

module.exports = {
  getKolWallets,
  getKolWalletsWithMetadata,
  clearKolCache,
  getCacheStats,
};
