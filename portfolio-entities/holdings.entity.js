const { EntitySchema } = require("typeorm");

module.exports = new EntitySchema({
  name: "Holding",
  tableName: "holdings",

  columns: {
    id: {
      primary: true,
      type: "uuid",
      generated: "uuid",
    },
    tokenName: {
      type: "varchar",
      nullable: false,
    },
    tokenAddress: {
      type: "varchar",
      nullable: true,
    },
    token: {
      type: "jsonb",
    },
    invested: {
      type: "jsonb",
    },
    sold: {
      type: "jsonb",
    },
    pnlUsd: {
      type: "decimal",
      default: 0,
    },
    pnlSol: {
      type: "decimal",
      default: 0,
    },
    unrealizedPnl: {
      type: "jsonb",
      default: { usd: 0, sol: 0 },
    },
    remaining: {
      type: "jsonb",
    },
    created_at: {
      type: "timestamp",
      default: () => "CURRENT_TIMESTAMP",
    },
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
      nullable: false,
      onDelete: "CASCADE",
      joinColumn: {
        name: "walletId",
        referencedColumnName: "id",
      },
    },
  },

  // uniques: [
  // {
  //   name: "UQ_holdings_wallet_tokenAddress",
  //   columns: ["wallet", "tokenAddress"],
  // },
  // ],
});
