import type { DailyRecord, DraftRecordItem, Product } from "./types";
import { revalidateDraftBatch } from "./validation";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Pola angka kuantitas: bilangan bulat, ribuan ("1.000"), atau desimal ("10,5"/"10.5").
 * Desimal SENGAJA dipertahankan (tidak dibulatkan) agar validator menolaknya —
 * jumlah roti/jajanan selalu dihitung per biji.
 */
const QTY_PATTERN = "(\\d+(?:[.,]\\d+)?)";

function parseQtyToken(token: string): number {
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(token)) {
    return Number(token.replace(/[.,]/g, ""));
  }
  return Number(token.replace(",", "."));
}

interface ProductMatchResult {
  product: Product | null;
  matchedTerm: string;
  detectedName: string;
}

/** Kata rasa/isi yang menandai varian lain bila menempel setelah nama produk. */
const VARIANT_FLAVOR_WORDS = new Set([
  "keju", "coklat", "cokelat", "pandan", "srikaya", "kacang", "stroberi",
  "strawberry", "blueberry", "moka", "mocca", "vanila", "vanilla", "durian",
  "pisang", "ayam", "sapi", "daging", "sosis", "tuna", "abon", "susu", "gula",
  "meses", "matcha", "ubi", "talas", "nanas", "kelapa", "jagung", "telur",
  "mayo", "pedas", "tiramisu", "karamel", "red", "green",
]);

/** Kata benda makanan yang menandai produk lain bila mendahului alias pendek. */
const VARIANT_FOOD_NOUNS = new Set([
  "puding", "kue", "roti", "donat", "bolu", "risol", "risoles", "lemper",
  "pastel", "martabak", "bakpao", "onde", "klepon", "brownies", "cake", "pie",
  "croissant", "es", "kopi", "teh", "susu", "bubur", "serabi", "cireng",
]);

/**
 * Deteksi varian: alias pendek "donat" di dalam "donat keju", atau "coklat"
 * di dalam "puding coklat", bukan produk yang sama. Kembalikan nama varian
 * bila frasa gabungannya bukan nama/alias produk tersebut.
 */
function detectVariantName(
  normalized: string,
  term: string,
  product: Product
): string | null {
  const known = new Set(
    [product.name, ...product.aliases].map((t) => normalizeText(t))
  );
  const after = normalized.match(
    new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(term)}\\s+([a-z]+)`, "i")
  );
  if (after?.[1] && VARIANT_FLAVOR_WORDS.has(after[1])) {
    const phrase = `${term} ${after[1]}`;
    if (!known.has(phrase) && !normalizeText(product.name).startsWith(phrase)) {
      return phrase;
    }
  }
  const before = normalized.match(
    new RegExp(`([a-z]+)\\s+${escapeRegExp(term)}(?:$|[^a-z0-9])`, "i")
  );
  if (before?.[1] && VARIANT_FOOD_NOUNS.has(before[1])) {
    const phrase = `${before[1]} ${term}`;
    if (!known.has(phrase) && !normalizeText(product.name).endsWith(phrase)) {
      return phrase;
    }
  }
  return null;
}

function matchProductInSegment(
  segment: string,
  products: Product[]
): ProductMatchResult {
  const normalized = normalizeText(segment);

  // Bangun kandidat (nama & alias), urutkan dari yang terpanjang agar "roti cokelat" menang atas "roti"
  const candidates: Array<{ product: Product; term: string }> = [];
  for (const product of products) {
    const terms = [product.name, ...product.aliases]
      .map((t) => normalizeText(t))
      .filter(Boolean);
    const uniqueTerms = Array.from(new Set(terms));
    for (const term of uniqueTerms) {
      candidates.push({ product, term });
    }
  }
  candidates.sort((a, b) => b.term.length - a.term.length);

  for (const candidate of candidates) {
    const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(candidate.term)}($|[^a-z0-9])`, "i");
    if (pattern.test(normalized)) {
      const variant = detectVariantName(
        normalized,
        candidate.term,
        candidate.product
      );
      if (variant) {
        return { product: null, matchedTerm: "", detectedName: variant };
      }
      return {
        product: candidate.product,
        matchedTerm: candidate.term,
        detectedName: candidate.product.name,
      };
    }
  }

  // Fallback: coba tebak nama produk dari frasa awal (mis. "buat 20 pastel, ...")
  const guessAfterProduced = normalized.match(
    /(?:buat|bikin|produksi|goreng|panggang|masak|siapkan)\s+\d+\s+([a-z][a-z\s]{1,25}?)(?=,|\.|;|\b(?:terjual|laku|jual|dibagikan|bagi|kasih|dibuang|terbuang|sisa|habis|ludes)\b|$)/i
  );
  if (guessAfterProduced?.[1]) {
    return {
      product: null,
      matchedTerm: "",
      detectedName: guessAfterProduced[1].trim(),
    };
  }

  const guessBeforeNumber = normalized.match(
    /^(?:buat|bikin|produksi|goreng|panggang)?\s*([a-z][a-z\s]{1,25}?)\s+\d+/i
  );
  if (guessBeforeNumber?.[1]) {
    const cleaned = guessBeforeNumber[1]
      .replace(/^(buat|bikin|produksi|goreng|panggang)\s+/i, "")
      .trim();
    if (cleaned && !/^(terjual|laku|dibagikan|dibuang|terbuang)$/.test(cleaned)) {
      return {
        product: null,
        matchedTerm: "",
        detectedName: cleaned,
      };
    }
  }

  return { product: null, matchedTerm: "", detectedName: "" };
}

