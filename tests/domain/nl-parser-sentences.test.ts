import { describe, expect, it } from "vitest";
import {
  parseNaturalLanguageToDrafts,
  splitNaturalLanguageInput,
} from "@/domain/nl-parser";
import { createSeedSnapshot } from "@/data/seed-data";

const { products } = createSeedSnapshot();
const byName = (drafts: ReturnType<typeof parseNaturalLanguageToDrafts>) =>
  Object.fromEntries(
    drafts.map((d) => [
      products.find((p) => p.id === d.matchedProductId)?.name ?? d.detectedProductName,
      d,
    ])
  );

describe("parser lokal per kalimat", () => {
  it("memisah kalimat tanpa memotong angka ribuan/desimal", () => {
    expect(
      splitNaturalLanguageInput("Buat 1.000 donat, terjual 10,5. Risol 30 habis.")
    ).toEqual(["Buat 1.000 donat, terjual 10,5", "Risol 30 habis"]);
  });

  it("cerita WA dua produk dalam satu paragraf jadi 2 baris yang benar", () => {
    const drafts = parseNaturalLanguageToDrafts(
      "Pagi bikin donat 4 lusin, laku 35, 5 buat tetangga, sisanya udah keras dibuang. Risol bikin 30 ludes jam 2 siang karena ramai makan siang.",
      "2026-12-17",
      products,
      []
    );
    expect(drafts).toHaveLength(2);
    const map = byName(drafts);
    const donat = map["Donat Gula"];
    expect([donat.producedQty, donat.soldQty, donat.sharedQty, donat.wastedQty]).toEqual([48, 35, 5, 8]);
    expect(donat.soldOutTime).toBeNull();
    const risol = map["Risoles Mayo"];
    expect([risol.producedQty, risol.soldQty]).toEqual([30, 30]);
    expect(risol.soldOutTime).toBe("14:00");
  });

  it("kalimat lanjutan tanpa nama produk digabung ke kalimat sebelumnya", () => {
    const drafts = parseNaturalLanguageToDrafts(
      "Buat 40 donat. Terjual 31. Sisanya dibuang.",
      "2026-12-17",
      products,
      []
    );
    expect(drafts).toHaveLength(1);
    expect([drafts[0].producedQty, drafts[0].soldQty, drafts[0].wastedQty]).toEqual([40, 31, 9]);
  });

  it("kalimat samar tanpa produk & angka menghasilkan 0 draft", () => {
    expect(
      parseNaturalLanguageToDrafts("Hari ini ramai banget", "2026-12-17", products, [])
    ).toHaveLength(0);
  });
});

describe("parser lokal: varian & kata habis", () => {
  it("varian rasa tidak dicocokkan ke produk yang ada", () => {
    const drafts = parseNaturalLanguageToDrafts(
      "Buat 15 donat keju terjual 12. Puding coklat bikin 10 laku 8.",
      "2026-12-17",
      products,
      []
    );
    expect(drafts.map((d) => [d.matchedProductId, d.detectedProductName])).toEqual([
      [null, "donat keju"],
      [null, "puding coklat"],
    ]);
  });

  it("nama/alias produk yang lengkap tetap cocok", () => {
    const drafts = parseNaturalLanguageToDrafts(
      "Roti coklat bikin 30 laku 25. Donat gula 40 laku 40. Lemper ayam 25 laku 20.",
      "2026-12-17",
      products,
      []
    );
    expect(drafts.map((d) => d.matchedProductId)).toEqual([
      "prod-roti-cokelat",
      "prod-donat",
      "prod-lemper",
    ]);
  });

  it("'Risol 30 habis jam 14.30' berarti terjual 30 habis 14:30", () => {
    const [risol] = parseNaturalLanguageToDrafts(
      "Risol 30 habis jam 14.30",
      "2026-12-17",
      products,
      []
    );
    expect([risol.producedQty, risol.soldQty, risol.soldOutTime]).toEqual([30, 30, "14:30"]);
  });
});
