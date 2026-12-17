import { describe, expect, it } from "vitest";
import { group, stockIn, visitor, type Person } from "./people";
import { execSql } from "./sql";

const row = (sql: string) => JSON.parse(execSql(`select to_json(t) from (${sql}) t`));

/** A date far enough ahead that the real 15-minute job leaves these stocks alone. */
const DAY = "2030-03-01";

/** An exchange on UTC whose prices only move when a test says so. */
async function quietGroup(size: number) {
  const g = await group(size);
  execSql(`update public.exchanges set time_zone = 'UTC' where id = '${g.id}'`);
  /** Runs the job at one moment, or every 15 minutes from one moment to another. */
  const run = (from: string, to = from) =>
    void execSql(`select count(private.run_market(t, '${g.id}')) from generate_series(timestamptz '${from}Z', '${to}Z', '15 minutes') t`);
  /** The same with no Street chatter, to see the ticks alone. It's back before anyone else could notice. */
  const calm = (from: string, to = from) =>
    void execSql(`do $do$ declare v_chatter text := pg_get_functiondef('private.chatter_roll(text)'::regprocedure); begin
      create or replace function private.chatter_roll(p_seed text) returns table (minute int, move float8) language sql immutable set search_path = '' as 'select 0, 0::float8 where false';
      perform private.run_market(t, '${g.id}') from generate_series(timestamptz '${from}Z', '${to}Z', '15 minutes') t;
      execute v_chatter;
    end $do$`);
  const state = (p: Person) => row(`select id, market, hype, tick_day, tick_open, tick_part from public.members where id = ${g.member(p)}`);
  const points = (p: Person, reason: string) =>
    row(`select count(*) as n, min(price) as low, max(price) as high from public.price_points where stock_id = ${g.member(p)} and reason = '${reason}'`);
  const roll = (day: string, p: Person) => `private.chatter_roll(private.day_seed(${g.member(p)}, '${day}'))`;
  const next = (day: string) => execSql(`select to_char(date '${day}' + 1, 'YYYY-MM-DD')`);
  const events = (p: Person) => Number(execSql(`select count(*) from public.market_events where stock_id = ${g.member(p)}`));
  /** Sends every stock through a whole day, Street chatter and all. */
  const chatterDay = () => run(`${DAY} 00:00`, `${DAY} 23:45`);
  return { ...g, run, calm, state, points, roll, next, events, chatterDay };
}

