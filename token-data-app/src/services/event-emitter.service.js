const { EventEmitter } = require("events");

/**
 * Centralized Event Emitter for Token Scanner WebSocket Events
 * Handles communication between token data requests and WebSocket clients
 */
class TokenScannerEvents extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(100); // Allow many listeners for different tokens

    // Track event statistics
    this.stats = {
      tokenDataRequests: 0,
      tokenUpdates: 0,
      errors: 0,
      lastActivity: null,
    };

    // Log important events
    this.on("tokenDataRequest", (data) => {
      this.stats.tokenDataRequests++;
      this.stats.lastActivity = Date.now();
      // console.log(
      //   `[TOKEN-SCANNER-EVENTS] Token data requested: ${data.tokenAddress?.slice(
      //     0,
      //     8
      //   )}...`
      // );
    });

    this.on("tokenUpdate", (data) => {
      this.stats.tokenUpdates++;
      this.stats.lastActivity = Date.now();
      // console.log(
      //   `[TOKEN-SCANNER-EVENTS] Token update emitted: ${data.tokenAddress?.slice(
      //     0,
      //     8
      //   )}...`
      // );
    });

    this.on("error", (error) => {
      this.stats.errors++;
      this.stats.lastActivity = Date.now();
      console.error("[TOKEN-SCANNER-EVENTS] Error emitted:", error);
    });
  }

  /**
   * Emit token data request event
   * @param {Object} data - Token request data
   */
  emitTokenDataRequest(data) {
    this.emit("tokenDataRequest", data);
  }

  /**
   * Emit token update event
   * @param {Object} data - Updated token data
   */
  emitTokenUpdate(data) {
    this.emit("tokenUpdate", data);
  }

  /**
   * Emit service status event
   * @param {Object} statusData - Service status information
   */
  emitServiceStatus(statusData) {
    this.emit("serviceStatus", statusData);
  }

  /**
   * Emit error event
   * @param {string} service - Service name where error occurred
   * @param {Error} error - Error object
   * @param {Object} context - Additional context
   */
  emitError(service, error, context = {}) {
    this.emit("error", {
      service,
      error,
      context,
      timestamp: Date.now(),
    });
  }

  /**
   * Emit watchlist price update event
   * @param {Object} data - Price update data with userIds
   */
  emitWatchlistPriceUpdate(data) {
    this.emit("watchlistPriceUpdate", data);
  }

  /**
   * Emit SOL price update event
   * @param {Object} data - SOL price data
   */
  emitSolPrice(data) {
    this.emit("solPrice", data);
  }

  /**
   * Emit holders changed event (triggers detailed data fetch)
   * @param {Object} data - Holders change data { tokenAddress, holdersCount }
   */
  emitHoldersChanged(data) {
    this.emit("holdersChanged", data);
  }

  /**
   * Emit token alert event
   * @param {Object} data - Alert data { tokenAddress, alertType, severity, data }
   */
  emitTokenAlert(data) {
    this.emit("tokenAlert", data);
  }

  /**
   * Emit migration event (token graduated from bonding curve)
   * @param {Object} data - Migration data { tokenAddress, previousMarket, newMarket }
   */
  emitMigration(data) {
    this.emit("migration", data);
  }

  /**
   * Emit liquidity alert event
   * @param {Object} data - Liquidity alert data { tokenAddress, liquidity, severity }
   */
  emitLiquidityAlert(data) {
    this.emit("liquidityAlert", data);
  }

  /**
   * Emit risk alert event
   * @param {Object} data - Risk alert data { tokenAddress, riskType, severity }
   */
  emitRiskAlert(data) {
    this.emit("riskAlert", data);
  }

  /**
   * Emit whale activity event
   * @param {Object} data - Whale activity data { tokenAddress, type, amount, wallet }
   */
  emitWhaleActivity(data) {
    this.emit("whaleActivity", data);
  }

  // ============================================================================
  // SCANNER FINDING EVENTS
  // These events are emitted when scanner modules detect significant findings
  // ============================================================================

  /**
   * Emit sniper detected event
   * @param {Object} data - { tokenAddress, wallet, delayMs, amount, holdingPct, source }
   */
  emitSniperDetected(data) {
    this.emit("sniperDetected", {
      ...data,
      timestamp: Date.now(),
      eventType: "sniperDetected",
    });
  }

  /**
   * Emit insider detected event
   * @param {Object} data - { tokenAddress, wallet, holdingPct, amount, source }
   */
  emitInsiderDetected(data) {
    this.emit("insiderDetected", {
      ...data,
      timestamp: Date.now(),
      eventType: "insiderDetected",
    });
  }

  /**
   * Emit bundle detected event
   * @param {Object} data - { tokenAddress, bundleId, walletCount, totalHoldingPct, source }
   */
  emitBundleDetected(data) {
    this.emit("bundleDetected", {
      ...data,
      timestamp: Date.now(),
      eventType: "bundleDetected",
    });
  }

  /**
   * Emit bubblemaps cluster detected event
   * @param {Object} data - { tokenAddress, clusterRisk, totalRisk, clusters, source }
   */
  emitBubblemapsCluster(data) {
    this.emit("bubblemapsCluster", {
      ...data,
      timestamp: Date.now(),
      eventType: "bubblemapsCluster",
    });
  }

  /**
   * Emit fresh wallet detected event
   * @param {Object} data - { tokenAddress, wallet, walletAgeDays, holdingPct, source }
   */
  emitFreshWalletDetected(data) {
    this.emit("freshWalletDetected", {
      ...data,
      timestamp: Date.now(),
      eventType: "freshWalletDetected",
    });
  }

  /**
   * Emit whale wallet detected event
   * @param {Object} data - { tokenAddress, wallet, holdingPct, balanceUsd, source }
   */
  emitWhaleWalletDetected(data) {
    this.emit("whaleWalletDetected", {
      ...data,
      timestamp: Date.now(),
      eventType: "whaleWalletDetected",
    });
  }

  /**
   * Emit KOL wallet detected event
   * @param {Object} data - { tokenAddress, wallet, kolName, holdingPct, source }
   */
  emitKolWalletDetected(data) {
    this.emit("kolWalletDetected", {
      ...data,
      timestamp: Date.now(),
      eventType: "kolWalletDetected",
    });
  }

  /**
   * Emit tracked wallet detected event
   * @param {Object} data - { tokenAddress, wallet, label, holdingPct, source }
   */
  emitTrackedWalletDetected(data) {
    this.emit("trackedWalletDetected", {
      ...data,
      timestamp: Date.now(),
      eventType: "trackedWalletDetected",
    });
  }

  /**
   * Emit early buyer detected event
   * @param {Object} data - { tokenAddress, wallet, buySignature, status, pnlPercent, source }
   */
  emitEarlyBuyerDetected(data) {
    this.emit("earlyBuyerDetected", {
      ...data,
      timestamp: Date.now(),
      eventType: "earlyBuyerDetected",
    });
  }

  /**
   * Emit dev history alert event (previous rugs, etc.)
   * @param {Object} data - { tokenAddress, devAddress, rugCount, totalTokens, source }
   */
  emitDevHistoryAlert(data) {
    this.emit("devHistoryAlert", {
      ...data,
      timestamp: Date.now(),
      eventType: "devHistoryAlert",
    });
  }

  /**
   * Emit similar token alert event
   * @param {Object} data - { tokenAddress, similarTokens, ruggedCount, source }
   */
  emitSimilarTokenAlert(data) {
    this.emit("similarTokenAlert", {
      ...data,
      timestamp: Date.now(),
      eventType: "similarTokenAlert",
    });
  }

  /**
   * Emit combined scanner findings summary
   * @param {Object} data - { tokenAddress, findings, riskScore, source }
   */
  emitScannerFindings(data) {
    this.emit("scannerFindings", {
      ...data,
      timestamp: Date.now(),
      eventType: "scannerFindings",
    });
  }

  /**
   * Get event statistics
   * @returns {Object} Current statistics
   */
  getStats() {
    return {
      ...this.stats,
      listeners: {
        tokenDataRequest: this.listenerCount("tokenDataRequest"),
        tokenUpdate: this.listenerCount("tokenUpdate"),
        serviceStatus: this.listenerCount("serviceStatus"),
        watchlistPriceUpdate: this.listenerCount("watchlistPriceUpdate"),
        solPrice: this.listenerCount("solPrice"),
        holdersChanged: this.listenerCount("holdersChanged"),
        tokenAlert: this.listenerCount("tokenAlert"),
        migration: this.listenerCount("migration"),
        liquidityAlert: this.listenerCount("liquidityAlert"),
        riskAlert: this.listenerCount("riskAlert"),
        whaleActivity: this.listenerCount("whaleActivity"),
        // Scanner finding events
        sniperDetected: this.listenerCount("sniperDetected"),
        insiderDetected: this.listenerCount("insiderDetected"),
        bundleDetected: this.listenerCount("bundleDetected"),
        bubblemapsCluster: this.listenerCount("bubblemapsCluster"),
        freshWalletDetected: this.listenerCount("freshWalletDetected"),
        whaleWalletDetected: this.listenerCount("whaleWalletDetected"),
        kolWalletDetected: this.listenerCount("kolWalletDetected"),
        trackedWalletDetected: this.listenerCount("trackedWalletDetected"),
        earlyBuyerDetected: this.listenerCount("earlyBuyerDetected"),
        devHistoryAlert: this.listenerCount("devHistoryAlert"),
        similarTokenAlert: this.listenerCount("similarTokenAlert"),
        scannerFindings: this.listenerCount("scannerFindings"),
        error: this.listenerCount("error"),
      },
    };
  }
}

// Export singleton instance
const tokenScannerEvents = new TokenScannerEvents();
module.exports = tokenScannerEvents;
