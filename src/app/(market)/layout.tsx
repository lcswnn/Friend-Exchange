import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { logOut } from "@/app/(account)/actions";
import { AuthCard, textLink } from "@/components/account/AuthCard";
import { StartCard } from "@/components/account/StartCard";
import { MarketHeader } from "@/components/market/MarketHeader";
import { MarketProvider } from "@/components/market/MarketProvider";
import { Logo } from "@/components/sketch/Logo";
import { getViewer } from "@/lib/account";
import { EXCHANGE_COOKIE } from "@/lib/exchange-rules";
import { loadMarket, loadSocial } from "@/lib/load-market";
import { aiIsOn } from "@/lib/ai";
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
  // All at once, so the page waits for one trip to the database instead of three.
  const market = loadMarket();
  const friends = loadSocial();
  // These only matter if we get as far as using them.
  market.catch(() => {});
  friends.catch(() => {});
  const { viewer, account } = await getViewer();
  if (!account) redirect(redirectFor("/home", viewer) ?? "/login");
  if (account.banned) {
    return (
      <Opening>
        <AuthCard title="Account closed" seed="closed" intro="This account was removed for breaking the rules, so it can't be used any more.">
          <form action={logOut} className="text-center text-lg">
            <button type="submit" className={`cursor-pointer ${textLink}`}>
              Log out
            </button>
          </form>
        </AuthCard>
      </Opening>
    );
  }
  const [{ me, exchanges }, social] = await Promise.all([market, friends]);
  if (exchanges.length === 0) {
    return (
      <Opening>
        <StartCard ticker={account.ticker} social={social} />
      </Opening>
    );
  }
  const last = (await cookies()).get(EXCHANGE_COOKIE)?.value;
  return (
    <MarketProvider me={me} exchanges={exchanges} social={social} opening={exchanges.find((e) => e.id === last)?.id ?? exchanges[0].id} aiOn={aiIsOn()}>
      <MarketHeader />
      <main className="mx-auto max-w-[88rem] px-4 pt-6 pb-20 sm:px-6">{children}</main>
    </MarketProvider>
  );
}

function Opening({ children }: { children?: ReactNode }) {
  return (
    <div className="px-4 py-3 sm:px-6">
      <Link href="/home" className="text-3xl leading-none">
        <Logo />
      </Link>
      <div className="mt-8 flex justify-center">{children}</div>
    </div>
  );
}
