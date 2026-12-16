/**
 * Penjawab deterministik untuk Tanya AI saat Gemini sibuk/offline.
 *
 * Membaca maksud pertanyaan (dibuat, terjual, omzet, laba, terbuang,
 * dibagikan, habis, besok) dan produk yang disebut, lalu menjawab langsung
 * dari angka hitungan sistem — tidak ada angka yang dikarang.
 */
import type { StoreAiContext } from "./ai-context";
import { formatDateId, formatRupiah } from "./formatting";
import type { Product } from "./types";

type Intent =
  | "produced"
  | "sold"
  | "revenue"
  | "gross"
  | "waste"
  | "shared"
  | "soldout"
  | "tomorrow";

const INTENT_PATTERNS: Array<[Intent, RegExp]> = [
  ["produced", /\b(dibuat|buat|bikin|produksi|diproduksi|membuat)\b/],
  ["sold", /\b(terjual|laku|kejual|jual|penjualan)\b/],
  ["revenue", /\b(omzet|omset|pendapatan|pemasukan)\b/],
  ["gross", /\b(laba|untung|keuntungan|profit|margin)\b/],
  ["waste", /\b(terbuang|buang|dibuang|limbah|rugi|kerugian|sisa|basi)\b/],
  ["shared", /\b(dibagikan|bagi|bagikan|bonus|dikasih|tester)\b/],
  ["soldout", /\b(habis|ludes|kehabisan|sold ?out)\b/],
  ["tomorrow", /\b(besok|rencana|target|saran produksi)\b/],
];

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function pct(value: number): string {
  return `${String(Number(value.toFixed(1))).replace(".", ",")}%`;
}

function rupiah(value: number | null): string | null {
  return value === null ? null : formatRupiah(value);
}

function findProductName(question: string, products: Product[]): string | null {
  const candidates = products
    .flatMap((p) => [p.name, ...p.aliases].map((term) => ({ term: normalize(term), name: p.name })))
    .filter((c) => c.term.length > 0)
    .sort((a, b) => b.term.length - a.term.length);
  for (const c of candidates) {
    if (new RegExp(`(^|[^a-z0-9])${escapeRegExp(c.term)}($|[^a-z0-9])`).test(question)) {
      return c.name;
    }
  }
  return null;
}

function detectIntents(question: string): Intent[] {
  // Terima akhiran percakapan seperti "omzetnya", "labanya", "habiskah".
  return INTENT_PATTERNS.filter(([, pattern]) =>
    new RegExp(pattern.source.replace(/\)\\b$/, ")(?:nya|kah)?\\b")).test(question)
  ).map(([intent]) => intent);
}

function answerForProduct(
  item: StoreAiContext["productsBreakdown"][number],
  intents: Intent[],
  period: string
): string[] {
  const all: Intent[] = intents.length
    ? intents
    : ["produced", "sold", "revenue", "gross", "waste"];
  const lines: string[] = [];
  const unit = item.unit || "pcs";
  for (const intent of all) {
    switch (intent) {
      case "produced":
        lines.push(`• Dibuat: ${item.producedQty} ${unit}.`);
        break;
      case "sold":
        lines.push(`• Terjual: ${item.soldQty} ${unit} (${pct(item.sellThroughPct)} dari produksi).`);
        break;
      case "revenue": {
        const r = rupiah(item.estimatedRevenue);
        lines.push(r ? `• Omzet estimasi: ${r}.` : "• Omzet belum bisa dihitung karena harga jual belum diisi.");
        break;
      }
      case "gross": {
        const g = rupiah(item.estimatedGrossProfit);
        lines.push(
          g
            ? `• Laba kotor estimasi: ${g}.`
            : "• Laba kotor belum bisa dihitung karena HPP/modal per unit belum diisi — omzet tidak sama dengan laba."
        );
        break;
      }
      case "waste": {
        const w = rupiah(item.estimatedWasteCost);
        lines.push(
          `• Terbuang: ${item.wastedQty} ${unit} (${pct(item.wasteRatePct)})${w ? `, biaya terbuang ${w}` : ", biayanya belum dihitung karena HPP belum diisi"}.`
        );
        break;
      }
      case "shared": {
        const s = rupiah(item.estimatedSharedCost);
        lines.push(`• Dibagikan: ${item.sharedQty} ${unit}${s ? `, biaya dibagikan ${s}` : ""}.`);
        break;
      }
      case "soldout": {
        const last = item.soldOutEvents[0];
        lines.push(
          item.soldOutDays > 0
            ? `• Habis sebelum tutup ${item.soldOutDays} kali${last ? `, terakhir ${last.date}${last.time ? ` pukul ${last.time}` : ""}` : ""}.`
            : `• Tidak pernah habis sebelum tutup dalam ${period}.`
        );
        break;
      }
      case "tomorrow":
        lines.push(`• Saran produksi besok: ${item.recommendedTomorrow} ${unit} — ${item.recommendationReason}`);
        break;
    }
  }
  return lines;
}

