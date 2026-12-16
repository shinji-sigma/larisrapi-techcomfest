import { z } from "zod";
import type { DailyRecord, DraftRecordItem, Product } from "./types";
import { revalidateDraftBatch } from "./validation";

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

function sanitizeOptionalNumber(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

function sanitizeTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = value.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function matchProductByNameOrId(
  item: AiExtractedItem,
  products: Product[]
): Product | null {
  if (item.productId) {
    const exactId = products.find((p) => p.id === item.productId);
    if (exactId) return exactId;
  }

  const needle = item.detectedProductName.trim().toLowerCase();
  if (!needle) return null;

  for (const p of products) {
    const terms = [p.name, ...p.aliases].map((t) => t.trim().toLowerCase());
    if (terms.includes(needle)) return p;
  }

  for (const p of products) {
    const terms = [p.name, ...p.aliases].map((t) => t.trim().toLowerCase());
    if (terms.some((t) => t && (needle.includes(t) || t.includes(needle)))) {
      return p;
    }
  }

  return null;
}

/**
 * Mengubah ekstraksi terstruktur dari AI menjadi DraftRecordItem,
 * mendukung ekspansi "semua terjual habis" ke seluruh produk aktif,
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

  items.forEach((item, idx) => {
    const soldOutTime = sanitizeTime(item.soldOutTime);
    const soldOutBeforeClose =
      Boolean(item.soldOutBeforeClose) ||
      Boolean(item.soldOutAll) ||
      soldOutTime !== null;

    // Ekspansi "semua terjual habis" ke seluruh produk aktif
    if (item.applyToAllActive && activeProducts.length > 0) {
      activeProducts.forEach((prod, pIdx) => {
        const existingOnDate = existingRecords.find(
          (r) => r.date === date && r.productId === prod.id
        );
        const inferredFields: string[] = [];
        let producedQty = sanitizeOptionalNumber(item.producedQty);
        if (producedQty === null) {
          producedQty = existingOnDate?.producedQty ?? prod.defaultBatchQty;
          inferredFields.push("producedQty");
        }
        const sharedQty = sanitizeOptionalNumber(item.sharedQty) ?? 0;
        const wastedQty = sanitizeOptionalNumber(item.wastedQty) ?? 0;
        if (item.sharedQty === null || item.sharedQty === undefined) {
          inferredFields.push("sharedQty");
        }
        if (item.wastedQty === null || item.wastedQty === undefined) {
          inferredFields.push("wastedQty");
        }
        let soldQty = sanitizeOptionalNumber(item.soldQty);
        if (soldQty === null) {
          soldQty = Math.max(0, producedQty - sharedQty - wastedQty);
          inferredFields.push("soldQty");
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
          soldOutBeforeClose,
          soldOutTime,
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

    // Jika 1 produk disebut "habis semua / terjual habis" tanpa menyebut angka dibuat,
    // gunakan produksi hari ini (jika ada) atau defaultBatchQty sebagai acuan awal yang ditandai inferred.
    if (producedQty === null && item.soldOutAll && matched) {
      const existingOnDate = existingRecords.find(
        (r) => r.date === date && r.productId === matched.id
      );
      producedQty = existingOnDate?.producedQty ?? matched.defaultBatchQty;
      inferredFields.push("producedQty");
    }

    // Kalkulasi deterministik untuk frasa "habis semua" & "sisanya ..."
    if (
      producedQty !== null &&
      Number.isInteger(producedQty) &&
      producedQty >= 0
    ) {
      if (item.soldOutAll && soldQty === null) {
        const knownOut = (sharedQty ?? 0) + (wastedQty ?? 0);
        soldQty = Math.max(0, producedQty - knownOut);
        inferredFields.push("soldQty");
      }

      if (item.remainderTarget === "wasted") {
        const knownOut = (soldQty ?? 0) + (sharedQty ?? 0);
        const computed = Math.max(0, producedQty - knownOut);
        if (wastedQty === null || wastedQty === computed) {
          wastedQty = computed;
          inferredFields.push("wastedQty");
        }
      } else if (item.remainderTarget === "shared") {
        const knownOut = (soldQty ?? 0) + (wastedQty ?? 0);
        const computed = Math.max(0, producedQty - knownOut);
        if (sharedQty === null || sharedQty === computed) {
          sharedQty = computed;
          inferredFields.push("sharedQty");
        }
      } else if (item.remainderTarget === "sold") {
        const knownOut = (sharedQty ?? 0) + (wastedQty ?? 0);
        const computed = Math.max(0, producedQty - knownOut);
        if (soldQty === null || soldQty === computed) {
          soldQty = computed;
          inferredFields.push("soldQty");
        }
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

  return revalidateDraftBatch(drafts, products, existingRecords);
}
