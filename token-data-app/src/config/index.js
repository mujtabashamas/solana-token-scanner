require("dotenv").config();

const getServerList = (uri) => uri.split(",").map((url) => url.trim());

module.exports = {
  ENV: process.env.NODE_ENV || "development",
  PORT: process.env.PORT || 3000,
  ENCRYPTION_KEY: process.env.ENCRYPTION_KEY,

  // Authentication
  JWT_SECRET: process.env.JWT_SECRET || "your-super-secret-jwt-key",
  API_SECRET_KEY: process.env.API_SECRET_KEY || "REDACTED",
  WS_AUTH_REQUIRED: process.env.WS_AUTH_REQUIRED === "true", // Set to true to require auth
  WS_PUBLIC_ENDPOINTS: ["/ws/chart"], // Endpoints that allow public access (with optional auth)

  SOLANA_RPC_URL: process.env.SOLANA_RPC_URL,
  HELIUS_API_SERVER: process.env.HELIUS_API_SERVER,
  HELIUS_RPC_SERVER: process.env.HELIUS_RPC_SERVER,
  HELIUS_API_KEY: process.env.HELIUS_API_KEY,
  NATS: {
    APP: {
      servers: getServerList(process.env.NATS_APP_URL),
      user: process.env.NATS_USER || "natser",
      pass: process.env.NATS_PASSWORD || "REDACTED",
      ackTimeout: 60000,
      connectTimeout: 60000,
    },
    WORKER: {
      servers: getServerList(process.env.NATS_WORKER_URL),
      user: process.env.NATS_USER || "natser",
      pass: process.env.NATS_PASSWORD || "REDACTED",
      ackTimeout: 60000,
      connectTimeout: 60000,
    },
    TIMEOUT: 120000, // 120 seconds - NATS request timeout
  },
  DB: {
    POSTGRES_MASTER_URL: process.env.POSTGRES_MASTER_URL,
    POSTGRES_REPLICA_URL: process.env.POSTGRES_REPLICA_URL,
    POSTGRES_MAIN_DB: process.env.POSTGRES_MAIN_DB,
    POSTGRES_SHARED_DB: process.env.POSTGRES_SHARED_DB,
    MONGO_URL: process.env.MONGO_URL,
  },
  // NATS Subjects
  SUBJECTS: {
    WORKER_SUBJECT: process.env.NATS_WORKER_SUBJECT,
    WORKER_SUBJECT_GROUP: process.env.NATS_WORKER_SUBJECT_GROUP,
    APP_SUBJECT: process.env.NATS_APP_SUBJECT,
    APP_SUBJECT_GROUP: process.env.NATS_APP_SUBJECT_GROUP,
  },
  APP: {
    NAME: process.env.APP_NAME || "Token Scanner Service",
    URL: process.env.APP_URL,
  },
  BITQUERY_ACCESS_TOKEN: process.env.BITQUERY_ACCESS_TOKEN,
  SOL_TRACKER_API_KEY: process.env.SOL_TRACKER_API_KEY,
  SOL_TRACKER_WS_URL: process.env.SOL_TRACKER_WS_URL,
  ZENROWS_API_KEY: process.env.ZENROWS_API_KEY,
  RPCFAST_X_TOKEN: process.env.RPCFAST_X_TOKEN,

  // ============================================================================
  // TOKEN SCANNER CONFIGURATION
  // ============================================================================
  SCANNER: {
    // Module execution concurrency (how many modules run in parallel)
    // Lower = less API load, Higher = faster scans
    MODULE_CONCURRENCY_LIMIT: parseInt(process.env.SCANNER_MODULE_CONCURRENCY_LIMIT) || 4,

    // Reactive scanning (re-scan triggers)
    RESCAN: {
      // Minimum time between re-scans for same token (ms)
      MIN_INTERVAL: parseInt(process.env.SCANNER_RESCAN_MIN_INTERVAL) || 60 * 1000, // 1 minute

      // Debounce delay before triggering re-scan (ms)
      DEBOUNCE_DELAY: parseInt(process.env.SCANNER_RESCAN_DEBOUNCE_DELAY) || 5 * 1000, // 5 seconds

      // Maximum triggers to accumulate before forcing scan
      MAX_ACCUMULATED_TRIGGERS: parseInt(process.env.SCANNER_RESCAN_MAX_TRIGGERS) || 10,

      // Modules to run on different trigger types
      TRIGGER_MODULES: {
        holdersChanged: ["top-holders", "whale-wallets", "fresh-wallets", "kol-wallets"],
        transactionUpdate: ["early-buyers"],
        periodic: ["bundle-checker", "top-holders", "early-buyers", "fresh-wallets", "whale-wallets"],
      },
    },

    // Cache configuration
    CACHE: {
      // Cache TTL (time to live) - how long before data is considered stale (ms)
      DEFAULT_TTL: parseInt(process.env.SCANNER_CACHE_TTL) || 5 * 60 * 1000, // 5 minutes

      // Maximum tokens to keep in cache
      MAX_SIZE: parseInt(process.env.SCANNER_CACHE_MAX_SIZE) || 500,

      // Minimum time between scans for same token (rate limiting) (ms)
      MIN_SCAN_INTERVAL: parseInt(process.env.SCANNER_CACHE_MIN_SCAN_INTERVAL) || 30 * 1000, // 30 seconds

      // How often to sync cache to database (ms)
      DB_SYNC_INTERVAL: parseInt(process.env.SCANNER_CACHE_DB_SYNC_INTERVAL) || 60 * 1000, // 1 minute

      // How often to run cache cleanup (ms)
      CLEANUP_INTERVAL: parseInt(process.env.SCANNER_CACHE_CLEANUP_INTERVAL) || 30 * 1000, // 30 seconds

      // How often to process scan queue (ms)
      QUEUE_PROCESS_INTERVAL: parseInt(process.env.SCANNER_CACHE_QUEUE_INTERVAL) || 5 * 1000, // 5 seconds

      // Priority weights for scan scheduling
      PRIORITY_WEIGHTS: {
        clientCount: parseInt(process.env.SCANNER_PRIORITY_CLIENT_COUNT) || 10,
        staleness: parseInt(process.env.SCANNER_PRIORITY_STALENESS) || 5,
        activityLevel: parseInt(process.env.SCANNER_PRIORITY_ACTIVITY) || 3,
      },
    },

    // Metrics and rate limiting configuration
    METRICS: {
      // Rate limits per minute for external APIs
      RATE_LIMITS: {
        helius: parseInt(process.env.SCANNER_RATE_LIMIT_HELIUS) || 100,
        solanatracker: parseInt(process.env.SCANNER_RATE_LIMIT_SOLANATRACKER) || 60,
        default: parseInt(process.env.SCANNER_RATE_LIMIT_DEFAULT) || 50,
      },

      // Sliding window size for rate limiting (ms)
      RATE_WINDOW: parseInt(process.env.SCANNER_RATE_WINDOW) || 60 * 1000, // 1 minute

      // Metrics retention period (ms)
      METRICS_RETENTION: parseInt(process.env.SCANNER_METRICS_RETENTION) || 60 * 60 * 1000, // 1 hour

      // How often to clean up old metrics (ms)
      CLEANUP_INTERVAL: parseInt(process.env.SCANNER_METRICS_CLEANUP_INTERVAL) || 5 * 60 * 1000, // 5 minutes

      // Retry configuration
      MAX_RETRIES: parseInt(process.env.SCANNER_MAX_RETRIES) || 3,
      RETRY_BASE_DELAY: parseInt(process.env.SCANNER_RETRY_BASE_DELAY) || 1000, // 1 second
      RETRY_MAX_DELAY: parseInt(process.env.SCANNER_RETRY_MAX_DELAY) || 30000, // 30 seconds
    },
  },
};
