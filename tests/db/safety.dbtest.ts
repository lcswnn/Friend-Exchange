import { describe, expect, it } from "vitest";
import { group, stockIn, trader, visitor, type Person } from "./people";
import { execSql } from "./sql";

type Group = Awaited<ReturnType<typeof group>>;
const seen = async (g: Group, viewer: Person, about: Person) =>
  stockIn(await g.look(viewer), about) as unknown as { frozen: boolean; captions_hidden: boolean; blocks_me: boolean; pile_on: boolean; halted_minutes: number | null; price: number; listed: boolean };

describe("freezing your own stock", () => {
  it("stops every trade until you unfreeze it", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    await g.trade(a, b, "back", 5);
    expect(await b.call("set_frozen", { p_exchange: g.id, p_frozen: true })).toBe("ok");
    expect((await seen(g, a, b)).frozen).toBe(true);
    expect(await g.trade(a, b, "back", 1)).toEqual({ status: "frozen" });
    expect(await g.trade(a, b, "out", 1)).toEqual({ status: "frozen" });
    expect(await g.trade(b, a, "back", 1)).toMatchObject({ status: "ok" });
    await b.call("set_frozen", { p_exchange: g.id, p_frozen: false });
    expect(await g.trade(a, b, "out", 1)).toMatchObject({ status: "ok" });
  });

  it("stops the price moving on its own too", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    await a.call("set_frozen", { p_exchange: g.id, p_frozen: true });
    execSql(`update public.members set market_step_at = '2030-03-01Z' where exchange_id = '${g.id}'`);
    execSql(`select count(private.run_market(t, '${g.id}')) from generate_series(timestamptz '2030-03-01Z', '2030-03-01 06:00Z', '2 minutes') t`);
    const market = (p: Person) => Number(execSql(`select market from public.members where id = ${g.member(p)}`));
    expect(market(a)).toBe(1);
    expect(market(b)).not.toBe(1);
  });

  it("ends when you list yourself again", async () => {
    const g = await group(1);
    const [a] = g.people;
    await a.call("set_frozen", { p_exchange: g.id, p_frozen: true });
    await a.call("set_listed", { p_exchange: g.id, p_listed: false });
    await a.call("set_listed", { p_exchange: g.id, p_listed: true });
    expect((await seen(g, a, a)).frozen).toBe(false);
  });
});

describe("blocking someone", () => {
  it("cashes them out and keeps them from trading you, but nobody else", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    const { fee } = await g.trade(a, b, "back", 10);
    expect(await b.call("set_blocked", { p_exchange: g.id, p_person: a.id, p_blocked: true })).toBe("ok");

    // Back at the price they paid, less the fee they paid on the way in.
    const mine = await g.look(a);
    expect(mine.chips).toBeCloseTo(1000 - fee, 1);
    expect(mine.chips).toBeLessThanOrEqual(1000);
    expect(mine.holdings).toEqual([]);
    expect(mine.notices).toEqual([]);
    expect(await seen(g, a, b)).toMatchObject({ blocks_me: true, price: expect.closeTo(10, 2) });
    expect((await seen(g, c, b)).blocks_me).toBe(false);
    expect(await g.trade(a, b, "back", 1)).toEqual({ status: "blocked" });
    expect(await g.trade(c, b, "back", 1)).toMatchObject({ status: "ok" });
    expect(await g.trade(b, a, "back", 1)).toMatchObject({ status: "ok" });
    expect((await g.look(b)).blocked).toEqual([a.id]);
    expect((await g.look(c)).blocked).toEqual([]);

    await b.call("set_blocked", { p_exchange: g.id, p_person: a.id, p_blocked: false });
    expect(await g.trade(a, b, "back", 1)).toMatchObject({ status: "ok" });
  });

  it("hides what they wrote on your stock", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    await g.trade(a, b, "back", 1, { p_caption: "from a" });
    await g.trade(c, b, "back", 1, { p_caption: "from c" });
    await b.call("set_blocked", { p_exchange: g.id, p_person: a.id, p_blocked: true });
    const captions = (await g.look(c)).feed.flatMap((f: { caption?: string }) => f.caption ?? []);
    expect(captions).toEqual(["from c"]);
  });

  it("is fine twice, but not on yourself or a stranger", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const block = (who: string) => a.call("set_blocked", { p_exchange: g.id, p_person: who, p_blocked: true });
    expect([await block(b.id), await block(b.id)]).toEqual(["ok", "ok"]);
    expect(await block(a.id)).toBe("not_member");
    expect(await block((await trader()).id)).toBe("not_member");
  });

  it("holds even if they trade at the same moment", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    await Promise.all([g.trade(a, b, "back", 10), b.call("set_blocked", { p_exchange: g.id, p_person: a.id, p_blocked: true })]);
    expect((await g.look(a)).holdings).toEqual([]);
  });
});

