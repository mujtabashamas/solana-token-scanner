/**
 * Wallet Lists Service
 * 
 * Centralized service for fetching and caching KOL and Tracked wallet lists
 * for use in token scanning. Provides a single entry point with combined caching.
 */

const { getKolWallets, clearKolCache } = require('./kol.service');
const { getTrackedWallets, clearTrackedCache } = require('./portfolio.service');
const { createLogger } = require('../utils/logger');

const logger = createLogger('WALLET-LISTS');

// Combined cache for wallet lists
let combinedCache = null;
let combinedCacheTime = 0;
const COMBINED_CACHE_TTL_MS = 30 * 1000; // 30 seconds for combined cache

/**
 * Get both KOL and Tracked wallet lists for scanning
 * Uses combined caching to reduce DB queries
 * 
 * @param {boolean} forceRefresh - Force refresh both caches
 * @returns {Promise<{kolList: string[], trackedList: string[]}>}
 */
async function getWalletListsForScan(forceRefresh = false) {
  try {
    // Check combined cache
    const now = Date.now();
    if (!forceRefresh && combinedCache && (now - combinedCacheTime) < COMBINED_CACHE_TTL_MS) {
      logger.debug('Returning cached wallet lists', {
        kolCount: combinedCache.kolList.length,
        trackedCount: combinedCache.trackedList.length,
      });
      return combinedCache;
    }

    // Fetch both lists in parallel
    const [kolList, trackedList] = await Promise.all([
      getKolWallets(forceRefresh),
      getTrackedWallets(forceRefresh),
    ]);

    // Update combined cache
    combinedCache = { kolList, trackedList };
    combinedCacheTime = now;

    logger.info('Fetched wallet lists for scan', {
      kolCount: kolList.length,
      trackedCount: trackedList.length,
    });

    return combinedCache;
  } catch (error) {
    logger.error('Error fetching wallet lists', { error: error.message });
    
    // Return cached data if available
    if (combinedCache) {
      logger.warn('Returning stale cached wallet lists due to error');
      return combinedCache;
    }
    
    // Return empty lists on failure
    return { kolList: [], trackedList: [] };
  }
}

/**
 * Get just KOL wallets (convenience wrapper)
 * @param {boolean} forceRefresh 
 * @returns {Promise<string[]>}
 */
async function getKolListForScan(forceRefresh = false) {
  const lists = await getWalletListsForScan(forceRefresh);
  return lists.kolList;
}

/**
 * Get just tracked wallets (convenience wrapper)
 * @param {boolean} forceRefresh 
 * @returns {Promise<string[]>}
 */
async function getTrackedListForScan(forceRefresh = false) {
  const lists = await getWalletListsForScan(forceRefresh);
  return lists.trackedList;
}

/**
 * Clear all wallet caches
 */
function clearAllCaches() {
  combinedCache = null;
  combinedCacheTime = 0;
  clearKolCache();
  clearTrackedCache();
  logger.info('All wallet caches cleared');
}

/**
 * Get cache statistics
 * @returns {Object}
 */
function getCacheStats() {
  const kolStats = require('./kol.service').getCacheStats();
  const trackedStats = require('./portfolio.service').getCacheStats();
  
  return {
    combined: {
      cached: !!combinedCache,
      kolCount: combinedCache?.kolList?.length || 0,
      trackedCount: combinedCache?.trackedList?.length || 0,
      ageMs: combinedCache ? Date.now() - combinedCacheTime : null,
      ttlMs: COMBINED_CACHE_TTL_MS,
    },
    kol: kolStats,
    tracked: trackedStats,
  };
}

/**
 * Preload wallet lists (call on app startup)
 */
async function preloadWalletLists() {
  try {
    logger.info('Preloading wallet lists...');
    const lists = await getWalletListsForScan(true);
    logger.info('Wallet lists preloaded', {
      kolCount: lists.kolList.length,
      trackedCount: lists.trackedList.length,
    });
    return lists;
  } catch (error) {
    logger.error('Failed to preload wallet lists', { error: error.message });
    return { kolList: [], trackedList: [] };
  }
}

module.exports = {
  getWalletListsForScan,
  getKolListForScan,
  getTrackedListForScan,
  clearAllCaches,
  getCacheStats,
  preloadWalletLists,
};
