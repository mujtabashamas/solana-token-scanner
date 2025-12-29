/**
 * Scanner Routes
 * 
 * Endpoints for token scanning operations.
 */

const express = require("express");
const router = express.Router();

const tokenScanner = require("../services/token-scanner.service");

// Scan a single token
router.post("/scan", async (req, res) => {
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

// Scan multiple tokens
router.post("/scan-multiple", async (req, res) => {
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

// Get scan results for a token
router.get("/results/:tokenAddress", async (req, res) => {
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

// Get list of active scans
router.get("/active", async (req, res) => {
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

module.exports = router;
