import { describe, expect, it } from "vitest";
import { priceRules } from "../../src/lib/price-rules";
import { amm } from "./amm";
import { execSql } from "./sql";

const num = (sql: string) => Number(execSql(`select ${sql}`));
const row = (sql: string) => JSON.parse(execSql(`select to_json(t) from (${sql}) t`));

describe("price rules", () => {
  it("are the same in the database and the app", () => {
    expect(JSON.parse(execSql("select private.price_rules()"))).toEqual(priceRules);
  });

  it("refuse a rule that doesn't exist", () => {
    expect(() => num("private.rule('nope')")).toThrow(/No price rule/);
  });

  it("can't be called from the app", () => {
    expect(() => execSql("set role authenticated; select * from private.amm_quote(10, 1000, 1000, 'back', 1, 0)")).toThrow(/permission denied/);
  });
});

describe("the pool", () => {
  const quote = (side: string, shares: number, { reference = 10, depth = 1000, pool = depth, fee = 0.005 }: { reference?: number; depth?: number; pool?: number; fee?: number } = {}) =>
    row(`select * from private.amm_quote(${reference}, ${depth}, ${pool}, '${side}', ${shares}, ${fee})`);

  it("prices at the reference price when it's at rest", () => {
    const q = quote("back", 1);
    expect(q.price_before).toBeCloseTo(10, 12);
  });

  it("charges what the constant-product curve says, fee on top, rounded up to the cent", () => {
    const q = quote("back", 10);
    const want = amm("back", 10);
    expect(q.amount).toBeCloseTo(want.amount, 9);
    expect(q.total).toBe(want.total);
    expect(q.total).toBe(Math.ceil(want.amount * 1.005 * 100) / 100);
    expect(q.pool_after).toBe(990);
    expect(q.price_after).toBeCloseTo((1000 * 1000 * 10) / 990 ** 2, 9);
  });

  it("pays out along the same curve, fee off, rounded down to the cent", () => {
    const q = quote("out", 10, { pool: 990 });
    const want = amm("out", 10, { pool: 990 });
    expect(q.total).toBe(want.total);
    expect(q.price_after).toBeCloseTo(10, 9);
  });

  it("pushes the price up for buying and down for selling", () => {
    expect(quote("back", 5).price_after).toBeGreaterThan(10);
    expect(quote("out", 5).price_after).toBeLessThan(10);
  });

  it("moves more for bigger orders, by depth, not by a fixed step", () => {
    const impact = (n: number, depth = 1000) => {
      const q = quote("back", n, { depth });
      return q.price_after / q.price_before - 1;
    };
    // 1 share barely moves it, 10 a little, 100 noticeably, 500 a lot.
    expect(impact(1)).toBeCloseTo(0.002, 3);
    expect(impact(10)).toBeCloseTo(0.0203, 3);
    expect(impact(100)).toBeCloseTo(0.2346, 3);
    expect(impact(500)).toBeCloseTo(3, 6);
    expect(impact(10, 2000)).toBeLessThan(impact(10) / 1.9);
  });

  it("costs the same before fees in one order or split in two", () => {
    const first = quote("back", 4);
    const second = quote("back", 6, { pool: first.pool_after });
    expect(first.amount + second.amount).toBeCloseTo(quote("back", 10).amount, 9);
  });

  it("pays back exactly what was spent, less the fees, when sold right away", () => {
    const bought = quote("back", 37, { pool: 950 });
    const sold = quote("out", 37, { pool: bought.pool_after });
    expect(sold.amount).toBeCloseTo(bought.amount, 9);
    expect(sold.pool_after).toBe(950);
    expect(sold.total).toBeLessThan(bought.total);
    expect(bought.total - sold.total).toBeCloseTo(bought.amount * 0.01, 1);
  });

  it("scales every price with the reference price, so re-anchoring keeps the same depth", () => {
    const low = quote("back", 10, { pool: 960 });
    const high = quote("back", 10, { pool: 960, reference: 13 });
    expect(high.amount / low.amount).toBeCloseTo(1.3, 9);
    expect(high.price_after / high.price_before).toBeCloseTo(low.price_after / low.price_before, 9);
  });

  it("keeps the pool from running dry, and its reserves above 0", () => {
    expect(quote("back", 900).total).not.toBeNull();
    expect(quote("back", 901)).toMatchObject({ total: null, price_after: null });
    expect(quote("out", 100000).pool_after).toBeGreaterThan(0);
    expect(quote("out", 100000).price_after).toBeGreaterThan(0);
  });

  it.each([0, -3])("refuses an order of %i shares", (shares) => {
    expect(() => quote("back", shares)).toThrow(/at least 1 share/);
    expect(() => quote("out", shares)).toThrow(/at least 1 share/);
  });
});

