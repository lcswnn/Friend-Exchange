import { describe, expect, it } from "vitest";
import { admin, group, stockIn, trader, visitor, type Person } from "./people";
import { execSql } from "./sql";

type Group = Awaited<ReturnType<typeof group>>;
type News = {
  id: number; key: string; by: string; about: string; headline: string; direction: "up" | "down"; move: number; state: string; open: boolean;
  confirms: number; caps: number; needed: number; my_vote: string | null; can_vote: boolean; statement: string | null; poster_shares: number;
};
type Verdict = { verdict?: string; tier?: string; direction?: string; headline?: string };

const server = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw error;
  return data;
};
const begin = (g: Group, by: Person, about: Person, body = "ran the half marathon") => by.call("begin_news", { p_exchange: g.id, p_person: about.id, p_body: body });
const finish = (id: number, { verdict = "ok", tier = "major", direction = "up", headline = "JAKE SHIPS HALF MARATHON" }: Verdict = {}) =>
  server("finish_news", { p_news: id, p_verdict: verdict, p_category: "fitness", p_tier: tier, p_direction: direction, p_headline: headline });
/** Posts news that the AI has already sized up. Whatever this person posted before counts as yesterday's, so the daily limit doesn't get in the way. */
async function post(g: Group, by: Person, about: Person, verdict: Verdict = {}) {
  execSql(`update public.news set created_at = created_at - interval '1 day' where poster_id = ${g.member(by)}`);
  const begun = await begin(g, by, about);
  expect(begun).toMatchObject({ status: "ok" });
  expect(await finish(begun.id, verdict)).toBe("ok");
  return begun.id as number;
}
const vote = (p: Person, id: number, v = "confirm") => p.call("vote_news", { p_news: id, p_vote: v });
const price = async (g: Group, p: Person) => stockIn(await g.look(g.people[0]), p).price;
const newsFor = async (g: Group, p: Person): Promise<News[]> => (await g.look(p)).feed.filter((f: { kind: string }) => f.kind === "news");
const later = (id: number, hours: number) => execSql(`update public.news set created_at = created_at - interval '${hours} hours', expires_at = expires_at - interval '${hours} hours' where id = ${id}`);