function extractTime(segment: string): {
  time: string | null;
  cleanedSegment: string;
} {
  // Tangkap pola "setengah 3 sore" -> 14:30, "setengah 10 pagi" -> 09:30
  const halfRegex =
    /\b(?:(?:jam|pukul|pk\.?)\s*)?setengah\s+(\d{1,2})(?:\s*(wib|wita|wit|pagi|siang|sore|malam))?\b/i;
  const halfMatch = segment.match(halfRegex);
  if (halfMatch) {
    let hour = Number(halfMatch[1]);
    const period = (halfMatch[2] ?? "").toLowerCase();
    if (
      (period === "siang" || period === "sore" || period === "malam") &&
      hour >= 1 &&
      hour <= 11
    ) {
      hour += 12;
    } else if (period === "malam" && hour === 12) {
      hour = 0;
    }
    hour = (hour - 1 + 24) % 24;
    const formatted = `${String(hour).padStart(2, "0")}:30`;
    return {
      time: formatted,
      cleanedSegment: segment.replace(halfMatch[0], " "),
    };
  }

  // Tangkap pola "jam 14.30", "pukul 15:00", "jam 14", "pk 13.15"
  const timeRegex =
    /\b(?:jam|pukul|pk\.?)\s*(\d{1,2})(?:[:.](\d{2}))?(?:\s*(?:wib|wita|wit|pagi|siang|sore|malam))?\b/i;
  const match = segment.match(timeRegex);
  if (!match) {
    return { time: null, cleanedSegment: segment };
  }

  let hour = Number(match[1]);
  const minute = match[2] ? Number(match[2]) : 0;
  const lowerFull = match[0].toLowerCase();

  if (
    (lowerFull.includes("siang") || lowerFull.includes("sore") || lowerFull.includes("malam")) &&
    hour >= 1 &&
    hour <= 11
  ) {
    hour += 12;
  } else if (lowerFull.includes("malam") && hour === 12) {
    hour = 0;
  }

  if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
    const formatted = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    return {
      time: formatted,
      cleanedSegment: segment.replace(match[0], " "),
    };
  }

  return { time: null, cleanedSegment: segment };
}

function normalizeUnitsInText(text: string): string {
  return text
    .replace(/\bsetengah\s+lusin\b/gi, "6 pcs")
    .replace(
      /\b(\d+(?:[.,]\d+)?)\s+lusin\b/gi,
      (_, n: string) => `${Math.round(parseQtyToken(n) * 12 * 100) / 100} pcs`
    )
    .replace(
      /\b(\d+(?:[.,]\d+)?)\s+kodi\b/gi,
      (_, n: string) => `${Math.round(parseQtyToken(n) * 20 * 100) / 100} pcs`
    );
}

const SOLD_KEYWORDS = [
  "terjual",
  "kejual",
  "laku",
  "jual",
  "dibeli",
  "beli",
];

const SHARED_KEYWORDS = [
  "dibagikan",
  "bagikan",
  "bagi",
  "kasih",
  "dikasih",
  "bonus",
  "tester",
  "dimakan",
  "konsumsi",
  "sedekah",
  "buat tetangga",
  "untuk tetangga",
];

const WASTED_KEYWORDS = [
  "dibuang",
  "terbuang",
  "buang",
  "basi",
  "rusak",
  "gosong",
  "jatuh",
  "cacat",
  "gagal",
  "hancur",
  "waste",
  "tidak laku",
];

