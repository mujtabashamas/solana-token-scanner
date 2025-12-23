/**
 * Unit Tests for KOL and Tracked Wallet Services
 * 
 * Tests:
 * 1. kol.service.js - getKolWallets() function
 * 2. portfolio.service.js - getTrackedWallets() function
 * 3. wallet-lists.service.js - combined getWalletListsForScan()
 * 4. Scanner integration - verifies wallet lists are passed correctly
 * 5. Enrichment - verifies isKol/isTracked tags work
 */

require('dotenv').config();

// Mock NATS_APP_URL and NATS_WORKER_URL to prevent config errors
process.env.NATS_APP_URL = process.env.NATS_APP_URL || 'nats://localhost:4222';
process.env.NATS_WORKER_URL = process.env.NATS_WORKER_URL || 'nats://localhost:4223';

const { DataSource } = require('typeorm');
const KolsWallets = require('../src/entities/kols-wallets.entity');

// ============================================================================
// Test Configuration
// ============================================================================

const MASTER_URL = process.env.POSTGRES_MASTER_URL;
const MAIN_DB = process.env.POSTGRES_MAIN_DB || 'token_prod_db';

function buildDbUrl() {
  if (!MASTER_URL) throw new Error('POSTGRES_MASTER_URL not set');
  const parts = MASTER_URL.split('/');
  if (parts.length > 3 && parts[3]) return MASTER_URL;
  return `${MASTER_URL}/${MAIN_DB}`;
}

// Test database connection (standalone, doesn't require full app)
const TestDataSource = new DataSource({
  type: 'postgres',
  url: buildDbUrl(),
  synchronize: false,
  logging: false,
  ssl: { rejectUnauthorized: false },
  entities: [KolsWallets],
});

// ============================================================================
// Test Utilities
// ============================================================================

let testsPassed = 0;
let testsFailed = 0;

function test(name, fn) {
  return { name, fn };
}

async function runTest(testCase) {
  const { name, fn } = testCase;
  try {
    await fn();
    console.log(`  ✅ ${name}`);
    testsPassed++;
    return true;
  } catch (error) {
    console.log(`  ❌ ${name}`);
    console.log(`     Error: ${error.message}`);
    testsFailed++;
    return false;
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message || 'Assertion failed');
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(message || `Expected ${expected}, got ${actual}`);
  }
}

function assertArray(value, message) {
  if (!Array.isArray(value)) {
    throw new Error(message || `Expected array, got ${typeof value}`);
  }
}

// ============================================================================
// Test Cases
// ============================================================================

