const axios = require("axios");
const CONFIG = require("../config");
const tokenScannerEvents = require("./event-emitter.service");

/**
 * SOL Price Service
 * Fetches SOL price every second and broadcasts to all connected clients
 */
class SolPriceService {
  constructor() {
    this.isRunning = false;
    this.interval = null;
    this.lastPrice = null;
    this.stats = {
      totalFetches: 0,
      successfulFetches: 0,
      failedFetches: 0,
      lastFetchTime: null,
      lastError: null,
    };

    // Jupiter API configuration
    this.inputMint = "So11111111111111111111111111111111111111112"; // SOL
    this.outputMint = "11111111111111111111111111111111"; // USDC
    this.amount = "1000000000"; // 1 SOL in lamports
    this.slippageBps = "50"; // 0.5%

    // console.log("[SOL-PRICE-SERVICE] Service initialized");
  }

  /**
   * Start fetching SOL price every second
   */
  start() {
    if (this.isRunning) {
      // console.log("[SOL-PRICE-SERVICE] Already running");
      return;
    }

    // console.log("[SOL-PRICE-SERVICE] 🚀 Started (1s interval)");
    this.isRunning = true;

    // Fetch immediately
    this.fetchAndBroadcastPrice();

    // Then fetch every second
    this.interval = setInterval(() => {
      this.fetchAndBroadcastPrice();
    }, 1000); // 1 second
  }

  /**
   * Stop fetching SOL price
   */
  stop() {
    if (!this.isRunning) {
      // console.log("[SOL-PRICE-SERVICE] Not running");
      return;
    }

    // console.log("[SOL-PRICE-SERVICE] ⏹️  Stopped");
    this.isRunning = false;

    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  /**
   * Fetch SOL price from Jupiter API and broadcast to clients
   */
  async fetchAndBroadcastPrice() {
    try {
      this.stats.totalFetches++;

      const token = CONFIG.RPCFAST_X_TOKEN;

      if (!token) {
        console.error("[SOL-PRICE-SERVICE] RPCFAST_X_TOKEN not configured");
        this.stats.failedFetches++;
        this.stats.lastError = "RPCFAST_X_TOKEN not configured";
        return;
      }

      const url = `https://example.com/quote?inputMint=${this.inputMint}&outputMint=${this.outputMint}&amount=${this.amount}&slippageBps=${this.slippageBps}&restrictIntermediateTokens=true`;

      const response = await axios.get(url, {
        headers: {
          "X-TOKEN": token,
        },
        timeout: 5000, // 5 second timeout
      });

      // Store last price
      this.lastPrice = response.data;
      this.stats.successfulFetches++;
      this.stats.lastFetchTime = Date.now();
      this.stats.lastError = null;

      // Broadcast to all clients via event emitter
      tokenScannerEvents.emitSolPrice({
        type: "sol-price",
        data: response.data,
        timestamp: Date.now(),
      });

      // Analytics: Log every 60 seconds (60 fetches)
      if (this.stats.totalFetches % 60 === 0) {
        const successRate = ((this.stats.successfulFetches / this.stats.totalFetches) * 100).toFixed(1);
        // console.log(
        //   `[SOL-PRICE-SERVICE] 📊 Analytics: ${this.stats.totalFetches} fetches | ${successRate}% success | ${this.stats.failedFetches} errors`
        // );
      }
    } catch (error) {
      this.stats.failedFetches++;
      this.stats.lastError = error.message;

      // Log errors only on first error, then every 30th error
      if (this.stats.failedFetches === 1 || this.stats.failedFetches % 30 === 0) {
        console.error(
          `[SOL-PRICE-SERVICE] ❌ Error: ${error.message} (${this.stats.failedFetches} total errors)`
        );
      }
    }
  }

  /**
   * Get service statistics
   * @returns {Object} - Service statistics
   */
  getStats() {
    return {
      isRunning: this.isRunning,
      ...this.stats,
      lastPrice: this.lastPrice,
    };
  }

  /**
   * Get last SOL price
   * @returns {Object|null} - Last fetched price data
   */
  getLastPrice() {
    return this.lastPrice;
  }
}

// Create singleton instance
const solPriceService = new SolPriceService();

module.exports = solPriceService;

