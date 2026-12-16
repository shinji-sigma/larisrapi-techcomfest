import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import { computeDailySummary } from "@/domain/daily-summary";

describe("computeDailySummary", () => {
  const anchor = "2026-12-15";
  const seed = createSeedSnapshot(anchor);

  it("menghitung agregasi harian dan cakupan estimasi biaya barang terbuang dengan tepat", () => {
    const summary = computeDailySummary(anchor, seed.products, seed.records);

    // Data hari ini di seed:
    // Donat: 40 dibuat, 31 terjual, 4 dibagikan, 5 terbuang (HPP 2500 -> waste cost 12.500)
    // Risoles: 34 dibuat, 34 terjual, 0 dibagikan, 0 terbuang (soldOutBeforeClose = true)
    // Roti Cokelat: 30 dibuat, 20 terjual, 2 dibagikan, 8 terbuang (HPP 4200 -> waste cost 33.600)
    // Lemper: 25 dibuat, 21 terjual, 2 dibagikan, 2 terbuang (HPP null -> missing)
    expect(summary.totalProduced).toBe(129);
    expect(summary.totalSold).toBe(106);
    expect(summary.totalShared).toBe(8);
    expect(summary.totalWasted).toBe(15);
    expect(summary.totalRemaining).toBe(0);
    expect(summary.soldOutBeforeCloseCount).toBe(1);

    // Total estimasi waste cost = 12.500 + 33.600 = 46.100 (dari 2 produk ber-HPP; 1 produk tanpa HPP)
    expect(summary.estimatedWasteCostTotal).toBe(46100);
    expect(summary.wasteCostCoveredProducts).toBe(2);
    expect(summary.wasteCostMissingProducts).toBe(1);

    // Biaya dibagikan dicatat terpisah: Donat 4x2500=10.000, Roti Cokelat 2x4200=8.400, Lemper missing
    expect(summary.estimatedSharedCostTotal).toBe(18400);
    expect(summary.sharedCostCoveredProducts).toBe(2);
    expect(summary.sharedCostMissingProducts).toBe(1);

    const lemperStatus = summary.perProduct.find(
      (p) => p.productId === "prod-lemper"
    );
    expect(lemperStatus?.estimatedWasteCost).toBeNull();
    expect(lemperStatus?.estimatedSharedCost).toBeNull();

    const donatStatus = summary.perProduct.find(
      (p) => p.productId === "prod-donat"
    );
    expect(donatStatus?.estimatedWasteCost).toBe(12500);
    expect(donatStatus?.estimatedSharedCost).toBe(10000);
  });

  it("mengembalikan estimatedWasteCostTotal = null jika semua produk terbuang tidak punya biaya/unit", () => {
    const noCostProducts = seed.products.map((p) => ({
      ...p,
      costPerUnit: null,
    }));
    const noCostRecords = seed.records.map((r) => ({
      ...r,
      costPerUnitSnapshot: null,
    }));
    const summary = computeDailySummary(anchor, noCostProducts, noCostRecords);

    expect(summary.totalWasted).toBe(15);
    expect(summary.estimatedWasteCostTotal).toBeNull();
    expect(summary.wasteCostCoveredProducts).toBe(0);
    expect(summary.wasteCostMissingProducts).toBe(3);
    expect(summary.estimatedSharedCostTotal).toBeNull();
    expect(summary.sharedCostCoveredProducts).toBe(0);
    expect(summary.sharedCostMissingProducts).toBe(3);
  });
});
