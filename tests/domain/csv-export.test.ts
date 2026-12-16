import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import { buildProductionPlanCsv, buildRecordsCsv } from "@/domain/csv-export";
import { computeAllRecommendations } from "@/domain/recommendation-engine";

describe("csv-export deterministik", () => {
  const seed = createSeedSnapshot("2026-12-15");

  it("menghasilkan CSV riwayat dengan header lengkap, BOM UTF-8, dan escaping aman", () => {
    const csv = buildRecordsCsv(seed.records.slice(0, 4), seed.products);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
    expect(lines).toHaveLength(5); // 1 header + 4 baris
    expect(lines[0]).toContain("Tanggal;Produk;Satuan;Dibuat;Terjual");
    expect(lines[0]).toContain("Est. Biaya Dibagikan (Rp)");
  });

  it("menulis nominal biaya dibagikan pada baris CSV riwayat", () => {
    const donatRec = seed.records.find(
      (r) => r.productId === "prod-donat" && r.date === "2026-12-15"
    )!;
    const csv = buildRecordsCsv([donatRec], seed.products);
    const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
    const header = lines[0].split(";");
    const sharedCol = header.indexOf("Est. Biaya Dibagikan (Rp)");
    expect(sharedCol).toBeGreaterThan(-1);
    // Donat hari anchor: 4 dibagikan x HPP 2500 = 10.000
    expect(lines[1].split(";")[sharedCol]).toBe("10000");
  });

  it("menghasilkan CSV rencana produksi besok lengkap dengan selisih dan catatan berkoma", () => {
    const recs = computeAllRecommendations(
      seed.products,
      seed.records,
      "2026-12-16"
    );
    const csv = buildProductionPlanCsv(
      "2026-12-16",
      recs.map((rec) => {
        const prod = seed.products.find((p) => p.id === rec.productId);
        return {
          recommendation: rec,
          plannedQty: rec.recommendedQty + 5,
          userNote: "Pesanan arisan, ambil pagi",
          costPerUnit: prod?.costPerUnit ?? null,
        };
      })
    );

    const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
    expect(lines).toHaveLength(1 + recs.length);
    expect(lines[1]).toContain(";Pesanan arisan, ambil pagi");
    expect(lines[1]).toContain(";5;");
    // Status alasan memakai label Bahasa Indonesia, bukan kode internal
    expect(csv).not.toMatch(/SOLD_OUT_BOOST|STABLE_BUFFER|HIGH_WASTE_REDUCE/);
  });

  it("memakai desimal koma dan meng-escape titik koma / kutip", () => {
    const csv = buildRecordsCsv(
      [{ ...seed.records[0], notes: 'Kata "pelanggan"; ramai' }],
      seed.products
    );
    const row = csv.replace(/^\uFEFF/, "").split("\r\n")[1];
    expect(row).toContain('"Kata ""pelanggan""; ramai"');
  });
});
