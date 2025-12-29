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
const scanCacheManager = require("./scan-cache-manager.service");
const scannerMetrics = require("./scanner-metrics.service");

// ============================================================================
// SCANNER MODULES (from token-scanner-sdk)
// ============================================================================

const scanner = require("./token-scanner-sdk");
const { fetchTokenHoldersPaginated } = require("./token-scanner-sdk/utils/solanatracker-api");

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
const MODULE_CONCURRENCY_LIMIT = CONFIG.SCANNER.MODULE_CONCURRENCY_LIMIT;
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
 * @param {boolean} [options.useCache=true] - Use cache manager for results
 * @param {string[]} [options.kolList=[]] - Array of KOL wallet addresses to check against holders
 * @param {string[]} [options.trackedList=[]] - Array of user-tracked wallet addresses to check against holders
 * @returns {Promise<object>} - Scan result with status and data
 */
const scanToken = async (tokenAddress, options = {}) => {
  const { forceRescan = false, skipIfActive = true, useCache = true } = options;

  try {
    // Validate token address
    const validation = validateTokenAddress(tokenAddress);
    if (!validation.valid) {
      throw new Error(validation.error || `Invalid token address: ${tokenAddress}`);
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

    // Try cache first (unless force rescan)
    if (useCache && !forceRescan) {
      const cached = await scanCacheManager.getScanData(tokenAddress, false);

      if (cached.data && !cached.stale) {
        logger.info(`Cache hit for token: ${tokenAddress} (source: ${cached.source})`);
        return {
          status: "cached",
          tokenAddress,
          scanResults: cached.data,
          source: cached.source,
          lastScan: cached.lastScan,
          message: "Token data from cache",
        };
      }
    }

    // Check if token already scanned (database fallback, unless force rescan)
    if (!forceRescan) {
      const existingScan = await TokenScanRepository.findOne({
        where: { token_address: tokenAddress },
      });

      if (existingScan && existingScan.status === SCAN_STATUS.COMPLETED) {
        logger.info(`Token already scanned: ${tokenAddress}`);

        // Update cache from database
        if (useCache) {
          scanCacheManager.updateCache(tokenAddress, {
            bundle_data: existingScan.bundle_data,
            tracked_wallets: existingScan.tracked_wallets,
            kol_wallets: existingScan.kol_wallets,
            whale_wallets: existingScan.whale_wallets,
            fresh_wallets: existingScan.fresh_wallets,
            top_holder_wallets: existingScan.top_holder_wallets,
            early_buyer_wallets: existingScan.early_buyer_wallets,
            dev_tokens_history: existingScan.dev_tokens_history,
            similar_tokens: existingScan.similar_tokens,
          });
        }

        return {
          status: "already_scanned",
          tokenAddress,
          scanData: existingScan,
          message: "Token already scanned",
        };
      }
    }

    // Mark as scanning in cache
    if (useCache) {
      scanCacheManager.markScanning(tokenAddress);
    }

    // Create scan promise and track it
    const scanPromise = performScan(tokenAddress, options);
    activeScans.set(tokenAddress, scanPromise);

    try {
      const result = await scanPromise;
      return result;
    } catch (error) {
      // Re-throw to be handled by outer catch
      throw error;
    } finally {
      // Always remove from active scans when done (success or failure)
      activeScans.delete(tokenAddress);
    }
  } catch (error) {
    // Ensure cleanup even if error occurs before try block
    activeScans.delete(tokenAddress);
    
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
  const scanStartTime = Date.now();
  logger.info(`Starting scan for token: ${tokenAddress}`);

  // Record scan start in metrics
  scannerMetrics.recordScanStart(tokenAddress);

  // Update status to scanning
  await updateScanStatus(tokenAddress, SCAN_STATUS.SCANNING);

  // Emit scan started event for WebSocket broadcasting
  logger.info(`[SCANNER-WS] 📡 Emitting scanStatusUpdate event`, {
    tokenAddress: tokenAddress.slice(0, 8) + '...',
    status: SCAN_STATUS.SCANNING,
  });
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

    // Update cache with scan results (critical for init-token response)
    scanCacheManager.updateCache(tokenAddress, scanResults);

    // Update status to completed
    await updateScanStatus(tokenAddress, SCAN_STATUS.COMPLETED);

    // Record scan completion in metrics
    const scanDuration = Date.now() - scanStartTime;
    scannerMetrics.recordScanEnd(tokenAddress, scanDuration, "success");

    // Emit scan completed event for WebSocket broadcasting
    logger.info(`[SCANNER-WS] 📡 Emitting scanStatusUpdate event (COMPLETED)`, {
      tokenAddress: tokenAddress.slice(0, 8) + '...',
      status: SCAN_STATUS.COMPLETED,
      duration: scanDuration,
    });
    tokenScannerEvents.emit("scanStatusUpdate", {
      tokenAddress,
      status: SCAN_STATUS.COMPLETED,
      scanResults,
      message: "Token scan completed successfully",
    });

    logger.info(`Scan completed for token: ${tokenAddress}`, {
      duration: scanDuration,
    });

    return {
      status: "success",
      tokenAddress,
      scanResults,
      duration: scanDuration,
      message: "Token scan completed successfully",
    };
  } catch (error) {
    logger.error(`Scan failed for token ${tokenAddress}:`, error);
    await updateScanStatus(tokenAddress, SCAN_STATUS.FAILED);

    // Record scan failure in metrics
    const scanDuration = Date.now() - scanStartTime;
    scannerMetrics.recordScanEnd(tokenAddress, scanDuration, "failed");

    // Emit scan failed event
    logger.info(`[SCANNER-WS] 📡 Emitting scanStatusUpdate event (FAILED)`, {
      tokenAddress: tokenAddress.slice(0, 8) + '...',
      status: SCAN_STATUS.FAILED,
      error: error.message,
    });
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

      // Record module execution metrics
      scannerMetrics.recordModuleExecution(moduleName, duration, true);

      logger.info(`[${moduleName}] completed in ${duration}ms`);

      // Emit progress event for real-time UI updates
      logger.info(`[SCANNER-WS] 📡 Emitting scanModuleCompleted event`, {
        tokenAddress: tokenAddress.slice(0, 8) + '...',
        module: moduleName,
        resultKey,
        duration,
        success: true,
      });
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

      // Record module execution metrics (failure)
      scannerMetrics.recordModuleExecution(moduleName, duration, false);

      logger.warn(`[${moduleName}] failed in ${duration}ms: ${error.message}`);

      results[resultKey] = { error: error.message, analyzed_at: new Date() };

      // Emit progress event for failure
      logger.warn(`[SCANNER-WS] 📡 Emitting scanModuleCompleted event (FAILED)`, {
        tokenAddress: tokenAddress.slice(0, 8) + '...',
        module: moduleName,
        resultKey,
        duration,
        success: false,
        error: error.message,
      });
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
      const similarResult = await scanner.getSimilarTokens(tokenAddress, tokenInfo);
      return similarResult;
    }))
  );

  // 6. Fresh Wallets (uses holders + tokenInfo for creation timestamp)
  modulePromises.push(
    limitConcurrency(() => runModule("fresh-wallets", "fresh_wallets", async () => {
      const freshResult = await scanner.getFreshWallets(tokenAddress, {
        holders,
        tokenInfo,
      });
      return freshResult;
    }))
  );

  // 7. Whale Wallets (uses holders)
  modulePromises.push(
    limitConcurrency(() => runModule("whale-wallets", "whale_wallets", async () => {
      const whaleResult = await scanner.getWhaleWallets(tokenAddress, undefined, { holders });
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

  // Emit scanner finding events based on results
  emitScannerFindingEvents(tokenAddress, results, "scan");

  return results;
};

// ============================================================================
// SCANNER FINDING EVENT EMISSION
// ============================================================================

/**
 * Analyze scan results and emit events for significant findings
 * @param {string} tokenAddress - Token address
 * @param {object} scanResults - Complete scan results
 * @param {string} source - Source of the scan ("scan" | "bridge")
 */
const emitScannerFindingEvents = (tokenAddress, scanResults, source = "scan") => {
  const findings = {
    snipers: [],
    insiders: [],
    bundles: [],
    freshWallets: [],
    whales: [],
    kols: [],
    trackedWallets: [],
    earlyBuyers: [],
    devAlerts: [],
    similarTokens: [],
  };

  try {
    // ========================================================================
    // BUNDLE DATA (snipers, insiders, bundles, bubblemaps)
    // ========================================================================
    const bundleData = scanResults.bundle_data;
    if (bundleData && !bundleData.error) {
      // Extract from pools
      if (bundleData.pools && Array.isArray(bundleData.pools)) {
        for (const pool of bundleData.pools) {
          // Emit sniper events
          if (pool.snipers && Array.isArray(pool.snipers)) {
            for (const sniper of pool.snipers) {
              const wallet = sniper.wallet || sniper.address;
              if (wallet) {
                findings.snipers.push(wallet);
                tokenScannerEvents.emitSniperDetected({
                  tokenAddress,
                  wallet,
                  delayMs: sniper.delayMs || sniper.delay_ms,
                  amount: sniper.amount,
                  holdingPct: sniper.holdingPct || sniper.holding_pct,
                  source,
                });
              }
            }
          }

          // Emit insider events
          if (pool.insiders && Array.isArray(pool.insiders)) {
            for (const insider of pool.insiders) {
              const wallet = insider.wallet || insider.address;
              if (wallet) {
                findings.insiders.push(wallet);
                tokenScannerEvents.emitInsiderDetected({
                  tokenAddress,
                  wallet,
                  holdingPct: insider.holdingPct || insider.holding_pct,
                  amount: insider.amount,
                  source,
                });
              }
            }
          }

          // Emit bundle events
          if (pool.bundles && Array.isArray(pool.bundles)) {
            for (const bundle of pool.bundles) {
              findings.bundles.push(bundle);
              tokenScannerEvents.emitBundleDetected({
                tokenAddress,
                bundleId: bundle.id || bundle.bundleId,
                walletCount: bundle.wallets?.length || bundle.walletCount,
                totalHoldingPct: bundle.totalHoldingPct || bundle.holdingPct,
                source,
              });
            }
          }
        }
      }

      // Emit bubblemaps cluster event if high risk detected
      if (bundleData.bubblemaps || bundleData.bubble_map_risk) {
        const bubblemaps = bundleData.bubblemaps || bundleData.bubble_map_risk;
        if (bubblemaps.clusterRisk || bubblemaps.totalRisk) {
          tokenScannerEvents.emitBubblemapsCluster({
            tokenAddress,
            clusterRisk: bubblemaps.clusterRisk,
            totalRisk: bubblemaps.totalRisk || bubblemaps.risk,
            clusters: bubblemaps.clusters,
            source,
          });
        }
      }
    }

    // ========================================================================
    // FRESH WALLETS
    // ========================================================================
    const freshData = scanResults.fresh_wallets;
    if (freshData && !freshData.error && freshData.wallets?.length > 0) {
      for (const fresh of freshData.wallets) {
        const wallet = fresh.address || fresh.wallet;
        if (wallet) {
          findings.freshWallets.push(wallet);
          tokenScannerEvents.emitFreshWalletDetected({
            tokenAddress,
            wallet,
            walletAgeDays: fresh.walletAge || fresh.wallet_age,
            holdingPct: fresh.holdingPct || fresh.percentage,
            source,
          });
        }
      }
    }

    // ========================================================================
    // WHALE WALLETS
    // ========================================================================
    const whaleData = scanResults.whale_wallets;
    if (whaleData && !whaleData.error && whaleData.wallets?.length > 0) {
      for (const whale of whaleData.wallets) {
        const wallet = whale.address || whale.wallet;
        if (wallet) {
          findings.whales.push(wallet);
          tokenScannerEvents.emitWhaleWalletDetected({
            tokenAddress,
            wallet,
            holdingPct: whale.percentage || whale.pct,
            balanceUsd: whale.balanceUsd || whale.usdValue,
            source,
          });
        }
      }
    }

    // ========================================================================
    // KOL WALLETS
    // ========================================================================
    const kolData = scanResults.kol_wallets;
    if (kolData && !kolData.error && kolData.wallets?.length > 0) {
      for (const kol of kolData.wallets) {
        const wallet = kol.address || kol.wallet;
        if (wallet) {
          findings.kols.push(wallet);
          tokenScannerEvents.emitKolWalletDetected({
            tokenAddress,
            wallet,
            kolName: kol.name || kol.label,
            holdingPct: kol.holdingPct || kol.percentage,
            source,
          });
        }
      }
    }

    // ========================================================================
    // TRACKED WALLETS
    // ========================================================================
    const trackedData = scanResults.tracked_wallets;
    if (trackedData && !trackedData.error && trackedData.wallets?.length > 0) {
      for (const tracked of trackedData.wallets) {
        const wallet = tracked.address || tracked.wallet;
        if (wallet) {
          findings.trackedWallets.push(wallet);
          tokenScannerEvents.emitTrackedWalletDetected({
            tokenAddress,
            wallet,
            label: tracked.label || tracked.name,
            holdingPct: tracked.holdingPct || tracked.percentage,
            source,
          });
        }
      }
    }

    // ========================================================================
    // EARLY BUYERS
    // ========================================================================
    const earlyBuyerData = scanResults.early_buyer_wallets;
    if (earlyBuyerData && !earlyBuyerData.error && earlyBuyerData.wallets?.length > 0) {
      for (const buyer of earlyBuyerData.wallets) {
        const wallet = buyer.address || buyer.wallet;
        if (wallet) {
          findings.earlyBuyers.push(wallet);
          tokenScannerEvents.emitEarlyBuyerDetected({
            tokenAddress,
            wallet,
            buySignature: buyer.buySignature || buyer.signature,
            status: buyer.status,
            pnlPercent: buyer.pnlPercent || buyer.pnl_percent,
            source,
          });
        }
      }
    }

    // ========================================================================
    // DEV HISTORY ALERTS
    // ========================================================================
    const devHistory = scanResults.dev_tokens_history;
    if (devHistory && !devHistory.error) {
      const tokens = devHistory.tokens || [];
      const ruggedCount = tokens.filter(t => t.isRugged || t.rugged).length;
      
      if (ruggedCount > 0 || devHistory.analytics?.rugCount > 0) {
        findings.devAlerts.push({
          rugCount: ruggedCount || devHistory.analytics?.rugCount,
          totalTokens: tokens.length,
        });
        tokenScannerEvents.emitDevHistoryAlert({
          tokenAddress,
          devAddress: devHistory.devAddress,
          rugCount: ruggedCount || devHistory.analytics?.rugCount || 0,
          totalTokens: tokens.length,
          source,
        });
      }
    }

    // ========================================================================
    // SIMILAR TOKENS
    // ========================================================================
    const similarTokens = scanResults.similar_tokens;
    if (similarTokens && !similarTokens.error) {
      const tokens = similarTokens.tokens || similarTokens.matches || [];
      const ruggedCount = tokens.filter(t => t.isRugged || t.rugged).length;
      
      if (ruggedCount > 0 || tokens.length > 0) {
        findings.similarTokens = tokens;
        tokenScannerEvents.emitSimilarTokenAlert({
          tokenAddress,
          similarTokens: tokens.slice(0, 5), // Limit to top 5
          ruggedCount,
          source,
        });
      }
    }

    // ========================================================================
    // EMIT COMBINED FINDINGS SUMMARY
    // ========================================================================
    const hasFindings = 
      findings.snipers.length > 0 ||
      findings.insiders.length > 0 ||
      findings.bundles.length > 0 ||
      findings.freshWallets.length > 0 ||
      findings.whales.length > 0 ||
      findings.kols.length > 0 ||
      findings.trackedWallets.length > 0 ||
      findings.devAlerts.length > 0;

    if (hasFindings) {
      // Calculate a simple risk score based on findings
      let riskScore = 0;
      riskScore += findings.snipers.length * 10;
      riskScore += findings.insiders.length * 15;
      riskScore += findings.bundles.length * 20;
      riskScore += findings.freshWallets.length * 5;
      riskScore += findings.devAlerts.length * 25;
      riskScore = Math.min(100, riskScore); // Cap at 100

      tokenScannerEvents.emitScannerFindings({
        tokenAddress,
        findings: {
          sniperCount: findings.snipers.length,
          insiderCount: findings.insiders.length,
          bundleCount: findings.bundles.length,
          freshWalletCount: findings.freshWallets.length,
          whaleCount: findings.whales.length,
          kolCount: findings.kols.length,
          trackedWalletCount: findings.trackedWallets.length,
          earlyBuyerCount: findings.earlyBuyers.length,
          devAlertsCount: findings.devAlerts.length,
          similarTokenCount: findings.similarTokens.length,
        },
        riskScore,
        source,
      });

      logger.info(`[SCANNER-EVENTS] Emitted findings for ${tokenAddress.slice(0, 8)}...`, {
        snipers: findings.snipers.length,
        insiders: findings.insiders.length,
        bundles: findings.bundles.length,
        freshWallets: findings.freshWallets.length,
        riskScore,
      });
    }

  } catch (error) {
    logger.warn(`[SCANNER-EVENTS] Failed to emit finding events: ${error.message}`);
  }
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
 * Get token data with fallback: cache -> memory -> database -> service
 * @param {string} tokenAddress - The token address
 * @param {object} options - Options
 * @param {boolean} [options.includeScanData=true] - Include scan data from cache
 * @param {boolean} [options.queueScanIfMissing=true] - Queue scan if data is missing/stale
 * @returns {Promise<object>} - Token data from best available source
 */
const getTokenDataWithFallback = async (tokenAddress, options = {}) => {
  const { includeScanData = true, queueScanIfMissing = true } = options;

  let scanData = null;

  // Try to get scan data from cache
  if (includeScanData) {
    const cached = await scanCacheManager.getScanData(tokenAddress, queueScanIfMissing);
    if (cached.data) {
      scanData = {
        source: cached.source,
        data: cached.data,
        stale: cached.stale,
        lastScan: cached.lastScan,
      };
    }
  }

  // Try memory first (fastest, most up-to-date for token data)
  const memoryData = getTokenDataFromMemory(tokenAddress);
  if (memoryData && memoryData.initialData) {
    logger.debug(`Using memory data for token: ${tokenAddress}`);
    return {
      source: "memory",
      data: memoryData.initialData,
      metadata: {
        lastUpdate: memoryData.lastUpdate,
        updateCount: memoryData.updateCount,
        clientCount: memoryData.clientCount,
      },
      scanData,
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
      logger.debug(`Using database data for token: ${tokenAddress}`);
      return {
        source: "database",
        data: tokenFromDB.token,
        metadata: {
          createdAt: tokenFromDB.createdAt,
          updatedAt: tokenFromDB.updatedAt,
        },
        scanData,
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
      logger.debug(`Using service data for token: ${tokenAddress}`);
      return {
        source: "service",
        data: tokenDataResult.data,
        metadata: {},
        scanData,
      };
    }
  } catch (error) {
    logger.error(`Service lookup failed for ${tokenAddress}:`, error.message);
  }

  return {
    source: null,
    data: null,
    metadata: {},
    scanData,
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
// REACTIVE SCANNING SYSTEM
// ============================================================================

/**
 * Reactive Scan Manager
 * Listens to token stream events and triggers re-scans when needed.
 * 
 * Triggers:
 * - holdersChanged: Re-scan top-holders, whale-wallets, fresh-wallets
 * - transactionUpdate: Debounced re-scan for early-buyers
 * - Time-based: Periodic re-scan for active tokens
 */

// Debounce tracking for re-scans
const rescanDebounce = new Map(); // tokenAddress -> { timeout, lastTrigger, triggerCount }

// Configuration (from centralized config)
const RESCAN_CONFIG = {
  // Minimum time between re-scans for same token (ms)
  MIN_RESCAN_INTERVAL: CONFIG.SCANNER.RESCAN.MIN_INTERVAL,

  // Debounce delay before triggering re-scan (ms)
  DEBOUNCE_DELAY: CONFIG.SCANNER.RESCAN.DEBOUNCE_DELAY,

  // Maximum triggers to accumulate before forcing scan
  MAX_ACCUMULATED_TRIGGERS: CONFIG.SCANNER.RESCAN.MAX_ACCUMULATED_TRIGGERS,

  // Modules to run on different trigger types
  TRIGGER_MODULES: CONFIG.SCANNER.RESCAN.TRIGGER_MODULES,
};

/**
 * Check if a re-scan should be triggered based on debounce rules
 * @param {string} tokenAddress - Token address
 * @param {string} triggerType - Type of trigger (holdersChanged, transactionUpdate, etc.)
 * @returns {boolean} - Whether to proceed with re-scan
 */
const shouldTriggerRescan = (tokenAddress, triggerType) => {
  const now = Date.now();
  const debounceInfo = rescanDebounce.get(tokenAddress);

  if (!debounceInfo) {
    return true;
  }

  // Check minimum interval
  if (now - debounceInfo.lastScan < RESCAN_CONFIG.MIN_RESCAN_INTERVAL) {
    logger.debug(`[ReactiveScanner] Skipping re-scan for ${tokenAddress.slice(0, 8)}... - too soon (${Math.round((now - debounceInfo.lastScan) / 1000)}s ago)`);
    return false;
  }

  return true;
};

/**
 * Schedule a debounced re-scan for a token
 * @param {string} tokenAddress - Token address
 * @param {string} triggerType - Type of trigger
 * @param {object} options - Scan options (kolList, trackedList, etc.)
 */
const scheduleRescan = (tokenAddress, triggerType, options = {}) => {
  const now = Date.now();
  let debounceInfo = rescanDebounce.get(tokenAddress);

  if (!debounceInfo) {
    debounceInfo = {
      timeout: null,
      lastTrigger: now,
      lastScan: 0,
      triggerCount: 0,
      triggerTypes: new Set(),
    };
    rescanDebounce.set(tokenAddress, debounceInfo);
  }

  // Update trigger info
  debounceInfo.lastTrigger = now;
  debounceInfo.triggerCount++;
  debounceInfo.triggerTypes.add(triggerType);

  // Clear existing timeout
  if (debounceInfo.timeout) {
    clearTimeout(debounceInfo.timeout);
  }

  // Force scan if too many triggers accumulated
  if (debounceInfo.triggerCount >= RESCAN_CONFIG.MAX_ACCUMULATED_TRIGGERS) {
    logger.info(`[ReactiveScanner] Force re-scan for ${tokenAddress.slice(0, 8)}... - ${debounceInfo.triggerCount} triggers accumulated`);
    executeReactiveScan(tokenAddress, debounceInfo.triggerTypes, options);
    return;
  }

  // Schedule debounced scan
  debounceInfo.timeout = setTimeout(() => {
    executeReactiveScan(tokenAddress, debounceInfo.triggerTypes, options);
  }, RESCAN_CONFIG.DEBOUNCE_DELAY);

  logger.debug(`[ReactiveScanner] Scheduled re-scan for ${tokenAddress.slice(0, 8)}... in ${RESCAN_CONFIG.DEBOUNCE_DELAY}ms (triggers: ${debounceInfo.triggerCount})`);
};

/**
 * Execute a reactive re-scan for specific modules
 * @param {string} tokenAddress - Token address
 * @param {Set<string>} triggerTypes - Set of trigger types that caused this scan
 * @param {object} options - Scan options
 */
const executeReactiveScan = async (tokenAddress, triggerTypes, options = {}) => {
  const debounceInfo = rescanDebounce.get(tokenAddress);

  // Check if we should proceed
  if (!shouldTriggerRescan(tokenAddress, Array.from(triggerTypes)[0])) {
    // Reset for next batch
    if (debounceInfo) {
      debounceInfo.triggerCount = 0;
      debounceInfo.triggerTypes.clear();
    }
    return;
  }

  // Determine which modules to run based on trigger types
  const modulesToRun = new Set();
  for (const triggerType of triggerTypes) {
    const modules = RESCAN_CONFIG.TRIGGER_MODULES[triggerType] || [];
    modules.forEach(m => modulesToRun.add(m));
  }

  if (modulesToRun.size === 0) {
    logger.debug(`[ReactiveScanner] No modules to run for triggers: ${Array.from(triggerTypes).join(", ")}`);
    return;
  }

  logger.info(`[ReactiveScanner] Executing re-scan for ${tokenAddress.slice(0, 8)}...`, {
    triggers: Array.from(triggerTypes),
    modules: Array.from(modulesToRun),
    triggerCount: debounceInfo?.triggerCount || 1,
  });

  // Update debounce info
  if (debounceInfo) {
    debounceInfo.lastScan = Date.now();
    debounceInfo.triggerCount = 0;
    debounceInfo.triggerTypes.clear();
    debounceInfo.timeout = null;
  }

  try {
    // Run partial scan with only the affected modules
    const result = await scanToken(tokenAddress, {
      ...options,
      forceRescan: true,
      skipIfActive: true,
      modulesToRun: Array.from(modulesToRun), // Pass modules to run (for future optimization)
    });

    if (result.status === "success") {
      logger.info(`[ReactiveScanner] Re-scan completed for ${tokenAddress.slice(0, 8)}...`);
    } else if (result.status === "already_scanning") {
      logger.debug(`[ReactiveScanner] Scan already in progress for ${tokenAddress.slice(0, 8)}...`);
    }
  } catch (error) {
    logger.error(`[ReactiveScanner] Re-scan failed for ${tokenAddress.slice(0, 8)}...`, { error: error.message });
  }
};

/**
 * Initialize reactive scanning listeners
 * Call this once when the service starts
 */
const initializeReactiveScanning = () => {
  logger.info("[ReactiveScanner] Initializing reactive scanning listeners...");

  // Initialize the cache manager with reference to this service
  scanCacheManager.initialize({
    scanToken,
    getScanResults,
    updateScanResults,
  });

  // Listen for holders changes
  tokenScannerEvents.on("holdersChanged", (data) => {
    const { tokenAddress, holdersCount } = data;

    if (!tokenAddress) return;

    // Only trigger if token is actively being watched
    if (!tokenStreamManager.activeTokens?.has(tokenAddress)) {
      return;
    }

    logger.debug(`[ReactiveScanner] Holders changed for ${tokenAddress.slice(0, 8)}... (${holdersCount} holders)`);
    scheduleRescan(tokenAddress, "holdersChanged");
  });

  // Listen for token updates (transactions, price changes, etc.)
  tokenScannerEvents.on("tokenUpdate", (data) => {
    const { tokenAddress, type } = data;

    if (!tokenAddress) return;

    // Only react to specific update types
    if (type === "transactionUpdate") {
      // Only trigger if token is actively being watched
      if (!tokenStreamManager.activeTokens?.has(tokenAddress)) {
        return;
      }

      logger.debug(`[ReactiveScanner] Transaction update for ${tokenAddress.slice(0, 8)}...`);
      scheduleRescan(tokenAddress, "transactionUpdate");
    }
  });

  logger.info("[ReactiveScanner] Reactive scanning initialized");

  return {
    // Expose methods for manual control
    scheduleRescan,
    getDebounceInfo: (tokenAddress) => rescanDebounce.get(tokenAddress),
    clearDebounce: (tokenAddress) => {
      const info = rescanDebounce.get(tokenAddress);
      if (info?.timeout) {
        clearTimeout(info.timeout);
      }
      rescanDebounce.delete(tokenAddress);
    },
    getConfig: () => ({ ...RESCAN_CONFIG }),
  };
};

/**
 * Cleanup reactive scanning (call on shutdown)
 */
const cleanupReactiveScanning = () => {
  logger.info("[ReactiveScanner] Cleaning up...");

  // Clear all pending timeouts
  for (const [tokenAddress, info] of rescanDebounce.entries()) {
    if (info.timeout) {
      clearTimeout(info.timeout);
    }
  }
  rescanDebounce.clear();

  // Remove listeners
  tokenScannerEvents.removeAllListeners("holdersChanged");
  tokenScannerEvents.removeAllListeners("tokenUpdate");

  // Shutdown cache manager
  scanCacheManager.shutdown();

  logger.info("[ReactiveScanner] Cleanup complete");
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

  // Cache operations
  getScanDataFromCache: (tokenAddress) => scanCacheManager.getScanData(tokenAddress),
  refreshScanData: (tokenAddress, options) => scanCacheManager.refreshScanData(tokenAddress, options),
  queueScan: (tokenAddress, options, priority) => scanCacheManager.queueScan(tokenAddress, options, priority),
  getCacheStats: () => scanCacheManager.getStats(),
  getCacheQueueStatus: () => scanCacheManager.getQueueStatus(),

  // Utility functions
  isScanActive,
  getActiveScans,
  cancelScan,

  // Event emission
  emitScannerFindingEvents,

  // Reactive scanning
  initializeReactiveScanning,
  cleanupReactiveScanning,
  scheduleRescan,

  // Constants
  SCAN_STATUS,
  RESCAN_CONFIG,
};