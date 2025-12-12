/**
 * Scan Cache Manager Service
 * 
 * Manages in-memory caching of token scan results with:
 * - TTL-based expiration
 * - Priority-based scan scheduling
 * - Automatic sync with PostgreSQL
 * - Rate limiting per token
 */

const { createLogger } = require("../utils/logger");
const tokenStreamManager = require("./token-stream-manager.service");
const tokenScannerEvents = require("./event-emitter.service");
const CONFIG = require("../config");

const logger = createLogger("SCAN-CACHE-MANAGER");

// ============================================================================
// CONFIGURATION (from centralized config)
// ============================================================================

const CACHE_CONFIG = {
  // Cache TTL (time to live) - how long before data is considered stale
  DEFAULT_TTL: CONFIG.SCANNER.CACHE.DEFAULT_TTL,
  
  // Maximum tokens to keep in cache
  MAX_CACHE_SIZE: CONFIG.SCANNER.CACHE.MAX_SIZE,
  
  // Minimum time between scans for same token
  MIN_SCAN_INTERVAL: CONFIG.SCANNER.CACHE.MIN_SCAN_INTERVAL,
  
  // How often to sync cache to database (ms)
  DB_SYNC_INTERVAL: CONFIG.SCANNER.CACHE.DB_SYNC_INTERVAL,
  
  // How often to run cache cleanup (ms)
  CLEANUP_INTERVAL: CONFIG.SCANNER.CACHE.CLEANUP_INTERVAL,
  
  // How often to process scan queue (ms)
  QUEUE_PROCESS_INTERVAL: CONFIG.SCANNER.CACHE.QUEUE_PROCESS_INTERVAL,
  
  // Priority weights for scan scheduling
  PRIORITY_WEIGHTS: CONFIG.SCANNER.CACHE.PRIORITY_WEIGHTS,
};

// ============================================================================
// SCAN CACHE MANAGER CLASS
// ============================================================================

class ScanCacheManager {
  constructor() {
    // Main cache: tokenAddress -> CacheEntry
    this.cache = new Map();
    
    // Scan queue with priority
    this.scanQueue = [];
    
    // Track scan timing per token
    this.scanTiming = new Map(); // tokenAddress -> { lastScan, scanCount }
    
    // Intervals for background tasks
    this.syncInterval = null;
    this.cleanupInterval = null;
    this.queueProcessorInterval = null;
    
    // Statistics
    this.stats = {
      cacheHits: 0,
      cacheMisses: 0,
      scansQueued: 0,
      scansCompleted: 0,
      dbSyncs: 0,
      evictions: 0,
    };
    
    // Reference to scanner service (set via initialize)
    this.scannerService = null;
    
    logger.info("Scan Cache Manager created");
  }
  
  /**
   * Initialize the cache manager
   * @param {object} scannerService - Reference to token-scanner.service
   */
  initialize(scannerService) {
    this.scannerService = scannerService;
    
    // Start background tasks
    this.startBackgroundTasks();
    
    // Listen for scan completion events
    this.setupEventListeners();
    
    logger.info("Scan Cache Manager initialized", {
      maxCacheSize: CACHE_CONFIG.MAX_CACHE_SIZE,
      defaultTTL: CACHE_CONFIG.DEFAULT_TTL / 1000 + "s",
      minScanInterval: CACHE_CONFIG.MIN_SCAN_INTERVAL / 1000 + "s",
    });
  }
  
  /**
   * Setup event listeners for scan updates
   */
  setupEventListeners() {
    // Listen for scan status updates
    tokenScannerEvents.on("scanStatusUpdate", (data) => {
      const { tokenAddress, status, scanResults } = data;
      
      if (status === "completed" && scanResults) {
        this.updateCache(tokenAddress, scanResults);
      }
    });
    
    // Listen for module completion events
    tokenScannerEvents.on("scanModuleCompleted", (data) => {
      const { tokenAddress, resultKey, success } = data;
      
      // Update cache entry with partial result
      const entry = this.cache.get(tokenAddress);
      if (entry && success) {
        entry.lastUpdate = Date.now();
      }
    });
  }
  
