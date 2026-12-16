import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import {
  convertDraftToRecord,
  hasBlockingErrors,
  revalidateDraftBatch,
} from "@/domain/validation";
import type { DraftRecordItem } from "@/domain/types";

describe("validation deterministik", () => {
  const seed = createSeedSnapshot("2026-12-15");

  const makeDraft = (overrides: Partial<DraftRecordItem>): DraftRecordItem => ({
    tempId: "d1",
    date: "2026-12-16",
    matchedProductId: "prod-donat",
    detectedProductName: "Donat Gula",
    producedQty: 40,
    soldQty: 31,
    sharedQty: 4,
    wastedQty: 5,
    soldOutBeforeClose: false,
    soldOutTime: null,
    notes: null,
    rawSegment: "",
    sourceType: "manual",
    inferredFields: [],
    issues: [],
    ...overrides,
  });

  it("meloloskan draft dengan neraca stok tepat", () => {
    const validated = revalidateDraftBatch(
      [makeDraft({})],
      seed.products,
      seed.records
    );
    expect(hasBlockingErrors(validated)).toBe(false);
    const rec = convertDraftToRecord(validated[0], seed.products);
    expect(rec.remainingQty).toBe(0);
    expect(rec.costPerUnitSnapshot).toBe(2500);
  });

  it("memblokir baris yang semua angkanya 0 (QA-005)", () => {
    const validated = revalidateDraftBatch(
      [makeDraft({ producedQty: 0, soldQty: 0, sharedQty: 0, wastedQty: 0 })],
      seed.products,
      seed.records
    );
    expect(hasBlockingErrors(validated)).toBe(true);
    expect(validated[0].issues.some((i) => i.code === "ALL_ZERO")).toBe(true);
  });

  it("memblokir total keluar melebihi jumlah dibuat", () => {
    const validated = revalidateDraftBatch(
      [makeDraft({ producedQty: 30, soldQty: 25, sharedQty: 4, wastedQty: 3 })],
      seed.products,
      seed.records
    );
    expect(hasBlockingErrors(validated)).toBe(true);
    const issue = validated[0].issues.find(
      (i) => i.code === "OUTFLOW_EXCEEDS_PRODUCED"
    );
    expect(issue).toBeDefined();
    expect(issue?.message).toBe(
      "Total keluar 32 (25 terjual + 4 dibagikan + 3 terbuang) melebihi jumlah dibuat 30. Kurangi angka keluar atau perbaiki jumlah dibuat."
    );
  });

  it("memblokir angka negatif atau desimal", () => {
    const validated = revalidateDraftBatch(
      [makeDraft({ soldQty: -2, wastedQty: 1.5 })],
      seed.products,
      seed.records
    );
    expect(hasBlockingErrors(validated)).toBe(true);
    expect(
      validated[0].issues.filter((i) => i.code === "INVALID_NUMBER")
    ).toHaveLength(2);
  });

  it("memblokir penanda habis sebelum tutup jika masih ada sisa", () => {
    const validated = revalidateDraftBatch(
      [
        makeDraft({
          producedQty: 30,
          soldQty: 25,
          sharedQty: 0,
          wastedQty: 0,
          soldOutBeforeClose: true,
        }),
      ],
      seed.products,
      seed.records
    );
    expect(hasBlockingErrors(validated)).toBe(true);
    expect(
      validated[0].issues.some((i) => i.code === "SOLD_OUT_WITH_REMAINING")
    ).toBe(true);
  });

  it("memberikan warning (tidak memblokir) jika masih ada sisa belum terklasifikasi", () => {
    const validated = revalidateDraftBatch(
      [makeDraft({ producedQty: 40, soldQty: 30, sharedQty: 2, wastedQty: 3 })],
      seed.products,
      seed.records
    );
    expect(hasBlockingErrors(validated)).toBe(false);
    expect(
      validated[0].issues.some(
        (i) => i.severity === "warning" && i.code === "UNCLASSIFIED_REMAINING"
      )
    ).toBe(true);
  });

  it("memblokir duplikat produk dalam batch draft tanggal yang sama", () => {
    const validated = revalidateDraftBatch(
      [makeDraft({ tempId: "a" }), makeDraft({ tempId: "b" })],
      seed.products,
      seed.records
    );
    expect(hasBlockingErrors(validated)).toBe(true);
    expect(
      validated[0].issues.some((i) => i.code === "DUPLICATE_IN_BATCH")
    ).toBe(true);
  });
});
