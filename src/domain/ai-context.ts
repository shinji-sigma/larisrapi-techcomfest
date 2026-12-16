import { computeDailySummary } from "./daily-summary";
import {
  computeFinancialReport,
  type ReportPeriodDays,
} from "./financial-report";
import { addDays, formatPercent, formatRupiah } from "./formatting";
import { computeAllRecommendations } from "./recommendation-engine";
import type { DailyRecord, Product } from "./types";

export interface StoreAiContext {
  anchorDate: string;
  tomorrowDate: string;
  periodDays: ReportPeriodDays;
  activeProductCount: number;
  todaySummary: {
    recordedCount: number;
    totalProduced: number;
    totalSold: number;
    totalShared: number;
    totalWasted: number;
    sellThroughRate: number;
    wasteRate: number;
    estimatedWasteCost: number | null;
    soldOutProducts: Array<{ name: string; soldOutTime: string | null }>;
  };
  periodReport: {
    recordedDays: number;
    totalProduced: number;
    totalSold: number;
    totalWasted: number;
    sellThroughRate: number;
    wasteRate: number;
    estimatedRevenue: number | null;
    estimatedGrossProfit: number | null;
    profitMissingProducts: number;
    estimatedWasteCost: number | null;
    topSelling: { name: string; soldQty: number; revenue: number | null } | null;
    highestWaste: {
      name: string;
      wastedQty: number;
      wasteRate: number;
      wasteCost: number | null;
    } | null;
  };
  productsBreakdown: Array<{
    name: string;
    unit: string;
    costPerUnit: number | null;
    sellingPrice: number | null;
    soldQty: number;
    wastedQty: number;
    wasteRate: number;
    soldOutDays: number;
    estimatedGrossProfit: number | null;
    recommendedTomorrow: number;
    recommendationReason: string;
  }>;
  recentNotes: Array<{ date: string; productName: string; note: string }>;
}

export interface AiActionItem {
  title: string;
  detail: string;
  category: "waste" | "stockout" | "profit" | "promo";
}

export interface AiInsightsPayload {
  headline: string;
  summary: string;
  actions: AiActionItem[];
  whatsappPromo: {
    targetProduct: string;
    message: string;
  };
}

export function buildStoreAiContext(
  anchorDate: string,
  periodDays: ReportPeriodDays,
  products: Product[],
  records: DailyRecord[]
): StoreAiContext {
  const tomorrowDate = addDays(anchorDate, 1);
  const daily = computeDailySummary(anchorDate, products, records);
  const report = computeFinancialReport(
    anchorDate,
    periodDays,
    products,
    records
  );
  const recs = computeAllRecommendations(products, records, tomorrowDate);
  const recByProduct = new Map(recs.map((r) => [r.productId, r]));
  const productMap = new Map(products.map((p) => [p.id, p]));
  const perfByProduct = new Map(report.perProduct.map((p) => [p.productId, p]));

  const activeProducts = products.filter((p) => p.isActive);

  const productsBreakdown = activeProducts.map((p) => {
    const perf = perfByProduct.get(p.id);
    const rec = recByProduct.get(p.id);
    return {
      name: p.name,
      unit: p.unit,
      costPerUnit: p.costPerUnit,
      sellingPrice: p.sellingPrice,
      soldQty: perf?.soldQty ?? 0,
      wastedQty: perf?.wastedQty ?? 0,
      wasteRate: perf?.wasteRate ?? 0,
      soldOutDays: perf?.soldOutDays ?? 0,
      estimatedGrossProfit: perf?.estimatedGrossProfit ?? null,
      recommendedTomorrow: rec?.recommendedQty ?? p.defaultBatchQty,
      recommendationReason: rec?.explanation ?? "",
    };
  });

  const recentNotes = records
    .filter((r) => r.notes && r.date >= report.startDate && r.date <= anchorDate)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6)
    .map((r) => ({
      date: r.date,
      productName: productMap.get(r.productId)?.name ?? "Produk",
      note: r.notes!,
    }));

  return {
    anchorDate,
    tomorrowDate,
    periodDays,
    activeProductCount: activeProducts.length,
    todaySummary: {
      recordedCount: daily.recordedProductCount,
      totalProduced: daily.totalProduced,
      totalSold: daily.totalSold,
      totalShared: daily.totalShared,
      totalWasted: daily.totalWasted,
      sellThroughRate: daily.overallSellThroughRate,
      wasteRate: daily.overallWasteRate,
      estimatedWasteCost: daily.estimatedWasteCostTotal,
      soldOutProducts: daily.perProduct
        .filter((p) => p.soldOutBeforeClose)
        .map((p) => ({ name: p.productName, soldOutTime: p.soldOutTime })),
    },
    periodReport: {
      recordedDays: report.recordedDays,
      totalProduced: report.totalProduced,
      totalSold: report.totalSold,
      totalWasted: report.totalWasted,
      sellThroughRate: report.sellThroughRate,
      wasteRate: report.wasteRate,
      estimatedRevenue: report.estimatedRevenue,
      estimatedGrossProfit: report.estimatedGrossProfit,
      profitMissingProducts: report.profitMissingProducts,
      estimatedWasteCost: report.estimatedWasteCost,
      topSelling: report.topSellingProduct
        ? {
            name: report.topSellingProduct.productName,
            soldQty: report.topSellingProduct.soldQty,
            revenue: report.topSellingProduct.estimatedRevenue,
          }
        : null,
      highestWaste: report.highestWasteProduct
        ? {
            name: report.highestWasteProduct.productName,
            wastedQty: report.highestWasteProduct.wastedQty,
            wasteRate: report.highestWasteProduct.wasteRate,
            wasteCost: report.highestWasteProduct.estimatedWasteCost,
          }
        : null,
    },
    productsBreakdown,
    recentNotes,
  };
}

