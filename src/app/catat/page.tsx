"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Loader2,
  MessageSquareText,
  Plus,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { DraftReviewCard } from "@/components/entry/DraftReviewCard";
import { VoiceInputButton } from "@/components/entry/VoiceInputButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { formatDateId } from "@/domain/formatting";
import {
  createManualDraftItem,
  parseNaturalLanguageToDrafts,
} from "@/domain/nl-parser";
import {
  convertProductDraftToProduct,
  parseSimpleProductsFallback,
  type ProductDraftItem,
} from "@/domain/product-import";
import type { DraftRecordItem } from "@/domain/types";
import {
  convertDraftToRecord,
  hasBlockingErrors,
  hasWarnings,
  revalidateDraftBatch,
} from "@/domain/validation";
import { useAppStore } from "@/hooks/useAppStore";

const PRESET_EXAMPLES = [
  {
    label: "Cerita WA & lusin (AI)",
    text: "Pagi bikin donat 4 lusin, laku 35, 5 buat tetangga, sisanya udah keras dibuang. Risol bikin 30 ludes jam 2 siang karena ramai makan siang.",
  },
  {
    label: "Semua terjual habis",
    text: "Hari ini semua terjual habis jam 3 sore",
  },
  {
    label: "Sisa dibuang",
    text: "Buat 40 donat, terjual 31, dibagikan 4, sisanya dibuang",
  },
  {
    label: "Uji angka salah",
    text: "Buat 20 donat, terjual 25, dibagikan 2",
  },
];

interface ParseMeta {
  engine: string;
  mode: "ai-hybrid" | "local-only" | "local-fallback";
  aiSummary?: string | null;
  fallbackReason?: string | null;
}

