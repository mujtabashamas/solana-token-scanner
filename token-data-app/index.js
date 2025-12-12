const express = require("express");
const cors = require("cors");
const { connectPostgres } = require("./src/services/postgres.service");
const CONFIG = require("./src/config");
const {
  initializeWebSocket,
  getConnectedClientsCount,
  getWebSocketStats,
} = require("./src/services/websocket.service");
const { H } = require("./src/utils/highlight");
const tokenService = require("./src/services/token.service");
const watchlistManager = require("./src/services/watchlist-manager.service");
const holdersCacheManager = require("./src/services/holders-cache-manager.service");
const chartCacheManager = require("./src/services/chart-cache-manager.service");
const tokenScanner = require("./src/services/token-scanner.service");
const scannerMetrics = require("./src/services/scanner-metrics.service");
const scanCacheManager = require("./src/services/scan-cache-manager.service");
const periodicTokenDataService = require("./src/services/periodic-token-data.service");
const { scannerRealtimeBridge } = require("./src/services/scanner-realtime-bridge.service");
const NATS = require("./src/services/nats.service");
const SUBJECTS = require("./src/config/subjects");

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Health check endpoint
app.get("/health", (req, res) => {
  const scannerHealth = scannerMetrics.getHealthCheck();
  res.json({
    status: "healthy",
    service: "Token Scanner Service",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    scanner: {
      status: scannerHealth.status,
      activeScans: scannerHealth.activeScans,
      cacheHitRate: scannerHealth.cacheHitRate,
    },
  });
});

// WebSocket info endpoint
app.get("/api/websocket/info", (req, res) => {
  res.json({
    endpoint: `ws://localhost:3000/ws`,
    protocol: "WebSocket",
    connectedClients: getConnectedClientsCount(),
    message: "Connect to this endpoint for real-time token page data",
  });
});

// WebSocket statistics endpoint
app.get("/api/websocket/stats", (req, res) => {
  try {
    const stats = getWebSocketStats();
    res.json({
      statusCode: 200,
      data: stats,
      message: "WebSocket statistics retrieved successfully",
    });
  } catch (error) {
    console.error("[API] Error getting WebSocket stats:", error);
    res.status(500).json({
      statusCode: 500,
      message: "Failed to get WebSocket statistics",
      error: error.message,
    });
  }
});

// Chart API endpoints for frontend integration
app.get("/api/chart/:tokenAddress", async (req, res) => {
  try {
    const { tokenAddress } = req.params;
    const {
      type,
      time_from,
      time_to,
      marketCap,
      removeOutliers,
      dynamicPools,
      timezone,
      fastCache,
    } = req.query;

    const chartResult = await tokenService.getTokenChartData(
      tokenAddress,
      null,
      {
        type,
        time_from: time_from ? parseInt(time_from) : undefined,
        time_to: time_to ? parseInt(time_to) : undefined,
        marketCap: marketCap === "true",
        removeOutliers: removeOutliers !== "false",
        dynamicPools: dynamicPools !== "false",
        timezone,
        fastCache: fastCache === "true",
      }
    );

    if (chartResult.status) {
      res.json({
        status: true,
        data: chartResult.data,
        message: chartResult.message,
      });
    } else {
      res.status(400).json({
        status: false,
        message: chartResult.message,
        error: chartResult.error,
      });
    }
  } catch (error) {
    console.error("[API] Error getting chart data:", error);
    res.status(500).json({
      status: false,
      message: "Failed to get chart data",
      error: error.message,
    });
  }
});

// Chart API with specific pool
app.get("/api/chart/:tokenAddress/:poolId", async (req, res) => {
  try {
    const { tokenAddress, poolId } = req.params;
    const {
      type,
      time_from,
      time_to,
      marketCap,
      removeOutliers,
      timezone,
      fastCache,
    } = req.query;

    const chartResult = await tokenService.getTokenChartData(
      tokenAddress,
      poolId,
      {
        type,
        time_from: time_from ? parseInt(time_from) : undefined,
        time_to: time_to ? parseInt(time_to) : undefined,
        marketCap: marketCap === "true",
        removeOutliers: removeOutliers !== "false",
        timezone,
        fastCache: fastCache === "true",
      }
    );

    if (chartResult.status) {
      res.json({
        status: true,
        data: chartResult.data,
        message: chartResult.message,
      });
    } else {
      res.status(400).json({
        status: false,
        message: chartResult.message,
        error: chartResult.error,
      });
    }
  } catch (error) {
    console.error("[API] Error getting chart data:", error);
    res.status(500).json({
      status: false,
      message: "Failed to get chart data",
      error: error.message,
    });
  }
});

