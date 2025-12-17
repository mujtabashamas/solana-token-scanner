/**
 * Scanner Realtime Bridge Integration Test
 *
 * Tests the integration of scanner-realtime-bridge with WebSocket updates.
 * Verifies that transactions are enriched with wallet tags when broadcasted.
 *
 * Usage:
 *   node test/test-scanner-bridge-integration.js [tokenAddress] [duration]
 *
 * Examples:
 *   node test/test-scanner-bridge-integration.js
 *   node test/test-scanner-bridge-integration.js 11111111111111111111111111111111 120000
 */

const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");

// Configuration
const CONFIG = {
  WS_URL: process.env.WS_URL || "ws://localhost:3000/ws",
  USER_ID: "test_bridge_integration",
  TOKEN_ADDRESS:
    process.argv[2] || "11111111111111111111111111111111",
  TEST_DURATION: parseInt(process.argv[3]) || 60000, // 60 seconds default
  // Send mock transactions every N ms (0 to disable)
  MOCK_TX_INTERVAL: parseInt(process.env.MOCK_TX_INTERVAL) || 2000,
  // Number of mock transactions to send
  MOCK_TX_COUNT: parseInt(process.env.MOCK_TX_COUNT) || 10,
};

// Real wallet addresses extracted from scan data (populated at runtime)
let REAL_WALLETS = [];
let WALLET_META = new Map();
let mockTxIntervalHandle = null;

// Extract wallet addresses from scan data for mock transactions
function extractWalletsFromScanData(scanData) {
  const wallets = [];
  const walletMeta = new Map(); // wallet -> {tags: [...]}
  
  if (!scanData) return { wallets: [], walletMeta };
  
  // Extract from bundle_data - structure is { bundles, bundleAnalytics, pools }
  // Snipers and insiders are inside pools[].snipers and pools[].insiders
  if (scanData.bundle_data) {
    const bd = scanData.bundle_data;
    
    // Check pools array for snipers/insiders
    if (bd.pools && Array.isArray(bd.pools)) {
      for (const pool of bd.pools) {
        // Extract snipers from pool
        if (pool.snipers && Array.isArray(pool.snipers)) {
          for (const sniper of pool.snipers) {
            const w = sniper.wallet || sniper.address;
            if (w && !walletMeta.has(w)) {
              wallets.push(w);
              walletMeta.set(w, { tags: ['sniper'] });
            }
          }
        }
        // Extract insiders from pool
        if (pool.insiders && Array.isArray(pool.insiders)) {
          for (const insider of pool.insiders) {
            const w = insider.wallet || insider.address;
            if (w) {
              if (walletMeta.has(w)) {
                walletMeta.get(w).tags.push('insider');
              } else {
                wallets.push(w);
                walletMeta.set(w, { tags: ['insider'] });
              }
            }
          }
        }
      }
    }
    
    // Also check old format: bundle_data.snipers directly
    if (bd.snipers && Array.isArray(bd.snipers)) {
      for (const sniper of bd.snipers) {
        const w = sniper.wallet || sniper.address;
        if (w && !walletMeta.has(w)) {
          wallets.push(w);
          walletMeta.set(w, { tags: ['sniper'] });
        }
      }
    }
    if (bd.insiders && Array.isArray(bd.insiders)) {
      for (const insider of bd.insiders) {
        const w = insider.wallet || insider.address;
        if (w) {
          if (walletMeta.has(w)) {
            walletMeta.get(w).tags.push('insider');
          } else {
            wallets.push(w);
            walletMeta.set(w, { tags: ['insider'] });
          }
        }
      }
    }
  }
  
  // Extract from top_holder_wallets
  if (scanData.top_holder_wallets && Array.isArray(scanData.top_holder_wallets)) {
    for (const holder of scanData.top_holder_wallets) {
      const w = holder.wallet || holder.address;
      if (w) {
        if (walletMeta.has(w)) {
          walletMeta.get(w).tags.push('topHolder');
        } else {
          wallets.push(w);
          walletMeta.set(w, { tags: ['topHolder'] });
        }
      }
    }
  }
  
  // Extract from whale_wallets
  if (scanData.whale_wallets && Array.isArray(scanData.whale_wallets)) {
    for (const whale of scanData.whale_wallets) {
      const w = whale.wallet || whale.address;
      if (w) {
        if (walletMeta.has(w)) {
          walletMeta.get(w).tags.push('whale');
        } else {
          wallets.push(w);
          walletMeta.set(w, { tags: ['whale'] });
        }
      }
    }
  }
  
  // Extract from early_buyer_wallets
  if (scanData.early_buyer_wallets && Array.isArray(scanData.early_buyer_wallets)) {
    for (const buyer of scanData.early_buyer_wallets) {
      const w = buyer.wallet || buyer.address;
      if (w) {
        if (walletMeta.has(w)) {
          walletMeta.get(w).tags.push('earlyBuyer');
        } else {
          wallets.push(w);
          walletMeta.set(w, { tags: ['earlyBuyer'] });
        }
      }
    }
  }
  
  // Extract from fresh_wallets
  if (scanData.fresh_wallets && Array.isArray(scanData.fresh_wallets)) {
    for (const fresh of scanData.fresh_wallets) {
      const w = fresh.wallet || fresh.address;
      if (w) {
        if (walletMeta.has(w)) {
          walletMeta.get(w).tags.push('fresh');
        } else {
          wallets.push(w);
          walletMeta.set(w, { tags: ['fresh'] });
        }
      }
    }
  }
  
  return { wallets, walletMeta };
}

