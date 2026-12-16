"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Award,
  Download,
  Flame,
  Info,
  Plus,
  Printer,
  Sparkles,
} from "lucide-react";
import { AiAdvisorPanel } from "@/components/ai/AiAdvisorPanel";
import { RevenueChart } from "@/components/charts/LazyCharts";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import {
  buildFinancialReportCsv,
  computeFinancialReport,
  type ReportPeriodDays,
} from "@/domain/financial-report";
import {
  formatDateId,
  formatPercent,
  formatRupiah,
} from "@/domain/formatting";
import { useAppStore } from "@/hooks/useAppStore";

export default function LaporanPage() {
  const { hydrated, today, products, records, resetToDemo } = useAppStore();
  const [period, setPeriod] = useState<"7" | "30" | "90">("7");

  const periodDays = Number(period) as ReportPeriodDays;

  const report = useMemo(
    () => computeFinancialReport(today, periodDays, products, records),
    [today, periodDays, products, records]
  );

  const handleExportCsv = () => {
    const csv = buildFinancialReportCsv(report);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `larisrapi-laporan-${periodDays}hari-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    window.print();
  };

  if (!hydrated) {
    return (
      <div className="py-16 text-center text-xs text-neutral-400">
        Memuat laporan usaha...
      </div>
    );
  }

  const hasData = report.totalProduced > 0 || report.totalSold > 0;

  if (!hasData) {
    return (
      <div className="space-y-8 animate-enter">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-neutral-950">
            Laporan Usaha
          </h1>
          <p className="text-sm text-neutral-500 mt-1 tabular">
            {formatDateId(report.startDate, false)} – {formatDateId(today, false)}
          </p>
        </div>

        <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-neutral-950">
              Belum ada data untuk dianalisis
            </p>
            <p className="text-xs text-neutral-500">
              Catat produksi harian terlebih dahulu atau muat simulasi 7 hari
              untuk melihat laporan omzet, laba kotor, dan limbah produksi.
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
      {/* Header + Filter Periode + Ekspor */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-neutral-950">
            Laporan Usaha
          </h1>
          <p className="text-sm text-neutral-500 mt-1 tabular">
            {formatDateId(report.startDate, false)} –{" "}
            {formatDateId(today, false)} · {report.recordedDays} hari tercatat
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <SegmentedControl
            size="sm"
            value={period}
            onChange={setPeriod}
            options={[
              { value: "7", label: "7 Hari" },
              { value: "30", label: "30 Hari" },
              { value: "90", label: "90 Hari" },
            ]}
          />

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200/80 bg-white hover:bg-neutral-100 text-xs font-medium text-neutral-700 transition-all active:scale-95 cursor-pointer"
            title="Unduh laporan CSV (Excel)"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-medium transition-all active:scale-95 cursor-pointer"
            title="Cetak atau simpan sebagai PDF"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak / PDF
          </button>
        </div>
      </div>

      {/* Stat Strip Keuangan & Efisiensi */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 divide-x divide-neutral-200/80">
          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">
              Omzet Estimasi
            </p>
            <p className="mt-2 text-xl sm:text-2xl font-semibold tracking-tight text-neutral-950 tabular">
              {report.estimatedRevenue !== null
                ? formatRupiah(report.estimatedRevenue)
                : "—"}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 tabular">
              {report.comparison.revenueDeltaPct !== null
                ? `${report.comparison.revenueDeltaPct >= 0 ? "+" : ""}${Math.round(report.comparison.revenueDeltaPct * 100)}% vs ${periodDays} hr lalu`
                : report.revenueMissingProducts > 0
                  ? `${report.revenueMissingProducts} produk tanpa harga jual`
                  : "Harga jual × unit terjual"}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">
              Laba Kotor Estimasi
            </p>
            <p
              className={`mt-2 text-xl sm:text-2xl font-semibold tracking-tight tabular ${
                report.estimatedGrossProfit !== null &&
                report.estimatedGrossProfit < 0
                  ? "text-rose-600"
                  : "text-neutral-950"
              }`}
            >
              {report.estimatedGrossProfit !== null
                ? formatRupiah(report.estimatedGrossProfit)
                : "—"}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 tabular">
              {report.profitMissingProducts > 0
                ? `${report.profitCoveredProducts} produk lengkap · ${report.profitMissingProducts} tanpa HPP/harga`
                : "Omzet − HPP terjual"}
            </p>
            {report.estimatedProfitAfterLoss !== null && (
              <p
                className="mt-1.5 text-[11px] text-neutral-600 tabular"
                title="Omzet dikurangi HPP seluruh unit yang dibuat, termasuk unit terbuang dan dibagikan"
              >
                Setelah limbah & bonus:{" "}
                <span
                  className={`font-semibold ${
                    report.estimatedProfitAfterLoss < 0
                      ? "text-rose-600"
                      : "text-neutral-900"
                  }`}
                >
                  {formatRupiah(report.estimatedProfitAfterLoss)}
                </span>
              </p>
            )}
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">
              Kerugian Limbah
            </p>
            <p
              className={`mt-2 text-xl sm:text-2xl font-semibold tracking-tight tabular ${
                report.estimatedWasteCost !== null &&
                report.estimatedWasteCost > 0
                  ? "text-rose-600"
                  : "text-neutral-950"
              }`}
            >
              {report.estimatedWasteCost !== null
                ? formatRupiah(report.estimatedWasteCost)
                : "—"}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 tabular">
              {report.totalWasted} unit ({formatPercent(report.wasteRate)})
              {report.wasteCostMissingProducts > 0
                ? ` · ${report.wasteCostMissingProducts} tanpa HPP`
                : ""}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">
              Biaya Dibagikan
            </p>
            <p
              className={`mt-2 text-xl sm:text-2xl font-semibold tracking-tight tabular ${
                report.estimatedSharedCost !== null &&
                report.estimatedSharedCost > 0
                  ? "text-amber-700"
                  : "text-neutral-950"
              }`}
            >
              {report.estimatedSharedCost !== null
                ? formatRupiah(report.estimatedSharedCost)
                : "—"}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 tabular">
              {report.totalShared} unit dibagikan
              {report.sharedCostMissingProducts > 0
                ? ` · ${report.sharedCostMissingProducts} tanpa HPP`
                : ""}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-neutral-500">
              Efisiensi Jual
            </p>
            <p className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-950 tabular">
              {formatPercent(report.sellThroughRate)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 tabular">
              {report.totalSold} / {report.totalProduced} unit terjual
            </p>
          </div>
        </div>
      </section>

      {/* Sorotan Produk Paling Laris & Evaluasi Limbah */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500">
              <Award className="h-3.5 w-3.5 text-amber-600" />
              Produk Paling Laris
            </span>
            {report.topSellingProduct &&
              report.topSellingProduct.soldOutDays > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 tabular">
                  <Flame className="h-3 w-3 text-amber-600" />
                  Habis awal {report.topSellingProduct.soldOutDays}×
                </span>
              )}
          </div>
          {report.topSellingProduct ? (
            <>
              <p className="text-lg font-semibold text-neutral-950">
                {report.topSellingProduct.productName}
              </p>
              <p className="text-xs text-neutral-500 tabular">
                <strong className="font-semibold text-neutral-900">
                  {report.topSellingProduct.soldQty}{" "}
                  {report.topSellingProduct.unit}
                </strong>{" "}
                terjual ({formatPercent(report.topSellingProduct.sellThroughRate)}
                )
                {report.topSellingProduct.estimatedRevenue !== null &&
                  ` · Omzet ${formatRupiah(report.topSellingProduct.estimatedRevenue)}`}
              </p>
            </>
          ) : (
            <p className="text-xs text-neutral-400">—</p>
          )}
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">
              Prioritas Evaluasi Limbah
            </span>
            <Link
              href="/rencana-besok"
              className="no-print inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 hover:text-brand-900"
            >
              Atur target besok
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
          {report.highestWasteProduct ? (
            <>
              <p className="text-lg font-semibold text-neutral-950">
                {report.highestWasteProduct.productName}
              </p>
              <p className="text-xs text-neutral-500 tabular">
                <strong className="font-semibold text-rose-600">
                  {report.highestWasteProduct.wastedQty}{" "}
                  {report.highestWasteProduct.unit}
                </strong>{" "}
                terbuang ({formatPercent(report.highestWasteProduct.wasteRate)})
                {report.highestWasteProduct.estimatedWasteCost !== null
                  ? ` · Rugi ${formatRupiah(report.highestWasteProduct.estimatedWasteCost)}`
                  : " · HPP belum diisi"}
              </p>
            </>
          ) : (
            <p className="text-xs text-neutral-500">
              Tidak ada produk terbuang pada periode ini.
            </p>
          )}
        </div>
      </section>

      {/* Grafik Tren Omzet & Biaya Terbuang */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-neutral-900 mb-4 tabular">
          Tren Omzet, Biaya Terbuang & Biaya Dibagikan ({periodDays} Hari)
        </h2>
        <RevenueChart data={report.daily} height={240} />
      </section>

      {/* Tabel Performa & Profitabilitas per Produk */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200/80 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-900">
            Performa per Produk
          </h2>
          <span className="text-[11px] text-neutral-400">
            Diurutkan berdasarkan omzet estimasi
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200/80 bg-[#f7f3ea] text-neutral-500">
              <tr>
                <th className="px-4 py-3 font-medium">Produk</th>
                <th className="px-3 py-3 font-medium text-right">Terjual</th>
                <th className="px-3 py-3 font-medium text-right">Omzet</th>
                <th className="px-3 py-3 font-medium text-right">Terbuang</th>
                <th className="px-3 py-3 font-medium text-right">
                  Biaya Terbuang
                </th>
                <th className="px-3 py-3 font-medium text-right">
                  Biaya Dibagikan
                </th>
                <th className="px-4 py-3 font-medium text-right">
                  Est. Laba Kotor
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200/70">
              {report.perProduct.map((row) => (
                <tr
                  key={row.productId}
                  className="hover:bg-neutral-50/70 transition-colors"
                >
                  <td className="px-4 py-3 font-medium text-neutral-950 whitespace-nowrap">
                    {row.productName}
                    <span className="ml-1.5 text-[11px] font-normal text-neutral-400 tabular">
                      {formatPercent(row.sellThroughRate)} laku
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right tabular font-semibold text-neutral-900">
                    {row.soldQty}
                  </td>
                  <td className="px-3 py-3 text-right tabular text-neutral-700 whitespace-nowrap">
                    {row.estimatedRevenue !== null
                      ? formatRupiah(row.estimatedRevenue)
                      : "Tanpa harga"}
                  </td>
                  <td
                    className={`px-3 py-3 text-right tabular whitespace-nowrap ${
                      row.wastedQty > 0
                        ? "text-rose-600 font-medium"
                        : "text-neutral-400"
                    }`}
                  >
                    {row.wastedQty} ({formatPercent(row.wasteRate)})
                  </td>
                  <td className="px-3 py-3 text-right tabular text-rose-700 whitespace-nowrap">
                    {row.wastedQty === 0
                      ? "—"
                      : row.estimatedWasteCost !== null
                        ? formatRupiah(row.estimatedWasteCost)
                        : "Tanpa HPP"}
                  </td>
                  <td className="px-3 py-3 text-right tabular text-amber-700 whitespace-nowrap">
                    {row.sharedQty === 0
                      ? "—"
                      : row.estimatedSharedCost !== null
                        ? formatRupiah(row.estimatedSharedCost)
                        : "Tanpa HPP"}
                  </td>
                  <td className="px-4 py-3 text-right tabular font-semibold whitespace-nowrap">
                    {row.estimatedGrossProfit !== null ? (
                      <span
                        className={
                          row.estimatedGrossProfit < 0
                            ? "text-rose-600"
                            : "text-neutral-950"
                        }
                      >
                        {formatRupiah(row.estimatedGrossProfit)}
                      </span>
                    ) : (
                      <span className="font-normal text-neutral-400">
                        Lengkapi HPP
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Asisten Strategi AI berbasis Laporan */}
      <AiAdvisorPanel
        anchorDate={today}
        periodDays={periodDays}
        products={products}
        records={records}
      />

      {/* Catatan Transparansi Akuntansi */}
      <div className="rounded-xl border border-neutral-200/80 bg-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-neutral-500">
        <div className="flex items-start gap-2">
          <Info className="h-4 w-4 text-brand-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Laba kotor hanya menjumlahkan produk yang memiliki{" "}
            <strong className="font-medium text-neutral-800">
              harga jual dan HPP
            </strong>
            . Laba kotor = omzet − HPP unit terjual; angka &quot;setelah limbah
            &amp; bonus&quot; sudah mengurangi HPP unit yang terbuang dan
            dibagikan. Biaya terbuang (HPP × unit terbuang) dan biaya dibagikan
            (HPP × unit dibagikan/bonus) ditampilkan terpisah dan tidak dihitung
            dua kali. Semua angka belum dikurangi biaya operasional tetap
            (listrik, gas, sewa).
          </p>
        </div>
        <Link
          href="/produk"
          className="no-print inline-flex items-center gap-1 font-medium text-brand-700 hover:text-brand-900 shrink-0"
        >
          Lengkapi HPP
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
