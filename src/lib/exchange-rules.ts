import { z } from "zod";

/** Input rules for exchanges and trades. The database checks them again (supabase/migrations), so keep both in step. */
export const EXCHANGE_NAME_MAX = 40;
export const CAPTION_MAX = 100;

export const exchangeNameSchema = z
  .string("Type a name.")
  .transform((n) => n.normalize("NFC").replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, "Type a name.")
      .refine((n) => [...n].length <= EXCHANGE_NAME_MAX, `Keep it to ${EXCHANGE_NAME_MAX} characters.`),
  );

export const inviteCodeSchema = z.string().regex(/^[a-f0-9]{12}$/);

export const orderSchema = z.object({
  exchange: z.uuid(),
  person: z.uuid(),
  side: z.enum(["back", "out"]),
  shares: z.int().min(1).max(100_000),
});
export type Order = z.infer<typeof orderSchema>;

/** Cookies. The exchange you last looked at, and the invite you're in the middle of accepting. */
export const EXCHANGE_COOKIE = "exchange";
export const JOINING_COOKIE = "joining";
export const invitePath = (code: string) => `/x/${code}`;