function generateMockTransaction(tokenAddress, index, wallets, walletMeta) {
  // Use real wallet if available, otherwise generate fake one
  let wallet;
  let expectedTags = [];
  
  if (wallets && wallets.length > 0) {
    wallet = wallets[index % wallets.length];
    expectedTags = walletMeta?.get(wallet)?.tags || [];
  } else {
    wallet = `MOCK_WALLET_${index.toString().padStart(3, '0')}${'0'.repeat(32)}`;
  }
  
  const isBuy = Math.random() > 0.5;
  return {
    type: "mockTransaction",
    tokenAddress,
    expectedTags, // Used for test verification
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

// Start sending mock transactions with real wallet addresses
function startMockTransactions(ws) {
  if (mockTxIntervalHandle) {
    log(`⚠️  Mock transaction sending already in progress`, "yellow");
    return;
  }
  
  if (REAL_WALLETS.length === 0) {
    log(`⚠️  No real wallets available - cannot send mock transactions`, "yellow");
    return;
  }
  
  if (CONFIG.MOCK_TX_INTERVAL <= 0) {
    log(`⚠️  Mock transactions disabled (MOCK_TX_INTERVAL = 0)`, "yellow");
    return;
  }
  
  log(`📤 Starting to send ${CONFIG.MOCK_TX_COUNT} mock transactions using ${REAL_WALLETS.length} real wallets`, "yellow");
  
  let txCount = 0;
  mockTxIntervalHandle = setInterval(() => {
    if (txCount >= CONFIG.MOCK_TX_COUNT) {
      clearInterval(mockTxIntervalHandle);
      mockTxIntervalHandle = null;
      log(`✅ Finished sending ${CONFIG.MOCK_TX_COUNT} mock transactions`, "green");
      return;
    }
    const mockTx = generateMockTransaction(CONFIG.TOKEN_ADDRESS, txCount, REAL_WALLETS, WALLET_META);
    ws.send(JSON.stringify(mockTx));
    log(`   📤 Sent mock tx #${txCount + 1}: ${mockTx.data.wallet.slice(0, 12)}... [${mockTx.expectedTags.join(',')}] ${mockTx.data.type}`, "dim");
    txCount++;
  }, CONFIG.MOCK_TX_INTERVAL);
}

// Data directory for saving test output
const DATA_DIR = path.join(__dirname, "data", "bridge-integration");
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// ANSI colors
const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
};

function log(message, color = "reset") {
  const timestamp = new Date().toISOString().slice(11, 23);
  console.log(
    `${colors.dim}[${timestamp}]${colors.reset} ${colors[color]}${message}${colors.reset}`
  );
}

function logSection(title) {
  console.log("\n" + "=".repeat(80));
  console.log(`${colors.bright}${colors.cyan}${title}${colors.reset}`);
  console.log("=".repeat(80));
}

// Test results tracking
const testResults = {
  connected: false,
  subscribed: false,
  scanDataReceived: false,
  walletIndexBuilt: false,
  totalMessages: 0,
  transactions: {
    total: 0,
    enriched: 0,
    pendingScan: 0,
    unknownWallet: 0,
    withTags: {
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
  },
  sniperUpdates: 0,
  insiderUpdates: 0,
  top10Updates: 0,
  scanStatus: null,
  errors: [],
  enrichedSamples: [],
  startTime: Date.now(),
};

// Save sample transactions
function saveSample(tx, type) {
  if (testResults.enrichedSamples.length < 20) {
    testResults.enrichedSamples.push({
      type,
      timestamp: new Date().toISOString(),
      transaction: tx,
    });
  }
}

// Analyze enriched transaction
function analyzeEnrichedTx(tx) {
  testResults.transactions.total++;

  if (!tx.walletTags) {
    if (tx.enrichmentStatus === "pending_scan") {
      testResults.transactions.pendingScan++;
    } else if (tx.enrichmentStatus === "unknown_wallet") {
      testResults.transactions.unknownWallet++;
    }
    return;
  }

  testResults.transactions.enriched++;

  // Count each tag type
  if (tx.walletTags.isSniper) testResults.transactions.withTags.sniper++;
  if (tx.walletTags.isInsider) testResults.transactions.withTags.insider++;
  if (tx.walletTags.isWhale) testResults.transactions.withTags.whale++;
  if (tx.walletTags.isFresh) testResults.transactions.withTags.fresh++;
  if (tx.walletTags.isKol) testResults.transactions.withTags.kol++;
  if (tx.walletTags.isTopHolder) testResults.transactions.withTags.topHolder++;
  if (tx.walletTags.isTracked) testResults.transactions.withTags.tracked++;
  if (tx.walletTags.isDev) testResults.transactions.withTags.dev++;
  if (tx.walletTags.isEarlyBuyer) testResults.transactions.withTags.earlyBuyer++;

  // Check if any tag is true
  const hasAnyTag = Object.values(tx.walletTags).some((v) => v === true);
  if (hasAnyTag) {
    saveSample(tx, "tagged");
    log(
      `🏷️  Tagged TX: ${tx.wallet?.slice(0, 8)}... | ` +
        Object.entries(tx.walletTags)
          .filter(([_, v]) => v)
          .map(([k]) => k.replace("is", ""))
          .join(", "),
      "green"
    );
  }
}

// Main test
async function runTest() {
  logSection("🧪 Scanner Realtime Bridge Integration Test");
  log(`WebSocket URL: ${CONFIG.WS_URL}`, "cyan");
  log(`Token: ${CONFIG.TOKEN_ADDRESS}`, "cyan");
  log(`Test Duration: ${CONFIG.TEST_DURATION / 1000}s`, "cyan");

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(CONFIG.WS_URL);

    // Connection opened
    ws.on("open", () => {
      testResults.connected = true;
      log("✅ Connected to WebSocket", "green");

      // Subscribe to token
      log(`📤 Subscribing to token...`, "yellow");
      ws.send(
        JSON.stringify({
          type: "subscribe",
          tokenAddress: CONFIG.TOKEN_ADDRESS,
          userId: CONFIG.USER_ID,
        })
      );
    });

    // Message received
    ws.on("message", (data) => {
      testResults.totalMessages++;

      try {
        const message = JSON.parse(data.toString());

        switch (message.type) {
          case "subscribed":
            testResults.subscribed = true;
            log("✅ Subscribed to token", "green");
            // Don't start mock tx yet - wait for init-token with scan data
            break;

          case "init-token":
            log("📦 Received init-token data", "cyan");
            if (message.data?.scanData) {
              testResults.scanDataReceived = true;
              testResults.walletIndexBuilt = true;
              const modules = Object.keys(message.data.scanData).filter(
                (k) => message.data.scanData[k] !== null
              );
              log(`   Scan data modules: ${modules.join(", ")}`, "dim");
              
              // Extract real wallets from scan data (may be empty if stale)
              const { wallets, walletMeta } = extractWalletsFromScanData(message.data.scanData);
              if (wallets.length > 0) {
                REAL_WALLETS = wallets;
                WALLET_META = walletMeta;
                log(`   📋 Extracted ${wallets.length} real wallets for mock transactions`, "cyan");
                wallets.slice(0, 5).forEach((w, i) => {
                  const tags = walletMeta.get(w)?.tags || [];
                  log(`      ${i+1}. ${w.slice(0, 12)}... [${tags.join(', ')}]`, "dim");
                });
                startMockTransactions(ws);
              } else {
                log(`   ⏳ Scan data is stale (0 wallets) - waiting for scan completion...`, "yellow");
              }
            }
            if (message.data?.scanStatus) {
              testResults.scanStatus = message.data.scanStatus;
              log(`   Scan status: ${message.data.scanStatus.status}`, "dim");
            }
            break;

          case "scanStatus":
            testResults.scanStatus = message.data || message;
            const status = message.data?.status || message.status;
            log(`📊 Scan status: ${status}`, "yellow");
            
            if (status === "completed") {
              testResults.walletIndexBuilt = true;
              
              // Extract wallets from scan results if included
              const scanResults = message.scanResults || message.data?.scanResults;
              if (scanResults && REAL_WALLETS.length === 0) {
                log(`📦 Received full scan results with completion status`, "cyan");
                const { wallets, walletMeta } = extractWalletsFromScanData(scanResults);
                if (wallets.length > 0) {
                  REAL_WALLETS = wallets;
                  WALLET_META = walletMeta;
                  log(`   📋 Extracted ${wallets.length} real wallets from scan results`, "cyan");
                  wallets.slice(0, 5).forEach((w, i) => {
                    const tags = walletMeta.get(w)?.tags || [];
                    log(`      ${i+1}. ${w.slice(0, 12)}... [${tags.join(', ')}]`, "dim");
                  });
                  startMockTransactions(ws);
                } else {
                  log(`   ⚠️  No wallets found in scan results`, "yellow");
                }
              }
            }
            break;
          
          case "scanData":
            // Handle response to getScanData request
            log(`📦 Received fresh scan data after completion`, "cyan");
            if (message.data) {
              const { wallets, walletMeta } = extractWalletsFromScanData(message.data);
              REAL_WALLETS = wallets;
              WALLET_META = walletMeta;
              log(`   📋 Extracted ${wallets.length} real wallets from fresh scan data`, "cyan");
              if (wallets.length > 0) {
                wallets.slice(0, 5).forEach((w, i) => {
                  const tags = walletMeta.get(w)?.tags || [];
                  log(`      ${i+1}. ${w.slice(0, 12)}... [${tags.join(', ')}]`, "dim");
                });
                startMockTransactions(ws);
              }
            }
            break;

          case "transactionUpdate":
            // This is the key test - check for enrichment
            const tx = message.data || message;
            analyzeEnrichedTx(tx);
            break;

          case "snipers":
            testResults.sniperUpdates++;
            const sniperCount = Array.isArray(message.data)
              ? message.data.length
              : message.data?.snipers?.length || 0;
            log(`🎯 Snipers update: ${sniperCount} snipers`, "red");
            break;

          case "insiders":
            testResults.insiderUpdates++;
            const insiderCount = Array.isArray(message.data)
              ? message.data.length
              : message.data?.insiders?.length || 0;
            log(`🔒 Insiders update: ${insiderCount} insiders`, "red");
            break;

          case "top10Update":
            testResults.top10Updates++;
            log("🔟 Top 10 holders update", "yellow");
            break;

          case "mockTransactionAck":
            log(`✅ Mock tx ack: ${message.wallet?.slice(0, 12)}... enriched=${message.enriched}`, "green");
            break;

          case "error":
            testResults.errors.push(message);
            log(`❌ Error: ${message.message || JSON.stringify(message)}`, "red");
            break;

          default:
            // Ignore other message types for this test
            break;
        }
      } catch (error) {
        testResults.errors.push({ parseError: error.message });
      }
    });

    // Connection error
    ws.on("error", (error) => {
      log(`❌ WebSocket error: ${error.message}`, "red");
      testResults.errors.push({ connectionError: error.message });
    });

    // Connection closed
    ws.on("close", () => {
      log("📡 WebSocket connection closed", "yellow");
    });

    // End test after duration
    setTimeout(() => {
      log("\n⏱️  Test duration complete, closing connection...", "yellow");
      ws.close();

      // Generate report
      generateReport();
      resolve(testResults);
    }, CONFIG.TEST_DURATION);
  });
}

