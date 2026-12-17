import type { AvatarOptions } from "./avatar";
import type { NewsState } from "./news-rules";
import { priceRules } from "./price-rules";
import type { PickRecord, PropDay } from "./props";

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
  /** How many members hold shares. */
  backers: number;
  /** How many of their shares people hold. There's no limit: the pool always has more. */
  sharesOut: number;
  /** How their props have gone. */
  record: PickRecord;
  /** How they finished last season. They wear it until this one ends. */
  badge: "first" | "last" | null;
  /** False once they take themselves off the exchange. They can still trade everyone else. */
  listed: boolean;
  /** Minutes until trading starts again after a big swing. Null when it's open. */
  haltedMinutes: number | null;
  /** The pause is because several people backed out at once, not because of a price swing. */
  pileOn: boolean;
  /** They've stopped all trading on their stock. */
  frozen: boolean;
  /** They don't want people's reasons shown on their stock. */
  captionsHidden: boolean;
  /** They've blocked you from trading them. */
  blocksMe: boolean;
  /** True while trading has the price away from where the market has it. The pool drifts back, so it cools off. */
  cooling: boolean;
  /** How far trading has the price from where the market has it: 0.05 is 5% above. */
  premium: number;
  /** How much the stock swings in a day, from the market engine: 0.04 is about 4%. */
  volatility: number;
  /** Chips plus what their shares would sell for. */
  netWorth: number;
};

export type Holding = { id: string; shares: number; /** Chips spent on them. */ paid: number; /** Chips they'd sell for now. */ value: number };

export type FeedItem = { key: string; minutesAgo: number; about: string } & (
  | {
      kind: "news"; id: number; /** Who posted it. */ by: string; headline: string; direction: "up" | "down"; state: NewsState;
      /** What it has done to the price so far. 0 while bad news waits to be confirmed. */
      changePct: number;
      /** Voting is still going. */
      open: boolean;
      confirms: number; caps: number; needed: number; myVote: "confirm" | "cap" | null; canVote: boolean;
      /** The subject's reply. */
      statement?: string;
      /** Whether whoever posted it had shares in them at the time. Unknown for old posts. */
      invested?: boolean;
    }
  | { kind: "trade"; who: string; side: "back" | "out"; shares: number; price: number; /** Shares they were left with. Unknown for old trades. */ held?: number; caption?: string; /** Only on your own trades: your reason isn't showing to anyone else. */ captionState?: "waiting" | "refused" | "unchecked" }
  /** A market event: its kind's name, like "Momentum surge", and a Street chatter joke for a reason. */
  | { kind: "chatter"; text: string; changePct: number; title: string; event: string }
  /** How someone's props went. */
  | { kind: "props"; hits: number; legs: number; changePct: number }
  /** A season ended. about is the winner. */
  | { kind: "season"; number: number; netWorth: number; last: string[] }
  /** A price that has moved a lot in a day. */
  | { kind: "move"; changePct: number; price: number }
  /** back: they had been listed before. */
  | { kind: "listed"; back: boolean }
  | { kind: "delisted" }
);

/** Something in the bell, always about you: Street chatter, several people backing out of you at once, news a friend posted, a fine for news that was called cap, or what you got back when someone you were backing deleted their account. */
export type Notice = { key: string; minutesAgo: number; read: boolean } & ({ kind: "chatter"; text: string; changePct: number; title?: string } | { kind: "pile_on" } | { kind: "left"; chips: number } | { kind: "news" | "sec"; /** The headline. */ text: string });

/** One of your own trades, and how it filled. Only you see these. */
export type MyTrade = {
  key: string; about: string; side: "back" | "out"; shares: number; minutesAgo: number;
  /** All the chips that changed hands, fee included. */
  chips: number; fee: number; avgPrice: number;
  /** Missing on trades from before the pool. */
  priceBefore: number | null; priceAfter: number | null; impact: number | null;
  /** On a sale: what it paid, less what the shares had cost. */
  realized: number | null;
};

