// All imports at the top
const { AppDataSource } = require("./postgres.service");
const TokenWatchlist = require("../entities/tokenWatchlist.entity");
const tokenStreamManager = require("./token-stream-manager.service");
const tokenScannerEvents = require("./event-emitter.service");
const { createLogger } = require("../utils/logger");
const { formatCurrency, formatPercent } = require("../utils/formatters");

const logger = createLogger("WATCHLIST-MANAGER");

/**
 * Watchlist Manager Service
 * Manages token watchlist subscriptions for market cap updates
 * Uses existing token-stream-manager for real-time data (no additional subscriptions needed!)
 */
class WatchlistManager {
  constructor() {
    // Map of tokenAddress -> Set of userIds interested in this token
    this.tokenSubscriptions = new Map();

    // Map of userId -> Set of tokenAddresses they're watching
    this.userWatchlists = new Map();

    // Cache for last known token data to calculate real-time changes
    this.tokenDataCache = new Map();

    // Pending update promises to prevent race conditions
    this.pendingUpdates = new Map();

    // Track processing start times to detect stuck updates
    this.processingStartTimes = new Map();

    // Timeout thresholds
    this.UPDATE_TIMEOUT_MS = 10000; // 10 seconds per update
    this.STUCK_UPDATE_THRESHOLD_MS = 30000; // 30 seconds to consider stuck

    // All timeframes in order
    this.ALL_TIMEFRAMES = [
      "1m",
      "5m",
      "15m",
      "30m",
      "1h",
      "2h",
      "3h",
      "4h",
      "5h",
      "6h",
      "12h",
      "24h",
    ];

    this.initialized = false;
  }

  /**
   * Initialize watchlist manager and listen to token updates
   */
  async initialize() {
    try {
      logger.info("Initializing watchlist manager");

      // Verify database connection and table exists
      if (!AppDataSource.isInitialized) {
        throw new Error("Database connection not initialized");
      }

      // Check if token_watchlist table exists
      const queryRunner = AppDataSource.createQueryRunner();
      try {
        await queryRunner.connect();
        const tableExists = await queryRunner.hasTable("token_watchlist");

        if (!tableExists) {
          logger.warn("token_watchlist table does not exist, creating it");
          await AppDataSource.synchronize();
          logger.info("token_watchlist table created successfully");
        }
      } finally {
        await queryRunner.release();
      }

      // Fetch all watchlists from database
      const watchlistRepo = AppDataSource.getRepository(TokenWatchlist);
      const allWatchlists = await watchlistRepo.find();

      logger.info(`Found ${allWatchlists.length} user watchlists`);

      // Process each watchlist
      for (const watchlist of allWatchlists) {
        const { userId, tokens } = watchlist;

        if (!tokens || tokens.length === 0) continue;

        // Store user's watchlist
        this.userWatchlists.set(userId, new Set(tokens));

        // Add user to each token's subscriber list
        for (const tokenAddress of tokens) {
          if (!this.tokenSubscriptions.has(tokenAddress)) {
            this.tokenSubscriptions.set(tokenAddress, new Set());
          }

          this.tokenSubscriptions.get(tokenAddress).add(userId);
        }
      }

      // Listen to token updates from the stream manager
      this.setupTokenUpdateListener();

      logger.info(
        `Initialized with ${this.tokenSubscriptions.size} unique tokens across ${allWatchlists.length} users`
      );

      // Start cleanup interval for stuck updates
      this.startCleanupInterval();

      this.initialized = true;
    } catch (error) {
      logger.error("Error initializing watchlist manager", error);
      throw error;
    }
  }

  /**
   * Cleanup stuck updates periodically
   */
  cleanupStuckUpdates() {
    const now = Date.now();
    const stuckTokens = [];

    for (const [
      tokenAddress,
      startTime,
    ] of this.processingStartTimes.entries()) {
      const processingTime = now - startTime;
      if (processingTime > this.STUCK_UPDATE_THRESHOLD_MS) {
        stuckTokens.push({ tokenAddress, processingTime });
      }
    }

    if (stuckTokens.length > 0) {
      logger.warn(`Found ${stuckTokens.length} stuck update(s)`, {
        stuckTokens: stuckTokens.map((t) => ({
          token: t.tokenAddress.slice(0, 8) + "...",
          stuckFor: `${Math.round(t.processingTime / 1000)}s`,
        })),
      });

      // Clear stuck updates
      for (const { tokenAddress } of stuckTokens) {
        this.pendingUpdates.delete(tokenAddress);
        this.processingStartTimes.delete(tokenAddress);
      }
    }
  }

