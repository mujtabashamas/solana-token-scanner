/**
 * Scanner Metrics Service
 * 
 * Tracks performance metrics, API usage, and provides health monitoring
 * for the token scanner system.
 * 
 * Features:
 * - API call rate limiting (Helius, SolanaTracker)
 * - Scan metrics (duration, success/failure rates)
 * - Module-level performance tracking
 * - Health check endpoint data
 */

const { createLogger } = require("../utils/logger");
const CONFIG = require("../config");

const logger = createLogger("SCANNER-METRICS");

// ============================================================================
// CONFIGURATION (from centralized config)
// ============================================================================

const METRICS_CONFIG = {
  RATE_LIMITS: CONFIG.SCANNER.METRICS.RATE_LIMITS,
  RATE_WINDOW: CONFIG.SCANNER.METRICS.RATE_WINDOW,
  METRICS_RETENTION: CONFIG.SCANNER.METRICS.METRICS_RETENTION,
  CLEANUP_INTERVAL: CONFIG.SCANNER.METRICS.CLEANUP_INTERVAL,
  RETRY: {
    maxRetries: CONFIG.SCANNER.METRICS.MAX_RETRIES,
    baseDelay: CONFIG.SCANNER.METRICS.RETRY_BASE_DELAY,
    maxDelay: CONFIG.SCANNER.METRICS.RETRY_MAX_DELAY,
  },
};

// ============================================================================
// RATE LIMITER CLASS
// ============================================================================

/**
 * Sliding window rate limiter
 * Tracks API calls and enforces rate limits
 */
class RateLimiter {
  constructor(name, maxRequests, windowMs = METRICS_CONFIG.RATE_WINDOW) {
    this.name = name;
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.requests = []; // Array of timestamps
    this.waitQueue = []; // Pending requests waiting for capacity
  }
  
  /**
   * Check if a request can be made
   * @returns {boolean} - True if request is allowed
   */
  canRequest() {
    this.cleanup();
    return this.requests.length < this.maxRequests;
  }
  
  /**
   * Get current request count in window
   * @returns {number} - Number of requests in current window
   */
  getCount() {
    this.cleanup();
    return this.requests.length;
  }
  
  /**
   * Get remaining capacity
   * @returns {number} - Remaining requests allowed
   */
  getRemaining() {
    this.cleanup();
    return Math.max(0, this.maxRequests - this.requests.length);
  }
  
  /**
   * Get time until next slot is available (ms)
   * @returns {number} - Milliseconds until capacity is available
   */
  getWaitTime() {
    if (this.canRequest()) return 0;
    
    const now = Date.now();
    const oldestRequest = this.requests[0];
    return Math.max(0, (oldestRequest + this.windowMs) - now);
  }
  
  /**
   * Record a request
   * @returns {boolean} - True if request was recorded (within limit)
   */
  recordRequest() {
    this.cleanup();
    
    if (this.requests.length >= this.maxRequests) {
      return false;
    }
    
    this.requests.push(Date.now());
    return true;
  }
  
