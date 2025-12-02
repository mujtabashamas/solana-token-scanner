/**
 * Token Scanner Service - Entry Point
 * 
 * This service provides the entry point for token scanning functionality.
 * When a token is received, this service initiates the scanning process,
 * saves results to TokenScan entity, and keeps updating as new data arrives.
 * 
 * SCANNER MODULES INTEGRATED:
 * - bundle-checker: Bundle/sniper/insider detection
 * - top-holders: Top holder analysis with PnL
 * - early-buyers: Early buyer detection and status
 * - fresh-wallets: Fresh wallet identification
 * - whale-wallets: Whale wallet tracking
 * - kol-wallets: KOL wallet detection
 * - tracked-wallets: User-tracked wallet monitoring
 * - dev-history: Developer token history
 * - similar-tokens: Similar token detection
 */

// ============================================================================
// IMPORTS
// ============================================================================

const { AppDataSource } = require("./postgres.service");
const TokenScan = require("../entities/token-scan.entity");
const { validateTokenAddress } = require("../utils/validators");
const { createLogger } = require("../utils/logger");
const CONFIG = require("../config");
const tokenStreamManager = require("./token-stream-manager.service");
const tokenScannerEvents = require("./event-emitter.service");

// ============================================================================
// SCANNER MODULES (from root /src)
// ============================================================================

const scanner = require("../../../src");
const { fetchTokenHoldersPaginated } = require("../../../src/utils/solanatracker-api");

// ============================================================================
// CONCURRENCY CONTROL
// ============================================================================

/**
 * Simple concurrency limiter for parallel module execution
 * Prevents overwhelming APIs with too many concurrent requests
 */
const createLimiter = (concurrency) => {
  let active = 0;
  const queue = [];

  const next = () => {
    if (queue.length > 0 && active < concurrency) {
      active++;
      const { fn, resolve, reject } = queue.shift();
      fn().then(resolve).catch(reject).finally(() => {
        active--;
        next();
      });
    }
  };

  return (fn) => new Promise((resolve, reject) => {
    queue.push({ fn, resolve, reject });
    next();
  });
};

// Limit concurrent module executions (prevent API rate limiting)
const MODULE_CONCURRENCY_LIMIT = 4;
const limitConcurrency = createLimiter(MODULE_CONCURRENCY_LIMIT);

// ============================================================================
// INITIALIZATION
// ============================================================================

const logger = createLogger("TOKEN-SCANNER");
const TokenScanRepository = AppDataSource.getRepository("TokenScan");

// Track active scans to prevent duplicate scanning
const activeScans = new Map(); // tokenAddress -> scanPromise

// ============================================================================
// SCAN STATUS CONSTANTS
// ============================================================================

const SCAN_STATUS = {
  PENDING: "pending",
  SCANNING: "scanning",
  COMPLETED: "completed",
  FAILED: "failed",
};

// ============================================================================
// CORE SCANNING FUNCTIONS
// ============================================================================

/**
 * Main entry point to start scanning a token
 * @param {string} tokenAddress - The token mint address to scan
 * @param {object} options - Optional configuration
 * @param {boolean} [options.forceRescan=false] - Force rescan even if already scanned
 * @param {boolean} [options.skipIfActive=true] - Skip if scan is already in progress
 * @param {string[]} [options.kolList=[]] - Array of KOL wallet addresses to check against holders
 * @param {string[]} [options.trackedList=[]] - Array of user-tracked wallet addresses to check against holders
 * @returns {Promise<object>} - Scan result with status and data
 */
