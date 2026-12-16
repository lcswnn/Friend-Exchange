# Supabase setup

How to connect the app to a hosted Supabase project. Do this once per project.

## 1. Keys

Copy `.env.local.example` to `.env.local` and fill in the first two values from the project's **Connect** or **API Keys** page. Use the **publishable** key there. The other two are for news, below. Git ignores `.env.local`.

Restart `pnpm dev` after changing it.

### Keys for news

News stays hidden until both of these are set. Both are secrets: never give them a name starting with `NEXT_PUBLIC_`, and never paste them in a chat or commit them.

- `ANTHROPIC_API_KEY`: lets the AI sort posts and write headlines. Make one at [platform.claude.com](https://platform.claude.com) under **API Keys**. The account needs credit. Set a monthly spend limit while you're there.
- `SUPABASE_SECRET_KEY`: lets our server save what the AI decided, so nobody can make up their own headline or price move. It's the **secret** key on Supabase's **API Keys** page. If you connected Supabase to Vercel, Vercel already has it (`SUPABASE_SERVICE_ROLE_KEY` works too).

On Vercel, add them under **Settings → Environment Variables**, then redeploy. Changes don't reach a site that's already deployed.

When someone posts news, the post and the name and ticker of the person it's about go to Anthropic. So does a reply, with the headline it answers. Trade reasons don't.

## 2. Database

Open the **SQL Editor** in the Supabase dashboard and run these files, in order. If you've already run some, run only the new ones:

1. `supabase/migrations/20261214000001_accounts.sql`
2. `supabase/migrations/20261214000002_blocked_words.sql`
3. `supabase/migrations/20261214000003_settings.sql` (changing your avatar and ticker)
4. `supabase/migrations/20261216000001_price_math.sql` (how prices are worked out)
5. `supabase/migrations/20261216000002_exchanges_and_trading.sql` (exchanges, joining, and trading)
6. `supabase/migrations/20261216000003_self_moving_prices.sql` (prices that tick every 15 minutes, Street chatter, and the bell)
7. `supabase/migrations/20261216000004_chatter_lines.sql` (the Street chatter jokes)
8. `supabase/migrations/20261216000005_no_backing_yourself.sql` (nobody can back their own stock)
9. `supabase/migrations/20261216000006_safety.sql` (freezing, blocking, hiding reasons, pile-ons, and reports)
10. `supabase/migrations/20261216000007_news.sql` (news, votes, and replies)

The second file lists slurs. It's the blocklist for names and tickers.

The sixth file turns on `pg_cron`, which runs the 15-minute job. To check it's working, wait for the next quarter hour and run `select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;`. New stocks start moving on their second run.

To change the jokes later, edit the seventh file and run all of it again. It replaces the old list.

If you'd rather use the command line: `pnpm exec supabase login`, `pnpm exec supabase link`, then `pnpm exec supabase db push`. Pick one way and stick with it, because the command line doesn't know about files you ran by hand.

## 3. Sign-in settings

Under **Authentication**, in the settings for the **Email** provider:

- **Confirm email:** on
- **Minimum password length:** 8
- **Email OTP length:** 6

## 4. Email text

New free projects can't edit templates until custom SMTP is on, so do step 5 first if the page says so.

Under **Authentication → Emails → Templates**, replace the message body of two templates. They must contain `{{ .Token }}`, which is the 6-digit code.

| Template | Subject | Body |
| --- | --- | --- |
| Confirm signup | Your Mutuals code | `supabase/templates/verify.html` |
| Reset password | Reset your Mutuals password | `supabase/templates/reset.html` |

## 5. Email delivery

Supabase's built-in sender is for testing only. It sends 2 messages an hour, and only to members of the project's team. Before friends can join, set up custom SMTP (such as Resend) under **Authentication → Emails → SMTP Settings**. It needs a domain.

## Reports

Once friends are playing, check for reports every day or two: `docs/safety.md`.

## Local copy for tests

`pnpm test:db` runs against a practice copy of Supabase in Docker, so tests never touch the hosted project. Docker Desktop must be running.

- `pnpm db:start` and `pnpm db:stop`: start and stop it
- `pnpm db:reset`: wipe it and reapply the migrations
- Emails it "sends" show up at http://127.0.0.1:54324
