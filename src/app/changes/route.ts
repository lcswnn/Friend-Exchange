import { createClient } from "@/lib/supabase/server";

/**
 * A short code that changes whenever something the signed-in person can see does. Open pages ask for this instead of
 * reloading everything. Null means we can't tell, so the page should reload.
 */
export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("market_version");
  // Signed out, or the database doesn't have this function yet.
  const unknown = error?.code === "PGRST202" || error?.code === "42501";
  if (error && !unknown) {
    console.error(`[changes] ${error.message}`);
    return new Response(null, { status: 503 });
  }
  return Response.json({ version: (data as string | null) ?? null }, { headers: { "Cache-Control": "private, no-store" } });
}
