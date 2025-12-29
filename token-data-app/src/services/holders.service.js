// All imports at the top
const { Client } = require("@solana-tracker/data-api");
const CONFIG = require("../config");
const { createLogger } = require("../utils/logger");
const { formatNumber, formatPercentage } = require("../utils/formatters");
const { AppDataSource } = require("./postgres.service");

const logger = createLogger("HOLDERS-SERVICE");

// Initialize Solana Tracker client
const client = new Client({
  apiKey: CONFIG.SOL_TRACKER_API_KEY,
});

/**
 * Format number with K/M/B suffix (specific to holders service)
 * @param {number} n - Number to format
 * @returns {string} - Formatted string
 */
const fmtNumber = (n) => {
  const abs = Math.abs(n);
  const one = (x) => Number(x.toFixed(1));
  const strip = (s) => s.replace(/\.0([KMB])$/, "$1");
  if (abs >= 1e9) return strip(`${one(n / 1e9)}B`);
  if (abs >= 1e6) return strip(`${one(n / 1e6)}M`);
  if (abs >= 1e3) return strip(`${one(n / 1e3)}K`);
  return `${n}`;
};

/**
 * Format percentage with 1 decimal place
 * @param {number} x - Percentage value
 * @returns {string} - Formatted string
 */
const fmtPct1 = (x) => `${(Math.round(x * 10) / 10).toFixed(1)}%`;

/**
 * Floor timestamp to step
 * @param {number} ts - Timestamp
 * @param {number} step - Step size
 * @returns {number} - Floored timestamp
 */
const floorTo = (ts, step) => Math.floor(ts / step) * step;

/**
 * Bucketize data points with carry-forward and backfill
 * @param {Array} points - Data points
 * @param {number} startSec - Start time in seconds
 * @param {number} bucketSec - Bucket size in seconds
 * @param {number} buckets - Number of buckets
 * @returns {Array} - Bucketized data
 */
function bucketize(points, startSec, bucketSec, buckets) {
  const out = new Array(buckets).fill(null);
  let i = 0;

  const hasData = points && points.length > 0;

  for (let b = 0; b < buckets; b++) {
    const bStart = startSec + b * bucketSec;
    const bEnd = bStart + bucketSec;
    let last = null;

    // Process points that fall within this bucket
    while (i < points.length && points[i].time < bEnd) {
      if (points[i].time >= bStart) {
        last = points[i];
      }
      i++;
    }

    if (last) {
      // Found data in this bucket - ensure integer value
      out[b] = {
        holders: Math.floor(Math.max(0, last.holders || 0)),
        time: last.time,
      };
    } else if (hasData && b > 0 && out[b - 1]) {
      // Carry forward from previous bucket
      out[b] = {
        holders: Math.floor(Math.max(0, out[b - 1].holders || 0)),
        time: bStart,
      };
    } else if (hasData && points.length > 0) {
      // Use first available data point (backfill)
      out[b] = {
        holders: Math.floor(Math.max(0, points[0].holders || 0)),
        time: bStart,
      };
    } else {
      // No data at all
      out[b] = { holders: 0, time: bStart };
    }
  }

  return out;
}

/**
 * Build textual labels for chart (oldest → newest)
 */
const makeLabels = {
  "1M": () =>
    Array.from({ length: 10 }, (_, k) => (9 - k ? `${9 - k}m` : "now")),
  "5M": () =>
    Array.from({ length: 10 }, (_, k) => (9 - k ? `${(9 - k) * 5}m` : "now")),
  "15M": () =>
    Array.from({ length: 10 }, (_, k) => (9 - k ? `${(9 - k) * 15}m` : "now")),
  "1H": () =>
    Array.from({ length: 10 }, (_, k) => (9 - k ? `${9 - k}h` : "now")),
  "4H": () =>
    Array.from({ length: 10 }, (_, k) => (9 - k ? `${(9 - k) * 4}h` : "now")),
  "1D": () =>
    Array.from({ length: 10 }, (_, k) => (9 - k ? `${9 - k}d` : "now")),
  "7D": () =>
    Array.from({ length: 10 }, (_, k) =>
      9 - k ? `${(((9 - k) * 7) / 10).toFixed(1)}d` : "now"
    ),
  "30D": () =>
    Array.from({ length: 10 }, (_, k) => (9 - k ? `${(9 - k) * 3}d` : "now")),
};

