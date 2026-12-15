import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AuthCard } from "@/components/account/AuthCard";
import { MarketHeader } from "@/components/market/MarketHeader";
import { MarketProvider } from "@/components/market/MarketProvider";
import { getViewer } from "@/lib/account";
import { redirectFor } from "@/lib/routes";
import { ME, sampleExchanges } from "@/lib/sample-market";
import { supabaseEnv } from "@/lib/supabase/env";

/** Frame for every signed-in page: top bar, ticker tape, and the market they share. */
export default function MarketLayout({ children }: { children: ReactNode }) {
  if (!supabaseEnv()) {
    return (
      <Opening>
        <AuthCard title="Not open yet" seed="closed" intro="Accounts aren't switched on here yet." />
      </Opening>
    );
  }
  return (
    <Suspense fallback={<Opening />}>
      <Market>{children}</Market>
    </Suspense>
  );
}

async function Market({ children }: { children: ReactNode }) {
  const { viewer, account } = await getViewer();
  if (!account) redirect(redirectFor("/home", viewer) ?? "/login");
  return (
    <MarketProvider me={ME} exchanges={sampleExchanges(account)}>
      <MarketHeader />
      <p className="mx-auto max-w-[88rem] px-4 pt-4 text-lg leading-snug sm:px-6">
        <strong className="font-normal underline decoration-green decoration-4 underline-offset-2">Sample market.</strong> You&apos;re real, but these friends, prices, and chips are made up until exchanges open.
      </p>
      <main className="mx-auto max-w-[88rem] px-4 pt-6 pb-20 sm:px-6">{children}</main>
    </MarketProvider>
  );
}

function Opening({ children }: { children?: ReactNode }) {
  return (
    <div className="px-4 py-3 sm:px-6">
      <Link href="/home" className="text-3xl leading-none">
        Friend <span className="text-green-ink">Exchange</span>
      </Link>
      <div className="mt-8 flex justify-center">{children}</div>
    </div>
  );
}
