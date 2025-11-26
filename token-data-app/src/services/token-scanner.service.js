/**
 * Token Scanner Service - Entry Point
 * 
 * This service provides the entry point for token scanning functionality.
 * When a token is received, this service initiates the scanning process,
 * saves results to TokenScan entity, and keeps updating as new data arrives.
 * 
 * DEVELOPER NOTES:
 * - Extend the scanToken() method to add your scanning logic
 * - Use updateScanResults() to persist data to TokenScan entity
 * - Scanner updates reactively when new token data arrives
 * - Add custom scanning modules in the scanModules object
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
 * @param {boolean} options.forceRescan - Force rescan even if already scanned
 * @param {boolean} options.skipIfActive - Skip if scan is already in progress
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

    // Execute scan modules
    const scanResults = await executeScanModules(tokenAddress, scanRecord);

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
 * @private
 */
const executeScanModules = async (tokenAddress, scanRecord) => {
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

  // TODO: Implement your scanning modules here
  // Example structure:
  // 
  // try {
  //   results.bundle_data = await scanBundleData(tokenAddress);
  // } catch (error) {
  //   logger.warn(`Bundle data scan failed: ${error.message}`);
  // }
  //
  // try {
  //   results.tracked_wallets = await scanTrackedWallets(tokenAddress);
  // } catch (error) {
  //   logger.warn(`Tracked wallets scan failed: ${error.message}`);
  // }
  //
  // Add more scan modules as needed...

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

