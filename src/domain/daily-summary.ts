import { addDays } from "./formatting";
import {
  calculateEstimatedRevenue,
  calculateEstimatedSharedCost,
  calculateEstimatedWasteCost,
  calculateSellThroughRate,
  calculateWasteRate,
  determineStockStatus,
  resolveCostPerUnit,
} from "./stock-calculator";
import type {
  DailyProductStatus,
  DailyRecord,
  DailySummary,
  Product,
} from "./types";

export function computeDailySummary(
  date: string,
  products: Product[],
  records: DailyRecord[]
): DailySummary {
  const activeProducts = products.filter((p) => p.isActive);
  const recordsOnDate = records.filter((r) => r.date === date);
  const recordByProductId = new Map(recordsOnDate.map((r) => [r.productId, r]));

  // Sertakan produk aktif + produk non-aktif jika ternyata punya record pada tanggal tsb
  const productMap = new Map(products.map((p) => [p.id, p]));
  const includedIds = new Set<string>(activeProducts.map((p) => p.id));
  for (const r of recordsOnDate) {
    includedIds.add(r.productId);
  }

  const perProduct: DailyProductStatus[] = [];
  let totalProduced = 0;
  let totalSold = 0;
  let totalShared = 0;
  let totalWasted = 0;
  let totalRemaining = 0;
  let soldOutBeforeCloseCount = 0;
  let wasteCostAccumulator = 0;
  let wasteCostCoveredProducts = 0;
  let wasteCostMissingProducts = 0;
  let sharedCostAccumulator = 0;
  let sharedCostCoveredProducts = 0;
  let sharedCostMissingProducts = 0;
  let hasAnyProductWithCost = false;

  for (const productId of includedIds) {
    const product = productMap.get(productId);
    const record = recordByProductId.get(productId) ?? null;
    if (!product && !record) continue;

    const producedQty = record?.producedQty ?? 0;
    const soldQty = record?.soldQty ?? 0;
    const sharedQty = record?.sharedQty ?? 0;
    const wastedQty = record?.wastedQty ?? 0;
    const remainingQty = record?.remainingQty ?? 0;
    const costPerUnitUsed = record
      ? resolveCostPerUnit(record, product)
      : (product?.costPerUnit ?? null);
    const estimatedWasteCost = record
      ? calculateEstimatedWasteCost(wastedQty, costPerUnitUsed)
      : null;
    const estimatedSharedCost = record
      ? calculateEstimatedSharedCost(sharedQty, costPerUnitUsed)
      : null;
    const estimatedRevenue = record
      ? calculateEstimatedRevenue(soldQty, product?.sellingPrice ?? null)
      : null;

    if (record) {
      totalProduced += producedQty;
      totalSold += soldQty;
      totalShared += sharedQty;
      totalWasted += wastedQty;
      totalRemaining += remainingQty;
      if (record.soldOutBeforeClose) {
        soldOutBeforeCloseCount += 1;
      }
      if (costPerUnitUsed !== null) {
        hasAnyProductWithCost = true;
      }
      if (wastedQty > 0) {
        if (estimatedWasteCost !== null) {
          wasteCostAccumulator += estimatedWasteCost;
          wasteCostCoveredProducts += 1;
        } else {
          wasteCostMissingProducts += 1;
        }
      }
      if (sharedQty > 0) {
        if (estimatedSharedCost !== null) {
          sharedCostAccumulator += estimatedSharedCost;
          sharedCostCoveredProducts += 1;
        } else {
          sharedCostMissingProducts += 1;
        }
      }
    }

    perProduct.push({
      productId,
      productName: product?.name ?? "Produk Terhapus",
      unit: product?.unit ?? "pcs",
      recordId: record?.id ?? null,
      hasRecord: record !== null,
      producedQty,
      soldQty,
      sharedQty,
      wastedQty,
      remainingQty,
      sellThroughRate: calculateSellThroughRate(producedQty, soldQty),
      wasteRate: calculateWasteRate(producedQty, wastedQty),
      costPerUnitUsed,
      estimatedWasteCost,
      estimatedSharedCost,
      estimatedRevenue,
      soldOutBeforeClose: record?.soldOutBeforeClose ?? false,
      soldOutTime: record?.soldOutTime ?? null,
      notes: record?.notes ?? null,
      stockStatus: determineStockStatus(record),
    });
  }

  // Urutkan: yang habis sebelum tutup dulu, lalu yang punya catatan, lalu alfabetis
  perProduct.sort((a, b) => {
    if (a.soldOutBeforeClose !== b.soldOutBeforeClose) {
      return a.soldOutBeforeClose ? -1 : 1;
    }
    if (a.hasRecord !== b.hasRecord) {
      return a.hasRecord ? -1 : 1;
    }
    return a.productName.localeCompare(b.productName, "id");
  });

  // Jika tidak ada barang terbuang sama sekali tapi ada produk ber-HPP yang tercatat, total biaya terbuang = 0.
  // Jika ada barang terbuang namun 0 produk memiliki HPP, kembalikan null agar UI menampilkan "Belum ada data biaya/unit".
  let estimatedWasteCostTotal: number | null = null;
  if (wasteCostCoveredProducts > 0) {
    estimatedWasteCostTotal = wasteCostAccumulator;
  } else if (totalWasted === 0 && hasAnyProductWithCost) {
    estimatedWasteCostTotal = 0;
  }

  // Aturan cakupan sama dengan biaya terbuang: null bila semua unit dibagikan tidak punya HPP.
  let estimatedSharedCostTotal: number | null = null;
  if (sharedCostCoveredProducts > 0) {
    estimatedSharedCostTotal = sharedCostAccumulator;
  } else if (totalShared === 0 && hasAnyProductWithCost) {
    estimatedSharedCostTotal = 0;
  }

  return {
    date,
    recordedProductCount: recordsOnDate.length,
    totalActiveProducts: activeProducts.length,
    totalProduced,
    totalSold,
    totalShared,
    totalWasted,
    totalRemaining,
    overallSellThroughRate: calculateSellThroughRate(totalProduced, totalSold),
    overallWasteRate: calculateWasteRate(totalProduced, totalWasted),
    soldOutBeforeCloseCount,
    estimatedWasteCostTotal,
    wasteCostCoveredProducts,
    wasteCostMissingProducts,
    estimatedSharedCostTotal,
    sharedCostCoveredProducts,
    sharedCostMissingProducts,
    perProduct,
  };
}

export interface DailyTrendPoint {
  date: string;
  produced: number;
  sold: number;
  shared: number;
  wasted: number;
  remaining: number;
  wasteCost: number;
  soldOutCount: number;
}

export function computeMultiDayTrend(
  endDate: string,
  days: number,
  products: Product[],
  records: DailyRecord[]
): DailyTrendPoint[] {
  const result: DailyTrendPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(endDate, -i);
    const summary = computeDailySummary(date, products, records);
    result.push({
      date,
      produced: summary.totalProduced,
      sold: summary.totalSold,
      shared: summary.totalShared,
      wasted: summary.totalWasted,
      remaining: summary.totalRemaining,
      wasteCost: summary.estimatedWasteCostTotal ?? 0,
      soldOutCount: summary.soldOutBeforeCloseCount,
    });
  }
  return result;
}
