/**
 * Scanner Realtime Bridge - Unit Test
 * 
 * This test reads mock data from files, processes transactions through the bridge,
 * and writes enriched results to output files. No server or external services required.
 * 
 * Usage:
 *   node test/test-scanner-bridge-unit.js
 * 
 * Input Files:
 *   - test/fixtures/mock-scan-data.json       - Initial token scan data
 *   - test/fixtures/mock-transactions.json    - Mock WebSocket transactions
 * 
 * Output Files:
 *   - test/output/enriched-transactions.json  - All enriched transactions
 *   - test/output/enrichment-summary.json     - Summary statistics
 *   - test/output/wallet-classifications.json - Wallet classification breakdown
 */

const fs = require("fs");
const path = require("path");
const { 
  ScannerRealtimeBridgeService, 
  WalletFlags 
} = require("../src/services/scanner-realtime-bridge.service");

// ============================================================================
// CONFIGURATION
// ============================================================================

const FIXTURES_DIR = path.join(__dirname, "fixtures");
const OUTPUT_DIR = path.join(__dirname, "output");

const INPUT_FILES = {
  scanData: path.join(FIXTURES_DIR, "mock-scan-data.json"),
  transactions: path.join(FIXTURES_DIR, "mock-transactions.json"),
};

const OUTPUT_FILES = {
  enrichedTransactions: path.join(OUTPUT_DIR, "enriched-transactions.json"),
  summary: path.join(OUTPUT_DIR, "enrichment-summary.json"),
  walletClassifications: path.join(OUTPUT_DIR, "wallet-classifications.json"),
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function ensureOutputDir() {
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    console.log(`📁 Created output directory: ${OUTPUT_DIR}`);
  }
}

function loadJsonFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, "utf8");
    return JSON.parse(content);
  } catch (error) {
    console.error(`❌ Failed to load ${filePath}:`, error.message);
    process.exit(1);
  }
}

function writeJsonFile(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    console.log(`✅ Written: ${path.basename(filePath)}`);
  } catch (error) {
    console.error(`❌ Failed to write ${filePath}:`, error.message);
  }
}

function formatWalletTags(walletTags) {
  if (!walletTags) return [];
  
  const tags = [];
  if (walletTags.isSniper) tags.push("SNIPER");
  if (walletTags.isInsider) tags.push("INSIDER");
  if (walletTags.isWhale) tags.push("WHALE");
  if (walletTags.isFresh) tags.push("FRESH");
  if (walletTags.isKol) tags.push("KOL");
  if (walletTags.isTopHolder) tags.push("TOP_HOLDER");
  if (walletTags.isTracked) tags.push("TRACKED");
  if (walletTags.isDev) tags.push("DEV");
  if (walletTags.isEarlyBuyer) tags.push("EARLY_BUYER");
  return tags;
}

// ============================================================================
// MAIN TEST FUNCTION
// ============================================================================

