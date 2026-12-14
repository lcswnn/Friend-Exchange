"use client";
import { useMemo } from "react";
import { buildChartPath } from "@/lib/chart";
import { theme } from "@/lib/theme";
import { roughPath } from "./rough";
import { useSize } from "./useSize";
import { Paths } from "./Paths";

type Props = { values: number[]; seed: string; height?: number; color?: string; label: string };

/** Smooth price line (D3 curve) drawn by hand with Rough.js, with a light hachure area under it. */
export function RoughChart({ values, seed, height = 72, color = theme.greenInk, label }: Props) {
  const [ref, size] = useSize<HTMLDivElement>();
  const { line, area } = useMemo(() => {
    if (!size) return { line: [], area: [] };
    const pad = 6;
    const { d, points } = buildChartPath(values, size.w, height, pad);
    const last = points.at(-1)!;
    const areaD = `${d} L${last[0]},${height - 2} L${points[0][0]},${height - 2} Z`;
    return {
      area: roughPath(areaD, `${seed}-area`, {
        stroke: "none",
        fill: color,
        fillStyle: "hachure",
        hachureGap: 7,
        hachureAngle: -50,
        fillWeight: 1,
        roughness: 0.8,
      }),
      line: roughPath(d, `${seed}-line`, { stroke: color, strokeWidth: 2.4, roughness: 0.9 }),
    };
  }, [size, values, height, color, seed]);

  return (
    <div ref={ref} className="w-full" style={{ height }} role="img" aria-label={label}>
      {size && (
        <svg width={size.w} height={height} className="overflow-visible">
          <Paths paths={area} fillOpacity={0.25} />
          <g opacity={0.25}>
            <Paths paths={area.map((p) => ({ ...p, fill: undefined }))} />
          </g>
          <Paths paths={line} />
        </svg>
      )}
    </div>
  );
}