describe("hiding reasons", () => {
  it("hides them on your stock only, and brings them back", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    await g.trade(a, b, "back", 1, { p_caption: "about b" });
    await g.trade(a, c, "back", 1, { p_caption: "about c" });
    const captions = async () => (await g.look(c)).feed.flatMap((f: { caption?: string }) => f.caption ?? []);
    await b.call("set_captions_hidden", { p_exchange: g.id, p_hidden: true });
    expect(await captions()).toEqual(["about c"]);
    expect((await seen(g, a, b)).captions_hidden).toBe(true);
    await b.call("set_captions_hidden", { p_exchange: g.id, p_hidden: false });
    expect(await captions()).toHaveLength(2);
  });
});

describe("a pile-on", () => {
  /** Five people, where the first four all back the last. */
  async function backed() {
    const g = await group(5);
    const target = g.people[4];
    for (const p of g.people.slice(0, 4)) expect(await g.trade(p, target, "back", 3)).toMatchObject({ status: "ok" });
    return { ...g, target };
  }

  it("pauses trading once 3 different people back out, and tells only that person", async () => {
    const g = await backed();
    const [a, b, c, d] = g.people;
    await g.trade(a, g.target, "out", 1);
    await g.trade(a, g.target, "out", 1);
    await g.trade(b, g.target, "out", 1);
    expect((await seen(g, d, g.target)).halted_minutes).toBeNull();
    expect(await g.trade(c, g.target, "out", 1)).toMatchObject({ status: "ok" });

    const after = await seen(g, d, g.target);
    expect(after.halted_minutes).toBeGreaterThan(59);
    expect(after.pile_on).toBe(true);
    expect(await g.trade(d, g.target, "out", 1)).toEqual({ status: "halted" });
    expect((await g.look(g.target)).notices).toMatchObject([{ kind: "pile_on", read: false }]);
    for (const p of [a, b, c, d]) expect((await g.look(p)).notices).toEqual([]);
  });

  it("forgets people who backed out more than half an hour ago", async () => {
    const g = await backed();
    const [a, b, c] = g.people;
    await g.trade(a, g.target, "out", 1);
    execSql(`update public.trades set created_at = created_at - interval '31 minutes' where stock_id = ${g.member(g.target)}`);
    await g.trade(b, g.target, "out", 1);
    await g.trade(c, g.target, "out", 1);
    expect((await seen(g, a, g.target)).halted_minutes).toBeNull();
  });

  it("isn't what a big price swing is called", async () => {
    const g = await group(3);
    // 160 shares take the pool from 1,000 to 840, up 42%.
    execSql(`update public.members set chips = 2000 where exchange_id = '${g.id}'`);
    for (const p of [g.people[0], g.people[2]]) await g.trade(p, g.people[1], "back", 80);
    expect(await seen(g, g.people[0], g.people[1])).toMatchObject({ pile_on: false, halted_minutes: expect.closeTo(60, 0) });
  });
});

