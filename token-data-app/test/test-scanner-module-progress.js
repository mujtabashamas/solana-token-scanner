/**
 * Token Scanner Module Progress Test
 * 
 * Tests the token scanner service by:
 * 1. Starting a token scan
 * 2. Polling via WebSocket for real-time module completion events
 * 3. Displaying status and data presence for each module as it completes
 * 4. No need to wait for full scan completion
 * 
 * This test focuses purely on scanner functionality without other dependencies.
 */

const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

// ============================================================================
// CONFIGURATION
// ============================================================================

const CONFIG = {
  API_BASE_URL: process.env.API_BASE_URL || 'http://localhost:3000',
  WS_URL: process.env.WS_URL || 'ws://localhost:3000/ws',

  // Test token address (replace with a real token for testing)
  TEST_TOKEN: process.env.TEST_TOKEN || '11111111111111111111111111111111',

  // Polling configuration
  POLL_INTERVAL: 500, // Poll every 500ms
  MAX_POLL_TIME: 120000, // Max 2 minutes

  // Module list to track
  MODULES: [
    'bundle-checker',
    'top-holders',
    'early-buyers',
    'dev-history',
    'similar-tokens',
    'fresh-wallets',
    'whale-wallets',
    'kol-wallets',
    'tracked-wallets'
  ]
};

// ============================================================================
// MODULE TRACKING STATE
// ============================================================================

class ModuleTracker {
  constructor() {
    this.modules = new Map();
    this.startTime = null;
    this.scanStatus = 'pending';
    this.moduleData = new Map(); // Store actual module data
    this.scanResults = null; // Store complete scan results

    // Initialize all modules as pending
    CONFIG.MODULES.forEach(module => {
      this.modules.set(module, {
        status: 'pending',
        hasData: false,
        duration: null,
        error: null,
        completedAt: null
      });
    });
  }

  updateModule(moduleName, data) {
    const module = this.modules.get(moduleName);
    if (!module) {
      console.warn(`Unknown module: ${moduleName}`);
      return;
    }

    module.status = data.success ? 'completed' : 'failed';
    module.hasData = data.success && data.resultKey;
    module.duration = data.duration;
    module.error = data.error || null;
    module.completedAt = new Date();

    this.printModuleStatus(moduleName, module);
  }

  updateScanStatus(status) {
    this.scanStatus = status;
    console.log(`\n${'='.repeat(70)}`);
    console.log(`📊 SCAN STATUS: ${status.toUpperCase()}`);
    console.log(`${'='.repeat(70)}\n`);
  }

  printModuleStatus(moduleName, module) {
    const statusIcon = module.status === 'completed' ? '✅' :
      module.status === 'failed' ? '❌' :
        '⏳';

    const dataIcon = module.hasData ? '📦' : '📭';

    const durationStr = module.duration ? `${module.duration}ms` : 'N/A';

    console.log(`${statusIcon} ${dataIcon} ${moduleName.padEnd(20)} | Status: ${module.status.padEnd(10)} | Duration: ${durationStr.padEnd(10)} ${module.error ? `| Error: ${module.error}` : ''}`);
  }

  printSummary() {
    console.log(`\n${'='.repeat(70)}`);
    console.log(`📋 SCAN SUMMARY`);
    console.log(`${'='.repeat(70)}`);

    const completed = Array.from(this.modules.values()).filter(m => m.status === 'completed').length;
    const failed = Array.from(this.modules.values()).filter(m => m.status === 'failed').length;
    const pending = Array.from(this.modules.values()).filter(m => m.status === 'pending').length;
    const withData = Array.from(this.modules.values()).filter(m => m.hasData).length;

    console.log(`Total Modules: ${this.modules.size}`);
    console.log(`✅ Completed: ${completed}`);
    console.log(`❌ Failed: ${failed}`);
    console.log(`⏳ Pending: ${pending}`);
    console.log(`📦 With Data: ${withData}`);

    if (this.startTime) {
      const totalDuration = Date.now() - this.startTime;
      console.log(`⏱️  Total Duration: ${totalDuration}ms`);
    }

    console.log(`${'='.repeat(70)}\n`);
  }

  printFullStatus() {
    console.log(`\n${'='.repeat(70)}`);
    console.log(`📊 MODULE STATUS (Real-time)`);
    console.log(`${'='.repeat(70)}`);

    this.modules.forEach((module, name) => {
      this.printModuleStatus(name, module);
    });

    console.log(`${'='.repeat(70)}\n`);
  }

