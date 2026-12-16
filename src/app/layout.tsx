import type { Metadata } from "next";
import "./globals.css";
import { AppStoreProvider } from "@/hooks/useAppStore";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: "LarisRapi — Asisten Operasional & Analitik UMKM",
  description:
    "Asisten operasional UMKM roti dan jajanan harian: catat produksi dengan bahasa sehari-hari, pantau omzet, laba kotor, limbah, dan biaya dibagikan, serta dapatkan saran produksi besok secara deterministik. Mendukung SDG 8.",
  icons: {
    icon: "/icon.png",
    apple: "/icon.png",
    shortcut: "/icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body>
        <AppStoreProvider>
          <AppShell>{children}</AppShell>
        </AppStoreProvider>
      </body>
    </html>
  );
}