/** Everything one member sees in one exchange. */
export type Exchange = {
  id: string;
  name: string;
  /** The secret part of the invite link. */
  code: string;
  /** You made it, so you can rename or delete it. */
  owned: boolean;
  members: Stock[];
  chips: number;
  holdings: Holding[];
  /** Profit or loss this season from shares already sold. */
  realized: number;
  /** Newest first. */
  myTrades: MyTrade[];
  /** Chips on props that aren't settled yet. */
  riding: number;
  /** Minutes until trading opens. Null while it's open. */
  opensIn: number | null;
  openHour: number;
  closeHour: number;
  season: { number: number; /** Minutes until it ends. */ endsIn: number };
  /** Past seasons, newest first, with who won and who came last. */
  seasons: { number: number; minutesAgo: number; results: { id: string; netWorth: number; badge: "first" | "last" }[] }[];
  /** Newest first. */
  props: PropDay[];
  /** Newest first. */
  feed: FeedItem[];
  /** Minutes since you last read the feed. */
  feedSeen: number;
  notices: Notice[];
  /** People you've blocked from your stock here. */
  blocked: string[];
};

export const DAY = 24 * 60;

export const RANGES = { "1H": 60, "24H": DAY, "7D": 7 * DAY, "1M": 30 * DAY, All: Infinity } as const;
export type Range = keyof typeof RANGES;
/** Ranges the page already has every point for. The longer ones are asked for when picked, in whole days (null is everything). */
export const LIVE_RANGES: Range[] = ["1H", "24H"];
export const RANGE_DAYS: Record<Range, number | null> = { "1H": 1, "24H": 1, "7D": 7, "1M": 30, All: null };

/** How a stock's volatility feels. */
export function mood(volatility: number): "Calm" | "Steady" | "Jumpy" | "Wild" {
  if (volatility < 0.03) return "Calm";
  if (volatility < 0.045) return "Steady";
  if (volatility < 0.08) return "Jumpy";
  return "Wild";
}

export const priceOf = (s: Stock) => s.history[s.history.length - 1].price;

/** History inside a range, starting from the last price before it. */
export function pointsIn(history: PricePoint[], range: Range): PricePoint[] {
  const start = history.findLastIndex((p) => p.minutesAgo >= RANGES[range]);
  return history.slice(Math.max(0, start));
}

/** About `count` prices spread across a day, always ending on the current one. For thumbnail charts. */
export function dayShape(s: Stock, count = 10): number[] {
  const day = pointsIn(s.history, "24H");
  const step = Math.max(1, Math.ceil(day.length / count));
  return day.filter((_, i) => (day.length - 1 - i) % step === 0).map((p) => p.price);
}

/** Percent change across a range. */
export function changeIn(history: PricePoint[], range: Range): number {
  const points = pointsIn(history, range);
  return (points[points.length - 1].price / points[0].price - 1) * 100;
}

export const dayChange = (s: Stock) => changeIn(s.history, "24H");

/** Day moves worth a feed post, in percent. */
export const BIG_MOVES = [5, 10, 20, 30];

