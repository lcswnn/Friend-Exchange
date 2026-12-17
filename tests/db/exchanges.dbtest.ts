import { describe, expect, it } from "vitest";
import { avatar, claim, group, person, stockIn, trader, visitor } from "./people";
import { execSql } from "./sql";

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
    expect(Object.keys(data.members[0]).sort()).toEqual(["avatar", "change", "price", "ticker"]);
    expect(data.members.map((m: { ticker: string }) => m.ticker)).toEqual([a.ticker, b.ticker]);
    expect(JSON.stringify(data)).not.toContain("secret");
    expect((await visitor().rpc("exchange_teaser", { p_code: "nope" })).data).toBeNull();
    expect((await a.client.rpc("exchange_teaser", { p_code: code })).data.joined).toBe(true);
  });

  it("shows link visitors how far each price has moved in a day, the same as members see", async () => {
    const { people: [a, b, c], code, trade } = await group(3);
    const changes = async () => Object.fromEntries((await visitor().rpc("exchange_teaser", { p_code: code })).data.members.map((m: { ticker: string; change: number }) => [m.ticker, m.change]));
    const point = (person: string, age: string, price: number) =>
      execSql(`insert into public.price_points (stock_id, at, price, fundamentals, hype, market, reason) select id, now() - interval '${age}', ${price}, 10, 1, 1, 'tick' from public.members where account_id = '${person}'`);

    // Listed today: measured from the $10 they started at.
    await trade(a, b, "back", 10);
    expect((await changes())[b.ticker]).toBeCloseTo(0.1, 3);
    expect((await changes())[a.ticker]).toBeCloseTo(0, 3);

    // Listed for longer: measured from the last price before this time yesterday.
    point(c.id, "3 days", 5);
    point(c.id, "25 hours", 20);
    point(c.id, "2 hours", 40);
    expect((await changes())[c.ticker]).toBeCloseTo(-0.5, 3);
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
    expect(q).toMatchObject({ status: "ok", max: 33, full: true });
    expect(q.price_after).toBeCloseTo(10.7, 4);
    expect((await trade(a, b, "back", 7, { p_shown: q.chips })).chips).toBeCloseTo(q.chips, 2);
  });

  it("lets you spend down to nothing but never below", async () => {
    const { people: [a, b], trade, quote, look, member } = await group(2);
    execSql(`update public.members set chips = 200 where id = ${member(a)}`);
    const { max, full } = await quote(a, b, "back", 1);
    expect(full).toBe(false);
    expect(await trade(a, b, "back", max + 1)).toEqual({ status: "no_chips" });
    expect(await trade(a, b, "back", max)).toMatchObject({ status: "ok" });
    expect((await look(a)).chips).toBeGreaterThanOrEqual(0);
    expect(await quote(a, b, "back", 1)).toMatchObject({ max: 0 });
  });

  it("won't let you back yourself", async () => {
    const { people: [a], trade, look } = await group(1);
    expect(await trade(a, a, "back", 5)).toEqual({ status: "own_stock" });
    const e = await look(a);
    expect(e.chips).toBe(1000);
    expect(stockIn(e, a).price).toBe(10);
    expect(e.feed).toHaveLength(1);
  });

  it("lets you out of your own shares from when backing yourself was allowed", async () => {
    const { people: [a], trade, look, member } = await group(1);
    execSql(`insert into public.holdings (member_id, stock_id, shares, paid) values (${member(a)}, ${member(a)}, 5, 51.25)`);
    execSql(`update public.members set hype = 1.05, hype_updated_at = now(), chips = 948.75 where id = ${member(a)}`);
    expect(await trade(a, a, "out", 5)).toMatchObject({ status: "ok", shares: 0 });
    expect((await look(a)).chips).toBeCloseTo(1000, 1);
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
    const { people: [a, b, c], trade, look, member } = await group(3);
    execSql(`update public.members set chips = 400 where id = ${member(a)}`);
    const both = await Promise.all([trade(a, b, "back", 30), trade(a, c, "back", 30)]);
    expect(both.map((t) => t.status).sort()).toEqual(["no_chips", "ok"]);
    expect((await look(a)).chips).toBeGreaterThanOrEqual(0);
  });
});

