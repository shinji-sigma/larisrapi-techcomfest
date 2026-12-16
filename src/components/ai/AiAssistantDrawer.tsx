"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Send, Sparkles, Trash2, X } from "lucide-react";
import { useAppStore } from "@/hooks/useAppStore";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  engine?: string;
}

const QUICK_PROMPTS = [
  "Produk mana yang paling bikin rugi terbuang minggu ini?",
  "Kalau modal besok Rp 250.000, prioritas produksi apa?",
  "Buatkan ide promo sore buat habisin stok sisa!",
  "Evaluasi produk yang sering habis sebelum tutup & solusinya.",
];

interface AiAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function AiAssistantDrawer({ open, onClose }: AiAssistantDrawerProps) {
  const { today, products, records } = useAppStore();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anchorDate: today,
          products,
          records,
          messages: nextHistory.slice(-10).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });
      if (!res.ok) throw new Error("HTTP error");
      const data = (await res.json()) as {
        engine: string;
        reply: string;
      };
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data.reply,
          engine: data.engine,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content:
            "Maaf, koneksi ke asisten AI sedang terganggu. Coba ulangi beberapa saat lagi.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Asisten UMKM LarisRapi AI"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Tutup asisten AI"
        onClick={onClose}
        className="fixed inset-0 bg-neutral-950/20 backdrop-blur-[2px] transition-opacity cursor-default"
      />

      {/* Drawer Panel */}
      <div className="relative z-10 w-full max-w-md bg-white h-full border-l border-neutral-200/80 flex flex-col shadow-[0_0_40px_rgba(0,0,0,0.08)] animate-enter">
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-200/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="h-8 w-8 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-700 flex items-center justify-center">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-neutral-950">
                Tanya Asisten UMKM
              </h2>
              <p className="text-[11px] text-neutral-500 tabular">
                Membaca {products.length} produk · {records.length} catatan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 transition-colors cursor-pointer"
                title="Bersihkan percakapan"
                aria-label="Bersihkan percakapan"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 transition-colors cursor-pointer"
              aria-label="Tutup"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 bg-[#FBFBFD]">
          {messages.length === 0 ? (
            <div className="space-y-4 pt-2">
              <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 space-y-1.5">
                <p className="text-xs font-semibold text-neutral-900">
                  Konsultasi berbasis data toko Anda
                </p>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Tanyakan evaluasi kerugian limbah, prioritas modal besok, atau
                  ide promo sore. Jawaban merujuk angka deterministik toko Anda.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium text-neutral-400">
                  Pertanyaan cepat
                </p>
                <div className="space-y-1.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="w-full text-left px-3.5 py-2.5 rounded-xl border border-neutral-200/80 bg-white hover:border-amber-300 hover:bg-amber-50/30 text-xs text-neutral-700 hover:text-neutral-950 transition-all active:scale-[0.99] cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                    msg.role === "user"
                      ? "bg-neutral-950 text-white"
                      : "bg-white border border-neutral-200/80 text-neutral-800"
                  }`}
                >
                  {msg.content}
                </div>
                {msg.engine && (
                  <span className="mt-1 px-1 text-[10px] text-neutral-400">
                    {msg.engine}
                  </span>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-neutral-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-700" />
              <span>Menganalisis data toko...</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-3.5 border-t border-neutral-200/80 bg-white flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tanya soal omzet, limbah, atau modal besok..."
            disabled={loading}
            className="flex-1 rounded-xl border border-neutral-200/90 bg-[#FBFBFD] focus:bg-white px-3.5 py-2 text-xs text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:border-amber-700 transition-colors"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="h-9 w-9 inline-flex items-center justify-center rounded-xl bg-amber-700 hover:bg-amber-800 disabled:bg-neutral-200 disabled:text-neutral-400 text-white transition-all active:scale-95 cursor-pointer disabled:cursor-not-allowed shrink-0"
            aria-label="Kirim pertanyaan"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
