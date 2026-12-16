import { execFileSync } from "node:child_process";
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
const admin = createClient(local.API_URL, local.SECRET_KEY, options);
let n = 0;

/** A client nobody is signed in to. */
export const visitor = () => createClient(local.API_URL, local.PUBLISHABLE_KEY, options);

/** A ticker no other test run has used. */
export function freshTicker() {
  return Array.from({ length: 5 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("");
}

export async function person({ verified = true } = {}) {
  const email = `db-${Date.now()}-${n++}@example.com`;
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
