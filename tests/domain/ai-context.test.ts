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
    expect(fb.summary).toContain("biaya dibagikan");
  });

  it("menyertakan producedQty, sharedQty, persentase, dan accountingNote per produk", () => {
    const ctx = buildStoreAiContext(anchor, 7, seed.products, seed.records);
    const donat = ctx.productsBreakdown.find((p) => p.name === "Donat Gula");
    expect(donat?.producedQty).toBe(280);
    expect(donat?.soldQty).toBe(242);
    expect(donat?.sharedQty).toBe(18);
    expect(donat?.wastedQty).toBe(20);
    expect(donat?.estimatedRevenue).toBe(1210000);
    expect(donat?.estimatedSharedCost).toBe(45000);
    expect(ctx.todaySummary.estimatedSharedCost).toBe(18400);
    expect(ctx.periodReport.estimatedSharedCost).not.toBeNull();
    expect(ctx.periodReport.accountingNote).toContain("Lemper Ayam");
    expect(ctx.periodReport.accountingNote).toContain("biaya dibagikan");
    expect(ctx.periodReport.sellThroughPct).toBeCloseTo(86.7, 1);
  });

  it("memberikan fallback jujur (bukan 'Performa jual sehat') saat data kosong", () => {
    const ctx = buildStoreAiContext(anchor, 7, [], []);
    const fb = buildDeterministicInsightsFallback(ctx);
    expect(fb.headline.toLowerCase()).not.toContain("sehat");
    expect(fb.actions.length).toBeGreaterThanOrEqual(1);
  });
  it("menyertakan rincian tanggal & jam habis sebelum tutup serta catatan cakupan periode", () => {
    const ctx = buildStoreAiContext(anchor, 7, seed.products, seed.records);
    const risol = ctx.productsBreakdown.find((p) => p.name === "Risoles Mayo");
    expect(risol?.soldOutEvents.length).toBe(risol?.soldOutDays);
    expect(risol?.soldOutEvents.length).toBeGreaterThan(0);
    expect(risol?.soldOutEvents[0].date).toBe(anchor);
    expect(risol?.soldOutEvents[0].time).toMatch(/^\d{2}:\d{2}$/);
    expect(ctx.scopeNote).toContain("7 hari");
    expect(ctx.scopeNote).toContain(anchor);
  });
});
