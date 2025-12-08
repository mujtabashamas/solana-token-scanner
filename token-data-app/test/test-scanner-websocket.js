/**
 * Token Scanner WebSocket Integration Test
 * 
 * Tests the integration between WebSocket subscriptions and token scanning.
 * When clients subscribe to a token, scanning should start automatically.
 * All clients watching a token should receive scan status updates.
 * 
 * Usage:
 *   node test/test-scanner-websocket.js
 *   or
 *   npm run test:scanner:ws
 */

const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

// Configuration
const CONFIG = {
  WS_URL: 'ws://localhost:3000/ws',
  USER_ID: 'test_scanner_user',
  TOKEN_ADDRESS: '11111111111111111111111111111111', // Test token
};

// Data directories for saving output files
const DATA_DIR = path.join(__dirname, 'data');
const SCANNER_DATA_DIR = path.join(DATA_DIR, 'scanner');

// Ensure data directories exist
[DATA_DIR, SCANNER_DATA_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// ANSI color codes for console output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
};

// Helper functions
function log(message, color = 'white') {
  const timestamp = new Date().toLocaleTimeString();
  console.log(`${colors.dim}[${timestamp}]${colors.reset} ${colors[color]}${message}${colors.reset}`);
}

function logSection(title) {
  console.log('\n' + '='.repeat(80));
  console.log(`${colors.bright}${colors.cyan}${title}${colors.reset}`);
  console.log('='.repeat(80));
}

function logJSON(obj, color = 'white') {
  console.log(`${colors[color]}${JSON.stringify(obj, null, 2)}${colors.reset}`);
}

// Track which event types have been saved
const savedEvents = new Set();

// Statistics tracking
const stats = {
  connected: false,
  subscribed: false,
  messageCount: 0,
  eventCounts: {
    // Scanner events (primary focus of this test)
    'init-token': 0,
    scanStatus: 0,
    scanProgress: 0,
    scanUpdate: 0,
    scanRequestResponse: 0,
    // Initial data events
    initialTokenInfo: 0,
    initialTransactionsData: 0,
    initialStatsData: 0,
    initialTopTradersData: 0,
    initialHoldersData: 0,
    initialHoldersChartData: 0,
    // Real-time update events
    transactionUpdate: 0,
    priceUpdate: 0,
    primaryUpdate: 0,
    snipers: 0,
    insiders: 0,
    devHolding: 0,
    top10Update: 0,
    statsUpdate: 0,
    chartUpdate: 0,
    topTradersData: 0,
    holdersData: 0,
    // Utility events
    keepalive_ack: 0,
    pong: 0,
    error: 0,
  },
  scanStats: {
    started: false,
    completed: false,
    failed: false,
    statuses: [],
  },
  startTime: Date.now(),
};

// Create WebSocket connection
log('🚀 Starting Token Scanner WebSocket Test Client...', 'cyan');
log(`📡 Connecting to: ${CONFIG.WS_URL}`, 'cyan');
log(`👤 User ID: ${CONFIG.USER_ID}`, 'cyan');
log(`🪙 Token: ${CONFIG.TOKEN_ADDRESS}`, 'cyan');

const ws = new WebSocket(CONFIG.WS_URL);

// Connection opened
ws.on('open', () => {
  stats.connected = true;
  logSection('✅ CONNECTION ESTABLISHED');
  log('WebSocket connection opened successfully', 'green');

  // Subscribe to token
  log(`📤 Sending SUBSCRIBE message for token: ${CONFIG.TOKEN_ADDRESS}`, 'yellow');
  ws.send(JSON.stringify({
    type: 'subscribe',
    tokenAddress: CONFIG.TOKEN_ADDRESS,
    userId: CONFIG.USER_ID,
  }));
});

