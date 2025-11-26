const EntitySchema = require('typeorm').EntitySchema;

module.exports = new EntitySchema({
  name: 'TokenScan',
  tableName: 'token_scans',
  columns: {
    id: { primary: true, type: 'uuid', generated: 'uuid' },
    // Core identifiers
    token_address: { type: 'varchar', nullable: false, unique: true, comment: 'Token mint address' },
    bundle_data: { type: 'jsonb', nullable: true, default: null },
    tracked_wallets: { type: 'jsonb', nullable: true, default: null },
    kol_wallets: { type: 'jsonb', nullable: true, default: null },
    whale_wallets: { type: 'jsonb', nullable: true, default: null },
    fresh_wallets: { type: 'jsonb', nullable: true, default: null },
    top_holder_wallets: { type: 'jsonb', nullable: true, default: null },
    early_buyer_wallets: { type: 'jsonb', nullable: true, default: null },
    dev_tokens_history: { type: 'jsonb', nullable: true, default: null },
    similar_tokens: { type: 'jsonb', nullable: true, default: null },
    status: { type: 'varchar', nullable: true, default: null },
    updated_at: { type: 'timestamp', default: () => 'CURRENT_TIMESTAMP', onUpdate: 'CURRENT_TIMESTAMP' },
  },
  relations: {
    token: {
      type: 'one-to-one',
      target: 'Token',
      inverseSide: 'tokenScan'
    }
  },
  indices: [
    // Core lookup - CRITICAL
    { name: 'IDX_TOKEN_SCAN_ADDRESS', columns: ['token_address'] },

    // Status filtering - CRITICAL for task management
    { name: 'IDX_TOKEN_SCAN_STATUS', columns: ['status'] },

    // Time-based queries for cache invalidation and updates
    { name: 'IDX_TOKEN_SCAN_UPDATED_AT', columns: ['updated_at'] },

    // JSONB indices for complex queries (if supported by your PostgreSQL version)
    // These are partial indices for better performance on large JSONB fields
    {
      name: 'IDX_TOKEN_SCAN_HAS_BUNDLE_DATA',
      columns: ['token_address'],
      where: "bundle_data IS NOT NULL"
    },
    {
      name: 'IDX_TOKEN_SCAN_HAS_KOL_WALLETS',
      columns: ['token_address'],
      where: "kol_wallets IS NOT NULL"
    },
    {
      name: 'IDX_TOKEN_SCAN_HAS_WHALE_WALLETS',
      columns: ['token_address'],
      where: "whale_wallets IS NOT NULL"
    },
    {
      name: 'IDX_TOKEN_SCAN_HAS_TRACKED_WALLETS',
      columns: ['token_address'],
      where: "tracked_wallets IS NOT NULL"
    },

    // Composite indices for task management and lookups
    {
      name: 'IDX_TOKEN_SCAN_RECENT',
      columns: ['token_address', 'updated_at']
    },
    {
      name: 'IDX_TOKEN_SCAN_STATUS_TIME',
      columns: ['status', 'updated_at']
    }
  ]
});
