"use client";
import { Sketch } from "@/components/sketch/Sketch";
import { BackingPanel } from "./MoneyPanel";
import { StockPanel } from "./StockPanel";
import { TrendingPanel } from "./TrendingPanel";

const areas =
  "[grid-template-areas:'chart''backing''trend'] md:grid-cols-2 md:[grid-template-areas:'chart_chart''backing_trend'] xl:grid-cols-[19rem_minmax(0,1fr)_17rem] xl:[grid-template-areas:'trend_chart_backing']";

/** One sheet ruled into columns: trending, the chart, and who you're backing. Phones stack them, chart first. */
export function Dashboard() {
  return (
    <div className={`grid gap-x-12 gap-y-12 ${areas}`}>
      <div className="min-w-0 [grid-area:chart]">
        <StockPanel />
      </div>
      <div className="relative min-w-0 [grid-area:backing]">
        <ColumnRule side="left" />
        <BackingPanel />
      </div>
      <div className="relative min-w-0 [grid-area:trend]">
        <ColumnRule side="right" />
        <TrendingPanel />
      </div>
    </div>
  );
}

/** The drawn line between two columns, only when they sit side by side. */
function ColumnRule({ side }: { side: "left" | "right" }) {
  return <Sketch aria-hidden shape="left" seed={`rule-${side}`} className={`pointer-events-none absolute inset-y-0 hidden w-2 xl:block ${side === "left" ? "-left-7" : "-right-7"}`} />;
}
