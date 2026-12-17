import { describe, expect, it } from "vitest";
import { admin, group, visitor, type Person } from "./people";
import { execSql } from "./sql";

/** What an open page asks before reloading everything. The time is fixed so only real changes count. */
const version = (p: Person, at = "2030-01-01 12:01") => execSql(`select private.market_version('${p.id}', '${at}+00')`);

async function changes(p: Person, act: () => Promise<unknown> | unknown) {
  const before = version(p);
  await act();
  return version(p) !== before;
}

describe("knowing when an open page is out of date", () => {
  it("stays the same while nothing happens", async () => {
    const g = await group(2);
    const [a] = g.people;
    expect(await changes(a, () => g.look(a))).toBe(false);
    expect(await changes(a, () => a.call("mark_feed_read", { p_exchange: g.id }))).toBe(false);
  });

  it("changes for everyone in the exchange when something happens", async () => {
    const g = await group(4);
    const [a, b, c, d] = g.people;
    expect(await changes(d, () => g.trade(a, b, "back", 1))).toBe(true);
    let id = 0;
    expect(await changes(d, async () => {
      id = (await a.call("begin_news", { p_exchange: g.id, p_person: b.id, p_body: "ran a race" })).id;
      await admin.rpc("finish_news", { p_news: id, p_verdict: "ok", p_category: "fitness", p_tier: "major", p_direction: "up", p_headline: "JAKE RUNS" });
    })).toBe(true);
    expect(await changes(d, () => c.call("vote_news", { p_news: id, p_vote: "confirm" }))).toBe(true);
    expect(await changes(d, () => admin.rpc("save_statement", { p_account: b.id, p_news: id, p_text: "Thanks" }))).toBe(true);
    expect(await changes(d, () => a.call("set_frozen", { p_exchange: g.id, p_frozen: true }))).toBe(true);
    expect(await changes(d, () => execSql(`update public.accounts set display_name = 'New name' where id = '${c.id}'`))).toBe(true);
    expect(await changes(d, () => a.call("set_blocked", { p_exchange: g.id, p_person: d.id, p_blocked: true }))).toBe(true);
  });

  it("ignores other people's exchanges", async () => {
    const mine = await group(2);
    const theirs = await group(2);
    expect(await changes(mine.people[0], () => theirs.trade(theirs.people[0], theirs.people[1], "back", 1))).toBe(false);
  });

  it("changes by itself every 5 minutes, so ages and cooling hype catch up", async () => {
    const { people } = await group(1);
    expect(version(people[0], "2030-01-01 12:01")).toBe(version(people[0], "2030-01-01 12:04"));
    expect(version(people[0], "2030-01-01 12:01")).not.toBe(version(people[0], "2030-01-01 12:06"));
  });

  it("answers the person asking, and nobody else", async () => {
    const { people } = await group(1);
    expect(await people[0].call("market_version")).toMatch(/^[0-9a-f]{32}$/);
    expect((await visitor().rpc("market_version")).error).not.toBeNull();
  });
});

describe("moving prices without locking everyone", () => {
  it("gives each exchange a turn every 2 minutes, and moves each stock once a turn", async () => {
    const g = await group(2);
    execSql(`update public.members set market_step_at = now() + interval '1 day' where exchange_id = '${g.id}'`);
    const turns = Array.from({ length: 10 }, (_, i) => `select private.run_due_markets(now() + interval '1 day ${i + 1} minutes');`).join("");
    const steps = `select count(*) from public.price_points p join public.members m on m.id = p.stock_id where m.exchange_id = '${g.id}' and p.reason in ('tick', 'event');`;
    // Undone at the end, so other tests' prices stay put.
    const out = execSql(`begin; ${turns} ${steps} rollback;`);
    // 10 minutes is 5 steps for each of 2 stocks.
    expect(out.split("\n").filter((l) => /^\d+$/.test(l))).toEqual(["10"]);
  });

  it("is what the scheduler runs, every minute", () => {
    expect(execSql("select schedule || ' ' || command from cron.job where jobname = 'market'")).toBe("* * * * * select private.run_due_markets()");
  });
});
