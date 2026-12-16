import { scaleLinear } from "d3-scale";
import { curveCatmullRom, line } from "d3-shape";
import type { PricePoint } from "./market";

export type ChartPath = { d: string; points: [number, number][] };

/** Smooth SVG path for a price series, fitted inside a padded width × height box. */
export function buildChartPath(values: number[], width: number, height: number, pad = 8): ChartPath {
  const series = values.length === 1 ? [values[0], values[0]] : values;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const x = scaleLinear().domain([0, series.length - 1]).range([pad, width - pad]);
  const y = scaleLinear()
    .domain(min === max ? [min - 1, max + 1] : [min, max])
    .range([height - pad, pad]);
  const points = series.map((v, i) => [x(i), y(v)] as [number, number]);
  const d = line().curve(curveCatmullRom.alpha(0.5))(points) ?? "";
  return { d, points };
}

type Box = { width: number; height: number; left: number; right: number; top: number; bottom: number };

/** A pencil can't wobble nicely over tiny steps, so strokes are at least this long, in pixels. */
const STROKE = 18;
/** A move this tall between neighbors is a jump. */
const JUMP = 10;

/** The points worth drawing through: the ends, both sides of every jump, and enough in between. */
function strokesThrough(points: [number, number][]): [number, number][] {
  const jump = (i: number) => i > 0 && i < points.length && Math.abs(points[i][1] - points[i - 1][1]) >= JUMP;
  let last = -Infinity;
  return points.filter(([x], i) => {
    const keep = i === points.length - 1 || x - last >= STROKE || jump(i) || jump(i + 1);
    if (keep) last = x;
    return keep;
  });
}

/** A price line over time, with round-number price lines to draw behind it. */
export function buildTimeChart(points: PricePoint[], box: Box) {
  const prices = points.map((p) => p.price);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  // A quiet stock should look quiet, so a move of a few cents never fills the chart.
  const room = Math.max((high - low) * 0.1, high * 0.02);
  const x = scaleLinear()
    .domain([points[0].minutesAgo || 1, 0])
    .range([box.left, box.width - box.right]);
  const y = scaleLinear()
    .domain([low - room, high + room])
    .range([box.height - box.bottom, box.top]);
  const at = points.map((p) => [x(p.minutesAgo), y(p.price)] as [number, number]);
  return {
    d: line().curve(curveCatmullRom.alpha(0.5))(strokesThrough(at)) ?? "",
    /** Every price, including the ones the line skips past. */
    points: at,
    x: (minutesAgo: number) => x(minutesAgo),
    ticks: y.ticks(4).map((price) => ({ price, y: y(price) })),
  };
}

/** The point closest to a horizontal position. */
export function nearest(points: [number, number][], x: number): number {
  let best = 0;
  points.forEach(([px], i) => {
    if (Math.abs(px - x) < Math.abs(points[best][0] - x)) best = i;
  });
  return best;
}
