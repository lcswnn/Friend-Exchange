import { avatarFromSeed, type AvatarOptions } from "./avatar";
import { DAY, START_CHIPS, bigMoves, type Exchange, type FeedItem, type Holding, type Notice, type PricePoint, type Stock } from "./market";
import { seedFromString } from "./seed";

/*
 * A made-up market, shown until real exchanges exist. Only `me` is real.
 * Text can mention anyone as {id}; it becomes their $TICKER.
 */

type Me = { name: string; ticker: string; avatar: AvatarOptions };
export const ME = "me";

const people: Record<string, { name: string; ticker: string; avatar?: Partial<AvatarOptions> }> = {
  jake: { name: "Jake", ticker: "JAKE" },
  maya: { name: "Maya", ticker: "MAYA", avatar: { face: "smileLOL" } },
  dev: { name: "Dev", ticker: "DEV", avatar: { head: "short4", face: "calm" } },
  priya: { name: "Priya", ticker: "PRIYA", avatar: { head: "longBangs", face: "lovingGrin1" } },
  theo: { name: "Theo", ticker: "THEO" },
  noor: { name: "Noor", ticker: "NOOR", avatar: { head: "mediumStraight", face: "smile" } },
  lexi: { name: "Lexi", ticker: "LEXI", avatar: { face: "cheeky" } },
  sam: { name: "Sam", ticker: "SAM" },
  bea: { name: "Bea", ticker: "BEA", avatar: { head: "bun2", face: "smileBig", facialHair: "none" } },
  oscar: { name: "Oscar", ticker: "OSCAR" },
};

/** Days, hours, and minutes ago, as minutes. */
const at = (d: number, h = 0, m = 0) => d * DAY + h * 60 + m;

/** Fills in a hand-set outline of a price with small wobbles: every 8 hours, then 3 hours this week, then 30 minutes today. */
export function fillHistory(seed: string, outline: [minutesAgo: number, price: number][]): PricePoint[] {
  const points: PricePoint[] = [];
  const add = (minutesAgo: number, price: number) => points.push({ minutesAgo, price: Math.round(price * 100) / 100 });
  outline.forEach(([from, price], i) => {
    add(from, price);
    const next = outline[i + 1];
    if (!next) return;
    const [to, nextPrice] = next;
    const step = from > 7 * DAY ? 480 : from > DAY ? 180 : 30;
    for (let t = from - step; t > to + step / 2; t -= step) {
      const along = (from - t) / (from - to);
      const wobble = ((seedFromString(`${seed}:${t}`) % 1000) / 1000 - 0.5) * (from > DAY ? 0.02 : 0.008);
      add(t, (price + (nextPrice - price) * along) * (1 + wobble));
    }
  });
  return points;
}

type Plan = {
  id: string;
  outline: [number, number][];
  note?: { minutesAgo: number; text: string };
  hype: number;
  market: number;
  backers: number;
};

type Draft<T> = T extends { key: string } ? Omit<T, "key"> : never;

type ExchangePlan = {
  id: string;
  name: string;
  members: Plan[];
  holdings: Holding[];
  feed: Draft<FeedItem>[];
  /** Minutes since you last read the feed. */
  feedSeen: number;
  notices: Draft<Notice>[];
};

