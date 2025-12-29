/**
 * Token Data App - Main Entry Point
 * 
 * This is the main entry point for the token data application.
 * Routes are organized in separate modules under src/routes/
 */

const express = require("express");
const cors = require("cors");
const { connectPostgres } = require("./src/services/postgres.service");
const CONFIG = require("./src/config");
const { initializeWebSocket } = require("./src/services/websocket.service");
const tokenScanner = require("./src/services/token-scanner.service");
const scanCacheManager = require("./src/services/scan-cache-manager.service");
const { scannerRealtimeBridge } = require("./src/services/scanner-realtime-bridge.service");
const watchlistManager = require("./src/services/watchlist-manager.service");
const NATS = require("./src/services/nats.service");
const { initializeNatsSubscriptions } = require("./src/services/nats-handlers.service");

// Import route modules
const {
  healthRoutes,
  chartRoutes,
  scannerRoutes,
  tokenRoutes,
} = require("./src/routes");

// Import middleware
const { errorHandler, notFoundHandler } = require("./src/middleware");

// ============================================================================
// EXPRESS APP SETUP
// ============================================================================

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// ============================================================================
// ROUTE MOUNTING
// ============================================================================

// Health & WebSocket stats routes (mounted at root)
app.use(healthRoutes);

// Chart routes: /api/chart/*
app.use("/api/chart", chartRoutes);

// Scanner routes: /api/scanner/*
app.use("/api/scanner", scannerRoutes);

// Token routes: /api/token/*
app.use("/api/token", tokenRoutes);

// 404 handler for undefined routes
app.use(notFoundHandler);

// Global error handler (must be last)
app.use(errorHandler);

// ============================================================================
// SERVICE INITIALIZATION
// ============================================================================

const startService = async () => {
  try {
    // Connect to NATS
    await NATS.connectNats();
    console.log(`[${CONFIG.APP.NAME}] - NATS Connected`);

    // Connect to PostgreSQL
    await connectPostgres();
    console.log(`[${CONFIG.APP.NAME}] - PostgreSQL Connected`);

    // Initialize watchlist manager (subscribe to all user watchlists)
    await watchlistManager.initialize();
    console.log(`[${CONFIG.APP.NAME}] - Watchlist manager initialized`);

    // Initialize scanner bridge (for transaction enrichment)
    scannerRealtimeBridge.initialize(scanCacheManager);
    console.log(`[${CONFIG.APP.NAME}] - Scanner realtime bridge initialized`);

    // Initialize all NATS subscriptions
    await initializeNatsSubscriptions();
    console.log(`[${CONFIG.APP.NAME}] - NATS subscriptions initialized`);

    // ========================================================================
    // START SERVER
    // ========================================================================

    const server = app.listen(CONFIG.PORT || 3000, () => {
      console.log(
        `[${CONFIG.APP.NAME}] - Express Server listening on port ${CONFIG.PORT || 3000}`
      );
    });

    // Initialize WebSocket service
    await initializeWebSocket(server);
    console.log(`[${CONFIG.APP.NAME}] - WebSocket Server initialized on /ws`);

    // Initialize reactive scanning (auto-scan on data changes)
    tokenScanner.initializeReactiveScanning();
    console.log(`[${CONFIG.APP.NAME}] - Reactive scanning initialized`);

    console.log(`[${CONFIG.APP.NAME}] - App Service Running`);
  } catch (error) {
    console.error(`[${CONFIG.APP.NAME}] - Initialization Error:`, error);
    process.exit(1);
  }
};

// ============================================================================
// PROCESS EVENT HANDLERS
// ============================================================================

process.on("unhandledRejection", (err) => {
  console.error("Unhandled Rejection:", err);
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
  process.exit(1);
});

// Graceful shutdown
const gracefulShutdown = async (signal) => {
  console.log(`[${CONFIG.APP.NAME}] - Received ${signal}, shutting down gracefully`);

  try {
    // Cleanup reactive scanning
    tokenScanner.cleanupReactiveScanning();
    console.log(`[${CONFIG.APP.NAME}] - Reactive scanning cleaned up`);

    // Cleanup scanner bridge
    scannerRealtimeBridge.stopCleanupTask();
    console.log(`[${CONFIG.APP.NAME}] - Scanner bridge cleaned up`);

    console.log(`[${CONFIG.APP.NAME}] - Shutdown initiated`);
  } catch (error) {
    console.error(`[${CONFIG.APP.NAME}] - Error during shutdown:`, error);
  }

  process.exit(0);
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

// ============================================================================
// START APPLICATION
// ============================================================================

startService();