  /**
   * Start periodic cleanup interval
   */
  startCleanupInterval() {
    // Cleanup every 30 seconds
    setInterval(() => {
      this.cleanupStuckUpdates();
    }, 30000);
  }

  /**
   * Setup listener for token updates from stream manager
   */
  setupTokenUpdateListener() {
    tokenScannerEvents.on("tokenUpdate", ({ tokenAddress, type, data }) => {
      if (!this.tokenSubscriptions.has(tokenAddress)) {
        return;
      }

      if (type === "primaryUpdate") {
        this.handlePrimaryUpdate(tokenAddress, data);
      }

      if (type === "statsUpdate") {
        this.handleStatsUpdate(tokenAddress, data);
      }

      if (type === "holdersListUpdate") {
        this.handleHoldersUpdate(tokenAddress, data);
      }
    });

    logger.info(
      "Listening to primaryUpdate, statsUpdate, and holdersListUpdate events"
    );
  }

  /**
   * Fetch token metadata (name, symbol, image, createdAt) from memory, DB, or service
   * @param {string} tokenAddress - Token address
   * @returns {Promise<Object>} Token metadata object with createdAt
   */
  async fetchTokenMetadata(tokenAddress) {
    try {
      // Try to get from memory first (token-stream-manager)
      const tokenMetadata = tokenStreamManager.activeTokens?.get(tokenAddress);
      if (tokenMetadata) {
        const tokenInfo =
          tokenMetadata.initialData?.tokenInfo ||
          tokenMetadata.data?.token ||
          tokenMetadata.data?.tokenInfo ||
          tokenMetadata.token;

        if (tokenInfo && (tokenInfo.name || tokenInfo.symbol)) {
          const createdAt =
            tokenInfo.createdAt ||
            tokenMetadata.initialData?.createdAt ||
            tokenMetadata.data?.createdAt ||
            tokenMetadata.createdAt ||
            null;

          return {
            name: tokenInfo.name || null,
            symbol: tokenInfo.symbol || null,
            image: tokenInfo.image || null,
            mint: tokenAddress,
            createdAt: createdAt,
          };
        }
      }

      // Try database
      const Token = require("../entities/token.entity");
      const tokenRepo = AppDataSource.getRepository(Token);
      const tokenFromDB = await tokenRepo.findOne({
        where: { tokenAddress },
      });

      if (
        tokenFromDB?.token &&
        (tokenFromDB.token.name || tokenFromDB.token.symbol)
      ) {
        return {
          name: tokenFromDB.token.name || null,
          symbol: tokenFromDB.token.symbol || null,
          image: tokenFromDB.token.image || null,
          mint: tokenAddress,
          createdAt: tokenFromDB.createdAt || null,
        };
      }

      // Try token service as fallback
      const tokenService = require("./token.service");
      const tokenDataResult = await tokenService.fetchTokenData(tokenAddress);
      const tokenData = tokenDataResult?.data;

      if (
        tokenData?.token &&
        (tokenData.token.name || tokenData.token.symbol)
      ) {
        return {
          name: tokenData.token.name || null,
          symbol: tokenData.token.symbol || null,
          image: tokenData.token.image || null,
          mint: tokenAddress,
          createdAt: tokenData.createdAt || tokenData.token?.createdAt || null,
        };
      }
    } catch (error) {
      logger.error(`Error fetching token metadata`, error, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });
    }

