import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import {
  computeAllRecommendations,
  computeProductRecommendation,
} from "@/domain/recommendation-engine";

describe("recommendation-engine deterministik", () => {
  const anchor = "2026-12-15";
  const tomorrow = "2026-12-16";
  const seed = createSeedSnapshot(anchor);

  it("menaikkan saran produksi untuk Risoles Mayo yang habis sebelum tutup beruntun", () => {
    const risoles = seed.products.find((p) => p.id === "prod-risoles")!;
    const rec = computeProductRecommendation(risoles, seed.records, tomorrow);

    expect(rec.reasonCode).toBe("SOLD_OUT_BOOST");
    expect(rec.recentSoldOutDays).toBe(3);
    // Produksi terakhir 34, naik +15% -> 40 (dan dibatasi guardrail +25% dari avg 3 hari terakhir)
    expect(rec.recommendedQty).toBeGreaterThan(34);
    expect(rec.recommendedQty).toBeLessThanOrEqual(42);
  });

  it("menurunkan saran produksi untuk Roti Cokelat yang memiliki waste tinggi >15%", () => {
    const roti = seed.products.find((p) => p.id === "prod-roti-cokelat")!;
    const rec = computeProductRecommendation(roti, seed.records, tomorrow);

    expect(rec.reasonCode).toBe("HIGH_WASTE_REDUCE");
    // Rata-rata produksi 30, tapi terjual sekitar 20-24 -> saran harus turun di bawah 30
    expect(rec.recommendedQty).toBeLessThan(30);
    expect(rec.recommendedQty).toBeGreaterThanOrEqual(20);
  });

  it("menggunakan defaultBatchQty saat belum ada riwayat catatan", () => {
    const donat = seed.products.find((p) => p.id === "prod-donat")!;
    const rec = computeProductRecommendation(donat, [], tomorrow);

    expect(rec.reasonCode).toBe("INSUFFICIENT_HISTORY");
    expect(rec.recommendedQty).toBe(donat.defaultBatchQty);
    expect(rec.historyDaysUsed).toBe(0);
  });

  it("mengembalikan hasil yang 100% identik (deterministik) pada pemanggilan berulang", () => {
    const first = computeAllRecommendations(seed.products, seed.records, tomorrow);
    const second = computeAllRecommendations(seed.products, seed.records, tomorrow);
    expect(first).toEqual(second);
  });
});
