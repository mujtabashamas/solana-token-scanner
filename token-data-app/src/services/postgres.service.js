const { DataSource } = require("typeorm");
const { Client } = require("pg"); // <-- Add this
const config = require("../config");
const fs = require("fs");
// Import entity schemas
const Token = require("../entities/token.entity");
const HolderAnalytics = require("../entities/holder-analytics.entity");
const TokenWatchlist = require("../entities/tokenWatchlist.entity");
const KolsWallets = require("../entities/kols-wallets.entity");
const TokenScan = require("../entities/token-scan.entity");
const Preset = require("../entities/preset.entity");

// Split your env into two URL vars:
const MASTER_URL = config.DB.POSTGRES_MASTER_URL; // e.g. app-aurora-db.cluster-...amazonaws.com
const REPLICA_URL = config.DB.POSTGRES_REPLICA_URL; // e.g. app-aurora-db.cluster-ro-...amazonaws.com

// Determine if SSL should be used (disable for localhost)
const isLocalhost = MASTER_URL && (MASTER_URL.includes('localhost') || MASTER_URL.includes('127.0.0.1'));
const sslConfig = isLocalhost ? false : { rejectUnauthorized: false };

// Normal AppDataSource (used AFTER database exists)
let AppDataSource;

// Enhanced connection pool settings for AWS Aurora Serverless
const connectionPoolConfig = {
  keepAlive: true, // Keeps TCP socket open
  max: 20, // Increased max connections for better concurrency
  min: 2, // Keep 2 connections warm to avoid cold starts
  idleTimeoutMillis: 30000, // Close idle connections after 30s (Aurora Serverless friendly)
  connectionTimeoutMillis: 60000, // Increased to 60s for Aurora Serverless cold starts
  acquireTimeoutMillis: 60000, // Time to wait for connection from pool
  statement_timeout: 30000, // 30s query timeout
};

if (config.DB.POSTGRES_REPLICA_URL && config.DB.POSTGRES_REPLICA_URL !== "") {
  AppDataSource = new DataSource({
    type: "postgres",
    replication: {
      master: {
        url: MASTER_URL,
        ssl: sslConfig,
      },
      slaves: [
        {
          url: REPLICA_URL,
          ssl: sslConfig,
        },
      ],
    },
    synchronize: true,
    logging: false,
    ssl: sslConfig,
    entities: [
      Token,
      HolderAnalytics,
      TokenWatchlist,
      KolsWallets,
      TokenScan,
      Preset,
    ],
    extra: connectionPoolConfig,
  });
} else {
  AppDataSource = new DataSource({
    type: "postgres",
    url: MASTER_URL,
    synchronize: true,
    logging: false,
    ssl: sslConfig,
    entities: [
      Token,
      HolderAnalytics,
      TokenWatchlist,
      KolsWallets,
      TokenScan,
      Preset,
    ],
    extra: connectionPoolConfig,
  });
}

/**
 * Sleep utility for retry delays with exponential backoff
 * @param {number} ms - Milliseconds to sleep
 */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Calculate exponential backoff delay
 * @param {number} attempt - Current attempt number (0-indexed)
 * @param {number} baseDelay - Base delay in milliseconds
 * @param {number} maxDelay - Maximum delay in milliseconds
 */
const getBackoffDelay = (attempt, baseDelay = 2000, maxDelay = 30000) => {
  const delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
  // Add jitter to prevent thundering herd
  return delay + Math.random() * 1000;
};

/**
 * Function to create database if it doesn't exist with retry logic
 * Optimized for AWS Aurora Serverless cold starts
 */
const createDatabaseIfNotExists = async (retries = 5) => {
  const databaseName = MASTER_URL.split("/").pop();

  for (let attempt = 0; attempt < retries; attempt++) {
    const client = new Client({
      connectionString: MASTER_URL.replace(databaseName, "postgres"),
      ssl: sslConfig,
      connectionTimeoutMillis: 60000, // 60s timeout for Aurora Serverless
    });

    try {
      console.log(
        `🔌 Attempting to connect to PostgreSQL (attempt ${
          attempt + 1
        }/${retries})...`
      );
      await client.connect();
      console.log("✅ Connected to server. Checking for database...");

      const res = await client.query(
        `SELECT 1 FROM pg_database WHERE datname='${databaseName}'`
      );

      if (res.rowCount === 0) {
        console.log(
          `📦 Database "${databaseName}" does not exist. Creating...`
        );
        await client.query(`CREATE DATABASE "${databaseName}"`);
        console.log(`✅ Database "${databaseName}" created successfully.`);
      } else {
        console.log(`✅ Database "${databaseName}" already exists.`);
      }

      await client.end();
      return; // Success, exit function
    } catch (error) {
      await client.end().catch(() => {}); // Safely close connection

      const isLastAttempt = attempt === retries - 1;
      const isTimeoutError =
        error.message?.includes("timeout") || error.code === "ETIMEDOUT";
      const isConnectionError =
        error.code === "ECONNREFUSED" || error.code === "ENOTFOUND";

      if (isLastAttempt) {
        console.error(
          `❌ Failed to connect after ${retries} attempts:`,
          error.message
        );
        throw error;
      }

      if (isTimeoutError || isConnectionError) {
        const delay = getBackoffDelay(attempt);
        console.warn(
          `⚠️  Connection attempt ${attempt + 1} failed: ${error.message}`
        );
        console.log(
          `⏳ Aurora Serverless may be waking up. Retrying in ${Math.round(
            delay / 1000
          )}s...`
        );
        await sleep(delay);
      } else {
        // Non-retryable error
        console.error("❌ Non-retryable database error:", error);
        throw error;
      }
    }
  }
};