describe("posting news", () => {
  it("moves good news a quarter of the way at first", async () => {
    const g = await group(5);
    const [a, b] = g.people;
    const id = await post(g, a, b);
    expect(await price(g, b)).toBeCloseTo(10.0625, 6);
    expect(await newsFor(g, g.people[2])).toMatchObject([
      { id, by: a.id, about: b.id, headline: "JAKE SHIPS HALF MARATHON", direction: "up", move: expect.closeTo(0.00625, 6), state: "rumor", open: true, confirms: 0, caps: 0, needed: 2, my_vote: null, can_vote: true, statement: null },
    ]);
    expect(execSql(`select string_agg(reason, ',' order by id) from public.price_points where stock_id = ${g.member(b)}`)).toMatch(/news$/);
  });

  it("doesn't move bad news at all until it's confirmed", async () => {
    const g = await group(5);
    const [a, b] = g.people;
    await post(g, a, b, { direction: "down" });
    expect(await price(g, b)).toBe(10);
    expect((await newsFor(g, a))[0]).toMatchObject({ state: "waiting", move: 0 });
  });

  it("tells the person it's about", async () => {
    const g = await group(3);
    const [a, b] = g.people;
    await post(g, a, b);
    expect((await g.look(b)).notices).toMatchObject([{ kind: "news", text: "JAKE SHIPS HALF MARATHON", read: false }]);
    expect((await g.look(a)).notices).toEqual([]);
  });

  it("drops what the AI turns down, and forgets the words", async () => {
    const g = await group(3);
    const [a, b] = g.people;
    for (const verdict of ["sensitive", "not_news"]) {
      const { id } = await begin(g, a, b);
      expect(await finish(id, { verdict })).toBe(verdict);
      expect(execSql(`select status || coalesce(body, '-') from public.news where id = ${id}`)).toBe("rejected-");
      expect(await vote(g.people[2], id)).toBe("not_found");
    }
    expect(await newsFor(g, a)).toEqual([]);
    expect(await price(g, b)).toBe(10);
  });

  it("keeps no text and uses up no posts when the AI can't be reached", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    for (let i = 0; i < 3; i++) {
      const { id } = await begin(g, a, b);
      expect(await finish(id, { verdict: "failed" })).toBe("failed");
      expect(execSql(`select status || coalesce(body, ' empty') from public.news where id = ${id}`)).toBe("rejected empty");
    }
    expect(await begin(g, a, b)).toMatchObject({ status: "ok" });
    expect(await newsFor(g, a)).toEqual([]);
  });

  it("can't be finished twice", async () => {
    const g = await group(3);
    const id = await post(g, g.people[0], g.people[1]);
    expect(await finish(id, { tier: "legendary" })).toBe("not_found");
    expect(await price(g, g.people[1])).toBeCloseTo(10.0625, 6);
  });

  it("refuses a size the game doesn't have, and slurs in a headline", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    await expect(finish((await begin(g, a, b)).id, { tier: "galactic" })).rejects.toThrow();
    const slur = execSql("select word from private.blocked_words where mode = 'anywhere' limit 1");
    expect(await finish((await begin(g, b, a)).id, { headline: `JAKE ${slur}` })).toBe("sensitive");
    expect(await price(g, b)).toBe(10);
  });

  it("is only for people and stocks in the exchange", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    const stranger = await trader();
    expect(await begin(g, stranger, a)).toEqual({ status: "not_member" });
    expect(await begin(g, a, stranger)).toEqual({ status: "not_listed" });
    expect(await begin(g, a, b, "  ")).toEqual({ status: "invalid_body" });
    expect(await begin(g, a, b, "x".repeat(281))).toEqual({ status: "invalid_body" });
    expect(await begin(g, a, b, execSql("select word from private.blocked_words where mode = 'anywhere' limit 1"))).toEqual({ status: "blocked_body" });
    await b.call("set_frozen", { p_exchange: g.id, p_frozen: true });
    expect(await begin(g, a, b)).toEqual({ status: "frozen" });
    await c.call("set_blocked", { p_exchange: g.id, p_person: a.id, p_blocked: true });
    expect(await begin(g, a, c)).toEqual({ status: "blocked" });
    await c.call("set_listed", { p_exchange: g.id, p_listed: false });
    expect(await begin(g, b, c)).toEqual({ status: "not_listed" });
  });

  it("is only ever about a friend", async () => {
    const g = await group(2);
    const [a] = g.people;
    expect(await begin(g, a, a)).toEqual({ status: "own_news" });
  });

  it("is once a day for each person, whoever it's about", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    await post(g, a, b);
    expect(await begin(g, a, b)).toEqual({ status: "gossip_limit" });
    expect(await begin(g, a, c)).toEqual({ status: "gossip_limit" });
    expect(await begin(g, b, a)).toMatchObject({ status: "ok" });
    execSql(`update public.news set created_at = created_at - interval '1 day' where poster_id = ${g.member(a)}`);
    expect(await begin(g, a, c)).toMatchObject({ status: "ok" });
  });

  it("shows how many shares the poster had in them at the time", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    await g.trade(a, b, "back", 4);
    const id = await post(g, a, b);
    await g.trade(a, b, "out", 4);
    const other = await post(g, c, b);
    const shares = Object.fromEntries((await newsFor(g, b)).map((n) => [n.id, n.poster_shares]));
    expect(shares).toEqual({ [id]: 4, [other]: 0 });
  });

  it("holds the daily number even when they all arrive at once", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const all = await Promise.all(Array.from({ length: 6 }, () => begin(g, a, b)));
    expect(all.filter((r) => r.status === "ok")).toHaveLength(1);
  });

  it("stops someone who keeps getting turned down", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    for (let i = 0; i < 20; i++) await finish((await begin(g, a, b)).id, { verdict: i % 2 ? "not_news" : "failed" });
    expect(await begin(g, a, b)).toEqual({ status: "too_many_tries" });
  });
});