  /**
   * Start background tasks (sync, cleanup, queue processing)
   */
  startBackgroundTasks() {
    // Database sync
    this.syncInterval = setInterval(() => {
      this.syncToDatabase();
    }, CACHE_CONFIG.DB_SYNC_INTERVAL);
    
    // Cache cleanup
    this.cleanupInterval = setInterval(() => {
      this.cleanupCache();
    }, CACHE_CONFIG.CLEANUP_INTERVAL);
    
    // Queue processor
    this.queueProcessorInterval = setInterval(() => {
      this.processQueue();
    }, CACHE_CONFIG.QUEUE_PROCESS_INTERVAL);
    
    logger.info("Background tasks started");
  }
  
  /**
   * Stop background tasks
   */
  stopBackgroundTasks() {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    if (this.queueProcessorInterval) {
      clearInterval(this.queueProcessorInterval);
      this.queueProcessorInterval = null;
    }
    
    logger.info("Background tasks stopped");
  }
  
  // ============================================================================
  // CACHE OPERATIONS
  // ============================================================================
  
  /**
   * Get scan data from cache
   * @param {string} tokenAddress - Token address
   * @returns {object|null} - Cached scan data or null
   */
  get(tokenAddress) {
    const entry = this.cache.get(tokenAddress);
    
    if (!entry) {
      this.stats.cacheMisses++;
      return null;
    }
    
    // Check if data is stale
    if (this.isStale(entry)) {
      this.stats.cacheMisses++;
      return { ...entry, stale: true };
    }
    
    this.stats.cacheHits++;
    entry.lastAccess = Date.now();
    entry.accessCount++;
    
    return { ...entry, stale: false };
  }
  
  /**
   * Update cache with scan results
   * @param {string} tokenAddress - Token address
   * @param {object} scanData - Scan results
   */
  updateCache(tokenAddress, scanData) {
    const now = Date.now();
    
    let entry = this.cache.get(tokenAddress);
    
    if (!entry) {
      entry = {
        tokenAddress,
        scanData: {},
        lastScan: now,
        lastUpdate: now,
        lastAccess: now,
        scanCount: 0,
        accessCount: 0,
        isScanning: false,
        priority: 0,
      };
      this.cache.set(tokenAddress, entry);
    }
    
    // Merge scan data
    entry.scanData = { ...entry.scanData, ...scanData };
    entry.lastScan = now;
    entry.lastUpdate = now;
    entry.scanCount++;
    entry.isScanning = false;
    
    // Update scan timing
    this.scanTiming.set(tokenAddress, {
      lastScan: now,
      scanCount: (this.scanTiming.get(tokenAddress)?.scanCount || 0) + 1,
    });
    
    // Enforce max cache size
    if (this.cache.size > CACHE_CONFIG.MAX_CACHE_SIZE) {
      this.evictLeastUsed();
    }
    
    logger.debug(`Cache updated for ${tokenAddress.slice(0, 8)}...`, {
      scanCount: entry.scanCount,
      modules: Object.keys(scanData).length,
    });
  }
  
  /**
   * Check if cache entry is stale
   * @param {object} entry - Cache entry
   * @returns {boolean} - True if stale
   */
  isStale(entry) {
    return Date.now() - entry.lastScan > CACHE_CONFIG.DEFAULT_TTL;
  }
  
  /**
   * Check if token can be scanned (rate limiting)
   * @param {string} tokenAddress - Token address
   * @returns {boolean} - True if scan is allowed
   */
  canScan(tokenAddress) {
    const timing = this.scanTiming.get(tokenAddress);
    
    if (!timing) {
      return true;
    }
    
    return Date.now() - timing.lastScan >= CACHE_CONFIG.MIN_SCAN_INTERVAL;
  }
  