describe("the 15-minute job", () => {
  it("is scheduled, along with the nightly tidy", () => {
    expect(execSql("select string_agg(jobname || ' ' || schedule, ', ' order by jobname) from cron.job where active")).toBe("market * * * * *, props * * * * *, seasons * * * * *, thin-prices 10 4 * * *");
  });

  it("only sets a new stock's clock the first time, so joining doesn't move you", async () => {
    const { people: [a], run, state, points } = await quietGroup(1);
    run(`${DAY} 10:00`);
    expect(state(a)).toMatchObject({ market: 1, tick_day: DAY, tick_open: 1 });
    expect(points(a, "tick").n).toBe(0);
  });

  it("walks a stock through its day within ±1%, ending where that day's path ends", async () => {
    const { people: [a], calm, state, points, next } = await quietGroup(1);
    const day = DAY;
    calm(`${day} 00:00`, `${day} 23:45`);
    calm(`${next(day)} 00:00`);
    const ticks = points(a, "tick");
    expect(ticks.n).toBe(96);
    expect(ticks.low).toBeGreaterThanOrEqual(9.9);
    expect(ticks.high).toBeLessThanOrEqual(10.1);
    expect(ticks.high - ticks.low).toBeGreaterThan(0.01);
    const s = state(a);
    expect(s.market).toBeCloseTo(Number(execSql(`select private.tick_path(private.day_seed('${s.id}', '${day}'), 1, 1)`)), 9);
    expect(s).toMatchObject({ tick_day: next(day), tick_open: s.market, tick_part: 0 });
  });

  it("does nothing the second time it runs for the same moment", async () => {
    const { people: [a], calm, state, points } = await quietGroup(1);
    const day = DAY;
    calm(`${day} 00:00`);
    calm(`${day} 06:00`);
    const before = state(a);
    calm(`${day} 06:00`);
    calm(`${day} 05:00`);
    expect(state(a)).toEqual(before);
    expect(points(a, "tick").n).toBe(1);
  });

  it("catches up after missed runs, even across midnight", async () => {
    const { people: [a], calm, state, next } = await quietGroup(1);
    const day = DAY;
    calm(`${day} 00:00`);
    calm(`${day} 15:00`);
    const path = (part: number) => Number(execSql(`select private.tick_path(private.day_seed('${state(a).id}', '${day}'), 1, ${part})`));
    expect(state(a).market).toBeCloseTo(path(0.625), 9);
    calm(`${next(day)} 07:00`);
    expect(state(a).tick_open).toBeCloseTo(path(1), 9);
  });

  it("uses the exchange's own midnight", async () => {
    const { people: [a], id, run, state } = await quietGroup(1);
    execSql(`update public.exchanges set time_zone = 'America/Chicago' where id = '${id}'`);
    run(`${DAY} 05:45`);
    expect(state(a)).toMatchObject({ tick_day: "2030-02-28" });
    run(`${DAY} 06:00`);
    expect(state(a)).toMatchObject({ tick_day: DAY, tick_part: 0 });
  });

  it("leaves paused and delisted stocks alone", async () => {
    const { people: [a, b], id, calm, state, points, member } = await quietGroup(2);
    const day = DAY;
    calm(`${day} 00:00`);
    execSql(`update public.members set halted_until = '${day} 13:00Z' where id = ${member(a)}`);
    await b.call("set_listed", { p_exchange: id, p_listed: false });
    calm(`${day} 12:00`);
    expect([state(a).market, state(b).market]).toEqual([1, 1]);
    calm(`${day} 13:00`);
    expect(state(a).market).not.toBe(1);
    expect(points(b, "tick").n).toBe(0);
  });

  it("leaves hype and chips to trading", async () => {
    const { people: [a, b], calm, state, trade, look } = await quietGroup(2);
    await trade(a, b, "back", 10);
    const chips = (await look(a)).chips;
    const day = DAY;
    calm(`${day} 00:00`, `${day} 06:00`);
    expect(state(b).hype).toBeCloseTo(1.1, 9);
    expect((await look(a)).chips).toBe(chips);
  });
});