function extractMetric(
  text: string,
  keywords: string[]
): number | null {
  const kwGroup = keywords.map(escapeRegExp).join("|");
  // Pola 1: kata kunci diikuti angka (opsional ada kata pendek di tengah seperti "donat", "sebanyak", "total")
  const forwardRegex = new RegExp(
    `\\b(?:${kwGroup})\\b(?:\\s+(?:sebanyak|total|sekitar|kira-kira))?\\s*[:=]?\\s*${QTY_PATTERN}\\b`,
    "i"
  );
  const forwardMatch = text.match(forwardRegex);
  if (forwardMatch?.[1]) {
    return parseQtyToken(forwardMatch[1]);
  }

  // Pola 2: angka diikuti kata kunci ("31 terjual", "4 dibagikan")
  const backwardRegex = new RegExp(
    `\\b${QTY_PATTERN}\\s*(?:pcs|buah|biji|potong)?\\s*(?:${kwGroup})\\b`,
    "i"
  );
  const backwardMatch = text.match(backwardRegex);
  if (backwardMatch?.[1]) {
    return parseQtyToken(backwardMatch[1]);
  }

  return null;
}

function extractProducedQty(
  text: string,
  matchedProductTerm: string
): number | null {
  // 1. Cek pola eksplisit dengan kata kunci produksi
  const producedKeywords = [
    "dibuat",
    "buat",
    "bikin",
    "produksi",
    "membuat",
    "goreng",
    "panggang",
    "masak",
    "stok awal",
    "stok",
    "siapkan",
  ];
  // "5 buat tetangga" berarti dibagikan, bukan diproduksi — abaikan frasa itu
  // saat mencari angka produksi.
  const producedText = text.replace(
    /\b\d+(?:[.,]\d+)?\s*(?:pcs|buah|biji|potong)?\s*(?:buat|untuk)\s+(?:tetangga|keluarga|anak|saudara|teman|karyawan|pegawai|tester|sedekah)\b/gi,
    " "
  );
  const direct = extractMetric(producedText, producedKeywords);
  if (direct !== null) return direct;
  text = producedText;

  // 2. Cek pola "buat [nama produk] 40" atau "[nama produk] 40" di awal klausa
  if (matchedProductTerm) {
    const afterName = new RegExp(
      `\\b${escapeRegExp(matchedProductTerm)}\\b\\s*(?:sebanyak|total)?\\s*[:=]?\\s*${QTY_PATTERN}\\b`,
      "i"
    );
    const mAfter = text.match(afterName);
    if (mAfter?.[1]) return parseQtyToken(mAfter[1]);

    const beforeName = new RegExp(
      `\\b${QTY_PATTERN}\\s*(?:pcs|buah|biji|potong)?\\s*${escapeRegExp(matchedProductTerm)}\\b`,
      "i"
    );
    const mBefore = text.match(beforeName);
    if (mBefore?.[1]) return parseQtyToken(mBefore[1]);
  }

  return null;
}

export function splitNaturalLanguageInput(rawInput: string): string[] {
  return rawInput
    .split(/[\n;]+/)
    .map((line) => line.replace(/^[-*•\d.)]+\s*/, "").trim())
    // Pisah per kalimat: titik/tanda seru/tanya yang diikuti spasi. Angka
    // seperti "1.000", "10,5" atau "Rp 2.500" tidak terpotong (tanpa spasi).
    .flatMap((line) => line.split(/[.!?]+\s+(?=\S)/))
    .map((part) => part.replace(/[.!?]+$/, "").trim())
    .filter((line) => line.length > 0);
}

/** Pola kalimat global "semua terjual habis" (tanpa menyebut produk). */
const ALL_PRODUCTS_SOLD_OUT_PATTERN =
  /\b(?:semua(?:\s+(?:barang|produk|dagangan|roti|jajanan))?\s+(?:terjual\s+habis|habis\s+terjual|laku\s+habis|habis\s+semua|ludes|habis)|(?:terjual\s+habis|habis\s+terjual|habis|ludes|laku)\s+semua)\b/i;

/**
 * Pecah input menjadi potongan per produk. Kalimat lanjutan yang tidak
 * menyebut produk (mis. "Buat 40 donat. Terjual 31.") digabung ke kalimat
 * sebelumnya agar angkanya tidak hilang.
 */
function segmentInputByProduct(rawInput: string, products: Product[]): string[] {
  const segments: string[] = [];
  for (const sentence of splitNaturalLanguageInput(rawInput)) {
    const { cleanedSegment } = extractTime(sentence);
    const working = normalizeUnitsInText(normalizeText(cleanedSegment));
    const match = matchProductInSegment(working, products);
    const mentionsProduct = match.product !== null || match.detectedName !== "";
    const isGlobal = ALL_PRODUCTS_SOLD_OUT_PATTERN.test(working);
    if (!mentionsProduct && !isGlobal && segments.length > 0) {
      segments[segments.length - 1] += `, ${sentence}`;
    } else {
      segments.push(sentence);
    }
  }
  return segments;
}

