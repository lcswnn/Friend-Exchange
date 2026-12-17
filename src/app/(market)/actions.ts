"use server";
import { refresh, revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { FormState } from "@/app/(account)/actions";
import { aiIsOn } from "@/lib/ai";
import { CAPTION_MAX, EXCHANGE_COOKIE, JOINING_COOKIE, exchangeNameSchema, inviteCodeSchema, REPORT_REASONS, orderSchema, reportSchema, type Order, type ReportReason } from "@/lib/exchange-rules";
import { loadPeople } from "@/lib/load-market";
import type { Person } from "@/lib/market";
import { allowsReply, sizeUp } from "@/lib/news-desk";
import { STATEMENT_MAX, newsSchema } from "@/lib/news-rules";
import { priceRules } from "@/lib/price-rules";
import { picksSchema } from "@/lib/props";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { checkExchangeName, checkReason } from "@/lib/text-check";

const OOPS = "Something went wrong on our side. Try again in a moment.";
const TOO_MANY = "You're in 20 exchanges already, which is the limit.";

const cookieFor = (maxAge: number) => ({ sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge }) as const;

/** Goes to a page with this exchange on screen. */
async function openExchange(id: string, page: "/home" | "/exchange"): Promise<never> {
  (await cookies()).set(EXCHANGE_COOKIE, id, cookieFor(60 * 60 * 24 * 365));
  // The browser may still have pages from before they were in this exchange.
  revalidatePath("/", "layout");
  redirect(page);
}

export async function createExchange(_: FormState, form: FormData): Promise<FormState> {
  const name = exchangeNameSchema.safeParse(form.get("name"));
  if (!name.success) return { fields: { name: name.error.issues[0].message } };
  const supabase = await createClient();
  const allowed = await checkExchangeName(supabase, name.data);
  if (allowed === "too_many_tries") return { error: "That's enough tries for one day. Try again tomorrow." };
  if (!allowed) return { fields: { name: "That name's off the exchange. Try another." } };
  const { data, error } = await supabase.rpc("create_exchange", { p_name: name.data, p_time_zone: String(form.get("timeZone") ?? "") });
  if (data?.status === "ok") return openExchange(data.id, "/exchange");
  if (data?.status === "blocked_name") return { fields: { name: "That name's off the exchange. Try another." } };
  if (data?.status === "invalid_name") return { fields: { name: "That name won't work. Try another." } };
  if (data?.status === "too_many") return { error: TOO_MANY };
  console.error(`[market] create: ${error?.message ?? data?.status}`);
  return { error: OOPS };
}

/** For whoever made the exchange. Runs the same checks on the name as when they made it. */
export async function renameExchange(exchange: string, raw: string): Promise<FormState> {
  const name = exchangeNameSchema.safeParse(raw);
  if (!name.success) return { error: name.error.issues[0].message };
  const supabase = await createClient();
  const allowed = await checkExchangeName(supabase, name.data);
  if (allowed === "too_many_tries") return { error: "That's enough tries for one day. Try again tomorrow." };
  if (!allowed) return { error: "That name's off the exchange. Try another." };
  const { data, error } = await supabase.rpc("rename_exchange", { p_exchange: exchange, p_name: name.data });
  if (data === "ok") {
    refresh();
    return {};
  }
  if (data === "blocked_name") return { error: "That name's off the exchange. Try another." };
  if (data === "invalid_name") return { error: "That name won't work. Try another." };
  if (data === "not_owner") return { error: "Only the person who made it can do that." };
  console.error(`[market] rename: ${error?.message ?? data}`);
  return { error: OOPS };
}

/** For whoever made the exchange. Deletes it for everyone in it, for good. */
export async function deleteExchange(exchange: string, ticker: string): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_exchange", { p_exchange: exchange, p_ticker: ticker });
  if (data === "ok") {
    // The browser may still have pages that show it.
    revalidatePath("/", "layout");
    return {};
  }
  if (data === "wrong_ticker") return { error: "That's not your ticker." };
  if (data === "not_owner") return { error: "Only the person who made it can do that." };
  console.error(`[market] delete: ${error?.message ?? data}`);
  return { error: OOPS };
}

