import { z } from "zod";
import type { Product } from "./types";

export const AiProductCandidateSchema = z.object({
  name: z.string().trim().min(1),
  aliases: z.array(z.string().trim().min(1)).default([]),
  unit: z.string().trim().min(1).default("pcs"),
  costPerUnit: z.number().nonnegative().nullable().optional(),
  sellingPrice: z.number().nonnegative().nullable().optional(),
  defaultBatchQty: z.number().int().nonnegative().default(20),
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

    const aliasSet = new Set<string>();
    aliasSet.add(key);
    for (const a of raw.aliases ?? []) {
      const trimmed = a.trim().toLowerCase();
      if (trimmed) aliasSet.add(trimmed);
    }
    const firstWord = key.split(/\s+/)[0];
    if (firstWord && firstWord.length >= 3) {
      aliasSet.add(firstWord);
    }

    const cost =
      raw.costPerUnit !== undefined &&
      raw.costPerUnit !== null &&
      Number.isFinite(raw.costPerUnit) &&
      raw.costPerUnit >= 0
        ? Math.round(raw.costPerUnit)
        : null;

    const price =
      raw.sellingPrice !== undefined &&
      raw.sellingPrice !== null &&
      Number.isFinite(raw.sellingPrice) &&
      raw.sellingPrice >= 0
        ? Math.round(raw.sellingPrice)
        : null;

    drafts.push({
      tempId: `pdr-${Date.now()}-${idx}`,
      name: cleanName,
      aliases: Array.from(aliasSet),
      unit: raw.unit?.trim() || "pcs",
      costPerUnit: cost,
      sellingPrice: price,
      defaultBatchQty:
        Number.isInteger(raw.defaultBatchQty) && raw.defaultBatchQty >= 0
          ? raw.defaultBatchQty
          : 20,
      existingProductId: matchedExisting?.id ?? null,
    });
  });

  return drafts;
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
    const unitIdx = headers.findIndex((h) => /(satuan|unit)/i.test(h));
    const costIdx = headers.findIndex((h) => /(hpp|modal|biaya|beli)/i.test(h));
    const priceIdx = headers.findIndex((h) => /(harga|jual|price)/i.test(h));
    const qtyIdx = headers.findIndex((h) => /(acuan|stok|batch|qty)/i.test(h));

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i]
        .split(sep)
        .map((c) => c.replace(/^"|"$/g, "").trim());
      const name = cols[nameIdx >= 0 ? nameIdx : 0];
      if (!name) continue;
      const parseNum = (s?: string) => {
        if (!s) return null;
        const cleaned = s.replace(/[^0-9]/g, "");
        return cleaned ? Number(cleaned) : null;
      };
      candidates.push({
        name: titleCase(name),
        aliases: [name.toLowerCase()],
        unit: (unitIdx >= 0 ? cols[unitIdx] : "") || "pcs",
        costPerUnit: costIdx >= 0 ? parseNum(cols[costIdx]) : null,
        sellingPrice: priceIdx >= 0 ? parseNum(cols[priceIdx]) : null,
        defaultBatchQty: (qtyIdx >= 0 ? parseNum(cols[qtyIdx]) : null) ?? 20,
      });
    }
  } else {
    const tokens = rawText
      .split(/[\r\n,;]+/)
      .map((t) => t.replace(/^[-*•\d.)]+\s*/, "").trim())
      .filter(Boolean);

    for (const token of tokens) {
      candidates.push({
        name: titleCase(token),
        aliases: [token.toLowerCase()],
        unit: "pcs",
        costPerUnit: null,
        sellingPrice: null,
        defaultBatchQty: 20,
      });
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
    id: existing?.id ?? `prod-${slug || "item"}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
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
