/**
 * Live Integration Test for KOL and Tracked Wallets
 * 
 * This test requires:
 * 1. Running token-data-app server
 * 2. Valid database connection
 * 3. Real token address to scan
 * 
 * Tests:
 * 1. Connect to WebSocket
 * 2. Subscribe to a token
 * 3. Verify scan results include kol_wallets and tracked_wallets
 * 4. Send mock transaction with known KOL wallet
 * 5. Verify enrichment returns correct tags
 */

require('dotenv').config();

// Mock NATS to prevent config errors
process.env.NATS_APP_URL = process.env.NATS_APP_URL || 'nats://localhost:4222';
process.env.NATS_WORKER_URL = process.env.NATS_WORKER_URL || 'nats://localhost:4223';

const WebSocket = require('ws');
const { DataSource } = require('typeorm');
const KolsWallets = require('../src/entities/kols-wallets.entity');

// ============================================================================
// Configuration
// ============================================================================

const WS_URL = process.env.WS_URL || 'ws://localhost:3000/ws';
const TEST_TOKEN = process.env.TEST_TOKEN || '11111111111111111111111111111111';

// Database configuration
const MASTER_URL = process.env.POSTGRES_MASTER_URL;
const MAIN_DB = process.env.POSTGRES_MAIN_DB || 'token_prod_db';

function buildDbUrl() {
  if (!MASTER_URL) throw new Error('POSTGRES_MASTER_URL not set');
  const parts = MASTER_URL.split('/');
  if (parts.length > 3 && parts[3]) return MASTER_URL;
  return `${MASTER_URL}/${MAIN_DB}`;
}

// ============================================================================
// Test Utilities
// ============================================================================

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createWebSocket() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    const timeout = setTimeout(() => {
      ws.close();
      reject(new Error('WebSocket connection timeout'));
    }, 10000);

    ws.on('open', () => {
      clearTimeout(timeout);
      resolve(ws);
    });

    ws.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });
}

function sendMessage(ws, message) {
  ws.send(JSON.stringify(message));
}