  /**
   * Mark token as currently scanning
   * @param {string} tokenAddress - Token address
   */
  markScanning(tokenAddress) {
    let entry = this.cache.get(tokenAddress);
    
    if (!entry) {
      entry = {
        tokenAddress,
        scanData: {},
        lastScan: 0,
        lastUpdate: Date.now(),
        lastAccess: Date.now(),
        scanCount: 0,
        accessCount: 0,
        isScanning: true,
        priority: 0,
      };
      this.cache.set(tokenAddress, entry);
    } else {
      entry.isScanning = true;
    }
  }
  
  /**
   * Evict least used entries when cache is full
   */
  evictLeastUsed() {
    // Sort by priority (access count * recency)
    const entries = Array.from(this.cache.entries())
      .map(([key, entry]) => ({
        key,
        score: this.calculateEvictionScore(entry),
      }))
      .sort((a, b) => a.score - b.score);
    
    // Remove bottom 10%
    const toRemove = Math.ceil(entries.length * 0.1);
    
    for (let i = 0; i < toRemove; i++) {
      this.cache.delete(entries[i].key);
      this.stats.evictions++;
    }
    
    logger.info(`Evicted ${toRemove} cache entries`, {
      remainingSize: this.cache.size,
    });
  }
  
  /**
   * Calculate eviction score (lower = more likely to evict)
   * @param {object} entry - Cache entry
   * @returns {number} - Eviction score
   */
  calculateEvictionScore(entry) {
    const now = Date.now();
    const age = now - entry.lastAccess;
    const clientCount = this.getClientCount(entry.tokenAddress);
    
    // Higher score = less likely to evict
    return (entry.accessCount * 100) + (clientCount * 1000) - (age / 1000);
  }
  
  /**
   * Get number of clients watching a token
   * @param {string} tokenAddress - Token address
   * @returns {number} - Client count
   */
  getClientCount(tokenAddress) {
    const tokenInfo = tokenStreamManager.activeTokens?.get(tokenAddress);
    return tokenInfo?.clients?.size || 0;
  }
  
  // ============================================================================
  // PRIORITY QUEUE
  // ============================================================================
  
  /**
   * Add token to scan queue with priority
   * @param {string} tokenAddress - Token address
   * @param {object} options - Scan options
   * @param {number} priority - Priority override (optional)
   */
  queueScan(tokenAddress, options = {}, priority = null) {
    // Check rate limiting
    if (!this.canScan(tokenAddress)) {
      logger.debug(`Scan rate-limited for ${tokenAddress.slice(0, 8)}...`);
      return false;
    }
    
    // Check if already in queue
    if (this.scanQueue.some(item => item.tokenAddress === tokenAddress)) {
      logger.debug(`Already in queue: ${tokenAddress.slice(0, 8)}...`);
      return false;
    }
    
    // Check if already scanning
    const entry = this.cache.get(tokenAddress);
    if (entry?.isScanning) {
      logger.debug(`Already scanning: ${tokenAddress.slice(0, 8)}...`);
      return false;
    }
    
    // Calculate priority if not provided
    const calculatedPriority = priority ?? this.calculatePriority(tokenAddress);
    
    this.scanQueue.push({
      tokenAddress,
      options,
      priority: calculatedPriority,
      queuedAt: Date.now(),
    });
    
    // Sort by priority (higher first)
    this.scanQueue.sort((a, b) => b.priority - a.priority);
    
    this.stats.scansQueued++;
    
    logger.debug(`Queued scan for ${tokenAddress.slice(0, 8)}...`, {
      priority: calculatedPriority,
      queueSize: this.scanQueue.length,
    });
    
    return true;
  }
  
