import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: "SPK SAW - Perankingan Alternatif",
  description: "Sistem Pendukung Keputusan dengan metode Simple Additive Weighting (SAW).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
