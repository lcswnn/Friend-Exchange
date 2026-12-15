# Accounts: sign up, log in, claim a ticker (design)

Dec 14, 2026 · approved by the owner

## Intent

Replace the "Coming soon" pages at `/signup` and `/login` with working accounts. This is the first real data in the app. Everything later (exchanges, chips, trades) needs to know who is signed in and which ticker they hold.

## Goals

- A new person can sign up, verify their email, and claim a ticker and avatar in one sitting on a phone, including inside Instagram's or Snapchat's browser.
- A returning person can log in, and can reset a forgotten password.
- Someone who stops partway lands on the step they hadn't finished.
- Every screen uses the existing drawn style.

## Non-goals

- Exchanges, joining, chips, or trading.
- "Continue with Google". It stays in the product spec and comes later.
- Changing a ticker, name, or avatar after setup, and the 30-day reservation of old tickers.
- Choosing or setting up the production email service (see Before friends can join).

## Anti-goals

- Anyone holding a ticker without a verified email.
- Two people getting the same ticker by claiming it at the same moment.
- Error messages that reveal whether an email has an account.

## Decided by the owner

- Email and password, not an emailed code at each login.
- A verification email sent through Supabase, containing a 6-digit code to type in.

## Flow

| Page | What's on it | Goes to |
| --- | --- | --- |
| `/signup` | Email, password (show/hide), link to log in | `/verify` |
| `/verify` | 6-digit code box, "Send a new code" with a 60-second countdown, "Wrong email?" | `/welcome` |
| `/welcome` | Step 1: name and ticker, with a live "is it taken?" check. Step 2: avatar, seeded by the ticker, with reroll and ◀ ▶ pickers for hair, face, facial hair, accessories, skin, and clothing color | `/home` |
| `/login` | Email, password, "Forgot password?", link to sign up | `/home`, or the unfinished step |
| `/reset` | Enter email, then the 6-digit code and a new password | `/home` |
| `/home` | Placeholder: avatar, name, $TICKER, "No exchanges yet", log out | |

**Who can see what**

- Signed out: `/welcome` and `/home` send you to `/login`.
- Signed in without a ticker: `/home` sends you to `/welcome`.
- Signed in with a ticker: `/`, `/login`, `/signup`, and `/welcome` send you to `/home`.

**When things go wrong**

- Wrong login: "That email and password don't match." It never says which one is wrong.
- Signing up with an email that already has an account: the same "check your email" screen as everyone else, with a "Have an account? Log in" link. Our page hides this case even when Supabase reports it.
- Logging in before verifying: goes to `/verify` with the option to send a new code.
- Page reloaded while waiting for the code (common when switching to a mail app): `/verify` still knows the email, but asks for the password again, because we never store it.
- Wrong or expired code: a plain message and a way to get a new one.
- Ticker taken between the live check and the claim: stays on the step, says it was just taken, and keeps everything else typed.

## Rules

- **Password:** at least 8 characters, no symbol rules.
- **Whoever verifies the email sets the password.** Supabase keeps the first password used for an unverified email. Without a fix, someone could sign up with another person's email, wait for them to verify it, and then log in as them. So the password typed by the person entering the code is set again when the code is accepted. (Found by testing during planning.)
- **Ticker:** 2–5 letters A–Z, typed in any case, stored and shown in capitals, unique across all accounts.
- **Name:** 1–30 characters after trimming.
- **Moderation:** names and tickers are checked against a blocklist inside the database, so the check can't be skipped from the browser. The AI check the product spec also requires is not in this piece. It must exist before friends join.

## Data

One table, `accounts`: `id` (the auth user's id), `display_name`, `ticker` (unique), `ticker_changed_at`, `avatar` (JSON of the chosen options), `banned`, `created_at`.

- A row exists only once setup is finished, so "has a row" means "has a ticker".
- People can read only their own row. Nobody can write to the table directly.
- `claim_account(name, ticker, avatar)` is the only way to create a row. It requires a signed-in, verified user, applies the rules above, and relies on the unique constraint to settle ties.
- `ticker_available(ticker)` answers yes or no for signed-in users and returns nothing about who holds it.
- The avatar JSON is limited to known Open Peeps options, checked when saved and again when drawn.

## Approaches considered

- **A. Supabase Auth, with forms handled on our server and claims made by a database function (builder's pick).** Our own drawn pages, sessions kept in cookies so the server knows who is signed in, and the same "rules live in Postgres" pattern trades will use. Cost: more setup than B.
- **B. Everything from the browser.** Less code, but the server wouldn't know who is signed in, so redirects would flash the wrong page first.
- **C. Supabase's ready-made login components, restyled.** Fast for login itself, but they don't cover the ticker and avatar steps, and they'd need heavy restyling to look drawn.

## Tech calls (builder's, stated)

- Add `@supabase/supabase-js`, `@supabase/ssr`, and `zod`.
- `src/proxy.ts` refreshes the session and does the redirects. Pages and server actions check the user again themselves with `getClaims()`, because the proxy alone isn't a security boundary.
- Cache Components is on, so anything that reads the session sits inside `<Suspense>`.
- `.env.local.example` changes `NEXT_PUBLIC_SUPABASE_ANON_KEY` to `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, Supabase's current name. No secret key is needed.
- The database setup is a SQL migration in `supabase/migrations/`.
- New drawn pieces: text field, code box, and a submit version of `SketchButton`. Fields have real labels, and errors are announced to screen readers. The code box supports autofill and pasting.

## Owner setup

1. Create a free Supabase project and put its URL and publishable key in `.env.local`, which Git already ignores.
2. In the Supabase dashboard: turn email confirmation on, set the code length to 6 and the minimum password length to 8, and paste in two short email templates (verify and reset) that show the code. The builder supplies the text.
3. Apply the migration. The builder supplies the exact step.

**Email limits while testing:** Supabase's built-in sender delivers only to members of the Supabase project's team, at 2 messages an hour. That allows a quick real check, not repeated testing.

## Before friends can join

- Connect a real email service (custom SMTP, such as Resend), which needs a domain.
- Add the AI moderation check for names and tickers.

## Done when

- The full path works against the real project: sign up, receive a code, verify, claim a ticker, pick an avatar, see `/home`, log out, log in, and reset the password.
- Two simultaneous claims for one ticker give exactly one winner.
- Signed-out requests can't read accounts, and a signed-in user can't read or write anyone else's row.
- Type check, lint, unit tests, and the production build pass, and every screen has been looked at on phone and desktop widths.

## Left to the builder

Exact copy, layout within the drawn style, the blocklist's contents, and how the pickers are arranged.