/** Each time today's price first got past a big-move mark, up or down. A jump past two marks at once counts once. */
export function bigMoves(history: PricePoint[]): { minutesAgo: number; changePct: number; price: number }[] {
  const [open, ...rest] = pointsIn(history, "24H");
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

/** How many feed items arrived since you last read it. What you did yourself isn't news to you. */
export function unreadIn(feed: FeedItem[], seen: number, me: string): number {
  const mine = (item: FeedItem) => (item.kind === "trade" ? item.who === me : item.kind === "news" ? item.by === me : (item.kind === "listed" || item.kind === "delisted") && item.about === me);
  return feed.filter((item) => item.minutesAgo < seen && !mine(item)).length;
}

/** The newest thing worth pointing to on someone's chart from the past day: props or gossip that moved the price, or a market event. */
export function lastEvent(id: string, feed: FeedItem[]): Stock["note"] {
  const item = feed.find((i) => i.about === id && i.minutesAgo <= DAY && (i.kind === "chatter" || ((i.kind === "news" || i.kind === "props") && i.changePct !== 0)));
  if (!item) return undefined;
  return { minutesAgo: item.minutesAgo, text: item.kind === "news" ? "Gossip" : item.kind === "chatter" ? item.title : "Props" };
}

/** The newest Street chatter about someone in the past day. */
export function lastChatter(id: string, feed: FeedItem[]) {
  return feed.find((item): item is Extract<FeedItem, { kind: "chatter" }> => item.kind === "chatter" && item.about === id && item.minutesAgo <= DAY);
}

/** Why a price moved in the past day, in plain words. */
export function whyMoved(stock: Stock, feed: FeedItem[]): string {
  const people = { back: new Set<string>(), out: new Set<string>() };
  for (const item of feed) if (item.kind === "trade" && item.about === stock.id && item.minutesAgo <= DAY) people[item.side].add(item.who);
  const count = (n: number) => (n === 1 ? "1 person" : `${n} people`);
  const [back, out] = [people.back.size, people.out.size];
  const reasons: string[] = [];
  const props = feed.find((item) => item.kind === "props" && item.about === stock.id && item.minutesAgo <= DAY);
  if (props?.kind === "props") reasons.push(`${stock.name} went ${props.hits} for ${props.legs} on props${Math.abs(props.changePct) >= 0.05 ? `, ${props.changePct > 0 ? "up" : "down"} ${Math.abs(props.changePct).toFixed(1)}%` : ""}.`);
  let news = 1;
  for (const item of feed) if (item.kind === "news" && item.about === stock.id && item.minutesAgo <= DAY) news *= 1 + item.changePct / 100;
  const newsPct = (news - 1) * 100;
  if (Math.abs(newsPct) >= 0.05) reasons.push(`Gossip moved ${stock.name} ${newsPct > 0 ? "up" : "down"} ${Math.abs(newsPct).toFixed(1)}%.`);
  if (back && out) reasons.push(`${count(back)} backed ${stock.name} and ${count(out)} backed out in the past day.`);
  else if (back) reasons.push(`${count(back)} backed ${stock.name} in the past day.`);
  else if (out) reasons.push(`${count(out)} backed out of ${stock.name} in the past day.`);
  const chatter = lastChatter(stock.id, feed);
  if (chatter) reasons.push(`${chatter.title}: Street chatter moved ${stock.name} ${chatter.changePct >= 0 ? "up" : "down"} ${Math.abs(chatter.changePct).toFixed(1)}%.`);
  if (reasons.length) return reasons.join(" ");
  if (stock.cooling) {
    const gap = `${Math.abs(stock.premium * 100).toFixed(1)}%`;
    return stock.premium > 0
      ? `Cooling off. Backing has ${stock.name} ${gap} above where the market has them, and nobody has backed them in the past day, so that's slowly fading.`
      : `Recovering. Backing out left ${stock.name} ${gap} below where the market has them, and that's slowly filling back in.`;
  }
  return `Quiet. Nobody has traded ${stock.name} in the past day, so the price is just drifting with the market.`;
}

/** Everyone but you, biggest move today first, in either direction. */
export function trending(exchange: Exchange, me: string, count = 5): Stock[] {
  return exchange.members
    .filter((s) => s.id !== me && s.listed)
    .sort((a, b) => Math.abs(dayChange(b)) - Math.abs(dayChange(a)))
    .slice(0, count);
}

/** A big holding someone just reached with a trade, like "a third". Null if this trade didn't get them there. */
export function bigHolding(held: number, bought: number): string | null {
  const part = (held / priceRules.personShares) * 100;
  const before = ((held - bought) / priceRules.personShares) * 100;
  for (const [mark, words] of [[33, "a third"], [25, "a quarter"], [10, "a tenth"]] as const) if (part >= mark && before < mark) return words;
  return null;
}

/** Everyone in the exchange, richest first. */
export const leaderboard = (exchange: Exchange): Stock[] => [...exchange.members].sort((a, b) => b.netWorth - a.netWorth);

/** Net worth = chips, plus any riding on props, plus what your shares would sell for. Profit and loss is this season's. */
export function money(exchange: Exchange) {
  const backing = exchange.holdings.flatMap((h) => {
    const stock = exchange.members.find((s) => s.id === h.id);
    return stock ? [{ ...h, stock, gain: h.value - h.paid, avgCost: h.paid / h.shares }] : [];
  });
  const invested = backing.reduce((total, b) => total + b.value, 0);
  const netWorth = exchange.chips + exchange.riding + invested;
  /** What your shares would gain or lose if you sold them all now, fee and price impact included. */
  const unrealized = backing.reduce((total, b) => total + b.gain, 0);
  return { backing, invested, netWorth, allTime: netWorth - priceRules.startChips, realized: exchange.realized, unrealized };
}

/** All that's shown of someone who isn't in an exchange with you. */
export type Person = Pick<Stock, "id" | "name" | "ticker" | "avatar">;

/** Your friends, and what's waiting on an answer. Only you can see this. */
export type Social = {
  friends: Person[];
  /** People who asked to be your friend. */
  asks: (Person & { minutesAgo: number })[];
  /** Ids of people you've asked. A no looks the same as no answer yet. */
  asked: string[];
  invites: { exchange: string; name: string; people: number; from: Person; minutesAgo: number }[];
  /** Friends already invited to one of your exchanges. */
  invited: { exchange: string; person: string }[];
};

export function friendState(social: Social, id: string): "friends" | "asked" | "asks you" | "none" {
  if (social.friends.some((p) => p.id === id)) return "friends";
  if (social.asks.some((p) => p.id === id)) return "asks you";
  return social.asked.includes(id) ? "asked" : "none";
}

export type Found = { person: Person; /** The exchanges you share. */ exchanges: Exchange[] };

/** Everyone you share an exchange with, once each, by name. */
export function peopleIn(exchanges: Exchange[], me: string): Found[] {
  const found = new Map<string, Found>();
  for (const exchange of exchanges)
    for (const person of exchange.members) {
      if (person.id === me) continue;
      const known = found.get(person.id);
      if (known) known.exchanges.push(exchange);
      else found.set(person.id, { person, exchanges: [exchange] });
    }
  return [...found.values()].sort((a, b) => a.person.name.localeCompare(b.person.name));
}

export type SearchResults = { people: Found[]; exchanges: Exchange[] };

/** Searches what this page already knows: people you share an exchange with, friends, and your exchanges. Matches the start of any word, or of a ticker. */
export function searchMarket(exchanges: Exchange[], friends: Person[], me: string, query: string): SearchResults {
  const q = query.trim().toLowerCase();
  const ticker = q.replace(/^\$/, "");
  if (!ticker) return { people: [], exchanges: [] };
  const named = (name: string) => name.toLowerCase().startsWith(q) || name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q));
  const here = peopleIn(exchanges, me);
  const elsewhere = friends.filter((f) => !here.some((h) => h.person.id === f.id)).map((person) => ({ person, exchanges: [] }));
  return {
    people: [...here, ...elsewhere].filter(({ person }) => named(person.name) || person.ticker.toLowerCase().startsWith(ticker)),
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

/** 12.34 → "+12", -4 → "−4". Less than half a chip either way is "0". */
export const signed = (n: number) => {
  const whole = Math.round(n);
  return whole === 0 ? "0" : `${whole < 0 ? "−" : "+"}${chips(Math.abs(whole))}`;
};
