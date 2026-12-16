"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DailyFinancialPoint } from "@/domain/financial-report";
import { formatRupiah, formatShortDateId } from "@/domain/formatting";

interface RevenueChartProps {
  data: DailyFinancialPoint[];
  height?: number;
}

function formatAxisK(value: number): string {
  if (value === 0) return "0";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}jt`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}rb`;
  return String(value);
}

export function RevenueChart({ data, height = 240 }: RevenueChartProps) {
  const chartData = data.map((d) => ({
    ...d,
    label: formatShortDateId(d.date),
  }));

  const barSize = data.length <= 10 ? 24 : data.length <= 31 ? 10 : 5;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-brand-600" />
          Omzet estimasi
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-400" />
          Biaya terbuang
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-400" />
          Biaya dibagikan
        </span>
      </div>

      <div style={{ width: "100%", height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 4, left: -10, bottom: 0 }}
            barSize={barSize}
          >
            <CartesianGrid
              vertical={false}
              strokeDasharray="2 4"
              stroke="#e6e1d6"
            />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "#6f7c72" }}
              axisLine={{ stroke: "#e6e1d6" }}
              tickLine={false}
              minTickGap={20}
              dy={6}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "#6f7c72" }}
              axisLine={false}
              tickLine={false}
              tickFormatter={formatAxisK}
            />
            <Tooltip
              cursor={{ fill: "rgba(20, 86, 64, 0.05)" }}
              formatter={(value, name) => [
                formatRupiah(Number(value) || 0),
                name === "revenue"
                  ? "Omzet estimasi"
                  : name === "sharedCost"
                    ? "Biaya dibagikan"
                    : "Biaya terbuang",
              ]}
              contentStyle={{
                backgroundColor: "#fffdf8",
                borderColor: "#e5e0d3",
                borderRadius: "12px",
                boxShadow: "0 8px 24px rgba(8, 45, 32, 0.10)",
                fontSize: "12px",
                fontVariantNumeric: "tabular-nums",
              }}
            />
            <Bar
              dataKey="revenue"
              name="revenue"
              fill="#145640"
              radius={[4, 4, 0, 0]}
            />
            <Bar
              dataKey="wasteCost"
              name="wasteCost"
              fill="#fb7185"
              radius={[4, 4, 0, 0]}
            />
            <Bar
              dataKey="sharedCost"
              name="sharedCost"
              fill="#e8a33d"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
