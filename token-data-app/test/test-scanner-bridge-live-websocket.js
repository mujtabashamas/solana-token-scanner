/**
 * Scanner Realtime Bridge - Live WebSocket Integration Test
 * 
 * This test connects to a running token-data-app server and tests the full
 * flow of token subscription → scan data loading → transaction enrichment.
 * 
 * Prerequisites:
 *   1. Start the server: npm start (or docker-compose up)
 *   2. Ensure NATS and other dependencies are running
 * 
 * Usage:
 *   node test/test-scanner-bridge-live-websocket.js [tokenAddress]
 * 
 * Example:
 *   node test/test-scanner-bridge-live-websocket.js So11111111111111111111111111111111111111112
 * 
 * Input Files:
 *   - test/fixtures/mock-transactions.json (optional - for injecting test transactions)
 * 
 * Output Files:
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
  tokenAddress: process.argv[2] || "So11111111111111111111111111111111111111112",
  
  // Test duration (how long to listen for transactions)
  testDurationMs: parseInt(process.env.TEST_DURATION_MS) || 30000,
  
  // Wait for scan to complete before counting transactions
  waitForScanMs: parseInt(process.env.WAIT_FOR_SCAN_MS) || 5000,
  
  // Output directory
  outputDir: path.join(__dirname, "output"),
};

const OUTPUT_FILES = {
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

// ============================================================================
// MAIN TEST
// ============================================================================

async function runLiveWebSocketTest() {
  console.log("\n" + "=".repeat(70));
  console.log("🧪 Scanner Realtime Bridge - Live WebSocket Integration Test");
  console.log("=".repeat(70) + "\n");
  
  console.log(`📋 Configuration:`);
  console.log(`   WebSocket URL: ${CONFIG.wsUrl}`);
  console.log(`   Token Address: ${CONFIG.tokenAddress}`);
  console.log(`   Test Duration: ${CONFIG.testDurationMs / 1000}s`);
  console.log(`   Wait for Scan: ${CONFIG.waitForScanMs / 1000}s\n`);

  ensureOutputDir();

  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const results = {
      connected: false,
      subscribed: false,
      scanCompleted: false,
      initialDataReceived: false,
      transactions: [],
      scanData: null,
      errors: [],
      events: [],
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

    console.log(`🔌 Connecting to ${CONFIG.wsUrl}...`);

    let ws;
    try {
      ws = new WebSocket(CONFIG.wsUrl);
    } catch (error) {
      console.error(`❌ Failed to create WebSocket connection: ${error.message}`);
      reject(error);
      return;
    }

    // Timeout handler
    const testTimeout = setTimeout(() => {
      console.log(`\n⏱️  Test duration reached (${CONFIG.testDurationMs / 1000}s)`);
      finishTest();
    }, CONFIG.testDurationMs);

    function finishTest() {
      clearTimeout(testTimeout);
      
      if (ws.readyState === WebSocket.OPEN) {
        // Unsubscribe before closing
        ws.send(JSON.stringify({
          type: "unsubscribe",
          tokenAddress: CONFIG.tokenAddress,
        }));
        ws.close();
      }

      // Write results
      console.log("\n💾 Writing output files...\n");

      writeJsonFile(OUTPUT_FILES.enrichedTransactions, {
        tokenAddress: CONFIG.tokenAddress,
        testStarted: new Date(startTime).toISOString(),
        testEnded: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        totalTransactions: results.transactions.length,
        transactions: results.transactions,
      });

      const summary = {
        testRun: {
          tokenAddress: CONFIG.tokenAddress,
          wsUrl: CONFIG.wsUrl,
          startTime: new Date(startTime).toISOString(),
          endTime: new Date().toISOString(),
          durationMs: Date.now() - startTime,
        },
        connection: {
          connected: results.connected,
          subscribed: results.subscribed,
          scanCompleted: results.scanCompleted,
          initialDataReceived: results.initialDataReceived,
        },
        results: {
          totalTransactions: stats.totalTransactions,
          enrichedTransactions: stats.enrichedTransactions,
          unknownWallets: stats.unknownWallets,
          tagCounts: stats.tagCounts,
        },
        errors: results.errors,
        eventTypes: [...new Set(results.events.map(e => e.type))],
      };

      writeJsonFile(OUTPUT_FILES.summary, summary);

      // Print summary
      console.log("\n" + "=".repeat(70));
      console.log("📈 TEST SUMMARY");
      console.log("=".repeat(70));
      console.log(`
Token: ${CONFIG.tokenAddress}

📡 CONNECTION:
   Connected: ${results.connected ? "✅" : "❌"}
   Subscribed: ${results.subscribed ? "✅" : "❌"}
   Scan Completed: ${results.scanCompleted ? "✅" : "❌"}
   Initial Data: ${results.initialDataReceived ? "✅" : "❌"}

📊 TRANSACTIONS:
   Total: ${stats.totalTransactions}
   Enriched: ${stats.enrichedTransactions}
   Unknown: ${stats.unknownWallets}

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

${results.errors.length > 0 ? `\n❌ ERRORS: ${results.errors.length}\n   ${results.errors.slice(0, 5).join("\n   ")}` : ""}
`);
      console.log("=".repeat(70));
      console.log(stats.totalTransactions > 0 ? "✅ Test completed with transactions!" : "⚠️  Test completed but no transactions received");
      console.log();

      resolve(summary);
    }

    ws.on("open", () => {
      console.log("✅ Connected to WebSocket server");
      results.connected = true;
      results.events.push({ type: "connected", timestamp: Date.now() });

      // Subscribe to token
      console.log(`📤 Subscribing to token: ${CONFIG.tokenAddress}`);
      ws.send(JSON.stringify({
        type: "subscribe",
        tokenAddress: CONFIG.tokenAddress,
      }));
    });

    ws.on("message", (data) => {
      try {
        const message = JSON.parse(data.toString());
        results.events.push({ type: message.type, timestamp: Date.now() });

        switch (message.type) {
          case "subscribed":
            console.log(`✅ Subscribed to token`);
            results.subscribed = true;
            break;

          case "initial_data":
          case "initialData":
            console.log(`📥 Received initial data`);
            results.initialDataReceived = true;
            results.scanData = message.data || message;
            
            // Log what scan modules we received
            const modules = [];
            if (message.data?.bundle_data) modules.push("bundle_data");
            if (message.data?.whale_wallets) modules.push("whale_wallets");
            if (message.data?.fresh_wallets) modules.push("fresh_wallets");
            if (message.data?.kol_wallets) modules.push("kol_wallets");
            if (message.data?.top_holder_wallets) modules.push("top_holder_wallets");
            if (message.data?.tracked_wallets) modules.push("tracked_wallets");
            if (message.data?.dev_history) modules.push("dev_history");
            if (message.data?.early_buyers) modules.push("early_buyers");
            console.log(`   Scan modules: ${modules.length > 0 ? modules.join(", ") : "none yet"}`);
            break;

          case "scan_complete":
          case "scanComplete":
            console.log(`✅ Scan completed`);
            results.scanCompleted = true;
            break;

          case "transaction":
          case "tx":
          case "transactionUpdate":
            const tx = message.data || message.transaction || message;
            stats.totalTransactions++;
            
            // Check for enrichment data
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
            results.transactions.push({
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
            const tagStr = tags.length > 0 ? `[${tags.join(", ")}]` : "[UNKNOWN]";
            const walletShort = tx.wallet ? `${tx.wallet.substring(0, 8)}...` : "???";
            console.log(`   ${emoji} TX: ${walletShort} ${tx.type?.toUpperCase() || "?"} ${tagStr}`);
            break;

          case "update":
            // Handle various update types
            const updateType = message.updateType || message.subtype;
            if (updateType) {
              console.log(`   📊 Update: ${updateType}`);
            }
            break;

          case "error":
            console.error(`   ❌ Error: ${message.message || message.error}`);
            results.errors.push(message.message || message.error);
            break;

          default:
            // Log unknown message types for debugging
            if (!["ping", "pong", "heartbeat"].includes(message.type)) {
              console.log(`   📨 Message: ${message.type}`);
            }
        }
      } catch (error) {
        console.error(`   ❌ Failed to parse message: ${error.message}`);
        results.errors.push(`Parse error: ${error.message}`);
      }
    });

    ws.on("error", (error) => {
      console.error(`❌ WebSocket error: ${error.message}`);
      results.errors.push(`WebSocket error: ${error.message}`);
    });

    ws.on("close", (code, reason) => {
      console.log(`🔌 WebSocket closed (code: ${code})`);
      if (!results.connected) {
        reject(new Error("Failed to connect to WebSocket server"));
      }
    });
  });
}

// ============================================================================
// RUN TEST
// ============================================================================

runLiveWebSocketTest()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error("❌ Test failed:", error.message);
    console.log("\n💡 Make sure the token-data-app server is running:");
    console.log("   cd token-data-app && npm start\n");
    process.exit(1);
  });
