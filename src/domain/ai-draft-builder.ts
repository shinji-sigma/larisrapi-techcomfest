import { z } from "zod";
import type { DailyRecord, DraftRecordItem, Product } from "./types";
import { revalidateDraftBatch } from "./validation";
import { detectDecimalQuantities } from "./nl-parser";

export const AiExtractedItemSchema = z.object({
  productId: z.string().nullable().optional(),
  detectedProductName: z.string().default(""),
  applyToAllActive: z.boolean().default(false),
  producedQty: z.number().nullable().optional(),
  soldQty: z.number().nullable().optional(),
  sharedQty: z.number().nullable().optional(),
  wastedQty: z.number().nullable().optional(),
  remainderTarget: z
    .enum(["wasted", "shared", "sold", "none"])
    .default("none"),
  soldOutAll: z.boolean().default(false),
  soldOutBeforeClose: z.boolean().default(false),
  soldOutTime: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  rawSegment: z.string().default(""),
});

export type AiExtractedItem = z.infer<typeof AiExtractedItemSchema>;

export const AiExtractionResponseSchema = z.object({
  aiSummary: z.string().optional().default(""),
  items: z.array(AiExtractedItemSchema),
});

function sanitizeOptionalNumber(
  value: number | null | undefined
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

function sanitizeTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value
    .trim()
    .replace(/^(?:jam|pukul|pk\.?)\s*/i, "")
    .replace(/\s*(?:wib|wita|wit)\s*$/i, "")
    .trim();
  const m = cleaned.match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

const MATCH_STOPWORDS = new Set([
  "yang",
  "dan",
  "atau",
  "di",
  "ke",
  "dari",
  "untuk",
  "buat",
  "ini",
  "itu",
  "hari",
  "pagi",
  "siang",
  "sore",
  "malam",
  "tadi",
  "pcs",
  "buah",
  "biji",
  "potong",
  "bungkus",
  "bks",
  "kaleng",
  "botol",
  "cup",
  "gelas",
  "kotak",
  "box",
  "boks",
  "loyang",
  "lusin",
  "kodi",
  "pack",
  "pak",
  "porsi",
  "unit",
  "semua",
  "total",
  "batch",
  "kloter",
]);

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !MATCH_STOPWORDS.has(w) && !/^\d+$/.test(w));
}

/**
 * Mencegah AI mencocokkan varian/jenis produk berbeda yang hanya berbagi 1 kata
 * (mis. "Donat Keju" -> "Donat Gula", "Puding Coklat" -> "Roti Cokelat"),
 * sambil tetap meloloskan typo wajar (mis. "dnat" -> "Donat", "risolles" -> "Risoles").
 */
function hasConflictingVariantWord(
  detectedName: string,
  product: Product
): boolean {
  const detectedTokens = tokenizeWords(detectedName);
  if (detectedTokens.length < 2) return false;

  const productTokens = new Set<string>();
  for (const term of [product.name, ...product.aliases]) {
    for (const tok of tokenizeWords(term)) {
      productTokens.add(tok);
    }
  }
  const prodTokArr = Array.from(productTokens);
  if (prodTokArr.length === 0) return false;

  for (const tok of detectedTokens) {
    const maxDist = tok.length <= 3 ? 0 : tok.length <= 5 ? 1 : 2;
    const isClose = prodTokArr.some((pt) => levenshtein(tok, pt) <= maxDist);
    if (!isClose) {
      return true;
    }
  }
  return false;
}

function matchProductByNameOrId(
  item: AiExtractedItem,
  products: Product[]
): Product | null {
  const needle = item.detectedProductName.trim().toLowerCase();

  if (item.productId) {
    const exactId = products.find((p) => p.id === item.productId);
    if (exactId) {
      // Jika nama yang terdeteksi mengandung kata varian berbeda (mis. "donat keju"),
      // jangan paksa cocok ke "Donat Gula" agar user bisa klik "Buat dengan AI".
      if (needle && hasConflictingVariantWord(needle, exactId)) {
        const exactOther = products.find((p) =>
          [p.name, ...p.aliases].some((t) => t.trim().toLowerCase() === needle)
        );
        return exactOther ?? null;
      }
      return exactId;
    }
  }

  if (!needle) return null;

  // Hanya cocokkan persis ke nama atau alias (tanpa substring longgar)
  for (const p of products) {
    const terms = [p.name, ...p.aliases].map((t) => t.trim().toLowerCase());
    if (terms.includes(needle)) return p;
  }

  return null;
}

