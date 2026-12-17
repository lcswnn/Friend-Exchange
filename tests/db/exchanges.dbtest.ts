import { describe, expect, it } from "vitest";
import { avatar, claim, group, person, stockIn, trader, visitor } from "./people";
import { randomUUID } from "node:crypto";
import { amm } from "./amm";
import { execSql } from "./sql";

const row = (sql: string) => JSON.parse(execSql(`select to_json(t) from (${sql}) t`));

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
      execSql(`insert into public.price_points (stock_id, at, price, reference, fundamentals, market, pool_shares, reason) select id, now() - interval '${age}', ${price}, 10, 10, 1, 1000, 'tick' from public.members where account_id = '${person}'`);

    // Listed today: measured from the $10 they started at.
    await trade(a, b, "back", 10);
    expect((await changes())[b.ticker]).toBeCloseTo(amm("back", 10).priceAfter / 10 - 1, 3);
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
  it("takes chips, gives shares, and moves the price up along the pool", async () => {
    const { people: [a, b], trade, look } = await group(2);
    const ten = amm("back", 10);
    expect(await trade(a, b, "back", 10, { p_caption: "  he   did it " })).toMatchObject({ status: "ok", chips: ten.total, shares: 10 });
    const e = await look(a);
    expect(e.chips).toBeCloseTo(1000 - ten.total, 2);
    expect(stockIn(e, b).price).toBeCloseTo(ten.priceAfter, 6);
    expect(e.holdings).toMatchObject([{ id: b.id, shares: 10, paid: ten.total }]);
    // Worth what it would sell for, after the fee, so buying isn't an instant win.
    const back = amm("out", 10, { pool: ten.poolAfter });
    expect(e.holdings[0].value).toBeCloseTo(back.total, 2);
    expect(stockIn(e, a).net_worth).toBeCloseTo(1000 - ten.total + back.total, 2);
    expect(stockIn(e, a).net_worth).toBeLessThan(1000);
    expect(e.feed[0]).toMatchObject({ kind: "trade", who: a.id, about: b.id, side: "back", shares: 10, price: expect.closeTo(ten.avgPrice, 3), caption: "he did it" });
    expect(stockIn(e, b)).toMatchObject({ backers: 1 });
  });

  it("says exactly how the order filled", async () => {
    const { people: [a, b], trade, look } = await group(2);
    const ten = amm("back", 10);
    const done = await trade(a, b, "back", 10);
    expect(done).toMatchObject({
      status: "ok", repeated: false, side: "back", traded: 10, shares: 10, chips: ten.total, fee: expect.closeTo(ten.fee, 2),
      avg_price: expect.closeTo(ten.avgPrice, 4), price_before: 10, price_after: expect.closeTo(ten.priceAfter, 4),
      impact: expect.closeTo(ten.impact, 6), realized: null, cash: expect.closeTo(1000 - ten.total, 2),
    });
    expect((await look(a)).my_trades).toMatchObject([{ about: b.id, side: "back", shares: 10, chips: ten.total, impact: expect.closeTo(ten.impact, 6) }]);
  });

  it("charges what the quote said, and the quote shows everything the order will do", async () => {
    const { people: [a, b], trade, quote } = await group(2);
    const seven = amm("back", 7);
    const q = await quote(a, b, "back", 7);
    expect(q).toMatchObject({
      status: "ok", chips: seven.total, fee: expect.closeTo(seven.fee, 2), avg_price: expect.closeTo(seven.avgPrice, 4), price_before: 10,
      price_after: expect.closeTo(seven.priceAfter, 4), impact: expect.closeTo(seven.impact, 6), held: 0, cash: 1000,
    });
    const done = await trade(a, b, "back", 7, { p_shown: q.chips });
    expect(done.chips).toBe(q.chips);
    expect(done.price_after).toBeCloseTo(q.price_after, 4);
  });

  it("moves the price less for a small order than a big one", async () => {
    const { people: [a, b], quote } = await group(2);
    const impacts = [];
    for (const n of [1, 10, 50]) impacts.push((await quote(a, b, "back", n)).impact);
    expect(impacts[0]).toBeCloseTo(0.002, 3);
    expect(impacts[1]).toBeCloseTo(0.0203, 3);
    expect(impacts[0]).toBeLessThan(impacts[1]);
    expect(impacts[1]).toBeLessThan(impacts[2]);
  });

  it("moves a deeper pool less", async () => {
    const { people: [a, b, c], quote, member } = await group(3);
    execSql(`update public.members set pool_depth = 4000, pool_shares = 4000 where id = ${member(c)}`);
    const [shallow, deep] = [await quote(a, b, "back", 10), await quote(a, c, "back", 10)];
    expect(deep.price_before).toBeCloseTo(10, 6);
    expect(deep.impact).toBeCloseTo(amm("back", 10, { depth: 4000 }).impact, 6);
    expect(deep.impact).toBeLessThan(shallow.impact / 3);
  });

  it("lets you spend down to nothing but never below", async () => {
    const { people: [a, b], trade, quote, look, member } = await group(2);
    execSql(`update public.members set chips = 200 where id = ${member(a)}`);
    const { max } = await quote(a, b, "back", 1);
    expect(await trade(a, b, "back", max + 1)).toEqual({ status: "no_chips" });
    expect(await trade(a, b, "back", max)).toMatchObject({ status: "ok" });
    expect((await look(a)).chips).toBeGreaterThanOrEqual(0);
    expect((await look(a)).chips).toBeLessThan(amm("back", 1, { pool: 1000 - max }).total);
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
    execSql(`insert into public.holdings (member_id, stock_id, shares, paid) values (${member(a)}, ${member(a)}, 5, 50.51)`);
    execSql(`update public.members set pool_shares = 995, chips = 949.49 where id = ${member(a)}`);
    expect(await trade(a, a, "out", 5)).toMatchObject({ status: "ok", shares: 0 });
    expect((await look(a)).chips).toBeCloseTo(949.49 + amm("out", 5, { pool: 995 }).total, 2);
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

  it("refuses if the price got a lot worse since it was shown, and fills if it didn't", async () => {
    const { people: [a, b, c], trade, quote } = await group(3);
    const q = await quote(a, b, "back", 5);
    await trade(c, b, "back", 20);
    expect(await trade(a, b, "back", 5, { p_shown: q.chips })).toMatchObject({ status: "price_moved", chips: amm("back", 5, { pool: 980 }).total });
    // A little worse is within the 2% allowed, and fills at the new price, not the shown one.
    await trade(c, b, "out", 18);
    const filled = await trade(a, b, "back", 5, { p_shown: q.chips });
    expect(filled).toMatchObject({ status: "ok", chips: amm("back", 5, { pool: 998 }).total });
    expect(filled.chips).toBeGreaterThan(q.chips);
  });

  it("fills two orders at once one after the other", async () => {
    const { people: [a, b, c], trade, look } = await group(3);
    const both = await Promise.all([trade(a, b, "back", 10), trade(c, b, "back", 10)]);
    expect(both.map((t) => t.chips).sort((x, y) => x - y)).toEqual([amm("back", 10).total, amm("back", 10, { pool: 990 }).total]);
    expect(stockIn(await look(a), b).price).toBeCloseTo(amm("back", 20).priceAfter, 6);
  });

  it("never spends the same chips twice", async () => {
    const { people: [a, b, c], trade, look, member } = await group(3);
    execSql(`update public.members set chips = 400 where id = ${member(a)}`);
    const both = await Promise.all([trade(a, b, "back", 30), trade(a, c, "back", 30)]);
    expect(both.map((t) => t.status).sort()).toEqual(["no_chips", "ok"]);
    expect((await look(a)).chips).toBeGreaterThanOrEqual(0);
  });

  it("trades once per key, however many times the order is sent", async () => {
    const { people: [a, b], trade, look, member } = await group(2);
    const key = randomUUID();
    const first = await trade(a, b, "back", 10, { p_key: key });
    const again = await trade(a, b, "back", 10, { p_key: key });
    expect(again).toEqual({ ...first, repeated: true });
    // Sent twice at the same moment.
    const other = randomUUID();
    const both = await Promise.all([trade(a, b, "back", 3, { p_key: other }), trade(a, b, "back", 3, { p_key: other })]);
    expect(both.map((t) => t.repeated).sort()).toEqual([false, true]);
    expect((await look(a)).holdings).toMatchObject([{ shares: 13 }]);
    expect(execSql(`select count(*) from public.trades where member_id = ${member(a)}`)).toBe("2");
  });

  it("undoes all of it if any part fails", async () => {
    const { people: [a, b], trade, look, member } = await group(2);
    const before = execSql(`select pool_shares || ' ' || (select count(*) from public.price_points where stock_id = m.id) from public.members m where id = ${member(b)}`);
    const id = execSql(`select ${member(a)}`);
    execSql(`create function private.fail_trade_${id.replace(/-/g, "")}() returns trigger language plpgsql as $$ begin raise exception 'on purpose'; end $$;
      create trigger fail_${id.replace(/-/g, "")} before insert on public.trades for each row when (new.member_id = '${id}') execute function private.fail_trade_${id.replace(/-/g, "")}();`);
    try {
      await expect(trade(a, b, "back", 10)).rejects.toMatchObject({ message: expect.stringContaining("on purpose") });
    } finally {
      execSql(`drop trigger fail_${id.replace(/-/g, "")} on public.trades; drop function private.fail_trade_${id.replace(/-/g, "")}();`);
    }
    const e = await look(a);
    expect(e).toMatchObject({ chips: 1000, holdings: [] });
    expect(execSql(`select pool_shares || ' ' || (select count(*) from public.price_points where stock_id = m.id) from public.members m where id = ${member(b)}`)).toBe(before);
  });
});

