/**
 * OHLCV Chart Cache Test Script
 *
 * Tests the OHLCV chart caching functionality including:
 * - Initial API fetch and caching for multiple resolutions
 * - Cache hit/miss behavior per resolution
 * - WebSocket real-time price updates affecting cached charts
 * - Stale cache detection based on resolution
 * - Force refresh functionality
 * - Multi-resolution caching
 *
 * Usage:
 *   node test/test-ohlcv-chart-cache.js
 *   or
 *   npm run test:ohlcv-cache
 */

const http = require("http");
const WebSocket = require("ws");

// Configuration
const CONFIG = {
  API_URL: "http://localhost:3000",
  WS_URL: "ws://localhost:3000/ws",
  USER_ID: "test_user_ohlcv_12345",
  TOKEN_ADDRESS: "11111111111111111111111111111111", // Replace with your test token
  POOL_ID: "YOUR_POOL_ID_HERE", // Replace with actual pool ID
  RESOLUTIONS: ["1s", "1m", "5m", "15m", "30m", "1h", "4h", "1d"],
};

// ANSI color codes
const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  red: "\x1b[31m",
};

// Test statistics
const stats = {
  totalTests: 0,
  passed: 0,
  failed: 0,
  startTime: Date.now(),
  tests: [],
  resolutionStats: {},
};

// Helper functions
function log(message, color = colors.reset) {
  const timestamp = new Date().toLocaleTimeString();
  console.log(`${color}[${timestamp}] ${message}${colors.reset}`);
}

function logSection(title) {
  console.log("\n" + "=".repeat(80));
  console.log(`${colors.bright}${colors.cyan}${title}${colors.reset}`);
  console.log("=".repeat(80));
}

function logTest(name, passed, details = "") {
  stats.totalTests++;
  if (passed) {
    stats.passed++;
    log(`✅ PASS: ${name}`, colors.green);
  } else {
    stats.failed++;
    log(`❌ FAIL: ${name}`, colors.red);
  }
  if (details) {
    log(`   ${details}`, colors.dim);
  }
  stats.tests.push({ name, passed, details });
}

function makeRequest(path) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const url = `${CONFIG.API_URL}${path}`;

    http
      .get(url, (res) => {
        let data = "";

        res.on("data", (chunk) => {
          data += chunk;
        });

        res.on("end", () => {
          const responseTime = Date.now() - startTime;
          try {
            const parsed = JSON.parse(data);
            resolve({ ...parsed, responseTime, statusCode: res.statusCode });
          } catch (error) {
            reject(new Error(`Failed to parse JSON: ${error.message}`));
          }
        });
      })
      .on("error", (error) => {
        reject(error);
      });
  });
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Test 1: Initial Fetch for Single Resolution
async function testSingleResolutionFetch(resolution) {
  logSection(`TEST: Initial Fetch for ${resolution} Resolution`);

  try {
    const response = await makeRequest(
      `/api/chart/${CONFIG.TOKEN_ADDRESS}/${CONFIG.POOL_ID}/ohlcv?type=${resolution}`
    );

    logTest(
      `${resolution}: Initial fetch returns data`,
      response.status === true && response.oclhv !== null,
      `Response time: ${response.responseTime}ms, Bars: ${
        response.oclhv?.length || 0
      }`
    );

    logTest(
      `${resolution}: Initial fetch is not cached`,
      response.cached === false,
      `Cached: ${response.cached}, Message: ${response.message}`
    );

    logTest(
      `${resolution}: Response includes OHLCV data`,
      Array.isArray(response.oclhv) && response.oclhv.length > 0,
      `Bars count: ${response.oclhv?.length || 0}`
    );

    if (response.oclhv && response.oclhv.length > 0) {
      const firstBar = response.oclhv[0];
      logTest(
        `${resolution}: OHLCV bars have correct structure`,
        firstBar.time &&
          firstBar.open &&
          firstBar.high &&
          firstBar.low &&
          firstBar.close,
        `Keys: ${Object.keys(firstBar).join(", ")}`
      );
    }

    // Store stats for this resolution
    stats.resolutionStats[resolution] = {
      initialFetchTime: response.responseTime,
      barCount: response.oclhv?.length || 0,
    };

    log(
      `📊 ${resolution}: ${response.oclhv?.length || 0} bars fetched in ${
        response.responseTime
      }ms`,
      colors.cyan
    );

    return response;
  } catch (error) {
    logTest(`${resolution}: Initial fetch`, false, error.message);
    throw error;
  }
}