const scanToken = async (tokenAddress, options = {}) => {
  const { forceRescan = false, skipIfActive = true } = options;

  try {
    // Validate token address
    if (!validateTokenAddress(tokenAddress)) {
      throw new Error(`Invalid token address: ${tokenAddress}`);
    }

    // Check if scan is already active
    if (skipIfActive && activeScans.has(tokenAddress)) {
      logger.info(`Scan already in progress for token: ${tokenAddress}`);
      return {
        status: "already_scanning",
        tokenAddress,
        message: "Scan already in progress",
      };
    }

    // Check if token already scanned (unless force rescan)
    if (!forceRescan) {
      const existingScan = await TokenScanRepository.findOne({
        where: { token_address: tokenAddress },
      });

      if (existingScan && existingScan.status === SCAN_STATUS.COMPLETED) {
        logger.info(`Token already scanned: ${tokenAddress}`);
        return {
          status: "already_scanned",
          tokenAddress,
          scanData: existingScan,
          message: "Token already scanned",
        };
      }
    }

    // Create scan promise and track it
    const scanPromise = performScan(tokenAddress, options);
    activeScans.set(tokenAddress, scanPromise);

    try {
      const result = await scanPromise;
      return result;
    } finally {
      // Remove from active scans when done
      activeScans.delete(tokenAddress);
    }
  } catch (error) {
    logger.error(`Error starting scan for token ${tokenAddress}:`, error);

    // Update status to failed
    await updateScanStatus(tokenAddress, SCAN_STATUS.FAILED);

    return {
      status: "error",
      tokenAddress,
      error: error.message,
      message: "Failed to start scan",
    };
  }
};

/**
 * Perform the actual scanning process
 * @private
 */
const performScan = async (tokenAddress, options = {}) => {
  logger.info(`Starting scan for token: ${tokenAddress}`);

  // Update status to scanning
  await updateScanStatus(tokenAddress, SCAN_STATUS.SCANNING);

  // Emit scan started event for WebSocket broadcasting
  tokenScannerEvents.emit("scanStatusUpdate", {
    tokenAddress,
    status: SCAN_STATUS.SCANNING,
    message: "Token scan started",
  });

  try {
    // Initialize scan record
    let scanRecord = await getOrCreateScanRecord(tokenAddress);

    // Execute scan modules with options (kolList, trackedList, etc.)
    const scanResults = await executeScanModules(tokenAddress, scanRecord, options);

    // Update scan record with results
    await updateScanResults(tokenAddress, scanResults);

    // Update status to completed
    await updateScanStatus(tokenAddress, SCAN_STATUS.COMPLETED);

    // Emit scan completed event for WebSocket broadcasting
    tokenScannerEvents.emit("scanStatusUpdate", {
      tokenAddress,
      status: SCAN_STATUS.COMPLETED,
      scanResults,
      message: "Token scan completed successfully",
    });

    logger.info(`Scan completed for token: ${tokenAddress}`);

    return {
      status: "success",
      tokenAddress,
      scanResults,
      message: "Token scan completed successfully",
    };
  } catch (error) {
    logger.error(`Scan failed for token ${tokenAddress}:`, error);
    await updateScanStatus(tokenAddress, SCAN_STATUS.FAILED);

    // Emit scan failed event
    tokenScannerEvents.emit("scanStatusUpdate", {
      tokenAddress,
      status: SCAN_STATUS.FAILED,
      error: error.message,
      message: "Token scan failed",
    });

    throw error;
  }
};

/**
 * Execute all scan modules
 * Implements shared data fetching to reduce API calls.
 * 
 * Shared Data Strategy:
 * - tokenInfo: fetched once, passed to bundle-checker, fresh-wallets, dev-history, similar-tokens
 * - holders: fetched once, passed to top-holders, fresh-wallets, whale-wallets, kol-wallets
 * - (transactions are fetched internally by bundle-checker and early-buyers)
 * 
 * @private
 */
