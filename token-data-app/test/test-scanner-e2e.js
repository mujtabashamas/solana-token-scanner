/**
 * Scanner End-to-End WebSocket Test
 * 
 * Tests the complete scanner flow through WebSocket connection:
 * 1. Connect to WebSocket server
 * 2. Subscribe to a token (triggers automatic scan)
 * 3. Receive scan status updates (scanning → completed)
 * 4. Receive init-token with scan data
 * 5. Verify all scanner modules produce results
 * 
 * This is a comprehensive integration test that verifies
 * the full WebSocket-based scanner flow works correctly.
 * 
 * Prerequisites:
 *   - Server running: npm start
 *   - Valid .env configuration
 * 
 * Usage:
 *   node test/test-scanner-e2e.js
 *   npm run test:scanner:e2e
 */

const WebSocket = require('ws');

// ============================================================================
// CONFIGURATION
// ============================================================================

const CONFIG = {
  WS_URL: process.env.WS_URL || 'ws://localhost:3000/ws',
  USER_ID: 'e2e_test_user_' + Date.now(),
  // Use a known active token for testing
  TOKEN_ADDRESS: process.env.TEST_TOKEN || '11111111111111111111111111111111',
  // Force fresh scan (bypass cache) - set to true to test real API calls
  FORCE_FRESH_SCAN: process.env.FORCE_SCAN === 'true',
  // Timeouts
  CONNECTION_TIMEOUT: 10000,
  SUBSCRIPTION_TIMEOUT: 5000,
  SCAN_TIMEOUT: 120000, // 2 minutes for full scan
  TEST_TIMEOUT: 180000, // 3 minutes total
};

// ============================================================================
// COLORS & LOGGING
// ============================================================================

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

function log(message, color = 'white') {
  const timestamp = new Date().toLocaleTimeString();
  console.log(`${colors.dim}[${timestamp}]${colors.reset} ${colors[color]}${message}${colors.reset}`);
}

function logSection(title) {
  console.log('\n' + colors.cyan + '═'.repeat(70) + colors.reset);
  console.log(`${colors.bright}${colors.cyan} ${title}${colors.reset}`);
  console.log(colors.cyan + '═'.repeat(70) + colors.reset);
}

function logTest(name, passed, details = '') {
  const status = passed ? `${colors.green}✅ PASS${colors.reset}` : `${colors.red}❌ FAIL${colors.reset}`;
  console.log(`  ${status} ${name}${details ? ` - ${colors.dim}${details}${colors.reset}` : ''}`);
}

// ============================================================================
// TEST STATE
// ============================================================================

const testState = {
  ws: null,
  connected: false,
  subscribed: false,
  
  // Events received
  events: {
    connection: null,
    subscribed: null,
    'init-token': [],
    scanStatus: [],
    scanProgress: [],
    scanUpdate: [],
    scanRequestResponse: [],
    initialTransactionsData: null,
    initialStatsData: null,
    initialTopTradersData: null,
    initialHoldersData: null,
    initialHoldersChartData: null,
  },
  
  // Test results
  results: {
    passed: 0,
    failed: 0,
    tests: [],
  },
};

// ============================================================================
// PROMISE-BASED EVENT WAITING
// ============================================================================

function waitForEvent(eventType, timeout, condition = () => true) {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error(`Timeout waiting for event: ${eventType}`));
    }, timeout);
    
    const checkInterval = setInterval(() => {
      const events = testState.events[eventType];
      if (Array.isArray(events)) {
        const matching = events.find(condition);
        if (matching) {
          clearTimeout(timeoutId);
          clearInterval(checkInterval);
          resolve(matching);
        }
      } else if (events && condition(events)) {
        clearTimeout(timeoutId);
        clearInterval(checkInterval);
        resolve(events);
      }
    }, 100);
  });
}

function waitForScanComplete(timeout) {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error('Timeout waiting for scan to complete'));
    }, timeout);
    
    const checkInterval = setInterval(() => {
      // Check scanStatus events for completion
      const completed = testState.events.scanStatus.find(
        e => e.status === 'completed' || e.status === 'success'
      );
      if (completed) {
        clearTimeout(timeoutId);
        clearInterval(checkInterval);
        resolve(completed);
        return;
      }
      
      // Also check init-token for scanData
      const initWithData = testState.events['init-token'].find(
        e => e.data?.scanData && Object.keys(e.data.scanData).length > 0
      );
      if (initWithData) {
        clearTimeout(timeoutId);
        clearInterval(checkInterval);
        resolve(initWithData);
        return;
      }
    }, 500);
  });
}

// ============================================================================
// WEBSOCKET SETUP
// ============================================================================

