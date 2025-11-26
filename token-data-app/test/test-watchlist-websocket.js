/**
 * Watchlist WebSocket Test
 *
 * Tests the complete watchlist flow via WebSocket:
 * 1. Connect to WebSocket server with userId
 * 2. Request user's watchlist (getWatchlist)
 * 3. Receive initial watchlist data with all tokens
 * 4. Automatically subscribe to real-time price updates
 * 5. Monitor watchlistPriceUpdate events for all watchlist tokens
 *
 * Usage:
 *   node test/test-watchlist-websocket.js
 */

const WebSocket = require("ws");
const fs = require("fs");
const path = require("path");

// Configuration
const CONFIG = {
  WS_URL: process.env.WS_URL || "ws://localhost:4324/ws",
  USER_ID: process.env.USER_ID || "00000000-0000-0000-0000-000000000000",
  TEST_DURATION: 60000, // Run for 60 seconds
};

// Data directory for saving samples
const DATA_DIR = path.join(__dirname, "data", "watchlist");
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

// Statistics tracking
const stats = {
  connected: false,
  watchlistReceived: false,
  watchlistTokenCount: 0,
  updatesReceived: 0,
  primarySourceUpdates: 0,
  statsSourceUpdates: 0,
  updatesPerToken: new Map(), // tokenAddress -> { primary: count, stats: count }
  startTime: null,
  connectionTime: null,
  firstUpdateTime: null,
};

// Store watchlist tokens
let watchlistTokens = [];

// Store last update for each token
const lastUpdates = new Map(); // tokenAddress -> { timestamp, data }

console.log("\n" + "=".repeat(80));
console.log(
  `${colors.bright}${colors.cyan}Watchlist WebSocket Test${colors.reset}`
);
console.log("=".repeat(80));
console.log(`${colors.dim}WebSocket URL: ${CONFIG.WS_URL}${colors.reset}`);
console.log(`${colors.dim}User ID: ${CONFIG.USER_ID}${colors.reset}`);
console.log(
  `${colors.dim}Test Duration: ${CONFIG.TEST_DURATION / 1000}s${colors.reset}`
);
console.log("=".repeat(80) + "\n");

// Create WebSocket connection
console.log(`${colors.yellow}📡 Connecting to WebSocket...${colors.reset}`);
stats.startTime = Date.now();

const ws = new WebSocket(CONFIG.WS_URL);

// Connection opened
ws.on("open", () => {
  stats.connected = true;
  stats.connectionTime = Date.now();
  const connectDuration = stats.connectionTime - stats.startTime;

  console.log(
    `${colors.green}✅ Connected to WebSocket server (${connectDuration}ms)${colors.reset}\n`
  );

  // Step 1: Request watchlist
  console.log(
    `${colors.bright}${colors.cyan}Step 1: Requesting Watchlist${colors.reset}`
  );
  console.log(
    `${colors.yellow}📤 Sending getWatchlist request for user: ${CONFIG.USER_ID}${colors.reset}`
  );

  ws.send(
    JSON.stringify({
      type: "getWatchlist",
      userId: CONFIG.USER_ID,
    })
  );
});

// Message received
ws.on("message", (data) => {
  try {
    const message = JSON.parse(data.toString());
    const messageType = message.type;

    switch (messageType) {
      case "connection":
        console.log(`${colors.cyan}🔗 Connection confirmed${colors.reset}`);
        console.log(
          `${colors.dim}   Client ID: ${message.clientId}${colors.reset}`
        );
        console.log(
          `${colors.dim}   Service: ${message.service}${colors.reset}\n`
        );
        break;

      case "watchlist":
        // console all object to tty
        console.log(JSON.stringify(message, null, 2));
        handleWatchlistResponse(message);
        break;

      case "watchlistUpdate":
        console.log(message);
        handleWatchlistUpdate(message);
        break;

      case "error":
        console.log(`${colors.red}❌ Error: ${message.message}${colors.reset}`);
        break;

      case "pong":
        // Ignore pong messages
        break;

      default:
        console.log(
          `${colors.dim}📨 Unknown message type: ${messageType}${colors.reset}`
        );
    }
  } catch (error) {
    console.error(
      `${colors.red}❌ Error parsing message:${colors.reset}`,
      error.message
    );
  }
});

