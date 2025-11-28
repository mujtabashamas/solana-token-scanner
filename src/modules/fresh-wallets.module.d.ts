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

export interface FreshnessOptions {
  /** Maximum age in days - wallet must be younger than this */
  maxAgeDays?: number;
  /** Unix timestamp (seconds) - wallet must not have activity before this time */
  thresholdTimestamp?: number;
}

export interface FreshWalletsOptions extends FreshnessOptions {
  pageLimit?: number;
  maxPages?: number;
  concurrency?: number;
  holders?: any[];
  limit?: number;
  /** Unix timestamp (seconds) - wallet must not have activity before this time. Alias for thresholdTimestamp */
  beforeTimestamp?: number;
  /** Pre-fetched token info to avoid redundant API calls */
  tokenInfo?: { creationTimestamp?: number };
  /** Method to fetch holders: 'paginated' (default) or 'top100' */
  holdersFetchMode?: 'paginated' | 'top100';
}

/**
 * Identify fresh wallets holding a token.
 * 
 * Freshness threshold modes (in priority order):
 * 1. beforeTimestamp - wallet must not have transactions before this Unix timestamp
 * 2. maxAgeDays - wallet must be younger than X days from now  
 * 3. Default - fetches token creation time and uses that as threshold
 */
export declare function getFreshWallets(tokenAddress: string, options?: FreshWalletsOptions): Promise<FreshWalletsResult>;
export declare function classifyFreshWallets(tokenAddress: string, holders: any[], freshnessOptions?: FreshnessOptions | number, options?: { concurrency?: number }): Promise<FreshWalletRecord[]>;
export declare function getFreshWalletStats(wallets: FreshWalletRecord[]): FreshWalletsAnalytics;
export declare function createEmptyFreshWalletData(): FreshWalletsResult;
export declare const FRESH_WALLET_MAX_AGE_DAYS: number;
export declare function checkIfFresh(tokenAddress: string, holder: any, freshnessOptions: FreshnessOptions, budget?: any): Promise<FreshWalletRecord | null>;
export declare function estimateWalletAge(holder: any): number | null;
export declare function fetchAllTokenHoldersPaginated(tokenAddress: string, pageLimit?: number, maxPages?: number): Promise<any[]>;
