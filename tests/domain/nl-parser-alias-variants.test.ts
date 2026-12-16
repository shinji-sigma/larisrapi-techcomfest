import { describe, expect, it } from "vitest";
import { createSeedSnapshot } from "@/data/seed-data";
import { parseNaturalLanguageToDrafts } from "@/domain/nl-parser";

const seed = createSeedSnapshot("2026-12-15");
const parse = (text: string) =>
  parseNaturalLanguageToDrafts(text, "2026-12-17", seed.products, seed.records);

describe("alias produk lintas variasi penulisan (F-006)", () => {
  it.each([
    "Buat 20 donat kampung, terjual 15, dibagikan 2, dibuang 3",
    "Buat 20 DONAT KAMPUNG, terjual 15, dibagikan 2, dibuang 3",
    "Buat 20 donat   kampung, terjual 15, dibagikan 2, dibuang 3",
    "Buat 20 Donat Gula, terjual 15, dibagikan 2, dibuang 3",
  ])("%s → Donat Gula 20/15/2/3", (text) => {
    const [d] = parse(text);
    expect(d.matchedProductId).toBe("prod-donat");
    expect([d.producedQty, d.soldQty, d.sharedQty, d.wastedQty]).toEqual([20, 15, 2, 3]);
  });
});