  isComplete() {
    return Array.from(this.modules.values()).every(m =>
      m.status === 'completed' || m.status === 'failed'
    );
  }

  getProgress() {
    const total = this.modules.size;
    const done = Array.from(this.modules.values()).filter(m =>
      m.status === 'completed' || m.status === 'failed'
    ).length;

    return { done, total, percentage: Math.round((done / total) * 100) };
  }

  saveToFile(tokenAddress, outputDir = './test/data') {
    try {
      // Create output directory if it doesn't exist
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      // Prepare data to save
      const data = {
        tokenAddress,
        scanStatus: this.scanStatus,
        startTime: this.startTime,
        endTime: Date.now(),
        totalDuration: this.startTime ? Date.now() - this.startTime : null,
        modules: {},
        scanResults: this.scanResults,
        summary: {
          total: this.modules.size,
          completed: Array.from(this.modules.values()).filter(m => m.status === 'completed').length,
          failed: Array.from(this.modules.values()).filter(m => m.status === 'failed').length,
          pending: Array.from(this.modules.values()).filter(m => m.status === 'pending').length,
          withData: Array.from(this.modules.values()).filter(m => m.hasData).length,
        }
      };

      // Add module details
      this.modules.forEach((moduleInfo, moduleName) => {
        data.modules[moduleName] = {
          ...moduleInfo,
          data: this.moduleData.get(moduleName) || null
        };
      });

      // Generate filename with timestamp
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `scan-${tokenAddress.slice(0, 8)}-${timestamp}.json`;
      const filepath = path.join(outputDir, filename);

      // Write to file
      fs.writeFileSync(filepath, JSON.stringify(data, null, 2));

      console.log(`\n💾 Scan data saved to: ${filepath}`);
      return filepath;
    } catch (error) {
      console.error(`❌ Error saving scan data:`, error.message);
      return null;
    }
  }
}

// ============================================================================
// WEBSOCKET CLIENT
// ============================================================================

class ScannerWebSocketClient {
  constructor(tokenAddress) {
    this.tokenAddress = tokenAddress;
    this.ws = null;
    this.tracker = new ModuleTracker();
    this.connected = false;
    this.subscribed = false;
  }

  async connect() {
    return new Promise((resolve, reject) => {
      console.log(`🔌 Connecting to WebSocket: ${CONFIG.WS_URL}`);

      this.ws = new WebSocket(CONFIG.WS_URL);

      this.ws.on('open', () => {
        console.log('✅ WebSocket connected\n');
        this.connected = true;

        // Start ping interval to keep connection alive
        this.pingInterval = setInterval(() => {
          if (this.connected && this.ws.readyState === this.ws.OPEN) {
            this.ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 30000); // Ping every 30 seconds

        resolve();
      });

      this.ws.on('error', (error) => {
        console.error('❌ WebSocket error:', error.message);
        reject(error);
      });

      this.ws.on('close', () => {
        console.log('🔌 WebSocket disconnected');
        this.connected = false;
        if (this.pingInterval) {
          clearInterval(this.pingInterval);
        }
      });

      this.ws.on('message', (data) => {
        this.handleMessage(data);
      });

      // Timeout after 10 seconds
      setTimeout(() => {
        if (!this.connected) {
          reject(new Error('WebSocket connection timeout'));
        }
      }, 10000);
    });
  }

  subscribeToScanner() {
    if (!this.connected) {
      throw new Error('WebSocket not connected');
    }

    console.log(`📡 Subscribing to token: ${this.tokenAddress}\n`);

    // Subscribe to token (this will automatically trigger a scan if needed)
    this.ws.send(JSON.stringify({
      type: 'subscribe',
      tokenAddress: this.tokenAddress
    }));

    this.subscribed = true;
  }

  handleMessage(data) {
    try {
      const message = JSON.parse(data.toString());

      // Handle different message types
      switch (message.type) {
        case 'connection':
          console.log(`✅ ${message.message}\n`);
          break;

        case 'scanStatus':
          this.handleScanStatusUpdate(message);
          break;

        case 'scanProgress':
          this.handleModuleCompleted(message);
          break;

        case 'subscribed':
          console.log(`✅ Subscribed to token: ${message.tokenAddress?.slice(0, 8)}...\n`);
          break;

        case 'error':
          console.error(`❌ WebSocket error: ${message.message}`);
          break;

        default:
          // Ignore other message types (tokenUpdate, etc.)
          break;
      }
    } catch (error) {
      console.error('Error parsing WebSocket message:', error.message);
    }
  }

  handleScanStatusUpdate(message) {
    if (message.tokenAddress !== this.tokenAddress) {
      return;
    }

    this.tracker.updateScanStatus(message.status);

    // Store complete scan results
    if (message.scanResults) {
      this.tracker.scanResults = message.scanResults;
    }

    if (message.status === 'completed' || message.status === 'failed') {
      this.tracker.printSummary();
    }
  }

  handleModuleCompleted(message) {
    if (message.tokenAddress !== this.tokenAddress) {
      return;
    }

    // Convert message format to tracker format
    const moduleData = {
      success: message.status === 'completed',
      duration: message.duration,
      error: message.error,
      resultKey: message.resultKey
    };

    this.tracker.updateModule(message.module, moduleData);

    // Store the actual module data
    if (message.data) {
      this.tracker.moduleData.set(message.module, message.data);
    }

    // Print progress
    const progress = this.tracker.getProgress();
    console.log(`📊 Progress: ${progress.done}/${progress.total} (${progress.percentage}%)\n`);
  }

  disconnect() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
    }
    if (this.ws) {
      this.ws.close();
    }
  }