function addInferred(list: string[], field: string): void {
  if (!list.includes(field)) {
    list.push(field);
  }
}

/**
 * Mengubah ekstraksi terstruktur dari AI menjadi DraftRecordItem,
 * mendukung ekspansi "semua terjual habis" (termasuk pengecualian "kecuali ..."),
 * serta tetap menjalankan kalkulasi "sisanya" dan validasi neraca stok
 * secara 100% deterministik di kode.
 */
export function buildDraftsFromAiExtraction(
  items: AiExtractedItem[],
  rawInput: string,
  date: string,
  products: Product[],
  existingRecords: DailyRecord[]
): DraftRecordItem[] {
  const drafts: DraftRecordItem[] = [];
  const activeProducts = products.filter((p) => p.isActive);

  // Deteksi apakah ada perintah global "semua terjual habis" beserta pengecualian produk spesifik
  const globalItems = items.filter((i) => i.applyToAllActive);
  const specificItems = items.filter((i) => !i.applyToAllActive);
  const hasGlobalSoldOut = globalItems.some((i) => i.soldOutAll);

  const explicitProductIds = new Set<string>();
  for (const item of specificItems) {
    const matched = matchProductByNameOrId(item, products);
    if (matched) explicitProductIds.add(matched.id);
  }

  const expandedGlobalIds = new Set<string>();

  items.forEach((item, idx) => {
    const soldOutTime = sanitizeTime(item.soldOutTime);

    // Ekspansi "semua terjual habis" ke seluruh produk aktif (lewati produk yang punya pengecualian spesifik)
    if (item.applyToAllActive) {
      if (activeProducts.length === 0) {
        return;
      }
      const globalSoldOutBeforeClose =
        Boolean(item.soldOutBeforeClose) ||
        Boolean(item.soldOutAll) ||
        soldOutTime !== null;

      activeProducts.forEach((prod, pIdx) => {
        if (explicitProductIds.has(prod.id) || expandedGlobalIds.has(prod.id)) {
          return;
        }
        expandedGlobalIds.add(prod.id);

        const existingOnDate = existingRecords.find(
          (r) => r.date === date && r.productId === prod.id
        );
        const inferredFields: string[] = [];
        let producedQty = sanitizeOptionalNumber(item.producedQty);
        if (producedQty === null) {
          producedQty = existingOnDate?.producedQty ?? prod.defaultBatchQty;
          addInferred(inferredFields, "producedQty");
        }
        const sharedQty = sanitizeOptionalNumber(item.sharedQty) ?? 0;
        const wastedQty = sanitizeOptionalNumber(item.wastedQty) ?? 0;
        if (item.sharedQty === null || item.sharedQty === undefined) {
          addInferred(inferredFields, "sharedQty");
        }
        if (item.wastedQty === null || item.wastedQty === undefined) {
          addInferred(inferredFields, "wastedQty");
        }
        let soldQty = sanitizeOptionalNumber(item.soldQty);
        if (soldQty === null) {
          soldQty = Math.max(0, producedQty - sharedQty - wastedQty);
          addInferred(inferredFields, "soldQty");
        }

        drafts.push({
          tempId: `ai-draft-${Date.now()}-${idx}-${pIdx}`,
          date,
          matchedProductId: prod.id,
          detectedProductName: prod.name,
          producedQty,
          soldQty,
          sharedQty,
          wastedQty,
          soldOutBeforeClose: globalSoldOutBeforeClose && producedQty > 0,
          soldOutTime: producedQty > 0 ? soldOutTime : null,
          notes: item.notes?.trim() || null,
          rawSegment: item.rawSegment.trim() || rawInput.trim(),
          sourceType: "natural_language",
          inferredFields,
          issues: [],
        });
      });
      return;
    }

    const matched = matchProductByNameOrId(item, products);
    let producedQty = sanitizeOptionalNumber(item.producedQty);
    let soldQty = sanitizeOptionalNumber(item.soldQty);
    let sharedQty = sanitizeOptionalNumber(item.sharedQty);
    let wastedQty = sanitizeOptionalNumber(item.wastedQty);
    const inferredFields: string[] = [];

    const isGlobalException = hasGlobalSoldOut && matched !== null;

    // Jika 1 produk disebut "habis semua" ATAU merupakan pengecualian dari "semua terjual habis kecuali X sisa 3"
    // tanpa menyebut angka dibuat, gunakan produksi hari ini (jika ada) atau defaultBatchQty.
    if (
      producedQty === null &&
      matched &&
      (item.soldOutAll ||
        (isGlobalException &&
          (item.remainderTarget === "sold" ||
            wastedQty !== null ||
            sharedQty !== null)))
    ) {
      const existingOnDate = existingRecords.find(
        (r) => r.date === date && r.productId === matched.id
      );
      producedQty = existingOnDate?.producedQty ?? matched.defaultBatchQty;
      addInferred(inferredFields, "producedQty");
    }

    // Kalkulasi deterministik untuk frasa "habis semua" & "sisanya ..."
    if (
      producedQty !== null &&
      Number.isInteger(producedQty) &&
      producedQty >= 0
    ) {
      const shouldInferRemainingSold =
        (item.soldOutAll ||
          (isGlobalException &&
            (wastedQty !== null || sharedQty !== null) &&
            item.remainderTarget === "none")) &&
        soldQty === null;

      if (shouldInferRemainingSold) {
        const knownOut = (sharedQty ?? 0) + (wastedQty ?? 0);
        soldQty = Math.max(0, producedQty - knownOut);
        addInferred(inferredFields, "soldQty");
      }

      // Hitung "sisanya" HANYA jika komponen utama sudah diketahui (cegah wasted=40 saat soldQty=null)
      if (item.remainderTarget === "wasted" && soldQty !== null) {
        const knownOut = soldQty + (sharedQty ?? 0);
        wastedQty = Math.max(0, producedQty - knownOut);
        addInferred(inferredFields, "wastedQty");
      } else if (item.remainderTarget === "shared" && soldQty !== null) {
        const knownOut = soldQty + (wastedQty ?? 0);
        sharedQty = Math.max(0, producedQty - knownOut);
        addInferred(inferredFields, "sharedQty");
      } else if (
        item.remainderTarget === "sold" &&
        (sharedQty !== null || wastedQty !== null)
      ) {
        const knownOut = (sharedQty ?? 0) + (wastedQty ?? 0);
        soldQty = Math.max(0, producedQty - knownOut);
        addInferred(inferredFields, "soldQty");
      }
    }

    if (producedQty !== null && soldQty !== null) {
      if (sharedQty === null) {
        sharedQty = 0;
        addInferred(inferredFields, "sharedQty");
      }
      if (wastedQty === null) {
        wastedQty = 0;
        addInferred(inferredFields, "wastedQty");
      }
    }

    const soldOutBeforeClose = isGlobalException
      ? Boolean(item.soldOutBeforeClose) || soldOutTime !== null
      : Boolean(item.soldOutBeforeClose) ||
        Boolean(item.soldOutAll) ||
        soldOutTime !== null;

    drafts.push({
      tempId: `ai-draft-${Date.now()}-${idx}`,
      date,
      matchedProductId: matched?.id ?? null,
      detectedProductName: matched?.name ?? item.detectedProductName.trim(),
      producedQty,
      soldQty,
      sharedQty,
      wastedQty,
      soldOutBeforeClose,
      soldOutTime,
      notes: item.notes?.trim() || null,
      rawSegment: item.rawSegment.trim() || rawInput.trim(),
      sourceType: "natural_language",
      inferredFields,
      issues: [],
    });
  });

  // Jaring pengaman deterministik: AI sering membulatkan "terjual 10,5" menjadi 10
  // (atau menggabungkannya menjadi 15). Bila potongan kalimat milik draft memuat
  // angka desimal, pakai nilai desimal aslinya agar validator menolak & meminta koreksi.
  const singleDraft = drafts.length === 1;
  const guardedDrafts = drafts.map((draft) => {
    const segment = draft.rawSegment.trim();
    if (!segment) return draft;
    if (!singleDraft && segment === rawInput.trim()) return draft;
    const decimals = detectDecimalQuantities(segment, products);
    const fields = Object.keys(decimals) as Array<keyof typeof decimals>;
    if (fields.length === 0) return draft;
    const next = { ...draft };
    for (const field of fields) {
      next[field] = decimals[field] ?? null;
    }
    next.inferredFields = draft.inferredFields.filter(
      (f) => !fields.includes(f as (typeof fields)[number])
    );
    return next;
  });

  return revalidateDraftBatch(guardedDrafts, products, existingRecords);
}
