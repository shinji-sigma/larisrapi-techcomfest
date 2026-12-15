import type { Metadata } from "next";
import "./globals.css";
import { AppStoreProvider } from "@/hooks/useAppStore";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: "LarisRapi — Catatan Harian & Rencana Produksi Roti/Jajanan",
  description:
    "Aplikasi pencatatan produksi, penjualan, sisa terbuang, penanda stok habis sebelum tutup, dan saran rencana produksi besok secara deterministik untuk penjual roti dan jajanan harian.",
  icons: {
    icon: "/icon.svg",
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
