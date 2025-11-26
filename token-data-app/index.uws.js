const uWS = require("uWebSockets.js");
const { connectPostgres } = require("./src/services/postgres.service");
const CONFIG = require("./src/config");
const {
  initializeWebSocket,
  getConnectedClientsCount,
  getWebSocketStats,
} = require("./src/services/websocket.uws.service");
const { H } = require("./src/utils/highlight");
const tokenService = require("./src/services/token.service");
const watchlistManager = require("./src/services/watchlist-manager.service");
const holdersCacheManager = require("./src/services/holders-cache-manager.service");
const chartCacheManager = require("./src/services/chart-cache-manager.service");
const NATS = require("./src/services/nats.service");
const SUBJECTS = require("./src/config/subjects");

const PORT = 3000;
const HOST = "0.0.0.0";

function sendJSON(res, statusCode, data) {
  const statusText =
    { 200: "OK", 400: "Bad Request", 500: "Internal Server Error" }[
      statusCode
    ] || "OK";
  res.writeStatus(`${statusCode} ${statusText}`);
  res.writeHeader("Content-Type", "application/json");
  res.writeHeader("Access-Control-Allow-Origin", "*");
  res.end(JSON.stringify(data));
}

function createApp() {
  const app = uWS.App();

  app.get("/health", (res, req) => {
    res.cork(() => {
      sendJSON(res, 200, {
        status: "healthy",
        service: "Token Scanner Service",
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      });
    });
  });

  app.get("/api/websocket/info", (res, req) => {
    res.cork(() => {
      sendJSON(res, 200, {
        endpoint: `ws://localhost:${PORT}/ws`,
        protocol: "WebSocket (uWS)",
        connectedClients: getConnectedClientsCount(),
        message: "Connect to this endpoint for real-time token page data",
      });
    });
  });

  app.get("/api/websocket/stats", (res, req) => {
    res.onAborted(() => {});
    res.cork(() => {
      try {
        const stats = getWebSocketStats();
        sendJSON(res, 200, {
          statusCode: 200,
          data: stats,
          message: "WebSocket statistics retrieved successfully",
        });
      } catch (error) {
        console.error("[API] Error getting WebSocket stats:", error);
        sendJSON(res, 500, {
          statusCode: 500,
          message: "Failed to get WebSocket statistics",
          error: error.message,
        });
      }
    });
  });

  app.get("/api/chart/:tokenAddress", async (res, req) => {
    res.onAborted(() => {});
    const tokenAddress = req.getParameter(0);
    const queryString = req.getQuery();
    const queryParams = new URLSearchParams(queryString);

    try {
      const chartResult = await tokenService.getTokenChartData(
        tokenAddress,
        null,
        {
          type: queryParams.get("type"),
          time_from: queryParams.get("time_from")
            ? parseInt(queryParams.get("time_from"))
            : undefined,
          time_to: queryParams.get("time_to")
            ? parseInt(queryParams.get("time_to"))
            : undefined,
          marketCap: queryParams.get("marketCap") === "true",
          removeOutliers: queryParams.get("removeOutliers") !== "false",
          dynamicPools: queryParams.get("dynamicPools") !== "false",
          timezone: queryParams.get("timezone"),
          fastCache: queryParams.get("fastCache") === "true",
        }
      );

      res.cork(() => {
        sendJSON(res, chartResult.status ? 200 : 400, chartResult);
      });
    } catch (error) {
      console.error("[API] Error getting chart data:", error);
      res.cork(() => {
        sendJSON(res, 500, {
          status: false,
          message: "Failed to get chart data",
          error: error.message,
        });
      });
    }
  });

  app.get("/api/chart/:tokenAddress/:poolId", async (res, req) => {
    res.onAborted(() => {});
    const tokenAddress = req.getParameter(0);
    const poolId = req.getParameter(1);
    const queryString = req.getQuery();
    const queryParams = new URLSearchParams(queryString);

    try {
      const chartResult = await tokenService.getTokenChartData(
        tokenAddress,
        poolId,
        {
          type: queryParams.get("type"),
          time_from: queryParams.get("time_from")
            ? parseInt(queryParams.get("time_from"))
            : undefined,
          time_to: queryParams.get("time_to")
            ? parseInt(queryParams.get("time_to"))
            : undefined,
          marketCap: queryParams.get("marketCap") === "true",
          removeOutliers: queryParams.get("removeOutliers") !== "false",
          timezone: queryParams.get("timezone"),
          fastCache: queryParams.get("fastCache") === "true",
        }
      );

      res.cork(() => {
        sendJSON(res, chartResult.status ? 200 : 400, chartResult);
      });
    } catch (error) {
      console.error("[API] Error getting chart data:", error);
      res.cork(() => {
        sendJSON(res, 500, {
          status: false,
          message: "Failed to get chart data",
          error: error.message,
        });
      });
    }
  });

  app.get("/api/chart/:tokenAddress/marketcap", async (res, req) => {
    res.onAborted(() => {});
    const tokenAddress = req.getParameter(0);
    const queryString = req.getQuery();
    const queryParams = new URLSearchParams(queryString);

    try {
      const chartResult = await tokenService.getTokenMarketCapChart(
        tokenAddress,
        null,
        {
          type: queryParams.get("type"),
          time_from: queryParams.get("time_from")
            ? parseInt(queryParams.get("time_from"))
            : undefined,
          time_to: queryParams.get("time_to")
            ? parseInt(queryParams.get("time_to"))
            : undefined,
          timezone: queryParams.get("timezone"),
          fastCache: queryParams.get("fastCache") === "true",
        }
      );

      res.cork(() => {
        sendJSON(res, chartResult.status ? 200 : 400, chartResult);
      });
    } catch (error) {
      console.error("[API] Error getting market cap chart data:", error);
      res.cork(() => {
        sendJSON(res, 500, {
          status: false,
          message: "Failed to get market cap chart data",
          error: error.message,
        });
      });
    }
  });

  app.get("/api/chart/:tokenAddress/holders", async (res, req) => {
    res.onAborted(() => {});
    const tokenAddress = req.getParameter(0);
    const queryString = req.getQuery();
    const queryParams = new URLSearchParams(queryString);

    try {
      const chartResult = await holdersCacheManager.getHoldersChartData(
        tokenAddress,
        queryParams.get("force") === "true"
      );

      res.cork(() => {
        if (chartResult.error) {
          sendJSON(res, 400, {
            status: false,
            message: chartResult.message,
            error: chartResult.error,
          });
        } else {
          sendJSON(res, 200, {
            status: true,
            data: chartResult.data,
            message: chartResult.message,
            cached: chartResult.cached,
            stale: chartResult.stale,
            cacheAge: chartResult.cacheAge,
          });
        }
      });
    } catch (error) {
      console.error("[API] Error getting holders chart data:", error);
      res.cork(() => {
        sendJSON(res, 500, {
          status: false,
          message: "Failed to get holders chart data",
          error: error.message,
        });
      });
    }
  });

  app.get("/api/chart/:tokenAddress/:poolId/ohlcv", async (res, req) => {
    res.onAborted(() => {});
    const tokenAddress = req.getParameter(0);
    const poolId = req.getParameter(1);
    const queryString = req.getQuery();
    const queryParams = new URLSearchParams(queryString);

    try {
      const params = {};
      const time_from = queryParams.get("time_from");
      const time_to = queryParams.get("time_to");
      if (time_from) params.time_from = parseInt(time_from);
      if (time_to) params.time_to = parseInt(time_to);

      const chartResult = await chartCacheManager.getChartData(
        tokenAddress,
        poolId,
        queryParams.get("type") || "1h",
        params,
        queryParams.get("force") === "true"
      );

      res.cork(() => {
        if (chartResult.error) {
          sendJSON(res, 400, {
            status: false,
            message: chartResult.message,
            error: chartResult.error,
          });
        } else {
          sendJSON(res, 200, {
            status: true,
            oclhv: chartResult.data,
            message: chartResult.message,
            cached: chartResult.cached,
            stale: chartResult.stale,
            cacheAge: chartResult.cacheAge,
          });
        }
      });
    } catch (error) {
      console.error("[API] Error getting OHLCV chart data:", error);
      res.cork(() => {
        sendJSON(res, 500, {
          status: false,
          message: "Failed to get OHLCV chart data",
          error: error.message,
        });
      });
    }
  });

  initializeWebSocket(app);

  app.options("/*", (res, req) => {
    res.cork(() => {
      res.writeStatus("204 No Content");
      res.writeHeader("Access-Control-Allow-Origin", "*");
      res.writeHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.writeHeader("Access-Control-Allow-Headers", "Content-Type");
      res.end();
    });
  });

  app.any("/*", (res, req) => {
    res.cork(() => {
      sendJSON(res, 404, {
        statusCode: 404,
        message: "Not Found",
        error: `Route ${req.getMethod()} ${req.getUrl()} not found`,
      });
    });
  });

  return app;
}