describe("the pool", () => {
  it("always has shares to sell, so nobody waits for someone to back out", async () => {
    const { people: [a, b, c, d, e], trade, look, member } = await group(5);
    // Buying this much would pause trading, so every pause ends right away.
    for (const p of [a, c, d, e]) {
      expect(await trade(p, b, "back", 40)).toMatchObject({ status: "ok", shares: 40 });
      execSql(`update public.members set halted_until = null where id = ${member(b)}`);
    }
    expect(stockIn(await look(a), b)).toMatchObject({ shares_out: 160, backers: 4 });
  });

  it("never runs dry", async () => {
    const { people: [a, b], trade, quote, member } = await group(2);
    execSql(`update public.members set chips = 100000000 where id = ${member(a)}`);
    // The pool keeps a tenth of its shares, so a price can't run off to infinity.
    expect(await quote(a, b, "back", 1)).toMatchObject({ max: 900 });
    expect(await quote(a, b, "back", 901)).toMatchObject({ chips: null });
    expect(await trade(a, b, "back", 901)).toEqual({ status: "too_big" });
  });

  it("follows x × y = k, and k follows the reference price", async () => {
    const { people: [a, b], trade, member } = await group(2);
    await trade(a, b, "back", 25);
    const pool = () => row(`select pool_shares, pool_cash, market_price, reference_price, pool_depth from public.members where id = ${member(b)}`);
    const p = pool();
    expect(p.pool_shares).toBe(975);
    expect(p.pool_shares * p.pool_cash).toBeCloseTo(p.pool_depth ** 2 * p.reference_price, 4);
    expect(p.pool_cash / p.pool_shares).toBeCloseTo(p.market_price, 9);
    expect(p.market_price).toBeGreaterThan(p.reference_price);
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
  it("pushes the price down, back to where it was for the same shares", async () => {
    const { people: [a, b], trade, look } = await group(2);
    await trade(a, b, "back", 10);
    const out = await trade(a, b, "out", 10);
    expect(out).toMatchObject({ price_after: 10, realized: expect.any(Number) });
    expect(out.impact).toBeLessThan(0);
    expect(stockIn(await look(a), b).price).toBeCloseTo(10, 9);
  });

  it("pays back what was spent, less the fees, never more", async () => {
    const { people: [a, b], trade, look } = await group(2);
    let fees = 0;
    for (const n of [3, 7, 11]) {
      fees += (await trade(a, b, "back", n)).fee;
      fees += (await trade(a, b, "out", n)).fee;
    }
    const e = await look(a);
    expect(e.chips).toBeLessThanOrEqual(1000);
    expect(e.chips).toBeCloseTo(1000 - fees, 1);
    expect(e.holdings).toEqual([]);
  });

  it("keeps the average price paid on what's left, and counts the profit or loss on what's sold", async () => {
    const { people: [a, b, c], trade, look, member } = await group(3);
    const bought = await trade(a, b, "back", 10);
    await trade(c, b, "back", 30);
    execSql(`update public.members set halted_until = null where id = ${member(b)}`);
    const sold = await trade(a, b, "out", 4);
    const left = Math.round((bought.chips * 6) / 10 * 100) / 100;
    expect((await look(a)).holdings).toMatchObject([{ shares: 6, paid: left }]);
    expect(sold.realized).toBeCloseTo(sold.chips - (bought.chips - left), 2);
    expect(sold.realized).toBeGreaterThan(0);
    expect((await look(a)).realized).toBeCloseTo(sold.realized, 2);
  });

  it("refuses more than you have", async () => {
    const { people: [a, b], trade, quote } = await group(2);
    await trade(a, b, "back", 3);
    expect(await trade(a, b, "out", 4)).toEqual({ status: "no_shares" });
    expect(await quote(a, b, "out", 3)).toMatchObject({ max: 3, held: 3 });
  });
});

describe("pausing after a big swing", () => {
  it("stops trading for an hour past 40%, then lets it start again", async () => {
    const { people: [a, b, c], trade, quote, look, member } = await group(3);
    execSql(`update public.members set chips = 5000 where id = ${member(a)}`);
    // 150 shares take the pool from 1,000 to 850: (1000/850)² is up 38%.
    expect(await trade(a, b, "back", 150)).toMatchObject({ status: "ok" });
    expect(stockIn(await look(a), b).halted_minutes).toBeNull();
    expect(await trade(c, b, "back", 10)).toMatchObject({ status: "ok" });
    const paused = stockIn(await look(a), b).halted_minutes!;
    expect(paused).toBeGreaterThan(59);
    expect(paused).toBeLessThanOrEqual(60);
    expect(await trade(a, b, "out", 1)).toEqual({ status: "halted" });
    expect(await quote(a, b, "out", 1)).toMatchObject({ status: "halted" });

    // An hour later it trades normally, measured from where it paused.
    execSql(`update public.members set halted_until = halted_until - interval '61 minutes' where id = ${member(b)}`);
    execSql(`update public.price_points set at = at - interval '61 minutes' where stock_id = ${member(b)}`);
    expect(await trade(a, b, "out", 20)).toMatchObject({ status: "ok" });
    expect(stockIn(await look(a), b).halted_minutes).toBeNull();
  });
});

describe("delisting", () => {
  it("cashes everyone out through the pool and stops trading", async () => {
    const { people: [a, b, c], trade, look, id } = await group(3);
    const [first, second] = [await trade(a, b, "back", 10), await trade(c, b, "back", 10)];
    expect(await b.call("set_listed", { p_exchange: id, p_listed: false })).toBe("ok");
    const e = await look(a);
    // All 20 shares sell together, with no fee, and each holds half.
    const half = Math.floor((amm("out", 20, { pool: 980, fee: 0 }).amount / 2) * 100) / 100;
    expect(e.chips).toBeCloseTo(1000 - first.chips + half, 2);
    expect((await look(c)).chips).toBeCloseTo(1000 - second.chips + half, 2);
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
    expect(prices).toEqual([10, 10, 10.2, 10.2]);
    expect(stockIn(await look(a), b).history.at(-1)![0]).toBe(0);
  });
});
