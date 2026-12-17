# Supabase setup

How to connect the app to a hosted Supabase project. Do this once per project.

## 1. Keys

Copy `.env.local.example` to `.env.local` and fill in the first two values from the project's **Connect** or **API Keys** page. Use the **publishable** key there. The other two are for the AI, below. Git ignores `.env.local`.

Restart `pnpm dev` after changing it.

### Keys for the AI

Gossip and the reasons on trades stay hidden until both of these are set, and names only get the blocked-words check. Both are secrets: never give them a name starting with `NEXT_PUBLIC_`, and never paste them in a chat or commit them.

- `ANTHROPIC_API_KEY`: lets the AI sort posts, write headlines, and check names and trade reasons. Make one at [platform.claude.com](https://platform.claude.com) under **API Keys**. The account needs credit. Set a monthly spend limit while you're there.
- `SUPABASE_SECRET_KEY`: lets our server save what the AI decided, so nobody can make up their own headline or price move. It's the **secret** key on Supabase's **API Keys** page. If you connected Supabase to Vercel, Vercel already has it (`SUPABASE_SERVICE_ROLE_KEY` works too).

On Vercel, add them under **Settings → Environment Variables**, then redeploy. Changes don't reach a site that's already deployed.

When someone posts gossip, the post and the name and ticker of the person it's about go to Anthropic. So does a reply, with the headline it answers. Names, tickers, exchange names, and trade reasons go too, each on its own: a reason is sent without who wrote it or who it's about.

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
11. `supabase/migrations/20261216000008_busy_days.sql` (daily AI limits, and a lighter load when it's busy)
12. `supabase/migrations/20261216000009_link_preview.sql` (the day's top mover on an invite link's preview picture)
13. `supabase/migrations/20261216000010_two_caps.sql` (it takes 2 caps to undo news)
14. `supabase/migrations/20261216000011_text_checks.sql` (the AI check on names, tickers, exchange names, and trade reasons)
15. `supabase/migrations/20261216000012_delete_account.sql` (people can delete their own account)
16. `supabase/migrations/20261216000013_friends.sql` (friends, finding anyone by ticker, and inviting a friend to an exchange)
17. `supabase/migrations/20261217000001_props.sql` (the day's props, from Kalshi)
18. `supabase/migrations/20261217000002_shares_and_gossip.sql` (trading hours, 100 shares each, and gossip)
19. `supabase/migrations/20261217000003_seasons.sql` (weekly seasons)
20. `supabase/migrations/20261217000004_your_exchanges.sql` (renaming or deleting an exchange you made)
21. `supabase/migrations/20261217000005_amm_market_engine.sql` (the market engine and pool pricing: prices move every 2 minutes, Street chatter events through the day, and trades priced by each stock's pool)

Run 17 to 19 together, then deploy the app right after, because the old app and the new database don't match. The same goes for 21: run it, then deploy right away. Run the whole file at once from the repo, not a copy saved earlier: it either all applies or none of it does, and existing stocks keep their current prices.

The second file lists slurs. It's the blocklist for names and tickers.

The sixth file turns on `pg_cron`, which moves prices. Since the eleventh file it runs every minute. Each exchange got a turn every 15 minutes until the twenty-first file, which gives each one a turn every 2. To check it's working, wait a minute and run `select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;`. New stocks start moving on their second run.

The seventeenth file turns on the `http` extension, so the database can ask Kalshi for questions. It needs no key. To check it can reach Kalshi, run `select jsonb_array_length(private.kalshi('series_ticker=KXBTCD&status=open'));`. Any number means it works. An empty answer means it couldn't. Questions go up at 8am Eastern, so if you run these files after noon, the first ones come the next morning.

The nineteenth file starts everyone's first season. **The first Sunday at 8pm after that clears everyone's chips, shares, and prices,** in every exchange. If that's less than a day away, it waits another week.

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

Then raise the limit under **Authentication → Rate Limits**. With custom SMTP it starts at 30 emails an hour, so the 31st person to sign up in an hour gets an error. Upgrading Supabase doesn't change it.

## 6. Before sharing it widely

- **Email:** a service such as Resend, not a personal Gmail account, which stops at around 100 emails a day. Raise the limit in step 5 too.
- **Supabase Pro:** the free plan's 5 GB of monthly data transfer is the first thing a busy week uses up. The free 500 MB of storage fills at a few thousand players.
- **Vercel Pro:** a free site can be paused when it goes over its monthly limits. Set a spend limit under **Settings → Billing**.
- **Region:** under Vercel's **Settings → Functions**, pick the region closest to the Supabase project's. Every page waits on the database, so this is the biggest thing for speed.
- **Anthropic:** set a monthly spend limit in the Console. The game's own daily limits are `aiChecksADay` and `siteAiChecksADay` in `src/lib/price-rules.ts` and the newest migration that defines `private.price_rules()`.

## Reports

Once friends are playing, check for reports every day or two: `docs/safety.md`.

## Local copy for tests

`pnpm test:db` runs against a practice copy of Supabase in Docker, so tests never touch the hosted project. Docker Desktop must be running.

- `pnpm db:start` and `pnpm db:stop`: start and stop it
- `pnpm db:reset`: wipe it and reapply the migrations
- Emails it "sends" show up at http://127.0.0.1:54324
