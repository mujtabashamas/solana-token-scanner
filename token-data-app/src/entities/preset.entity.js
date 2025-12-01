const { EntitySchema } = require("typeorm");

module.exports = new EntitySchema({
  name: "Preset",
  tableName: "presets",
  columns: {
    //--------------------------------------------------------------------
    // 🧱 BASE INFO
    //--------------------------------------------------------------------
    id: { primary: true, type: "uuid", generated: "uuid" },
    userId: {
      type: "uuid",
      nullable: false,
      comment: "User ID from wallet service",
    },
    name: { type: "varchar", nullable: false },

    description: {
      type: "varchar",
      nullable: true,
      comment: "Optional description of what this preset does",
    },

    //--------------------------------------------------------------------
    // 🧩 MARKET / LAUNCHPAD FILTERS (ORIGINAL NAMES PRESERVED)
    //--------------------------------------------------------------------
    market: {
      type: "jsonb",
      nullable: true,
      default: {
        dexPaid: false,
        kingOfTheHill: false,
        pumpFun: false,
        pumpFunAmm: false,
        moonshot: false,
        sugar: false,
        bags: false,
        jupiterStudio: false,
        believe: false,
        launchLab: false,
        letsBonk: false,
        boop: false,
        heaven: false,
        moonit: false,
        raydium: false,
        dynamicBondingCurve: false,
        meteoraAmm: false,
        meteoraAmmV2: false,
      },
      comment: "Launchpads, AMMs, and bonding curve sources (names preserved)",
    },

    //--------------------------------------------------------------------
    // 🌐 SOCIAL FILTERS
    //--------------------------------------------------------------------
    socials: {
      type: "jsonb",
      nullable: true,
      default: {
        telegram: false,
        twitter: false,
        website: false,
        atLeastOneSocial: false,
      },
      comment: "Filter tokens by available socials",
    },

    //--------------------------------------------------------------------
    // 🔹 TAB 1: TOKEN INFO
    //--------------------------------------------------------------------
    dexPaid: { type: "boolean", default: false },
    lpBurned: { type: "boolean", default: false },
    devStillHolding: { type: "boolean", default: false },
    caEndsInPump: { type: "boolean", default: false },

    age: { type: "jsonb", nullable: true, default: { min: "", max: "" } },
    holders: { type: "jsonb", nullable: true, default: { min: "", max: "" } },
    trackedWallets: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },
    kolWallets: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },
    cryptoInfluencers: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
      comment: "Filter by crypto influencers count",
    },

    top10Holdings: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },
    devHoldings: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },
    insiderHoldings: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },
    cluster: { type: "jsonb", nullable: true, default: { min: "", max: "" } },
    bundle: { type: "jsonb", nullable: true, default: { min: "", max: "" } },
    sniper: { type: "jsonb", nullable: true, default: { min: "", max: "" } },
    snipers: { type: "jsonb", nullable: true, default: { min: "", max: "" } },
    bondingProgress: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
      comment: "Filter by bonding curve progress percentage",
    },

    //--------------------------------------------------------------------
    // 🔹 TAB 2: METRICS
    //--------------------------------------------------------------------
    marketCap: { type: "jsonb", nullable: true, default: { min: "", max: "" } },
    volume: { type: "jsonb", nullable: true, default: { min: "", max: "" } },
    liquidity: { type: "jsonb", nullable: true, default: { min: "", max: "" } },
    transactions: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },
    buys: { type: "jsonb", nullable: true, default: { min: "", max: "" } },
    sells: { type: "jsonb", nullable: true, default: { min: "", max: "" } },
    tax: { type: "jsonb", nullable: true, default: { min: "", max: "" } },

    //--------------------------------------------------------------------
    // 🔹 TAB 3: ALPHA (CALLER DATA)
    //--------------------------------------------------------------------
    totalCalls: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },
    uniqueCallers: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },
    avgCallerHitRate: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },
    lowestCallerHitRate: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },
    timeSinceFirstCall: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "", unit: "m" },
      comment: "Time since first alpha call (minutes/hours)",
    },
    callsFromFriends: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },
    callsFromKols: {
      type: "jsonb",
      nullable: true,
      default: { min: "", max: "" },
    },

    //--------------------------------------------------------------------
    // ⏱️ TIMEFRAME FILTERS (priceChange + volumeTimeframes)
    //--------------------------------------------------------------------
    priceChange: {
      type: "jsonb",
      nullable: true,
      default: {
        "5m": { min: "", max: "" },
        "15m": { min: "", max: "" },
        "30m": { min: "", max: "" },
        "1h": { min: "", max: "" },
        "6h": { min: "", max: "" },
        "12h": { min: "", max: "" },
        "24h": { min: "", max: "" },
      },
      comment: "Price change filters by timeframe",
    },

    volumeTimeframes: {
      type: "jsonb",
      nullable: true,
      default: {
        "5m": { min: "", max: "" },
        "15m": { min: "", max: "" },
        "30m": { min: "", max: "" },
        "1h": { min: "", max: "" },
        "6h": { min: "", max: "" },
        "12h": { min: "", max: "" },
        "24h": { min: "", max: "" },
      },
      comment: "Volume filters by timeframe",
    },

    //--------------------------------------------------------------------
    // ⚙️ META FLAGS & SYSTEM
    //--------------------------------------------------------------------
    rugged: {
      type: "boolean",
      nullable: true,
      default: null,
      comment:
        "Filter rugged tokens: true = only rugged, false = exclude rugged, null = all",
    },

    streamConfig: {
      type: "jsonb",
      nullable: true,
      default: {},
      comment: "Stream-specific configuration like sort order, limits, etc.",
    },

    //--------------------------------------------------------------------
    // 🧭 DEFAULT FLAGS
    //--------------------------------------------------------------------
    default: {
      type: "boolean",
      default: false,
      comment: "Legacy default flag",
    },
    defaultScreener: { type: "boolean", default: false },
    defaultLaunched: { type: "boolean", default: false },
    defaultBonding: { type: "boolean", default: false },
    defaultBonded: { type: "boolean", default: false },
    isActive: { type: "boolean", default: true },

    //--------------------------------------------------------------------
    // 🕒 TIMESTAMPS
    //--------------------------------------------------------------------
    createdAt: { type: "timestamp", default: () => "CURRENT_TIMESTAMP" },
    updatedAt: {
      type: "timestamp",
      default: () => "CURRENT_TIMESTAMP",
      onUpdate: "CURRENT_TIMESTAMP",
    },
  },

  //----------------------------------------------------------------------
  // 📈 INDEXES
  //----------------------------------------------------------------------
  indices: [
    { name: "IDX_PRESET_USER_ID", columns: ["userId"] },
    {
      name: "IDX_PRESET_USER_DEFAULT_SCREENER",
      columns: ["userId", "defaultScreener"],
    },
    {
      name: "IDX_PRESET_USER_DEFAULT_LAUNCHED",
      columns: ["userId", "defaultLaunched"],
    },
    {
      name: "IDX_PRESET_USER_DEFAULT_BONDING",
      columns: ["userId", "defaultBonding"],
    },
    {
      name: "IDX_PRESET_USER_DEFAULT_BONDED",
      columns: ["userId", "defaultBonded"],
    },
  ],
});
