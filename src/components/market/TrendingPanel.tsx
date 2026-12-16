"use client";
import { RoughChart } from "@/components/sketch/RoughChart";
import { Sketch } from "@/components/sketch/Sketch";
import { dayChange, dayShape, priceOf, trending } from "@/lib/market";
import { theme } from "@/lib/theme";
import { Change } from "./Change";
import { Face } from "./Face";
import { useMarket } from "./MarketProvider";

/** People in this exchange with the biggest moves in the past day, up or down. */
export function TrendingPanel() {
  const { exchange, me, viewing, view } = useMarket();
  const friends = trending(exchange, me);
  return (
    <section>
      <h2 className="text-3xl">Trending</h2>
      {friends.length === 0 ? (
        <p className="mt-2 text-lg">Nobody else is listed here yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-ink/15">
          {friends.map((s) => {
            const pct = dayChange(s);
            const selected = s.id === viewing.id;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => view(s.id)}
                  className="group flex w-full cursor-pointer items-center gap-3 rounded py-3 text-left focus-visible:outline-2 focus-visible:outline-ink"
                >
                  <Face person={s} size={52} />
                  <span className="min-w-0 flex-1">
                    <span className="relative isolate inline-block max-w-full truncate pb-1 -mb-1 px-0.5 text-xl leading-tight underline-offset-4 group-hover:underline">
                      {selected && (
                        <Sketch as="span" aria-hidden shape="highlight" seed={`trend-${s.ticker}`} fill={theme.green} roughness={1.6} className="absolute inset-x-0 top-0 bottom-1 -z-10" />
                      )}
                      {s.name}
                    </span>
                    <span className="block px-0.5 font-mono text-sm font-bold">${s.ticker}</span>
                  </span>
                  <span className="w-14 shrink-0">
                    <RoughChart values={dayShape(s)} seed={`spark-${s.ticker}`} height={34} color={pct >= 0 ? theme.green : theme.redInk} area={false} label="" />
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-mono font-bold">${priceOf(s).toFixed(2)}</span>
                    <Change pct={pct} className="text-sm" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