function answerForStore(context: StoreAiContext, intents: Intent[], period: string): string[] {
  const pr = context.periodReport;
  const lines: string[] = [];
  for (const intent of intents) {
    switch (intent) {
      case "produced":
        lines.push(`• Total dibuat: ${pr.totalProduced} unit.`);
        break;
      case "sold":
        lines.push(`• Total terjual: ${pr.totalSold}/${pr.totalProduced} unit (${pct(pr.sellThroughPct)}).${pr.topSelling ? ` Terlaris: ${pr.topSelling.name} (${pr.topSelling.soldQty} terjual).` : ""}`);
        break;
      case "revenue": {
        const r = rupiah(pr.estimatedRevenue);
        if (r) lines.push(`• Omzet estimasi: ${r}.`);
        break;
      }
      case "gross": {
        const g = rupiah(pr.estimatedGrossProfit);
        const a = rupiah(pr.estimatedProfitAfterLoss);
        if (g) lines.push(`• Laba kotor estimasi: ${g}${a ? `; laba setelah limbah & bonus ${a}` : ""}.`);
        break;
      }
      case "waste": {
        const w = rupiah(pr.estimatedWasteCost);
        lines.push(`• Total terbuang: ${pr.totalWasted} unit (${pct(pr.wasteRatePct)})${w ? `, biaya terbuang ${w}` : ""}.`);
        if (pr.highestWaste) {
          const hw = rupiah(pr.highestWaste.wasteCost);
          lines.push(`• Paling banyak terbuang: ${pr.highestWaste.name} — ${pr.highestWaste.wastedQty} unit (${pct(pr.highestWaste.wasteRatePct)})${hw ? `, ${hw}` : ""}.`);
        }
        break;
      }
      case "shared": {
        const s = rupiah(pr.estimatedSharedCost);
        lines.push(`• Total dibagikan: ${pr.totalShared} unit${s ? `, biaya dibagikan ${s}` : ""}.`);
        break;
      }
      case "soldout": {
        const items = context.productsBreakdown.filter((p) => p.soldOutDays > 0);
        lines.push(
          items.length
            ? `• Sering habis sebelum tutup: ${items.map((p) => `${p.name} (${p.soldOutDays}×)`).join(", ")}.`
            : `• Tidak ada produk yang habis sebelum tutup dalam ${period}.`
        );
        break;
      }
      case "tomorrow":
        lines.push(
          `• Saran produksi besok: ${context.productsBreakdown.map((p) => `${p.name} ${p.recommendedTomorrow} ${p.unit || "pcs"}`).join(", ")}.`
        );
        break;
    }
  }
  return lines;
}

/**
 * Jawab pertanyaan terakhir pengguna langsung dari data toko.
 * Mengembalikan null bila maksud pertanyaan tidak dikenali.
 */
export function answerQuestionFromContext(
  rawQuestion: string,
  context: StoreAiContext,
  products: Product[]
): string | null {
  const question = normalize(rawQuestion);
  const intents = detectIntents(question);
  const productName = findProductName(question, products);
  const item = productName
    ? context.productsBreakdown.find((p) => p.name === productName) ?? null
    : null;
  if (!item && intents.length === 0) return null;

  const period = `${context.periodDays} hari terakhir`;
  const lines = item
    ? answerForProduct(item, intents, period)
    : answerForStore(context, intents, period);
  if (lines.length === 0) return null;

  const needsNote =
    !item &&
    intents.some((i) => i === "gross" || i === "waste" || i === "shared") &&
    context.periodReport.profitMissingProducts > 0;
  const heading = item
    ? `${item.name} dalam ${period} (s.d. ${formatDateId(context.anchorDate, false)}):`
    : `Ringkasan toko dalam ${period} (s.d. ${formatDateId(context.anchorDate, false)}):`;
  return [
    heading,
    ...lines,
    needsNote ? `Catatan: ${context.periodReport.accountingNote}` : "",
    "Asisten AI sedang tidak tersedia, jadi jawaban ini dihitung langsung dari data toko Anda.",
  ]
    .filter(Boolean)
    .join("\n");
}
