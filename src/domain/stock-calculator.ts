import type { DailyRecord, Product, StockStatus } from "./types";

export function calculateRemainingQty(
  producedQty: number,
  soldQty: number,
  sharedQty: number,
  wastedQty: number
): number {
  return producedQty - (soldQty + sharedQty + wastedQty);
}

export function calculateSellThroughRate(
  producedQty: number,
  soldQty: number
): number {
  if (producedQty <= 0) return 0;
  return Math.max(0, Math.min(1, soldQty / producedQty));
}

export function calculateWasteRate(
  producedQty: number,
  wastedQty: number
): number {
  if (producedQty <= 0) return 0;
  return Math.max(0, Math.min(1, wastedQty / producedQty));
}

export function calculateEstimatedWasteCost(
  wastedQty: number,
  costPerUnit: number | null
): number | null {
  if (costPerUnit === null || costPerUnit === undefined) return null;
  return Math.max(0, wastedQty) * costPerUnit;
}

export function calculateEstimatedRevenue(
  soldQty: number,
  sellingPrice: number | null
): number | null {
  if (sellingPrice === null || sellingPrice === undefined) return null;
  return Math.max(0, soldQty) * sellingPrice;
}

export function determineStockStatus(record: DailyRecord | null): StockStatus {
  if (!record) return "no_record";
  if (record.soldOutBeforeClose) return "sold_out_early";
  if (record.producedQty > 0 && record.remainingQty === 0 && record.wastedQty === 0) {
    return "sold_out";
  }
  if (record.wastedQty > 0) return "has_waste";
  if (record.remainingQty > 0 && record.producedQty > 0 && record.remainingQty / record.producedQty <= 0.15) {
    return "low_remaining";
  }
  return "normal";
}

export function resolveCostPerUnit(
  record: DailyRecord,
  product: Product | undefined
): number | null {
  if (record.costPerUnitSnapshot !== null && record.costPerUnitSnapshot !== undefined) {
    return record.costPerUnitSnapshot;
  }
  return product?.costPerUnit ?? null;
}
