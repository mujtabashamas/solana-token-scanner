/**
 * Multi-Token Concurrent Test
 *
 * Tests multiple token subscriptions simultaneously to verify:
 * - No blocking between tokens
 * - Proper concurrent API handling
 * - No race conditions
 * - All tokens receive updates independently
 *
 * Usage:
 *   node test/test-multi-token.js [TOKEN1] [TOKEN2] [TOKEN3] [DURATION_MS]
 */

const WebSocket = require("ws");

// Configuration
const CONFIG = {
  WS_URL: "ws://localhost:4324/ws",
  USER_ID: "test_user_multi",
  TOKENS: [
    process.argv[2] || "11111111111111111111111111111111",
    process.argv[3] || "11111111111111111111111111111111",
    process.argv[4] || "ZDp3WVAH2wFvCeYa76myFaGoX4wv5u8VQGWvDpmqpump",
  ],
  TEST_DURATION: parseInt(process.argv[5]) || 60000, // 60 seconds default
};

// ANSI colors
const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  magenta: "\x1b[35m",
  red: "\x1b[31m",
  dim: "\x1b[2m",
};

// Track updates per token
const tokenStats = new Map();
CONFIG.TOKENS.forEach((token) => {
  tokenStats.set(token, {
    totalUpdates: 0,
    updateTypes: {},
    firstUpdate: null,
    lastUpdate: null,
    holdersListUpdates: 0,
    topTradersUpdates: 0,
  });
});

// Global stats
const stats = {
  totalMessages: 0,
  startTime: null,
  connections: 0,
};

console.log("\n" + "=".repeat(80));
console.log(
  `${colors.bright}${colors.cyan}Multi-Token Concurrent Test${colors.reset}`
);
console.log("=".repeat(80));
console.log(`${colors.dim}WebSocket URL: ${CONFIG.WS_URL}${colors.reset}`);
console.log(`${colors.dim}Tokens: ${CONFIG.TOKENS.length}${colors.reset}`);
CONFIG.TOKENS.forEach((token, i) => {
  console.log(`${colors.dim}  ${i + 1}. ${token.slice(0, 12)}...${colors.reset}`);
});
console.log(
  `${colors.dim}Duration: ${CONFIG.TEST_DURATION / 1000}s${colors.reset}`
);
console.log("=".repeat(80) + "\n");

// Create WebSocket connection
const ws = new WebSocket(CONFIG.WS_URL);

// Connection opened
ws.on("open", () => {
  console.log(`${colors.green}✅ Connected${colors.reset}`);
  stats.startTime = Date.now();
  stats.connections = 1;

  // Subscribe to all tokens
  console.log(
    `${colors.yellow}📤 Subscribing to ${CONFIG.TOKENS.length} tokens...${colors.reset}\n`
  );

  CONFIG.TOKENS.forEach((token, index) => {
    setTimeout(() => {
      ws.send(
        JSON.stringify({
          type: "subscribe",
          tokenAddress: token,
          userId: CONFIG.USER_ID,
        })
      );
      console.log(
        `${colors.cyan}  Subscribed to token ${index + 1}: ${token.slice(0, 12)}...${colors.reset}`
      );
    }, index * 100); // Stagger subscriptions by 100ms
  });

  console.log("");
});

// Message received
ws.on("message", (data) => {
  stats.totalMessages++;

  try {
    const message = JSON.parse(data.toString());
    const messageType = message.type;

    // Skip non-update messages
    if (
      messageType === "connection" ||
      messageType === "subscribed" ||
      messageType === "init-token"
    ) {
      return;
    }

    const tokenAddress = message.tokenAddress;
    if (!tokenAddress || !tokenStats.has(tokenAddress)) {
      return;
    }

    const tokenStat = tokenStats.get(tokenAddress);
    const now = Date.now();

    // Update stats
    tokenStat.totalUpdates++;
    if (!tokenStat.firstUpdate) tokenStat.firstUpdate = now;
    tokenStat.lastUpdate = now;

    // Track update types
    if (!tokenStat.updateTypes[messageType]) {
      tokenStat.updateTypes[messageType] = 0;
    }
    tokenStat.updateTypes[messageType]++;

    // Track special updates
    if (messageType === "holdersListUpdate") {
      tokenStat.holdersListUpdates++;
    }
    if (messageType === "topTradersUpdate") {
      tokenStat.topTradersUpdates++;
    }

    // Log update
    const elapsed = ((now - stats.startTime) / 1000).toFixed(1);
    const tokenShort = tokenAddress.slice(0, 8);
    const icon = getIconForType(messageType);

    console.log(
      `${colors.dim}[${elapsed}s]${colors.reset} ${icon} ${colors.cyan}${tokenShort}${colors.reset} ${colors.dim}→${colors.reset} ${messageType}`
    );
  } catch (error) {
    console.error(`${colors.red}Error parsing message:${colors.reset}`, error);
  }
});

// Connection closed
ws.on("close", () => {
  console.log(`\n${colors.yellow}📡 Connection closed${colors.reset}`);
  printSummary();
  process.exit(0);
});

