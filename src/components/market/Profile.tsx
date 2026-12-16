"use client";
import Link from "next/link";
import { Sketch } from "@/components/sketch/Sketch";
import { friendsIn } from "@/lib/market";
import { ExchangePicker } from "./ExchangePicker";
import { Face } from "./Face";
import { Time, WithTickers } from "./FeedPanel";
import { useMarket } from "./MarketProvider";
import { MoneyStats } from "./MoneyPanel";
import { ChartWithRanges } from "./StockChart";
import { Price } from "./StockPanel";

/** Your own page: your tag, your chart, then trades, money, and friends. Only you can see it. */
export function Profile() {
  const { exchange, mine } = useMarket();
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <Sketch seed="profile-tag" fill="#FFFFFF" className="flex max-w-full items-center gap-4 py-3 pr-6 pl-3">
          <Face person={mine} size={112} />
          <div className="min-w-0">
            <h1 className="text-4xl leading-tight wrap-break-word">{mine.name}</h1>
            <p className="font-mono text-2xl font-bold">${mine.ticker}</p>
            <Link href="/settings" className="text-lg underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink">
              Edit avatar or ticker
            </Link>
          </div>
        </Sketch>
        {mine.listed && <Price stock={mine} />}
      </div>
      <div className="mb-4">
        <ExchangePicker />
      </div>
      {mine.listed ? <ChartWithRanges key={exchange.id} stock={mine} /> : <p className="text-xl">You&apos;re off the exchange, so you don&apos;t have a chart right now.</p>}
      <div className="mt-12 grid gap-12 md:grid-cols-[minmax(0,1fr)_18rem]">
        <RecentTrades />
        <section>
          <h2 className="text-3xl">Your money</h2>
          <MoneyStats />
        </section>
      </div>
      <Friends />
    </div>
  );
}

function RecentTrades() {
  const { exchange, me } = useMarket();
  const trades = exchange.feed.flatMap((item) => (item.kind === "trade" && item.who === me ? [item] : []));
  return (
    <section>
      <h2 className="text-3xl">Recent trades</h2>
      {trades.length === 0 ? (
        <p className="mt-2 text-lg">No trades yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-ink/15">
          {trades.slice(0, 6).map((t) => {
            const about = exchange.members.find((s) => s.id === t.about);
            return (
              <li key={t.key} className="py-3">
                <p className="text-xl leading-snug">
                  {t.side === "back" ? "Backed" : "Backed out of"} {about ? <WithTickers text={`$${about.ticker}`} /> : "someone who left"}{" "}
                  {t.side === "back" ? "with" : "by"} <span className="font-mono text-lg">{t.shares}</span> {t.shares === 1 ? "share" : "shares"} at{" "}
                  <span className="font-mono text-lg">${t.price.toFixed(2)}</span>
                </p>
                <p className="text-lg leading-snug wrap-break-word">
                  {t.caption && `“${t.caption}”, `}
                  <Time minutes={t.minutesAgo} />
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Everyone you share an exchange with. */
function Friends() {
  const { exchanges, exchange, me, view } = useMarket();
  const friends = friendsIn(exchanges, me);
  return (
    <section className="mt-12">
      <h2 className="text-3xl">
        Friends <span className="font-mono text-xl">{friends.length}</span>
      </h2>
      <p className="text-lg">Everyone you share an exchange with.</p>
      {friends.length > 0 && (
        <ul className="mt-3 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
          {friends.map(({ person, exchanges: shared }) => (
            <li key={person.id} className="border-b border-ink/15">
              <button
                type="button"
                onClick={() => view(person.id, shared.some((e) => e.id === exchange.id) ? exchange.id : shared[0].id)}
                className="group flex w-full cursor-pointer items-center gap-3 rounded py-3 text-left focus-visible:outline-2 focus-visible:outline-ink"
              >
                <Face person={person} size={56} />
                <span className="min-w-0">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate text-xl underline-offset-4 group-hover:underline">{person.name}</span>
                    <span className="font-mono text-sm font-bold">${person.ticker}</span>
                  </span>
                  <span className="block truncate pb-1 -mb-1 text-base leading-tight">{shared.map((e) => e.name).join(", ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
