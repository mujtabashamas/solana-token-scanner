// All imports at the top
const holdersService = require("./holders.service");
const { createLogger } = require("../utils/logger");
const { AppDataSource } = require("./postgres.service");

const logger = createLogger("HOLDERS-CACHE");

/**
 * Holders Cache Manager
 *
 * Manages caching of holders chart data with intelligent refresh logic:
 * - Stores chart data in memory with timestamps
 * - Updates incrementally via WebSocket holders count changes
 * - Falls back to API only when data is stale (> 5 minutes)
 * - Prevents repeated API calls for the same token
 * - Manually tracks holders count for very new tokens until API data arrives
 */
class HoldersCacheManager {
  constructor() {
    // Cache structure
    this.cache = new Map();

    // Stale threshold: 5 minutes
    this.STALE_THRESHOLD_MS = 5 * 60 * 1000;

    // Maximum cache size
    this.MAX_CACHE_SIZE = 1000;

    // Maximum tracked data points per token
    this.MAX_TRACKED_POINTS = 1000;

    // Stats
    this.stats = {
      cacheHits: 0,
      cacheMisses: 0,
      apiCalls: 0,
      websocketUpdates: 0,
      manualTrackingActive: 0,
    };
  }

  /**
   * Get holders chart data (with intelligent caching)
   * @param {string} tokenAddress - Token address
   * @param {boolean} forceRefresh - Force API call
   * @param {number} tokenCreatedAt - Token creation timestamp
   * @param {number} actualHoldersCount - Current holders count (for manual tracking)
   * @returns {Promise<Object>} - Holders chart data
   */
  async getHoldersChartData(
    tokenAddress,
    forceRefresh = false,
    tokenCreatedAt = null,
    actualHoldersCount = null
  ) {
    const now = Date.now();
    const cached = this.cache.get(tokenAddress);

    // Check if we have fresh cached data
    if (!forceRefresh && cached && this.isFresh(cached, now)) {
      this.stats.cacheHits++;

      // If manually tracking, build chart from tracked data
      if (
        cached.trackedData &&
        cached.trackedData.length > 0 &&
        cached.lastFetch === 0
      ) {
        const chartData = this.buildChartFromTrackedData(tokenAddress, cached);
        return {
          data: chartData,
          message: "success (manually tracked)",
          error: false,
          cached: true,
          cacheAge: now - cached.lastUpdate,
          manuallyTracked: true,
        };
      }

      return {
        data: cached.chartData,
        message: "success (cached)",
        error: false,
        cached: true,
        cacheAge: now - cached.lastFetch,
      };
    }

    // Cache miss or stale - fetch from API
    this.stats.cacheMisses++;
    this.stats.apiCalls++;

    const createdAt = tokenCreatedAt || cached?.tokenCreatedAt || null;
    // Use current holders count from cache if available, otherwise use provided value
    const currentHoldersCount =
      actualHoldersCount !== null
        ? actualHoldersCount
        : cached?.holdersCount || null;

    const result = await holdersService.getAggregatedHolders(
      tokenAddress,
      createdAt,
      currentHoldersCount
    );

    if (result.error) {
      logger.error("API fetch failed", null, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });

      // Try to load from database as fallback
      logger.info("API failed, checking database for historical data", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });

      const dbChartData = await holdersService.loadHoldersChartFromDB(
        tokenAddress
      );

      if (dbChartData && dbChartData.current > 0) {
        logger.info("Using historical chart data from database", {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
          current: dbChartData.current,
        });

        // Update cache with database data
        this.cache.set(tokenAddress, {
          chartData: dbChartData,
          lastFetch: now,
          lastUpdate: now,
          holdersCount: dbChartData.current,
          trackedData: null,
          tokenCreatedAt: createdAt,
        });

        return {
          data: dbChartData,
          message: "success (from database - historical data)",
          error: false,
          cached: false,
          fromDatabase: true,
        };
      }

