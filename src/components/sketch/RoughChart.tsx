"use client";
import { useMemo } from "react";
import { buildChartPath } from "@/lib/chart";
import { theme } from "@/lib/theme";
import { roughPath } from "./rough";
import { useSize } from "./useSize";
import { Paths } from "./Paths";

type Props = { values: number[]; seed: string; height?: number; color?: string; /** What the chart shows. Leave empty when the numbers are already written next to it. */ label: string; /** Shade under the line. */ area?: boolean };

/** Smooth price line (D3 curve) drawn by hand with Rough.js, with a light hachure area under it. */
export function RoughChart({ values, seed, height = 72, color = theme.greenInk, label, area: shaded = true }: Props) {
  const [ref, size] = useSize<HTMLDivElement>();
  const { line, area } = useMemo(() => {
    if (!size) return { line: [], area: [] };
    const pad = 6;
    const { d, points } = buildChartPath(values, size.w, height, pad);
    const last = points.at(-1)!;
    const areaD = `${d} L${last[0]},${height - 2} L${points[0][0]},${height - 2} Z`;
    return {
      area: !shaded ? [] : roughPath(areaD, `${seed}-area`, {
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
  }, [size, values, height, color, seed, shaded]);

  return (
    <div ref={ref} className="w-full" style={{ height }} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      {size && (
        <svg width={size.w} height={height} className="overflow-visible">
          <g opacity={0.35}>
            <Paths paths={area} />
          </g>
          <Paths paths={line} />
        </svg>
      )}
    </div>
  );
}
