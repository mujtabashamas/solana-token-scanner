/**
 * Token Routes
 * 
 * Endpoints for token information.
 */

const express = require("express");
const router = express.Router();

const tokenService = require("../services/token.service");

// Get token info (for chart component to get pools)
router.get("/:tokenAddress/info", async (req, res) => {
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

module.exports = router;
