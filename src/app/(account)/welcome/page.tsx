import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthCard } from "@/components/account/AuthCard";
import { WelcomeSteps } from "@/components/account/WelcomeSteps";
import { getViewer } from "@/lib/account";
import { redirectFor } from "@/lib/routes";

export const metadata: Metadata = { title: "Claim your ticker · Friend Exchange" };

export default function WelcomePage() {
  return (
    <Suspense fallback={<AuthCard title="Claim your ticker" seed="welcome-1" />}>
      <Welcome />
    </Suspense>
  );
}

async function Welcome() {
  const { viewer } = await getViewer();
  const to = redirectFor("/welcome", viewer);
  if (to) redirect(to);
  return <WelcomeSteps />;
}