// Message received
ws.on('message', (data) => {
  stats.messageCount++;

  try {
    const message = JSON.parse(data.toString());
    const messageType = message.type;

    // Update stats
    if (stats.eventCounts[messageType] !== undefined) {
      stats.eventCounts[messageType]++;
    }

    // Save one example of each event type
    if (!savedEvents.has(messageType) && messageType !== 'pong' && messageType !== 'keepalive_ack') {
      const filename = path.join(SCANNER_DATA_DIR, `${messageType}.json`);
      fs.writeFileSync(filename, JSON.stringify(message, null, 2));
      savedEvents.add(messageType);
      log(`💾 Saved to scanner/: ${messageType}`, 'dim');
    }

    // Handle different message types
    switch (messageType) {
      case 'connection':
        logSection('🔗 CONNECTION MESSAGE');
        logJSON(message, 'cyan');
        break;

      case 'subscribed':
        stats.subscribed = true;
        logSection('✅ SUBSCRIBED TO TOKEN');
        logJSON(message, 'green');
        log('🎧 Listening for token updates and scan status...', 'cyan');
        log('   - init-token (includes scanData)', 'dim');
        log('   - Scan status updates', 'dim');
        log('   - Scan progress updates', 'dim');
        log('   - Scan module updates', 'dim');
        log('   - Transaction updates', 'dim');
        log('   - Price updates', 'dim');
        log('   - Primary pool updates', 'dim');
        log('   - Other token data updates', 'dim');

        // Start sending keepalive every 60 seconds
        startKeepalive();
        break;

      // ==================== SCANNER EVENTS ====================
      case 'init-token':
        stats.eventCounts['init-token']++;
        logSection('🎯 INIT-TOKEN (Primary scanner data delivery)');
        log(`Token: ${message.tokenAddress?.slice(0, 8)}...`, 'cyan');
        
        if (message.data?.scanData) {
          log(`✅ Scan data included!`, 'green');
          const scanFields = Object.keys(message.data.scanData).filter(k => message.data.scanData[k] !== null);
          log(`   Non-null fields: ${scanFields.join(', ')}`, 'dim');
        } else {
          log('⏳ No scan data yet (scan may be pending)', 'yellow');
        }
        
        if (message.data?.scanStatus) {
          log(`Scan status: ${message.data.scanStatus.status}`, 
            message.data.scanStatus.status === 'completed' ? 'green' : 'yellow');
          log(`   Source: ${message.data.scanStatus.source || 'N/A'}`, 'dim');
          log(`   Scan count: ${message.data.scanStatus.scanCount || 0}`, 'dim');
        }
        
        logJSON(message, 'cyan');
        break;

      case 'scanStatus':
        stats.eventCounts.scanStatus++;
        stats.scanStats.statuses.push(message.status);

        logSection('📊 SCAN STATUS UPDATE');
        log(`Status: ${message.status}`,
          message.status === 'completed' ? 'green' :
            message.status === 'scanning' ? 'yellow' :
              message.status === 'failed' ? 'red' : 'white');
        log(`Token: ${message.tokenAddress?.slice(0, 8)}...`, 'white');
        log(`Message: ${message.message}`, 'white');

        if (message.status === 'scanning') {
          stats.scanStats.started = true;
          log('🔄 Scan started for token', 'yellow');
        } else if (message.status === 'completed' || message.status === 'success') {
          stats.scanStats.completed = true;
          log('✅ Scan completed for token', 'green');
          if (message.scanData) {
            log(`   Scan data available: ${Object.keys(message.scanData).length} fields`, 'dim');
          }
          if (message.scanResults) {
            log(`   Scan results: ${Object.keys(message.scanResults).length} fields`, 'dim');
          }
        } else if (message.status === 'error' || message.status === 'failed') {
          stats.scanStats.failed = true;
          log(`❌ Scan failed: ${message.error || message.message}`, 'red');
        }

        logJSON(message, 'cyan');
        break;

      case 'scanProgress':
        stats.eventCounts.scanProgress++;
        logSection('⏳ SCAN PROGRESS');
        log(`Module: ${message.module || 'Unknown'}`, 'yellow');
        log(`Progress: ${message.progress || 0}%`, 'white');
        log(`Status: ${message.status || 'running'}`, 'white');
        logJSON(message, 'yellow');
        break;

      case 'scanUpdate':
        stats.eventCounts.scanUpdate++;
        logSection('🔄 SCAN UPDATE');
        log(`Module: ${message.module || 'Unknown'}`, 'cyan');
        log(`Data available: ${message.data ? 'Yes' : 'No'}`, 'white');
        logJSON(message, 'cyan');
        break;

      case 'scanRequestResponse':
        stats.eventCounts.scanRequestResponse++;
        logSection('📥 SCAN REQUEST RESPONSE');
        log(`Status: ${message.status || 'unknown'}`, 
          message.status === 'accepted' ? 'green' : 'yellow');
        log(`Message: ${message.message || ''}`, 'white');
        logJSON(message, 'cyan');
        break;

      case 'transactionUpdate':
        logSection('💸 TRANSACTION UPDATE');
        log(`Type: ${message.data?.type || 'Unknown'}`, 'magenta');
        log(`Amount: ${message.data?.amount || 0}`, 'white');
        log(`Price: ${message.data?.price || 0}`, 'white');
        log(`Maker: ${message.data?.maker?.slice(0, 8)}...`, 'white');
        logJSON(message, 'magenta');
        break;

      case 'priceUpdate':
        logSection('💰 PRICE UPDATE');
        log(`Price: $${message.data?.price || 0}`, 'yellow');
        log(`24h Change: ${message.data?.priceChange24h || 0}%`, 'white');
        log(`1h Change: ${message.data?.priceChange1h || 0}%`, 'white');
        logJSON(message, 'yellow');
        break;

      case 'primaryUpdate':
        logSection('🏊 PRIMARY POOL UPDATE');
        log(`Market Cap: $${message.data?.marketCap || 0}`, 'blue');
        log(`Liquidity: $${message.data?.liquidity || 0}`, 'white');
        logJSON(message, 'blue');
        break;

      case 'snipers':
        logSection('🎯 SNIPERS DATA');
        log(`Sniper Count: ${message.data?.snipers?.length || message.data?.length || 0}`, 'red');
        logJSON(message, 'red');
        break;

      case 'insiders':
        logSection('🕵️ INSIDERS DATA');
        log(`Insider Count: ${message.data?.insiders?.length || message.data?.length || 0}`, 'red');
        logJSON(message, 'red');
        break;

      case 'devHolding':
        logSection('👨‍💻 DEV HOLDINGS');
        log(`Dev Holding: ${message.data?.holding || 0}`, 'cyan');
        log(`Percentage: ${message.data?.percentage || 0}%`, 'white');
        logJSON(message, 'cyan');
        break;

      case 'top10Update':
        logSection('🏆 TOP 10 HOLDERS UPDATE');
        log(`Holder Count: ${message.data?.holders?.length || message.data?.length || 0}`, 'green');
        logJSON(message, 'green');
        break;

      case 'statsUpdate':
        logSection('📊 STATS UPDATE');
        log(`Volume 24h: $${message.data?.volume24h || 0}`, 'cyan');
        log(`Trades 24h: ${message.data?.trades24h || 0}`, 'white');
        logJSON(message, 'cyan');
        break;

      case 'chartUpdate':
        logSection('📈 CHART UPDATE');
        log(`Interval: ${message.data?.interval || 'Unknown'}`, 'green');
        logJSON(message, 'green');
        break;

      case 'topTradersData':
        logSection('👥 TOP TRADERS DATA');
        log(`Trader Count: ${Array.isArray(message.data) ? message.data.length : 0}`, 'yellow');
        logJSON(message, 'yellow');
        break;

      case 'holdersData':
        logSection('👛 HOLDERS DATA');
        log(`Holder Count: ${Array.isArray(message.data) ? message.data.length : 0}`, 'blue');
        logJSON(message, 'blue');
        break;

      case 'initialTokenInfo':
        logSection('ℹ️  INITIAL TOKEN INFO');
        log('Received cached token data', 'cyan');
        logJSON(message, 'cyan');
        break;

      case 'initialTransactionsData':
        stats.eventCounts.initialTransactionsData++;
        logSection('📜 INITIAL TRANSACTIONS DATA');
        log(`Transaction Count: ${Array.isArray(message.data) ? message.data.length : 0}`, 'magenta');
        logJSON(message, 'magenta');
        break;

      case 'initialStatsData':
        stats.eventCounts.initialStatsData++;
        logSection('📊 INITIAL STATS DATA');
        log('Received initial stats data', 'cyan');
        logJSON(message, 'cyan');
        break;

      case 'initialTopTradersData':
        stats.eventCounts.initialTopTradersData++;
        logSection('👥 INITIAL TOP TRADERS DATA');
        log(`Trader Count: ${Array.isArray(message.data) ? message.data.length : 0}`, 'yellow');
        logJSON(message, 'yellow');
        break;

      case 'initialHoldersData':
        stats.eventCounts.initialHoldersData++;
        logSection('👛 INITIAL HOLDERS DATA');
        log(`Holder Count: ${Array.isArray(message.data) ? message.data.length : 0}`, 'blue');
        logJSON(message, 'blue');
        break;

      case 'initialHoldersChartData':
        stats.eventCounts.initialHoldersChartData++;
        logSection('📈 INITIAL HOLDERS CHART DATA');
        log(`Chart Points: ${Array.isArray(message.data) ? message.data.length : 0}`, 'green');
        logJSON(message, 'green');
        break;

      case 'keepalive_ack':
        log('💚 Keepalive acknowledged', 'dim');
        break;

      case 'pong':
        log('🏓 Pong received', 'dim');
        break;

      case 'error':
        stats.eventCounts.error++;
        logSection('❌ ERROR');
        log(`Error: ${message.message}`, 'red');
        logJSON(message, 'red');
        break;

      default:
        logSection('📨 UNKNOWN MESSAGE TYPE');
        log(`Type: ${messageType}`, 'white');
        logJSON(message, 'white');
    }
  } catch (error) {
    log(`❌ Error parsing message: ${error.message}`, 'red');
    console.log('Raw data:', data.toString());
  }
});

