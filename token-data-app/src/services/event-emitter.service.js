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
        error: this.listenerCount("error"),
      },
    };
  }
}

// Export singleton instance
const tokenScannerEvents = new TokenScannerEvents();
module.exports = tokenScannerEvents;
