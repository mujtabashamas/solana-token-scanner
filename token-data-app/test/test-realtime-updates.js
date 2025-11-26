/**
 * Real-Time Updates Test
 *
 * Tests ONLY the real-time subscription updates after initial data is loaded.
 * Monitors and logs all update events received.
 *
 * Usage:
 *   node test/test-realtime-updates.js
 */

const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");

// Configuration
const CONFIG = {
  WS_URL: "ws://localhost:4324/ws",
  USER_ID: "test_user_realtime",
  TOKEN_ADDRESS:
    process.argv[2] || "11111111111111111111111111111111",
  TEST_DURATION: parseInt(process.argv[3]) || 60000, // Run for 60 seconds (can override)
};

// Data directory
const UPDATE_DATA_DIR = path.join(__dirname, "data", "updates");

// Ensure directory exists
if (!fs.existsSync(UPDATE_DATA_DIR)) {
  fs.mkdirSync(UPDATE_DATA_DIR, { recursive: true });
}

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

// Expected update types (comprehensive list)
const EXPECTED_UPDATES = {
  // Transaction updates
  transactionUpdate: {
    icon: "💰",
    color: "green",
    description: "New buy/sell transactions",
  },

  // Price and pool updates
  primaryUpdate: {
    icon: "🏊",
    color: "cyan",
    description: "Primary pool data (price, liquidity, MC)",
  },

  // Metadata updates
  metadataUpdate: {
    icon: "📝",
    color: "magenta",
    description: "Token metadata changes",
  },

  // Holders updates
  holdersUpdate: {
    icon: "👥",
    color: "yellow",
    description: "Current holders list",
  },
  holdersChartUpdate: {
    icon: "📈",
    color: "yellow",
    description: "Holders chart time series",
  },

  // Stats updates
  statsUpdate: {
    icon: "📊",
    color: "bright",
    description: "Multi-timeframe statistics",
  },

  // Risk/Security updates
  snipers: { icon: "🎯", color: "red", description: "Sniper wallet updates" },
  insiders: { icon: "🔒", color: "red", description: "Insider wallet updates" },
  devHolding: {
    icon: "👨‍💻",
    color: "magenta",
    description: "Developer holdings",
  },
  top10Update: { icon: "🔟", color: "yellow", description: "Top 10 holders" },

  // Trading updates
  topTradersUpdate: {
    icon: "🏆",
    color: "cyan",
    description: "Top traders data (event-driven)",
  },
  holdersListUpdate: {
    icon: "📋",
    color: "yellow",
    description: "Detailed holders list (event-driven)",
  },

  // Other
  other: { icon: "❓", color: "dim", description: "Unrecognized updates" },
};

// Track updates
const updates = {};
// Initialize all expected update types
Object.keys(EXPECTED_UPDATES).forEach((key) => {
  updates[key] = [];
});

// Stats
const stats = {
  totalMessages: 0,
  totalUpdates: 0,
  startTime: null,
  firstUpdateTime: null,
};

