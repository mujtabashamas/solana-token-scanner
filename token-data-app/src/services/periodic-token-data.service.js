// All imports at the top
const tokenStreamManager = require("./token-stream-manager.service");
const tokenScannerEvents = require("./event-emitter.service");
const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const tokenService = require("./token.service");
const { AppDataSource } = require("./postgres.service");
const Token = require("../entities/token.entity");
const { createLogger } = require("../utils/logger");

const logger = createLogger("PERIODIC-TOKEN-DATA");

// Initialize Solana Tracker client
const client = new Client({
  apiKey: CONFIG.SOL_TRACKER_API_KEY,
});

/**
 * Periodic Token Data Service
 *
 * Fetches detailed holders and top traders data when holders count changes
 * This service is event-driven and only fetches data when needed:
 * - Token holders list (detailed)
 * - Top 100 traders
 *
 * Triggered by: holdersChanged event from WebSocket updater
 */
class PeriodicTokenDataService {
  constructor() {
    this.isRunning = false;
    this.activeTokens = new Set(); // Track which tokens we're monitoring
    this.activeFetches = new Map(); // Track ongoing fetches per token to prevent duplicates

    // Statistics
    this.stats = {
      activeTokens: 0,
      totalUpdates: 0,
      successfulUpdates: 0,
      failedUpdates: 0,
      lastUpdateTime: null,
      averageUpdateTime: 0,
      holdersDataFetches: 0,
      topTradersFetches: 0,
      concurrentFetches: 0,
      maxConcurrentFetches: 0,
      skippedDuplicates: 0,
    };

    logger.info("Periodic Token Data Service initialized");
  }

  /**
   * Start the periodic update service
   */
  start() {
    if (this.isRunning) {
      logger.warn("Service already running");
      return;
    }

    this.isRunning = true;

    // Listen for holders change events
    this.setupEventListeners();

    // Start monitoring active tokens
    this.startTokenMonitoring();

    // Start stats logging
    this.startStatsLogging();

    logger.info("Service started - listening for holders changes");
  }

  /**
   * Setup event listeners
   */
  setupEventListeners() {
    // Listen for holders changed events
    tokenScannerEvents.on("holdersChanged", (data) => {
      if (!this.isRunning) return;

      const { tokenAddress, holdersCount } = data;

      logger.debug("🔔 HOLDERS CHANGED EVENT RECEIVED", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        holdersCount,
      });

      // Fire and forget - don't block other tokens
      // Each token's API call runs independently in parallel
      this.fetchHoldersAndTradersData(tokenAddress).catch((error) => {
        logger.error("Error in background fetch", error, {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
        });
      });
    });

