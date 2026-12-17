import { describe, expect, it } from "vitest";
import { avatarFromSeed } from "./avatar";
import { DAY, ago, bigHolding, bigMoves, changeIn, chips, friendState, leaderboard, money, mood, peopleIn, pointsIn, searchMarket, signed, trending, unreadIn, whyMoved, type Exchange, type FeedItem, type Stock } from "./market";

const ME = "me";

/** Someone whose price went from $10 a day ago to this. */
const stock = (id: string, price = 10, more: Partial<Stock> = {}): Stock => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  ticker: id.toUpperCase().slice(0, 5),
  avatar: avatarFromSeed(id),
  history: [{ minutesAgo: DAY, price: 10 }, { minutesAgo: 0, price }],
  backers: 0,
  sharesOut: 0,
  record: { weekHits: 0, week: 0, hits: 0, total: 0, streak: 0 },
  badge: null,
  listed: true,
  haltedMinutes: null,
  pileOn: false,
  frozen: false,
  captionsHidden: false,
  blocksMe: false,
  cooling: false,
  premium: 0,
  volatility: 0.04,
  netWorth: 1_000,
  ...more,
});
const exchange = (id: string, name: string, members: Stock[]): Exchange => ({ id, name, code: id, owned: false, members, chips: 1_000, holdings: [], riding: 0, opensIn: null, openHour: 8, closeHour: 20, season: { number: 1, endsIn: DAY }, seasons: [], props: [], feed: [], feedSeen: 0, notices: [], blocked: [], realized: 0, myTrades: [] });

const group = exchange("g1", "Group 1", [stock(ME, 12, { name: "Lucas", ticker: "GINJA" }), stock("jake", 14), stock("maya", 10.2), stock("theo", 8), stock("priya", 11)]);
const league = exchange("g2", "Group 2", [stock(ME, 10, { name: "Lucas", ticker: "GINJA" }), stock("sam", 11), stock("jake", 10)]);
const exchanges = [group, league];

let n = 0;
const trade = (who: string, about = "jake", more: Partial<{ side: "back" | "out"; minutesAgo: number }> = {}): FeedItem => ({
  kind: "trade", key: `t${n++}`, minutesAgo: 5, about, who, side: "back", shares: 1, price: 10, ...more,
});

const chatter = (changePct: number, more: Partial<{ about: string; minutesAgo: number }> = {}): FeedItem => ({
  kind: "chatter", key: `c${n++}`, minutesAgo: 5, about: "jake", title: "Momentum surge", event: "momentum", text: "A beekeeper in Reno sneezed.", changePct, ...more,
});

