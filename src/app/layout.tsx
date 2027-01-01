import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MMF Treasury Ops — Deposit Optimizer & SFC Compliance Portal",
  description:
    "Institutional Money Market Fund deposit placement optimizer with real-time HK SFC UT Code Chapter 8.2 pre-trade compliance crosschecking, Excel/paste ingestion, and deal blotter exports.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased selection:bg-blue-500/15">
        {children}
      </body>
    </html>
  );
}