// Keepalive interval
let keepaliveInterval = null;

function startKeepalive() {
  keepaliveInterval = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN && stats.subscribed) {
      log('💚 Sending keepalive...', 'dim');
      ws.send(JSON.stringify({
        type: 'keepalive',
        tokenAddress: CONFIG.TOKEN_ADDRESS,
      }));
    }
  }, 60000); // Every 60 seconds
}

// Error handler
ws.on('error', (error) => {
  stats.eventCounts.error++;
  logSection('❌ WEBSOCKET ERROR');
  log(error.message, 'red');
  console.error(error);
});

// Connection closed
ws.on('close', (code, reason) => {
  stats.connected = false;
  if (keepaliveInterval) {
    clearInterval(keepaliveInterval);
  }

  logSection('🔌 CONNECTION CLOSED');
  log(`Code: ${code}`, 'yellow');
  log(`Reason: ${reason || 'No reason provided'}`, 'yellow');

  // Print statistics
  printStats();

  process.exit(0);
});

// Send ping every 30 seconds
setInterval(() => {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'ping' }));
  }
}, 30000);

// Print statistics on Ctrl+C
process.on('SIGINT', () => {
  log('\n\n📊 Received SIGINT, closing connection...', 'yellow');

  // Unsubscribe
  if (stats.subscribed) {
    log('📤 Sending UNSUBSCRIBE message...', 'yellow');
    ws.send(JSON.stringify({
      type: 'unsubscribe',
      tokenAddress: CONFIG.TOKEN_ADDRESS,
    }));
  }

  setTimeout(() => {
    ws.close();
  }, 500);
});

