const EntitySchema = require("typeorm").EntitySchema;

module.exports = new EntitySchema({
  name: "Wallet",
  tableName: "wallet",
  columns: {
    id: { primary: true, type: "uuid", generated: "uuid" },
    address: { type: "varchar", nullable: false },
    name: { type: "varchar", nullable: true },
    analytics: { type: "jsonb", nullable: true, default: {} },
    chart: { type: "jsonb", nullable: true },
    userId: { type: "uuid", nullable: true },

    balance_sol: { type: "decimal", default: 0 },
    balance_usd: { type: "decimal", default: 0 },

    winRate: { type: "decimal", default: 0 },
    totalPnl: { type: "decimal", default: 0 },
    pnl: { type: "decimal", default: 0 },
    lastTradeTime: { type: "varchar", default: "" },
    lastTradeToken: { type: "varchar", default: "" },
    walletTracker: { type: "jsonb", nullable: true, default: [] },
    alert: { type: "boolean", default: false },

    isPlatform: { type: "boolean", default: false },
    isImport: { type: "boolean", default: false },

    created_at: { type: "timestamp", default: () => "CURRENT_TIMESTAMP" },
    updated_at: {
      type: "timestamp",
      default: () => "CURRENT_TIMESTAMP",
      onUpdate: "CURRENT_TIMESTAMP",
    },
  },
  relations: {
    trades: {
      type: "one-to-many",
      target: "Trade",
      cascade: true,
      inverseSide: "wallet",
    },
    holdings: {
      type: "one-to-many",
      target: "Holding",
      cascade: true,
      inverseSide: "wallet",
    },
  },
});
