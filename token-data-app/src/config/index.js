require("dotenv").config();

const getServerList = (uri) => uri.split(",").map((url) => url.trim());

module.exports = {
  ENV: process.env.NODE_ENV || "development",
  PORT: process.env.PORT || 3000,
  ENCRYPTION_KEY: process.env.ENCRYPTION_KEY,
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
};
