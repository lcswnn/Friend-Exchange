import rough from "roughjs";
import type { Drawable, Options, PathInfo } from "roughjs/bin/core";
import { theme } from "../../lib/theme";
import { seedFromString } from "../../lib/seed";

export type SketchShape = "rect" | "bottom" | "left" | "pill" | "circle" | "highlight" | "burst";

const gen = rough.generator();

/** Rounds to 2 decimals. Browsers and the server differ in the last digits, and React reports that as a mismatch. */
const toPaths = (drawing: Drawable): PathInfo[] =>
  gen.toPaths(drawing).map((p) => ({ ...p, d: p.d.replace(/-?\d+\.\d+(?:e-?\d+)?/g, (n) => String(Math.round(Number(n) * 100) / 100)) }));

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
  if (shape === "highlight") return highlightPaths(w, h, o);
  if (shape === "burst") return burstPaths(w, h, o);
  const i = (o.strokeWidth ?? 1.6) + 1.5;
  if (shape === "left") return h > 0 ? toPaths(gen.line(i, 0, i, h, o)) : [];
  if (w <= 2 * i || h <= 0) return [];
  if (shape === "bottom") return toPaths(gen.line(0, h - i, w, h - i, o));
  if (shape === "pill") {
    const r = Math.min(w, h) / 2 - i;
    if (r <= 0) return [];
    const [x1, x2, y1, y2] = [i + r, w - i - r, i, h - i];
    return toPaths(gen.path(`M${x1},${y1} L${x2},${y1} A${r},${r} 0 0 1 ${x2},${y2} L${x1},${y2} A${r},${r} 0 0 1 ${x1},${y1} Z`, o));
  }
  if (shape === "circle") return toPaths(gen.ellipse(w / 2, h / 2, w - 2 * i, h - 2 * i, o));
  return toPaths(gen.rectangle(i, i, w - 2 * i, h - 2 * i, o));
}

/** Two overlapping, slightly tilted marker passes with soft slanted ends, running a little past the text. Uses `fill`. */
function highlightPaths(w: number, h: number, o: Options): PathInfo[] {
  if (w <= 0 || h <= 0) return [];
  const lean = h * 0.05;
  const pass = (x1: number, x2: number, top: number, bottom: number, tilt: number) =>
    toPaths(
      gen.polygon(
        [
          [x1 + lean, top + tilt],
          [x2 + lean, top - tilt],
          [x2 - lean, bottom - tilt],
          [x1 - lean, bottom + tilt],
        ],
        { ...o, stroke: o.fill, strokeWidth: h * 0.07, fillStyle: "solid" },
      ),
    );
  return [
    ...pass(-h * 0.02, w + h * 0.01, h * 0.26, h * 0.62, h * 0.02),
    ...pass(h * 0.01, w + h * 0.05, h * 0.5, h * 0.84, h * 0.01),
  ];
}

/** Comic "pop" marks: three short ticks fanning out from the top-right and bottom-left corners, just outside the box. */
function burstPaths(w: number, h: number, o: Options): PathInfo[] {
  if (w <= 0 || h <= 0) return [];
  const r = Math.min(14, Math.max(6, h * 0.5 - 14)); // tick length: small enough on nav-size buttons to stay inside the navbar
  const gap = r * 0.35;
  const fan = (cx: number, cy: number, sx: number, sy: number) => [
    [cx - sx * r * 0.7, cy + sy * gap, cx - sx * r * 0.45, cy + sy * (gap + r * 0.8)],
    [cx + sx * gap * 0.8, cy + sy * gap * 0.8, cx + sx * (gap + r * 0.65), cy + sy * (gap + r * 0.65)],
    [cx + sx * gap, cy - sy * r * 0.7, cx + sx * (gap + r * 0.8), cy - sy * r * 0.45],
  ];
  return [...fan(w, 0, 1, -1), ...fan(0, h, -1, 1)].flatMap(([x1, y1, x2, y2], i) =>
    toPaths(gen.line(x1, y1, x2, y2, { ...o, seed: (o.seed ?? 1) + i, disableMultiStroke: true })),
  );
}

/** Rough.js stroke for an arbitrary SVG path. */
export function roughPath(d: string, seedKey: string, opts: Options = {}): PathInfo[] {
  if (!d) return [];
  return toPaths(gen.path(d, { stroke: theme.ink, strokeWidth: 2, roughness: 1, ...opts, seed: seedFromString(seedKey) }));
}
