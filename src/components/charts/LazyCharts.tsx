"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { TrendChart as TrendChartImpl } from "@/components/dashboard/TrendChart";
import type { RevenueChart as RevenueChartImpl } from "@/components/reports/RevenueChart";

/**
 * Recharts cukup besar (~380 KB sebelum gzip). Grafik dimuat terpisah setelah
 * angka utama tampil, dengan placeholder setinggi grafik agar tata letak tidak
 * bergeser (CLS 0).
 */
function ChartSkeleton({ height }: { height: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Memuat grafik">
      <div className="h-4 w-48 rounded bg-neutral-100" />
      <div
        className="w-full rounded-xl bg-neutral-50 animate-pulse"
        style={{ height }}
      />
    </div>
  );
}

const TrendChartDynamic = dynamic(
  () => import("@/components/dashboard/TrendChart").then((m) => m.TrendChart),
  { ssr: false, loading: () => <ChartSkeleton height={220} /> }
);

const RevenueChartDynamic = dynamic(
  () => import("@/components/reports/RevenueChart").then((m) => m.RevenueChart),
  { ssr: false, loading: () => <ChartSkeleton height={240} /> }
);

export function TrendChart(props: ComponentProps<typeof TrendChartImpl>) {
  return <TrendChartDynamic {...props} />;
}

export function RevenueChart(props: ComponentProps<typeof RevenueChartImpl>) {
  return <RevenueChartDynamic {...props} />;
}
