import { z } from "zod";
import type { Product } from "./types";

export const AiProductCandidateSchema = z.object({
  name: z.string().trim().min(1),
  aliases: z.array(z.string()).default([]),
  unit: z.string().trim().optional().default("pcs"),
  costPerUnit: z.number().nullable().optional(),
  sellingPrice: z.number().nullable().optional(),
  defaultBatchQty: z.number().nullable().optional(),
});

export type AiProductCandidate = z.infer<typeof AiProductCandidateSchema>;

export interface ProductDraftItem {
  tempId: string;
  name: string;
  aliases: string[];
  unit: string;
  costPerUnit: number | null;
  sellingPrice: number | null;
  defaultBatchQty: number;
  existingProductId: string | null;
}

// Kata kategori terlalu umum yang tidak boleh dijadikan alias tunggal pada produk multi-kata
// (mis. "Roti Keju" tidak boleh mengambil alias "roti" karena bentrok dengan "Roti Cokelat").
const GENERIC_CATEGORY_ALIASES = new Set([
  "roti",
  "kue",
  "nasi",
  "kopi",
  "teh",
  "air",
  "susu",
  "mie",
  "mi",
  "ayam",
  "goreng",
  "gorengan",
  "keripik",
  "kripik",
  "kerupuk",
  "sambal",
  "minyak",
  "sabun",
  "obat",
  "puding",
  "jus",
  "bolu",
  "cake",
  "snack",
  "bubur",
  "gula",
  "tepung",
  "beras",
  "telur",
  "kecap",
  "saus",
  "saos",
  "minuman",
  "makanan",
  "jajanan",
  "es",
]);