describe("Street chatter", () => {
  it("moves the stock once, with a reason, and says so in the feed", async () => {
    const { people: [a, b], look, events, chatterDay, points, member } = await quietGroup(2);
    chatterDay();
    expect(events(a)).toBe(1);
    expect(points(a, "chatter").n).toBe(1);
    const event = row(`select move, text, line, created_at from public.market_events where stock_id = ${member(a)}`);
    expect(Math.abs(event.move)).toBeGreaterThanOrEqual(0.01 - 1e-9);
    expect(Math.abs(event.move)).toBeLessThanOrEqual(0.02 + 1e-9);
    expect(event.text).toContain(`$${a.ticker}`);
    expect(event.text).not.toMatch(/[{}]/);
    expect(event.text[0]).toBe(event.text[0].toUpperCase());
    expect(execSql(`select way from private.chatter_lines where line = $q$${event.line}$q$`)).toBe(event.move > 0 ? "up" : "down");

    const jump = row(`
      select p.price / lag(p.price) over (order by p.at, p.id) - 1 as by, p.reason from public.price_points p
      where p.stock_id = ${member(a)} and p.at >= '${event.created_at}' order by p.reason = 'chatter' desc limit 1`);
    expect(jump).toMatchObject({ reason: "chatter", by: expect.closeTo(event.move, 6) });

    const seen = (await look(b)).feed.find((f: { kind: string; about: string }) => f.kind === "chatter" && f.about === a.id);
    expect(seen).toMatchObject({ text: event.text, move: expect.closeTo(event.move, 9) });
  });

  it("happens at its own time of day", async () => {
    const { people: [a], run, roll, member } = await quietGroup(1);
    const day = DAY;
    run(`${day} 00:00`, `${day} 23:45`);
    const minute = Number(execSql(`select minute from ${roll(day, a)}`));
    const late = Number(execSql(`select extract(epoch from created_at - '${day} 00:00Z') / 60 from public.market_events where stock_id = ${member(a)}`)) - minute;
    expect(late).toBeGreaterThan(0);
    expect(late).toBeLessThanOrEqual(15);
  });

  it("tells only the person it's about, until they've read it", async () => {
    const { people: [a, b], id, look, chatterDay, member } = await quietGroup(2);
    chatterDay();
    const text = execSql(`select text from public.market_events where stock_id = ${member(a)}`);
    expect((await look(a)).notices).toMatchObject([{ text, read: false }]);
    const others = (await look(b)).notices.map((n: { text: string }) => n.text);
    expect(others).not.toContain(text);

    await b.call("mark_notices_read", { p_exchange: id });
    expect((await look(a)).notices[0].read).toBe(false);
    await a.call("mark_notices_read", { p_exchange: id });
    expect((await look(a)).notices[0].read).toBe(true);
  });

  it("doesn't reuse a joke in an exchange until the others have had a turn", async () => {
    const { people: [a], id, run } = await quietGroup(1);
    run(`${DAY} 00:00`);
    execSql(`select count(private.run_market(d + interval '23 hours', '${id}')) from generate_series(timestamptz '${DAY} 00:00Z', timestamptz '${DAY} 00:00Z' + interval '150 days', '1 day') d`);
    const used = row(`select count(*) as n, count(distinct line) as different, count(distinct text) as texts from public.market_events where stock_id = ${`(select id from public.members where account_id = '${a.id}')`}`);
    expect(used.n).toBeGreaterThan(12);
    const repeats = execSql(`
      with e as (select line, move > 0 as up, row_number() over (partition by move > 0 order by created_at) as n from public.market_events e join public.members m on m.id = e.stock_id where m.exchange_id = '${id}')
      select count(*) - count(distinct line) from e where n <= 15`);
    expect(Number(repeats)).toBe(0);
  });

  it("stays quiet, and moves nothing, if there are no jokes", async () => {
    const { people: [a], id, member } = await quietGroup(1);
    const day = DAY;
    const out = execSql(`
      begin; delete from private.chatter_lines;
      select count(private.run_market(t, '${id}')) from generate_series(timestamptz '${day} 00:00Z', '${day} 23:45Z', '15 minutes') t;
      select 'events ' || count(*) from public.market_events where stock_id = ${member(a)};
      select 'moves ' || count(*) from public.price_points where stock_id = ${member(a)} and reason = 'chatter';
      rollback;`);
    expect(out).toContain("events 0");
    expect(out).toContain("moves 0");
  });

  it("counts toward the 40% pause", async () => {
    const { people: [a], run, member } = await quietGroup(1);
    const day = DAY;
    run(`${day} 00:00`);
    execSql(`insert into public.price_points (stock_id, at, price, fundamentals, hype, market, reason) values (${member(a)}, '${day} 00:00Z', 5, 5, 1, 1, 'tick')`);
    run(`${day} 00:15`, `${day} 22:00`);
    const halted = execSql(`select halted_until > (select created_at from public.market_events where stock_id = m.id) from public.members m where id = ${member(a)}`);
    expect(halted).toBe("t");
  });

  it("can't be read ahead of time, or touched, from the app", async () => {
    const { people: [a], id } = await quietGroup(1);
    for (const table of ["market_events", "notifications"]) {
      expect((await a.client.from(table).select("*")).error?.code).toBe("42501");
      expect((await a.client.from(table).delete().not("id", "is", null)).error).not.toBeNull();
    }
    for (const sql of ["select private.run_market()", "select * from private.market_secret", "select * from private.chatter_lines"])
      expect(() => execSql(`set role authenticated; ${sql}`)).toThrow(/permission denied/);
    expect((await visitor().rpc("mark_notices_read", { p_exchange: id })).error?.code).toBe("42501");
  });
});

