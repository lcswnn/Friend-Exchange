import "server-only";
import { avatarFromSeed, avatarSchema } from "./avatar";
import { bigMoves, lastEvent, type Person, type Social, type Exchange, type FeedItem, type MyTrade, type Stock } from "./market";
import type { NewsState } from "./news-rules";
import type { PropDay, PropQuestion } from "./props";
import { createClient } from "./supabase/server";
import type { Teaser } from "./teaser";

type MemberRow = {
  id: string; name: string; ticker: string; avatar: unknown; listed: boolean; price: number; net_worth: number;
  halted_minutes: number | null; pile_on: boolean; frozen: boolean; captions_hidden: boolean; blocks_me: boolean; cooling: boolean; premium: number; volatility: number; backers: number; shares_out: number; badge: "first" | "last" | null;
  record: { week_hits: number; week: number; hits: number; total: number; streak: number };
  history: [minutesAgo: number, price: number][];
};
type FeedRow = { key: string; minutes_ago: number; about: string } & (
  | { kind: "trade"; who: string; side: "back" | "out"; shares: number; price: number; held: number | null; caption: string | null; /** Missing until 20261216000011_text_checks.sql has been run. */ caption_state?: "waiting" | "refused" | "unchecked" | null }
  | { kind: "chatter"; text: string; move: number; title: string; event: string }
  | { kind: "props"; hits: number; legs: number; move: number }
  | { kind: "season"; number: number; net_worth: number; last: string[] | null }
  | {
      kind: "news"; id: number; by: string; headline: string; direction: "up" | "down"; move: number; state: NewsState; open: boolean;
      confirms: number; caps: number; needed: number; my_vote: "confirm" | "cap" | null; can_vote: boolean; statement: string | null; poster_shares: number | null;
    }
  | { kind: "listed"; back: boolean }
  | { kind: "delisted" }
);
/** Chatter notices from before there were other kinds don't say what they are. */
type NoticeRow = { key: string; minutes_ago: number; read: boolean } & ({ kind?: undefined; text: string; move: number; title?: string } | { kind: "pile_on" } | { kind: "left"; chips: number } | { kind: "news" | "sec"; text: string });
type ExchangeRow = {
  id: string; name: string; code: string; /** Missing until 20261217000004_your_exchanges.sql has been run. */ owned?: boolean; chips: number; feed_seen: number;
  members: MemberRow[]; holdings: Exchange["holdings"]; feed: FeedRow[];
  realized: number;
  my_trades: {
    key: string; about: string; side: "back" | "out"; shares: number; chips: number; fee: number; avg_price: number;
    price_before: number | null; price_after: number | null; impact: number | null; realized: number | null; minutes_ago: number;
  }[];
  notices: NoticeRow[];
  blocked: string[];
  riding: number; opens_in: number | null; open_hour: number; close_hour: number;
  season: { number: number; ends_in: number };
  seasons: { number: number; minutes_ago: number; results: { id: string; net_worth: number; badge: "first" | "last" }[] }[];
  props: {
    day: string; today: boolean; locks_in: number | null; questions: PropQuestion[];
    slip: { stake: number; settled: boolean; legs: number | null; hits: number | null; paid: number | null; move: number | null } | null;
  }[];
};

/** Every exchange the signed-in person is in, newest first. `me` is their account id. */
export async function loadMarket(): Promise<{ me: string; exchanges: Exchange[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_market").returns<{ me: string; exchanges: ExchangeRow[] }>();
  if (error || !data || !("exchanges" in data)) throw new Error(`Couldn't load the market: ${error?.message}`);
  return { me: data.me, exchanges: data.exchanges.map(readExchange) };
}

type PersonRow = Omit<Person, "avatar"> & { avatar: unknown };
type SocialRow = {
  friends: PersonRow[]; asks: (PersonRow & { minutes_ago: number })[]; asked: string[];
  invites: { exchange: string; name: string; people: number; from: PersonRow; minutes_ago: number }[]; invited: Social["invited"];
};

const readPerson = ({ id, name, ticker, avatar }: PersonRow): Person => ({ id, name, ticker, avatar: avatarSchema.safeParse(avatar).data ?? avatarFromSeed(ticker) });

/** Your friends and requests. The market works without them, so if they don't load, the page still does. */
export async function loadSocial(): Promise<Social> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_friends");
  if (error || !data) {
    console.error(`[friends] load: ${error?.message}`);
    return { friends: [], asks: [], asked: [], invites: [], invited: [] };
  }
  const row = data as SocialRow;
  return {
    friends: row.friends.map(readPerson),
    asks: row.asks.map((a) => ({ ...readPerson(a), minutesAgo: a.minutes_ago })),
    asked: row.asked,
    invites: row.invites.map(({ minutes_ago, from, ...i }) => ({ ...i, from: readPerson(from), minutesAgo: minutes_ago })),
    invited: row.invited,
  };
}

