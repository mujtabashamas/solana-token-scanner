/**
 * Cache Stats Facade
 * 
 * Thin facade for aggregating cache statistics from all cache managers.
 * Does NOT modify cache behavior - just provides unified stats access.
 * 
 * This is a read-only facade with zero performance impact.
 */

const scanCacheManager = require("./scan-cache-manager.service");
const chartCacheManager = require("./chart-cache-manager.service");
const holdersCacheManager = require("./holders-cache-manager.service");
const { createLogger } = require("../utils/logger");

const logger = createLogger("CACHE-STATS");

/**
 * Get aggregated statistics from all cache managers
 * @returns {Object} Combined cache statistics
 */
const getAggregatedStats = () => {
  const scanStats = scanCacheManager.getStats?.() || {};
  const chartStats = chartCacheManager.stats || {};
  const holdersStats = holdersCacheManager.stats || {};

  return {
    scan: {
      cacheHits: scanStats.cacheHits || 0,
      cacheMisses: scanStats.cacheMisses || 0,
      scansQueued: scanStats.scansQueued || 0,
      scansCompleted: scanStats.scansCompleted || 0,
      evictions: scanStats.evictions || 0,
      cacheSize: scanCacheManager.cache?.size || 0,
    },
    chart: {
      cacheHits: chartStats.cacheHits || 0,
      cacheMisses: chartStats.cacheMisses || 0,
      apiCalls: chartStats.apiCalls || 0,
      websocketUpdates: chartStats.websocketUpdates || 0,
      totalCachedTokens: chartCacheManager.cache?.size || 0,
    },
    holders: {
      cacheHits: holdersStats.cacheHits || 0,
      cacheMisses: holdersStats.cacheMisses || 0,
      apiCalls: holdersStats.apiCalls || 0,
      websocketUpdates: holdersStats.websocketUpdates || 0,
      manualTrackingActive: holdersStats.manualTrackingActive || 0,
      cacheSize: holdersCacheManager.cache?.size || 0,
    },
    totals: {
      totalCacheHits: 
        (scanStats.cacheHits || 0) + 
        (chartStats.cacheHits || 0) + 
        (holdersStats.cacheHits || 0),
      totalCacheMisses: 
        (scanStats.cacheMisses || 0) + 
        (chartStats.cacheMisses || 0) + 
        (holdersStats.cacheMisses || 0),
      totalApiCalls: 
        (chartStats.apiCalls || 0) + 
        (holdersStats.apiCalls || 0),
      totalCachedItems: 
        (scanCacheManager.cache?.size || 0) + 
        (chartCacheManager.cache?.size || 0) + 
        (holdersCacheManager.cache?.size || 0),
    },
    hitRate: (() => {
      const hits = 
        (scanStats.cacheHits || 0) + 
        (chartStats.cacheHits || 0) + 
        (holdersStats.cacheHits || 0);
      const misses = 
        (scanStats.cacheMisses || 0) + 
        (chartStats.cacheMisses || 0) + 
        (holdersStats.cacheMisses || 0);
      const total = hits + misses;
      return total > 0 ? ((hits / total) * 100).toFixed(2) + "%" : "N/A";
    })(),
    timestamp: Date.now(),
  };
};

/**
 * Get cache health status
 * @returns {Object} Health status of all caches
 */
const getHealthStatus = () => {
  const stats = getAggregatedStats();
  
  // Calculate health indicators
  const hitRateNum = parseFloat(stats.hitRate) || 0;
  
  let status = "healthy";
  const issues = [];

  // Check hit rate
  if (hitRateNum < 50 && stats.totals.totalCacheHits + stats.totals.totalCacheMisses > 100) {
    status = "degraded";
    issues.push(`Low cache hit rate: ${stats.hitRate}`);
  }

  // Check cache sizes
  if (stats.scan.cacheSize > 5000) {
    issues.push(`Scan cache size high: ${stats.scan.cacheSize}`);
  }

  return {
    status,
    issues,
    stats,
  };
};

/**
 * Reset all cache statistics (for testing/debugging)
 */
const resetStats = () => {
  if (scanCacheManager.stats) {
    Object.keys(scanCacheManager.stats).forEach(key => {
      if (typeof scanCacheManager.stats[key] === "number") {
        scanCacheManager.stats[key] = 0;
      }
    });
  }
  
  if (chartCacheManager.stats) {
    Object.keys(chartCacheManager.stats).forEach(key => {
      if (typeof chartCacheManager.stats[key] === "number") {
        chartCacheManager.stats[key] = 0;
      }
    });
  }
  
  if (holdersCacheManager.stats) {
    Object.keys(holdersCacheManager.stats).forEach(key => {
      if (typeof holdersCacheManager.stats[key] === "number") {
        holdersCacheManager.stats[key] = 0;
      }
    });
  }
  
  logger.info("Cache statistics reset");
};

/**
 * Log current cache statistics
 */
const logStats = () => {
  const stats = getAggregatedStats();
  logger.info("Cache Statistics", {
    hitRate: stats.hitRate,
    totalCachedItems: stats.totals.totalCachedItems,
    scan: stats.scan,
    chart: stats.chart,
    holders: stats.holders,
  });
};

module.exports = {
  getAggregatedStats,
  getHealthStatus,
  resetStats,
  logStats,
  
  // Direct access to individual managers (for advanced use)
  managers: {
    scan: scanCacheManager,
    chart: chartCacheManager,
    holders: holdersCacheManager,
  },
};