/**
 * Frame specifications (10 buckets each)
 */
const FRAMES = {
  "1M": { base: "1m", step: 60, windowSec: 10 * 60, bucketSec: 60 },
  "5M": { base: "1m", step: 60, windowSec: 50 * 60, bucketSec: 5 * 60 },
  "15M": { base: "1m", step: 60, windowSec: 150 * 60, bucketSec: 15 * 60 },
  "1H": { base: "1h", step: 3600, windowSec: 10 * 3600, bucketSec: 3600 },
  "4H": { base: "1h", step: 3600, windowSec: 40 * 3600, bucketSec: 4 * 3600 },
  "1D": { base: "1d", step: 86400, windowSec: 10 * 86400, bucketSec: 86400 },
  "7D": {
    base: "1h",
    step: 3600,
    windowSec: 7 * 86400,
    bucketSec: Math.round((7 * 86400) / 10),
  },
  "30D": {
    base: "1d",
    step: 86400,
    windowSec: 30 * 86400,
    bucketSec: 3 * 86400,
  },
};

/**
 * Map frame keys to API types
 */
const FRAME_TO_TYPE = {
  "1M": "1m",
  "5M": "5m",
  "15M": "15m",
  "1H": "1h",
  "4H": "4h",
  "1D": "1d",
  "7D": "1w",
  "30D": "1d",
};

/**
 * Fetch holders chart data using type parameter
 * @param {string} token - Token address
 * @param {string} type - Time interval
 * @returns {Promise<Array>} Array of { holders, time } objects
 */
async function fetchByType(token, type) {
  try {
    const holdersChart = await client.getHoldersChart(token, type);
    const holders = holdersChart?.holders || [];
    return holders.sort((a, b) => a.time - b.time);
  } catch (error) {
    if (
      error.message?.includes("No holders data found") ||
      error.message?.includes("404")
    ) {
      throw new Error("NO_HOLDERS_DATA");
    }
    throw error;
  }
}

/**
 * Fetch holders chart data using time range
 * @param {string} token - Token address
 * @param {string} type - Time interval
 * @param {number} timeFrom - Start time (Unix timestamp in seconds)
 * @param {number} timeTo - End time (Unix timestamp in seconds)
 * @returns {Promise<Array>} Array of { holders, time } objects
 */
async function fetchByTimeRange(token, type, timeFrom, timeTo) {
  try {
    const holdersChart = await client.getHoldersChart(token, type, {
      time_from: timeFrom,
      time_to: timeTo,
    });
    const holders = holdersChart?.holders || [];
    return holders.sort((a, b) => a.time - b.time);
  } catch (error) {
    if (
      error.message?.includes("No holders data found") ||
      error.message?.includes("404")
    ) {
      throw new Error("NO_HOLDERS_DATA");
    }
    throw error;
  }
}

/**
 * Calculate token age in seconds
 * @param {number} createdAt - Token creation timestamp
 * @returns {number} Token age in seconds
 */
function getTokenAge(createdAt) {
  if (!createdAt) return null;
  const createdSec =
    createdAt < 1e10 ? createdAt : Math.floor(createdAt / 1000);
  const now = Math.floor(Date.now() / 1000);
  return now - createdSec;
}

/**
 * Determine which timeframes are available based on token age
 * @param {number} tokenAgeSec - Token age in seconds
 * @returns {Object} Available timeframes mapping
 */