// Market cap chart endpoint
app.get("/api/chart/:tokenAddress/marketcap", async (req, res) => {
  try {
    const { tokenAddress } = req.params;
    const { type, time_from, time_to, timezone, fastCache } = req.query;

    const chartResult = await tokenService.getTokenMarketCapChart(
      tokenAddress,
      null,
      {
        type,
        time_from: time_from ? parseInt(time_from) : undefined,
        time_to: time_to ? parseInt(time_to) : undefined,
        timezone,
        fastCache: fastCache === "true",
      }
    );

    if (chartResult.status) {
      res.json({
        status: true,
        data: chartResult.data,
        message: chartResult.message,
      });
    } else {
      res.status(400).json({
        status: false,
        message: chartResult.message,
        error: chartResult.error,
      });
    }
  } catch (error) {
    console.error("[API] Error getting market cap chart data:", error);
    res.status(500).json({
      status: false,
      message: "Failed to get market cap chart data",
      error: error.message,
    });
  }
});

// Holders chart endpoint (with intelligent caching)
app.get("/api/chart/:tokenAddress/holders", async (req, res) => {
  try {
    const { tokenAddress } = req.params;
    const { force } = req.query; // Optional: force refresh

    // Use cache manager for intelligent caching
    const chartResult = await holdersCacheManager.getHoldersChartData(
      tokenAddress,
      force === "true"
    );

    if (chartResult.error) {
      res.status(400).json({
        status: false,
        message: chartResult.message,
        error: chartResult.error,
      });
    } else {
      res.json({
        status: true,
        data: chartResult.data,
        message: chartResult.message,
        cached: chartResult.cached,
        stale: chartResult.stale,
        cacheAge: chartResult.cacheAge,
      });
    }
  } catch (error) {
    console.error("[API] Error getting holders chart data:", error);
    res.status(500).json({
      status: false,
      message: "Failed to get holders chart data",
      error: error.message,
    });
  }
});

// Token Scanner API endpoints
app.post("/api/scanner/scan", async (req, res) => {
  try {
    const { tokenAddress, options = {} } = req.body;

    if (!tokenAddress) {
      return res.status(400).json({
        status: false,
        message: "tokenAddress is required",
      });
    }

    const result = await tokenScanner.scanToken(tokenAddress, options);
    res.json(result);
  } catch (error) {
    console.error("[API] Error scanning token:", error);
    res.status(500).json({
      status: false,
      message: "Failed to scan token",
      error: error.message,
    });
  }
});

app.post("/api/scanner/scan-multiple", async (req, res) => {
  try {
    const { tokenAddresses, options = {} } = req.body;

    if (!tokenAddresses || !Array.isArray(tokenAddresses)) {
      return res.status(400).json({
        status: false,
        message: "tokenAddresses array is required",
      });
    }

    const result = await tokenScanner.scanMultipleTokens(
      tokenAddresses,
      options
    );
    res.json(result);
  } catch (error) {
    console.error("[API] Error scanning multiple tokens:", error);
    res.status(500).json({
      status: false,
      message: "Failed to scan tokens",
      error: error.message,
    });
  }
});

app.get("/api/scanner/results/:tokenAddress", async (req, res) => {
  try {
    const { tokenAddress } = req.params;
    const results = await tokenScanner.getScanResults(tokenAddress);

    if (!results) {
      return res.status(404).json({
        status: false,
        message: "Scan results not found",
      });
    }

    res.json({
      status: true,
      data: results,
    });
  } catch (error) {
    console.error("[API] Error getting scan results:", error);
    res.status(500).json({
      status: false,
      message: "Failed to get scan results",
      error: error.message,
    });
  }
});

app.get("/api/scanner/active", async (req, res) => {
  try {
    const activeScans = tokenScanner.getActiveScans();
    res.json({
      status: true,
      data: {
        activeScans,
        count: activeScans.length,
      },
    });
  } catch (error) {
    console.error("[API] Error getting active scans:", error);
    res.status(500).json({
      status: false,
      message: "Failed to get active scans",
      error: error.message,
    });
  }
});

