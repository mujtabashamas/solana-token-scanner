/**
 * Health & Stats Routes
 * 
 * Endpoints for health checks, WebSocket statistics, and cache stats.
 */

const express = require("express");
const router = express.Router();

const {
  getConnectedClientsCount,
  getWebSocketStats,
} = require("../services/websocket.service");
const cacheStats = require("../services/cache-stats.service");

// Health check endpoint
router.get("/health", (req, res) => {
  res.json({
    status: "healthy",
    service: "Token Scanner Service",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// WebSocket info endpoint
router.get("/api/websocket/info", (req, res) => {
  res.json({
    endpoint: `ws://localhost:3000/ws`,
    protocol: "WebSocket",
    connectedClients: getConnectedClientsCount(),
    message: "Connect to this endpoint for real-time token page data",
  });
});

// WebSocket statistics endpoint
router.get("/api/websocket/stats", (req, res) => {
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

// Cache statistics endpoint (all caches)
router.get("/api/cache/stats", (req, res) => {
  try {
    const stats = cacheStats.getStats();
    res.json({
      statusCode: 200,
      data: stats,
      message: "Cache statistics retrieved successfully",
    });
  } catch (error) {
    console.error("[API] Error getting cache stats:", error);
    res.status(500).json({
      statusCode: 500,
      message: "Failed to get cache statistics",
      error: error.message,
    });
  }
});

// Individual cache stats endpoints
router.get("/api/cache/scan/stats", (req, res) => {
  try {
    const stats = cacheStats.getScanCacheStats();
    res.json({
      statusCode: 200,
      data: stats,
      message: "Scan cache statistics retrieved successfully",
    });
  } catch (error) {
    res.status(500).json({
      statusCode: 500,
      message: "Failed to get scan cache statistics",
      error: error.message,
    });
  }
});

router.get("/api/cache/chart/stats", (req, res) => {
  try {
    const stats = cacheStats.getChartCacheStats();
    res.json({
      statusCode: 200,
      data: stats,
      message: "Chart cache statistics retrieved successfully",
    });
  } catch (error) {
    res.status(500).json({
      statusCode: 500,
      message: "Failed to get chart cache statistics",
      error: error.message,
    });
  }
});

router.get("/api/cache/holders/stats", (req, res) => {
  try {
    const stats = cacheStats.getHoldersCacheStats();
    res.json({
      statusCode: 200,
      data: stats,
      message: "Holders cache statistics retrieved successfully",
    });
  } catch (error) {
    res.status(500).json({
      statusCode: 500,
      message: "Failed to get holders cache statistics",
      error: error.message,
    });
  }
});

module.exports = router;
