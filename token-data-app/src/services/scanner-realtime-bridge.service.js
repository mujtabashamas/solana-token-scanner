/**
 * Scanner Realtime Bridge Service
 * 
 * Provides bi-directional integration between scanner data and real-time WebSocket updates:
 * 1. Enrichment (Scanner → Real-time): Tag transactions with wallet classifications
 * 2. Updates (Real-time → Scanner): Update scanner cache based on live events
 * 
 * @see docs/REALTIME_SCANNER_BRIDGE.md for full architecture documentation
 */

const { createLogger } = require("../utils/logger");
const tokenScannerEvents = require("./event-emitter.service");
const CONFIG = require("../config");

const logger = createLogger("SCANNER-REALTIME-BRIDGE");

// ============================================================================
// WALLET FLAGS (Bit flags for memory-efficient classification)
// ============================================================================

const WalletFlags = {
  SNIPER:      0b000000001,  // 1   - From bundle-checker
  INSIDER:     0b000000010,  // 2   - From bundle-checker
  WHALE:       0b000000100,  // 4   - From whale-wallets
  FRESH:       0b000001000,  // 8   - From fresh-wallets
  KOL:         0b000010000,  // 16  - From kol-wallets
  TOP_HOLDER:  0b000100000,  // 32  - From top-holders
  TRACKED:     0b001000000,  // 64  - From tracked-wallets
  DEV:         0b010000000,  // 128 - From dev-history
  EARLY_BUYER: 0b100000000,  // 256 - From early-buyers
};

// ============================================================================
// CONFIGURATION
// ============================================================================

const BRIDGE_CONFIG = {
  // ============ ENRICHMENT CONFIG ============
  includeWalletContext: true,
  
  // ============ BI-DIRECTIONAL UPDATE CONFIG ============
  whaleThresholdPct: parseFloat(process.env.BRIDGE_WHALE_THRESHOLD_PCT) || 2,
  topHoldersCount: parseInt(process.env.BRIDGE_TOP_HOLDERS_COUNT) || 20,
  freshWalletAgeDays: parseInt(process.env.BRIDGE_FRESH_WALLET_AGE_DAYS) || 7,
  earlyBuyerBlockThreshold: parseInt(process.env.BRIDGE_EARLY_BUYER_BLOCK_THRESHOLD) || 50,
  
  // Large trade detection (triggers whale/top-holder recalc)
  largeTradeThresholdUsd: parseFloat(process.env.BRIDGE_LARGE_TRADE_USD) || 1000,
  largeTradeThresholdPct: parseFloat(process.env.BRIDGE_LARGE_TRADE_PCT) || 0.5,
  
  // Debounce batch updates (ms)
  batchUpdateDebounceMs: parseInt(process.env.BRIDGE_BATCH_UPDATE_DEBOUNCE_MS) || 5000,
  freshWalletCheckDebounceMs: parseInt(process.env.BRIDGE_FRESH_WALLET_CHECK_DEBOUNCE_MS) || 2000,
  
  // ============ MEMORY CONFIG ============
  maxWalletsPerToken: parseInt(process.env.BRIDGE_MAX_WALLETS_PER_TOKEN) || 10000,
  tokenIndexTtlMs: parseInt(process.env.BRIDGE_TOKEN_INDEX_TTL_MS) || 30 * 60 * 1000, // 30 minutes
  cleanupIntervalMs: parseInt(process.env.BRIDGE_CLEANUP_INTERVAL_MS) || 5 * 60 * 1000, // 5 minutes
  
  // ============ FEATURE FLAGS ============
  enableLiveSniperUpdates: process.env.BRIDGE_ENABLE_LIVE_SNIPER_UPDATES !== "false",
  enableLiveInsiderUpdates: process.env.BRIDGE_ENABLE_LIVE_INSIDER_UPDATES !== "false",
  enableDynamicWhaleUpdates: process.env.BRIDGE_ENABLE_DYNAMIC_WHALE_UPDATES !== "false",
  enableDynamicTopHolderUpdates: process.env.BRIDGE_ENABLE_DYNAMIC_TOP_HOLDER_UPDATES !== "false",
  enableFreshWalletDetection: process.env.BRIDGE_ENABLE_FRESH_WALLET_DETECTION !== "false",
};