async function runFileIntegrationTest() {
  console.log("\n" + "=".repeat(70));
  console.log("🧪 Scanner Realtime Bridge - File-based Integration Test");
  console.log("=".repeat(70) + "\n");

  // Ensure output directory exists
  ensureOutputDir();

  // Step 1: Load input files
  console.log("📖 Loading input files...");
  const scanData = loadJsonFile(INPUT_FILES.scanData);
  const transactionsData = loadJsonFile(INPUT_FILES.transactions);
  
  const tokenAddress = scanData.tokenAddress;
  const transactions = transactionsData.transactions;
  
  console.log(`   Token: ${tokenAddress}`);
  console.log(`   Scan data loaded with ${Object.keys(scanData).length} modules`);
  console.log(`   Transactions to process: ${transactions.length}\n`);

  // Step 2: Create bridge and build wallet index
  console.log("🔧 Initializing Scanner Realtime Bridge...");
  const bridge = new ScannerRealtimeBridgeService();
  bridge.buildWalletIndex(tokenAddress, scanData);
  
  const stats = bridge.getStats();
  console.log(`   Wallet index built: ${stats.totalIndexedWallets} wallets indexed\n`);

  // Step 3: Process all transactions
  console.log("⚡ Processing transactions...\n");
  
  const enrichedTransactions = [];
  const walletClassifications = new Map();
  const tagCounts = {
    sniper: 0,
    insider: 0,
    whale: 0,
    fresh: 0,
    kol: 0,
    topHolder: 0,
    tracked: 0,
    dev: 0,
    earlyBuyer: 0,
    unknown: 0,
  };

  for (const tx of transactions) {
    const enriched = bridge.enrichTransaction(tokenAddress, tx);
    
    const tags = formatWalletTags(enriched.walletTags);
    
    // Build enriched result
    const result = {
      id: tx.id,
      description: tx.description,
      wallet: tx.wallet,
      walletShort: tx.wallet.substring(0, 8) + "..." + tx.wallet.substring(tx.wallet.length - 4),
      type: tx.type,
      tokenAmount: tx.tokenAmount,
      solAmount: tx.solAmount,
      priceUsd: tx.priceUsd,
      signature: tx.signature,
      timestamp: tx.timestamp,
      timestampFormatted: new Date(tx.timestamp).toISOString(),
      enrichmentStatus: enriched.enrichmentStatus,
      walletTags: enriched.walletTags,
      walletTagsList: tags,
      walletContext: enriched.walletContext,
    };
    
    enrichedTransactions.push(result);
    
    // Track wallet classifications
    if (!walletClassifications.has(tx.wallet)) {
      walletClassifications.set(tx.wallet, {
        wallet: tx.wallet,
        walletShort: result.walletShort,
        tags: tags,
        transactionCount: 0,
        totalBuyAmount: 0,
        totalSellAmount: 0,
        context: enriched.walletContext,
      });
    }
    
    const walletStats = walletClassifications.get(tx.wallet);
    walletStats.transactionCount++;
    if (tx.type === "buy") {
      walletStats.totalBuyAmount += tx.tokenAmount;
    } else {
      walletStats.totalSellAmount += tx.tokenAmount;
    }
    
    // Count tags
    if (tags.length === 0) {
      tagCounts.unknown++;
    } else {
      if (enriched.walletTags.isSniper) tagCounts.sniper++;
      if (enriched.walletTags.isInsider) tagCounts.insider++;
      if (enriched.walletTags.isWhale) tagCounts.whale++;
      if (enriched.walletTags.isFresh) tagCounts.fresh++;
      if (enriched.walletTags.isKol) tagCounts.kol++;
      if (enriched.walletTags.isTopHolder) tagCounts.topHolder++;
      if (enriched.walletTags.isTracked) tagCounts.tracked++;
      if (enriched.walletTags.isDev) tagCounts.dev++;
      if (enriched.walletTags.isEarlyBuyer) tagCounts.earlyBuyer++;
    }
    
    // Print transaction processing
    const tagStr = tags.length > 0 ? `[${tags.join(", ")}]` : "[UNKNOWN]";
    const emoji = tx.type === "buy" ? "🟢" : "🔴";
    console.log(`   ${emoji} TX #${tx.id}: ${result.walletShort} ${tx.type.toUpperCase()} ${tagStr}`);
  }

  // Step 4: Build summary
  console.log("\n📊 Building summary...");
  
  const summary = {
    testRun: {
      timestamp: new Date().toISOString(),
      tokenAddress: tokenAddress,
      tokenName: scanData.tokenInfo?.name || "Unknown",
      tokenSymbol: scanData.tokenInfo?.symbol || "???",
    },
    input: {
      scanDataModules: Object.keys(scanData).filter(k => !["tokenAddress", "tokenInfo"].includes(k)).length,
      transactionsProcessed: transactions.length,
      uniqueWallets: walletClassifications.size,
    },
    walletIndex: {
      totalIndexedWallets: stats.totalIndexedWallets,
      indexedTokens: stats.indexedTokens,
    },
    enrichmentResults: {
      enriched: enrichedTransactions.filter(t => t.enrichmentStatus === "enriched").length,
      unknownWallet: enrichedTransactions.filter(t => t.enrichmentStatus === "unknown_wallet").length,
      pendingScan: enrichedTransactions.filter(t => t.enrichmentStatus === "pending_scan").length,
    },
    tagBreakdown: tagCounts,
    transactionsByType: {
      buys: transactions.filter(t => t.type === "buy").length,
      sells: transactions.filter(t => t.type === "sell").length,
    },
    walletActivity: {
      singleTransaction: Array.from(walletClassifications.values()).filter(w => w.transactionCount === 1).length,
      multipleTransactions: Array.from(walletClassifications.values()).filter(w => w.transactionCount > 1).length,
    },
  };

  // Step 5: Write output files
  console.log("\n💾 Writing output files...\n");
  
  writeJsonFile(OUTPUT_FILES.enrichedTransactions, {
    tokenAddress: tokenAddress,
    processedAt: new Date().toISOString(),
    totalTransactions: enrichedTransactions.length,
    transactions: enrichedTransactions,
  });
  
  writeJsonFile(OUTPUT_FILES.summary, summary);
  
  writeJsonFile(OUTPUT_FILES.walletClassifications, {
    tokenAddress: tokenAddress,
    processedAt: new Date().toISOString(),
    totalWallets: walletClassifications.size,
    wallets: Array.from(walletClassifications.values()).sort((a, b) => {
      // Sort by tag count (most tags first), then by transaction count
      return b.tags.length - a.tags.length || b.transactionCount - a.transactionCount;
    }),
  });

  // Step 6: Print summary
  console.log("\n" + "=".repeat(70));
  console.log("📈 ENRICHMENT SUMMARY");
  console.log("=".repeat(70));
  console.log(`
Token: ${summary.testRun.tokenName} (${summary.testRun.tokenSymbol})
Address: ${tokenAddress}

📥 INPUT:
   Scan data modules: ${summary.input.scanDataModules}
   Transactions: ${summary.input.transactionsProcessed}
   Unique wallets: ${summary.input.uniqueWallets}

📤 OUTPUT:
   Enriched: ${summary.enrichmentResults.enriched} transactions
   Unknown wallet: ${summary.enrichmentResults.unknownWallet} transactions

🏷️  TAG BREAKDOWN:
   Snipers: ${tagCounts.sniper}
   Insiders: ${tagCounts.insider}
   Whales: ${tagCounts.whale}
   Fresh Wallets: ${tagCounts.fresh}
   KOLs: ${tagCounts.kol}
   Top Holders: ${tagCounts.topHolder}
   Tracked: ${tagCounts.tracked}
   Dev: ${tagCounts.dev}
   Early Buyers: ${tagCounts.earlyBuyer}
   Unknown: ${tagCounts.unknown}

📁 OUTPUT FILES:
   ${OUTPUT_FILES.enrichedTransactions}
   ${OUTPUT_FILES.summary}
   ${OUTPUT_FILES.walletClassifications}
`);
  console.log("=".repeat(70));
  console.log("✅ Test completed successfully!\n");

  // Cleanup
  bridge.stopCleanupTask();

  return {
    success: true,
    summary,
    enrichedTransactions,
    walletClassifications: Array.from(walletClassifications.values()),
  };
}

// ============================================================================
// RUN TEST
// ============================================================================

runFileIntegrationTest()
  .then(result => {
    if (result.success) {
      process.exit(0);
    } else {
      process.exit(1);
    }
  })
  .catch(error => {
    console.error("❌ Test failed with error:", error);
    process.exit(1);
  });
