/** Where someone is in the sign-up process. */
export type Viewer = "signed-out" | "needs-ticker" | "ready";

/** Pages that need a finished account. */
const marketPages = ["/home", "/props", "/feed", "/exchange", "/start", "/profile", "/settings"];
const signInPages = ["/login", "/signup", "/verify", "/reset"];

/** Where to send this viewer instead, or null if they can stay on `path`. */
export function redirectFor(path: string, viewer: Viewer): string | null {
  if (viewer === "signed-out") return marketPages.includes(path) || path === "/welcome" ? "/login" : null;
  if (viewer === "needs-ticker") return marketPages.includes(path) || signInPages.includes(path) ? "/welcome" : null;
  return path === "/" || path === "/welcome" || signInPages.includes(path) ? "/home" : null;
}

/** Holds the id of whoever on this browser has finished setup. */
export const READY_COOKIE = "ready";

/** Whether the browser's note that this person finished setup is enough to let them stay on `path` without asking the database. */
export const canSkipLookup = (path: string, person: string, remembered: string | undefined) => remembered === person && redirectFor(path, "ready") === null;
