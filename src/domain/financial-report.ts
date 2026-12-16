import { toCsvDocument, toCsvLine } from "./csv-export";
import { addDays } from "./formatting";
import {
  calculateEstimatedRevenue,
  calculateEstimatedSharedCost,
  calculateEstimatedWasteCost,
  calculateSellThroughRate,
  calculateWasteRate,
  resolveCostPerUnit,
} from "./stock-calculator";
import type { DailyRecord, Product } from "./types";

export type ReportPeriodDays = 7 | 30 | 90;

export interface DailyFinancialPoint {
  date: string;
  produced: number;
  sold: number;
  shared: number;
  wasted: number;
  revenue: number;
  wasteCost: number;
  sharedCost: number;
}

export interface ProductFinancialRow {
  productId: string;
  productName: string;
  unit: string;
  producedQty: number;
  soldQty: number;
  sharedQty: number;
  wastedQty: number;
  sellThroughRate: number;
  wasteRate: number;
  estimatedRevenue: number | null;
  estimatedCogsSold: number | null;
  estimatedGrossProfit: number | null;
  /**
   * Laba setelah memperhitungkan HPP unit yang terbuang & dibagikan:
   * omzet − HPP × seluruh unit dibuat. Null jika harga/HPP belum lengkap.
   */
  estimatedProfitAfterLoss: number | null;
  estimatedWasteCost: number | null;
  estimatedSharedCost: number | null;
  soldOutDays: number;
  hasPrice: boolean;
  hasCost: boolean;
}

export interface PeriodComparison {
  hasPreviousData: boolean;
  prevSold: number;
  soldDeltaPct: number | null;
  prevRevenue: number;
  revenueDeltaPct: number | null;
  prevWasteRate: number;
  wasteRateDeltaPts: number; // dalam persentase poin (mis. -0.03 = turun 3%)
}

export interface FinancialReport {
  periodDays: ReportPeriodDays;
  startDate: string;
  endDate: string;
  recordedDays: number;
  totalProduced: number;
  totalSold: number;
  totalShared: number;
  totalWasted: number;
  sellThroughRate: number;
  wasteRate: number;
  estimatedRevenue: number | null;
  revenueMissingProducts: number;
  estimatedCogsSold: number | null;
  estimatedGrossProfit: number | null;
  /** Total laba setelah limbah & bonus (produk ber-harga & ber-HPP saja). */
  estimatedProfitAfterLoss: number | null;
  /** HPP unit terbuang + dibagikan pada produk ber-harga & ber-HPP (sudah dipotong dari laba setelah limbah). */
  estimatedLossCost: number | null;
  profitCoveredProducts: number;
  profitMissingProducts: number;
  estimatedWasteCost: number | null;
  wasteCostCoveredProducts: number;
  wasteCostMissingProducts: number;
  /** HPP unit dibagikan/bonus, terpisah dari biaya terbuang dan tidak dihitung dua kali. */
  estimatedSharedCost: number | null;
  sharedCostCoveredProducts: number;
  sharedCostMissingProducts: number;
  topSellingProduct: ProductFinancialRow | null;
  highestWasteProduct: ProductFinancialRow | null;
  comparison: PeriodComparison;
  daily: DailyFinancialPoint[];
  perProduct: ProductFinancialRow[];
}