console.log("\n" + "=".repeat(80));
console.log(
  `${colors.bright}${colors.cyan}Real-Time Updates Test${colors.reset}`
);
console.log("=".repeat(80));
console.log(`${colors.dim}WebSocket URL: ${CONFIG.WS_URL}${colors.reset}`);
console.log(`${colors.dim}Token: ${CONFIG.TOKEN_ADDRESS}${colors.reset}`);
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

  // Subscribe to token
  console.log(`${colors.yellow}📤 Subscribing to token...${colors.reset}\n`);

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

    // Skip messages without type
    if (!messageType) {
      console.log(
        `${colors.dim}⚠️  Received message without type field${colors.reset}`
      );
      return;
    }

    // Handle initial data and system messages
    if (
      messageType.startsWith("initial") ||
      messageType === "connection" ||
      messageType === "subscribed"
    ) {
      if (messageType === "subscribed") {
        console.log(`${colors.green}✅ Subscription confirmed${colors.reset}`);
        console.log(
          `${colors.bright}${colors.cyan}\n🔄 Monitoring real-time updates...${colors.reset}\n`
        );
      } else if (messageType.startsWith("initial")) {
        // Log initial data received
        console.log(`${colors.dim}📦 Received ${messageType}${colors.reset}`);
      }
      return;
    }

    // Track first update
    if (!stats.firstUpdateTime) {
      stats.firstUpdateTime = Date.now();
    }

    stats.totalUpdates++;

    // Categorize and store update
    const updateType = getUpdateType(messageType);
    if (updates[updateType]) {
      updates[updateType].push({
        timestamp: Date.now(),
        type: messageType,
        data: message.data,
      });
    } else {
      updates.other.push({
        timestamp: Date.now(),
        type: messageType,
        data: message.data,
      });
    }

    // Log update with color coding
    const elapsed = ((Date.now() - stats.startTime) / 1000).toFixed(1);
    const color = getColorForType(updateType);
    const icon = getIconForType(updateType);

    console.log(
      `${color}${icon} ${messageType}${colors.reset} ${colors.dim}(+${elapsed}s)${colors.reset}`
    );

    // Log key data points
    if (messageType === "transactionUpdate") {
      const tx = message.data;
      console.log(
        `   ${colors.dim}${tx.type?.toUpperCase()} | ${
          tx.amount
        } tokens | $${tx.priceUsd?.toFixed(6)} | ${tx.wallet?.slice(0, 8)}...${
          colors.reset
        }`
      );
    } else if (messageType === "primaryUpdate") {
      const primary = message.data;
      console.log(
        `   ${colors.dim}Price: $${primary.price?.usd?.toFixed(
          8
        )} | MC: $${primary.marketCap?.usd?.toFixed(
          0
        )} | Liq: $${primary.liquidity?.usd?.toFixed(0)}${colors.reset}`
      );
    } else if (messageType === "holdersUpdate") {
      const holders = message.data;
      const total = Array.isArray(holders)
        ? holders.length
        : holders.total || "N/A";
      console.log(`   ${colors.dim}Total: ${total} holders${colors.reset}`);
    } else if (messageType === "holdersChartUpdate") {
      const chart = message.data;
      console.log(
        `   ${colors.dim}Current: ${chart.current} | Frames: ${Object.keys(
          chart.frames || {}
        ).join(", ")}${colors.reset}`
      );
    } else if (messageType === "metadataUpdate") {
      const meta = message.data;
      console.log(
        `   ${colors.dim}${meta.token?.name || "N/A"} (${
          meta.token?.symbol || "N/A"
        })${colors.reset}`
      );
    } else if (messageType === "statsUpdate") {
      const stats = message.data;
      const frames = Object.keys(stats || {});
      console.log(
        `   ${colors.dim}Stats for: ${frames.join(", ")}${colors.reset}`
      );
    } else if (messageType === "snipers") {
      const sniper = message.data;
      console.log(
        `   ${colors.dim}Wallet: ${sniper.wallet?.slice(
          0,
          8
        )}... | ${sniper.percentage?.toFixed(2)}% of supply${colors.reset}`
      );
    } else if (messageType === "insiders") {
      const insider = message.data;
      console.log(
        `   ${colors.dim}Wallet: ${insider.wallet?.slice(
          0,
          8
        )}... | ${insider.percentage?.toFixed(2)}% of supply${colors.reset}`
      );
    } else if (messageType === "devHolding") {
      const dev = message.data;
      console.log(
        `   ${colors.dim}Dev holding: ${dev.percentage?.toFixed(2)}% of supply${
          colors.reset
        }`
      );
    } else if (messageType === "top10Update") {
      const top10 = message.data;
      const count = Array.isArray(top10) ? top10.length : "N/A";
      console.log(
        `   ${colors.dim}Top 10 holders: ${count} entries${colors.reset}`
      );
    } else if (messageType === "topTradersData") {
      const traders = message.data;
      const count = Array.isArray(traders) ? traders.length : "N/A";
      console.log(
        `   ${colors.dim}Top traders: ${count} entries${colors.reset}`
      );
    } else if (messageType === "priceUpdate") {
      const price = message.data;
      console.log(
        `   ${colors.dim}Price: $${
          price.price?.usd?.toFixed(8) || price.usd?.toFixed(8) || "N/A"
        }${colors.reset}`
      );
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
  printSummary();
  process.exit(0);
});

