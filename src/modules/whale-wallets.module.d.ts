export interface WhaleWalletRecord {
  wallet: string;
  supply: number;            // percentage of token supply held
  supplyAmount: number;      // raw token units held
  avgEntry: number;
  value: number;
  invested: number;
  realized: number;
  unrealized: number;
  pnl: number;
  roi: number;
  whaleInfo: {
    portfolioValue: number;
    tokenCount: number;
    avgPositionSize: number;
    tier: 'mega' | 'large' | 'medium';
    lastUpdated: Date;
  };
  profitability?: string;
}

export interface WhaleWalletsAnalytics {
  totalWhales: number;
  megaWhales: number;
  largeWhales: number;
  mediumWhales: number;
  totalSupplyPct: number;
  totalSupplyAmount: number;
  totalValue: number;
  totalInvested: number;
  totalPortfolioValue: number;
  averageROI: number;
}

export interface WhaleWalletsResult {
  wallets: WhaleWalletRecord[];
  analytics: WhaleWalletsAnalytics;
  analyzed_at: Date;
}

export interface WhaleWalletsOptions {
  pageLimit?: number;
  maxPages?: number;
  concurrency?: number;
}

export declare function getWhaleWallets(tokenAddress: string, minPortfolioValue?: number, options?: WhaleWalletsOptions): Promise<WhaleWalletsResult>;
export declare function getWhaleWalletStats(wallets: WhaleWalletRecord[]): WhaleWalletsAnalytics;
export declare function getWhaleStats(wallets: WhaleWalletRecord[]): WhaleWalletsAnalytics; // backward compatibility
export declare function createEmptyWhaleWalletData(): WhaleWalletsResult;
export declare function checkIfWhale(tokenAddress: string, holder: any, minPortfolioValue: number): Promise<WhaleWalletRecord | null>;
export declare function fetchWalletBasic(wallet: string): Promise<any>;
export declare function fetchWalletTokenPnl(wallet: string, token: string): Promise<any>;
export declare const WHALE_TIERS: { MEGA: number; LARGE: number; MEDIUM: number };
