import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { supabaseEnv } from "./env";

/** Supabase client acting as the signed-in person. Make a new one per request; never share it. */
export async function createClient() {
  // Supabase reads the clock to check the session, which Next only allows once a real request is here. Waiting for the
  // request first also keeps builds from needing Supabase's settings: pages that sign in are never built ahead of time.
  await connection();
  const env = supabaseEnv();
  if (!env) throw new Error("Supabase isn't configured. Fill in .env.local (see docs/supabase-setup.md).");
  const store = await cookies();
  return createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(all) {
        try {
          for (const { name, value, options } of all) store.set(name, value, options);
        } catch {
          // Pages can't set cookies. That's fine: src/proxy.ts has already refreshed the session.
        }
      },
    },
  });
}
