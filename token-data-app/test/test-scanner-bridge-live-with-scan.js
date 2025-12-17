/**
 * Scanner Realtime Bridge - Live WebSocket Integration Test with Scan
 * 
 * This test connects to a running token-data-app server, waits for the initial
 * scan to complete, then tracks transaction enrichment in real-time.
 * 
 * The test:
 *   1. Connects to WebSocket
 *   2. Subscribes to a token (triggers scan)
 *   3. Waits for scan to complete
 *   4. Logs scan results (wallet counts per category)
 *   5. Tracks incoming transactions and enrichment rates
 * 
 * Prerequisites:
 *   1. Start the server: cd token-data-app && node index.js
 *   2. Ensure PostgreSQL, NATS, and Redis are running
 * 
 * Usage:
 *   node test/test-scanner-bridge-live-with-scan.js [tokenAddress] [durationSecs]
 * 
 * Example:
 *   # Use a real token with active trading:
 *   node test/test-scanner-bridge-live-with-scan.js 11111111111111111111111111111111 60
 * 
 * Output Files:
 *   - test/output/live-scan-results.json
 *   - test/output/live-enriched-transactions.json
 *   - test/output/live-test-summary.json
 */

const WebSocket = require("ws");
const fs = require("fs");
const path = require("path");

// ============================================================================
// CONFIGURATION
// ============================================================================

const CONFIG = {
  // WebSocket server URL
  wsUrl: process.env.WS_URL || "ws://localhost:3000/ws",
  
  // Token to subscribe to (can be passed as CLI argument)
  // Default: JUP token which usually has good trading activity
  tokenAddress: process.argv[2] || "11111111111111111111111111111111",
  
  // Test duration after scan completes (seconds)
  testDurationSecs: parseInt(process.argv[3]) || 60,
  
  // Max time to wait for scan (ms)
  scanTimeoutMs: parseInt(process.env.SCAN_TIMEOUT_MS) || 120000,
  
  // Output directory
  outputDir: path.join(__dirname, "output"),
  
  // Send mock transactions every N ms (0 to disable)
  mockTxIntervalMs: parseInt(process.env.MOCK_TX_INTERVAL) || 2000,
  
  // Number of mock transactions to send
  mockTxCount: parseInt(process.env.MOCK_TX_COUNT) || 10,
};

// Mock wallet addresses for testing enrichment
const MOCK_WALLETS = [
  "SNIPER_WALLET_111111111111111111111111111111",
  "WHALE_WALLET_2222222222222222222222222222222",
  "KOL_WALLET_33333333333333333333333333333333",
  "FRESH_WALLET_4444444444444444444444444444444",
  "DEV_WALLET_55555555555555555555555555555555",
  "RANDOM_WALLET_666666666666666666666666666666",
  "RANDOM_WALLET_777777777777777777777777777777",
  "RANDOM_WALLET_888888888888888888888888888888",
];

function generateMockTransaction(tokenAddress, index) {
  const wallet = MOCK_WALLETS[index % MOCK_WALLETS.length];
  const isBuy = Math.random() > 0.5;
  return {
    type: "mockTransaction",
    tokenAddress,
    data: {
      signature: `mock_sig_${Date.now()}_${index}`,
      wallet,
      type: isBuy ? "buy" : "sell",
      tokenAmount: Math.floor(Math.random() * 1000000) + 1000,
      solAmount: (Math.random() * 10).toFixed(4),
      priceInSol: (Math.random() * 0.001).toFixed(8),
      priceInUsd: (Math.random() * 0.1).toFixed(6),
      timestamp: Date.now(),
      slot: 200000000 + index,
    },
  };
}