// ============================================================================
// SCANNER REALTIME BRIDGE SERVICE
// ============================================================================

class ScannerRealtimeBridgeService {
  constructor() {
    /**
     * Main wallet index: Map<tokenAddress, Map<walletAddress, {flags, metadata, lastAccess}>>
     * Token-scoped because a wallet's classification is per-token
     */
    this.walletIndex = new Map();
    
    /**
     * Token metadata for calculations: Map<tokenAddress, {totalSupply, lastUpdate}>
     */
    this.tokenDataCache = new Map();
    
    /**
     * Wallet holdings tracker: Map<tokenAddress, Map<walletAddress, balance>>
     * Used for whale/top-holder recalculation
     */
    this.walletHoldings = new Map();
    
    /**
     * Pending fresh wallet checks (debounced): Map<tokenAddress, Set<walletAddress>>
     */
    this.pendingFreshWalletChecks = new Map();
    
    /**
     * Debounce timers for fresh wallet checks: Map<tokenAddress, timeoutId>
     */
    this.freshWalletDebounceTimers = new Map();
    
    /**
     * Reference to scan cache manager (set via initialize)
     */
    this.scanCacheManager = null;
    
    /**
     * Cleanup interval reference
     */
    this.cleanupInterval = null;
    
    /**
     * Statistics
     */
    this.stats = {
      enrichedTransactions: 0,
      unknownWallets: 0,
      snipersAdded: 0,
      insidersAdded: 0,
      whalePromotions: 0,
      whaleDemotions: 0,
      freshWalletsDetected: 0,
      indexBuilds: 0,
      indexCleanups: 0,
    };
    
    logger.info("Scanner Realtime Bridge Service created", { config: BRIDGE_CONFIG });
  }
  
  /**
   * Initialize the bridge service
   * @param {object} scanCacheManager - Reference to scan-cache-manager.service
   */
  initialize(scanCacheManager) {
    this.scanCacheManager = scanCacheManager;
    
    // Listen for scan completion events to build index
    this.setupEventListeners();
    
    // Start cleanup interval
    this.startCleanupTask();
    
    logger.info("Scanner Realtime Bridge Service initialized");
  }
  
  /**
   * Setup event listeners for scan updates
   */
  setupEventListeners() {
    // Listen for scan completion to build wallet index
    tokenScannerEvents.on("scanStatusUpdate", (data) => {
      const { tokenAddress, status, scanResults } = data;
      
      if (status === "completed" && scanResults) {
        this.buildWalletIndex(tokenAddress, scanResults);
      }
    });
    
    logger.info("Event listeners set up for scan completion");
  }
  
  /**
   * Start the cleanup task for TTL-based index eviction
   */
  startCleanupTask() {
    this.cleanupInterval = setInterval(() => {
      this.cleanupStaleIndexes();
    }, BRIDGE_CONFIG.cleanupIntervalMs);
    
    logger.info("Cleanup task started", { intervalMs: BRIDGE_CONFIG.cleanupIntervalMs });
  }
  
  /**
   * Stop the cleanup task
   */
  stopCleanupTask() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    
    // Clear all debounce timers
    for (const timerId of this.freshWalletDebounceTimers.values()) {
      clearTimeout(timerId);
    }
    this.freshWalletDebounceTimers.clear();
    
