"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { setListed } from "@/app/(market)/actions";
import { textLink } from "@/components/account/AuthCard";
import { ActionButton } from "@/components/sketch/SketchButton";
import { Sketch } from "@/components/sketch/Sketch";
import { invitePath } from "@/lib/exchange-rules";
import { chips, leaderboard, signed } from "@/lib/market";
import { priceRules } from "@/lib/price-rules";
import { theme } from "@/lib/theme";
import { ExchangePicker } from "./ExchangePicker";
import { Face } from "./Face";
import { useMarket } from "./MarketProvider";

/** One exchange: who's winning, the link that lets friends in, and your own listing. */
export function ExchangePage() {
  const { exchange, exchanges } = useMarket();
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="min-w-0 text-4xl leading-tight wrap-break-word">{exchange.name}</h1>
        {exchanges.length > 1 && <ExchangePicker />}
      </div>
      <Invite key={exchange.id} />
      <Leaderboard />
      <YourListing key={`listing-${exchange.id}`} />
      <p className="mt-12 text-lg">
        Got another group chat?{" "}
        <Link href="/start" className={textLink}>
          Start another exchange
        </Link>
      </p>
    </div>
  );
}

function Invite() {
  const { exchange } = useMarket();
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const room = priceRules.maxMembers - exchange.members.length;
  if (room <= 0) return null;

  async function copy() {
    const link = window.location.origin + invitePath(exchange.code);
    const ok = await navigator.clipboard.writeText(link).then(() => true, () => false);
    setCopied(ok ? "yes" : "failed");
  }

  return (
    <Sketch as="section" seed="invite" fill={theme.paper} className="p-5">
      <h2 className="text-2xl">Invite your friends</h2>
      <p className="mt-1 mb-4 text-lg leading-snug">Paste the link in your group chat. Anyone who opens it can join, so keep it between you.</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <ActionButton seed="copy-link" onClick={copy}>
          Copy invite link
        </ActionButton>
        <p role="status" className="text-lg break-all">
          {copied === "yes" && <span className="text-green-ink">Copied.</span>}
          {copied === "failed" && `Copy it from here: ${window.location.origin}${invitePath(exchange.code)}`}
        </p>
      </div>
    </Sketch>
  );
}

/** Everyone by net worth. */
function Leaderboard() {
  const { exchange, me, view } = useMarket();
  return (
    <section className="mt-12">
      <h2 className="text-3xl">Leaderboard</h2>
      <p className="text-lg">Chips, plus what your shares would sell for. Everyone started with {chips(priceRules.startChips)}.</p>
      <ol className="mt-3 divide-y divide-ink/15">
        {leaderboard(exchange).map((s, i) => {
          const gain = s.netWorth - priceRules.startChips;
          return (
            <li key={s.id}>
              <button type="button" onClick={() => view(s.id)} className="group flex w-full cursor-pointer items-center gap-3 rounded py-3 text-left focus-visible:outline-2 focus-visible:outline-ink sm:gap-4">
                <span className="w-7 shrink-0 text-center font-mono text-xl font-bold">{i + 1}</span>
                <Face person={s} size={52} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xl leading-tight underline-offset-4 group-hover:underline">
                    {s.name}
                    {s.id === me && " (you)"}
                  </span>
                  <span className="font-mono text-sm font-bold">${s.ticker}</span>
                  {!s.listed && <span className="text-base"> not listed</span>}
                </span>
                <span className="shrink-0 text-right font-mono">
                  <span className="block text-lg font-bold">{chips(s.netWorth)}</span>
                  <span className={`block text-sm font-bold ${gain >= -0.5 ? "text-green-ink" : "text-red-ink"}`}>{signed(gain)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Take yourself off the exchange, or go back on. */
function YourListing() {
  const { exchange, mine } = useMarket();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const ticker = <span className="font-mono font-bold">${mine.ticker}</span>;

  const change = (listed: boolean) =>
    start(async () => {
      setError((await setListed(exchange.id, listed)).error);
      setSure(false);
    });

  return (
    <section className="mt-12">
      <h2 className="text-3xl">Your listing</h2>
      {!mine.listed ? (
        <>
          <p className="mt-1 mb-3 text-lg leading-snug">You&apos;re off the exchange, so nobody can trade {ticker}. You can still back your friends.</p>
          <ActionButton seed="relist" disabled={pending} onClick={() => change(true)}>
            List me again
          </ActionButton>
        </>
      ) : sure ? (
        <>
          <p className="mt-1 mb-3 text-lg leading-snug">Everyone backing you gets their shares cashed out. You can list again any time.</p>
          <div className="flex flex-wrap gap-4">
            <ActionButton seed="delist-yes" disabled={pending} onClick={() => change(false)}>
              Yes, take me off
            </ActionButton>
            <ActionButton variant="ghost" seed="delist-no" disabled={pending} onClick={() => setSure(false)}>
              Stay listed
            </ActionButton>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 mb-3 text-lg leading-snug">{ticker} is listed, so your friends can back you here.</p>
          <ActionButton variant="ghost" seed="delist" onClick={() => setSure(true)}>
            Take me off the exchange
          </ActionButton>
        </>
      )}
      {error && <p role="alert" className="mt-2 text-lg text-red-ink">{error}</p>}
    </section>
  );
}