const executeScanModules = async (tokenAddress, scanRecord, options = {}) => {
  const results = {
    bundle_data: scanRecord.bundle_data || null,
    tracked_wallets: scanRecord.tracked_wallets || null,
    kol_wallets: scanRecord.kol_wallets || null,
    whale_wallets: scanRecord.whale_wallets || null,
    fresh_wallets: scanRecord.fresh_wallets || null,
    top_holder_wallets: scanRecord.top_holder_wallets || null,
    early_buyer_wallets: scanRecord.early_buyer_wallets || null,
    dev_tokens_history: scanRecord.dev_tokens_history || null,
    similar_tokens: scanRecord.similar_tokens || null,
  };

  const startTime = Date.now();
  const moduleDurations = {};
  
  logger.info(`[executeScanModules] Starting scan for ${tokenAddress}`);

  /**
   * Wrapper to time module execution and emit progress events
   */
  const runModule = async (moduleName, resultKey, fn) => {
    const moduleStart = Date.now();
    try {
      const result = await fn();
      const duration = Date.now() - moduleStart;
      moduleDurations[moduleName] = duration;
      results[resultKey] = result;
      
      logger.info(`[${moduleName}] completed in ${duration}ms`);
      
      // Emit progress event for real-time UI updates
      tokenScannerEvents.emit("scanModuleCompleted", {
        tokenAddress,
        module: moduleName,
        resultKey,
        duration,
        success: true,
      });
      
      return result;
    } catch (error) {
      const duration = Date.now() - moduleStart;
      moduleDurations[moduleName] = duration;
      
      logger.warn(`[${moduleName}] failed in ${duration}ms: ${error.message}`);
      
      results[resultKey] = { error: error.message, analyzed_at: new Date() };
      
      // Emit progress event for failure
      tokenScannerEvents.emit("scanModuleCompleted", {
        tokenAddress,
        module: moduleName,
        resultKey,
        duration,
        success: false,
        error: error.message,
      });
      
      return null;
    }
  };

  // ========================================================================
  // PHASE 1: Fetch shared data (tokenInfo, holders)
  // ========================================================================
  
  let tokenInfo = null;
  let holders = null;
  let devAddress = null;
  const fetchDurations = {};

  try {
    const fetchStart = Date.now();
    logger.debug(`[executeScanModules] Fetching tokenInfo for ${tokenAddress}`);
    tokenInfo = await scanner.bundleChecker.fetchTokenInfo(tokenAddress);
    fetchDurations.tokenInfo = Date.now() - fetchStart;
    
    if (tokenInfo?.pools?.[0]?.deployer) {
      devAddress = tokenInfo.pools[0].deployer;
    }
    logger.debug(`[executeScanModules] TokenInfo fetched in ${fetchDurations.tokenInfo}ms, devAddress: ${devAddress || 'unknown'}`);
  } catch (error) {
    logger.warn(`[executeScanModules] Failed to fetch tokenInfo: ${error.message}`);
  }

  try {
    const fetchStart = Date.now();
    logger.debug(`[executeScanModules] Fetching holders for ${tokenAddress}`);
    holders = await fetchTokenHoldersPaginated(tokenAddress);
    fetchDurations.holders = Date.now() - fetchStart;
    logger.debug(`[executeScanModules] Fetched ${holders?.length || 0} holders in ${fetchDurations.holders}ms`);
  } catch (error) {
    logger.warn(`[executeScanModules] Failed to fetch holders: ${error.message}`);
  }

  // ========================================================================
  // PHASE 2: Execute all scan modules in parallel (with concurrency limit)
  // ========================================================================

  const modulePromises = [];

  // 1. Bundle Checker (uses tokenInfo)
  modulePromises.push(
    limitConcurrency(() => runModule("bundle-checker", "bundle_data", async () => {
      const bundleResult = await scanner.getBundleAnalysis(tokenAddress, {
        tokenInfo,
        holders,
      });
      return bundleResult;
    }))
  );

  // 2. Top Holders (primary holder consumer)
  modulePromises.push(
    limitConcurrency(() => runModule("top-holders", "top_holder_wallets", async () => {
      const topHoldersResult = await scanner.getTopHolders(tokenAddress);
      return topHoldersResult;
    }))
  );

  // 3. Early Buyers
  modulePromises.push(
    limitConcurrency(() => runModule("early-buyers", "early_buyer_wallets", async () => {
      const earlyBuyersResult = await scanner.getEarlyBuyers(tokenAddress);
      return earlyBuyersResult;
    }))
  );

  // 4. Dev History (needs devAddress from tokenInfo)
  modulePromises.push(
    limitConcurrency(() => runModule("dev-history", "dev_tokens_history", async () => {
      if (!devAddress) {
        logger.debug(`[dev-history] Skipping: no devAddress`);
        return { tokens: [], analytics: {}, analyzed_at: new Date() };
      }
      const devHistoryResult = await scanner.getDevHistory(devAddress, tokenAddress);
      return devHistoryResult;
    }))
  );

  // 5. Similar Tokens (uses tokenInfo internally)
  modulePromises.push(
    limitConcurrency(() => runModule("similar-tokens", "similar_tokens", async () => {
      const similarResult = await scanner.getSimilarTokens(tokenAddress, { tokenInfo });
      return similarResult;
    }))
  );

  // 6. Fresh Wallets (uses holders + tokenInfo for creation timestamp)
  modulePromises.push(
    limitConcurrency(() => runModule("fresh-wallets", "fresh_wallets", async () => {
      const freshResult = await scanner.getFreshWallets(tokenAddress, {
        holders,
        tokenInfo: tokenInfo ? { creationTimestamp: tokenInfo.pools?.[0]?.createdAt } : undefined,
      });
      return freshResult;
    }))
  );

  // 7. Whale Wallets (uses holders)
  modulePromises.push(
    limitConcurrency(() => runModule("whale-wallets", "whale_wallets", async () => {
      const whaleResult = await scanner.getWhaleWallets(tokenAddress, { holders });
      return whaleResult;
    }))
  );

  // 8. KOL Wallets (uses holders, needs KOL list)
  modulePromises.push(
    limitConcurrency(() => runModule("kol-wallets", "kol_wallets", async () => {
      const kolList = options.kolList || [];
      
      if (kolList.length === 0) {
        logger.debug(`[kol-wallets] Skipping: no KOL list provided`);
        return { wallets: [], analytics: {}, analyzed_at: new Date() };
      }

      const kolResult = await scanner.getKOLWallets(tokenAddress, kolList, { holders });
      return kolResult;
    }))
  );

  // 9. Tracked Wallets (uses holders, needs tracked wallet list)
  modulePromises.push(
    limitConcurrency(() => runModule("tracked-wallets", "tracked_wallets", async () => {
      const trackedList = options.trackedList || [];
      
      if (trackedList.length === 0) {
        logger.debug(`[tracked-wallets] Skipping: no tracked list provided`);
        return { wallets: [], analytics: {}, analyzed_at: new Date() };
      }

      const trackedResult = await scanner.getTrackedWallets(tokenAddress, trackedList, { holders });
      return trackedResult;
    }))
  );

  // Wait for all modules to complete
  await Promise.allSettled(modulePromises);

  const duration = Date.now() - startTime;
  logger.info(`[executeScanModules] Scan completed for ${tokenAddress} in ${duration}ms`);
  logger.debug(`[executeScanModules] Module durations:`, moduleDurations);
  logger.debug(`[executeScanModules] Fetch durations:`, fetchDurations);

  return results;
};

