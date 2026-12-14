import rough from "roughjs";
import type { Options, PathInfo } from "roughjs/bin/core";
import { theme } from "@/lib/theme";
import { seedFromString } from "@/lib/seed";

export type SketchShape = "rect" | "bottom" | "circle";

const gen = rough.generator();

/** Rough.js outline (and optional fill) for a w × h box, as SVG path data. Pure, so it can run anywhere. */
export function sketchPaths(
  shape: SketchShape,
  w: number,
  h: number,
  seedKey: string,
  opts: Options = {},
): PathInfo[] {
  const o: Options = {
    stroke: theme.ink,
    strokeWidth: 1.6,
    roughness: 1.3,
    bowing: 1,
    ...opts,
    seed: seedFromString(seedKey),
  };
  const i = (o.strokeWidth ?? 1.6) + 1.5;
  if (w <= 2 * i || h <= 0) return [];
  if (shape === "bottom") return gen.toPaths(gen.line(0, h - i, w, h - i, o));
  if (shape === "circle") return gen.toPaths(gen.ellipse(w / 2, h / 2, w - 2 * i, h - 2 * i, o));
  return gen.toPaths(gen.rectangle(i, i, w - 2 * i, h - 2 * i, o));
}

/** Rough.js stroke for an arbitrary SVG path. */
export function roughPath(d: string, seedKey: string, opts: Options = {}): PathInfo[] {
  if (!d) return [];
  return gen.toPaths(gen.path(d, { stroke: theme.ink, strokeWidth: 2, roughness: 1, ...opts, seed: seedFromString(seedKey) }));
}
