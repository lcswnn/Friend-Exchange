"use client";
import { Sketch } from "@/components/sketch/Sketch";
import { FeedPanel } from "./FeedPanel";
import { BackingPanel } from "./MoneyPanel";
import { StockPanel } from "./StockPanel";
import { TrendingPanel } from "./TrendingPanel";

const areas =
  "[grid-template-areas:'chart''backing''trend''feed'] md:grid-cols-2 md:[grid-template-areas:'chart_chart''backing_trend''feed_feed'] xl:grid-cols-[19rem_minmax(0,1fr)_17rem] xl:grid-rows-[auto_1fr] xl:[grid-template-areas:'trend_chart_backing''trend_feed_backing']";

/** Side columns stay in view beside a long feed, if the window is tall enough to show them whole. */
const followsScroll = "xl:[@media(min-height:46rem)]:sticky xl:top-6";

/** One sheet ruled into columns: trending, the chart and feed, and who you're backing. Phones stack them, chart first. */
export function Dashboard() {
  return (
    <div className={`grid gap-x-12 gap-y-12 ${areas}`}>
      <div className="min-w-0 [grid-area:chart]">
        <StockPanel />
      </div>
      <div className="relative min-w-0 [grid-area:backing]">
        <ColumnRule side="left" />
        <div className={followsScroll}>
          <BackingPanel />
        </div>
      </div>
      <div className="relative min-w-0 [grid-area:trend]">
        <ColumnRule side="right" />
        <div className={followsScroll}>
          <TrendingPanel />
        </div>
      </div>
      <div className="min-w-0 [grid-area:feed]">
        <FeedPanel />
      </div>
    </div>
  );
}

/** The drawn line between two columns, only when they sit side by side. */
function ColumnRule({ side }: { side: "left" | "right" }) {
  return <Sketch aria-hidden shape="left" seed={`rule-${side}`} className={`pointer-events-none absolute inset-y-0 hidden w-2 xl:block ${side === "left" ? "-left-7" : "-right-7"}`} />;
}
