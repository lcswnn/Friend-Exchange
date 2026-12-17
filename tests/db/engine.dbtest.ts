import { describe, expect, it } from "vitest";
import { amm } from "./amm";
import { at, quietGroup, row, rows } from "./market";
import { stockIn, trader, visitor } from "./people";
import { execSql, execSqlAsync } from "./sql";

describe("the market job", () => {
  it("runs every minute, along with the nightly tidy", () => {
    expect(execSql("select string_agg(jobname || ' ' || schedule, ', ' order by jobname) from cron.job where active")).toBe("market * * * * *, props * * * * *, seasons * * * * *, thin-prices 10 4 * * *");
  });

  it("moves every stock every 2 minutes, with nobody logged in or trading", async () => {
    const { people: [a, b], walk, state, points } = await quietGroup(2);
    walk(at(1));
    for (const p of [a, b]) {
      const s = state(p);
      const history = points(p);
      expect(history).toHaveLength(30);
      expect(s.step_at).toBe(at(1));
      expect(s.market).not.toBe(1);
      expect(s.chips).toBe(1000);
      // The chart is the real price at each step, ending on the price now.
      expect(history.at(-1).price).toBeCloseTo(s.market_price, 9);
      expect(new Set(history.map((h: { price: number }) => h.price)).size).toBeGreaterThan(25);
    }
  });

  it("does nothing the second time it runs for the same moment", async () => {
    const { people: [a], walk, run, state, points, events } = await quietGroup(1);
    walk(at(1));
    const before = [state(a), points(a).length, events(a).length];
    run(at(1));
    run(at(0.5));
    walk(at(1), { from: at(0.5) });
    expect([state(a), points(a).length, events(a).length]).toEqual(before);
  });

  it("never moves a stock twice when two runs happen at once", async () => {
    const { people: [a, b], id, state, points } = await quietGroup(2);
    const moment = `'${at(0.5)}Z'`;
    await Promise.all(Array.from({ length: 4 }, () => execSqlAsync(`select private.run_market(${moment}, '${id}')`)));
    for (const p of [a, b]) {
      expect(points(p)).toHaveLength(15);
      expect(state(p).step_at).toBe(at(0.5));
    }
  });

  it("catches up after it was down, in at most 30 steps, and carries on by itself", async () => {
    const { people: [a], run, walk, state, points } = await quietGroup(1);
    run(at(6));
    expect(points(a)).toHaveLength(30);
    expect(state(a).step_at).toBe(at(6));
    walk(at(7), { from: at(6) });
    expect(points(a)).toHaveLength(60);
  });

  it("holds still while a stock is frozen or paused, without catching up afterwards", async () => {
    const { people: [a, b], walk, run, set, state, points } = await quietGroup(2);
    set(a, "frozen = true");
    set(b, `halted_until = '${at(1)}Z'`);
    walk(at(0.5));
    expect([state(a).market, state(b).market]).toEqual([1, 1]);
    expect([points(a), points(b)]).toEqual([[], []]);
    expect(state(a).step_at).toBe(at(0.5));
    set(a, "frozen = false");
    run(at(0.55));
    expect(points(a)).toHaveLength(1);
    // Paused until 1:00, so it moves at 1:00, 1:02, 1:04, and 1:06, and makes nothing up for before.
    walk(at(1.1), { from: at(0.5) });
    expect(points(b)).toHaveLength(4);
  });

  it("leaves stocks off the exchange alone", async () => {
    const { people: [a, b], id, walk, points } = await quietGroup(2);
    await b.call("set_listed", { p_exchange: id, p_listed: false });
    walk(at(1));
    expect(points(b)).toEqual([]);
    expect(points(a)).toHaveLength(30);
  });

  it("leaves chips and shares to trading", async () => {
    const { people: [a, b], trade, look, walk, state } = await quietGroup(2);
    await trade(a, b, "back", 10);
    const before = await look(a);
    walk(at(2));
    const after = await look(a);
    expect(after.chips).toBe(before.chips);
    expect(after.holdings.map((h: { shares: number; paid: number }) => [h.shares, h.paid])).toEqual(before.holdings.map((h: { shares: number; paid: number }) => [h.shares, h.paid]));
    expect(state(b).pool_shares).toBeGreaterThan(990);
  });
});

describe("re-anchoring the pool", () => {
  it("moves the market price exactly with the reference price, keeps the premium, and leaves chips and shares alone", async () => {
    const { people: [a, b], trade, look, member, state } = await quietGroup(2);
    await trade(a, b, "back", 30);
    const before = state(b);
    const mine = await look(a);
    expect(before.pool_shares).toBe(970);

    // Props or gossip move fundamentals 10%.
    execSql(`select private.set_fundamentals(${member(b)}, fundamentals * 1.1, current_date, fundamentals, now(), 'news') from public.members where id = ${member(b)}`);
    const news = state(b);
    expect(news.reference_price / before.reference_price).toBeCloseTo(1.1, 9);
    expect(news.market_price / before.market_price).toBeCloseTo(1.1, 9);
    expect(news.pool_shares).toBe(before.pool_shares);
    expect(news.pool_cash / news.pool_shares).toBeCloseTo(news.market_price, 9);
    expect(news.market_price / news.reference_price).toBeCloseTo(before.market_price / before.reference_price, 9);

    // The engine moves the market factor with an event.
    execSql(`select private.market_event(m, now()) from public.members m where id = ${member(b)}`);
    const event = state(b);
    expect(event.market_price / news.market_price).toBeCloseTo(event.reference_price / news.reference_price, 9);
    expect(event.pool_shares).toBe(before.pool_shares);

    const after = await look(a);
    expect(after.chips).toBe(mine.chips);
    expect(after.holdings).toMatchObject([{ shares: 30, paid: mine.holdings[0].paid }]);
    // What the shares would sell for is the same pool at the new reference price: no more, no less.
    expect(after.holdings[0].value).toBeCloseTo(amm("out", 30, { pool: 970, reference: event.reference_price }).total, 2);
  });
});

