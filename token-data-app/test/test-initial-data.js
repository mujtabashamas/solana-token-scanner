/**
 * Initial Data Test
 *
 * Tests ONLY the initial data loading when subscribing to a token.
 * Measures timing and completeness of initial data.
 * Captures all initial data messages and saves them to test/data/initial/
 *
 * Usage:
 *   node test/test-initial-data.js <token-address>
 *
 * Example:
 *   node test/test-initial-data.js 11111111111111111111111111111111
 */

const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");

// ANSI colors (defined early for error messages)
const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
};

// Get token address from command line arguments
const tokenAddress = process.argv[2];

if (!tokenAddress) {
  console.error(
    `${colors.red}❌ Error: Token address is required${colors.reset}`
  );
  console.log(`\nUsage: node test/test-initial-data.js <token-address>`);
  console.log(
    `Example: node test/test-initial-data.js 11111111111111111111111111111111\n`
  );
  process.exit(1);
}

// Configuration
const CONFIG = {
  WS_URL: "wss://example.com/ws4/ws",
  USER_ID: "test_user_init",
  TOKEN_ADDRESS: tokenAddress,
};

// Data directory
const INIT_DATA_DIR = path.join(__dirname, "data", "initial");

// Ensure directory exists
if (!fs.existsSync(INIT_DATA_DIR)) {
  fs.mkdirSync(INIT_DATA_DIR, { recursive: true });
}

// Track initial data - all possible initial message types
const initialData = {
  connection: null,
  subscribed: null,
  "init-token": null, // Complete initial data in one message
  initialTokenInfo: null,
  initialChartData: null,
  initialTransactionsData: null,
  initialStatsData: null,
  initialTopTradersData: null,
  initialHoldersData: null,
  initialHoldersChartData: null,
};

// Track all other messages (for debugging)
const otherMessages = [];

// Timing
const timing = {
  connectionStart: null,
  connectionEstablished: null,
  subscriptionSent: null,
  subscriptionConfirmed: null,
  firstDataReceived: null,
  allInitialDataReceived: null,
};

// Stats
const stats = {
  totalMessages: 0,
  initialMessagesReceived: 0,
};

console.log("\n" + "=".repeat(80));
console.log(
  `${colors.bright}${colors.cyan}Initial Data Loading Test${colors.reset}`
);
console.log("=".repeat(80));
console.log(`${colors.dim}WebSocket URL: ${CONFIG.WS_URL}${colors.reset}`);
console.log(`${colors.dim}Token: ${CONFIG.TOKEN_ADDRESS}${colors.reset}`);
console.log("=".repeat(80) + "\n");

// Start timing
timing.connectionStart = Date.now();

// Create WebSocket connection
const ws = new WebSocket(CONFIG.WS_URL);

// Connection opened
ws.on("open", () => {
  timing.connectionEstablished = Date.now();
  const connectTime = timing.connectionEstablished - timing.connectionStart;

  console.log(`${colors.green}✅ Connected${colors.reset} (${connectTime}ms)`);

  // Subscribe to token
  timing.subscriptionSent = Date.now();
  console.log(`${colors.yellow}📤 Subscribing to token...${colors.reset}`);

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
  stats.totalMessages++;

  try {
    const message = JSON.parse(data.toString());
    const messageType = message.type;

    // Track first data received
    if (!timing.firstDataReceived && messageType !== "connection") {
      timing.firstDataReceived = Date.now();
    }

    // Handle initial data messages
    if (initialData.hasOwnProperty(messageType)) {
      stats.initialMessagesReceived++;
      initialData[messageType] = message;

      const receivedTime = Date.now() - timing.subscriptionSent;
      console.log(
        `${colors.green}✅ ${messageType}${colors.reset} ${colors.dim}(+${receivedTime}ms)${colors.reset}`
      );

      // Save to file
      const filename = path.join(INIT_DATA_DIR, `${messageType}.json`);
      fs.writeFileSync(filename, JSON.stringify(message, null, 2));
      console.log(`${colors.dim}   💾 Saved to ${filename}${colors.reset}`);

      // Check if subscription is confirmed
      if (messageType === "subscribed") {
        timing.subscriptionConfirmed = Date.now();
      }

      // Check if all initial data received
      checkIfComplete();
    } else {
      // Track other messages for debugging
      otherMessages.push({
        type: messageType,
        timestamp: Date.now(),
        message: message,
      });

      // Log unexpected messages
      if (messageType !== "pong" && messageType !== "keepalive_ack") {
        console.log(
          `${colors.dim}📨 Other message: ${messageType}${colors.reset}`
        );
      }
    }
  } catch (error) {
    console.error(
      `${colors.red}❌ Error parsing message:${colors.reset}`,
      error.message
    );
  }
});

