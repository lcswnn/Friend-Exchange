"use client";
import Link from "next/link";
import { signed } from "@/lib/market";
import { Sketch } from "@/components/sketch/Sketch";
import { ExchangePicker } from "./ExchangePicker";
import { Face } from "./Face";
import { Time, WithTickers } from "./FeedPanel";
import { FriendsList } from "./Friends";
import { useMarket } from "./MarketProvider";
import { MoneyStats } from "./MoneyPanel";
import { Record, SeasonBadge } from "./Badges";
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
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-mono text-2xl font-bold">${mine.ticker}</span>
              <SeasonBadge badge={mine.badge} />
            </p>
            <Record stock={mine} className="block text-lg" />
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
      <FriendsList />
    </div>
  );
}

/** Your own trades, with how each one filled. */
function RecentTrades() {
  const { exchange } = useMarket();
  const trades = exchange.myTrades;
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
                  <span className="font-mono text-lg">${t.avgPrice.toFixed(2)}</span>
                </p>
                <p className="text-lg leading-snug">
                  {t.side === "back" ? "Paid" : "Got"} <span className="font-mono text-base">{t.chips.toFixed(2)}</span>, fee{" "}
                  <span className="font-mono text-base">{t.fee.toFixed(2)}</span>
                  {t.impact !== null && (
                    <>
                      , moved it <span className="font-mono text-base">{t.impact >= 0 ? "+" : "−"}{Math.abs(t.impact * 100).toFixed(1)}%</span>
                    </>
                  )}
                  {t.realized !== null && (
                    <>
                      , <span className={`font-mono text-base font-bold ${t.realized >= 0 ? "text-green" : "text-red-ink"}`}>{signed(t.realized)}</span> on the shares
                    </>
                  )}
                  , <Time minutes={t.minutesAgo} />
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