export function parseNaturalLanguageToDrafts(
  rawInput: string,
  date: string,
  products: Product[],
  existingRecords: DailyRecord[]
): DraftRecordItem[] {
  const segments = segmentInputByProduct(rawInput, products);
  if (segments.length === 0) return [];

  const drafts: DraftRecordItem[] = [];
  const activeProducts = products.filter((p) => p.isActive);

  segments.forEach((segment, index) => {
    const { time: soldOutTime, cleanedSegment } = extractTime(segment);
    const working = normalizeUnitsInText(normalizeText(cleanedSegment));
    const productMatch = matchProductInSegment(working, products);

    // Tangani kalimat global seperti "semua terjual habis", "semua barang ludes", "habis semua hari ini"
    const isAllProductsSoldOut =
      !productMatch.product && ALL_PRODUCTS_SOLD_OUT_PATTERN.test(working);

    if (isAllProductsSoldOut && activeProducts.length > 0) {
      activeProducts.forEach((prod, pIdx) => {
        const existingOnDate = existingRecords.find(
          (r) => r.date === date && r.productId === prod.id
        );
        const produced = existingOnDate?.producedQty ?? prod.defaultBatchQty;
        drafts.push({
          tempId: `draft-${Date.now()}-${index}-${pIdx}`,
          date,
          matchedProductId: prod.id,
          detectedProductName: prod.name,
          producedQty: produced,
          soldQty: produced,
          sharedQty: 0,
          wastedQty: 0,
          soldOutBeforeClose: true,
          soldOutTime,
          notes: null,
          rawSegment: segment,
          sourceType: "natural_language",
          inferredFields: ["producedQty", "soldQty", "sharedQty", "wastedQty"],
          issues: [],
        });
      });
      return;
    }

    let producedQty = extractProducedQty(working, productMatch.matchedTerm);
    let soldQty = extractMetric(working, SOLD_KEYWORDS);
    let sharedQty = extractMetric(working, SHARED_KEYWORDS);
    let wastedQty = extractMetric(working, WASTED_KEYWORDS);

    const soldOutBeforeClose =
      /\b(habis sebelum tutup|sold\s*out|ludes|habis duluan|habis lebih awal|habis jam|habis pukul|habis semua|laku semua|terjual habis|habis terjual)\b/i.test(
        segment
      ) || soldOutTime !== null;

    const inferredFields: string[] = [];

    // Resolusi frasa deterministik "sisanya ..."
    const remainderWasted =
      /\b(?:sisanya|sisa)(?:\s+[a-z]+){0,3}?\s+(?:dibuang|terbuang|buang|basi|rusak)\b/i.test(
        working
      );
    const remainderShared =
      /\b(?:sisanya|sisa)(?:\s+[a-z]+){0,3}?\s+(?:dibagikan|bagikan|bagi|dikasih|kasih|dimakan|sedekah)\b/i.test(
        working
      );
    const remainderSold =
      /\b(?:sisanya|sisa)(?:\s+[a-z]+){0,3}?\s+(?:terjual|laku|habis)\b/i.test(working);
    const allSold =
      /\b(?:habis semua|laku semua|ludes|terjual semua|terjual habis|habis terjual)\b/i.test(
        working
      ) ||
      // "Risol 30 habis (jam 2)" — habis tanpa kata sisa/negasi berarti terjual habis
      (/\bhabis\b/i.test(working) &&
        !/\b(?:sisa|sisanya|tidak|tak|belum|gak|nggak|enggak|ga)\b/i.test(working));

    // Jika 1 produk disebut "terjual habis" tanpa angka buat, pakai acuan produk
    if (producedQty === null && allSold && productMatch.product) {
      const existingOnDate = existingRecords.find(
        (r) => r.date === date && r.productId === productMatch.product!.id
      );
      producedQty =
        existingOnDate?.producedQty ?? productMatch.product.defaultBatchQty;
      inferredFields.push("producedQty");
    }

    if (producedQty !== null) {
      if (allSold && soldQty === null) {
        const knownOut = (sharedQty ?? 0) + (wastedQty ?? 0);
        soldQty = Math.max(0, producedQty - knownOut);
        inferredFields.push("soldQty");
      }

      if (remainderWasted && wastedQty === null && soldQty !== null) {
        const knownOut = soldQty + (sharedQty ?? 0);
        wastedQty = Math.max(0, producedQty - knownOut);
        inferredFields.push("wastedQty");
      } else if (remainderShared && sharedQty === null && soldQty !== null) {
        const knownOut = soldQty + (wastedQty ?? 0);
        sharedQty = Math.max(0, producedQty - knownOut);
        inferredFields.push("sharedQty");
      } else if (
        remainderSold &&
        soldQty === null &&
        (sharedQty !== null || wastedQty !== null)
      ) {
        const knownOut = (sharedQty ?? 0) + (wastedQty ?? 0);
        soldQty = Math.max(0, producedQty - knownOut);
        inferredFields.push("soldQty");
      }
    }

    if (producedQty !== null && soldQty !== null) {
      if (sharedQty === null) {
        sharedQty = 0;
        inferredFields.push("sharedQty");
      }
      if (wastedQty === null) {
        wastedQty = 0;
        inferredFields.push("wastedQty");
      }
    }

    // Kalimat tanpa produk dan tanpa angka apa pun (mis. "Hari ini ramai
    // banget") bukan catatan stok — jangan jadikan draft kosong.
    if (
      !productMatch.product &&
      !productMatch.detectedName &&
      producedQty === null &&
      soldQty === null &&
      sharedQty === null &&
      wastedQty === null &&
      soldOutTime === null
    ) {
      return;
    }

    let notes: string | null = null;
    const noteParen = segment.match(/\(([^)]+)\)/);
    const noteLabel = segment.match(/(?:catatan|ket|note)\s*[:=-]\s*(.+)$/i);
    if (noteLabel?.[1]) {
      notes = noteLabel[1].trim();
    } else if (noteParen?.[1]) {
      notes = noteParen[1].trim();
    }

    drafts.push({
      tempId: `draft-${Date.now()}-${index}`,
      date,
      matchedProductId: productMatch.product?.id ?? null,
      detectedProductName: productMatch.detectedName,
      producedQty,
      soldQty,
      sharedQty,
      wastedQty,
      soldOutBeforeClose,
      soldOutTime,
      notes,
      rawSegment: segment,
      sourceType: "natural_language",
      inferredFields,
      issues: [],
    });
  });

  return revalidateDraftBatch(drafts, products, existingRecords);
}

