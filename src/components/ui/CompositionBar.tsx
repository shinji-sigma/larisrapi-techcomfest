"use client";

import React, { useState } from "react";
import { formatPercent, formatRupiah } from "@/domain/formatting";

export type SegmentKey = "sold" | "shared" | "wasted" | "remaining";

interface CompositionBarProps {
  producedQty: number;
  soldQty: number;
  sharedQty: number;
  wastedQty: number;
  remainingQty: number;
  unit: string;
  estimatedWasteCost: number | null;
  estimatedSharedCost: number | null;
}

interface SegmentInfo {
  key: SegmentKey;
  label: string;
  qty: number;
  pct: number;
  barClass: string;
  dotClass: string;
  textClass: string;
  extra?: string;
  extraClass?: string;
}

export function CompositionBar({
  producedQty,
  soldQty,
  sharedQty,
  wastedQty,
  remainingQty,
  unit,
  estimatedWasteCost,
  estimatedSharedCost,
}: CompositionBarProps) {
  const [hoveredKey, setHoveredKey] = useState<SegmentKey | null>(null);
  const [lockedKey, setLockedKey] = useState<SegmentKey | null>(null);

  const activeKey = hoveredKey ?? lockedKey;
  const denom = Math.max(producedQty, 1);

  const segments: SegmentInfo[] = [
    {
      key: "sold",
      label: "Terjual",
      qty: soldQty,
      pct: soldQty / denom,
      barClass: "bg-brand-600",
      dotClass: "bg-brand-600",
      textClass: "text-brand-700",
    },
    {
      key: "shared",
      label: "Dibagikan",
      qty: sharedQty,
      pct: sharedQty / denom,
      barClass: "bg-amber-400",
      dotClass: "bg-amber-400",
      textClass: "text-amber-700",
      extra:
        sharedQty > 0
          ? estimatedSharedCost !== null
            ? formatRupiah(estimatedSharedCost)
            : "tanpa HPP"
          : undefined,
      extraClass: "text-amber-700",
    },
    {
      key: "wasted",
      label: "Terbuang",
      qty: wastedQty,
      pct: wastedQty / denom,
      barClass: "bg-rose-500/85",
      dotClass: "bg-rose-500/85",
      textClass: "text-rose-700",
      extra:
        wastedQty > 0
          ? estimatedWasteCost !== null
            ? formatRupiah(estimatedWasteCost)
            : "tanpa HPP"
          : undefined,
      extraClass: "text-rose-700",
    },
    {
      key: "remaining",
      label: "Sisa",
      qty: remainingQty,
      pct: remainingQty / denom,
      barClass: "bg-neutral-300",
      dotClass: "bg-neutral-300",
      textClass: "text-neutral-600",
    },
  ];

  const activeSegment = segments.find((s) => s.key === activeKey) ?? null;

  const handleSegmentClick = (key: SegmentKey) => {
    setLockedKey((prev) => (prev === key ? null : key));
  };

  return (
    <div className="space-y-2.5">
      {/* Bar Horizontal Ramping Interaktif */}
      <div
        className="h-2 w-full rounded-full bg-neutral-100 overflow-hidden flex gap-[2px]"
        onMouseLeave={() => setHoveredKey(null)}
      >
        {segments
          .filter((s) => s.qty > 0)
          .map((seg) => {
            const isDimmed = activeKey !== null && activeKey !== seg.key;
            return (
              <button
                key={seg.key}
                type="button"
                onMouseEnter={() => setHoveredKey(seg.key)}
                onFocus={() => setHoveredKey(seg.key)}
                onBlur={() => setHoveredKey(null)}
                onClick={() => handleSegmentClick(seg.key)}
                style={{ width: `${seg.pct * 100}%` }}
                aria-label={`${seg.label}: ${seg.qty} ${unit} (${formatPercent(seg.pct)})`}
                className={`h-full first:rounded-l-full last:rounded-r-full transition-all duration-150 cursor-pointer focus:outline-none ${
                  seg.barClass
                } ${isDimmed ? "opacity-30" : "opacity-100 hover:brightness-110"}`}
              />
            );
          })}
      </div>

      {/* Ringkasan Angka Interaktif (sinkron saat hover/klik segmen) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {segments
            .filter((s) => s.key !== "remaining" || s.qty > 0)
            .map((seg) => {
              const isSelected = activeKey === seg.key;
              return (
                <button
                  key={seg.key}
                  type="button"
                  onMouseEnter={() => setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() => handleSegmentClick(seg.key)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-1 -mx-1 py-0.5 transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-neutral-100 text-neutral-950"
                      : activeKey !== null
                        ? "opacity-45 hover:opacity-100"
                        : "hover:bg-neutral-100/70"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${seg.dotClass}`} />
                  <span className="text-neutral-500">{seg.label}</span>
                  <span className={`font-semibold tabular ${seg.textClass}`}>
                    {seg.qty}
                  </span>
                </button>
              );
            })}
        </div>

        {/* Detail dinamis saat segmen di-hover/klik */}
        <div className="h-4 flex items-center text-[11px] tabular text-neutral-500">
          {activeSegment ? (
            <span className="animate-pop inline-flex items-center gap-1.5 font-medium text-neutral-700">
              <span>
                {activeSegment.label}: {formatPercent(activeSegment.pct)}
              </span>
              {activeSegment.extra && (
                <>
                  <span className="text-neutral-300">·</span>
                  <span className={activeSegment.extraClass ?? "text-neutral-600"}>
                    {activeSegment.extra}
                  </span>
                </>
              )}
            </span>
          ) : (
            <span>
              Laku{" "}
              <strong className="font-semibold text-neutral-800">
                {formatPercent(soldQty / denom)}
              </strong>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