// Handle watchlist response
function handleWatchlistResponse(message) {
  stats.watchlistReceived = true;
  watchlistTokens = message.data || [];
  stats.watchlistTokenCount = watchlistTokens.length;

  console.log(`${colors.green}✅ Watchlist received!${colors.reset}`);
  console.log(
    `${colors.bright}   Tokens in watchlist: ${stats.watchlistTokenCount}${colors.reset}\n`
  );

  if (watchlistTokens.length === 0) {
    console.log(`${colors.yellow}⚠️  Watchlist is empty!${colors.reset}`);
    console.log(
      `${colors.dim}   Add tokens to your watchlist first using NATS or the API${colors.reset}\n`
    );

    // Exit after a short delay
    setTimeout(() => {
      printSummary();
      ws.close();
      process.exit(0);
    }, 2000);
    return;
  }

  // Display watchlist tokens
  console.log(
    `${colors.bright}${colors.cyan}Step 2: Watchlist Tokens${colors.reset}`
  );
  watchlistTokens.forEach((token, index) => {
    console.log(
      `${colors.dim}   ${index + 1}. ${token.token?.name || "Unknown"} (${
        token.token?.symbol || "N/A"
      })${colors.reset}`
    );
    console.log(
      `${colors.dim}      Address: ${token.token?.mint || "Unknown"}${
        colors.reset
      }`
    );
    console.log(
      `${colors.dim}      Price: ${formatPrice(token.price)}${colors.reset}`
    );
    console.log(
      `${colors.dim}      Market Cap: ${formatValue(token.marketCap)}${
        colors.reset
      }`
    );

    // Initialize counter for this token
    if (token.token?.mint) {
      stats.updatesPerToken.set(token.token.mint, { primary: 0, stats: 0 });
      lastUpdates.set(token.token.mint, {
        timestamp: Date.now(),
        data: token,
      });
    }
  });

  console.log(
    `\n${colors.bright}${colors.cyan}Step 3: Monitoring Real-Time Updates${colors.reset}`
  );
  console.log(
    `${colors.dim}Waiting for watchlistUpdate events (from primary and stats sources)...${colors.reset}`
  );
  console.log(
    `${colors.dim}(Updates are broadcasted when token data changes)${colors.reset}\n`
  );

  // Save watchlist data sample
  const filename = path.join(DATA_DIR, "watchlist_initial.json");
  fs.writeFileSync(filename, JSON.stringify(message, null, 2));
  console.log(
    `${colors.dim}💾 Saved initial watchlist to: ${filename}${colors.reset}\n`
  );

  // Schedule test end
  setTimeout(() => {
    console.log(
      `\n${colors.yellow}⏰ Test duration reached (${
        CONFIG.TEST_DURATION / 1000
      }s)${colors.reset}\n`
    );
    printSummary();
    ws.close();
    process.exit(0);
  }, CONFIG.TEST_DURATION);

  // Send ping every 30 seconds to keep connection alive
  const pingInterval = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "ping" }));
    } else {
      clearInterval(pingInterval);
    }
  }, 30000);
}

// Helper functions for formatting
function formatPrice(value) {
  if (!value || value === 0) return "$0";
  const num = parseFloat(value);
  if (isNaN(num)) return "$0";

  // Large numbers
  if (num >= 1e12) return `$${(num / 1e12).toFixed(2)}T`;
  if (num >= 1e9) return `$${(num / 1e9).toFixed(2)}B`;
  if (num >= 1e6) return `$${(num / 1e6).toFixed(2)}M`;
  if (num >= 1e3) return `$${(num / 1e3).toFixed(2)}K`;
  if (num >= 1) return `$${num.toFixed(2)}`;

  // Small numbers with subscript notation
  const str = num.toString();
  if (!str.includes(".")) return `$${str}`;

  const [intPart, decPart] = str.split(".");
  let zeros = 0;
  while (decPart[zeros] === "0") zeros++;

  if (zeros === 0) {
    const trimmedDec = decPart.slice(0, 3).replace(/0+$/, "");
    return trimmedDec ? `$${intPart}.${trimmedDec}` : `$${intPart}`;
  }

  const significantDigits = decPart.slice(zeros, zeros + 3).replace(/0+$/, "");
  if (!significantDigits) return "$0";

  const subscriptMap = {
    0: "₀",
    1: "₁",
    2: "₂",
    3: "₃",
    4: "₄",
    5: "₅",
    6: "₆",
    7: "₇",
    8: "₈",
    9: "₉",
  };
  const subscriptZeros = zeros
    .toString()
    .split("")
    .map((d) => subscriptMap[d])
    .join("");
  return `$${intPart}.0${subscriptZeros}${significantDigits}`;
}