    logger.info("Cleanup task stopped");
  }
  
  // ============================================================================
  // INDEX MANAGEMENT
  // ============================================================================
  
  /**
   * Build wallet index from scan results (extracts from ALL modules)
   * Called when a scan completes
   * @param {string} tokenAddress - Token address
   * @param {object} scanData - Complete scan results
   */
  buildWalletIndex(tokenAddress, scanData) {
    const startTime = Date.now();
    const tokenIndex = new Map();
    
    try {
      // Extract from bundle-checker (snipers + insiders)
      this._extractBundleData(tokenIndex, scanData);
      
      // Extract from whale-wallets
      this._extractWhaleWallets(tokenIndex, scanData);
      
      // Extract from fresh-wallets
      this._extractFreshWallets(tokenIndex, scanData);
      
      // Extract from kol-wallets
      this._extractKolWallets(tokenIndex, scanData);
      
      // Extract from top-holders
      this._extractTopHolders(tokenIndex, scanData);
      
      // Extract from tracked-wallets
      this._extractTrackedWallets(tokenIndex, scanData);
      
      // Extract from dev-history
      this._extractDevHistory(tokenIndex, scanData);
      
      // Extract from early-buyers
      this._extractEarlyBuyers(tokenIndex, scanData);
      
      // Store the index
      this.walletIndex.set(tokenAddress, tokenIndex);
      
      // Update stats
      this.stats.indexBuilds++;
      
      const duration = Date.now() - startTime;
      logger.info("Wallet index built", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        walletCount: tokenIndex.size,
        durationMs: duration,
      });
      
      // Emit event for other services
      tokenScannerEvents.emit("walletIndexBuilt", {
        tokenAddress,
        walletCount: tokenIndex.size,
      });
      
    } catch (error) {
      logger.error("Failed to build wallet index", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }
  
  /**
   * Clear wallet index for a token (when unsubscribed)
   * @param {string} tokenAddress - Token address
   */
  clearTokenIndex(tokenAddress) {
    const deleted = this.walletIndex.delete(tokenAddress);
    this.tokenDataCache.delete(tokenAddress);
    this.walletHoldings.delete(tokenAddress);
    this.pendingFreshWalletChecks.delete(tokenAddress);
    
    const timerId = this.freshWalletDebounceTimers.get(tokenAddress);
    if (timerId) {
      clearTimeout(timerId);
      this.freshWalletDebounceTimers.delete(tokenAddress);
    }
    
    if (deleted) {
      logger.debug("Token index cleared", { tokenAddress: tokenAddress.slice(0, 8) + "..." });
    }
  }
  
  /**
   * Cleanup stale indexes based on TTL
   */
  cleanupStaleIndexes() {
    const now = Date.now();
    let cleaned = 0;
    
    for (const [tokenAddress, tokenIndex] of this.walletIndex) {
      // Find the most recent access in this token's index
      let lastAccess = 0;
      for (const walletData of tokenIndex.values()) {
        if (walletData.lastAccess > lastAccess) {
          lastAccess = walletData.lastAccess;
        }
      }
      
      // If no access or stale, remove the entire token index
      if (lastAccess === 0 || (now - lastAccess) > BRIDGE_CONFIG.tokenIndexTtlMs) {
        this.clearTokenIndex(tokenAddress);
        cleaned++;
      }
    }
    
    if (cleaned > 0) {
      this.stats.indexCleanups += cleaned;
      logger.info("Stale indexes cleaned up", { count: cleaned });
    }
  }
  
  // ============================================================================
  // EXTRACTION HELPERS (from scan data to index)
  // ============================================================================
  
  /**
   * Extract snipers and insiders from bundle_data
   */
  _extractBundleData(tokenIndex, scanData) {
    const bundleData = scanData.bundle_data;
    if (!bundleData?.pools) return;
    
    for (const pool of bundleData.pools) {
      // Extract snipers
      if (pool.snipers && Array.isArray(pool.snipers)) {
        for (const sniper of pool.snipers) {
          const wallet = sniper.wallet || sniper.address;
          if (!wallet) continue;
          
          this._addOrUpdateWallet(tokenIndex, wallet, WalletFlags.SNIPER, {
            sniperDelayMs: sniper.delayMs || sniper.delay_ms,
            sniperAmount: sniper.amount,
            sniperHoldingPct: sniper.holdingPct || sniper.holding_pct,
          });
        }
      }
      
      // Extract insiders
      if (pool.insiders && Array.isArray(pool.insiders)) {
        for (const insider of pool.insiders) {
          const wallet = insider.wallet || insider.address;
          if (!wallet) continue;
          
          this._addOrUpdateWallet(tokenIndex, wallet, WalletFlags.INSIDER, {
            insiderHoldingPct: insider.holdingPct || insider.holding_pct,
            insiderAmount: insider.amount,
          });
        }
      }
    }
  }
  
  /**
   * Extract whale wallets
   */
  _extractWhaleWallets(tokenIndex, scanData) {
    const whaleData = scanData.whale_wallets;
    if (!whaleData?.wallets) return;
    
    for (const whale of whaleData.wallets) {
      const wallet = whale.address || whale.wallet;
      if (!wallet) continue;
      
      this._addOrUpdateWallet(tokenIndex, wallet, WalletFlags.WHALE, {
        whaleBalance: whale.balance,
        whalePct: whale.percentage || whale.pct,
      });
    }
  }
  
  /**
   * Extract fresh wallets
   */
  _extractFreshWallets(tokenIndex, scanData) {
    const freshData = scanData.fresh_wallets;
    if (!freshData?.wallets) return;
    
    for (const fresh of freshData.wallets) {
      const wallet = fresh.address || fresh.wallet;
      if (!wallet) continue;
      
      this._addOrUpdateWallet(tokenIndex, wallet, WalletFlags.FRESH, {
        walletAgeDays: fresh.walletAge || fresh.wallet_age,
        tokenAgeDays: fresh.tokenAge || fresh.token_age,
      });
    }
  }
  
  /**
   * Extract KOL wallets
   */
  _extractKolWallets(tokenIndex, scanData) {
    const kolData = scanData.kol_wallets;
    if (!kolData?.wallets) return;
    
    for (const kol of kolData.wallets) {
      const wallet = kol.address || kol.wallet;
      if (!wallet) continue;
      
      this._addOrUpdateWallet(tokenIndex, wallet, WalletFlags.KOL, {
        kolName: kol.name,
        kolFollowers: kol.followers,
        kolPlatform: kol.platform,
      });
    }
  }
  
  /**
   * Extract top holders
   */
  _extractTopHolders(tokenIndex, scanData) {
    const topHolderData = scanData.top_holder_wallets;
    if (!topHolderData?.wallets) return;
    
    for (let i = 0; i < topHolderData.wallets.length; i++) {
      const holder = topHolderData.wallets[i];
      const wallet = holder.address || holder.wallet;
      if (!wallet) continue;
      
      this._addOrUpdateWallet(tokenIndex, wallet, WalletFlags.TOP_HOLDER, {
        topHolderRank: i + 1,
        topHolderPct: holder.percentage || holder.pct,
        topHolderBalance: holder.balance,
      });
    }
  }
  
  /**
   * Extract tracked wallets (user watchlist)
   */
  _extractTrackedWallets(tokenIndex, scanData) {
    const trackedData = scanData.tracked_wallets;
    if (!trackedData?.wallets) return;
    
    for (const tracked of trackedData.wallets) {
      const wallet = tracked.address || tracked.wallet;
      if (!wallet) continue;
      
      this._addOrUpdateWallet(tokenIndex, wallet, WalletFlags.TRACKED, {
        trackedLabel: tracked.label,
      });
    }
  }
  
  /**
   * Extract dev wallet from dev-history
   */
  _extractDevHistory(tokenIndex, scanData) {
    const devData = scanData.dev_history;
    if (!devData) return;
    
    // Dev wallet can be in different places
    const devWallet = devData.devWallet || devData.dev_wallet || devData.creator;
    if (!devWallet) return;
    
    this._addOrUpdateWallet(tokenIndex, devWallet, WalletFlags.DEV, {
      isDevWallet: true,
    });
  }
  
  /**
   * Extract early buyers
   */
  _extractEarlyBuyers(tokenIndex, scanData) {
    const earlyBuyerData = scanData.early_buyers;
    if (!earlyBuyerData?.wallets) return;
    
    for (const buyer of earlyBuyerData.wallets) {
      const wallet = buyer.address || buyer.wallet;
      if (!wallet) continue;
      
      this._addOrUpdateWallet(tokenIndex, wallet, WalletFlags.EARLY_BUYER, {
        earlyBuyerBlock: buyer.blockNumber || buyer.block_number || buyer.block,
        earlyBuyerDelayMs: buyer.delayMs || buyer.delay_ms,
      });
    }
  }
  
  /**
   * Helper to add or update a wallet in the index
   */
  _addOrUpdateWallet(tokenIndex, wallet, flag, metadata) {
    const existing = tokenIndex.get(wallet) || {
      flags: 0,
      metadata: {},
      lastAccess: Date.now(),
    };
    
    tokenIndex.set(wallet, {
      flags: existing.flags | flag,
      metadata: { ...existing.metadata, ...metadata },
      lastAccess: Date.now(),
    });
  }
  
  // ============================================================================
  // ENRICHMENT (Scanner → Real-time)
  // ============================================================================
  
  /**
   * Enrich a transaction with wallet tags from all modules
   * @param {string} tokenAddress - Token address
   * @param {object} transaction - Raw transaction from SolanaTracker
   * @returns {object} - Enriched transaction
   */
  enrichTransaction(tokenAddress, transaction) {
    const tokenIndex = this.walletIndex.get(tokenAddress);
    const wallet = transaction.wallet;
    
    if (!tokenIndex) {
      // No scan data yet - return unenriched
      return {
        ...transaction,
        walletTags: null,
        walletContext: null,
        enrichmentStatus: "pending_scan",
      };
    }
    
    const walletData = tokenIndex.get(wallet);
    
    if (!walletData) {
      this.stats.unknownWallets++;
      return {
        ...transaction,
        walletTags: null,
        walletContext: null,
        enrichmentStatus: "unknown_wallet",
      };
    }
    
    // Update last access time
    walletData.lastAccess = Date.now();
    
    const { flags, metadata } = walletData;
    
    // Build wallet tags from flags
    const walletTags = {
      isSniper: !!(flags & WalletFlags.SNIPER),
      isInsider: !!(flags & WalletFlags.INSIDER),
      isWhale: !!(flags & WalletFlags.WHALE),
      isFresh: !!(flags & WalletFlags.FRESH),
      isKol: !!(flags & WalletFlags.KOL),
      isTopHolder: !!(flags & WalletFlags.TOP_HOLDER),
      isTracked: !!(flags & WalletFlags.TRACKED),
      isDev: !!(flags & WalletFlags.DEV),
      isEarlyBuyer: !!(flags & WalletFlags.EARLY_BUYER),
    };
    
    this.stats.enrichedTransactions++;
    
    return {
      ...transaction,
      walletTags,
      walletContext: BRIDGE_CONFIG.includeWalletContext ? metadata : null,
      enrichmentStatus: "enriched",
    };
  }
  
  // ============================================================================
  // LIVE UPDATES (Real-time → Scanner)
  // ============================================================================
  
  /**
   * Handle new sniper detection from SolanaTracker WebSocket
   * @param {string} tokenAddress - Token address
   * @param {array} newSnipers - Array of new sniper data
   */
  handleLiveSniperUpdate(tokenAddress, newSnipers) {
    if (!BRIDGE_CONFIG.enableLiveSniperUpdates) return;
    if (!Array.isArray(newSnipers) || newSnipers.length === 0) return;
    
    let tokenIndex = this.walletIndex.get(tokenAddress);
    if (!tokenIndex) {
      tokenIndex = new Map();
      this.walletIndex.set(tokenAddress, tokenIndex);
    }
    
    let added = 0;
    for (const sniper of newSnipers) {
      const wallet = sniper.wallet || sniper.address;
      if (!wallet) continue;
      
      this._addOrUpdateWallet(tokenIndex, wallet, WalletFlags.SNIPER, {
        sniperDelayMs: sniper.delayMs || sniper.delay_ms,
        sniperAmount: sniper.amount,
      });
      added++;

      // Emit sniper detected event for real-time notifications
      tokenScannerEvents.emitSniperDetected({
        tokenAddress,
        wallet,
        delayMs: sniper.delayMs || sniper.delay_ms,
        amount: sniper.amount,
        holdingPct: sniper.holdingPct || sniper.holding_pct,
        source: "bridge",
      });
    }
    
    this.stats.snipersAdded += added;
    
    logger.debug("Live sniper update processed", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      snipersAdded: added,
    });
    
    // Update scan cache for persistence
    if (this.scanCacheManager) {
      this.scanCacheManager.updateSnipers?.(tokenAddress, newSnipers);
    }
  }
  
  /**
   * Handle new insider detection from SolanaTracker WebSocket
   * @param {string} tokenAddress - Token address
   * @param {array} newInsiders - Array of new insider data
   */
  handleLiveInsiderUpdate(tokenAddress, newInsiders) {
    if (!BRIDGE_CONFIG.enableLiveInsiderUpdates) return;
    if (!Array.isArray(newInsiders) || newInsiders.length === 0) return;
    
    let tokenIndex = this.walletIndex.get(tokenAddress);
    if (!tokenIndex) {
      tokenIndex = new Map();
      this.walletIndex.set(tokenAddress, tokenIndex);
    }
    
    let added = 0;
    for (const insider of newInsiders) {
      const wallet = insider.wallet || insider.address;
      if (!wallet) continue;
      
      this._addOrUpdateWallet(tokenIndex, wallet, WalletFlags.INSIDER, {
        insiderHoldingPct: insider.holdingPct || insider.holding_pct,
        insiderAmount: insider.amount,
      });
      added++;

      // Emit insider detected event for real-time notifications
      tokenScannerEvents.emitInsiderDetected({
        tokenAddress,
        wallet,
        holdingPct: insider.holdingPct || insider.holding_pct,
        amount: insider.amount,
        source: "bridge",
      });
    }
    
    this.stats.insidersAdded += added;
    
    logger.debug("Live insider update processed", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      insidersAdded: added,
    });
    
    // Update scan cache for persistence
    if (this.scanCacheManager) {
      this.scanCacheManager.updateInsiders?.(tokenAddress, newInsiders);
    }
  }
  
  /**
   * Handle transaction for whale status update
   * @param {string} tokenAddress - Token address
   * @param {object} tx - Transaction data
   */
  handleTransactionForWhaleUpdate(tokenAddress, tx) {
    if (!BRIDGE_CONFIG.enableDynamicWhaleUpdates) return;
    
    const { wallet, type, tokenAmount, solAmount } = tx;
    
    // Get token data for calculations
    const tokenData = this.tokenDataCache.get(tokenAddress);
    if (!tokenData?.totalSupply) return;
    
    // Get/initialize wallet holdings for this token
    let holdings = this.walletHoldings.get(tokenAddress);
    if (!holdings) {
      holdings = new Map();
      this.walletHoldings.set(tokenAddress, holdings);
    }
    
    // Calculate new holding
    const currentHolding = holdings.get(wallet) || 0;
    const newHolding = type === "buy"
      ? currentHolding + tokenAmount
      : Math.max(0, currentHolding - tokenAmount);
    
    holdings.set(wallet, newHolding);
    
    // Calculate percentage
    const holdingPct = (newHolding / tokenData.totalSupply) * 100;
    
    // Get token index
    const tokenIndex = this.walletIndex.get(tokenAddress);
    if (!tokenIndex) return;
    
    const existing = tokenIndex.get(wallet) || { flags: 0, metadata: {}, lastAccess: Date.now() };
    const wasWhale = !!(existing.flags & WalletFlags.WHALE);
    const isNowWhale = holdingPct >= BRIDGE_CONFIG.whaleThresholdPct;
    
    // Only PROMOTE to whale - never demote (flags are permanent once set)
    if (!wasWhale && isNowWhale) {
      // Promote to whale
      const newFlags = existing.flags | WalletFlags.WHALE;
      
      tokenIndex.set(wallet, {
        flags: newFlags,
        metadata: {
          ...existing.metadata,
          whaleBalance: newHolding,
          whalePct: holdingPct,
        },
        lastAccess: Date.now(),
      });
      
      this.stats.whalePromotions++;
      logger.info("Wallet promoted to whale (permanent)", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        wallet: wallet.slice(0, 8) + "...",
        holdingPct: holdingPct.toFixed(2) + "%",
      });
      
      // Emit whale wallet detected event for real-time notifications
      tokenScannerEvents.emitWhaleWalletDetected({
        tokenAddress,
        wallet,
        holdingPct,
        balanceUsd: null, // Will be calculated downstream if needed
        source: "bridge",
      });

      // Emit event for frontend notification
      tokenScannerEvents.emit("whaleStatusChange", {
        tokenAddress,
        wallet,
        isWhale: true,
        holdingPct,
      });
    } else if (wasWhale) {
      // Already a whale - just update metadata (balance/pct may have changed)
      tokenIndex.set(wallet, {
        flags: existing.flags, // Keep all existing flags
        metadata: {
          ...existing.metadata,
          whaleBalance: newHolding,
          whalePct: holdingPct,
        },
        lastAccess: Date.now(),
      });
    }
  }
  
  /**
   * Handle holders update for top holders recalculation
   * @param {string} tokenAddress - Token address
   * @param {array} holdersData - Updated holder list with balances
   */
  handleHoldersUpdate(tokenAddress, holdersData) {
    if (!BRIDGE_CONFIG.enableDynamicTopHolderUpdates) return;
    if (!Array.isArray(holdersData) || holdersData.length === 0) return;
    
    const tokenIndex = this.walletIndex.get(tokenAddress);
    if (!tokenIndex) return;
    
    // Sort by balance descending
    const sortedHolders = [...holdersData].sort((a, b) => 
      (b.balance || 0) - (a.balance || 0)
    );
    
    const TOP_N = BRIDGE_CONFIG.topHoldersCount;
    
    // Clear old TOP_HOLDER flags (top holders are recalculated dynamically)
    for (const [wallet, data] of tokenIndex) {
      if (data.flags & WalletFlags.TOP_HOLDER) {
        tokenIndex.set(wallet, {
          flags: data.flags & ~WalletFlags.TOP_HOLDER,
          metadata: {
            ...data.metadata,
            topHolderRank: null,
            topHolderPct: null,
          },
          lastAccess: data.lastAccess,
        });
      }
    }
    
    // Set new TOP_HOLDER flags
    for (let i = 0; i < Math.min(TOP_N, sortedHolders.length); i++) {
      const holder = sortedHolders[i];
      const wallet = holder.wallet || holder.address;
      if (!wallet) continue;
      
      const existing = tokenIndex.get(wallet) || { flags: 0, metadata: {}, lastAccess: Date.now() };
      
      tokenIndex.set(wallet, {
        flags: existing.flags | WalletFlags.TOP_HOLDER,
        metadata: {
          ...existing.metadata,
          topHolderRank: i + 1,
          topHolderPct: holder.percentage || holder.pct,
          topHolderBalance: holder.balance,
        },
        lastAccess: Date.now(),
      });
    }
    
    logger.debug("Top holders recalculated", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      topHolderCount: Math.min(TOP_N, sortedHolders.length),
    });
  }
  
  /**
   * Handle transaction for fresh wallet detection (debounced)
   * @param {string} tokenAddress - Token address
   * @param {object} tx - Transaction data
   * @param {function} checkWalletAgeFn - Async function to check wallet age
   */
  async handleTransactionForFreshWallet(tokenAddress, tx, checkWalletAgeFn) {
    if (!BRIDGE_CONFIG.enableFreshWalletDetection) return;
    
    const tokenIndex = this.walletIndex.get(tokenAddress);
    if (!tokenIndex) return;
    
    const wallet = tx.wallet;
    
    // Skip if wallet already indexed
    if (tokenIndex.has(wallet)) return;
    
    // Add to pending checks (debounced)
    let pending = this.pendingFreshWalletChecks.get(tokenAddress);
    if (!pending) {
      pending = new Set();
      this.pendingFreshWalletChecks.set(tokenAddress, pending);
    }
    
    // Skip if already pending
    if (pending.has(wallet)) return;
    
    pending.add(wallet);
    
    // Debounce the check
    const existingTimer = this.freshWalletDebounceTimers.get(tokenAddress);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }
    
    const timerId = setTimeout(async () => {
      await this._processFreshWalletBatch(tokenAddress, checkWalletAgeFn);
    }, BRIDGE_CONFIG.freshWalletCheckDebounceMs);
    
    this.freshWalletDebounceTimers.set(tokenAddress, timerId);
  }
  
  /**
   * Process a batch of fresh wallet checks
   */
  async _processFreshWalletBatch(tokenAddress, checkWalletAgeFn) {
    const pending = this.pendingFreshWalletChecks.get(tokenAddress);
    if (!pending || pending.size === 0) return;
    
    const tokenIndex = this.walletIndex.get(tokenAddress);
    if (!tokenIndex) return;
    
    const wallets = Array.from(pending);
    this.pendingFreshWalletChecks.set(tokenAddress, new Set());
    
    logger.debug("Processing fresh wallet batch", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      walletCount: wallets.length,
    });
    
    for (const wallet of wallets) {
      try {
        if (!checkWalletAgeFn) continue;
        
        const walletAge = await checkWalletAgeFn(wallet);
        
        if (walletAge && walletAge.ageDays <= BRIDGE_CONFIG.freshWalletAgeDays) {
          this._addOrUpdateWallet(tokenIndex, wallet, WalletFlags.FRESH, {
            walletAgeDays: walletAge.ageDays,
            walletCreatedAt: walletAge.createdAt,
          });
          
          this.stats.freshWalletsDetected++;

          // Emit fresh wallet detected event for real-time notifications
          tokenScannerEvents.emitFreshWalletDetected({
            tokenAddress,
            wallet,
            walletAgeDays: walletAge.ageDays,
            source: "bridge",
          });
          
          // Update scan cache
          if (this.scanCacheManager) {
            this.scanCacheManager.addFreshWallet?.(tokenAddress, {
              address: wallet,
              walletAge: walletAge.ageDays,
            });
          }
        }
      } catch (error) {
        logger.debug("Failed to check wallet age", {
          wallet: wallet.slice(0, 8) + "...",
          error: error.message,
        });
      }
    }
  }
  
  // ============================================================================
  // UTILITY METHODS
  // ============================================================================
  
  /**
   * Update token data cache (for whale calculations)
   * @param {string} tokenAddress - Token address
   * @param {object} tokenData - Token data with totalSupply
   */
  updateTokenData(tokenAddress, tokenData) {
    this.tokenDataCache.set(tokenAddress, {
      totalSupply: tokenData.totalSupply || tokenData.total_supply,
      lastUpdate: Date.now(),
    });
  }
  
  /**
   * Check if a transaction is "large" (triggers whale/top-holder recalc)
   * @param {object} tx - Transaction data
   * @param {string} tokenAddress - Token address
   * @returns {boolean}
   */
  isLargeTrade(tx, tokenAddress) {
    // Check USD threshold
    const txValueUsd = tx.solAmount * (tx.solPriceUsd || 0);
    if (txValueUsd >= BRIDGE_CONFIG.largeTradeThresholdUsd) {
      return true;
    }
    
    // Check percentage threshold
    const tokenData = this.tokenDataCache.get(tokenAddress);
    if (tokenData?.totalSupply) {
      const pctOfSupply = (tx.tokenAmount / tokenData.totalSupply) * 100;
      if (pctOfSupply >= BRIDGE_CONFIG.largeTradeThresholdPct) {
        return true;
      }
    }
    
    return false;
  }
  
  /**
   * Get statistics
   * @returns {object}
   */
  getStats() {
    return {
      ...this.stats,
      indexedTokens: this.walletIndex.size,
      totalIndexedWallets: Array.from(this.walletIndex.values())
        .reduce((sum, idx) => sum + idx.size, 0),
    };
  }
  
  /**
   * Check if a token has a wallet index
   * @param {string} tokenAddress - Token address
   * @returns {boolean}
   */
  hasIndex(tokenAddress) {
    return this.walletIndex.has(tokenAddress);
  }
  
  /**
   * Get wallet data for a specific wallet
   * @param {string} tokenAddress - Token address
   * @param {string} wallet - Wallet address
   * @returns {object|null}
   */
  getWalletData(tokenAddress, wallet) {
    const tokenIndex = this.walletIndex.get(tokenAddress);
    if (!tokenIndex) return null;
    
    const data = tokenIndex.get(wallet);
    if (!data) return null;
    
    // Update access time
    data.lastAccess = Date.now();
    
    return {
      flags: data.flags,
      metadata: data.metadata,
      tags: {
        isSniper: !!(data.flags & WalletFlags.SNIPER),
        isInsider: !!(data.flags & WalletFlags.INSIDER),
        isWhale: !!(data.flags & WalletFlags.WHALE),
        isFresh: !!(data.flags & WalletFlags.FRESH),
        isKol: !!(data.flags & WalletFlags.KOL),
        isTopHolder: !!(data.flags & WalletFlags.TOP_HOLDER),
        isTracked: !!(data.flags & WalletFlags.TRACKED),
        isDev: !!(data.flags & WalletFlags.DEV),
        isEarlyBuyer: !!(data.flags & WalletFlags.EARLY_BUYER),
      },
    };
  }
}

// ============================================================================
// SINGLETON EXPORT
// ============================================================================

const scannerRealtimeBridge = new ScannerRealtimeBridgeService();

module.exports = {
  scannerRealtimeBridge,
  ScannerRealtimeBridgeService,
  WalletFlags,
  BRIDGE_CONFIG,
};

