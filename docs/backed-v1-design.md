# Mutuals v1: design decisions

Dec 14, 2026 · from a grill-with-ui session on Claude.md + App-Design-Doc.md

## Summary

This records 23 decisions that settle what was left open or contradictory between `CLAUDE.md` and `App-Design-Doc.md` before coding starts. The biggest change is that **v1 has real accounts**: sign-in is email and password with a verification email, with a Google button outside in-app browsers. Each account has **one globally unique ticker and avatar**, and gets a separate **stock** in every exchange it joins. The price model is now concrete: **hype is a stored number** that buys push up and sells push down along a curve, and it decays toward 1.0 lazily. The **+20% / −10% limit is a daily cap on news moves** per stock, and fundamentals have a **$1 floor**. Price history is stored in a `price_points` table. On the visual side: no line boil for now, Patrick Hand plus Space Mono, and Open Peeps avatars with reroll and pickers. All of these decisions are folded into `App-Design-Doc.md`, which `CLAUDE.md` now `@`-imports so Claude Code loads it every session. This file keeps the reasoning and the rejected options; it is not imported.

## Terms

| Term | Definition | Avoid |
| --- | --- | --- |
| Exchange | One play-money market for one group chat, shared as one link. | group, room, league |
| Account | A signed-in person; owns their name, ticker, and avatar, and can be a member of one or more exchanges. | user profile, login |
| Member | An account that has joined an exchange; usually also listed there as a stock. | user, player, account |
| Ticker | An account's 2–5 letter symbol, e.g. $JAKE; globally unique; also the DiceBear avatar seed. | handle, username |
| Stock | One account's listing inside one exchange: its own fundamentals, hype, price history, and holders. One ticker, many stocks. | listing, position |
| Fundamentals | The news-driven part of price; starts at $10, changes only on news, floor $1. | base price |
| Hype | The trading-driven multiplier on fundamentals; starts at 1.0, never below 1.0, decays toward 1.0. | momentum, demand |
| Back / Back out | In-app wording for buying and selling shares of a ticker. | own, buy a person, escape |
| Chips | Play money; 1,000 per member per exchange at join; never bought or cashed out. | coins, dollars, credits |

## Why

From the owner: "I just wrote a decent bit in my Claude.MD for my app… clear up anything else," plus making sure Claude Code reads both `CLAUDE.md` and `App-Design-Doc.md` every time it codes. The two files disagreed in places: accounts, how the ticker and avatar persist, and the framework being listed as undecided. The product spec also had internal conflicts (bonding curve vs hype decay; what +20%/−10% caps) and ten open questions.

## Locked decisions

Ratings use four axes: **UX** (how it feels to use), **Correctness** (works as intended, fits the system), **Risk** (what can go wrong, including lock-in), and **Cost** (recurring money, tokens, or latency; not build effort).

### 1. v1 has accounts (Q2)

**Decision:** users create an account in v1. This overrides the original spec's "no account for v1" and its cut list. The sign-in method is Q4.

