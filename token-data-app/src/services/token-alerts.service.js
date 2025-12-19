/**
 * Token Alerts Service
 * Detects and emits important token events:
 * - Token migration (bonding curve to DEX)
 * - Low liquidity warnings
 * - Risk detection (rug pull indicators)
 * - Large transactions (whale activity)
 * - Significant price movements
 * - Dev wallet activity
 */

const { createLogger } = require("../utils/logger");
const tokenScannerEvents = require("./event-emitter.service");

const logger = createLogger("TOKEN-ALERTS");

// Alert thresholds (configurable)
const THRESHOLDS = {
  // Liquidity thresholds (in USD)
  LOW_LIQUIDITY: 5000, // Alert when liquidity drops below $5k
  CRITICAL_LIQUIDITY: 1000, // Critical alert below $1k

  // Price movement thresholds (percentage)
  PRICE_PUMP: 20, // 20% price increase in short time
  PRICE_DUMP: -15, // 15% price decrease in short time

  // Transaction thresholds (in USD)
  WHALE_TRANSACTION: 10000, // $10k+ transaction
  LARGE_TRANSACTION: 5000, // $5k+ transaction

  // Holder thresholds
  TOP_HOLDER_CONCENTRATION: 50, // Alert if top 10 hold > 50%
  DEV_HOLDINGS_HIGH: 10, // Alert if dev holds > 10%

  // Bonding curve thresholds
  MIGRATION_THRESHOLD: 95, // Migration when bonding > 95%
  NEAR_MIGRATION: 85, // Near migration alert at 85%

  // Time windows (in seconds)
  PRICE_WINDOW: 300, // 5 minute window for price alerts
  COOLDOWN: 60, // 1 minute cooldown between same alerts
};

// Track recent alerts to prevent spam
const recentAlerts = new Map(); // tokenAddress -> { alertType -> lastAlertTime }

// Track previous state for comparison
const previousState = new Map(); // tokenAddress -> { liquidity, price, bondingProgress, etc }

/**
 * Check if alert should be sent (cooldown check)
 * @param {string} tokenAddress - Token address
 * @param {string} alertType - Type of alert
 * @returns {boolean} - Whether alert should be sent
 */
function shouldSendAlert(tokenAddress, alertType) {
  const now = Date.now();
  const tokenAlerts = recentAlerts.get(tokenAddress) || {};
  const lastAlert = tokenAlerts[alertType] || 0;

  if (now - lastAlert < THRESHOLDS.COOLDOWN * 1000) {
    return false;
  }

  // Update last alert time
  tokenAlerts[alertType] = now;
  recentAlerts.set(tokenAddress, tokenAlerts);
  return true;
}

/**
 * Emit alert event
 * @param {string} tokenAddress - Token address
 * @param {string} alertType - Type of alert
 * @param {string} severity - Alert severity (info, warning, critical)
 * @param {Object} data - Alert data
 */
function emitAlert(tokenAddress, alertType, severity, data) {
  if (!shouldSendAlert(tokenAddress, alertType)) {
    return;
  }

  const alert = {
    tokenAddress,
    alertType,
    severity,
    data,
    timestamp: Date.now(),
  };

  logger.info(`🚨 Token Alert: ${alertType}`, {
    tokenAddress: tokenAddress.slice(0, 8) + "...",
    severity,
    ...data,
  });

  // Emit to event system
  tokenScannerEvents.emit("tokenAlert", alert);

  // Also emit as a specific tokenUpdate type for WebSocket clients
  tokenScannerEvents.emitTokenUpdate({
    tokenAddress,
    type: "alert",
    data: alert,
  });
}

/**
 * Check for token migration (bonding curve graduation)
 * @param {string} tokenAddress - Token address
 * @param {Object} tokenData - Token data
 */
function checkMigration(tokenAddress, tokenData) {
  const bondingProgress =
    tokenData.pool?.curvePercentage ||
    tokenData.curvePercentage ||
    tokenData.bondingProgress ||
    0;

  const prev = previousState.get(tokenAddress) || {};
  const prevBonding = prev.bondingProgress || 0;

  // Check for migration completion (transition from bonding to graduated)
  const isPumpFun =
    tokenData.pool?.market === "pumpfun" ||
    tokenData.launchPadName === "pumpfun";
  const wasOnBondingCurve = prevBonding < 100;
  const isGraduated =
    bondingProgress >= 100 ||
    tokenData.pool?.market === "raydium" ||
    tokenData.pool?.market === "meteora";

  if (isPumpFun && wasOnBondingCurve && isGraduated) {
    emitAlert(tokenAddress, "MIGRATION_COMPLETE", "info", {
      message: "Token has graduated from bonding curve to DEX",
      previousMarket: "pumpfun",
      newMarket: tokenData.pool?.market || "raydium",
      bondingProgress: 100,
      liquidity: tokenData.liquidity?.value || tokenData.pool?.liquidity?.usd,
    });
  }
  // Near migration alert
  else if (
    bondingProgress >= THRESHOLDS.NEAR_MIGRATION &&
    prevBonding < THRESHOLDS.NEAR_MIGRATION
  ) {
    emitAlert(tokenAddress, "NEAR_MIGRATION", "info", {
      message: `Token is ${bondingProgress.toFixed(1)}% to migration`,
      bondingProgress,
      remainingToMigration: 100 - bondingProgress,
    });
  }

  // Update state
  prev.bondingProgress = bondingProgress;
  previousState.set(tokenAddress, prev);
}