function getAvailableTimeframes(tokenAgeSec) {
  if (!tokenAgeSec) {
    return {
      "1M": "1m",
      "5M": "5m",
      "15M": "15m",
      "1H": "1h",
      "4H": "4h",
      "1D": "1d",
      "7D": "1w",
      "30D": "1d",
    };
  }

  const ageMinutes = tokenAgeSec / 60;
  const ageHours = tokenAgeSec / 3600;
  const ageDays = tokenAgeSec / 86400;

  const available = {};

  available["1M"] = "1m";

  if (ageMinutes >= 5) available["5M"] = "5m";
  if (ageMinutes >= 15) available["15M"] = "15m";
  if (ageHours >= 1) available["1H"] = "1h";
  if (ageHours >= 4) available["4H"] = "4h";
  if (ageDays >= 1) available["1D"] = "1d";
  if (ageDays >= 7) available["7D"] = "1w";
  if (ageDays >= 30) available["30D"] = "1d";

  return available;
}

/**
 * Save holders chart data to database
 * @param {string} tokenAddress - Token address
 * @param {Object} chartData - Chart data to save
 * @returns {Promise<void>}
 */
async function saveHoldersChartToDB(tokenAddress, chartData) {
  try {
    if (!AppDataSource.isInitialized) {
      logger.warn("Database not initialized, skipping save");
      return;
    }

    // Check if chart data has meaningful values (not all zeros)
    const hasRealData =
      chartData?.current > 0 ||
      (chartData?.frames &&
        Object.values(chartData.frames).some(
          (frame) =>
            frame?.now > 0 ||
            (frame?.series && frame.series.some((point) => point.v > 0))
        ));

    if (!hasRealData) {
      logger.debug("Skipping save - no meaningful data", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });
      return;
    }

    const holderAnalyticsRepo = AppDataSource.getRepository("HolderAnalytics");

    // Try to find existing record
    const existing = await holderAnalyticsRepo.findOne({
      where: { tokenAddress },
    });

    const chartDataToSave = {
      chartData: chartData,
      savedAt: Math.floor(Date.now() / 1000),
    };

    if (existing) {
      // Update existing record
      existing.analytics = chartDataToSave;
      existing.updatedAt = new Date();
      await holderAnalyticsRepo.save(existing);
      logger.debug("Updated holders chart in DB", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });
    } else {
      // Create new record
      await holderAnalyticsRepo.save({
        tokenAddress,
        analytics: chartDataToSave,
      });
      logger.debug("Saved holders chart to DB", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });
    }
  } catch (error) {
    logger.error("Error saving holders chart to DB", error, {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
    });
    // Don't throw - this is non-critical
  }
}

/**
 * Load holders chart data from database
 * @param {string} tokenAddress - Token address
 * @returns {Promise<Object|null>} Chart data or null if not found
 */
async function loadHoldersChartFromDB(tokenAddress) {
  try {
    if (!AppDataSource.isInitialized) {
      return null;
    }

    const holderAnalyticsRepo = AppDataSource.getRepository("HolderAnalytics");
    const record = await holderAnalyticsRepo.findOne({
      where: { tokenAddress },
    });

    if (record && record.analytics && record.analytics.chartData) {
      logger.debug("Loaded holders chart from DB", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        savedAt: record.analytics.savedAt,
      });
      return record.analytics.chartData;
    }

    return null;
  } catch (error) {
    logger.error("Error loading holders chart from DB", error, {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
    });
    return null;
  }
}

/**
 * Get aggregated holder chart data across multiple timeframes
 * @param {string} token - Token address
 * @param {number} [tokenCreatedAt] - Token creation timestamp
 * @param {number} [actualHoldersCount] - Actual current holders count
 * @returns {Promise<Object>} Aggregated holder data
 */