// Auto-close after test duration
setTimeout(() => {
  console.log(`\n${colors.yellow}⏱️  Test duration reached${colors.reset}`);
  ws.close();
}, CONFIG.TEST_DURATION);

// Handle Ctrl+C
process.on("SIGINT", () => {
  console.log(`\n\n${colors.yellow}Test interrupted by user${colors.reset}`);
  ws.close();
});

// Helper functions
function getUpdateType(messageType) {
  // Exact matches first
  if (messageType === "transactionUpdate") return "transactionUpdate";
  if (messageType === "primaryUpdate") return "primaryUpdate";
  if (messageType === "metadataUpdate") return "metadataUpdate";
  if (messageType === "holdersUpdate") return "holdersUpdate";
  if (messageType === "holdersChartUpdate") return "holdersChartUpdate";
  if (messageType === "holdersListUpdate") return "holdersListUpdate";
  if (messageType === "statsUpdate") return "statsUpdate";
  if (messageType === "snipers") return "snipers";
  if (messageType === "insiders") return "insiders";
  if (messageType === "devHolding") return "devHolding";
  if (messageType === "top10Update") return "top10Update";
  if (messageType === "topTradersUpdate") return "topTradersUpdate";

  // Partial matches
  if (messageType.includes("metadata")) return "metadataUpdate";
  if (messageType.includes("holdersChart")) return "holdersChartUpdate";
  if (messageType.includes("holdersList")) return "holdersListUpdate";
  if (messageType.includes("topTraders")) return "topTradersUpdate";
  if (messageType.includes("holders")) return "holdersUpdate";

  return "other";
}

function getColorForType(updateType) {
  const config = EXPECTED_UPDATES[updateType];
  return config ? colors[config.color] : colors.dim;
}

function getIconForType(updateType) {
  const config = EXPECTED_UPDATES[updateType];
  return config ? config.icon : "❓";
}

