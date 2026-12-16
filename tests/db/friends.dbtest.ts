import { describe, expect, it } from "vitest";
import { group, person, trader, visitor, type Person } from "./people";
import { execSql } from "./sql";

const mine = (p: Person) => p.call("my_friends");
const ids = (people: { id: string }[]) => people.map((p) => p.id);
const ask = (from: Person, to: Person) => from.call("ask_friend", { p_person: to.id });
const answer = (who: Person, from: Person, yes: boolean) => who.call("answer_friend", { p_person: from.id, p_yes: yes });
const befriend = async (a: Person, b: Person) => {
  expect(await ask(a, b)).toBe("asked");
  expect(await answer(b, a, true)).toBe("ok");
};

describe("finding people", () => {
  const find = (p: Person, q: string) => p.call("find_people", { p_ticker: q });

  it("finds anyone by ticker, and shows only their name, ticker, and avatar", async () => {
    const [a, b] = [await trader("Ann"), await trader("Ben")];
    for (const q of [b.ticker, `$${b.ticker.toLowerCase()}`, ` ${b.ticker} `]) {
      const [found, ...more] = await find(a, q);
      expect(more).toEqual([]);
      expect(found).toMatchObject({ id: b.id, name: "Ben", ticker: b.ticker });
      expect(Object.keys(found).sort()).toEqual(["avatar", "id", "name", "ticker"]);
    }
    expect(ids(await find(a, b.ticker.slice(0, 4)))).toContain(b.id);
  });

  it("leaves out you, banned people, and searches too short to mean anyone", async () => {
    const [a, b] = [await trader(), await trader()];
    expect(await find(a, a.ticker)).toEqual([]);
    for (const q of ["", "$", b.ticker[0], "%%", "__", `${b.ticker}X`]) expect(await find(a, q)).toEqual([]);
    execSql(`select private.ban('${b.ticker}')`);
    expect(await find(a, b.ticker)).toEqual([]);
    expect((await b.client.rpc("find_people", { p_ticker: a.ticker })).data).toEqual([]);
  });

  it("is only for people with an account", async () => {
    const a = await trader();
    expect((await visitor().rpc("find_people", { p_ticker: a.ticker })).error?.code).toBe("42501");
    expect((await (await person()).client.rpc("find_people", { p_ticker: a.ticker })).data).toEqual([]);
  });
});

