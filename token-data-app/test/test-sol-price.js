const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

// Configuration
const CONFIG = {
  WS_URL: 'ws://localhost:3000/ws',
  TEST_DURATION: 15000, // Run for 15 seconds
  SAVE_SAMPLES: 3, // Save first 3 price updates
};

// ANSI colors
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  red: '\x1b[31m',
  dim: '\x1b[2m',
};

// Stats
const stats = {
  totalMessages: 0,
  solPriceUpdates: 0,
  otherMessages: 0,
  startTime: null,
  firstPriceTime: null,
  lastPrice: null,
  priceHistory: [],
  savedSamples: 0,
};

// Data directory
const DATA_DIR = path.join(__dirname, 'data', 'sol-price');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

console.log('\n' + '='.repeat(80));
console.log(`${colors.bright}${colors.cyan}SOL Price WebSocket Test${colors.reset}`);
console.log('='.repeat(80));
console.log(`${colors.dim}WebSocket URL: ${CONFIG.WS_URL}${colors.reset}`);
console.log(`${colors.dim}Test Duration: ${CONFIG.TEST_DURATION / 1000}s${colors.reset}`);
console.log(`${colors.dim}Data Directory: ${DATA_DIR}${colors.reset}`);
console.log('='.repeat(80) + '\n');

// Create WebSocket connection
const ws = new WebSocket(CONFIG.WS_URL);

// Connection opened
ws.on('open', () => {
  stats.startTime = Date.now();
  console.log(`${colors.green}✅ Connected to WebSocket${colors.reset}\n`);

  console.log(`${colors.cyan}📊 Monitoring SOL price updates...${colors.reset}\n`);

  // Setup test timeout
  setTimeout(() => {
    console.log(`\n${colors.yellow}⏱️  Test duration complete (${CONFIG.TEST_DURATION / 1000}s)${colors.reset}`);
    printSummary();
    ws.close();
    process.exit(0);
  }, CONFIG.TEST_DURATION);
});

// Message received
ws.on('message', (data) => {
  stats.totalMessages++;

  try {
    const message = JSON.parse(data.toString());
    const messageType = message.type;

    // Handle different message types
    switch (messageType) {
      case 'connection':
        console.log(`${colors.green}✅ Connection confirmed${colors.reset}`);
        console.log(`${colors.dim}   Waiting for SOL price updates...${colors.reset}\n`);
        break;

      case 'sol-price':
        stats.solPriceUpdates++;

        // Track first price update
        if (!stats.firstPriceTime) {
          stats.firstPriceTime = Date.now();
          console.log(`${colors.green}🎉 First SOL price update received!${colors.reset}\n`);
        }

        // Extract price data
        const priceData = message.data;
        stats.lastPrice = priceData;

        // Calculate SOL price in USDC
        if (priceData.outAmount && priceData.amount) {
          const solPrice = (parseInt(priceData.outAmount) / 1_000_000).toFixed(2); // USDC has 6 decimals
          const timestamp = new Date(message.timestamp).toLocaleTimeString();

          stats.priceHistory.push({
            price: solPrice,
            timestamp: message.timestamp,
          });

          // Log every update for first 5, then every 5th update
          if (stats.solPriceUpdates <= 5 || stats.solPriceUpdates % 5 === 0) {
            console.log(
              `${colors.cyan}💰 SOL Price Update #${stats.solPriceUpdates}:${colors.reset} ` +
              `${colors.bright}$${solPrice} USDC${colors.reset} ` +
              `${colors.dim}(${timestamp})${colors.reset}`
            );

            // Show some quote details
            if (priceData.priceImpactPct) {
              console.log(`${colors.dim}   Price Impact: ${priceData.priceImpactPct}%${colors.reset}`);
            }
            if (priceData.routePlan && priceData.routePlan.length > 0) {
              const route = priceData.routePlan.map(r => r.swapInfo?.label || 'Unknown').join(' → ');
              console.log(`${colors.dim}   Route: ${route}${colors.reset}`);
            }
            console.log();
          }
        }

        // Save first few samples
        if (stats.savedSamples < CONFIG.SAVE_SAMPLES) {
          const filename = path.join(DATA_DIR, `sol-price-sample-${stats.savedSamples + 1}.json`);
          fs.writeFileSync(filename, JSON.stringify(message, null, 2));
          stats.savedSamples++;

          if (stats.savedSamples === 1) {
            console.log(`${colors.dim}💾 Saving price samples to ${DATA_DIR}${colors.reset}\n`);
          }
        }
        break;

      default:
        stats.otherMessages++;

        // Log other message types (less verbose)
        if (stats.otherMessages === 1) {
          console.log(`${colors.dim}📨 Other message: ${messageType}${colors.reset}`);
        }
    }
  } catch (error) {
    console.error(`${colors.red}❌ Error parsing message:${colors.reset}`, error.message);
  }
});