function printSummary() {
  const duration = ((Date.now() - stats.startTime) / 1000).toFixed(1);
  const timeToFirstUpdate = stats.firstUpdateTime
    ? ((stats.firstUpdateTime - stats.startTime) / 1000).toFixed(1)
    : "N/A";

  console.log("\n" + "=".repeat(80));
  console.log(`${colors.bright}${colors.cyan}📊 Test Summary${colors.reset}`);
  console.log("=".repeat(80));

  console.log(`\n${colors.bright}⏱️  Timing:${colors.reset}`);
  console.log(`  Test duration:           ${duration}s`);
  console.log(`  Time to first update:    ${timeToFirstUpdate}s`);
  console.log(`  Total messages:          ${stats.totalMessages}`);
  console.log(`  Total updates:           ${stats.totalUpdates}`);
  console.log(
    `  Updates per second:      ${(stats.totalUpdates / duration).toFixed(2)}`
  );

  console.log(`\n${colors.bright}📈 Updates Received:${colors.reset}`);

  const sortedTypes = Object.entries(updates).sort(
    ([, a], [, b]) => b.length - a.length
  );

  const receivedTypes = [];
  const missingTypes = [];

  for (const [type, items] of sortedTypes) {
    const config = EXPECTED_UPDATES[type];
    const icon = getIconForType(type);
    const color = getColorForType(type);

    if (items.length > 0) {
      receivedTypes.push(type);
      const percentage = ((items.length / stats.totalUpdates) * 100).toFixed(1);
      console.log(
        `  ${color}✓ ${icon} ${type.padEnd(20)}${colors.reset} ${items.length
          .toString()
          .padStart(4)} (${percentage}%) - ${colors.dim}${
          config?.description || ""
        }${colors.reset}`
      );
    } else if (type !== "other") {
      missingTypes.push(type);
    }
  }

  // Show missing updates
  if (missingTypes.length > 0) {
    console.log(`\n${colors.bright}⚠️  Missing Updates:${colors.reset}`);
    for (const type of missingTypes) {
      const config = EXPECTED_UPDATES[type];
      const icon = getIconForType(type);
      console.log(
        `  ${colors.dim}✗ ${icon} ${type.padEnd(20)} - ${
          config?.description || ""
        }${colors.reset}`
      );
    }
    console.log(
      `\n${colors.dim}Note: Some updates may not occur if there's no activity or data changes.${colors.reset}`
    );
  }

  // Save samples to files
  console.log(`\n${colors.bright}💾 Saving Update Samples:${colors.reset}`);
  let savedCount = 0;
  let skippedCount = 0;

  for (const [type, items] of Object.entries(updates)) {
    if (items.length > 0) {
      // Save first occurrence as sample
      const sample = items[0];
      const filename = path.join(UPDATE_DATA_DIR, `${type}.json`);
      fs.writeFileSync(filename, JSON.stringify(sample, null, 2));

      // Also save all occurrences for analysis
      const allFilename = path.join(UPDATE_DATA_DIR, `${type}_all.json`);
      fs.writeFileSync(allFilename, JSON.stringify(items, null, 2));

      console.log(
        `  ${colors.green}✓${colors.reset} ${type.padEnd(20)} - ${items.length
          .toString()
          .padStart(4)} samples saved`
      );
      savedCount++;
    } else if (type !== "other") {
      console.log(
        `  ${colors.dim}✗ ${type.padEnd(20)} - no samples${colors.reset}`
      );
      skippedCount++;
    }
  }

  console.log(`\n${colors.dim}Location: test/data/updates/${colors.reset}`);
  console.log(
    `${colors.dim}Saved: ${savedCount} types | Skipped: ${skippedCount} types${colors.reset}`
  );
  console.log("\n" + "=".repeat(80));

  // Performance assessment
  console.log(`\n${colors.bright}📋 Test Results:${colors.reset}`);

  const totalExpectedTypes = Object.keys(EXPECTED_UPDATES).filter(
    (k) => k !== "other"
  ).length;
  const receivedCount = receivedTypes.length;
  const completeness = ((receivedCount / totalExpectedTypes) * 100).toFixed(1);

  console.log(`  Expected update types:   ${totalExpectedTypes}`);
  console.log(`  Received update types:   ${receivedCount}`);
  console.log(`  Completeness:            ${completeness}%`);

  if (stats.totalUpdates === 0) {
    console.log(
      `\n${colors.yellow}⚠️  No updates received during test period${colors.reset}`
    );
    console.log(
      `${colors.dim}   This is normal for tokens with low trading activity.${colors.reset}`
    );
    console.log(`${colors.dim}   Updates occur when:${colors.reset}`);
    console.log(
      `${colors.dim}   • New transactions happen (buys/sells)${colors.reset}`
    );
    console.log(`${colors.dim}   • Price changes${colors.reset}`);
    console.log(
      `${colors.dim}   • Stats update (every few minutes)${colors.reset}`
    );
    console.log(`${colors.dim}   • Holders change${colors.reset}`);
    console.log(
      `${colors.dim}\n   Try testing with a more active token or increase duration.${colors.reset}`
    );
  } else if (stats.totalUpdates < 5) {
    console.log(
      `\n${colors.yellow}⚠️  Low update frequency - token may have low activity${colors.reset}`
    );
  } else if (completeness >= 80) {
    console.log(
      `\n${colors.green}✅ Excellent! Most update types received (${completeness}%)${colors.reset}`
    );
  } else if (completeness >= 50) {
    console.log(
      `\n${colors.yellow}✓ Good - ${completeness}% of update types received${colors.reset}`
    );
  } else {
    console.log(
      `\n${colors.yellow}⚠️  Only ${completeness}% of update types received${colors.reset}`
    );
    console.log(
      `${colors.dim}   Consider testing with a more active token or longer duration.${colors.reset}`
    );
  }

  console.log("\n" + "=".repeat(80) + "\n");
}