/** Keeps an invite while someone signs up or logs in, then sends them back to it. */
export async function keepInvite(code: string, goTo: "/signup" | "/login" | "/welcome") {
  const parsed = inviteCodeSchema.safeParse(code);
  if (parsed.success) (await cookies()).set(JOINING_COOKIE, parsed.data, { ...cookieFor(60 * 60 * 24), httpOnly: true });
  redirect(goTo);
}

export async function joinExchange(code: string): Promise<FormState> {
  const supabase = await createClient();
  return finishJoining(await supabase.rpc("join_exchange", { p_code: code }));
}

async function finishJoining({ data, error }: { data: { status: string; id: string } | null; error: { message: string } | null }): Promise<FormState> {
  if (data?.status === "ok") {
    (await cookies()).delete(JOINING_COOKIE);
    return openExchange(data.id, "/home");
  }
  if (data?.status === "full") return { error: `This exchange is full. ${priceRules.maxMembers} people is the limit.` };
  if (data?.status === "too_many") return { error: TOO_MANY };
  if (data?.status === "not_found") return { error: "This invite doesn't work any more. Ask for a new one." };
  console.error(`[market] join: ${error?.message ?? data?.status}`);
  return { error: OOPS };
}

/** An estimate, worked out by the database from the pool as it is right now. The trade works it out again when it happens. */
export type Quote = {
  /** What the order costs (backing) or pays (backing out) in all, fee included. Null if the pool can't fill it. */
  chips: number | null;
  /** The fee in that, and the average price per share before it. */
  fee: number | null;
  avgPrice: number | null;
  /** The market price now, and after this order. impact is the change: 0.02 is up 2%. */
  priceBefore: number;
  priceAfter: number | null;
  impact: number | null;
  /** The biggest order you could make, the shares you have, and your chips. */
  max: number;
  held: number;
  cash: number;
};

/** What an order would cost or pay right now. Null if there's no answer. */
export async function getQuote(raw: Order): Promise<Quote | null> {
  const order = orderSchema.safeParse(raw);
  if (!order.success) return null;
  const supabase = await createClient();
  const { exchange, person, side, shares } = order.data;
  const { data } = await supabase.rpc("trade_quote", { p_exchange: exchange, p_person: person, p_side: side, p_shares: shares });
  if (data?.status !== "ok") return null;
  return {
    chips: data.chips, fee: data.fee, avgPrice: data.avg_price, priceBefore: data.price_before, priceAfter: data.price_after, impact: data.impact,
    max: data.max, held: data.held, cash: data.cash,
  };
}

/** How a trade actually filled. */
export type Filled = {
  /** Shares traded, and the shares you have now. */
  traded: number; shares: number;
  chips: number; fee: number; avgPrice: number; priceBefore: number; priceAfter: number; impact: number;
  realized: number | null; cash: number;
};