function formatPercent(value) {
  if (value === null || value === undefined || isNaN(value)) return "N/A";
  const num = parseFloat(value);
  if (isNaN(num)) return "N/A";
  return `${num >= 0 ? "+" : ""}${num.toFixed(2)}%`;
}

// Handle unified watchlist update (from both primary and stats sources)
function handleWatchlistUpdate(message) {
  stats.updatesReceived++;
  const { tokenAddress, data, source, timestamp } = message;

  // Track source-specific updates
  if (source === "primary") {
    stats.primarySourceUpdates++;
  } else if (source === "stats") {
    stats.statsSourceUpdates++;
  }

  if (!stats.firstUpdateTime) {
    stats.firstUpdateTime = Date.now();
    const timeToFirstUpdate = stats.firstUpdateTime - stats.connectionTime;
    console.log(
      `${colors.green}🎉 First update received! (${timeToFirstUpdate}ms after connection)${colors.reset}\n`
    );
  }

  // Update counter
  const currentCount = stats.updatesPerToken.get(tokenAddress) || {
    primary: 0,
    stats: 0,
  };
  if (source === "primary") {
    currentCount.primary++;
  } else if (source === "stats") {
    currentCount.stats++;
  }
  stats.updatesPerToken.set(tokenAddress, currentCount);

  // Get last update for comparison
  const lastUpdate = lastUpdates.get(tokenAddress);
  const timeSinceLastUpdate = lastUpdate
    ? Date.now() - lastUpdate.timestamp
    : 0;

  // Update last update
  lastUpdates.set(tokenAddress, {
    timestamp: Date.now(),
    data: data,
  });

  // Find token info from watchlist
  const tokenInfo = watchlistTokens.find((t) => t.token?.mint === tokenAddress);
  const tokenName = tokenInfo?.token?.name || data.token?.name || "Unknown";
  const tokenSymbol = tokenInfo?.token?.symbol || data.token?.symbol || "N/A";

  // Display update with source indicator
  const sourceIcon = source === "primary" ? "💰" : "📊";
  const sourceColor = source === "primary" ? colors.magenta : colors.cyan;

  console.log(
    `${colors.bright}${sourceColor}${sourceIcon} Watchlist Update #${stats.updatesReceived} (source: ${source})${colors.reset}`
  );
  console.log(
    `${colors.dim}   Token: ${tokenName} (${tokenSymbol})${colors.reset}`
  );
  console.log(
    `${colors.dim}   Address: ${tokenAddress.slice(
      0,
      8
    )}...${tokenAddress.slice(-8)}${colors.reset}`
  );

  // Show data
  console.log(
    `${colors.dim}   Price: ${formatPrice(data.price)} | MC: ${formatPrice(
      data.marketCap
    )} (${formatPercent(data.marketCapChange)})${colors.reset}`
  );
  console.log(
    `${colors.dim}   Liquidity: ${formatPrice(
      data.liquidity
    )} | Volume: ${formatPrice(data.volume)}${colors.reset}`
  );

  // Show percentage changes
  if (data.priceChange?.percentages) {
    console.log(
      `${colors.dim}   Price Changes: 5m:${formatPercent(
        data.priceChange.percentages["5m"]
      )} 1h:${formatPercent(
        data.priceChange.percentages["1h"]
      )} 24h:${formatPercent(data.priceChange.percentages["24h"])}${
        colors.reset
      }`
    );
  }

  if (timeSinceLastUpdate > 0) {
    console.log(
      `${colors.dim}   Time since last update: ${timeSinceLastUpdate}ms${colors.reset}`
    );
  }

  console.log(
    `${colors.dim}   Timestamp: ${new Date(timestamp).toLocaleTimeString()}${
      colors.reset
    }\n`
  );

  // Save first update sample for each source
  if (source === "primary" && stats.primarySourceUpdates === 1) {
    const filename = path.join(DATA_DIR, "update_primary_sample.json");
    fs.writeFileSync(filename, JSON.stringify(message, null, 2));
    console.log(
      `${colors.dim}💾 Saved first primary source update to: ${filename}${colors.reset}\n`
    );
  } else if (source === "stats" && stats.statsSourceUpdates === 1) {
    const filename = path.join(DATA_DIR, "update_stats_sample.json");
    fs.writeFileSync(filename, JSON.stringify(message, null, 2));
    console.log(
      `${colors.dim}💾 Saved first stats source update to: ${filename}${colors.reset}\n`
    );
  }
}