    // Fallback: return minimal data
    logger.warn(`No token metadata found, using fallback`, {
      tokenAddress: tokenAddress.slice(0, 8) + "...",
    });
    return {
      name: null,
      symbol: null,
      image: null,
      mint: tokenAddress,
      createdAt: null,
    };
  }

  /**
   * Build all timeframes with default value
   * @param {*} value - Default value for all timeframes
   * @returns {Object} - Object with all timeframes
   */
  buildAllTimeframeValues(value) {
    const result = {};
    for (const timeframe of this.ALL_TIMEFRAMES) {
      result[timeframe] = value;
    }
    return result;
  }

  /**
   * Extract all timeframes from stats data with cascading fallback
   * @param {Object} statsData - Stats data object
   * @returns {Object} - Stats object with all timeframes filled
   */
  extractAllTimeframes(statsData) {
    const getValue = (timeframe, property, fallbackValue = null) => {
      if (
        statsData[timeframe]?.[property] !== undefined &&
        statsData[timeframe]?.[property] !== null
      ) {
        return statsData[timeframe][property];
      }

      const currentIndex = this.ALL_TIMEFRAMES.indexOf(timeframe);
      if (currentIndex === -1) return fallbackValue;

      for (let i = currentIndex - 1; i >= 0; i--) {
        const fallbackTimeframe = this.ALL_TIMEFRAMES[i];
        if (
          statsData[fallbackTimeframe]?.[property] !== undefined &&
          statsData[fallbackTimeframe]?.[property] !== null
        ) {
          return statsData[fallbackTimeframe][property];
        }
      }

      return fallbackValue;
    };

    const getVolumeTotal = (timeframe) => {
      if (
        statsData[timeframe]?.volume?.total !== undefined &&
        statsData[timeframe]?.volume?.total !== null
      ) {
        return statsData[timeframe].volume.total;
      }

      const currentIndex = this.ALL_TIMEFRAMES.indexOf(timeframe);
      if (currentIndex === -1) return null;

      for (let i = currentIndex - 1; i >= 0; i--) {
        const fallbackTimeframe = this.ALL_TIMEFRAMES[i];
        if (
          statsData[fallbackTimeframe]?.volume?.total !== undefined &&
          statsData[fallbackTimeframe]?.volume?.total !== null
        ) {
          return statsData[fallbackTimeframe].volume.total;
        }
      }

      return null;
    };

    const result = {};
    for (const timeframe of this.ALL_TIMEFRAMES) {
      result[timeframe] = {
        priceChangePercentage: getValue(timeframe, "priceChangePercentage", 0),
        price: getValue(timeframe, "price", null),
        volume: {
          total: getVolumeTotal(timeframe),
        },
      };
    }

    return result;
  }

  /**
   * Handle primary update from Solana Tracker WebSocket
   * @param {string} tokenAddress - Token address
   * @param {Object} tokenData - Primary update data
   */
  async handlePrimaryUpdate(tokenAddress, tokenData) {
    const subscribers = this.tokenSubscriptions.get(tokenAddress);

    if (!subscribers || subscribers.size === 0) {
      return;
    }

    const newTimestamp = Date.now();

    // Check if there's already a pending update for this token
    const existingUpdate = this.pendingUpdates.get(tokenAddress);
    if (existingUpdate) {
      const startTime = this.processingStartTimes.get(tokenAddress);
      if (startTime) {
        const processingTime = newTimestamp - startTime;
        // If update is stuck (taking too long), clear it and process new one
        if (processingTime > this.UPDATE_TIMEOUT_MS) {
          logger.warn(`Clearing stuck primary update`, {
            tokenAddress: tokenAddress.slice(0, 8) + "...",
            stuckFor: `${Math.round(processingTime / 1000)}s`,
          });
          this.pendingUpdates.delete(tokenAddress);
          this.processingStartTimes.delete(tokenAddress);
        } else {
          // Update is still processing, skip this one
          return;
        }
      } else {
        // No start time tracked, skip
        return;
      }
    }

    // Check if this update is older than the cached one (using data timestamp if available)
    const cached = this.tokenDataCache.get(tokenAddress);
    const dataTimestamp = tokenData?.timestamp || tokenData?.data?.timestamp;
    if (
      cached &&
      cached.timestamp &&
      dataTimestamp &&
      cached.timestamp > dataTimestamp
    ) {
      logger.debug(`Skipping older update`, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        cachedTimestamp: cached.timestamp,
        dataTimestamp: dataTimestamp,
      });
      return;
    }

    // Track processing start time
    this.processingStartTimes.set(tokenAddress, newTimestamp);

    // Create promise to track this update with timeout protection
    const updatePromise = Promise.race([
      (async () => {
        try {
          const data = tokenData?.data || tokenData;

          // Extract market cap
          let marketCap = data?.marketCap?.usd || null;
          if (!marketCap && data?.price?.usd && data?.tokenSupply) {
            marketCap = data.price.usd * data.tokenSupply;
          }

          const liquidity = data?.liquidity?.usd || null;
          const priceUsd = data?.price?.usd || null;
          const priceQuote = data?.price?.quote || null;
          const txns = data?.txns || {};
          const volume24h = txns?.volume24h || txns?.volume || null;

          const existingCache = cached || {};
          const lastWatchlistData = existingCache.lastWatchlistData || {
            tokenAddress,
            token: {
              name: null,
              symbol: null,
              image: null,
              mint: tokenAddress,
              createdAt: null,
            },
            price: 0,
            marketCap: 0,
            priceInUsd: 0,
            liquidity: 0,
            volume: 0,
            priceChange: {
              percentages: this.buildAllTimeframeValues(0),
              values: this.buildAllTimeframeValues(0),
            },
            volumeChange: {
              percentages: this.buildAllTimeframeValues(0),
              values: this.buildAllTimeframeValues(0),
            },
            marketCapChange: 0,
            liquidityChange: 0,
            createdAt: null,
          };

          // Calculate market cap change
          const marketCapChange =
            marketCap && existingCache.marketCap
              ? ((marketCap - existingCache.marketCap) /
                  existingCache.marketCap) *
                100
              : lastWatchlistData.marketCapChange || 0;

          // Fetch token metadata (only if not already cached) with timeout
          let tokenMetadata;
          if (
            lastWatchlistData.token?.name &&
            lastWatchlistData.token?.symbol
          ) {
            tokenMetadata = lastWatchlistData.token;
          } else {
            // Add timeout protection for metadata fetch
            const metadataPromise = this.fetchTokenMetadata(tokenAddress);
            const timeoutPromise = new Promise((_, reject) =>
              setTimeout(
                () => reject(new Error("Metadata fetch timeout")),
                5000
              )
            );
            try {
              tokenMetadata = await Promise.race([
                metadataPromise,
                timeoutPromise,
              ]);
            } catch (error) {
              logger.warn(`Metadata fetch timeout or error, using cached`, {
                tokenAddress: tokenAddress.slice(0, 8) + "...",
                error: error.message,
              });
              // Use cached metadata or fallback
              tokenMetadata = lastWatchlistData.token || {
                name: null,
                symbol: null,
                image: null,
                mint: tokenAddress,
                createdAt: null,
              };
            }
          }

          // Get createdAt for frontend to calculate age
          const createdAt =
            tokenMetadata.createdAt || lastWatchlistData.createdAt;

          // Merge: Only update fields that come from primary update
          const watchlistData = {
            ...lastWatchlistData,
            token: tokenMetadata,
            price:
              priceUsd !== null && priceUsd !== undefined
                ? priceUsd
                : lastWatchlistData.price,
            marketCap:
              marketCap !== null && marketCap !== undefined
                ? marketCap
                : lastWatchlistData.marketCap,
            priceInUsd:
              priceUsd !== null && priceUsd !== undefined
                ? priceUsd
                : lastWatchlistData.priceInUsd,
            liquidity:
              liquidity !== null && liquidity !== undefined
                ? liquidity
                : lastWatchlistData.liquidity,
            volume:
              volume24h !== null && volume24h !== undefined
                ? volume24h
                : lastWatchlistData.volume,
            marketCapChange: marketCapChange,
            createdAt: createdAt,
          };

          logger.info(`Primary update merged`, {
            tokenAddress: tokenAddress.slice(0, 8) + "...",
            price: priceUsd,
            marketCap: marketCap,
            volume: volume24h,
          });

          // Update cache with primary data
          this.tokenDataCache.set(tokenAddress, {
            ...existingCache,
            marketCap,
            liquidity,
            priceUsd,
            priceQuote,
            volume24h,
            marketCapChange,
            timestamp: newTimestamp,
            lastWatchlistData: watchlistData,
          });

          // Emit unified event for WebSocket service to broadcast
          const EventEmitter = require("./event-emitter.service");
          EventEmitter.emit("watchlistUpdate", {
            tokenAddress,
            data: watchlistData,
            userIds: Array.from(subscribers),
            source: "primary",
          });

          // Calculate price change for logging
          const priceChange =
            priceUsd && existingCache.priceUsd
              ? ((priceUsd - existingCache.priceUsd) / existingCache.priceUsd) *
                100
              : 0;

          logger.info(`Emitted primary update to ${subscribers.size} users`, {
            tokenAddress: tokenAddress.slice(0, 8) + "...",
            price: formatCurrency(priceUsd),
            priceChange: formatPercent(priceChange),
            marketCap: formatCurrency(marketCap),
            marketCapChange: formatPercent(marketCapChange),
          });
        } catch (error) {
          logger.error("Error handling primary update", error, {
            tokenAddress: tokenAddress.slice(0, 8) + "...",
          });
        } finally {
          this.pendingUpdates.delete(tokenAddress);
          this.processingStartTimes.delete(tokenAddress);
        }
      })(),
      // Timeout promise
      new Promise((_, reject) =>
        setTimeout(
          () =>
            reject(
              new Error(
                `Primary update timeout after ${this.UPDATE_TIMEOUT_MS}ms`
              )
            ),
          this.UPDATE_TIMEOUT_MS
        )
      ),
    ]).catch((error) => {
      logger.error("Primary update failed or timed out", {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
      // Clean up on timeout/error
      this.pendingUpdates.delete(tokenAddress);
      this.processingStartTimes.delete(tokenAddress);
    });

    // Track this update
    this.pendingUpdates.set(tokenAddress, updatePromise);

    // Don't await - let it process in background
    updatePromise.catch(() => {
      // Error already logged above
    });
  }

  /**
   * Handle stats update from Solana Tracker WebSocket
   * @param {string} tokenAddress - Token address
   * @param {Object} statsData - Stats update data
   */
  async handleStatsUpdate(tokenAddress, statsData) {
    const subscribers = this.tokenSubscriptions.get(tokenAddress);

    if (!subscribers || subscribers.size === 0) {
      return;
    }

    try {
      // Extract all timeframes with cascading fallback
      const allStats = this.extractAllTimeframes(statsData);

      const cached = this.tokenDataCache.get(tokenAddress) || {};
      const lastWatchlistData = cached.lastWatchlistData || {
        tokenAddress,
        token: {
          name: null,
          symbol: null,
          image: null,
          mint: tokenAddress,
          createdAt: null,
        },
        price: 0,
        marketCap: 0,
        priceInUsd: 0,
        liquidity: 0,
        volume: 0,
        priceChange: {
          percentages: this.buildAllTimeframeValues(0),
          values: this.buildAllTimeframeValues(0),
        },
        volumeChange: {
          percentages: this.buildAllTimeframeValues(0),
          values: this.buildAllTimeframeValues(0),
        },
        marketCapChange: 0,
        liquidityChange: 0,
        createdAt: null,
      };

      // Build priceChange and volumeChange from stats
      const priceChangePercentages = {};
      const priceChangeValues = {};
      const volumeChangeValues = {};

      for (const timeframe of this.ALL_TIMEFRAMES) {
        if (allStats[timeframe]?.priceChangePercentage !== undefined) {
          priceChangePercentages[timeframe] =
            allStats[timeframe].priceChangePercentage;
        } else {
          priceChangePercentages[timeframe] =
            lastWatchlistData.priceChange?.percentages?.[timeframe] || 0;
        }

        if (
          allStats[timeframe]?.price !== undefined &&
          allStats[timeframe]?.price !== null
        ) {
          priceChangeValues[timeframe] = allStats[timeframe].price;
        } else {
          priceChangeValues[timeframe] =
            lastWatchlistData.priceChange?.values?.[timeframe] || 0;
        }

        if (
          allStats[timeframe]?.volume?.total !== undefined &&
          allStats[timeframe]?.volume?.total !== null
        ) {
          volumeChangeValues[timeframe] = allStats[timeframe].volume.total;
        } else {
          volumeChangeValues[timeframe] =
            lastWatchlistData.volumeChange?.values?.[timeframe] || 0;
        }
      }

      // Get current price from stats
      const currentPrice =
        allStats["24h"]?.price ||
        allStats["12h"]?.price ||
        allStats["6h"]?.price ||
        allStats["1h"]?.price ||
        allStats["5m"]?.price ||
        lastWatchlistData.price ||
        0;

      // Get createdAt for frontend to calculate age
      const createdAt = lastWatchlistData.createdAt;

      // Merge: Only update fields that come from stats update
      const watchlistData = {
        ...lastWatchlistData,
        price: currentPrice !== null ? currentPrice : lastWatchlistData.price,
        priceInUsd:
          currentPrice !== null ? currentPrice : lastWatchlistData.priceInUsd,
        volume:
          allStats["24h"]?.volume?.total !== undefined &&
          allStats["24h"]?.volume?.total !== null
            ? allStats["24h"].volume.total
            : lastWatchlistData.volume,
        priceChange: {
          percentages: priceChangePercentages,
          values: priceChangeValues,
        },
        volumeChange: {
          percentages: lastWatchlistData.volumeChange?.percentages || {},
          values: volumeChangeValues,
        },
      };

      logger.info(`Stats update merged`, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        price: currentPrice,
        volume: allStats["24h"]?.volume?.total,
        timeframes: Object.keys(priceChangePercentages).length,
      });

      // Update cache with stats
      this.tokenDataCache.set(tokenAddress, {
        ...cached,
        stats: statsData,
        allStats: allStats,
        statsTimestamp: Date.now(),
        lastWatchlistData: watchlistData,
      });

      // Emit unified event for WebSocket service to broadcast
      const EventEmitter = require("./event-emitter.service");
      EventEmitter.emit("watchlistUpdate", {
        tokenAddress,
        data: watchlistData,
        userIds: Array.from(subscribers),
        source: "stats",
      });

      logger.debug(`Emitted stats update to ${subscribers.size} users`, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        volume24h: formatCurrency(allStats["24h"]?.volume?.total),
        priceChange24h: formatPercent(allStats["24h"]?.priceChangePercentage),
      });
    } catch (error) {
      logger.error("Error handling stats update", error, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });
    }
  }

  /**
   * Handle holders list update
   * @param {string} tokenAddress - Token address
   * @param {Array} holdersData - Holders list data
   */
  async handleHoldersUpdate(tokenAddress, holdersData) {
    const subscribers = this.tokenSubscriptions.get(tokenAddress);

    if (!subscribers || subscribers.size === 0) {
      return;
    }

    try {
      const cached = this.tokenDataCache.get(tokenAddress) || {};
      const lastWatchlistData = cached.lastWatchlistData;

      if (!lastWatchlistData) {
        logger.warn("No cached watchlist data for holders update", {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
        });
        return;
      }

      // Merge holders data into existing watchlist data (just count, not full array)
      const watchlistData = {
        ...lastWatchlistData,
        holders: holdersData?.length || 0, // Just the count, not the array
      };

      logger.info(`Holders update merged`, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        holdersCount: holdersData?.length || 0,
      });

      // Update cache with holders data
      this.tokenDataCache.set(tokenAddress, {
        ...cached,
        holders: holdersData,
        holdersTimestamp: Date.now(),
        lastWatchlistData: watchlistData,
      });

      // Emit unified event for WebSocket service to broadcast
      const EventEmitter = require("./event-emitter.service");
      EventEmitter.emit("watchlistUpdate", {
        tokenAddress,
        data: watchlistData,
        userIds: Array.from(subscribers),
        source: "holders",
      });

      logger.info(`Emitted holders update to ${subscribers.size} users`, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        holdersCount: holdersData?.length || 0,
      });
    } catch (error) {
      logger.error("Error handling holders update", error, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
      });
    }
  }

  /**
   * Update user's watchlist
   * @param {string} userId - User ID
   * @param {string[]} tokens - Array of token addresses
   */
  async updateUserWatchlist(userId, tokens) {
    try {
      logger.info(`Updating watchlist for user ${userId}`, {
        tokenCount: tokens.length,
      });

      const oldTokens = this.userWatchlists.get(userId) || new Set();
      const newTokens = new Set(tokens);

      const tokensToAdd = tokens.filter((t) => !oldTokens.has(t));
      const tokensToRemove = Array.from(oldTokens).filter(
        (t) => !newTokens.has(t)
      );

      // Update database
      const watchlistRepo = AppDataSource.getRepository(TokenWatchlist);
      let watchlist = await watchlistRepo.findOne({ where: { userId } });

      if (!watchlist) {
        watchlist = watchlistRepo.create({ userId, tokens });
      } else {
        watchlist.tokens = tokens;
      }

      await watchlistRepo.save(watchlist);

      // Update in-memory structures
      this.userWatchlists.set(userId, newTokens);

      // Handle removed tokens
      for (const tokenAddress of tokensToRemove) {
        const subscribers = this.tokenSubscriptions.get(tokenAddress);
        if (subscribers) {
          subscribers.delete(userId);

          if (subscribers.size === 0) {
            this.tokenSubscriptions.delete(tokenAddress);
            logger.info(`No more users watching token`, {
              tokenAddress: tokenAddress.slice(0, 8) + "...",
            });

            // Unsubscribe from WebSocket token updater since no users are watching
            this.unsubscribeTokenFromWebSocket(tokenAddress);
          }
        }
      }

      // Handle added tokens
      for (const tokenAddress of tokensToAdd) {
        if (!this.tokenSubscriptions.has(tokenAddress)) {
          this.tokenSubscriptions.set(tokenAddress, new Set());
          logger.info(`Now tracking token`, {
            tokenAddress: tokenAddress.slice(0, 8) + "...",
          });

          // Subscribe to WebSocket token updater for real-time updates
          // Use lazy require to avoid circular dependencies
          try {
            // Try to get wsTokenUpdater from websocket service (if available)
            // This is a bit of a hack, but necessary to avoid circular dependencies
            const websocketService = require("./websocket.uws.service");
            const wsTokenUpdater = websocketService.getWsTokenUpdater?.();

            if (wsTokenUpdater) {
              await wsTokenUpdater.subscribeToToken(tokenAddress);
              logger.info(`Subscribed token to WebSocket updater`, {
                tokenAddress: tokenAddress.slice(0, 8) + "...",
              });
            } else {
              // Fallback: try the regular websocket service
              const websocketServiceRegular = require("./websocket.service");
              const wsTokenUpdaterRegular =
                websocketServiceRegular.getWsTokenUpdater?.();
              if (wsTokenUpdaterRegular) {
                await wsTokenUpdaterRegular.subscribeToToken(tokenAddress);
                logger.info(`Subscribed token to WebSocket updater (regular)`, {
                  tokenAddress: tokenAddress.slice(0, 8) + "...",
                });
              }
            }
          } catch (error) {
            // If WebSocket service is not initialized yet, that's okay
            // The token will be subscribed when the WebSocket service initializes
            logger.debug(
              `Could not subscribe token to WebSocket updater (may not be initialized yet)`,
              {
                tokenAddress: tokenAddress.slice(0, 8) + "...",
                error: error.message,
              }
            );
          }
        }

        this.tokenSubscriptions.get(tokenAddress).add(userId);
      }

      logger.info(`Updated watchlist for user ${userId}`, {
        added: tokensToAdd.length,
        removed: tokensToRemove.length,
      });

      return {
        statusCode: 200,
        message: "Watchlist updated successfully",
        data: { tokens },
        error: false,
      };
    } catch (error) {
      logger.error("Error updating watchlist", error, {
        userId,
      });
      return {
        statusCode: 500,
        message: "Error updating watchlist",
        data: null,
        error: true,
      };
    }
  }

  /**
   * Get user's watchlist
   * @param {string} userId - User ID
   * @returns {Promise<Object>} Watchlist data
   */
  async getUserWatchlist(userId) {
    try {
      logger.info(`Getting watchlist for user ${userId}`);
      const watchlistRepo = AppDataSource.getRepository(TokenWatchlist);
      const watchlist = await watchlistRepo.findOne({ where: { userId } });

      return {
        statusCode: 200,
        message: "success",
        data: { tokens: watchlist?.tokens || [] },
        error: false,
      };
    } catch (error) {
      logger.error("Error getting watchlist", error, {
        userId,
      });
      return {
        statusCode: 500,
        message: "Error fetching watchlist",
        data: null,
        error: true,
      };
    }
  }

  /**
   * Get statistics about watchlist subscriptions
   * @returns {Object} Statistics
   */
  getStats() {
    const now = Date.now();
    const processingTimes = Array.from(this.processingStartTimes.values()).map(
      (startTime) => now - startTime
    );
    const avgProcessingTime =
      processingTimes.length > 0
        ? processingTimes.reduce((a, b) => a + b, 0) / processingTimes.length
        : 0;
    const maxProcessingTime =
      processingTimes.length > 0 ? Math.max(...processingTimes) : 0;

    return {
      totalTokens: this.tokenSubscriptions.size,
      totalUsers: this.userWatchlists.size,
      totalSubscriptions: Array.from(this.tokenSubscriptions.values()).reduce(
        (sum, users) => sum + users.size,
        0
      ),
      pendingUpdates: this.pendingUpdates.size,
      processingUpdates: this.processingStartTimes.size,
      avgProcessingTimeMs: Math.round(avgProcessingTime),
      maxProcessingTimeMs: Math.round(maxProcessingTime),
      cacheSize: this.tokenDataCache.size,
    };
  }

  /**
   * Unsubscribe token from WebSocket updater
   * @param {string} tokenAddress - Token address
   */
  async unsubscribeTokenFromWebSocket(tokenAddress) {
    try {
      // Try to get wsTokenUpdater from websocket service
      const websocketService = require("./websocket.uws.service");
      const wsTokenUpdater = websocketService.getWsTokenUpdater?.();

      if (wsTokenUpdater) {
        await wsTokenUpdater.unsubscribeFromToken(tokenAddress);
        logger.info(`Unsubscribed token from WebSocket updater`, {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
        });
        return;
      }

      // Fallback: try the regular websocket service
      const websocketServiceRegular = require("./websocket.service");
      const wsTokenUpdaterRegular =
        websocketServiceRegular.getWsTokenUpdater?.();
      if (wsTokenUpdaterRegular) {
        await wsTokenUpdaterRegular.unsubscribeFromToken(tokenAddress);
        logger.info(`Unsubscribed token from WebSocket updater (regular)`, {
          tokenAddress: tokenAddress.slice(0, 8) + "...",
        });
      }
    } catch (error) {
      logger.warn(`Could not unsubscribe token from WebSocket updater`, {
        tokenAddress: tokenAddress.slice(0, 8) + "...",
        error: error.message,
      });
    }
  }

  /**
   * Handle user disconnect - cleanup tokens if no other users are watching
   * @param {string} userId - User ID
   */
  async handleUserDisconnect(userId) {
    try {
      const userTokens = this.userWatchlists.get(userId);
      if (!userTokens || userTokens.size === 0) {
        return;
      }

      logger.info(`Handling disconnect for user ${userId}`, {
        tokenCount: userTokens.size,
      });

      // Remove user from watchlist
      this.userWatchlists.delete(userId);

      // Check each token and unsubscribe if no other users are watching
      for (const tokenAddress of userTokens) {
        const subscribers = this.tokenSubscriptions.get(tokenAddress);
        if (subscribers) {
          subscribers.delete(userId);

          if (subscribers.size === 0) {
            // No more users watching this token
            this.tokenSubscriptions.delete(tokenAddress);
            logger.info(`No more users watching token, unsubscribing`, {
              tokenAddress: tokenAddress.slice(0, 8) + "...",
            });

            // Unsubscribe from WebSocket token updater
            await this.unsubscribeTokenFromWebSocket(tokenAddress);
          }
        }
      }
    } catch (error) {
      logger.error("Error handling user disconnect", error, {
        userId,
      });
    }
  }

  /**
   * Get token data cache (for external access)
   * @returns {Map} Token data cache
   */
  getTokenDataCache() {
    return this.tokenDataCache;
  }
}

// Export singleton instance
module.exports = new WatchlistManager();
