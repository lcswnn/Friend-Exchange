/**
 * Holds the password between the sign-up (or log-in) page and the code page, in this tab's memory only.
 * It is never stored, so after a reload the code page asks for it again.
 */
let pending: { email: string; password: string } | null = null;

export function rememberPassword(email: string, password: string) {
  pending = { email: email.trim().toLowerCase(), password };
}

export function recallPassword(email: string): string | null {
  return pending?.email === email ? pending.password : null;
}
