const EntitySchema = require("typeorm").EntitySchema;

module.exports = new EntitySchema({
  name: "Trade",
  tableName: "trades",
  columns: {
    id: { primary: true, type: "uuid", generated: "uuid" },
    wallet_address: { type: "varchar" },
    age: { type: "varchar", default: 0 },
    type: { type: "varchar" },
    token_address: { type: "varchar" },
    token_metadata: { type: "jsonb" },
    amount: { type: "decimal", default: 0 },
    sol_amount: { type: "decimal", default: 0 },
    usd_amount: { type: "decimal", default: 0 },
    marketcap: { type: "varchar", default: "" },
    average_marketcap: { type: "varchar", default: "" },
    pnl: { type: "jsonb", default: 0 },
    remaining: { type: "decimal", default: 0 },
    created_at: { type: "timestamp", default: () => "CURRENT_TIMESTAMP" },
    updated_at: {
      type: "timestamp",
      default: () => "CURRENT_TIMESTAMP",
      onUpdate: "CURRENT_TIMESTAMP",
    },
  },
  relations: {
    wallet: {
      type: "many-to-one",
      target: "Wallet",
      nullable: true,
      onDelete: "CASCADE",
    },
  },
});
