/**
 * Advanced Bundle Analyzer
 *
 * Sophisticated algorithms for detecting coordinated wallet bundles
 * Based on transaction patterns, timing, and amounts
 */

const CONFIG = require("../config");

/**
 * Analyze bundle patterns with advanced scoring
 * @param {Array} wallets - Array of wallet data
 * @param {Array} transactions - Transaction history
 * @returns {Object} Bundle analysis with scoring
 */
function analyzeBundlePatterns(wallets, transactions = []) {
  if (!wallets || wallets.length < CONFIG.BUNDLE_DETECTION.MIN_WALLETS) {
    return { bundles: [], confidence: 0, patterns: [] };
  }

  const bundles = [];
  const analyzed = new Set();

  // Group by timing similarity
  const timingGroups = groupByTiming(wallets, transactions);

  // Group by amount similarity
  const amountGroups = groupByAmount(wallets);

  // Group by funding source
  const fundingGroups = groupByFunding(wallets, transactions);

  // Find intersections (wallets in multiple groups = higher confidence)
  const bundleCandidates = findIntersections(
    timingGroups,
    amountGroups,
    fundingGroups
  );

  bundleCandidates.forEach((candidate, index) => {
    if (candidate.wallets.length >= CONFIG.BUNDLE_DETECTION.MIN_WALLETS) {
      const bundle = {
        id: index + 1,
        wallets: candidate.wallets,
        confidence: calculateBundleConfidence(candidate),
        patterns: candidate.patterns,
        metrics: calculateBundleMetrics(candidate.wallets, wallets),
        riskScore: calculateRiskScore(candidate),
      };
      bundles.push(bundle);
    }
  });

  return {
    bundles,
    totalBundles: bundles.length,
    highConfidenceBundles: bundles.filter(
      (b) => b.confidence > CONFIG.BUNDLE_DETECTION.CONFIDENCE_THRESHOLD
    ).length,
    patterns: extractPatterns(bundles),
  };
}

/**
 * Group wallets by transaction timing
 */
function groupByTiming(wallets, transactions) {
  const groups = [];
  const timeWindow = CONFIG.BUNDLE_DETECTION.TIMING_THRESHOLD_MS;

  wallets.forEach((wallet) => {
    const walletTxs = transactions.filter((tx) => tx.wallet === wallet.wallet);
    if (walletTxs.length === 0) return;

    const firstTx = walletTxs[0];
    const firstTxTime = new Date(firstTx.timestamp).getTime();

    // Find group within time window
    let foundGroup = false;
    for (const group of groups) {
      const groupTime = new Date(group.refTime).getTime();
      if (Math.abs(firstTxTime - groupTime) < timeWindow) {
        group.wallets.push(wallet.wallet);
        foundGroup = true;
        break;
      }
    }

    if (!foundGroup) {
      groups.push({
        refTime: firstTx.timestamp,
        wallets: [wallet.wallet],
        pattern: "timing",
      });
    }
  });

  return groups.filter(
    (g) => g.wallets.length >= CONFIG.BUNDLE_DETECTION.MIN_WALLETS
  );
}

/**
 * Group wallets by investment amount similarity
 */
function groupByAmount(wallets) {
  const groups = [];
  const threshold = CONFIG.BUNDLE_DETECTION.AMOUNT_SIMILARITY_THRESHOLD;

  wallets.forEach((wallet) => {
    const amount = wallet.totalInvested || wallet.invested || 0;
    if (amount === 0) return;

    let foundGroup = false;
    for (const group of groups) {
      const avgAmount = group.totalAmount / group.wallets.length;
      const variance = Math.abs(amount - avgAmount) / avgAmount;

      if (variance < threshold) {
        group.wallets.push(wallet.wallet);
        group.totalAmount += amount;
        foundGroup = true;
        break;
      }
    }

    if (!foundGroup) {
      groups.push({
        totalAmount: amount,
        wallets: [wallet.wallet],
        pattern: "amount",
      });
    }
  });

  return groups.filter(
    (g) => g.wallets.length >= CONFIG.BUNDLE_DETECTION.MIN_WALLETS
  );
}

/**
 * Group wallets by funding source
 */