describe("how many shares there are", () => {
  it("stops one person at 33, and everyone together at 100", async () => {
    const { people: [a, b, c, d, e], trade, quote, look, member } = await group(5);
    // Buying this much would pause trading, so every pause ends right away.
    const back = async (p: typeof a, shares: number) => {
      const done = await trade(p, b, "back", shares);
      execSql(`update public.members set halted_until = null, chips = 1000 where id in (${member(b)}, ${member(p)})`);
      return done;
    };
    expect(await back(a, 34)).toEqual({ status: "no_room" });
    expect(await back(a, 20)).toMatchObject({ status: "ok" });
    expect(await back(a, 14)).toEqual({ status: "no_room" });
    expect(await back(a, 13)).toMatchObject({ status: "ok", shares: 33 });
    expect(await quote(a, b, "back", 1)).toMatchObject({ max: 0, full: true });
    for (const p of [c, d]) expect(await back(p, 33)).toMatchObject({ status: "ok" });
    expect(await back(e, 2)).toEqual({ status: "no_room" });
    expect(await back(e, 1)).toMatchObject({ status: "ok" });
    expect(stockIn(await look(a), b)).toMatchObject({ shares_out: 100 });
    // Backing out makes room again.
    expect(await trade(a, b, "out", 5)).toMatchObject({ status: "ok" });
    execSql(`update public.members set halted_until = null where id = ${member(b)}`);
    expect(await back(e, 5)).toMatchObject({ status: "ok" });
  });

  it("holds when two people want the last ones at the same moment", async () => {
    const { people: [a, b, c, d], trade, member } = await group(4);
    for (const p of [a, c]) execSql(`insert into public.holdings (member_id, stock_id, shares, paid) values (${member(p)}, ${member(b)}, ${p === a ? 33 : 32}, 1)`);
    execSql(`insert into public.holdings (member_id, stock_id, shares, paid) values (${member(b)}, ${member(b)}, 34, 1)`);
    const both = await Promise.all([trade(c, b, "back", 1), trade(d, b, "back", 1)]);
    expect(both.map((t) => t.status).sort()).toEqual(["no_room", "ok"]);
  });

  it("says in the feed how many someone was left with", async () => {
    const { people: [a, b], trade, look } = await group(2);
    await trade(a, b, "back", 10);
    await trade(a, b, "out", 4);
    await trade(a, b, "out", 6);
    expect((await look(b)).feed.slice(0, 3)).toMatchObject([{ side: "out", shares: 6, held: 0 }, { side: "out", shares: 4, held: 6 }, { side: "back", shares: 10, held: 10 }]);
  });
});

describe("trading hours", () => {
  const opens = (id: string, at: string) => execSql(`select coalesce(round(private.opens_in('${id}', '${at}'))::text, 'open')`);
  it("run 8am to 8pm in the exchange's own time zone", async () => {
    const { id } = await group(1);
    execSql(`update public.exchanges set open_hour = default, close_hour = default, time_zone = 'America/Chicago' where id = '${id}'`);
    // Chicago is 6 hours behind in winter.
    expect(opens(id, "2027-01-12 13:59Z")).toBe("1");
    expect(opens(id, "2027-01-12 14:00Z")).toBe("open");
    expect(opens(id, "2027-01-13 01:59Z")).toBe("open");
    expect(opens(id, "2027-01-13 02:00Z")).toBe("720");
    expect(opens(id, "2027-01-13 06:30Z")).toBe("450");
  });

  it("refuses trades while closed, but still shows the price", async () => {
    const { people: [a, b], id, trade, quote, look } = await group(2);
    await trade(a, b, "back", 5);
    // An hour that isn't this one, wherever the clock is.
    execSql(`update public.exchanges set open_hour = h, close_hour = h + 1 from (select case when extract(hour from now() at time zone 'America/Chicago') < 12 then 22 else 2 end as h) x where id = '${id}'`);
    expect(await trade(a, b, "back", 1)).toEqual({ status: "closed" });
    expect(await trade(a, b, "out", 1)).toEqual({ status: "closed" });
    expect(await quote(a, b, "back", 1)).toMatchObject({ status: "closed", chips: expect.any(Number) });
    expect((await look(a)).opens_in).toBeGreaterThan(0);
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
    for (const [p, shares] of [[a, 30], [c, 10]] as const) expect(await trade(p, b, "back", shares)).toMatchObject({ status: "ok" });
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
    const { people: [a, b], trade, quote, look, id } = await group(2);
    const { max } = await quote(a, b, "back", 1);
    await trade(a, b, "back", max);
    await b.call("set_listed", { p_exchange: id, p_listed: false });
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
