export interface DevTokenRecord {
  id: string;
  name: string;
  symbol: string;
  image: string;
  age: string;
  ageInMs: number;
  migrated: boolean;
  marketCapUsd: number;
  liquidityUsd: number;
  volume24hUsd: number;
  creation: {
    timestamp: string | number | Date | null;
    signature: string | null;
    creator: string | null;
  };
  currentPrice: number;
  holders: number;
  isRugged: boolean;
  isAbandoned: boolean;
}

export interface DevHistoryAnalytics {
  totalTokens: number;
  migratedCount: number;
  ruggedCount: number;
  abandonedCount: number;
  successRate: number; // 0-100
  averageMarketCap: number;
  totalVolume: number;
}

export interface DevHistoryResult {
  tokens: DevTokenRecord[];
  analytics: DevHistoryAnalytics;
  analyzed_at: Date;
}

export function getDevHistory(
  devAddress: string,
  currentTokenAddress?: string | null,
  limit?: number | null
): Promise<DevHistoryResult>;

export function processTokenData(token: any): DevTokenRecord;

export function formatAge(ageInMs: number): string;

export function getDevStats(tokens: DevTokenRecord[]): DevHistoryAnalytics;
