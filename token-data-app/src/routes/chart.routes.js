/**
 * Chart Routes
 * 
 * Endpoints for OHLCV chart data, market cap charts, and holders charts.
 */

const express = require("express");
const router = express.Router();

const tokenService = require("../services/token.service");
const holdersService = require("../services/holders.service");
const holdersCacheManager = require("../services/holders-cache-manager.service");
const chartCacheManager = require("../services/chart-cache-manager.service");

// Chart API - dynamic pools (OHLCV by default)
router.get("/:tokenAddress", async (req, res) => {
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

// Market cap chart endpoint
router.get("/:tokenAddress/marketcap", async (req, res) => {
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

// Holders chart endpoint
// Supports: type (time interval), time_from, time_to (Unix timestamps)
// Also supports legacy 'force' param for cache refresh with aggregated data
router.get("/:tokenAddress/holders", async (req, res) => {
  try {
    const { tokenAddress } = req.params;
    const { type, time_from, time_to, force } = req.query;

    // If type, time_from, or time_to are specified, use direct API call
    // This matches Solana Tracker API: GET /holders/chart/{token}
    if (type || time_from || time_to) {
      const chartResult = await holdersService.getHoldersChart(tokenAddress, {
        type: type || "1d",
        time_from: time_from ? parseInt(time_from) : undefined,
        time_to: time_to ? parseInt(time_to) : undefined,
      });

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
      return;
    }

    // Default: Use cache manager for intelligent caching with aggregated data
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

// OHLCV chart endpoint with specific pool (with intelligent caching)
router.get("/:tokenAddress/:poolId/ohlcv", async (req, res) => {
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

// Chart API with specific pool - returns market cap data by default
router.get("/:tokenAddress/:poolId", async (req, res) => {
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
        // Default to marketCap=true for pool-specific endpoint
        marketCap: marketCap !== "false",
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

module.exports = router;