  /**
   * Calculate scan priority for a token
   * @param {string} tokenAddress - Token address
   * @returns {number} - Priority score
   */
  calculatePriority(tokenAddress) {
    const weights = CACHE_CONFIG.PRIORITY_WEIGHTS;
    let priority = 0;
    
    // Client count factor
    const clientCount = this.getClientCount(tokenAddress);
    priority += clientCount * weights.clientCount;
    
    // Staleness factor
    const entry = this.cache.get(tokenAddress);
    if (entry) {
      const staleness = (Date.now() - entry.lastScan) / CACHE_CONFIG.DEFAULT_TTL;
      priority += staleness * weights.staleness;
    } else {
      // Never scanned = high priority
      priority += 10 * weights.staleness;
    }
    
    // Activity level (from token stream manager)
    const tokenInfo = tokenStreamManager.activeTokens?.get(tokenAddress);
    if (tokenInfo?.updateCount) {
      priority += Math.min(tokenInfo.updateCount / 10, 10) * weights.activityLevel;
    }
    
    return priority;
  }
  
  /**
   * Process the scan queue
   */
  async processQueue() {
    if (this.scanQueue.length === 0) {
      return;
    }
    
    if (!this.scannerService) {
      logger.warn("Scanner service not initialized");
      return;
    }
    
    // Get next item from queue
    const item = this.scanQueue.shift();
    
    if (!item) {
      return;
    }
    
    const { tokenAddress, options } = item;
    
    // Double-check rate limiting
    if (!this.canScan(tokenAddress)) {
      logger.debug(`Skipping rate-limited scan: ${tokenAddress.slice(0, 8)}...`);
      return;
    }
    
    // Mark as scanning
    this.markScanning(tokenAddress);
    
    try {
      logger.debug(`Processing queued scan for ${tokenAddress.slice(0, 8)}...`);
      
      const result = await this.scannerService.scanToken(tokenAddress, {
        ...options,
        forceRescan: true,
        skipIfActive: true,
      });
      
      if (result.status === "success") {
        this.stats.scansCompleted++;
      }
    } catch (error) {
      logger.error(`Queue scan failed for ${tokenAddress.slice(0, 8)}...`, {
        error: error.message,
      });
      
      // Unmark scanning
      const entry = this.cache.get(tokenAddress);
      if (entry) {
        entry.isScanning = false;
      }
    }
  }
  
  // ============================================================================
  // DATABASE SYNC
  // ============================================================================
  
  /**
   * Sync cache to database
   */
  async syncToDatabase() {
    const { AppDataSource } = require("./postgres.service");
    const TokenScan = require("../entities/token-scan.entity");
    
    try {
      const tokenScanRepo = AppDataSource.getRepository("TokenScan");
      const entriesToSync = [];
      
      // Find entries that need syncing (updated since last sync)
      for (const [tokenAddress, entry] of this.cache.entries()) {
        if (entry.lastUpdate > (entry.lastDbSync || 0)) {
          entriesToSync.push(entry);
        }
      }
      
      if (entriesToSync.length === 0) {
        return;
      }
      
      logger.debug(`Syncing ${entriesToSync.length} entries to database`);
      
      for (const entry of entriesToSync) {
        try {
          // Upsert to database
          await tokenScanRepo.upsert(
            {
              token_address: entry.tokenAddress,
              ...entry.scanData,
              status: "completed",
              updated_at: new Date(),
            },
            ["token_address"]
          );
          
          entry.lastDbSync = Date.now();
        } catch (error) {
          logger.error(`Failed to sync ${entry.tokenAddress.slice(0, 8)}...`, {
            error: error.message,
          });
        }
      }
      
      this.stats.dbSyncs++;
      
      logger.debug(`Database sync completed`, {
        synced: entriesToSync.length,
        totalSyncs: this.stats.dbSyncs,
      });
    } catch (error) {
      logger.error("Database sync failed", { error: error.message });
    }
  }
  
