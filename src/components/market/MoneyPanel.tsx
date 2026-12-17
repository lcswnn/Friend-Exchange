"use client";
import { chips, money, signed } from "@/lib/market";
import { Face } from "./Face";
import { useMarket } from "./MarketProvider";
import { Popover } from "./Popover";

const tone = (n: number) => (Math.round(n) >= 0 ? "text-green" : "text-red-ink");

/** What you have in this exchange, and how far you've come. */
export function MoneyStats() {
  const { exchange } = useMarket();
  const m = money(exchange);
  const rows: [string, string, number?][] = [
    ["Chips to spend", chips(exchange.chips)],
    ["Your shares would sell for", chips(m.invested)],
    ...(exchange.riding ? [["Riding on props", chips(exchange.riding)] as [string, string]] : []),
    ["Made on shares you sold", signed(m.realized), m.realized],
    ["On shares you still have", signed(m.unrealized), m.unrealized],
  ];
  return (
    <>
      <p className="mt-2 font-mono text-4xl leading-tight font-bold">{chips(m.netWorth)}</p>
      <p className="text-lg">
        chips of net worth, <span className={`font-mono text-base font-bold ${tone(m.allTime)}`}>{signed(m.allTime)}</span> this season
      </p>
      <dl className="mt-3 divide-y divide-ink/15 border-y border-ink/15">
        {rows.map(([label, value, gain]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-2">
            <dt className="text-lg">{label}</dt>
            <dd className={`font-mono font-bold ${gain === undefined ? "" : tone(gain)}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** Net worth in the top bar, labeled so it isn't mistaken for chips to spend. Opens the full breakdown. */
export function MoneyChip() {
  const { exchange } = useMarket();
  const { netWorth, allTime } = money(exchange);
  return (
    <Popover
      pill
      label={`Net worth: ${chips(netWorth)} chips, ${signed(allTime)} this season`}
      seed="money"
      button={
        <>
          <span>Net worth</span>
          <span className="font-mono font-bold">{chips(netWorth)}</span>
          {Math.round(allTime) !== 0 && <span className={`hidden font-mono text-sm font-bold sm:inline ${tone(allTime)} group-hover:text-ink group-focus-visible:text-ink`}>{signed(allTime)}</span>}
        </>
      }
    >
      {() => (
        <div className="w-72 max-w-full px-2 pb-2">
          <h2 className="text-2xl">Your money in {exchange.name}</h2>
          <MoneyStats />
        </div>
      )}
    </Popover>
  );
}

/** Everyone you hold shares in. */
export function BackingPanel() {
  const { exchange, view } = useMarket();
  const { backing } = money(exchange);
  return (
    <section>
      <h2 className="text-3xl">You&apos;re backing</h2>
      {backing.length === 0 ? (
        <p className="mt-2 text-lg">Nobody yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-ink/15">
          {backing.map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => view(b.id)} className="group flex w-full cursor-pointer items-center gap-3 rounded py-2.5 text-left focus-visible:outline-2 focus-visible:outline-ink">
                <Face person={b.stock} size={44} />
                <span className="min-w-0 flex-1">
                  <span className="block font-mono font-bold underline-offset-4 group-hover:underline">${b.stock.ticker}</span>
                  <span className="block text-base leading-tight">
                    {b.shares === 1 ? "1 share" : `${b.shares} shares`}, paid <span className="font-mono text-sm">${b.avgCost.toFixed(2)}</span> each
                  </span>
                </span>
                <span className="text-right font-mono">
                  <span className="block font-bold">{chips(b.value)}</span>
                  <span className={`block text-sm font-bold ${tone(b.gain)}`}>{signed(b.gain)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
