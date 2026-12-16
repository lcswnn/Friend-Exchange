"use server";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { AuthError, SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { findViewer } from "@/lib/account";
import { TICKER_WAIT_DAYS, codeSchema, emailSchema, nameSchema, passwordSchema, tickerSchema } from "@/lib/account-rules";
import { avatarSchema } from "@/lib/avatar";
import { EXCHANGE_COOKIE, JOINING_COOKIE, invitePath } from "@/lib/exchange-rules";
import { pendingEmail, type PendingFor } from "@/lib/pending-email";
import { READY_COOKIE } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";
import { checkAccount } from "@/lib/text-check";

export type FormState = {
  /** About the whole form. */
  error?: string;
  /** About one field, by name. */
  fields?: Record<string, string | undefined>;
  notice?: string;
  /** Where the browser should go next. */
  next?: string;
};

const OOPS = "Something went wrong on our side. Try again in a moment.";
const SLOW_DOWN = "Too many tries in a row. Wait a minute, then try again.";
const BAD_CODE = "That code is wrong or has expired. Check it, or send a new one.";
const START_OVER = "That took a while, so we lost your place. Start again from the beginning.";

const TOO_MANY_CHECKS = "That's enough tries for one day. Try again tomorrow.";

const isRateLimit = (e: AuthError) => e.status === 429 || Boolean(e.code?.endsWith("rate_limit"));

function explain(e: AuthError, where: string): FormState {
  if (isRateLimit(e)) return { error: SLOW_DOWN };
  if (e.code === "weak_password") return { fields: { password: "That password is too easy to guess. Try a longer one." } };
  console.error(`[account] ${where}: ${e.code ?? e.status ?? ""} ${e.message}`);
  return { error: OOPS };
}

/** Parses form data, or returns one message per field. */
function read<T extends z.ZodObject>(schema: T, form: FormData) {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (parsed.success) return { ok: true as const, data: parsed.data };
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) fields[String(issue.path[0])] ??= issue.message;
  return { ok: false as const, state: { fields } satisfies FormState };
}

async function setPendingEmail(purpose: PendingFor, email: string) {
  (await cookies()).set(pendingEmail[purpose], email, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60,
    path: "/",
  });
}

async function clearPendingEmail(purpose: PendingFor) {
  (await cookies()).delete(pendingEmail[purpose]);
}

/** Home, or back to the invite they opened before signing in. */
async function firstPage() {
  const code = (await cookies()).get(JOINING_COOKIE)?.value;
  return code ? invitePath(encodeURIComponent(code)) : "/home";
}

async function goToTheirPage(supabase: SupabaseClient): Promise<never> {
  const { viewer } = await findViewer(supabase);
  redirect(viewer === "ready" ? await firstPage() : viewer === "needs-ticker" ? "/welcome" : "/login");
}

/**
 * Sets the password after an emailed code was accepted. If that fails, nobody stays signed in,
 * so an account can't be left open with a password its owner didn't choose.
 */
async function setOwnPassword(supabase: SupabaseClient, password: string): Promise<FormState | null> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error && error.code !== "same_password") {
    const state = explain(error, "set password");
    await supabase.auth.signOut();
    return { ...state, error: `${state.fields?.password ?? state.error} Use "Forgot password?" on the log in page to finish.`, fields: undefined };
  }
  await supabase.auth.signOut({ scope: "others" });
  return null;
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const input = read(z.object({ email: emailSchema, password: passwordSchema }), form);
  if (!input.ok) return input.state;
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp(input.data);
  // An email that already has an account gets the same next page, so this form can't be used to look people up.
  if (error && error.code !== "user_already_exists" && error.code !== "email_exists") return explain(error, "sign up");
  await setPendingEmail("verify", input.data.email);
  return { next: "/verify" };
}

export async function logIn(_: FormState, form: FormData): Promise<FormState> {
  const input = read(z.object({ email: emailSchema, password: z.string().min(1, "Type your password.") }), form);
  if (!input.ok) return input.state;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(input.data);
  if (error?.code === "email_not_confirmed") {
    // If this can't send yet, the code page has its own "Send a new code" button.
    await supabase.auth.resend({ type: "signup", email: input.data.email });
    await setPendingEmail("verify", input.data.email);
    return { next: "/verify" };
  }
  if (error?.code === "invalid_credentials") return { error: "That email and password don't match." };
  if (error) return explain(error, "log in");
  return goToTheirPage(supabase);
}

export async function verifyEmail(_: FormState, form: FormData): Promise<FormState> {
  const input = read(z.object({ code: codeSchema, password: passwordSchema }), form);
  if (!input.ok) return input.state;
  const email = (await cookies()).get(pendingEmail.verify)?.value;
  if (!email) return { error: START_OVER };
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email, token: input.data.code, type: "email" });
  if (error) return isRateLimit(error) ? { error: SLOW_DOWN } : { fields: { code: BAD_CODE } };
  // Supabase keeps the first password used for an unverified email, which could be a stranger's.
  const failed = await setOwnPassword(supabase, input.data.password);
  if (failed) return failed;
  await clearPendingEmail("verify");
  return goToTheirPage(supabase);
}

export async function resendCode(): Promise<FormState> {
  const email = (await cookies()).get(pendingEmail.verify)?.value;
  if (!email) return { error: START_OVER };
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({ type: "signup", email });
  if (error) return explain(error, "resend code");
  return { notice: "Sent. The newest code is the one that works." };
}

