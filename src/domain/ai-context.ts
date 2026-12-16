import { computeDailySummary } from "./daily-summary";
import {
  computeFinancialReport,
  type ReportPeriodDays,
} from "./financial-report";
import { addDays, formatPercent, formatRupiah } from "./formatting";
import { computeAllRecommendations } from "./recommendation-engine";
import type { DailyRecord, Product } from "./types";

function toPct1(ratio: number): number {
  return Number((ratio * 100).toFixed(1));
}

export interface StoreAiContext {
  anchorDate: string;
  tomorrowDate: string;
  periodDays: ReportPeriodDays;
  /** Penjelasan cakupan angka agar AI tidak mencampur angka hari ini dan periode. */
  scopeNote: string;
  activeProductCount: number;
  todaySummary: {
    recordedCount: number;
    totalProduced: number;
    totalSold: number;
    totalShared: number;
    totalWasted: number;
    sellThroughRate: number;
    sellThroughPct: number;
    wasteRate: number;
    wasteRatePct: number;
    estimatedWasteCost: number | null;
    estimatedSharedCost: number | null;
    sharedCostCoveredProducts: number;
    sharedCostMissingProducts: number;
    soldOutProducts: Array<{ name: string; soldOutTime: string | null }>;
  };
  periodReport: {
    recordedDays: number;
    totalProduced: number;
    totalSold: number;
    totalShared: number;
    totalWasted: number;
    sellThroughRate: number;
    sellThroughPct: number;
    wasteRate: number;
    wasteRatePct: number;
    estimatedRevenue: number | null;
    estimatedGrossProfit: number | null;
    /** Omzet − HPP seluruh unit dibuat (sudah memotong limbah & bonus). */
    estimatedProfitAfterLoss: number | null;
    /** HPP unit terbuang + dibagikan (produk ber-harga & ber-HPP); sudah dipotong dari laba setelah limbah. */
    estimatedLossCost: number | null;
    profitCoveredProducts: number;
    profitMissingProducts: number;
    estimatedWasteCost: number | null;
    wasteCostCoveredProducts: number;
    wasteCostMissingProducts: number;
    /** HPP unit dibagikan/bonus, terpisah dari biaya terbuang. */
    estimatedSharedCost: number | null;
    sharedCostCoveredProducts: number;
    sharedCostMissingProducts: number;
    accountingNote: string;
    topSelling: { name: string; soldQty: number; revenue: number | null } | null;
    highestWaste: {
      name: string;
      wastedQty: number;
      wasteRate: number;
      wasteRatePct: number;
      wasteCost: number | null;
    } | null;
  };
  estimatedTomorrowBatchCost: {
    coveredTotalCost: number | null;
    coveredProducts: number;
    missingCostProducts: number;
  };
  productsBreakdown: Array<{
    name: string;
    unit: string;
    costPerUnit: number | null;
    sellingPrice: number | null;
    producedQty: number;
    soldQty: number;
    sharedQty: number;
    wastedQty: number;
    sellThroughPct: number;
    wasteRate: number;
    wasteRatePct: number;
    soldOutDays: number;
    /** Tanggal & jam habis sebelum tutup dalam periode (terbaru dulu). */
    soldOutEvents: Array<{ date: string; time: string | null }>;
    estimatedRevenue: number | null;
    estimatedWasteCost: number | null;
    estimatedSharedCost: number | null;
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

  const soldOutByProduct = new Map<string, Array<{ date: string; time: string | null }>>();
  for (const r of records) {
    if (!r.soldOutBeforeClose) continue;
    if (r.date < report.startDate || r.date > anchorDate) continue;
    const list = soldOutByProduct.get(r.productId) ?? [];
    list.push({ date: r.date, time: r.soldOutTime });
    soldOutByProduct.set(r.productId, list);
  }
  for (const list of soldOutByProduct.values()) {
    list.sort((a, b) => b.date.localeCompare(a.date));
  }

  let tomorrowCostSum = 0;
  let tomorrowCovered = 0;
  let tomorrowMissing = 0;

  const productsBreakdown = activeProducts.map((p) => {
    const perf = perfByProduct.get(p.id);
    const rec = recByProduct.get(p.id);
    const recommendedTomorrow = rec?.recommendedQty ?? p.defaultBatchQty;

    if (p.costPerUnit !== null) {
      tomorrowCostSum += p.costPerUnit * recommendedTomorrow;
      tomorrowCovered += 1;
    } else {
      tomorrowMissing += 1;
    }

    return {
      name: p.name,
      unit: p.unit,
      costPerUnit: p.costPerUnit,
      sellingPrice: p.sellingPrice,
      producedQty: perf?.producedQty ?? 0,
      soldQty: perf?.soldQty ?? 0,
      sharedQty: perf?.sharedQty ?? 0,
      wastedQty: perf?.wastedQty ?? 0,
      sellThroughPct: toPct1(perf?.sellThroughRate ?? 0),
      wasteRate: perf?.wasteRate ?? 0,
      wasteRatePct: toPct1(perf?.wasteRate ?? 0),
      soldOutDays: perf?.soldOutDays ?? 0,
      soldOutEvents: (soldOutByProduct.get(p.id) ?? []).slice(0, 15),
      estimatedRevenue: perf?.estimatedRevenue ?? null,
      estimatedWasteCost: perf?.estimatedWasteCost ?? null,
      estimatedSharedCost: perf?.estimatedSharedCost ?? null,
      estimatedGrossProfit: perf?.estimatedGrossProfit ?? null,
      recommendedTomorrow,
      recommendationReason: rec?.explanation ?? "",
    };
  });

  const missingCostNames = activeProducts
    .filter((p) => p.costPerUnit === null)
    .map((p) => p.name);

  const accountingNote =
    missingCostNames.length > 0
      ? `Estimasi laba kotor serta biaya terbuang dan biaya dibagikan HANYA menghitung produk yang memiliki HPP; belum termasuk ${missingCostNames.join(", ")} karena HPP-nya belum diisi.`
      : "Seluruh produk aktif telah memiliki HPP sehingga estimasi laba kotor serta biaya terbuang dan biaya dibagikan sudah lengkap.";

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
    scopeNote: `periodReport dan productsBreakdown = akumulasi ${periodDays} hari (${report.startDate} s.d. ${anchorDate}). todaySummary = HANYA hari ${anchorDate}. soldOutDays = jumlah hari habis sebelum tutup dalam ${periodDays} hari tersebut; rincian tanggal & jamnya ada di soldOutEvents. recommendationReason memakai jendela 3 hari terakhir untuk sinyal habis/limbah.`,
    activeProductCount: activeProducts.length,
    todaySummary: {
      recordedCount: daily.recordedProductCount,
      totalProduced: daily.totalProduced,
      totalSold: daily.totalSold,
      totalShared: daily.totalShared,
      totalWasted: daily.totalWasted,
      sellThroughRate: daily.overallSellThroughRate,
      sellThroughPct: toPct1(daily.overallSellThroughRate),
      wasteRate: daily.overallWasteRate,
      wasteRatePct: toPct1(daily.overallWasteRate),
      estimatedWasteCost: daily.estimatedWasteCostTotal,
      estimatedSharedCost: daily.estimatedSharedCostTotal,
      sharedCostCoveredProducts: daily.sharedCostCoveredProducts,
      sharedCostMissingProducts: daily.sharedCostMissingProducts,
      soldOutProducts: daily.perProduct
        .filter((p) => p.soldOutBeforeClose)
        .map((p) => ({ name: p.productName, soldOutTime: p.soldOutTime })),
    },
    periodReport: {
      recordedDays: report.recordedDays,
      totalProduced: report.totalProduced,
      totalSold: report.totalSold,
      totalShared: report.totalShared,
      totalWasted: report.totalWasted,
      sellThroughRate: report.sellThroughRate,
      sellThroughPct: toPct1(report.sellThroughRate),
      wasteRate: report.wasteRate,
      wasteRatePct: toPct1(report.wasteRate),
      estimatedRevenue: report.estimatedRevenue,
      estimatedGrossProfit: report.estimatedGrossProfit,
      estimatedProfitAfterLoss: report.estimatedProfitAfterLoss,
      estimatedLossCost: report.estimatedLossCost,
      profitCoveredProducts: report.profitCoveredProducts,
      profitMissingProducts: report.profitMissingProducts,
      estimatedWasteCost: report.estimatedWasteCost,
      wasteCostCoveredProducts: report.wasteCostCoveredProducts,
      wasteCostMissingProducts: report.wasteCostMissingProducts,
      estimatedSharedCost: report.estimatedSharedCost,
      sharedCostCoveredProducts: report.sharedCostCoveredProducts,
      sharedCostMissingProducts: report.sharedCostMissingProducts,
      accountingNote,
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
            wasteRatePct: toPct1(report.highestWasteProduct.wasteRate),
            wasteCost: report.highestWasteProduct.estimatedWasteCost,
          }
        : null,
    },
    estimatedTomorrowBatchCost: {
      coveredTotalCost: tomorrowCovered > 0 ? tomorrowCostSum : null,
      coveredProducts: tomorrowCovered,
      missingCostProducts: tomorrowMissing,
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

  if (periodReport.totalProduced === 0 && periodReport.totalSold === 0) {
    return {
      headline: `Belum ada catatan produksi dalam ${ctx.periodDays} hari terakhir.`,
      summary:
        ctx.activeProductCount === 0
          ? "Katalog produk Anda masih kosong sehingga analisis omzet, limbah, dan target produksi besok belum dapat dihitung."
          : `Ada ${ctx.activeProductCount} produk aktif terdaftar, tetapi belum ada catatan harian pada periode ${ctx.periodDays} hari ini.`,
      actions: [
        {
          category: "profit",
          title:
            ctx.activeProductCount === 0
              ? "Tambahkan produk pertama"
              : "Mulai catat produksi hari ini",
          detail:
            ctx.activeProductCount === 0
              ? "Buka menu Produk lalu ketik 1 kata (mis. donat), unggah foto menu, atau file CSV/Excel — alias parser dibuat otomatis."
              : "Buka menu Catat Harian dan ketik catatan bebas seperti 'Buat 40 donat, terjual 31, sisanya dibuang' untuk mulai memantau stok.",
        },
        {
          category: "promo",
          title: "Coba simulasi demo 7 hari",
          detail:
            "Klik tombol 'Muat Demo' di pojok kanan atas untuk langsung melihat contoh analisis limbah, grafik omzet, dan saran produksi besok.",
        },
      ],
      whatsappPromo: {
        targetProduct: "jajanan harian",
        message:
          "Halo Bapak/Ibu! Jajanan segar buatan hari ini siap dipesan untuk teman kopi atau teh sore. Balas pesan ini untuk melihat menu yang tersedia dan langsung kami sisihkan ya!",
      },
    };
  }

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
      detail: `${first.name} habis sebelum tutup hari ini${
        first.soldOutTime ? ` pukul ${first.soldOutTime}` : ""
      }. Naikkan target besok ke ${prod?.recommendedTomorrow ?? "-"} unit atau bagi menjadi 2 kloter agar stok sore tetap tersedia.`,
    });
  }

  if (periodReport.profitMissingProducts > 0) {
    actions.push({
      category: "profit",
      title: "Lengkapi data HPP produk",
      detail: `Ada ${periodReport.profitMissingProducts} produk yang belum memiliki HPP/harga jual lengkap. Lengkapi di menu Produk agar perhitungan laba kotor, kerugian limbah, dan biaya dibagikan 100% akurat.`,
    });
  }

  if (actions.length < 3 && periodReport.topSelling) {
    actions.push({
      category: "promo",
      title: `Dorong paket bundel bersama ${periodReport.topSelling.name}`,
      detail: `${periodReport.topSelling.name} paling laris (${periodReport.topSelling.soldQty} unit). Pasangkan dengan produk lain sebagai paket hemat sore untuk menjaga perputaran stok.`,
    });
  }

  if (actions.length < 3) {
    actions.push({
      category: "waste",
      title: "Pertahankan disiplin pencatatan harian",
      detail:
        "Tidak ada limbah terbuang pada periode ini. Lanjutkan pencatatan jam habis setiap hari agar saran produksi besok makin presisi.",
    });
  }

  const promoTarget =
    periodReport.highestWaste?.name ??
    periodReport.topSelling?.name ??
    "jajanan harian";

  const bundlePartner =
    periodReport.topSelling && periodReport.topSelling.name !== promoTarget
      ? ` — bisa paket hemat bareng ${periodReport.topSelling.name}`
      : "";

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
  }${
    periodReport.estimatedSharedCost !== null &&
    periodReport.estimatedSharedCost > 0 &&
    periodReport.totalShared > 0
      ? `, serta estimasi biaya dibagikan ${formatRupiah(periodReport.estimatedSharedCost)}`
      : ""
  }.`;

  return {
    headline,
    summary,
    actions: actions.slice(0, 3),
    whatsappPromo: {
      targetProduct: promoTarget,
      message: `Halo Bapak/Ibu! Fresh hari ini, ${promoTarget} hangat masih tersedia terbatas sebelum tutup. Yuk pesan sekarang untuk teman teh sore${bundlePartner}. Balas pesan ini untuk langsung kami sisihkan ya!`,
    },
  };
}
