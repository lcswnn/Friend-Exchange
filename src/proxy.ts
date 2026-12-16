import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { redirectFor, type Viewer } from "@/lib/routes";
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

  let viewer: Viewer = "signed-out";
  if (data?.claims) {
    const { data: account, error } = await supabase.from("accounts").select("id").eq("id", data.claims.sub).maybeSingle();
    // If the lookup fails we don't know where they belong, so let the page deal with it.
    if (error) return response;
    viewer = account ? "ready" : "needs-ticker";
  }

  const to = redirectFor(request.nextUrl.pathname, viewer);
  if (!to) return response;
  const redirect = NextResponse.redirect(new URL(to, request.url));
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export const config = {
  matcher: ["/", "/login", "/signup", "/verify", "/reset", "/welcome", "/home", "/feed", "/exchange", "/start", "/profile", "/settings", "/x/:path*"],
};