const startService = async () => {
  try {
    console.log("=".repeat(60));
    console.log("🚀 Starting Token Scanner Service with uWebSockets.js");
    console.log("=".repeat(60));

    await connectPostgres();
    console.log("✅ PostgreSQL connected");

    const app = createApp();
    console.log("✅ App created with WebSocket support");

    await watchlistManager.initialize();
    console.log("✅ Watchlist manager initialized");

    await NATS.connectNats();
    console.log("✅ NATS connected");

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
    console.log("✅ Subscribed to watchlist update requests");

    await NATS.subscribe(
      SUBJECTS.WATCHLIST.GET,
      "token-data-watchlist-get",
      async (data) => {
        return await watchlistManager.getUserWatchlist(data.userId);
      },
      "APP"
    );
    console.log("✅ Subscribed to watchlist get requests");

    app.listen(HOST, PORT, (listenSocket) => {
      if (listenSocket) {
        console.log("=".repeat(60));
        console.log(
          `✅ uWebSockets.js server running at http://${HOST}:${PORT}`
        );
        console.log(`   WebSocket: ws://${HOST}:${PORT}/ws`);
        console.log("=".repeat(60));
        global.uwsListenSocket = listenSocket;
      } else {
        console.error("❌ Failed to start server - port may be in use");
        process.exit(1);
      }
    });

    const shutdown = () => {
      console.log("\n⚠️  Shutting down gracefully...");
      if (global.uwsListenSocket) {
        uWS.us_listen_socket_close(global.uwsListenSocket);
      }
      process.exit(0);
    };

    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);
  } catch (error) {
    // H.consumeError(error);
    console.error("❌ Initialization Error:", error);
    process.exit(1);
  }
};

process.on("unhandledRejection", (err) => {
  // H.consumeError(err);
  console.error("Unhandled Rejection:", err);
});

process.on("uncaughtException", (err) => {
  // H.consumeError(err);
  console.error("Uncaught Exception:", err);
  process.exit(1);
});

startService();
