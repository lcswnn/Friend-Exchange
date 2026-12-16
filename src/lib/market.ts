import type { AvatarOptions } from "./avatar";

/** One row of price history. Age instead of a date, so the server and browser always draw the same thing. */
export type PricePoint = { minutesAgo: number; price: number };

/** A member of one exchange, and their stock there. The same person has a separate one in each exchange. */
export type Stock = {
  /** The account, so it's the same in every exchange. Never match people by ticker. */
  id: string;
  name: string;
  ticker: string;
  avatar: AvatarOptions;
  /** Oldest first. The last point is the current price. */
  history: PricePoint[];
  /** What moved the price, written on the chart at that moment. */
  note?: { minutesAgo: number; text: string };
  fundamentals: number;
  hype: number;
  /** How many members hold shares. */
  backers: number;
};

export type Holding = { id: string; shares: number; /** Average price per share. */ paid: number };

export type FeedItem = { key: string; minutesAgo: number; about: string } & (
  | { kind: "news"; headline: string; status: string; changePct: number }
  | { kind: "trade"; who: string; side: "back" | "out"; shares: number; price: number; caption?: string }
  | { kind: "chatter"; text: string; changePct: number }
  /** A price that has moved a lot in a day. */
  | { kind: "move"; changePct: number; price: number }
  | { kind: "listed" }
);

export type Notice = { key: string; minutesAgo: number; text: string };

/** Everything one member sees in one exchange. */
export type Exchange = {
  id: string;
  name: string;
  members: Stock[];
  chips: number;
  holdings: Holding[];
  /** Newest first. */
  feed: FeedItem[];
  /** Key of the newest item the last time you read the feed. Null if you never have. */
  feedSeen: string | null;
  notices: Notice[];
};

export const DAY = 24 * 60;
export const START_CHIPS = 1_000;

export const RANGES = { "1D": DAY, "1W": 7 * DAY, All: Infinity } as const;
export type Range = keyof typeof RANGES;

export const priceOf = (s: Stock) => s.history[s.history.length - 1].price;

/** History inside a range, starting from the last price before it. */
export function pointsIn(history: PricePoint[], range: Range): PricePoint[] {
  const start = history.findLastIndex((p) => p.minutesAgo >= RANGES[range]);
  return history.slice(Math.max(0, start));
}

/** About `count` prices spread across a day, always ending on the current one. For thumbnail charts. */
export function dayShape(s: Stock, count = 10): number[] {
  const day = pointsIn(s.history, "1D");
  const step = Math.max(1, Math.ceil(day.length / count));
  return day.filter((_, i) => (day.length - 1 - i) % step === 0).map((p) => p.price);
}

/** Percent change across a range. */
export function changeIn(history: PricePoint[], range: Range): number {
  const points = pointsIn(history, range);
  return (points[points.length - 1].price / points[0].price - 1) * 100;
}

export const dayChange = (s: Stock) => changeIn(s.history, "1D");

/** Day moves worth a feed post, in percent. */
export const BIG_MOVES = [5, 10, 20, 30];

/** Each time today's price first got past a big-move mark, up or down. A jump past two marks at once counts once. */
export function bigMoves(history: PricePoint[]): { minutesAgo: number; changePct: number; price: number }[] {
  const [open, ...rest] = pointsIn(history, "1D");
  const passed = { up: 0, down: 0 };
  return rest.flatMap(({ minutesAgo, price }) => {
    const changePct = (price / open.price - 1) * 100;
    const way = changePct >= 0 ? "up" : "down";
    const marks = BIG_MOVES.filter((mark) => Math.abs(changePct) >= mark).length;
    if (marks <= passed[way]) return [];
    passed[way] = marks;
    return [{ minutesAgo, changePct, price }];
  });
}

/** How many feed items are newer than the last one you saw. Your own trades aren't news to you. */
export function unreadIn(feed: FeedItem[], seen: string | null, me: string): number {
  const last = feed.findIndex((item) => item.key === seen);
  const newer = last === -1 ? feed : feed.slice(0, last);
  return newer.filter((item) => item.kind !== "trade" || item.who !== me).length;
}

/** Everyone but you, biggest move today first, in either direction. */
export function trending(exchange: Exchange, me: string, count = 5): Stock[] {
  return exchange.members
    .filter((s) => s.id !== me)
    .sort((a, b) => Math.abs(dayChange(b)) - Math.abs(dayChange(a)))
    .slice(0, count);
}

/** Net worth = chips + holdings at current prices. */
export function money(exchange: Exchange) {
  const backing = exchange.holdings.flatMap((h) => {
    const stock = exchange.members.find((s) => s.id === h.id);
    if (!stock) return [];
    const price = priceOf(stock);
    return [{ ...h, stock, value: price * h.shares, gain: (price - h.paid) * h.shares, today: (price - pointsIn(stock.history, "1D")[0].price) * h.shares }];
  });
  const sum = (key: "value" | "gain" | "today") => backing.reduce((total, b) => total + b[key], 0);
  const netWorth = exchange.chips + sum("value");
  return { backing, invested: sum("value"), today: sum("today"), netWorth, allTime: netWorth - START_CHIPS };
}

export type Friend = { person: Stock; exchanges: Exchange[] };

/** Everyone you share an exchange with, once each, by name. */
export function friendsIn(exchanges: Exchange[], me: string): Friend[] {
  const found = new Map<string, Friend>();
  for (const exchange of exchanges)
    for (const person of exchange.members) {
      if (person.id === me) continue;
      const friend = found.get(person.id);
      if (friend) friend.exchanges.push(exchange);
      else found.set(person.id, { person, exchanges: [exchange] });
    }
  return [...found.values()].sort((a, b) => a.person.name.localeCompare(b.person.name));
}

export type SearchResults = { people: Friend[]; exchanges: Exchange[] };

/** Finds only people you share an exchange with and exchanges you're in. Matches the start of any word, or of a ticker. */
export function searchMarket(exchanges: Exchange[], me: string, query: string): SearchResults {
  const q = query.trim().toLowerCase();
  const ticker = q.replace(/^\$/, "");
  if (!ticker) return { people: [], exchanges: [] };
  const named = (name: string) => name.toLowerCase().startsWith(q) || name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q));
  return {
    people: friendsIn(exchanges, me).filter(({ person }) => named(person.name) || person.ticker.toLowerCase().startsWith(ticker)),
    exchanges: exchanges.filter((e) => named(e.name)),
  };
}

/** 5 → "5m ago", 200 → "3h ago", 3000 → "2d ago" */
export function ago(minutes: number): string {
  if (minutes < 1) return "now";
  if (minutes < 60) return `${Math.round(minutes)}m ago`;
  if (minutes < DAY) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / DAY)}d ago`;
}

/** 10046.3 → "10,046" */
export const chips = (n: number) => Math.round(n).toLocaleString("en-US");

/** 12.34 → "+12.3", -4 → "−4.0" */
export const signed = (n: number) => `${n < 0 ? "−" : "+"}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