    logger.info(
      "Event listeners setup complete - listening for holdersChanged events"
    );
  }

  /**
   * Stop the periodic update service
   */
  stop() {
    if (!this.isRunning) {
      return;
    }

    this.isRunning = false;

    // Remove event listeners
    tokenScannerEvents.removeAllListeners("holdersChanged");

    this.activeTokens.clear();
    this.stats.activeTokens = 0;

    logger.info("Service stopped");
  }

  /**
   * Start monitoring active tokens and manage update intervals
   */
  startTokenMonitoring() {
    // Check for new/removed tokens every 15 seconds
    setInterval(() => {
      if (!this.isRunning) return;

      this.syncWithActiveTokens();
    }, 15000);

    logger.info("Token monitoring started");
  }

  /**
   * Sync active tokens with stream manager
   */
  async syncWithActiveTokens() {
    try {
      const streamActiveTokens = tokenStreamManager.getActiveTokens();
      const previousSize = this.activeTokens.size;

      // Update our active tokens set
      this.activeTokens = new Set(streamActiveTokens);
      this.stats.activeTokens = this.activeTokens.size;

      const change = this.activeTokens.size - previousSize;
      if (change !== 0) {
        logger.info("Active tokens synced", {
          activeTokens: this.stats.activeTokens,
          change: change > 0 ? `+${change}` : change,
        });
      }
    } catch (error) {
      logger.error("Error syncing with active tokens", error);
    }
  }

  /**
   * Fetch holders and top traders data for a token
   * @param {string} tokenAddress - Token address
   */
  async fetchHoldersAndTradersData(tokenAddress) {
    // Check if already fetching for this token (prevent duplicate concurrent requests)
    if (this.activeFetches.has(tokenAddress)) {
      logger.info("⏭️ Skipping duplicate fetch (already in progress)", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });
      this.stats.skippedDuplicates++;
      return;
    }

    // Mark as active
    this.activeFetches.set(tokenAddress, Date.now());
    this.stats.concurrentFetches++;
    if (this.stats.concurrentFetches > this.stats.maxConcurrentFetches) {
      this.stats.maxConcurrentFetches = this.stats.concurrentFetches;
    }

    const startTime = Date.now();

    try {
      // Fetch holders and top traders in parallel
      const [holdersResult, topTradersResult] = await Promise.all([
        this.fetchHoldersData(tokenAddress),
        this.fetchTopTradersData(tokenAddress),
      ]);

      const updateTime = Date.now() - startTime;
      this.updateAverageTime(updateTime);

      logger.info("✅ Fetched holders and traders data", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        holdersCount: holdersResult?.length || 0,
        tradersCount: topTradersResult?.length || 0,
        timeMs: updateTime,
        concurrent: this.stats.concurrentFetches,
      });

      // Emit events with the fetched data
      if (holdersResult) {
        logger.info("📤 Emitting holdersListUpdate event", {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
          count: holdersResult.length,
        });
        tokenScannerEvents.emitTokenUpdate({
          tokenAddress,
          type: "holdersListUpdate",
          data: holdersResult,
        });
      }

      if (topTradersResult) {
        logger.info("📤 Emitting topTradersUpdate event", {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
          count: topTradersResult.length,
        });
        tokenScannerEvents.emitTokenUpdate({
          tokenAddress,
          type: "topTradersUpdate",
          data: topTradersResult,
        });
      }

      this.stats.successfulUpdates++;
    } catch (error) {
      this.stats.failedUpdates++;
      logger.error("Error fetching holders and traders data", error, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });
    } finally {
      // Remove from active fetches
      this.activeFetches.delete(tokenAddress);
      this.stats.concurrentFetches--;
      this.stats.totalUpdates++;
      this.stats.lastUpdateTime = Date.now();
    }
  }

  /**
   * Fetch holders data for a token
   * @param {string} tokenAddress - Token address
   * @returns {Array|null} - Holders array or null
   */
  async fetchHoldersData(tokenAddress) {
    try {
      const result = await client.getTokenHolders(tokenAddress);
      this.stats.holdersDataFetches++;

      if (Array.isArray(result)) {
        return result;
      } else if (result && (result.accounts || result.data)) {
        return result.accounts || result.data;
      }

      return result;
    } catch (error) {
      logger.error("Error fetching holders", error, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });
      return null;
    }
  }

  /**
   * Fetch top traders data for a token
   * @param {string} tokenAddress - Token address
   * @returns {Array|null} - Top traders array or null
   */
  async fetchTopTradersData(tokenAddress) {
    try {
      const result = await client.getTokenTopTraders(tokenAddress);
      this.stats.topTradersFetches++;

      if (Array.isArray(result)) {
        return result;
      } else if (result && (result.traders || result.accounts || result.data)) {
        return result.traders || result.accounts || result.data;
      }

      return result;
    } catch (error) {
      logger.error("Error fetching top traders", error, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });
      return null;
    }
  }

  /**
   * Update average update time
   * @param {number} newTime - New update time in milliseconds
   */
  updateAverageTime(newTime) {
    if (this.stats.averageUpdateTime === 0) {
      this.stats.averageUpdateTime = newTime;
    } else {
      // Simple moving average
      this.stats.averageUpdateTime =
        this.stats.averageUpdateTime * 0.7 + newTime * 0.3;
    }
  }

  /**
   * Start periodic statistics logging
   */
  startStatsLogging() {
    setInterval(() => {
      if (!this.isRunning) return;

      const successRate =
        this.stats.totalUpdates > 0
          ? (
              (this.stats.successfulUpdates / this.stats.totalUpdates) *
              100
            ).toFixed(1)
          : 0;

      logger.info("Periodic Token Data Stats", {
        activeTokens: this.stats.activeTokens,
        totalUpdates: this.stats.totalUpdates,
        holdersDataFetches: this.stats.holdersDataFetches,
        topTradersFetches: this.stats.topTradersFetches,
        successRate: `${successRate}%`,
        averageTime: `${Math.round(this.stats.averageUpdateTime)}ms`,
        failedUpdates: this.stats.failedUpdates,
        currentConcurrent: this.stats.concurrentFetches,
        maxConcurrent: this.stats.maxConcurrentFetches,
        skippedDuplicates: this.stats.skippedDuplicates,
      });
    }, 60000); // Every minute
  }

  /**
   * Get current statistics
   * @returns {Object} - Current statistics
   */
  getStats() {
    return {
      ...this.stats,
      isRunning: this.isRunning,
      activeTokensList: Array.from(this.activeTokens),
    };
  }

  /**
   * Manually trigger holders and traders data fetch for a specific token
   * @param {string} tokenAddress - Token address
   */
  async triggerUpdate(tokenAddress) {
    if (!this.isRunning) {
      throw new Error("Service is not running");
    }

    logger.info("Manual update triggered", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
    });

    await this.fetchHoldersAndTradersData(tokenAddress);
  }
}

// Export singleton instance
const periodicTokenDataService = new PeriodicTokenDataService();
module.exports = periodicTokenDataService;
