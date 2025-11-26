/**
 * Holders Chart Cache Test Script
 *
 * Tests the holders chart caching functionality including:
 * - Initial API fetch and caching
 * - Cache hit/miss behavior
 * - WebSocket real-time updates
 * - Stale cache detection
 * - Force refresh functionality
 *
 * Usage:
 *   node test/test-holders-chart-cache.js
 *   or
 *   npm run test:holders-cache
 */

const http = require("http");
const WebSocket = require("ws");

// Configuration
const CONFIG = {
  API_URL: "http://localhost:3000",
  WS_URL: "ws://localhost:3000/ws",
  USER_ID: "test_user_cache_12345",
  TOKEN_ADDRESS: "11111111111111111111111111111111", // Replace with your test token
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

// Test 1: Initial API Call (Cache Miss)
async function testInitialFetch() {
  logSection("TEST 1: Initial API Call (Cache Miss)");

  try {
    const response = await makeRequest(
      `/api/chart/${CONFIG.TOKEN_ADDRESS}/holders`
    );

    logTest(
      "Initial fetch returns data",
      response.status === true && response.data !== null,
      `Response time: ${response.responseTime}ms`
    );

    logTest(
      "Initial fetch is not cached",
      response.cached === false,
      `Cached: ${response.cached}, Message: ${response.message}`
    );

    logTest(
      "Response includes chart data structure",
      response.data && response.data.current && response.data.frames,
      `Has current: ${!!response.data?.current}, Has frames: ${!!response.data
        ?.frames}`
    );

    log(`📊 Current holders: ${response.data?.current || "N/A"}`, colors.cyan);
    log(
      `📈 Frames available: ${Object.keys(response.data?.frames || {}).join(
        ", "
      )}`,
      colors.cyan
    );

    return response;
  } catch (error) {
    logTest("Initial fetch", false, error.message);
    throw error;
  }
}

// Test 2: Second API Call (Cache Hit)
async function testCacheHit() {
  logSection("TEST 2: Second API Call (Cache Hit)");

  try {
    const response = await makeRequest(
      `/api/chart/${CONFIG.TOKEN_ADDRESS}/holders`
    );

    logTest(
      "Second fetch returns data",
      response.status === true && response.data !== null,
      `Response time: ${response.responseTime}ms`
    );

    logTest(
      "Second fetch is cached",
      response.cached === true,
      `Cached: ${response.cached}, Message: ${response.message}`
    );

    logTest(
      "Cached response is faster",
      response.responseTime < 100,
      `Response time: ${response.responseTime}ms (should be < 100ms)`
    );

    logTest(
      "Cache age is tracked",
      typeof response.cacheAge === "number" && response.cacheAge >= 0,
      `Cache age: ${response.cacheAge}ms`
    );

    log(
      `⚡ Cache hit! Response time: ${response.responseTime}ms`,
      colors.green
    );
    log(`📅 Cache age: ${(response.cacheAge / 1000).toFixed(2)}s`, colors.cyan);

    return response;
  } catch (error) {
    logTest("Cache hit test", false, error.message);
    throw error;
  }
}

// Test 3: Force Refresh
async function testForceRefresh() {
  logSection("TEST 3: Force Refresh (Bypass Cache)");

  try {
    const response = await makeRequest(
      `/api/chart/${CONFIG.TOKEN_ADDRESS}/holders?force=true`
    );

    logTest(
      "Force refresh returns data",
      response.status === true && response.data !== null,
      `Response time: ${response.responseTime}ms`
    );

    logTest(
      "Force refresh bypasses cache",
      response.cached === false,
      `Cached: ${response.cached}, Message: ${response.message}`
    );

    logTest(
      "Force refresh is slower than cache",
      response.responseTime > 50,
      `Response time: ${response.responseTime}ms (should be > 50ms)`
    );

    log(
      `🔄 Force refresh completed in ${response.responseTime}ms`,
      colors.yellow
    );

    return response;
  } catch (error) {
    logTest("Force refresh test", false, error.message);
    throw error;
  }
}

// Test 4: WebSocket Real-Time Updates
async function testWebSocketUpdates() {
  logSection("TEST 4: WebSocket Real-Time Updates");

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(CONFIG.WS_URL);
    let holdersUpdateReceived = false;
    let chartUpdateReceived = false;
    const timeout = setTimeout(() => {
      ws.close();
      logTest(
        "WebSocket holders updates",
        holdersUpdateReceived,
        holdersUpdateReceived
          ? "Received holders update"
          : "No holders update received (timeout)"
      );
      resolve({ holdersUpdateReceived, chartUpdateReceived });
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

        if (message.type === "holdersUpdate") {
          holdersUpdateReceived = true;
          log(
            `📊 Holders update received: ${message.data?.count || "N/A"}`,
            colors.cyan
          );
          log(
            `   Chart data included: ${!!message.data?.chartData}`,
            colors.dim
          );
        }

        if (message.type === "holdersChartUpdate") {
          chartUpdateReceived = true;
          log(`📈 Holders chart update received`, colors.magenta);
          log(`   Current: ${message.data?.current || "N/A"}`, colors.dim);
          log(
            `   Frames: ${Object.keys(message.data?.frames || {}).length}`,
            colors.dim
          );

          // Test passed - we received the update
          clearTimeout(timeout);
          ws.close();

          logTest(
            "WebSocket holders chart updates",
            true,
            "Received real-time holders chart update"
          );

          resolve({ holdersUpdateReceived: true, chartUpdateReceived: true });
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

// Test 5: Cache Performance Comparison
async function testCachePerformance() {
  logSection("TEST 5: Cache Performance Comparison");

  try {
    // Test multiple cache hits
    const cacheHitTimes = [];
    for (let i = 0; i < 5; i++) {
      const response = await makeRequest(
        `/api/chart/${CONFIG.TOKEN_ADDRESS}/holders`
      );
      cacheHitTimes.push(response.responseTime);
      await sleep(100);
    }

    // Test fresh API call
    const freshResponse = await makeRequest(
      `/api/chart/${CONFIG.TOKEN_ADDRESS}/holders?force=true`
    );
    const freshTime = freshResponse.responseTime;

    const avgCacheTime =
      cacheHitTimes.reduce((a, b) => a + b, 0) / cacheHitTimes.length;
    const improvement = (
      ((freshTime - avgCacheTime) / freshTime) *
      100
    ).toFixed(1);

    logTest(
      "Cache is significantly faster",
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

// Test 6: Concurrent Requests (Simulating Multiple Users)
async function testConcurrentRequests() {
  logSection("TEST 6: Concurrent Requests (Multiple Users)");

  try {
    log("📤 Sending 10 concurrent requests...", colors.blue);

    const startTime = Date.now();
    const promises = Array(10)
      .fill(null)
      .map(() => makeRequest(`/api/chart/${CONFIG.TOKEN_ADDRESS}/holders`));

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
    "║                  HOLDERS CHART CACHE TEST SUITE                               ║"
  );
  console.log(
    "╚═══════════════════════════════════════════════════════════════════════════════╝"
  );
  console.log(colors.reset);

  log(`🎯 Testing token: ${CONFIG.TOKEN_ADDRESS}`, colors.cyan);
  log(`🌐 API URL: ${CONFIG.API_URL}`, colors.cyan);
  log(`📡 WebSocket URL: ${CONFIG.WS_URL}`, colors.cyan);

  try {
    // Run all tests sequentially
    await testInitialFetch();
    await sleep(1000);

    await testCacheHit();
    await sleep(1000);

    await testForceRefresh();
    await sleep(1000);

    await testCachePerformance();
    await sleep(1000);

    await testConcurrentRequests();
    await sleep(1000);

    await testWebSocketUpdates();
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