/** A stock's real price history over a range: [minutes ago, price] from oldest to newest. Null if it couldn't be read. */
export async function getHistory(exchange: string, person: string, days: number | null): Promise<[number, number][] | null> {
  const ids = z.object({ exchange: z.uuid(), person: z.uuid(), days: z.int().min(1).max(3650).nullable() }).safeParse({ exchange, person, days });
  if (!ids.success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("price_history", { p_exchange: exchange, p_person: person, p_days: days });
  if (error) console.error(`[market] history: ${error.message}`);
  return Array.isArray(data) ? data : null;
}

const refusals: Record<string, string> = {
  own_stock: "You can't back yourself. Only your friends can.",
  no_chips: "You don't have enough chips for that.",
  too_big: "That's more than the market can fill at once. Try fewer shares.",
  closed: "Trading just closed for the day.",
  no_shares: "You don't have that many shares.",
  price_moved: "The price moved more than 2% since your estimate, so nothing was traded. Check the new estimate and try again.",
  blocked: "You can't trade them.",
  frozen: "They just froze trading on their stock.",
  halted: "Trading just paused after a big swing.",
  not_listed: "They just took themselves off the exchange.",
  blocked_caption: "That reason's off the exchange. Try another.",
  invalid_caption: `Keep the reason to ${CAPTION_MAX} characters.`,
};

/** shown: the estimated total the person agreed to. key: a fresh id for this order, the same on a retry, so it can't trade twice. */
export async function placeTrade(raw: Order & { caption: string; shown: number; key: string }): Promise<{ error: string } | Filled> {
  const order = orderSchema.extend({ caption: z.string().max(1_000), shown: z.number(), key: z.uuid() }).safeParse(raw);
  if (!order.success) return { error: OOPS };
  const supabase = await createClient();
  const { exchange, person, side, shares, caption, shown, key } = order.data;
  const { data, error } = await supabase.rpc("trade", {
    p_exchange: exchange, p_person: person, p_side: side, p_shares: shares, p_caption: aiIsOn() ? caption : "", p_shown: shown, p_key: key,
  });
  if (data?.status === "ok") {
    // The trade is done. Friends see the reason once the AI has passed it, so nobody waits for that here.
    if (data.check) after(() => settleReason(supabase, data.check));
    refresh();
    return {
      traded: data.traded, shares: data.shares, chips: data.chips, fee: data.fee, avgPrice: data.avg_price, priceBefore: data.price_before,
      priceAfter: data.price_after, impact: data.impact, realized: data.realized, cash: data.cash,
    };
  }
  if (data && refusals[data.status]) {
    refresh();
    return { error: refusals[data.status] };
  }
  console.error(`[market] trade: ${error?.message ?? data?.status}`);
  return { error: OOPS };
}

async function settleReason(supabase: SupabaseClient, { trade, caption }: { trade: number; caption: string }) {
  const verdict = await checkReason(supabase, caption);
  const { data, error } = await createAdminClient().rpc("finish_caption", { p_trade: trade, p_verdict: verdict });
  if (data !== "ok") console.error(`[market] reason: ${error?.message ?? data}`);
}

const pickRefusals: Record<string, string> = {
  locked: "Picks just locked for today.",
  no_chips: "You don't have enough chips for that.",
  invalid: "Today's questions just changed. Take another look.",
};

/** Sets your props for the day, replacing any you had. No picks takes your bets back. */
export async function placePicks(raw: z.input<typeof picksSchema>): Promise<FormState> {
  const bet = picksSchema.safeParse(raw);
  if (!bet.success) return { error: OOPS };
  const supabase = await createClient();
  const { exchange, day, picks, stake } = bet.data;
  const { data, error } = await supabase.rpc("place_picks", { p_exchange: exchange, p_day: day, p_picks: picks, p_stake: stake });
  if (data === "ok" || pickRefusals[data]) refresh();
  if (data === "ok") return {};
  if (pickRefusals[data]) return { error: pickRefusals[data] };
  console.error(`[props] place: ${error?.message ?? data}`);
  return { error: OOPS };
}

/** Runs one of the functions that change something about your own stock. */
async function changeMyStock(name: "set_listed" | "set_frozen" | "set_captions_hidden" | "set_blocked", args: Record<string, unknown>): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  if (data === "ok") {
    refresh();
    return {};
  }
  console.error(`[market] ${name}: ${error?.message ?? data}`);
  return { error: OOPS };
}

/** Takes your stock off an exchange, or puts it back. */
export async function setListed(exchange: string, listed: boolean) {
  return changeMyStock("set_listed", { p_exchange: exchange, p_listed: listed });
}

/** Stops or restarts all trading on your stock. */
export async function setFrozen(exchange: string, frozen: boolean) {
  return changeMyStock("set_frozen", { p_exchange: exchange, p_frozen: frozen });
}