export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  const input = read(z.object({ email: emailSchema }), form);
  if (!input.ok) return input.state;
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(input.data.email);
  // Always move on the same way: an error here could reveal that the email has an account.
  if (error) console.error(`[account] request reset: ${error.code ?? error.status ?? ""} ${error.message}`);
  await setPendingEmail("reset", input.data.email);
  return {};
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const input = read(z.object({ code: codeSchema, password: passwordSchema }), form);
  if (!input.ok) return input.state;
  const email = (await cookies()).get(pendingEmail.reset)?.value;
  if (!email) return { error: START_OVER };
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email, token: input.data.code, type: "recovery" });
  if (error) return isRateLimit(error) ? { error: SLOW_DOWN } : { fields: { code: BAD_CODE } };
  const failed = await setOwnPassword(supabase, input.data.password);
  if (failed) return failed;
  await clearPendingEmail("reset");
  return goToTheirPage(supabase);
}

/** Back to the first step of the reset page. */
export async function restartReset() {
  await clearPendingEmail("reset");
}

export async function logOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}

/** Deletes the account of whoever is asking, for good. */
export async function deleteAccount(raw: string): Promise<FormState> {
  const ticker = tickerSchema.safeParse(raw);
  if (!ticker.success) return refusals.wrong_ticker;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_account", { p_ticker: ticker.data });
  if (data === "ok") {
    await supabase.auth.signOut({ scope: "local" });
    const jar = await cookies();
    for (const name of [READY_COOKIE, EXCHANGE_COOKIE, JOINING_COOKIE]) jar.delete(name);
    redirect("/");
  }
  if (data === "no_account") redirect("/home");
  if (!error && refusals[data]) return refusals[data];
  console.error(`[account] delete: ${error?.message ?? data}`);
  return { error: OOPS };
}

export type TickerStatus = "available" | "taken" | "blocked" | "invalid" | "unknown";

export async function checkTicker(raw: string): Promise<TickerStatus> {
  const ticker = tickerSchema.safeParse(raw);
  if (!ticker.success) return "invalid";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ticker_status", { p_ticker: ticker.data });
  return error ? "unknown" : (data as TickerStatus);
}

const refusals: Record<string, FormState> = {
  too_soon: { error: `You can only change your ticker every ${TICKER_WAIT_DAYS} days.` },
  same: { fields: { ticker: "That's already your ticker." } },
  taken: { fields: { ticker: "Someone just took that one. Try another." } },
  blocked_ticker: { fields: { ticker: "That ticker's off the exchange. Try another." } },
  invalid_ticker: { fields: { ticker: "Tickers are 2 to 5 letters, A to Z." } },
  wrong_ticker: { fields: { ticker: "That's not your ticker." } },
  blocked_name: { fields: { name: "That name's off the exchange. Try another." } },
  invalid_name: { fields: { name: "That name won't work. Try another." } },
};

export async function claimAccount(raw: { name: string; ticker: string; avatar: unknown }): Promise<FormState> {
  const parsed = z.object({ name: nameSchema, ticker: tickerSchema, avatar: avatarSchema }).safeParse(raw);
  if (!parsed.success) {
    const { path, message } = parsed.error.issues[0];
    return path[0] === "avatar" ? { error: OOPS } : { fields: { [String(path[0])]: message } };
  }
  const supabase = await createClient();
  const { name, ticker, avatar } = parsed.data;
  const checked = await checkAccount(supabase, { name, ticker });
  if (checked === "too_many_tries") return { error: TOO_MANY_CHECKS };
  if (!checked.name || !checked.ticker) {
    return { fields: { ...(!checked.name && refusals.blocked_name.fields), ...(!checked.ticker && refusals.blocked_ticker.fields) } };
  }
  const { data, error } = await supabase.rpc("claim_account", { p_name: name, p_ticker: ticker, p_avatar: avatar });
  if (data === "ok" || data === "already_claimed") redirect(await firstPage());
  if (data === "not_verified") {
    // Their login is gone, such as when they deleted their account on another device. Without this they'd be sent back here.
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login");
  }
  if (!error && refusals[data]) return refusals[data];
  console.error(`[account] claim: ${error?.message ?? data}`);
  return { error: OOPS };
}

export async function changeTicker(raw: string): Promise<FormState> {
  const ticker = tickerSchema.safeParse(raw);
  if (!ticker.success) return refusals.invalid_ticker;
  const supabase = await createClient();
  const checked = await checkAccount(supabase, { ticker: ticker.data });
  if (checked === "too_many_tries") return { error: TOO_MANY_CHECKS };
  if (!checked.ticker) return refusals.blocked_ticker;
  const { data, error } = await supabase.rpc("change_ticker", { p_ticker: ticker.data });
  if (data === "ok") {
    refresh();
    return { notice: `Done. You're now trading as $${ticker.data}.` };
  }
  if (!error && refusals[data]) return refusals[data];
  console.error(`[account] change ticker: ${error?.message ?? data}`);
  return { error: OOPS };
}

export async function updateAvatar(raw: unknown): Promise<FormState> {
  const avatar = avatarSchema.safeParse(raw);
  if (!avatar.success) return { error: OOPS };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("update_avatar", { p_avatar: avatar.data });
  if (data === "ok") {
    refresh();
    return { notice: "Saved. That's you everywhere now." };
  }
  console.error(`[account] update avatar: ${error?.message ?? data}`);
  return { error: OOPS };
}
