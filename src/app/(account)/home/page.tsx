import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthCard } from "@/components/account/AuthCard";
import { AvatarPortrait } from "@/components/AvatarPortrait";
import { ActionButton } from "@/components/sketch/SketchButton";
import { getViewer } from "@/lib/account";
import { redirectFor } from "@/lib/routes";
import { logOut } from "../actions";

export const metadata: Metadata = { title: "Friend Exchange" };

/** Placeholder until exchanges exist. */
export default function HomePage() {
  return (
    <Suspense fallback={<AuthCard title="You're listed" seed="home" />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const { viewer, account } = await getViewer();
  if (!account) redirect(redirectFor("/home", viewer) ?? "/login");
  return (
    <AuthCard title="You're listed" seed="home">
      <div className="flex flex-col items-center text-center">
        <AvatarPortrait options={account.avatar} seed={`avatar-${account.ticker}`} />
        <p className="mt-4 max-w-full text-3xl wrap-break-word">{account.name}</p>
        <p className="font-mono text-2xl font-bold">${account.ticker}</p>
        <p className="mt-6 mb-6 text-xl">No exchanges yet. They&apos;re coming next.</p>
        <form action={logOut}>
          <ActionButton type="submit" variant="ghost" seed="log-out">
            Log out
          </ActionButton>
        </form>
      </div>
    </AuthCard>
  );
}
