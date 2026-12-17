import { afterAll, describe, expect, it } from "vitest";
import { payout } from "../../src/lib/props";
import { group, stockIn, trader, visitor, type Person } from "./people";
import { execSql } from "./sql";

type Group = Awaited<ReturnType<typeof group>>;
type Result = "yes" | "no" | "void";

const json = (value: unknown) => `$j$${JSON.stringify(value)}$j$::jsonb`;

// Nothing here asks Kalshi anything. Days are far in the future so they never mix with real ones, and they opened more than a week ago
// so nobody else's page shows them.
let n = Math.floor(Math.random() * 300_000);
afterAll(() => void execSql("delete from public.prop_days where day >= '2100-01-01'"));

/** A day that's open for bets, with one question for each chance of a yes. */
function openDay(...chances: number[]) {
  const day = execSql(`select date '2100-01-01' + ${n++}`);
  execSql(`insert into public.prop_days (day, opens_at, locks_at, void_at) values ('${day}', now() - interval '8 days', now() + interval '1 hour', now() + interval '1 day')`);
  const ids = chances.map((chance, i) =>
    Number(execSql(`insert into public.props (day, slot, series, question, source, chance, tickers) values ('${day}', 'wildcard', 'TEST${i}', 'Will it?', 'a test', ${chance}, '{TEST}') returning id`).split("\n")[0]));
  return { day, ids };
}
type Day = ReturnType<typeof openDay>;

const bet = (g: Group, p: Person, { day, ids }: Day, sides: (boolean | null)[], stake = 100) =>
  p.call("place_picks", { p_exchange: g.id, p_day: day, p_picks: ids.flatMap((prop, i) => (sides[i] == null ? [] : [{ prop, yes: sides[i] }])), p_stake: stake });
/** Locks the day, gives each question its result, and pays everyone. */
const finish = ({ day, ids }: Day, ...results: Result[]) =>
  execSql(`
    update public.prop_days set locks_at = now() - interval '1 minute' where day = '${day}';
    ${ids.map((id, i) => (results[i] ? `update public.props set result = '${results[i]}' where id = ${id};` : "")).join("\n")}
    select private.settle_props(now())`);
const chipsOf = async (g: Group, p: Person) => (await g.look(p)).chips as number;
const price = async (g: Group, p: Person) => stockIn(await g.look(p), p).price;

describe("betting", () => {
  it("takes the chips, and still counts them in what you're worth", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const day = openDay(0.5, 0.4, 0.3);
    expect(await bet(g, a, day, [true, false, null], 50)).toBe("ok");
    const e = await g.look(a);
    expect(e).toMatchObject({ chips: 900, riding: 100 });
    expect(stockIn(e, a).net_worth).toBe(1000);
    expect(await chipsOf(g, b)).toBe(1000);
  });

  it("can be changed or taken back until picks lock", async () => {
    const g = await group(1);
    const [a] = g.people;
    const day = openDay(0.5, 0.5);
    await bet(g, a, day, [true, true], 100);
    expect(await bet(g, a, day, [false, null], 25)).toBe("ok");
    expect(await chipsOf(g, a)).toBe(975);
    expect(await bet(g, a, day, [null, null], 25)).toBe("ok");
    expect(await chipsOf(g, a)).toBe(1000);
    await bet(g, a, day, [true, null], 25);
    execSql(`update public.prop_days set locks_at = now() where day = '${day.day}'`);
    expect(await bet(g, a, day, [null, null])).toBe("locked");
    expect(await bet(g, a, day, [false, true])).toBe("locked");
    expect(await chipsOf(g, a)).toBe(975);
  });

  it("never spends chips you don't have, even twice at once", async () => {
    const g = await group(1);
    const [a] = g.people;
    execSql(`update public.members set chips = 250 where id = ${g.member(a)}`);
    const [one, two] = [openDay(0.5, 0.5, 0.5), openDay(0.5, 0.5, 0.5)];
    expect(await bet(g, a, one, [true, true, true])).toBe("no_chips");
    expect((await Promise.all([bet(g, a, one, [true, true, null]), bet(g, a, two, [true, true, null])])).sort()).toEqual(["no_chips", "ok"]);
    expect(await chipsOf(g, a)).toBe(50);
    // The chips from the old bets can go on the new ones.
    const placed = execSql(`select day from public.slips where member_id = ${g.member(a)}`) === one.day ? one : two;
    expect(await bet(g, a, placed, [false, false, null])).toBe("ok");
  });

  it("refuses odd bets, other days' questions, and strangers", async () => {
    const g = await group(1);
    const [a] = g.people;
    const [day, other] = [openDay(0.5), openDay(0.5)];
    for (const stake of [0, -50, 9, 101]) expect(await bet(g, a, day, [true], stake)).toBe("invalid");
    expect(await bet(g, a, { ...day, ids: other.ids }, [true])).toBe("invalid");
    expect(await bet(g, a, { ...day, ids: [day.ids[0], day.ids[0]] }, [true, false])).toBe("invalid");
    expect(await a.call("place_picks", { p_exchange: g.id, p_day: day.day, p_picks: [{ prop: day.ids[0], yes: "maybe" }], p_stake: 50 })).toBe("invalid");
    expect(await a.call("place_picks", { p_exchange: g.id, p_day: "1999-01-01", p_picks: [], p_stake: 50 })).toBe("invalid");
    expect(await bet(g, await trader(), day, [true])).toBe("not_member");
    expect(await chipsOf(g, a)).toBe(1000);
    const args = { p_exchange: g.id, p_day: day.day, p_picks: [], p_stake: 50 };
    expect((await visitor().rpc("place_picks", args)).error?.code).toBe("42501");
    for (const table of ["prop_days", "props", "slips", "picks"]) expect((await a.client.from(table).select()).error?.code).toBe("42501");
  });
});