  /**
   * Load scan data from database for a token
   * @param {string} tokenAddress - Token address
   * @returns {object|null} - Scan data or null
   */
  async loadFromDatabase(tokenAddress) {
    try {
      const { AppDataSource } = require("./postgres.service");
      const tokenScanRepo = AppDataSource.getRepository("TokenScan");
      
      const record = await tokenScanRepo.findOne({
        where: { token_address: tokenAddress },
      });
      
      if (record) {
        // Populate cache from database
        this.updateCache(tokenAddress, {
          bundle_data: record.bundle_data,
          tracked_wallets: record.tracked_wallets,
          kol_wallets: record.kol_wallets,
          whale_wallets: record.whale_wallets,
          fresh_wallets: record.fresh_wallets,
          top_holder_wallets: record.top_holder_wallets,
          early_buyer_wallets: record.early_buyer_wallets,
          dev_tokens_history: record.dev_tokens_history,
          similar_tokens: record.similar_tokens,
        });
        
        // Update lastScan from database record
        const entry = this.cache.get(tokenAddress);
        if (entry && record.updated_at) {
          entry.lastScan = new Date(record.updated_at).getTime();
          entry.lastDbSync = entry.lastScan;
        }
        
        return this.cache.get(tokenAddress);
      }
      
      return null;
    } catch (error) {
      logger.error(`Failed to load from database: ${tokenAddress.slice(0, 8)}...`, {
        error: error.message,
      });
      return null;
    }
  }
  
  // ============================================================================
  // CACHE CLEANUP
  // ============================================================================
  
  /**
   * Clean up stale cache entries
   */
  cleanupCache() {
    const now = Date.now();
    const MAX_STALE_AGE = CACHE_CONFIG.DEFAULT_TTL * 6; // 30 minutes
    
    let cleaned = 0;
    
    for (const [tokenAddress, entry] of this.cache.entries()) {
      // Skip if token has active clients
      if (this.getClientCount(tokenAddress) > 0) {
        continue;
      }
      
      // Remove if too stale and no clients
      if (now - entry.lastAccess > MAX_STALE_AGE) {
        this.cache.delete(tokenAddress);
        cleaned++;
      }
    }
    
    if (cleaned > 0) {
      logger.debug(`Cleaned ${cleaned} stale cache entries`, {
        remainingSize: this.cache.size,
      });
    }
  }
  
  // ============================================================================
  // PUBLIC API
  // ============================================================================
  
  /**
   * Get scan data for a token (from cache or database)
   * @param {string} tokenAddress - Token address
   * @param {boolean} queueIfMissing - Queue scan if data is missing/stale
   * @returns {Promise<object>} - Scan data with metadata
   */
  async getScanData(tokenAddress, queueIfMissing = true) {
    // Try cache first
    let cached = this.get(tokenAddress);
    
    if (cached && !cached.stale) {
      return {
        source: "cache",
        data: cached.scanData,
        stale: false,
        lastScan: cached.lastScan,
        scanCount: cached.scanCount,
      };
    }
    
    // Try database
    if (!cached) {
      cached = await this.loadFromDatabase(tokenAddress);
    }
    
    if (cached) {
      const isStale = this.isStale(cached);
      
      // Queue refresh if stale
      if (isStale && queueIfMissing) {
        this.queueScan(tokenAddress);
      }
      
      return {
        source: cached.lastDbSync ? "database" : "cache",
        data: cached.scanData,
        stale: isStale,
        lastScan: cached.lastScan,
        scanCount: cached.scanCount,
      };
    }
    
    // Queue scan if no data
    if (queueIfMissing) {
      this.queueScan(tokenAddress, {}, 100); // High priority for missing data
    }
    
    return {
      source: null,
      data: null,
      stale: true,
      lastScan: null,
      scanCount: 0,
    };
  }
  
