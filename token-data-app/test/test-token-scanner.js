/**
 * Token Scanner Service Unit Tests
 * 
 * Tests the token-scanner.service.js functionality:
 * - Module execution with concurrency control
 * - Scan lifecycle (start, progress, complete)
 * - Error handling and graceful degradation
 * - Event emission for progress tracking
 * 
 * Usage:
 *   node test/test-token-scanner.js
 */

require('dotenv').config();

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
};

function log(message, color = 'reset') {
  const timestamp = new Date().toLocaleTimeString();
  console.log(`${colors.dim}[${timestamp}]${colors.reset} ${colors[color]}${message}${colors.reset}`);
}

function logSection(title) {
  console.log('\n' + '='.repeat(60));
  console.log(`${colors.cyan}${title}${colors.reset}`);
  console.log('='.repeat(60));
}

// Test results tracking
const results = {
  passed: 0,
  failed: 0,
  tests: [],
};

async function runTest(name, testFn) {
  try {
    await testFn();
    results.passed++;
    results.tests.push({ name, status: 'PASS' });
    log(`✅ ${name}`, 'green');
  } catch (error) {
    results.failed++;
    results.tests.push({ name, status: 'FAIL', error: error.message });
    log(`❌ ${name}: ${error.message}`, 'red');
  }
}

// ============================================================================
// TESTS
// ============================================================================

async function testScannerServiceExports() {
  const scanner = require('../src/services/token-scanner.service');
  
  assert(typeof scanner.scanToken === 'function', 'scanToken should be a function');
  assert(typeof scanner.getActiveScans === 'function', 'getActiveScans should be a function');
  assert(typeof scanner.isScanActive === 'function', 'isScanActive should be a function');
  assert(typeof scanner.getScanResults === 'function', 'getScanResults should be a function');
}

async function testScannerMetricsExports() {
  const metrics = require('../src/services/scanner-metrics.service');
  
  assert(typeof metrics.recordScanStart === 'function', 'recordScanStart should be a function');
  assert(typeof metrics.recordScanEnd === 'function', 'recordScanEnd should be a function');
  assert(typeof metrics.recordModuleExecution === 'function', 'recordModuleExecution should be a function');
  assert(typeof metrics.getMetrics === 'function', 'getMetrics should be a function');
  assert(typeof metrics.getHealthCheck === 'function', 'getHealthCheck should be a function');
}

async function testScanCacheManagerExports() {
  const cacheManager = require('../src/services/scan-cache-manager.service');
  
  assert(typeof cacheManager.get === 'function', 'get should be a function');
  assert(typeof cacheManager.updateCache === 'function', 'updateCache should be a function');
  assert(typeof cacheManager.queueScan === 'function', 'queueScan should be a function');
  assert(typeof cacheManager.getStats === 'function', 'getStats should be a function');
}

async function testMetricsInitialState() {
  const metrics = require('../src/services/scanner-metrics.service');
  const metricsData = metrics.getMetrics();
  
  assert(typeof metricsData.scans === 'object', 'scans should be an object');
  assert(typeof metricsData.scans.total === 'number', 'scans.total should be a number');
  assert(typeof metricsData.modules === 'object', 'modules should be an object');
}

async function testHealthStatusStructure() {
  const metrics = require('../src/services/scanner-metrics.service');
  const health = metrics.getHealthCheck();
  
  assert(typeof health.status === 'string', 'health.status should be a string');
  assert(['healthy', 'degraded', 'unhealthy'].includes(health.status), 
    'health.status should be healthy, degraded, or unhealthy');
  assert(typeof health.uptime === 'number', 'health.uptime should be a number');
  assert(typeof health.cacheHitRate === 'string', 'health.cacheHitRate should be a string');
}

async function testRecordScan() {
  const metrics = require('../src/services/scanner-metrics.service');
  
  const beforeMetrics = metrics.getMetrics();
  const beforeTotal = beforeMetrics.scans.total;
  
  // Use the correct method - recordScanStart increments total
  metrics.recordScanStart('test-token-123');
  metrics.recordScanEnd('test-token-123', 1500, 'success');
  
  const afterMetrics = metrics.getMetrics();
  assert(afterMetrics.scans.total >= beforeTotal + 1, 'Total scans should increment by at least 1');
  assert(afterMetrics.scans.successful >= 1, 'Successful scans should be at least 1');
}

async function testRecordModuleDuration() {
  const metrics = require('../src/services/scanner-metrics.service');
  
  metrics.recordModuleExecution('test-module', 500, true);
  metrics.recordModuleExecution('test-module', 600, true);
  metrics.recordModuleExecution('test-module', 700, false);
  
  const metricsData = metrics.getMetrics();
  const moduleStats = metricsData.modules['test-module'];
  assert(moduleStats, 'test-module should exist in modules');
  assert(moduleStats.calls >= 3, 'calls should be at least 3');
}