describe("what the AI can cost in a day", () => {
  const used = (who: string, checks: number) =>
    execSql(`insert into private.ai_days (day, account_id, checks) values ((now() at time zone 'utc')::date, ${who}, ${checks}) on conflict (day, account_id) do update set checks = excluded.checks`);
  const site = "private.whole_site()";

  it("counts one person's posts across every exchange", async () => {
    const one = await group(2);
    const [a, b] = one.people;
    const other = await a.call("create_exchange", { p_name: "Second chat", p_time_zone: "UTC" });
    await b.call("join_exchange", { p_code: other.code });
    used(`'${a.id}'`, 39);
    expect(await begin(one, a, b)).toMatchObject({ status: "ok" });
    expect(await a.call("begin_news", { p_exchange: other.id, p_person: b.id, p_body: "ran a race" })).toEqual({ status: "too_many_tries" });
    expect(await begin(one, b, a)).toMatchObject({ status: "ok" });
  });

  it("counts replies too, even ones that get turned down", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    const id = await post(g, a, b);
    expect(await c.call("begin_reply", { p_news: id })).toEqual({ status: "not_allowed" });
    used(`'${b.id}'`, 39);
    expect(await b.call("begin_reply", { p_news: id })).toEqual({ status: "ok", headline: "JAKE SHIPS HALF MARATHON" });
    expect(await b.call("begin_reply", { p_news: id })).toEqual({ status: "too_many_tries" });
  });

  it("closes the news desk for everyone once the whole site hits its limit", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    const id = await post(g, a, b);
    const before = execSql(`select checks from private.ai_days where account_id = ${site} and day = (now() at time zone 'utc')::date`);
    try {
      used(site, 4999);
      expect(await begin(g, c, b)).toMatchObject({ status: "ok" });
      expect(await begin(g, b, a)).toEqual({ status: "closed" });
      expect(await b.call("begin_reply", { p_news: id })).toEqual({ status: "closed" });
    } finally {
      used(site, Number(before));
    }
  });

  it("doesn't count a post that never reaches the AI", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    expect(await begin(g, a, b, "")).toEqual({ status: "invalid_body" });
    expect(execSql(`select count(*) from private.ai_days where account_id = '${a.id}'`)).toBe("0");
  });
});

describe("only our server decides how big news is", () => {
  it("keeps everyone else out", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const { id } = await begin(g, a, b);
    const finishArgs = { p_news: id, p_verdict: "ok", p_category: "x", p_tier: "legendary", p_direction: "up", p_headline: "TO THE MOON" };
    const sayArgs = { p_account: b.id, p_news: id, p_text: "hi" };
    for (const client of [a.client, visitor()]) {
      expect((await client.rpc("finish_news", finishArgs)).error?.code).toBe("42501");
      expect((await client.rpc("save_statement", sayArgs)).error?.code).toBe("42501");
      expect((await client.from("news").select()).error?.code).toBe("42501");
      expect((await client.from("votes").select()).error?.code).toBe("42501");
    }
    expect((await visitor().rpc("begin_news", { p_exchange: g.id, p_person: b.id, p_body: "hi there" })).error?.code).toBe("42501");
    expect((await visitor().rpc("vote_news", { p_news: id, p_vote: "confirm" })).error?.code).toBe("42501");
    expect(await price(g, b)).toBe(10);
  });
});

describe("confirming", () => {
  it("takes 2 friends, then news counts in full", async () => {
    const g = await group(5);
    const [a, b, c, d, e] = g.people;
    const id = await post(g, a, b);
    expect(await vote(c, id)).toBe("ok");
    expect(await vote(c, id)).toBe("ok");
    expect(await price(g, b)).toBeCloseTo(10.0625, 6);
    expect(await vote(d, id)).toBe("confirmed");
    expect(await price(g, b)).toBeCloseTo(10.25, 6);
    expect(await vote(e, id)).toBe("ok");
    expect(await price(g, b)).toBeCloseTo(10.25, 6);
    expect((await newsFor(g, c))[0]).toMatchObject({ state: "confirmed", confirms: 3, my_vote: "confirm", move: expect.closeTo(0.025, 6) });
  });

  it("moves bad news only then", async () => {
    const g = await group(5);
    const [a, b, c, d] = g.people;
    const id = await post(g, a, b, { direction: "down" });
    await vote(c, id);
    expect(await price(g, b)).toBe(10);
    await vote(d, id);
    expect(await price(g, b)).toBeCloseTo(9.85, 6);
  });

  it("takes 1 when only 1 or 2 people could vote", async () => {
    const g = await group(4);
    const [a, b, c] = g.people;
    const id = await post(g, a, b);
    expect((await newsFor(g, c))[0].needed).toBe(1);
    expect(await vote(c, id)).toBe("confirmed");
  });

  it("is off limits to the poster, the subject, strangers, and anyone they've blocked", async () => {
    const g = await group(4);
    const [a, b, c] = g.people;
    const id = await post(g, a, b);
    expect(await vote(a, id)).toBe("not_allowed");
    expect(await vote(b, id)).toBe("not_allowed");
    expect(await vote(await trader(), id)).toBe("not_found");
    await b.call("set_blocked", { p_exchange: g.id, p_person: c.id, p_blocked: true });
    expect(await vote(c, id)).toBe("not_allowed");
    expect((await newsFor(g, a))[0].can_vote).toBe(false);
    expect((await newsFor(g, c))[0].can_vote).toBe(false);
  });

  it("closes after 24 hours", async () => {
    const g = await group(5);
    const [a, b, c] = g.people;
    const good = await post(g, a, b);
    const bad = await post(g, a, b, { direction: "down" });
    for (const id of [good, bad]) later(id, 25);
    expect(await vote(c, good)).toBe("closed");
    expect(await price(g, b)).toBeCloseTo(10.0625, 6);
    const items = Object.fromEntries((await newsFor(g, c)).map((n) => [n.id, n]));
    expect(items[good]).toMatchObject({ state: "rumor", open: false, can_vote: false });
    expect(items[bad]).toMatchObject({ state: "expired", open: false });
  });

  it("counts right when two people tap at the same moment", async () => {
    const g = await group(5);
    const [a, b, c, d] = g.people;
    const id = await post(g, a, b);
    expect((await Promise.all([vote(c, id), vote(d, id)])).sort()).toEqual(["confirmed", "ok"]);
    expect(await price(g, b)).toBeCloseTo(10.25, 6);
  });
});