// Scanner metrics endpoint
app.get("/api/scanner/metrics", (req, res) => {
  try {
    const metrics = scannerMetrics.getMetrics();
    res.json({
      status: true,
      data: metrics,
    });
  } catch (error) {
    console.error("[API] Error getting scanner metrics:", error);
    res.status(500).json({
      status: false,
      message: "Failed to get scanner metrics",
      error: error.message,
    });
  }
});

// Scanner health endpoint
app.get("/api/scanner/health", (req, res) => {
  try {
    const health = scannerMetrics.getHealthCheck();
    const statusCode = health.status === "healthy" ? 200 : 
                       health.status === "degraded" ? 200 : 503;
    res.status(statusCode).json({
      status: health.status === "healthy" || health.status === "degraded",
      data: health,
    });
  } catch (error) {
    console.error("[API] Error getting scanner health:", error);
    res.status(500).json({
      status: false,
      message: "Failed to get scanner health",
      error: error.message,
    });
  }
});

// Token info endpoint (for chart component to get pools)
app.get("/api/token/:tokenAddress/info", async (req, res) => {
  try {
    const { tokenAddress } = req.params;

    const tokenResult = await tokenService.fetchTokenData(tokenAddress, null);

    if (tokenResult.data) {
      res.json({
        status: true,
        data: tokenResult.data,
        message: tokenResult.message,
      });
    } else {
      res.status(400).json({
        status: false,
        message: tokenResult.message || "Failed to fetch token info",
        error: tokenResult.error,
      });
    }
  } catch (error) {
    console.error("[API] Error getting token info:", error);
    res.status(500).json({
      status: false,
      message: "Failed to get token info",
      error: error.message,
    });
  }
});

