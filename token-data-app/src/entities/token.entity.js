const EntitySchema = require("typeorm").EntitySchema;

module.exports = new EntitySchema({
  name: "Token",
  tableName: "tokens",
  columns: {
    id: { primary: true, type: "uuid", generated: "uuid" },
    // Version counter for update tracking (prevents stale data overwrites)
    _v: {
      type: "int",
      default: 1,
      nullable: true,
      comment: "Version counter - increments with each update",
    },
    // Core identifiers
    tokenAddress: {
      type: "varchar",
      nullable: false,
      unique: true,
      comment: "Token mint address",
    },
    token: { type: "jsonb", nullable: false },
    socials: {
      type: "jsonb",
      nullable: true,
      comment: "Token social media links",
    },
    pools: { type: "jsonb", nullable: true },
    pool: { type: "jsonb", nullable: true },
    launchPadName: { type: "varchar", default: null, nullable: true },
    marketName: { type: "varchar", default: null, nullable: true },
    verified: { type: "boolean", default: false, nullable: true },
    curvePercentage: {
      type: "decimal",
      precision: 10,
      scale: 2,
      default: 0,
      nullable: true,
    },
    age: { type: "int", default: 1, nullable: true },
    createdAt: { type: "bigint", nullable: true },
    creation: {
      type: "jsonb",
      nullable: true,
      comment: "Token creation metadata: creator, created_tx, created_time",
    },
    tokenSupply: { type: "decimal", precision: 30, scale: 2, nullable: true },
    priceInSol: { type: "decimal", precision: 30, scale: 20, nullable: true },
    priceInUsd: { type: "decimal", precision: 30, scale: 20, nullable: true },
    price: { type: "jsonb", nullable: true },
    liquidity: { type: "jsonb", nullable: true },
    volume: { type: "jsonb", nullable: true },
    marketCap: { type: "jsonb", nullable: true },
    risk: { type: "jsonb", nullable: true },
    buys: { type: "int", default: 0, nullable: true },
    sells: { type: "int", default: 0, nullable: true },
    txns: { type: "int", default: 0, nullable: true },
    percentages: { type: "jsonb", nullable: true },
    devAddress: { type: "varchar", nullable: true },
    devHoldings: { type: "decimal", precision: 30, scale: 10, nullable: true },
    devHoldingsPercentage: {
      type: "decimal",
      precision: 10,
      scale: 2,
      default: 0,
      nullable: true,
    },
    dexScreener: { type: "jsonb", nullable: true },
    dexScreenerFetchedTimestamp: {
      type: "timestamp",
      default: () => "CURRENT_TIMESTAMP",
      nullable: true,
    },
    // Simplified holder analytics
    holdersCount: { type: "int", default: 0, nullable: true },
    topHoldersCount: { type: "int", default: 0, nullable: true },
    holdersPercentage: {
      type: "decimal",
      precision: 10,
      scale: 2,
      default: 0,
      nullable: true,
    },
    topTenHoldersPercentage: {
      type: "decimal",
      precision: 10,
      scale: 2,
      default: 0,
      nullable: true,
    },

    volume24h: {
      type: "decimal",
      default: 0,
      precision: 30,
      scale: 10,
      nullable: true,
    },
    snipers: { type: "jsonb", nullable: true },
    insiders: { type: "jsonb", nullable: true },
    bundleId: { type: "varchar", nullable: true },
    bundled: { type: "int", default: 0, nullable: true },
    rugged: { type: "boolean", default: false, nullable: true },
    kol: { type: "int", default: 0, nullable: true },
    bubbleMap: { type: "jsonb", nullable: true },
    bubbleMapCluster: { type: "jsonb", nullable: true },
    bundleCount: { type: "int", default: 0, nullable: true },
    updatedAt: {
      type: "timestamp",
      default: () => "CURRENT_TIMESTAMP",
      onUpdate: "CURRENT_TIMESTAMP",
    },
  },
  relations: {
    tokenScan: {
      type: "one-to-one",
      target: "TokenScan",
      inverseSide: "token",
    },
  },
  // Recommended indices for your Token entity
  indices: [
    // Existing
    { name: "IDX_TOKEN_ADDRESS", columns: ["tokenAddress"] },

    // Performance queries - most important
    { name: "IDX_TOKEN_VOLUME_24H", columns: ["volume24h"] },
    { name: "IDX_TOKEN_PRICE_USD", columns: ["priceInUsd"] },
    { name: "IDX_TOKEN_AGE", columns: ["age"] },

    // Status and filtering
    { name: "IDX_TOKEN_VERIFIED", columns: ["verified"] },
    { name: "IDX_TOKEN_RUGGED", columns: ["rugged"] },

    // Trading activity
    { name: "IDX_TOKEN_TXNS", columns: ["txns"] },
    { name: "IDX_TOKEN_BUYS_SELLS", columns: ["buys", "sells"] },

    // Holder metrics
    { name: "IDX_TOKEN_HOLDERS_COUNT", columns: ["holdersCount"] },
    { name: "IDX_TOKEN_DEV_HOLDINGS_PCT", columns: ["devHoldingsPercentage"] },

    // Risk and security
    { name: "IDX_TOKEN_BUNDLE_COUNT", columns: ["bundleCount"] },
    { name: "IDX_TOKEN_KOL", columns: ["kol"] },

    // Time-based queries
    { name: "IDX_TOKEN_CREATED_AT", columns: ["createdAt"] },
    { name: "IDX_TOKEN_UPDATED_AT", columns: ["updatedAt"] },

    // Composite indices for common query patterns
    {
      name: "IDX_TOKEN_VERIFIED_VOLUME",
      columns: ["verified", "volume24h"],
    },
    {
      name: "IDX_TOKEN_ACTIVE_TOKENS",
      columns: ["rugged", "verified"],
    },
    {
      name: "IDX_TOKEN_PERFORMANCE",
      columns: ["volume24h", "txns", "age"],
    },
    {
      name: "IDX_TOKEN_SAFETY",
      columns: ["rugged", "verified", "devHoldingsPercentage"],
    },
  ],
});
