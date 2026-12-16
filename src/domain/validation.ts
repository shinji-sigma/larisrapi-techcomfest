import { calculateRemainingQty } from "./stock-calculator";
import type {
  DailyRecord,
  DraftRecordItem,
  DraftValidationIssue,
  Product,
} from "./types";

function isValidNonNegInt(value: number | null): value is number {
  return (
    value !== null &&
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0
  );
}

export interface ValidateDraftContext {
  products: Product[];
  existingRecords: DailyRecord[];
  siblingDrafts?: DraftRecordItem[];
}

export function validateDraftItem(
  draft: DraftRecordItem,
  context: ValidateDraftContext
): DraftValidationIssue[] {
  const issues: DraftValidationIssue[] = [];

  // 1. Validasi produk
  const matchedProduct = draft.matchedProductId
    ? context.products.find((p) => p.id === draft.matchedProductId)
    : undefined;

  if (!matchedProduct) {
    issues.push({
      field: "productId",
      severity: "error",
      code: "PRODUCT_REQUIRED",
      message: draft.detectedProductName
        ? `Produk "${draft.detectedProductName}" belum cocok dengan daftar produk. Pilih produk yang sesuai.`
        : "Pilih produk terlebih dahulu.",
    });
  }

  // Cek duplikat produk dalam batch draft yang sama
  if (matchedProduct && context.siblingDrafts) {
    const duplicateInBatch = context.siblingDrafts.some(
      (other) =>
        other.tempId !== draft.tempId &&
        other.date === draft.date &&
        other.matchedProductId === matchedProduct.id
    );
    if (duplicateInBatch) {
      issues.push({
        field: "productId",
        severity: "error",
        code: "DUPLICATE_IN_BATCH",
        message: `Produk "${matchedProduct.name}" muncul lebih dari sekali pada draft tanggal ini. Gabungkan atau hapus salah satu.`,
      });
    }
  }

  // 2. Validasi angka non-negatif & integer
  const numericChecks: Array<{
    field: "producedQty" | "soldQty" | "sharedQty" | "wastedQty";
    label: string;
    value: number | null;
  }> = [
    { field: "producedQty", label: "Jumlah dibuat", value: draft.producedQty },
    { field: "soldQty", label: "Jumlah terjual", value: draft.soldQty },
    { field: "sharedQty", label: "Jumlah dibagikan", value: draft.sharedQty },
    { field: "wastedQty", label: "Jumlah terbuang", value: draft.wastedQty },
  ];

  let allNumericValid = true;
  for (const check of numericChecks) {
    if (check.value === null) {
      allNumericValid = false;
      issues.push({
        field: check.field,
        severity: "error",
        code: "MISSING_NUMBER",
        message: `${check.label} wajib diisi (isi 0 jika tidak ada).`,
      });
    } else if (!isValidNonNegInt(check.value)) {
      allNumericValid = false;
      const isDecimal =
        Number.isFinite(check.value) &&
        check.value >= 0 &&
        !Number.isInteger(check.value);
      issues.push({
        field: check.field,
        severity: "error",
        code: "INVALID_NUMBER",
        message: isDecimal
          ? `${check.label} tidak boleh desimal (${String(check.value).replace(".", ",")}). Hitung per biji/pcs dengan bilangan bulat.`
          : `${check.label} harus berupa bilangan bulat 0 atau lebih.`,
      });
    }
  }

  // 3. Validasi neraca stok deterministik
  const unitLabel = matchedProduct?.unit?.trim() || "unit";
  if (allNumericValid) {
    const produced = draft.producedQty as number;
    const sold = draft.soldQty as number;
    const shared = draft.sharedQty as number;
    const wasted = draft.wastedQty as number;
    const totalOut = sold + shared + wasted;
    const remaining = calculateRemainingQty(produced, sold, shared, wasted);

    if (totalOut > produced) {
      issues.push({
        field: "general",
        severity: "error",
        code: "OUTFLOW_EXCEEDS_PRODUCED",
        message: `Total keluar ${totalOut} (${sold} terjual + ${shared} dibagikan + ${wasted} terbuang) melebihi jumlah dibuat ${produced}. Kurangi angka keluar atau perbaiki jumlah dibuat.`,
      });
    }

    if (produced === 0 && totalOut === 0) {
      issues.push({
        field: "producedQty",
        severity: "error",
        code: "ALL_ZERO",
        message:
          "Semua angka 0, jadi tidak ada yang dicatat. Hapus baris ini bila produk tidak dibuat hari ini.",
      });
    }

    if (draft.soldOutBeforeClose && produced === 0) {
      issues.push({
        field: "soldOutBeforeClose",
        severity: "error",
        code: "SOLD_OUT_ZERO_PRODUCED",
        message:
          "Tidak bisa menandai 'Stok habis sebelum tutup' jika jumlah dibuat adalah 0.",
      });
    }

    if (draft.soldOutBeforeClose && remaining > 0) {
      issues.push({
        field: "soldOutBeforeClose",
        severity: "error",
        code: "SOLD_OUT_WITH_REMAINING",
        message: `Masih ada sisa ${remaining} ${unitLabel}, sehingga tidak konsisten dengan penanda 'Stok habis sebelum tutup'.`,
      });
    }

    // Warnings (non-blocking, meminta perhatian pengguna)
    if (draft.soldOutBeforeClose && wasted > 0 && remaining === 0) {
      issues.push({
        field: "soldOutBeforeClose",
        severity: "warning",
        code: "SOLD_OUT_WITH_WASTE",
        message: `Ada ${wasted} ${unitLabel} terbuang meski ditandai habis sebelum tutup. Pastikan memang ada barang rusak sebelum stok habis.`,
      });
    }

    if (produced > 0 && remaining > 0 && !draft.soldOutBeforeClose) {
      issues.push({
        field: "general",
        severity: "warning",
        code: "UNCLASSIFIED_REMAINING",
        message: `Masih tersisa ${remaining} ${unitLabel} yang belum masuk terjual, dibagikan, atau terbuang. Jika memang masih disimpan/tersisa di etalase, Anda tetap boleh menyimpan.`,
      });
    }
  }

  // 4. Warning jika catatan di tanggal + produk tersebut sudah ada
  if (matchedProduct) {
    const existing = context.existingRecords.find(
      (r) => r.date === draft.date && r.productId === matchedProduct.id
    );
    if (existing) {
      issues.push({
        field: "general",
        severity: "warning",
        code: "OVERWRITE_EXISTING_RECORD",
        message: `Catatan untuk ${matchedProduct.name} pada ${draft.date} sudah ada (dibuat ${existing.producedQty}, terjual ${existing.soldQty}). Menyimpan akan memperbarui data tersebut.`,
      });
    }
  }

  return issues;
}

