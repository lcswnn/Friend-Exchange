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

describe("a day of ticks", () => {
  const box = { width: 660, height: 340, left: 10, right: 58, top: 26, bottom: 30 };
  const day = Array.from({ length: 97 }, (_, i) => ({ minutesAgo: (96 - i) * 15, price: 10 + Math.sin(i / 15) * 0.05 }));
  const stops = (d: string) => d.split(/[MLC]/).filter(Boolean).map((part) => part.split(",").slice(-2).map(Number));
  const passes = (d: string, [x, y]: [number, number]) => stops(d).some(([sx, sy]) => Math.abs(sx - x) < 0.01 && Math.abs(sy - y) < 0.01);

  it("is drawn in longer strokes, but every price can still be read", () => {
    const chart = buildTimeChart(day, box);
    expect(chart.points).toHaveLength(97);
    expect(stops(chart.d).length).toBeLessThan(50);
    expect(passes(chart.d, chart.points[0])).toBe(true);
    expect(passes(chart.d, chart.points[96])).toBe(true);
  });
  it("keeps both sides of a jump, so it stays sharp", () => {
    const jumped = day.map((p, i) => (i >= 51 ? { ...p, price: p.price * 1.04 } : p));
    const chart = buildTimeChart(jumped, box);
    expect(passes(chart.d, chart.points[50])).toBe(true);
    expect(passes(chart.d, chart.points[51])).toBe(true);
  });
});