function CatatPageContent() {
  const searchParams = useSearchParams();
  const { today, products, records, upsertRecords, upsertProduct, resetToDemo } =
    useAppStore();

  const initialDateParam = searchParams.get("date");
  const initialProductParam = searchParams.get("productId");

  const [selectedDate, setSelectedDate] = useState<string>(
    initialDateParam || today
  );
  const [mode, setMode] = useState<"natural" | "manual">(
    initialProductParam ? "manual" : "natural"
  );
  const [nlInput, setNlInput] = useState<string>("");
  const [drafts, setDrafts] = useState<DraftRecordItem[]>([]);
  const [parsing, setParsing] = useState<boolean>(false);
  const [parseMeta, setParseMeta] = useState<ParseMeta | null>(null);
  const [lastParsedInput, setLastParsedInput] = useState<string>("");
  const [confirmWarnings, setConfirmWarnings] = useState<boolean>(false);
  const [savedSummary, setSavedSummary] = useState<{
    count: number;
    date: string;
  } | null>(null);

  const voiceBaseRef = useRef<string>("");

  useEffect(() => {
    if (initialDateParam) setSelectedDate(initialDateParam);
  }, [initialDateParam]);

  useEffect(() => {
    if (!initialProductParam || products.length === 0) return;
    const prod = products.find((p) => p.id === initialProductParam);
    if (!prod) return;
    const dateToUse = initialDateParam || today;
    const existing = records.find(
      (r) => r.date === dateToUse && r.productId === prod.id
    );
    const manualDraft = createManualDraftItem(dateToUse, prod, existing);
    setDrafts(revalidateDraftBatch([manualDraft], products, records));
    setMode("manual");
  }, [initialProductParam, initialDateParam, products, records, today]);

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    setSavedSummary(null);
    if (drafts.length > 0) {
      const shifted = drafts.map((d) => ({ ...d, date: nextDate }));
      setDrafts(revalidateDraftBatch(shifted, products, records));
    }
  };

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive),
    [products]
  );

  const needsAiStoryParsing = useMemo(() => {
    const trimmed = nlInput.trim();
    if (!trimmed) return false;
    return (
      /\b(loyang|boks|box|pack|karton|kecuali)\b/i.test(trimmed) ||
      /[.!?]\s+[A-Za-z]/.test(trimmed)
    );
  }, [nlInput]);

  const isAlreadyParsed =
    parseMeta !== null &&
    nlInput.trim().length > 0 &&
    nlInput.trim() === lastParsedInput;

  // Pratinjau responsif real-time lokal saat mengetik (untuk kalimat standar 1 produk/baris)
  const livePreviewDrafts = useMemo(() => {
    if (
      mode !== "natural" ||
      !nlInput.trim() ||
      needsAiStoryParsing ||
      isAlreadyParsed
    ) {
      return [];
    }
    return parseNaturalLanguageToDrafts(nlInput, selectedDate, products, records);
  }, [mode, nlInput, selectedDate, products, records, needsAiStoryParsing, isAlreadyParsed]);

  const handleVoiceTranscript = (transcript: string, isFinal: boolean) => {
    if (!voiceBaseRef.current && nlInput.trim()) {
      voiceBaseRef.current = nlInput.trim();
    }
    const prefix = voiceBaseRef.current ? `${voiceBaseRef.current}\n` : "";
    const nextText = `${prefix}${transcript}`;
    setNlInput(nextText);
    if (isFinal) {
      voiceBaseRef.current = nextText;
    }
  };

  const handleParseNaturalLanguage = async () => {
    if (!nlInput.trim() || parsing) return;
    setSavedSummary(null);
    setConfirmWarnings(false);
    setParsing(true);

    try {
      const response = await fetch("/api/parse-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawInput: nlInput,
          date: selectedDate,
          products,
          existingRecords: records,
        }),
      });

      if (!response.ok) {
        throw new Error("HTTP error");
      }

      const data = (await response.json()) as {
        engine: string;
        mode?: "ai-hybrid" | "local-only" | "local-fallback";
        aiSummary?: string | null;
        fallbackReason?: string | null;
        drafts: DraftRecordItem[];
      };

      setDrafts(revalidateDraftBatch(data.drafts, products, records));
      setLastParsedInput(nlInput.trim());
      setParseMeta({
        engine: data.engine,
        mode: data.mode ?? "local-only",
        aiSummary: data.aiSummary ?? null,
        fallbackReason: data.fallbackReason ?? null,
      });
    } catch {
      // Fallback mulus 100% offline di browser
      const localDrafts = parseNaturalLanguageToDrafts(
        nlInput,
        selectedDate,
        products,
        records
      );
      setDrafts(localDrafts);
      setParseMeta({
        engine: "deterministic-local-parser",
        mode: "local-fallback",
        fallbackReason: "Offline / server tidak terjangkau",
      });
    } finally {
      setParsing(false);
    }
  };

  const handleAddManualRow = (productId?: string) => {
    setSavedSummary(null);
    setConfirmWarnings(false);
    setParseMeta(null);
    const alreadyInDraft = new Set(drafts.map((d) => d.matchedProductId));
    const chosenProduct = productId
      ? products.find((p) => p.id === productId) ?? null
      : activeProducts.find((p) => !alreadyInDraft.has(p.id)) ??
        activeProducts[0] ??
        null;

    const existing = chosenProduct
      ? records.find(
          (r) => r.date === selectedDate && r.productId === chosenProduct.id
        )
      : undefined;

    const nextDraft = createManualDraftItem(
      selectedDate,
      chosenProduct,
      existing
    );
    setDrafts(revalidateDraftBatch([...drafts, nextDraft], products, records));
  };

  const handleLoadAllActiveManual = () => {
    setSavedSummary(null);
    setConfirmWarnings(false);
    setParseMeta(null);
    const batch = activeProducts.map((p) => {
      const existing = records.find(
        (r) => r.date === selectedDate && r.productId === p.id
      );
      return createManualDraftItem(selectedDate, p, existing);
    });
    setDrafts(revalidateDraftBatch(batch, products, records));
  };

  const handleDraftChange = (updated: DraftRecordItem) => {
    setSavedSummary(null);
    const next = drafts.map((d) => (d.tempId === updated.tempId ? updated : d));
    setDrafts(revalidateDraftBatch(next, products, records));
  };

  const handleDraftRemove = (tempId: string) => {
    const next = drafts.filter((d) => d.tempId !== tempId);
    setDrafts(revalidateDraftBatch(next, products, records));
    if (next.length === 0) setParseMeta(null);
  };

  const handleQuickCreateProduct = async (name: string, tempId: string) => {
    let createdDraft: ProductDraftItem | undefined;
    try {
      const res = await fetch("/api/ai-products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "text",
          text: name,
          existingProducts: products,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { drafts?: ProductDraftItem[] };
        createdDraft = data.drafts?.[0];
      }
    } catch {
      // fallback di bawah
    }

    if (!createdDraft) {
      createdDraft = parseSimpleProductsFallback(name, products)[0];
    }
    if (!createdDraft) return;

    const newProduct = convertProductDraftToProduct(createdDraft, products);
    upsertProduct(newProduct);
    const hasExisting = products.some((p) => p.id === newProduct.id);
    const nextProducts = hasExisting
      ? products.map((p) => (p.id === newProduct.id ? newProduct : p))
      : [...products, newProduct];
    setDrafts((prev) => {
      const nextDrafts = prev.map((d) =>
        d.tempId === tempId
          ? {
              ...d,
              matchedProductId: newProduct.id,
              detectedProductName: newProduct.name,
            }
          : d
      );
      return revalidateDraftBatch(nextDrafts, nextProducts, records);
    });
  };

  const blockingErrors = hasBlockingErrors(drafts);
  const anyWarnings = hasWarnings(drafts);
  const canSave =
    drafts.length > 0 && !blockingErrors && (!anyWarnings || confirmWarnings);

  const handleSaveAll = () => {
    if (!canSave) return;
    const finalized = drafts.map((draft) => {
      const existing = records.find(
        (r) => r.date === draft.date && r.productId === draft.matchedProductId
      );
      return convertDraftToRecord(draft, products, existing);
    });
    upsertRecords(finalized);
    setSavedSummary({ count: finalized.length, date: selectedDate });
    setDrafts([]);
    setNlInput("");
    setLastParsedInput("");
    voiceBaseRef.current = "";
    setParseMeta(null);
    setConfirmWarnings(false);
  };

  return (
    <div className="space-y-8 animate-enter">
      {/* Header Ringkas */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-neutral-950">
            Catat Harian
          </h1>
          <p className="text-sm text-neutral-500 mt-1 tabular">
            {formatDateId(selectedDate)}
          </p>
        </div>

        <input
          type="date"
          value={selectedDate}
          onChange={(e) => handleDateChange(e.target.value)}
          className="self-start sm:self-auto rounded-xl border border-neutral-200/80 bg-white px-3 py-2 text-xs font-medium text-neutral-800 focus:outline-none focus:border-amber-700 tabular cursor-pointer"
        />
      </div>

      {/* Empty State jika belum ada produk sama sekali */}
      {products.length === 0 && (
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-neutral-950">
              Belum ada daftar produk
            </p>
            <p className="text-xs text-neutral-500">
              Tambahkan produk roti/jajanan Anda terlebih dahulu, atau muat
              simulasi demo 7 hari.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/produk"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium transition-all active:scale-95"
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
        </div>
      )}

      {/* Banner Sukses Simpan */}
      {savedSummary && (
        <div className="animate-enter rounded-2xl border border-neutral-200/80 bg-white px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-neutral-900">
            <span className="h-6 w-6 rounded-full bg-neutral-900 text-white flex items-center justify-center shrink-0">
              <Check className="h-3.5 w-3.5" />
            </span>
            <span className="tabular">
              <strong>{savedSummary.count} catatan</strong> untuk{" "}
              {formatDateId(savedSummary.date, false)} tersimpan.
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs font-medium">
            <Link
              href={`/?date=${savedSummary.date}`}
              className="text-neutral-600 hover:text-neutral-950"
            >
              Ringkasan
            </Link>
            <Link
              href="/rencana-besok"
              className="inline-flex items-center gap-1 text-amber-700 hover:text-amber-800"
            >
              Rencana besok
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* Panel Input dengan Segmented Control */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            value={mode}
            onChange={setMode}
            options={[
              {
                value: "natural",
                label: "Bahasa Sehari-hari",
                icon: <MessageSquareText className="h-3.5 w-3.5" />,
              },
              {
                value: "manual",
                label: "Manual",
                icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
              },
            ]}
          />

          {mode === "natural" && products.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_EXAMPLES.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setNlInput(preset.text);
                    voiceBaseRef.current = preset.text;
                  }}
                  className="text-[11px] px-2.5 py-1 rounded-lg border border-neutral-200/80 bg-[#FBFBFD] hover:bg-neutral-100 text-neutral-600 hover:text-neutral-950 font-medium transition-all active:scale-95 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {mode === "natural" ? (
          <div className="space-y-4">
            <textarea
              id="nl-textarea"
              rows={3}
              value={nlInput}
              onChange={(e) => {
                setNlInput(e.target.value);
                voiceBaseRef.current = e.target.value;
              }}
              placeholder="Contoh: Buat 40 donat, terjual 31, dibagikan 4, sisanya dibuang"
              className="w-full rounded-xl border border-neutral-200/90 bg-[#FBFBFD] px-4 py-3 text-sm leading-relaxed text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:bg-white focus:border-amber-700 transition-colors"
            />

            {/* Petunjuk untuk cerita panjang / satuan kompleks */}
            {needsAiStoryParsing && !isAlreadyParsed && (
              <div className="animate-enter rounded-xl border border-amber-200/70 bg-amber-50/40 px-3.5 py-2.5 flex items-center gap-2 text-xs text-amber-950">
                <Sparkles className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                <span>
                  Teks cerita / pengecualian terdeteksi — klik{" "}
                  <strong>&ldquo;Periksa Draft&rdquo;</strong> agar AI
                  memisahkan produk, menghitung satuan, dan memvalidasi neraca.
                </span>
              </div>
            )}

            {/* Pratinjau Parsing Real-time */}
            {livePreviewDrafts.length > 0 && (
              <div className="animate-enter rounded-xl border border-neutral-200/80 bg-[#FBFBFD] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-neutral-500">
                  <span>
                    Pratinjau cepat ({livePreviewDrafts.length} baris)
                  </span>
                  <span>Klik &ldquo;Periksa Draft&rdquo; untuk ekstraksi & koreksi</span>
                </div>
                <div className="divide-y divide-neutral-200/70">
                  {livePreviewDrafts.map((item) => {
                    const prod = products.find(
                      (p) => p.id === item.matchedProductId
                    );
                    const errCount = item.issues.filter(
                      (i) => i.severity === "error"
                    ).length;
                    const hasSisanya = /\bsisa(?:nya)?\b/i.test(
                      item.rawSegment
                    );

                    return (
                      <div
                        key={item.tempId}
                        className="py-2 first:pt-0.5 last:pb-0 flex flex-wrap items-center justify-between gap-2 text-xs tabular"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-semibold ${
                              prod ? "text-neutral-950" : "text-rose-600"
                            }`}
                          >
                            {prod?.name ??
                              (item.detectedProductName
                                ? `"${item.detectedProductName}" (?)`
                                : "Produk belum dikenali")}
                          </span>
                          {errCount > 0 && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/80">
                              {errCount} perlu koreksi
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-neutral-600">
                          <span>
                            Buat{" "}
                            <strong className="text-neutral-900">
                              {item.producedQty ?? "—"}
                            </strong>
                          </span>
                          <span>
                            Jual{" "}
                            <strong className="text-neutral-900">
                              {item.soldQty ?? "—"}
                            </strong>
                          </span>
                          <span
                            className={
                              item.inferredFields.includes("sharedQty") &&
                              hasSisanya &&
                              (item.sharedQty ?? 0) > 0
                                ? "text-amber-800 font-medium"
                                : ""
                            }
                          >
                            Bagi <strong>{item.sharedQty ?? "—"}</strong>
                            {item.inferredFields.includes("sharedQty") &&
                              hasSisanya &&
                              (item.sharedQty ?? 0) > 0 && (
                                <span className="ml-1 text-[10px] bg-amber-100 text-amber-900 px-1 rounded">
                                  sisanya
                                </span>
                              )}
                          </span>
                          <span
                            className={
                              item.inferredFields.includes("wastedQty") &&
                              hasSisanya &&
                              (item.wastedQty ?? 0) > 0
                                ? "text-amber-800 font-medium"
                                : ""
                            }
                          >
                            Buang <strong>{item.wastedQty ?? "—"}</strong>
                            {item.inferredFields.includes("wastedQty") &&
                              hasSisanya &&
                              (item.wastedQty ?? 0) > 0 && (
                                <span className="ml-1 text-[10px] bg-amber-100 text-amber-900 px-1 rounded">
                                  sisanya
                                </span>
                              )}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <VoiceInputButton
                onTranscript={handleVoiceTranscript}
                disabled={parsing}
              />

              <button
                type="button"
                onClick={handleParseNaturalLanguage}
                disabled={!nlInput.trim() || parsing}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:bg-neutral-200 disabled:text-neutral-400 text-white text-xs font-medium transition-all active:scale-95 cursor-pointer disabled:cursor-not-allowed ml-auto"
              >
                {parsing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {parsing ? "Mengekstrak..." : "Periksa Draft"}
              </button>
            </div>
          </div>
        ) : activeProducts.length === 0 ? (
          <p className="text-xs text-neutral-400">
            Tambahkan produk terlebih dahulu di halaman Produk untuk mencatat
            secara manual.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {activeProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleAddManualRow(p.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200/90 bg-[#FBFBFD] hover:bg-neutral-100 text-xs font-medium text-neutral-800 transition-all active:scale-95 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 text-neutral-400" />
                {p.name}
              </button>
            ))}
            <button
              type="button"
              onClick={handleLoadAllActiveManual}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium transition-all active:scale-95 cursor-pointer"
            >
              Muat Semua ({activeProducts.length})
            </button>
          </div>
        )}
      </section>

      {/* Tahap Review & Validasi Draft */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-neutral-900">
              Pemeriksaan Draft
            </h2>
            {drafts.length > 0 && (
              <span className="text-xs font-medium text-neutral-500 tabular">
                · {drafts.length} baris
              </span>
            )}
            {parseMeta && drafts.length > 0 && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${
                  parseMeta.mode === "ai-hybrid"
                    ? "bg-amber-50 text-amber-800 border border-amber-200/80"
                    : "bg-neutral-100 text-neutral-600"
                }`}
              >
                {parseMeta.mode === "ai-hybrid" && (
                  <Sparkles className="h-3 w-3 text-amber-600" />
                )}
                {parseMeta.mode === "ai-hybrid"
                  ? `Ekstraksi ${parseMeta.engine} · Validasi deterministik`
                  : parseMeta.mode === "local-fallback"
                    ? "Parser lokal (AI sedang sibuk/offline)"
                    : "Parser lokal deterministik"}
              </span>
            )}
          </div>
          {drafts.length > 0 && products.length > 0 && (
            <button
              type="button"
              onClick={() => handleAddManualRow()}
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-950 px-2.5 py-1 rounded-lg hover:bg-neutral-100 transition-all active:scale-95 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah baris
            </button>
          )}
        </div>

        {parseMeta?.aiSummary && (
          <div className="animate-enter rounded-xl border border-amber-200/80 bg-amber-50/50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-950">
            <Sparkles className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
            <span>{parseMeta.aiSummary}</span>
          </div>
        )}

        {drafts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-300/80 bg-white/50 py-10 px-4 text-center text-xs text-neutral-400">
            Draft akan muncul di sini untuk diperiksa dan divalidasi sebelum
            disimpan.
          </div>
        ) : (
          <>
            <div className="space-y-3">
              {drafts.map((draft) => (
                <DraftReviewCard
                  key={draft.tempId}
                  draft={draft}
                  products={products}
                  onChange={handleDraftChange}
                  onRemove={handleDraftRemove}
                  onQuickCreateProduct={handleQuickCreateProduct}
                />
              ))}
            </div>

            {/* Footer Aksi Simpan */}
            <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 sm:p-5 space-y-3">
              {blockingErrors && (
                <div className="animate-enter flex items-center gap-2 rounded-xl bg-rose-50/80 border border-rose-200/70 px-3.5 py-2.5 text-xs text-rose-800">
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                  <span>Perbaiki error validasi di atas sebelum menyimpan.</span>
                </div>
              )}

              {!blockingErrors && anyWarnings && (
                <label className="animate-enter flex items-start gap-2.5 rounded-xl bg-amber-50/60 border border-amber-200/80 px-3.5 py-2.5 text-xs text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmWarnings}
                    onChange={(e) => setConfirmWarnings(e.target.checked)}
                    className="h-3.5 w-3.5 mt-0.5 rounded accent-amber-700"
                  />
                  <span>
                    Konfirmasi peringatan di atas dan tetap simpan catatan.
                  </span>
                </label>
              )}

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setDrafts([]);
                    setParseMeta(null);
                    setConfirmWarnings(false);
                  }}
                  className="text-xs font-medium text-neutral-500 hover:text-neutral-900 px-2.5 py-1.5 rounded-lg hover:bg-neutral-100 transition-colors cursor-pointer"
                >
                  Kosongkan
                </button>

                <button
                  type="button"
                  onClick={handleSaveAll}
                  disabled={!canSave}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-neutral-950 hover:bg-neutral-800 disabled:bg-neutral-200 disabled:text-neutral-400 text-white text-xs font-medium transition-all active:scale-95 tabular cursor-pointer disabled:cursor-not-allowed"
                >
                  <Check className="h-3.5 w-3.5" />
                  Simpan {drafts.length} Catatan
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export default function CatatPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-xs text-neutral-400">
          Memuat halaman pencatatan...
        </div>
      }
    >
      <CatatPageContent />
    </Suspense>
  );
}
