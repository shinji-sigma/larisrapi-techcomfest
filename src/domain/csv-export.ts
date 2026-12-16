import {
  calculateEstimatedSharedCost,
  calculateEstimatedWasteCost,
  resolveCostPerUnit,
} from "./stock-calculator";
import type {
  DailyRecord,
  Product,
  ProductionRecommendation,
  RecommendationReasonCode,
} from "./types";

/**
 * Pemisah kolom ";" mengikuti pengaturan regional Microsoft Excel Indonesia
 * (pemisah daftar ";" dan desimal ","), sehingga file langsung terbuka rapi
 * per kolom saat diklik dua kali. Google Sheets & LibreOffice mendeteksi ";"
 * secara otomatis.
 */
export const CSV_SEPARATOR = ";";

export type CsvCell = string | number | boolean | null | undefined;

export function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  let str: string;
  if (typeof value === "number") {
    // Desimal Indonesia memakai koma (30,7), bilangan bulat apa adanya
    str = Number.isInteger(value) ? String(value) : String(value).replace(".", ",");
  } else {
    str = String(value);
  }
  if (/[";\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsvLine(cells: CsvCell[]): string {
  return cells.map(escapeCsvCell).join(CSV_SEPARATOR);
}

/** Gabungkan baris menjadi dokumen CSV ber-BOM UTF-8 (aman untuk Excel). */
export function toCsvDocument(lines: string[]): string {
  return `\uFEFF${lines.join("\r\n")}`;
}

export const REASON_LABEL_ID: Record<RecommendationReasonCode, string> = {
  SOLD_OUT_BOOST: "Naikkan (sering habis awal)",
  HIGH_WASTE_REDUCE: "Turunkan (limbah tinggi)",
  STABLE_BUFFER: "Stabil (+5% buffer)",
  INSUFFICIENT_HISTORY: "Data belum cukup",
};

export function buildRecordsCsv(
  records: DailyRecord[],
  products: Product[]
): string {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const sorted = [...records].sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    const nameA = productMap.get(a.productId)?.name ?? "";
    const nameB = productMap.get(b.productId)?.name ?? "";
    return nameA.localeCompare(nameB, "id");
  });

  const header = toCsvLine([
    "Tanggal",
    "Produk",
    "Satuan",
    "Dibuat",
    "Terjual",
    "Dibagikan",
    "Terbuang",
    "Sisa",
    "Habis Sebelum Tutup",
    "Jam Habis",
    "Biaya Per Unit (Rp)",
    "Est. Biaya Terbuang (Rp)",
    "Est. Biaya Dibagikan (Rp)",
    "Sumber Input",
    "Catatan",
  ]);

  const rows = sorted.map((rec) => {
    const prod = productMap.get(rec.productId);
    const cost = resolveCostPerUnit(rec, prod);
    const wasteCost = calculateEstimatedWasteCost(rec.wastedQty, cost);
    const sharedCost = calculateEstimatedSharedCost(rec.sharedQty, cost);
    return toCsvLine([
      rec.date,
      prod?.name ?? "Produk Terhapus",
      prod?.unit ?? "pcs",
      rec.producedQty,
      rec.soldQty,
      rec.sharedQty,
      rec.wastedQty,
      rec.remainingQty,
      rec.soldOutBeforeClose ? "Ya" : "Tidak",
      rec.soldOutTime ?? "",
      cost ?? "",
      wasteCost ?? "",
      sharedCost ?? "",
      rec.sourceType === "natural_language" ? "Bahasa Sehari-hari" : "Manual",
      rec.notes ?? "",
    ]);
  });

  // BOM UTF-8 agar Microsoft Excel Indonesia langsung membaca karakter & pemisah dengan benar
  return toCsvDocument([header, ...rows]);
}

export interface PlanExportRow {
  recommendation: ProductionRecommendation;
  plannedQty: number;
  userNote: string;
  costPerUnit: number | null;
}

export function buildProductionPlanCsv(
  targetDate: string,
  rows: PlanExportRow[]
): string {
  const header = toCsvLine([
    "Tanggal Rencana",
    "Produk",
    "Satuan",
    "WMA Terjual (7 hr)",
    "Saran Acuan Sistem",
    "Target Final Anda",
    "Selisih",
    "Status Alasan",
    "Est. Modal (Rp)",
    "Catatan Penyesuaian",
  ]);

  const body = rows.map((row) => {
    const { recommendation: rec, plannedQty, userNote, costPerUnit } = row;
    const estModal = costPerUnit !== null ? plannedQty * costPerUnit : null;
    return toCsvLine([
      targetDate,
      rec.productName,
      rec.unit,
      rec.baselineDemand,
      rec.recommendedQty,
      plannedQty,
      plannedQty - rec.recommendedQty,
      REASON_LABEL_ID[rec.reasonCode] ?? rec.reasonCode,
      estModal ?? "",
      userNote.trim(),
    ]);
  });

  return toCsvDocument([header, ...body]);
}