  /**
   * Force refresh scan data for a token
   * @param {string} tokenAddress - Token address
   * @param {object} options - Scan options
   * @returns {Promise<object>} - Scan result
   */
  async refreshScanData(tokenAddress, options = {}) {
    if (!this.scannerService) {
      throw new Error("Scanner service not initialized");
    }
    
    // Check rate limiting
    if (!this.canScan(tokenAddress)) {
      const cached = this.get(tokenAddress);
      return {
        status: "rate_limited",
        data: cached?.scanData || null,
        message: "Scan rate-limited, returning cached data",
      };
    }
    
    // Mark as scanning
    this.markScanning(tokenAddress);
    
    try {
      const result = await this.scannerService.scanToken(tokenAddress, {
        ...options,
        forceRescan: true,
      });
      
      return result;
    } finally {
      const entry = this.cache.get(tokenAddress);
      if (entry) {
        entry.isScanning = false;
      }
    }
  }
  
  /**
   * Get cache statistics
   * @returns {object} - Statistics
   */
  getStats() {
    return {
      ...this.stats,
      cacheSize: this.cache.size,
      queueSize: this.scanQueue.length,
      hitRate: this.stats.cacheHits / (this.stats.cacheHits + this.stats.cacheMisses) || 0,
      activeTokens: Array.from(this.cache.entries())
        .filter(([addr]) => this.getClientCount(addr) > 0)
        .length,
    };
  }
  
  /**
   * Get queue status
   * @returns {Array} - Queue items with priorities
   */
  getQueueStatus() {
    return this.scanQueue.map(item => ({
      tokenAddress: item.tokenAddress,
      priority: item.priority,
      queuedAt: item.queuedAt,
      waitTime: Date.now() - item.queuedAt,
    }));
  }
  
  // ============================================================================
  // LIVE UPDATE METHODS (for bi-directional scanner bridge)
  // ============================================================================
  