describe("friend requests", () => {
  it("makes two people friends once the other says yes", async () => {
    const [a, b] = [await trader("Ann"), await trader("Ben")];
    expect(await ask(a, b)).toBe("asked");
    expect(await mine(a)).toMatchObject({ friends: [], asks: [], asked: [b.id] });
    expect(await mine(b)).toMatchObject({ friends: [], asks: [{ id: a.id, name: "Ann", ticker: a.ticker }], asked: [] });
    expect(await answer(b, a, true)).toBe("ok");
    expect(await mine(a)).toMatchObject({ friends: [{ id: b.id, name: "Ben" }], asks: [], asked: [] });
    expect(await mine(b)).toMatchObject({ friends: [{ id: a.id }], asks: [], asked: [] });
    expect(await ask(a, b)).toBe("friends");
  });

  it("never tells the asker about a no, and doesn't let them ask again", async () => {
    const [a, b] = [await trader(), await trader()];
    await ask(a, b);
    expect(await answer(b, a, false)).toBe("ok");
    expect(await mine(a)).toMatchObject({ friends: [], asked: [b.id] });
    expect(await ask(a, b)).toBe("asked");
    expect(await mine(b)).toMatchObject({ asks: [] });
    // Changing your mind later works.
    expect(await ask(b, a)).toBe("friends");
  });

  it("makes friends right away when both ask, even at the same moment", async () => {
    const [a, b] = [await trader(), await trader()];
    expect((await Promise.all([ask(a, b), ask(b, a)])).sort()).toEqual(["asked", "friends"]);
    expect(ids((await mine(a)).friends)).toEqual([b.id]);
    expect(ids((await mine(b)).friends)).toEqual([a.id]);
  });

  it("only lets the person who was asked answer", async () => {
    const [a, b, c] = [await trader(), await trader(), await trader()];
    await ask(a, b);
    expect(await answer(a, b, true)).toBe("not_found");
    expect(await answer(c, a, true)).toBe("not_found");
    expect((await mine(a)).friends).toEqual([]);
  });

  it("refuses yourself, nobody, banned people, and too many in a day", async () => {
    const [a, b] = [await trader(), await trader()];
    expect(await ask(a, a)).toBe("not_found");
    expect(await a.call("ask_friend", { p_person: null })).toBe("not_found");
    execSql(`select private.ban('${b.ticker}')`);
    expect(await ask(a, b)).toBe("not_found");
    expect(await ask(b, a)).toBe("not_found");
    const c = await trader();
    // 30 people who only exist to be asked.
    execSql(`with u as (insert into auth.users (id) select gen_random_uuid() from generate_series(1, 30) returning id),
      p as (insert into public.accounts (id, display_name, ticker, avatar)
        select id, 'Extra', translate(left(replace(id::text, '-', ''), 5), '0123456789abcdef', 'GHIJKLMNOPABCDEF'), '{}' from u returning id)
      select count(*) from p`);
    execSql(`insert into public.friendships (asker_id, asked_id) select '${a.id}', id from public.accounts where display_name = 'Extra' order by created_at desc limit 30`);
    expect(await ask(a, c)).toBe("too_many");
    execSql(`update public.friendships set created_at = now() - interval '25 hours' where asker_id = '${a.id}'`);
    expect(await ask(a, c)).toBe("asked");
  });

  it("lets either one end it, and forgets people who are banned or gone", async () => {
    const [a, b, c, d] = [await trader(), await trader(), await trader(), await trader()];
    for (const p of [b, c, d]) await befriend(a, p);
    expect(await b.call("remove_friend", { p_person: a.id })).toBe("ok");
    execSql(`select private.ban('${c.ticker}')`);
    expect(await d.call("delete_account", { p_ticker: d.ticker })).toBe("ok");
    expect((await mine(a)).friends).toEqual([]);
    expect(await ask(a, b)).toBe("asked");
  });

  it("can't be read or changed any other way", async () => {
    const a = await trader();
    for (const table of ["friendships", "exchange_invites"]) expect((await a.client.from(table).select()).error?.code).toBe("42501");
    for (const [fn, args] of [["my_friends", {}], ["ask_friend", { p_person: a.id }], ["answer_friend", { p_person: a.id, p_yes: true }], ["remove_friend", { p_person: a.id }]] as const)
      expect((await visitor().rpc(fn, args)).error?.code).toBe("42501");
  });

  it("makes open pages reload", async () => {
    const [a, b] = [await trader(), await trader()];
    const version = () => execSql(`select private.friends_version('${a.id}')`);
    const seen = [version()];
    for (const change of [() => ask(b, a), () => answer(a, b, true), () => b.client.rpc("update_avatar", { p_avatar: { head: "long", face: "smile", facialHair: "none", accessories: "none", skinColor: "ae5d29", clothingColor: "78e185", headContrastColor: "2c1b18" } }), () => b.call("remove_friend", { p_person: a.id })]) {
      await change();
      expect(version()).not.toBe(seen.at(-1));
      seen.push(version());
    }
  });
});

describe("inviting a friend to an exchange", () => {
  const invite = (g: { id: string }, from: Person, to: Person) => from.call("invite_friend", { p_exchange: g.id, p_person: to.id });
  const reply = (g: { id: string }, who: Person, yes: boolean) => who.call("answer_invite", { p_exchange: g.id, p_yes: yes });

  it("lets them join with one tap", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const c = await trader();
    await befriend(a, c);
    expect(await invite(g, a, c)).toBe("ok");
    expect((await mine(c)).invites).toMatchObject([{ exchange: g.id, name: "Group chat", people: 2, from: { id: a.id } }]);
    expect((await mine(a)).invited).toEqual([{ exchange: g.id, person: c.id }]);
    // Being invited isn't being in.
    expect((await c.call("my_market")).exchanges).toEqual([]);
    expect(await reply(g, c, true)).toEqual({ status: "ok", id: g.id });
    expect((await g.look(b)).members).toHaveLength(3);
    expect((await mine(c)).invites).toEqual([]);
    expect(await invite(g, a, c)).toBe("already_in");
  });

  it("stays a no once they say no", async () => {
    const g = await group(1);
    const [a] = g.people;
    const c = await trader();
    await befriend(a, c);
    await invite(g, a, c);
    expect(await reply(g, c, false)).toEqual({ status: "ok" });
    expect(await invite(g, a, c)).toBe("ok");
    expect((await mine(c)).invites).toEqual([]);
    expect(await reply(g, c, true)).toEqual({ status: "not_found" });
  });

  it("is only for friends, from someone in the exchange", async () => {
    const g = await group(1);
    const [a] = g.people;
    const [b, c] = [await trader(), await trader()];
    expect(await invite(g, a, b)).toBe("not_friends");
    await befriend(b, c);
    expect(await invite(g, b, c)).toBe("not_found");
    expect(await reply(g, c, true)).toEqual({ status: "not_found" });
  });

  it("goes away when the friendship does", async () => {
    const g = await group(1);
    const [a] = g.people;
    const c = await trader();
    await befriend(a, c);
    await invite(g, a, c);
    await c.call("remove_friend", { p_person: a.id });
    expect((await mine(c)).invites).toEqual([]);
    expect(await reply(g, c, true)).toEqual({ status: "not_found" });
  });
});