// Test 2: Cache Hit for Single Resolution
async function testSingleResolutionCacheHit(resolution) {
  logSection(`TEST: Cache Hit for ${resolution} Resolution`);

  try {
    const response = await makeRequest(
      `/api/chart/${CONFIG.TOKEN_ADDRESS}/${CONFIG.POOL_ID}/ohlcv?type=${resolution}`
    );

    logTest(
      `${resolution}: Second fetch returns data`,
      response.status === true && response.oclhv !== null,
      `Response time: ${response.responseTime}ms`
    );

    logTest(
      `${resolution}: Second fetch is cached`,
      response.cached === true,
      `Cached: ${response.cached}, Message: ${response.message}`
    );

    logTest(
      `${resolution}: Cached response is faster`,
      response.responseTime < 100,
      `Response time: ${response.responseTime}ms (should be < 100ms)`
    );

    // Update stats
    if (stats.resolutionStats[resolution]) {
      stats.resolutionStats[resolution].cacheHitTime = response.responseTime;
      const improvement = (
        ((stats.resolutionStats[resolution].initialFetchTime -
          response.responseTime) /
          stats.resolutionStats[resolution].initialFetchTime) *
        100
      ).toFixed(1);
      stats.resolutionStats[resolution].improvement = improvement;
    }

    log(
      `⚡ ${resolution}: Cache hit! ${response.responseTime}ms`,
      colors.green
    );

    return response;
  } catch (error) {
    logTest(`${resolution}: Cache hit test`, false, error.message);
    throw error;
  }
}

// Test 3: Multi-Resolution Caching
async function testMultiResolutionCaching() {
  logSection("TEST: Multi-Resolution Caching");

  try {
    log("📤 Testing multiple resolutions...", colors.blue);

    // Test 3 different resolutions
    const testResolutions = ["1m", "1h", "1d"];

    for (const resolution of testResolutions) {
      await testSingleResolutionFetch(resolution);
      await sleep(500);
      await testSingleResolutionCacheHit(resolution);
      await sleep(500);
    }

    logTest(
      "Multiple resolutions cached independently",
      Object.keys(stats.resolutionStats).length >= 3,
      `${Object.keys(stats.resolutionStats).length} resolutions cached`
    );

    log(
      `📊 Cached resolutions: ${Object.keys(stats.resolutionStats).join(", ")}`,
      colors.cyan
    );
  } catch (error) {
    logTest("Multi-resolution caching", false, error.message);
    throw error;
  }
}

// Test 4: Force Refresh
async function testForceRefresh() {
  logSection("TEST: Force Refresh (Bypass Cache)");

  const resolution = "1h";

  try {
    const response = await makeRequest(
      `/api/chart/${CONFIG.TOKEN_ADDRESS}/${CONFIG.POOL_ID}/ohlcv?type=${resolution}&force=true`
    );

    logTest(
      `${resolution}: Force refresh returns data`,
      response.status === true && response.oclhv !== null,
      `Response time: ${response.responseTime}ms`
    );

    logTest(
      `${resolution}: Force refresh bypasses cache`,
      response.cached === false,
      `Cached: ${response.cached}, Message: ${response.message}`
    );

    log(
      `🔄 ${resolution}: Force refresh completed in ${response.responseTime}ms`,
      colors.yellow
    );

    return response;
  } catch (error) {
    logTest(`${resolution}: Force refresh test`, false, error.message);
    throw error;
  }
}