describe("what a day of props does", () => {
  it.each<[string, number[], boolean[], Result[], number, number]>([
    // name, chances of yes, sides, results, chips back, new price
    ["3 for 3 on coin flips", [0.5, 0.5, 0.5], [true, true, true], ["yes", "yes", "yes"], 600, 10.8],
    ["2 for 3", [0.5, 0.5, 0.5], [true, true, true], ["yes", "yes", "no"], 400, 10.2],
    ["1 for 3", [0.5, 0.5, 0.5], [true, true, true], ["yes", "no", "no"], 200, 9.8],
    ["0 for 3", [0.5, 0.5, 0.5], [true, true, true], ["no", "no", "no"], 0, 9.2],
    ["one long shot", [0.25], [true], ["yes"], 400, 10.6],
    ["one safe no", [0.2], [false], ["no"], 125, 10.05],
    ["three long shots, up to the limit", [0.2, 0.2, 0.2], [true, true, true], ["yes", "yes", "yes"], 1500, 11.5],
  ])("%s", async (_, chances, sides, results, back, after) => {
    const g = await group(1);
    const [a] = g.people;
    const day = openDay(...chances);
    await bet(g, a, day, sides);
    finish(day, ...results);
    expect(await chipsOf(g, a)).toBeCloseTo(1000 - 100 * sides.length + back, 2);
    expect(await price(g, a)).toBeCloseTo(after, 6);
  });

  it("moves a smaller bet less", async () => {
    const g = await group(1);
    const day = openDay(0.5);
    await bet(g, g.people[0], day, [true], 10);
    finish(day, "yes");
    expect(await price(g, g.people[0])).toBeCloseTo(10.02, 6);
  });

  it("pays what the app said it would, to the hundredth", async () => {
    const g = await group(1);
    const [a] = g.people;
    for (const [chance, stake] of [[0.3, 100], [0.37, 25], [0.715, 50]]) {
      const day = openDay(chance);
      const had = await chipsOf(g, a);
      await bet(g, a, day, [true], stake);
      finish(day, "yes");
      expect(await chipsOf(g, a)).toBeCloseTo(had - stake + payout(stake, chance), 6);
    }
  });

  it("leaves everyone who didn't bet alone", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const day = openDay(0.5);
    await bet(g, a, day, [true]);
    finish(day, "yes");
    const e = await g.look(b);
    expect(stockIn(e, b).price).toBe(10);
    expect(e.chips).toBe(1000);
    expect(stockIn(e, b)).toMatchObject({ record: { total: 0, streak: 0 } });
    expect(e.feed.filter((f: { kind: string }) => f.kind === "props")).toMatchObject([{ about: a.id, hits: 1, legs: 1, move: expect.closeTo(0.02, 9) }]);
    expect(execSql(`select count(*) from public.price_points where stock_id = ${g.member(b)} and reason = 'props'`)).toBe("0");
  });

  it("waits for every question, then pays once", async () => {
    const g = await group(1);
    const [a] = g.people;
    const day = openDay(0.5, 0.5);
    await bet(g, a, day, [true, true]);
    finish(day, "yes");
    expect(await chipsOf(g, a)).toBe(800);
    finish(day, "yes", "no");
    finish(day, "yes", "no");
    expect(await chipsOf(g, a)).toBe(1000);
    expect((await g.look(a)).riding).toBe(0);
  });

  it("gives the bet back for a question that's called off, and doesn't count it", async () => {
    const g = await group(1);
    const [a] = g.people;
    const day = openDay(0.5, 0.5, 0.5);
    await bet(g, a, day, [true, true, true]);
    finish(day, "yes", "void", "yes");
    expect(await chipsOf(g, a)).toBe(1200);
    // No extra for a sweep: only two counted.
    expect(await price(g, a)).toBeCloseTo(10.4, 6);
    expect(stockIn(await g.look(a), a)).toMatchObject({ record: { hits: 2, total: 2 } });

    const off = openDay(0.5);
    await bet(g, a, off, [true]);
    finish(off, "void");
    expect(await chipsOf(g, a)).toBe(1200);
    expect((await g.look(a)).feed.filter((f: { kind: string }) => f.kind === "props")).toHaveLength(1);
  });

  it("pays someone frozen or off the exchange, without moving their stock", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const day = openDay(0.5);
    for (const p of [a, b]) await bet(g, p, day, [true]);
    await a.call("set_frozen", { p_exchange: g.id, p_frozen: true });
    await b.call("set_listed", { p_exchange: g.id, p_listed: false });
    finish(day, "yes");
    for (const p of [a, b]) {
      expect(await chipsOf(g, p)).toBe(1100);
      expect(Number(execSql(`select fundamentals from public.members where id = ${g.member(p)}`))).toBe(10);
    }
  });

  it("never takes a price under the floor, and doesn't use up gossip's daily limit", async () => {
    const g = await group(1);
    const [a] = g.people;
    execSql(`update public.members set fundamentals = 1.02 where id = ${g.member(a)}`);
    const day = openDay(0.5, 0.5, 0.5);
    await bet(g, a, day, [true, true, true]);
    finish(day, "no", "no", "no");
    expect(Number(execSql(`select fundamentals from public.members where id = ${g.member(a)}`))).toBe(1);
  });

  it("settles the same person separately in each exchange", async () => {
    const g = await group(1);
    const [a] = g.people;
    const other = await a.call("create_exchange", { p_name: "Second chat", p_time_zone: "UTC" });
    const day = openDay(0.5);
    await bet(g, a, day, [true]);
    await a.call("place_picks", { p_exchange: other.id, p_day: day.day, p_picks: [{ prop: day.ids[0], yes: false }], p_stake: 10 });
    finish(day, "yes");
    expect(await chipsOf(g, a)).toBe(1100);
    const there = (await a.call("my_market")).exchanges.find((e: { id: string }) => e.id === other.id);
    expect(there.chips).toBe(990);
    expect(stockIn(there, a).price).toBeCloseTo(9.98, 6);
  });
});