describe("price history", () => {
  const tick = (who: string, from: string, count: number, every: string, reason = "tick") =>
    execSql(`insert into public.price_points (stock_id, at, price, reference, fundamentals, market, pool_shares, reason)
      select ${who}, now() - interval '${from}' - i * interval '${every}', 10 + i * 0.0001, 10, 10, 1, 1000, '${reason}' from generate_series(0, ${count - 1}) i`);

  it("sends the past hour in full, then every 15 minutes for a day, then less", async () => {
    const { people: [a], look, member } = await quietGroup(1);
    execSql(`update public.price_points set at = now() - interval '30 days' where stock_id = ${member(a)}`);
    tick(member(a), "2 minutes", 30 * 24 * 10, "2 minutes");
    tick(member(a), "5 hours 1 minute", 1, "1 minute", "trade");
    const { history } = stockIn(await look(a), a);
    const ages = history.map(([ago]) => ago);
    expect(ages.filter((m) => m > 0 && m < 60)).toHaveLength(29);
    expect(ages.filter((m) => m >= 60 && m < 1440).length).toBeLessThan(100);
    // A trade from the past day stays where it happened.
    expect(ages.some((m) => Math.abs(m - 301) < 0.1)).toBe(true);
    expect(history.length).toBeLessThan(200);
    for (const days of [1, 7]) expect(history.findLast(([ago]) => ago >= days * 1440)![0] / 1440).toBeLessThan(days + 0.13);
    expect(ages).toEqual([...ages].sort((x, y) => y - x));
  });

  it("keeps a tick every 15 minutes after a day, one an hour after a week, and everything with a cause", async () => {
    const { people: [a], member } = await quietGroup(1);
    const who = member(a);
    execSql(`delete from public.price_points where stock_id = ${who}`);
    tick(who, "10 days", 60, "2 minutes");
    tick(who, "10 days", 4, "15 minutes", "trade");
    tick(who, "3 days", 60, "2 minutes");
    tick(who, "1 hour", 20, "2 minutes");
    const slices = (from: string, to: string, size: string) =>
      Number(execSql(`select count(distinct date_bin('${size}', at, '2000-01-01')) from public.price_points where stock_id = ${who} and reason = 'tick' and at between now() - interval '${from}' and now() - interval '${to}'`));
    const want = { old: slices("11 days", "8 days", "1 hour"), mid: slices("4 days", "2 days", "15 minutes") };
    execSql("select private.thin_prices()");
    const left = row(`select count(*) filter (where reason = 'tick' and at < now() - interval '8 days') as old, count(*) filter (where reason = 'tick' and at between now() - interval '4 days' and now() - interval '2 days') as mid,
      count(*) filter (where reason = 'trade') as trades, count(*) filter (where at > now() - interval '2 hours') as recent from public.price_points where stock_id = ${who}`);
    expect(left).toEqual({ ...want, trades: 4, recent: 20 });
  });

  it("gives each chart range real prices, to people in the exchange only", async () => {
    const { people: [a, b], id, member } = await quietGroup(2);
    tick(member(b), "1 minute", 24 * 40, "1 hour");
    const real = new Set(rows(`select round(price::numeric, 4) as p from public.price_points where stock_id = ${member(b)}`).map((r: { p: number }) => r.p));
    for (const days of [7, 30, null]) {
      const history: [number, number][] = await a.call("price_history", { p_exchange: id, p_person: b.id, p_days: days });
      expect(history.length).toBeGreaterThan(days === 7 ? 150 : 200);
      expect(history.length).toBeLessThanOrEqual(242);
      for (const [, price] of history) expect(real.has(price)).toBe(true);
      if (days) {
        expect(history[0][0]).toBeGreaterThanOrEqual(days * 1440);
        expect(history[1][0]).toBeLessThan(days * 1440);
      }
      expect(history.map(([ago]) => ago)).toEqual(history.map(([ago]) => ago).sort((x, y) => y - x));
    }
    expect(await (await trader()).call("price_history", { p_exchange: id, p_person: b.id, p_days: 7 })).toBeNull();
    expect((await visitor().rpc("price_history", { p_exchange: id, p_person: b.id, p_days: 7 })).error?.code).toBe("42501");
  });
});

describe("cooling off", () => {
  it("is said of a stock while trading has its price away from the reference price", async () => {
    const { people: [a, b], trade, look, set } = await quietGroup(2);
    await trade(a, b, "back", 10);
    const e = await look(a);
    expect(stockIn(e, b)).toMatchObject({ cooling: true, premium: expect.closeTo((1000 / 990) ** 2 - 1, 5) });
    expect(stockIn(e, a)).toMatchObject({ cooling: false, premium: 0 });
    set(b, "pool_shares = pool_depth");
    expect(stockIn(await look(a), b)).toMatchObject({ cooling: false });
  });
});
