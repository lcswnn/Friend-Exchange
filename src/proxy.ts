import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { READY_COOKIE, canSkipLookup, redirectFor, type Viewer } from "@/lib/routes";
import { supabaseEnv } from "@/lib/supabase/env";

/**
 * Keeps the session fresh and sends people to the right page.
 * This is for convenience, not security: pages and actions check the person again themselves.
 */
export async function proxy(request: NextRequest) {
  const env = supabaseEnv();
  if (!env) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(all, headers) {
        for (const { name, value } of all) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of all) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  // Form posts decide where to go themselves.
  if (request.method !== "GET") return response;

  const path = request.nextUrl.pathname;
  let viewer: Viewer = "signed-out";
  if (data?.claims) {
    // Pages load their own data and check again, so a note in the browser is enough here. It saves a database trip on every page.
    if (canSkipLookup(path, data.claims.sub, request.cookies.get(READY_COOKIE)?.value)) return response;
    const { data: account, error } = await supabase.from("accounts").select("id").eq("id", data.claims.sub).maybeSingle();
    // If the lookup fails we don't know where they belong, so let the page deal with it.
    if (error) return response;
    viewer = account ? "ready" : "needs-ticker";
    if (account) response.cookies.set(READY_COOKIE, account.id, { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/", maxAge: 60 * 60 * 24 * 30 });
  }

  const to = redirectFor(path, viewer);
  if (!to) return response;
  const redirect = NextResponse.redirect(new URL(to, request.url));
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export const config = {
  matcher: ["/", "/login", "/signup", "/verify", "/reset", "/welcome", "/home", "/props", "/feed", "/exchange", "/start", "/profile", "/settings", "/x/:path*"],
};
