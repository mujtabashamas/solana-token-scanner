/**
 * Unit tests for Scanner Realtime Bridge Service
 * 
 * Tests bi-directional integration between scanner data and real-time WebSocket updates
 * 
 * Run with: node test/scanner-realtime-bridge.test.js
 */

const { 
  ScannerRealtimeBridgeService, 
  WalletFlags, 
  BRIDGE_CONFIG 
} = require("../src/services/scanner-realtime-bridge.service");

// ============================================================================
// SIMPLE TEST FRAMEWORK
// ============================================================================

let testsPassed = 0;
let testsFailed = 0;
let currentDescribe = "";

function describe(name, fn) {
  currentDescribe = name;
  console.log(`\n📦 ${name}`);
  fn();
}

function test(name, fn) {
  try {
    fn();
    console.log(`  ✅ ${name}`);
    testsPassed++;
  } catch (error) {
    console.log(`  ❌ ${name}`);
    console.log(`     Error: ${error.message}`);
    testsFailed++;
  }
}

function expect(actual) {
  return {
    toBe(expected) {
      if (actual !== expected) {
        throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
      }
    },
    toBeNull() {
      if (actual !== null) {
        throw new Error(`Expected null, got ${JSON.stringify(actual)}`);
      }
    },
    not: {
      toBeNull() {
        if (actual === null) {
          throw new Error(`Expected not null, got null`);
        }
      },
    },
    toBeGreaterThan(expected) {
      if (!(actual > expected)) {
        throw new Error(`Expected ${actual} to be greater than ${expected}`);
      }
    },
    toHaveProperty(prop) {
      if (!(prop in actual)) {
        throw new Error(`Expected object to have property "${prop}"`);
      }
    },
  };
}

// ============================================================================
// TEST DATA
// ============================================================================

const mockScanData = {
  bundle_data: {
    pools: [{
      snipers: [
        { wallet: "SNIPER_WALLET_1", delayMs: 150, amount: 1000, holdingPct: 2.5 },
        { wallet: "SNIPER_WALLET_2", delayMs: 200, amount: 500, holdingPct: 1.0 },
      ],
      insiders: [
        { wallet: "INSIDER_WALLET_1", holdingPct: 5.0, amount: 5000 },
      ],
    }],
  },
  whale_wallets: {
    wallets: [
      { address: "WHALE_WALLET_1", balance: 100000, percentage: 10 },
      { address: "WHALE_WALLET_2", balance: 50000, percentage: 5 },
    ],
  },
  fresh_wallets: {
    wallets: [
      { address: "FRESH_WALLET_1", walletAge: 2, tokenAge: 1 },
    ],
  },
  kol_wallets: {
    wallets: [
      { address: "KOL_WALLET_1", name: "Famous Trader", followers: 50000 },
    ],
  },
  top_holder_wallets: {
    wallets: [
      { address: "TOP_HOLDER_1", balance: 200000, percentage: 20 },
      { address: "TOP_HOLDER_2", balance: 100000, percentage: 10 },
      { address: "WHALE_WALLET_1", balance: 100000, percentage: 10 }, // Also a whale
    ],
  },
  tracked_wallets: {
    wallets: [
      { address: "TRACKED_WALLET_1", label: "My Wallet" },
    ],
  },
  dev_history: {
    devWallet: "DEV_WALLET_1",
  },
  early_buyers: {
    wallets: [
      { address: "EARLY_BUYER_1", blockNumber: 5, delayMs: 2500 },
      { address: "SNIPER_WALLET_1", blockNumber: 3, delayMs: 1500 }, // Also a sniper
    ],
  },
};

const TOKEN_ADDRESS = "TEST_TOKEN_123";

// ============================================================================
// TESTS
// ============================================================================

// Create a fresh bridge for each describe block
let bridge;

