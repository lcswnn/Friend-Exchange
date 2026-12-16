"use client";
import { useMemo, useState, type PointerEvent } from "react";
import { Paths } from "@/components/sketch/Paths";
import { roughPath } from "@/components/sketch/rough";
import { Sketch } from "@/components/sketch/Sketch";
import { useSize } from "@/components/sketch/useSize";
import { buildTimeChart, nearest } from "@/lib/chart";
import { DAY, RANGES, ago, changeIn, pointsIn, priceOf, type Range, type Stock } from "@/lib/market";
import { theme } from "@/lib/theme";

/** A stock's chart with its time range buttons. */
export function ChartWithRanges({ stock }: { stock: Stock }) {
  const [range, setRange] = useState<Range>("1D");
  return (
    <div>
      <Sketch seed="chart-panel" fill="#FFFFFF" className="p-2 sm:p-3">
        <StockChart key={`${stock.ticker}-${range}`} stock={stock} range={range} />
      </Sketch>
      <div role="group" aria-label="Time range" className="mt-2 flex gap-2">
        {(Object.keys(RANGES) as Range[]).map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={r === range}
            onClick={() => setRange(r)}
            className="relative isolate min-h-11 min-w-14 cursor-pointer rounded font-mono font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ink"
          >
            {r === range && (
              <Sketch as="span" aria-hidden shape="highlight" seed={`range-${r}`} fill={theme.green} roughness={2} className="absolute inset-x-1 inset-y-1 -z-10" />
            )}
            {r}
          </button>
        ))}
      </div>
    </div>
  );
}

const marks: Record<Range, [minutesAgo: number, label: string][]> = {
  "1D": [[DAY, "24h ago"], [12 * 60, "12h ago"], [0, "now"]],
  "1W": [[7 * DAY, "7d ago"], [4 * DAY, "4d ago"], [0, "now"]],
  All: [],
};

const pad = { left: 10, right: 58, top: 26, bottom: 30 };

