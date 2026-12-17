import { describe, expect, it } from "vitest";
import { admin, group, stockIn, type Person } from "./people";
import { execSql } from "./sql";

type Group = Awaited<ReturnType<typeof group>>;

/** Closes the season now, by making it look like it started long enough ago. One step, so the real job can't get there first. */
const close = (g: Group) =>
  execSql(`update public.exchanges set season_started_at = now() - interval '9 days' where id = '${g.id}'; select private.end_season('${g.id}', now())`);
const worth = async (g: Group, p: Person) => stockIn(await g.look(p), p).net_worth;

describe("when a season ends", () => {
  const ends = (started: string, zone = "America/Chicago") =>
    execSql(`select to_char(private.season_end(e) at time zone '${zone}', 'Dy YYYY-MM-DD HH24:MI') from (select (jsonb_populate_record(null::public.exchanges, jsonb_build_object('season_started_at', '${started}', 'time_zone', '${zone}'))).*) e`);
  it("is Sunday at 8pm in the exchange's time zone", () => {
    expect(ends("2027-01-12 18:00Z")).toBe("Sun 2027-01-17 20:00");
    expect(ends("2027-01-12 18:00Z", "Asia/Tokyo")).toBe("Sun 2027-01-17 20:00");
    // The next one starts right as the last one ends.
    expect(ends("2027-01-18 02:00Z")).toBe("Sun 2027-01-24 20:00");
  });
  it("is a week later for a group made that weekend", () => {
    expect(ends("2027-01-17 18:00Z")).toBe("Sun 2027-01-24 20:00");
    expect(ends("2027-01-16 18:00Z")).toBe("Sun 2027-01-17 20:00");
  });
  it("stays at 8pm when the clocks change", () => expect(ends("2027-03-10 18:00Z")).toBe("Sun 2027-03-14 20:00"));
});