async function getAggregatedHolders(
  token,
  tokenCreatedAt = null,
  actualHoldersCount = null
) {
  try {
    const now = Math.floor(Date.now() / 1000);
    const tokenAge = getTokenAge(tokenCreatedAt);
    const availableTimeframes = getAvailableTimeframes(tokenAge);

    // Determine which base types we need to fetch
    const typesToFetch = new Set();
    Object.values(availableTimeframes).forEach((type) => {
      if (type !== "1d" || availableTimeframes["30D"]) {
        typesToFetch.add(type);
      }
    });

    // Fetch data for each type
    const fetchPromises = Array.from(typesToFetch).map(async (type) => {
      try {
        return { type, data: await fetchByType(token, type) };
      } catch (error) {
        if (error.message === "NO_HOLDERS_DATA") {
          return { type, data: null, noData: true };
        }
        throw error;
      }
    });

    const results = await Promise.all(fetchPromises);
    const dataByType = {};
    let hasNoData = false;
    let hasAllZeros = false;

    for (const result of results) {
      if (result.noData) {
        hasNoData = true;
        break;
      }
      dataByType[result.type] = result.data;

      // Check if all data points are zero (rug scenario)
      if (result.data && result.data.length > 0) {
        const allZeros = result.data.every(
          (point) => (point.holders || 0) === 0
        );
        if (allZeros) {
          hasAllZeros = true;
        }
      }
    }

    // If API has no data OR all zeros (rug scenario), try to load from database first
    if (hasNoData || hasAllZeros) {
      logger.info(
        hasAllZeros
          ? "API returned all zeros (possible rug), checking database for historical data"
          : "API returned no data, checking database for historical data",
        {
          tokenAddress: token.slice(0, 8) + "...",
        }
      );

      const dbChartData = await loadHoldersChartFromDB(token);

      if (dbChartData && dbChartData.current > 0) {
        logger.info("Using historical chart data from database", {
          tokenAddress: token.slice(0, 8) + "...",
          current: dbChartData.current,
        });

        // Return database data (preserves historical chart even after rug)
        return {
          data: dbChartData,
          message: "success (from database - historical data)",
          error: false,
          fromDatabase: true,
        };
      }

      // No database data either - build structure with current holders count if available
      const currentHolders =
        actualHoldersCount !== null && actualHoldersCount !== undefined
          ? Math.floor(Math.max(0, actualHoldersCount))
          : 0;

      const out = {
        current: currentHolders,
        currentFmt: fmtNumber(currentHolders),
        frames: {},
      };

      for (const key of Object.keys(FRAMES)) {
        const spec = FRAMES[key];
        const labels = makeLabels[key]();
        const toAligned = floorTo(now, spec.step);
        const from = toAligned - spec.windowSec;

        // Fill series with current holders count (for new tokens)
        const fillSeries = Array.from({ length: 10 }, (_, idx) => ({
          t: from + idx * spec.bucketSec,
          v: currentHolders,
          vFmt: fmtNumber(currentHolders),
          label: labels[idx],
        }));

        out.frames[key] = {
          label: key,
          now: currentHolders,
          nowFmt: fmtNumber(currentHolders),
          change: 0,
          changeFmt: "+0",
          changePct: 0,
          changePctFmt: "+0.0%",
          series: fillSeries,
        };
      }
      return {
        data: out,
        message: "success",
        error: false,
      };
    }

    // Fetch 30D data separately with time range if token is old enough
    if (availableTimeframes["30D"] && tokenAge && tokenAge >= 30 * 86400) {
      try {
        const to1d = floorTo(now, 86400);
        const dayFrom = to1d - 31 * 86400;
        const dayData = await fetchByTimeRange(token, "1d", dayFrom, to1d);
        dataByType["1d"] = dayData;
      } catch (error) {
        if (error.message === "NO_HOLDERS_DATA") {
          hasNoData = true;
        }
      }
    }

    const minData = dataByType["1m"] || [];
    const hrData = dataByType["1h"] || [];
    const dayData = dataByType["1d"] || [];
    const weekData = dataByType["1w"] || [];

    // Helper to get the most recent data point
    const getLatest = (data) => {
      if (!data || data.length === 0) return null;
      return data.reduce((latest, current) =>
        current.time > latest.time ? current : latest
      );
    };

    const frames = {};
    const out = { current: 0, currentFmt: "0", frames };

    const tokenCreatedSec = tokenCreatedAt
      ? tokenCreatedAt < 1e10
        ? tokenCreatedAt
        : Math.floor(tokenCreatedAt / 1000)
      : null;

    for (const [key, spec] of Object.entries(FRAMES)) {
      const isAvailable = tokenAge === null || availableTimeframes[key];
      const labels = makeLabels[key]();
      let baseData = [];

      // Determine which data to use based on frame
      if (key === "1M" || key === "5M" || key === "15M") {
        baseData = minData;
      } else if (key === "1H" || key === "4H") {
        baseData = hrData.length > 0 ? hrData : minData;
      } else if (key === "1D") {
        baseData =
          dayData.length > 0 ? dayData : hrData.length > 0 ? hrData : minData;
      } else if (key === "7D") {
        baseData =
          weekData.length > 0
            ? weekData
            : dayData.length > 0
            ? dayData
            : hrData.length > 0
            ? hrData
            : minData;
      } else if (key === "30D") {
        baseData =
          dayData.length > 0 ? dayData : hrData.length > 0 ? hrData : minData;
      }

      const toAligned = floorTo(now, spec.step);
      const toInc = toAligned + (spec.step - 1);
      let from = toAligned - spec.windowSec;

      // If token was created after window start, use creation time
      if (tokenCreatedSec && tokenCreatedSec > from) {
        from = floorTo(tokenCreatedSec, spec.step);
      }

      // If token is too young or no data, fill with current value
      if (!isAvailable || !baseData || baseData.length === 0) {
        let currentHolders = 0;
        if (actualHoldersCount !== null && actualHoldersCount !== undefined) {
          currentHolders = Math.floor(Math.max(0, actualHoldersCount));
        } else if (minData.length > 0) {
          const latest = getLatest(minData);
          currentHolders = Math.floor(Math.max(0, latest?.holders || 0));
        }

        const fillSeries = Array.from({ length: 10 }, (_, idx) => ({
          t: from + idx * spec.bucketSec,
          v: currentHolders,
          vFmt: fmtNumber(currentHolders),
          label: labels[idx],
        }));

        out.frames[key] = {
          label: key,
          now: currentHolders,
          nowFmt: fmtNumber(currentHolders),
          change: 0,
          changeFmt: "+0",
          changePct: 0,
          changePctFmt: "+0.0%",
          series: fillSeries,
        };
        continue;
      }

      const buckets = bucketize(baseData, from, spec.bucketSec, 10);
      const series = buckets.map((p, idx) => {
        const bucketTime = from + idx * spec.bucketSec;
        const holdersValue = Math.floor(Math.max(0, p.holders || 0));
        return {
          t: bucketTime,
          v: holdersValue,
          vFmt: fmtNumber(holdersValue),
          label: labels[idx],
        };
      });

      const frameNow = Math.floor(Math.max(0, series.at(-1).v ?? 0));
      const first = Math.floor(Math.max(0, series[0].v ?? 0));
      const change = frameNow - first;

      let changePct = 0;
      if (first === 0 && frameNow !== 0) {
        changePct = Infinity;
      } else if (first !== 0) {
        changePct = ((frameNow - first) / first) * 100;
      }

      out.frames[key] = {
        label: key,
        now: frameNow,
        nowFmt: fmtNumber(frameNow),
        change: Math.floor(change),
        changeFmt: (change >= 0 ? "+" : "") + fmtNumber(Math.floor(change)),
        changePct: isFinite(changePct)
          ? changePct
          : changePct === Infinity
          ? Infinity
          : 0,
        changePctFmt:
          changePct === Infinity
            ? "+∞%"
            : (changePct >= 0 ? "+" : "") + fmtPct1(changePct),
        series,
      };
    }

    // Set "current" based on priority
    if (actualHoldersCount !== null && actualHoldersCount !== undefined) {
      out.current = Math.floor(Math.max(0, actualHoldersCount));
      out.currentFmt = fmtNumber(out.current);
    } else {
      const priorityOrder = ["1M", "5M", "15M", "1H", "4H", "1D", "7D", "30D"];
      for (const frameKey of priorityOrder) {
        if (out.frames[frameKey]) {
          out.current = Math.floor(Math.max(0, out.frames[frameKey].now || 0));
          out.currentFmt = out.frames[frameKey].nowFmt;
          break;
        }
      }
    }

    // Check if all frames ended up being zero (rug scenario after processing)
    const allFramesZero = Object.values(out.frames).every(
      (frame) => frame.now === 0 && frame.series.every((point) => point.v === 0)
    );

    // If all frames are zero but we have database data, use that instead
    if (allFramesZero && out.current === 0) {
      logger.info(
        "All frames are zero (rug detected), checking database for historical data",
        {
          tokenAddress: token.slice(0, 8) + "...",
        }
      );

      const dbChartData = await loadHoldersChartFromDB(token);

      if (dbChartData && dbChartData.current > 0) {
        logger.info(
          "Using historical chart data from database (rug detected)",
          {
            tokenAddress: token.slice(0, 8) + "...",
            current: dbChartData.current,
          }
        );

        // Return database data (preserves historical chart even after rug)
        return {
          data: dbChartData,
          message:
            "success (from database - historical data preserved after rug)",
          error: false,
          fromDatabase: true,
          rugDetected: true,
        };
      }
    }

    // Save to database if we have meaningful data (non-blocking)
    if (out.current > 0) {
      saveHoldersChartToDB(token, out).catch((err) => {
        logger.error("Failed to save holders chart to DB (non-critical)", err);
      });
    }

    return {
      data: out,
      message: "success",
      error: false,
    };
  } catch (error) {
    logger.error("Error fetching aggregated holders", error);
    return {
      data: false,
      message: "error",
      error: true,
    };
  }
}

