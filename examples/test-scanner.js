/**
 * Test Scanner Example
 *
 * Basic example demonstrating how to use the token scanner
 */

require("dotenv").config();
const scanner = require("../src/index");

// Example token address (replace with actual token)
const TOKEN_ADDRESS = "YourTokenAddressHere";
const DEV_ADDRESS = "YourDevAddressHere"; // Optional

async function runBasicScan() {
  console.log("\n=== Basic Scanner Test ===\n");

  try {
    // Test 1: Bundle Detection
    console.log("1. Testing Bundle Detection...");
    const bundles = await scanner.detectBundles(TOKEN_ADDRESS);
    console.log(`   ✓ Found ${bundles.totalBundlesFound} bundles`);
    console.log(`   ✓ ${bundles.bundledTotal}% of supply is bundled`);
    console.log(
      `   ✓ ${bundles.highConfidenceBundles} high-confidence bundles\n`
    );

    // Test 2: Top Holders
    console.log("2. Testing Top Holders...");
    const holders = await scanner.getTopHolders(TOKEN_ADDRESS, 10);
    console.log(`   ✓ Retrieved ${holders.length} top holders`);
    if (holders.length > 0) {
      const whales = holders.filter((h) => h.walletType === "whale");
      console.log(`   ✓ ${whales.length} whale wallets detected`);

      const avgRoi =
        holders.reduce((sum, h) => sum + h.roi, 0) / holders.length;
      console.log(`   ✓ Average holder ROI: ${avgRoi.toFixed(2)}%\n`);
    }

    // Test 3: Early Buyers
    console.log("3. Testing Early Buyers...");
    const earlyBuyers = await scanner.getEarlyBuyers(TOKEN_ADDRESS, 10);
    console.log(`   ✓ Retrieved ${earlyBuyers.buyers.length} early buyers`);
    console.log(`   ✓ ${earlyBuyers.stats.hold} still holding`);
    console.log(`   ✓ ${earlyBuyers.stats.sellAll} sold everything`);
    console.log(`   ✓ ${earlyBuyers.stats.gotMore} accumulated more\n`);

    // Test 4: Dev History (if dev address provided)
    if (DEV_ADDRESS && DEV_ADDRESS !== "YourDevAddressHere") {
      console.log("4. Testing Dev History...");
      const history = await scanner.getDevHistory(
        DEV_ADDRESS,
        TOKEN_ADDRESS,
        5
      );
      console.log(`   ✓ Retrieved ${history.length} previous tokens`);

      if (history.length > 0) {
        const stats = scanner.getDevStats(history);
        console.log(`   ✓ ${stats.migratedCount} successful migrations`);
        console.log(`   ✓ ${stats.successRate}% success rate\n`);
      }
    } else {
      console.log("4. Skipping Dev History (no address provided)\n");
    }

    console.log("=== All Tests Completed Successfully ===\n");
  } catch (error) {
    console.error("Error during scan:", error);
    process.exit(1);
  }
}

async function runComprehensiveScan() {
  console.log("\n=== Comprehensive Token Scan ===\n");

  try {
    const results = await scanner.scanToken(TOKEN_ADDRESS, {
      topHoldersLimit: 20,
      earlyBuyersLimit: 20,
      devAddress: DEV_ADDRESS !== "YourDevAddressHere" ? DEV_ADDRESS : null,
      devHistoryLimit: 10,
    });

    console.log("Scan Results:");
    console.log(`Token: ${results.tokenAddress}`);
    console.log(`Time: ${results.timestamp}`);
    console.log("\nModules:");
    console.log(
      `- Bundles: ${results.modules.bundles?.totalBundlesFound || 0} found`
    );
    console.log(
      `- Top Holders: ${results.modules.topHolders?.length || 0} retrieved`
    );
    console.log(
      `- Early Buyers: ${
        results.modules.earlyBuyers?.buyers.length || 0
      } retrieved`
    );
    console.log(
      `- Dev History: ${results.modules.devHistory?.length || 0} tokens`
    );

    console.log("\n=== Comprehensive Scan Complete ===\n");
  } catch (error) {
    console.error("Error during comprehensive scan:", error);
    process.exit(1);
  }
}

// Run tests
async function main() {
  if (TOKEN_ADDRESS === "YourTokenAddressHere") {
    console.error(
      "\n❌ Please set TOKEN_ADDRESS to a valid token address in the example file\n"
    );
    process.exit(1);
  }

  // Run basic scan
  await runBasicScan();

  // Optionally run comprehensive scan
  // await runComprehensiveScan();
}

main();