      // Return stale cache if available
      if (cached) {
        if (cached.trackedData && cached.trackedData.length > 0) {
          const chartData = this.buildChartFromTrackedData(
            tokenAddress,
            cached
          );
          return {
            data: chartData,
            message: "success (manually tracked)",
            error: false,
            cached: true,
            stale: true,
            cacheAge: now - cached.lastUpdate,
            manuallyTracked: true,
          };
        }

        return {
          data: cached.chartData,
          message: "success (stale cache)",
          error: false,
          cached: true,
          stale: true,
          cacheAge: now - cached.lastFetch,
        };
      }

      return result;
    }

    // Check if API returned meaningful data
    const hasRealData = this.hasRealApiData(result.data);

    // If API returned no data but we have a current holders count, initialize manual tracking
    if (
      !hasRealData &&
      currentHoldersCount !== null &&
      currentHoldersCount > 0
    ) {
      // If we already have tracked data, continue using it
      if (cached?.trackedData && cached.trackedData.length > 0) {
        logger.info("API data not ready yet, continuing manual tracking", {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
        });

        cached.lastFetch = now;
        cached.tokenCreatedAt = createdAt;
        // Update holders count if provided
        if (actualHoldersCount !== null) {
          cached.holdersCount = actualHoldersCount;
        }

        const chartData = this.buildChartFromTrackedData(tokenAddress, cached);
        return {
          data: chartData,
          message: "success (manually tracked - API pending)",
          error: false,
          cached: true,
          cacheAge: now - cached.lastUpdate,
          manuallyTracked: true,
        };
      } else {
        // No tracked data yet - initialize manual tracking with current holders count
        logger.info("API returned no data, initializing manual tracking", {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
          holdersCount: currentHoldersCount,
        });

        const nowSec = Math.floor(now / 1000);
        const newCache = {
          chartData: {
            current: currentHoldersCount,
            currentFmt: this.formatNumber(currentHoldersCount),
            frames: {},
          },
          lastFetch: 0, // 0 means manually tracking
          lastUpdate: now,
          holdersCount: currentHoldersCount,
          trackedData: [{ time: nowSec, holders: currentHoldersCount }],
          tokenCreatedAt: createdAt,
        };

        // Build chart from tracked data
        newCache.chartData = this.buildChartFromTrackedData(
          tokenAddress,
          newCache
        );
        this.cache.set(tokenAddress, newCache);
        this.stats.manualTrackingActive++;

        return {
          data: newCache.chartData,
          message: "success (manually tracked - initialized)",
          error: false,
          cached: false,
          manuallyTracked: true,
        };
      }
    }

    // Store in cache
    this.cache.set(tokenAddress, {
      chartData: result.data,
      lastFetch: now,
      lastUpdate: now,
      holdersCount: Math.floor(
        result.data?.current || currentHoldersCount || 0
      ),
      trackedData: hasRealData ? null : cached?.trackedData || null,
      tokenCreatedAt: createdAt,
    });

    // Save to database if we have meaningful data (non-blocking)
    if (hasRealData && result.data && result.data.current > 0) {
      holdersService
        .saveHoldersChartToDB(tokenAddress, result.data)
        .catch((err) => {
          logger.error(
            "Failed to save holders chart to DB (non-critical)",
            err
          );
        });
    }

    // Update manual tracking stats
    if (cached && cached.trackedData) {
      this.stats.manualTrackingActive = Math.max(
        0,
        this.stats.manualTrackingActive - 1
      );
    }

    // Enforce cache size limit
    this.enforceMaxCacheSize();

    return {
      data: result.data,
      message: "success (fresh)",
      error: false,
      cached: false,
    };
  }

  /**
   * Update holders count from WebSocket
   * @param {string} tokenAddress - Token address
   * @param {Object} holdersData - Holders data
   * @param {number} tokenCreatedAt - Token creation timestamp
   */
  updateHoldersCount(tokenAddress, holdersData, tokenCreatedAt = null) {
    const cached = this.cache.get(tokenAddress);
    const rawCount =
      holdersData?.holders || holdersData?.count || holdersData?.total || 0;
    const newCount = Math.floor(Math.max(0, rawCount));

    if (!cached) {
      // No cached data - start manual tracking
      const now = Date.now();
      const nowSec = Math.floor(now / 1000);

      this.cache.set(tokenAddress, {
        chartData: {
          current: newCount,
          currentFmt: this.formatNumber(newCount),
          frames: {},
        },
        lastFetch: 0,
        lastUpdate: now,
        holdersCount: newCount,
        trackedData: [{ time: nowSec, holders: newCount }],
        tokenCreatedAt: tokenCreatedAt,
      });

      this.stats.websocketUpdates++;
      this.stats.manualTrackingActive++;
      return;
    }

    // Update existing cache
    const now = Date.now();
    const nowSec = Math.floor(now / 1000);
    const oldCount = cached.holdersCount || 0;

    // Only update if count changed
    if (
      newCount === oldCount &&
      cached.trackedData &&
      cached.trackedData.length > 0
    ) {
      const lastTracked = cached.trackedData[cached.trackedData.length - 1];
      if (lastTracked && lastTracked.holders === newCount) {
        lastTracked.time = nowSec;
        cached.lastUpdate = now;
        return;
      }
    }

    // Update current holders count
    cached.holdersCount = newCount;
    cached.chartData.current = newCount;
    cached.chartData.currentFmt = this.formatNumber(newCount);
    cached.lastUpdate = now;

    // Save to database if we have meaningful data (non-blocking, debounced)
    // Only save if count changed significantly or it's been a while since last save
    if (newCount > 0 && Math.abs(newCount - oldCount) > 0) {
      // Debounce: only save every 5 minutes to avoid excessive DB writes
      const lastSave = cached.lastDbSave || 0;
      if (now - lastSave > 5 * 60 * 1000) {
        cached.lastDbSave = now;
        holdersService
          .saveHoldersChartToDB(tokenAddress, cached.chartData)
          .catch((err) => {
            logger.error(
              "Failed to save holders chart to DB (non-critical)",
              err
            );
          });
      }
    }

    // If manually tracking, add to tracked data
    if (cached.lastFetch === 0) {
      if (!cached.trackedData) {
        cached.trackedData = [];
      }

      cached.trackedData.push({ time: nowSec, holders: newCount });

      // Limit tracked data size
      if (cached.trackedData.length > this.MAX_TRACKED_POINTS) {
        cached.trackedData.shift();
      }

      // Rebuild chart from tracked data
      cached.chartData = this.buildChartFromTrackedData(tokenAddress, cached);
    } else {
      // We have API data - update existing frames
      if (cached.chartData.frames) {
        Object.keys(cached.chartData.frames).forEach((frameKey) => {
          const frame = cached.chartData.frames[frameKey];
          if (frame) {
            frame.now = newCount;
            frame.nowFmt = this.formatNumber(newCount);

            // Update last point in series
            if (frame.series && frame.series.length > 0) {
              const lastPoint = frame.series[frame.series.length - 1];
              lastPoint.v = newCount;
              lastPoint.vFmt = this.formatNumber(newCount);

              // Recalculate change
              const firstPoint = frame.series[0];
              frame.change = newCount - firstPoint.v;
              frame.changeFmt =
                (frame.change >= 0 ? "+" : "") +
                this.formatNumber(frame.change);
              frame.changePct = firstPoint.v
                ? (frame.change / firstPoint.v) * 100
                : 0;
              frame.changePctFmt =
                (frame.changePct >= 0 ? "+" : "") +
                this.formatPct1(frame.changePct);
            }
          }
        });
      }
    }

    this.stats.websocketUpdates++;
  }

  /**
   * Check if cached data is fresh
   * @param {Object} cached - Cached data
   * @param {number} now - Current timestamp
   * @returns {boolean} - True if fresh
   */
  isFresh(cached, now) {
    const age = now - cached.lastFetch;
    return age < this.STALE_THRESHOLD_MS;
  }

  /**
   * Check if API data contains real values
   * @param {Object} chartData - Chart data from API
   * @returns {boolean} - True if data has real values
   */
  hasRealApiData(chartData) {
    if (!chartData || !chartData.frames) {
      return false;
    }

    const frames = Object.values(chartData.frames);
    if (frames.length === 0) {
      return false;
    }

    // Check if at least one frame has meaningful data
    for (const frame of frames) {
      if (!frame.series || frame.series.length === 0) {
        continue;
      }

      const hasNonZero = frame.series.some((point) => point.v > 0);
      if (hasNonZero) {
        const values = frame.series.map((point) => point.v);
        const uniqueValues = new Set(values);

        if (uniqueValues.size > 2 || (uniqueValues.size === 2 && hasNonZero)) {
          return true;
        }
      }
    }

    if (chartData.current > 0) {
      return true;
    }

    return false;
  }

  /**
   * Enforce maximum cache size
   */
  enforceMaxCacheSize() {
    if (this.cache.size <= this.MAX_CACHE_SIZE) {
      return;
    }

    let oldestKey = null;
    let oldestTime = Infinity;

    for (const [key, value] of this.cache.entries()) {
      if (value.lastUpdate < oldestTime) {
        oldestTime = value.lastUpdate;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.cache.delete(oldestKey);
    }
  }

  /**
   * Clear cache for a specific token
   * @param {string} tokenAddress - Token address
   */
  clearCache(tokenAddress) {
    this.cache.delete(tokenAddress);
  }

  /**
   * Clear all cache
   */
  clearAllCache() {
    const size = this.cache.size;
    this.cache.clear();
    logger.info(`Cleared all cache (${size} entries)`);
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
      cacheSize: this.cache.size,
      maxCacheSize: this.MAX_CACHE_SIZE,
      staleThresholdMs: this.STALE_THRESHOLD_MS,
      cacheHits: this.stats.cacheHits,
      cacheMisses: this.stats.cacheMisses,
      hitRate: `${hitRate}%`,
      apiCalls: this.stats.apiCalls,
      websocketUpdates: this.stats.websocketUpdates,
      manualTrackingActive: this.stats.manualTrackingActive,
    };
  }

  /**
   * Format number with K/M/B suffix
   * @param {number} n - Number to format
   * @returns {string} - Formatted string
   */
  formatNumber(n) {
    const abs = Math.abs(n);
    const one = (x) => Number(x.toFixed(1));
    const strip = (s) => s.replace(/\.0([KMB])$/, "$1");
    if (abs >= 1e9) return strip(`${one(n / 1e9)}B`);
    if (abs >= 1e6) return strip(`${one(n / 1e6)}M`);
    if (abs >= 1e3) return strip(`${one(n / 1e3)}K`);
    return `${n}`;
  }

  /**
   * Format percentage
   * @param {number} x - Percentage value
   * @returns {string} - Formatted string
   */
  formatPct1(x) {
    return `${(Math.round(x * 10) / 10).toFixed(1)}%`;
  }

  /**
   * Build chart data from manually tracked data points
   * @param {string} tokenAddress - Token address
   * @param {Object} cached - Cached data with trackedData
   * @returns {Object} - Chart data structure
   */
  buildChartFromTrackedData(tokenAddress, cached) {
    if (!cached.trackedData || cached.trackedData.length === 0) {
      return {
        current: cached.holdersCount || 0,
        currentFmt: this.formatNumber(cached.holdersCount || 0),
        frames: {},
      };
    }

    const now = Math.floor(Date.now() / 1000);
    const trackedData = cached.trackedData;
    const currentCount = cached.holdersCount || 0;

    // Frame specifications
    const FRAMES = {
      "1M": { windowSec: 10 * 60, bucketSec: 60 },
      "5M": { windowSec: 50 * 60, bucketSec: 5 * 60 },
      "15M": { windowSec: 150 * 60, bucketSec: 15 * 60 },
      "1H": { windowSec: 10 * 3600, bucketSec: 3600 },
      "4H": { windowSec: 40 * 3600, bucketSec: 4 * 3600 },
      "1D": { windowSec: 10 * 86400, bucketSec: 86400 },
      "7D": { windowSec: 7 * 86400, bucketSec: Math.round((7 * 86400) / 10) },
      "30D": { windowSec: 30 * 86400, bucketSec: 3 * 86400 },
    };

    const makeLabels = {
      "1M": () =>
        Array.from({ length: 10 }, (_, k) => (9 - k ? `${9 - k}m` : "now")),
      "5M": () =>
        Array.from({ length: 10 }, (_, k) =>
          9 - k ? `${(9 - k) * 5}m` : "now"
        ),
      "15M": () =>
        Array.from({ length: 10 }, (_, k) =>
          9 - k ? `${(9 - k) * 15}m` : "now"
        ),
      "1H": () =>
        Array.from({ length: 10 }, (_, k) => (9 - k ? `${9 - k}h` : "now")),
      "4H": () =>
        Array.from({ length: 10 }, (_, k) =>
          9 - k ? `${(9 - k) * 4}h` : "now"
        ),
      "1D": () =>
        Array.from({ length: 10 }, (_, k) => (9 - k ? `${9 - k}d` : "now")),
      "7D": () =>
        Array.from({ length: 10 }, (_, k) =>
          9 - k ? `${(((9 - k) * 7) / 10).toFixed(1)}d` : "now"
        ),
      "30D": () =>
        Array.from({ length: 10 }, (_, k) =>
          9 - k ? `${(9 - k) * 3}d` : "now"
        ),
    };

    const frames = {};
    const tokenAge = trackedData.length > 0 ? now - trackedData[0].time : 0;
    const allFrames = ["1M", "5M", "15M", "1H", "4H", "1D", "7D", "30D"];

    // Build frames from tracked data
    for (const frameKey of allFrames) {
      const spec = FRAMES[frameKey];
      const labels = makeLabels[frameKey]();
      const toAligned = Math.floor(now / spec.bucketSec) * spec.bucketSec;
      const from = toAligned - spec.windowSec;

      const requiredAge = {
        "1M": 0,
        "5M": 5 * 60,
        "15M": 15 * 60,
        "1H": 3600,
        "4H": 4 * 3600,
        "1D": 86400,
        "7D": 7 * 86400,
        "30D": 30 * 86400,
      };

      const isTokenOldEnough = tokenAge >= requiredAge[frameKey];
      const buckets = new Array(10).fill(null);

      if (!isTokenOldEnough) {
        // Token too young - fill with current value
        for (let b = 0; b < 10; b++) {
          const bStart = from + b * spec.bucketSec;
          buckets[b] = { holders: Math.floor(currentCount), time: bStart };
        }
      } else {
        // Token old enough - use tracked data
        for (let b = 0; b < 10; b++) {
          const bStart = from + b * spec.bucketSec;
          const bEnd = bStart + spec.bucketSec;

          let lastInBucket = null;
          for (const point of trackedData) {
            if (point.time >= bStart && point.time < bEnd) {
              lastInBucket = point;
            }
          }

          if (!lastInBucket && b > 0 && buckets[b - 1]) {
            buckets[b] = { holders: buckets[b - 1].holders, time: bStart };
          } else if (lastInBucket) {
            buckets[b] = {
              holders: Math.floor(lastInBucket.holders),
              time: bStart,
            };
          } else if (trackedData.length > 0) {
            buckets[b] = {
              holders: Math.floor(trackedData[0].holders),
              time: bStart,
            };
          } else {
            buckets[b] = { holders: 0, time: bStart };
          }
        }
      }

      // Build series from buckets
      const series = buckets.map((bucket, idx) => ({
        t: bucket.time,
        v: Math.floor(bucket.holders),
        vFmt: this.formatNumber(Math.floor(bucket.holders)),
        label: labels[idx],
      }));

      const firstValue = series[0].v;
      const lastValue = series[series.length - 1].v;
      const change = lastValue - firstValue;
      const changePct = firstValue !== 0 ? (change / firstValue) * 100 : 0;

      frames[frameKey] = {
        label: frameKey,
        now: Math.floor(currentCount),
        nowFmt: this.formatNumber(Math.floor(currentCount)),
        change: Math.floor(change),
        changeFmt:
          (change >= 0 ? "+" : "") + this.formatNumber(Math.floor(change)),
        changePct: isFinite(changePct) ? changePct : 0,
        changePctFmt: (changePct >= 0 ? "+" : "") + this.formatPct1(changePct),
        series,
      };
    }

    return {
      current: Math.floor(currentCount),
      currentFmt: this.formatNumber(Math.floor(currentCount)),
      frames,
    };
  }
}

// Singleton instance
const holdersCacheManager = new HoldersCacheManager();

module.exports = holdersCacheManager;
