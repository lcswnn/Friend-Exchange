import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { execSql } from "./sql";

type Local = { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string };

export const avatar = {
  head: "afro",
  face: "smile",
  facialHair: "none",
  accessories: "none",
  skinColor: "ae5d29",
  clothingColor: "78e185",
  headContrastColor: "2c1b18",
};

const options = { auth: { persistSession: false, autoRefreshToken: false } };

function readLocal(): Local {
  const out = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
}

const local = readLocal();
/** Acts as our own server: the only one allowed to save what the AI decided. */
export const admin = createClient(local.API_URL, local.SECRET_KEY, options);

/** A client nobody is signed in to. */
export const visitor = () => createClient(local.API_URL, local.PUBLISHABLE_KEY, options);

/** A ticker no other test run has used. */
export function freshTicker() {
  return Array.from({ length: 5 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("");
}

export async function person({ verified = true } = {}) {
  const email = `db-${randomUUID()}@example.com`;
  const password = "long-enough";
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  const client = visitor();
  const login = await client.auth.signInWithPassword({ email, password });
  if (login.error) throw login.error;
  if (!verified) execSql(`update auth.users set email_confirmed_at = null where id = '${made.data.user.id}'`);
  return { client, id: made.data.user.id };
}

export async function claim(client: SupabaseClient, over: Partial<{ name: string; ticker: string; avatar: unknown }> = {}) {
  const { data, error } = await client.rpc("claim_account", {
    p_name: over.name ?? "Jake",
    p_ticker: over.ticker ?? freshTicker(),
    p_avatar: over.avatar === undefined ? avatar : over.avatar,
  });
  if (error) throw error;
  return data as string;
}

export type Person = Awaited<ReturnType<typeof trader>>;

/** Someone with a finished account. */
export async function trader(name = "Jake") {
  const ticker = freshTicker();
  const { client, id } = await person();
  expect(await claim(client, { name, ticker })).toBe("ok");
  const call = async (fn: string, args: Record<string, unknown> = {}) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw error;
    return data;
  };
  return { id, ticker, client, call };
}

/** An exchange with this many people in it. The first one made it. */
export async function group(size: number) {
  const people: Person[] = [];
  for (let i = 0; i < size; i++) people.push(await trader(`Person ${"ABCDEFG"[i]}`));
  const { status, id, code } = await people[0].call("create_exchange", { p_name: "Group chat", p_time_zone: "America/Chicago" });
  expect(status).toBe("ok");
  // Open all day, so the tests pass at any hour.
  execSql(`update public.exchanges set open_hour = 0, close_hour = 24 where id = '${id}'`);
  for (const p of people.slice(1)) expect(await p.call("join_exchange", { p_code: code })).toEqual({ status: "ok", id });
  // The real market job runs every minute. Its next step for these stocks is far off, so prices only move when a test says so.
  execSql(`update public.members set market_step_at = '2100-01-01Z' where exchange_id = '${id}'`);
  const look = async (p: Person) => (await p.call("my_market")).exchanges.find((e: { id: string }) => e.id === id);
  /** A reason passes its check right away, as if our server had asked the AI. */
  const trade = async (who: Person, about: Person, side: "back" | "out", shares: number, more = {}) => {
    const done = await who.call("trade", { p_exchange: id, p_person: about.id, p_side: side, p_shares: shares, p_caption: null, p_shown: null, ...more });
    if (done.check) expect((await admin.rpc("finish_caption", { p_trade: done.check.trade, p_verdict: "shown" })).data).toBe("ok");
    return done;
  };
  const quote = (who: Person, about: Person, side: "back" | "out", shares: number) =>
    who.call("trade_quote", { p_exchange: id, p_person: about.id, p_side: side, p_shares: shares });
  const member = (p: Person) => `(select id from public.members where exchange_id = '${id}' and account_id = '${p.id}')`;
  return { people, id, code, look, trade, quote, member };
}

export const stockIn = (market: { members: { id: string }[] }, p: Person) => market.members.find((m) => m.id === p.id) as unknown as Record<string, never> & {
  price: number; listed: boolean; net_worth: number; halted_minutes: number | null; history: [number, number][];
};