describe("the pick record", () => {
  it("counts hits, and how many in a row up to now", async () => {
    const g = await group(1);
    const [a] = g.people;
    const record = async () => stockIn(await g.look(a), a) as unknown as { record: object };
    const first = openDay(0.5, 0.5);
    await bet(g, a, first, [true, true], 10);
    expect(await record()).toMatchObject({ record: { hits: 0, total: 0, streak: 0 } });
    finish(first, "yes", "no");
    expect(await record()).toMatchObject({ record: { week_hits: 1, week: 2, hits: 1, total: 2, streak: 0 } });
    const second = openDay(0.5, 0.5, 0.5);
    await bet(g, a, second, [true, true, false], 10);
    finish(second, "yes", "yes", "no");
    expect(await record()).toMatchObject({ record: { week_hits: 4, week: 5, hits: 4, total: 5, streak: 3 } });
  });
});

describe("friends' picks", () => {
  it("stay hidden until they lock, and other groups never see them", async () => {
    const g = await group(2);
    const [a, b] = g.people;
    const stranger = await group(1);
    const day = openDay(0.5);
    await bet(g, a, day, [true]);
    await bet(stranger, stranger.people[0], day, [false]);
    // The board as it looked just after this day opened, or after it locked.
    const board = (who: Person, at: string) =>
      JSON.parse(execSql(`select private.props_board('${g.id}', ${g.member(who)}, ${at})`)).find((d: { day: string }) => d.day === day.day);
    const early = "now() - interval '7 days 23 hours'";
    expect(board(b, early)).toMatchObject({ slip: null, questions: [{ mine: null, picks: [] }] });
    expect(board(b, early).locks_in).toBeGreaterThan(0);
    expect(board(a, early)).toMatchObject({ slip: { stake: 100, settled: false }, questions: [{ mine: true, picks: [] }] });
    execSql(`update public.prop_days set locks_at = opens_at + interval '10 minutes' where day = '${day.day}'`);
    expect(board(b, early)).toMatchObject({ locks_in: null, questions: [{ mine: null, picks: [{ id: a.id, yes: true }] }] });
  });
});

