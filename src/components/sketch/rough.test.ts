import { describe, expect, it } from "vitest";
import { roughPath, sketchPaths, type SketchShape } from "./rough";

// Browsers disagree on the last digits of sin and cos, so full-precision paths drawn on the server don't match the ones drawn in Safari.
describe("paths are rounded, so the server and every browser draw the same thing", () => {
  const tooPrecise = /\d\.\d{3}/;
  it.each<SketchShape>(["rect", "bottom", "left", "circle", "pill", "highlight", "burst"])("%s", (shape) => {
    const paths = sketchPaths(shape, 240, 60, "seed", { fill: "#fff", fillStyle: "solid" });
    expect(paths.length).toBeGreaterThan(0);
    for (const { d } of paths) {
      expect(d).not.toMatch(tooPrecise);
      expect(d).not.toMatch(/NaN|e-/);
    }
  });
  it("free-form", () => {
    for (const { d } of roughPath("M0,0 Q50,20 100,3", "seed")) expect(d).not.toMatch(tooPrecise);
  });
});
