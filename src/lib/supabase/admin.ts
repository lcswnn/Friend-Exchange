import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

/** Vercel's Supabase connection fills in either name. */
const secretKey = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

export const hasSecretKey = () => Boolean(secretKey());

/**
 * Supabase client acting as our own server, which can do anything. Only for saving what the AI decided,
 * after checking who's asking. Never pass what it returns straight to the browser.
 */
export function createAdminClient() {
  const env = supabaseEnv();
  const key = secretKey();
  if (!env || !key) throw new Error("SUPABASE_SECRET_KEY isn't set (see docs/supabase-setup.md).");
  return createClient(env.url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
