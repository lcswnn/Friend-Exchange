import { describe, expect, it } from "vitest";
import { START, at, logSteps, quietGroup, spread } from "./market";
import { visitor, type Person } from "./people";
import { execSql } from "./sql";

// How the market engine moves each stock: its volatility, momentum, pull, limits, and random events.
// The job that runs it, re-anchoring, and chart history are in engine.dbtest.ts.

describe("how each stock behaves", () => {
  it("gets its own volatility", async () => {
    const { people, state } = await quietGroup(5);
    const levels = people.map((p) => state(p).base_volatility);
    expect(new Set(levels).size).toBe(5);
    for (const v of levels) {
      expect(v).toBeGreaterThanOrEqual(0.02);
      expect(v).toBeLessThanOrEqual(0.06);
    }
  });

  it("swings more the more volatile it is", async () => {
    const { people: [a, b], walk, set, points, quiet } = await quietGroup(2);
    quiet();
    set(a, "volatility = 0.01, base_volatility = 0.01");
    set(b, "volatility = 0.1, base_volatility = 0.1");
    walk(at(12));
    const [calm, wild] = [a, b].map((p) => spread(logSteps(points(p).map((h: { price: number }) => h.price))));
    expect(wild / calm).toBeGreaterThan(7);
    expect(wild / calm).toBeLessThan(13);
  });

  it("drifts with its momentum, which fades", async () => {
    const { people: [a, b], walk, set, state, quiet } = await quietGroup(2);
    quiet();
    for (const [p, momentum] of [[a, 0.1], [b, -0.1]] as const) set(p, `volatility = 0, base_volatility = 0, momentum = ${momentum}`);
    walk(at(6));
    expect(state(a).market).toBeGreaterThan(1.005);
    expect(state(b).market).toBeLessThan(0.995);
    expect(state(a).momentum).toBeCloseTo(0.1 * Math.SQRT1_2, 6);
  });

  it("is pulled back toward where props and gossip have it", async () => {
    const { people: [a], member, walk, set, state, quiet } = await quietGroup(1);
    quiet();
    set(a, "volatility = 0, base_volatility = 0, market = 1.5");
    // Start the chart there, so the jump to 1.5 doesn't count as a 50% swing and pause trading.
    execSql(`select private.save_price(m, '${START}Z', 'tick') from public.members m where id = ${member(a)}`);
    walk(at(20));
    expect(state(a).market).toBeCloseTo(Math.exp(Math.log(1.5) * Math.exp((-0.3 * 20) / 24)), 2);
  });

  it("never goes past half or double, however wild", async () => {
    const { people: [a, b], walk, set, points } = await quietGroup(2);
    set(a, "volatility = 0.2, base_volatility = 0.2, market = 1.98, momentum = 0.2");
    set(b, "volatility = 0.2, base_volatility = 0.2, market = 0.51, momentum = -0.2");
    walk(at(24));
    for (const p of [a, b])
      for (const h of points(p)) {
        expect(h.market).toBeLessThanOrEqual(2);
        expect(h.market).toBeGreaterThanOrEqual(0.5);
      }
  });

  it("lets the gap trading opened cool off, half every 3 days", async () => {
    const { people: [a, b], trade, run, state } = await quietGroup(2);
    expect(await trade(a, b, "back", 80)).toMatchObject({ status: "ok" });
    expect(state(b).pool_shares).toBe(920);
    run(at(72));
    expect(state(b).pool_shares).toBeCloseTo(960, 6);
    // The price moves toward the reference price without touching it.
    expect(state(b).market_price / state(b).reference_price).toBeCloseTo((1000 / 960) ** 2, 6);
  });
});

