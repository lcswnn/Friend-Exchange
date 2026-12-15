/** Cookies that remember which email is waiting for a code, so a reload doesn't lose someone's place. */
export const pendingEmail = { verify: "fx_verify_email", reset: "fx_reset_email" } as const;
export type PendingFor = keyof typeof pendingEmail;