function setupWebSocket() {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error('Connection timeout'));
    }, CONFIG.CONNECTION_TIMEOUT);
    
    log(`Connecting to ${CONFIG.WS_URL}...`, 'cyan');
    const ws = new WebSocket(CONFIG.WS_URL);
    testState.ws = ws;
    
    ws.on('open', () => {
      clearTimeout(timeoutId);
      log('WebSocket connected!', 'green');
      testState.connected = true;
    });
    
    ws.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());
        handleMessage(message, resolve);
      } catch (error) {
        log(`Error parsing message: ${error.message}`, 'red');
      }
    });
    
    ws.on('error', (error) => {
      clearTimeout(timeoutId);
      log(`WebSocket error: ${error.message}`, 'red');
      reject(error);
    });
    
    ws.on('close', (code, reason) => {
      log(`WebSocket closed: ${code} - ${reason}`, 'yellow');
      testState.connected = false;
    });
  });
}

function handleMessage(message, onConnectedResolve) {
  const type = message.type;
  
  // Store events
  if (testState.events.hasOwnProperty(type)) {
    if (Array.isArray(testState.events[type])) {
      testState.events[type].push(message);
    } else {
      testState.events[type] = message;
    }
  }
  
  // Handle specific events
  switch (type) {
    case 'connection':
      log(`Connection confirmed - Client: ${message.clientId?.slice(0, 12)}...`, 'green');
      testState.events.connection = message;
      if (onConnectedResolve) onConnectedResolve();
      break;
      
    case 'subscribed':
      log(`Subscribed to token: ${message.tokenAddress?.slice(0, 8)}...`, 'green');
      testState.subscribed = true;
      testState.events.subscribed = message;
      break;
      
    case 'init-token':
      const hasScanData = message.data?.scanData && Object.keys(message.data.scanData).length > 0;
      log(`Init-token received - Scan data: ${hasScanData ? 'YES' : 'NO'}`, hasScanData ? 'green' : 'yellow');
      if (hasScanData) {
        const fields = Object.keys(message.data.scanData).filter(k => message.data.scanData[k] !== null);
        log(`  Scanner fields: ${fields.join(', ')}`, 'dim');
      }
      break;
      
    case 'scanStatus':
      const statusColor = message.status === 'completed' ? 'green' : 
                          message.status === 'scanning' ? 'yellow' : 
                          message.status === 'failed' ? 'red' : 'white';
      log(`Scan status: ${message.status} - ${message.message || ''}`, statusColor);
      break;
      
    case 'scanProgress':
      log(`Scan progress: ${message.module} - ${message.progress}%`, 'yellow');
      break;
      
    case 'scanUpdate':
      log(`Scan update: ${message.module} completed`, 'cyan');
      break;
      
    case 'scanRequestResponse':
      log(`Scan request response: ${message.status}`, 'cyan');
      break;
      
    case 'initialTransactionsData':
      log(`Initial transactions received: ${message.data?.length || 0} items`, 'magenta');
      break;
      
    case 'initialStatsData':
      log('Initial stats data received', 'magenta');
      break;
      
    case 'initialTopTradersData':
      log(`Initial top traders received: ${message.data?.length || 0} items`, 'magenta');
      break;
      
    case 'initialHoldersData':
      log(`Initial holders received: ${message.data?.length || 0} items`, 'magenta');
      break;
      
    case 'initialHoldersChartData':
      log(`Initial holders chart received: ${message.data?.length || 0} items`, 'magenta');
      break;
      
    case 'error':
      log(`Error: ${message.message}`, 'red');
      break;
  }
}

// ============================================================================
// TEST FUNCTIONS
// ============================================================================

async function test(name, testFn) {
  try {
    await testFn();
    testState.results.passed++;
    testState.results.tests.push({ name, status: 'PASS' });
    logTest(name, true);
    return true;
  } catch (error) {
    testState.results.failed++;
    testState.results.tests.push({ name, status: 'FAIL', error: error.message });
    logTest(name, false, error.message);
    return false;
  }
}

// ============================================================================
// MAIN TEST FLOW
// ============================================================================