/**
 * Check for low liquidity
 * @param {string} tokenAddress - Token address
 * @param {Object} tokenData - Token data
 */
function checkLiquidity(tokenAddress, tokenData) {
  const liquidity =
    tokenData.liquidity?.value || tokenData.pool?.liquidity?.usd || 0;

  const prev = previousState.get(tokenAddress) || {};
  const prevLiquidity = prev.liquidity || liquidity;

  // Critical liquidity
  if (
    liquidity < THRESHOLDS.CRITICAL_LIQUIDITY &&
    prevLiquidity >= THRESHOLDS.CRITICAL_LIQUIDITY
  ) {
    emitAlert(tokenAddress, "CRITICAL_LIQUIDITY", "critical", {
      message: `Liquidity critically low: $${liquidity.toFixed(2)}`,
      liquidity,
      previousLiquidity: prevLiquidity,
      dropPercent: (
        ((prevLiquidity - liquidity) / prevLiquidity) *
        100
      ).toFixed(2),
    });
  }
  // Low liquidity warning
  else if (
    liquidity < THRESHOLDS.LOW_LIQUIDITY &&
    prevLiquidity >= THRESHOLDS.LOW_LIQUIDITY
  ) {
    emitAlert(tokenAddress, "LOW_LIQUIDITY", "warning", {
      message: `Liquidity dropped below $${THRESHOLDS.LOW_LIQUIDITY}`,
      liquidity,
      previousLiquidity: prevLiquidity,
      dropPercent: (
        ((prevLiquidity - liquidity) / prevLiquidity) *
        100
      ).toFixed(2),
    });
  }
  // Liquidity removed (large drop)
  else if (prevLiquidity > 0 && liquidity < prevLiquidity * 0.5) {
    emitAlert(tokenAddress, "LIQUIDITY_REMOVED", "critical", {
      message: "More than 50% of liquidity removed",
      liquidity,
      previousLiquidity: prevLiquidity,
      dropPercent: (
        ((prevLiquidity - liquidity) / prevLiquidity) *
        100
      ).toFixed(2),
    });
  }

  prev.liquidity = liquidity;
  previousState.set(tokenAddress, prev);
}

/**
 * Check for risk indicators
 * @param {string} tokenAddress - Token address
 * @param {Object} tokenData - Token data
 */
function checkRisks(tokenAddress, tokenData) {
  const risks = [];

  // Check for freeze authority
  if (tokenData.pool?.security?.freezeAuthority) {
    risks.push({
      type: "FREEZE_AUTHORITY",
      severity: "warning",
      message: "Token has active freeze authority",
    });
  }

  // Check for mint authority
  if (tokenData.pool?.security?.mintAuthority) {
    risks.push({
      type: "MINT_AUTHORITY",
      severity: "warning",
      message: "Token has active mint authority (can create more tokens)",
    });
  }

  // Check top holder concentration
  const top10Percentage =
    tokenData.topTenHoldersPercentage ||
    tokenData.pool?.topTenHoldersPercentage ||
    0;
  if (top10Percentage > THRESHOLDS.TOP_HOLDER_CONCENTRATION) {
    risks.push({
      type: "HIGH_CONCENTRATION",
      severity: "warning",
      message: `Top 10 holders own ${top10Percentage.toFixed(1)}% of supply`,
      percentage: top10Percentage,
    });
  }

  // Check dev holdings
  const devHoldings = tokenData.devHoldingsPercentage || 0;
  if (devHoldings > THRESHOLDS.DEV_HOLDINGS_HIGH) {
    risks.push({
      type: "HIGH_DEV_HOLDINGS",
      severity: "warning",
      message: `Developer holds ${devHoldings.toFixed(1)}% of supply`,
      percentage: devHoldings,
    });
  }

  // Check for rugged status
  if (tokenData.rugged) {
    risks.push({
      type: "RUGGED",
      severity: "critical",
      message: "Token has been flagged as rugged",
    });
  }

  // Emit risk alerts
  for (const risk of risks) {
    emitAlert(tokenAddress, `RISK_${risk.type}`, risk.severity, risk);
  }
}

