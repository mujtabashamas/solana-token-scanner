export interface HolderRecord {
  wallet: string;
  holding: number;
  held: number;
  realized: number;
  totalInvested: number;
  holdingPercent: number;
  currentValue: number;
  sold: number;
  rank: number;
  avgBuyPrice?: number;
  avgSellPrice?: number;
  buyVolume?: number;
  sellVolume?: number;
  lastTradeTime?: string | number | Date | null;
  roi?: number;
  pnl?: number;
  walletType?: string;
  riskScore?: number;
  tradingPattern?: string;
  tradingFrequency?: string;
}

export interface HoldersAnalytics {
  totalHolders: number;
  totalHolding: number;
  totalHeld: number;
  totalInvested: number;
  totalRealized: number;
  totalSold: number;
  averageHolding: number;
  averageInvestment: number;
}

export interface TopHoldersResult {
  holders: HolderRecord[];
  analytics: HoldersAnalytics;
  analyzed_at: Date;
}

export function getTopHolders(tokenAddress: string, limit?: number | null): Promise<TopHoldersResult>;
export function getHolderStats(holders: HolderRecord[]): HoldersAnalytics;