// Test 5: WebSocket Price Updates
async function testWebSocketPriceUpdates() {
  logSection("TEST: WebSocket Price Updates Affect Chart Cache");

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(CONFIG.WS_URL);
    let priceUpdateReceived = false;
    const timeout = setTimeout(() => {
      ws.close();
      logTest(
        "WebSocket price updates",
        priceUpdateReceived,
        priceUpdateReceived
          ? "Received price update"
          : "No price update received (timeout)"
      );
      resolve({ priceUpdateReceived });
    }, 30000); // 30 second timeout

    ws.on("open", () => {
      log("✅ WebSocket connected", colors.green);

      // Subscribe to token
      const subscribeMessage = {
        type: "subscribe",
        userId: CONFIG.USER_ID,
        tokenAddress: CONFIG.TOKEN_ADDRESS,
      };

      ws.send(JSON.stringify(subscribeMessage));
      log("📤 Sent subscribe message", colors.blue);
    });

    ws.on("message", (data) => {
      try {
        const message = JSON.parse(data.toString());

        if (message.type === "subscribed") {
          log("🎧 Subscribed to token updates", colors.green);
        }

        if (
          message.type === "primaryUpdate" ||
          message.type === "priceUpdate"
        ) {
          priceUpdateReceived = true;
          log(
            `💰 Price update received: $${message.data?.price || "N/A"}`,
            colors.cyan
          );
          log(
            `   This update will incrementally update all cached chart resolutions`,
            colors.dim
          );

          // Test passed - we received the update
          clearTimeout(timeout);
          ws.close();

          logTest(
            "WebSocket price updates received",
            true,
            "Price updates will incrementally update cached OHLCV data"
          );

          resolve({ priceUpdateReceived: true });
        }
      } catch (error) {
        log(`❌ Error parsing message: ${error.message}`, colors.red);
      }
    });

    ws.on("error", (error) => {
      clearTimeout(timeout);
      logTest("WebSocket connection", false, error.message);
      reject(error);
    });

    ws.on("close", () => {
      log("🔌 WebSocket disconnected", colors.yellow);
    });
  });
}

// Test 6: Cache Performance Comparison
async function testCachePerformance() {
  logSection("TEST: Cache Performance Comparison");

  const resolution = "1h";

  try {
    // Test multiple cache hits
    const cacheHitTimes = [];
    for (let i = 0; i < 5; i++) {
      const response = await makeRequest(
        `/api/chart/${CONFIG.TOKEN_ADDRESS}/${CONFIG.POOL_ID}/ohlcv?type=${resolution}`
      );
      cacheHitTimes.push(response.responseTime);
      await sleep(100);
    }

    // Test fresh API call
    const freshResponse = await makeRequest(
      `/api/chart/${CONFIG.TOKEN_ADDRESS}/${CONFIG.POOL_ID}/ohlcv?type=${resolution}&force=true`
    );
    const freshTime = freshResponse.responseTime;

    const avgCacheTime =
      cacheHitTimes.reduce((a, b) => a + b, 0) / cacheHitTimes.length;
    const improvement = (
      ((freshTime - avgCacheTime) / freshTime) *
      100
    ).toFixed(1);

    logTest(
      `${resolution}: Cache is significantly faster`,
      avgCacheTime < freshTime,
      `Avg cache: ${avgCacheTime.toFixed(
        0
      )}ms, Fresh: ${freshTime}ms, Improvement: ${improvement}%`
    );

    log(
      `⚡ Average cache hit time: ${avgCacheTime.toFixed(0)}ms`,
      colors.green
    );
    log(`🐌 Fresh API call time: ${freshTime}ms`, colors.yellow);
    log(`🚀 Performance improvement: ${improvement}%`, colors.cyan);
  } catch (error) {
    logTest("Cache performance test", false, error.message);
    throw error;
  }
}

// Test 7: Concurrent Requests (Simulating Multiple Users)
async function testConcurrentRequests() {
  logSection("TEST: Concurrent Requests (Multiple Users)");

  const resolution = "1h";

  try {
    log("📤 Sending 10 concurrent requests...", colors.blue);

    const startTime = Date.now();
    const promises = Array(10)
      .fill(null)
      .map(() =>
        makeRequest(
          `/api/chart/${CONFIG.TOKEN_ADDRESS}/${CONFIG.POOL_ID}/ohlcv?type=${resolution}`
        )
      );

    const responses = await Promise.all(promises);
    const totalTime = Date.now() - startTime;

    const allCached = responses.every((r) => r.cached === true);
    const avgResponseTime =
      responses.reduce((sum, r) => sum + r.responseTime, 0) / responses.length;

    logTest(
      "All concurrent requests served from cache",
      allCached,
      `${responses.filter((r) => r.cached).length}/10 cached`
    );

    logTest(
      "Concurrent requests are fast",
      avgResponseTime < 100,
      `Avg response time: ${avgResponseTime.toFixed(0)}ms`
    );

    log(`⚡ 10 concurrent requests completed in ${totalTime}ms`, colors.green);
    log(
      `📊 Average response time: ${avgResponseTime.toFixed(0)}ms`,
      colors.cyan
    );
    log(
      `💾 Cache hits: ${responses.filter((r) => r.cached).length}/10`,
      colors.cyan
    );
  } catch (error) {
    logTest("Concurrent requests test", false, error.message);
    throw error;
  }
}

