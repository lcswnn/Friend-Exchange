import { z } from "zod";

/**
 * Input rules for accounts. Each schema tidies what was typed, then checks it.
 * The database enforces the name and ticker rules again (supabase/migrations), so keep both in step.
 */

export const NAME_MAX = 30;
export const PASSWORD_MIN = 8;
/** Days between ticker changes. Also how long a given-up ticker is held. Set in the database as private.ticker_wait(). */
export const TICKER_WAIT_DAYS = 30;

/** The password hash (bcrypt) ignores everything past 72 bytes. */
const PASSWORD_MAX_BYTES = 72;

export const emailSchema = z
  .string("Type your email.")
  .trim()
  .toLowerCase()
  .pipe(z.email("That doesn't look like an email address."));

export const passwordSchema = z
  .string("Type a password.")
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .refine((p) => new TextEncoder().encode(p).length <= PASSWORD_MAX_BYTES, "That password is too long.");

export const codeSchema = z
  .string("Type the 6-digit code.")
  .transform((c) => c.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{6}$/, "The code is 6 digits."));

export const nameSchema = z
  .string("Type your name.")
  .transform((n) => n.normalize("NFC").replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, "Type your name.")
      .refine((n) => [...n].length <= NAME_MAX, `Keep it to ${NAME_MAX} characters.`),
  );

export const tickerSchema = z
  .string("Pick a ticker.")
  .transform((t) => t.trim().replace(/^\$/, "").toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{2,5}$/, "Tickers are 2 to 5 letters, A to Z."));

/** Live clean-up while someone types a ticker. */
export function cleanTicker(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5);
}

/** Whole days until a ticker can be changed again. 0 means now. */
export function daysUntilTickerChange(changedAt: string | null, now = Date.now()): number {
  if (!changedAt) return 0;
  const day = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((Date.parse(changedAt) + TICKER_WAIT_DAYS * day - now) / day));
}