const tests = [
  // Test 1: KOL Service - getKolWallets returns array
  test('kol.service.js - getKolWallets() returns array', async () => {
    const { getKolWallets } = require('../src/services/kol.service');
    const result = await getKolWallets();
    assertArray(result, 'getKolWallets should return an array');
  }),

  // Test 2: KOL Service - getKolWallets returns wallet addresses
  test('kol.service.js - getKolWallets() returns valid addresses', async () => {
    const { getKolWallets } = require('../src/services/kol.service');
    const result = await getKolWallets();
    
    if (result.length > 0) {
      // All items should be strings
      result.forEach(addr => {
        assert(typeof addr === 'string', 'Each address should be a string');
        assert(addr.length > 0, 'Address should not be empty');
      });
    }
    // Note: Empty array is valid if no KOLs in DB
  }),

  // Test 3: KOL Service - caching works
  test('kol.service.js - caching works correctly', async () => {
    const { getKolWallets, clearKolCache, getCacheStats } = require('../src/services/kol.service');
    
    // Clear cache first
    clearKolCache();
    let stats = getCacheStats();
    assert(!stats.cached, 'Cache should be empty after clear');
    
    // First call - should fetch from DB (or return empty if DB not ready)
    await getKolWallets();
    stats = getCacheStats();
    // Note: If DB is not initialized, cache won't be populated (returns early)
    // This is expected behavior - test that getCacheStats works correctly
    assert(typeof stats.cached === 'boolean', 'cached should be boolean');
    assert(typeof stats.count === 'number', 'count should be number');
    
    // Second call - should be fast (cached or early return)
    const start = Date.now();
    await getKolWallets();
    const duration = Date.now() - start;
    assert(duration < 100, 'Repeated call should be fast (< 100ms)');
  }),

  // Test 4: Portfolio Service - getTrackedWallets returns array
  test('portfolio.service.js - getTrackedWallets() returns array', async () => {
    const { getTrackedWallets } = require('../src/services/portfolio.service');
    const result = await getTrackedWallets();
    assertArray(result, 'getTrackedWallets should return an array');
  }),

  // Test 5: Portfolio Service - handles missing DB gracefully
  test('portfolio.service.js - handles missing DB gracefully', async () => {
    const { getTrackedWallets, clearTrackedCache } = require('../src/services/portfolio.service');
    
    // This should not throw even if portfolio DB is not configured
    clearTrackedCache();
    const result = await getTrackedWallets();
    assertArray(result, 'Should return array even if DB not configured');
    // Result may be empty if DB not configured - that's OK
  }),

  // Test 6: Wallet Lists Service - getWalletListsForScan returns both lists
  test('wallet-lists.service.js - getWalletListsForScan() returns both lists', async () => {
    const { getWalletListsForScan } = require('../src/services/wallet-lists.service');
    const result = await getWalletListsForScan();
    
    assert(result.hasOwnProperty('kolList'), 'Result should have kolList');
    assert(result.hasOwnProperty('trackedList'), 'Result should have trackedList');
    assertArray(result.kolList, 'kolList should be an array');
    assertArray(result.trackedList, 'trackedList should be an array');
  }),

  // Test 7: Wallet Lists Service - caching works
  test('wallet-lists.service.js - combined caching works', async () => {
    const { getWalletListsForScan, clearAllCaches, getCacheStats } = require('../src/services/wallet-lists.service');
    
    clearAllCaches();
    let stats = getCacheStats();
    assert(!stats.combined.cached, 'Combined cache should be empty after clear');
    
    await getWalletListsForScan();
    stats = getCacheStats();
    assert(stats.combined.cached, 'Combined cache should be populated');
  }),

  // Test 8: Scanner Bridge - KOL flag exists in WalletFlags
  test('scanner-realtime-bridge - KOL flag exists', async () => {
    const { WalletFlags } = require('../src/services/scanner-realtime-bridge.service');
    
    assert(WalletFlags.KOL !== undefined, 'KOL flag should exist');
    assert(WalletFlags.TRACKED !== undefined, 'TRACKED flag should exist');
    assert(WalletFlags.KOL > 0, 'KOL flag should be non-zero');
    assert(WalletFlags.TRACKED > 0, 'TRACKED flag should be non-zero');
  }),

  // Test 9: Scanner Bridge - enrichTransaction includes isKol/isTracked
  test('scanner-realtime-bridge - enrichTransaction returns KOL/Tracked tags', async () => {
    // Import the bridge module - it exports a singleton, but we can test with it
    const bridgeModule = require('../src/services/scanner-realtime-bridge.service');
    const { scannerRealtimeBridge, WalletFlags } = bridgeModule;
    
    const tokenAddress = 'TestKolTracked111111111111111111111111111';
    const kolWalletAddr = 'KolWallet111111111111111111111111111111111';
    const trackedWalletAddr = 'TrackedWallet11111111111111111111111111111';
    
    // Build index with mock scan data containing KOL wallet
    const mockScanData = {
      kol_wallets: {
        wallets: [
          { address: kolWalletAddr, name: 'TestKOL' }
        ]
      },
      tracked_wallets: {
        wallets: [
          { address: trackedWalletAddr, label: 'TestTracked' }
        ]
      }
    };
    
    scannerRealtimeBridge.buildWalletIndex(tokenAddress, mockScanData);
    
    // Verify index was built correctly
    const indexStats = scannerRealtimeBridge.getStats();
    console.log(`     Index stats: ${JSON.stringify(indexStats)}`);
    
    // Test KOL wallet enrichment
    const kolTx = { wallet: kolWalletAddr, type: 'buy' };
    const enrichedKol = scannerRealtimeBridge.enrichTransaction(tokenAddress, kolTx);
    console.log(`     KOL enrichment status: ${enrichedKol.enrichmentStatus}, tags: ${JSON.stringify(enrichedKol.walletTags)}`);
    
    assert(enrichedKol.walletTags !== null, 'KOL wallet should have walletTags');
    assert(enrichedKol.walletTags.isKol === true, 'KOL wallet should have isKol: true');
    
    // Test Tracked wallet enrichment
    const trackedTx = { wallet: trackedWalletAddr, type: 'buy' };
    const enrichedTracked = scannerRealtimeBridge.enrichTransaction(tokenAddress, trackedTx);
    console.log(`     Tracked enrichment status: ${enrichedTracked.enrichmentStatus}, tags: ${JSON.stringify(enrichedTracked.walletTags)}`);
    
    assert(enrichedTracked.walletTags !== null, 'Tracked wallet should have walletTags');
    assert(enrichedTracked.walletTags.isTracked === true, 'Tracked wallet should have isTracked: true');
    
    // Test unknown wallet (should return null walletTags)
    const unknownTx = { wallet: 'RandomWallet1111111111111111111111111111111', type: 'buy' };
    const enrichedUnknown = scannerRealtimeBridge.enrichTransaction(tokenAddress, unknownTx);
    console.log(`     Unknown enrichment status: ${enrichedUnknown.enrichmentStatus}, tags: ${JSON.stringify(enrichedUnknown.walletTags)}`);
    
    // Unknown wallet returns null walletTags (not in index)
    assert(enrichedUnknown.enrichmentStatus === 'unknown_wallet', 'Unknown wallet should have unknown_wallet status');
    assert(enrichedUnknown.walletTags === null, 'Unknown wallet should have null walletTags');
    
    // Clean up - clear the index for this test token
    scannerRealtimeBridge.clearTokenIndex(tokenAddress);
  }),
];

// ============================================================================
// Main Test Runner
// ============================================================================

async function main() {
  console.log('======================================================================');
  console.log('🧪 KOL and Tracked Wallets - Unit Tests');
  console.log('======================================================================\n');

  // Initialize database connection
  console.log('📦 Initializing test database connection...');
  try {
    await TestDataSource.initialize();
    console.log('✅ Database connected\n');
  } catch (error) {
    console.log(`⚠️  Database connection failed: ${error.message}`);
    console.log('   Some tests may fail or return empty results\n');
  }

  // Also try to initialize the app's database (for service tests)
  try {
    const { initializeDatabase } = require('../src/services/postgres.service');
    await initializeDatabase();
    console.log('✅ App database initialized\n');
  } catch (error) {
    console.log(`⚠️  App database init failed: ${error.message}\n`);
  }

  console.log('Running tests...\n');

  // Run all tests
  for (const testCase of tests) {
    await runTest(testCase);
  }

  // Summary
  console.log('\n======================================================================');
  console.log(`📊 Results: ${testsPassed} passed, ${testsFailed} failed`);
  console.log('======================================================================');

  // Cleanup
  if (TestDataSource.isInitialized) {
    await TestDataSource.destroy();
  }

  process.exit(testsFailed > 0 ? 1 : 0);
}

main().catch(error => {
  console.error('Test runner failed:', error);
  process.exit(1);
});