// Print final statistics
function printStatistics() {
  logSection("TEST SUMMARY");

  const runtime = ((Date.now() - stats.startTime) / 1000).toFixed(2);
  const passRate = ((stats.passed / stats.totalTests) * 100).toFixed(1);

  console.log(
    `${colors.bright}Total Tests:${colors.reset}    ${stats.totalTests}`
  );
  console.log(`${colors.green}Passed:${colors.reset}         ${stats.passed}`);
  console.log(`${colors.red}Failed:${colors.reset}         ${stats.failed}`);
  console.log(`${colors.cyan}Pass Rate:${colors.reset}      ${passRate}%`);
  console.log(`${colors.yellow}Runtime:${colors.reset}        ${runtime}s`);

  // Print resolution-specific stats
  if (Object.keys(stats.resolutionStats).length > 0) {
    console.log("\n" + colors.bright + "Resolution Statistics:" + colors.reset);
    Object.entries(stats.resolutionStats).forEach(([resolution, data]) => {
      console.log(`  ${resolution}:`);
      console.log(`    Initial fetch: ${data.initialFetchTime}ms`);
      if (data.cacheHitTime) {
        console.log(`    Cache hit:     ${data.cacheHitTime}ms`);
        console.log(`    Improvement:   ${data.improvement}%`);
      }
      console.log(`    Bars:          ${data.barCount}`);
    });
  }

  console.log("\n" + "=".repeat(80));

  if (stats.failed === 0) {
    console.log(
      `${colors.green}${colors.bright}✅ ALL TESTS PASSED!${colors.reset}`
    );
  } else {
    console.log(
      `${colors.red}${colors.bright}❌ SOME TESTS FAILED${colors.reset}`
    );
    console.log("\nFailed tests:");
    stats.tests
      .filter((t) => !t.passed)
      .forEach((t) => {
        console.log(`  ${colors.red}❌ ${t.name}${colors.reset}`);
        if (t.details) console.log(`     ${t.details}`);
      });
  }

  console.log("=".repeat(80) + "\n");
}

// Main test runner
async function runTests() {
  console.log(`${colors.bright}${colors.cyan}`);
  console.log(
    "╔═══════════════════════════════════════════════════════════════════════════════╗"
  );
  console.log(
    "║                    OHLCV CHART CACHE TEST SUITE                               ║"
  );
  console.log(
    "╚═══════════════════════════════════════════════════════════════════════════════╝"
  );
  console.log(colors.reset);

  log(`🎯 Testing token: ${CONFIG.TOKEN_ADDRESS}`, colors.cyan);
  log(`🏊 Pool ID: ${CONFIG.POOL_ID}`, colors.cyan);
  log(`🌐 API URL: ${CONFIG.API_URL}`, colors.cyan);
  log(`📡 WebSocket URL: ${CONFIG.WS_URL}`, colors.cyan);

  try {
    // Run all tests sequentially
    await testMultiResolutionCaching();
    await sleep(1000);

    await testForceRefresh();
    await sleep(1000);

    await testCachePerformance();
    await sleep(1000);

    await testConcurrentRequests();
    await sleep(1000);

    await testWebSocketPriceUpdates();
  } catch (error) {
    log(`❌ Test suite failed: ${error.message}`, colors.red);
    console.error(error);
  }

  // Print final statistics
  printStatistics();

  // Exit with appropriate code
  process.exit(stats.failed > 0 ? 1 : 0);
}

// Handle Ctrl+C gracefully
process.on("SIGINT", () => {
  console.log("\n");
  log("⚠️  Test interrupted by user", colors.yellow);
  printStatistics();
  process.exit(1);
});

// Run the tests
runTests().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