describe("news", () => {
  const factor = (args: string) => num(`private.news_factor(${args})`);
  const apply = (now: number, open: number, f: number) => num(`private.news_fundamentals(${now}, ${open}, ${f})`);

  it("moves by the tier table", () => {
    expect(factor("'major', 'up', 0, 1")).toBeCloseTo(1.025, 9);
    expect(factor("'solid', 'down', 0, 1")).toBeCloseTo(0.99, 9);
  });

  it("moves a quarter as a rumor, then the rest once confirmed", () => {
    const rumor = factor("'major', 'up', 0, private.rule('rumor')");
    expect(rumor).toBeCloseTo(1.00625, 9);
    expect(rumor * factor("'major', 'up', private.rule('rumor'), 1")).toBeCloseTo(1.025, 9);
  });

  it("never moves more than 3% for one post", () => {
    for (const tier of ["minor", "solid", "major", "legendary"]) for (const way of ["up", "down"]) expect(Math.abs(factor(`'${tier}', '${way}', 0, 1`) - 1)).toBeLessThanOrEqual(0.03 + 1e-9);
  });

  it("refuses a made-up tier", () => {
    expect(() => factor("'galactic', 'up', 0, 1")).toThrow(/No price rule/);
  });

  it("stops at +6% and −4% of where the day opened", () => {
    expect(apply(10.5, 10, 1.2)).toBeCloseTo(10.6, 9);
    expect(apply(9.7, 10, 0.9)).toBeCloseTo(9.6, 9);
    expect(apply(10, 10, 1.05)).toBeCloseTo(10.5, 9);
  });

  it("never drops below $1", () => {
    expect(apply(1.02, 1.02, 0.9)).toBe(1);
  });
});

describe("event odds", () => {
  const up = (momentum: number, market: number) => num(`private.event_up_chance(${momentum}, ${market})`);

  it("are 50/50 for a stock with no momentum, where props and gossip have it", () => {
    expect(up(0, 1)).toBeCloseTo(0.5, 12);
  });

  it("lean with momentum", () => {
    expect(up(0.06, 1)).toBeGreaterThan(0.6);
    expect(up(-0.06, 1)).toBeLessThan(0.4);
  });

  it("lean back toward 1 when a stock has wandered off", () => {
    expect(up(0, 1.2)).toBeLessThan(0.3);
    expect(up(0, 0.8)).toBeGreaterThan(0.7);
  });

  it("never make anything certain", () => {
    expect(up(1, 0.5)).toBeLessThanOrEqual(0.85);
    expect(up(-1, 2)).toBeGreaterThanOrEqual(0.15);
  });

  it("have a name for every kind", () => {
    const kinds = ["momentum_surge", "loss_of_confidence", "market_correction", "comeback", "temporary_hype", "volatility_spike", "positive_outlook", "negative_outlook"];
    const titles = kinds.map((k) => execSql(`select private.event_title('${k}')`));
    expect(new Set(titles).size).toBe(kinds.length);
    expect(titles).not.toContain("Street chatter");
  });
});
