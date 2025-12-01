const uWS = require("uWebSockets.js");
const { connectPostgres } = require("./src/services/postgres.service");
const CONFIG = require("./src/config");
const {
  initializeWebSocket,
  getConnectedClientsCount,
  getWebSocketStats,
  getWsTokenUpdater,
} = require("./src/services/websocket.uws.service");
const { H } = require("./src/utils/highlight");
const tokenService = require("./src/services/token.service");
const watchlistManager = require("./src/services/watchlist-manager.service");
const holdersCacheManager = require("./src/services/holders-cache-manager.service");
const chartCacheManager = require("./src/services/chart-cache-manager.service");
const NATS = require("./src/services/nats.service");
const SUBJECTS = require("./src/config/subjects");
const tokenScannerEvents = require("./src/services/event-emitter.service");
const tokenStreamManager = require("./src/services/token-stream-manager.service");

const PORT = 3000;
const HOST = "0.0.0.0";

// Allowed origins for CORS
const ALLOWED_ORIGINS = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:4324",
  "https://example.com",
  "https://example.com",
  "https://example.com",
  "https://example.com",
  "https://example.com:3000",
  "https://example.com:3001",
  "https://example.com",
  "https://example.com",
  process.env.APP_URL,
  process.env.DOMAIN_PROD,
  process.env.DOMAIN_STAGING,
  process.env.DOMAIN_DEV,
].filter(Boolean);

function getCorsOrigin(requestOrigin) {
  if (!requestOrigin) return ALLOWED_ORIGINS[0];
  if (ALLOWED_ORIGINS.includes(requestOrigin)) return requestOrigin;
  // Allow any localhost origin for development
  if (requestOrigin.startsWith("http://localhost:")) return requestOrigin;
  // Allow any example.com subdomain
  if (requestOrigin.endsWith(".example.com") || requestOrigin === "https://example.com")
    return requestOrigin;
  return ALLOWED_ORIGINS[0];
}

function sendJSON(res, statusCode, data, origin = null) {
  const statusText =
    { 200: "OK", 400: "Bad Request", 500: "Internal Server Error" }[
      statusCode
    ] || "OK";
  res.writeStatus(`${statusCode} ${statusText}`);
  res.writeHeader("Content-Type", "application/json");
  res.writeHeader("Access-Control-Allow-Origin", origin || ALLOWED_ORIGINS[0]);
  res.writeHeader("Access-Control-Allow-Credentials", "true");
  res.end(JSON.stringify(data));
}

