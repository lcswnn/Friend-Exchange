import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AuthCard } from "@/components/account/AuthCard";
import { StartCard } from "@/components/account/StartCard";
import { MarketHeader } from "@/components/market/MarketHeader";
import { MarketProvider } from "@/components/market/MarketProvider";
import { getViewer } from "@/lib/account";
import { EXCHANGE_COOKIE } from "@/lib/exchange-rules";
import { loadMarket } from "@/lib/load-market";
import { redirectFor } from "@/lib/routes";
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
  const { me, exchanges } = await loadMarket();
  if (exchanges.length === 0) {
    return (
      <Opening>
        <StartCard />
      </Opening>
    );
  }
  const last = (await cookies()).get(EXCHANGE_COOKIE)?.value;
  return (
    <MarketProvider me={me} exchanges={exchanges} opening={exchanges.find((e) => e.id === last)?.id ?? exchanges[0].id}>
      <MarketHeader />
      <main className="mx-auto max-w-[88rem] px-4 pt-6 pb-20 sm:px-6">{children}</main>
    </MarketProvider>
  );
}

function Opening({ children }: { children?: ReactNode }) {
  return (
    <div className="px-4 py-3 sm:px-6">
      <Link href="/home" className="text-3xl leading-none">
        <span className="text-green-ink">Backed</span>
      </Link>
      <div className="mt-8 flex justify-center">{children}</div>
    </div>
  );
}
