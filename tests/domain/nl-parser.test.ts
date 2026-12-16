import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import { parseNaturalLanguageToDrafts } from "@/domain/nl-parser";

describe("parseNaturalLanguageToDrafts", () => {
  const seed = createSeedSnapshot("2026-12-15");

  it("mem-parse contoh utama 'Buat 40 donat, terjual 31, dibagikan 4, sisanya dibuang'", () => {
    const drafts = parseNaturalLanguageToDrafts(
      "Buat 40 donat, terjual 31, dibagikan 4, sisanya dibuang",
      "2026-12-16",
      seed.products,
      seed.records
    );

    expect(drafts).toHaveLength(1);
    const d = drafts[0];
    expect(d.matchedProductId).toBe("prod-donat");
    expect(d.producedQty).toBe(40);
    expect(d.soldQty).toBe(31);
    expect(d.sharedQty).toBe(4);
    expect(d.wastedQty).toBe(5);
    expect(d.inferredFields).toContain("wastedQty");
    expect(d.soldOutBeforeClose).toBe(false);
    expect(d.issues.filter((i) => i.severity === "error")).toHaveLength(0);
  });

  it("mem-parse stok habis sebelum tutup lengkap dengan jam", () => {
    const drafts = parseNaturalLanguageToDrafts(
      "Bikin 35 risoles, laku 35, habis sebelum tutup jam 14.30",
      "2026-12-16",
      seed.products,
      seed.records
    );

    expect(drafts).toHaveLength(1);
    const d = drafts[0];
    expect(d.matchedProductId).toBe("prod-risoles");
    expect(d.producedQty).toBe(35);
    expect(d.soldQty).toBe(35);
    expect(d.sharedQty).toBe(0);
    expect(d.wastedQty).toBe(0);
    expect(d.soldOutBeforeClose).toBe(true);
    expect(d.soldOutTime).toBe("14:30");
    expect(d.issues.filter((i) => i.severity === "error")).toHaveLength(0);
  });

  it("mem-parse beberapa produk sekaligus dalam multi-baris", () => {
    const input = [
      "Buat 40 donat, terjual 31, dibagikan 4, sisanya dibuang",
      "Panggang roti cokelat 25, terjual 20, sisanya dibagikan",
      "Lemper 30, habis semua jam 13:15",
    ].join("\n");

    const drafts = parseNaturalLanguageToDrafts(
      input,
      "2026-12-16",
      seed.products,
      seed.records
    );

    expect(drafts).toHaveLength(3);
    expect(drafts[0].matchedProductId).toBe("prod-donat");
    expect(drafts[0].wastedQty).toBe(5);

    expect(drafts[1].matchedProductId).toBe("prod-roti-cokelat");
    expect(drafts[1].producedQty).toBe(25);
    expect(drafts[1].soldQty).toBe(20);
    expect(drafts[1].sharedQty).toBe(5);
    expect(drafts[1].inferredFields).toContain("sharedQty");

    expect(drafts[2].matchedProductId).toBe("prod-lemper");
    expect(drafts[2].producedQty).toBe(30);
    expect(drafts[2].soldQty).toBe(30);
    expect(drafts[2].soldOutBeforeClose).toBe(true);
    expect(drafts[2].soldOutTime).toBe("13:15");
  });

  it("menandai produk tidak dikenal sebagai error di draft tanpa diam-diam mengabaikan", () => {
    const drafts = parseNaturalLanguageToDrafts(
      "Buat 20 pastel, terjual 15, dibagikan 2, sisanya dibuang",
      "2026-12-16",
      seed.products,
      seed.records
    );

    expect(drafts).toHaveLength(1);
    expect(drafts[0].matchedProductId).toBeNull();
    expect(drafts[0].detectedProductName).toContain("pastel");
    expect(drafts[0].wastedQty).toBe(3);
    expect(
      drafts[0].issues.some(
        (i) => i.severity === "error" && i.code === "PRODUCT_REQUIRED"
      )
    ).toBe(true);
  });

  it("menangkap ketidakcocokan angka saat terjual melebihi dibuat", () => {
    const drafts = parseNaturalLanguageToDrafts(
      "Buat 20 donat, terjual 25, dibagikan 0, terbuang 0",
      "2026-12-16",
      seed.products,
      seed.records
    );

    expect(drafts[0].producedQty).toBe(20);
    expect(drafts[0].soldQty).toBe(25);
    expect(
      drafts[0].issues.some(
        (i) => i.severity === "error" && i.code === "OUTFLOW_EXCEEDS_PRODUCED"
      )
    ).toBe(true);
  });

  it("mendukung slang ('kejual', 'gosong', 'jatuh'), 'setengah 3 sore', lusin, dan tidak mengisi waste saat sold kosong", () => {
    const d1 = parseNaturalLanguageToDrafts(
      "Bikin 2 lusin donat, kejual 20, 2 dimakan, 1 jatuh, habis setengah 3 sore",
      "2026-12-16",
      seed.products,
      seed.records
    )[0];
    expect(d1.producedQty).toBe(24);
    expect(d1.soldQty).toBe(20);
    expect(d1.sharedQty).toBe(2);
    expect(d1.wastedQty).toBe(1);
    expect(d1.soldOutTime).toBe("14:30");

    const d2 = parseNaturalLanguageToDrafts(
      "Buat 40 donat, sisanya dibuang",
      "2026-12-16",
      seed.products,
      seed.records
    )[0];
    expect(d2.soldQty).toBeNull();
    expect(d2.wastedQty).toBeNull();
  });
});

describe("angka desimal & ribuan pada parser lokal", () => {
  const seed = createSeedSnapshot("2026-12-15");
  const parse = (text: string) =>
    parseNaturalLanguageToDrafts(text, "2026-12-17", seed.products, [])[0];

  it("tidak membulatkan 'terjual 10,5' / '10.5' dan menolaknya", () => {
    for (const text of ["Buat 20 donat, terjual 10,5", "Buat 20 donat, terjual 10.5"]) {
      const d = parse(text);
      expect(d.producedQty).toBe(20);
      expect(d.soldQty).toBe(10.5);
      const err = d.issues.find((i) => i.code === "INVALID_NUMBER");
      expect(err?.field).toBe("soldQty");
      expect(err?.message).toContain("tidak boleh desimal (10,5)");
    }
  });

  it("membaca '1,5 lusin' sebagai 18 pcs dan '1.000' sebagai ribuan", () => {
    expect(parse("Buat donat 1,5 lusin, terjual 18").producedQty).toBe(18);
    expect(parse("Buat 1.000 donat, terjual 900").producedQty).toBe(1000);
  });

  it("koma pemisah klausa tetap dibaca sebagai bilangan bulat", () => {
    const d = parse("Buat 20 donat, terjual 10, dibagikan 2, dibuang 8");
    expect([d.producedQty, d.soldQty, d.sharedQty, d.wastedQty]).toEqual([20, 10, 2, 8]);
    expect(d.issues.filter((i) => i.severity === "error")).toHaveLength(0);
  });
});
