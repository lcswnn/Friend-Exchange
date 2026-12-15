/** Where someone is in the sign-up process. */
export type Viewer = "signed-out" | "needs-ticker" | "ready";

const signInPages = ["/login", "/signup", "/verify", "/reset"];

/** Where to send this viewer instead, or null if they can stay on `path`. */
export function redirectFor(path: string, viewer: Viewer): string | null {
  if (viewer === "signed-out") return path === "/home" || path === "/welcome" ? "/login" : null;
  if (viewer === "needs-ticker") return path === "/home" || signInPages.includes(path) ? "/welcome" : null;
  return path === "/" || path === "/welcome" || signInPages.includes(path) ? "/home" : null;
}
