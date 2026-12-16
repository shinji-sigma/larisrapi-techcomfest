"use client";

import React, { useRef, useState } from "react";
import {
  Camera,
  Check,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  Type,
  X,
} from "lucide-react";
import { NumericInput } from "@/components/ui/NumericInput";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import {
  convertProductDraftToProduct,
  type ProductDraftItem,
} from "@/domain/product-import";
import type { Product } from "@/domain/types";

interface AiProductImporterProps {
  existingProducts: Product[];
  onSaveProducts: (products: Product[]) => void;
}

function readFileAsBase64Image(
  file: File
): Promise<{ mimeType: "image/jpeg" | "image/png" | "image/webp"; base64: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar"));
    reader.onload = () => {
      const dataUrl = String(reader.result ?? "");
      const img = new Image();
      img.onerror = () => reject(new Error("Gambar tidak valid"));
      img.onload = () => {
        // Resize ringan maks 1280px agar upload foto HP cepat & hemat bandwidth
        const maxDim = 1280;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas tidak tersedia"));
          return;
        }
        // Isi latar putih agar PNG transparan tidak berubah menjadi hitam saat dikonversi ke JPEG
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL("image/jpeg", 0.82);
        const base64 = compressedUrl.split(",")[1] ?? "";
        resolve({
          mimeType: "image/jpeg",
          base64,
          previewUrl: compressedUrl,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

interface EditableProductDraft extends ProductDraftItem {
  aliasesText: string;
}

export function AiProductImporter({
  existingProducts,
  onSaveProducts,
}: AiProductImporterProps) {
  const [tab, setTab] = useState<"text" | "image" | "table">("text");
  const [textInput, setTextInput] = useState("");
  const [selectedImage, setSelectedImage] = useState<{
    name: string;
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    base64: string;
    previewUrl: string;
  } | null>(null);
  const [selectedTable, setSelectedTable] = useState<{
    name: string;
    csvText: string;
    rowCount: number;
    truncated: boolean;
  } | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [engineLabel, setEngineLabel] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<EditableProductDraft[]>([]);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const tableInputRef = useRef<HTMLInputElement | null>(null);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    try {
      const processed = await readFileAsBase64Image(file);
      setSelectedImage({
        name: file.name,
        ...processed,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat gambar.");
    }
  };

  const handleTablePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    try {
      const lower = file.name.toLowerCase();
      let csvText = "";
      if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
        csvText = await file.text();
      } else {
        const buffer = await file.arrayBuffer();
        // Muat parser Excel hanya saat dibutuhkan agar halaman tetap ringan
        const XLSX = await import("xlsx");
        const workbook = XLSX.read(buffer, { type: "array" });
        const firstSheet = workbook.SheetNames[0];
        if (!firstSheet) throw new Error("Sheet Excel kosong.");
        csvText = XLSX.utils.sheet_to_csv(workbook.Sheets[firstSheet]);
      }

      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) {
        throw new Error("File CSV/Excel tidak memiliki isi.");
      }

      // Batasi 80 baris pertama dan 38.000 karakter agar respons AI cepat & stabil
      const slicedLines = lines.slice(0, 80);
      let trimmedCsv = slicedLines.join("\n");
      let truncated = lines.length > 80;
      if (trimmedCsv.length > 38000) {
        trimmedCsv = trimmedCsv.slice(0, 38000);
        truncated = true;
      }
      setSelectedTable({
        name: file.name,
        csvText: trimmedCsv,
        rowCount: lines.length,
        truncated,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal membaca file CSV/Excel."
      );
    }
  };

  const handleGenerate = async () => {
    setError(null);
    setAiSummary(null);
    setLoading(true);

    try {
      const payload =
        tab === "text"
          ? { mode: "text", text: textInput, existingProducts }
          : tab === "image"
            ? {
                mode: "image",
                imageMimeType: selectedImage?.mimeType,
                imageBase64: selectedImage?.base64,
                existingProducts,
              }
            : {
                mode: "table",
                text: selectedTable?.csvText,
                fileName: selectedTable?.name,
                existingProducts,
              };

      const res = await fetch("/api/ai-products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const rawText = await res.text();
      let data: {
        error?: string;
        engine?: string;
        mode?: string;
        aiSummary?: string;
        drafts?: ProductDraftItem[];
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        // Respons non-JSON (mis. halaman error reverse proxy 413/502/503)
      }

      if (!res.ok) {
        if (data.error) {
          throw new Error(data.error);
        }
        if (res.status === 413) {
          throw new Error("Ukuran foto/file terlalu besar. Coba file yang lebih kecil.");
        }
        if (res.status === 429) {
          throw new Error(
            "Server AI sedang sibuk (batas permintaan). Tunggu beberapa detik lalu coba lagi."
          );
        }
        throw new Error(
          `Gagal memproses produk dengan AI (HTTP ${res.status}). Coba ulangi beberapa saat lagi.`
        );
      }

      setDrafts(
        (data.drafts ?? []).map((d) => ({
          ...d,
          aliasesText: d.aliases.join(", "),
        }))
      );
      setAiSummary(data.aiSummary ?? null);
      setEngineLabel(data.engine ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  };

  const updateDraft = (
    tempId: string,
    patch: Partial<EditableProductDraft>
  ) => {
    setDrafts((prev) =>
      prev.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d))
    );
  };

  const removeDraft = (tempId: string) => {
    setDrafts((prev) => prev.filter((d) => d.tempId !== tempId));
  };

  const isDraftNumberInvalid = (d: EditableProductDraft) =>
    (d.costPerUnit !== null && !Number.isFinite(d.costPerUnit)) ||
    (d.sellingPrice !== null && !Number.isFinite(d.sellingPrice)) ||
    !Number.isInteger(d.defaultBatchQty) ||
    d.defaultBatchQty < 0;
  const hasInvalidDraftNumbers = drafts.some(isDraftNumberInvalid);

  const handleConfirmSave = () => {
    if (hasInvalidDraftNumbers) return;
    const valid = drafts.filter((d) => d.name.trim().length > 0);
    if (valid.length === 0) return;
    const finalized = valid.map((d) => {
      const parsedAliases = Array.from(
        new Set(
          d.aliasesText
            .split(",")
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean)
        )
      );
      return convertProductDraftToProduct(
        {
          tempId: d.tempId,
          name: d.name,
          aliases: parsedAliases,
          unit: d.unit,
          costPerUnit: d.costPerUnit,
          sellingPrice: d.sellingPrice,
          defaultBatchQty: d.defaultBatchQty,
          existingProductId: d.existingProductId,
        },
        existingProducts
      );
    });
    onSaveProducts(finalized);
    setDrafts([]);
    setAiSummary(null);
    setTextInput("");
    setSelectedImage(null);
    setSelectedTable(null);
  };

  const canGenerate =
    !loading &&
    ((tab === "text" && textInput.trim().length > 0) ||
      (tab === "image" && selectedImage !== null) ||
      (tab === "table" && selectedTable !== null));

  return (
    <section className="rounded-2xl border border-neutral-200/80 bg-white p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="h-7 w-7 rounded-lg bg-brand-50 border border-brand-200/80 text-brand-700 flex items-center justify-center">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-neutral-950">
              Tambah Produk Otomatis dengan AI
            </h2>
            <p className="text-[11px] text-neutral-500">
              Cukup ketik 1 kata, unggah foto daftar harga/barang, atau file
              CSV/Excel — alias parser dibuat otomatis.
            </p>
          </div>
        </div>

        <SegmentedControl
          size="sm"
          value={tab}
          onChange={(v) => {
            setTab(v);
            setError(null);
          }}
          options={[
            {
              value: "text",
              label: "1 Kata / Teks",
              icon: <Type className="h-3 w-3" />,
            },
            {
              value: "image",
              label: "Foto",
              icon: <Camera className="h-3 w-3" />,
            },
            {
              value: "table",
              label: "CSV / Excel",
              icon: <FileSpreadsheet className="h-3 w-3" />,
            },
          ]}
        />
      </div>

      {/* Mode 1: Teks / 1 Kata */}
      {tab === "text" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: "Contoh 1 kata: Baygon", text: "baygon" },
              {
                label: "Daftar jajanan + harga",
                text: "pastel ayam 5rb modal 2500, onde-onde 4rb, puding coklat 6rb",
              },
            ].map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => setTextInput(ex.text)}
                className="text-[11px] px-2.5 py-1 rounded-lg border border-neutral-200/80 bg-[#f7f3ea] hover:bg-neutral-100 text-neutral-600 hover:text-neutral-950 font-medium transition-all active:scale-95 cursor-pointer"
              >
                {ex.label}
              </button>
            ))}
          </div>

          <textarea
            rows={2}
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Ketik 1 kata (mis. baygon) atau daftar produk & harga (mis. pastel 5rb modal 2500, lemper 4500)..."
            className="w-full rounded-xl border border-neutral-200/90 bg-[#f7f3ea] focus:bg-white px-3.5 py-2.5 text-sm text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:border-brand-600 transition-colors"
          />
        </div>
      )}

      {/* Mode 2: Foto */}
      {tab === "image" && (
        <div className="space-y-3">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleImagePick}
            className="hidden"
          />

          {selectedImage ? (
            <div className="rounded-xl border border-neutral-200/80 bg-[#f7f3ea] p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selectedImage.previewUrl}
                  alt={selectedImage.name}
                  className="h-14 w-14 rounded-lg object-cover border border-neutral-200 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-neutral-900 truncate">
                    {selectedImage.name}
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    Siap dibaca oleh Gemini Vision
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedImage(null)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-200/60 cursor-pointer"
                aria-label="Hapus foto"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="w-full rounded-xl border border-dashed border-neutral-300 bg-[#f7f3ea] hover:bg-neutral-100/70 py-7 px-4 text-center space-y-1.5 transition-colors cursor-pointer"
            >
              <Camera className="h-5 w-5 text-neutral-400 mx-auto" />
              <p className="text-xs font-medium text-neutral-700">
                Pilih foto daftar harga, menu, nota, atau produk
              </p>
              <p className="text-[11px] text-neutral-400">
                JPG, PNG, atau WEBP (otomatis dikompres)
              </p>
            </button>
          )}
        </div>
      )}

      {/* Mode 3: CSV / Excel */}
      {tab === "table" && (
        <div className="space-y-3">
          <input
            ref={tableInputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={handleTablePick}
            className="hidden"
          />

          {selectedTable ? (
            <div className="rounded-xl border border-neutral-200/80 bg-[#f7f3ea] p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-10 w-10 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="h-5 w-5 text-brand-700" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-neutral-900 truncate">
                    {selectedTable.name}
                  </p>
                  <p className="text-[11px] text-neutral-500 tabular">
                    {selectedTable.truncated
                      ? `Menampilkan 80 dari ${selectedTable.rowCount} baris · siap dipetakan AI`
                      : `${selectedTable.rowCount} baris terbaca · siap dipetakan AI`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTable(null)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-200/60 cursor-pointer"
                aria-label="Hapus file"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => tableInputRef.current?.click()}
              className="w-full rounded-xl border border-dashed border-neutral-300 bg-[#f7f3ea] hover:bg-neutral-100/70 py-7 px-4 text-center space-y-1.5 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="h-5 w-5 text-neutral-400 mx-auto" />
              <p className="text-xs font-medium text-neutral-700">
                Unggah file CSV atau Excel (.xlsx / .xls)
              </p>
              <p className="text-[11px] text-neutral-400">
                Format kolom bebas — AI otomatis mengenali nama, satuan, HPP, &
                harga jual
              </p>
            </button>
          )}
        </div>
      )}

      {/* Tombol Eksekusi AI */}
      <div className="flex items-center justify-between gap-3">
        {error ? (
          <p className="text-xs text-rose-600">{error}</p>
        ) : (
          <span className="text-[11px] text-neutral-400">
            Produk hasil AI selalu bisa Anda periksa sebelum disimpan ke daftar.
          </span>
        )}
        <button
          type="button"
          onClick={handleGenerate}
          disabled={!canGenerate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:bg-neutral-200 disabled:text-neutral-400 text-white text-xs font-medium transition-all active:scale-95 cursor-pointer disabled:cursor-not-allowed shrink-0"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {loading ? "Memproses AI..." : "Buat Daftar Produk"}
        </button>
      </div>

      {/* Penjelasan 1 Kalimat AI + Pratinjau Draft Produk */}
      {aiSummary && (
        <div className="animate-enter rounded-xl border border-brand-200/80 bg-brand-50/50 px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs text-brand-950">
          <div className="flex items-start gap-2">
            <Sparkles className="h-3.5 w-3.5 text-brand-600 shrink-0 mt-0.5" />
            <span>{aiSummary}</span>
          </div>
          {engineLabel && (
            <span className="text-[10px] text-brand-700/80 shrink-0">
              {engineLabel}
            </span>
          )}
        </div>
      )}

      {drafts.length > 0 && (
        <div className="animate-enter space-y-3 pt-2 border-t border-neutral-200/80">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-neutral-900 tabular">
              Pratinjau {drafts.length} produk siap disimpan
            </p>
            <button
              type="button"
              onClick={() => {
                setDrafts([]);
                setAiSummary(null);
              }}
              className="text-xs text-neutral-500 hover:text-neutral-900 cursor-pointer"
            >
              Batal
            </button>
          </div>

          <div className="space-y-2.5">
            {drafts.map((item) => (
              <div
                key={item.tempId}
                className="rounded-xl border border-neutral-200/80 bg-[#f7f3ea] p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) =>
                        updateDraft(item.tempId, { name: e.target.value })
                      }
                      className="font-semibold text-sm text-neutral-950 bg-white border border-neutral-200/90 rounded-lg px-2.5 py-1 flex-1 min-w-[140px] focus:outline-none focus:border-brand-600"
                    />
                    {item.existingProductId && (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-amber-100 text-amber-900 shrink-0">
                        Perbarui produk ada
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeDraft(item.tempId)}
                    className="p-1 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    aria-label="Hapus draft produk"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <label className="block text-[10px] text-neutral-500 mb-0.5">
                      Satuan
                    </label>
                    <input
                      type="text"
                      value={item.unit}
                      onChange={(e) =>
                        updateDraft(item.tempId, { unit: e.target.value })
                      }
                      className="w-full rounded-lg border border-neutral-200/90 bg-white px-2 py-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-neutral-500 mb-0.5">
                      Acuan / hari
                    </label>
                    <NumericInput
                      ariaLabel={`Acuan per hari ${item.name}`}
                      value={item.defaultBatchQty}
                      requireInteger
                      showError
                      onChange={(next) =>
                        updateDraft(item.tempId, {
                          defaultBatchQty: next ?? Number.NaN,
                        })
                      }
                      className="w-full rounded-lg border border-neutral-200/90 bg-white px-2 py-1 text-xs tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-neutral-500 mb-0.5">
                      HPP (Rp · opsional)
                    </label>
                    <NumericInput
                      kind="rupiah"
                      ariaLabel={`HPP ${item.name}`}
                      value={item.costPerUnit}
                      placeholder="—"
                      showError
                      onChange={(next) =>
                        updateDraft(item.tempId, { costPerUnit: next })
                      }
                      className="w-full rounded-lg border border-neutral-200/90 bg-white px-2 py-1 text-xs tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-neutral-500 mb-0.5">
                      Harga jual (Rp)
                    </label>
                    <NumericInput
                      kind="rupiah"
                      ariaLabel={`Harga jual ${item.name}`}
                      value={item.sellingPrice}
                      placeholder="—"
                      showError
                      onChange={(next) =>
                        updateDraft(item.tempId, { sellingPrice: next })
                      }
                      className="w-full rounded-lg border border-neutral-200/90 bg-white px-2 py-1 text-xs tabular"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-neutral-500 mb-0.5">
                    Alias parser otomatis (pisah koma)
                  </label>
                  <input
                    type="text"
                    value={item.aliasesText}
                    onChange={(e) =>
                      updateDraft(item.tempId, {
                        aliasesText: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-neutral-200/90 bg-white px-2.5 py-1 text-xs text-neutral-700"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleConfirmSave}
              disabled={hasInvalidDraftNumbers}
              title={
                hasInvalidDraftNumbers
                  ? "Perbaiki angka yang ditandai merah terlebih dahulu"
                  : undefined
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-medium transition-all active:scale-95 tabular cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
            >
              <Check className="h-3.5 w-3.5" />
              Simpan {drafts.length} Produk ke Daftar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