describe("calling cap", () => {
  it("undoes the news and fines the poster", async () => {
    const g = await group(5);
    const [a, b, c, d] = g.people;
    const id = await post(g, a, b);
    await vote(c, id, "cap");
    expect(await vote(d, id, "cap")).toBe("reversed");
    expect(await price(g, b)).toBeCloseTo(10, 6);
    expect(await price(g, a)).toBeCloseTo(9.7, 6);
    expect((await newsFor(g, c))[0]).toMatchObject({ state: "reversed", open: false, caps: 2, move: 0 });
    expect((await g.look(a)).notices).toMatchObject([{ kind: "sec", text: "JAKE SHIPS HALF MARATHON" }]);
    expect(await vote(g.people[3], id)).toBe("closed");
  });

  it("takes more than 1 person", async () => {
    const g = await group(5);
    const [a, b, c, d, e] = g.people;
    const id = await post(g, a, b);
    expect(await vote(c, id, "cap")).toBe("ok");
    expect(await vote(c, id, "cap")).toBe("ok");
    expect(await price(g, b)).toBeCloseTo(10.0625, 6);
    expect(await price(g, a)).toBeCloseTo(10, 6);
    expect((await newsFor(g, c))[0]).toMatchObject({ state: "rumor", open: true, caps: 1, needed: 2 });
    // One cap doesn't stop two others from confirming it.
    await vote(d, id);
    expect(await vote(e, id)).toBe("confirmed");
  });

  it("takes 1 when only 1 or 2 people could vote", async () => {
    const g = await group(4);
    const [a, b, c] = g.people;
    expect(await vote(c, await post(g, a, b), "cap")).toBe("reversed");
  });

  it("counts right when two people tap at the same moment", async () => {
    const g = await group(5);
    const [a, b, c, d] = g.people;
    const id = await post(g, a, b);
    expect((await Promise.all([vote(c, id, "cap"), vote(d, id, "cap")])).sort()).toEqual(["ok", "reversed"]);
    expect(await price(g, a)).toBeCloseTo(9.7, 6);
  });

  it("needs more caps than confirms, even after it was confirmed", async () => {
    const g = await group(7);
    const [a, b, c, d, e, f, h] = g.people;
    const id = await post(g, a, b);
    await vote(c, id);
    await vote(d, id);
    expect(await vote(e, id, "cap")).toBe("ok");
    expect(await vote(f, id, "cap")).toBe("ok");
    expect(await price(g, b)).toBeCloseTo(10.25, 6);
    expect(await vote(h, id, "cap")).toBe("reversed");
    expect(await price(g, b)).toBeCloseTo(10, 6);
  });

  it("lets people change their mind", async () => {
    const g = await group(5);
    const [a, b, c, d] = g.people;
    const id = await post(g, a, b);
    await vote(c, id);
    await vote(d, id);
    expect(await vote(d, id, "cap")).toBe("ok");
    expect(await vote(c, id, "cap")).toBe("reversed");
  });
});

