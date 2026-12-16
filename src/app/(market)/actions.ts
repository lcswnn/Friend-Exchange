"use server";
import { refresh, revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/(account)/actions";
import { CAPTION_MAX, EXCHANGE_COOKIE, JOINING_COOKIE, exchangeNameSchema, inviteCodeSchema, orderSchema, reportSchema, type Order } from "@/lib/exchange-rules";
import { priceRules } from "@/lib/price-rules";
import { createClient } from "@/lib/supabase/server";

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
  const { data, error } = await supabase.rpc("create_exchange", { p_name: name.data, p_time_zone: String(form.get("timeZone") ?? "") });
  if (data?.status === "ok") return openExchange(data.id, "/exchange");
  if (data?.status === "blocked_name") return { fields: { name: "That name's off the exchange. Try another." } };
  if (data?.status === "invalid_name") return { fields: { name: "That name won't work. Try another." } };
  if (data?.status === "too_many") return { error: TOO_MANY };
  console.error(`[market] create: ${error?.message ?? data?.status}`);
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
  const { data, error } = await supabase.rpc("join_exchange", { p_code: code });
  if (data?.status === "ok") {
    (await cookies()).delete(JOINING_COOKIE);
    return openExchange(data.id, "/home");
  }
  if (data?.status === "full") return { error: `This exchange is full. ${priceRules.maxMembers} people is the limit.` };
  if (data?.status === "too_many") return { error: TOO_MANY };
  if (data?.status === "not_found") return { error: "This link doesn't work any more. Ask for a new one." };
  console.error(`[market] join: ${error?.message ?? data?.status}`);
  return { error: OOPS };
}

export type Quote = { /** What the order costs or pays. */ chips: number; priceAfter: number; /** The biggest order you could make. */ max: number };

/** What an order would cost or pay right now. Null if there's no answer. */
export async function getQuote(raw: Order): Promise<Quote | null> {
  const order = orderSchema.safeParse(raw);
  if (!order.success) return null;
  const supabase = await createClient();
  const { exchange, person, side, shares } = order.data;
  const { data } = await supabase.rpc("trade_quote", { p_exchange: exchange, p_person: person, p_side: side, p_shares: shares });
  return data?.status === "ok" ? { chips: data.chips, priceAfter: data.price_after, max: data.max } : null;
}

const refusals: Record<string, string> = {
  own_stock: "You can't back yourself. Only your friends can.",
  no_chips: "You don't have enough chips for that.",
  no_shares: "You don't have that many shares.",
  price_moved: "The price just moved. Check the new one and try again.",
  blocked: "You can't trade them.",
  frozen: "They just froze trading on their stock.",
  halted: "Trading just paused after a big swing.",
  not_listed: "They just took themselves off the exchange.",
  blocked_caption: "That reason's off the exchange. Try another.",
  invalid_caption: `Keep the reason to ${CAPTION_MAX} characters.`,
};

/** shown: the quoted chips the person agreed to. */
export async function placeTrade(raw: Order & { caption: string; shown: number }): Promise<{ error: string } | { chips: number; shares: number }> {
  const order = orderSchema.extend({ caption: z.string().max(1_000), shown: z.number() }).safeParse(raw);
  if (!order.success) return { error: OOPS };
  const supabase = await createClient();
  const { exchange, person, side, shares, caption, shown } = order.data;
  const { data, error } = await supabase.rpc("trade", { p_exchange: exchange, p_person: person, p_side: side, p_shares: shares, p_caption: caption, p_shown: shown });
  if (data?.status === "ok") {
    refresh();
    return { chips: data.chips, shares: data.shares };
  }
  if (data && refusals[data.status]) {
    refresh();
    return { error: refusals[data.status] };
  }
  console.error(`[market] trade: ${error?.message ?? data?.status}`);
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
