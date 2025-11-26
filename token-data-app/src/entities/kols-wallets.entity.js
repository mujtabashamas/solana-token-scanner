const EntitySchema = require('typeorm').EntitySchema;

module.exports = new EntitySchema({
  name: 'KolsWallets',
  tableName: 'kols_wallets',
  columns: {
    id: {
      primary: true,
      type: 'uuid',
      generated: 'uuid'
    },

    // Core identifiers
    walletAddress: {
      type: 'varchar',
      length: 255,
      nullable: true,
      unique: true,
      comment: 'Full wallet address'
    },

    username: {
      type: 'varchar',
      length: 100,
      nullable: false
    },


    // Profile information
    profileImageUrl: {
      type: 'text',
      nullable: true
    },
    followerCount: {
      type: 'int',
      nullable: true,
      default: 0
    },

    // Ranking and position
    rank: {
      type: 'int',
      nullable: true
    },
    hasFirstPlace: {
      type: 'boolean',
      default: false,
      comment: 'Whether user has achieved first place (trophy)'
    },

    // Trading Statistics - Buy/Sell Counts
    buyCount: {
      type: 'int',
      nullable: true,
      default: 0,
      comment: 'Number of buy transactions'
    },
    sellCount: {
      type: 'int',
      nullable: true,
      default: 0,
      comment: 'Number of sell transactions'
    },

    // Trading Statistics - Win/Loss
    winCount: {
      type: 'int',
      nullable: true,
      default: 0,
      comment: 'Number of winning trades'
    },
    lossCount: {
      type: 'int',
      nullable: true,
      default: 0,
      comment: 'Number of losing trades'
    },

    // Performance metrics
    hitRate: {
      type: 'decimal',
      precision: 5,
      scale: 2,
      nullable: true,
      comment: 'Hit rate as percentage (e.g., 50.00 for 50%)'
    },
    averageRoi: {
      type: 'decimal',
      precision: 10,
      scale: 2,
      nullable: true,
      comment: 'Average ROI percentage (e.g., 1400.00 for 1400%)'
    },

    // Profit and financial data
    totalProfitSol: {
      type: 'decimal',
      precision: 15,
      scale: 8,
      nullable: true,
      default: 0
    },
    totalProfitUsd: {
      type: 'decimal',
      precision: 15,
      scale: 2,
      nullable: true,
      default: 0
    },

    // Mentions and activity
    mentionCount: {
      type: 'int',
      nullable: true,
      default: 0,
      comment: 'Number of token mentions'
    },

    // Top performing token information
    topTokenAddress: {
      type: 'varchar',
      length: 255,
      nullable: true,
      comment: 'Contract address of top performing token'
    },
    topTokenSymbol: {
      type: 'varchar',
      length: 50,
      nullable: true,
      comment: 'Symbol of top performing token'
    },
    topTokenName: {
      type: 'varchar',
      length: 255,
      nullable: true,
      comment: 'Full name of top performing token'
    },
    topTokenImageUrl: {
      type: 'text',
      nullable: true,
      comment: 'Image URL of top performing token'
    },
    topTokenReturn: {
      type: 'decimal',
      precision: 10,
      scale: 2,
      nullable: true,
      comment: 'Top token return percentage (e.g., 2900.00 for 2900%)'
    },
    topTokenMultiplier: {
      type: 'decimal',
      precision: 8,
      scale: 2,
      nullable: true,
      comment: 'Top token multiplier (e.g., 29.75 for 29.75x)'
    },


    // Social media flags
    hasTwitter: {
      type: 'boolean',
      default: false
    },
    hasTelegram: {
      type: 'boolean',
      default: false
    },

    // Status and activity
    isActive: {
      type: 'boolean',
      default: true
    },
    lastActivityDate: {
      type: 'timestamp',
      nullable: true
    },

    // Timestamps
    createdAt: {
      type: 'timestamp',
      default: () => 'CURRENT_TIMESTAMP'
    },
    updatedAt: {
      type: 'timestamp',
      default: () => 'CURRENT_TIMESTAMP',
      onUpdate: 'CURRENT_TIMESTAMP'
    }
  },

  indices: [
    // Core lookups - CRITICAL
    {
      name: 'IDX_KOLS_WALLET_ADDRESS',
      columns: ['walletAddress']
    },
    {
      name: 'IDX_KOLS_USERNAME',
      columns: ['username']
    },



    // Ranking and performance - CRITICAL for leaderboards
    {
      name: 'IDX_KOLS_RANK',
      columns: ['rank']
    },
    {
      name: 'IDX_KOLS_PROFIT_SOL',
      columns: ['totalProfitSol']
    },
    {
      name: 'IDX_KOLS_PROFIT_USD',
      columns: ['totalProfitUsd']
    },
    {
      name: 'IDX_KOLS_HIT_RATE',
      columns: ['hitRate']
    },
    {
      name: 'IDX_KOLS_AVERAGE_ROI',
      columns: ['averageRoi']
    },

    // Trading statistics
    {
      name: 'IDX_KOLS_BUY_COUNT',
      columns: ['buyCount']
    },
    {
      name: 'IDX_KOLS_WIN_COUNT',
      columns: ['winCount']
    },
    {
      name: 'IDX_KOLS_FOLLOWER_COUNT',
      columns: ['followerCount']
    },

    // Status and filtering
    {
      name: 'IDX_KOLS_ACTIVE_STATUS',
      columns: ['isActive', 'lastActivityDate']
    },
    {
      name: 'IDX_KOLS_HAS_FIRST_PLACE',
      columns: ['hasFirstPlace']
    },
    {
      name: 'IDX_KOLS_HAS_TWITTER',
      columns: ['hasTwitter']
    },

    // Top token analysis
    {
      name: 'IDX_KOLS_TOP_TOKEN',
      columns: ['topTokenAddress']
    },
    {
      name: 'IDX_KOLS_TOP_TOKEN_RETURN',
      columns: ['topTokenReturn']
    },

    // Time-based queries
    {
      name: 'IDX_KOLS_CREATED_AT',
      columns: ['createdAt']
    },
    {
      name: 'IDX_KOLS_UPDATED_AT',
      columns: ['updatedAt']
    },

    // Composite indices for leaderboard queries
    {
      name: 'IDX_KOLS_ACTIVE_BY_PROFIT',
      columns: ['isActive', 'totalProfitUsd', 'rank']
    },
    {
      name: 'IDX_KOLS_TOP_PERFORMERS',
      columns: ['hitRate', 'averageRoi', 'totalProfitUsd']
    },
    {
      name: 'IDX_KOLS_TRADING_ACTIVITY',
      columns: ['buyCount', 'winCount', 'lastActivityDate']
    },
    {
      name: 'IDX_KOLS_SOCIAL_INFLUENCE',
      columns: ['followerCount', 'hasTwitter', 'hasTelegram']
    }
  ]
});