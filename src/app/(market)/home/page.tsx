import type { Metadata } from "next";
import { Dashboard } from "@/components/market/Dashboard";
import { NextStep } from "@/components/market/NextStep";

export const metadata: Metadata = { title: "Mutuals" };
/** Skips a development check that fails for anyone not in an exchange yet, who sees the start card instead of this page. */
export const instant = false;

export default function HomePage() {
  return (
    <>
      <NextStep />
      <Dashboard />
    </>
  );
}
