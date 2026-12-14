import { scaleLinear } from "d3-scale";
import { curveCatmullRom, line } from "d3-shape";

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