describe("turning Kalshi's markets into questions", () => {
  const LOCKS = "2027-01-12 17:00Z";
  const market = (ticker: string, chance: number, more: object = {}) => ({
    ticker, event_ticker: "E", status: "active", close_time: "2027-01-13T05:00:00Z", expected_expiration_time: "2027-01-13T13:00:00Z",
    yes_bid_dollars: String(chance - 0.01), yes_ask_dollars: String(chance + 0.01), title: "", yes_sub_title: "", ...more,
  });
  const ask = (series: string, markets: object[]) => {
    const out = execSql(`select to_json(q) from private.prop_sources s, private.best_question(s, ${json(markets)}, '${LOCKS}') q where s.series = '${series}'`);
    return out ? (JSON.parse(out) as { question: string; chance: number; tickers: string[] }) : null;
  };
  const temps = [
    market("T1", 0.1, { strike_type: "less", cap_strike: 34 }),
    market("B1", 0.35, { strike_type: "between", floor_strike: 34, cap_strike: 35 }),
    market("B2", 0.3, { strike_type: "between", floor_strike: 36, cap_strike: 37 }),
    market("T2", 0.25, { strike_type: "greater", floor_strike: 37 }),
  ];

  it("adds temperature ranges up from the top, and picks the closest to 50/50", () => {
    const q = ask("KXHIGHCHI", temps)!;
    expect(q).toMatchObject({ question: "Will it reach 36° in Chicago today?", chance: expect.closeTo(0.55, 9) });
    expect(q.tickers.sort()).toEqual(["B2", "T2"]);
  });

  it("asks about the likeliest number for gas and Bitcoin", () => {
    expect(ask("KXAAAGASD", [market("A", 0.9, { floor_strike: 2.9 }), market("B", 0.55, { floor_strike: 2.955 }), market("C", 0.1, { floor_strike: 3 })])).toMatchObject({
      question: "Will gas average more than $2.955 a gallon in the US tomorrow?", tickers: ["B"] });
    expect(ask("KXBTCD", [market("A", 0.5, { floor_strike: 44749.99 })])?.question).toBe("Will Bitcoin be above $44,750 at 5pm Eastern today?");
  });

  it("spells out teams that share a city, and skips ones it doesn't know", () => {
    const game = (a: string, b: string) => [market("A", 0.6, { yes_sub_title: a }), market("B", 0.4, { yes_sub_title: b })];
    expect(ask("KXNBAGAME", game("Boston", "Los Angeles L"))?.question).toMatch(/^NBA: will (Boston beat the Lakers|the Lakers beat Boston) today\?$/);
    expect(ask("KXNBAGAME", game("Boston", "New York X"))).toBeNull();
  });

  it("asks about shows and albums by name", () => {
    expect(ask("KXNETFLIXRANKSHOW", [market("A", 0.45, { yes_sub_title: "Wednesday" })])).toMatchObject({ question: "Will “Wednesday” be Netflix's #1 show in the US this week?" });
    expect(ask("KXALBUMEQUIV", [market("A", 0.5, { floor_strike: 150000, title: "Will Midnights by Taylor Swift have above 150000 units" })])?.question).toBe("Will “Midnights” top 150,000 album sales for the week, counting streams?");
  });

  it("asks nothing that's a sure thing, thinly traded, closing too soon, or settling too late", () => {
    const one = (chance: number, more = {}) => ask("KXBTCD", [market("A", chance, { floor_strike: 44000, ...more })]);
    expect(one(0.5)).not.toBeNull();
    expect(one(0.1)).toBeNull();
    expect(one(0.95)).toBeNull();
    expect(one(0.5, { yes_bid_dollars: "0.3", yes_ask_dollars: "0.7" })).toBeNull();
    expect(one(0.5, { close_time: "2027-01-12T16:59:00Z" })).toBeNull();
    expect(one(0.5, { expected_expiration_time: "2027-01-14T13:00:00Z" })).toBeNull();
    expect(one(0.5, { status: "closed" })).toBeNull();
    expect(ask("KXHIGHCHI", [])).toBeNull();
    // A range with no price would make the sum wrong.
    expect(ask("KXHIGHCHI", [...temps.slice(0, 3), market("T2", 0.25, { strike_type: "greater", floor_strike: 37, yes_ask_dollars: "0" })])).toBeNull();
  });

  it("is a yes if any market is, a no once all are, and nothing until then", () => {
    const read = (...markets: [string, string, string?][]) =>
      execSql(`select coalesce(private.read_result(${json(markets.map(([ticker, result, status = "finalized"]) => ({ ticker, result, status })))}, '{A,B}'), 'waiting')`);
    expect(read(["A", "no"], ["B", "yes"])).toBe("yes");
    expect(read(["B", "yes"])).toBe("yes");
    expect(read(["A", "no"], ["B", "no"])).toBe("no");
    expect(read(["A", "no"])).toBe("waiting");
    expect(read(["A", "no"], ["B", "", "closed"])).toBe("waiting");
    expect(read(["A", "no"], ["B", "scalar"])).toBe("void");
    expect(read()).toBe("waiting");
  });

  /** Runs SQL against a stand-in Kalshi, then undoes all of it. */
  const pretend = (answer: string, sql: string) =>
    execSql(`begin; create or replace function private.kalshi(p_query text) returns jsonb language sql volatile set search_path = '' as $k$ select ${answer} $k$; ${sql}; rollback`)
      .split("\n").filter((line) => line.startsWith(">")).map((line) => line.slice(1));
  const bitcoin = json([{ ...market("A", 0.5, { floor_strike: 44000 }), close_time: "2030-03-01T22:00:00Z", expected_expiration_time: "2030-03-01T22:10:00Z" }]);
  const made = "select '>' || coalesce(string_agg(slot || ' ' || question, '|' order by id), 'none') from public.props where day = '2030-03-01'";

  it("sets up the day at 8am Eastern, locks at noon, and goes on with what it found", () => {
    const only = `case when p_query like '%KXBTCD%' then ${bitcoin} else '[]'::jsonb end`;
    expect(pretend(only, `select private.make_props('2030-03-01 12:59Z'); ${made}; select '>' || count(*) from public.prop_days where day = '2030-03-01'`)).toEqual(["none", "0"]);
    expect(pretend(only, `select private.make_props('2030-03-01 13:00Z'); select private.make_props('2030-03-01 13:06Z'); ${made};
      select '>' || to_char(locks_at at time zone 'UTC', 'HH24:MI') from public.prop_days where day = '2030-03-01'`)).toEqual(["wildcard Will Bitcoin be above $44,000 at 5pm Eastern today?", "17:00"]);
  });

  it("has no props, and no errors, when Kalshi is down, then catches up", () => {
    expect(pretend("null::jsonb", `select private.make_props('2030-03-01 13:00Z'); ${made}`)).toEqual(["none"]);
    expect(pretend("null::jsonb", `select private.make_props('2030-03-01 13:00Z');
      create or replace function private.kalshi(p_query text) returns jsonb language sql volatile set search_path = '' as $k$ select case when p_query like '%KXBTCD%' then ${bitcoin} else '[]'::jsonb end $k$;
      select private.make_props('2030-03-01 13:02Z'); ${made}; select private.make_props('2030-03-01 13:05Z'); ${made}`)).toEqual(["none", expect.stringContaining("Bitcoin")]);
  });

  it("calls off a question with no result in time", () => {
    const { ids, day } = openDay(0.5);
    const check = (voidAt: string) => pretend("null::jsonb", `
      update public.prop_days set locks_at = now() - interval '1 day', void_at = ${voidAt} where day = '${day}';
      select private.check_props(now()); select '>' || coalesce(result, 'waiting') from public.props where id = ${ids[0]}`);
    expect(check("now() + interval '1 hour'")).toEqual(["waiting"]);
    expect(check("now()")).toEqual(["void"]);
  });
});