// OHLCV chart endpoint (with intelligent caching)
app.get("/api/chart/:tokenAddress/:poolId/ohlcv", async (req, res) => {
  try {
    const { tokenAddress, poolId } = req.params;
    const { type, time_from, time_to, force } = req.query;

    // Use cache manager for intelligent caching
    const params = {};
    if (time_from) params.time_from = parseInt(time_from);
    if (time_to) params.time_to = parseInt(time_to);

    const chartResult = await chartCacheManager.getChartData(
      tokenAddress,
      poolId,
      type || "1h",
      params,
      force === "true"
    );

    if (chartResult.error) {
      res.status(400).json({
        status: false,
        message: chartResult.message,
        error: chartResult.error,
      });
    } else {
      res.json({
        status: true,
        oclhv: chartResult.data,
        message: chartResult.message,
        cached: chartResult.cached,
        stale: chartResult.stale,
        cacheAge: chartResult.cacheAge,
      });
    }
  } catch (error) {
    console.error("[API] Error getting OHLCV chart data:", error);
    res.status(500).json({
      status: false,
      message: "Failed to get OHLCV chart data",
      error: error.message,
    });
  }
});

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

    // Initialize scanner realtime bridge (for transaction enrichment)
    scannerRealtimeBridge.initialize(scanCacheManager);
    console.log(`[${CONFIG.APP.NAME}] - Scanner realtime bridge initialized`);

    // Subscribe to NATS watchlist subjects
    await NATS.subscribe(
      SUBJECTS.WATCHLIST.UPDATE,
      "token-data-watchlist-update",
      async (data) => {
        return await watchlistManager.updateUserWatchlist(
          data.userId,
          data.tokens
        );
      },
      "APP"
    );
    console.log(
      `[${CONFIG.APP.NAME}] - Subscribed to watchlist update requests`
    );

    await NATS.subscribe(
      SUBJECTS.WATCHLIST.GET,
      "token-data-watchlist-get",
      async (data) => {
        return await watchlistManager.getUserWatchlist(data.userId);
      },
      "APP"
    );
    console.log(`[${CONFIG.APP.NAME}] - Subscribed to watchlist get requests`);

    // Subscribe to token scanner subjects
    await NATS.subscribe(
      SUBJECTS.TOKEN_SCANNER.SCAN_TOKEN,
      "token-scanner-scan",
      async (data) => {
        const { tokenAddress, options = {} } = data;
        return await tokenScanner.scanToken(tokenAddress, options);
      },
      "APP"
    );
    console.log(
      `[${CONFIG.APP.NAME}] - Subscribed to token scanner scan requests`
    );

    await NATS.subscribe(
      SUBJECTS.TOKEN_SCANNER.SCAN_MULTIPLE,
      "token-scanner-scan-multiple",
      async (data) => {
        const { tokenAddresses, options = {} } = data;
        return await tokenScanner.scanMultipleTokens(tokenAddresses, options);
      },
      "APP"
    );
    console.log(
      `[${CONFIG.APP.NAME}] - Subscribed to token scanner batch scan requests`
    );

    await NATS.subscribe(
      SUBJECTS.TOKEN_SCANNER.GET_SCAN_RESULTS,
      "token-scanner-get-results",
      async (data) => {
        const { tokenAddress } = data;
        return await tokenScanner.getScanResults(tokenAddress);
      },
      "APP"
    );
    console.log(
      `[${CONFIG.APP.NAME}] - Subscribed to token scanner get results requests`
    );

    // Subscribe to new token streams from manager to auto-start scanning
    await NATS.subscribe(
      SUBJECTS.MANAGER.LATEST,
      "token-scanner-auto-scan-latest",
      async (data) => {
        if (data && data.tokenAddress) {
          // Auto-start scan for new tokens
          tokenScanner
            .scanToken(data.tokenAddress, { skipIfActive: true })
            .catch((err) => {
              console.error(
                `[${CONFIG.APP.NAME}] - Auto-scan failed for ${data.tokenAddress}:`,
                err
              );
            });
        }
      },
      "APP"
    );
    console.log(
      `[${CONFIG.APP.NAME}] - Subscribed to latest token stream for auto-scanning`
    );

    // Start server directly with Express
    const server = app.listen(CONFIG.PORT || 3000, () => {
      console.log(
        `[${CONFIG.APP.NAME}] - Express Server listening on port ${
          CONFIG.PORT || 3000
        }`
      );
    });

    // Store server reference for graceful shutdown
    app.server = server;

    // Initialize WebSocket service
    await initializeWebSocket(server);
    console.log(`[${CONFIG.APP.NAME}] - WebSocket Server initialized on /ws`);

    console.log(`[${CONFIG.APP.NAME}] - App Service Running`);
  } catch (error) {
    // if (H && typeof H.captureException === "function") {
    //   H.captureException(error); // send error to Highlight
    // }
    console.error(`[${CONFIG.APP.NAME}] - Initialization Error:`, error);
    process.exit(1);
  }
};

// catch unhandled promise rejections & exceptions globally

process.on("unhandledRejection", (err) => {
  // if (H && typeof H.captureException === "function") {
  //   H.captureException(err);
  // }
  console.error("Unhandled Rejection:", err);
});

process.on("uncaughtException", (err) => {
  // if (H && typeof H.captureException === "function") {
  //   H.captureException(err);
  // }
  console.error("Uncaught Exception:", err);
  process.exit(1);
});

// Graceful shutdown
const gracefulShutdown = async (signal) => {
  console.log(
    `[${CONFIG.APP.NAME}] - Received ${signal}, shutting down gracefully`
  );

  try {
    // 1. Stop accepting new connections
    if (app.server) {
      console.log(`[${CONFIG.APP.NAME}] - Closing HTTP server...`);
      await new Promise((resolve) => app.server.close(resolve));
      console.log(`[${CONFIG.APP.NAME}] - HTTP server closed`);
    }

    // 2. Stop background services
    console.log(`[${CONFIG.APP.NAME}] - Stopping background services...`);
    scanCacheManager.stopBackgroundTasks();
    periodicTokenDataService.stop();
    scannerRealtimeBridge.stopCleanupTask();

    // 3. Close NATS connections
    console.log(`[${CONFIG.APP.NAME}] - Closing NATS connections...`);
    await NATS.closeConnections();

    // 4. Close database connection
    console.log(`[${CONFIG.APP.NAME}] - Closing database connection...`);
    const { AppDataSource } = require("./src/services/postgres.service");
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }

    console.log(`[${CONFIG.APP.NAME}] - Graceful shutdown complete`);
  } catch (error) {
    console.error(`[${CONFIG.APP.NAME}] - Error during shutdown:`, error);
  }

  process.exit(0);
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

// Start the application
startService();
