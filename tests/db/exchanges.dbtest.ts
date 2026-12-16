import { describe, expect, it } from "vitest";
import { avatar, claim, freshTicker, person, visitor } from "./people";
import { execSql } from "./sql";

type Person = Awaited<ReturnType<typeof trader>>;

/** Someone with a finished account. */
async function trader(name = "Jake") {
  const ticker = freshTicker();
  const { client, id } = await person();
  expect(await claim(client, { name, ticker })).toBe("ok");
  const call = async (fn: string, args: Record<string, unknown> = {}) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw error;
    return data;
  };
  return { id, ticker, client, call };
}

/** An exchange with this many people in it. The first one made it. */
async function group(size: number) {
  const people: Person[] = [];
  for (let i = 0; i < size; i++) people.push(await trader(`Person ${"ABCDEFG"[i]}`));
  const { status, id, code } = await people[0].call("create_exchange", { p_name: "Group chat", p_time_zone: "America/Chicago" });
  expect(status).toBe("ok");
  for (const p of people.slice(1)) expect(await p.call("join_exchange", { p_code: code })).toEqual({ status: "ok", id });
  const look = async (p: Person) => (await p.call("my_market")).exchanges.find((e: { id: string }) => e.id === id);
  const trade = (who: Person, about: Person, side: "back" | "out", shares: number, more = {}) =>
    who.call("trade", { p_exchange: id, p_person: about.id, p_side: side, p_shares: shares, p_caption: null, p_shown: null, ...more });
  const quote = (who: Person, about: Person, side: "back" | "out", shares: number) =>
    who.call("trade_quote", { p_exchange: id, p_person: about.id, p_side: side, p_shares: shares });
  const member = (p: Person) => `(select id from public.members where exchange_id = '${id}' and account_id = '${p.id}')`;
  return { people, id, code, look, trade, quote, member };
}

const stockIn = (market: { members: { id: string }[] }, p: Person) => market.members.find((m) => m.id === p.id) as unknown as Record<string, never> & {
  price: number; listed: boolean; net_worth: number; halted_minutes: number | null; history: [number, number][];
};

describe("creating and joining", () => {
  it("lists the creator at $10 with 1,000 chips", async () => {
    const { people: [a], look } = await group(1);
    const e = await look(a);
    expect(e).toMatchObject({ name: "Group chat", chips: 1000, holdings: [] });
    expect(stockIn(e, a)).toMatchObject({ name: "Person A", ticker: a.ticker, avatar, listed: true, price: 10, net_worth: 1000, halted_minutes: null });
    expect(e.feed).toMatchObject([{ kind: "listed", about: a.id }]);
  });

  it("joining twice changes nothing", async () => {
    const { people: [, b], code, id, trade, people, look } = await group(2);
    await trade(b, people[0], "back", 3);
    expect(await b.call("join_exchange", { p_code: code })).toEqual({ status: "ok", id });
    const e = await look(b);
    expect(e.members).toHaveLength(2);
    expect(e.chips).toBeLessThan(1000);
  });

  it("refuses a link that doesn't exist, and names that are empty or blocked", async () => {
    const a = await trader();
    const word = execSql("select word from private.blocked_words where mode = 'anywhere' limit 1");
    expect(await a.call("join_exchange", { p_code: "nope" })).toEqual({ status: "not_found" });
    expect(await a.call("create_exchange", { p_name: "  ", p_time_zone: "UTC" })).toEqual({ status: "invalid_name" });
    expect(await a.call("create_exchange", { p_name: "x".repeat(41), p_time_zone: "UTC" })).toEqual({ status: "invalid_name" });
    expect(await a.call("create_exchange", { p_name: `the ${word} club`, p_time_zone: "UTC" })).toEqual({ status: "blocked_name" });
  });

  it("falls back to UTC for a time zone it doesn't know", async () => {
    const a = await trader();
    const { id } = await a.call("create_exchange", { p_name: "Odd clock", p_time_zone: "Mars/Olympus" });
    expect(execSql(`select time_zone from public.exchanges where id = '${id}'`)).toBe("UTC");
  });

  it("stops at the member cap", async () => {
    const { people: [a], id, code, look } = await group(1);
    const rules = JSON.parse(execSql("select private.price_rules()"));
    for (let i = 1; i < rules.maxMembers; i++) {
      const other = await person();
      await claim(other.client);
      execSql(`insert into public.members (exchange_id, account_id, chips) values ('${id}', '${other.id}', 1000)`);
    }
    expect((await look(a)).members).toHaveLength(rules.maxMembers);
    const late = await trader();
    expect(await late.call("join_exchange", { p_code: code })).toEqual({ status: "full" });
  });

  it("needs a finished account", async () => {
    const { code } = await group(1);
    const { client } = await person();
    expect((await client.rpc("join_exchange", { p_code: code })).data).toEqual({ status: "no_account" });
    expect((await client.rpc("create_exchange", { p_name: "Hi", p_time_zone: "UTC" })).data).toEqual({ status: "no_account" });
    expect((await client.rpc("my_market")).data).toEqual({ me: null, exchanges: [] });
  });
});

