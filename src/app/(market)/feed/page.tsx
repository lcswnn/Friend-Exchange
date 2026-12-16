import type { Metadata } from "next";
import { FeedPanel } from "@/components/market/FeedPanel";

export const metadata: Metadata = { title: "The feed | Backed" };

export default function FeedPage() {
  return <FeedPanel />;
}