/** Hides or shows the reasons people write when they trade your stock. */
export async function setCaptionsHidden(exchange: string, hidden: boolean) {
  return changeMyStock("set_captions_hidden", { p_exchange: exchange, p_hidden: hidden });
}

/** Stops someone from trading your stock, or lets them again. */
export async function setBlocked(exchange: string, person: string, blocked: boolean) {
  return changeMyStock("set_blocked", { p_exchange: exchange, p_person: person, p_blocked: blocked });
}

/** Tells the app's owner about a person, or something they wrote. */
export async function report(raw: z.input<typeof reportSchema>): Promise<FormState> {
  const parsed = reportSchema.safeParse(raw);
  if (!parsed.success) return { error: OOPS };
  const supabase = await createClient();
  const { exchange, person, trade, reason } = parsed.data;
  const { data, error } = await supabase.rpc("report", { p_exchange: exchange, p_person: person, p_trade: trade, p_reason: reason });
  if (data === "ok") return {};
  console.error(`[market] report: ${error?.message ?? data}`);
  return { error: OOPS };
}

const newsRefusals: Record<string, string> = {
  not_listed: "They're not on the exchange right now.",
  blocked: "You can't post gossip about them.",
  frozen: "Their stock is frozen, so there's no gossip about them right now.",
  invalid_body: "That won't work. Try writing it another way.",
  blocked_body: "This one's off the exchange.",
  own_news: "You can't post gossip about yourself. That's what friends are for.",
  gossip_limit: "That's your gossip for today. Come back tomorrow.",
  too_many_tries: "That's enough gossip for one day. Try again tomorrow.",
  closed: "The news desk is closed for today. Try again tomorrow.",
  sensitive: "This one's off the exchange.",
  not_news: "That doesn't sound like gossip. Say something they did.",
};
const NO_ANSWER = "The news desk didn't answer. Try again in a moment.";

/** Posts gossip about a friend. The AI sorts it and writes the headline, and the database moves the price. */
export async function postNews(raw: z.input<typeof newsSchema>): Promise<FormState> {
  const post = newsSchema.safeParse(raw);
  if (!post.success) return { fields: { body: post.error.issues[0].message } };
  if (!aiIsOn()) return { error: "Gossip isn't switched on yet." };
  const supabase = await createClient();
  const { exchange, person, body } = post.data;
  // Acts as the person, so the database decides whether they're allowed, and how many they have left, before the AI costs anything.
  const { data: begun, error } = await supabase.rpc("begin_news", { p_exchange: exchange, p_person: person, p_body: body });
  if (begun && newsRefusals[begun.status]) return { error: newsRefusals[begun.status] };
  if (begun?.status !== "ok") {
    console.error(`[news] begin: ${error?.message ?? begun?.status}`);
    return { error: OOPS };
  }
  const answer = await sizeUp({ name: begun.name, ticker: begun.ticker, body: begun.body });
  const ok = answer.verdict === "ok" ? answer : null;
  const { data: done, error: failed } = await createAdminClient().rpc("finish_news", {
    p_news: begun.id, p_verdict: answer.verdict, p_category: ok?.category ?? null, p_tier: ok?.tier ?? null, p_direction: ok?.direction ?? null, p_headline: ok?.headline ?? null,
  });
  if (done === "ok") {
    refresh();
    return { notice: `It's out: ${ok!.headline}` };
  }
  if (done === "failed") return { error: NO_ANSWER };
  if (newsRefusals[done]) return { error: newsRefusals[done] };
  console.error(`[news] finish: ${failed?.message ?? done}`);
  return { error: OOPS };
}

/** Confirms news, or calls cap on it. */
export async function voteOnNews(news: number, vote: "confirm" | "cap"): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("vote_news", { p_news: news, p_vote: vote });
  if (data === "ok" || data === "confirmed" || data === "reversed" || data === "closed") {
    refresh();
    return data === "closed" ? { error: "Voting just closed on that." } : {};
  }
  console.error(`[news] vote: ${error?.message ?? data}`);
  return { error: OOPS };
}