  async waitForCompletion(maxTime = CONFIG.MAX_POLL_TIME) {
    const startTime = Date.now();

    return new Promise((resolve) => {
      const checkInterval = setInterval(() => {
        const elapsed = Date.now() - startTime;

        if (this.tracker.isComplete()) {
          clearInterval(checkInterval);
          console.log('\n✅ All modules completed!');
          resolve(true);
        } else if (elapsed >= maxTime) {
          clearInterval(checkInterval);
          console.log('\n⏱️  Max poll time reached');
          this.tracker.printFullStatus();
          resolve(false);
        }
      }, 1000);
    });
  }
}

// ============================================================================
// NO API CALLS - ALL DATA COMES FROM WEBSOCKET
// ============================================================================

// ============================================================================
// MAIN TEST FUNCTION
// ============================================================================

async function runScannerTest(tokenAddress) {
  console.log(`\n${'='.repeat(70)}`);
  console.log(`🧪 TOKEN SCANNER MODULE PROGRESS TEST`);
  console.log(`${'='.repeat(70)}`);
  console.log(`Token: ${tokenAddress}`);
  console.log(`API: ${CONFIG.API_BASE_URL}`);
  console.log(`WebSocket: ${CONFIG.WS_URL}`);
  console.log(`${'='.repeat(70)}\n`);

  const wsClient = new ScannerWebSocketClient(tokenAddress);

  try {
    // Step 1: Connect to WebSocket
    await wsClient.connect();

    // Step 2: Subscribe to token (this will automatically trigger a scan)
    wsClient.tracker.startTime = Date.now();
    wsClient.subscribeToScanner();

    // Step 3: Wait for completion (or timeout)
    console.log(`⏳ Waiting for module completions...\n`);
    const completed = await wsClient.waitForCompletion();

    // Step 4: Print final summary
    wsClient.tracker.printSummary();

    // Step 5: Save scan data to file
    const savedFile = wsClient.tracker.saveToFile(tokenAddress);

    console.log(`\n${'='.repeat(70)}`);
    console.log(`✅ TEST COMPLETED`);
    if (savedFile) {
      console.log(`📁 Data saved: ${savedFile}`);
    }
    console.log(`${'='.repeat(70)}\n`);

    return completed;

  } catch (error) {
    console.error(`\n❌ TEST FAILED:`, error.message);
    console.error(error.stack);
    return false;
  } finally {
    // Cleanup
    wsClient.disconnect();
  }
}

// ============================================================================
// CLI INTERFACE
// ============================================================================

async function main() {
  const args = process.argv.slice(2);
  const tokenAddress = args[0] || CONFIG.TEST_TOKEN;

  if (!tokenAddress) {
    console.error('❌ Error: Token address is required');
    console.log('\nUsage: node test-scanner-module-progress.js <TOKEN_ADDRESS>');
    console.log('   or: TEST_TOKEN=<address> node test-scanner-module-progress.js');
    process.exit(1);
  }

  try {
    const success = await runScannerTest(tokenAddress);
    process.exit(success ? 0 : 1);
  } catch (error) {
    console.error('❌ Unhandled error:', error);
    process.exit(1);
  }
}

// ============================================================================
// RUN TEST
// ============================================================================

if (require.main === module) {
  main();
}

// ============================================================================
// EXPORTS (for programmatic use)
// ============================================================================

module.exports = {
  runScannerTest,
  ScannerWebSocketClient,
  ModuleTracker,
  CONFIG
};