/** Anyone on Mutuals whose ticker starts with this. */
export async function loadPeople(ticker: string): Promise<Person[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("find_people", { p_ticker: ticker });
  if (error) console.error(`[friends] search: ${error.message}`);
  return ((data ?? []) as PersonRow[]).map(readPerson);
}

function readExchange(row: ExchangeRow): Exchange {
  const members = row.members.map(readMember);
  const moves = members.filter((s) => s.listed).flatMap((s) => bigMoves(s.history).map((move, i): FeedItem => ({ ...move, kind: "move", key: `move-${s.id}-${i}`, about: s.id })));
  // On a tie, the move goes above the trade that caused it.
  const feed = [...moves, ...row.feed.map(readFeedItem)].sort((a, b) => a.minutesAgo - b.minutesAgo);
  return {
    id: row.id, name: row.name, code: row.code, owned: row.owned ?? false, chips: row.chips, holdings: row.holdings, feed, feedSeen: row.feed_seen,
    realized: row.realized,
    myTrades: row.my_trades.map(({ avg_price, price_before, price_after, minutes_ago, ...t }): MyTrade => ({ ...t, avgPrice: avg_price, priceBefore: price_before, priceAfter: price_after, minutesAgo: minutes_ago })),
    members: members.map((s) => ({ ...s, note: lastEvent(s.id, feed) })),
    notices: row.notices.map((n) => {
      const notice = { key: n.key, minutesAgo: n.minutes_ago, read: n.read };
      if (n.kind === "pile_on") return { ...notice, kind: n.kind };
      if (n.kind === "left") return { ...notice, kind: n.kind, chips: n.chips };
      return n.kind ? { ...notice, kind: n.kind, text: n.text } : { ...notice, kind: "chatter", text: n.text, changePct: n.move * 100, title: n.title };
    }),
    blocked: row.blocked,
    riding: row.riding, opensIn: row.opens_in, openHour: row.open_hour, closeHour: row.close_hour,
    season: { number: row.season.number, endsIn: row.season.ends_in },
    seasons: row.seasons.map((s) => ({ number: s.number, minutesAgo: s.minutes_ago, results: s.results.map((r) => ({ id: r.id, netWorth: r.net_worth, badge: r.badge })) })),
    props: row.props.map(({ locks_in, slip, ...d }): PropDay => ({
      ...d, locksIn: locks_in, slip: slip && { stake: slip.stake, settled: slip.settled, legs: slip.legs, hits: slip.hits, paid: slip.paid, movePct: slip.move === null ? null : slip.move * 100 },
    })),
  };
}

function readMember({ net_worth, halted_minutes, history, avatar: saved, ...row }: MemberRow): Stock {
  const avatar = avatarSchema.safeParse(saved);
  return {
    id: row.id,
    name: row.name,
    ticker: row.ticker,
    avatar: avatar.success ? avatar.data : avatarFromSeed(row.ticker),
    listed: row.listed,
    backers: row.backers,
    sharesOut: row.shares_out,
    record: { weekHits: row.record.week_hits, week: row.record.week, hits: row.record.hits, total: row.record.total, streak: row.record.streak },
    badge: row.badge,
    netWorth: net_worth,
    haltedMinutes: halted_minutes,
    pileOn: row.pile_on,
    frozen: row.frozen,
    captionsHidden: row.captions_hidden,
    blocksMe: row.blocks_me,
    cooling: row.cooling,
    premium: row.premium,
    volatility: row.volatility,
    history: history.map(([minutesAgo, price]) => ({ minutesAgo, price })),
  };
}

function readFeedItem({ minutes_ago, ...row }: FeedRow): FeedItem {
  const item = { ...row, minutesAgo: minutes_ago };
  if (item.kind === "trade") {
    const { caption, caption_state, held, ...trade } = item;
    return { ...trade, held: held ?? undefined, caption: caption ?? undefined, captionState: caption_state ?? undefined };
  }
  if (item.kind === "news") {
    const { move, my_vote, can_vote, statement, poster_shares, ...news } = item;
    return { ...news, changePct: move * 100, myVote: my_vote, canVote: can_vote, statement: statement ?? undefined, invested: poster_shares === null ? undefined : poster_shares > 0 };
  }
  if (item.kind === "season") return { ...item, netWorth: item.net_worth, last: item.last ?? [] };
  if (item.kind === "chatter" || item.kind === "props") return { ...item, changePct: item.move * 100 };
  return item;
}

type TeaserRow = Omit<Teaser, "members"> & { members: { ticker: string; avatar: unknown; price: number; /** Missing until 20261216000009_link_preview.sql has been run. */ change?: number }[] };

/** What anyone with an invite link can see. Null if the link is wrong. */
export async function loadTeaser(code: string): Promise<Teaser | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("exchange_teaser", { p_code: code });
  if (error) throw new Error(`Couldn't load the invite: ${error.message}`);
  const row = data as TeaserRow | null;
  return row && { ...row, members: row.members.map(({ change = 0, avatar, ...m }) => ({ ...m, avatar: avatarSchema.safeParse(avatar).data ?? avatarFromSeed(m.ticker), changePct: change * 100 })) };
}