/** The subject's one reply to news about them. */
export async function replyToNews(news: number, raw: string): Promise<FormState> {
  const text = z.string().trim().min(1).max(STATEMENT_MAX).safeParse(raw);
  if (!text.success) return { error: `Type a reply of up to ${STATEMENT_MAX} characters.` };
  if (!aiIsOn()) return { error: "Gossip isn't switched on yet." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims.sub) return { error: OOPS };
  // Also checks that the news is about them, and that they have tries left, before the AI costs anything.
  const { data: begun, error } = await supabase.rpc("begin_reply", { p_news: news });
  if (begun?.status !== "ok") {
    if (error) console.error(`[news] reply: ${error.message}`);
    return { error: newsRefusals[begun?.status] ?? "You can't reply to that." };
  }
  const allowed = await allowsReply(begun.headline, text.data);
  if (allowed === null) return { error: NO_ANSWER };
  if (!allowed) return { error: "This one's off the exchange." };
  const { data: done, error: failed } = await createAdminClient().rpc("save_statement", { p_account: auth.claims.sub, p_news: news, p_text: text.data });
  if (done === "ok") {
    refresh();
    return {};
  }
  if (done === "blocked") return { error: "This one's off the exchange." };
  console.error(`[news] save reply: ${failed?.message ?? done}`);
  return { error: OOPS };
}

/** Tells the app's owner about a piece of news. */
export async function reportNews(news: number, reason: ReportReason): Promise<FormState> {
  if (!(reason in REPORT_REASONS)) return { error: OOPS };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_news", { p_news: news, p_reason: reason });
  if (data === "ok") return {};
  console.error(`[news] report: ${error?.message ?? data}`);
  return { error: OOPS };
}

/** Anyone on Mutuals whose ticker starts with this. */
export async function findPeople(ticker: string): Promise<Person[]> {
  const q = z.string().max(20).safeParse(ticker);
  return q.success ? loadPeople(q.data) : [];
}

const friendRefusals: Record<string, string> = {
  too_many: "That's a lot of requests for one day. Try again tomorrow.",
  not_friends: "You two aren't friends any more.",
  full: `This exchange is full. ${priceRules.maxMembers} people is the limit.`,
};

async function changeFriends(name: "ask_friend" | "answer_friend" | "remove_friend" | "invite_friend", args: Record<string, unknown>): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    console.error(`[friends] ${name}: ${error.message}`);
    return { error: OOPS };
  }
  // Even when it's refused, the page is out of date, such as when they just deleted their account.
  refresh();
  return friendRefusals[data] ? { error: friendRefusals[data] } : {};
}

/** Asks someone to be friends. If they'd already asked you, you're friends right away. */
export async function askFriend(person: string) {
  return changeFriends("ask_friend", { p_person: person });
}

export async function answerFriend(person: string, yes: boolean) {
  return changeFriends("answer_friend", { p_person: person, p_yes: yes });
}

export async function removeFriend(person: string) {
  return changeFriends("remove_friend", { p_person: person });
}

export async function inviteFriend(exchange: string, person: string) {
  return changeFriends("invite_friend", { p_exchange: exchange, p_person: person });
}

/** Joins the exchange a friend invited you to, or turns it down. */
export async function answerInvite(exchange: string, yes: boolean): Promise<FormState> {
  const supabase = await createClient();
  const answer = await supabase.rpc("answer_invite", { p_exchange: exchange, p_yes: yes });
  if (yes) return finishJoining(answer);
  if (answer.error) {
    console.error(`[friends] answer invite: ${answer.error.message}`);
    return { error: OOPS };
  }
  refresh();
  return {};
}

export async function markNoticesRead(exchange: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_notices_read", { p_exchange: exchange });
  if (error) console.error(`[market] mark notices read: ${error.message}`);
}

export async function markFeedRead(exchange: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_feed_read", { p_exchange: exchange });
  if (error) console.error(`[market] mark feed read: ${error.message}`);
}
