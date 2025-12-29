/**
 * NATS Handlers Service
 * 
 * Centralized NATS subscription handlers for the token data app.
 * Keeps index.js clean by extracting all NATS-related logic here.
 */

const NATS = require("./nats.service");
const SUBJECTS = require("../config/subjects");
const tokenScanner = require("./token-scanner.service");
const watchlistManager = require("./watchlist-manager.service");
const { createLogger } = require("../utils/logger");

const logger = createLogger("NATS-HANDLERS");

/**
 * Initialize all NATS subscriptions
 * @returns {Promise<void>}
 */
const initializeNatsSubscriptions = async () => {
  // ========================================================================
  // WATCHLIST SUBSCRIPTIONS
  // ========================================================================

  // Watchlist update subscription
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
  logger.info("Subscribed to watchlist update requests");

  // Watchlist get subscription
  await NATS.subscribe(
    SUBJECTS.WATCHLIST.GET,
    "token-data-watchlist-get",
    async (data) => {
      return await watchlistManager.getUserWatchlist(data.userId);
    },
    "APP"
  );
  logger.info("Subscribed to watchlist get requests");

  // ========================================================================
  // TOKEN SCANNER SUBSCRIPTIONS
  // ========================================================================

  // Token scanner scan subscription
  await NATS.subscribe(
    SUBJECTS.TOKEN_SCANNER.SCAN_TOKEN,
    "token-scanner-scan",
    async (data) => {
      const { tokenAddress, options = {} } = data;
      return await tokenScanner.scanToken(tokenAddress, options);
    },
    "APP"
  );
  logger.info("Subscribed to token scanner scan requests");

  // Token scanner batch scan subscription
  await NATS.subscribe(
    SUBJECTS.TOKEN_SCANNER.SCAN_MULTIPLE,
    "token-scanner-scan-multiple",
    async (data) => {
      const { tokenAddresses, options = {} } = data;
      return await tokenScanner.scanMultipleTokens(tokenAddresses, options);
    },
    "APP"
  );
  logger.info("Subscribed to token scanner batch scan requests");

  // Token scanner get results subscription
  await NATS.subscribe(
    SUBJECTS.TOKEN_SCANNER.GET_SCAN_RESULTS,
    "token-scanner-get-results",
    async (data) => {
      const { tokenAddress } = data;
      return await tokenScanner.getScanResults(tokenAddress);
    },
    "APP"
  );
  logger.info("Subscribed to token scanner get results requests");

  // ========================================================================
  // AUTO-SCAN SUBSCRIPTIONS
  // ========================================================================

  // Auto-scan new tokens from manager stream
  await NATS.subscribe(
    SUBJECTS.MANAGER.LATEST,
    "token-scanner-auto-scan-latest",
    async (data) => {
      if (data && data.tokenAddress) {
        // Auto-start scan for new tokens (fire and forget)
        tokenScanner
          .scanToken(data.tokenAddress, { skipIfActive: true })
          .catch((err) => {
            logger.error(`Auto-scan failed for ${data.tokenAddress}:`, err);
          });
      }
    },
    "APP"
  );
  logger.info("Subscribed to latest token stream for auto-scanning");

  logger.info("All NATS subscriptions initialized");
};

module.exports = {
  initializeNatsSubscriptions,
};