// Print statistics
function printStats() {
  const runtime = ((Date.now() - stats.startTime) / 1000).toFixed(2);

  logSection('📊 SESSION STATISTICS');
  console.log(`${colors.cyan}Runtime:${colors.reset}           ${runtime}s`);
  console.log(`${colors.cyan}Connected:${colors.reset}         ${stats.connected ? '✅' : '❌'}`);
  console.log(`${colors.cyan}Subscribed:${colors.reset}        ${stats.subscribed ? '✅' : '❌'}`);
  console.log(`${colors.cyan}Total Messages:${colors.reset}    ${stats.messageCount}`);

  console.log(`\n${colors.bright}Scan Statistics:${colors.reset}`);
  console.log(`  Scan Started:        ${stats.scanStats.started ? '✅' : '❌'}`);
  console.log(`  Scan Completed:      ${stats.scanStats.completed ? '✅' : '⏳'}`);
  console.log(`  Scan Failed:         ${stats.scanStats.failed ? '❌' : '✅'}`);
  console.log(`  Scan Status Updates: ${stats.scanStats.statuses.length}`);
  if (stats.scanStats.statuses.length > 0) {
    console.log(`  Status History:      ${stats.scanStats.statuses.join(' → ')}`);
  }

  console.log(`\n${colors.bright}Event Counts:${colors.reset}`);
  Object.entries(stats.eventCounts).forEach(([event, count]) => {
    if (count > 0) {
      console.log(`  ${event.padEnd(20)} ${count}`);
    }
  });

  console.log(`\n${colors.cyan}Events Saved:${colors.reset}      ${savedEvents.size}`);
  savedEvents.forEach(event => {
    console.log(`  ✅ ${event}`);
  });

  console.log('='.repeat(80) + '\n');
}

// Print statistics every 60 seconds
setInterval(() => {
  if (stats.subscribed) {
    printStats();
  }
}, 60000);

// Print help message
console.log('\n');
log('ℹ️  Press Ctrl+C to stop and see statistics', 'dim');
log('💾 Event samples will be saved to test/data/scanner/', 'dim');
log('📊 Scanner will start automatically when you subscribe to a token', 'dim');
console.log('\n');
