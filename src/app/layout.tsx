import type { Metadata } from "next";
import "./globals.css";
import { AppStoreProvider } from "@/hooks/useAppStore";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: "LarisRapi",
  description: "Asisten Operasional & Analitik UMKM",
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
