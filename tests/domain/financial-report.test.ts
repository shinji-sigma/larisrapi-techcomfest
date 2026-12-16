import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import {
  buildFinancialReportCsv,
  computeFinancialReport,
} from "@/domain/financial-report";

describe("financial-report deterministik", () => {
  const anchor = "2026-12-15";
  const seed = createSeedSnapshot(anchor);

  it("tidak menggelembungkan laba kotor saat produk tidak memiliki HPP (Lemper Ayam)", () => {
    const report = computeFinancialReport(anchor, 7, seed.products, seed.records);

    const lemper = report.perProduct.find((p) => p.productId === "prod-lemper");
    expect(lemper).toBeDefined();
    // Lemper punya harga jual 4500 -> omzet terhitung
    expect(lemper?.estimatedRevenue).toBeGreaterThan(0);
    // Lemper tidak punya HPP -> laba kotor WAJIB null (tidak dianggap profit 100%)
    expect(lemper?.estimatedGrossProfit).toBeNull();
    expect(lemper?.estimatedWasteCost).toBeNull();
    expect(lemper?.estimatedSharedCost).toBeNull();

    // Total cakupan laba kotor: 3 produk lengkap (Donat, Risoles, Roti Cokelat), 1 missing (Lemper)
    expect(report.profitCoveredProducts).toBe(3);
    expect(report.profitMissingProducts).toBe(1);
    expect(report.estimatedGrossProfit).not.toBeNull();

    // Pastikan total laba kotor == jumlah laba kotor 3 produk yang lengkap saja
    const manualSumProfit = report.perProduct.reduce(
      (sum, p) => sum + (p.estimatedGrossProfit ?? 0),
      0
    );
    expect(report.estimatedGrossProfit).toBe(manualSumProfit);
  });

  it("mengidentifikasi produk paling laris dan produk dengan kerugian terbuang tertinggi", () => {
    const report = computeFinancialReport(anchor, 7, seed.products, seed.records);

    expect(report.topSellingProduct?.productId).toBe("prod-donat");
    expect(report.highestWasteProduct?.productId).toBe("prod-roti-cokelat");
    expect(report.daily).toHaveLength(7);
    expect(report.recordedDays).toBe(7);
  });

  it("menghasilkan CSV laporan keuangan ber-BOM UTF-8 sesuai panjang periode", () => {
    const report = computeFinancialReport(anchor, 30, seed.products, seed.records);
    const csv = buildFinancialReportCsv(report);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
    const dailyHeader = lines.indexOf("HARIAN");
    expect(dailyHeader).toBeGreaterThan(0);
    // 1 judul seksi + 1 header kolom + 30 hari
    expect(lines.length - dailyHeader).toBe(32);
    expect(lines).toContain("PER PRODUK");
    expect(csv).toContain("Laba setelah limbah & bonus (Rp)");
    // Lemper Ayam tanpa HPP tidak boleh diberi angka laba
    const lemper = lines.find((l) => l.startsWith("Lemper Ayam;"));
    expect(lemper).toContain("HPP belum diisi");
  });

  it("menghitung laba setelah limbah & bonus = omzet − HPP × unit dibuat (produk ber-HPP)", () => {
    const report = computeFinancialReport(anchor, 7, seed.products, seed.records);
    let expected = 0;
    const scoped = seed.records.filter(
      (r) => r.date >= report.startDate && r.date <= report.endDate
    );
    for (const r of scoped) {
      const p = seed.products.find((x) => x.id === r.productId)!;
      const cost = r.costPerUnitSnapshot ?? p.costPerUnit;
      if (p.sellingPrice === null || cost === null) continue;
      expected += p.sellingPrice * r.soldQty - cost * r.producedQty;
    }
    expect(report.estimatedProfitAfterLoss).toBe(expected);
    expect(report.estimatedProfitAfterLoss!).toBeLessThan(report.estimatedGrossProfit!);
    expect(report.estimatedGrossProfit! - report.estimatedProfitAfterLoss!).toBe(
      report.estimatedLossCost
    );
  });

  it("mencatat biaya dibagikan terpisah dari biaya terbuang tanpa double counting", () => {
    const report = computeFinancialReport(anchor, 7, seed.products, seed.records);

    // Total 7 hari: dihitung manual dari record ber-HPP yang dibagikan
    let expectedShared = 0;
    const scoped = seed.records.filter(
      (r) => r.date >= report.startDate && r.date <= report.endDate
    );
    for (const r of scoped) {
      const p = seed.products.find((x) => x.id === r.productId)!;
      const cost = r.costPerUnitSnapshot ?? p.costPerUnit;
      if (cost === null) continue;
      expectedShared += cost * r.sharedQty;
    }
    expect(report.estimatedSharedCost).toBe(expectedShared);
    expect(report.estimatedSharedCost).toBeGreaterThan(0);
    expect(report.sharedCostMissingProducts).toBeGreaterThan(0);

    // Biaya dibagikan tidak mengubah laba setelah limbah (sudah termasuk di estimatedLossCost)
    expect(report.estimatedLossCost).toBeGreaterThanOrEqual(
      report.estimatedSharedCost!
    );

    // CSV memuat kolom/ringkasan biaya dibagikan
    const csv = buildFinancialReportCsv(report);
    expect(csv).toContain("Biaya dibagikan (Rp)");
    expect(csv).toContain("Est. Biaya Dibagikan (Rp)");
  });
});
