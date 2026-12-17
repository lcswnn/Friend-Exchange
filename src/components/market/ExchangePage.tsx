"use client";
import Link from "next/link";
import { useState } from "react";
import { textLink } from "@/components/account/AuthCard";
import { ActionButton } from "@/components/sketch/SketchButton";
import { Sketch } from "@/components/sketch/Sketch";
import { invitePath } from "@/lib/exchange-rules";
import { chips, friendState, leaderboard, signed } from "@/lib/market";
import { priceRules } from "@/lib/price-rules";
import { theme } from "@/lib/theme";
import { timeLeft } from "@/lib/props";
import { SeasonBadge } from "./Badges";
import { ExchangePicker } from "./ExchangePicker";
import { Face } from "./Face";
import { AddFriend, InviteFriend } from "./Friends";
import { useMarket } from "./MarketProvider";
import { YourExchanges } from "./YourExchanges";
import { YourStock } from "./YourStock";

/** One exchange: who's winning, the link that lets friends in, and the controls for your own stock. */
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
      <PastSeasons />
      <YourStock key={`stock-${exchange.id}`} />
      <YourExchanges />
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
  const { exchange, social } = useMarket();
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const room = priceRules.maxMembers - exchange.members.length;
  if (room <= 0) return null;
  const missing = social.friends.filter((f) => !exchange.members.some((m) => m.id === f.id));

  async function copy() {
    const link = window.location.origin + invitePath(exchange.code);
    const ok = await navigator.clipboard?.writeText(link).then(() => true, () => false);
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
          {copied === "yes" && <span className="text-green">Copied.</span>}
          {copied === "failed" && `Copy it from here: ${window.location.origin}${invitePath(exchange.code)}`}
        </p>
      </div>
      {missing.length > 0 && (
        <>
          <p className="mt-6 text-lg">Or invite friends who aren&apos;t here yet.</p>
          <ul className="mt-1 max-h-72 divide-y divide-ink/15 overflow-y-auto">
            {missing.map((f) => (
              <li key={f.id} className="flex items-center gap-3 py-2">
                <Face person={f} size={40} />
                <span className="min-w-0 flex-1 truncate text-xl">
                  {f.name} <span className="font-mono text-sm font-bold">${f.ticker}</span>
                </span>
                <InviteFriend person={f} />
              </li>
            ))}
          </ul>
        </>
      )}
    </Sketch>
  );
}

/** Everyone by net worth. */
function Leaderboard() {
  const { exchange, me, view, social } = useMarket();
  const strangers = exchange.members.some((s) => s.id !== me && friendState(social, s.id) !== "friends");
  return (
    <section className="mt-12">
      <h2 className="text-3xl">Leaderboard</h2>
      <p className="text-lg leading-snug">
        Season {exchange.season.number} ends in {timeLeft(exchange.season.endsIn)}. Then the richest wins, and everyone goes back to {chips(priceRules.startChips)} chips.
      </p>
      <ol className="mt-3 divide-y divide-ink/15">
        {leaderboard(exchange).map((s, i) => {
          const gain = s.netWorth - priceRules.startChips;
          return (
            <li key={s.id} className="sm:flex sm:items-center sm:gap-4">
              <button type="button" onClick={() => view(s.id)} className="group flex w-full min-w-0 cursor-pointer items-center gap-3 rounded py-3 text-left focus-visible:outline-2 focus-visible:outline-ink sm:gap-4">
                <span className="w-7 shrink-0 text-center font-mono text-xl font-bold">{i + 1}</span>
                <Face person={s} size={52} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate pb-1 -mb-1 text-xl leading-tight underline-offset-4 group-hover:underline">
                    {s.name}
                    {s.id === me && " (you)"}
                  </span>
                  <span className="font-mono text-sm font-bold">${s.ticker}</span>
                  {!s.listed && <span className="text-base"> not listed</span>} <SeasonBadge badge={s.badge} className="ml-1" />
                </span>
                <span className="shrink-0 text-right font-mono">
                  <span className="block text-lg font-bold">{chips(s.netWorth)}</span>
                  <span className={`block text-sm font-bold ${gain >= -0.5 ? "text-green" : "text-red-ink"}`}>{signed(gain)}</span>
                </span>
              </button>
              {strangers && (
                // Lines up with the names on phones, and gets its own column on wider screens.
                <div className="shrink-0 pl-[6.5rem] not-empty:pb-3 sm:w-32 sm:pl-0 sm:text-right sm:not-empty:pb-0">{s.id !== me && friendState(social, s.id) !== "friends" && <AddFriend person={s} />}</div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Who won each past season, and who came last. */
function PastSeasons() {
  const { exchange, me } = useMarket();
  if (exchange.seasons.length === 0) return null;
  const names = (results: (typeof exchange.seasons)[number]["results"], badge: "first" | "last") =>
    results.filter((r) => r.badge === badge).map((r) => (r.id === me ? "You" : (exchange.members.find((s) => s.id === r.id)?.name ?? "Someone who left"))).join(" and ");
  return (
    <section className="mt-12">
      <h2 className="text-3xl">Past seasons</h2>
      <ul className="mt-2 divide-y divide-ink/15">
        {exchange.seasons.map((season) => {
          const [first, last] = [names(season.results, "first"), names(season.results, "last")];
          const best = season.results.find((r) => r.badge === "first");
          return (
            <li key={season.number} className="py-3 text-xl leading-snug wrap-break-word">
              Season {season.number}:{" "}
              {best ? (
                <>
                  {first} won with <span className="font-mono text-lg">{chips(best.netWorth)}</span>
                  {last && `, and ${last} came last`}
                </>
              ) : (
                "nobody pulled ahead"
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