describe("reporting", () => {
  const report = (g: Group, who: Person, about: Person, more: object = {}) =>
    who.call("report", { p_exchange: g.id, p_person: about.id, p_trade: null, p_reason: "bullying", ...more });
  const open = (about: Person) => JSON.parse(execSql(`select coalesce(json_agg(r), '[]') from private.open_reports r where about = '$${about.ticker}'`));
  const tradeBy = (g: Group, who: Person) => Number(execSql(`select id from public.trades where member_id = ${g.member(who)} order by id desc limit 1`));

  it("keeps the words, who wrote them, and who reported it, once", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    await g.trade(a, b, "back", 1, { p_caption: "something mean" });
    const trade = tradeBy(g, a);
    expect(await report(g, b, a, { p_trade: trade })).toBe("ok");
    expect(await report(g, b, a, { p_trade: trade })).toBe("ok");
    expect(open(a)).toMatchObject([{ about: `$${a.ticker}`, reporter: `$${b.ticker}`, what: "something mean", trade_id: trade, reason: "bullying", exchange: "Group chat" }]);
    expect(await report(g, b, a)).toBe("ok");
    expect(open(a)).toHaveLength(2);
  });

  it("refuses made-up targets and reasons, yourself, and outsiders", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    await g.trade(a, b, "back", 1, { p_caption: "hi" });
    expect(await report(g, b, b)).toBe("not_found");
    expect(await report(g, b, c, { p_trade: tradeBy(g, a) })).toBe("not_found");
    expect(await report(g, b, a, { p_reason: "boring" })).toBe("not_found");
    expect(await report(g, await trader(), a)).toBe("not_found");
  });

  it("lets the app's owner take the words down", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    await g.trade(a, b, "back", 1, { p_caption: "something mean" });
    await report(g, b, a, { p_trade: tradeBy(g, a) });
    execSql(`select private.remove_caption(${tradeBy(g, a)})`);
    expect((await g.look(b)).feed[0].caption).toBeNull();
    expect(open(a)).toEqual([]);
  });
});

describe("a ban", () => {
  it("removes someone everywhere, and gives everyone their chips back", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    const other = (await a.call("create_exchange", { p_name: "Second", p_time_zone: "UTC" })).id;
    await g.trade(a, b, "back", 5, { p_caption: "bye" });
    const { fee } = await g.trade(c, a, "back", 5);
    execSql(`select private.ban('$${a.ticker.toLowerCase()}')`);

    const e = await g.look(c);
    expect(e.members.map((m: { id: string }) => m.id)).toEqual([b.id, c.id]);
    expect(e.holdings).toEqual([]);
    expect(e.chips).toBeCloseTo(1000 - fee, 1);
    expect(stockIn(e, b).price).toBeCloseTo(10, 2);
    expect(JSON.stringify(e.feed)).not.toContain(a.id);
    expect(await a.call("my_market")).toEqual({ me: null, exchanges: [] });
    expect(await g.trade(a, b, "back", 1)).toEqual({ status: "not_member" });
    expect((await visitor().rpc("exchange_teaser", { p_code: g.code })).data.members).toHaveLength(2);
    expect(execSql(`select count(*) from public.members where exchange_id = '${other}' and listed`)).toBe("0");
  });

  it("says so if there's no such ticker", () => expect(() => execSql("select private.ban('$QQ9')")).toThrow(/Nobody has the ticker/));
});

describe("who can do it", () => {
  it("only signed-in members, and only through these functions", async () => {
    const g = await group(1);
    const [a] = g.people;
    for (const table of ["blocks", "reports"]) {
      expect((await a.client.from(table).select("*")).error?.code).toBe("42501");
      expect((await a.client.from(table).insert({})).error?.code).toBe("42501");
    }
    const stranger = await trader();
    const calls = { set_frozen: { p_frozen: true }, set_captions_hidden: { p_hidden: true }, set_blocked: { p_person: a.id, p_blocked: true } };
    for (const [fn, args] of Object.entries(calls)) {
      expect(await stranger.call(fn, { p_exchange: g.id, ...args })).toBe("not_member");
      expect((await visitor().rpc(fn, { p_exchange: g.id, ...args })).error?.code).toBe("42501");
    }
    for (const sql of ["select private.ban('$AB')", "select private.remove_caption(1)", "select * from private.open_reports"])
      expect(() => execSql(`set role authenticated; ${sql}`)).toThrow(/permission denied/);
  });
});