function titleCase(text: string): string {
  return text
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

export function normalizeProductDrafts(
  candidates: AiProductCandidate[],
  existingProducts: Product[]
): ProductDraftItem[] {
  const seenNames = new Set<string>();
  const drafts: ProductDraftItem[] = [];

  // Kumpulkan alias yang sudah dipakai masing-masing produk existing agar tidak bentrok
  const existingAliasOwners = new Map<string, Set<string>>();
  for (const p of existingProducts) {
    for (const term of [p.name, ...p.aliases]) {
      const k = term.trim().toLowerCase();
      if (!k) continue;
      const owners = existingAliasOwners.get(k) ?? new Set<string>();
      owners.add(p.id);
      existingAliasOwners.set(k, owners);
    }
  }

  // Kumpulkan kata pertama dari seluruh kandidat agar dua produk baru seperti
  // "Pastel Ayam" & "Pastel Sayur" tidak sama-sama mengambil alias tunggal "pastel"
  const batchFirstWordCount = new Map<string, number>();
  for (const c of candidates) {
    const fw = c.name.trim().toLowerCase().split(/\s+/)[0];
    if (fw) batchFirstWordCount.set(fw, (batchFirstWordCount.get(fw) ?? 0) + 1);
  }

  const usedBatchAliases = new Map<string, number>();

  candidates.forEach((raw, idx) => {
    const cleanName = raw.name.trim();
    if (!cleanName) return;
    const key = cleanName.toLowerCase();
    if (seenNames.has(key)) return;
    seenNames.add(key);

    const matchedExisting = existingProducts.find(
      (p) =>
        p.name.trim().toLowerCase() === key ||
        p.aliases.some((a) => a.trim().toLowerCase() === key)
    );

    const words = key.split(/\s+/);
    const isMultiWord = words.length >= 2;

    const collidesWithOtherProduct = (alias: string): boolean => {
      const owners = existingAliasOwners.get(alias);
      if (!owners) return false;
      if (matchedExisting) {
        return Array.from(owners).some((id) => id !== matchedExisting.id);
      }
      return owners.size > 0;
    };

    const aliasSet = new Set<string>();
    const addSafeAlias = (candidateAlias: string, allowGeneric = false) => {
      const trimmed = candidateAlias.trim().toLowerCase();
      if (!trimmed) return;
      const isSingleWord = !trimmed.includes(" ");
      if (
        !allowGeneric &&
        isMultiWord &&
        isSingleWord &&
        GENERIC_CATEGORY_ALIASES.has(trimmed)
      ) {
        return;
      }
      if (trimmed !== key && collidesWithOtherProduct(trimmed)) {
        return;
      }
      const prevBatchOwner = usedBatchAliases.get(trimmed);
      if (prevBatchOwner !== undefined && prevBatchOwner !== idx) {
        return;
      }
      aliasSet.add(trimmed);
      usedBatchAliases.set(trimmed, idx);
    };

    addSafeAlias(key, true);
    if (matchedExisting) {
      addSafeAlias(matchedExisting.name, true);
      for (const a of matchedExisting.aliases) {
        addSafeAlias(a, true);
      }
    }
    for (const a of raw.aliases ?? []) {
      addSafeAlias(a);
    }

    const firstWord = words[0];
    if (
      firstWord &&
      firstWord.length >= 3 &&
      (batchFirstWordCount.get(firstWord) ?? 0) === 1
    ) {
      addSafeAlias(firstWord);
    }

    const parsedCost =
      raw.costPerUnit !== undefined &&
      raw.costPerUnit !== null &&
      Number.isFinite(raw.costPerUnit) &&
      raw.costPerUnit >= 0
        ? Math.round(raw.costPerUnit)
        : null;

    const parsedPrice =
      raw.sellingPrice !== undefined &&
      raw.sellingPrice !== null &&
      Number.isFinite(raw.sellingPrice) &&
      raw.sellingPrice >= 0
        ? Math.round(raw.sellingPrice)
        : null;

    // Saat memperbarui produk yang sudah ada, pertahankan HPP/harga lama jika masukan baru kosong
    const cost = parsedCost ?? matchedExisting?.costPerUnit ?? null;
    const price = parsedPrice ?? matchedExisting?.sellingPrice ?? null;

    const batchQty =
      raw.defaultBatchQty !== undefined &&
      raw.defaultBatchQty !== null &&
      Number.isFinite(raw.defaultBatchQty) &&
      raw.defaultBatchQty >= 0
        ? Math.round(raw.defaultBatchQty)
        : (matchedExisting?.defaultBatchQty ?? 20);

    drafts.push({
      tempId: `pdr-${Date.now()}-${idx}`,
      name: matchedExisting ? matchedExisting.name : cleanName,
      aliases: Array.from(aliasSet),
      unit: raw.unit?.trim() || matchedExisting?.unit || "pcs",
      costPerUnit: cost,
      sellingPrice: price,
      defaultBatchQty: batchQty,
      existingProductId: matchedExisting?.id ?? null,
    });
  });

  return drafts;
}

/**
 * Mengurai angka harga Indonesia seperti "Rp 2.500", "Rp 2.500,00", "5rb", "12.5k", "12,5rb".
 */
export function parseIndonesianAmount(raw?: string): number | null {
  if (!raw) return null;
  let s = raw.trim().toLowerCase().replace(/^rp\.?\s*/, "");
  if (!s) return null;

  // Shorthand ribu ("5rb", "12.5k", "12,5rb", "7 ribu")
  const shortMatch = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:rb|ribu|k)\b/);
  if (shortMatch?.[1]) {
    const val = Number(shortMatch[1].replace(",", "."));
    return Number.isFinite(val) && val >= 0 ? Math.round(val * 1000) : null;
  }

  // Hapus desimal sen seperti ",00" di akhir "2.500,00"
  s = s.replace(/,\d{1,2}$/, "");
  // Hapus pemisah ribuan titik/koma/spasi
  const cleaned = s.replace(/[^0-9]/g, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function parseSimpleTokenLine(token: string): AiProductCandidate | null {
  let working = token.replace(/^[-*•\d.)]+\s*/, "").trim();
  if (!working) return null;

  let costPerUnit: number | null = null;
  let sellingPrice: number | null = null;

  const costRegex =
    /\b(?:hpp|modal|beli|biaya)\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)*(?:\s*(?:rb|ribu|k))?)/i;
  const costMatch = working.match(costRegex);
  if (costMatch) {
    costPerUnit = parseIndonesianAmount(costMatch[1]);
    working = working.replace(costMatch[0], " ").trim();
  }

  const explicitPriceRegex =
    /\b(?:harga\s*jual|jual|harga)\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)*(?:\s*(?:rb|ribu|k))?)/i;
  const explicitPriceMatch = working.match(explicitPriceRegex);
  if (explicitPriceMatch) {
    sellingPrice = parseIndonesianAmount(explicitPriceMatch[1]);
    working = working.replace(explicitPriceMatch[0], " ").trim();
  } else {
    // Harga langsung di belakang nama: "pastel ayam 5rb" atau "kopi susu 12.5k" atau "lemper Rp 4.500"
    const trailingPriceRegex =
      /(?:\s+|-\s*)(?:rp\.?\s*)?(\d+(?:[.,]\d+)?\s*(?:rb|ribu|k)|\d{1,3}(?:\.\d{3})+|\d{3,7})\s*$/i;
    const trailingMatch = working.match(trailingPriceRegex);
    if (trailingMatch) {
      sellingPrice = parseIndonesianAmount(trailingMatch[1]);
      working = working.slice(0, trailingMatch.index).trim();
    }
  }

  working = working.replace(/[-–:|,]+$/, "").replace(/\s+/g, " ").trim();
  if (!working) return null;

  return {
    name: titleCase(working),
    aliases: [working.toLowerCase()],
    unit: "pcs",
    costPerUnit,
    sellingPrice,
    defaultBatchQty: 20,
  };
}

