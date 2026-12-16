"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Flame,
  Plus,
  Sparkles,
} from "lucide-react";
import { AiAdvisorPanel } from "@/components/ai/AiAdvisorPanel";
import { TrendChart } from "@/components/charts/LazyCharts";
import { CompositionBar } from "@/components/ui/CompositionBar";
import { DatePicker } from "@/components/ui/DatePicker";
import {
  computeDailySummary,
  computeMultiDayTrend,
} from "@/domain/daily-summary";
import {
  addDays,
  formatDateId,
  formatPercent,
  formatRupiah,
} from "@/domain/formatting";
import type { DailyProductStatus } from "@/domain/types";
import { useAppStore } from "@/hooks/useAppStore";

function StatusPill({ item }: { item: DailyProductStatus }) {
  if (!item.hasRecord) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-500">
        Belum dicatat
      </span>
    );
  }
  if (item.soldOutBeforeClose) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200/80 tabular">
        <Flame className="h-3 w-3 text-amber-600" />
        Habis awal{item.soldOutTime ? ` · ${item.soldOutTime}` : ""}
      </span>
    );
  }
  if (item.wastedQty > 0) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200/70 tabular">
        Terbuang {formatPercent(item.wasteRate)}
      </span>
    );
  }
  if (item.remainingQty > 0) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50/70 text-amber-800 tabular">
        Sisa {item.remainingQty}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-700">
      Habis pas
    </span>
  );
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const { hydrated, today, products, records, resetToDemo } = useAppStore();
  const dateParam = searchParams.get("date");

  const [selectedDate, setSelectedDate] = useState<string>(dateParam || today);

  useEffect(() => {
    if (dateParam) setSelectedDate(dateParam);
  }, [dateParam]);

  const summary = useMemo(
    () => computeDailySummary(selectedDate, products, records),
    [selectedDate, products, records]
  );

  const trend7Days = useMemo(
    () => computeMultiDayTrend(selectedDate, 7, products, records),
    [selectedDate, products, records]
  );

  const soldOutProducts = summary.perProduct.filter(
    (p) => p.soldOutBeforeClose
  );

  if (!hydrated) {
    return (
      <div className="py-16 text-center text-xs text-neutral-400">
        Memuat ringkasan...
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="space-y-8 animate-enter">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-neutral-950">
            Ringkasan Harian
          </h1>
          <p className="text-sm text-neutral-500 mt-1 tabular">
            {formatDateId(selectedDate)}
          </p>
        </div>

        <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 sm:p-10 space-y-6">
          <div className="max-w-lg space-y-2">
            <h2 className="text-xl font-semibold tracking-tight text-neutral-950">
              Mulai dari toko Anda atau coba simulasi
            </h2>
            <p className="text-sm text-neutral-500 leading-relaxed">
              Setiap ruang data tersimpan privat di browser masing-masing
              pengguna tanpa perlu login. Tambahkan produk Anda sendiri, atau
              muat simulasi 7 hari untuk langsung mencoba seluruh fitur.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/produk"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-medium transition-all active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Produk Pertama
            </Link>
            <button
              type="button"
              onClick={resetToDemo}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-neutral-200/90 bg-[#f7f3ea] hover:bg-neutral-100 text-neutral-800 text-xs font-medium transition-all active:scale-95 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-600" />
              Muat Simulasi 7 Hari
            </button>
          </div>

          <div className="pt-6 border-t border-neutral-200/80 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1">
              <p className="font-semibold text-neutral-900 tabular">
                1. Atur produk
              </p>
              <p className="text-neutral-500">
                Masukkan jenis roti/jajanan harian, alias teks, dan HPP opsional.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-neutral-900 tabular">
                2. Catat & periksa draft
              </p>
              <p className="text-neutral-500">
                Ketik bahasa sehari-hari, suara, atau manual lalu validasi di
                draft.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-neutral-900 tabular">
                3. Rencana besok deterministik
              </p>
              <p className="text-neutral-500">
                Pantau sisa terbuang, stok habis awal, dan target produksi besok.
              </p>
            </div>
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
            Ringkasan Harian
          </h1>
          <p className="text-sm text-neutral-500 mt-1 tabular">
            {formatDateId(selectedDate)} · {summary.recordedProductCount}/
            {summary.totalActiveProducts} produk tercatat
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-neutral-200/80 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, -1))}
              className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 transition-colors active:scale-95 cursor-pointer"
              aria-label="Hari sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <DatePicker
              value={selectedDate}
              onChange={setSelectedDate}
              variant="inline"
            />
            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, 1))}
              className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 transition-colors active:scale-95 cursor-pointer"
              aria-label="Hari berikutnya"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            {selectedDate !== today && (
              <button
                type="button"
                onClick={() => setSelectedDate(today)}
                className="ml-0.5 mr-0.5 px-2 py-1 rounded-lg text-[11px] font-medium text-brand-700 hover:bg-brand-50 transition-colors cursor-pointer"
              >
                Hari ini
              </button>
            )}
          </div>

          <Link
            href={`/catat?date=${selectedDate}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-medium transition-all active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" />
            Catat Harian
          </Link>
        </div>
      </div>

      {/* Strip Notifikasi Stok Habis Sebelum Tutup */}
      {soldOutProducts.length > 0 && (
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-xs text-amber-950">
            <Flame className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              <strong className="font-semibold">Habis sebelum tutup:</strong>{" "}
              {soldOutProducts
                .map(
                  (p) =>
                    `${p.productName}${p.soldOutTime ? ` (${p.soldOutTime})` : ""}`
                )
                .join(", ")}
            </span>
          </div>
          <Link
            href="/rencana-besok"
            className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:text-amber-950 shrink-0"
          >
            Lihat saran besok
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Strip Angka Utama (Editorial Hairline Grid) */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-neutral-200/80">
          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">Terjual</p>
            <div className="mt-2 flex items-baseline gap-1.5 tabular">
              <span className="text-3xl font-semibold tracking-tight text-neutral-950">
                {summary.totalSold}
              </span>
              <span className="text-xs text-neutral-400">
                / {summary.totalProduced}
              </span>
            </div>
            <p className="mt-1 text-xs text-neutral-500 tabular">
              {formatPercent(summary.overallSellThroughRate)} dari produksi
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">Dibagikan</p>
            <div className="mt-2 flex items-baseline gap-1.5 tabular">
              <span className="text-3xl font-semibold tracking-tight text-amber-700">
                {summary.totalShared}
              </span>
              <span className="text-xs text-neutral-400">unit</span>
            </div>
            <p className="mt-1 text-xs text-neutral-500 tabular">
              {summary.totalShared > 0 ? (
                summary.estimatedSharedCostTotal !== null ? (
                  <>
                    Est. biaya {formatRupiah(summary.estimatedSharedCostTotal)}
                    {summary.sharedCostMissingProducts > 0
                      ? ` · ${summary.sharedCostMissingProducts} tanpa HPP`
                      : ""}
                  </>
                ) : (
                  "Biaya dibagikan butuh HPP"
                )
              ) : (
                "Bonus & konsumsi"
              )}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">Terbuang</p>
            <div className="mt-2 flex items-baseline gap-1.5 tabular">
              <span
                className={`text-3xl font-semibold tracking-tight ${
                  summary.totalWasted > 0
                    ? "text-rose-600"
                    : "text-neutral-950"
                }`}
              >
                {summary.totalWasted}
              </span>
              <span className="text-xs text-neutral-400">unit</span>
            </div>
            <p className="mt-1 text-xs text-neutral-500 tabular">
              {formatPercent(summary.overallWasteRate)} rasio sisa
              {summary.totalRemaining > 0
                ? ` · ${summary.totalRemaining} belum dicatat`
                : ""}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">
              Est. Biaya Terbuang
            </p>
            {summary.estimatedWasteCostTotal !== null ? (
              <>
                <p className="mt-2 text-2xl sm:text-[26px] font-semibold tracking-tight text-neutral-950 tabular truncate">
                  {formatRupiah(summary.estimatedWasteCostTotal)}
                </p>
                <p className="mt-1 text-xs text-neutral-500 tabular">
                  {summary.wasteCostMissingProducts > 0
                    ? `${summary.wasteCostCoveredProducts} produk ber-HPP · ${summary.wasteCostMissingProducts} tanpa HPP`
                    : "Berdasarkan HPP produk"}
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-xl font-medium text-neutral-400">—</p>
                <p className="mt-1 text-xs text-neutral-500">
                  <Link
                    href="/produk"
                    className="text-brand-700 hover:underline font-medium"
                  >
                    Isi biaya/unit →
                  </Link>
                </p>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Komposisi & Sisa per Produk */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-900">
            Sisa & Komposisi per Produk
          </h2>
          <Link
            href="/rencana-besok"
            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-brand-700 transition-colors"
          >
            Rencana besok
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white divide-y divide-neutral-200/80">
          {summary.perProduct.map((item) => (
            <div
              key={item.productId}
              className="p-4 sm:p-5 transition-colors hover:bg-neutral-50/50"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-[15px] font-semibold text-neutral-950">
                    {item.productName}
                  </h3>
                  {item.hasRecord && (
                    <span className="text-xs text-neutral-400 tabular">
                      {item.producedQty} {item.unit}
                    </span>
                  )}
                  <StatusPill item={item} />
                </div>

                <Link
                  href={`/catat?date=${selectedDate}&productId=${item.productId}`}
                  className="text-xs font-medium text-neutral-500 hover:text-neutral-950 px-2.5 py-1 rounded-lg hover:bg-neutral-100 transition-colors active:scale-95"
                >
                  {item.hasRecord ? "Koreksi" : "Catat"}
                </Link>
              </div>

              {item.hasRecord ? (
                <div className="space-y-2">
                  <CompositionBar
                    producedQty={item.producedQty}
                    soldQty={item.soldQty}
                    sharedQty={item.sharedQty}
                    wastedQty={item.wastedQty}
                    remainingQty={item.remainingQty}
                    unit={item.unit}
                    estimatedWasteCost={item.estimatedWasteCost}
                    estimatedSharedCost={item.estimatedSharedCost}
                  />

                  {(item.wastedQty > 0 ||
                    item.sharedQty > 0 ||
                    item.notes) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] text-neutral-500 tabular">
                      {item.wastedQty > 0 && (
                        <span>
                          Biaya terbuang:{" "}
                          <strong className="font-medium text-rose-700">
                            {item.estimatedWasteCost !== null
                              ? formatRupiah(item.estimatedWasteCost)
                              : "HPP belum diisi"}
                          </strong>
                        </span>
                      )}
                      {item.sharedQty > 0 && (
                        <span>
                          Biaya dibagikan:{" "}
                          <strong className="font-medium text-amber-700">
                            {item.estimatedSharedCost !== null
                              ? formatRupiah(item.estimatedSharedCost)
                              : "HPP belum diisi"}
                          </strong>
                        </span>
                      )}
                      {item.notes && (
                        <span className="text-neutral-400">· {item.notes}</span>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-neutral-400">
                  Belum ada catatan pada tanggal ini.
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Asisten Strategi AI (Aksi Besok & Draf Promo WA) */}
      {records.length > 0 && (
        <AiAdvisorPanel
          anchorDate={selectedDate}
          periodDays={7}
          products={products}
          records={records}
        />
      )}

      {/* Tren 7 Hari */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-neutral-900">
            Tren 7 Hari Terakhir
          </h2>
          <Link
            href="/riwayat"
            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-brand-700 transition-colors"
          >
            Riwayat lengkap
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {summary.recordedProductCount === 0 &&
        trend7Days.every((d) => d.produced === 0) ? (
          <p className="py-10 text-center text-xs text-neutral-400">
            Belum ada catatan dalam 7 hari terakhir.
          </p>
        ) : (
          <TrendChart data={trend7Days} />
        )}
      </section>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-xs text-neutral-400">
          Memuat ringkasan...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
