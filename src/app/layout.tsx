import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { GaConsentGateMount } from "@/components/GaConsentGateMount";

export const metadata: Metadata = {
  title: "CurateAI — Your Daily Digest",
  description:
    "AI-curated content from across the web, with transparent recommendations",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
      {children}
      <GaConsentGateMount />
    </body>
    </html>
  );
}
