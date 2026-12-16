import { describe, expect, it } from "vitest";
import {
  collectKnownAmounts,
  correctRupiahAmounts,
  guardAiText,
} from "@/domain/ai-answer-guard";

const context = {
  periodReport: {
    estimatedRevenue: 4385500,
    estimatedGrossProfit: 1812800,
    estimatedProfitAfterLoss: 1479000,
    totalSold: 758,
    sellThroughPct: 86.7,
  },
  productsBreakdown: [{ costPerUnit: 3000, estimatedRevenue: 1210000 }],
};

describe("collectKnownAmounts", () => {
  it("mengambil angka bulat ≥ 1.000 secara rekursif", () => {
    expect(collectKnownAmounts(context).sort((a, b) => a - b)).toEqual([
      3000, 1210000, 1479000, 1812800, 4385500,
    ]);
  });
});

describe("correctRupiahAmounts", () => {
  const known = collectKnownAmounts(context);

  it("membetulkan nominal yang salah salin sedikit", () => {
    expect(
      correctRupiahAmounts("laba kotor sebesar Rp1.812.000 (lengkap)", known)
    ).toBe("laba kotor sebesar Rp1.812.800 (lengkap)");
    expect(correctRupiahAmounts("omzet Rp 4.385.000.", known)).toBe(
      "omzet Rp 4.385.500."
    );
  });

  it("tidak mengubah angka resmi atau hitungan lain yang jauh berbeda", () => {
    const text =
      "Omzet Rp4.385.500, modal Risoles Rp120.000, sisa Rp40.000, harga Rp3.000.";
    expect(correctRupiahAmounts(text, known)).toBe(text);
  });

  it("tidak mencocokkan angka dengan jumlah digit berbeda", () => {
    expect(correctRupiahAmounts("Rp999.900", [1000000])).toBe("Rp999.900");
  });
});

describe("guardAiText", () => {
  it("mengganti istilah laba bersih", () => {
    expect(
      guardAiText("Laba bersih naik, cek laba bersih Anda.", [])
    ).toBe("Laba kotor naik, cek laba kotor Anda.");
  });
});