/**
 * Fallback lokal deterministik saat input 1 kata / daftar koma / CSV sederhana tanpa AI.
 */
export function parseSimpleProductsFallback(
  rawText: string,
  existingProducts: Product[]
): ProductDraftItem[] {
  const lines = rawText
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  // Deteksi apakah berbentuk CSV bertabel (baris pertama punya header "nama" atau "produk")
  const firstLower = lines[0].toLowerCase();
  const isCsvTable =
    lines.length >= 2 &&
    (firstLower.includes("nama") ||
      firstLower.includes("produk") ||
      firstLower.includes("barang") ||
      firstLower.includes("item")) &&
    (firstLower.includes(",") || firstLower.includes(";"));

  const candidates: AiProductCandidate[] = [];

  if (isCsvTable) {
    const sep = firstLower.includes(";") ? ";" : ",";
    const headers = lines[0]
      .split(sep)
      .map((h) => h.replace(/^"|"$/g, "").trim().toLowerCase());
    const nameIdx = headers.findIndex((h) =>
      /(nama|produk|barang|item)/i.test(h)
    );
    const unitIdx = headers.findIndex((h) => /(satuan|unit|^sat\.?$)/i.test(h));
    const costIdx = headers.findIndex((h) =>
      /(hpp|modal|biaya|beli|cost)/i.test(h)
    );
    // Hindari "Harga Beli" ikut cocok sebagai kolom harga jual
    let priceIdx = headers.findIndex(
      (h, idx) => idx !== costIdx && /(jual|selling|sale)/i.test(h)
    );
    if (priceIdx < 0) {
      priceIdx = headers.findIndex(
        (h, idx) => idx !== costIdx && /(harga|price)/i.test(h)
      );
    }
    const qtyIdx = headers.findIndex((h) =>
      /(acuan|stok|batch|qty|target|jumlah)/i.test(h)
    );

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i]
        .split(sep)
        .map((c) => c.replace(/^"|"$/g, "").trim());
      const name = cols[nameIdx >= 0 ? nameIdx : 0];
      if (!name) continue;
      candidates.push({
        name: titleCase(name),
        aliases: [name.toLowerCase()],
        unit: (unitIdx >= 0 ? cols[unitIdx] : "") || "pcs",
        costPerUnit: costIdx >= 0 ? parseIndonesianAmount(cols[costIdx]) : null,
        sellingPrice:
          priceIdx >= 0 ? parseIndonesianAmount(cols[priceIdx]) : null,
        defaultBatchQty:
          (qtyIdx >= 0 ? parseIndonesianAmount(cols[qtyIdx]) : null) ?? 20,
      });
    }
  } else {
    const tokens = rawText
      .split(/[\r\n,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    for (const token of tokens) {
      const parsed = parseSimpleTokenLine(token);
      if (parsed) candidates.push(parsed);
    }
  }

  return normalizeProductDrafts(candidates, existingProducts);
}

export function convertProductDraftToProduct(
  draft: ProductDraftItem,
  existingProducts: Product[]
): Product {
  const existing = draft.existingProductId
    ? existingProducts.find((p) => p.id === draft.existingProductId)
    : undefined;
  const now = new Date().toISOString();
  const slug = draft.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  return {
    id:
      existing?.id ??
      `prod-${slug || "item"}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name: draft.name.trim(),
    aliases:
      draft.aliases.length > 0
        ? draft.aliases
        : [draft.name.trim().toLowerCase()],
    unit: draft.unit.trim() || "pcs",
    costPerUnit: draft.costPerUnit,
    sellingPrice: draft.sellingPrice,
    defaultBatchQty: draft.defaultBatchQty,
    isActive: existing?.isActive ?? true,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}