// ============================================================================
// DATABASE OPERATIONS
// ============================================================================

/**
 * Get or create a scan record for a token
 * @private
 */
const getOrCreateScanRecord = async (tokenAddress) => {
  let scanRecord = await TokenScanRepository.findOne({
    where: { token_address: tokenAddress },
  });

  if (!scanRecord) {
    scanRecord = TokenScanRepository.create({
      token_address: tokenAddress,
      status: SCAN_STATUS.PENDING,
    });
    await TokenScanRepository.save(scanRecord);
    logger.info(`Created new scan record for token: ${tokenAddress}`);
  }

  return scanRecord;
};

/**
 * Update scan results in the database
 * @param {string} tokenAddress - The token address
 * @param {object} scanResults - The scan results to save
 * @returns {Promise<object>} - Updated scan record
 */
const updateScanResults = async (tokenAddress, scanResults) => {
  try {
    const scanRecord = await TokenScanRepository.findOne({
      where: { token_address: tokenAddress },
    });

    if (!scanRecord) {
      throw new Error(`Scan record not found for token: ${tokenAddress}`);
    }

    // Update fields (only update non-null values)
    Object.keys(scanResults).forEach((key) => {
      if (scanResults[key] !== null && scanResults[key] !== undefined) {
        scanRecord[key] = scanResults[key];
      }
    });

    scanRecord.updated_at = new Date();
    await TokenScanRepository.save(scanRecord);

    logger.info(`Updated scan results for token: ${tokenAddress}`);
    return scanRecord;
  } catch (error) {
    logger.error(`Error updating scan results for ${tokenAddress}:`, error);
    throw error;
  }
};