const groupOne: ExchangePlan = {
  id: "group-1",
  name: "Group 1",
  members: [
    {
      id: ME,
      outline: [[at(21), 10], [at(16), 10.6], [at(12), 10.2], [at(7), 11.1], [at(4), 11.7], [at(1), 11.92], [at(0, 6, 5), 11.96], [at(0, 6), 12.2], [0, 12.4]],
      note: { minutesAgo: at(0, 6), text: "showed up on time" },
      hype: 1.12,
      market: 1.01,
      backers: 3,
    },
    {
      id: "jake",
      outline: [[at(21), 10], [at(15), 10.9], [at(9), 11.4], [at(7), 11.6], [at(3), 12.3], [at(1), 12.55], [at(0, 3, 15), 12.72], [at(0, 3, 10), 13.99], [0, 14.2]],
      note: { minutesAgo: at(0, 3, 10), text: "ran the half marathon" },
      hype: 1.15,
      market: 1.01,
      backers: 5,
    },
    { id: "maya", outline: [[at(20), 10], [at(12), 10.7], [at(7), 10.5], [at(3), 11], [at(1), 10.82], [0, 11.05]], hype: 1.06, market: 1.02, backers: 2 },
    {
      id: "dev",
      outline: [[at(20), 10], [at(14), 10.5], [at(7), 10.1], [at(2), 9.6], [at(1), 9.5], [at(0, 5, 5), 9.47], [at(0, 5), 9.07], [0, 9.1]],
      hype: 1.0,
      market: 0.95,
      backers: 1,
    },
    {
      id: "priya",
      outline: [[at(18), 10], [at(11), 11.2], [at(7), 12.1], [at(2), 12.9], [at(1), 13.1], [at(0, 14, 5), 13.14], [at(0, 14), 13.78], [0, 14.02]],
      note: { minutesAgo: at(0, 14), text: "hosted dinner for 14" },
      hype: 1.18,
      market: 0.99,
      backers: 4,
    },
    {
      id: "theo",
      outline: [[at(21), 10], [at(13), 11], [at(7), 11.8], [at(2), 11.5], [at(1), 11.4], [at(0, 9, 5), 11.33], [at(0, 9), 10.65], [0, 10.49]],
      note: { minutesAgo: at(0, 9), text: "cancelled brunch again" },
      hype: 1.04,
      market: 0.98,
      backers: 2,
    },
    { id: "noor", outline: [[at(9), 10], [at(5), 10.2], [at(1), 10.3], [7, 10.32], [6, 10.57], [0, 10.58]], hype: 1.02, market: 1.03, backers: 1 },
    { id: "lexi", outline: [[at(19), 10], [at(10), 11.6], [at(7), 12.4], [at(1), 12.2], [0, 11.9]], hype: 1.1, market: 1.0, backers: 3 },
  ],
  holdings: [
    { id: "jake", shares: 12, paid: 11.2 },
    { id: "priya", shares: 8, paid: 11.9 },
    { id: "maya", shares: 5, paid: 10.6 },
    { id: "theo", shares: 4, paid: 11.7 },
  ],
  feedSeen: 10,
  feed: [
    { kind: "trade", minutesAgo: 2, about: "maya", who: "theo", side: "back", shares: 2, price: 11.04, caption: "she saved me a brownie" },
    { kind: "trade", minutesAgo: 4, about: ME, who: "priya", side: "back", shares: 1, price: 12.39, caption: "on time AND brought ice" },
    { kind: "chatter", minutesAgo: 6, about: "noor", text: "A submarine cook in Norfolk backed 30 shares of {noor} after losing a bet with the radar.", changePct: 2.4 },
    { kind: "trade", minutesAgo: 9, about: "jake", who: "noor", side: "back", shares: 2, price: 14.15, caption: "he lapped me. twice." },
    { kind: "trade", minutesAgo: 12, about: "jake", who: "maya", side: "back", shares: 5, price: 14.12, caption: "he actually did it" },
    { kind: "trade", minutesAgo: 48, about: ME, who: ME, side: "back", shares: 2, price: 12.31, caption: "I believe in me" },
    { kind: "trade", minutesAgo: at(0, 1, 25), about: "lexi", who: "noor", side: "out", shares: 2, price: 11.94 },
    { kind: "trade", minutesAgo: at(0, 2, 40), about: "jake", who: "priya", side: "back", shares: 3, price: 14.02, caption: "saw the medal, it's real" },
    { kind: "news", minutesAgo: at(0, 3, 10), about: "jake", headline: "{jake} SURGES AFTER LONG-DELAYED HALF MARATHON FINALLY SHIPS", status: "Confirmed by 2 friends", changePct: 10 },
    { kind: "trade", minutesAgo: at(0, 4, 30), about: "dev", who: "theo", side: "back", shares: 2, price: 9.08, caption: "buying the dip" },
    { kind: "chatter", minutesAgo: at(0, 5), about: "dev", text: "A retired dentist in Tampa dumped 40 shares of {dev} after mistaking it for a crypto coin.", changePct: -4.2 },
    { kind: "news", minutesAgo: at(0, 6), about: ME, headline: "{me} ARRIVES ON TIME, ANALYSTS SCRAMBLE FOR EXPLANATION", status: "Confirmed by 3 friends", changePct: 2 },
    { kind: "trade", minutesAgo: at(0, 8), about: "theo", who: "lexi", side: "out", shares: 3, price: 10.71, caption: "I was already at the restaurant" },
    { kind: "news", minutesAgo: at(0, 9), about: "theo", headline: "{theo} SLIDES AS BRUNCH IS SCRAPPED FOR THIRD STRAIGHT WEEK", status: "Confirmed by 2 friends", changePct: -6 },
    { kind: "news", minutesAgo: at(0, 14), about: "priya", headline: "{priya} CLIMBS ON SOLD-OUT DINNER FOR 14", status: "Confirmed by 4 friends", changePct: 5 },
    { kind: "trade", minutesAgo: at(0, 20), about: "maya", who: "dev", side: "back", shares: 1, price: 10.84 },
    { kind: "trade", minutesAgo: at(1, 2), about: "priya", who: ME, side: "back", shares: 3, price: 13.02, caption: "for the lasagna" },
    { kind: "trade", minutesAgo: at(3, 4), about: "lexi", who: ME, side: "out", shares: 4, price: 12.35 },
    { kind: "trade", minutesAgo: at(6), about: "jake", who: ME, side: "back", shares: 12, price: 11.2, caption: "he bought the shoes, it's happening" },
    { kind: "listed", minutesAgo: at(9), about: "noor" },
  ],
  notices: [
    { minutesAgo: at(0, 6), text: "Your news was confirmed by 3 friends. {me} moved up 2%." },
    { minutesAgo: at(2, 5), text: "Street chatter: a lighthouse keeper in Maine put his whole week on {me}." },
  ],
};