/**
 * Check for significant price movements
 * @param {string} tokenAddress - Token address
 * @param {Object} tokenData - Token data
 */
function checkPriceMovement(tokenAddress, tokenData) {
  const price = tokenData.price?.value || tokenData.pool?.price?.usd || 0;

  const prev = previousState.get(tokenAddress) || {};
  const prevPrice = prev.price || price;

  if (prevPrice > 0 && price > 0) {
    const changePercent = ((price - prevPrice) / prevPrice) * 100;

    // Large pump
    if (changePercent >= THRESHOLDS.PRICE_PUMP) {
      emitAlert(tokenAddress, "PRICE_PUMP", "info", {
        message: `Price pumped ${changePercent.toFixed(1)}%`,
        price,
        previousPrice: prevPrice,
        changePercent: changePercent.toFixed(2),
      });
    }
    // Large dump
    else if (changePercent <= THRESHOLDS.PRICE_DUMP) {
      emitAlert(tokenAddress, "PRICE_DUMP", "warning", {
        message: `Price dumped ${Math.abs(changePercent).toFixed(1)}%`,
        price,
        previousPrice: prevPrice,
        changePercent: changePercent.toFixed(2),
      });
    }
  }

  prev.price = price;
  previousState.set(tokenAddress, prev);
}

/**
 * Check transaction for whale activity
 * @param {string} tokenAddress - Token address
 * @param {Object} transaction - Transaction data
 */
function checkWhaleActivity(tokenAddress, transaction) {
  const amount =
    transaction.amountUsd ||
    transaction.valueUsd ||
    transaction.solAmount * 150 || // Rough SOL to USD
    0;

  if (amount >= THRESHOLDS.WHALE_TRANSACTION) {
    const isBuy = transaction.type === "buy" || transaction.side === "buy";
    emitAlert(tokenAddress, isBuy ? "WHALE_BUY" : "WHALE_SELL", "info", {
      message: `Whale ${isBuy ? "buy" : "sell"}: $${amount.toLocaleString()}`,
      amount,
      type: isBuy ? "buy" : "sell",
      wallet: transaction.wallet || transaction.maker,
      signature: transaction.signature || transaction.txHash,
    });
  } else if (amount >= THRESHOLDS.LARGE_TRANSACTION) {
    const isBuy = transaction.type === "buy" || transaction.side === "buy";
    emitAlert(tokenAddress, isBuy ? "LARGE_BUY" : "LARGE_SELL", "info", {
      message: `Large ${isBuy ? "buy" : "sell"}: $${amount.toLocaleString()}`,
      amount,
      type: isBuy ? "buy" : "sell",
      wallet: transaction.wallet || transaction.maker,
    });
  }
}

/**
 * Check dev wallet activity
 * @param {string} tokenAddress - Token address
 * @param {Object} devData - Dev holdings data
 */
function checkDevActivity(tokenAddress, devData) {
  const prev = previousState.get(tokenAddress) || {};
  const prevDevHoldings = prev.devHoldings || 0;
  const currentDevHoldings = devData.percentage || devData.holding || 0;

  // Dev sold significant amount
  if (prevDevHoldings > 0 && currentDevHoldings < prevDevHoldings * 0.5) {
    emitAlert(tokenAddress, "DEV_SOLD", "warning", {
      message: "Developer sold more than 50% of their holdings",
      previousHoldings: prevDevHoldings,
      currentHoldings: currentDevHoldings,
      soldPercent: (
        ((prevDevHoldings - currentDevHoldings) / prevDevHoldings) *
        100
      ).toFixed(2),
    });
  }
  // Dev sold everything
  else if (prevDevHoldings > 1 && currentDevHoldings < 0.1) {
    emitAlert(tokenAddress, "DEV_DUMPED", "critical", {
      message: "Developer dumped all holdings",
      previousHoldings: prevDevHoldings,
      currentHoldings: currentDevHoldings,
    });
  }

  prev.devHoldings = currentDevHoldings;
  previousState.set(tokenAddress, prev);
}

/**
 * Check snipers data for alerts
 * @param {string} tokenAddress - Token address
 * @param {Object} snipersData - Snipers data
 */
