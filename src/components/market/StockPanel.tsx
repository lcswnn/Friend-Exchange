"use client";
import { dayChange, pointsIn, priceOf, type Stock } from "@/lib/market";
import { Change } from "./Change";
import { ExchangePicker } from "./ExchangePicker";
import { Face } from "./Face";
import { useMarket } from "./MarketProvider";
import { ChartWithRanges } from "./StockChart";

/** The stock you're looking at: who, price, chart, and key numbers. */
export function StockPanel() {
  const { viewing, mine, me, view } = useMarket();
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
            <p className="font-mono text-xl font-bold">${viewing.ticker}</p>
          </div>
        </div>
        <Price stock={viewing} />
      </div>
      <ChartWithRanges stock={viewing} />
      <KeyNumbers stock={viewing} />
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
  const day = pointsIn(stock.history, "1D").map((p) => p.price);
  const rows = [
    ["Day high", `$${Math.max(...day).toFixed(2)}`],
    ["Day low", `$${Math.min(...day).toFixed(2)}`],
    ["Fundamentals", `$${stock.fundamentals.toFixed(2)}`],
    ["Hype", `×${stock.hype.toFixed(2)}`],
    ["Backers", String(stock.backers)],
  ];
  return (
    <dl className="mt-4 grid grid-cols-2 gap-x-8 sm:grid-cols-5 sm:gap-x-4">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-2 border-b border-ink/15 py-1.5 sm:block sm:border-0">
          <dt className="text-base leading-tight sm:text-lg">{label}</dt>
          <dd className="font-mono font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