/**
 * Fallback deterministik jika Gemini tidak aktif / offline — tetap 100% grounded pada data toko.
 */
export function buildDeterministicInsightsFallback(
  ctx: StoreAiContext
): AiInsightsPayload {
  const { periodReport, todaySummary, productsBreakdown } = ctx;
  const actions: AiActionItem[] = [];

  if (periodReport.highestWaste) {
    const hw = periodReport.highestWaste;
    const prod = productsBreakdown.find((p) => p.name === hw.name);
    actions.push({
      category: "waste",
      title: `Tekan sisa ${hw.name}`,
      detail: `${hw.name} terbuang ${hw.wastedQty} unit (${formatPercent(hw.wasteRate)})${
        hw.wasteCost !== null ? ` senilai ${formatRupiah(hw.wasteCost)}` : ""
      }. Ikuti target besok ${prod?.recommendedTomorrow ?? "-"} unit dan tawarkan promo bundling sore 1–2 jam sebelum tutup.`,
    });
  }

  if (todaySummary.soldOutProducts.length > 0) {
    const first = todaySummary.soldOutProducts[0];
    const prod = productsBreakdown.find((p) => p.name === first.name);
    actions.push({
      category: "stockout",
      title: `Tambah batch ${first.name}`,
      detail: `${first.name} habis sebelum tutup${
        first.soldOutTime ? ` pukul ${first.soldOutTime}` : ""
      }. Naikkan target besok ke ${prod?.recommendedTomorrow ?? "-"} unit atau bagi menjadi 2 kloter agar stok sore tetap tersedia.`,
    });
  }

  if (periodReport.profitMissingProducts > 0) {
    actions.push({
      category: "profit",
      title: "Lengkapi data HPP produk",
      detail: `Ada ${periodReport.profitMissingProducts} produk yang belum memiliki HPP/harga jual lengkap. Lengkapi di menu Produk agar perhitungan laba kotor dan kerugian limbah 100% akurat.`,
    });
  }

  if (actions.length < 3 && periodReport.topSelling) {
    actions.push({
      category: "promo",
      title: `Dorong paket bundel bersama ${periodReport.topSelling.name}`,
      detail: `${periodReport.topSelling.name} paling laris (${periodReport.topSelling.soldQty} unit). Pasangkan dengan produk yang masih sering tersisa sebagai paket hemat sore.`,
    });
  }

  const promoTarget =
    periodReport.highestWaste?.name ??
    periodReport.topSelling?.name ??
    "jajanan harian";

  const headline =
    periodReport.wasteRate > 0.12
      ? `Efisiensi jual ${formatPercent(periodReport.sellThroughRate)}, fokus utama besok adalah menekan limbah ${periodReport.highestWaste?.name ?? "produk sisa"}.`
      : `Performa jual sehat (${formatPercent(periodReport.sellThroughRate)}), manfaatkan momentum produk laris untuk menaikkan omzet.`;

  const summary = `Dalam ${ctx.periodDays} hari terakhir terjual ${periodReport.totalSold} dari ${periodReport.totalProduced} unit${
    periodReport.estimatedRevenue !== null
      ? ` dengan estimasi omzet ${formatRupiah(periodReport.estimatedRevenue)}`
      : ""
  }${
    periodReport.estimatedWasteCost !== null
      ? ` dan estimasi kerugian terbuang ${formatRupiah(periodReport.estimatedWasteCost)}`
      : ""
  }.`;

  return {
    headline,
    summary,
    actions: actions.slice(0, 3),
    whatsappPromo: {
      targetProduct: promoTarget,
      message: `Halo Bapak/Ibu! Fresh hari ini, ${promoTarget} hangat masih tersedia terbatas sebelum tutup. Yuk pesan sekarang untuk teman teh sore — bisa paket hemat bareng ${
        periodReport.topSelling?.name ?? "jajanan favorit lainnya"
      }. Balas pesan ini untuk langsung kami sisihkan ya!`,
    },
  };
}
