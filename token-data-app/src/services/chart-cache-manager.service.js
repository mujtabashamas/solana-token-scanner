// All imports at the top
const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const { createLogger } = require("../utils/logger");

const logger = createLogger("CHART-CACHE");

// Initialize Solana Tracker client
const client = new Client({
  apiKey: CONFIG.SOL_TRACKER_API_KEY,
});

/**
 * Chart Cache Manager
 *
 * Manages caching of OHLCV chart data with intelligent refresh logic:
 * - Stores chart data in memory with timestamps per resolution
 * - Updates incrementally via WebSocket price updates
 * - Falls back to API only when data is stale or missing
 * - Prevents repeated API calls for the same token/resolution
 * - Handles multiple resolutions (1s, 1m, 5m, 15m, 30m, 1h, 4h, 1d, etc.)
 */
class ChartCacheManager {
  constructor() {
    // Cache structure: Map<tokenAddress, Map<poolId, Map<resolution, { bars, lastFetch, lastUpdate }>>>
    this.cache = new Map();

    // Stale thresholds per resolution (in milliseconds)
    // These are aggressive for fast cache hits - real-time updates come via WebSocket
    this.STALE_THRESHOLDS = {
      "1s": 30 * 1000, // 30 seconds - WebSocket updates fill gaps
      "1m": 60 * 1000, // 1 minute
      "5m": 3 * 60 * 1000, // 3 minutes
      "15m": 10 * 60 * 1000, // 10 minutes
      "30m": 15 * 60 * 1000, // 15 minutes
      "1h": 30 * 60 * 1000, // 30 minutes
      "4h": 60 * 60 * 1000, // 1 hour
      "1d": 2 * 60 * 60 * 1000, // 2 hours
    };

    // Maximum cache size per token
    this.MAX_CACHE_SIZE_PER_TOKEN = 10;

    // Stats
    this.stats = {
      cacheHits: 0,
      cacheMisses: 0,
      apiCalls: 0,
      websocketUpdates: 0,
      totalCachedTokens: 0,
    };
  }