// Error handler
ws.on('error', (error) => {
  console.error(`\n${colors.red}❌ WebSocket error:${colors.reset}`, error.message);
});

// Connection closed
ws.on('close', () => {
  console.log(`\n${colors.yellow}🔌 Connection closed${colors.reset}`);
  if (stats.totalMessages > 0) {
    printSummary();
  }
  process.exit(0);
});

// Print summary
function printSummary() {
  const duration = Date.now() - stats.startTime;
  const timeToFirstPrice = stats.firstPriceTime ? stats.firstPriceTime - stats.startTime : 0;

  console.log('\n' + '='.repeat(80));
  console.log(`${colors.bright}${colors.cyan}Test Summary${colors.reset}`);
  console.log('='.repeat(80));

  console.log(`\n${colors.bright}📊 Statistics:${colors.reset}`);
  console.log(`  Total messages received: ${colors.cyan}${stats.totalMessages}${colors.reset}`);
  console.log(`  SOL price updates: ${colors.green}${stats.solPriceUpdates}${colors.reset}`);
  console.log(`  Other messages: ${colors.dim}${stats.otherMessages}${colors.reset}`);
  console.log(`  Test duration: ${colors.cyan}${(duration / 1000).toFixed(2)}s${colors.reset}`);
  console.log(`  Time to first price: ${colors.green}${timeToFirstPrice}ms${colors.reset}`);

  if (stats.solPriceUpdates > 0) {
    const avgInterval = duration / stats.solPriceUpdates;
    console.log(`  Average update interval: ${colors.cyan}${avgInterval.toFixed(0)}ms${colors.reset}`);
    console.log(`  Expected: ${colors.dim}~1000ms (1 second)${colors.reset}`);
  }

  console.log(`\n${colors.bright}💰 Price Data:${colors.reset}`);
  if (stats.lastPrice && stats.lastPrice.outAmount) {
    const latestPrice = (parseInt(stats.lastPrice.outAmount) / 1_000_000).toFixed(2);
    console.log(`  Latest SOL price: ${colors.bright}$${latestPrice} USDC${colors.reset}`);
  }

  if (stats.priceHistory.length > 1) {
    const firstPrice = parseFloat(stats.priceHistory[0].price);
    const lastPrice = parseFloat(stats.priceHistory[stats.priceHistory.length - 1].price);
    const change = lastPrice - firstPrice;
    const changePercent = ((change / firstPrice) * 100).toFixed(2);
    const changeColor = change >= 0 ? colors.green : colors.red;
    const changeSign = change >= 0 ? '+' : '';

    console.log(`  Price change: ${changeColor}${changeSign}$${change.toFixed(2)} (${changeSign}${changePercent}%)${colors.reset}`);
  }

  console.log(`\n${colors.bright}💾 Saved Samples:${colors.reset}`);
  console.log(`  Location: ${colors.dim}${DATA_DIR}${colors.reset}`);
  console.log(`  Files saved: ${colors.cyan}${stats.savedSamples}${colors.reset}`);
  if (stats.savedSamples > 0) {
    for (let i = 1; i <= stats.savedSamples; i++) {
      console.log(`    - sol-price-sample-${i}.json`);
    }
  }

  console.log('\n' + '='.repeat(80));

  // Validation
  console.log(`\n${colors.bright}✅ Validation:${colors.reset}`);

  if (stats.solPriceUpdates === 0) {
    console.log(`  ${colors.red}❌ No SOL price updates received!${colors.reset}`);
    console.log(`  ${colors.yellow}⚠️  Check if RPCFAST_X_TOKEN is configured${colors.reset}`);
  } else if (stats.solPriceUpdates < (CONFIG.TEST_DURATION / 1000) * 0.8) {
    console.log(`  ${colors.yellow}⚠️  Fewer updates than expected (${stats.solPriceUpdates} vs ~${CONFIG.TEST_DURATION / 1000})${colors.reset}`);
  } else {
    console.log(`  ${colors.green}✅ Update frequency looks good (~1 update per second)${colors.reset}`);
  }

  if (timeToFirstPrice > 2000) {
    console.log(`  ${colors.yellow}⚠️  First price took longer than expected (${timeToFirstPrice}ms)${colors.reset}`);
  } else if (timeToFirstPrice > 0) {
    console.log(`  ${colors.green}✅ First price received quickly (${timeToFirstPrice}ms)${colors.reset}`);
  }

  console.log();
}

// Handle Ctrl+C
process.on('SIGINT', () => {
  console.log(`\n\n${colors.yellow}⚠️  Test interrupted by user${colors.reset}`);
  if (stats.totalMessages > 0) {
    printSummary();
  }
  ws.close();
  process.exit(0);
});

