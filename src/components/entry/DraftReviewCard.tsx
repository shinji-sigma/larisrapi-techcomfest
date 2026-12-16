"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Clock,
  Flame,
  Loader2,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { formatRupiah } from "@/domain/formatting";
import {
  calculateEstimatedWasteCost,
  calculateRemainingQty,
} from "@/domain/stock-calculator";
import type { DraftRecordItem, Product } from "@/domain/types";

interface DraftReviewCardProps {
  draft: DraftRecordItem;
  products: Product[];
  onChange: (updated: DraftRecordItem) => void;
  onRemove: (tempId: string) => void;
  onQuickCreateProduct?: (name: string, tempId: string) => Promise<void>;
}

function parseIntOrNull(value: string): number | null {
  if (value.trim() === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return num;
}

export function DraftReviewCard({
  draft,
  products,
  onChange,
  onRemove,
  onQuickCreateProduct,
}: DraftReviewCardProps) {
  const [creatingProduct, setCreatingProduct] = useState(false);
  const matchedProduct = products.find((p) => p.id === draft.matchedProductId);
  const errors = draft.issues.filter((i) => i.severity === "error");
  const warnings = draft.issues.filter((i) => i.severity === "warning");

  const hasAllNumbers =
    draft.producedQty !== null &&
    draft.soldQty !== null &&
    draft.sharedQty !== null &&
    draft.wastedQty !== null;

  const remaining = hasAllNumbers
    ? calculateRemainingQty(
        draft.producedQty!,
        draft.soldQty!,
        draft.sharedQty!,
        draft.wastedQty!
      )
    : null;

  const wasteCost =
    matchedProduct && draft.wastedQty !== null && draft.wastedQty >= 0
      ? calculateEstimatedWasteCost(draft.wastedQty, matchedProduct.costPerUnit)
      : null;

  const hasSisanyaPhrase = /\bsisa(?:nya)?\b/i.test(draft.rawSegment);

  const updateField = <K extends keyof DraftRecordItem>(
    key: K,
    value: DraftRecordItem[K]
  ) => {
    onChange({
      ...draft,
      [key]: value,
      inferredFields: draft.inferredFields.filter((f) => f !== key),
    });
  };

  const assignRemainingTo = (target: "wastedQty" | "sharedQty" | "soldQty") => {
    if (remaining === null || remaining <= 0) return;
    const current = draft[target] ?? 0;
    onChange({
      ...draft,
      [target]: current + remaining,
      inferredFields: draft.inferredFields.filter((f) => f !== target),
    });
  };

  const hasOutflowError = errors.some(
    (e) => e.code === "OUTFLOW_EXCEEDS_PRODUCED"
  );

  const containerBorder =
    errors.length > 0
      ? "border-rose-300/90"
      : warnings.length > 0
        ? "border-amber-300/90"
        : "border-neutral-200/80";

  return (
    <div
      className={`animate-enter rounded-2xl border bg-white p-4 sm:p-5 transition-colors duration-200 ${containerBorder}`}
    >
      {/* Top Row: Status Validasi + Sumber Kalimat + Hapus */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            {errors.length > 0 ? (
              <span className="animate-pop inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200/80">
                <AlertCircle className="h-3 w-3" />
                {errors.length} perlu koreksi
              </span>
            ) : warnings.length > 0 ? (
              <span className="animate-pop inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200/80">
                <AlertTriangle className="h-3 w-3" />
                {warnings.length} catatan
              </span>
            ) : (
              <span className="animate-pop inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-800">
                <Check className="h-3 w-3 text-neutral-900" />
                Valid
              </span>
            )}

            {draft.inferredFields.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50/70 text-amber-800">
                <Sparkles className="h-3 w-3 text-amber-600" />
                {hasSisanyaPhrase
                  ? "Ada angka dari 'sisanya'"
                  : "Ada angka otomatis"}
              </span>
            )}
          </div>

          {draft.rawSegment && (
            <p className="text-xs text-neutral-500 truncate">
              &ldquo;{draft.rawSegment}&rdquo;
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => onRemove(draft.tempId)}
          className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 transition-colors active:scale-95 cursor-pointer"
          aria-label="Hapus baris draft"
          title="Hapus baris"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Input Produk + 4 Metrik Stok */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 mb-4">
        <div className="md:col-span-5">
          <label className="block text-[11px] font-medium text-neutral-500 mb-1.5">
            Produk
          </label>
          <select
            value={draft.matchedProductId ?? ""}
            onChange={(e) =>
              updateField("matchedProductId", e.target.value || null)
            }
            className={`w-full rounded-xl border px-3 py-2 text-sm bg-white transition-colors focus:outline-none focus:border-amber-700 ${
              !draft.matchedProductId
                ? "border-rose-400 text-rose-700 bg-rose-50/30"
                : "border-neutral-200/90 text-neutral-950"
            }`}
          >
            <option value="">Pilih produk...</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.costPerUnit !== null
                  ? ` · ${formatRupiah(p.costPerUnit)}`
                  : " · tanpa HPP"}
              </option>
            ))}
          </select>

          {!draft.matchedProductId &&
            draft.detectedProductName.trim() &&
            onQuickCreateProduct && (
              <button
                type="button"
                disabled={creatingProduct}
                onClick={async () => {
                  setCreatingProduct(true);
                  try {
                    await onQuickCreateProduct(
                      draft.detectedProductName.trim(),
                      draft.tempId
                    );
                  } finally {
                    setCreatingProduct(false);
                  }
                }}
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 hover:text-amber-950 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 px-2.5 py-1 rounded-lg transition-all active:scale-95 cursor-pointer disabled:opacity-50"
              >
                {creatingProduct ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Plus className="h-3 w-3" />
                )}
                {creatingProduct
                  ? "Membuat produk..."
                  : `Buat "${draft.detectedProductName.trim()}" dengan AI`}
              </button>
            )}
        </div>

        <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {(
            [
              { key: "producedQty", label: "Dibuat" },
              { key: "soldQty", label: "Terjual" },
              { key: "sharedQty", label: "Dibagikan" },
              { key: "wastedQty", label: "Terbuang" },
            ] as const
          ).map((field) => {
            const isInferred = draft.inferredFields.includes(field.key);
            const hasFieldError =
              errors.some((e) => e.field === field.key) ||
              (hasOutflowError && field.key !== "producedQty");
            const isFromSisanya =
              isInferred &&
              hasSisanyaPhrase &&
              (field.key === "wastedQty" ||
                field.key === "sharedQty" ||
                field.key === "soldQty") &&
              (draft[field.key] ?? 0) > 0;

            return (
              <div key={field.key}>
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <label className="text-[11px] font-medium text-neutral-500">
                    {field.label}
                  </label>
                  {isInferred && (
                    <span
                      className={`text-[10px] font-medium px-1.5 py-[1px] rounded ${
                        isFromSisanya
                          ? "bg-amber-100/90 text-amber-900"
                          : "bg-neutral-100 text-neutral-500"
                      }`}
                    >
                      {isFromSisanya ? "sisanya" : "auto"}
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={draft[field.key] ?? ""}
                  onChange={(e) =>
                    updateField(field.key, parseIntOrNull(e.target.value))
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-sm font-semibold tabular transition-colors focus:outline-none focus:border-amber-700 ${
                    hasFieldError
                      ? "border-rose-400 bg-rose-50/40 text-rose-800"
                      : isFromSisanya
                        ? "border-amber-300 bg-amber-50/35 text-neutral-950"
                        : "border-neutral-200/90 bg-white text-neutral-950"
                  }`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Bar Neraca Stok Real-time + Quick Fix */}
      <div className="rounded-xl bg-[#FBFBFD] border border-neutral-200/80 px-3.5 py-2.5 mb-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 tabular text-neutral-600">
          {remaining !== null ? (
            <>
              <span>
                Dibuat <strong className="text-neutral-900">{draft.producedQty}</strong>
              </span>
              <span className="text-neutral-300">−</span>
              <span>
                Keluar{" "}
                <strong className="text-neutral-900">
                  {(draft.soldQty ?? 0) +
                    (draft.sharedQty ?? 0) +
                    (draft.wastedQty ?? 0)}
                </strong>
              </span>
              <span className="text-neutral-300">=</span>
              <strong
                className={
                  remaining < 0
                    ? "text-rose-600"
                    : remaining === 0
                      ? "text-neutral-900"
                      : "text-amber-700"
                }
              >
                Sisa {remaining}
              </strong>
              {wasteCost !== null && (draft.wastedQty ?? 0) > 0 && (
                <>
                  <span className="text-neutral-300">·</span>
                  <span className="text-rose-700">
                    Biaya buang {formatRupiah(wasteCost)}
                  </span>
                </>
              )}
              {matchedProduct &&
                matchedProduct.costPerUnit === null &&
                (draft.wastedQty ?? 0) > 0 && (
                  <>
                    <span className="text-neutral-300">·</span>
                    <span className="text-neutral-400">tanpa HPP</span>
                  </>
                )}
            </>
          ) : (
            <span className="text-neutral-400">
              Lengkapi keempat angka untuk cek neraca stok.
            </span>
          )}
        </div>

        {remaining !== null && remaining > 0 && (
          <div className="w-full pt-2 mt-1 border-t border-neutral-200/70 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-amber-900">
              Pilih ke mana sisa{" "}
              <strong className="tabular">
                {remaining} {matchedProduct?.unit ?? "unit"}
              </strong>{" "}
              ini dicatat:
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => assignRemainingTo("wastedQty")}
                className="px-2.5 py-1 rounded-lg border border-rose-200/80 bg-rose-50/70 hover:bg-rose-100/70 text-rose-700 font-medium transition-all active:scale-95 tabular cursor-pointer"
              >
                +{remaining} Terbuang
              </button>
              <button
                type="button"
                onClick={() => assignRemainingTo("sharedQty")}
                className="px-2.5 py-1 rounded-lg border border-neutral-200/90 bg-white hover:bg-neutral-100 text-neutral-700 font-medium transition-all active:scale-95 tabular cursor-pointer"
              >
                +{remaining} Dibagikan
              </button>
              <button
                type="button"
                onClick={() => assignRemainingTo("soldQty")}
                className="px-2.5 py-1 rounded-lg border border-neutral-200/90 bg-white hover:bg-neutral-100 text-neutral-700 font-medium transition-all active:scale-95 tabular cursor-pointer"
              >
                +{remaining} Terjual
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Penanda Habis Sebelum Tutup + Catatan */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
        <div className="sm:col-span-5 flex items-center gap-3 flex-wrap">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draft.soldOutBeforeClose}
              onChange={(e) =>
                updateField("soldOutBeforeClose", e.target.checked)
              }
              className="h-3.5 w-3.5 rounded accent-amber-700"
            />
            <span className="inline-flex items-center gap-1">
              <Flame
                className={`h-3.5 w-3.5 transition-colors ${
                  draft.soldOutBeforeClose
                    ? "text-amber-600"
                    : "text-neutral-400"
                }`}
              />
              Habis sebelum tutup
            </span>
          </label>

          {draft.soldOutBeforeClose && (
            <label className="animate-pop inline-flex items-center gap-1 rounded-lg border border-neutral-200/90 bg-white px-2 py-1 text-xs text-neutral-700">
              <Clock className="h-3 w-3 text-neutral-400" />
              <input
                type="time"
                value={draft.soldOutTime ?? ""}
                onChange={(e) =>
                  updateField("soldOutTime", e.target.value || null)
                }
                className="bg-transparent focus:outline-none tabular"
                aria-label="Jam habis"
              />
            </label>
          )}
        </div>

        <div className="sm:col-span-7">
          <input
            type="text"
            value={draft.notes ?? ""}
            onChange={(e) => updateField("notes", e.target.value || null)}
            placeholder="Catatan singkat (opsional)"
            className="w-full rounded-xl border border-neutral-200/90 bg-white px-3 py-1.5 text-xs text-neutral-800 placeholder:text-neutral-400 focus:outline-none focus:border-amber-700 transition-colors"
          />
        </div>
      </div>

      {/* Daftar Pesan Validasi */}
      {draft.issues.length > 0 && (
        <div className="mt-3.5 space-y-1.5">
          {draft.issues.map((issue, idx) => (
            <div
              key={`${issue.code}-${idx}`}
              className={`animate-enter flex items-start gap-2 rounded-xl px-3 py-2 text-xs ${
                issue.severity === "error"
                  ? "bg-rose-50/80 text-rose-800 border border-rose-200/70"
                  : "bg-amber-50/70 text-amber-900 border border-amber-200/70"
              }`}
            >
              {issue.severity === "error" ? (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-rose-600" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
              )}
              <span>{issue.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