  /**
   * Get chart data (with intelligent caching)
   * @param {string} tokenAddress - Token address
   * @param {string} poolId - Pool ID
   * @param {string} resolution - Chart resolution
   * @param {Object} params - Additional parameters
   * @param {boolean} forceRefresh - Force API call
   * @returns {Promise<Object>} - Chart data
   */
  async getChartData(
    tokenAddress,
    poolId,
    resolution,
    params = {},
    forceRefresh = false
  ) {
    const now = Date.now();
    const cacheKey = this.getCacheKey(tokenAddress, poolId, resolution);
    const cached = this.getCachedData(tokenAddress, poolId, resolution);

    // Check if we have fresh cached data
    if (!forceRefresh && cached && this.isFresh(cached, resolution, now)) {
      this.stats.cacheHits++;

      return {
        data: cached.bars,
        message: "success (cached)",
        error: false,
        cached: true,
        cacheAge: now - cached.lastFetch,
      };
    }

    // Cache miss or stale - fetch from API
    this.stats.cacheMisses++;
    this.stats.apiCalls++;

    try {
      const chartData = await this.fetchChartDataFromAPI(
        tokenAddress,
        poolId,
        resolution,
        params
      );

      if (!chartData || chartData.length === 0) {
        logger.error("No chart data returned", null, {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
          resolution,
        });

        // Return stale cache if available
        if (cached) {
          return {
            data: cached.bars,
            message: "success (stale cache)",
            error: false,
            cached: true,
            stale: true,
            cacheAge: now - cached.lastFetch,
          };
        }

        return {
          data: [],
          message: "No chart data available",
          error: true,
        };
      }

      // Store in cache
      this.setCachedData(tokenAddress, poolId, resolution, {
        bars: chartData,
        lastFetch: now,
        lastUpdate: now,
      });

      // Enforce cache size limit
      this.enforceMaxCacheSize(tokenAddress, poolId);

      return {
        data: chartData,
        message: "success (fresh)",
        error: false,
        cached: false,
      };
    } catch (error) {
      logger.error("API fetch failed", error, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        resolution,
      });

      // Return stale cache if available
      if (cached) {
        return {
          data: cached.bars,
          message: "success (stale cache)",
          error: false,
          cached: true,
          stale: true,
          cacheAge: now - cached.lastFetch,
        };
      }

      return {
        data: [],
        message: error.message || "Failed to fetch chart data",
        error: true,
      };
    }
  }

  /**
   * Fetch chart data from Solana Tracker API
   * Supports all latest API features: dynamicPools, fastCache, timezone, etc.
   * @param {string} tokenAddress - Token address
   * @param {string} poolId - Pool ID (optional - uses dynamicPools if not provided)
   * @param {string} resolution - Chart resolution
   * @param {Object} params - Additional parameters
   * @returns {Promise<Array>} - Chart data (OHLCV bars)
   */
  async fetchChartDataFromAPI(tokenAddress, poolId, resolution, params = {}) {
    try {
      const type = resolution.toLowerCase();
      const {
        time_from,
        time_to,
        marketCap = false,
        removeOutliers = true,
        dynamicPools = true,
        timezone,
        fastCache = true,
      } = params;

      // Check if we should use dynamic pools (no specific pool or "dynamic" placeholder)
      const useDynamicPools = !poolId || poolId === "dynamic";

      // Build request options supporting latest Solana Tracker API features
      const requestOptions = {
        tokenAddress: tokenAddress,
        type: type,
        timeFrom: time_from,
        timeTo: time_to,
        marketCap: marketCap,
        removeOutliers: removeOutliers,
        dynamicPools: useDynamicPools ? dynamicPools : false,
        fastCache: fastCache,
      };

      // Add pool address only if provided and not "dynamic" placeholder
      if (poolId && poolId !== "dynamic") {
        requestOptions.poolAddress = poolId;
      }

      // Add timezone if specified
      if (timezone) {
        requestOptions.timezone = timezone;
      }

      logger.debug("Fetching chart data from API", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        resolution: type,
        hasPool: !useDynamicPools,
        dynamicPools: useDynamicPools,
        fastCache,
      });

      let result;
      if (poolId && poolId !== "dynamic") {
        // Use pool-specific endpoint for better accuracy
        result = await client.getPoolChartData({
          tokenAddress: tokenAddress,
          poolAddress: poolId,
          type: type,
          timeFrom: time_from,
          timeTo: time_to,
          marketCap: marketCap,
          removeOutliers: removeOutliers,
          timezone: timezone,
          fastCache: fastCache,
        });
      } else {
        // Use dynamic pools
        result = await client.getChartData(requestOptions);
      }

      // Normalize response - API may return { oclhv: [...] } or just [...]
      if (!result) {
        return [];
      }
      if (Array.isArray(result)) {
        return result;
      }
      if (result.oclhv && Array.isArray(result.oclhv)) {
        return result.oclhv;
      }
      if (result.data && Array.isArray(result.data)) {
        return result.data;
      }
      if (result.data?.oclhv && Array.isArray(result.data.oclhv)) {
        return result.data.oclhv;
      }
      return [];
    } catch (error) {
      logger.error("Error fetching chart data from API", error);
      throw error;
    }
  }

  /**
   * Update chart data with new price (incremental update from WebSocket)
   * @param {string} tokenAddress - Token address
   * @param {string} poolId - Pool ID
   * @param {Object} priceData - Price data from WebSocket
   */
  updateChartWithPrice(tokenAddress, poolId, priceData) {
    const now = Date.now();
    const price = priceData?.price;
    const volume = priceData?.volume || 0;

    if (!price) return;

    // Update all cached resolutions for this token/pool
    const tokenCache = this.cache.get(tokenAddress);
    if (!tokenCache) return;

    const poolCache = tokenCache.get(poolId);
    if (!poolCache) return;

    // Update each resolution
    for (const [resolution, cachedData] of poolCache.entries()) {
      if (!cachedData || !cachedData.bars || cachedData.bars.length === 0) {
        continue;
      }

      const bars = cachedData.bars;
      const lastBar = bars[bars.length - 1];
      const resolutionSeconds = this.getResolutionInSeconds(resolution);
      const currentBarTimestamp =
        Math.floor(now / 1000 / resolutionSeconds) * resolutionSeconds;

      // Check if we should update the last bar or create a new one
      if (lastBar.time === currentBarTimestamp) {
        // Update existing bar
        lastBar.high = Math.max(lastBar.high, price);
        lastBar.low = Math.min(lastBar.low, price);
        lastBar.close = price;
        lastBar.volume = (lastBar.volume || 0) + volume;
      } else if (lastBar.time < currentBarTimestamp) {
        // Create new bar
        bars.push({
          time: currentBarTimestamp,
          open: lastBar.close,
          high: price,
          low: price,
          close: price,
          volume: volume,
        });

        // Keep only last 1000 bars
        if (bars.length > 1000) {
          bars.shift();
        }
      }

      cachedData.lastUpdate = now;
    }

    this.stats.websocketUpdates++;
  }

  /**
   * Get resolution in seconds
   * @param {string} resolution - Resolution string
   * @returns {number} - Resolution in seconds
   */
  getResolutionInSeconds(resolution) {
    const map = {
      "1s": 1,
      "1m": 60,
      "5m": 300,
      "15m": 900,
      "30m": 1800,
      "1h": 3600,
      "2h": 7200,
      "4h": 14400,
      "6h": 21600,
      "12h": 43200,
      "1d": 86400,
    };

    return map[resolution] || 60;
  }

  /**
   * Check if cached data is fresh
   * @param {Object} cached - Cached data object
   * @param {string} resolution - Resolution
   * @param {number} now - Current timestamp
   * @returns {boolean} - True if fresh
   */
  isFresh(cached, resolution, now) {
    const threshold =
      this.STALE_THRESHOLDS[resolution] || this.STALE_THRESHOLDS["1h"];
    const age = now - cached.lastFetch;
    return age < threshold;
  }

  /**
   * Get cache key
   * @param {string} tokenAddress - Token address
   * @param {string} poolId - Pool ID
   * @param {string} resolution - Resolution
   * @returns {string} - Cache key
   */
  getCacheKey(tokenAddress, poolId, resolution) {
    return `${tokenAddress}:${poolId}:${resolution}`;
  }

  /**
   * Get cached data
   * @param {string} tokenAddress - Token address
   * @param {string} poolId - Pool ID
   * @param {string} resolution - Resolution
   * @returns {Object|null} - Cached data or null
   */
  getCachedData(tokenAddress, poolId, resolution) {
    const tokenCache = this.cache.get(tokenAddress);
    if (!tokenCache) return null;

    const poolCache = tokenCache.get(poolId);
    if (!poolCache) return null;

    return poolCache.get(resolution) || null;
  }

  /**
   * Set cached data
   * @param {string} tokenAddress - Token address
   * @param {string} poolId - Pool ID
   * @param {string} resolution - Resolution
   * @param {Object} data - Data to cache
   */
  setCachedData(tokenAddress, poolId, resolution, data) {
    if (!this.cache.has(tokenAddress)) {
      this.cache.set(tokenAddress, new Map());
      this.stats.totalCachedTokens++;
    }

    const tokenCache = this.cache.get(tokenAddress);

    if (!tokenCache.has(poolId)) {
      tokenCache.set(poolId, new Map());
    }

    const poolCache = tokenCache.get(poolId);
    poolCache.set(resolution, data);
  }

  /**
   * Enforce maximum cache size per token/pool (LRU eviction)
   * @param {string} tokenAddress - Token address
   * @param {string} poolId - Pool ID
   */
  enforceMaxCacheSize(tokenAddress, poolId) {
    const tokenCache = this.cache.get(tokenAddress);
    if (!tokenCache) return;

    const poolCache = tokenCache.get(poolId);
    if (!poolCache) return;

    if (poolCache.size <= this.MAX_CACHE_SIZE_PER_TOKEN) {
      return;
    }

    // Find oldest entry by lastUpdate
    let oldestKey = null;
    let oldestTime = Infinity;

    for (const [resolution, data] of poolCache.entries()) {
      if (data.lastUpdate < oldestTime) {
        oldestTime = data.lastUpdate;
        oldestKey = resolution;
      }
    }

    if (oldestKey) {
      poolCache.delete(oldestKey);
    }
  }

  /**
   * Clear cache for a specific token
   * @param {string} tokenAddress - Token address
   */
  clearCache(tokenAddress) {
    if (this.cache.has(tokenAddress)) {
      this.cache.delete(tokenAddress);
      this.stats.totalCachedTokens--;
    }
  }

  /**
   * Clear all cache
   */
  clearAllCache() {
    const size = this.cache.size;
    this.cache.clear();
    this.stats.totalCachedTokens = 0;
    logger.info(`Cleared all cache (${size} tokens)`);
  }

  /**
   * Get cache statistics
   * @returns {Object} - Cache stats
   */
  getStats() {
    const hitRate =
      this.stats.cacheHits + this.stats.cacheMisses > 0
        ? (
            (this.stats.cacheHits /
              (this.stats.cacheHits + this.stats.cacheMisses)) *
            100
          ).toFixed(1)
        : 0;

    return {
      totalCachedTokens: this.stats.totalCachedTokens,
      maxCacheSizePerToken: this.MAX_CACHE_SIZE_PER_TOKEN,
      cacheHits: this.stats.cacheHits,
      cacheMisses: this.stats.cacheMisses,
      hitRate: `${hitRate}%`,
      apiCalls: this.stats.apiCalls,
      websocketUpdates: this.stats.websocketUpdates,
      staleThresholds: this.STALE_THRESHOLDS,
    };
  }
}

// Singleton instance
const chartCacheManager = new ChartCacheManager();

module.exports = chartCacheManager;
