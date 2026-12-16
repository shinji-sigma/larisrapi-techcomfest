"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Download,
  Flame,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { DatePicker } from "@/components/ui/DatePicker";
import { NumericInput } from "@/components/ui/NumericInput";
import { buildProductionPlanCsv } from "@/domain/csv-export";
import {
  addDays,
  formatDateId,
  formatPercent,
  formatRupiah,
  formatSignedNumber,
} from "@/domain/formatting";
import { computeAllRecommendations } from "@/domain/recommendation-engine";
import type {
  ProductionPlan,
  ProductionRecommendation,
  RecommendationReasonCode,
} from "@/domain/types";
import { useAppStore } from "@/hooks/useAppStore";

interface EditablePlanState {
  plannedQty: number;
  userNote: string;
}

function ReasonPill({ code }: { code: RecommendationReasonCode }) {
  switch (code) {
    case "SOLD_OUT_BOOST":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200/80">
          <TrendingUp className="h-3 w-3 text-amber-600" />
          Naikkan
        </span>
      );
    case "HIGH_WASTE_REDUCE":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200/70">
          <TrendingDown className="h-3 w-3 text-rose-600" />
          Turunkan
        </span>
      );
    case "STABLE_BUFFER":
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-700">
          Stabil
        </span>
      );
    case "INSUFFICIENT_HISTORY":
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-500">
          Acuan awal
        </span>
      );
  }
}

