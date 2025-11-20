export interface FreshWalletRecord {
  wallet: string;
  funded: number;
  fundedUsd: number;
  from: string;
  fromAddress: string;
  date: string | Date;
  ageInDays: number;
  tokenPosition: { held: number; holding: number; value: number; invested: number; realized: number; unrealized: number; pnl: number };
  transactionCount: number;
  suspiciousScore: number;
}

export interface FreshWalletsAnalytics {
  totalFreshWallets: number;
  totalFunded: number;
  totalInvested: number;
  averageAge: number;
  highSuspicionCount: number;
}

export interface FreshWalletsResult {
  wallets: FreshWalletRecord[];
  analytics: FreshWalletsAnalytics;
  analyzed_at: Date;
}

export interface FreshWalletsOptions {
  pageLimit?: number;
  maxPages?: number;
  concurrency?: number;
}

export declare function getFreshWallets(tokenAddress: string, maxAgeDays?: number, options?: FreshWalletsOptions): Promise<FreshWalletsResult>;
export declare function getFreshWalletStats(wallets: FreshWalletRecord[]): FreshWalletsAnalytics;
export declare function createEmptyFreshWalletData(): FreshWalletsResult;
export declare const FRESH_WALLET_MAX_AGE_DAYS: number;
export declare function checkIfFresh(tokenAddress: string, holder: any, maxAgeDays: number): Promise<FreshWalletRecord | null>;
export declare function estimateWalletAge(holder: any): number | null;
export declare function fetchAllTokenHoldersPaginated(tokenAddress: string, pageLimit?: number, maxPages?: number): Promise<any[]>;
