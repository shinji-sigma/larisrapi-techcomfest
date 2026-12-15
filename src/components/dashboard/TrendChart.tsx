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
import type { DailyTrendPoint } from "@/domain/daily-summary";
import { formatShortDateId } from "@/domain/formatting";

interface TrendChartProps {
  data: DailyTrendPoint[];
  height?: number;
}

export function TrendChart({ data, height = 220 }: TrendChartProps) {
  const chartData = data.map((point) => ({
    ...point,
    label: formatShortDateId(point.date),
  }));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-xs text-neutral-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-neutral-900" />
          Terjual
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-neutral-300" />
          Dibagikan
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-400" />
          Terbuang
        </span>
      </div>

      <div style={{ width: "100%", height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 6, right: 4, left: -22, bottom: 0 }}
            barSize={22}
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
              dy={6}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "#737373" }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: "rgba(0,0,0,0.03)" }}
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
              dataKey="sold"
              name="Terjual"
              stackId="a"
              fill="#171717"
              radius={[0, 0, 0, 0]}
            />
            <Bar
              dataKey="shared"
              name="Dibagikan"
              stackId="a"
              fill="#d4d4d4"
              radius={[0, 0, 0, 0]}
            />
            <Bar
              dataKey="wasted"
              name="Terbuang"
              stackId="a"
              fill="#fb7185"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
