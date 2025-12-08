export interface TrackedWalletDescriptor {
  address: string;
  label?: string | null;
  tracked_at?: string | Date;
}

export interface TrackedWalletRecord {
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
  label?: string | null;
  tracked_at?: string | Date;
  buyCount?: number;
  sellCount?: number;
  totalTransactions?: number;
  firstBuyTime?: string | Date | null;
  lastActivity?: string | Date | null;
}

export interface TrackedWalletsAnalytics {
  totalTracked: number;
  totalSupplyPct: number;
  totalSupplyAmount: number;
  totalValue: number;
  totalInvested: number;
  totalPnl: number;
  averageROI: number;
  profitableCount: number;
}

export interface TrackedWalletsResult {
  wallets: TrackedWalletRecord[];
  analytics: TrackedWalletsAnalytics;
  analyzed_at: Date;
}

export function getTrackedWallets(
  tokenAddress: string,
  trackedList?: TrackedWalletDescriptor[],
  options?: { pageLimit?: number; maxPages?: number; concurrency?: number }
): Promise<TrackedWalletsResult>;

export function getTrackedWalletStats(wallets: TrackedWalletRecord[]): TrackedWalletsAnalytics;
export function createEmptyTrackedWalletData(): TrackedWalletsResult;
export function createTrackedWallet(params: { address: string; label?: string | null; tracked_at?: Date | string }): TrackedWalletDescriptor;
export function checkWalletPosition(tokenAddress: string, walletAddress: string): Promise<TrackedWalletRecord | null>;
export function getMultipleWalletPositions(tokenAddress: string, walletAddresses: string[]): Promise<TrackedWalletRecord[]>;
