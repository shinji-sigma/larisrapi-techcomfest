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

  it("membedakan 'Harga Beli' dan 'Harga Jual' di CSV serta mengurai format Rp/sen/shorthand", () => {
    const csv = [
      "No;Nama Item;Sat;Harga Beli;Harga Jual;Target Harian",
      "1;Aqua 600ml;botol;Rp 2.200,00;Rp 4.000;24",
      "2;Keripik Singkong;bks;;8rb;15",
    ].join("\n");

    const drafts = parseSimpleProductsFallback(csv, seed.products);
    expect(drafts[0].costPerUnit).toBe(2200);
    expect(drafts[0].sellingPrice).toBe(4000);
    expect(drafts[0].defaultBatchQty).toBe(24);
    expect(drafts[1].costPerUnit).toBeNull();
    expect(drafts[1].sellingPrice).toBe(8000);

    const textDrafts = parseSimpleProductsFallback(
      "pastel ayam 5rb modal 2500, kopi susu 12.5k, roti keju 7rb modal 3500",
      seed.products
    );
    expect(textDrafts).toHaveLength(3);
    expect(textDrafts[0]).toMatchObject({ name: "Pastel Ayam", sellingPrice: 5000, costPerUnit: 2500 });
    expect(textDrafts[1]).toMatchObject({ name: "Kopi Susu", sellingPrice: 12500, costPerUnit: null });
    expect(textDrafts[1].aliases).not.toContain("kopi");
    expect(textDrafts[2].aliases).not.toContain("roti");
  });

  it("mempertahankan HPP lama saat memperbarui produk existing tanpa input HPP", () => {
    const drafts = normalizeProductDrafts(
      [
        {
          name: "Risol",
          aliases: ["risol", "risoles"],
          unit: "pcs",
          costPerUnit: null,
          sellingPrice: 7000,
          defaultBatchQty: 30,
        },
      ],
      seed.products
    );
    expect(drafts[0].existingProductId).toBe("prod-risoles");
    expect(drafts[0].name).toBe("Risoles Mayo");
    expect(drafts[0].costPerUnit).toBe(3000);
    expect(drafts[0].sellingPrice).toBe(7000);
  });
});