describe("what people can see", () => {
  it("shows a visitor with the link only the name, faces, tickers, and prices", async () => {
    const { people: [a, b], code, trade } = await group(2);
    await trade(a, b, "back", 10, { p_caption: "secret reason" });
    const { data } = await visitor().rpc("exchange_teaser", { p_code: code });
    expect(data).toMatchObject({ name: "Group chat", full: false, joined: false });
    expect(Object.keys(data).sort()).toEqual(["full", "joined", "members", "name"]);
    expect(Object.keys(data.members[0]).sort()).toEqual(["avatar", "price", "ticker"]);
    expect(data.members.map((m: { ticker: string }) => m.ticker)).toEqual([a.ticker, b.ticker]);
    expect(JSON.stringify(data)).not.toContain("secret");
    expect((await visitor().rpc("exchange_teaser", { p_code: "nope" })).data).toBeNull();
    expect((await a.client.rpc("exchange_teaser", { p_code: code })).data.joined).toBe(true);
  });

  it("keeps everyone else out", async () => {
    const { people: [a], id, code } = await group(1);
    const outsider = await trader();
    expect((await outsider.call("my_market")).exchanges).toEqual([]);
    const args = { p_exchange: id, p_person: a.id, p_side: "back", p_shares: 1 };
    expect(await outsider.call("trade", { ...args, p_caption: null, p_shown: null })).toEqual({ status: "not_member" });
    expect(await outsider.call("trade_quote", args)).toEqual({ status: "not_member" });
    const out = visitor();
    for (const [fn, a2] of [["my_market", {}], ["join_exchange", { p_code: code }], ["trade_quote", args], ["create_exchange", { p_name: "x", p_time_zone: "UTC" }]] as const)
      expect((await out.rpc(fn, a2)).error?.code).toBe("42501");
  });

  it.each(["exchanges", "members", "holdings", "trades", "price_points"])("blocks reading or writing %s directly", async (table) => {
    const { people: [a] } = await group(1);
    expect((await a.client.from(table).select("*")).error?.code).toBe("42501");
    expect((await a.client.from(table).delete().not("id", "is", null)).error).not.toBeNull();
  });
});