/**
 * Get holders chart data directly from API with optional parameters
 * Matches Solana Tracker API: GET /holders/chart/{token}
 * @param {string} token - Token address
 * @param {Object} options - Query options
 * @param {string} [options.type='1d'] - Time interval (e.g., '1s', '1m', '1h', '1d')
 * @param {number} [options.time_from] - Start time (Unix timestamp in seconds)
 * @param {number} [options.time_to] - End time (Unix timestamp in seconds)
 * @returns {Promise<Object>} Holders chart data
 */
async function getHoldersChart(token, options = {}) {
  try {
    const { type = "1d", time_from, time_to } = options;

    logger.debug("Fetching holders chart", {
      tokenAddress: token.slice(0, 8) + "...",
      type,
      time_from,
      time_to,
    });

    const holdersChart = await client.getHoldersChart(
      token,
      type,
      time_from,
      time_to
    );

    const holders = holdersChart?.holders || [];

    if (!holders || holders.length === 0) {
      return {
        status: true,
        data: { holders: [] },
        message: "No holders data available",
      };
    }

    // Sort by time ascending
    const sortedHolders = holders.sort((a, b) => a.time - b.time);

    return {
      status: true,
      data: { holders: sortedHolders },
      message: "Holders chart data fetched successfully",
    };
  } catch (error) {
    logger.error("Error fetching holders chart", error);

    if (
      error.message?.includes("No holders data found") ||
      error.message?.includes("404")
    ) {
      return {
        status: true,
        data: { holders: [] },
        message: "No holders data available",
      };
    }

    return {
      status: false,
      data: null,
      message: error.message || "Failed to fetch holders chart",
      error: error.message,
    };
  }
}

module.exports = {
  getAggregatedHolders,
  getHoldersChart,
  saveHoldersChartToDB,
  loadHoldersChartFromDB,
};