/**
 * Update scan status
 * @private
 */
const updateScanStatus = async (tokenAddress, status) => {
  try {
    const scanRecord = await TokenScanRepository.findOne({
      where: { token_address: tokenAddress },
    });

    if (scanRecord) {
      scanRecord.status = status;
      scanRecord.updated_at = new Date();
      await TokenScanRepository.save(scanRecord);
    }
  } catch (error) {
    logger.error(`Error updating scan status for ${tokenAddress}:`, error);
  }
};

/**
 * Get scan results for a token
 * @param {string} tokenAddress - The token address
 * @returns {Promise<object|null>} - Scan record or null
 */
const getScanResults = async (tokenAddress) => {
  try {
    const scanRecord = await TokenScanRepository.findOne({
      where: { token_address: tokenAddress },
    });
    return scanRecord;
  } catch (error) {
    logger.error(`Error getting scan results for ${tokenAddress}:`, error);
    throw error;
  }
};

// ============================================================================
// NOTE: Periodic scanning is not needed
// Scanner updates reactively when new token data arrives via WebSocket
// ============================================================================

// ============================================================================
// BATCH OPERATIONS
// ============================================================================

/**
 * Scan multiple tokens
 * @param {string[]} tokenAddresses - Array of token addresses
 * @param {object} options - Scan options
 * @returns {Promise<object>} - Results for all tokens
 */
const scanMultipleTokens = async (tokenAddresses, options = {}) => {
  const results = {
    successful: [],
    failed: [],
    skipped: [],
  };

  for (const tokenAddress of tokenAddresses) {
    try {
      const result = await scanToken(tokenAddress, options);

      if (result.status === "success") {
        results.successful.push(tokenAddress);
      } else if (result.status === "already_scanned" || result.status === "already_scanning") {
        results.skipped.push(tokenAddress);
      } else {
        results.failed.push({ tokenAddress, error: result.error });
      }
    } catch (error) {
      results.failed.push({ tokenAddress, error: error.message });
    }
  }

  return results;
};

// ============================================================================
// TOKEN MEMORY ACCESS FUNCTIONS
// ============================================================================

/**
 * Get token data from memory (token-stream-manager)
 * This provides access to real-time token data that's being actively tracked
 * @param {string} tokenAddress - The token address
 * @returns {object|null} - Token data from memory or null if not in memory
 */
const getTokenDataFromMemory = (tokenAddress) => {
  try {
    const tokenMetadata = tokenStreamManager.activeTokens?.get(tokenAddress);

    if (!tokenMetadata) {
      return null;
    }

    // Return the most up-to-date data available
    // initialData contains the full structured token data
    // data may contain partial updates
    return {
      // Full structured data (most complete)
      initialData: tokenMetadata.initialData || null,

      // Partial updates (if any)
      data: tokenMetadata.data || null,

      // Last update timestamp
      lastUpdate: tokenMetadata.lastUpdate || null,

      // Update count (how many times it's been updated)
      updateCount: tokenMetadata.updateCount || 0,

      // Whether subscription is active
      subscriptionActive: tokenMetadata.subscriptionActive || false,

      // Number of clients watching this token
      clientCount: tokenMetadata.clients?.size || 0,

      // Use tokenStreamManager's getTokenData method for formatted data
      formattedData: tokenStreamManager.getTokenData(tokenAddress) || null,
    };
  } catch (error) {
    logger.error(`Error getting token data from memory for ${tokenAddress}:`, error);
    return null;
  }
};

