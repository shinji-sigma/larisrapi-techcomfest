import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import { buildDraftsFromAiExtraction } from "@/domain/ai-draft-builder";
import { parseNaturalLanguageToDrafts } from "@/domain/nl-parser";

describe("buildDraftsFromAiExtraction (jembatan AI -> deterministik)", () => {
  const seed = createSeedSnapshot("2026-12-15");

  it("menghitung 'sisanya dibuang' secara deterministik di kode walau AI mengembalikan wastedQty null", () => {
    const drafts = buildDraftsFromAiExtraction(
      [
        {
          productId: "prod-donat",
          detectedProductName: "Donat Gula",
          applyToAllActive: false,
          producedQty: 48,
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
    expect(drafts[0].wastedQty).toBe(8);
    expect(drafts[0].inferredFields).toContain("wastedQty");
    expect(drafts[0].issues.filter((i) => i.severity === "error")).toHaveLength(0);
  });

  it("menolak productId palsu dari AI dan tetap mendeteksi error neraca stok", () => {
    const drafts = buildDraftsFromAiExtraction(
      [
        {
          productId: "id-halusinasi-999",
          detectedProductName: "risol",
          applyToAllActive: false,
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

    expect(drafts[0].matchedProductId).toBe("prod-risoles");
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
          applyToAllActive: false,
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

  it("mengekspansi 'semua terjual habis' (applyToAllActive) ke seluruh produk aktif", () => {
    const aiDrafts = buildDraftsFromAiExtraction(
      [
        {
          productId: null,
          detectedProductName: "semua produk",
          applyToAllActive: true,
          producedQty: null,
          soldQty: null,
          sharedQty: null,
          wastedQty: null,
          remainderTarget: "none",
          soldOutAll: true,
          soldOutBeforeClose: true,
          soldOutTime: "15:00",
          notes: null,
          rawSegment: "semua terjual habis jam 3 sore",
        },
      ],
      "semua terjual habis jam 3 sore",
      "2026-12-16",
      seed.products,
      seed.records
    );

    expect(aiDrafts).toHaveLength(4);
    for (const d of aiDrafts) {
      expect(d.producedQty).toBeGreaterThan(0);
      expect(d.soldQty).toBe(d.producedQty);
      expect(d.soldOutBeforeClose).toBe(true);
      expect(d.soldOutTime).toBe("15:00");
      expect(d.issues.filter((i) => i.severity === "error")).toHaveLength(0);
    }

    // Pastikan fallback parser lokal juga merespons kalimat yang sama
    const localDrafts = parseNaturalLanguageToDrafts(
      "Hari ini semua terjual habis jam 15.00",
      "2026-12-16",
      seed.products,
      seed.records
    );
    expect(localDrafts).toHaveLength(4);
    expect(localDrafts.every((d) => d.soldOutBeforeClose && d.soldQty === d.producedQty)).toBe(true);
  });

  it("menangani pengecualian 'semua terjual habis kecuali donat sisa 3 dibuang' tanpa duplikat", () => {
    const drafts = buildDraftsFromAiExtraction(
      [
        {
          productId: null,
          detectedProductName: "semua produk",
          applyToAllActive: true,
          producedQty: null,
          soldQty: null,
          sharedQty: null,
          wastedQty: null,
          remainderTarget: "none",
          soldOutAll: true,
          soldOutBeforeClose: true,
          soldOutTime: null,
          notes: null,
          rawSegment: "semua terjual habis",
        },
        {
          productId: "prod-donat",
          detectedProductName: "donat",
          applyToAllActive: false,
          producedQty: null,
          soldQty: null,
          sharedQty: null,
          wastedQty: 3,
          remainderTarget: "sold",
          soldOutAll: false,
          soldOutBeforeClose: false,
          soldOutTime: null,
          notes: null,
          rawSegment: "kecuali donat sisa 3 dibuang",
        },
      ],
      "semua terjual habis kecuali donat sisa 3 dibuang",
      "2026-12-16",
      seed.products,
      seed.records
    );

    expect(drafts).toHaveLength(4);
    const donat = drafts.find((d) => d.matchedProductId === "prod-donat");
    expect(donat?.producedQty).toBe(40);
    expect(donat?.wastedQty).toBe(3);
    expect(donat?.soldQty).toBe(37);
    expect(donat?.soldOutBeforeClose).toBe(false);
    expect(drafts.some((d) => d.issues.some((i) => i.code === "DUPLICATE_IN_BATCH"))).toBe(false);
  });

  it("tidak salah mencocokkan varian berbeda ('Donat Keju', 'Puding Coklat') namun meloloskan typo ('dnat', 'risolles')", () => {
    const drafts = buildDraftsFromAiExtraction(
      [
        {
          productId: "prod-donat",
          detectedProductName: "Donat Keju",
          applyToAllActive: false,
          producedQty: 15,
          soldQty: 12,
          sharedQty: null,
          wastedQty: null,
          remainderTarget: "none",
          soldOutAll: false,
          soldOutBeforeClose: false,
          soldOutTime: null,
          notes: null,
          rawSegment: "donat keju 15 laku 12",
        },
        {
          productId: null,
          detectedProductName: "Puding Coklat",
          applyToAllActive: false,
          producedQty: 10,
          soldQty: 8,
          sharedQty: null,
          wastedQty: null,
          remainderTarget: "none",
          soldOutAll: false,
          soldOutBeforeClose: false,
          soldOutTime: null,
          notes: null,
          rawSegment: "puding coklat 10 laku 8",
        },
        {
          productId: "prod-donat",
          detectedProductName: "dnat",
          applyToAllActive: false,
          producedQty: 20,
          soldQty: 18,
          sharedQty: null,
          wastedQty: null,
          remainderTarget: "none",
          soldOutAll: false,
          soldOutBeforeClose: false,
          soldOutTime: null,
          notes: null,
          rawSegment: "dnat 20 laku 18",
        },
      ],
      "donat keju, puding coklat, dnat",
      "2026-12-16",
      seed.products,
      seed.records
    );

    expect(drafts[0].matchedProductId).toBeNull();
    expect(drafts[1].matchedProductId).toBeNull();
    expect(drafts[2].matchedProductId).toBe("prod-donat");
  });

  it("tidak mengisi wastedQty=40 saat soldQty masih null pada 'Buat 40 donat, sisanya dibuang'", () => {
    const drafts = buildDraftsFromAiExtraction(
      [
        {
          productId: "prod-donat",
          detectedProductName: "Donat Gula",
          applyToAllActive: false,
          producedQty: 40,
          soldQty: null,
          sharedQty: null,
          wastedQty: null,
          remainderTarget: "wasted",
          soldOutAll: false,
          soldOutBeforeClose: false,
          soldOutTime: null,
          notes: null,
          rawSegment: "Buat 40 donat, sisanya dibuang",
        },
      ],
      "Buat 40 donat, sisanya dibuang",
      "2026-12-16",
      seed.products,
      seed.records
    );

    expect(drafts[0].soldQty).toBeNull();
    expect(drafts[0].wastedQty).toBeNull();
  });

  it("mengembalikan array kosong jika applyToAllActive tetapi katalog produk kosong", () => {
    const drafts = buildDraftsFromAiExtraction(
      [
        {
          productId: null,
          detectedProductName: "Semua Produk",
          applyToAllActive: true,
          producedQty: null,
          soldQty: null,
          sharedQty: null,
          wastedQty: null,
          remainderTarget: "none",
          soldOutAll: true,
          soldOutBeforeClose: true,
          soldOutTime: null,
          notes: null,
          rawSegment: "semua terjual habis",
        },
      ],
      "semua terjual habis",
      "2026-12-16",
      [],
      []
    );
    expect(drafts).toHaveLength(0);
  });
});

describe("jaring pengaman desimal untuk hasil AI", () => {
  const seed = createSeedSnapshot("2026-12-15");
  const aiItem = (soldQty: number) => ({
    productId: "prod-donat",
    detectedProductName: "Donat Gula",
    applyToAllActive: false,
    producedQty: 20,
    soldQty,
    sharedQty: null,
    wastedQty: null,
    remainderTarget: "none" as const,
    soldOutAll: false,
    soldOutBeforeClose: false,
    soldOutTime: null,
    notes: null,
    rawSegment: "Buat 20 donat, terjual 10,5",
  });

  it.each([10, 15])("mengganti angka AI %i dengan desimal asli lalu memblokir simpan", (aiSold) => {
    const drafts = buildDraftsFromAiExtraction(
      [aiItem(aiSold)],
      "Buat 20 donat, terjual 10,5",
      "2026-12-17",
      seed.products,
      []
    );
    expect(drafts[0].soldQty).toBe(10.5);
    expect(drafts[0].issues.some((i) => i.code === "INVALID_NUMBER" && i.field === "soldQty")).toBe(true);
  });
});
