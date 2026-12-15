import {
  calculateEstimatedWasteCost,
  resolveCostPerUnit,
} from "./stock-calculator";
import type {
  DailyRecord,
  Product,
  ProductionRecommendation,
} from "./types";

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvLine(cells: Array<string | number | boolean | null | undefined>): string {
  return cells.map(escapeCsvCell).join(",");
}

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
    "Sumber Input",
    "Catatan",
  ]);

  const rows = sorted.map((rec) => {
    const prod = productMap.get(rec.productId);
    const cost = resolveCostPerUnit(rec, prod);
    const wasteCost = calculateEstimatedWasteCost(rec.wastedQty, cost);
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
      rec.sourceType === "natural_language" ? "Bahasa Sehari-hari" : "Manual",
      rec.notes ?? "",
    ]);
  });

  // BOM UTF-8 agar Microsoft Excel Indonesia langsung membaca karakter & pemisah dengan benar
  return `\uFEFF${[header, ...rows].join("\r\n")}`;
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
      rec.reasonCode,
      estModal ?? "",
      userNote.trim(),
    ]);
  });

  return `\uFEFF${[header, ...body].join("\r\n")}`;
}
