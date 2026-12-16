import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import { buildStoreAiContext } from "@/domain/ai-context";
import { answerQuestionFromContext } from "@/domain/ai-chat-fallback";

const seed = createSeedSnapshot("2026-12-16");
const context = buildStoreAiContext("2026-12-16", 7, seed.products, seed.records);
const ask = (q: string) =>
  answerQuestionFromContext(q, context, seed.products)?.replace(/ /g, " ") ?? null;

describe("jawaban cadangan Tanya AI", () => {
  it("total Donat Gula dibuat & omzet", () => {
    const a = ask("Berapa total Donat Gula yang dibuat dan omzetnya 7 hari terakhir?");
    expect(a).toContain("Donat Gula");
    expect(a).toContain("Dibuat: 280 pcs");
    expect(a).toContain("Rp 1.210.000");
    expect(a).not.toContain("Terbuang");
  });

  it("laba kotor toko + catatan HPP", () => {
    const a = ask("Berapa total omzet dan laba kotor 7 hari terakhir?");
    expect(a).toContain("Rp 4.385.500");
    expect(a).toContain("Rp 1.812.800");
    expect(a).toContain("Rp 1.479.000");
    expect(a).toContain("Lemper Ayam");
  });

  it("Lemper Ayam tanpa HPP tidak menyamakan omzet dengan laba", () => {
    const a = ask("Berapa laba kotor Lemper Ayam minggu ini?");
    expect(a).toContain("belum bisa dihitung");
    expect(a).not.toMatch(/Laba kotor estimasi/);
  });

  it("produk paling rugi terbuang", () => {
    const a = ask("Produk mana yang paling bikin rugi terbuang minggu ini?");
    expect(a).toContain("Roti Cokelat — 43 unit");
    expect(a).toContain("Rp 180.600");
  });

  it("biaya dibagikan", () => {
    expect(ask("Berapa biaya dibagikan 7 hari terakhir?")).toContain("Rp 100.200");
  });

  it("pertanyaan tanpa maksud dikenali dikembalikan null", () => {
    expect(ask("Halo, apa kabar?")).toBeNull();
  });
});

describe("akhiran percakapan", () => {
  it("'labanya' dan 'habiskah' tetap dikenali", () => {
    expect(ask("Risol labanya berapa?")).toContain("Laba kotor estimasi");
    expect(ask("Risol sering habiskah?")).toContain("Habis sebelum tutup");
  });
});
