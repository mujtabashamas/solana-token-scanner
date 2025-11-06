/**
 * Advanced Usage Examples
 *
 * Demonstrates advanced features and utility usage
 */

require("dotenv").config();
const scanner = require("../src/index");

const TOKEN_ADDRESS = "YourTokenAddressHere";

async function analyzeWalletRisk() {
  console.log("\n=== Wallet Risk Analysis ===\n");

  const holders = await scanner.getTopHolders(TOKEN_ADDRESS, 20);

  // Classify wallets by risk
  const highRisk = holders.filter((h) => h.riskScore > 7);
  const mediumRisk = holders.filter(
    (h) => h.riskScore >= 4 && h.riskScore <= 7
  );
  const lowRisk = holders.filter((h) => h.riskScore < 4);

  console.log(`High Risk (>7): ${highRisk.length} wallets`);
  console.log(`Medium Risk (4-7): ${mediumRisk.length} wallets`);
  console.log(`Low Risk (<4): ${lowRisk.length} wallets`);

  if (highRisk.length > 0) {
    console.log("\n⚠️  High Risk Wallets:");
    highRisk.forEach((wallet, i) => {
      console.log(
        `  ${i + 1}. ${wallet.wallet.slice(0, 8)}... (Risk: ${
          wallet.riskScore
        }/10, Type: ${wallet.walletType})`
      );
    });
  }
}

async function findDiamondHands() {
  console.log("\n=== Diamond Hands Analysis ===\n");

  const earlyBuyers = await scanner.getEarlyBuyers(TOKEN_ADDRESS);

  const diamondHands = earlyBuyers.buyers.filter(
    (b) => b.status === "hold" && b.roi > 100
  );

  console.log(`Found ${diamondHands.length} profitable diamond hands holders`);

  if (diamondHands.length > 0) {
    console.log("\nTop Diamond Hands:");
    diamondHands
      .sort((a, b) => b.roi - a.roi)
      .slice(0, 5)
      .forEach((buyer, i) => {
        console.log(
          `  ${i + 1}. ${buyer.wallet.slice(
            0,
            8
          )}... - ROI: ${buyer.roi.toFixed(2)}%, P&L: $${buyer.pnl.toFixed(2)}`
        );
      });
  }
}

async function analyzeBundleRisk() {
  console.log("\n=== Bundle Risk Analysis ===\n");

  const bundleData = await scanner.detectBundles(TOKEN_ADDRESS);

  if (bundleData.totalBundlesFound === 0) {
    console.log("✓ No bundles detected - Low manipulation risk");
    return;
  }

  const highRiskBundles = bundleData.bundles.filter((b) => b.riskScore > 7);
  const mediumRiskBundles = bundleData.bundles.filter(
    (b) => b.riskScore >= 4 && b.riskScore <= 7
  );

  console.log(`Total Bundles: ${bundleData.totalBundlesFound}`);
  console.log(`High Risk (>7): ${highRiskBundles.length}`);
  console.log(`Medium Risk (4-7): ${mediumRiskBundles.length}`);
  console.log(`Supply Bundled: ${bundleData.bundledTotal}%`);

  if (bundleData.bundledTotal > 20) {
    console.log("\n⚠️  Warning: High percentage of supply is bundled");
  }

  if (highRiskBundles.length > 0) {
    console.log("\n⚠️  High Risk Bundles:");
    highRiskBundles.forEach((bundle, i) => {
      console.log(
        `  ${i + 1}. ${bundle.walletCount} wallets, ${
          bundle.totalSupply
        }% supply, patterns: ${bundle.patterns.join(", ")}`
      );
    });
  }
}

