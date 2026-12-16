"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bot,
  CalendarClock,
  ClipboardEdit,
  Download,
  History,
  LayoutDashboard,
  Package,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { AiAssistantDrawer } from "@/components/ai/AiAssistantDrawer";
import { useAppStore } from "@/hooks/useAppStore";

const NAV_ITEMS = [
  {
    href: "/",
    label: "Ringkasan",
    shortLabel: "Ringkas",
    icon: LayoutDashboard,
  },
  {
    href: "/catat",
    label: "Catat Harian",
    shortLabel: "Catat",
    icon: ClipboardEdit,
  },
  {
    href: "/rencana-besok",
    label: "Rencana Besok",
    shortLabel: "Besok",
    icon: CalendarClock,
  },
  { href: "/riwayat", label: "Riwayat", shortLabel: "Riwayat", icon: History },
  {
    href: "/laporan",
    label: "Laporan",
    shortLabel: "Laporan",
    icon: BarChart3,
  },
  { href: "/produk", label: "Produk", shortLabel: "Produk", icon: Package },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    products,
    records,
    resetToDemo,
    clearAllData,
    exportJson,
    importJson,
  } = useAppStore();
  const [notice, setNotice] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hasAnyData = products.length > 0 || records.length > 0;

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2600);
  };

  const handleLoadDemo = () => {
    if (hasAnyData) {
      const ok = window.confirm(
        "Muat ulang data simulasi demo 7 hari? Data lokal saat ini akan diganti.",
      );
      if (!ok) return;
    }
    resetToDemo();
    showNotice("Simulasi demo 7 hari dimuat (4 produk).");
  };

  const handleClearAll = () => {
    const ok = window.confirm(
      "Kosongkan seluruh produk dan catatan lokal agar kembali bersih dari nol?",
    );
    if (!ok) return;
    clearAllData();
    showNotice("Seluruh data lokal dikosongkan.");
  };

  const handleExport = () => {
    const data = exportJson();
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `larisrapi-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const res = importJson(text);
      if (res.ok) {
        showNotice("Data cadangan JSON berhasil dimuat.");
      } else {
        showNotice(res.error ?? "Gagal mengimpor file JSON.");
      }
    } catch {
      showNotice("Tidak dapat membaca file JSON.");
    }
  };

  return (
    <div className="min-h-screen flex flex-col text-neutral-900">
      {/* Top Navigation Minimalis + Glassmorphism */}
      <header className="sticky top-0 z-30 border-b border-brand-900/10 bg-[#fffdf8]/85 shadow-[0_1px_0_rgba(11,74,55,0.04),0_10px_30px_-24px_rgba(11,74,55,0.35)] backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            aria-label="LarisRapi — beranda"
            className="inline-flex items-center gap-2 shrink-0 group focus:outline-none"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-mark.png"
              alt=""
              width={542}
              height={391}
              className="h-9 w-auto transition-transform duration-150 group-hover:scale-105"
            />
            <span className="hidden min-[420px]:inline font-display font-semibold text-[19px] leading-none tracking-tight text-brand-900">
              LarisRapi
            </span>
          </Link>

          <nav
            aria-label="Navigasi utama"
            className="hidden lg:flex items-center gap-1"
          >
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative whitespace-nowrap px-2.5 xl:px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors duration-150 ${
                    active
                      ? "text-brand-900 bg-brand-50"
                      : "text-neutral-600 hover:text-brand-900 hover:bg-brand-50/60"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-2.5 xl:inset-x-3 -bottom-[13px] h-[2px] rounded-full bg-brand-700" />
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-medium text-brand-900 bg-brand-50 hover:bg-brand-100 border border-brand-200/70 transition-all active:scale-95 cursor-pointer"
              title="Tanya Asisten UMKM AI"
            >
              <Bot className="h-3.5 w-3.5 text-brand-700" />
              <span>Tanya AI</span>
            </button>

            <button
              type="button"
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-800 bg-amber-50/70 hover:bg-amber-100/80 border border-amber-200/70 transition-all active:scale-95 cursor-pointer"
              title="Muat simulasi demo 7 hari"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-600" />
              <span className="hidden xl:inline">
                {hasAnyData ? "Reset Demo" : "Muat Demo"}
              </span>
              <span className="xl:hidden">Demo</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center p-1.5 rounded-lg text-neutral-400 hover:text-neutral-950 hover:bg-neutral-100/80 transition-colors active:scale-95 cursor-pointer"
              title="Impor cadangan JSON"
              aria-label="Impor cadangan JSON"
            >
              <Upload className="h-3.5 w-3.5" />
            </button>

            {hasAnyData && (
              <>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="inline-flex items-center justify-center p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 transition-colors active:scale-95 cursor-pointer"
                  title="Kosongkan semua data"
                  aria-label="Kosongkan semua data"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex items-center justify-center p-1.5 rounded-lg text-neutral-400 hover:text-neutral-950 hover:bg-neutral-100/80 transition-colors active:scale-95 cursor-pointer"
                  title="Ekspor JSON"
                  aria-label="Ekspor JSON"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-24 lg:pb-14">
        {notice && (
          <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-4">
            <div className="animate-enter rounded-xl border border-neutral-200/80 bg-white px-4 py-2.5 text-xs font-medium text-neutral-800">
              {notice}
            </div>
          </div>
        )}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-7 sm:py-9">
          {children}
        </div>
        <footer className="no-print max-w-5xl mx-auto px-4 sm:px-6 pb-2 text-[11px] leading-relaxed text-neutral-500">
          LarisRapi · Asisten operasional UMKM roti & jajanan · Mendukung SDG 8
          (pekerjaan layak & pertumbuhan ekonomi) dengan menekan limbah dan
          mencegah stok habis sebelum tutup. Data tersimpan privat di perangkat
          Anda.
        </footer>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi bawah"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-brand-900/10 bg-[#fffdf8]/90 backdrop-blur-md px-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5"
      >
        <div className="grid grid-cols-6 gap-0.5 max-w-lg mx-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] font-medium transition-colors active:scale-95 ${
                  active
                    ? "text-brand-800 bg-brand-50/80"
                    : "text-neutral-500 hover:text-brand-800"
                }`}
              >
                <Icon
                  className="h-[18px] w-[18px]"
                  strokeWidth={active ? 2.2 : 1.75}
                />
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Drawer Tanya Asisten UMKM AI */}
      <AiAssistantDrawer open={aiOpen} onClose={() => setAiOpen(false)} />
    </div>
  );
}