function StockChart({ stock, range }: { stock: Stock; range: Range }) {
  const [ref, size] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const history = useMemo(() => pointsIn(stock.history, range), [stock, range]);
  const change = changeIn(stock.history, range);
  const color = change >= 0 ? theme.greenInk : theme.redInk;
  const height = size && size.w < 520 ? 250 : 340;

  const drawn = useMemo(() => {
    if (!size) return null;
    const chart = buildTimeChart(history, { width: size.w, height, ...pad });
    const floor = height - pad.bottom;
    const [first, last] = [chart.points[0], chart.points[chart.points.length - 1]];
    const key = `${stock.ticker}-${range}`;
    return {
      ...chart,
      floor,
      last,
      area: roughPath(`${chart.d} L${last[0]},${floor} L${first[0]},${floor} Z`, `${key}-area`, {
        stroke: "none",
        fill: color,
        fillStyle: "hachure",
        hachureGap: 10,
        hachureAngle: -50,
        fillWeight: 1,
        roughness: 0.8,
      }),
      line: roughPath(chart.d, `${key}-line`, { stroke: color, strokeWidth: 2.6, roughness: 0.7 }),
      axis: roughPath(`M${pad.left},${floor} L${size.w - pad.right},${floor}`, `${key}-axis`, { strokeWidth: 1.4 }),
      rules: chart.ticks.map((t, i) => roughPath(`M${pad.left},${t.y} L${size.w - pad.right},${t.y}`, `${key}-rule-${i}`, { strokeWidth: 0.7, disableMultiStroke: true })),
    };
  }, [size, history, height, color, stock.ticker, range]);

  function onPointer(e: PointerEvent<HTMLDivElement>) {
    if (drawn) setHover(nearest(drawn.points, e.clientX - e.currentTarget.getBoundingClientRect().left));
  }

  const start = history[0].minutesAgo;
  const times: [number, string][] = marks[range].length && start >= marks[range][0][0] ? marks[range] : start < 1 ? [[start, "just listed"], [0, "now"]] : [[start, ago(start)], [0, "now"]];
  const at = hover === null || !drawn ? null : { point: history[hover], x: drawn.points[hover][0], y: drawn.points[hover][1] };

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`${stock.name}'s price, ${change >= 0 ? "up" : "down"} ${Math.abs(change).toFixed(1)}% since ${ago(start)}, now $${priceOf(stock).toFixed(2)}`}
      className="relative w-full touch-pan-y"
      style={{ height }}
      onPointerMove={onPointer}
      onPointerDown={onPointer}
      onPointerLeave={() => setHover(null)}
    >
      {size && drawn && (
        <svg width={size.w} height={height} className="block overflow-visible font-mono text-xs" fill={theme.ink}>
          {drawn.ticks.map((t, i) => (
            <g key={t.price}>
              <g opacity={0.3}>
                <Paths paths={drawn.rules[i]} />
              </g>
              {Math.abs(t.y - drawn.last[1]) > 16 && (
                <text x={size.w - pad.right + 8} y={t.y + 4}>
                  {t.price.toFixed(2)}
                </text>
              )}
            </g>
          ))}
          <g opacity={0.3}>
            <Paths paths={drawn.area} />
          </g>
          <Paths paths={drawn.axis} />
          <Paths paths={drawn.line} />
          {times.map(([minutesAgo, label], i) => (
            <text key={label} x={drawn.x(Math.min(minutesAgo, start))} y={height - 8} textAnchor={i === 0 ? "start" : i === times.length - 1 ? "end" : "middle"}>
              {label}
            </text>
          ))}
          <ChartNote stock={stock} history={history} points={drawn.points} />
          <circle cx={drawn.last[0]} cy={drawn.last[1]} r={4.5} fill={color} />
          <text x={size.w - pad.right + 8} y={drawn.last[1] + 4} fontWeight={700} fontSize={14} fill={color}>
            {priceOf(stock).toFixed(2)}
          </text>
          {at && (
            <g>
              <line x1={at.x} x2={at.x} y1={pad.top - 6} y2={drawn.floor} stroke={theme.ink} strokeDasharray="4 4" />
              <circle cx={at.x} cy={at.y} r={5} fill="#FFFFFF" stroke={theme.ink} strokeWidth={2} />
              <text x={Math.min(Math.max(at.x, 66), size.w - 66)} y={12} textAnchor="middle" fontWeight={700} fontSize={14}>
                ${at.point.price.toFixed(2)} <tspan fontWeight={400}>{ago(at.point.minutesAgo)}</tspan>
              </text>
            </g>
          )}
        </svg>
      )}
    </div>
  );
}

/** What the news was, handwritten on the chart where it moved the price. */
function ChartNote({ stock, history, points }: { stock: Stock; history: Stock["history"]; points: [number, number][] }) {
  const { note } = stock;
  const i = note ? history.findLastIndex((p) => p.minutesAgo === note.minutesAgo) : -1;
  if (!note || i < 1) return null;
  const [x, after] = points[i];
  const before = points[i - 1][1];
  const gap = 34;
  // The line came from the old price, so the space to the left at the new price is empty. The same goes for the right at the old price.
  const fitsLeft = x - pad.left > note.text.length * 9 + gap;
  const y = fitsLeft ? after : before;
  const side = fitsLeft ? -1 : 1;
  return (
    <g>
      <Paths paths={roughPath(`M${x + side * (gap - 6)},${y} Q${x + side * 18},${y - 7} ${x + side * 8},${y}`, `note-${stock.ticker}`, { strokeWidth: 1.6, roughness: 0.6 })} />
      <text
        x={x + side * gap}
        y={y + 6}
        textAnchor={fitsLeft ? "end" : "start"}
        className="font-hand"
        fontSize={21}
        stroke="#FFFFFF"
        strokeWidth={5}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        {note.text}
      </text>
    </g>
  );
}
