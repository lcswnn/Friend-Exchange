import { describe, expect, it } from "vitest";
import { avatarFromSeed } from "./avatar";
import { DAY, ago, bigMoves, changeIn, chips, dayChange, friendsIn, money, pointsIn, priceOf, searchMarket, signed, trending, unreadIn, type FeedItem } from "./market";
import { ME, sampleExchanges } from "./sample-market";

const me = { name: "Lucas", ticker: "GINJA", avatar: avatarFromSeed("GINJA") };
const exchanges = sampleExchanges(me);
const [group, league] = exchanges;

describe("price history", () => {
  const history = [{ minutesAgo: 10 * DAY, price: 10 }, { minutesAgo: 2 * DAY, price: 11 }, { minutesAgo: 60, price: 12 }, { minutesAgo: 0, price: 13.2 }];
  it("starts a range from the last price before it", () => {
    expect(pointsIn(history, "1D").map((p) => p.price)).toEqual([11, 12, 13.2]);
    expect(pointsIn(history, "All")).toHaveLength(4);
  });
  it("measures change from the start of the range", () => {
    expect(changeIn(history, "1D")).toBeCloseTo(20);
    expect(changeIn(history, "All")).toBeCloseTo(32);
  });
  it("copes with a stock listed a moment ago", () => {
    const fresh = [{ minutesAgo: 0, price: 10 }];
    expect(pointsIn(fresh, "1D")).toEqual(fresh);
    expect(changeIn(fresh, "1D")).toBe(0);
  });
});

describe("bigMoves", () => {
  const day = (...prices: number[]) => prices.map((price, i) => ({ minutesAgo: i === 0 ? DAY : (prices.length - 1 - i) * 60, price }));
  const pcts = (...prices: number[]) => bigMoves(day(...prices)).map((m) => Math.round(m.changePct));
  it("posts once at each mark, up and down", () => {
    expect(pcts(10, 10.4, 10.6, 10.7, 11.1, 10.6, 11.2)).toEqual([6, 11]);
    expect(pcts(10, 9.4, 10, 10.6, 9.4)).toEqual([-6, 6]);
  });
  it("posts a jump past two marks once", () => expect(pcts(10, 12.5, 12.6)).toEqual([25]));
  it("stays quiet on a calm or brand-new stock", () => {
    expect(pcts(10, 10.2, 9.8)).toEqual([]);
    expect(pcts(10)).toEqual([]);
  });
});

describe("trending", () => {
  it("ranks by size of today's move, up or down, without you", () => {
    const list = trending(group, ME);
    expect(list).toHaveLength(5);
    expect(list.map((s) => s.id)).not.toContain(ME);
    const sizes = list.map((s) => Math.abs(dayChange(s)));
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    expect(list.slice(0, 3).map((s) => s.id)).toEqual(["jake", "theo", "priya"]);
  });
});

describe("money", () => {
  it("adds chips and holdings at current prices", () => {
    const m = money({ ...group, chips: 900, holdings: [{ id: "jake", shares: 10, paid: 12 }] });
    expect(m.netWorth).toBeCloseTo(1_042);
    expect(m.allTime).toBeCloseTo(42);
    expect(m.backing[0].gain).toBeCloseTo(22);
  });
  it("is all chips when you back nobody", () => {
    expect(money({ ...group, chips: 1_000, holdings: [] })).toMatchObject({ netWorth: 1_000, invested: 0, today: 0, allTime: 0 });
  });
  it("skips a holding in someone who has left", () => {
    expect(money({ ...group, holdings: [{ id: "gone", shares: 1, paid: 1 }] }).backing).toEqual([]);
  });
});

describe("friends", () => {
  it("lists each person once, with every exchange you share, and never you", () => {
    const friends = friendsIn(exchanges, ME);
    expect(friends.map((f) => f.person.name)).toEqual(["Bea", "Dev", "Jake", "Lexi", "Maya", "Noor", "Oscar", "Priya", "Sam", "Theo"]);
    expect(friends.find((f) => f.person.id === "jake")!.exchanges.map((e) => e.id)).toEqual([group.id, league.id]);
  });
});

