/** Where someone is in the sign-up process. */
export type Viewer = "signed-out" | "needs-ticker" | "ready";

/** Pages that need a finished account. */
const marketPages = ["/home", "/feed", "/exchange", "/start", "/profile", "/settings"];
const signInPages = ["/login", "/signup", "/verify", "/reset"];

/** Where to send this viewer instead, or null if they can stay on `path`. */
export function redirectFor(path: string, viewer: Viewer): string | null {
  if (viewer === "signed-out") return marketPages.includes(path) || path === "/welcome" ? "/login" : null;
  if (viewer === "needs-ticker") return marketPages.includes(path) || signInPages.includes(path) ? "/welcome" : null;
  return path === "/" || path === "/welcome" || signInPages.includes(path) ? "/home" : null;
}
