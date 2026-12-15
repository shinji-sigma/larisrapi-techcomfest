import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import { buildDraftsFromAiExtraction } from "@/domain/ai-draft-builder";

describe("buildDraftsFromAiExtraction (jembatan AI -> deterministik)", () => {
  const seed = createSeedSnapshot("2026-12-15");

  it("menghitung 'sisanya dibuang' secara deterministik di kode walau AI mengembalikan wastedQty null", () => {
    const drafts = buildDraftsFromAiExtraction(
      [
        {
          productId: "prod-donat",
          detectedProductName: "Donat Gula",
          producedQty: 48, // mis. hasil konversi AI dari "4 lusin"
          soldQty: 35,
          sharedQty: 5,
          wastedQty: null,
          remainderTarget: "wasted",
          soldOutAll: false,
          soldOutBeforeClose: false,
          soldOutTime: null,
          notes: "udah keras",
          rawSegment: "bikin donat 4 lusin, laku 35, 5 buat tetangga, sisanya dibuang",
        },
      ],
      "bikin donat 4 lusin, laku 35, 5 buat tetangga, sisanya dibuang",
      "2026-12-16",
      seed.products,
      seed.records
    );

    expect(drafts).toHaveLength(1);
    expect(drafts[0].matchedProductId).toBe("prod-donat");
    expect(drafts[0].producedQty).toBe(48);
    expect(drafts[0].wastedQty).toBe(8); // 48 - 35 - 5 = 8 deterministik
    expect(drafts[0].inferredFields).toContain("wastedQty");
    expect(drafts[0].issues.filter((i) => i.severity === "error")).toHaveLength(0);
  });

  it("menolak productId palsu dari AI dan tetap mendeteksi error neraca stok", () => {
    const drafts = buildDraftsFromAiExtraction(
      [
        {
          productId: "id-halusinasi-999",
          detectedProductName: "risol",
          producedQty: 20,
          soldQty: 25,
          sharedQty: 0,
          wastedQty: 0,
          remainderTarget: "none",
          soldOutAll: false,
          soldOutBeforeClose: false,
          soldOutTime: null,
          notes: null,
          rawSegment: "risol bikin 20 laku 25",
        },
      ],
      "risol bikin 20 laku 25",
      "2026-12-16",
      seed.products,
      seed.records
    );

    // Fallback pencocokan alias -> prod-risoles (bukan id palsu)
    expect(drafts[0].matchedProductId).toBe("prod-risoles");
    // Validator deterministik tetap menangkap error terjual > dibuat
    expect(
      drafts[0].issues.some(
        (i) => i.severity === "error" && i.code === "OUTFLOW_EXCEEDS_PRODUCED"
      )
    ).toBe(true);
  });

  it("menghitung soldOutAll secara deterministik dan menormalkan jam", () => {
    const drafts = buildDraftsFromAiExtraction(
      [
        {
          productId: "prod-risoles",
          detectedProductName: "Risoles Mayo",
          producedQty: 30,
          soldQty: null,
          sharedQty: null,
          wastedQty: null,
          remainderTarget: "none",
          soldOutAll: true,
          soldOutBeforeClose: true,
          soldOutTime: "14.00",
          notes: null,
          rawSegment: "risol bikin 30 ludes jam 2 siang",
        },
      ],
      "risol bikin 30 ludes jam 2 siang",
      "2026-12-16",
      seed.products,
      seed.records
    );

    expect(drafts[0].soldQty).toBe(30);
    expect(drafts[0].sharedQty).toBe(0);
    expect(drafts[0].wastedQty).toBe(0);
    expect(drafts[0].soldOutBeforeClose).toBe(true);
    expect(drafts[0].soldOutTime).toBe("14:00");
    expect(drafts[0].issues.filter((i) => i.severity === "error")).toHaveLength(0);
  });
});