// Error handler
ws.on("error", (error) => {
  console.error(
    `${colors.red}❌ WebSocket Error:${colors.reset}`,
    error.message
  );
});

// Connection closed
ws.on("close", (code, reason) => {
  console.log(`\n${colors.yellow}🔌 Connection closed${colors.reset}`);
  console.log(`${colors.dim}   Code: ${code}${colors.reset}`);
  console.log(
    `${colors.dim}   Reason: ${reason || "No reason provided"}${colors.reset}\n`
  );
});

// Handle Ctrl+C
process.on("SIGINT", () => {
  console.log(
    `\n\n${colors.yellow}⚠️  Test interrupted by user${colors.reset}\n`
  );
  printSummary();
  ws.close();
  process.exit(0);
});

// Print summary
function printSummary() {
  const duration = stats.startTime
    ? ((Date.now() - stats.startTime) / 1000).toFixed(1)
    : 0;
  const avgUpdatesPerSecond =
    stats.updatesReceived > 0 && duration > 0
      ? (stats.updatesReceived / duration).toFixed(2)
      : 0;

  console.log("=".repeat(80));
  console.log(`${colors.bright}${colors.cyan}📊 Test Summary${colors.reset}`);
  console.log("=".repeat(80));

  // Connection stats
  console.log(`\n${colors.bright}🔗 Connection:${colors.reset}`);
  console.log(
    `  Status:              ${
      stats.connected ? colors.green + "✓ Connected" : colors.red + "✗ Failed"
    }${colors.reset}`
  );
  console.log(`  Duration:            ${duration}s`);

  // Watchlist stats
  console.log(`\n${colors.bright}📋 Watchlist:${colors.reset}`);
  console.log(
    `  Received:            ${
      stats.watchlistReceived ? colors.green + "✓ Yes" : colors.red + "✗ No"
    }${colors.reset}`
  );
  console.log(`  Token Count:         ${stats.watchlistTokenCount}`);

  // Update stats
  console.log(`\n${colors.bright}💰 Updates Received:${colors.reset}`);
  console.log(`  Primary Source Updates: ${stats.primarySourceUpdates}`);
  console.log(`  Stats Source Updates:   ${stats.statsSourceUpdates}`);
  console.log(`  Total Updates:          ${stats.updatesReceived}`);
  console.log(`  Avg Updates/sec:        ${avgUpdatesPerSecond}`);

  if (stats.firstUpdateTime) {
    const timeToFirst = (
      (stats.firstUpdateTime - stats.connectionTime) /
      1000
    ).toFixed(2);
    console.log(`  Time to first update:   ${timeToFirst}s`);
  }

  // Per-token breakdown
  if (stats.updatesPerToken.size > 0) {
    console.log(`\n${colors.bright}📈 Updates Per Token:${colors.reset}`);
    const sortedTokens = Array.from(stats.updatesPerToken.entries()).sort(
      (a, b) => b[1].primary + b[1].stats - (a[1].primary + a[1].stats)
    );

    sortedTokens.forEach(([tokenAddress, counts]) => {
      const tokenInfo = watchlistTokens.find(
        (t) => t.token?.mint === tokenAddress
      );
      const name = tokenInfo?.token?.symbol || tokenAddress.slice(0, 8);
      const total = counts.primary + counts.stats;
      console.log(
        `  ${name.padEnd(15)} ${total} total (${counts.primary} primary, ${
          counts.stats
        } stats)`
      );
    });
  }

  // Test results
  console.log(`\n${colors.bright}✅ Test Results:${colors.reset}`);
  const allPassed = stats.connected && stats.watchlistReceived;

  if (allPassed) {
    console.log(
      `  ${colors.green}✓ WebSocket connection successful${colors.reset}`
    );
    console.log(
      `  ${colors.green}✓ Watchlist retrieved successfully${colors.reset}`
    );

    if (stats.updatesReceived > 0) {
      console.log(
        `  ${colors.green}✓ Updates received (${stats.primarySourceUpdates} primary, ${stats.statsSourceUpdates} stats)${colors.reset}`
      );
    } else if (stats.watchlistTokenCount > 0) {
      console.log(
        `  ${colors.yellow}⚠ No updates received (tokens may be inactive)${colors.reset}`
      );
    }
  } else {
    if (!stats.connected) {
      console.log(
        `  ${colors.red}✗ Failed to connect to WebSocket${colors.reset}`
      );
    }
    if (!stats.watchlistReceived) {
      console.log(
        `  ${colors.red}✗ Failed to retrieve watchlist${colors.reset}`
      );
    }
  }

  // Next steps
  console.log(`\n${colors.bright}💡 Next Steps:${colors.reset}`);

  if (!stats.connected) {
    console.log(
      `  ${colors.dim}1. Make sure token-data-app is running on port 3000${colors.reset}`
    );
    console.log(
      `  ${colors.dim}2. Check WebSocket endpoint: ${CONFIG.WS_URL}${colors.reset}`
    );
  } else if (stats.watchlistTokenCount === 0) {
    console.log(
      `  ${colors.dim}1. Add tokens to your watchlist using NATS:${colors.reset}`
    );
    console.log(`  ${colors.dim}   node test/test-watchlist.js${colors.reset}`);
    console.log(
      `  ${colors.dim}2. Or use the API endpoint to update watchlist${colors.reset}`
    );
  } else if (stats.updatesReceived === 0) {
    console.log(
      `  ${colors.dim}1. Wait longer - updates depend on Solana Tracker activity${colors.reset}`
    );
    console.log(
      `  ${colors.dim}2. Check token-data-app logs for update events${colors.reset}`
    );
    console.log(
      `  ${colors.dim}3. Ensure tokens in watchlist have active trading${colors.reset}`
    );
  } else {
    console.log(
      `  ${colors.dim}✓ Everything working! Integrate with your frontend${colors.reset}`
    );
  }

  console.log("\n" + "=".repeat(80));

  if (allPassed && stats.updatesReceived > 0) {
    console.log(
      `${colors.green}✅ Test PASSED - Watchlist WebSocket working correctly!${colors.reset}`
    );
  } else if (allPassed) {
    console.log(
      `${colors.yellow}⚠️  Test PARTIAL - Watchlist received but no updates yet${colors.reset}`
    );
  } else {
    console.log(
      `${colors.red}❌ Test FAILED - Check errors above${colors.reset}`
    );
  }

  console.log("=".repeat(80) + "\n");
}

// Helper functions
function formatValue(value) {
  // Handle new structure with displayValue, value, change
  if (typeof value === "object" && value !== null) {
    if (value.value !== undefined) {
      value = value.value;
    } else if (value.displayValue !== undefined) {
      value = value.displayValue;
    }
  }

  if (!value || value === 0) return "$0";
  if (value >= 1000000000) return `$${(value / 1000000000).toFixed(2)}B`;
  if (value >= 1000000) return `$${(value / 1000000).toFixed(2)}M`;
  if (value >= 1000) return `$${(value / 1000).toFixed(2)}K`;
  return `$${value.toFixed(2)}`;
}

function formatPrice(price) {
  if (!price) return "N/A";

  // Handle new structure with displayValue, value, change
  if (typeof price === "object" && price.value !== undefined) {
    const val = price.value;
    if (val === 0 || val === null || val === undefined) return "$0";
    return `$${val.toFixed(8)}`;
  }

  // Handle old structure with usd
  if (typeof price === "object" && price.usd) {
    return `$${price.usd.toFixed(8)}`;
  }

  // Handle simple number
  if (typeof price === "number") {
    if (price === 0) return "$0";
    return `$${price.toFixed(8)}`;
  }

  return "N/A";
}