export function revalidateDraftBatch(
  drafts: DraftRecordItem[],
  products: Product[],
  existingRecords: DailyRecord[]
): DraftRecordItem[] {
  return drafts.map((draft) => ({
    ...draft,
    issues: validateDraftItem(draft, {
      products,
      existingRecords,
      siblingDrafts: drafts,
    }),
  }));
}

export function hasBlockingErrors(drafts: DraftRecordItem[]): boolean {
  return drafts.some((d) => d.issues.some((i) => i.severity === "error"));
}

export function hasWarnings(drafts: DraftRecordItem[]): boolean {
  return drafts.some((d) => d.issues.some((i) => i.severity === "warning"));
}

export function convertDraftToRecord(
  draft: DraftRecordItem,
  products: Product[],
  existingRecord?: DailyRecord
): DailyRecord {
  const product = products.find((p) => p.id === draft.matchedProductId);
  if (!product) {
    throw new Error("Tidak dapat menyimpan draft tanpa produk yang valid.");
  }

  const producedQty = draft.producedQty ?? 0;
  const soldQty = draft.soldQty ?? 0;
  const sharedQty = draft.sharedQty ?? 0;
  const wastedQty = draft.wastedQty ?? 0;
  const remainingQty = calculateRemainingQty(
    producedQty,
    soldQty,
    sharedQty,
    wastedQty
  );

  if (remainingQty < 0) {
    throw new Error("Neraca stok tidak valid: total keluar melebihi dibuat.");
  }

  const now = new Date().toISOString();
  return {
    id: existingRecord?.id ?? `rec-${draft.date}-${product.id}`,
    date: draft.date,
    productId: product.id,
    producedQty,
    soldQty,
    sharedQty,
    wastedQty,
    remainingQty,
    soldOutBeforeClose: draft.soldOutBeforeClose,
    soldOutTime: draft.soldOutBeforeClose ? draft.soldOutTime : null,
    costPerUnitSnapshot: product.costPerUnit,
    sourceType: draft.sourceType,
    rawInputText: draft.rawSegment.trim() || null,
    notes: draft.notes?.trim() || null,
    createdAt: existingRecord?.createdAt ?? now,
    updatedAt: now,
  };
}