  /**
   * Wait for capacity and then record request
   * @returns {Promise<boolean>} - Resolves when request is allowed
   */
  async waitAndRecord() {
    const waitTime = this.getWaitTime();
    
    if (waitTime > 0) {
      logger.debug(`Rate limiter ${this.name}: waiting ${waitTime}ms for capacity`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
    
    return this.recordRequest();
  }
  
  /**
   * Clean up old requests outside the window
   */
  cleanup() {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    this.requests = this.requests.filter(ts => ts > cutoff);
  }
  
  /**
   * Get statistics
   * @returns {object} - Rate limiter stats
   */
  getStats() {
    this.cleanup();
    return {
      name: this.name,
      maxRequests: this.maxRequests,
      windowMs: this.windowMs,
      currentCount: this.requests.length,
      remaining: this.getRemaining(),
      waitTime: this.getWaitTime(),
      utilizationPercent: Math.round((this.requests.length / this.maxRequests) * 100),
    };
  }
}

// ============================================================================
// SCANNER METRICS CLASS
// ============================================================================

class ScannerMetrics {
  constructor() {
    // Rate limiters for different APIs
    this.rateLimiters = {
      helius: new RateLimiter("helius", METRICS_CONFIG.RATE_LIMITS.helius),
      solanatracker: new RateLimiter("solanatracker", METRICS_CONFIG.RATE_LIMITS.solanatracker),
      default: new RateLimiter("default", METRICS_CONFIG.RATE_LIMITS.default),
    };
    
    // Scan metrics
    this.scanMetrics = {
      total: 0,
      successful: 0,
      failed: 0,
      cached: 0,
      rateLimited: 0,
      inProgress: 0,
    };
    
    // Module-level metrics
    this.moduleMetrics = new Map(); // moduleName -> { calls, successes, failures, totalDuration, avgDuration }
    
    // Recent scans for calculating rates
    this.recentScans = []; // Array of { timestamp, tokenAddress, duration, status }
    
    // API call tracking
    this.apiCalls = {
      helius: { total: 0, successful: 0, failed: 0 },
      solanatracker: { total: 0, successful: 0, failed: 0 },
    };
    
    // Error tracking for dead letter queue
    this.failedTokens = new Map(); // tokenAddress -> { failCount, lastError, lastAttempt }
    
    // Cleanup interval
    this.cleanupInterval = null;
    
    // Start time for uptime calculation
    this.startTime = Date.now();
    
    this.startCleanup();
    
    logger.info("Scanner Metrics Service initialized", {
      rateLimits: METRICS_CONFIG.RATE_LIMITS,
      retryConfig: METRICS_CONFIG.RETRY,
    });
  }
  
  // ============================================================================
  // RATE LIMITING
  // ============================================================================
  
  /**
   * Get rate limiter for an API
   * @param {string} api - API name (helius, solanatracker, default)
   * @returns {RateLimiter} - Rate limiter instance
   */
  getRateLimiter(api = "default") {
    return this.rateLimiters[api] || this.rateLimiters.default;
  }
  
  /**
   * Check if API call is allowed
   * @param {string} api - API name
   * @returns {boolean} - True if call is allowed
   */
  canCallAPI(api = "default") {
    return this.getRateLimiter(api).canRequest();
  }
  
  /**
   * Record an API call
   * @param {string} api - API name
   * @param {boolean} success - Whether call was successful
   * @returns {boolean} - True if call was recorded (within limit)
   */
  recordAPICall(api = "default", success = true) {
    const limiter = this.getRateLimiter(api);
    const recorded = limiter.recordRequest();
    
    // Track in API calls
    if (this.apiCalls[api]) {
      this.apiCalls[api].total++;
      if (success) {
        this.apiCalls[api].successful++;
      } else {
        this.apiCalls[api].failed++;
      }
    }
    
    return recorded;
  }
  
  /**
   * Wait for API capacity and record call
   * @param {string} api - API name
   * @returns {Promise<boolean>} - Resolves when call is allowed
   */
  async waitForAPICapacity(api = "default") {
    return this.getRateLimiter(api).waitAndRecord();
  }
  
  /**
   * Wrap an async function with rate limiting
   * @param {string} api - API name
   * @param {Function} fn - Async function to wrap
   * @returns {Function} - Rate-limited function
   */
  withRateLimit(api, fn) {
    return async (...args) => {
      await this.waitForAPICapacity(api);
      try {
        const result = await fn(...args);
        this.recordAPICall(api, true);
        return result;
      } catch (error) {
        this.recordAPICall(api, false);
        throw error;
      }
    };
  }
  
  // ============================================================================
  // RETRY LOGIC
  // ============================================================================
  
  /**
   * Execute function with exponential backoff retry
   * @param {Function} fn - Async function to execute
   * @param {object} options - Retry options
   * @returns {Promise<any>} - Function result
   */
  async withRetry(fn, options = {}) {
    const {
      maxRetries = METRICS_CONFIG.RETRY.maxRetries,
      baseDelay = METRICS_CONFIG.RETRY.baseDelay,
      maxDelay = METRICS_CONFIG.RETRY.maxDelay,
      shouldRetry = (error) => true,
      onRetry = null,
    } = options;
    
    let lastError;
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error;
        
        if (attempt === maxRetries || !shouldRetry(error)) {
          throw error;
        }
        
        // Calculate delay with exponential backoff + jitter
        const delay = Math.min(
          baseDelay * Math.pow(2, attempt) + Math.random() * 1000,
          maxDelay
        );
        
        logger.debug(`Retry attempt ${attempt + 1}/${maxRetries} after ${delay}ms`, {
          error: error.message,
        });
        
        if (onRetry) {
          onRetry(attempt + 1, delay, error);
        }
        
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    throw lastError;
  }
  
  // ============================================================================
  // SCAN METRICS
  // ============================================================================
  
  /**
   * Record scan start
   * @param {string} tokenAddress - Token address
   */
  recordScanStart(tokenAddress) {
    this.scanMetrics.total++;
    this.scanMetrics.inProgress++;
  }
  
  /**
   * Record scan completion
   * @param {string} tokenAddress - Token address
   * @param {number} duration - Scan duration in ms
   * @param {string} status - Scan status (success, failed, cached)
   */
  recordScanEnd(tokenAddress, duration, status) {
    this.scanMetrics.inProgress = Math.max(0, this.scanMetrics.inProgress - 1);
    
    switch (status) {
      case "success":
        this.scanMetrics.successful++;
        // Clear from failed tokens if it was there
        this.failedTokens.delete(tokenAddress);
        break;
      case "failed":
        this.scanMetrics.failed++;
        this.trackFailedToken(tokenAddress, "Scan failed");
        break;
      case "cached":
        this.scanMetrics.cached++;
        break;
      case "rate_limited":
        this.scanMetrics.rateLimited++;
        break;
    }
    
    // Add to recent scans
    this.recentScans.push({
      timestamp: Date.now(),
      tokenAddress,
      duration,
      status,
    });
  }
  
  /**
   * Record module execution
   * @param {string} moduleName - Module name
   * @param {number} duration - Execution duration in ms
   * @param {boolean} success - Whether module succeeded
   */
  recordModuleExecution(moduleName, duration, success) {
    if (!this.moduleMetrics.has(moduleName)) {
      this.moduleMetrics.set(moduleName, {
        calls: 0,
        successes: 0,
        failures: 0,
        totalDuration: 0,
        minDuration: Infinity,
        maxDuration: 0,
      });
    }
    
    const metrics = this.moduleMetrics.get(moduleName);
    metrics.calls++;
    metrics.totalDuration += duration;
    metrics.minDuration = Math.min(metrics.minDuration, duration);
    metrics.maxDuration = Math.max(metrics.maxDuration, duration);
    
    if (success) {
      metrics.successes++;
    } else {
      metrics.failures++;
    }
  }
  
  /**
   * Track a failed token for potential retry or dead letter queue
   * @param {string} tokenAddress - Token address
   * @param {string} error - Error message
   */
  trackFailedToken(tokenAddress, error) {
    const existing = this.failedTokens.get(tokenAddress) || {
      failCount: 0,
      errors: [],
    };
    
    existing.failCount++;
    existing.lastError = error;
    existing.lastAttempt = Date.now();
    existing.errors.push({ timestamp: Date.now(), error });
    
    // Keep only last 5 errors
    if (existing.errors.length > 5) {
      existing.errors = existing.errors.slice(-5);
    }
    
    this.failedTokens.set(tokenAddress, existing);
    
    // Log if token has failed multiple times
    if (existing.failCount >= 3) {
      logger.warn(`Token ${tokenAddress.slice(0, 8)}... has failed ${existing.failCount} times`, {
        lastError: error,
      });
    }
  }
  
  /**
   * Get tokens that should be in dead letter queue
   * @param {number} minFailures - Minimum failure count
   * @returns {Array} - Array of failed token info
   */
  getDeadLetterTokens(minFailures = 3) {
    const deadLetterTokens = [];
    
    for (const [tokenAddress, info] of this.failedTokens.entries()) {
      if (info.failCount >= minFailures) {
        deadLetterTokens.push({
          tokenAddress,
          ...info,
        });
      }
    }
    
    return deadLetterTokens;
  }
  
  // ============================================================================
  // METRICS RETRIEVAL
  // ============================================================================
  
  /**
   * Get scan rate (scans per minute)
   * @param {number} windowMinutes - Window size in minutes
   * @returns {number} - Scans per minute
   */
  getScanRate(windowMinutes = 5) {
    const now = Date.now();
    const windowMs = windowMinutes * 60 * 1000;
    const recentCount = this.recentScans.filter(s => s.timestamp > now - windowMs).length;
    return Math.round((recentCount / windowMinutes) * 100) / 100;
  }
  
  /**
   * Get average scan duration
   * @param {number} recentCount - Number of recent scans to consider
   * @returns {number} - Average duration in ms
   */
  getAverageScanDuration(recentCount = 100) {
    const recent = this.recentScans.slice(-recentCount);
    if (recent.length === 0) return 0;
    
    const totalDuration = recent.reduce((sum, s) => sum + (s.duration || 0), 0);
    return Math.round(totalDuration / recent.length);
  }
  
  /**
   * Get module performance stats
   * @returns {object} - Module performance data
   */
  getModuleStats() {
    const stats = {};
    
    for (const [moduleName, metrics] of this.moduleMetrics.entries()) {
      stats[moduleName] = {
        calls: metrics.calls,
        successRate: metrics.calls > 0 
          ? Math.round((metrics.successes / metrics.calls) * 100) 
          : 0,
        avgDuration: metrics.calls > 0 
          ? Math.round(metrics.totalDuration / metrics.calls) 
          : 0,
        minDuration: metrics.minDuration === Infinity ? 0 : metrics.minDuration,
        maxDuration: metrics.maxDuration,
      };
    }
    
    return stats;
  }
  
  /**
   * Get rate limiter stats
   * @returns {object} - Rate limiter statistics
   */
  getRateLimiterStats() {
    const stats = {};
    
    for (const [name, limiter] of Object.entries(this.rateLimiters)) {
      stats[name] = limiter.getStats();
    }
    
    return stats;
  }
  
  /**
   * Get complete metrics summary
   * @returns {object} - Complete metrics
   */
  getMetrics() {
    return {
      uptime: Date.now() - this.startTime,
      uptimeFormatted: this.formatUptime(Date.now() - this.startTime),
      
      scans: {
        ...this.scanMetrics,
        successRate: this.scanMetrics.total > 0 
          ? Math.round((this.scanMetrics.successful / this.scanMetrics.total) * 100) 
          : 0,
        cacheHitRate: this.scanMetrics.total > 0 
          ? Math.round((this.scanMetrics.cached / this.scanMetrics.total) * 100) 
          : 0,
        scansPerMinute: this.getScanRate(5),
        avgDuration: this.getAverageScanDuration(),
      },
      
      modules: this.getModuleStats(),
      
      rateLimiters: this.getRateLimiterStats(),
      
      apiCalls: this.apiCalls,
      
      failedTokens: {
        total: this.failedTokens.size,
        deadLetter: this.getDeadLetterTokens().length,
      },
      
      memory: {
        recentScansCount: this.recentScans.length,
        failedTokensCount: this.failedTokens.size,
      },
    };
  }
  
  /**
   * Get health check data
   * @returns {object} - Health check response
   */
  getHealthCheck() {
    const metrics = this.getMetrics();
    
    // Determine health status
    let status = "healthy";
    const issues = [];
    
    // Check if too many scans are failing
    if (metrics.scans.successRate < 50 && metrics.scans.total > 10) {
      status = "degraded";
      issues.push(`Low success rate: ${metrics.scans.successRate}%`);
    }
    
    // Check if rate limiters are maxed out
    for (const [name, limiter] of Object.entries(metrics.rateLimiters)) {
      if (limiter.utilizationPercent > 90) {
        status = "degraded";
        issues.push(`${name} rate limiter at ${limiter.utilizationPercent}% capacity`);
      }
    }
    
    // Check for dead letter queue buildup
    if (metrics.failedTokens.deadLetter > 10) {
      status = "degraded";
      issues.push(`${metrics.failedTokens.deadLetter} tokens in dead letter queue`);
    }
    
    return {
      status,
      uptime: metrics.uptime,
      cacheHitRate: `${Math.round((this.scanMetrics.cached / Math.max(1, this.scanMetrics.total)) * 100)}%`,
      activeScans: metrics.scans.inProgress,
      issues,
      metrics: {
        scansInProgress: metrics.scans.inProgress,
        successRate: metrics.scans.successRate,
        scansPerMinute: metrics.scans.scansPerMinute,
        avgScanDuration: metrics.avgDuration,
      },
      timestamp: Date.now(),
    };
  }
  
  /**
   * Record an error
   * @param {string} type - Error type
   * @param {string} message - Error message
   */
  recordError(type, message) {
    this.trackFailedToken(type, message);
  }
  
  /**
   * Get rate limiter status for a specific API
   * @param {string} apiType - API type (helius, solanatracker, default)
   * @returns {object} - Rate limiter status
   */
  getRateLimiterStatus(apiType) {
    const limiter = this.rateLimiters[apiType] || this.rateLimiters.default;
    return limiter.getStats();
  }
  
  /**
   * Format uptime to human readable string
   * @param {number} ms - Uptime in milliseconds
   * @returns {string} - Formatted uptime
   */
  formatUptime(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (days > 0) return `${days}d ${hours % 24}h ${minutes % 60}m`;
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
    return `${seconds}s`;
  }
  
  // ============================================================================
  // CLEANUP
  // ============================================================================
  
  /**
   * Start periodic cleanup
   */
  startCleanup() {
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, METRICS_CONFIG.CLEANUP_INTERVAL);
  }
  
  /**
   * Clean up old data
   */
  cleanup() {
    const now = Date.now();
    const cutoff = now - METRICS_CONFIG.METRICS_RETENTION;
    
    // Clean up recent scans
    const beforeCount = this.recentScans.length;
    this.recentScans = this.recentScans.filter(s => s.timestamp > cutoff);
    
    // Clean up old failed tokens (older than 24 hours with no recent attempts)
    const failedCutoff = now - 24 * 60 * 60 * 1000;
    for (const [tokenAddress, info] of this.failedTokens.entries()) {
      if (info.lastAttempt < failedCutoff) {
        this.failedTokens.delete(tokenAddress);
      }
    }
    
    if (beforeCount !== this.recentScans.length) {
      logger.debug(`Metrics cleanup: removed ${beforeCount - this.recentScans.length} old scan records`);
    }
  }
  
  /**
   * Shutdown metrics service
   */
  shutdown() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    
    logger.info("Scanner Metrics Service shutdown complete");
  }
}

// ============================================================================
// SINGLETON EXPORT
// ============================================================================

const scannerMetrics = new ScannerMetrics();

module.exports = scannerMetrics;
module.exports.METRICS_CONFIG = METRICS_CONFIG;
module.exports.RateLimiter = RateLimiter;