// Error handler
ws.on("error", (error) => {
  console.error(
    `${colors.red}❌ WebSocket error:${colors.reset}`,
    error.message
  );
});

// Connection closed
ws.on("close", () => {
  console.log(`\n${colors.yellow}Connection closed${colors.reset}`);
  process.exit(0);
});

// Check if all initial data received
function checkIfComplete() {
  // Expected initial data messages (in order of importance)
  const expectedInitialData = [
    "connection",
    "subscribed",
    "init-token", // Complete initial data
    "initialTokenInfo",
    "initialTransactionsData",
    "initialStatsData",
    "initialTopTradersData",
    "initialHoldersData",
    "initialHoldersChartData",
    // Note: initialChartData may or may not be sent depending on configuration
  ];

  // Check if all critical initial data received
  const criticalData = [
    "connection",
    "subscribed",
    "init-token",
    "initialTokenInfo",
    "initialTransactionsData",
    "initialStatsData",
    "initialTopTradersData",
    "initialHoldersData",
    "initialHoldersChartData",
  ];

  const allCriticalReceived = criticalData.every(
    (key) => initialData[key] !== null
  );

  if (allCriticalReceived && !timing.allInitialDataReceived) {
    timing.allInitialDataReceived = Date.now();

    // Calculate timings
    const totalTime = timing.allInitialDataReceived - timing.connectionStart;
    const subscribeToComplete =
      timing.allInitialDataReceived - timing.subscriptionSent;
    const subscribeToConfirm =
      timing.subscriptionConfirmed - timing.subscriptionSent;

    // Print summary
    printSummary(totalTime, subscribeToComplete, subscribeToConfirm);

    // Save other messages if any
    if (otherMessages.length > 0) {
      const otherMessagesFile = path.join(INIT_DATA_DIR, "other-messages.json");
      fs.writeFileSync(
        otherMessagesFile,
        JSON.stringify(otherMessages, null, 2)
      );
      console.log(
        `${colors.dim}💾 Saved ${otherMessages.length} other messages to ${otherMessagesFile}${colors.reset}`
      );
    }

    // Close connection after 1 second
    setTimeout(() => {
      ws.close();
    }, 1000);
  }
}

