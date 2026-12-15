/** Supabase settings, or null when they aren't filled in (the landing page still works without them). */
export function supabaseEnv(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  // The dashboard also shows the URL with /rest/v1 on the end. Only the base address works here.
  return { url: new URL(url).origin, key };
}