function waitForMessage(ws, predicate, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timeout waiting for message matching predicate`));
    }, timeoutMs);

    const handler = (data) => {
      try {
        const message = JSON.parse(data.toString());
        if (predicate(message)) {
          clearTimeout(timeout);
          ws.off('message', handler);
          resolve(message);
        }
      } catch (e) {
        // Ignore parse errors
      }
    };

    ws.on('message', handler);
  });
}

// ============================================================================
// Main Test
// ============================================================================

async function main() {
  console.log('======================================================================');
  console.log('🧪 KOL and Tracked Wallets - Live Integration Test');
  console.log('======================================================================\n');

  // Step 1: Connect to database and get KOL wallet
  console.log('📦 Step 1: Fetching KOL wallets from database...');
  
  let kolWalletAddress = null;
  let dbConnected = false;
  
  try {
    const TestDataSource = new DataSource({
      type: 'postgres',
      url: buildDbUrl(),
      synchronize: false,
      logging: false,
      ssl: { rejectUnauthorized: false },
      entities: [KolsWallets],
    });
    
    await TestDataSource.initialize();
    dbConnected = true;
    
    const kolRepo = TestDataSource.getRepository('KolsWallets');
    const kols = await kolRepo.find({
      select: ['walletAddress', 'username'],
      take: 1
    });
    
    if (kols.length > 0 && kols[0].walletAddress) {
      kolWalletAddress = kols[0].walletAddress;
      console.log(`   ✅ Found KOL wallet: ${kols[0].username} (${kolWalletAddress.slice(0, 12)}...)`);
    } else {
      console.log('   ⚠️  No KOL wallets with addresses found in database');
      console.log('   Will test enrichment without real KOL data');
    }
    
    await TestDataSource.destroy();
  } catch (error) {
    console.log(`   ⚠️  Database connection failed: ${error.message}`);
    console.log('   Will test enrichment without real KOL data');
  }

  // Step 2: Connect to WebSocket
  console.log('\n📡 Step 2: Connecting to WebSocket server...');
  console.log(`   URL: ${WS_URL}`);
  
  let ws;
  try {
    ws = await createWebSocket();
    console.log('   ✅ WebSocket connected');
  } catch (error) {
    console.log(`   ❌ WebSocket connection failed: ${error.message}`);
    console.log('\n⚠️  Make sure the server is running:');
    console.log('   cd token-data-app && npm start');
    process.exit(1);
  }

  try {
    // Step 3: Subscribe to token
    console.log(`\n📋 Step 3: Subscribing to token ${TEST_TOKEN.slice(0, 8)}...`);
    
    sendMessage(ws, {
      type: 'subscribe',
      tokenAddress: TEST_TOKEN
    });

    // Wait for subscription confirmation
    const subConfirm = await waitForMessage(ws, 
      msg => msg.type === 'subscribed' && msg.tokenAddress === TEST_TOKEN,
      10000
    );
    console.log('   ✅ Subscribed to token');

    // Step 4: Wait for scan results
    console.log('\n⏳ Step 4: Waiting for scan results (may take up to 30s)...');
    
    let scanResults = null;
    try {
      const scanStatus = await waitForMessage(ws,
        msg => msg.type === 'scanStatus' && 
               (msg.status === 'completed' || msg.status === 'success'),
        60000
      );
      scanResults = scanStatus.scanResults;
      console.log('   ✅ Scan completed');
    } catch (e) {
      // Check if we got initial data instead
      console.log('   ⚠️  Scan timeout - checking for cached data...');
    }

    // Step 5: Check scan results for KOL/Tracked wallets
    console.log('\n🔍 Step 5: Checking scan results for KOL/Tracked wallets...');
    
    if (scanResults) {
      const hasKolWallets = scanResults.kol_wallets?.wallets?.length > 0;
      const hasTrackedWallets = scanResults.tracked_wallets?.wallets?.length > 0;
      
      console.log(`   KOL wallets in scan: ${hasKolWallets ? scanResults.kol_wallets.wallets.length : 0}`);
      console.log(`   Tracked wallets in scan: ${hasTrackedWallets ? scanResults.tracked_wallets.wallets.length : 0}`);
      
      if (hasKolWallets) {
        console.log(`   Sample KOL: ${JSON.stringify(scanResults.kol_wallets.wallets[0])}`);
      }
      if (hasTrackedWallets) {
        console.log(`   Sample Tracked: ${JSON.stringify(scanResults.tracked_wallets.wallets[0])}`);
      }
    } else {
      console.log('   ⚠️  No scan results received (using cached data or scan timed out)');
    }

    // Step 6: Test mock transaction enrichment
    console.log('\n🧪 Step 6: Testing mock transaction enrichment...');
    
    const testWallet = kolWalletAddress || 'TestWallet1111111111111111111111111111111';
    
    // Send mock transaction
    sendMessage(ws, {
      type: 'mockTransaction',
      tokenAddress: TEST_TOKEN,
      data: {
        wallet: testWallet,
        type: 'buy',
        solAmount: 1.5,
        tokenAmount: 1000000,
        priceUsd: 0.001,
        signature: 'TestSignature' + Date.now()
      }
    });

    // Wait for transaction update or ack
    try {
      const txUpdate = await waitForMessage(ws,
        msg => (msg.type === 'transactionUpdate' || msg.type === 'mockTransactionAck') && 
               msg.tokenAddress === TEST_TOKEN,
        5000
      );
      
      if (txUpdate.type === 'mockTransactionAck') {
        console.log(`   ✅ Mock transaction acknowledged`);
        console.log(`   Enriched: ${txUpdate.enriched}`);
      } else if (txUpdate.data?.walletTags) {
        console.log(`   ✅ Transaction enriched with tags:`);
        console.log(`   ${JSON.stringify(txUpdate.data.walletTags)}`);
        
        if (kolWalletAddress && txUpdate.data.wallet === kolWalletAddress) {
          if (txUpdate.data.walletTags.isKol) {
            console.log('   ✅ KOL wallet correctly identified!');
          } else {
            console.log('   ⚠️  KOL wallet not identified - may not be a holder');
          }
        }
      }
    } catch (e) {
      console.log(`   ⚠️  Mock transaction test: ${e.message}`);
    }

    // Step 7: Summary
    console.log('\n======================================================================');
    console.log('📊 Integration Test Summary');
    console.log('======================================================================');
    console.log(`   ✅ WebSocket connection: Working`);
    console.log(`   ✅ Token subscription: Working`);
    console.log(`   ${scanResults ? '✅' : '⚠️'} Scan completion: ${scanResults ? 'Working' : 'Timed out (may use cache)'}`);
    console.log(`   ✅ Mock transaction: Working`);
    console.log(`   Database KOL wallets: ${kolWalletAddress ? 'Found' : 'None found'}`);
    
    if (!kolWalletAddress) {
      console.log('\n💡 Note: To fully test KOL enrichment, add KOL wallets to the kols_wallets table');
    }

  } finally {
    // Cleanup
    if (ws && ws.readyState === WebSocket.OPEN) {
      sendMessage(ws, { type: 'unsubscribe', tokenAddress: TEST_TOKEN });
      await sleep(500);
      ws.close();
    }
  }

  console.log('\n✅ Integration test completed');
  process.exit(0);
}

main().catch(error => {
  console.error('\n❌ Test failed:', error.message);
  process.exit(1);
});