describe("ScannerRealtimeBridgeService", () => {
  
  // --------------------------------------------------------------------------
  // buildWalletIndex Tests
  // --------------------------------------------------------------------------
  
  describe("buildWalletIndex", () => {
    test("should extract snipers from bundle_data", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "SNIPER_WALLET_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isSniper).toBe(true);
      expect(walletData.metadata.sniperDelayMs).toBe(150);
      bridge.stopCleanupTask();
    });
    
    test("should extract insiders from bundle_data", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "INSIDER_WALLET_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isInsider).toBe(true);
      expect(walletData.metadata.insiderHoldingPct).toBe(5.0);
      bridge.stopCleanupTask();
    });
    
    test("should extract whale wallets", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "WHALE_WALLET_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isWhale).toBe(true);
      expect(walletData.metadata.whalePct).toBe(10);
      bridge.stopCleanupTask();
    });
    
    test("should extract fresh wallets", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "FRESH_WALLET_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isFresh).toBe(true);
      expect(walletData.metadata.walletAgeDays).toBe(2);
      bridge.stopCleanupTask();
    });
    
    test("should extract KOL wallets", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "KOL_WALLET_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isKol).toBe(true);
      expect(walletData.metadata.kolName).toBe("Famous Trader");
      expect(walletData.metadata.kolFollowers).toBe(50000);
      bridge.stopCleanupTask();
    });
    
    test("should extract top holders with rank", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "TOP_HOLDER_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isTopHolder).toBe(true);
      expect(walletData.metadata.topHolderRank).toBe(1);
      bridge.stopCleanupTask();
    });
    
    test("should extract tracked wallets", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "TRACKED_WALLET_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isTracked).toBe(true);
      expect(walletData.metadata.trackedLabel).toBe("My Wallet");
      bridge.stopCleanupTask();
    });
    
    test("should extract dev wallet", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "DEV_WALLET_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isDev).toBe(true);
      bridge.stopCleanupTask();
    });
    
    test("should extract early buyers", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "EARLY_BUYER_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isEarlyBuyer).toBe(true);
      expect(walletData.metadata.earlyBuyerBlock).toBe(5);
      bridge.stopCleanupTask();
    });
    
    test("should combine multiple flags for same wallet", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      // SNIPER_WALLET_1 is both a sniper and an early buyer
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "SNIPER_WALLET_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isSniper).toBe(true);
      expect(walletData.tags.isEarlyBuyer).toBe(true);
      
      // WHALE_WALLET_1 is both a whale and a top holder
      const whaleData = bridge.getWalletData(TOKEN_ADDRESS, "WHALE_WALLET_1");
      expect(whaleData.tags.isWhale).toBe(true);
      expect(whaleData.tags.isTopHolder).toBe(true);
      bridge.stopCleanupTask();
    });
  });
  
  // --------------------------------------------------------------------------
  // enrichTransaction Tests
  // --------------------------------------------------------------------------
  
  describe("enrichTransaction", () => {
    test("should enrich transaction with known sniper wallet", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const tx = {
        wallet: "SNIPER_WALLET_1",
        type: "buy",
        tokenAmount: 1000,
        solAmount: 0.5,
      };
      
      const enriched = bridge.enrichTransaction(TOKEN_ADDRESS, tx);
      
      expect(enriched.walletTags).not.toBeNull();
      expect(enriched.walletTags.isSniper).toBe(true);
      expect(enriched.walletTags.isEarlyBuyer).toBe(true); // Also early buyer
      expect(enriched.enrichmentStatus).toBe("enriched");
      expect(enriched.walletContext.sniperDelayMs).toBe(150);
      bridge.stopCleanupTask();
    });
    
    test("should return null tags for unknown wallet", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const tx = {
        wallet: "UNKNOWN_WALLET",
        type: "buy",
        tokenAmount: 1000,
        solAmount: 0.5,
      };
      
      const enriched = bridge.enrichTransaction(TOKEN_ADDRESS, tx);
      
      expect(enriched.walletTags).toBeNull();
      expect(enriched.enrichmentStatus).toBe("unknown_wallet");
      bridge.stopCleanupTask();
    });
    
    test("should return pending_scan status for unindexed token", () => {
      bridge = new ScannerRealtimeBridgeService();
      
      const tx = {
        wallet: "SNIPER_WALLET_1",
        type: "buy",
        tokenAmount: 1000,
        solAmount: 0.5,
      };
      
      const enriched = bridge.enrichTransaction("UNKNOWN_TOKEN", tx);
      
      expect(enriched.walletTags).toBeNull();
      expect(enriched.enrichmentStatus).toBe("pending_scan");
      bridge.stopCleanupTask();
    });
    
    test("should include all 9 wallet tags", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const tx = {
        wallet: "SNIPER_WALLET_1",
        type: "buy",
        tokenAmount: 1000,
        solAmount: 0.5,
      };
      
      const enriched = bridge.enrichTransaction(TOKEN_ADDRESS, tx);
      
      expect(enriched.walletTags).toHaveProperty("isSniper");
      expect(enriched.walletTags).toHaveProperty("isInsider");
      expect(enriched.walletTags).toHaveProperty("isWhale");
      expect(enriched.walletTags).toHaveProperty("isFresh");
      expect(enriched.walletTags).toHaveProperty("isKol");
      expect(enriched.walletTags).toHaveProperty("isTopHolder");
      expect(enriched.walletTags).toHaveProperty("isTracked");
      expect(enriched.walletTags).toHaveProperty("isDev");
      expect(enriched.walletTags).toHaveProperty("isEarlyBuyer");
      bridge.stopCleanupTask();
    });
  });
  
  // --------------------------------------------------------------------------
  // handleLiveSniperUpdate Tests
  // --------------------------------------------------------------------------
  
  describe("handleLiveSniperUpdate", () => {
    test("should add new snipers to existing index", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const newSnipers = [
        { wallet: "NEW_SNIPER_1", delayMs: 100, amount: 2000 },
        { wallet: "NEW_SNIPER_2", delayMs: 120, amount: 1500 },
      ];
      
      bridge.handleLiveSniperUpdate(TOKEN_ADDRESS, newSnipers);
      
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "NEW_SNIPER_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isSniper).toBe(true);
      expect(walletData.metadata.sniperDelayMs).toBe(100);
      bridge.stopCleanupTask();
    });
    
    test("should create index if none exists", () => {
      bridge = new ScannerRealtimeBridgeService();
      
      const newSnipers = [
        { wallet: "NEW_SNIPER_1", delayMs: 100, amount: 2000 },
      ];
      
      bridge.handleLiveSniperUpdate("NEW_TOKEN", newSnipers);
      
      expect(bridge.hasIndex("NEW_TOKEN")).toBe(true);
      const walletData = bridge.getWalletData("NEW_TOKEN", "NEW_SNIPER_1");
      expect(walletData.tags.isSniper).toBe(true);
      bridge.stopCleanupTask();
    });
    
    test("should update stats", () => {
      bridge = new ScannerRealtimeBridgeService();
      const initialStats = bridge.getStats();
      
      bridge.handleLiveSniperUpdate(TOKEN_ADDRESS, [
        { wallet: "NEW_SNIPER_1", delayMs: 100, amount: 2000 },
      ]);
      
      const newStats = bridge.getStats();
      expect(newStats.snipersAdded).toBe(initialStats.snipersAdded + 1);
      bridge.stopCleanupTask();
    });
  });
  
  // --------------------------------------------------------------------------
  // handleLiveInsiderUpdate Tests
  // --------------------------------------------------------------------------
  
  describe("handleLiveInsiderUpdate", () => {
    test("should add new insiders to existing index", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const newInsiders = [
        { wallet: "NEW_INSIDER_1", holdingPct: 3.0, amount: 3000 },
      ];
      
      bridge.handleLiveInsiderUpdate(TOKEN_ADDRESS, newInsiders);
      
      const walletData = bridge.getWalletData(TOKEN_ADDRESS, "NEW_INSIDER_1");
      expect(walletData).not.toBeNull();
      expect(walletData.tags.isInsider).toBe(true);
      bridge.stopCleanupTask();
    });
  });
  
  // --------------------------------------------------------------------------
  // handleHoldersUpdate Tests
  // --------------------------------------------------------------------------
  
  describe("handleHoldersUpdate", () => {
    test("should update top holder rankings", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      // New holders data - different ranking
      const newHolders = [
        { wallet: "NEW_TOP_1", balance: 300000, percentage: 30 },
        { wallet: "TOP_HOLDER_1", balance: 200000, percentage: 20 },
        { wallet: "WHALE_WALLET_2", balance: 150000, percentage: 15 },
      ];
      
      bridge.handleHoldersUpdate(TOKEN_ADDRESS, newHolders);
      
      // New top holder should be #1
      const newTop = bridge.getWalletData(TOKEN_ADDRESS, "NEW_TOP_1");
      expect(newTop).not.toBeNull();
      expect(newTop.tags.isTopHolder).toBe(true);
      expect(newTop.metadata.topHolderRank).toBe(1);
      
      // Old top holder should now be #2
      const oldTop = bridge.getWalletData(TOKEN_ADDRESS, "TOP_HOLDER_1");
      expect(oldTop.metadata.topHolderRank).toBe(2);
      bridge.stopCleanupTask();
    });
    
    test("should remove top holder flag from demoted wallets", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      // Only include one holder - others should lose TOP_HOLDER flag
      const newHolders = [
        { wallet: "NEW_TOP_ONLY", balance: 500000, percentage: 50 },
      ];
      
      bridge.handleHoldersUpdate(TOKEN_ADDRESS, newHolders);
      
      // New wallet should be top holder
      const newTop = bridge.getWalletData(TOKEN_ADDRESS, "NEW_TOP_ONLY");
      expect(newTop.tags.isTopHolder).toBe(true);
      
      // Old top holder should still exist (with other flags) but not be TOP_HOLDER
      const oldTop = bridge.getWalletData(TOKEN_ADDRESS, "TOP_HOLDER_1");
      expect(oldTop.tags.isTopHolder).toBe(false);
      expect(oldTop.metadata.topHolderRank).toBeNull();
      bridge.stopCleanupTask();
    });
  });
  
  // --------------------------------------------------------------------------
  // clearTokenIndex Tests
  // --------------------------------------------------------------------------
  
  describe("clearTokenIndex", () => {
    test("should remove token index", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      expect(bridge.hasIndex(TOKEN_ADDRESS)).toBe(true);
      
      bridge.clearTokenIndex(TOKEN_ADDRESS);
      
      expect(bridge.hasIndex(TOKEN_ADDRESS)).toBe(false);
      bridge.stopCleanupTask();
    });
  });
  
  // --------------------------------------------------------------------------
  // isLargeTrade Tests
  // --------------------------------------------------------------------------
  
  describe("isLargeTrade", () => {
    test("should detect large trade by USD value", () => {
      bridge = new ScannerRealtimeBridgeService();
      
      const tx = {
        tokenAmount: 1000,
        solAmount: 10,
        solPriceUsd: 200, // $2000 trade
      };
      
      const isLarge = bridge.isLargeTrade(tx, TOKEN_ADDRESS);
      expect(isLarge).toBe(true);
      bridge.stopCleanupTask();
    });
    
    test("should not flag small trades", () => {
      bridge = new ScannerRealtimeBridgeService();
      
      const tx = {
        tokenAmount: 100,
        solAmount: 0.1,
        solPriceUsd: 200, // $20 trade
      };
      
      const isLarge = bridge.isLargeTrade(tx, TOKEN_ADDRESS);
      expect(isLarge).toBe(false);
      bridge.stopCleanupTask();
    });
    
    test("should detect large trade by percentage of supply", () => {
      bridge = new ScannerRealtimeBridgeService();
      // Set up token data with total supply
      bridge.updateTokenData(TOKEN_ADDRESS, { totalSupply: 1000000 });
      
      const tx = {
        tokenAmount: 10000, // 1% of supply
        solAmount: 0.01,
        solPriceUsd: 0, // Low USD value
      };
      
      const isLarge = bridge.isLargeTrade(tx, TOKEN_ADDRESS);
      expect(isLarge).toBe(true);
      bridge.stopCleanupTask();
    });
  });
  
  // --------------------------------------------------------------------------
  // getStats Tests
  // --------------------------------------------------------------------------
  
  describe("getStats", () => {
    test("should return statistics", () => {
      bridge = new ScannerRealtimeBridgeService();
      bridge.buildWalletIndex(TOKEN_ADDRESS, mockScanData);
      
      const stats = bridge.getStats();
      
      expect(stats.indexedTokens).toBe(1);
      expect(stats.totalIndexedWallets).toBeGreaterThan(0);
      expect(stats.indexBuilds).toBe(1);
      bridge.stopCleanupTask();
    });
  });
});

