/**
 * Transaction Analyzer Utility
 *
 * Functions for analyzing transaction patterns and history
 */

const CONFIG = require("../config");

/**
 * Analyze transaction patterns
 * @param {Array} transactions - Transaction history
 * @returns {Object} Pattern analysis
 */
function analyzeTransactionPatterns(transactions) {
  if (!transactions || transactions.length === 0) {
    return {
      totalTransactions: 0,
      patterns: [],
      suspiciousActivity: false,
    };
  }

  const patterns = [];

  // Check for rapid trading
  const rapidTrading = detectRapidTrading(transactions);
  if (rapidTrading.detected) patterns.push(rapidTrading);

  // Check for wash trading
  const washTrading = detectWashTrading(transactions);
  if (washTrading.detected) patterns.push(washTrading);

  // Check for coordinated activity
  const coordinated = detectCoordinatedActivity(transactions);
  if (coordinated.detected) patterns.push(coordinated);

  const suspiciousActivity = patterns.some((p) => p.suspicious);

  return {
    totalTransactions: transactions.length,
    patterns,
    suspiciousActivity,
    riskScore: calculateTransactionRiskScore(patterns),
  };
}

/**
 * Detect rapid trading pattern
 */
function detectRapidTrading(transactions) {
  const minTxThreshold =
    CONFIG.WALLET_CLASSIFICATION.HIGH_FREQUENCY_TRADING_THRESHOLD;

  if (transactions.length < minTxThreshold) {
    return { detected: false, type: "rapid_trading" };
  }

  // Check trades within 1 minute
  let rapidCount = 0;
  for (let i = 1; i < transactions.length; i++) {
    const timeDiff =
      new Date(transactions[i].timestamp) -
      new Date(transactions[i - 1].timestamp);
    if (timeDiff < 60000) {
      // Less than 1 minute
      rapidCount++;
    }
  }

  const rapidRatio = rapidCount / transactions.length;

  return {
    detected: rapidRatio > 0.3,
    type: "rapid_trading",
    ratio: rapidRatio,
    count: rapidCount,
    suspicious: rapidRatio > 0.5,
  };
}

/**
 * Detect wash trading pattern
 */
function detectWashTrading(transactions) {
  if (transactions.length < 4) {
    return { detected: false, type: "wash_trading" };
  }

  // Look for buy-sell-buy-sell patterns with similar amounts
  let washCount = 0;
  for (let i = 0; i < transactions.length - 3; i++) {
    const tx1 = transactions[i];
    const tx2 = transactions[i + 1];
    const tx3 = transactions[i + 2];
    const tx4 = transactions[i + 3];

    if (
      tx1.type === "buy" &&
      tx2.type === "sell" &&
      tx3.type === "buy" &&
      tx4.type === "sell"
    ) {
      const amount1 = tx1.amount || 0;
      const amount2 = tx2.amount || 0;
      const amountDiff =
        Math.abs(amount1 - amount2) / Math.max(amount1, amount2);

      if (amountDiff < 0.1) {
        // Within 10%
        washCount++;
      }
    }
  }

  return {
    detected: washCount > 0,
    type: "wash_trading",
    count: washCount,
    suspicious: washCount > 2,
  };
}

/**
 * Detect coordinated activity
 */
function detectCoordinatedActivity(transactions) {
  // Group transactions by time windows (uses bundle detection timing threshold)
  const timeWindow = CONFIG.BUNDLE_DETECTION.TIMING_THRESHOLD_MS;
  const groups = new Map();

  transactions.forEach((tx) => {
    const time = new Date(tx.timestamp).getTime();
    const bucket = Math.floor(time / timeWindow);

    if (!groups.has(bucket)) {
      groups.set(bucket, []);
    }
    groups.get(bucket).push(tx);
  });

  // Check for unusual clustering
  let maxCluster = 0;
  let totalClusters = 0;

  groups.forEach((group) => {
    if (group.length > maxCluster) {
      maxCluster = group.length;
    }
    if (group.length > 3) {
      totalClusters++;
    }
  });

  return {
    detected: maxCluster > 5,
    type: "coordinated_activity",
    maxClusterSize: maxCluster,
    clusterCount: totalClusters,
    suspicious: maxCluster > 10,
  };
}

/**
 * Calculate transaction risk score
 */
function calculateTransactionRiskScore(patterns) {
  let risk = 0;

  patterns.forEach((pattern) => {
    if (pattern.suspicious) {
      risk += 3;
    } else if (pattern.detected) {
      risk += 1;
    }
  });

  return Math.min(risk, 10);
}

/**
 * Get transaction statistics
 * @param {Array} transactions - Transaction history
 * @returns {Object} Statistics
 */
function getTransactionStats(transactions) {
  if (!transactions || transactions.length === 0) {
    return {
      total: 0,
      buys: 0,
      sells: 0,
      avgAmount: 0,
      totalVolume: 0,
    };
  }

  const buys = transactions.filter((tx) => tx.type === "buy").length;
  const sells = transactions.filter((tx) => tx.type === "sell").length;
  const totalVolume = transactions.reduce(
    (sum, tx) => sum + (tx.amount || 0),
    0
  );
  const avgAmount = totalVolume / transactions.length;

  return {
    total: transactions.length,
    buys,
    sells,
    avgAmount: Number(avgAmount.toFixed(2)),
    totalVolume: Number(totalVolume.toFixed(2)),
    buyRatio: Number((buys / transactions.length).toFixed(2)),
  };
}

/**
 * Find transaction clusters
 * @param {Array} transactions - Transaction history
 * @param {number} timeWindow - Time window in milliseconds (optional, uses config default)
 * @returns {Array} Clusters
 */
function findTransactionClusters(transactions, timeWindow = null) {
  const clusterWindow =
    timeWindow || CONFIG.BUNDLE_DETECTION.TIMING_THRESHOLD_MS;
  const clusters = [];
  const sorted = [...transactions].sort(
    (a, b) => new Date(a.timestamp) - new Date(b.timestamp)
  );

  let currentCluster = [];
  let clusterStart = null;

  sorted.forEach((tx) => {
    const txTime = new Date(tx.timestamp).getTime();

    if (!clusterStart) {
      clusterStart = txTime;
      currentCluster = [tx];
    } else if (txTime - clusterStart < clusterWindow) {
      currentCluster.push(tx);
    } else {
      if (currentCluster.length > 1) {
        clusters.push({
          transactions: currentCluster,
          startTime: new Date(clusterStart),
          endTime: new Date(
            currentCluster[currentCluster.length - 1].timestamp
          ),
          count: currentCluster.length,
        });
      }
      clusterStart = txTime;
      currentCluster = [tx];
    }
  });

  // Add last cluster
  if (currentCluster.length > 1) {
    clusters.push({
      transactions: currentCluster,
      startTime: new Date(clusterStart),
      endTime: new Date(currentCluster[currentCluster.length - 1].timestamp),
      count: currentCluster.length,
    });
  }

  return clusters;
}

module.exports = {
  analyzeTransactionPatterns,
  detectRapidTrading,
  detectWashTrading,
  detectCoordinatedActivity,
  getTransactionStats,
  findTransactionClusters,
};
