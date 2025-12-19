/**
 * Shared Database Service
 *
 * Provides read-only connections to shared databases.
 * Usage:
 *   const SharedDB = require('./shared-db.service');
 *
 *   // Get a specific shared database
 *   const walletDB = SharedDB.get('wallet_prod');
 *   const user = await walletDB.getRepository(User).findOne({ where: { id: userId } });
 *
 *   // Or use the helper
 *   const user = await SharedDB.query('wallet_prod', User, { where: { id: userId } });
 */

const { DataSource } = require("typeorm");
const config = require("../config");

// Cache for initialized data sources
const sharedConnections = new Map();

// Connection pool settings (read-only optimized)
const connectionPoolConfig = {
  keepAlive: true,
  max: 5,
  min: 0,
  idleTimeoutMillis: 60000,
  connectionTimeoutMillis: 30000,
  statement_timeout: 30000,
};

function parseSharedDatabases() {
  const sharedDbEnv = config.DB.POSTGRES_SHARED_DB || "";
  if (!sharedDbEnv) return [];

  return sharedDbEnv
    .split(",")
    .map((db) => db.trim())
    .filter((db) => db.length > 0);
}

function getBaseUrl() {
  const masterUrl = config.DB.POSTGRES_MASTER_URL || "";
  if (!masterUrl) return "";

  const afterProtocol = masterUrl.split("://")[1] || "";
  const hasDbInUrl = afterProtocol.includes("/");

  if (hasDbInUrl) {
    const lastSlash = masterUrl.lastIndexOf("/");
    return masterUrl.substring(0, lastSlash);
  }

  return masterUrl;
}

async function getSharedConnection(dbName, entities = []) {
  if (sharedConnections.has(dbName)) {
    const existing = sharedConnections.get(dbName);
    if (existing.isInitialized) {
      return existing;
    }
  }

  const allowedDbs = parseSharedDatabases();
  if (!allowedDbs.includes(dbName)) {
    throw new Error(
      `Database "${dbName}" is not in POSTGRES_SHARED_DB. ` +
      `Allowed: ${allowedDbs.join(", ") || "(none)"}`
    );
  }

  const baseUrl = getBaseUrl();
  const connectionUrl = `${baseUrl}/${dbName}`;

  console.log(`🔗 Creating shared connection to: ${dbName}`);
  console.log(`   Base URL: ${baseUrl}`);
  console.log(`   Connection URL: ${connectionUrl}`);

  const replicaUrl = config.DB.POSTGRES_REPLICA_URL;
  let dataSource;
  let finalUrl;

  if (replicaUrl && replicaUrl !== "") {
    // Extract base URL from replica URL (same logic as getBaseUrl)
    const afterProtocol = replicaUrl.split("://")[1] || "";
    const hasDbInUrl = afterProtocol.includes("/");
    
    let replicaBase;
    if (hasDbInUrl) {
      const lastSlash = replicaUrl.lastIndexOf("/");
      replicaBase = replicaUrl.substring(0, lastSlash);
    } else {
      replicaBase = replicaUrl;
    }
    
    finalUrl = `${replicaBase}/${dbName}`;
    console.log(`   Using replica URL: ${finalUrl}`);
    dataSource = new DataSource({
      type: "postgres",
      url: finalUrl,
      synchronize: false,
      logging: false,
      ssl: { rejectUnauthorized: false },
      entities: entities,
      extra: connectionPoolConfig,
    });
  } else {
    finalUrl = connectionUrl;
    console.log(`   Using master URL: ${finalUrl}`);
    dataSource = new DataSource({
      type: "postgres",
      url: finalUrl,
      synchronize: false,
      logging: false,
      ssl: { rejectUnauthorized: false },
      entities: entities,
      extra: connectionPoolConfig,
    });
  }

  try {
    await dataSource.initialize();
    console.log(`✅ Shared connection to "${dbName}" established`);
    sharedConnections.set(dbName, dataSource);
    return dataSource;
  } catch (error) {
    console.error(
      `❌ Failed to connect to shared database "${dbName}":`,
      error.message
    );
    throw error;
  }
}

async function query(dbName, entity, options = {}) {
  const connection = await getSharedConnection(dbName, [entity]);
  return connection.getRepository(entity).findOne(options);
}

async function queryMany(dbName, entity, options = {}) {
  const connection = await getSharedConnection(dbName, [entity]);
  return connection.getRepository(entity).find(options);
}

async function closeAll() {
  for (const [dbName, dataSource] of sharedConnections) {
    if (dataSource.isInitialized) {
      console.log(`🔌 Closing shared connection to: ${dbName}`);
      await dataSource.destroy();
    }
  }
  sharedConnections.clear();
}

function getConfiguredDatabases() {
  return parseSharedDatabases();
}

function isDatabaseShared(dbName) {
  return parseSharedDatabases().includes(dbName);
}

module.exports = {
  get: getSharedConnection,
  query,
  queryMany,
  closeAll,
  getConfiguredDatabases,
  isDatabaseShared,
};

