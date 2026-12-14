import { describe, expect, it } from "vitest";
import { buildChartPath } from "./chart";

describe("buildChartPath", () => {
  it("spans the padded width and height", () => {
    const { d, points } = buildChartPath([1, 2, 3], 300, 100, 8);
    expect(d.startsWith("M")).toBe(true);
    expect(points[0][0]).toBeCloseTo(8);
    expect(points.at(-1)![0]).toBeCloseTo(292);
    expect(points.at(-1)![1]).toBeCloseTo(8); // highest value at top
    expect(points[0][1]).toBeCloseTo(92); // lowest value at bottom
  });
  it("keeps a flat series inside the box", () => {
    const { points } = buildChartPath([5, 5, 5, 5], 200, 60, 6);
    for (const [, y] of points) {
      expect(y).toBeGreaterThanOrEqual(6);
      expect(y).toBeLessThanOrEqual(54);
    }
  });
  it("handles a single value without NaN", () => {
    const { d } = buildChartPath([7], 120, 40);
    expect(d).not.toContain("NaN");
  });
});