describe("backing", () => {
  it("takes chips, gives shares, and moves the price up", async () => {
    const { people: [a, b], trade, look } = await group(2);
    expect(await trade(a, b, "back", 10, { p_caption: "  he   did it " })).toMatchObject({ status: "ok", chips: 105, shares: 10 });
    const e = await look(a);
    expect(e.chips).toBeCloseTo(895, 2);
    expect(stockIn(e, b).price).toBeCloseTo(11, 2);
    expect(e.holdings).toMatchObject([{ id: b.id, shares: 10, paid: 105 }]);
    // Worth what it would sell for, so buying isn't an instant win.
    expect(e.holdings[0].value).toBeCloseTo(105, 1);
    expect(stockIn(e, a).net_worth).toBeCloseTo(1000, 1);
    expect(e.feed[0]).toMatchObject({ kind: "trade", who: a.id, about: b.id, side: "back", shares: 10, price: 10.5, caption: "he did it" });
    expect(stockIn(e, b)).toMatchObject({ backers: 1 });
  });

  it("charges what the quote said", async () => {
    const { people: [a, b], trade, quote } = await group(2);
    const q = await quote(a, b, "back", 7);
    expect(q).toMatchObject({ status: "ok", max: 73 });
    expect(q.price_after).toBeCloseTo(10.7, 4);
    expect((await trade(a, b, "back", 7, { p_shown: q.chips })).chips).toBeCloseTo(q.chips, 2);
  });

  it("lets you spend down to nothing but never below", async () => {
    const { people: [a, b], trade, quote, look } = await group(2);
    const { max } = await quote(a, b, "back", 1);
    expect(await trade(a, b, "back", max + 1)).toEqual({ status: "no_chips" });
    expect(await trade(a, b, "back", max)).toMatchObject({ status: "ok" });
    expect((await look(a)).chips).toBeGreaterThanOrEqual(0);
    expect(await quote(a, b, "back", 1)).toMatchObject({ max: 0 });
  });

  it("lets you back yourself", async () => {
    const { people: [a], trade, look } = await group(1);
    expect(await trade(a, a, "back", 5)).toMatchObject({ status: "ok" });
    const e = await look(a);
    expect(e.feed[0]).toMatchObject({ who: a.id, about: a.id });
    expect(stockIn(e, a).net_worth).toBeCloseTo(1000, 1);
  });

  it("refuses odd orders", async () => {
    const { people: [a, b], trade } = await group(2);
    const word = execSql("select word from private.blocked_words where mode = 'anywhere' limit 1");
    expect(await trade(a, b, "back", 0)).toEqual({ status: "invalid" });
    expect(await trade(a, b, "back", -5)).toEqual({ status: "invalid" });
    expect(await trade(a, b, "short" as "back", 5)).toEqual({ status: "invalid" });
    expect(await trade(a, b, "back", 1, { p_caption: "x".repeat(101) })).toEqual({ status: "invalid_caption" });
    expect(await trade(a, b, "back", 1, { p_caption: `such a ${word}` })).toEqual({ status: "blocked_caption" });
    expect(await trade(a, b, "back", 1, { p_caption: `such a ${word.split("").join(" ")}` })).toEqual({ status: "blocked_caption" });
  });

  it("refuses if the price moved a lot since it was shown", async () => {
    const { people: [a, b, c], trade, quote } = await group(3);
    const q = await quote(a, b, "back", 5);
    await trade(c, b, "back", 20);
    expect(await trade(a, b, "back", 5, { p_shown: q.chips })).toEqual({ status: "price_moved" });
  });

  it("fills two orders at once one after the other", async () => {
    const { people: [a, b, c], trade, look } = await group(3);
    const both = await Promise.all([trade(a, b, "back", 10), trade(c, b, "back", 10)]);
    expect(both.map((t) => t.chips).sort((x, y) => x - y)).toEqual([expect.closeTo(105, 1), expect.closeTo(115, 1)]);
    expect(stockIn(await look(a), b).price).toBeCloseTo(12, 2);
  });

  it("never spends the same chips twice", async () => {
    const { people: [a, b, c], trade, look } = await group(3);
    const both = await Promise.all([trade(a, b, "back", 40), trade(a, c, "back", 70)]);
    expect(both.map((t) => t.status).sort()).toEqual(["no_chips", "ok"]);
    expect((await look(a)).chips).toBeGreaterThanOrEqual(0);
  });
});

describe("backing out", () => {
  it("pays back what was spent, never more", async () => {
    const { people: [a, b], trade, look } = await group(2);
    for (const n of [3, 7, 11]) {
      await trade(a, b, "back", n);
      await trade(a, b, "out", n);
    }
    const e = await look(a);
    expect(e.chips).toBeLessThanOrEqual(1000);
    expect(e.chips).toBeGreaterThan(999.8);
    expect(e.holdings).toEqual([]);
  });

  it("keeps the average price paid on what's left", async () => {
    const { people: [a, b], trade, look } = await group(2);
    await trade(a, b, "back", 10);
    await trade(a, b, "out", 4);
    expect((await look(a)).holdings).toMatchObject([{ shares: 6, paid: 63 }]);
  });

  it("refuses more than you have", async () => {
    const { people: [a, b], trade, quote } = await group(2);
    await trade(a, b, "back", 3);
    expect(await trade(a, b, "out", 4)).toEqual({ status: "no_shares" });
    expect(await quote(a, b, "out", 3)).toMatchObject({ max: 3 });
  });
});