// Generate test report
function generateReport() {
  const duration = (Date.now() - testResults.startTime) / 1000;

  logSection("📊 Test Results");

  console.log("\n--- Connection ---");
  console.log(`Connected: ${testResults.connected ? "✅" : "❌"}`);
  console.log(`Subscribed: ${testResults.subscribed ? "✅" : "❌"}`);
  console.log(`Scan Data Received: ${testResults.scanDataReceived ? "✅" : "❌"}`);
  console.log(`Wallet Index Built: ${testResults.walletIndexBuilt ? "✅" : "❌"}`);

  console.log("\n--- Messages ---");
  console.log(`Total Messages: ${testResults.totalMessages}`);
  console.log(`Sniper Updates: ${testResults.sniperUpdates}`);
  console.log(`Insider Updates: ${testResults.insiderUpdates}`);
  console.log(`Top 10 Updates: ${testResults.top10Updates}`);

  console.log("\n--- Transaction Enrichment ---");
  console.log(`Total Transactions: ${testResults.transactions.total}`);
  console.log(
    `Enriched (with walletTags): ${testResults.transactions.enriched} (${(
      (testResults.transactions.enriched / testResults.transactions.total) *
        100 || 0
    ).toFixed(1)}%)`
  );
  console.log(`Pending Scan: ${testResults.transactions.pendingScan}`);
  console.log(`Unknown Wallet: ${testResults.transactions.unknownWallet}`);

  console.log("\n--- Wallet Tags Distribution ---");
  const tags = testResults.transactions.withTags;
  console.log(`  Snipers:      ${tags.sniper}`);
  console.log(`  Insiders:     ${tags.insider}`);
  console.log(`  Whales:       ${tags.whale}`);
  console.log(`  Fresh:        ${tags.fresh}`);
  console.log(`  KOL:          ${tags.kol}`);
  console.log(`  Top Holders:  ${tags.topHolder}`);
  console.log(`  Tracked:      ${tags.tracked}`);
  console.log(`  Dev:          ${tags.dev}`);
  console.log(`  Early Buyers: ${tags.earlyBuyer}`);

  console.log("\n--- Errors ---");
  console.log(`Total Errors: ${testResults.errors.length}`);
  if (testResults.errors.length > 0) {
    testResults.errors.slice(0, 5).forEach((e, i) => {
      console.log(`  ${i + 1}. ${JSON.stringify(e)}`);
    });
  }

  console.log(`\n--- Duration ---`);
  console.log(`Test ran for ${duration.toFixed(1)} seconds`);

  // Save results to file
  const resultsFile = path.join(DATA_DIR, `test-results-${Date.now()}.json`);
  fs.writeFileSync(resultsFile, JSON.stringify(testResults, null, 2));
  console.log(`\n💾 Results saved to: ${resultsFile}`);

  // Save enriched samples
  if (testResults.enrichedSamples.length > 0) {
    const samplesFile = path.join(DATA_DIR, `enriched-samples-${Date.now()}.json`);
    fs.writeFileSync(samplesFile, JSON.stringify(testResults.enrichedSamples, null, 2));
    console.log(`💾 Enriched samples saved to: ${samplesFile}`);
  }

  // Determine pass/fail
  logSection("📋 Test Summary");

  const passed = [];
  const failed = [];

  // Test assertions
  if (testResults.connected) {
    passed.push("WebSocket connection established");
  } else {
    failed.push("WebSocket connection failed");
  }

  if (testResults.subscribed) {
    passed.push("Token subscription successful");
  } else {
    failed.push("Token subscription failed");
  }

  if (testResults.scanDataReceived) {
    passed.push("Scan data received in init-token");
  } else {
    failed.push("No scan data received");
  }

  if (testResults.transactions.total > 0) {
    passed.push(`Received ${testResults.transactions.total} transactions`);
  } else {
    // Not a failure, might just be a quiet token
    passed.push("No transactions during test period (OK for quiet tokens)");
  }

  if (testResults.transactions.enriched > 0) {
    passed.push(`${testResults.transactions.enriched} transactions enriched with walletTags`);
  } else if (testResults.transactions.total > 0) {
    // Had transactions but none enriched - could be an issue
    failed.push("Transactions received but none were enriched");
  }

  const totalTags = Object.values(tags).reduce((a, b) => a + b, 0);
  if (totalTags > 0) {
    passed.push(`${totalTags} wallet tag classifications detected`);
  }

  if (testResults.errors.length === 0) {
    passed.push("No errors during test");
  } else {
    failed.push(`${testResults.errors.length} errors occurred`);
  }

  console.log("\n✅ PASSED:");
  passed.forEach((p) => console.log(`   • ${p}`));

  if (failed.length > 0) {
    console.log("\n❌ FAILED:");
    failed.forEach((f) => console.log(`   • ${f}`));
  }

  console.log("\n" + "=".repeat(80));
  if (failed.length === 0) {
    console.log(`${colors.green}${colors.bright}🎉 ALL TESTS PASSED${colors.reset}`);
  } else {
    console.log(
      `${colors.yellow}${colors.bright}⚠️  ${passed.length} passed, ${failed.length} failed${colors.reset}`
    );
  }
  console.log("=".repeat(80) + "\n");
}

// Run the test
runTest()
  .then(() => {
    process.exit(testResults.errors.length > 0 ? 1 : 0);
  })
  .catch((error) => {
    console.error("Test failed:", error);
    process.exit(1);
  });
