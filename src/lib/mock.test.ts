import { describe, expect, it } from "vitest";
import { priceExample, sampleStocks } from "./mock";
import { priceRules } from "./price-rules";
import { movePreview } from "./props";

describe("the landing page's worked example", () => {
  const { ticker, news, propsPct, shares, fundamentals, hype, market, price, hypeAfterHalfLife } = priceExample;

  it("follows the price rules", () => {
    expect(fundamentals).toBeCloseTo(priceRules.ipoPrice * (1 + propsPct / 100) * (1 + priceRules.news[news].up), 9);
    expect(propsPct).toBeCloseTo(movePreview([0.5, 0.5, 0.5], priceRules.betMax).hit, 9);
    const depth = priceRules.poolDepth;
    expect(hype).toBeCloseTo((depth / (depth - shares)) ** 2, 3);
    expect(hypeAfterHalfLife).toBeCloseTo((depth / (depth - shares / 2)) ** 2, 3);
  });

  it("adds up to the price on the stock's card", () => {
    expect(fundamentals * hype * market).toBeCloseTo(price, 2);
    expect(price).toBe(sampleStocks.find((s) => s.ticker === ticker)?.price);
  });
});
