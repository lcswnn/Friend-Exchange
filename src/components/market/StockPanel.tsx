"use client";
import Link from "next/link";
import { dayChange, mood, pointsIn, priceOf, whyMoved, type Stock } from "@/lib/market";
import { Change } from "./Change";
import { ExchangePicker } from "./ExchangePicker";
import { Face } from "./Face";
import { AddFriend } from "./Friends";
import { useMarket } from "./MarketProvider";
import { Report } from "./Report";
import { Record, SeasonBadge } from "./Badges";
import { ChartWithRanges } from "./StockChart";
import { TradePanel } from "./TradePanel";

/** The stock you're looking at: who, price, why it moved, chart, and the buttons to trade it. */
export function StockPanel() {
  const { exchange, viewing, mine, me, view, aiOn } = useMarket();
  return (
    <section aria-label={`$${viewing.ticker}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <ExchangePicker />
        {viewing.id !== me && (
          <button type="button" onClick={() => view(me)} className="min-h-11 cursor-pointer text-lg underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink">
            Back to <span className="font-mono font-bold">${mine.ticker}</span>
          </button>
        )}
      </div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-center gap-4">
          <Face person={viewing} size={88} />
          <div className="min-w-0">
            <h1 className="text-4xl leading-tight wrap-break-word">{viewing.name}</h1>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="font-mono text-xl font-bold">${viewing.ticker}</span>
              <SeasonBadge badge={viewing.badge} />
              {viewing.id !== me && <AddFriend key={viewing.id} person={viewing} />}
            </p>
            <Record stock={viewing} className="block text-lg leading-snug" />
          </div>
        </div>
        {viewing.listed && <Price stock={viewing} />}
      </div>
      {viewing.listed ? (
        <>
          <p className="mb-4 text-xl leading-snug wrap-break-word">{whyMoved(viewing, exchange.feed)}</p>
          <ChartWithRanges stock={viewing} />
          {aiOn && viewing.id !== me && !viewing.frozen && !viewing.blocksMe && (
            <p className="mt-4 text-lg">
              <Link href="/feed" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink">
                Got gossip about {viewing.name}?
              </Link>
            </p>
          )}
          <TradePanel key={`${exchange.id} ${viewing.id}`} stock={viewing} />
          <KeyNumbers stock={viewing} />
          {viewing.id !== me && (
            <p className="mt-6 text-lg">
              <Report key={`${exchange.id} ${viewing.id}`} person={viewing} label={`Report ${viewing.name}`} />
            </p>
          )}
        </>
      ) : (
        <p className="text-xl leading-snug">
          {viewing.id === me ? "You're off the exchange, so nobody can trade you. You can list again from the Exchanges tab." : `${viewing.name} isn't on the exchange right now.`}
        </p>
      )}
    </section>
  );
}

export function Price({ stock }: { stock: Stock }) {
  return (
    <div className="sm:text-right">
      <p className="font-mono text-5xl leading-none font-bold">${priceOf(stock).toFixed(2)}</p>
      <p className="mt-2 text-lg">
        <Change pct={dayChange(stock)} /> past day
      </p>
    </div>
  );
}

function KeyNumbers({ stock }: { stock: Stock }) {
  const day = pointsIn(stock.history, "24H").map((p) => p.price);
  const rows = [
    ["Day high", `$${Math.max(...day).toFixed(2)}`],
    ["Day low", `$${Math.min(...day).toFixed(2)}`],
    ["Shares backed", stock.sharesOut.toLocaleString("en-US")],
    ["Swings", `${mood(stock.volatility)}, ~${Math.round(stock.volatility * 100)}%/day`],
  ];
  return (
    <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-lg leading-tight">{label}</dt>
          <dd className="font-mono font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