async function analyzeDeveloperReputation() {
  console.log("\n=== Developer Reputation Analysis ===\n");

  const DEV_ADDRESS = "YourDevAddressHere"; // Replace with actual dev address

  if (DEV_ADDRESS === "YourDevAddressHere") {
    console.log("Skipped - No dev address provided");
    return;
  }

  const history = await scanner.getDevHistory(DEV_ADDRESS);

  if (history.length === 0) {
    console.log("✓ First-time developer (no previous tokens)");
    return;
  }

  const stats = scanner.getDevStats(history);

  console.log(`Total Tokens Launched: ${stats.totalTokens}`);
  console.log(
    `Successful Migrations: ${stats.migratedCount} (${stats.successRate}%)`
  );
  console.log(`Suspected Rugs: ${stats.ruggedCount}`);
  console.log(`Abandoned Projects: ${stats.abandonedCount}`);
  console.log(`Average Market Cap: $${stats.averageMarketCap.toFixed(2)}`);

  // Reputation assessment
  if (stats.successRate > 30) {
    console.log("\n✓ Good developer reputation");
  } else if (stats.ruggedCount > 2) {
    console.log("\n⚠️  Warning: Multiple suspected rug pulls");
  } else if (stats.abandonedCount > stats.totalTokens * 0.5) {
    console.log("\n⚠️  Warning: High abandonment rate");
  } else {
    console.log("\n⚠️  Mixed developer reputation");
  }
}

async function detectWhales() {
  console.log("\n=== Whale Detection ===\n");

  const holders = await scanner.getTopHolders(TOKEN_ADDRESS);
  const { detectWhaleWallet } = scanner.utils;

  const whales = holders
    .map((h) => ({
      ...h,
      whaleInfo: detectWhaleWallet(h),
    }))
    .filter((h) => h.whaleInfo.isWhale);

  console.log(`Found ${whales.length} whale wallets`);

  // Group by tier
  const megaWhales = whales.filter((w) => w.whaleInfo.tier === "mega");
  const largeWhales = whales.filter((w) => w.whaleInfo.tier === "large");
  const mediumWhales = whales.filter((w) => w.whaleInfo.tier === "medium");

  console.log(`  Mega Whales (≥$1M): ${megaWhales.length}`);
  console.log(`  Large Whales (≥$500K): ${largeWhales.length}`);
  console.log(`  Medium Whales (≥$50K): ${mediumWhales.length}`);

  if (megaWhales.length > 0) {
    console.log("\n🐋 Mega Whales:");
    megaWhales.forEach((whale, i) => {
      console.log(
        `  ${i + 1}. ${whale.wallet.slice(
          0,
          8
        )}... - $${whale.whaleInfo.portfolioValue.toLocaleString()}`
      );
    });
  }
}

async function analyzeHolderConcentration() {
  console.log("\n=== Holder Concentration Analysis ===\n");

  const holders = await scanner.getTopHolders(TOKEN_ADDRESS, 20);
  const stats = scanner.getHolderStats(holders);

  const top10Supply = holders
    .slice(0, 10)
    .reduce((sum, h) => sum + h.holdingPercent, 0);
  const top5Supply = holders
    .slice(0, 5)
    .reduce((sum, h) => sum + h.holdingPercent, 0);

  console.log(`Top 5 holders: ${top5Supply.toFixed(2)}% of supply`);
  console.log(`Top 10 holders: ${top10Supply.toFixed(2)}% of supply`);
  console.log(`Total holders analyzed: ${stats.totalHolders}`);

  if (top5Supply > 50) {
    console.log(
      "\n⚠️  Warning: High concentration - top 5 holders control >50%"
    );
  } else if (top10Supply > 70) {
    console.log(
      "\n⚠️  Warning: High concentration - top 10 holders control >70%"
    );
  } else {
    console.log("\n✓ Healthy distribution");
  }
}

// Run all analyses
async function main() {
  if (TOKEN_ADDRESS === "YourTokenAddressHere") {
    console.error("\n❌ Please set TOKEN_ADDRESS in the example file\n");
    process.exit(1);
  }

  await analyzeWalletRisk();
  await findDiamondHands();
  await analyzeBundleRisk();
  await detectWhales();
  await analyzeHolderConcentration();
  await analyzeDeveloperReputation();

  console.log("\n=== Analysis Complete ===\n");
}

main();
