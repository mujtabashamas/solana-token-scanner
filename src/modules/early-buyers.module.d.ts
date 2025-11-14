export interface EarlyBuyerRecord {
  wallet: string;
  firstBuy: { amount: number; price: number; timestamp: string | number | Date | null; txHash: string | null };
  held: number;
  sold: number;
  holding: number;
  totalInvested: number;
  soldUsd: number;
  currentValue: number;
  status: 'hold' | 'soldPart' | 'gotMore' | 'sellAll';
  roi?: number;
  pnl?: number;
  walletType?: string;
  buyCount?: number;
  sellCount?: number;
  lastActivity?: string | number | Date | null;
}

export interface EarlyBuyersAnalytics {
  hold: number;
  soldPart: number;
  gotMore: number;
  sellAll: number;
  totalBought: number;
  totalBoughtValue: number;
  totalSold: number;
  totalSoldValue: number;
  totalHeld: number;
  totalHeldValue: number;
  totalHolding: number;
  totalHoldingValue: number;
}

export interface EarlyBuyersResult {
  buyers: EarlyBuyerRecord[];
  analytics: EarlyBuyersAnalytics;
  analyzed_at: Date;
}

export function getEarlyBuyers(tokenAddress: string, limit?: number | null): Promise<EarlyBuyersResult>;
export function calculateEarlyBuyerStats(buyers: EarlyBuyerRecord[]): EarlyBuyersAnalytics;
export function determineStatus(held: number, sold: number, holding: number, firstBuyAmount: number): 'hold' | 'soldPart' | 'gotMore' | 'sellAll';
