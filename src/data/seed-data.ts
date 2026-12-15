import { addDays, getLocalDateString } from "@/domain/formatting";
import { calculateRemainingQty } from "@/domain/stock-calculator";
import type { AppDataSnapshot, DailyRecord, Product } from "@/domain/types";

export const APP_DATA_VERSION = 1;

export function createSeedSnapshot(
  anchorDate: string = getLocalDateString()
): AppDataSnapshot {
  const createdAt = new Date().toISOString();

  const products: Product[] = [
    {
      id: "prod-donat",
      name: "Donat Gula",
      aliases: ["donat", "donat kampung", "donat gula"],
      unit: "pcs",
      costPerUnit: 2500,
      sellingPrice: 5000,
      defaultBatchQty: 40,
      isActive: true,
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: "prod-risoles",
      name: "Risoles Mayo",
      aliases: ["risoles", "risol", "risol mayo", "risoles mayo"],
      unit: "pcs",
      costPerUnit: 3000,
      sellingPrice: 6000,
      defaultBatchQty: 30,
      isActive: true,
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: "prod-roti-cokelat",
      name: "Roti Cokelat",
      aliases: ["roti cokelat", "roti coklat", "cokelat", "coklat"],
      unit: "pcs",
      costPerUnit: 4200,
      sellingPrice: 8000,
      defaultBatchQty: 30,
      isActive: true,
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: "prod-lemper",
      name: "Lemper Ayam",
      aliases: ["lemper", "lemper ayam"],
      unit: "pcs",
      costPerUnit: null, // Sengaja null untuk mendemonstrasikan HPP opsional
      sellingPrice: 4500,
      defaultBatchQty: 25,
      isActive: true,
      createdAt,
      updatedAt: createdAt,
    },
  ];

  const productById = new Map(products.map((p) => [p.id, p]));

  interface SeedRow {
    offsetDays: number; // 0 = hari ini, -1 = kemarin, dst.
    productId: string;
    produced: number;
    sold: number;
    shared: number;
    wasted: number;
    soldOutBeforeClose?: boolean;
    soldOutTime?: string | null;
    sourceType?: "manual" | "natural_language";
    rawInputText?: string | null;
    notes?: string | null;
  }

  const rows: SeedRow[] = [
    // Hari -6
    { offsetDays: -6, productId: "prod-donat", produced: 40, sold: 35, shared: 2, wasted: 3 },
    { offsetDays: -6, productId: "prod-risoles", produced: 25, sold: 24, shared: 1, wasted: 0 },
    { offsetDays: -6, productId: "prod-roti-cokelat", produced: 30, sold: 24, shared: 2, wasted: 4 },
    { offsetDays: -6, productId: "prod-lemper", produced: 25, sold: 22, shared: 1, wasted: 2 },

    // Hari -5
    { offsetDays: -5, productId: "prod-donat", produced: 40, sold: 37, shared: 2, wasted: 1 },
    { offsetDays: -5, productId: "prod-risoles", produced: 28, sold: 28, shared: 0, wasted: 0, soldOutBeforeClose: true, soldOutTime: "15:10" },
    { offsetDays: -5, productId: "prod-roti-cokelat", produced: 30, sold: 23, shared: 1, wasted: 6 },
    { offsetDays: -5, productId: "prod-lemper", produced: 25, sold: 23, shared: 1, wasted: 1 },

    // Hari -4
    { offsetDays: -4, productId: "prod-donat", produced: 40, sold: 34, shared: 3, wasted: 3 },
    { offsetDays: -4, productId: "prod-risoles", produced: 30, sold: 29, shared: 1, wasted: 0 },
    { offsetDays: -4, productId: "prod-roti-cokelat", produced: 30, sold: 22, shared: 2, wasted: 6 },
    { offsetDays: -4, productId: "prod-lemper", produced: 25, sold: 21, shared: 2, wasted: 2 },

    // Hari -3
    { offsetDays: -3, productId: "prod-donat", produced: 40, sold: 36, shared: 2, wasted: 2 },
    { offsetDays: -3, productId: "prod-risoles", produced: 30, sold: 28, shared: 1, wasted: 1 },
    { offsetDays: -3, productId: "prod-roti-cokelat", produced: 30, sold: 24, shared: 1, wasted: 5 },
    { offsetDays: -3, productId: "prod-lemper", produced: 25, sold: 23, shared: 1, wasted: 1 },

    // Hari -2 (Risoles mulai sold out sebelum tutup, Roti Cokelat waste tinggi)
    { offsetDays: -2, productId: "prod-donat", produced: 40, sold: 35, shared: 3, wasted: 2 },
    { offsetDays: -2, productId: "prod-risoles", produced: 30, sold: 30, shared: 0, wasted: 0, soldOutBeforeClose: true, soldOutTime: "14:40", notes: "Ramai jam makan siang" },
    { offsetDays: -2, productId: "prod-roti-cokelat", produced: 30, sold: 21, shared: 2, wasted: 7, notes: "Hujan sore, sepi" },
    { offsetDays: -2, productId: "prod-lemper", produced: 25, sold: 22, shared: 1, wasted: 2 },

    // Hari -1 (Kemarin)
    { offsetDays: -1, productId: "prod-donat", produced: 40, sold: 34, shared: 2, wasted: 4 },
    { offsetDays: -1, productId: "prod-risoles", produced: 32, sold: 32, shared: 0, wasted: 0, soldOutBeforeClose: true, soldOutTime: "14:20", notes: "Banyak pembeli cari risoles sore hari" },
    { offsetDays: -1, productId: "prod-roti-cokelat", produced: 30, sold: 22, shared: 1, wasted: 7 },
    { offsetDays: -1, productId: "prod-lemper", produced: 25, sold: 23, shared: 1, wasted: 1 },

    // Hari 0 (Hari ini)
    {
      offsetDays: 0,
      productId: "prod-donat",
      produced: 40,
      sold: 31,
      shared: 4,
      wasted: 5,
      sourceType: "natural_language",
      rawInputText: "Buat 40 donat, terjual 31, dibagikan 4, sisanya dibuang",
      notes: "Sebagian dibagikan ke tetangga sekitar",
    },
    {
      offsetDays: 0,
      productId: "prod-risoles",
      produced: 34,
      sold: 34,
      shared: 0,
      wasted: 0,
      soldOutBeforeClose: true,
      soldOutTime: "14:15",
      sourceType: "natural_language",
      rawInputText: "Buat 34 risoles, terjual 34, habis sebelum tutup jam 14.15",
      notes: "Habis sebelum jam tutup 17:00",
    },
    {
      offsetDays: 0,
      productId: "prod-roti-cokelat",
      produced: 30,
      sold: 20,
      shared: 2,
      wasted: 8,
      sourceType: "manual",
      notes: "Stok terlalu banyak untuk hari biasa",
    },
    {
      offsetDays: 0,
      productId: "prod-lemper",
      produced: 25,
      sold: 21,
      shared: 2,
      wasted: 2,
      sourceType: "manual",
      notes: "Titip di etalase depan",
    },
  ];

  const records: DailyRecord[] = rows.map((row) => {
    const date = addDays(anchorDate, row.offsetDays);
    const prod = productById.get(row.productId);
    const remainingQty = calculateRemainingQty(
      row.produced,
      row.sold,
      row.shared,
      row.wasted
    );
    return {
      id: `rec-${date}-${row.productId}`,
      date,
      productId: row.productId,
      producedQty: row.produced,
      soldQty: row.sold,
      sharedQty: row.shared,
      wastedQty: row.wasted,
      remainingQty,
      soldOutBeforeClose: row.soldOutBeforeClose ?? false,
      soldOutTime: row.soldOutTime ?? null,
      costPerUnitSnapshot: prod?.costPerUnit ?? null,
      sourceType: row.sourceType ?? "manual",
      rawInputText: row.rawInputText ?? null,
      notes: row.notes ?? null,
      createdAt,
      updatedAt: createdAt,
    };
  });

  return {
    version: APP_DATA_VERSION,
    products,
    records,
    plans: [],
  };
}
