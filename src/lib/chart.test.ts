import { describe, expect, it } from "vitest";
import { buildChartPath, buildTimeChart, nearest } from "./chart";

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

describe("buildTimeChart", () => {
  const box = { width: 400, height: 200, left: 10, right: 50, top: 20, bottom: 30 };
  it("places points by time, inside the box", () => {
    const { points, ticks } = buildTimeChart([{ minutesAgo: 100, price: 10 }, { minutesAgo: 25, price: 14 }, { minutesAgo: 0, price: 12 }], box);
    expect(points.map(([x]) => Math.round(x))).toEqual([10, 265, 350]);
    for (const [, y] of points) {
      expect(y).toBeGreaterThan(20);
      expect(y).toBeLessThan(170);
    }
    expect(ticks.length).toBeGreaterThan(1);
  });
  it("draws a flat or brand-new stock without NaN", () => {
    expect(buildTimeChart([{ minutesAgo: 60, price: 10 }, { minutesAgo: 0, price: 10 }], box).d).not.toContain("NaN");
    expect(buildTimeChart([{ minutesAgo: 0, price: 10 }], box).d).not.toContain("NaN");
  });
  it("finds the nearest point", () => {
    expect(nearest([[0, 0], [10, 0], [30, 0]], 18)).toBe(1);
    expect(nearest([[0, 0], [10, 0], [30, 0]], 999)).toBe(2);
  });
});
