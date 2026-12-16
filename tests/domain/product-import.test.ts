import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import {
  convertProductDraftToProduct,
  normalizeProductDrafts,
  parseSimpleProductsFallback,
} from "@/domain/product-import";

describe("product-import deterministik", () => {
  const seed = createSeedSnapshot("2026-12-15");

  it("menormalkan produk 1 kata (baygon) lengkap dengan alias tanpa mengarang HPP", () => {
    const drafts = normalizeProductDrafts(
      [
        {
          name: "Baygon",
          aliases: ["baygon", "obat nyamuk", "baygon semprot"],
          unit: "kaleng",
          costPerUnit: null,
          sellingPrice: null,
          defaultBatchQty: 12,
        },
      ],
      seed.products
    );

    expect(drafts).toHaveLength(1);
    expect(drafts[0].name).toBe("Baygon");
    expect(drafts[0].aliases).toContain("obat nyamuk");
    expect(drafts[0].costPerUnit).toBeNull();
    expect(drafts[0].existingProductId).toBeNull();

    const prod = convertProductDraftToProduct(drafts[0], seed.products);
    expect(prod.id).toMatch(/^prod-baygon-/);
    expect(prod.isActive).toBe(true);
  });

  it("mem-parse fallback CSV bertabel (nama, satuan, hpp, harga) secara deterministik", () => {
    const csv = [
      "Nama Barang,Satuan,HPP,Harga Jual,Stok Awal",
      "Pastel Ayam,pcs,2500,5000,30",
      "Baygon,kaleng,28000,35000,10",
    ].join("\n");

    const drafts = parseSimpleProductsFallback(csv, seed.products);
    expect(drafts).toHaveLength(2);
    expect(drafts[0].name).toBe("Pastel Ayam");
    expect(drafts[0].costPerUnit).toBe(2500);
    expect(drafts[0].sellingPrice).toBe(5000);
    expect(drafts[0].defaultBatchQty).toBe(30);
    expect(drafts[1].unit).toBe("kaleng");
  });
});
