"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, Flame, Pencil, Plus, Printer, Sparkles, Trash2 } from "lucide-react";
import { TrendChart } from "@/components/charts/LazyCharts";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { buildRecordsCsv } from "@/domain/csv-export";
import { computeMultiDayTrend } from "@/domain/daily-summary";
import { formatDateId, formatPercent, formatRupiah } from "@/domain/formatting";
import {
  calculateEstimatedSharedCost,
  calculateEstimatedWasteCost,
  resolveCostPerUnit,
} from "@/domain/stock-calculator";
import { useAppStore } from "@/hooks/useAppStore";

export default function RiwayatPage() {
  const { hydrated, today, products, records, deleteRecord, resetToDemo } =
    useAppStore();
  const [filterProductId, setFilterProductId] = useState<string>("all");
  const [windowDays, setWindowDays] = useState<"7" | "14">("7");

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const filteredRecords = useMemo(() => {
    return records
      .filter((r) =>
        filterProductId === "all" ? true : r.productId === filterProductId
      )
      .sort((a, b) => {
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        const nameA = productMap.get(a.productId)?.name ?? "";
        const nameB = productMap.get(b.productId)?.name ?? "";
        return nameA.localeCompare(nameB, "id");
      });
  }, [records, filterProductId, productMap]);

  const trendData = useMemo(() => {
    const scopedRecords =
      filterProductId === "all"
        ? records
        : records.filter((r) => r.productId === filterProductId);
    return computeMultiDayTrend(
      today,
      Number(windowDays),
      products,
      scopedRecords
    );
  }, [today, windowDays, products, records, filterProductId]);

  const aggregateStats = useMemo(() => {
    let produced = 0;
    let sold = 0;
    let shared = 0;
    let wasted = 0;
    let wasteCost = 0;
    let sharedCost = 0;
    let soldOutDays = 0;

    for (const rec of filteredRecords) {
      produced += rec.producedQty;
      sold += rec.soldQty;
      shared += rec.sharedQty;
      wasted += rec.wastedQty;
      if (rec.soldOutBeforeClose) soldOutDays += 1;
      const cost = resolveCostPerUnit(rec, productMap.get(rec.productId));
      const wc = calculateEstimatedWasteCost(rec.wastedQty, cost);
      if (wc !== null) wasteCost += wc;
      const sc = calculateEstimatedSharedCost(rec.sharedQty, cost);
      if (sc !== null) sharedCost += sc;
    }

    return {
      produced,
      sold,
      shared,
      wasted,
      wasteCost,
      sharedCost,
      soldOutDays,
    };
  }, [filteredRecords, productMap]);

  const handleDelete = (recordId: string, label: string) => {
    if (!window.confirm(`Hapus catatan ${label}?`)) return;
    deleteRecord(recordId);
  };

  const handleExportCsv = () => {
    const csv = buildRecordsCsv(filteredRecords, products);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `larisrapi-riwayat-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!hydrated) {
    return (
      <div className="py-16 text-center text-xs text-neutral-400">
        Memuat riwayat...
      </div>
    );
  }

  if (records.length === 0) {
    return (
      <div className="space-y-8 animate-enter">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-neutral-950">
            Riwayat
          </h1>
          <p className="text-sm text-neutral-500 mt-1">Belum ada catatan</p>
        </div>

        <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-neutral-950">
              Riwayat pencatatan masih kosong
            </p>
            <p className="text-xs text-neutral-500">
              Mulai catat produksi harian pertama Anda atau muat simulasi 7 hari
              untuk melihat grafik tren.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/catat"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-medium transition-all active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              Catat Harian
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
      {/* Header + Filter */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-neutral-950">
            Riwayat
          </h1>
          <p className="text-sm text-neutral-500 mt-1 tabular">
            {filteredRecords.length} catatan tercatat
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={filterProductId}
            onChange={setFilterProductId}
            options={[
              { value: "all", label: "Semua produk" },
              ...products.map((p) => ({ value: p.id, label: p.name })),
            ]}
            ariaLabel="Filter produk"
            size="sm"
          />

          <SegmentedControl
            size="sm"
            value={windowDays}
            onChange={setWindowDays}
            options={[
              { value: "7", label: "7 Hari" },
              { value: "14", label: "14 Hari" },
            ]}
          />

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRecords.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200/80 bg-white hover:bg-neutral-100 disabled:opacity-40 text-xs font-medium text-neutral-700 transition-all active:scale-95 cursor-pointer"
            title="Unduh riwayat sebagai file CSV (Excel)"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={filteredRecords.length === 0}
            className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-40 text-white text-xs font-medium transition-all active:scale-95 cursor-pointer"
            title="Cetak riwayat atau simpan sebagai PDF"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak / PDF
          </button>
        </div>
      </div>

      {/* Ringkasan Akumulasi */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 divide-x divide-neutral-200/80">
          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">Total Terjual</p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-950 tabular">
              {aggregateStats.sold}
              <span className="text-xs font-normal text-neutral-400 ml-1">
                / {aggregateStats.produced}
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-400 tabular">
              {aggregateStats.shared} dibagikan
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-400 tabular">
              Efisiensi jual{" "}
              {formatPercent(
                aggregateStats.produced > 0
                  ? aggregateStats.sold / aggregateStats.produced
                  : 0
              )}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">
              Total Terbuang
            </p>
            <p
              className={`mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight tabular ${
                aggregateStats.wasted > 0
                  ? "text-rose-600"
                  : "text-neutral-950"
              }`}
            >
              {aggregateStats.wasted}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">
              Est. Biaya Terbuang
            </p>
            <p className="mt-1.5 text-xl sm:text-2xl font-semibold tracking-tight text-neutral-950 tabular">
              {formatRupiah(aggregateStats.wasteCost)}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">
              Est. Biaya Dibagikan
            </p>
            <p className="mt-1.5 text-xl sm:text-2xl font-semibold tracking-tight text-amber-700 tabular">
              {formatRupiah(aggregateStats.sharedCost)}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">Habis Awal</p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-amber-700 tabular">
              {aggregateStats.soldOutDays}×
            </p>
          </div>
        </div>
      </section>

      {/* Grafik Tren */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-neutral-900 mb-4 tabular">
          Tren {windowDays} Hari Terakhir
        </h2>
        <TrendChart data={trendData} height={240} />
      </section>

      {/* Tabel Riwayat Presisi */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white overflow-hidden">
        {filteredRecords.length === 0 ? (
          <p className="py-12 text-center text-xs text-neutral-400">
            Belum ada catatan yang cocok dengan filter ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200/80 bg-[#f7f3ea] text-neutral-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium">Produk</th>
                  <th className="px-3 py-3 font-medium text-right">Buat</th>
                  <th className="px-3 py-3 font-medium text-right">Jual</th>
                  <th className="px-3 py-3 font-medium text-right">Bagi</th>
                  <th className="px-3 py-3 font-medium text-right">Buang</th>
                  <th className="px-3 py-3 font-medium text-right">
                    Biaya Buang
                  </th>
                  <th className="px-3 py-3 font-medium text-right">
                    Biaya Bagi
                  </th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200/70">
                {filteredRecords.map((rec) => {
                  const prod = productMap.get(rec.productId);
                  const cost = resolveCostPerUnit(rec, prod);
                  const wc = calculateEstimatedWasteCost(rec.wastedQty, cost);
                  const sc = calculateEstimatedSharedCost(rec.sharedQty, cost);

                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-neutral-50/70 transition-colors"
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-neutral-600 tabular">
                        {formatDateId(rec.date, false)}
                      </td>
                      <td className="px-4 py-3 font-medium text-neutral-950 whitespace-nowrap">
                        {prod?.name ?? "Produk Terhapus"}
                        {rec.sourceType === "natural_language" && (
                          <span className="ml-1.5 text-[10px] font-normal px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-500">
                            teks
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right tabular text-neutral-700">
                        {rec.producedQty}
                      </td>
                      <td className="px-3 py-3 text-right tabular font-semibold text-neutral-950">
                        {rec.soldQty}
                      </td>
                      <td className="px-3 py-3 text-right tabular text-neutral-600">
                        {rec.sharedQty}
                      </td>
                      <td
                        className={`px-3 py-3 text-right tabular font-medium ${
                          rec.wastedQty > 0
                            ? "text-rose-600"
                            : "text-neutral-400"
                        }`}
                      >
                        {rec.wastedQty}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap tabular text-rose-700">
                        {rec.wastedQty === 0
                          ? "—"
                          : wc !== null
                            ? formatRupiah(wc)
                            : "Tanpa HPP"}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap tabular text-amber-700">
                        {rec.sharedQty === 0
                          ? "—"
                          : sc !== null
                            ? formatRupiah(sc)
                            : "Tanpa HPP"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {rec.soldOutBeforeClose ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200/80 tabular">
                            <Flame className="h-3 w-3 text-amber-600" />
                            Habis{rec.soldOutTime ? ` ${rec.soldOutTime}` : ""}
                          </span>
                        ) : rec.remainingQty > 0 ? (
                          <span className="text-[11px] text-amber-700 tabular">
                            Sisa {rec.remainingQty}
                          </span>
                        ) : (
                          <span className="text-[11px] text-neutral-400">
                            Normal
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <Link
                            href={`/catat?date=${rec.date}&productId=${rec.productId}`}
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-950 hover:bg-neutral-100 transition-colors"
                            title="Koreksi"
                            aria-label="Koreksi catatan"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            type="button"
                            onClick={() =>
                              handleDelete(
                                rec.id,
                                `${prod?.name ?? "produk"} (${rec.date})`
                              )
                            }
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Hapus"
                            aria-label="Hapus catatan"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