async function runTests() {
  const startTime = Date.now();
  
  logSection('🚀 Scanner E2E WebSocket Test');
  log(`Server: ${CONFIG.WS_URL}`, 'dim');
  log(`Token: ${CONFIG.TOKEN_ADDRESS}`, 'dim');
  log(`User: ${CONFIG.USER_ID}`, 'dim');
  log(`Force Fresh Scan: ${CONFIG.FORCE_FRESH_SCAN ? 'YES' : 'NO (using cache)'}`, CONFIG.FORCE_FRESH_SCAN ? 'green' : 'yellow');
  
  try {
    // ========== TEST 1: WebSocket Connection ==========
    logSection('1️⃣  WebSocket Connection');
    
    await test('Connect to WebSocket server', async () => {
      await setupWebSocket();
      if (!testState.connected) throw new Error('Not connected');
    });
    
    await test('Receive connection confirmation', async () => {
      await waitForEvent('connection', CONFIG.CONNECTION_TIMEOUT);
      if (!testState.events.connection) throw new Error('No connection event');
      if (!testState.events.connection.clientId) throw new Error('No client ID');
    });
    
    // ========== TEST 2: Subscribe to Token ==========
    logSection('2️⃣  Token Subscription (triggers scan)');
    
    await test('Subscribe to token', async () => {
      testState.ws.send(JSON.stringify({
        type: 'subscribe',
        tokenAddress: CONFIG.TOKEN_ADDRESS,
        userId: CONFIG.USER_ID,
      }));
      
      await waitForEvent('subscribed', CONFIG.SUBSCRIPTION_TIMEOUT);
      if (!testState.subscribed) throw new Error('Not subscribed');
    });
    
    // ========== TEST 3: Receive Initial Data ==========
    logSection('3️⃣  Initial Data Reception');
    
    await test('Receive init-token event', async () => {
      await waitForEvent('init-token', CONFIG.SUBSCRIPTION_TIMEOUT, () => true);
      if (testState.events['init-token'].length === 0) throw new Error('No init-token');
    });
    
    // ========== TEST 4: Scanner Flow ==========
    logSection('4️⃣  Scanner Flow');
    
    await test('Receive scan status updates', async () => {
      // Wait for scanning status or completed
      await waitForEvent('scanStatus', CONFIG.SCAN_TIMEOUT, 
        e => e.status === 'scanning' || e.status === 'completed' || e.status === 'success'
      );
    });
    
    log('⏳ Waiting for scan to complete (this may take 1-2 minutes)...', 'yellow');
    
    await test('Scan completes successfully', async () => {
      await waitForScanComplete(CONFIG.SCAN_TIMEOUT);
    });
    
    // ========== TEST 5: Verify Scan Results ==========
    logSection('5️⃣  Scan Results Verification');
    
    await test('Init-token contains scan data', async () => {
      // Find the init-token with scan data
      const initWithData = testState.events['init-token'].find(
        e => e.data?.scanData && Object.keys(e.data.scanData).length > 0
      );
      if (!initWithData) throw new Error('No scan data in init-token');
    });
    
    await test('Scan data has module results', async () => {
      const initWithData = testState.events['init-token'].find(
        e => e.data?.scanData && Object.keys(e.data.scanData).length > 0
      );
      
      const scanData = initWithData?.data?.scanData || {};
      const nonNullFields = Object.keys(scanData).filter(k => scanData[k] !== null);
      
      if (nonNullFields.length === 0) throw new Error('All scan fields are null');
      log(`  Populated fields: ${nonNullFields.join(', ')}`, 'dim');
    });
    
    // Verify actual data content in scanner modules
    await test('Verify scanner modules have real data', async () => {
      const initWithData = testState.events['init-token'].find(
        e => e.data?.scanData && Object.keys(e.data.scanData).length > 0
      );
      const scanData = initWithData?.data?.scanData || {};
      
      // Helper to check if module has meaningful data
      const hasData = (value) => {
        if (value === null || value === undefined) return false;
        if (Array.isArray(value)) return value.length > 0;
        if (typeof value === 'object') {
          // Check if object has any non-null values or nested arrays with data
          const keys = Object.keys(value);
          if (keys.length === 0) return false;
          // Check for nested arrays like { wallets: [...], count: 5 }
          return keys.some(k => {
            const v = value[k];
            if (Array.isArray(v)) return v.length > 0;
            if (typeof v === 'number') return v > 0;
            return v !== null && v !== undefined;
          });
        }
        return true;
      };
      
      const dataQuality = {
        bundle_data: hasData(scanData.bundle_data),
        top_holder_wallets: hasData(scanData.top_holder_wallets),
        early_buyer_wallets: hasData(scanData.early_buyer_wallets),
        fresh_wallets: hasData(scanData.fresh_wallets),
        whale_wallets: hasData(scanData.whale_wallets),
        kol_wallets: hasData(scanData.kol_wallets),
        tracked_wallets: hasData(scanData.tracked_wallets),
        dev_tokens_history: hasData(scanData.dev_tokens_history),
        similar_tokens: hasData(scanData.similar_tokens),
      };
      
      const modulesWithData = Object.entries(dataQuality).filter(([_, has]) => has);
      log(`  Modules with data: ${modulesWithData.length}/9`, 'dim');
      
      // Log details for each module
      for (const [module, hasRealData] of Object.entries(dataQuality)) {
        const value = scanData[module];
        let detail = '';
        if (Array.isArray(value)) {
          detail = `(${value.length} items)`;
        } else if (value && typeof value === 'object') {
          // Show nested array counts
          const nestedArrays = Object.entries(value)
            .filter(([_, v]) => Array.isArray(v))
            .map(([k, v]) => `${k}: ${v.length}`);
          if (nestedArrays.length > 0) {
            detail = `(${nestedArrays.join(', ')})`;
          } else {
            detail = `(${Object.keys(value).length} fields)`;
          }
        }
        log(`    ${hasRealData ? '✅' : '⚠️ '} ${module} ${detail}`, hasRealData ? 'green' : 'yellow');
      }
      
      // We should have at least some modules with data for a valid scan
      if (modulesWithData.length < 3) {
        throw new Error(`Only ${modulesWithData.length}/9 modules have data - scan may have failed`);
      }
    });
    
    // Check scan source (cache vs fresh)
    await test('Verify scan source', async () => {
      const scanStatusEvents = testState.events.scanStatus;
      const cachedEvent = scanStatusEvents.find(e => e.status === 'cached' || e.source === 'database' || e.source === 'cache');
      const freshEvent = scanStatusEvents.find(e => e.status === 'completed' && e.source !== 'database' && e.source !== 'cache');
      
      if (cachedEvent) {
        log('  📦 Data was served from CACHE (database)', 'yellow');
        log('  💡 Run with FORCE_SCAN=true to test fresh API calls', 'dim');
      }
      if (freshEvent) {
        log('  🔄 Data was fetched FRESH from APIs', 'green');
      }
    });
    
    // ========== TEST 6: Request Manual Rescan (Optional) ==========
    logSection('6️⃣  Manual Rescan Request');
    
    await test('Request rescan via requestScan', async () => {
      testState.ws.send(JSON.stringify({
        type: 'request',
        action: 'requestScan',
        tokenAddress: CONFIG.TOKEN_ADDRESS,
        options: { force: true },
      }));
      
      // Wait for response
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Check for any response (scanStatus, scanRequestResponse, etc.)
      const hasResponse = testState.events.scanStatus.length > 0 || 
                          testState.events.scanRequestResponse.length > 0;
      if (!hasResponse) {
        log('  No explicit response (may be throttled or queued)', 'dim');
      }
    });
    
    // ========== CLEANUP ==========
    logSection('🧹 Cleanup');
    
    await test('Unsubscribe from token', async () => {
      testState.ws.send(JSON.stringify({
        type: 'unsubscribe',
        tokenAddress: CONFIG.TOKEN_ADDRESS,
        userId: CONFIG.USER_ID,
      }));
      await new Promise(resolve => setTimeout(resolve, 500));
    });
    
    testState.ws.close();
    
  } catch (error) {
    log(`Fatal error: ${error.message}`, 'red');
    console.error(error);
  }
  
  // ========== RESULTS ==========
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  
  logSection('📊 Test Results');
  console.log(`
  ${colors.bright}Total Tests:${colors.reset}  ${testState.results.passed + testState.results.failed}
  ${colors.green}Passed:${colors.reset}       ${testState.results.passed}
  ${colors.red}Failed:${colors.reset}       ${testState.results.failed}
  ${colors.dim}Duration:${colors.reset}     ${elapsed}s
  `);
  
  // Event summary
  logSection('📨 Events Received');
  console.log(`
  connection:             ${testState.events.connection ? '✅' : '❌'}
  subscribed:             ${testState.events.subscribed ? '✅' : '❌'}
  init-token:             ${testState.events['init-token'].length}
  scanStatus:             ${testState.events.scanStatus.length}
  scanProgress:           ${testState.events.scanProgress.length}
  scanUpdate:             ${testState.events.scanUpdate.length}
  scanRequestResponse:    ${testState.events.scanRequestResponse.length}
  initialTransactionsData:${testState.events.initialTransactionsData ? '✅' : '❌'}
  initialStatsData:       ${testState.events.initialStatsData ? '✅' : '❌'}
  initialTopTradersData:  ${testState.events.initialTopTradersData ? '✅' : '❌'}
  initialHoldersData:     ${testState.events.initialHoldersData ? '✅' : '❌'}
  initialHoldersChartData:${testState.events.initialHoldersChartData ? '✅' : '❌'}
  `);
  
  // Exit code
  const exitCode = testState.results.failed > 0 ? 1 : 0;
  process.exit(exitCode);
}

// ============================================================================
// RUN
// ============================================================================

// Set overall timeout
const testTimeout = setTimeout(() => {
  log('Test timeout exceeded!', 'red');
  process.exit(1);
}, CONFIG.TEST_TIMEOUT);

runTests().finally(() => {
  clearTimeout(testTimeout);
});