const OUTPUT_FILES = {
  scanResults: path.join(CONFIG.outputDir, "live-scan-results.json"),
  enrichedTransactions: path.join(CONFIG.outputDir, "live-enriched-transactions.json"),
  summary: path.join(CONFIG.outputDir, "live-test-summary.json"),
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function ensureOutputDir() {
  if (!fs.existsSync(CONFIG.outputDir)) {
    fs.mkdirSync(CONFIG.outputDir, { recursive: true });
  }
}

function writeJsonFile(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
  console.log(`✅ Written: ${path.basename(filePath)}`);
}

function formatTags(walletTags) {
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

function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
}

// ============================================================================
// MAIN TEST
// ============================================================================

async function runLiveWebSocketTestWithScan() {
  console.log("\n" + "=".repeat(70));
  console.log("🧪 Scanner Realtime Bridge - Live WebSocket Test with Scan");
  console.log("=".repeat(70) + "\n");
  
  console.log(`📋 Configuration:`);
  console.log(`   WebSocket URL: ${CONFIG.wsUrl}`);
  console.log(`   Token Address: ${CONFIG.tokenAddress}`);
  console.log(`   Test Duration: ${CONFIG.testDurationSecs}s (after scan completes)`);
  console.log(`   Scan Timeout: ${CONFIG.scanTimeoutMs / 1000}s\n`);

  ensureOutputDir();

  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    
    // State tracking
    const state = {
      connected: false,
      subscribed: false,
      scanStarted: false,
      scanCompleted: false,
      scanCompletedAt: null,
      initialDataReceived: false,
    };

    // Scan data storage
    const scanData = {
      modules: {},
      walletCounts: {},
      rawData: null,
    };

    // Transaction tracking (only count after scan completes)
    const transactions = {
      beforeScan: [],
      afterScan: [],
    };

    // Statistics
    const stats = {
      totalTransactions: 0,
      enrichedTransactions: 0,
      unknownWallets: 0,
      tagCounts: {
        sniper: 0,
        insider: 0,
        whale: 0,
        fresh: 0,
        kol: 0,
        topHolder: 0,
        tracked: 0,
        dev: 0,
        earlyBuyer: 0,
      },
    };

    // Event log
    const events = [];

    let ws;
    let scanTimeout;
    let testTimeout;

    console.log(`🔌 Connecting to ${CONFIG.wsUrl}...`);

    try {
      ws = new WebSocket(CONFIG.wsUrl);
    } catch (error) {
      console.error(`❌ Failed to create WebSocket connection: ${error.message}`);
      reject(error);
      return;
    }

    // Scan timeout
    scanTimeout = setTimeout(() => {
      if (!state.scanCompleted) {
        console.log(`\n⚠️  Scan timeout reached (${CONFIG.scanTimeoutMs / 1000}s) - scan may still be running`);
        console.log(`   Proceeding with test anyway...\n`);
        state.scanCompleted = true;
        state.scanCompletedAt = Date.now();
        startTestPhase();
      }
    }, CONFIG.scanTimeoutMs);

    let mockTxInterval = null;
    
    function startTestPhase() {
      console.log(`\n📡 Starting transaction monitoring phase (${CONFIG.testDurationSecs}s)...`);
      console.log(`   Tracking enrichment of incoming transactions\n`);
      
      // Start sending mock transactions
      if (CONFIG.mockTxIntervalMs > 0) {
        console.log(`📤 Sending ${CONFIG.mockTxCount} mock transactions every ${CONFIG.mockTxIntervalMs}ms...\n`);
        let txCount = 0;
        mockTxInterval = setInterval(() => {
          if (txCount >= CONFIG.mockTxCount || ws.readyState !== WebSocket.OPEN) {
            clearInterval(mockTxInterval);
            if (txCount > 0) {
              console.log(`   ✅ Finished sending ${txCount} mock transactions`);
            }
            return;
          }
          const mockTx = generateMockTransaction(CONFIG.tokenAddress, txCount);
          ws.send(JSON.stringify(mockTx));
          console.log(`   📤 Mock tx #${txCount + 1}: ${mockTx.data.wallet.slice(0, 15)}... ${mockTx.data.type}`);
          txCount++;
        }, CONFIG.mockTxIntervalMs);
      }

      testTimeout = setTimeout(() => {
        console.log(`\n⏱️  Test duration reached (${CONFIG.testDurationSecs}s)`);
        finishTest();
      }, CONFIG.testDurationSecs * 1000);
    }

    function finishTest() {
      clearTimeout(scanTimeout);
      clearTimeout(testTimeout);
      if (mockTxInterval) clearInterval(mockTxInterval);
      
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: "unsubscribe",
          tokenAddress: CONFIG.tokenAddress,
        }));
        ws.close();
      }

      // Calculate stats from post-scan transactions only
      const postScanTxs = transactions.afterScan;
      
      // Write results
      console.log("\n💾 Writing output files...\n");

      // Write scan results
      writeJsonFile(OUTPUT_FILES.scanResults, {
        tokenAddress: CONFIG.tokenAddress,
        scanCompleted: state.scanCompleted,
        scanDurationMs: state.scanCompletedAt ? state.scanCompletedAt - startTime : null,
        modules: scanData.modules,
        walletCounts: scanData.walletCounts,
      });

      // Write enriched transactions
      writeJsonFile(OUTPUT_FILES.enrichedTransactions, {
        tokenAddress: CONFIG.tokenAddress,
        testStarted: new Date(startTime).toISOString(),
        testEnded: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        transactionsBeforeScan: transactions.beforeScan.length,
        transactionsAfterScan: postScanTxs.length,
        transactions: postScanTxs,
      });

      // Calculate enrichment rate
      const enrichmentRate = stats.totalTransactions > 0 
        ? ((stats.enrichedTransactions / stats.totalTransactions) * 100).toFixed(1)
        : "0.0";

      const summary = {
        testRun: {
          tokenAddress: CONFIG.tokenAddress,
          wsUrl: CONFIG.wsUrl,
          startTime: new Date(startTime).toISOString(),
          endTime: new Date().toISOString(),
          totalDurationMs: Date.now() - startTime,
          testPhaseDurationMs: state.scanCompletedAt 
            ? Date.now() - state.scanCompletedAt 
            : null,
        },
        scan: {
          completed: state.scanCompleted,
          durationMs: state.scanCompletedAt ? state.scanCompletedAt - startTime : null,
          modules: Object.keys(scanData.modules),
          walletCounts: scanData.walletCounts,
          totalIndexedWallets: Object.values(scanData.walletCounts).reduce((a, b) => a + b, 0),
        },
        connection: {
          connected: state.connected,
          subscribed: state.subscribed,
          scanStarted: state.scanStarted,
          scanCompleted: state.scanCompleted,
          initialDataReceived: state.initialDataReceived,
        },
        results: {
          transactionsBeforeScan: transactions.beforeScan.length,
          transactionsAfterScan: stats.totalTransactions,
          enrichedTransactions: stats.enrichedTransactions,
          unknownWallets: stats.unknownWallets,
          enrichmentRate: `${enrichmentRate}%`,
          tagCounts: stats.tagCounts,
        },
        events: events.map(e => ({ type: e.type, time: e.time })),
      };

      writeJsonFile(OUTPUT_FILES.summary, summary);

      // Print summary
      console.log("\n" + "=".repeat(70));
      console.log("📈 TEST SUMMARY");
      console.log("=".repeat(70));
      console.log(`
Token: ${CONFIG.tokenAddress}

🔍 SCAN RESULTS:
   Completed: ${state.scanCompleted ? "✅" : "❌"}
   Duration: ${state.scanCompletedAt ? formatDuration(state.scanCompletedAt - startTime) : "N/A"}
   Modules: ${Object.keys(scanData.modules).join(", ") || "none"}
   
📊 INDEXED WALLETS:
   Snipers: ${scanData.walletCounts.snipers || 0}
   Insiders: ${scanData.walletCounts.insiders || 0}
   Whales: ${scanData.walletCounts.whales || 0}
   Fresh: ${scanData.walletCounts.fresh || 0}
   KOLs: ${scanData.walletCounts.kols || 0}
   Top Holders: ${scanData.walletCounts.topHolders || 0}
   Tracked: ${scanData.walletCounts.tracked || 0}
   Dev: ${scanData.walletCounts.dev || 0}
   Early Buyers: ${scanData.walletCounts.earlyBuyers || 0}
   Total: ${Object.values(scanData.walletCounts).reduce((a, b) => a + b, 0)}

📡 TRANSACTIONS (after scan):
   Total: ${stats.totalTransactions}
   Enriched: ${stats.enrichedTransactions}
   Unknown: ${stats.unknownWallets}
   Enrichment Rate: ${enrichmentRate}%

🏷️  TAGS DETECTED:
   Snipers: ${stats.tagCounts.sniper}
   Insiders: ${stats.tagCounts.insider}
   Whales: ${stats.tagCounts.whale}
   Fresh: ${stats.tagCounts.fresh}
   KOLs: ${stats.tagCounts.kol}
   Top Holders: ${stats.tagCounts.topHolder}
   Tracked: ${stats.tagCounts.tracked}
   Dev: ${stats.tagCounts.dev}
   Early Buyers: ${stats.tagCounts.earlyBuyer}
`);
      console.log("=".repeat(70));
      
      if (stats.enrichedTransactions > 0) {
        console.log("✅ Test completed with enriched transactions!");
      } else if (stats.totalTransactions > 0) {
        console.log("⚠️  Test completed but no transactions were enriched");
        console.log("   This may be normal if no known wallets traded during the test");
      } else {
        console.log("⚠️  No transactions received during test phase");
        console.log("   Try a token with more trading activity");
      }
      console.log();

      resolve(summary);
    }

    function processScanData(data) {
      // Extract wallet counts from scan data
      if (data.bundle_data) {
        scanData.modules.bundle_data = true;
        const snipers = data.bundle_data.snipers || [];
        const insiders = data.bundle_data.insiders || [];
        scanData.walletCounts.snipers = snipers.length;
        scanData.walletCounts.insiders = insiders.length;
        console.log(`   📦 Bundle: ${snipers.length} snipers, ${insiders.length} insiders`);
      }
      
      if (data.whale_wallets) {
        scanData.modules.whale_wallets = true;
        const whales = data.whale_wallets.whales || data.whale_wallets || [];
        scanData.walletCounts.whales = Array.isArray(whales) ? whales.length : 0;
        console.log(`   🐋 Whales: ${scanData.walletCounts.whales}`);
      }
      
      if (data.fresh_wallets) {
        scanData.modules.fresh_wallets = true;
        const fresh = data.fresh_wallets.wallets || data.fresh_wallets || [];
        scanData.walletCounts.fresh = Array.isArray(fresh) ? fresh.length : 0;
        console.log(`   🆕 Fresh: ${scanData.walletCounts.fresh}`);
      }
      
      if (data.kol_wallets) {
        scanData.modules.kol_wallets = true;
        const kols = data.kol_wallets.kols || data.kol_wallets || [];
        scanData.walletCounts.kols = Array.isArray(kols) ? kols.length : 0;
        console.log(`   👤 KOLs: ${scanData.walletCounts.kols}`);
      }
      
      if (data.top_holder_wallets) {
        scanData.modules.top_holder_wallets = true;
        const holders = data.top_holder_wallets.holders || data.top_holder_wallets || [];
        scanData.walletCounts.topHolders = Array.isArray(holders) ? holders.length : 0;
        console.log(`   📊 Top Holders: ${scanData.walletCounts.topHolders}`);
      }
      
      if (data.tracked_wallets) {
        scanData.modules.tracked_wallets = true;
        const tracked = data.tracked_wallets.wallets || data.tracked_wallets || [];
        scanData.walletCounts.tracked = Array.isArray(tracked) ? tracked.length : 0;
        console.log(`   👁️ Tracked: ${scanData.walletCounts.tracked}`);
      }
      
      if (data.dev_history || data.dev_tokens_history) {
        scanData.modules.dev_history = true;
        const devData = data.dev_history || data.dev_tokens_history;
        const devWallet = devData?.devWallet || devData?.wallet;
        scanData.walletCounts.dev = devWallet ? 1 : 0;
        console.log(`   👨‍💻 Dev: ${scanData.walletCounts.dev}`);
      }
      
      if (data.early_buyers || data.early_buyer_wallets) {
        scanData.modules.early_buyers = true;
        const buyersData = data.early_buyers || data.early_buyer_wallets;
        const buyers = buyersData?.buyers || buyersData || [];
        scanData.walletCounts.earlyBuyers = Array.isArray(buyers) ? buyers.length : 0;
        console.log(`   🏃 Early Buyers: ${scanData.walletCounts.earlyBuyers}`);
      }

      scanData.rawData = data;
    }

    function processModuleData(moduleName, data) {
      // Process individual module data
      switch (moduleName) {
        case "bundle_data":
        case "bundleChecker":
          const snipers = data.snipers || [];
          const insiders = data.insiders || [];
          scanData.walletCounts.snipers = snipers.length;
          scanData.walletCounts.insiders = insiders.length;
          console.log(`      → ${snipers.length} snipers, ${insiders.length} insiders`);
          break;
        case "whale_wallets":
        case "whaleWallets":
          const whales = data.whales || data || [];
          scanData.walletCounts.whales = Array.isArray(whales) ? whales.length : 0;
          console.log(`      → ${scanData.walletCounts.whales} whales`);
          break;
        case "fresh_wallets":
        case "freshWallets":
          const fresh = data.wallets || data || [];
          scanData.walletCounts.fresh = Array.isArray(fresh) ? fresh.length : 0;
          console.log(`      → ${scanData.walletCounts.fresh} fresh wallets`);
          break;
        case "kol_wallets":
        case "kolWallets":
          const kols = data.kols || data || [];
          scanData.walletCounts.kols = Array.isArray(kols) ? kols.length : 0;
          console.log(`      → ${scanData.walletCounts.kols} KOLs`);
          break;
        case "top_holder_wallets":
        case "topHolderWallets":
          const holders = data.holders || data || [];
          scanData.walletCounts.topHolders = Array.isArray(holders) ? holders.length : 0;
          console.log(`      → ${scanData.walletCounts.topHolders} top holders`);
          break;
        case "tracked_wallets":
        case "trackedWallets":
          const tracked = data.wallets || data || [];
          scanData.walletCounts.tracked = Array.isArray(tracked) ? tracked.length : 0;
          console.log(`      → ${scanData.walletCounts.tracked} tracked wallets`);
          break;
        case "dev_history":
        case "devHistory":
        case "dev_tokens_history":
          const devWallet = data.devWallet || data.wallet;
          scanData.walletCounts.dev = devWallet ? 1 : 0;
          console.log(`      → ${scanData.walletCounts.dev} dev wallet`);
          break;
        case "early_buyers":
        case "earlyBuyers":
        case "early_buyer_wallets":
          const buyers = data.buyers || data || [];
          scanData.walletCounts.earlyBuyers = Array.isArray(buyers) ? buyers.length : 0;
          console.log(`      → ${scanData.walletCounts.earlyBuyers} early buyers`);
          break;
      }
    }

    function processTransaction(tx) {
      // Only count transactions after scan completes
      if (!state.scanCompleted) {
        transactions.beforeScan.push({
          receivedAt: new Date().toISOString(),
          wallet: tx.wallet,
          type: tx.type,
        });
        return;
      }

      stats.totalTransactions++;
      
      const walletTags = tx.walletTags;
      const tags = formatTags(walletTags);
      
      if (walletTags && Object.values(walletTags).some(v => v === true)) {
        stats.enrichedTransactions++;
        
        // Count tags
        if (walletTags.isSniper) stats.tagCounts.sniper++;
        if (walletTags.isInsider) stats.tagCounts.insider++;
        if (walletTags.isWhale) stats.tagCounts.whale++;
        if (walletTags.isFresh) stats.tagCounts.fresh++;
        if (walletTags.isKol) stats.tagCounts.kol++;
        if (walletTags.isTopHolder) stats.tagCounts.topHolder++;
        if (walletTags.isTracked) stats.tagCounts.tracked++;
        if (walletTags.isDev) stats.tagCounts.dev++;
        if (walletTags.isEarlyBuyer) stats.tagCounts.earlyBuyer++;
      } else {
        stats.unknownWallets++;
      }

      // Store transaction
      transactions.afterScan.push({
        receivedAt: new Date().toISOString(),
        wallet: tx.wallet,
        type: tx.type,
        amount: tx.tokenAmount || tx.amount,
        solAmount: tx.solAmount,
        walletTags: walletTags,
        walletTagsList: tags,
        walletContext: tx.walletContext,
        enrichmentStatus: tx.enrichmentStatus,
      });

      // Log transaction
      const emoji = tx.type === "buy" ? "🟢" : "🔴";
      const tagStr = tags.length > 0 ? `[${tags.join(", ")}]` : "[unknown]";
      const walletShort = tx.wallet ? `${tx.wallet.substring(0, 8)}...` : "???";
      
      // Only log enriched transactions or every 10th unknown
      if (tags.length > 0) {
        console.log(`   ${emoji} ${walletShort} ${tx.type?.toUpperCase() || "?"} ${tagStr}`);
      } else if (stats.totalTransactions % 50 === 0) {
        console.log(`   ... ${stats.totalTransactions} transactions (${stats.enrichedTransactions} enriched)`);
      }
    }

    ws.on("open", () => {
      console.log("✅ Connected to WebSocket server");
      state.connected = true;
      events.push({ type: "connected", time: Date.now() - startTime });

      // Subscribe to token
      console.log(`\n📤 Subscribing to token: ${CONFIG.tokenAddress}`);
      console.log(`   Waiting for scan to complete...\n`);
      
      ws.send(JSON.stringify({
        type: "subscribe",
        tokenAddress: CONFIG.tokenAddress,
      }));
    });

    ws.on("message", (data) => {
      try {
        const message = JSON.parse(data.toString());
        events.push({ type: message.type, time: Date.now() - startTime });

        switch (message.type) {
          case "subscribed":
            console.log(`✅ Subscribed to token`);
            state.subscribed = true;
            break;

          case "scanStatus":
            const status = message.status;
            if (status === "scanning" || status === "started") {
              if (!state.scanStarted) {
                console.log(`🔍 Scan started...`);
                state.scanStarted = true;
              }
            } else if (status === "completed" || status === "success") {
              if (!state.scanCompleted) {
                console.log(`\n✅ Scan completed!`);
                state.scanCompleted = true;
                state.scanCompletedAt = Date.now();
                clearTimeout(scanTimeout);
                
                // Process scan data if included
                if (message.scanResults) {
                  console.log(`\n📊 Processing scan results...`);
                  processScanData(message.scanResults);
                }
                
                startTestPhase();
              }
            } else if (status === "failed") {
              console.log(`\n❌ Scan failed: ${message.error || message.message}`);
            }
            break;

          case "scanProgress":
            // Individual module completion
            const moduleName = message.module || message.resultKey;
            const moduleStatus = message.status;
            if (moduleStatus === "completed") {
              console.log(`   ✓ Module: ${moduleName}`);
              scanData.modules[moduleName] = true;
              
              // Process module data if included
              if (message.data) {
                processModuleData(moduleName, message.data);
              }
            } else {
              console.log(`   ✗ Module: ${moduleName} (${moduleStatus})`);
            }
            break;

          case "scanModuleComplete":
          case "moduleComplete":
            const modName = message.module || message.moduleName;
            console.log(`   ✓ Module complete: ${modName}`);
            break;

          case "init-token":
          case "initialTokenInfo":
            state.initialDataReceived = true;
            console.log(`📋 Token info received`);
            
            // Debug: log the message structure
            console.log(`   DEBUG: Message keys: ${Object.keys(message).join(", ")}`);
            if (message.data) {
              console.log(`   DEBUG: message.data keys: ${Object.keys(message.data).join(", ")}`);
              if (message.data.scanData) {
                console.log(`   DEBUG: message.data.scanData keys: ${Object.keys(message.data.scanData).join(", ")}`);
              }
            }
            
            // Check if this contains scan data (cached scan results)
            // Data can be at message.data.scanData or message.scanData
            const initData = message.data || message;
            const embeddedScanData = initData.scanData || initData;
            const embeddedScanStatus = initData.scanStatus;
            
            // Check scanStatus for completion
            if (embeddedScanStatus && embeddedScanStatus.status === "completed") {
              console.log(`✅ Scan status: completed (cached)`);
            }
            
            // Process scan data if present
            if (embeddedScanData && (embeddedScanData.bundle_data || embeddedScanData.whale_wallets || 
                embeddedScanData.kol_wallets || embeddedScanData.top_holder_wallets || 
                embeddedScanData.tracked_wallets || embeddedScanData.fresh_wallets ||
                embeddedScanData.dev_history || embeddedScanData.early_buyers || 
                embeddedScanData.dev_tokens_history || embeddedScanData.early_buyer_wallets)) {
              console.log(`\n📊 Found scan data in initial token info!`);
              processScanData(embeddedScanData);
              
              // Mark scan as completed if we have cached data
              if (!state.scanCompleted && Object.keys(scanData.walletCounts).length > 0) {
                console.log(`✅ Using cached scan results`);
                state.scanCompleted = true;
                state.scanCompletedAt = Date.now();
                clearTimeout(scanTimeout);
                startTestPhase();
              }
            }
            break;

          case "scanComplete":
          case "scan_complete":
            if (!state.scanCompleted) {
              console.log(`\n✅ Scan completed!`);
              state.scanCompleted = true;
              state.scanCompletedAt = Date.now();
              clearTimeout(scanTimeout);
              
              if (message.scanResults || message.data) {
                console.log(`\n📊 Processing scan results...`);
                processScanData(message.scanResults || message.data);
              }
              
              startTestPhase();
            }
            break;

          case "transaction":
          case "tx":
          case "transactionUpdate":
            const tx = message.data || message.transaction || message;
            processTransaction(tx);
            break;

          case "error":
            console.error(`❌ Error: ${message.message || JSON.stringify(message)}`);
            break;

          default:
            // Silently handle other message types
            break;
        }
      } catch (error) {
        console.error(`❌ Error parsing message: ${error.message}`);
      }
    });

    ws.on("error", (error) => {
      console.error(`❌ WebSocket error: ${error.message}`);
      events.push({ type: "error", time: Date.now() - startTime, message: error.message });
    });

    ws.on("close", (code) => {
      console.log(`🔌 WebSocket closed (code: ${code})`);
      events.push({ type: "closed", time: Date.now() - startTime, code });
      
      if (!state.connected) {
        console.log(`\n❌ Test failed: Could not connect to WebSocket server`);
        console.log(`\n💡 Make sure the token-data-app server is running:`);
        console.log(`   cd token-data-app && node index.js\n`);
        reject(new Error("Failed to connect to WebSocket server"));
      }
    });
  });
}

// ============================================================================
// RUN TEST
// ============================================================================

runLiveWebSocketTestWithScan()
  .then((summary) => {
    process.exit(summary.results.enrichedTransactions > 0 ? 0 : 1);
  })
  .catch((error) => {
    console.error("Test failed:", error.message);
    process.exit(1);
  });