describe("pausing after a big swing", () => {
  it("stops trading for an hour past 40%, then lets it start again", async () => {
    const { people: [a, b, c], trade, quote, look, member } = await group(3);
    expect(await trade(a, b, "back", 40)).toMatchObject({ status: "ok" });
    expect(stockIn(await look(a), b).halted_minutes).toBeNull();
    expect(await trade(c, b, "back", 5)).toMatchObject({ status: "ok" });
    const paused = stockIn(await look(a), b).halted_minutes!;
    expect(paused).toBeGreaterThan(59);
    expect(paused).toBeLessThanOrEqual(60);
    expect(await trade(a, b, "out", 1)).toEqual({ status: "halted" });
    expect(await quote(a, b, "out", 1)).toMatchObject({ status: "halted" });

    // An hour later it trades normally, measured from where it paused.
    execSql(`update public.members set halted_until = halted_until - interval '61 minutes', hype_updated_at = hype_updated_at - interval '61 minutes' where id = ${member(b)}`);
    execSql(`update public.price_points set at = at - interval '61 minutes' where stock_id = ${member(b)}`);
    expect(await trade(a, b, "out", 5)).toMatchObject({ status: "ok" });
    expect(stockIn(await look(a), b).halted_minutes).toBeNull();
  });
});

describe("hype", () => {
  it("cools off while nobody trades", async () => {
    const { people: [a, b], trade, look, member } = await group(2);
    await trade(a, b, "back", 20);
    execSql(`update public.members set hype_updated_at = hype_updated_at - interval '3 days' where id = ${member(b)}`);
    expect(stockIn(await look(a), b).price).toBeCloseTo(11, 2);
  });
});

describe("delisting", () => {
  it("cashes everyone out along the curve and stops trading", async () => {
    const { people: [a, b, c], trade, look, id } = await group(3);
    await trade(a, b, "back", 10);
    await trade(c, b, "back", 10);
    expect(await b.call("set_listed", { p_exchange: id, p_listed: false })).toBe("ok");
    const e = await look(a);
    // 220 chips went in. Each holds half the shares, so each gets half.
    expect(e.chips).toBeCloseTo(895 + 110, 1);
    expect((await look(c)).chips).toBeCloseTo(885 + 110, 1);
    expect(e.holdings).toEqual([]);
    expect(stockIn(e, b).listed).toBe(false);
    expect(e.feed[0]).toMatchObject({ kind: "delisted", about: b.id });
    expect(await trade(a, b, "back", 1)).toEqual({ status: "not_listed" });
  });

  it("can't be used to make chips", async () => {
    const { people: [a], trade, quote, look, id } = await group(1);
    const { max } = await quote(a, a, "back", 1);
    await trade(a, a, "back", max);
    await a.call("set_listed", { p_exchange: id, p_listed: false });
    expect((await look(a)).chips).toBeLessThanOrEqual(1000);
  });

  it("can be undone, and a delisted person can still trade", async () => {
    const { people: [a, b], trade, look, id } = await group(2);
    await trade(a, b, "back", 10);
    await b.call("set_listed", { p_exchange: id, p_listed: false });
    expect(await trade(b, a, "back", 2)).toMatchObject({ status: "ok" });
    expect(await b.call("set_listed", { p_exchange: id, p_listed: true })).toBe("ok");
    const e = await look(a);
    expect(stockIn(e, b)).toMatchObject({ listed: true, price: 10 });
    expect(e.feed[0]).toMatchObject({ kind: "listed", about: b.id, back: true });
  });
});

describe("the feed", () => {
  it("remembers when you last read it", async () => {
    const { people: [a, b], trade, look, id } = await group(2);
    execSql(`update public.members set feed_seen_at = now() - interval '1 hour' where exchange_id = '${id}'`);
    await trade(b, a, "back", 1);
    expect((await look(a)).feed_seen).toBeGreaterThan(59);
    await a.call("mark_feed_read", { p_exchange: id });
    expect((await look(a)).feed_seen).toBeLessThan(1);
    expect((await look(b)).feed_seen).toBeGreaterThan(59);
  });
});

describe("price history", () => {
  it("is written on every trade, with the price just before so the chart steps", async () => {
    const { people: [a, b], trade, look, member } = await group(2);
    execSql(`update public.price_points set at = at - interval '5 hours' where stock_id = ${member(b)}`);
    await trade(a, b, "back", 10);
    const prices = stockIn(await look(a), b).history.map(([, price]) => Math.round(price * 100) / 100);
    expect(prices).toEqual([10, 10, 11, 11]);
    expect(stockIn(await look(a), b).history.at(-1)![0]).toBe(0);
  });
});