describe("events", () => {
  it("happen several times a day per stock, only while trading is open", async () => {
    const { people, id, walk, events } = await quietGroup(3);
    execSql(`update public.exchanges set open_hour = 8, close_hour = 20 where id = '${id}'`);
    walk(at(48));
    const all = people.flatMap(events);
    // About 6 a day for each of 3 stocks over 2 days.
    expect(all.length).toBeGreaterThan(18);
    expect(all.length).toBeLessThan(60);
    for (const e of all) {
      const hour = new Date(e.created_at).getUTCHours();
      expect(hour).toBeGreaterThanOrEqual(8);
      expect(hour).toBeLessThan(20);
    }
  });

  it("are saved with a kind, a title, a size, a direction, and the reference price before and after", async () => {
    const { people: [a, b], walk, events, points } = await quietGroup(2);
    walk(at(24));
    const all = [a, b].flatMap((p) => events(p).map((e: Record<string, never>) => ({ ...e, p })));
    expect(all.length).toBeGreaterThan(5);
    for (const e of all) {
      expect(e.title).toBe(execSql(`select private.event_title('${e.kind}')`));
      expect(["small", "medium", "large"]).toContain(e.size);
      expect(e.direction).toBe(e.move >= 0 ? "up" : "down");
      expect(Math.abs(e.move)).toBeLessThanOrEqual(0.12 + 1e-9);
      expect(e.reference_after / e.reference_before - 1).toBeCloseTo(e.move, 6);
      expect(e.text).toContain(`$${e.p.ticker}`);
      expect(e.text).not.toMatch(/[{}]/);
      const point = points(e.p).find((h: { at: string }) => h.at === e.created_at);
      expect(point).toMatchObject({ reason: "event", reference: expect.closeTo(e.reference_after, 6) });
    }
    expect(new Set(all.map((e) => e.kind)).size).toBeGreaterThan(2);
  });

  it("show in everyone's feed, and ring the bell only for the person, and only for the bigger ones", async () => {
    const { people: [a, b], member, walk, look, events } = await quietGroup(2);
    walk(at(24));
    const mine = events(a);
    const feed = (await look(b)).feed.filter((f: { kind: string; about: string }) => f.kind === "chatter" && f.about === a.id);
    expect(feed).toHaveLength(mine.length);
    expect(feed[0]).toMatchObject({ title: expect.any(String), event: expect.any(String), text: expect.stringContaining(`$${a.ticker}`) });
    const bells = (p: Person) => Number(execSql(`select count(*) from public.notifications n join public.members m on m.account_id = n.account_id and m.exchange_id = n.exchange_id where m.id = ${member(p)} and n.payload ? 'title'`));
    expect(bells(a)).toBe(mine.filter((e: { move: number }) => Math.abs(e.move) >= 0.02).length);
    expect(bells(a) + bells(b)).toBe([...mine, ...events(b)].filter((e: { move: number }) => Math.abs(e.move) >= 0.02).length);
  });

  it("don't repeat a joke in an exchange until the others have had a turn", async () => {
    const { people: [a], id, walk } = await quietGroup(1);
    walk(at(48));
    const repeats = execSql(`
      with e as (select line, row_number() over (partition by move > 0 order by created_at) as n from public.market_events e join public.members m on m.id = e.stock_id where m.exchange_id = '${id}')
      select count(*) - count(distinct line) from e where n <= 15`);
    expect(Number(repeats)).toBe(0);
    expect(Number(execSql(`select count(*) from public.market_events e join public.members m on m.id = e.stock_id where m.account_id = '${a.id}' and m.exchange_id = '${id}'`))).toBeGreaterThan(6);
  });

  it("count toward the 40% pause", async () => {
    const { people: [a], member, walk, state } = await quietGroup(1);
    execSql(`insert into public.price_points (stock_id, at, price, reference, fundamentals, market, pool_shares, reason) values (${member(a)}, '${START}Z', 5, 5, 5, 1, 1000, 'tick')`);
    walk(at(0.1));
    expect(state(a).halted_until).not.toBeNull();
  });

  it("can't be read ahead of time, or touched, from the app", async () => {
    const { people: [a], id } = await quietGroup(1);
    for (const table of ["market_events", "notifications"]) {
      expect((await a.client.from(table).select("*")).error?.code).toBe("42501");
      expect((await a.client.from(table).delete().not("id", "is", null)).error).not.toBeNull();
    }
    for (const sql of ["select private.run_market()", "select * from private.chatter_lines", "select private.event_up_chance(0, 1)"])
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