  /**
   * Update snipers in cache from live data
   * @param {string} tokenAddress - Token address
   * @param {array} newSnipers - New sniper wallets
   */
  updateSnipers(tokenAddress, newSnipers) {
    const entry = this.cache.get(tokenAddress);
    if (!entry || !entry.scanData) return;
    
    // Ensure bundle_data structure exists
    if (!entry.scanData.bundle_data) {
      entry.scanData.bundle_data = { pools: [{ snipers: [], insiders: [] }] };
    }
    if (!entry.scanData.bundle_data.pools) {
      entry.scanData.bundle_data.pools = [{ snipers: [], insiders: [] }];
    }
    if (!entry.scanData.bundle_data.pools[0]) {
      entry.scanData.bundle_data.pools[0] = { snipers: [], insiders: [] };
    }
    if (!entry.scanData.bundle_data.pools[0].snipers) {
      entry.scanData.bundle_data.pools[0].snipers = [];
    }
    
    // Get existing sniper wallets as a Set for deduplication
    const existingWallets = new Set(
      entry.scanData.bundle_data.pools[0].snipers.map(s => s.wallet || s.address)
    );
    
    // Add new snipers that aren't already present
    for (const sniper of newSnipers) {
      const wallet = sniper.wallet || sniper.address;
      if (wallet && !existingWallets.has(wallet)) {
        entry.scanData.bundle_data.pools[0].snipers.push(sniper);
        existingWallets.add(wallet);
      }
    }
    
    entry.lastUpdate = Date.now();
    
    logger.debug("Snipers updated in cache", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      newCount: newSnipers.length,
      totalCount: entry.scanData.bundle_data.pools[0].snipers.length,
    });
  }
  
  /**
   * Update insiders in cache from live data
   * @param {string} tokenAddress - Token address
   * @param {array} newInsiders - New insider wallets
   */
  updateInsiders(tokenAddress, newInsiders) {
    const entry = this.cache.get(tokenAddress);
    if (!entry || !entry.scanData) return;
    
    // Ensure bundle_data structure exists
    if (!entry.scanData.bundle_data) {
      entry.scanData.bundle_data = { pools: [{ snipers: [], insiders: [] }] };
    }
    if (!entry.scanData.bundle_data.pools) {
      entry.scanData.bundle_data.pools = [{ snipers: [], insiders: [] }];
    }
    if (!entry.scanData.bundle_data.pools[0]) {
      entry.scanData.bundle_data.pools[0] = { snipers: [], insiders: [] };
    }
    if (!entry.scanData.bundle_data.pools[0].insiders) {
      entry.scanData.bundle_data.pools[0].insiders = [];
    }
    
    // Get existing insider wallets as a Set for deduplication
    const existingWallets = new Set(
      entry.scanData.bundle_data.pools[0].insiders.map(i => i.wallet || i.address)
    );
    
    // Add new insiders that aren't already present
    for (const insider of newInsiders) {
      const wallet = insider.wallet || insider.address;
      if (wallet && !existingWallets.has(wallet)) {
        entry.scanData.bundle_data.pools[0].insiders.push(insider);
        existingWallets.add(wallet);
      }
    }
    
    entry.lastUpdate = Date.now();
    
    logger.debug("Insiders updated in cache", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      newCount: newInsiders.length,
      totalCount: entry.scanData.bundle_data.pools[0].insiders.length,
    });
  }
  
  /**
   * Update whale wallets in cache
   * @param {string} tokenAddress - Token address
   * @param {array} whaleWallets - Updated whale wallet list
   */
  updateWhaleWallets(tokenAddress, whaleWallets) {
    const entry = this.cache.get(tokenAddress);
    if (!entry || !entry.scanData) return;
    
    if (!entry.scanData.whale_wallets) {
      entry.scanData.whale_wallets = { wallets: [] };
    }
    
    entry.scanData.whale_wallets.wallets = whaleWallets;
    entry.lastUpdate = Date.now();
    
    logger.debug("Whale wallets updated in cache", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      count: whaleWallets.length,
    });
  }
  
  /**
   * Update top holders in cache
   * @param {string} tokenAddress - Token address
   * @param {array} topHolders - Updated top holder list
   */
  updateTopHolders(tokenAddress, topHolders) {
    const entry = this.cache.get(tokenAddress);
    if (!entry || !entry.scanData) return;
    
    if (!entry.scanData.top_holder_wallets) {
      entry.scanData.top_holder_wallets = { wallets: [] };
    }
    
    entry.scanData.top_holder_wallets.wallets = topHolders;
    entry.lastUpdate = Date.now();
    
    logger.debug("Top holders updated in cache", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      count: topHolders.length,
    });
  }
  
  /**
   * Add a fresh wallet to cache
   * @param {string} tokenAddress - Token address
   * @param {object} freshWallet - Fresh wallet data { address, walletAge }
   */
  addFreshWallet(tokenAddress, freshWallet) {
    const entry = this.cache.get(tokenAddress);
    if (!entry || !entry.scanData) return;
    
    if (!entry.scanData.fresh_wallets) {
      entry.scanData.fresh_wallets = { wallets: [] };
    }
    
    // Check if already exists
    const existingWallets = new Set(
      entry.scanData.fresh_wallets.wallets.map(w => w.address || w.wallet)
    );
    
    const wallet = freshWallet.address || freshWallet.wallet;
    if (wallet && !existingWallets.has(wallet)) {
      entry.scanData.fresh_wallets.wallets.push(freshWallet);
      entry.lastUpdate = Date.now();
      
      logger.debug("Fresh wallet added to cache", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        wallet: wallet.slice(0, 8) + "...",
      });
    }
  }

  /**
   * Shutdown the cache manager
   */
  shutdown() {
    logger.info("Shutting down Scan Cache Manager...");
    
    // Stop background tasks
    this.stopBackgroundTasks();
    
    // Final sync to database
    this.syncToDatabase();
    
    // Clear data
    this.cache.clear();
    this.scanQueue = [];
    this.scanTiming.clear();
    
    logger.info("Scan Cache Manager shutdown complete");
  }
}

// ============================================================================
// SINGLETON EXPORT
// ============================================================================

const scanCacheManager = new ScanCacheManager();

module.exports = scanCacheManager;
module.exports.CACHE_CONFIG = CACHE_CONFIG;