/**
 * Connect to PostgreSQL with retry logic optimized for AWS Aurora Serverless
 * Handles cold starts, network issues, and synchronization errors
 * @param {number} maxRetries - Maximum number of connection attempts
 */
const connectPostgres = async (maxRetries = 5) => {
  console.log(
    `🚀 Starting PostgreSQL connection process (max ${maxRetries} retries)...`
  );

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      // Step 1: Ensure database exists (with its own retry logic)
      await createDatabaseIfNotExists();

      // Step 2: Initialize AppDataSource with synchronization
      console.log(
        `🔌 Initializing TypeORM DataSource (attempt ${
          attempt + 1
        }/${maxRetries})...`
      );

      try {
        await AppDataSource.initialize();
        console.log(
          "✅ PostgreSQL connected successfully with synchronization"
        );

        // Run synchronization explicitly to ensure all tables are created
        await AppDataSource.synchronize();
        console.log("✅ Database schema synchronized successfully");
        return; // Success!
      } catch (syncError) {
        // Handle synchronization-specific errors
        if (
          syncError.message?.includes("IDX_TOKEN_PAUSED") ||
          syncError.message?.includes("index") ||
          syncError.message?.includes("does not exist")
        ) {
          console.warn(
            "⚠️  Synchronization failed due to index issues, trying without sync..."
          );

          // Destroy the failed connection first
          if (AppDataSource.isInitialized) {
            await AppDataSource.destroy();
          }

          // Temporarily disable sync and reconnect
          AppDataSource.setOptions({ synchronize: false });

          try {
            await AppDataSource.initialize();
            console.log(
              "✅ PostgreSQL connected successfully without synchronization"
            );
            console.warn(
              "⚠️  WARNING: Database schema may be incomplete. Manual migration may be required."
            );
            return; // Success!
          } catch (noSyncError) {
            console.error(
              "❌ Failed to connect even without synchronization:",
              noSyncError.message
            );
            throw noSyncError;
          }
        } else {
          // Re-throw if it's not a sync-related error
          throw syncError;
        }
      }
    } catch (err) {
      const isLastAttempt = attempt === maxRetries - 1;
      const isTimeoutError =
        err.message?.includes("timeout") ||
        err.message?.includes("ETIMEDOUT") ||
        err.code === "ETIMEDOUT";
      const isConnectionError =
        err.code === "ECONNREFUSED" ||
        err.code === "ENOTFOUND" ||
        err.message?.includes("Connection terminated");

      // Clean up failed connection
      if (AppDataSource.isInitialized) {
        try {
          await AppDataSource.destroy();
        } catch (destroyErr) {
          console.warn(
            "⚠️  Error destroying failed connection:",
            destroyErr.message
          );
        }
      }

      if (isLastAttempt) {
        console.error(
          `❌ PostgreSQL connection failed after ${maxRetries} attempts`
        );
        console.error("Error details:", err.message);
        console.error("\n💡 Troubleshooting tips:");
        console.error("  1. Check if Aurora Serverless cluster is running");
        console.error("  2. Verify POSTGRES_MASTER_URL environment variable");
        console.error(
          "  3. Ensure security groups allow connections from this service"
        );
        console.error("  4. Check if database credentials are correct");
        throw err; // Throw instead of process.exit to allow proper error handling
      }

      if (isTimeoutError || isConnectionError) {
        const delay = getBackoffDelay(attempt);
        console.warn(
          `⚠️  Connection attempt ${attempt + 1} failed: ${err.message}`
        );
        console.log(
          `⏳ Retrying in ${Math.round(
            delay / 1000
          )}s... (Aurora Serverless may be scaling)`
        );
        await sleep(delay);
      } else {
        // Non-retryable error
        console.error("❌ Non-retryable PostgreSQL error:", err.message);
        console.error(err);
        throw err; // Throw instead of process.exit to allow proper error handling
      }
    }
  }
};

module.exports = { connectPostgres, AppDataSource };
