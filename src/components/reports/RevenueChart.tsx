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
      <div className="flex items-center gap-4 text-xs text-neutral-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-700" />
          Omzet estimasi
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-400" />
          Biaya terbuang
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
              stroke="#e5e5e5"
            />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "#737373" }}
              axisLine={{ stroke: "#e5e5e5" }}
              tickLine={false}
              minTickGap={20}
              dy={6}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "#737373" }}
              axisLine={false}
              tickLine={false}
              tickFormatter={formatAxisK}
            />
            <Tooltip
              cursor={{ fill: "rgba(0,0,0,0.03)" }}
              formatter={(value, name) => [
                formatRupiah(Number(value) || 0),
                name === "revenue" ? "Omzet estimasi" : "Biaya terbuang",
              ]}
              contentStyle={{
                backgroundColor: "#ffffff",
                borderColor: "#e5e5e5",
                borderRadius: "12px",
                boxShadow: "0 4px 16px rgba(0,0,0,0.06)",
                fontSize: "12px",
                fontVariantNumeric: "tabular-nums",
              }}
            />
            <Bar
              dataKey="revenue"
              name="revenue"
              fill="#b45309"
              radius={[4, 4, 0, 0]}
            />
            <Bar
              dataKey="wasteCost"
              name="wasteCost"
              fill="#fb7185"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
