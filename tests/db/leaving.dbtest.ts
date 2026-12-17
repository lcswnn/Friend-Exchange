import { describe, expect, it } from "vitest";
import { admin, claim, group, person, stockIn, trader, visitor } from "./people";
import { amm } from "./amm";
import { execSql } from "./sql";

const leave = (p: { ticker: string; call: (fn: string, args?: Record<string, unknown>) => Promise<unknown> }, ticker = p.ticker) => p.call("delete_account", { p_ticker: ticker });

describe("deleting your account", () => {
  it("pays back everyone backing you, and tells them", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    // The fees on the way in are gone. Being cashed out has no fee.
    const fees = (await g.trade(b, a, "back", 10)).fee + (await g.trade(c, a, "back", 5)).fee;
    const worth = async (p: typeof a) => (await g.look(p)).holdings[0].value as number;
    expect(await worth(b)).toBeGreaterThan(90);
    const before = { b: (await g.look(b)).chips, c: (await g.look(c)).chips };
    expect(await leave(a)).toBe("ok");
    for (const [p, had] of [[b, before.b], [c, before.c]] as const) {
      const e = await g.look(p);
      expect(e.holdings).toEqual([]);
      expect(e.members.map((m: { id: string }) => m.id)).not.toContain(a.id);
      const back = e.chips - had;
      expect(back).toBeGreaterThan(40);
      expect(e.notices).toMatchObject([{ kind: "left", read: false }]);
      expect(e.notices[0].chips).toBeCloseTo(back, 2);
      expect(JSON.stringify(e)).not.toContain(a.ticker);
    }
    // Nobody ends up with more than was ever put in.
    const total = (await g.look(b)).chips + (await g.look(c)).chips;
    expect(total).toBeLessThanOrEqual(2000);
    expect(total).toBeGreaterThan(2000 - fees - 0.05);
  });

  it("sells your shares in other people", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    await g.trade(a, b, "back", 10);
    expect(stockIn(await g.look(b), b).price).toBeCloseTo(amm("back", 10).priceAfter, 6);
    await leave(a);
    expect(stockIn(await g.look(b), b).price).toBeCloseTo(10, 2);
    expect((await g.look(b)).notices).toEqual([]);
  });

  it("removes what you wrote and did, but keeps what your news did to the price", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    await g.trade(a, b, "back", 1, { p_caption: "my secret words" });
    const news = await a.call("begin_news", { p_exchange: g.id, p_person: b.id, p_body: "ran the half marathon" });
    await admin.rpc("finish_news", { p_news: news.id, p_verdict: "ok", p_category: "fitness", p_tier: "major", p_direction: "up", p_headline: "B SHIPS HALF MARATHON" });
    expect(await c.call("vote_news", { p_news: news.id, p_vote: "confirm" })).toBe("confirmed");
    expect((await g.look(b)).notices).toHaveLength(1);
    await leave(a);
    const e = await g.look(b);
    expect(e.feed.map((f: { kind: string }) => f.kind)).toEqual(["listed", "listed"]);
    expect(e.notices).toEqual([]);
    expect(JSON.stringify(e)).not.toMatch(/secret|MARATHON/);
    expect(stockIn(e, b).price).toBeCloseTo(10.25, 1);
  });

  it("removes the login too, so the same email can start over", async () => {
    const a = await trader();
    const { data: { user } } = await a.client.auth.getUser();
    expect(await leave(a)).toBe("ok");
    for (const left of [`auth.users where id`, `public.accounts where id`, `public.members where account_id`, `private.ai_days where account_id`])
      expect(execSql(`select count(*) from ${left} = '${a.id}'`)).toBe("0");
    expect((await a.client.rpc("my_market")).data.exchanges).toEqual([]);
    expect((await a.client.rpc("claim_account", { p_name: "Back", p_ticker: "BACKK", p_avatar: {} })).data).toBe("not_verified");
    const again = await admin.auth.admin.createUser({ email: user!.email!, password: "long-enough", email_confirm: true });
    expect(again.error).toBeNull();
  });

  it("holds your ticker for 30 days", async () => {
    const a = await trader();
    await leave(a);
    const next = await person();
    expect(await claim(next.client, { ticker: a.ticker })).toBe("taken");
    execSql(`update private.ticker_reservations set held_until = now() - interval '1 second' where ticker = '${a.ticker}'`);
    expect(await claim(next.client, { ticker: a.ticker })).toBe("ok");
  });

  it("leaves every exchange, and removes the ones nobody else is in", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const alone = await a.call("create_exchange", { p_name: "Just me", p_time_zone: "UTC" });
    await leave(a);
    expect(execSql(`select count(*) from public.exchanges where id = '${alone.id}'`)).toBe("0");
    expect((await g.look(b)).members).toHaveLength(1);
  });

  it("works while your stock is frozen, paused, or off the exchange", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    const { fee } = await g.trade(b, a, "back", 5);
    await a.call("set_frozen", { p_exchange: g.id, p_frozen: true });
    execSql(`update public.members set halted_until = now() + interval '1 hour' where id = ${g.member(a)}`);
    expect(await leave(a)).toBe("ok");
    expect((await g.look(b)).chips).toBeCloseTo(1000 - fee, 1);
    await b.call("set_listed", { p_exchange: g.id, p_listed: false });
    expect(await leave(b)).toBe("ok");
    expect((await g.look(c)).members).toHaveLength(1);
  });

  it("needs your own ticker typed right, and only ever deletes you", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    expect(await leave(a, b.ticker)).toBe("wrong_ticker");
    expect(await leave(a, "")).toBe("wrong_ticker");
    expect((await g.look(a)).members).toHaveLength(2);
    expect((await visitor().rpc("delete_account", { p_ticker: a.ticker })).error?.code).toBe("42501");
    expect(await leave(a, ` $${a.ticker.toLowerCase()} `)).toBe("ok");
    expect((await g.look(b)).members).toHaveLength(1);
  });

  it("keeps reports about other people open", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    for (const words of ["first rude thing", "second rude thing"]) await g.trade(b, a, "back", 1, { p_caption: words });
    const ids = execSql(`select string_agg(id::text, ',') from public.trades where member_id = ${g.member(b)}`).split(",");
    for (const id of ids)
      execSql(`insert into public.reports (exchange_id, reporter_id, about_id, trade_id, what, reason) select exchange_id, '${c.id}', '${b.id}', id, caption, 'bullying' from public.trades where id = ${id}`);
    execSql(`insert into public.reports (exchange_id, reporter_id, about_id, what, reason) values ('${g.id}', '${a.id}', '${b.id}', 'their name', 'other')`);
    expect(await leave(a)).toBe("ok");
    expect(execSql(`select count(*) from private.open_reports where about = '$${b.ticker}'`)).toBe("3");
  });

  it("isn't a way out of a ban, but the app's owner can still do it", async () => {
    const a = await trader();
    execSql(`select private.ban('${a.ticker}')`);
    expect(await leave(a)).toBe("no_account");
    execSql(`select private.erase_account('${a.id}')`);
    expect(() => execSql(`select private.erase_account('${a.id}')`)).toThrow();
    expect(() => execSql("select private.erase_account(null)")).toThrow();
    expect(execSql(`select count(*) from auth.users where id = '${a.id}'`)).toBe("0");
  });

  it("holds up when someone trades you at the same moment", async () => {
    const g = await group(4);
    const [a, b, c, d] = g.people;
    await g.trade(b, a, "back", 5);
    await g.trade(a, c, "back", 5);
    const [gone, ...trades] = await Promise.allSettled([leave(a), g.trade(b, a, "back", 1), g.trade(c, a, "back", 1), g.trade(d, c, "back", 1), leave(d)]);
    expect(gone).toMatchObject({ status: "fulfilled", value: "ok" });
    // A trade that loses the race may be refused, but nothing can hang, and the chips have to add up.
    for (const t of trades) if (t.status === "rejected") expect(t.reason.code).toBe("23502");
    const e = await g.look(b);
    expect(e.members).toHaveLength(2);
    expect(e.holdings).toEqual([]);
    expect(e.chips).toBeLessThanOrEqual(1000.01);
  });
});
