import { describe, expect, it } from "vitest";
import { admin, group, person, visitor, type Person } from "./people";
import { execSql } from "./sql";

type Group = Awaited<ReturnType<typeof group>>;
type Trade = { caption: string | null; caption_state: string | null };

/** Trades with a reason the way someone's browser could, without our server checking it afterwards. */
async function back(g: Group, who: Person, about: Person, caption: string | null): Promise<number | undefined> {
  const done = await who.call("trade", { p_exchange: g.id, p_person: about.id, p_side: "back", p_shares: 1, p_caption: caption, p_shown: null });
  expect(done.status).toBe("ok");
  return done.check?.trade;
}
const finish = async (trade: number, verdict: string) => {
  const { data, error } = await admin.rpc("finish_caption", { p_trade: trade, p_verdict: verdict });
  if (error) throw error;
  return data;
};
const newest = async (g: Group, p: Person): Promise<Trade> => (await g.look(p)).feed.find((f: { kind: string }) => f.kind === "trade");

describe("checking trade reasons", () => {
  it("shows a reason only to its writer until it passes", async () => {
    const g = await group(3);
    const [a, b, c] = g.people;
    const trade = (await back(g, a, b, "  he   did it "))!;
    expect(await newest(g, a)).toMatchObject({ caption: "he did it", caption_state: "waiting" });
    for (const p of [b, c]) expect(await newest(g, p)).toMatchObject({ caption: null, caption_state: null });
    expect(await finish(trade, "shown")).toBe("ok");
    for (const p of [a, b, c]) expect(await newest(g, p)).toMatchObject({ caption: "he did it", caption_state: null });
  });

  it.each(["refused", "unchecked"])("forgets one that ends up %s, and tells only its writer", async (verdict) => {
    const g = await group(2);
    const [a, b] = g.people;
    const trade = (await back(g, a, b, "something mean"))!;
    expect(await finish(trade, verdict)).toBe("ok");
    expect(await newest(g, a)).toMatchObject({ caption: null, caption_state: verdict });
    expect(await newest(g, b)).toMatchObject({ caption: null, caption_state: null });
    expect(execSql(`select caption is null from public.trades where id = ${trade}`)).toBe("t");
    expect(await finish(trade, "shown")).toBe("not_waiting");
  });

  it("hands our server the tidied words to check, and nothing when there are none", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const done = await a.call("trade", { p_exchange: g.id, p_person: b.id, p_side: "back", p_shares: 1, p_caption: " so   fast ", p_shown: null });
    expect(done.check).toEqual({ trade: expect.any(Number), caption: "so fast" });
    expect(await back(g, a, b, "  ")).toBeUndefined();
    expect(await newest(g, a)).toMatchObject({ caption: null, caption_state: null });
  });

  it("gives up on one that's been stuck for a while", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const trade = await back(g, a, b, "hello");
    execSql(`update public.trades set created_at = created_at - interval '3 minutes' where id = ${trade}`);
    expect(await newest(g, a)).toMatchObject({ caption: null, caption_state: "unchecked" });
  });

  it("tells open pages to reload once a reason passes", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const trade = (await back(g, a, b, "hello"))!;
    const version = () => execSql(`select private.market_version('${b.id}', '2030-01-01 12:01+00')`);
    const before = version();
    expect(version()).toBe(before);
    await finish(trade, "shown");
    expect(version()).not.toBe(before);
  });

  it("lets only our server say a reason passed", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const trade = await back(g, a, b, "hello");
    for (const client of [a.client, visitor()]) expect((await client.rpc("finish_caption", { p_trade: trade, p_verdict: "shown" })).error?.code).toBe("42501");
  });
});

describe("what short checks can cost in a day", () => {
  const used = (who: string, texts: number) =>
    execSql(`insert into private.ai_days (day, account_id, texts) values ((now() at time zone 'utc')::date, ${who}, ${texts}) on conflict (day, account_id) do update set texts = excluded.texts`);

  it("has its own limit for each person, even before they have a ticker", async () => {
    const { client, id } = await person();
    used(`'${id}'`, 59);
    expect((await client.rpc("begin_text_check")).data).toBe("ok");
    expect((await client.rpc("begin_text_check")).data).toBe("too_many_tries");
    expect(execSql(`select checks from private.ai_days where account_id = '${id}'`)).toBe("0");
  });

  it("has its own limit for the whole site", async () => {
    const { client } = await person();
    const site = "private.whole_site()";
    const before = execSql(`select texts from private.ai_days where account_id = ${site} and day = (now() at time zone 'utc')::date`) || "0";
    try {
      used(site, 19_999);
      expect((await client.rpc("begin_text_check")).data).toBe("ok");
      expect((await client.rpc("begin_text_check")).data).toBe("closed");
    } finally {
      used(site, Number(before));
    }
  });

  it("isn't for visitors", async () => expect((await visitor().rpc("begin_text_check")).error?.code).toBe("42501"));
});