// ============================================================================
// WALLET FLAGS TESTS
// ============================================================================

describe("WalletFlags", () => {
  test("should have unique bit values", () => {
    const flags = Object.values(WalletFlags);
    const uniqueFlags = new Set(flags);
    expect(uniqueFlags.size).toBe(flags.length);
  });
  
  test("should allow combining multiple flags", () => {
    const combined = WalletFlags.SNIPER | WalletFlags.INSIDER | WalletFlags.WHALE;
    
    expect(!!(combined & WalletFlags.SNIPER)).toBe(true);
    expect(!!(combined & WalletFlags.INSIDER)).toBe(true);
    expect(!!(combined & WalletFlags.WHALE)).toBe(true);
    expect(!!(combined & WalletFlags.FRESH)).toBe(false);
  });
  
  test("should allow removing a flag", () => {
    let flags = WalletFlags.SNIPER | WalletFlags.WHALE;
    
    // Remove WHALE flag
    flags = flags & ~WalletFlags.WHALE;
    
    expect(!!(flags & WalletFlags.SNIPER)).toBe(true);
    expect(!!(flags & WalletFlags.WHALE)).toBe(false);
  });
});

// ============================================================================
// RUN TESTS
// ============================================================================

console.log("\n" + "=".repeat(60));
console.log("TEST SUMMARY");
console.log("=".repeat(60));
console.log(`✅ Passed: ${testsPassed}`);
console.log(`❌ Failed: ${testsFailed}`);
console.log(`📊 Total:  ${testsPassed + testsFailed}`);
console.log("=".repeat(60));

if (testsFailed > 0) {
  process.exit(1);
} else {
  console.log("\n🎉 All tests passed!\n");
  process.exit(0);
}