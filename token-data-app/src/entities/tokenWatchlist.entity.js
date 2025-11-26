const EntitySchema = require("typeorm").EntitySchema;

module.exports = new EntitySchema({
  name: "TokenWatchlist",
  tableName: "token_watchlist",
  columns: {
    id: { primary: true, type: "uuid", generated: "uuid" },
    userId: {
      type: "uuid",
      nullable: false,
      unique: true,
    },
    tokens: {
      type: "text",
      array: true,
      default: [],
    },
    createdAt: { type: "timestamp", default: () => "CURRENT_TIMESTAMP" },
    updatedAt: {
      type: "timestamp",
      default: () => "CURRENT_TIMESTAMP",
      onUpdate: "CURRENT_TIMESTAMP",
    },
  },
});

