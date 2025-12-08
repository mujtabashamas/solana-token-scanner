export interface PoolInfo {
  poolAddress: string;
  deployer: string | null;
  createdAt: number | null;
  program?: string;
  totalSupply: number;
}

export interface BundleRecord {
  slot: number;
  poolAddresses: string[];
  wallets: string[];
  transactions: string[];
  totalAmount: number;
  totalVolume: number;
  totalPriceUsd: number;
  totalVolumeSol: number;
  program: string | null;
  supplyPct: number;
  remainingSupplyPct: number;
  soldSupplyPct: number;
  holdingPct: number;
  tradeCount: number;
  buyCount: number;
  sellCount: number;
}

export interface InsiderRecord {
  wallet: string;
  receivedFrom: string;
  depth: number;
  amount: number;
  blockTime: number;
  holdingPct: number;
}

export interface SniperRecord {
  wallet: string;
  buyTime: number;
  delayMs: number;
  transactions: string[];
  amount: number;
  supplyPct: number;
  volumeUsd: number;
  holdingPct: number;
}

export interface PoolBundleSummary {
  poolAddress: string;
  bundles: BundleRecord[];
  bundleCount: number;
  bundledWallets: number;
  bundledHoldingPct: number;
  bundleTotal: number;
  bundleSold: number;
  bundleRemaining: number;
}

export interface BundleAnalytics {
  totalBundles: number;
  bundledWallets: number;
  bundledHoldingPct: number;
  bundleTotal: number;
  bundleSold: number;
  bundleRemaining: number;
  byPool: PoolBundleSummary[];
}

export interface PoolAnalytics {
  poolAddress: string;
  deployer: string | null;
  createdAt: number | null;
  program: string | null;
  totalInsiders: number;
  insiderHoldingPct: number;
  maxInsiderDepth: number;
  totalSnipers: number;
  sniperHoldingPct: number;
  snipersSupplyPct: number;
  insiders: InsiderRecord[];
  snipers: SniperRecord[];
}

export interface BundleAnalysisResult {
  bundles: BundleRecord[];
  bundleAnalytics: BundleAnalytics;
  pools: PoolAnalytics[];
  analyzed_at: Date;
}

export interface BundleAnalysisOptions {
  bundleMinWallets?: number;
  sniperWindowMs?: number;
  insiderMaxDepth?: number;
  holders?: any[];
  tradesMaxPages?: number;
  /** Pre-fetched token info to avoid redundant API calls */
  tokenInfo?: TokenInfo;
}

export interface TokenInfo {
  token: any;
  pools: PoolInfo[];
}

export declare function getBundleAnalysis(
  tokenAddress: string,
  options?: BundleAnalysisOptions
): Promise<BundleAnalysisResult>;

export declare function getBundleAnalytics(
  bundles: BundleRecord[],
  insiders: InsiderRecord[],
  snipers: SniperRecord[]
): BundleAnalytics;

export declare function createEmptyBundleAnalysis(): BundleAnalysisResult;

export declare function detectBundles(
  trades: any[],
  holdersMap: Map<string, number>,
  minWallets?: number,
  totalSupply?: number
): BundleRecord[];

export declare function detectSnipers(
  trades: any[],
  createdAt: number,
  holdersMap: Map<string, number>,
  sniperWindowMs?: number,
  totalSupply?: number
): SniperRecord[];

export declare function fetchTokenTradesAsc(
  tokenAddress: string,
  maxPages?: number
): Promise<any[]>;

export declare function fetchTokenInfo(tokenAddress: string): Promise<TokenInfo>;

export declare function buildHoldersMap(holders: any[]): Map<string, number>;

export declare function extractTokenTransfers(
  txs: any[],
  tokenMint: string,
  senderWallet: string
): { recipient: string; amount: number; blockTime: number }[];

export declare function detectInsiders(
  tokenMint: string,
  deployer: string,
  createdAt: number,
  holdersMap: Map<string, number>,
  maxDepth?: number
): Promise<InsiderRecord[]>;

export declare function computeAnalytics(
  bundles: BundleRecord[],
  insiders: InsiderRecord[],
  snipers: SniperRecord[]
): BundleAnalytics & { totalInsiders: number; insiderHoldingPct: number; maxInsiderDepth: number; totalSnipers: number; sniperHoldingPct: number; snipersSupplyPct: number };

export declare function computeBundleAnalytics(bundles: BundleRecord[]): BundleAnalytics;

export declare function computePoolAnalytics(
  insiders: InsiderRecord[],
  snipers: SniperRecord[]
): { totalInsiders: number; insiderHoldingPct: number; maxInsiderDepth: number; totalSnipers: number; sniperHoldingPct: number; snipersSupplyPct: number };