// Print summary
function printSummary(totalTime, subscribeToComplete, subscribeToConfirm) {
  console.log("\n" + "=".repeat(80));
  console.log(
    `${colors.bright}${colors.green}✅ All Initial Data Received${colors.reset}`
  );
  console.log("=".repeat(80));

  console.log(`\n${colors.bright}⏱️  Timing Breakdown:${colors.reset}`);
  console.log(
    `  Connection established:     ${
      timing.connectionEstablished - timing.connectionStart
    }ms`
  );
  console.log(`  Subscription confirmed:     ${subscribeToConfirm}ms`);
  console.log(
    `  First data received:        ${
      timing.firstDataReceived - timing.subscriptionSent
    }ms`
  );
  console.log(`  All initial data complete:  ${subscribeToComplete}ms`);
  console.log(
    `  ${colors.bright}Total time:                 ${totalTime}ms${colors.reset}`
  );

  console.log(`\n${colors.bright}📊 Data Summary:${colors.reset}`);
  Object.keys(initialData).forEach((key) => {
    if (initialData[key]) {
      const dataSize = JSON.stringify(initialData[key]).length;
      const status = `${colors.green}✅${colors.reset}`;
      const sizeKB = (dataSize / 1024).toFixed(2);
      const receivedTime = initialData[key].timestamp
        ? `(${new Date(initialData[key].timestamp).toLocaleTimeString()})`
        : "";
      console.log(
        `  ${status} ${key.padEnd(30)} ${sizeKB.padStart(8)} KB ${receivedTime}`
      );
    } else {
      const status = `${colors.dim}⏭️${colors.reset}`;
      console.log(`  ${status} ${key.padEnd(30)} (not received)`);
    }
  });

  console.log(`\n${colors.bright}📈 Statistics:${colors.reset}`);
  console.log(`  Total messages received:    ${stats.totalMessages}`);
  console.log(`  Initial data messages:      ${stats.initialMessagesReceived}`);
  console.log(`  Other messages:            ${otherMessages.length}`);

  // Show breakdown of init-token data if available
  if (initialData["init-token"] && initialData["init-token"].data) {
    console.log(
      `\n${colors.bright}📦 init-token Data Breakdown:${colors.reset}`
    );
    const initData = initialData["init-token"].data;
    Object.keys(initData).forEach((key) => {
      const hasData = initData[key] !== null && initData[key] !== undefined;
      const status = hasData
        ? `${colors.green}✅${colors.reset}`
        : `${colors.dim}⏭️${colors.reset}`;
      const size = hasData ? JSON.stringify(initData[key]).length : 0;
      const sizeKB = (size / 1024).toFixed(2);
      console.log(`  ${status} ${key.padEnd(25)} ${sizeKB.padStart(8)} KB`);
    });
  }

  console.log(`\n${colors.bright}💾 Files Saved:${colors.reset}`);
  console.log(`  Location: ${colors.dim}test/data/initial/${colors.reset}`);
  const savedFiles = Object.keys(initialData).filter(
    (key) => initialData[key] !== null
  );
  savedFiles.forEach((key) => {
    const filename = `${key}.json`;
    const filepath = path.join(INIT_DATA_DIR, filename);
    const exists = fs.existsSync(filepath);
    const status = exists
      ? `${colors.green}✓${colors.reset}`
      : `${colors.red}✗${colors.reset}`;
    console.log(`  ${status} ${filename}`);
  });

  if (otherMessages.length > 0) {
    console.log(`  ${colors.green}✓${colors.reset} other-messages.json`);
  }

  console.log("\n" + "=".repeat(80));

  // Performance assessment
  if (totalTime < 1000) {
    console.log(
      `${colors.green}🚀 Excellent performance! (<1s)${colors.reset}`
    );
  } else if (totalTime < 3000) {
    console.log(`${colors.yellow}✓ Good performance (1-3s)${colors.reset}`);
  } else {
    console.log(
      `${colors.yellow}⚠️  Slow performance (>3s) - check network/API${colors.reset}`
    );
  }

  console.log("=".repeat(80) + "\n");
}

// Timeout if taking too long
setTimeout(() => {
  console.log(
    `\n${colors.yellow}⚠️  Timeout: Initial data loading took longer than expected${colors.reset}\n`
  );

  console.log("Received so far:");
  Object.keys(initialData).forEach((key) => {
    if (initialData[key]) {
      console.log(`  ${colors.green}✅${colors.reset} ${key}`);
    } else {
      console.log(`  ${colors.dim}⏳${colors.reset} ${key} (waiting...)`);
    }
  });

  ws.close();
}, 15000); // 15 second timeout

// Handle Ctrl+C
process.on("SIGINT", () => {
  console.log(`\n\n${colors.yellow}Test interrupted by user${colors.reset}\n`);
  ws.close();
  process.exit(0);
});
