import { Analytics } from "@vercel/analytics/next";
import type { Metadata } from "next";
import { Patrick_Hand, Space_Mono } from "next/font/google";
import { Suspense } from "react";
import { ScrollToTop } from "@/components/ScrollToTop";
import "./globals.css";

const patrickHand = Patrick_Hand({
  variable: "--font-patrick-hand",
  weight: "400",
  subsets: ["latin"],
});

const spaceMono = Space_Mono({
  variable: "--font-space-mono",
  weight: ["400", "700"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Mutuals",
  description: "A play-money stock market where your friends are the stocks.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${patrickHand.variable} ${spaceMono.variable} antialiased`}>
      <body className="min-h-screen">
        <Suspense>
          <ScrollToTop />
        </Suspense>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