| Option | UX | Correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| A. Supabase anonymous sign-in only | poor | good | poor | good |
| B. Anonymous sign-in plus a private "rejoin link" | good | good | mixed | good |
| C. Email magic-link login required to join | poor | good | good | mixed |
| D. Google / Apple sign-in at join | mixed | good | good | good |
| **Chosen: real accounts in v1 (owner's own answer; method in Q4)** | – | – | – | – |

The recommendation was B. The owner chose real accounts instead. Why the options mattered:
- Trades run as Postgres functions and must know the caller for sure (`auth.uid()` in row-level security and in the functions). Every option provides that.
- **A** was rejected because people open the link inside iMessage, Instagram, or Snapchat. Their in-app browsers keep storage separate from Safari and Chrome, so an anonymous member can lose their stock just by opening the link from a different app.
- **B** fixed that with a bearer rejoin link, but a forwarded rejoin link hands over the identity.
- Real accounts also resolve the spec's open item "how to ban a repeat offender when v1 has no accounts", and they unlock several exchanges per person (Q5).

### 2. Hype is a stored number with lazy decay (Q3)

**Replaced Dec 17, 2026** by the pool (see "Added Dec 17, 2026" at the end). Kept for the reasoning.

**Decision:** hype is a stored number on each stock. Each share bought raises it by a fixed step, integrated across the order so big buys cost more per share. Each share sold lowers it by the same step, with a floor of 1.0. With no trading, the extra hype (hype − 1.0) halves every 3 days (starting value). Decay is computed lazily from `hype` and `hype_updated_at` inside the trade function and in a read view, so no cron job is needed for pricing.

| Option | UX | Correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Stored hype, curve steps per share, lazy decay toward 1.0** | good | good | mixed | good |
| B. Pure bonding curve, hype = 1 + shares outstanding / 20, no decay | mixed | good | poor | good |
| C. Curve × separate decay factor that resets on each trade | poor | mixed | mixed | good |

- A is the only option that keeps both spec rules: trades move hype along a curve, and hype not backed by news fades.
- Buying and then immediately selling is symmetric, so there's no free-money loop.
- **Weakest axis, risk (in the "surprising" sense):** holders can lose chips just by waiting while hype decays, and at the 1.0 floor sells no longer lower the price, so late sellers get fundamentals. This is intended. The UI should explain it ("hype cooling off").
- **B lost** because early buyers could never be caught (whoever buys first always wins), and it drops the decay rule.
- **C lost** because it's hard to reason about, and tiny "dust" trades reset the decay.
- The per-share hype step is a starting value in the config file. The prototype's step was 1/20 per share.

### 3. Sign-in is an emailed one-time code (Q4)

> **Superseded on 2026-12-14 by the owner: email + password (option D), plus a verification email sent through Supabase Auth.** The Google button rule and the need for custom SMTP still stand. Known costs, accepted: a password to remember, and a password-reset flow to build. The original decision is kept below for its reasoning.

**Decision:** email plus a 6-digit one-time code typed into the page (Supabase email OTP). A "Continue with Google" button is shown only when the page is not inside an in-app browser. A custom SMTP provider (e.g. Resend) is required, because Supabase's built-in sender is rate-limited to a few emails per hour.

| Option | UX | Correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Email 6-digit code; Google only outside in-app browsers** | good | good | good | mixed |
| B. Email magic link only | mixed | mixed | good | mixed |
| C. Google / Apple sign-in only | mixed | mixed | mixed | good |
| D. Email + password | poor | good | mixed | mixed |

- A typed code works in every in-app browser because the user never leaves the tab.
- **Weakest axis, cost:** one more service to run (custom SMTP), free at this scale.
- **B lost:** a magic link opens in the phone's default browser, not the in-app tab the user started in.
- **C lost:** Google blocks its sign-in inside many in-app browsers ("disallowed_useragent").
- **D lost:** adds friction plus password-reset flows.

### 4. One global ticker and avatar per account; stock state per exchange (Q5)

**Decision:** each account has one globally unique ticker and one avatar, reused in every exchange it joins. Each exchange keeps its own price, fundamentals, hype, price history, and holders for that stock, and its own chips and holdings for that member.

| Option | UX | Correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Global ticker + avatar per account; stock state per exchange** | mixed | good | good | good |
| B. Ticker unique only within an exchange; separate avatar per exchange | good | mixed | mixed | good |
| C. Account can join only one exchange in v1 | poor | good | mixed | good |

- A gives one identity that matches the `CLAUDE.md` profile design and "pfp saved in the database once", and it lets a ban apply everywhere.
- **Weakest axis, UX:** once the site grows, common names get taken by strangers ($JAKE → $JAKEW). 26⁵ ≈ 11.9M five-letter combinations, so it never runs out, but the good ones go fast.
- **B lost:** one person ends up with several faces and profile pages.
- **C lost:** it blocks the growth loop the success metric measures (members going on to create their own exchange).

### 5. +20% / −10% is a daily cap on news moves per stock (Q7)

**Decision:** per stock, per exchange day (Q13), news can move fundamentals at most +20% up and −10% down in total. Trading has no such cap; it is limited by the 40% circuit breaker (Q14) and pile-on detection (Q22). The per-item tier table is unchanged (Legendary = +20% / −10%).

| Option | UX | Correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Daily cap on news moves per stock; trading limited only by breaker and pile-on rules** | good | good | mixed | good |
| B. Per news item only, plus a separate smaller daily news cap | mixed | mixed | mixed | good |
| C. Cap on the stock's total daily change; selling blocked once −10% on the day | mixed | mixed | good | good |

- With A, news can never sink a friend more than 10% in a day, while one Legendary headline can still use the full +20%.
- **Weakest axis, risk (could hurt):** a coordinated sell-off can still drop hype by up to 40% before the breaker trips. Hype can't go below 1.0, so the worst a sell-off can do is erase recent hype.
- **B lost:** two overlapping limits that are hard to explain.
- **C lost:** "you can't sell" feels broken and traps holders.
- The SEC fine (Q21) counts toward the poster's −10% daily cap.

### 6. Fundamentals floor at $1, with a penny-stock badge (Q20)

**Decision:** fundamentals can't drop below $1 (10% of IPO). A stock whose fundamentals are below $5 shows a "penny stock" badge, meant as a joke, not a shame.

| Option | UX | Correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Floor $1; "penny stock" badge below $5** | good | good | mixed | good |
| B. Floor $10: bad news only undoes past good news | mixed | good | good | good |
| C. No floor beyond what the multiplication gives | mixed | good | poor | good |

- A keeps bad news meaningful from day one, while the hard floor and the −10%/day cap stop anyone being ground down to nothing.
- **Weakest axis, risk (could hurt):** a stock can sit far below its friends', which can sting even with the badge.
- **B lost:** brand-new stocks would be immune to bad news, so early news only ever goes up. B remains the fallback if the game should be strictly upbeat.
- **C lost:** no lower bound at all.

## Routine choices

- **Q1, Claude Code loading:** rename `Claude.md` → `CLAUDE.md` (Claude Code looks for the uppercase name; the lowercase one only loaded because macOS disks ignore case) and add `@App-Design-Doc.md` so the spec loads automatically every session (~4k tokens).
- **Q6, Price history:** a `price_points` row is written on every trade and every news move. A pg_cron job snapshots hourly, but only stocks whose hype is above 1.0, so decay draws as a curve. That's at most about 480 rows per day per 20-member exchange.
- **Q8, Line boil:** none for now. The owner will look at where boil might make sense later and decide whether it looks good. Rough.js keeps a fixed seed per element.
- **Q9, Typefaces:** **Patrick Hand** everywhere, with **Space Mono** for tickers and all numbers (tabular digits, so ticking numbers don't jitter, and it leans into the terminal look). Loaded via `next/font`.
- **Q10, Source of truth:** every decision here is folded into `App-Design-Doc.md`, which stays the single source of truth. This file is the record of why, and it is not imported.
- **Q11, Confirms needed:** the poster and the subject can't vote. News needs 2 confirms, or 1 when only 1–2 eligible voters exist. Bad news always needs at least 1 confirm.
- **Q12, AI classifier:** Claude Haiku 5.5 (`claude-haiku-5-5`) called from a Next.js server action. The JSON shape is enforced as a tool schema and checked again with Zod before anything touches the database. A Postgres function applies the price move from the tier table, so the model never outputs or touches numbers. Moderation of names, tickers, captions, and statements reuses the same call path, after the slur blocklist.
- **Q13, What "a day" means:** each exchange has a time zone (the creator's, editable). "Today" runs from midnight to midnight there. The closing bell rings at a fixed local time (starting value 9pm). All per-day rules use this day.
- **Q14, Circuit-breaker halt:** 1 hour with a visible countdown (starting value).
- **Q15, News window:** 24 hours (starting value). When it closes: confirmed news keeps its ×1 move, unconfirmed good news keeps its rumor (×0.25) move, and unconfirmed bad news expires with no effect. If caps ever outnumber confirms, the news is reversed immediately and the poster gets the SEC investigation. (Since Dec 16, 2026 it also takes at least 2 caps, or 1 in tiny groups, so one person can't undo news alone.)
- **Q16, Profile page:** lives inside an exchange at `/x/[exchange]/[ticker]`. Chart, trades, and P&L cover that exchange only. The tag (avatar, name, ticker) is the same everywhere. Your own profile shows a small "also trading in…" list. No global profile page.
- **Q17, Avatar editing:** a reroll button plus ◀ ▶ pickers for hair, face, facial hair, accessories, skin, and clothing colour. Generated in the browser with `@dicebear/core` + `@dicebear/collection` (Open Peeps), with no API calls. The chosen options are saved as JSON on the account.
- **Q18, Ticker rules:** 2–5 letters A–Z, shown with a `$` prefix, unique regardless of case, moderated. **Changeable once every 30 days**, and the app owner can also change one by hand.
- **Q19, Signed-out link view:** a teaser with the exchange name, a ticker tape of members' avatars, tickers, and prices, and a big "Claim your ticker" button. The feed, captions, news, and trading appear only after signing in and joining.
- **Q21, SEC fine:** −3% on the poster's fundamentals (the Solid-tier down move), counted toward their −10% daily news cap, plus a feed badge.
- **Q22, Pile-on rule:** if at least max(3, 25% of other members) distinct people back out of one ticker within 30 minutes, and there's no confirmed bad news about it in the last 24h, trading pauses (same as a circuit-breaker halt) and the owner gets a private notice with freeze/block buttons. All thresholds are starting values.
- **Q23, Ticker change:** everything references the account id, so the app always shows the current ticker. Stored AI headlines keep their original text. The old ticker is reserved for 30 days, then released. The avatar keeps its saved options and doesn't reseed. The feed posts "$JAKE is now trading as $JAKEW".

## Verified facts

- Before this session the project file was `Claude.md`. Claude Code's documented name is `CLAUDE.md`, and the lowercase file was found only because the macOS filesystem ignores letter case.
- `CLAUDE.md` supports `@path` imports, which load the imported file into context at session start.
- The spec's Overview had already been changed by the owner to "No app install for v1. Users create an account," which agrees with Q2. The cut list and roadmap still listed accounts as cut, and those are now updated.
- `CLAUDE.md` had already settled the frontend framework (Next.js on Vercel), which the spec still listed as an open question.

## Risks

- **Email delivery:** signup verification and password resets depend on a custom SMTP provider. If its free tier, domain verification, or deliverability fails, nobody new can join. Set it up early in week 1.
- **Google inside in-app browsers:** detecting in-app browsers from the user agent is heuristic. If detection misses one, the Google button fails there, and email + password is the fallback.
- **Hype decay surprises holders:** waiting loses chips. The UI must explain "hype cooling off" or it will look like a bug.
- **Slow pile-ons:** a sell-off spread over hours slips under the 30-minute window. Tune it after watching real groups.
- **Single confirmer in 3-person groups:** one friend can confirm bad news alone. The daily −10% cap and the right of reply limit the damage.
- **Penny stocks can sting:** a long run of confirmed bad news can leave a friend far below the group. Watch how it feels in the first group chats, and fall back to a $10 floor if needed.
- **Ticker squatting:** global tickers mean good names go to the earliest accounts.

## Deferred

- **Line boil (Q8):** deferred by the owner, who will look at where boil might make sense and decide later. Reopen once the static drawn UI exists.

## Open threads

- Starting values to tune once real groups play: per-share hype step, hype half-life (3 days), tier percentages, closing-bell time, halt length, news window, pile-on thresholds, member cap (20).
- Final product name (Mutuals is a working title).

## Added after the grill (Dec 14, 2026)

Two features the owner added afterwards. Their full rules are in `App-Design-Doc.md` under Price model → Market factor.

- **Market factor:** price is now Fundamentals × Hype × Market. Market starts at 1.0, stays between 0.90 and 1.10, and is gently pulled back toward 1.0. Chosen over a pure random walk, which would let an idle stock wander 15–20% over a few months and outweigh real news. It was also chosen over a daily reset, which makes the chart jump back at midnight.
- **Daily ticks:** every listed stock ticks along a seeded random path every 15 minutes, ending each day within ±1% of its open. There's no reason or notification; it only exists so charts always move. This **replaces Q6's hourly snapshots**. Rows are now written every 15 minutes for every stock, and thinned to hourly after 7 days.
- **Street chatter:** a separate mechanism from the ticks. Each stock has a 20% daily chance of a 2–5% move up or down, with a funny reason written as if from a made-up trader. Reasons come from a pre-approved template library rather than live AI, so they are free, instant, and can never touch blocked topics or say anything about the real person. The ticker owner gets an in-app notification, the feed shows the move with a "Street chatter" tag, and it can be shared as a card.

## Added Dec 16, 2026: props, gossip, hours, and seasons

From the owner: stock prices should move mostly on how someone does each day, not on news that can be made up. These replace "24/7 trading", the +20% / −10% news cap (decision 5), and "seasons are v2".

- **Props pay chips and move the stock.** The owner chose both: a right pick pays the bet at the question's odds, and the stock moves with the bet, the odds, and how all three went. Not betting does nothing. Rejected: moving the stock for skipping a day.
- **The move follows what the bet won or lost.** On a fair question the hits and misses balance out over time, so nobody's stock climbs just from playing a lot or by always picking favorites. The sweep bonus balances the same way on 50/50 questions.
- **Odds are fixed when the question goes up,** halfway between Kalshi's buy and sell prices. Rejected: live odds, which would need constant requests to Kalshi and pay friends differently for the same pick.
- **Postgres asks Kalshi itself,** with the `http` extension from a one-minute pg_cron job. Rejected: a Vercel cron, which would need a secret, a public route, and a plan that allows frequent runs.
- **Music and TV only twice a week.** On Dec 16, 2026, none of Kalshi's open entertainment markets settled daily. The weekly ones that settle on time are Netflix's Top 10 (Tuesday) and album sales (Sunday).
- **Left out because they settle late:** airport passenger counts (weekends come out on Monday), YouTube's daily chart (sometimes days late), and western cities' temperatures (an hour or two after the rest).
- **Gossip moves fundamentals by at most 3% a post,** so the most a made-up post can do is well under a good day of props. Showing whether the poster has shares does the rest.
- **33 shares at most** means no one friend can crash a stock by leaving. Two people each backing with 33 in a day can still set off the 40% pause.
- **Chips on Sunday's props come out of the new season.** Rejected: settling them in the old one, which would hold up the result until Monday.

## Added Dec 17, 2026: the market engine and the pool

The owner asked for prices that move on their own all day like a real market, trades priced by an automated market maker, and, for groups of 2–3, more frequent movement and more random events. These replace decision 2 (stored hype with lazy decay), the "Daily ticks" and once-a-day "Street chatter" above, and the 100-share / 33-per-friend limits. The math is in `docs/market-engine.md`.

- **Two prices.** The reference price (fundamentals × market) is what props, gossip, and the engine say. The market price is the pool's, and is what people trade at. Rejected: having the engine move the traded price directly, which would mix trading and the market into one number nobody could explain.
- **A constant-product pool per stock, with k = depth² × reference price.** When the reference price moves, k moves and the pool's share count stays, so the market price moves by exactly the same percentage and any trading premium carries over. This is the re-anchoring rule, and it can't double-apply a move or touch anyone's chips. Rejected: adding or removing pool chips on each reference move (the same result, but stored state that can drift), and resetting the pool to the reference price (it would wipe out what trading did).
- **Cooling off is the pool drifting back toward rest,** with a 72-hour half-life on every engine step. It does the job hype decay did, without a second number.
- **No share caps.** The pool can always sell, so nobody waits for someone else to back out, and the curve makes cornering a friend expensive instead: 50 shares moves a stock about 11%, and a whole balance buys about 90. A 0.5% fee, burned, makes flipping cost something. The pile-on rule and the 40% circuit breaker still apply.
- **A step every 2 minutes, events about 6 times a day per stock.** The owner wanted small groups to see things happen. Events are capped at 40 an exchange day, so a group of 20 isn't flooded. Each event has a kind (momentum surge, correction, comeback, …) that shapes the next few hours, and keeps the approved Street chatter jokes as its reason. Only moves of 2% or more ring the owner's bell.
- **The engine runs in Postgres from the existing one-minute pg_cron job.** It's safe to run twice or after an outage: stocks move only for whole steps since they last moved, with row locks that skip a stock another run holds. Rejected: a Vercel cron or a worker, for the same reasons props run in Postgres.
- **Market bounds widened from ±10% to ×0.5–×2,** with a pull back toward 1. With events of up to 10%, ±10% bounds would have pinned stocks at the edge. Props and gossip still move fundamentals, which the market multiplies, so real friends still matter more over a week.
- **Charts get 1H, 24H, 7D, 1M, and All.** The longer ranges reach across seasons, since a week-long season would otherwise make 1M and All the same as 7D.