// Error handler
ws.on("error", (error) => {
  console.error(`${colors.red}❌ WebSocket Error:${colors.reset}`, error);
  process.exit(1);
});

// Auto-close after duration
setTimeout(() => {
  console.log(
    `\n${colors.yellow}⏱️  Test duration reached (${CONFIG.TEST_DURATION / 1000}s)${colors.reset}`
  );
  ws.close();
}, CONFIG.TEST_DURATION);

// Handle Ctrl+C
process.on("SIGINT", () => {
  console.log(`\n\n${colors.yellow}Test interrupted by user${colors.reset}`);
  ws.close();
});

// Helper functions
function getIconForType(messageType) {
  const icons = {
    transactionUpdate: "💰",
    primaryUpdate: "🏊",
    holdersUpdate: "👥",
    holdersChartUpdate: "📈",
    holdersListUpdate: "📋",
    statsUpdate: "📊",
    topTradersUpdate: "🏆",
    top10Update: "🔟",
    snipers: "🎯",
    insiders: "🔒",
    devHolding: "👨‍💻",
    metadataUpdate: "📝",
  };
  return icons[messageType] || "📦";
}

function printSummary() {
  console.log("\n" + "=".repeat(80));
  console.log(
    `${colors.bright}${colors.cyan}Multi-Token Test Summary${colors.reset}`
  );
  console.log("=".repeat(80) + "\n");

  const duration = ((Date.now() - stats.startTime) / 1000).toFixed(1);
  console.log(`${colors.bright}Overall Stats:${colors.reset}`);
  console.log(`  Duration: ${duration}s`);
  console.log(`  Total Messages: ${stats.totalMessages}`);
  console.log(`  Tokens Tested: ${CONFIG.TOKENS.length}\n`);

  console.log(`${colors.bright}Per-Token Results:${colors.reset}\n`);

  CONFIG.TOKENS.forEach((token, index) => {
    const stat = tokenStats.get(token);
    const tokenShort = token.slice(0, 12);

    console.log(
      `${colors.cyan}Token ${index + 1}: ${tokenShort}...${colors.reset}`
    );
    console.log(`  Total Updates: ${stat.totalUpdates}`);

    if (stat.firstUpdate && stat.lastUpdate) {
      const timeToFirst = ((stat.firstUpdate - stats.startTime) / 1000).toFixed(
        2
      );
      const timespan = ((stat.lastUpdate - stat.firstUpdate) / 1000).toFixed(2);
      console.log(`  Time to First Update: ${timeToFirst}s`);
      console.log(`  Update Timespan: ${timespan}s`);
    }

    console.log(`  Update Types:`);
    Object.entries(stat.updateTypes)
      .sort((a, b) => b[1] - a[1])
      .forEach(([type, count]) => {
        const icon = getIconForType(type);
        console.log(`    ${icon} ${type}: ${count}`);
      });

    // Highlight API-driven updates
    if (stat.holdersListUpdates > 0 || stat.topTradersUpdates > 0) {
      console.log(`  ${colors.green}API Updates:${colors.reset}`);
      console.log(`    📋 Holders List: ${stat.holdersListUpdates}`);
      console.log(`    🏆 Top Traders: ${stat.topTradersUpdates}`);
    }

    console.log("");
  });

  // Analysis
  console.log(`${colors.bright}Analysis:${colors.reset}`);

  const allTokensReceived = Array.from(tokenStats.values()).every(
    (stat) => stat.totalUpdates > 0
  );

  if (allTokensReceived) {
    console.log(
      `  ${colors.green}✅ All tokens received updates${colors.reset}`
    );
  } else {
    console.log(
      `  ${colors.red}❌ Some tokens did not receive updates${colors.reset}`
    );
  }

  // Check for blocking (if one token has significantly delayed first update)
  const firstUpdateTimes = Array.from(tokenStats.values())
    .filter((stat) => stat.firstUpdate)
    .map((stat) => stat.firstUpdate - stats.startTime);

  if (firstUpdateTimes.length > 1) {
    const maxDelay = Math.max(...firstUpdateTimes);
    const minDelay = Math.min(...firstUpdateTimes);
    const delayDiff = maxDelay - minDelay;

    if (delayDiff > 5000) {
      console.log(
        `  ${colors.yellow}⚠️  Significant delay between tokens: ${(delayDiff / 1000).toFixed(2)}s${colors.reset}`
      );
    } else {
      console.log(
        `  ${colors.green}✅ No significant blocking detected${colors.reset}`
      );
    }
  }

  // Check API updates distribution
  const apiUpdates = Array.from(tokenStats.values()).map(
    (stat) => stat.holdersListUpdates + stat.topTradersUpdates
  );
  const totalApiUpdates = apiUpdates.reduce((a, b) => a + b, 0);

  if (totalApiUpdates > 0) {
    console.log(
      `  ${colors.green}✅ API updates working (${totalApiUpdates} total)${colors.reset}`
    );
  }

  console.log("\n" + "=".repeat(80) + "\n");
}

