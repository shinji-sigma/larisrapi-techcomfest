import { calculateWasteRate } from "./stock-calculator";
import type {
  DailyRecord,
  Product,
  ProductionRecommendation,
  RecommendationReasonCode,
} from "./types";

const MAX_HISTORY_DAYS = 7;
const RECENT_WINDOW_DAYS = 3;
const HIGH_WASTE_THRESHOLD = 0.15;
const STABLE_BUFFER_MULTIPLIER = 1.05;
const MAX_DAILY_CHANGE_RATIO = 0.25;

export function computeProductRecommendation(
  product: Product,
  records: DailyRecord[],
  targetDate: string
): ProductionRecommendation {
  // Ambil catatan historis untuk produk ini SEBELUM targetDate, urutkan kronologis (terlama -> terbaru)
  const history = records
    .filter((r) => r.productId === product.id && r.date < targetDate)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-MAX_HISTORY_DAYS);

  if (history.length === 0) {
    return {
      targetDate,
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      recommendedQty: product.defaultBatchQty,
      baselineDemand: product.defaultBatchQty,
      avgProduced: product.defaultBatchQty,
      avgWasteRate: 0,
      recentSoldOutDays: 0,
      historyDaysUsed: 0,
      reasonCode: "INSUFFICIENT_HISTORY",
      explanation: `Belum ada riwayat penjualan sebelum ${targetDate}. Menggunakan acuan awal produk (${product.defaultBatchQty} ${product.unit}).`,
      formulaSummary: `Acuan awal = ${product.defaultBatchQty} ${product.unit}`,
    };
  }

  // 1. Weighted Moving Average (bobot linier 1..n, hari terbaru paling besar bobotnya)
  let weightedSoldSum = 0;
  let weightTotal = 0;
  let producedSum = 0;
  let wasteRateSum = 0;

  history.forEach((rec, idx) => {
    const weight = idx + 1;
    weightedSoldSum += rec.soldQty * weight;
    weightTotal += weight;
    producedSum += rec.producedQty;
    wasteRateSum += calculateWasteRate(rec.producedQty, rec.wastedQty);
  });

  const baselineDemand = weightedSoldSum / weightTotal;
  const avgProduced = producedSum / history.length;
  const avgWasteRate = wasteRateSum / history.length;

  // 2. Analisis jendela 3 hari terakhir
  const recentWindow = history.slice(-RECENT_WINDOW_DAYS);
  const recentSoldOutDays = recentWindow.filter(
    (r) => r.soldOutBeforeClose
  ).length;
  const lastRecord = history[history.length - 1];
  const lastDaySoldOut = lastRecord.soldOutBeforeClose;

  const recentAvgProduced =
    recentWindow.reduce((sum, r) => sum + r.producedQty, 0) /
    recentWindow.length;
  const recentAvgWasteRate =
    recentWindow.reduce(
      (sum, r) => sum + calculateWasteRate(r.producedQty, r.wastedQty),
      0
    ) / recentWindow.length;

  // 3. Penentuan strategi penyesuaian deterministik
  let reasonCode: RecommendationReasonCode;
  let rawTarget: number;
  let explanation: string;
  let formulaSummary: string;

  if (lastDaySoldOut || recentSoldOutDays >= 2) {
    reasonCode = "SOLD_OUT_BOOST";
    const boostPct = recentSoldOutDays >= 2 ? 0.15 : 0.1;
    const referenceBase = Math.max(baselineDemand, lastRecord.producedQty);
    rawTarget = Math.max(
      Math.ceil(referenceBase * (1 + boostPct)),
      Math.round(referenceBase) + 2
    );
    const pctLabel = Math.round(boostPct * 100);
    explanation =
      recentSoldOutDays >= 2
        ? `Naik +${pctLabel}% karena stok habis sebelum tutup ${recentSoldOutDays} kali dalam ${recentWindow.length} hari terakhir.`
        : `Naik +${pctLabel}% karena hari terakhir habis sebelum tutup${lastRecord.soldOutTime ? ` (pukul ${lastRecord.soldOutTime})` : ""}.`;
    formulaSummary = `max(WMA ${baselineDemand.toFixed(1)}, produksi terakhir ${lastRecord.producedQty}) × ${(1 + boostPct).toFixed(2)}`;
  } else if (recentAvgWasteRate > HIGH_WASTE_THRESHOLD) {
    reasonCode = "HIGH_WASTE_REDUCE";
    rawTarget = Math.round(baselineDemand * STABLE_BUFFER_MULTIPLIER);
    // Pastikan memang turun dari rata-rata produksi terbaru jika waste tinggi
    if (rawTarget >= Math.round(recentAvgProduced) && recentAvgProduced > 2) {
      rawTarget = Math.max(0, Math.round(recentAvgProduced) - 2);
    }
    const wastePctLabel = Math.round(recentAvgWasteRate * 100);
    explanation = `Ditahan/diturunkan mendekati rata-rata terjual (${baselineDemand.toFixed(1)} ${product.unit}) karena rata-rata terbuang ${recentWindow.length} hari terakhir tinggi (${wastePctLabel}%).`;
    formulaSummary = `WMA terjual ${baselineDemand.toFixed(1)} × 1.05 (safety margin 5%)`;
  } else {
    reasonCode = "STABLE_BUFFER";
    rawTarget = Math.round(baselineDemand * STABLE_BUFFER_MULTIPLIER);
    explanation = `Permintaan stabil (rata-rata tertimbang terjual ${baselineDemand.toFixed(1)} ${product.unit}/hari dalam ${history.length} hari). Ditambah buffer aman 5%.`;
    formulaSummary = `WMA terjual ${baselineDemand.toFixed(1)} × 1.05`;
  }

  // 4. Guardrail (batasi lonjakan harian maksimal +-25% dari rata-rata produksi 3 hari terakhir)
  let recommendedQty = Math.max(0, Math.round(rawTarget));
  if (recentAvgProduced > 0) {
    const maxDelta = Math.max(2, Math.ceil(recentAvgProduced * MAX_DAILY_CHANGE_RATIO));
    const lowerBound = Math.max(0, Math.floor(recentAvgProduced - maxDelta));
    const upperBound = Math.ceil(recentAvgProduced + maxDelta);
    recommendedQty = Math.min(upperBound, Math.max(lowerBound, recommendedQty));
  }

  return {
    targetDate,
    productId: product.id,
    productName: product.name,
    unit: product.unit,
    recommendedQty,
    baselineDemand: Number(baselineDemand.toFixed(1)),
    avgProduced: Number(avgProduced.toFixed(1)),
    avgWasteRate: Number(avgWasteRate.toFixed(3)),
    recentSoldOutDays,
    historyDaysUsed: history.length,
    reasonCode,
    explanation,
    formulaSummary,
  };
}

export function computeAllRecommendations(
  products: Product[],
  records: DailyRecord[],
  targetDate: string
): ProductionRecommendation[] {
  return products
    .filter((p) => p.isActive)
    .map((p) => computeProductRecommendation(p, records, targetDate))
    .sort((a, b) => {
      // Prioritaskan produk yang butuh penambahan karena sold out, lalu yang perlu pengurangan waste
      const priority: Record<RecommendationReasonCode, number> = {
        SOLD_OUT_BOOST: 0,
        HIGH_WASTE_REDUCE: 1,
        STABLE_BUFFER: 2,
        INSUFFICIENT_HISTORY: 3,
      };
      const diff = priority[a.reasonCode] - priority[b.reasonCode];
      if (diff !== 0) return diff;
      return a.productName.localeCompare(b.productName, "id");
    });
}