describe("ending a season", () => {
  it("does nothing before it's time", async () => {
    const g = await group(2);
    await g.trade(g.people[0], g.people[1], "back", 5);
    execSql(`select private.end_season('${g.id}', now()); select private.end_seasons(now())`);
    expect(await g.look(g.people[0])).toMatchObject({ season: { number: 1 }, seasons: [], holdings: [{ shares: 5 }] });
  });

  it("crowns the richest, badges the last, and starts everyone over", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    await g.trade(b, c, "back", 10);
    await g.trade(a, c, "back", 10);
    // Long enough for a's hype to cool by a cent. Any sooner, a and c are tied.
    await new Promise((done) => setTimeout(done, 100));
    const before = { a: await worth(g, a), b: await worth(g, b), c: await worth(g, c) };
    expect(before.b).toBeGreaterThan(before.c);
    expect(before.c).toBeGreaterThan(before.a);
    close(g);

    const e = await g.look(a);
    expect(e).toMatchObject({ chips: 1000, holdings: [], season: { number: 2 } });
    expect(e.season.ends_in).toBeGreaterThan(0);
    expect(e.seasons).toMatchObject([{ number: 1, results: [{ id: b.id, badge: "first" }, { id: a.id, badge: "last" }] }]);
    expect(e.seasons[0].results[0].net_worth).toBeCloseTo(before.b, 1);
    for (const p of g.people) {
      expect(stockIn(e, p)).toMatchObject({ price: 10, net_worth: 1000, shares_out: 0, halted_minutes: null });
      // Charts start over too.
      expect(stockIn(e, p).history.every(([, price]) => price === 10)).toBe(true);
    }
    expect([a, b, c].map((p) => (stockIn(e, p) as unknown as { badge: string | null }).badge)).toEqual(["last", "first", null]);
    expect(e.feed.find((f: { kind: string }) => f.kind === "season")).toMatchObject({ number: 1, about: b.id, last: [a.id] });
    expect(await g.trade(a, b, "back", 5)).toMatchObject({ status: "ok", chips: 51.25 });
  });

  it("keeps badges only until the next season ends, and the history for good", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    await g.trade(b, c, "back", 10);
    await g.trade(a, c, "back", 10);
    close(g);
    close(g);
    const e = await g.look(a);
    for (const p of g.people) expect(stockIn(e, p)).toMatchObject({ badge: null });
    // Nobody did anything in season 2, so nobody won it.
    expect(e.seasons).toMatchObject([{ number: 2, results: [] }, { number: 1, results: [{ id: b.id }, { id: a.id }] }]);
  });

  it("gives nobody last place in a group of two", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    execSql(`update public.members set chips = 900 where id = ${g.member(b)}`);
    close(g);
    expect((await g.look(a)).seasons[0].results).toMatchObject([{ id: a.id, badge: "first" }]);
  });

  it("keeps chips riding on props, pick records, and old trades", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    await g.trade(a, b, "back", 5);
    const day = execSql(`select date '2500-01-01' + ${Math.floor(Math.random() * 300_000)}`);
    execSql(`insert into public.prop_days (day, opens_at, locks_at, void_at) values ('${day}', now() - interval '8 days', now() + interval '1 hour', now() + interval '1 day')`);
    const prop = Number(execSql(`insert into public.props (day, slot, series, question, source, chance, tickers) values ('${day}', 'wildcard', 'TEST', 'Will it?', 'a test', 0.5, '{TEST}') returning id`).split("\n")[0]);
    try {
      await a.call("place_picks", { p_exchange: g.id, p_day: day, p_picks: [{ prop, yes: true }], p_stake: 100 });
      close(g);
      expect(await g.look(a)).toMatchObject({ chips: 900, riding: 100 });
      expect(await worth(g, a)).toBe(1000);
      expect(await worth(g, b)).toBe(1000);
      execSql(`update public.prop_days set locks_at = now() - interval '1 minute' where day = '${day}'; update public.props set result = 'yes' where id = ${prop}; select private.settle_props(now())`);
      const e = await g.look(a);
      expect(e.chips).toBe(1100);
      expect(stockIn(e, a)).toMatchObject({ price: expect.closeTo(10.2, 6), record: { hits: 1, total: 1 } });
      expect(e.feed.some((f: { kind: string }) => f.kind === "trade")).toBe(true);
    } finally {
      execSql(`delete from public.prop_days where day = '${day}'`);
    }
  });

  it("stops last season's gossip from touching this season's prices", async () => {
    const g = await group(4);
    const [a, b, c] = g.people;
    const { id } = await a.call("begin_news", { p_exchange: g.id, p_person: b.id, p_body: "ran the half marathon" });
    await admin.rpc("finish_news", { p_news: id, p_verdict: "ok", p_category: "fitness", p_tier: "major", p_direction: "up", p_headline: "B SHIPS HALF MARATHON" });
    const item = async () => (await g.look(c)).feed.find((f: { kind: string }) => f.kind === "news");
    const { move } = await item();
    expect(move).toBeGreaterThan(0);
    close(g);
    expect(await c.call("vote_news", { p_news: id, p_vote: "cap" })).toBe("closed");
    expect(await item()).toMatchObject({ move, open: false });
    execSql(`select private.remove_news(${id})`);
    expect(stockIn(await g.look(b), b).price).toBe(10);
  });

  it("leaves someone off the exchange off it", async () => {
    const g = await group(3);
    const [a, b] = g.people;
    await b.call("set_listed", { p_exchange: g.id, p_listed: false });
    execSql(`update public.members set chips = 400 where id = ${g.member(b)}`);
    close(g);
    expect(stockIn(await g.look(a), b)).toMatchObject({ listed: false, net_worth: 1000 });
  });

  it("holds up when people trade as it ends", async () => {
    const g = await group(4);
    const [a, b, c, d] = g.people;
    await g.trade(a, b, "back", 5);
    execSql(`update public.exchanges set season_started_at = now() where id = '${g.id}'`);
    await Promise.all([g.trade(c, b, "back", 5), g.trade(d, b, "back", 5), g.trade(a, b, "out", 5), Promise.resolve().then(() => close(g)), g.trade(c, d, "back", 5)]);
    // Whatever got in afterwards was paid for out of the new season's chips, and nothing is left over from the old one.
    for (const p of g.people) {
      const { season, chips, holdings } = await g.look(p);
      expect(season.number).toBe(2);
      expect(chips + holdings.reduce((sum: number, h: { paid: number }) => sum + h.paid, 0)).toBeCloseTo(1000, 2);
    }
  });
});