describe("search", () => {
  const find = (q: string) => {
    const r = searchMarket(exchanges, ME, q);
    return [...r.people.map((f) => f.person.ticker), ...r.exchanges.map((e) => e.name)];
  };
  it.each([
    ["ja", ["JAKE"]],
    ["$JAKE", ["JAKE"]],
    ["  PRI ", ["PRIYA"]],
    ["group", ["Group 1", "Group 2"]],
    ["group 2", ["Group 2"]],
    ["s", ["SAM"]],
    ["ginja", []],
    ["zzz", []],
    ["", []],
    ["$", []],
    ["(", []],
  ])("%j finds %j", (q, expected) => expect(find(q)).toEqual(expected));
});

describe("unread feed items", () => {
  const trade = (key: string, who: string): FeedItem => ({ kind: "trade", key, minutesAgo: 1, about: "jake", who, side: "back", shares: 1, price: 10 });
  const feed = [trade("c", "maya"), trade("b", "dev"), trade("a", "maya")];
  it("counts what's newer than the last item you saw", () => {
    expect(unreadIn(feed, "a", ME)).toBe(2);
    expect(unreadIn(feed, "c", ME)).toBe(0);
  });
  it("counts everything if you've never opened the feed", () => expect(unreadIn(feed, null, ME)).toBe(3));
  it("counts again when something arrives after you've read it all", () => expect(unreadIn([trade("d", "theo"), ...feed], "c", ME)).toBe(1));
  it("leaves out your own trades", () => expect(unreadIn([trade("d", ME), ...feed], "c", ME)).toBe(0));
  it("has nothing to count in an empty feed", () => expect(unreadIn([], null, ME)).toBe(0));
});

describe("labels", () => {
  it.each([[0, "now"], [12, "12m ago"], [190, "3h ago"], [DAY - 1, "23h ago"], [3 * DAY, "3d ago"]])("%i minutes is %s", (m, text) => expect(ago(m)).toBe(text));
  it("formats chips and gains", () => {
    expect(chips(10046.3)).toBe("10,046");
    expect(signed(12.34)).toBe("+12.3");
    expect(signed(-1234)).toBe("−1,234.0");
  });
});

describe("sample market", () => {
  it("uses the real person and leaves no blanks in the text", () => {
    const mine = group.members.find((s) => s.id === ME)!;
    expect(mine).toMatchObject(me);
    const text = JSON.stringify(exchanges);
    expect(text).toContain("$GINJA ARRIVES ON TIME");
    expect(text).not.toMatch(/\{\w+\}/);
  });
  it("starts with new activity in each exchange", () => {
    expect(exchanges.map((e) => unreadIn(e.feed, e.feedSeen, ME))).toEqual([4, 1]);
  });
  it.each(["JAKE", "PRIYA"])("keeps tickers unique when the real person is $%s", (ticker) => {
    for (const e of sampleExchanges({ ...me, ticker })) {
      const tickers = e.members.map((s) => s.ticker);
      expect(new Set(tickers).size).toBe(tickers.length);
    }
  });
  it.each(exchanges.map((e) => [e.name, e] as const))("%s is consistent", (_, e) => {
    const ids = new Set(e.members.map((s) => s.id));
    for (const item of e.feed) {
      expect(ids).toContain(item.about);
      if (item.kind === "trade") expect(ids).toContain(item.who);
    }
    for (const h of e.holdings) expect(ids).toContain(h.id);
    const kinds = new Set(e.feed.map((f) => f.kind));
    expect(kinds).toContain("move");
    expect(kinds).toContain("listed");
    expect(e.feed.some((f) => f.kind === "trade" && f.side === "out")).toBe(true);
    expect(e.feed.map((f) => f.key)).toContain(e.feedSeen);
    const ages = e.feed.map((f) => f.minutesAgo);
    expect(ages).toEqual([...ages].sort((a, b) => a - b));
    for (const s of e.members) {
      const times = s.history.map((p) => p.minutesAgo);
      expect(times).toEqual([...times].sort((a, b) => b - a));
      expect(times.at(-1)).toBe(0);
      expect(Math.abs(dayChange(s))).toBeLessThan(40); // the circuit breaker would have halted it
      expect(s.hype).toBeGreaterThanOrEqual(1);
      expect(priceOf(s)).toBeGreaterThan(1);
      if (s.note) expect(times).toContain(s.note.minutesAgo);
    }
  });
});