const groupTwo: ExchangePlan = {
  id: "group-2",
  name: "Group 2",
  members: [
    { id: ME, outline: [[at(12), 10], [at(7), 10.4], [at(3), 10.8], [at(1), 10.62], [0, 10.51]], hype: 1.03, market: 0.99, backers: 1 },
    {
      id: "sam",
      outline: [[at(14), 10], [at(7), 11.3], [at(1), 12], [at(0, 7, 5), 12.05], [at(0, 7), 13.2], [0, 13.3]],
      note: { minutesAgo: at(0, 7), text: "scored from midfield" },
      hype: 1.14,
      market: 1.0,
      backers: 4,
    },
    { id: "bea", outline: [[at(14), 10], [at(7), 12.8], [at(1), 14.5], [0, 14.9]], hype: 1.2, market: 1.02, backers: 5 },
    {
      id: "oscar",
      outline: [[at(14), 10], [at(7), 10.7], [at(1), 10.9], [at(0, 7, 35), 10.85], [at(0, 7, 30), 10.2], [0, 9.9]],
      note: { minutesAgo: at(0, 7, 30), text: "own goal, minute 3" },
      hype: 1.0,
      market: 0.97,
      backers: 1,
    },
    { id: "jake", outline: [[at(10), 10], [at(7), 10.9], [at(1), 11.2], [0, 11]], hype: 1.05, market: 0.99, backers: 2 },
    { id: "theo", outline: [[at(13), 10], [at(7), 10.1], [at(1), 10.2], [0, 10.3]], hype: 1.0, market: 1.01, backers: 1 },
  ],
  holdings: [
    { id: "bea", shares: 6, paid: 12.4 },
    { id: "oscar", shares: 3, paid: 10.6 },
  ],
  feedSeen: 10,
  feed: [
    { kind: "trade", minutesAgo: 5, about: "sam", who: "bea", side: "back", shares: 3, price: 13.28, caption: "midfield is close range now" },
    { kind: "trade", minutesAgo: 35, about: "bea", who: "sam", side: "back", shares: 4, price: 14.83, caption: "nothing gets past her" },
    { kind: "news", minutesAgo: at(0, 7), about: "sam", headline: "{sam} ROCKETS ON MIDFIELD GOAL, KEEPER DECLINES TO COMMENT", status: "Confirmed by 5 friends", changePct: 10 },
    { kind: "news", minutesAgo: at(0, 7, 30), about: "oscar", headline: "{oscar} TUMBLES AFTER SCORING FOR THE WRONG TEAM", status: "Confirmed by 4 friends", changePct: -6 },
    { kind: "trade", minutesAgo: at(0, 8, 10), about: "oscar", who: "theo", side: "out", shares: 2, price: 10.86 },
    { kind: "trade", minutesAgo: at(1, 6), about: "oscar", who: ME, side: "back", shares: 3, price: 10.6, caption: "redemption arc incoming" },
    { kind: "listed", minutesAgo: at(10), about: "jake" },
  ],
  notices: [],
};

/** Big price moves come from the price history itself, so they always match the charts. */
const movesIn = (members: Stock[]) => members.flatMap((s) => bigMoves(s.history).map((move) => ({ ...move, kind: "move" as const, about: s.id })));

function build(plan: ExchangePlan, me: Me): Exchange {
  // If the real person has the same ticker as a made-up one, the made-up one changes theirs.
  const tickerOf = (id: string) => {
    if (id === ME) return me.ticker;
    const { ticker } = people[id];
    return ticker === me.ticker ? `${ticker.slice(0, 4)}Z` : ticker;
  };
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (_, id) => `$${tickerOf(id)}`);
  const members = plan.members.map(({ id, outline, note, hype, market, backers }): Stock => {
    const history = fillHistory(`${plan.id}:${id}`, outline);
    const price = history[history.length - 1].price;
    const who = id === ME ? me : { ...people[id], avatar: { ...avatarFromSeed(people[id].ticker), ...people[id].avatar } };
    return { id, name: who.name, ticker: tickerOf(id), avatar: who.avatar, history, note, hype, backers, fundamentals: price / hype / market };
  });
  // On a tie, the move goes above the news that caused it.
  const feed = [...movesIn(members), ...plan.feed]
    .sort((a, b) => a.minutesAgo - b.minutesAgo)
    .map((item, i): FeedItem => {
      const key = `${plan.id}-${i}`;
      if (item.kind === "news") return { ...item, key, headline: fill(item.headline) };
      if (item.kind === "chatter") return { ...item, key, text: fill(item.text) };
      return { ...item, key };
    });
  return {
    id: plan.id,
    name: plan.name,
    members,
    chips: START_CHIPS - plan.holdings.reduce((spent, h) => spent + h.shares * h.paid, 0),
    holdings: plan.holdings,
    feed,
    feedSeen: feed.find((item) => item.minutesAgo >= plan.feedSeen)?.key ?? null,
    notices: plan.notices.map((n, i) => ({ ...n, key: `${plan.id}-${i}`, text: fill(n.text) })),
  };
}

export const sampleExchanges = (me: Me): Exchange[] => [groupOne, groupTwo].map((plan) => build(plan, me));