type QtyField = "producedQty" | "soldQty" | "sharedQty" | "wastedQty";

/**
 * Jaring pengaman deterministik untuk hasil ekstraksi AI: cari angka desimal
 * ("terjual 10,5") pada potongan kalimat. AI cenderung membulatkan/menggabungkan
 * angka seperti itu, padahal jumlah wajib bilangan bulat. Mengembalikan field
 * yang berisi angka desimal beserta nilainya agar validator menolaknya.
 */
export function detectDecimalQuantities(
  segment: string,
  products: Product[]
): Partial<Record<QtyField, number>> {
  if (!/\d[.,]\d/.test(segment)) return {};
  const { cleanedSegment } = extractTime(segment);
  const working = normalizeUnitsInText(normalizeText(cleanedSegment));
  const productMatch = matchProductInSegment(working, products);
  const found: Partial<Record<QtyField, number>> = {};
  const candidates: Array<[QtyField, number | null]> = [
    ["producedQty", extractProducedQty(working, productMatch.matchedTerm)],
    ["soldQty", extractMetric(working, SOLD_KEYWORDS)],
    ["sharedQty", extractMetric(working, SHARED_KEYWORDS)],
    ["wastedQty", extractMetric(working, WASTED_KEYWORDS)],
  ];
  for (const [field, value] of candidates) {
    if (value !== null && Number.isFinite(value) && !Number.isInteger(value)) {
      found[field] = value;
    }
  }
  return found;
}

export function createManualDraftItem(
  date: string,
  product: Product | null,
  existingRecord?: DailyRecord
): DraftRecordItem {
  return {
    tempId: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    date,
    matchedProductId: product?.id ?? null,
    detectedProductName: product?.name ?? "",
    producedQty: existingRecord?.producedQty ?? product?.defaultBatchQty ?? null,
    soldQty: existingRecord?.soldQty ?? 0,
    sharedQty: existingRecord?.sharedQty ?? 0,
    wastedQty: existingRecord?.wastedQty ?? 0,
    soldOutBeforeClose: existingRecord?.soldOutBeforeClose ?? false,
    soldOutTime: existingRecord?.soldOutTime ?? null,
    notes: existingRecord?.notes ?? null,
    rawSegment: "",
    sourceType: "manual",
    inferredFields: [],
    issues: [],
  };
}