describe("the jokes", () => {
  const lines: { way: string; line: string }[] = JSON.parse(execSql("select json_agg(l) from private.chatter_lines l"));
  it("cover both directions", () => {
    expect(lines.filter((l) => l.way === "up").length).toBeGreaterThanOrEqual(15);
    expect(lines.filter((l) => l.way === "down").length).toBeGreaterThanOrEqual(15);
  });
  it.each(lines.map((l) => l.line))("%s", (line) => {
    expect(line).toContain("{ticker}");
    expect(line.replace(/\{(trader|city|shares|ticker)\}/g, "")).not.toMatch(/[{}$]/);
    expect(line.length).toBeLessThanOrEqual(170);
    expect(execSql(`select private.text_blocked($q$${line}$q$)`)).toBe("f");
  });
});

describe("price history", () => {
  const add = (who: string, ago: string, price: number, reason = "tick") =>
    execSql(`insert into public.price_points (stock_id, at, price, fundamentals, hype, market, reason)
      select ${who}, now() - interval '${ago}' - i * interval '15 minutes', ${price} + i * 0.0001, 10, 1, 1, '${reason}' from generate_series(0, 3) i`);

  it("sends the past day in full, then less the further back it goes", async () => {
    const { people: [a], look, member } = await quietGroup(1);
    execSql(`update public.price_points set at = now() - interval '30 days' where stock_id = ${member(a)}`);
    execSql(`insert into public.price_points (stock_id, at, price, fundamentals, hype, market, reason)
      select ${member(a)}, now() - i * interval '15 minutes', 10 + i * 0.0001, 10, 1, 1, 'tick' from generate_series(1, 96 * 20) i`);
    const { history } = stockIn(await look(a), a);
    const ages = history.map(([ago]) => ago / 1440);
    expect(ages.filter((d) => d < 0.999)).toHaveLength(96);
    expect(ages.filter((d) => d > 1.001 && d < 6.999).length).toBeLessThan(50);
    expect(history.length).toBeLessThan(170);
    // The price a range starts from has to be the real one at that moment.
    for (const days of [1, 7]) expect(history.findLast(([ago]) => ago >= days * 1440)![0] / 1440).toBeLessThan(days + 0.011);
    expect(history[0]).toEqual([expect.closeTo(30 * 1440, 0), 10]);
    expect(ages).toEqual([...ages].sort((x, y) => y - x));
  });

  it("keeps one tick an hour after a week, and everything that had a cause", async () => {
    const { people: [a], member } = await quietGroup(1);
    const who = member(a);
    execSql(`delete from public.price_points where stock_id = ${who}`);
    add(who, "10 days", 10);
    add(who, "10 days", 11, "trade");
    add(who, "2 days", 12);
    execSql(`update public.price_points set at = date_trunc('hour', at) + interval '5 minutes' + (id % 4) * interval '10 minutes' where stock_id = ${who} and reason = 'tick' and price < 11`);
    const hours = Number(execSql(`select count(distinct date_trunc('hour', at)) from public.price_points where stock_id = ${who} and reason = 'tick' and price < 11`));
    execSql("select private.thin_prices()");
    const left = row(`select count(*) filter (where price < 11) as old, count(*) filter (where reason = 'trade') as trades, count(*) filter (where price >= 12) as recent from public.price_points where stock_id = ${who}`);
    expect(left).toEqual({ old: hours, trades: 4, recent: 4 });
  });
});

describe("cooling off", () => {
  it("is only said of a stock with hype left to lose", async () => {
    const { people: [a, b], trade, look, member } = await quietGroup(2);
    await trade(a, b, "back", 10);
    const e = await look(a);
    expect(stockIn(e, b)).toMatchObject({ cooling: true });
    expect(stockIn(e, a)).toMatchObject({ cooling: false });
    execSql(`update public.members set hype_updated_at = now() - interval '30 days' where id = ${member(b)}`);
    expect(stockIn(await look(a), b)).toMatchObject({ cooling: false });
  });
});
