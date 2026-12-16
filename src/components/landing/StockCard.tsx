import { Avatar } from "@/components/Avatar";
import { RoughChart } from "@/components/sketch/RoughChart";
import { Sketch } from "@/components/sketch/Sketch";
import type { SampleStock } from "@/lib/mock";
import { theme } from "@/lib/theme";
import { Change } from "@/components/market/Change";

/** Sample stock card: avatar tag, price, change, and a hand-drawn chart. */
export function StockCard({ stock }: { stock: SampleStock }) {
  const up = stock.changePct >= 0;
  return (
    <Sketch as="article" seed={`card-${stock.ticker}`} fill={theme.paper} className="flex h-full flex-col p-5">
      <div className="flex items-center gap-3">
        <Sketch shape="circle" seed={`avatar-${stock.ticker}`} fill="#FFFFFF" className="shrink-0 p-1">
          <Avatar seed={stock.ticker} size={56} className="rounded-full" />
        </Sketch>
        <div className="min-w-0">
          <p className="truncate pb-1 -mb-1 text-2xl leading-tight">{stock.name}</p>
          <p className="font-mono text-sm font-bold">${stock.ticker}</p>
        </div>
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-2">
        <span className="font-mono text-3xl font-bold">${stock.price.toFixed(2)}</span>
        <Change pct={stock.changePct} />
      </div>
      <div className="mt-3">
        <RoughChart
          values={stock.history}
          seed={`chart-${stock.ticker}`}
          color={up ? theme.green : theme.redInk}
          label={`${stock.name}'s price ${up ? "rising" : "falling"} to $${stock.price.toFixed(2)}`}
        />
      </div>
      <p className="mt-3 text-lg leading-snug">“{stock.tagline}”</p>
    </Sketch>
  );
}
