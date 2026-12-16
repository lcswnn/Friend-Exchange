import type { Metadata } from "next";
import { FeedPanel } from "@/components/market/FeedPanel";

export const metadata: Metadata = { title: "The feed | Mutuals" };

export default function FeedPage() {
  return <FeedPanel />;
}