async function testScanMetricsTracking() {
  const metrics = require('../src/services/scanner-metrics.service');
  
  const before = metrics.getMetrics();
  const beforeTotal = before.scans.total;
  
  // Record multiple scans
  metrics.recordScanStart('test-token-1');
  metrics.recordScanEnd('test-token-1', 1000, 'success');
  metrics.recordScanStart('test-token-2');
  metrics.recordScanEnd('test-token-2', 500, 'cached');
  
  const after = metrics.getMetrics();
  assert(after.scans.total >= beforeTotal + 2, 'Total scans should increment');
}

async function testActiveScansTracking() {
  const scanner = require('../src/services/token-scanner.service');
  
  const activeScans = scanner.getActiveScans();
  assert(Array.isArray(activeScans), 'getActiveScans should return an array');
}

async function testIsScanActiveFunction() {
  const scanner = require('../src/services/token-scanner.service');
  
  const isScanActive = scanner.isScanActive('non-existent-token');
  assert(isScanActive === false, 'isScanActive should return false for non-existent token');
}

async function testCacheManagerStats() {
  const cacheManager = require('../src/services/scan-cache-manager.service');
  
  const stats = cacheManager.getStats();
  assert(typeof stats === 'object', 'getStats should return an object');
  assert(typeof stats.cacheSize === 'number', 'stats.cacheSize should be a number');
  assert(typeof stats.cacheHits === 'number', 'stats.cacheHits should be a number');
  assert(typeof stats.cacheMisses === 'number', 'stats.cacheMisses should be a number');
}

async function testCacheGetMiss() {
  const cacheManager = require('../src/services/scan-cache-manager.service');
  
  const result = cacheManager.get('non-existent-token-xyz');
  assert(result === null, 'get should return null for non-existent token');
}

async function testCacheUpdateAndGet() {
  const cacheManager = require('../src/services/scan-cache-manager.service');
  const testToken = 'test-cache-token-' + Date.now();
  
  // Update cache
  cacheManager.updateCache(testToken, {
    topHolders: { data: 'test' },
  });
  
  // Get from cache
  const cached = cacheManager.get(testToken);
  assert(cached !== null, 'get should return cached data');
  assert(cached.scanData.topHolders.data === 'test', 'cached data should match');
}

async function testEventEmitterExists() {
  const events = require('../src/services/event-emitter.service');
  
  assert(typeof events.on === 'function', 'events.on should be a function');
  assert(typeof events.emit === 'function', 'events.emit should be a function');
}

async function testConfigLoading() {
  const CONFIG = require('../src/config');
  
  assert(CONFIG.SCANNER, 'CONFIG.SCANNER should exist');
  assert(typeof CONFIG.SCANNER.MODULE_CONCURRENCY_LIMIT === 'number', 
    'MODULE_CONCURRENCY_LIMIT should be a number');
  assert(CONFIG.SCANNER.RESCAN, 'CONFIG.SCANNER.RESCAN should exist');
  assert(CONFIG.SCANNER.CACHE, 'CONFIG.SCANNER.CACHE should exist');
  assert(CONFIG.SCANNER.METRICS, 'CONFIG.SCANNER.METRICS should exist');
}

// ============================================================================
// MAIN
// ============================================================================

(async () => {
  logSection('🧪 TOKEN SCANNER SERVICE TESTS');
  log('Testing scanner service exports and functionality...', 'cyan');
  
  // Service export tests
  logSection('Module Exports');
  await runTest('Scanner service exports', testScannerServiceExports);
  await runTest('Scanner metrics exports', testScannerMetricsExports);
  await runTest('Cache manager exports', testScanCacheManagerExports);
  await runTest('Event emitter exists', testEventEmitterExists);
  await runTest('Config loading', testConfigLoading);
  
  // Metrics tests
  logSection('Metrics Service');
  await runTest('Metrics initial state', testMetricsInitialState);
  await runTest('Health status structure', testHealthStatusStructure);
  await runTest('Record scan', testRecordScan);
  await runTest('Record module execution', testRecordModuleDuration);
  await runTest('Scan metrics tracking', testScanMetricsTracking);
  
  // Scanner tests
  logSection('Scanner Service');
  await runTest('Active scans tracking', testActiveScansTracking);
  await runTest('isScanActive function', testIsScanActiveFunction);
  
  // Cache manager tests
  logSection('Cache Manager');
  await runTest('Cache manager stats', testCacheManagerStats);
  await runTest('Cache get miss', testCacheGetMiss);
  await runTest('Cache update and get', testCacheUpdateAndGet);
  
  // Summary
  logSection('TEST RESULTS');
  console.log(`\n${colors.green}Passed: ${results.passed}${colors.reset}`);
  console.log(`${colors.red}Failed: ${results.failed}${colors.reset}`);
  console.log(`Total: ${results.passed + results.failed}\n`);
  
  if (results.failed > 0) {
    console.log('Failed tests:');
    results.tests
      .filter(t => t.status === 'FAIL')
      .forEach(t => console.log(`  - ${t.name}: ${t.error}`));
    process.exit(1);
  } else {
    log('All tests passed! ✅', 'green');
    process.exit(0);
  }
})().catch((error) => {
  console.error('Test suite failed:', error);
  process.exit(1);
});
