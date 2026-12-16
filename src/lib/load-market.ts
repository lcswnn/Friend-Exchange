import "server-only";
import { avatarFromSeed, avatarSchema } from "./avatar";
import { bigMoves, lastChatter, type Exchange, type FeedItem, type Stock } from "./market";
import { createClient } from "./supabase/server";

type MemberRow = {
  id: string; name: string; ticker: string; avatar: unknown; listed: boolean; price: number; net_worth: number;
  halted_minutes: number | null; cooling: boolean; backers: number; history: [minutesAgo: number, price: number][];
};
type FeedRow = { key: string; minutes_ago: number; about: string } & (
  | { kind: "trade"; who: string; side: "back" | "out"; shares: number; price: number; caption: string | null }
  | { kind: "chatter"; text: string; move: number }
  | { kind: "listed"; back: boolean }
  | { kind: "delisted" }
);
type ExchangeRow = {
  id: string; name: string; code: string; chips: number; feed_seen: number;
  members: MemberRow[]; holdings: Exchange["holdings"]; feed: FeedRow[];
  notices: { key: string; minutes_ago: number; text: string; move: number; read: boolean }[];
};

/** Every exchange the signed-in person is in, newest first. `me` is their account id. */
export async function loadMarket(): Promise<{ me: string; exchanges: Exchange[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_market").returns<{ me: string; exchanges: ExchangeRow[] }>();
  if (error || !data || !("exchanges" in data)) throw new Error(`Couldn't load the market: ${error?.message}`);
  return { me: data.me, exchanges: data.exchanges.map(readExchange) };
}

function readExchange(row: ExchangeRow): Exchange {
  const members = row.members.map(readMember);
  const moves = members.filter((s) => s.listed).flatMap((s) => bigMoves(s.history).map((move, i): FeedItem => ({ ...move, kind: "move", key: `move-${s.id}-${i}`, about: s.id })));
  // On a tie, the move goes above the trade that caused it.
  const feed = [...moves, ...row.feed.map(readFeedItem)].sort((a, b) => a.minutesAgo - b.minutesAgo);
  return {
    id: row.id, name: row.name, code: row.code, chips: row.chips, holdings: row.holdings, feed, feedSeen: row.feed_seen,
    members: members.map((s) => {
      const chatter = lastChatter(s.id, feed);
      return chatter ? { ...s, note: { minutesAgo: chatter.minutesAgo, text: "Street chatter" } } : s;
    }),
    notices: row.notices.map(({ minutes_ago, move, ...notice }) => ({ ...notice, minutesAgo: minutes_ago, changePct: move * 100 })),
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
    netWorth: net_worth,
    haltedMinutes: halted_minutes,
    cooling: row.cooling,
    history: history.map(([minutesAgo, price]) => ({ minutesAgo, price })),
  };
}

function readFeedItem({ minutes_ago, ...row }: FeedRow): FeedItem {
  const item = { ...row, minutesAgo: minutes_ago };
  if (item.kind === "trade") return { ...item, caption: item.caption ?? undefined };
  if (item.kind === "chatter") return { ...item, changePct: item.move * 100 };
  return item;
}

export type Teaser = { name: string; full: boolean; joined: boolean; members: { ticker: string; avatar: ReturnType<typeof avatarFromSeed>; price: number }[] };

/** What anyone with an invite link can see. Null if the link is wrong. */
export async function loadTeaser(code: string): Promise<Teaser | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("exchange_teaser", { p_code: code });
  if (error) throw new Error(`Couldn't load the invite: ${error.message}`);
  const row = data as (Omit<Teaser, "members"> & { members: { ticker: string; avatar: unknown; price: number }[] }) | null;
  return row && { ...row, members: row.members.map((m) => ({ ...m, avatar: avatarSchema.safeParse(m.avatar).data ?? avatarFromSeed(m.ticker) })) };
}
