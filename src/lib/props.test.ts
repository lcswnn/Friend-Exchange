import { describe, expect, it } from "vitest";
import { priceRules } from "./price-rules";
import { betSizes, hourText, movePreview, payout, picksSchema, recordText, timeLeft } from "./props";

describe("what a pick pays", () => {
  it.each([[100, 0.5, 200], [50, 0.25, 200], [10, 0.8, 12.5], [100, 0.3, 333.33]])("%i chips at %f pays %f", (stake, chance, paid) => expect(payout(stake, chance)).toBe(paid));
});

describe("what picks do to your stock", () => {
  it("is +8% or -8% for three coin flips at the biggest bet", () => {
    const { hit, miss } = movePreview([0.5, 0.5, 0.5], 100);
    expect(hit).toBeCloseTo(8, 9);
    expect(miss).toBeCloseTo(-8, 9);
  });
  it("moves more for a long shot and less for a small bet", () => {
    expect(movePreview([0.25], 100).hit).toBeCloseTo(6, 9);
    expect(movePreview([0.5], 100).hit).toBeCloseTo(2, 9);
    expect(movePreview([0.5], 10).hit).toBeCloseTo(0.2, 9);
  });
  it("stops at the daily limits, and is nothing with no picks", () => {
    expect(movePreview([0.1, 0.1, 0.1], 100).hit).toBe(priceRules.propsDayUp * 100);
    expect(movePreview([], 100).hit).toBe(0);
  });
});

it("offers only bets the rules allow", () => {
  for (const size of betSizes) expect(size >= priceRules.betMin && size <= priceRules.betMax).toBe(true);
  const picks = { exchange: "5f0c9a3e-6b1c-4b8e-9f43-0d5a4b1d2c11", day: "2026-12-17", picks: [{ prop: 1, yes: true }], stake: 50 };
  expect(picksSchema.safeParse(picks).success).toBe(true);
  expect(picksSchema.safeParse({ ...picks, stake: 5_000 }).success).toBe(false);
  expect(picksSchema.safeParse({ ...picks, stake: -50 }).success).toBe(false);
});

describe("labels", () => {
  it("says how someone's picks have gone", () => {
    expect(recordText({ weekHits: 11, week: 15, hits: 20, total: 30, streak: 4 })).toBe("11 for 15 this week, 4 in a row");
    expect(recordText({ weekHits: 0, week: 0, hits: 20, total: 30, streak: 1 })).toBe("20 for 30 so far");
    expect(recordText({ weekHits: 0, week: 0, hits: 0, total: 0, streak: 0 })).toBeNull();
  });
  it.each([[0.2, "1m"], [75, "1h 15m"], [120, "2h"], [1440, "1d"], [4000, "2d 18h"]])("%f minutes is %s", (m, text) => expect(timeLeft(m)).toBe(text));
  it.each([[0, "12am"], [8, "8am"], [12, "12pm"], [20, "8pm"], [24, "12am"]])("hour %i is %s", (h, text) => expect(hourText(h)).toBe(text));
});