export function computeFinancialReport(
  endDate: string,
  periodDays: ReportPeriodDays,
  products: Product[],
  records: DailyRecord[]
): FinancialReport {
  const startDate = addDays(endDate, -(periodDays - 1));
  const productMap = new Map(products.map((p) => [p.id, p]));

  const scopedRecords = records.filter(
    (r) => r.date >= startDate && r.date <= endDate
  );

  // Seri harian deterministik
  const recordsByDate = new Map<string, DailyRecord[]>();
  for (const r of scopedRecords) {
    const arr = recordsByDate.get(r.date) ?? [];
    arr.push(r);
    recordsByDate.set(r.date, arr);
  }

  const daily: DailyFinancialPoint[] = Array.from(
    { length: periodDays },
    (_, idx) => {
      const date = addDays(startDate, idx);
      const dayRows = recordsByDate.get(date) ?? [];
      let produced = 0;
      let sold = 0;
      let shared = 0;
      let wasted = 0;
      let revenue = 0;
      let wasteCost = 0;
      let sharedCost = 0;

      for (const r of dayRows) {
        const prod = productMap.get(r.productId);
        const rev = calculateEstimatedRevenue(
          r.soldQty,
          prod?.sellingPrice ?? null
        );
        const unitCost = resolveCostPerUnit(r, prod);
        const wc = calculateEstimatedWasteCost(r.wastedQty, unitCost);
        const sc = calculateEstimatedSharedCost(r.sharedQty, unitCost);
        produced += r.producedQty;
        sold += r.soldQty;
        shared += r.sharedQty;
        wasted += r.wastedQty;
        if (rev !== null) revenue += rev;
        if (wc !== null) wasteCost += wc;
        if (sc !== null) sharedCost += sc;
      }

      return { date, produced, sold, shared, wasted, revenue, wasteCost, sharedCost };
    }
  );

  // Agregasi per produk dengan aturan akuntansi jujur (no fake 0 cost)
  interface ProductAcc {
    productId: string;
    productName: string;
    unit: string;
    producedQty: number;
    soldQty: number;
    sharedQty: number;
    wastedQty: number;
    soldOutDays: number;
    revSum: number;
    hasAnyPrice: boolean;
    allHavePrice: boolean;
    cogsSum: number;
    hasAnyCost: boolean;
    allHaveCost: boolean;
    profitSum: number;
    lossCostSum: number;
    hasAnyProfitPair: boolean;
    allHaveProfitPair: boolean;
    wasteCostSum: number;
    hasAnyWasteCost: boolean;
    sharedCostSum: number;
    hasAnySharedCost: boolean;
  }

  const accMap = new Map<string, ProductAcc>();
  let totalProduced = 0;
  let totalSold = 0;
  let totalShared = 0;
  let totalWasted = 0;

  for (const r of scopedRecords) {
    const prod = productMap.get(r.productId);
    const price = prod?.sellingPrice ?? null;
    const unitCost = resolveCostPerUnit(r, prod);

    totalProduced += r.producedQty;
    totalSold += r.soldQty;
    totalShared += r.sharedQty;
    totalWasted += r.wastedQty;

    const existing = accMap.get(r.productId) ?? {
      productId: r.productId,
      productName: prod?.name ?? "Produk Terhapus",
      unit: prod?.unit ?? "pcs",
      producedQty: 0,
      soldQty: 0,
      sharedQty: 0,
      wastedQty: 0,
      soldOutDays: 0,
      revSum: 0,
      hasAnyPrice: false,
      allHavePrice: true,
      cogsSum: 0,
      hasAnyCost: false,
      allHaveCost: true,
      profitSum: 0,
      lossCostSum: 0,
      hasAnyProfitPair: false,
      allHaveProfitPair: true,
      wasteCostSum: 0,
      hasAnyWasteCost: false,
      sharedCostSum: 0,
      hasAnySharedCost: false,
    };

    existing.producedQty += r.producedQty;
    existing.soldQty += r.soldQty;
    existing.sharedQty += r.sharedQty;
    existing.wastedQty += r.wastedQty;
    if (r.soldOutBeforeClose) existing.soldOutDays += 1;

    if (price !== null) {
      existing.hasAnyPrice = true;
      existing.revSum += price * r.soldQty;
    } else {
      existing.allHavePrice = false;
    }

    if (unitCost !== null) {
      existing.hasAnyCost = true;
      existing.cogsSum += unitCost * r.soldQty;
      existing.wasteCostSum += unitCost * r.wastedQty;
      existing.hasAnyWasteCost = true;
      existing.sharedCostSum += unitCost * r.sharedQty;
      existing.hasAnySharedCost = true;
    } else {
      existing.allHaveCost = false;
    }

    // Laba kotor HANYA dihitung jika harga jual DAN HPP keduanya tersedia
    if (price !== null && unitCost !== null) {
      existing.hasAnyProfitPair = true;
      existing.profitSum += (price - unitCost) * r.soldQty;
      existing.lossCostSum += unitCost * (r.wastedQty + r.sharedQty);
    } else {
      existing.allHaveProfitPair = false;
    }

    accMap.set(r.productId, existing);
  }

  let totalRevenueAcc = 0;
  let revenueCoveredProducts = 0;
  let revenueMissingProducts = 0;

  let totalCogsAcc = 0;
  let totalProfitAcc = 0;
  let totalLossCostAcc = 0;
  let profitCoveredProducts = 0;
  let profitMissingProducts = 0;

  let totalWasteCostAcc = 0;
  let wasteCostCoveredProducts = 0;
  let wasteCostMissingProducts = 0;

  let totalSharedCostAcc = 0;
  let sharedCostCoveredProducts = 0;
  let sharedCostMissingProducts = 0;

  const perProduct: ProductFinancialRow[] = [];

  for (const acc of accMap.values()) {
    const estimatedRevenue = acc.hasAnyPrice ? acc.revSum : null;
    const estimatedCogsSold = acc.hasAnyCost ? acc.cogsSum : null;
    const estimatedGrossProfit =
      acc.hasAnyProfitPair && acc.allHaveProfitPair ? acc.profitSum : null;
    const estimatedWasteCost = acc.hasAnyWasteCost ? acc.wasteCostSum : null;
    const estimatedSharedCost = acc.hasAnySharedCost ? acc.sharedCostSum : null;
    const estimatedProfitAfterLoss =
      estimatedGrossProfit !== null ? acc.profitSum - acc.lossCostSum : null;

    if (estimatedRevenue !== null) {
      totalRevenueAcc += estimatedRevenue;
      revenueCoveredProducts += 1;
    } else {
      revenueMissingProducts += 1;
    }

    if (estimatedGrossProfit !== null) {
      totalProfitAcc += estimatedGrossProfit;
      totalLossCostAcc += acc.lossCostSum;
      if (estimatedCogsSold !== null) totalCogsAcc += estimatedCogsSold;
      profitCoveredProducts += 1;
    } else {
      profitMissingProducts += 1;
    }

    if (acc.wastedQty > 0) {
      if (estimatedWasteCost !== null) {
        totalWasteCostAcc += estimatedWasteCost;
        wasteCostCoveredProducts += 1;
      } else {
        wasteCostMissingProducts += 1;
      }
    }

    if (acc.sharedQty > 0) {
      if (estimatedSharedCost !== null) {
        totalSharedCostAcc += estimatedSharedCost;
        sharedCostCoveredProducts += 1;
      } else {
        sharedCostMissingProducts += 1;
      }
    }

    perProduct.push({
      productId: acc.productId,
      productName: acc.productName,
      unit: acc.unit,
      producedQty: acc.producedQty,
      soldQty: acc.soldQty,
      sharedQty: acc.sharedQty,
      wastedQty: acc.wastedQty,
      sellThroughRate: calculateSellThroughRate(acc.producedQty, acc.soldQty),
      wasteRate: calculateWasteRate(acc.producedQty, acc.wastedQty),
      estimatedRevenue,
      estimatedCogsSold,
      estimatedGrossProfit,
      estimatedProfitAfterLoss,
      estimatedWasteCost,
      estimatedSharedCost,
      soldOutDays: acc.soldOutDays,
      hasPrice: acc.allHavePrice && acc.hasAnyPrice,
      hasCost: acc.allHaveCost && acc.hasAnyCost,
    });
  }

  // Urutkan performa per produk berdasarkan omzet tertinggi, lalu unit terjual
  perProduct.sort((a, b) => {
    const revDiff = (b.estimatedRevenue ?? -1) - (a.estimatedRevenue ?? -1);
    if (revDiff !== 0) return revDiff;
    return b.soldQty - a.soldQty;
  });

  const topSellingProduct =
    [...perProduct].sort((a, b) => b.soldQty - a.soldQty)[0] ?? null;

  const highestWasteProduct =
    [...perProduct]
      .filter((p) => p.wastedQty > 0)
      .sort((a, b) => {
        const wcDiff =
          (b.estimatedWasteCost ?? -1) - (a.estimatedWasteCost ?? -1);
        if (wcDiff !== 0) return wcDiff;
        return b.wastedQty - a.wastedQty;
      })[0] ?? null;

  // Perbandingan dengan periode sebelumnya (N hari sebelumnya)
  const prevEnd = addDays(startDate, -1);
  const prevStart = addDays(prevEnd, -(periodDays - 1));
  const prevRecords = records.filter(
    (r) => r.date >= prevStart && r.date <= prevEnd
  );

  let prevProduced = 0;
  let prevSold = 0;
  let prevWasted = 0;
  let prevRevenue = 0;
  for (const r of prevRecords) {
    const prod = productMap.get(r.productId);
    prevProduced += r.producedQty;
    prevSold += r.soldQty;
    prevWasted += r.wastedQty;
    if (prod?.sellingPrice !== null && prod?.sellingPrice !== undefined) {
      prevRevenue += prod.sellingPrice * r.soldQty;
    }
  }

  const currentWasteRate = calculateWasteRate(totalProduced, totalWasted);
  const prevWasteRate = calculateWasteRate(prevProduced, prevWasted);
  const hasPreviousData = prevRecords.length > 0;

  const comparison: PeriodComparison = {
    hasPreviousData,
    prevSold,
    soldDeltaPct:
      hasPreviousData && prevSold > 0 ? (totalSold - prevSold) / prevSold : null,
    prevRevenue,
    revenueDeltaPct:
      hasPreviousData && prevRevenue > 0 && revenueCoveredProducts > 0
        ? (totalRevenueAcc - prevRevenue) / prevRevenue
        : null,
    prevWasteRate,
    wasteRateDeltaPts: hasPreviousData ? currentWasteRate - prevWasteRate : 0,
  };

  let estimatedWasteCost: number | null = null;
  if (wasteCostCoveredProducts > 0) {
    estimatedWasteCost = totalWasteCostAcc;
  } else if (totalWasted === 0 && profitCoveredProducts > 0) {
    estimatedWasteCost = 0;
  }

  let estimatedSharedCost: number | null = null;
  if (sharedCostCoveredProducts > 0) {
    estimatedSharedCost = totalSharedCostAcc;
  } else if (totalShared === 0 && profitCoveredProducts > 0) {
    estimatedSharedCost = 0;
  }

  return {
    periodDays,
    startDate,
    endDate,
    recordedDays: recordsByDate.size,
    totalProduced,
    totalSold,
    totalShared,
    totalWasted,
    sellThroughRate: calculateSellThroughRate(totalProduced, totalSold),
    wasteRate: currentWasteRate,
    estimatedRevenue: revenueCoveredProducts > 0 ? totalRevenueAcc : null,
    revenueMissingProducts,
    estimatedCogsSold: profitCoveredProducts > 0 ? totalCogsAcc : null,
    estimatedGrossProfit: profitCoveredProducts > 0 ? totalProfitAcc : null,
    estimatedProfitAfterLoss:
      profitCoveredProducts > 0 ? totalProfitAcc - totalLossCostAcc : null,
    estimatedLossCost: profitCoveredProducts > 0 ? totalLossCostAcc : null,
    profitCoveredProducts,
    profitMissingProducts,
    estimatedWasteCost,
    wasteCostCoveredProducts,
    wasteCostMissingProducts,
    estimatedSharedCost,
    sharedCostCoveredProducts,
    sharedCostMissingProducts,
    topSellingProduct,
    highestWasteProduct,
    comparison,
    daily,
    perProduct,
  };
}