function createApp() {
  const app = uWS.App();

  app.get("/health", (res, req) => {
    const origin = getCorsOrigin(req.getHeader("origin"));
    res.cork(() => {
      sendJSON(
        res,
        200,
        {
          status: "healthy",
          service: "Token Scanner Service",
          timestamp: new Date().toISOString(),
          uptime: process.uptime(),
        },
        origin
      );
    });
  });

  app.get("/api/websocket/info", (res, req) => {
    const origin = getCorsOrigin(req.getHeader("origin"));
    res.cork(() => {
      sendJSON(
        res,
        200,
        {
          endpoint: `ws://localhost:${PORT}/ws`,
          protocol: "WebSocket (uWS)",
          connectedClients: getConnectedClientsCount(),
          message: "Connect to this endpoint for real-time token page data",
        },
        origin
      );
    });
  });

  app.get("/api/websocket/stats", (res, req) => {
    res.onAborted(() => {});
    const origin = getCorsOrigin(req.getHeader("origin"));
    res.cork(() => {
      try {
        const stats = getWebSocketStats();
        sendJSON(
          res,
          200,
          {
            statusCode: 200,
            data: stats,
            message: "WebSocket statistics retrieved successfully",
          },
          origin
        );
      } catch (error) {
        console.error("[API] Error getting WebSocket stats:", error);
        sendJSON(
          res,
          500,
          {
            statusCode: 500,
            message: "Failed to get WebSocket statistics",
            error: error.message,
          },
          origin
        );
      }
    });
  });

  app.get("/api/chart/:tokenAddress", async (res, req) => {
    res.onAborted(() => {});
    const origin = getCorsOrigin(req.getHeader("origin"));
    const tokenAddress = req.getParameter(0);
    const queryString = req.getQuery();
    const queryParams = new URLSearchParams(queryString);

    try {
      const resolution = queryParams.get("type") || "1h";
      const params = {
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
      };

      // Use cache manager for faster responses
      const chartResult = await chartCacheManager.getChartData(
        tokenAddress,
        "dynamic", // Use "dynamic" as poolId when no specific pool
        resolution,
        params,
        queryParams.get("force") === "true"
      );

      res.cork(() => {
        if (chartResult.error) {
          sendJSON(
            res,
            400,
            {
              status: false,
              message: chartResult.message,
              data: { oclhv: [] },
            },
            origin
          );
        } else {
          sendJSON(
            res,
            200,
            {
              status: true,
              data: { oclhv: chartResult.data },
              message: chartResult.message,
              cached: chartResult.cached,
              cacheAge: chartResult.cacheAge,
            },
            origin
          );
        }
      });
    } catch (error) {
      console.error("[API] Error getting chart data:", error);
      res.cork(() => {
        sendJSON(
          res,
          500,
          {
            status: false,
            message: "Failed to get chart data",
            error: error.message,
          },
          origin
        );
      });
    }
  });

  app.get("/api/chart/:tokenAddress/:poolId", async (res, req) => {
    res.onAborted(() => {});
    const origin = getCorsOrigin(req.getHeader("origin"));
    const tokenAddress = req.getParameter(0);
    const poolId = req.getParameter(1);
    const queryString = req.getQuery();
    const queryParams = new URLSearchParams(queryString);

    try {
      const resolution = queryParams.get("type") || "1h";
      const params = {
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
      };

      // Use cache manager for faster responses
      const chartResult = await chartCacheManager.getChartData(
        tokenAddress,
        poolId,
        resolution,
        params,
        queryParams.get("force") === "true"
      );

      res.cork(() => {
        if (chartResult.error) {
          sendJSON(
            res,
            400,
            {
              status: false,
              message: chartResult.message,
              data: { oclhv: [] },
            },
            origin
          );
        } else {
          sendJSON(
            res,
            200,
            {
              status: true,
              data: { oclhv: chartResult.data },
              message: chartResult.message,
              cached: chartResult.cached,
              cacheAge: chartResult.cacheAge,
            },
            origin
          );
        }
      });
    } catch (error) {
      console.error("[API] Error getting chart data:", error);
      res.cork(() => {
        sendJSON(
          res,
          500,
          {
            status: false,
            message: "Failed to get chart data",
            error: error.message,
          },
          origin
        );
      });
    }
  });

  app.get("/api/chart/:tokenAddress/marketcap", async (res, req) => {
    res.onAborted(() => {});
    const origin = getCorsOrigin(req.getHeader("origin"));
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
        sendJSON(res, chartResult.status ? 200 : 400, chartResult, origin);
      });
    } catch (error) {
      console.error("[API] Error getting market cap chart data:", error);
      res.cork(() => {
        sendJSON(
          res,
          500,
          {
            status: false,
            message: "Failed to get market cap chart data",
            error: error.message,
          },
          origin
        );
      });
    }
  });

  app.get("/api/chart/:tokenAddress/holders", async (res, req) => {
    res.onAborted(() => {});
    const origin = getCorsOrigin(req.getHeader("origin"));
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
          sendJSON(
            res,
            400,
            {
              status: false,
              message: chartResult.message,
              error: chartResult.error,
            },
            origin
          );
        } else {
          sendJSON(
            res,
            200,
            {
              status: true,
              data: chartResult.data,
              message: chartResult.message,
              cached: chartResult.cached,
              stale: chartResult.stale,
              cacheAge: chartResult.cacheAge,
            },
            origin
          );
        }
      });
    } catch (error) {
      console.error("[API] Error getting holders chart data:", error);
      res.cork(() => {
        sendJSON(
          res,
          500,
          {
            status: false,
            message: "Failed to get holders chart data",
            error: error.message,
          },
          origin
        );
      });
    }
  });

  app.get("/api/chart/:tokenAddress/:poolId/ohlcv", async (res, req) => {
    res.onAborted(() => {});
    const origin = getCorsOrigin(req.getHeader("origin"));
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
          sendJSON(
            res,
            400,
            {
              status: false,
              message: chartResult.message,
              error: chartResult.error,
            },
            origin
          );
        } else {
          sendJSON(
            res,
            200,
            {
              status: true,
              oclhv: chartResult.data,
              message: chartResult.message,
              cached: chartResult.cached,
              stale: chartResult.stale,
              cacheAge: chartResult.cacheAge,
            },
            origin
          );
        }
      });
    } catch (error) {
      console.error("[API] Error getting OHLCV chart data:", error);
      res.cork(() => {
        sendJSON(
          res,
          500,
          {
            status: false,
            message: "Failed to get OHLCV chart data",
            error: error.message,
          },
          origin
        );
      });
    }
  });

  // Token info endpoint (for chart component to get pools)
  app.get("/api/token/:tokenAddress/info", async (res, req) => {
    res.onAborted(() => {});
    const origin = getCorsOrigin(req.getHeader("origin"));
    const tokenAddress = req.getParameter(0);

    console.log(`[API] Token info request for ${tokenAddress.slice(0, 8)}...`);

    try {
      const tokenResult = await tokenService.fetchTokenData(tokenAddress, null);

      console.log(`[API] Token info result:`, {
        hasData: !!tokenResult.data,
        hasToken: !!tokenResult.data?.token,
        hasPools: !!tokenResult.data?.pools,
        poolsCount: tokenResult.data?.pools?.length,
        hasPool: !!tokenResult.data?.pool,
      });

      res.cork(() => {
        if (tokenResult.data) {
          sendJSON(
            res,
            200,
            {
              status: true,
              data: tokenResult.data,
              message: tokenResult.message,
            },
            origin
          );
        } else {
          sendJSON(
            res,
            400,
            {
              status: false,
              message: tokenResult.message || "Failed to fetch token info",
              error: tokenResult.error,
            },
            origin
          );
        }
      });
    } catch (error) {
      console.error("[API] Error getting token info:", error);
      res.cork(() => {
        sendJSON(
          res,
          500,
          {
            status: false,
            message: "Failed to get token info",
            error: error.message,
          },
          origin
        );
      });
    }
  });

  // Wallet trades endpoint (for chart markers - trades by wallet on a token/pool)
  app.get(
    "/api/trades/:tokenAddress/:poolId/:walletAddress",
    async (res, req) => {
      res.onAborted(() => {});
      const origin = getCorsOrigin(req.getHeader("origin"));
      const tokenAddress = req.getParameter(0);
      const poolId = req.getParameter(1);
      const walletAddress = req.getParameter(2);

      try {
        const tradesResult = await tokenService.getWalletTrades(
          tokenAddress,
          poolId,
          walletAddress
        );

        res.cork(() => {
          sendJSON(res, tradesResult.status ? 200 : 400, tradesResult, origin);
        });
      } catch (error) {
        console.error("[API] Error getting wallet trades:", error);
        res.cork(() => {
          sendJSON(
            res,
            500,
            {
              status: false,
              message: "Failed to get wallet trades",
              error: error.message,
            },
            origin
          );
        });
      }
    }
  );

  initializeWebSocket(app);

  // ============================================================================
  // LIGHTWEIGHT CHART WEBSOCKET - /ws/chart
  // Only sends minimal data needed for chart: init with pools, priceUpdate
  // ============================================================================
  const chartClients = new Map(); // clientId -> { ws, tokenAddress }

  const generateChartClientId = () => {
    return `chart_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  };

  app.ws("/ws/chart", {
    compression: 1,
    maxPayloadLength: 16 * 1024,
    idleTimeout: 120,

    upgrade: (res, req, context) => {
      const secWebSocketKey = req.getHeader("sec-websocket-key");
      const secWebSocketProtocol = req.getHeader("sec-websocket-protocol");
      const secWebSocketExtensions = req.getHeader("sec-websocket-extensions");
      const clientId = generateChartClientId();

      res.upgrade(
        { clientId, tokenAddress: null },
        secWebSocketKey,
        secWebSocketProtocol,
        secWebSocketExtensions,
        context
      );
    },

    open: (ws) => {
      chartClients.set(ws.clientId, { ws, tokenAddress: null });
      console.log(`[CHART-WS] Client connected: ${ws.clientId}`);

      ws.send(
        JSON.stringify({
          type: "connected",
          clientId: ws.clientId,
          message: "Connected to chart WebSocket",
        }),
        false,
        false
      );
    },

    message: async (ws, message, isBinary) => {
      try {
        const messageStr = Buffer.from(message).toString("utf8");
        const parsed = JSON.parse(messageStr);
        const { type, tokenAddress } = parsed;

        if (type === "ping") {
          ws.send(
            JSON.stringify({ type: "pong", timestamp: Date.now() }),
            false,
            false
          );
          return;
        }

        if (type === "subscribe" && tokenAddress) {
          console.log(
            `[CHART-WS] Client ${
              ws.clientId
            } subscribing to ${tokenAddress.slice(0, 8)}...`
          );

          // Store subscription
          const client = chartClients.get(ws.clientId);
          if (client) {
            client.tokenAddress = tokenAddress;
          }
          ws.tokenAddress = tokenAddress;

          // Fetch minimal token data for chart
          try {
            const tokenResult = await tokenService.fetchTokenData(
              tokenAddress,
              null
            );

            if (tokenResult.data) {
              const tokenData = tokenResult.data;

              // Send only what chart needs: token info with pools
              const chartInitData = {
                tokenAddress: tokenData.tokenAddress,
                token: {
                  name: tokenData.token?.name,
                  symbol: tokenData.token?.symbol,
                  image: tokenData.token?.image,
                },
                pools:
                  tokenData.pools?.map((p) => ({
                    poolId: p.poolId,
                    tokenAddress: p.tokenAddress,
                    market: p.market,
                    tokenSupply: p.tokenSupply,
                  })) || [],
                pool: tokenData.pool
                  ? {
                      poolId: tokenData.pool.poolId,
                      tokenAddress: tokenData.pool.tokenAddress,
                      market: tokenData.pool.market,
                      tokenSupply: tokenData.pool.tokenSupply,
                    }
                  : null,
              };

              ws.send(
                JSON.stringify({
                  type: "chart-init",
                  tokenAddress,
                  data: chartInitData,
                  timestamp: Date.now(),
                }),
                false,
                false
              );

              console.log(
                `[CHART-WS] Sent chart-init to ${ws.clientId} with ${
                  chartInitData.pools?.length || 0
                } pools`
              );

              // Register this chart client with token stream manager
              // This keeps the token "active" and prevents unsubscription
              tokenStreamManager.subscribeClientToToken(
                ws.clientId,
                ws,
                tokenAddress
              );

              // Subscribe to real-time price updates for this token
              const wsTokenUpdater = getWsTokenUpdater();
              if (wsTokenUpdater) {
                await wsTokenUpdater.subscribeToToken(tokenAddress);
              }
            } else {
              ws.send(
                JSON.stringify({
                  type: "error",
                  message: "Failed to fetch token data",
                  tokenAddress,
                }),
                false,
                false
              );
            }
          } catch (error) {
            console.error(`[CHART-WS] Error fetching token data:`, error);
            ws.send(
              JSON.stringify({
                type: "error",
                message: "Failed to fetch token data",
                error: error.message,
              }),
              false,
              false
            );
          }
        }

        if (type === "unsubscribe") {
          const client = chartClients.get(ws.clientId);
          const prevTokenAddress = ws.tokenAddress;
          if (client) {
            client.tokenAddress = null;
          }
          // Unsubscribe from token stream manager
          if (prevTokenAddress) {
            tokenStreamManager.unsubscribeClientFromToken(
              ws.clientId,
              prevTokenAddress
            );
          }
          ws.tokenAddress = null;
          console.log(`[CHART-WS] Client ${ws.clientId} unsubscribed`);
        }
      } catch (error) {
        console.error(`[CHART-WS] Error processing message:`, error);
      }
    },

    close: (ws, code, message) => {
      const messageStr = message ? Buffer.from(message).toString() : "";
      console.log(
        `[CHART-WS] Client ${
          ws.clientId
        } disconnected - code: ${code}, message: ${messageStr}, token: ${
          ws.tokenAddress?.slice(0, 8) || "none"
        }`
      );
      // Unsubscribe from token stream manager
      if (ws.tokenAddress) {
        tokenStreamManager.unsubscribeClientFromToken(
          ws.clientId,
          ws.tokenAddress
        );
      }
      chartClients.delete(ws.clientId);
      console.log(`[CHART-WS] Remaining chart clients: ${chartClients.size}`);
    },

    drain: (ws) => {
      // Handle backpressure
    },
  });

  // Listen for price and volume updates and broadcast to chart clients
  let lastPriceLogTime = 0;
  let lastVolumeLogTime = 0;

  tokenScannerEvents.on("tokenUpdate", (payload) => {
    const { tokenAddress, type, data } = payload;
    const now = Date.now();

    // Handle priceUpdate
    if (type === "priceUpdate") {
      // Log occasionally to avoid spam
      if (now - lastPriceLogTime > 5000) {
        console.log(
          `[CHART-WS] priceUpdate for ${tokenAddress.slice(0, 8)}... (${
            chartClients.size
          } chart clients)`
        );
        lastPriceLogTime = now;
      }

      // Find chart clients subscribed to this token
      for (const [clientId, client] of chartClients.entries()) {
        if (client.tokenAddress === tokenAddress && client.ws) {
          try {
            client.ws.send(
              JSON.stringify({
                type: "priceUpdate",
                tokenAddress,
                data: {
                  price: data.price,
                  poolId: data.poolId,
                  timestamp: data.timestamp || now,
                },
                timestamp: now,
              }),
              false,
              false
            );
          } catch (error) {
            // Client might be disconnected
          }
        }
      }
      return;
    }

    // Handle transactionUpdate - extract volume for chart
    if (type === "transactionUpdate") {
      const volume = data?.volume || data?.solVolume || 0;
      if (volume <= 0) return;

      // Log occasionally
      if (now - lastVolumeLogTime > 10000) {
        console.log(
          `[CHART-WS] volumeUpdate for ${tokenAddress.slice(
            0,
            8
          )}... volume: ${volume}`
        );
        lastVolumeLogTime = now;
      }

      // Find chart clients subscribed to this token
      for (const [clientId, client] of chartClients.entries()) {
        if (client.tokenAddress === tokenAddress && client.ws) {
          try {
            client.ws.send(
              JSON.stringify({
                type: "volumeUpdate",
                tokenAddress,
                data: {
                  volume,
                  timestamp: data.time || now,
                },
                timestamp: now,
              }),
              false,
              false
            );
          } catch (error) {
            // Client might be disconnected
          }
        }
      }
    }
  });

  console.log(
    "[CHART-WS] Lightweight chart WebSocket initialized at /ws/chart"
  );

  // Handle OPTIONS preflight requests for CORS
  app.options("/*", (res, req) => {
    const origin = getCorsOrigin(req.getHeader("origin"));
    res.cork(() => {
      res.writeStatus("204 No Content");
      res.writeHeader("Access-Control-Allow-Origin", origin);
      res.writeHeader("Access-Control-Allow-Credentials", "true");
      res.writeHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, DELETE, OPTIONS"
      );
      res.writeHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-Requested-With"
      );
      res.writeHeader("Access-Control-Expose-Headers", "Set-Cookie");
      res.writeHeader("Access-Control-Max-Age", "86400");
      res.end();
    });
  });

  app.any("/*", (res, req) => {
    const origin = getCorsOrigin(req.getHeader("origin"));
    res.cork(() => {
      sendJSON(
        res,
        404,
        {
          statusCode: 404,
          message: "Not Found",
          error: `Route ${req.getMethod()} ${req.getUrl()} not found`,
        },
        origin
      );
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
