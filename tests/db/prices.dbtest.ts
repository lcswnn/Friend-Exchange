import { describe, expect, it } from "vitest";
import { priceRules } from "../../src/lib/price-rules";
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
    expect(() => execSql("set role authenticated; select private.price(10, 1, 1)")).toThrow(/permission denied/);
  });
});

describe("price", () => {
  it("is fundamentals × hype × market", () => {
    expect(num("private.price(11, 1.3, 0.993)")).toBeCloseTo(14.1999, 6);
  });
});

describe("hype", () => {
  const after = (hype: number, wait: string) => num(`private.hype_now(${hype}, '2026-12-01Z', timestamptz '2026-12-01Z' + interval '${wait}')`);

  it("loses half its extra every 3 days", () => {
    expect(after(1.3, "0")).toBeCloseTo(1.3, 9);
    expect(after(1.3, "3 days")).toBeCloseTo(1.15, 9);
    expect(after(1.3, "6 days")).toBeCloseTo(1.075, 9);
  });

  it("cools the same whether it's worked out once or many times", () => {
    const halfway = num("private.hype_now(1.3, '2026-12-01Z', '2026-12-02Z')");
    expect(after(halfway, "2 days")).toBeCloseTo(after(1.3, "3 days"), 9);
  });

  it("never cools below 1, or heats up if the clock runs backwards", () => {
    expect(after(1, "30 days")).toBe(1);
    expect(after(1.3, "-1 day")).toBeCloseTo(1.3, 9);
  });
});

describe("orders", () => {
  const buy = (hype: number, shares: number) => row(`select * from private.buy_quote(10, ${hype}, 1, ${shares})`);
  const sell = (hype: number, shares: number) => row(`select * from private.sell_quote(10, ${hype}, 1, ${shares})`);

  it("charges along the curve as buying pushes hype up", () => {
    const q = buy(1, 10);
    expect(q.hype_after).toBeCloseTo(1.1, 9);
    expect(q.chips).toBeCloseTo(105, 9);
  });

  it("costs the same in one order or split in two", () => {
    const first = buy(1.2, 4);
    const second = buy(first.hype_after, 6);
    expect(first.chips + second.chips).toBeCloseTo(buy(1.2, 10).chips, 9);
  });

  it("pays back exactly what was spent when sold right away", () => {
    const bought = buy(1.2, 7);
    const sold = sell(bought.hype_after, 7);
    expect(sold.chips).toBeCloseTo(bought.chips, 9);
    expect(sold.hype_after).toBeCloseTo(1.2, 9);
  });

  it("stops hype at 1 and sells the rest at fundamentals × market", () => {
    // 2 shares take hype from 1.02 to 1 (20.2 chips), then 3 more go at 10 each.
    const q = sell(1.02, 5);
    expect(q.hype_after).toBe(1);
    expect(q.chips).toBeCloseTo(50.2, 9);
  });

  it("scales with fundamentals and market", () => {
    expect(row("select * from private.buy_quote(20, 1, 1.1, 10)").chips).toBeCloseTo(105 * 2 * 1.1, 9);
  });

  it.each([0, -3])("refuses an order of %i shares", (shares) => {
    expect(() => buy(1, shares)).toThrow(/at least 1 share/);
    expect(() => sell(1, shares)).toThrow(/at least 1 share/);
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

describe("daily ticks", () => {
  /** Lowest, highest, and how far apart neighbors get, over many stocks' whole days. */
  const days = (open: number) =>
    row(`
      with p as (
        select s, i, private.tick_path('stock-' || s, ${open}, i / 96.0) as v
        from generate_series(1, 300) s, generate_series(0, 96) i
      ), steps as (select *, abs(v - lag(v) over (partition by s order by i)) as step from p)
      select min(v) as low, max(v) as high, max(step) as step,
        max(abs(v - 1)) filter (where i = 0) as start,
        avg(v) filter (where i = 96) as close,
        min(v) filter (where i = 96) as low_close, max(v) filter (where i = 96) as high_close,
        count(distinct v) filter (where i = 48) as different
      from steps`);

  it("start at the open, stay within ±1%, and move smoothly", () => {
    const d = days(1);
    expect(d.start).toBe(0);
    expect(d.low).toBeGreaterThanOrEqual(0.99 - 1e-12);
    expect(d.high).toBeLessThanOrEqual(1.01 + 1e-12);
    expect(d.step).toBeLessThan(0.0025);
    expect(d.different).toBe(300);
  });

  it("close anywhere from −1% to +1%", () => {
    const d = days(1);
    expect(d.low_close).toBeLessThan(0.992);
    expect(d.high_close).toBeGreaterThan(1.008);
    expect(Math.abs(d.close - 1)).toBeLessThan(0.0015);
  });

  it("are pulled back toward 1", () => {
    expect(days(1.08).close).toBeLessThan(0.996);
    expect(days(0.92).close).toBeGreaterThan(1.004);
  });

  it("always draw the same path for the same seed", () => {
    expect(num("private.tick_path('a', 1, 0.4)")).toBe(num("private.tick_path('a', 1, 0.4)"));
  });

  it("carry on from wherever Street chatter left the market", () => {
    const step = num("private.tick_path('a', 1, 0.5) / private.tick_path('a', 1, 0.4)");
    expect(num("private.tick_market(1.04, 'a', 1, 0.4, 0.5)")).toBeCloseTo(1.04 * step, 9);
  });

  it("never leave 0.90 to 1.10, even after years alone", () => {
    const year = row(`
      with recursive d as (
        select s, 0 as day, 1.1::float8 as m from generate_series(1, 20) s
        union all
        select s, day + 1, private.tick_market(m, s || ':' || day, m, 0, 1) from d where day < 730
      ) select min(m) as low, max(m) as high, avg(m) filter (where day > 100) as middle from d`);
    expect(year.low).toBeGreaterThanOrEqual(0.9);
    expect(year.high).toBeLessThanOrEqual(1.1);
    expect(Math.abs(year.middle - 1)).toBeLessThan(0.01);
  });
});

describe("Street chatter", () => {
  it("hits every stock once a day, 1–2% either way, between 8am and 8pm", () => {
    const c = row(`
      select count(*) as hits, count(*) filter (where move > 0) as ups,
        min(abs(move)) as smallest, max(abs(move)) as biggest, min(minute) as first, max(minute) as last
      from generate_series(1, 5000) s, private.chatter_roll('stock-' || s)`);
    expect(c.hits).toBe(5000);
    expect(c.ups / c.hits).toBeGreaterThan(0.43);
    expect(c.ups / c.hits).toBeLessThan(0.57);
    expect(c.smallest).toBeGreaterThanOrEqual(0.01);
    expect(c.biggest).toBeLessThanOrEqual(0.02);
    expect(c.first).toBeGreaterThanOrEqual(8 * 60);
    expect(c.last).toBeLessThan(20 * 60);
  });

  it("moves the market, flipping if it would cross 0.90 or 1.10", () => {
    expect(num("private.chatter_market(1, 0.04)")).toBeCloseTo(1.04, 9);
    expect(num("private.chatter_market(1.08, 0.04)")).toBeCloseTo(1.08 * 0.96, 9);
    expect(num("private.chatter_market(0.92, -0.04)")).toBeCloseTo(0.92 * 1.04, 9);
  });
});
