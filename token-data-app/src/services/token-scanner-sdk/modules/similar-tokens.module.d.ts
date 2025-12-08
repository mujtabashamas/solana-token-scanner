export interface SimilarTokenSimilarity { score: number; reasons: string[]; }
export interface SimilarToken {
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
  holders: number;
  currentPrice: number;
  similarity: SimilarTokenSimilarity;
}

export interface SimilarTokensAnalytics {
  total: number;
  averageScore: number;
  highSimilarityCount: number;
  mediumSimilarityCount: number;
  lowSimilarityCount: number;
}

export interface SimilarTokensResult {
  tokens: SimilarToken[];
  analytics: SimilarTokensAnalytics;
  analyzed_at: Date;
}

export interface SimilarTokensOptions {
  limit?: number;
  rangePct?: number; // default 0.3
  creationDaysWindow?: number; // default 14
}

export declare function getSimilarTokens(tokenAddress: string, tokenData?: any, options?: SimilarTokensOptions): Promise<SimilarTokensResult>;
export declare function findTokensByCreator(creatorAddress: string, excludeToken: string): Promise<SimilarToken[]>;
export declare function calculateSimilarityScore(token: SimilarToken, referenceToken: SimilarToken): number;
export declare function deduplicateAndScore(tokens: any[], referenceToken: SimilarToken): SimilarToken[];
export declare function createEmptySimilarTokensData(): SimilarTokensResult;
export declare function getSimilarTokensAnalytics(tokens: SimilarToken[]): SimilarTokensAnalytics;
export declare function buildRange(value: number, pct: number): { min: number | undefined; max: number | undefined };
export declare function searchTokens(params: Record<string, any>): Promise<any[]>;