export default function RencanaBesokPage() {
  const { hydrated, today, products, records, plans, upsertPlans, resetToDemo } =
    useAppStore();
  const [targetDate, setTargetDate] = useState<string>(() => addDays(today, 1));
  const [draftPlans, setDraftPlans] = useState<
    Record<string, EditablePlanState>
  >({});
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  // Produk yang kolom targetnya sedang berisi teks tidak sah (mis. "40,5").
  const [invalidTargets, setInvalidTargets] = useState<Record<string, boolean>>(
    {}
  );
  const hasInvalidTarget = Object.values(invalidTargets).some(Boolean);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const recommendations: ProductionRecommendation[] = useMemo(
    () => computeAllRecommendations(products, records, targetDate),
    [products, records, targetDate]
  );

  useEffect(() => {
    const nextState: Record<string, EditablePlanState> = {};
    for (const rec of recommendations) {
      const saved = plans.find(
        (pl) => pl.targetDate === targetDate && pl.productId === rec.productId
      );
      nextState[rec.productId] = {
        plannedQty: saved ? saved.plannedQty : rec.recommendedQty,
        userNote: saved?.userNote ?? "",
      };
    }
    setDraftPlans(nextState);
    setInvalidTargets({});
  }, [recommendations, plans, targetDate]);

  const updatePlannedQty = (productId: string, nextQty: number) => {
    const safeQty = Math.max(0, Math.round(nextQty));
    setSavedBanner(null);
    setInvalidTargets((prev) =>
      prev[productId] ? { ...prev, [productId]: false } : prev
    );
    setDraftPlans((prev) => ({
      ...prev,
      [productId]: {
        plannedQty: safeQty,
        userNote: prev[productId]?.userNote ?? "",
      },
    }));
  };

  const updateUserNote = (productId: string, note: string) => {
    setSavedBanner(null);
    setDraftPlans((prev) => ({
      ...prev,
      [productId]: {
        plannedQty: prev[productId]?.plannedQty ?? 0,
        userNote: note,
      },
    }));
  };

  const resetAllToRecommended = () => {
    const nextState: Record<string, EditablePlanState> = {};
    for (const rec of recommendations) {
      nextState[rec.productId] = {
        plannedQty: rec.recommendedQty,
        userNote: draftPlans[rec.productId]?.userNote ?? "",
      };
    }
    setDraftPlans(nextState);
    setInvalidTargets({});
    setSavedBanner(null);
  };

  const totals = useMemo(() => {
    let totalRecommended = 0;
    let totalPlanned = 0;
    let estimatedCapital = 0;
    let capitalCovered = 0;
    let capitalMissing = 0;

    for (const rec of recommendations) {
      const planned =
        draftPlans[rec.productId]?.plannedQty ?? rec.recommendedQty;
      totalRecommended += rec.recommendedQty;
      totalPlanned += planned;

      const prod = productMap.get(rec.productId);
      if (prod?.costPerUnit !== null && prod?.costPerUnit !== undefined) {
        estimatedCapital += planned * prod.costPerUnit;
        capitalCovered += 1;
      } else {
        capitalMissing += 1;
      }
    }

    return {
      totalRecommended,
      totalPlanned,
      delta: totalPlanned - totalRecommended,
      estimatedCapital,
      capitalCovered,
      capitalMissing,
    };
  }, [recommendations, draftPlans, productMap]);

  const hasSavedPlanForDate = plans.some((p) => p.targetDate === targetDate);

  const handleSavePlans = () => {
    if (hasInvalidTarget) return;
    const now = new Date().toISOString();
    const payload: ProductionPlan[] = recommendations.map((rec) => {
      const current = draftPlans[rec.productId];
      const plannedQty = current ? current.plannedQty : rec.recommendedQty;
      const userNote = current?.userNote?.trim() || null;
      return {
        id: `plan-${targetDate}-${rec.productId}`,
        targetDate,
        productId: rec.productId,
        recommendedQtySnapshot: rec.recommendedQty,
        plannedQty,
        deltaFromRecommendation: plannedQty - rec.recommendedQty,
        userNote,
        status: "confirmed",
        updatedAt: now,
      };
    });

    upsertPlans(payload);
    setSavedBanner(
      `Rencana ${formatDateId(targetDate, false)} (${totals.totalPlanned} unit) tersimpan.`
    );
  };

  const handleExportCsv = () => {
    const csv = buildProductionPlanCsv(
      targetDate,
      recommendations.map((rec) => {
        const current = draftPlans[rec.productId];
        const prod = productMap.get(rec.productId);
        return {
          recommendation: rec,
          plannedQty: current ? current.plannedQty : rec.recommendedQty,
          userNote: current?.userNote ?? "",
          costPerUnit: prod?.costPerUnit ?? null,
        };
      })
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `larisrapi-rencana-${targetDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  if (!hydrated) {
    return (
      <div className="py-16 text-center text-xs text-neutral-400">
        Memuat rencana produksi...
      </div>
    );
  }

  if (recommendations.length === 0) {
    return (
      <div className="space-y-8 animate-enter">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-neutral-950">
            Rencana Produksi
          </h1>
          <p className="text-sm text-neutral-500 mt-1 tabular">
            {formatDateId(targetDate)}
          </p>
        </div>

        <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-neutral-950">
              Belum ada produk aktif untuk direncanakan
            </p>
            <p className="text-xs text-neutral-500">
              Tambahkan produk terlebih dahulu atau muat simulasi 7 hari untuk
              melihat saran produksi deterministik.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/produk"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-medium transition-all active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Produk
            </Link>
            <button
              type="button"
              onClick={resetToDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200/90 bg-white hover:bg-neutral-100 text-neutral-700 text-xs font-medium transition-all active:scale-95 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-600" />
              Muat Simulasi 7 Hari
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-enter">
      {/* Header Ringkas */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-neutral-950">
            Rencana Produksi
          </h1>
          <p className="text-sm text-neutral-500 mt-1 tabular">
            {formatDateId(targetDate)} · Acuan deterministik 7 hari terakhir
          </p>
        </div>

        <DatePicker
          value={targetDate}
          onChange={(nextDate) => {
            setTargetDate(nextDate);
            setSavedBanner(null);
          }}
          align="right"
          className="self-start sm:self-auto"
        />
      </div>

      {savedBanner && (
        <div className="animate-enter rounded-xl border border-neutral-200/80 bg-white px-4 py-3 flex items-center gap-2.5 text-xs font-medium text-neutral-900 tabular">
          <span className="h-5 w-5 rounded-full bg-brand-700 text-white flex items-center justify-center shrink-0">
            <Check className="h-3 w-3" />
          </span>
          {savedBanner}
        </div>
      )}

      {/* Ringkasan Target & Aksi Simpan */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-3 divide-y sm:divide-y-0 divide-x divide-neutral-200/80">
          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">Saran Acuan</p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-950 tabular">
              {totals.totalRecommended}
              <span className="text-xs font-normal text-neutral-400 ml-1">
                unit
              </span>
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">
              Target Final Anda
            </p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-brand-700 tabular">
              {totals.totalPlanned}
              <span className="text-xs font-medium text-neutral-500 ml-1.5">
                {totals.delta === 0
                  ? "sesuai saran"
                  : formatSignedNumber(totals.delta)}
              </span>
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1 p-5">
            <p className="text-xs font-medium text-neutral-500">
              Est. Modal Produksi
            </p>
            <p className="mt-1.5 text-xl sm:text-2xl font-semibold tracking-tight text-neutral-950 tabular">
              {totals.capitalCovered > 0
                ? formatRupiah(totals.estimatedCapital)
                : "—"}
            </p>
            {totals.capitalMissing > 0 && totals.capitalCovered > 0 && (
              <p className="mt-0.5 text-[11px] text-neutral-400 tabular">
                {totals.capitalMissing} produk tanpa HPP
              </p>
            )}
          </div>
        </div>

        <div className="no-print border-t border-neutral-200/80 bg-[#f7f3ea] px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-neutral-500">
            WMA 7 hari · +10–15% saat habis awal · batas perubahan ±25%
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200/90 bg-white hover:bg-neutral-100 text-xs font-medium text-neutral-700 transition-all active:scale-95 cursor-pointer"
              title="Unduh rencana sebagai file CSV (Excel)"
            >
              <Download className="h-3 w-3" />
              CSV
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200/90 bg-white hover:bg-neutral-100 text-xs font-medium text-neutral-700 transition-all active:scale-95 cursor-pointer"
              title="Cetak daftar produksi untuk dapur"
            >
              <Printer className="h-3 w-3" />
              Cetak
            </button>
            <button
              type="button"
              onClick={resetAllToRecommended}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200/90 bg-white hover:bg-neutral-100 text-xs font-medium text-neutral-700 transition-all active:scale-95 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Ikuti saran
            </button>
            <button
              type="button"
              onClick={handleSavePlans}
              disabled={hasInvalidTarget}
              title={
                hasInvalidTarget
                  ? "Perbaiki target yang belum berupa bilangan bulat"
                  : undefined
              }
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-brand-700 hover:bg-brand-800 text-white text-xs font-medium transition-all active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
            >
              <Check className="h-3.5 w-3.5" />
              {hasSavedPlanForDate ? "Perbarui Rencana" : "Simpan Rencana"}
            </button>
          </div>
        </div>
      </section>

      {/* Daftar Penyesuaian per Produk */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white divide-y divide-neutral-200/80">
        {recommendations.map((rec) => {
          const current = draftPlans[rec.productId] ?? {
            plannedQty: rec.recommendedQty,
            userNote: "",
          };
          const delta = current.plannedQty - rec.recommendedQty;
          const prod = productMap.get(rec.productId);
          const estModal =
            prod?.costPerUnit !== null && prod?.costPerUnit !== undefined
              ? current.plannedQty * prod.costPerUnit
              : null;

          return (
            <div
              key={rec.productId}
              className="p-5 sm:p-6 flex flex-col md:flex-row md:items-start justify-between gap-6"
            >
              {/* Kiri: Metrik & Dasar Perhitungan */}
              <div className="space-y-3 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-neutral-950">
                    {rec.productName}
                  </h2>
                  <ReasonPill code={rec.reasonCode} />
                  {rec.recentSoldOutDays > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 tabular">
                      <Flame className="h-3 w-3 text-amber-600" />
                      Habis awal {rec.recentSoldOutDays}×
                    </span>
                  )}
                </div>

                {/* Baris Statistik Ringkas */}
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-neutral-500 tabular">
                  <span>
                    WMA terjual{" "}
                    <strong className="font-semibold text-neutral-900">
                      {rec.baselineDemand}
                    </strong>
                  </span>
                  <span>
                    Rata-rata buat{" "}
                    <strong className="font-semibold text-neutral-900">
                      {rec.avgProduced}
                    </strong>
                  </span>
                  <span>
                    Terbuang{" "}
                    <strong
                      className={`font-semibold ${
                        rec.avgWasteRate > 0.15
                          ? "text-rose-600"
                          : "text-neutral-900"
                      }`}
                    >
                      {formatPercent(rec.avgWasteRate)}
                    </strong>
                  </span>
                  <span className="text-neutral-400">
                    {rec.historyDaysUsed} hari data
                  </span>
                </div>

                {/* Alasan & Rumus Deterministik */}
                <div className="pt-1 space-y-1">
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    {rec.explanation}
                  </p>
                  <p className="text-[11px] font-mono text-neutral-400 tabular">
                    {rec.formulaSummary}
                  </p>
                </div>
              </div>

              {/* Kanan: Stepper Taktil & Catatan */}
              <div className="md:w-64 shrink-0 space-y-2.5">
                <div className="flex items-center justify-between text-xs tabular">
                  <span className="text-neutral-500">
                    Saran:{" "}
                    <strong className="font-semibold text-neutral-800">
                      {rec.recommendedQty} {rec.unit}
                    </strong>
                  </span>
                  {delta !== 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        updatePlannedQty(rec.productId, rec.recommendedQty)
                      }
                      className="text-[11px] font-medium text-brand-700 hover:text-brand-900 transition-colors cursor-pointer"
                    >
                      {formatSignedNumber(delta)} · reset
                    </button>
                  ) : (
                    <span className="text-[11px] text-neutral-400">
                      sesuai saran
                    </span>
                  )}
                </div>

                {/* Stepper Group */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      updatePlannedQty(rec.productId, current.plannedQty - 5)
                    }
                    className="h-9 px-2.5 rounded-xl border border-neutral-200/90 bg-[#f7f3ea] hover:bg-neutral-100 text-xs font-medium text-neutral-700 tabular transition-all active:scale-95 cursor-pointer"
                    title="Kurangi 5"
                  >
                    −5
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updatePlannedQty(rec.productId, current.plannedQty - 1)
                    }
                    className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-neutral-200/90 bg-[#f7f3ea] hover:bg-neutral-100 text-neutral-700 transition-all active:scale-95 cursor-pointer"
                    aria-label="Kurangi 1"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <NumericInput
                    ariaLabel={`Target produksi ${rec.productName}`}
                    value={
                      invalidTargets[rec.productId]
                        ? Number.NaN
                        : current.plannedQty
                    }
                    onChange={(next) => {
                      if (
                        next !== null &&
                        Number.isInteger(next) &&
                        next >= 0
                      ) {
                        updatePlannedQty(rec.productId, next);
                      } else {
                        setSavedBanner(null);
                        setInvalidTargets((prev) => ({
                          ...prev,
                          [rec.productId]: true,
                        }));
                      }
                    }}
                    className={`h-9 w-full text-center rounded-xl border bg-white text-base font-semibold tabular focus:outline-none focus:border-brand-600 transition-colors ${
                      invalidTargets[rec.productId]
                        ? "border-rose-400 bg-rose-50/40 text-rose-800"
                        : "border-neutral-200/90 text-neutral-950"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updatePlannedQty(rec.productId, current.plannedQty + 1)
                    }
                    className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-neutral-200/90 bg-[#f7f3ea] hover:bg-neutral-100 text-neutral-700 transition-all active:scale-95 cursor-pointer"
                    aria-label="Tambah 1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updatePlannedQty(rec.productId, current.plannedQty + 5)
                    }
                    className="h-9 px-2.5 rounded-xl border border-neutral-200/90 bg-[#f7f3ea] hover:bg-neutral-100 text-xs font-medium text-neutral-700 tabular transition-all active:scale-95 cursor-pointer"
                    title="Tambah 5"
                  >
                    +5
                  </button>
                </div>
                {invalidTargets[rec.productId] && (
                  <p role="alert" className="text-[11px] text-rose-700 text-right">
                    Target harus bilangan bulat 0 atau lebih (mis. 40, bukan
                    40,5).
                  </p>
                )}

                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={current.userNote}
                    onChange={(e) =>
                      updateUserNote(rec.productId, e.target.value)
                    }
                    placeholder="Catatan penyesuaian..."
                    className="w-full rounded-lg border border-neutral-200/80 bg-[#f7f3ea] focus:bg-white px-2.5 py-1.5 text-xs text-neutral-800 placeholder:text-neutral-400 focus:outline-none focus:border-brand-600 transition-colors"
                  />
                </div>

                {estModal !== null && (
                  <p className="text-[11px] text-neutral-400 tabular text-right">
                    Est. modal {formatRupiah(estModal)}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
