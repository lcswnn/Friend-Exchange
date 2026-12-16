import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { avatarFromSeed, avatarSchema, type AvatarOptions } from "./avatar";
import type { Viewer } from "./routes";
import { createClient } from "./supabase/server";

export type Account = { name: string; ticker: string; avatar: AvatarOptions; /** Null if they still have their first ticker. */ tickerChangedAt: string | null; /** Removed by the app's owner. The database refuses everything they try. */ banned: boolean };
type Found = { viewer: Viewer; account: Account | null };

/** Who this client is signed in as, and whether they've finished setup. */
export async function findViewer(supabase: SupabaseClient): Promise<Found> {
  const { data: auth } = await supabase.auth.getClaims();
  const id = auth?.claims.sub;
  if (!id) return { viewer: "signed-out", account: null };

  const { data, error } = await supabase
    .from("accounts")
    .select("display_name, ticker, ticker_changed_at, avatar, banned")
    .eq("id", id)
    .maybeSingle<{ display_name: string; ticker: string; ticker_changed_at: string | null; avatar: unknown; banned: boolean }>();
  if (error) throw new Error(`Couldn't load the account: ${error.message}`);
  if (!data) return { viewer: "needs-ticker", account: null };

  const avatar = avatarSchema.safeParse(data.avatar);
  return {
    viewer: "ready",
    account: {
      name: data.display_name,
      ticker: data.ticker,
      tickerChangedAt: data.ticker_changed_at,
      banned: data.banned,
      avatar: avatar.success ? avatar.data : avatarFromSeed(data.ticker),
    },
  };
}

/** The person making this request. Looked up once per request. */
export const getViewer = cache(async () => {
  // Supabase reads the clock to check the session, which Next only allows once a real request is here.
  await connection();
  return findViewer(await createClient());
});
