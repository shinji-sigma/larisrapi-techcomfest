import type { Metadata } from "next";
import "./globals.css";
import { AppStoreProvider } from "@/hooks/useAppStore";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: "LarisRapi — Asisten Operasional & Analitik UMKM Roti/Jajanan",
  description:
    "Asisten operasional UMKM roti dan jajanan harian untuk pencatatan produksi, analisis omzet & laba kotor, pengendalian limbah produksi, dan saran produksi besok secara deterministik.",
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
