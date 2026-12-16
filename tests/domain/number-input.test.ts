import { describe, expect, it } from "vitest";
import {
  formatRupiahForInput,
  parseQuantityText,
  parseRupiahText,
} from "@/domain/number-input";

describe("parseRupiahText", () => {
  it.each([
    ["2500", 2500],
    ["2.500", 2500],
    ["2,500", 2500],
    ["Rp 2.250", 2250],
    ["rp1.750", 1750],
    ["1.000.000", 1000000],
    ["2,5rb", 2500],
    ["12.5k", 12500],
    ["4750", 4750],
  ])("membaca %s sebagai %i", (text, expected) => {
    expect(parseRupiahText(text)).toEqual({ value: expected, error: null });
  });

  it("kosong berarti belum diisi", () => {
    expect(parseRupiahText("  ")).toEqual({ value: null, error: null });
  });

  it.each(["2.5", "2,50", "abc", "-500"])("menolak %s tanpa diam-diam mengubahnya", (text) => {
    const parsed = parseRupiahText(text);
    expect(Number.isNaN(parsed.value)).toBe(true);
    expect(parsed.error).toBeTruthy();
  });

  it("format ulang memakai titik ribuan", () => {
    expect(formatRupiahForInput(2250)).toBe("2.250");
    expect(formatRupiahForInput(null)).toBe("");
  });
});

describe("parseQuantityText", () => {
  it("bilangan bulat diterima", () => {
    expect(parseQuantityText("40")).toEqual({ value: 40, error: null });
  });

  it("desimal dipertahankan sebagai desimal (bukan 105) dan diberi error", () => {
    const parsed = parseQuantityText("10,5");
    expect(parsed.value).toBe(10.5);
    expect(parsed.error).toMatch(/bilangan bulat/);
  });

  it("teks bukan angka menjadi NaN dengan error", () => {
    const parsed = parseQuantityText("empat");
    expect(Number.isNaN(parsed.value)).toBe(true);
    expect(parsed.error).toBeTruthy();
  });
});

describe("aturan harga & nama produk (QA-009/010)", () => {
  it("Rp0 ditolak, kosong tetap null", async () => {
    const { parseRupiahText } = await import("@/domain/number-input");
    expect(parseRupiahText("0").error).toContain("Rp0");
    expect(parseRupiahText("Rp 0").error).toContain("Rp0");
    expect(parseRupiahText("").value).toBeNull();
  });

  it("nama produk ganda dikenali tanpa peduli kapital & spasi", async () => {
    const { findDuplicateProductName } = await import("@/domain/number-input");
    const products = [
      { id: "a", name: "Donat Gula" },
      { id: "b", name: "Risoles Mayo" },
    ];
    expect(findDuplicateProductName("  donat   GULA ", products)?.id).toBe("a");
    expect(findDuplicateProductName("Donat Gula", products, "a")).toBeUndefined();
    expect(findDuplicateProductName("Donat Keju", products)).toBeUndefined();
  });
});