describe("price history", () => {
  const history = [{ minutesAgo: 10 * DAY, price: 10 }, { minutesAgo: 2 * DAY, price: 11 }, { minutesAgo: 60, price: 12 }, { minutesAgo: 0, price: 13.2 }];
  it("starts a range from the last price before it", () => {
    expect(pointsIn(history, "24H").map((p) => p.price)).toEqual([11, 12, 13.2]);
    expect(pointsIn(history, "All")).toHaveLength(4);
  });
  it("measures change from the start of the range", () => {
    expect(changeIn(history, "24H")).toBeCloseTo(20);
    expect(changeIn(history, "All")).toBeCloseTo(32);
  });
  it("shows the past hour", () => {
    expect(pointsIn(history, "1H").map((p) => p.price)).toEqual([12, 13.2]);
    expect(changeIn(history, "1H")).toBeCloseTo(10);
    expect(pointsIn(history, "7D").map((p) => p.price)).toEqual([10, 11, 12, 13.2]);
  });
  it("puts a word on how much a stock swings", () => {
    expect([0.02, 0.04, 0.06, 0.12].map(mood)).toEqual(["Calm", "Steady", "Jumpy", "Wild"]);
  });
  it("copes with a stock listed a moment ago", () => {
    const fresh = [{ minutesAgo: 0, price: 10 }];
    expect(pointsIn(fresh, "24H")).toEqual(fresh);
    expect(changeIn(fresh, "24H")).toBe(0);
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
  it("ranks by size of today's move, up or down, without you", () => expect(trending(group, ME).map((s) => s.id)).toEqual(["jake", "theo", "priya", "maya"]));
  it("leaves out people who took themselves off", () => {
    const members = group.members.map((s) => (s.id === "jake" ? { ...s, listed: false } : s));
    expect(trending({ ...group, members }, ME).map((s) => s.id)).toEqual(["theo", "priya", "maya"]);
  });
});

describe("why a price moved", () => {
  const [, jake] = group.members;
  it("counts each person once, in the past day, for this stock only", () => {
    const feed = [trade("maya"), trade("maya"), trade("theo"), trade("priya", "jake", { minutesAgo: 2 * DAY }), trade("priya", "maya")];
    expect(whyMoved(jake, feed)).toBe("2 people backed Jake in the past day.");
  });
  it("says when people went both ways", () => {
    expect(whyMoved(jake, [trade("maya"), trade("theo", "jake", { side: "out" })])).toBe("1 person backed Jake and 1 person backed out in the past day.");
    expect(whyMoved(jake, [trade("theo", "jake", { side: "out" })])).toBe("1 person backed out of Jake in the past day.");
  });
  it("explains a price that slips with nobody trading", () => {
    expect(whyMoved(stock("theo", 9.8, { cooling: true, premium: 0.02 }), [])).toBe("Cooling off. Backing has Theo 2.0% above where the market has them, and nobody has backed them in the past day, so that's slowly fading.");
    expect(whyMoved(stock("theo", 9.8, { cooling: true, premium: -0.03 }), [])).toBe("Recovering. Backing out left Theo 3.0% below where the market has them, and that's slowly filling back in.");
  });
  it("doesn't blame cooling for a small drift on a stock with no hype", () => {
    expect(whyMoved(stock("theo", 9.95), [])).toBe("Quiet. Nobody has traded Theo in the past day, so the price is just drifting with the market.");
  });
  it("adds Street chatter from the past day, about this stock only", () => {
    expect(whyMoved(jake, [chatter(3.21)])).toBe("Momentum surge: Street chatter moved Jake up 3.2%.");
    expect(whyMoved(jake, [trade("maya"), chatter(-4)])).toBe("1 person backed Jake in the past day. Momentum surge: Street chatter moved Jake down 4.0%.");
    expect(whyMoved(stock("theo"), [chatter(3), chatter(3, { about: "theo", minutesAgo: 2 * DAY })])).toContain("Quiet.");
  });
  it("puts gossip first", () => {
    const news = (changePct: number, more: object = {}) =>
      ({ key: "n", kind: "news", id: 1, by: "maya", about: "jake", minutesAgo: 5, headline: "X", direction: "up", changePct, state: "confirmed", open: true, confirms: 2, caps: 0, needed: 2, myVote: null, canVote: false, ...more }) as FeedItem;
    expect(whyMoved(jake, [trade("maya"), news(10)])).toBe("Gossip moved Jake up 10.0%. 1 person backed Jake in the past day.");
    expect(whyMoved(jake, [news(10), news(-10)])).toBe("Gossip moved Jake down 1.0%.");
    expect(whyMoved(stock("theo", 9.95), [news(0, { about: "theo", state: "waiting" })])).toContain("Quiet.");
    expect(unreadIn([news(10)], 60, "maya")).toBe(0);
    expect(unreadIn([news(10)], 60, "jake")).toBe(1);
  });
});

describe("props", () => {
  it("come first in why a price moved", () => {
    const props: FeedItem = { kind: "props", key: "p", minutesAgo: 5, about: "jake", hits: 3, legs: 3, changePct: 8 };
    expect(whyMoved(stock("jake"), [trade("maya"), props])).toBe("Jake went 3 for 3 on props, up 8.0%. 1 person backed Jake in the past day.");
    expect(whyMoved(stock("jake"), [{ ...props, hits: 1, changePct: 0 }])).toContain("Jake went 1 for 3 on props.");
  });
});

describe("a big holding", () => {
  it.each([[33, 1, "a third"], [33, 33, "a third"], [26, 5, "a quarter"], [10, 10, "a tenth"], [9, 9, null], [30, 2, null]])("%i shares after buying %i is %s", (held, bought, words) => expect(bigHolding(held, bought)).toBe(words));
});

describe("money", () => {
  it("counts chips riding on props", () => expect(money({ ...group, chips: 850, riding: 150 })).toMatchObject({ netWorth: 1_000, allTime: 0 }));
  it("adds chips and what your shares would sell for", () => {
    const m = money({ ...group, chips: 900, holdings: [{ id: "jake", shares: 10, paid: 120, value: 142 }] });
    expect(m).toMatchObject({ netWorth: 1_042, allTime: 42, invested: 142 });
    expect(m.backing[0].gain).toBe(22);
  });
  it("splits profit into what you sold and what you still have", () => {
    const m = money({ ...group, chips: 900, realized: -7.5, holdings: [{ id: "jake", shares: 10, paid: 120, value: 142 }, { id: "maya", shares: 4, paid: 50, value: 46 }] });
    expect(m).toMatchObject({ realized: -7.5, unrealized: 18 });
    expect(m.backing.map((b) => b.avgCost)).toEqual([12, 12.5]);
  });
  it("is all chips when you back nobody", () => expect(money(group)).toMatchObject({ netWorth: 1_000, invested: 0, allTime: 0 }));
  it("skips a holding in someone who has left", () => {
    expect(money({ ...group, holdings: [{ id: "gone", shares: 1, paid: 1, value: 1 }] }).backing).toEqual([]);
  });
  it("ranks the richest first", () => {
    const members = [stock("a", 10, { netWorth: 990 }), stock("b", 10, { netWorth: 1_200 }), stock("c")];
    expect(leaderboard({ ...group, members }).map((s) => s.id)).toEqual(["b", "c", "a"]);
  });
});

describe("people in your exchanges", () => {
  it("lists each person once, with every exchange you share, and never you", () => {
    const people = peopleIn(exchanges, ME);
    expect(people.map((f) => f.person.name)).toEqual(["Jake", "Maya", "Priya", "Sam", "Theo"]);
    expect(people[0].exchanges.map((e) => e.id)).toEqual([group.id, league.id]);
  });
});

describe("friends", () => {
  it("says where you stand with someone", () => {
    const social = { friends: [stock("ann")], asks: [{ ...stock("ben"), minutesAgo: 1 }], asked: ["cat"], invites: [], invited: [] };
    expect(["ann", "ben", "cat", "dan"].map((id) => friendState(social, id))).toEqual(["friends", "asks you", "asked", "none"]);
  });
  it("can be searched even when you share no exchange, without listing anyone twice", () => {
    const friends = [stock("zelda"), group.members.find((s) => s.id === "jake")!];
    expect(searchMarket(exchanges, friends, ME, "zel").people).toMatchObject([{ person: { id: "zelda" }, exchanges: [] }]);
    expect(searchMarket(exchanges, friends, ME, "jake").people).toHaveLength(1);
  });
});

describe("search", () => {
  const find = (q: string) => {
    const r = searchMarket(exchanges, [], ME, q);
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
  const feed = [trade("maya", "jake", { minutesAgo: 1 }), trade("theo", "jake", { minutesAgo: 10 }), trade("maya", "jake", { minutesAgo: 60 })];
  it("counts what arrived since you last looked", () => {
    expect(unreadIn(feed, 30, ME)).toBe(2);
    expect(unreadIn(feed, 0.5, ME)).toBe(0);
  });
  it("leaves out what you did yourself", () => {
    const listed: FeedItem = { kind: "listed", key: "l", minutesAgo: 1, about: ME, back: false };
    expect(unreadIn([trade(ME), listed, ...feed], 30, ME)).toBe(2);
    expect(unreadIn([{ ...listed, about: "jake" }], 30, ME)).toBe(1);
  });
});

describe("labels", () => {
  it.each([[0, "now"], [12, "12m ago"], [190, "3h ago"], [DAY - 1, "23h ago"], [3 * DAY, "3d ago"]])("%i minutes is %s", (m, text) => expect(ago(m)).toBe(text));
  it("formats chips and gains", () => {
    expect(chips(10046.3)).toBe("10,046");
    expect(signed(12.34)).toBe("+12");
    expect(signed(-1234)).toBe("−1,234");
    expect(signed(-0.2)).toBe("0");
  });
});
