"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Flame,
  Loader2,
  MessageCircle,
  RefreshCw,
  Sparkles,
  Tag,
  TrendingDown,
  Wallet,
} from "lucide-react";
import type { AiActionItem, AiInsightsPayload } from "@/domain/ai-context";
import type { ReportPeriodDays } from "@/domain/financial-report";
import type { DailyRecord, Product } from "@/domain/types";

interface AiAdvisorPanelProps {
  anchorDate: string;
  periodDays: ReportPeriodDays;
  products: Product[];
  records: DailyRecord[];
}

function CategoryIcon({ category }: { category: AiActionItem["category"] }) {
  switch (category) {
    case "waste":
      return <TrendingDown className="h-3.5 w-3.5 text-rose-600" />;
    case "stockout":
      return <Flame className="h-3.5 w-3.5 text-amber-600" />;
    case "profit":
      return <Wallet className="h-3.5 w-3.5 text-neutral-700" />;
    case "promo":
      return <Tag className="h-3.5 w-3.5 text-brand-700" />;
  }
}

export function AiAdvisorPanel({
  anchorDate,
  periodDays,
  products,
  records,
}: AiAdvisorPanelProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    engine: string;
    mode: string;
    periodDays: ReportPeriodDays;
    insights: AiInsightsPayload;
    signature: string;
  } | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  // Signature lengkap agar UI tahu jika ada perubahan produk (termasuk HPP) atau catatan lama
  const dataSignature = useMemo(() => {
    const prodSig = products
      .map(
        (p) =>
          `${p.id}:${p.name}:${p.costPerUnit ?? ""}:${p.sellingPrice ?? ""}:${p.defaultBatchQty}:${p.isActive ? 1 : 0}`
      )
      .join("|");
    const recSig = records
      .map(
        (r) =>
          `${r.id}:${r.date}:${r.producedQty}:${r.soldQty}:${r.sharedQty}:${r.wastedQty}:${r.soldOutBeforeClose ? 1 : 0}:${r.soldOutTime ?? ""}:${r.notes ?? ""}`
      )
      .join("|");
    return `${anchorDate}#${periodDays}#${prodSig}#${recSig}`;
  }, [anchorDate, periodDays, products, records]);

  useEffect(() => {
    if (records.length === 0) {
      setResult(null);
      setError(null);
    }
  }, [records.length]);

  const isStale = result !== null && result.signature !== dataSignature;

  const handleAnalyze = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    setCopyState("idle");

    const requestSignature = dataSignature;
    const requestPeriodDays = periodDays;

    try {
      const res = await fetch("/api/ai-insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anchorDate,
          periodDays: requestPeriodDays,
          products,
          records,
        }),
      });
      if (!res.ok) throw new Error("Gagal mengambil analisis");
      const data = (await res.json()) as {
        engine: string;
        mode: string;
        insights: AiInsightsPayload;
      };
      setResult({
        engine: data.engine,
        mode: data.mode,
        periodDays: requestPeriodDays,
        insights: data.insights,
        signature: requestSignature,
      });
    } catch {
      setError("Tidak dapat memuat analisis AI saat ini. Coba lagi.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPromo = async () => {
    if (!result) return;
    const text = result.insights.whatsappPromo.message;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      // Fallback untuk browser/WebView yang memblokir Clipboard API
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    setCopyState(ok ? "copied" : "failed");
    setTimeout(() => setCopyState("idle"), ok ? 2000 : 4000);
  };

  return (
    <section className="no-print rounded-2xl border border-neutral-200/80 bg-white overflow-hidden">
      <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200/70">
        <div className="flex items-center gap-2.5">
          <span className="h-7 w-7 rounded-lg bg-brand-50 border border-brand-200/80 text-brand-700 flex items-center justify-center shrink-0">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-neutral-950">
              Asisten Strategi AI
            </h2>
            <p className="text-[11px] text-neutral-500">
              {result
                ? result.mode === "ai-gemini"
                  ? `${result.engine} · Berbasis angka deterministik ${result.periodDays} hari${isStale ? " · Data berubah" : ""}`
                  : `Mode lokal deterministik (${result.periodDays} hari)${isStale ? " · Data berubah" : ""}`
                : `Analisis aksi besok & draf promo WhatsApp dari data ${periodDays} hari`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAnalyze}
          disabled={loading || records.length === 0}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all active:scale-95 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            result && !isStale
              ? "border border-neutral-200/90 bg-[#f7f3ea] hover:bg-neutral-100 text-neutral-700"
              : "bg-brand-700 hover:bg-brand-800 text-white"
          }`}
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : result ? (
            <RefreshCw className="h-3.5 w-3.5" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {loading
            ? "Menganalisis..."
            : result
              ? isStale
                ? "Perbarui Analisis"
                : "Analisis Ulang"
              : "Buat Analisis AI"}
        </button>
      </div>

      {error && (
        <div className="px-5 py-3 text-xs text-rose-700 bg-rose-50/70 border-b border-rose-200/70">
          {error}
        </div>
      )}

      {!result && !loading && (
        <div className="px-5 py-4 bg-[#f7f3ea] flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
          <span>
            Dapatkan 3 langkah operasional besok & draf pesan promo WA siap kirim
            tanpa mengarang angka toko Anda.
          </span>
        </div>
      )}

      {loading && !result && (
        <div className="p-5 space-y-3 animate-pulse">
          <div className="h-4 w-2/3 rounded bg-neutral-100" />
          <div className="h-3 w-full rounded bg-neutral-100" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
            <div className="h-20 rounded-xl bg-neutral-100" />
            <div className="h-20 rounded-xl bg-neutral-100" />
            <div className="h-20 rounded-xl bg-neutral-100" />
          </div>
        </div>
      )}

      {result && (
        <div className="p-5 space-y-5 animate-enter">
          {/* Headline & Ringkasan */}
          <div className="space-y-1">
            <p className="text-[15px] font-semibold text-neutral-950 leading-snug">
              {result.insights.headline}
            </p>
            <p className="text-xs text-neutral-600 leading-relaxed">
              {result.insights.summary}
            </p>
          </div>

          {/* 3 Aksi Taktis */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {result.insights.actions.map((action, idx) => (
              <div
                key={`${action.title}-${idx}`}
                className="rounded-xl border border-neutral-200/80 bg-[#f7f3ea] p-3.5 space-y-1.5"
              >
                <div className="flex items-center gap-1.5">
                  <CategoryIcon category={action.category} />
                  <h3 className="text-xs font-semibold text-neutral-900">
                    {action.title}
                  </h3>
                </div>
                <p className="text-xs text-neutral-600 leading-relaxed">
                  {action.detail}
                </p>
              </div>
            ))}
          </div>

          {/* Draf Pesan Promo WA Siap Salin */}
          <div className="rounded-xl border border-brand-200/80 bg-brand-50/40 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-950">
                <MessageCircle className="h-3.5 w-3.5 text-brand-700" />
                Draf Promo WhatsApp · {result.insights.whatsappPromo.targetProduct}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyPromo}
                  aria-live="polite"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-brand-200 bg-white hover:bg-brand-50 text-[11px] font-medium text-brand-900 transition-all active:scale-95 cursor-pointer"
                >
                  {copyState === "copied" ? (
                    <>
                      <Check className="h-3 w-3 text-neutral-900" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Salin
                    </>
                  )}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(result.insights.whatsappPromo.message)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-[11px] font-medium text-white transition-all active:scale-95"
                >
                  <MessageCircle className="h-3 w-3" />
                  Kirim ke WA
                </a>
              </div>
            </div>
            <p className="text-xs text-neutral-700 leading-relaxed whitespace-pre-line select-all">
              {result.insights.whatsappPromo.message}
            </p>
            {copyState === "failed" && (
              <p role="status" className="text-[11px] text-rose-700">
                Browser memblokir salin otomatis. Ketuk teks di atas untuk memilihnya, lalu salin manual.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