function checkSnipers(tokenAddress, snipersData) {
  const sniperCount =
    snipersData.count ||
    (Array.isArray(snipersData.wallets) ? snipersData.wallets.length : 0) ||
    0;
  const sniperPercentage = snipersData.totalPercentage || 0;

  // High sniper activity
  if (sniperCount >= 10 && sniperPercentage > 20) {
    emitAlert(tokenAddress, "HIGH_SNIPER_ACTIVITY", "warning", {
      message: `${sniperCount} snipers holding ${sniperPercentage.toFixed(
        1
      )}% of supply`,
      count: sniperCount,
      percentage: sniperPercentage,
    });
  }
}

/**
 * Check insiders data for alerts
 * @param {string} tokenAddress - Token address
 * @param {Object} insidersData - Insiders data
 */
function checkInsiders(tokenAddress, insidersData) {
  const insiderCount =
    insidersData.count ||
    (Array.isArray(insidersData.wallets) ? insidersData.wallets.length : 0) ||
    0;
  const insiderPercentage = insidersData.totalPercentage || 0;

  // High insider concentration
  if (insiderPercentage > 30) {
    emitAlert(tokenAddress, "HIGH_INSIDER_HOLDINGS", "warning", {
      message: `Insiders holding ${insiderPercentage.toFixed(1)}% of supply`,
      count: insiderCount,
      percentage: insiderPercentage,
    });
  }
}

/**
 * Process primary update and check for alerts
 * @param {string} tokenAddress - Token address
 * @param {Object} tokenData - Token data
 */
function processPrimaryUpdate(tokenAddress, tokenData) {
  try {
    checkMigration(tokenAddress, tokenData);
    checkLiquidity(tokenAddress, tokenData);
    checkRisks(tokenAddress, tokenData);
    checkPriceMovement(tokenAddress, tokenData);
  } catch (error) {
    logger.error("Error processing primary update for alerts", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      error: error.message,
    });
  }
}

/**
 * Process transaction and check for alerts
 * @param {string} tokenAddress - Token address
 * @param {Object} transaction - Transaction data
 */
function processTransaction(tokenAddress, transaction) {
  try {
    checkWhaleActivity(tokenAddress, transaction);
  } catch (error) {
    logger.error("Error processing transaction for alerts", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      error: error.message,
    });
  }
}

/**
 * Process dev holdings update
 * @param {string} tokenAddress - Token address
 * @param {Object} devData - Dev holdings data
 */
function processDevUpdate(tokenAddress, devData) {
  try {
    checkDevActivity(tokenAddress, devData);
  } catch (error) {
    logger.error("Error processing dev update for alerts", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      error: error.message,
    });
  }
}

/**
 * Process snipers update
 * @param {string} tokenAddress - Token address
 * @param {Object} snipersData - Snipers data
 */
function processSnipersUpdate(tokenAddress, snipersData) {
  try {
    checkSnipers(tokenAddress, snipersData);
  } catch (error) {
    logger.error("Error processing snipers update for alerts", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      error: error.message,
    });
  }
}

/**
 * Process insiders update
 * @param {string} tokenAddress - Token address
 * @param {Object} insidersData - Insiders data
 */
function processInsidersUpdate(tokenAddress, insidersData) {
  try {
    checkInsiders(tokenAddress, insidersData);
  } catch (error) {
    logger.error("Error processing insiders update for alerts", {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
      error: error.message,
    });
  }
}

/**
 * Clean up old alert cooldowns (call periodically)
 */
function cleanupOldAlerts() {
  const now = Date.now();
  const maxAge = 5 * 60 * 1000; // 5 minutes

  for (const [tokenAddress, alerts] of recentAlerts.entries()) {
    let hasRecentAlert = false;
    for (const [alertType, lastTime] of Object.entries(alerts)) {
      if (now - lastTime < maxAge) {
        hasRecentAlert = true;
      }
    }
    if (!hasRecentAlert) {
      recentAlerts.delete(tokenAddress);
    }
  }

  // Also clean up old state
  for (const [tokenAddress, state] of previousState.entries()) {
    if (!state.lastUpdate || now - state.lastUpdate > maxAge * 2) {
      previousState.delete(tokenAddress);
    }
  }
}

/**
 * Get current thresholds
 * @returns {Object} - Current threshold values
 */
function getThresholds() {
  return { ...THRESHOLDS };
}

/**
 * Update thresholds dynamically
 * @param {Object} newThresholds - New threshold values
 */
function updateThresholds(newThresholds) {
  Object.assign(THRESHOLDS, newThresholds);
  logger.info("Alert thresholds updated", newThresholds);
}

// Start cleanup interval
setInterval(cleanupOldAlerts, 60000); // Every minute

module.exports = {
  processPrimaryUpdate,
  processTransaction,
  processDevUpdate,
  processSnipersUpdate,
  processInsidersUpdate,
  getThresholds,
  updateThresholds,
  THRESHOLDS,
};
