"use client";

import React, { useState } from "react";
import { Check, Pencil, Sparkles, Trash2, X } from "lucide-react";
import { AiProductImporter } from "@/components/products/AiProductImporter";
import { formatRupiah } from "@/domain/formatting";
import type { Product } from "@/domain/types";
import {
  formatRupiahForInput,
  parseQuantityText,
  findDuplicateProductName,
  parseRupiahText,
} from "@/domain/number-input";
import { useAppStore } from "@/hooks/useAppStore";

interface ProductFormState {
  id: string | null;
  name: string;
  aliasesText: string;
  unit: string;
  costPerUnitText: string;
  sellingPriceText: string;
  defaultBatchQtyText: string;
  isActive: boolean;
}

const EMPTY_FORM: ProductFormState = {
  id: null,
  name: "",
  aliasesText: "",
  unit: "pcs",
  costPerUnitText: "",
  sellingPriceText: "",
  defaultBatchQtyText: "25",
  isActive: true,
};

export default function ProdukPage() {
  const { products, upsertProduct, deleteProduct, resetToDemo } = useAppStore();
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const startEdit = (product: Product) => {
    setFormError(null);
    setSavedNotice(null);
    setForm({
      id: product.id,
      name: product.name,
      aliasesText: product.aliases.join(", "),
      unit: product.unit,
      costPerUnitText: formatRupiahForInput(product.costPerUnit),
      sellingPriceText: formatRupiahForInput(product.sellingPrice),
      defaultBatchQtyText: String(product.defaultBatchQty),
      isActive: product.isActive,
    });
  };

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSavedNotice(null);

    const trimmedName = form.name.trim().replace(/\s+/g, " ");
    if (!trimmedName) {
      setFormError("Nama produk wajib diisi.");
      return;
    }
    const duplicate = findDuplicateProductName(trimmedName, products, form.id);
    if (duplicate) {
      setFormError(
        `Produk "${duplicate.name}" sudah ada. Edit produk itu atau pakai nama lain agar catatan & laporan tidak terpecah.`
      );
      return;
    }

    const costParsed = parseRupiahText(form.costPerUnitText);
    if (costParsed.error) {
      setFormError(`HPP / unit: ${costParsed.error}`);
      return;
    }
    const costPerUnit = costParsed.value;

    const priceParsed = parseRupiahText(form.sellingPriceText);
    if (priceParsed.error) {
      setFormError(`Harga jual: ${priceParsed.error}`);
      return;
    }
    const sellingPrice = priceParsed.value;

    const batchParsed = parseQuantityText(form.defaultBatchQtyText);
    const defaultBatchQty = batchParsed.value;
    if (
      batchParsed.error ||
      defaultBatchQty === null ||
      !Number.isInteger(defaultBatchQty) ||
      defaultBatchQty < 0
    ) {
      setFormError("Acuan awal / hari harus bilangan bulat 0 atau lebih, mis. 25.");
      return;
    }

    const aliases = form.aliasesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const existing = form.id
      ? products.find((p) => p.id === form.id)
      : undefined;
    const now = new Date().toISOString();

    const slug = trimmedName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const payload: Product = {
      id: existing?.id ?? `prod-${slug || "item"}-${Date.now().toString(36)}`,
      name: trimmedName,
      aliases: aliases.length > 0 ? aliases : [trimmedName.toLowerCase()],
      unit: form.unit.trim() || "pcs",
      costPerUnit,
      sellingPrice,
      defaultBatchQty,
      isActive: form.isActive,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    upsertProduct(payload);
    setSavedNotice(
      existing
        ? `"${payload.name}" diperbarui.`
        : `"${payload.name}" ditambahkan.`
    );
    resetForm();
  };

  const handleDelete = (product: Product) => {
    const ok = window.confirm(
      `Hapus "${product.name}" beserta riwayat catatannya?`
    );
    if (!ok) return;
    deleteProduct(product.id);
    if (form.id === product.id) resetForm();
  };

  const handleAiBulkSave = (incoming: Product[]) => {
    for (const prod of incoming) {
      upsertProduct(prod);
    }
    setSavedNotice(`${incoming.length} produk berhasil ditambahkan/diperbarui.`);
  };

  const activeCount = products.filter((p) => p.isActive).length;

  return (
    <div className="space-y-8 animate-enter">
      {/* Header Ringkas */}
      <div>
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-neutral-950">
          Produk
        </h1>
        <p className="text-sm text-neutral-500 mt-1 tabular">
          {activeCount} aktif dari {products.length} produk · HPP opsional untuk
          estimasi biaya terbuang
        </p>
      </div>

      {savedNotice && (
        <div className="animate-enter rounded-xl border border-neutral-200/80 bg-white px-4 py-3 flex items-center gap-2 text-xs font-medium text-neutral-900">
          <span className="h-5 w-5 rounded-full bg-brand-700 text-white flex items-center justify-center shrink-0">
            <Check className="h-3 w-3" />
          </span>
          {savedNotice}
        </div>
      )}

      {/* Panel Tambah Produk Otomatis dengan AI (1 kata / Foto / CSV / Excel) */}
      <AiProductImporter
        existingProducts={products}
        onSaveProducts={handleAiBulkSave}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Produk */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-2xl border border-neutral-200/80 bg-white p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-neutral-900">
              {form.id ? "Edit Produk" : "Tambah Produk"}
            </h2>
            {form.id && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-950 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Batal
              </button>
            )}
          </div>

          {formError && (
            <div className="animate-enter rounded-xl bg-rose-50/80 border border-rose-200/70 px-3 py-2 text-xs text-rose-800">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-neutral-500 mb-1.5">
              Nama Produk
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Donat Gula"
              className="w-full rounded-xl border border-neutral-200/90 bg-white px-3 py-2 text-sm text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:border-brand-600 transition-colors"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-500 mb-1.5">
              Alias parser (pisah koma)
            </label>
            <input
              type="text"
              value={form.aliasesText}
              onChange={(e) =>
                setForm({ ...form, aliasesText: e.target.value })
              }
              placeholder="donat, donat kampung"
              className="w-full rounded-xl border border-neutral-200/90 bg-white px-3 py-2 text-sm text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:border-brand-600 transition-colors"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-neutral-500 mb-1.5">
                Satuan
              </label>
              <input
                type="text"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="pcs"
                className="w-full rounded-xl border border-neutral-200/90 bg-white px-3 py-2 text-sm text-neutral-950 focus:outline-none focus:border-brand-600 transition-colors"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-500 mb-1.5">
                Acuan awal / hari
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={form.defaultBatchQtyText}
                onChange={(e) =>
                  setForm({ ...form, defaultBatchQtyText: e.target.value })
                }
                className="w-full rounded-xl border border-neutral-200/90 bg-white px-3 py-2 text-sm font-medium tabular text-neutral-950 focus:outline-none focus:border-brand-600 transition-colors"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-neutral-500 mb-1.5">
                HPP / unit (Rp · opsional)
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={form.costPerUnitText}
                onChange={(e) =>
                  setForm({ ...form, costPerUnitText: e.target.value })
                }
                placeholder="mis. 2.500"
                className="w-full rounded-xl border border-neutral-200/90 bg-white px-3 py-2 text-sm font-medium tabular text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:border-brand-600 transition-colors"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-500 mb-1.5">
                Harga jual (Rp · opsional)
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={form.sellingPriceText}
                onChange={(e) =>
                  setForm({ ...form, sellingPriceText: e.target.value })
                }
                placeholder="mis. 2.500"
                className="w-full rounded-xl border border-neutral-200/90 bg-white px-3 py-2 text-sm font-medium tabular text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:border-brand-600 transition-colors"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              className="h-3.5 w-3.5 rounded accent-brand-700"
            />
            Aktif dijual harian
          </label>

          <button
            type="submit"
            className="w-full py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-medium transition-all active:scale-95 cursor-pointer"
          >
            {form.id ? "Simpan Perubahan" : "Tambah Produk"}
          </button>
        </form>

        {/* Daftar Produk */}
        <div className="lg:col-span-7 rounded-2xl border border-neutral-200/80 bg-white divide-y divide-neutral-200/80">
          {products.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-neutral-800">
                Belum ada produk tersimpan
              </p>
              <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                Tambahkan produk pertama Anda melalui formulir di samping, atau
                muat 4 produk simulasi 7 hari.
              </p>
              <button
                type="button"
                onClick={resetToDemo}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200/90 bg-[#f7f3ea] hover:bg-neutral-100 text-neutral-800 text-xs font-medium transition-all active:scale-95 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                Muat Simulasi 7 Hari
              </button>
            </div>
          ) : (
            products.map((product) => (
            <div
              key={product.id}
              className={`p-4 sm:p-5 flex items-start justify-between gap-4 transition-colors hover:bg-neutral-50/50 ${
                product.isActive ? "" : "opacity-55"
              }`}
            >
              <div className="space-y-2 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-[15px] font-semibold text-neutral-950">
                    {product.name}
                  </h3>
                  <span className="text-xs text-neutral-400 tabular">
                    acuan {product.defaultBatchQty} {product.unit}
                  </span>
                  {!product.isActive && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-500">
                      Nonaktif
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500 tabular">
                  <span>
                    HPP{" "}
                    {product.costPerUnit !== null ? (
                      <strong className="font-medium text-neutral-900">
                        {formatRupiah(product.costPerUnit)}
                      </strong>
                    ) : (
                      <span className="text-neutral-400">belum diisi</span>
                    )}
                  </span>
                  <span>
                    Jual{" "}
                    {product.sellingPrice !== null ? (
                      <strong className="font-medium text-neutral-900">
                        {formatRupiah(product.sellingPrice)}
                      </strong>
                    ) : (
                      <span className="text-neutral-400">—</span>
                    )}
                  </span>
                </div>

                {product.aliases.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {product.aliases.map((alias) => (
                      <span
                        key={alias}
                        className="text-[11px] px-2 py-0.5 rounded-md bg-neutral-100/80 text-neutral-600"
                      >
                        {alias}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => startEdit(product)}
                  className="p-2 rounded-lg text-neutral-400 hover:text-neutral-950 hover:bg-neutral-100 transition-colors active:scale-95 cursor-pointer"
                  title="Edit"
                  aria-label={`Edit ${product.name}`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(product)}
                  className="p-2 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 transition-colors active:scale-95 cursor-pointer"
                  title="Hapus"
                  aria-label={`Hapus ${product.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
          )}
        </div>
      </div>
    </div>
  );
}
