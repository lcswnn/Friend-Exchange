import type { Metadata } from "next";
import { ExchangePage } from "@/components/market/ExchangePage";

export const metadata: Metadata = { title: "Your exchange | Backed" };

export default function Page() {
  return <ExchangePage />;
}