export function buildFinancialReportCsv(report: FinancialReport): string {
  const lines: string[] = [];
  lines.push(
    toCsvLine([
      `Laporan Usaha LarisRapi ${report.startDate} s.d. ${report.endDate} (${report.periodDays} hari)`,
    ])
  );
  lines.push("");
  lines.push(toCsvLine(["RINGKASAN"]));
  lines.push(toCsvLine(["Omzet estimasi (Rp)", report.estimatedRevenue ?? "Belum ada harga jual"]));
  lines.push(toCsvLine(["Laba kotor estimasi (Rp)", report.estimatedGrossProfit ?? "HPP belum lengkap"]));
  lines.push(
    toCsvLine([
      "Laba setelah limbah & bonus (Rp)",
      report.estimatedProfitAfterLoss ?? "HPP belum lengkap",
    ])
  );
  lines.push(toCsvLine(["Kerugian limbah (Rp)", report.estimatedWasteCost ?? "HPP belum lengkap"]));
  lines.push(
    toCsvLine(["Biaya dibagikan (Rp)", report.estimatedSharedCost ?? "HPP belum lengkap"])
  );
  lines.push(toCsvLine(["Unit dibuat", report.totalProduced]));
  lines.push(toCsvLine(["Unit terjual", report.totalSold]));
  lines.push(toCsvLine(["Unit terbuang", report.totalWasted]));
  if (report.profitMissingProducts > 0) {
    lines.push(
      toCsvLine([
        "Catatan",
        `${report.profitMissingProducts} produk belum memiliki harga jual/HPP sehingga belum masuk perhitungan laba.`,
      ])
    );
  }

  lines.push("");
  lines.push(toCsvLine(["PER PRODUK"]));
  lines.push(
    toCsvLine([
      "Produk",
      "Satuan",
      "Dibuat",
      "Terjual",
      "Dibagikan",
      "Terbuang",
      "Efisiensi Jual (%)",
      "Est. Omzet (Rp)",
      "Est. Laba Kotor (Rp)",
      "Laba Setelah Limbah & Bonus (Rp)",
      "Est. Biaya Terbuang (Rp)",
      "Est. Biaya Dibagikan (Rp)",
      "Hari Habis Sebelum Tutup",
    ])
  );
  for (const p of report.perProduct) {
    lines.push(
      toCsvLine([
        p.productName,
        p.unit,
        p.producedQty,
        p.soldQty,
        p.sharedQty,
        p.wastedQty,
        Math.round(p.sellThroughRate * 1000) / 10,
        p.estimatedRevenue ?? "",
        p.estimatedGrossProfit ?? "HPP belum diisi",
        p.estimatedProfitAfterLoss ?? "HPP belum diisi",
        p.estimatedWasteCost ?? "",
        p.estimatedSharedCost ?? "",
        p.soldOutDays,
      ])
    );
  }

  lines.push("");
  lines.push(toCsvLine(["HARIAN"]));
  lines.push(
    toCsvLine([
      "Tanggal",
      "Dibuat",
      "Terjual",
      "Dibagikan",
      "Terbuang",
      "Est. Omzet (Rp)",
      "Est. Biaya Terbuang (Rp)",
      "Est. Biaya Dibagikan (Rp)",
    ])
  );
  for (const d of report.daily) {
    lines.push(
      toCsvLine([
        d.date,
        d.produced,
        d.sold,
        d.shared,
        d.wasted,
        d.revenue,
        d.wasteCost,
        d.sharedCost,
      ])
    );
  }

  return toCsvDocument(lines);
}
