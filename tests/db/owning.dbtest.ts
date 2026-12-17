import { describe, expect, it } from "vitest";
import { group, visitor, type Person } from "./people";
import { execSql } from "./sql";

type Group = Awaited<ReturnType<typeof group>>;

const rename = (g: Group, p: Person, name: string) => p.call("rename_exchange", { p_exchange: g.id, p_name: name });
const remove = (g: Group, p: Person, ticker = p.ticker) => p.call("delete_exchange", { p_exchange: g.id, p_ticker: ticker });
const stillThere = (g: Group) => execSql(`select count(*) from public.exchanges where id = '${g.id}'`) === "1";

describe("exchanges you made", () => {
  it("are marked as yours, and nobody else's", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    expect((await g.look(a)).owned).toBe(true);
    expect((await g.look(b)).owned).toBe(false);
  });

  it("can be renamed, by you only", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    expect(await rename(g, a, "  The   boys 🔥 ")).toBe("ok");
    expect((await g.look(b)).name).toBe("The boys 🔥");
    expect(await rename(g, b, "Mine now")).toBe("not_owner");
    expect((await g.look(a)).name).toBe("The boys 🔥");
  });

  it("can't be given a name you couldn't have started with", async () => {
    const g = await group(1);
    const [a] = g.people;
    const slur = execSql("select word from private.blocked_words where mode = 'anywhere' limit 1");
    for (const name of ["", "   ", "x".repeat(41), "‍️"]) expect(await rename(g, a, name)).toBe("invalid_name");
    expect((await a.client.rpc("rename_exchange", { p_exchange: g.id, p_name: null })).data).toBe("invalid_name");
    expect(await rename(g, a, `The ${slur}s`)).toBe("blocked_name");
    expect((await g.look(a)).name).toBe("Group chat");
  });
});

describe("deleting an exchange", () => {
  it("takes everything in it, and leaves people and their other exchanges alone", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    const other = await b.call("create_exchange", { p_name: "Another chat", p_time_zone: "UTC" });
    await a.call("join_exchange", { p_code: other.code });
    await g.trade(b, a, "back", 5, { p_caption: "go a" });
    // Straight into the table, because another test briefly uses up the whole site's AI limit.
    const member = (p: Person) => `(select id from public.members where exchange_id = '${g.id}' and account_id = '${p.id}')`;
    const id = Number(execSql(`insert into public.news (exchange_id, poster_id, stock_id, body, status, category, tier, direction, headline, expires_at) values ('${g.id}', ${member(b)}, ${member(c)}, 'ran a race', 'open', 'x', 'minor', 'up', 'C RAN A RACE', now() + interval '1 day') returning id`).split("\n")[0]);
    expect(await a.call("vote_news", { p_news: id, p_vote: "confirm" })).toBe("confirmed");
    execSql(`update public.exchanges set season_started_at = now() - interval '9 days' where id = '${g.id}'; select private.end_season('${g.id}', now())`);

    expect(await remove(g, a)).toBe("ok");
    for (const table of ["exchanges where id", "members where exchange_id", "trades where exchange_id", "news where exchange_id", "seasons where exchange_id", "notifications where exchange_id"])
      expect(execSql(`select count(*) from public.${table} = '${g.id}'`)).toBe("0");
    for (const p of [a, b]) expect((await p.call("my_market")).exchanges.map((e: { id: string }) => e.id)).toEqual([other.id]);
    expect((await c.call("my_market")).exchanges).toEqual([]);
    expect((await visitor().rpc("exchange_teaser", { p_code: g.code })).data).toBeNull();
  });

  it("needs your ticker, and to be yours", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    expect(await remove(g, b)).toBe("not_owner");
    expect(await remove(g, a, "")).toBe("wrong_ticker");
    expect(await remove(g, a, b.ticker)).toBe("wrong_ticker");
    expect((await a.client.rpc("delete_exchange", { p_exchange: g.id, p_ticker: null })).data).toBe("wrong_ticker");
    expect(stillThere(g)).toBe(true);
    expect(await remove(g, a, `$${a.ticker.toLowerCase()}`)).toBe("ok");
    expect(await remove(g, a)).toBe("not_owner");
  });

  it("isn't for visitors, or anyone banned", async () => {
    const g = await group(2);
    const [a] = g.people;
    expect((await visitor().rpc("delete_exchange", { p_exchange: g.id, p_ticker: a.ticker })).error?.code).toBe("42501");
    expect((await visitor().rpc("rename_exchange", { p_exchange: g.id, p_name: "Hi" })).error?.code).toBe("42501");
    execSql(`select private.ban('${a.ticker}')`);
    expect(await remove(g, a)).toBe("not_owner");
    expect(await rename(g, a, "Hi")).toBe("not_owner");
    expect(stillThere(g)).toBe(true);
  });

  it("keeps reports about what happened in it", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    for (const words of ["first rude thing", "second rude thing"]) await g.trade(a, b, "back", 1, { p_caption: words });
    for (const trade of execSql(`select string_agg(id::text, ',') from public.trades where exchange_id = '${g.id}'`).split(","))
      execSql(`insert into public.reports (exchange_id, reporter_id, about_id, trade_id, what, reason) select exchange_id, '${c.id}', '${a.id}', id, caption, 'bullying' from public.trades where id = ${trade}`);
    expect(await remove(g, a)).toBe("ok");
    expect(execSql(`select count(*) from private.open_reports where about = '$${a.ticker}'`)).toBe("2");
  });

  it("holds up when people trade and join as it goes", async () => {
    for (let round = 0; round < 6; round++) {
      const g = await group(3);
      const [a, b, c] = g.people;
      const done = await Promise.allSettled([g.trade(b, a, "back", 2), remove(g, a), g.trade(c, b, "back", 2), b.call("join_exchange", { p_code: g.code })]);
      expect(done[1]).toMatchObject({ status: "fulfilled", value: "ok" });
      expect(stillThere(g)).toBe(false);
    }
  });
});
