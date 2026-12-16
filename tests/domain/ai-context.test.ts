import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import {
  buildDeterministicInsightsFallback,
  buildStoreAiContext,
} from "@/domain/ai-context";

describe("ai-context deterministik", () => {
  const anchor = "2026-12-15";
  const seed = createSeedSnapshot(anchor);

  it("membangun konteks toko lengkap dari engine deterministik tanpa mengarang HPP", () => {
    const ctx = buildStoreAiContext(anchor, 7, seed.products, seed.records);

    expect(ctx.activeProductCount).toBe(4);
    expect(ctx.todaySummary.soldOutProducts.some((p) => p.name === "Risoles Mayo")).toBe(true);
    expect(ctx.periodReport.topSelling?.name).toBe("Donat Gula");
    expect(ctx.periodReport.highestWaste?.name).toBe("Roti Cokelat");
    expect(ctx.periodReport.profitMissingProducts).toBe(1);

    const lemper = ctx.productsBreakdown.find((p) => p.name === "Lemper Ayam");
    expect(lemper?.costPerUnit).toBeNull();
    expect(lemper?.estimatedGrossProfit).toBeNull();
  });

  it("menghasilkan fallback insights & draf promo WA deterministik yang grounded", () => {
    const ctx = buildStoreAiContext(anchor, 7, seed.products, seed.records);
    const fb = buildDeterministicInsightsFallback(ctx);

    expect(fb.headline.length).toBeGreaterThan(10);
    expect(fb.actions).toHaveLength(3);
    expect(fb.whatsappPromo.targetProduct).toBe("Roti Cokelat");
    expect(fb.whatsappPromo.message).toContain("Roti Cokelat");
  });
});