function groupByFunding(wallets, transactions) {
  const fundingMap = new Map();

  wallets.forEach((wallet) => {
    // Find wallet's funding transaction
    const funding = transactions.find(
      (tx) => tx.wallet === wallet.wallet && tx.type === "FUNDING"
    );

    if (funding && funding.source) {
      if (!fundingMap.has(funding.source)) {
        fundingMap.set(funding.source, {
          source: funding.source,
          wallets: [],
          pattern: "funding",
        });
      }
      fundingMap.get(funding.source).wallets.push(wallet.wallet);
    }
  });

  return Array.from(fundingMap.values()).filter(
    (g) => g.wallets.length >= CONFIG.BUNDLE_DETECTION.MIN_WALLETS
  );
}

/**
 * Find intersections between different grouping methods
 */
function findIntersections(timingGroups, amountGroups, fundingGroups) {
  const candidates = [];

  // Check timing + amount overlap
  timingGroups.forEach((tGroup) => {
    amountGroups.forEach((aGroup) => {
      const overlap = tGroup.wallets.filter((w) => aGroup.wallets.includes(w));
      if (overlap.length >= CONFIG.BUNDLE_DETECTION.MIN_WALLETS) {
        candidates.push({
          wallets: overlap,
          patterns: ["timing", "amount"],
          scores: { timing: 1, amount: 1 },
        });
      }
    });
  });

  // Check all three overlaps (highest confidence)
  timingGroups.forEach((tGroup) => {
    amountGroups.forEach((aGroup) => {
      fundingGroups.forEach((fGroup) => {
        const overlap = tGroup.wallets
          .filter((w) => aGroup.wallets.includes(w))
          .filter((w) => fGroup.wallets.includes(w));

        if (overlap.length >= CONFIG.BUNDLE_DETECTION.MIN_WALLETS) {
          candidates.push({
            wallets: overlap,
            patterns: ["timing", "amount", "funding"],
            scores: { timing: 1, amount: 1, funding: 1 },
          });
        }
      });
    });
  });

  return candidates;
}

/**
 * Calculate bundle confidence score (0-1)
 */
function calculateBundleConfidence(candidate) {
  let score = 0;
  const patterns = candidate.patterns.length;

  // Base score from pattern count
  score += patterns * 0.25;

  // Bonus for wallet count
  const walletBonus = Math.min(candidate.wallets.length / 10, 0.25);
  score += walletBonus;

  // Cap at 1.0
  return Math.min(score, 1.0);
}

/**
 * Calculate bundle metrics
 */
function calculateBundleMetrics(bundleWallets, allWallets) {
  const walletData = allWallets.filter((w) => bundleWallets.includes(w.wallet));

  const totalSupply = walletData.reduce(
    (sum, w) => sum + (w.holdingPercent || 0),
    0
  );
  const totalValue = walletData.reduce(
    (sum, w) => sum + (w.currentValue || 0),
    0
  );
  const totalInvested = walletData.reduce(
    (sum, w) => sum + (w.totalInvested || 0),
    0
  );

  return {
    walletCount: bundleWallets.length,
    totalSupply: Number(totalSupply.toFixed(2)),
    totalValue: Number(totalValue.toFixed(2)),
    totalInvested: Number(totalInvested.toFixed(2)),
    avgInvestment: Number((totalInvested / bundleWallets.length).toFixed(2)),
  };
}

/**
 * Calculate risk score for bundle (0-10)
 */
function calculateRiskScore(candidate) {
  let risk = 0;

  // More patterns = higher risk
  risk += candidate.patterns.length * 2;

  // More wallets = higher risk
  risk += Math.min(candidate.wallets.length / 5, 3);

  // Cap at 10
  return Math.min(risk, 10);
}

/**
 * Extract common patterns from bundles
 */
function extractPatterns(bundles) {
  const patterns = {
    coordinatedBuying: 0,
    sameFunding: 0,
    similarAmounts: 0,
    simultaneousActivity: 0,
  };

  bundles.forEach((bundle) => {
    if (bundle.patterns.includes("timing")) patterns.coordinatedBuying++;
    if (bundle.patterns.includes("funding")) patterns.sameFunding++;
    if (bundle.patterns.includes("amount")) patterns.similarAmounts++;
    if (bundle.patterns.length >= 2) patterns.simultaneousActivity++;
  });

  return patterns;
}

module.exports = {
  analyzeBundlePatterns,
  calculateBundleConfidence,
  calculateRiskScore,
};