/**
 * Check if token data is available in memory
 * @param {string} tokenAddress - The token address
 * @returns {boolean} - True if token is in memory
 */
const isTokenInMemory = (tokenAddress) => {
  return tokenStreamManager.activeTokens?.has(tokenAddress) || false;
};

/**
 * Get token data with fallback: memory -> database -> service
 * @param {string} tokenAddress - The token address
 * @returns {Promise<object>} - Token data from best available source
 */
const getTokenDataWithFallback = async (tokenAddress) => {
  // Try memory first (fastest, most up-to-date)
  const memoryData = getTokenDataFromMemory(tokenAddress);
  if (memoryData && memoryData.initialData) {
    logger.info(`Using memory data for token: ${tokenAddress}`);
    return {
      source: "memory",
      data: memoryData.initialData,
      metadata: {
        lastUpdate: memoryData.lastUpdate,
        updateCount: memoryData.updateCount,
        clientCount: memoryData.clientCount,
      },
    };
  }

  // Try database
  try {
    const Token = require("../entities/token.entity");
    const TokenRepository = AppDataSource.getRepository("Token");
    const tokenFromDB = await TokenRepository.findOne({
      where: { token_address: tokenAddress },
    });

    if (tokenFromDB && tokenFromDB.token) {
      logger.info(`Using database data for token: ${tokenAddress}`);
      return {
        source: "database",
        data: tokenFromDB.token,
        metadata: {
          createdAt: tokenFromDB.createdAt,
          updatedAt: tokenFromDB.updatedAt,
        },
      };
    }
  } catch (error) {
    logger.warn(`Database lookup failed for ${tokenAddress}:`, error.message);
  }

  // Fallback to service (slowest, but always available)
  try {
    const tokenService = require("./token.service");
    const tokenDataResult = await tokenService.fetchTokenData(tokenAddress);

    if (tokenDataResult && tokenDataResult.data) {
      logger.info(`Using service data for token: ${tokenAddress}`);
      return {
        source: "service",
        data: tokenDataResult.data,
        metadata: {},
      };
    }
  } catch (error) {
    logger.error(`Service lookup failed for ${tokenAddress}:`, error.message);
  }

  return {
    source: null,
    data: null,
    metadata: {},
  };
};

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Check if a token is currently being scanned
 * @param {string} tokenAddress - The token address
 * @returns {boolean} - True if scan is active
 */
const isScanActive = (tokenAddress) => {
  return activeScans.has(tokenAddress);
};

/**
 * Get all active scans
 * @returns {string[]} - Array of token addresses being scanned
 */
const getActiveScans = () => {
  return Array.from(activeScans.keys());
};

/**
 * Cancel an active scan
 * @param {string} tokenAddress - The token address
 * @returns {boolean} - True if scan was cancelled
 */
const cancelScan = (tokenAddress) => {
  if (activeScans.has(tokenAddress)) {
    activeScans.delete(tokenAddress);
    logger.info(`Cancelled scan for token: ${tokenAddress}`);
    return true;
  }
  return false;
};

// ============================================================================
// EXPORTS
// ============================================================================

module.exports = {
  // Main entry points
  scanToken,
  scanMultipleTokens,

  // Database operations
  getScanResults,
  updateScanResults,


  // Token memory access
  getTokenDataFromMemory,
  isTokenInMemory,
  getTokenDataWithFallback,

  // Utility functions
  isScanActive,
  getActiveScans,
  cancelScan,

  // Constants
  SCAN_STATUS,
};