describe("the daily limit on news", () => {
  it("is +6% and −4% from where the day opened", async () => {
    const g = await group(4);
    const [a, b, c, d] = g.people;
    for (let i = 0; i < 2; i++) await vote(c, await post(g, a, b, { tier: "legendary" }));
    expect(await price(g, b)).toBeCloseTo(10.6, 6);
    for (let i = 0; i < 3; i++) await vote(c, await post(g, a, d, { tier: "legendary", direction: "down" }));
    expect(await price(g, d)).toBeCloseTo(9.6, 6);
  });

  it("starts over the next day", async () => {
    const g = await group(4);
    const [a, b, c] = g.people;
    for (let i = 0; i < 2; i++) await vote(c, await post(g, a, b, { tier: "legendary" }));
    execSql(`update public.members set news_day = news_day - 1 where id = ${g.member(b)}`);
    await vote(c, await post(g, a, b, { tier: "legendary" }));
    expect(await price(g, b)).toBeCloseTo(10.6 * 1.03, 6);
  });

  it("undoes only what the news really did", async () => {
    const g = await group(4);
    const [a, b, c, d] = g.people;
    for (let i = 0; i < 2; i++) await vote(c, await post(g, a, b, { tier: "legendary" }));
    const capped = await post(g, a, b, { tier: "legendary" });
    expect(await vote(d, capped, "cap")).toBe("reversed");
    expect(await price(g, b)).toBeCloseTo(10.6, 6);
  });

  it("never turns bad news into a rise after yesterday's news is undone", async () => {
    const g = await group(7);
    const [a, b, c, d, e, f, h] = g.people;
    const id = await post(g, a, b, { tier: "legendary" });
    await vote(c, id);
    await vote(d, id);
    execSql(`update public.members set news_day = news_day - 1 where id = ${g.member(b)}`);
    for (const p of [e, f, h]) await vote(p, id, "cap");
    expect(await price(g, b)).toBeCloseTo(10, 6);
    const bad = await post(g, c, b, { tier: "minor", direction: "down" });
    await vote(d, bad);
    await vote(e, bad);
    expect(await price(g, b)).toBeLessThanOrEqual(10.000001);
  });

  it("never goes under the floor", async () => {
    const g = await group(4);
    const [a, b, c] = g.people;
    execSql(`update public.members set fundamentals = 1.01 where id = ${g.member(b)}`);
    await vote(c, await post(g, a, b, { tier: "major", direction: "down" }));
    expect(Number(execSql(`select fundamentals from public.members where id = ${g.member(b)}`))).toBe(1);
  });
});

describe("the right of reply", () => {
  const say = (p: Person, id: number, text = "It was a 10k.") => server("save_statement", { p_account: p.id, p_news: id, p_text: text });
  it("gives the subject one statement", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    const id = await post(g, a, b);
    const ask = (p: Person) => p.call("begin_reply", { p_news: id });
    const no = { status: "not_allowed" };
    expect([await ask(a), await ask(b), await ask(c)]).toEqual([no, { status: "ok", headline: "JAKE SHIPS HALF MARATHON" }, no]);
    expect(await say(a, id)).toBe("not_allowed");
    expect(await say(b, id, "x".repeat(141))).toBe("invalid");
    expect(await say(b, id)).toBe("ok");
    expect(await say(b, id, "again")).toBe("already");
    expect(await ask(b)).toEqual(no);
    expect((await newsFor(g, c))[0].statement).toBe("It was a 10k.");
  });
});

describe("news and the safety tools", () => {
  it("doesn't call it a pile-on when there's confirmed bad news", async () => {
    const g = await group(6);
    const [a, b, c, d, e, target] = g.people;
    for (const p of [a, b, c]) await g.trade(p, target, "back", 3);
    const id = await post(g, a, target, { direction: "down", tier: "minor" });
    await vote(d, id);
    await vote(e, id);
    for (const p of [a, b, c]) expect(await g.trade(p, target, "out", 1)).toMatchObject({ status: "ok" });
    expect(stockIn(await g.look(a), target).halted_minutes).toBeNull();
  });

  it("hides news from someone the subject has blocked", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    await post(g, a, b);
    await b.call("set_blocked", { p_exchange: g.id, p_person: a.id, p_blocked: true });
    expect(await newsFor(g, c)).toEqual([]);
  });

  it("can be reported, and taken down by the owner with its effect undone", async () => {
    const g = await group(4);
    const [a, b, c] = g.people;
    const id = await post(g, a, b);
    const report = (p: Person) => p.call("report_news", { p_news: id, p_reason: "bullying" });
    expect([await report(c), await report(c), await report(await trader())]).toEqual(["ok", "ok", "not_found"]);
    expect(await report(a)).toBe("not_found");
    expect(execSql(`select about || what || open_about_them from private.open_reports where news_id = ${id}`)).toBe(`$${a.ticker}JAKE SHIPS HALF MARATHON (they typed: ran the half marathon)1`);
    execSql(`select private.remove_news(${id})`);
    expect(await price(g, b)).toBeCloseTo(10, 6);
    expect(await price(g, a)).toBe(10);
    expect(await newsFor(g, c)).toEqual([]);
    expect(execSql(`select count(*) from private.open_reports where about = '$${a.ticker}'`)).toBe("0");
    expect(execSql(`select count(*) from public.notifications where account_id = '${b.id}' and payload ->> 'text' = 'JAKE SHIPS HALF MARATHON'`)).toBe("0");
  });
});
