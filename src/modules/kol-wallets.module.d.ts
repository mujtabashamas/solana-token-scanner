export interface KOLDescriptor {
  address: string;
  name?: string;
  twitter?: string;
  winRate?: number;
  totalTrades?: number;
  reputation?: 'high' | 'medium' | 'low';
  reputationScore?: number;
  avgProfit?: number;
  totalProfit?: number;
  followers?: number;
  verified?: boolean;
}

export interface KolWalletRecord {
  wallet: string;
  supply: number; // percentage of token supply
  supplyAmount: number; // raw token units
  avgEntry: number; // USD cost basis per token
  value: number; // current USD value
  invested: number; // total USD invested
  realized: number; // realized PnL USD
  unrealized: number; // unrealized PnL USD
  pnl: number; // total PnL
  roi: number; // percent ROI
  profitability: string; // qualitative profitability classification
  kolInfo: {
    name?: string | null;
    twitter?: string | null;
    winRate?: number;
    totalTrades?: number;
    reputation?: 'high' | 'medium' | 'low';
    avgProfit?: number;
    totalProfit?: number;
    followers?: number;
    verified?: boolean;
  };
  buyCount?: number;
  sellCount?: number;
  totalTransactions?: number;
  firstBuyTime?: string | Date | null;
  lastActivity?: string | Date | null;
}

export interface KolWalletsAnalytics {
  totalKOLs: number;
  totalSupplyPct: number;
  totalSupplyAmount: number;
  totalValue: number;
  totalInvested: number;
  totalPnl: number;
  averageROI: number;
  highRepCount: number;
  verifiedCount: number;
  averageWinRate: number;
}

export interface KolWalletsResult {
  wallets: KolWalletRecord[];
  analytics: KolWalletsAnalytics;
  analyzed_at: Date;
}

export function getKOLWallets(
  tokenAddress: string,
  kolList?: KOLDescriptor[],
  options?: { pageLimit?: number; maxPages?: number; concurrency?: number }
): Promise<KolWalletsResult>;

export function getKOLWalletStats(wallets: KolWalletRecord[]): KolWalletsAnalytics;
export function createEmptyKOLWalletData(): KolWalletsResult;
