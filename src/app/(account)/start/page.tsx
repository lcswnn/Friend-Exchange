import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { StartCard } from "@/components/account/StartCard";
import { getViewer } from "@/lib/account";
import { redirectFor } from "@/lib/routes";

export const metadata: Metadata = { title: "Start an exchange · Mutuals" };

export default function StartPage() {
  return (
    <Suspense>
      <Start />
    </Suspense>
  );
}

async function Start() {
  const to = redirectFor("/start", (await getViewer()).viewer);
  if (to) redirect(to);
  return <StartCard />;
}
