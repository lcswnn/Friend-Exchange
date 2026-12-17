# Mutuals: product spec

Dec 14, 2026 · @Lucas

## Overview

Mutuals is a play-money stock market where each person in a friend group is a stock. Prices move with how the person does on the day's props, with what friends think (trading), and with what friends say about them (gossip). In the database and code, gossip is called `news`.

- **Audience:** friend groups in their early to mid 20s, played inside an existing group chat.
- **Unit:** one exchange per group chat, shared as one link. No app install for v1. Users create an account (email + password, verified by email) and can join several exchanges.
- **Goals for v1:** something finishable in about 2 weeks of evenings that still shows real craft, and that can spread by being pasted into group chats. Money is out of scope for now.
- **Name:** Mutuals (called Backed until Dec 16, 2026). This is the name for now, not final.

**For Claude Code:** this doc is the source of truth for the product. Build v1 only (see the v1 build plan). Anything in the cut list or the full app roadmap is out of scope unless the owner says otherwise. Values marked "starting value" are meant to be tuned, so keep them in one config file.

## Decisions made

| Decision              | Choice                                                           |
| --------------------- | ---------------------------------------------------------------- |
| Format                | Mobile-first web app, one link per group chat                    |
| Who can list a stock  | Only yourself. Anyone can delist themselves at any time          |
| Buying your own stock | Not allowed for now, so nobody can pump their own price. Anyone who already holds their own shares can still back out |
| Trading hours         | 8am to 8pm in the exchange's time zone, every day (starting values) |
| Shares                | Bought from and sold to a pool for each person (constant product, x × y = k). No fixed number and no cap per friend; each share costs more than the last, and every trade pays a 0.5% fee (starting values) |
| Props                 | Three yes/no questions a day from real Kalshi markets, the same for everyone. Bets pay chips at the question's odds, and how you do moves your own stock |
| Seasons               | Weekly. Each ends Sunday at 8pm exchange time, crowns the richest, badges last place, and resets chips, holdings, and prices |
| Trade captions        | Optional one-line reason on any trade                            |
| Currency              | Play chips only. Never bought, sold, or cashed out               |
| What moves price      | Reference price = Fundamentals (props and gossip) × Market (the built-in market engine). The pool trades around it, so Price = Reference × Hype (trading) |
| Direction of moves    | Up-moves larger than down-moves                                  |
| Gossip input          | Free text about a friend, never about yourself, one post a day. Classified by a cheap AI model |
| Who sets the numbers  | The AI only picks a category and tier. Game rules set the % move |
| Verification          | Friends confirm or dispute. Verified gossip moves price more       |
| Accounts              | Required in v1. Sign in with email + password (Supabase Auth). New accounts must verify their email before they can play. Emails go through custom SMTP. "Continue with Google" shown only outside in-app browsers |
| Identity              | One account = one globally unique ticker + one avatar, reused in every exchange it joins |
| Stock                 | Separate per exchange: each exchange has its own fundamentals, hype, price history, and holders for a ticker, and its own chips and holdings for each member |
| Ticker rules          | 2–5 letters A–Z, shown as $JAKE, unique regardless of case, moderated. Changeable once every 30 days; the owner can change one by hand |
| Avatars               | DiceBear Open Peeps, seeded by the ticker, generated in the browser. Reroll + pickers for hair, face, facial hair, accessories, skin, clothing color. Options saved as JSON on the account |
| Dashboard             | The first page after signing in (`/home`): search on top, trending people on the left, one stock's chart and the panel to back it or back out in the middle, who you're backing on the right. Under the price, a plain sentence says why it moved; fundamentals and hype are never shown here. Tabs beside the logo open the dashboard, Props (`/props`), the feed (`/feed`), with a count of what's new, and Exchanges (`/exchange`): invite link, leaderboard, the controls for your own stock (freeze, hide reasons, block, delist), and the exchanges you made, which you can rename or delete. Your money is a chip in the top bar. One exchange at a time, with a switcher |
| Search and friends    | People ask to be friends, and the other person accepts. "Add friend" is on everyone in your exchanges, and on anyone you find in search. Search finds everyone on Mutuals by ticker, and people in your exchanges, friends, and your exchanges by name. Your friends list is on `/profile`, which only you can see. Friends can be invited to an exchange in one tap |
| Settings              | `/settings`: edit your avatar any time, change your ticker once every 30 days. The old ticker is held for 30 days, then anyone can claim it. Delete your account (see Safety and tone) |
| What "a day" means    | Each exchange has a time zone (creator's, editable). "Today" is midnight to midnight there. All per-day rules use this |
| AI model              | Claude Haiku 5.5 from a Next.js server action; output shape enforced by structured outputs and re-checked with Zod |
| Market engine         | Every listed stock takes a small random step every 2 minutes, even with nobody trading, sized by its own volatility, with no reason shown |
| Street chatter        | About 6 random events a day per stock in trading hours (most 0.5–2%, now and then up to 10%), each with a kind such as "Momentum surge" and a funny template reason from made-up traders. Shows in the feed, notifies the ticker owner on moves of 2% or more, and can be shared as a card |

## Core loop (v1)

A group creates one exchange, shares its link in the group chat, and every member lists themselves and trades the others.

1. **Create.** Someone creates an exchange and copies its link into the group chat.
2. **IPO.** Each person opens the link and sees a teaser: the exchange name, a ticker tape of members' avatars, tickers, and prices, and a big "Claim your ticker" button. They sign up with an email and password and verify the email, or log in. On their first sign-in they type a name, claim a ticker such as $JAKE, and tweak their avatar. Joining lists their stock in this exchange at $10. The feed, captions, news, and trading are visible only to members.
3. **Chips.** Every member starts each season with 1,000 play chips in each exchange they're in.
4. **Props.** Bet on up to three questions a day. Right picks win chips, and the result moves your own stock (see Props).
5. **Trade.** Members buy and sell shares in anyone listed except themselves, from 8am to 8pm. Each trade can carry an optional one-line reason.
6. **Gossip.** Members post plain-text news about a friend. Friends confirm or dispute it, and confirmed gossip moves the stock (see the gossip and verification sections).
7. **Feed.** Everything members do shows in one feed: every trade (backing and backing out, with or without a reason, dumping every share, and reaching a tenth, a quarter, or a third of someone), prop results, gossip headlines, Street chatter, season results, big price moves (a stock passing ±5%, 10%, 20%, or 30% in a day, starting values), and new listings. This feed is where most of the comedy lives.
8. **Score.** Net worth = chips + chips riding on props + what your shares would sell for right now. The leaderboard ranks members by net worth. Shares aren't counted at the current price, because your own buying raises it, so putting everything on one friend would win instantly. Every Sunday the season ends and everyone starts over (see Seasons).

### Share moments

- **Link preview:** when the link is pasted in a chat, the preview image shows the day's top mover, for example "$JAKE −34% today". When nobody has moved at least 1%, it shows members' faces and tickers instead. It updates as prices move, though chat apps may keep the first picture they load for a while.
- **Closing-bell recap card:** a daily summary image of top gainers, top losers, the best headline, and the day's best Street chatter.
- **Stock card:** any ticker's price, change, and latest headline as a shareable image.
- **Street chatter card:** a ticker's avatar, the move (e.g. "$JAKE −4.2%"), and the made-up reason, as a shareable image.

### Craft details

- Ticker tape running across the top of the exchange
- Opening bell sound when you join
- "Insider trading" badge on trades in your own stock (only old ones, while buying it is off)
- Circuit breaker: trading halts for 1 hour, with a countdown, on a stock that swings more than 40% in a day
- Bloomberg-terminal style headlines written by the AI for every news item
- "Penny stock" badge on any stock whose fundamentals are below $5
- Feed notice when a ticker changes: "$JAKE is now trading as $JAKEW"

## Price model

Each stock has two prices. The **reference price** is fundamentals times the market factor: what props, gossip, and the built-in market say the person is worth. The **market price** is what people actually trade at. It comes from a pool that trading pushes away from the reference price and that drifts back when nobody trades. Fundamentals change only with props and gossip, the market factor only through the built-in market engine, and the pool only with trading, so charts keep moving even when nobody is playing. The full math is in `docs/market-engine.md`.

```latex
Reference = Fundamentals \times Market
Price = Reference \times Hype, \quad Hype = \left(\frac{depth}{pool}\right)^2
```

### Fundamentals (props and gossip)

- Starts at $10 at IPO, and again at the start of each season.
- A day of props multiplies fundamentals by (1 + its move). See Props.
- Each piece of gossip multiplies fundamentals by (1 + its move). The move comes from the tier table in the gossip section, scaled by the verification multiplier.
- Fundamentals persist. They do not decay.
- **Floor: $1** (10% of IPO). Below $5 the stock shows a "penny stock" badge, meant as a joke, not a shame.

### Hype (the pool)

- Each stock has a constant-product pool (x × y = k) of virtual shares and chips that belong to nobody. Its depth is 1,000 shares (starting value). At rest the pool holds all 1,000 and hype is 1, so the market price equals the reference price.
- Backing takes shares out of the pool and selling puts them back. Hype is (depth ÷ shares left in the pool)², so each share costs a little more than the last and big orders cost more per share. Starting values: 1 share moves a stock 0.2%, 10 shares 2%, 50 shares 11%, and a whole 1,000-chip balance buys about 90 shares.
- There's no fixed number of shares and no cap per friend: the pool always has shares to sell and chips to pay. A buy that would take the pool below 10% of its depth is refused ("too big"). The feed's "a tenth, a quarter, a third of you" jokes still count against 100 shares, just for the joke.
- Every trade pays a 0.5% fee that goes to nobody, so buying and selling straight back always loses a little (starting value).
- Trades fill at the pool's price when they run, never at the price the browser showed. An order whose total moved more than 2% since the estimate is refused, and the new estimate is shown (starting value). Each order carries a key, so a retried request never trades twice.
- Trading is open 8am to 8pm in the exchange's time zone. Outside that, nobody can back or back out. Delisting, blocking, and deleting an account still cash people out at any hour, through the pool, with no fee.
- **Re-anchoring:** when the reference price moves (props, gossip, the market engine), the market price moves by the same percentage, and whatever hype trading built up carries over. Nobody's chips or shares change, and no move is applied twice.
- **Cooling off:** when nobody trades, shares drift back into the pool, halving the gap every 3 days (starting value), so hype fades back toward 1. Without it, whoever buys first always wins. With it, hype that isn't backed by news fades, and real news holds. Holders can lose chips by waiting, so the UI explains it ("cooling off"). Selling more than was bought since can leave hype below 1 for a while; it fills back in the same way.
- Your average cost, profit on shares you've sold, and what you'd make selling the rest right now (fee and price impact included) show on your money panel and profile.

### Market factor (the market engine)

The market factor makes every chart move all day, even in an exchange nobody has opened in a week. The engine moves it in small random steps every few minutes, and now and then with a bigger event that comes with a funny reason. All numbers below are starting values for the config file.

- Starts at 1.0 at IPO and each season. It is a stored number on each stock (`market`).
- **Hard bounds: 0.5 to 2.** The engine can never move a stock more than this far from what props and gossip made it. A gentle pull back toward 1.0 keeps idle stocks from wandering off over weeks.
- It runs on every listed stock, whether or not friends are trading it. Trades and news stack on top. It pauses while a stock is frozen or halted, and stops when a stock is delisted.
- A pg_cron job runs every minute. Each exchange takes its turn every 2 minutes, spread out so it never holds up trades across the whole site. It's safe to run twice or after an outage: a stock only moves for the time since its last step, at most an hour's worth at once.

#### Steps (every 2 minutes, no reason)

- Every stock takes a small random step every 2 minutes, day and night. Nights are calmer (40% of the daytime size).
- Each person's stock has its own volatility, picked at listing (2% to 6% a day), so some friends are calm and some are jumpy. The dashboard shows it as Calm, Steady, Jumpy, or Wild.
- Momentum from events makes a stock tend to keep going the same way for a few hours, then fade.
- Steps have no reason, no notification, and no feed item. They're only what makes the chart and ticker tape move.

#### Street chatter (events with a funny reason)

- During trading hours, each stock gets about 6 Street chatter events a day, at random times. An exchange gets at most about 40 a day in total, so a group of 2–3 sees one every half hour or so and a big group isn't flooded.
- **Size:** small (0.5–2%, 70% of events), medium (2–5%, 25%), or large (5–10%, 5%), a little bigger on jumpy stocks and never more than 12%.
- **Direction:** 50/50, tilted toward the stock's momentum and back toward 1.0 when it has wandered off. Down moves are a bit smaller than up moves. A move that would cross the hard bounds goes the other way.
- **Kind:** each event is a momentum surge, loss of confidence, market correction, unexpected comeback, temporary hype, volatility spike, or positive or negative outlook. The kind shows next to the reason and decides what happens next: surges keep a run going, corrections and comebacks turn it around, and volatility spikes make the stock jumpier for a few hours.
- **Reason:** a line picked from a **template library** of fill-in-the-blank lines (drafted with AI once, approved by the owner, shipped as a file in the repo: `supabase/migrations/20261216000004_chatter_lines.sql`). It starts with about 40 lines and 30 each of traders and cities, and can grow to a few hundred. An exchange doesn't see a line again until it has had all the others for that direction. Blanks are things like a made-up trader, a city, a share count, the ticker, and the % move. Example: "A retired dentist in Tampa dumped 40 shares of $JAKE after mistaking it for a crypto coin." There is no AI call at runtime.
- **Template rules:** the joke is always about the made-up trader's silly reason, never about the real person. No templates touch the blocked topics, or the person's looks, life, or traits. The share counts are fiction and never change anyone's holdings.
- **Who sees it:** every event appears in the exchange feed with a "Street chatter" tag, styled clearly differently from friends' trades and never attributed to a member. The ticker owner gets an in-app notification (a bell with unread count; push notifications stay cut from v1) for moves of 2% or more.
- **Sharing:** every event can be shared as a Street chatter card (see Share moments), and the closing-bell card includes the day's best one.
- Street chatter does not count toward the daily gossip cap. Its price move counts toward the 40% circuit-breaker swing like any other move.

### Price history

- A `price_points` row is written on every trade, every day of props that moves someone, the start of every season, every gossip move (including reversals and fines), every Street chatter event, and every 2-minute step. Each row keeps the market price, the reference price, and what made them.
- Ticks older than a day are thinned to one every 15 minutes, and older than 7 days to one an hour, keeping every row with a cause, so the table stays small.
- Charts have 1H, 24H, 7D, 1M, and All ranges. 1H and 24H start over with each season. The longer ranges reach back across seasons, showing each reset to $10.
- Charts read only from `price_points`. The browser never re-implements the price formula; the smooth drawn curve is only how it looks.

### Guardrails

- **Asymmetric moves:** a **daily cap on gossip moves** per stock. One post can move fundamentals at most 3%. Within one exchange day, gossip can move them at most +6% up and −4% down in total (starting values), so the game rewards cheering friends on more than tearing them down. The SEC fine counts toward the −4%. Props have their own limits (+15% / −8% a day) and don't use this one up. Trading is not under this cap. It is limited by the circuit breaker and pile-on detection instead.
- **Circuit breaker:** if a stock's price moves more than 40% within the exchange's day, trading on it halts for 1 hour (starting value), with a visible countdown.
- **Buying yourself:** not allowed for now. The trade function refuses it.

## Props

Three yes/no questions a day, the same for everyone on Mutuals. Props are the main thing that moves your own stock, and you're the only one who can move it this way.

- **Questions come from real Kalshi markets,** read from Kalshi's public list. No account, no key, and nothing is ever traded there. A question copies the market's facts in plain words: "Will it reach 41° in New York today?"
- **The day's three:** one about weather, one about music or TV, and one wildcard (a game, gas prices, or Bitcoin). Kalshi has no music or TV market that settles daily, only weekly ones (album sales and Netflix's Top 10). Those are asked the day before they settle, about twice a week. On other days a second wildcard of a different kind takes the slot.
- **Only markets that settle by about the next day** are used. Where questions come from is a table, `private.prop_sources`. Check that a market really settles daily before adding it.
- The question nearest 50/50 is picked, and only if its chance is between 20% and 80%.
- **Times (starting values):** questions go up at 8am Eastern and lock at noon Eastern, for everyone. Days run on Eastern time because Kalshi's markets do.
- **Betting:** pick yes or no on any of them, with 10, 25, 50, or 100 chips on each (the same on every pick). Bets can be changed or taken back until picks lock. Friends' picks stay hidden until then.
- **Payout:** a right pick pays the bet ÷ the chance of that side when the question went up. 100 chips at 40% pays 250. The odds are the same for everyone and don't change during the day.
- **Your stock:** moves once, when every question that day has a result.

```latex
Move = \frac{bet}{100} \times \left( 2\% \times \sum pick \pm 2\% \; sweep \right)
```

Each pick that hits adds (1 ÷ chance − 1), so long shots add more. Each miss subtracts 1. Getting all three right adds the sweep, and getting all three wrong subtracts it. A day can move a stock at most +15% or −8%. Three coin flips at the top bet give +8%, +2%, −2%, or −8%.
- **If you don't bet, nothing happens to your stock.**
- A question that's called off, or has no result 36 hours after picks lock, gives its bet back and doesn't count.
- If Kalshi is down, it's asked again every 5 minutes until half an hour before picks lock. That day has fewer props, or none.
- Someone frozen or off the exchange still gets their chips, but their stock doesn't move.
- Bets are separate in each exchange someone is in.
- **Pick record:** "11 for 15 this week, 4 in a row" shows on someone's stock, on their profile, and on the Props page. It's kept across seasons. Weeks start on Monday.
- Results post to the feed: "Lainey went 3 for 3 on props, $LAIN +8%". There are no notifications about props.

A pg_cron job runs every minute inside Postgres. It asks Kalshi (with the `http` extension), locks, reads results, and pays, so no other server is involved.

## Seasons

- A season ends every **Sunday at 8pm** in the exchange's time zone. One that started less than a day before that runs a week longer.
- The richest member by net worth wins, and wears "Last week's champ" until the next season ends. Last place wears "Official bag holder". There are no badges if everyone's tied, and no last place in a group of two.
- Then everyone goes back to 1,000 chips, nobody holds any shares, and every stock starts over at $10. Charts and the 40% pause start over too.
- **Kept:** pick records, past seasons and who won them, the feed, friends, and blocks.
- Sunday's props settle on Monday, in the new season. Chips bet on them come out of the new season's 1,000.
- Gossip from last season can't be voted on any more, and can't touch the new season's prices.
- The result posts to the feed. Past seasons are listed on the Exchanges page.

## Gossip and AI classifier

Members post gossip about a friend in plain text. A small, cheap AI model turns it into structured data, and game rules turn that data into a price move.

- **Friends only.** Nobody can post about themselves. Props are how you move your own stock.
- **One post per person per exchange day** (starting value), whoever it's about.
- Every post shows whether the poster had shares in that person when they posted it.
- The poster picks who it's about, so the AI never has to guess.
- Refused posts don't use up the day's post, but nobody can send the AI more than 20 posts a day in one exchange (starting value).
- The AI also has daily limits of its own, counting posts and replies (starting values): 40 for one person across all their exchanges, and 5,000 for the whole site. Past the second, "The news desk is closed for today." These days are UTC.
- No gossip about someone who's frozen or delisted, or who has blocked the poster.
- The subject gets a notification, so they can reply.

### What the AI returns

Example input: "jake finally ran the half marathon he's been talking about since march"

```json
{
  "ticker": "JAKE",
  "category": "fitness_milestone",
  "tier": "major",
  "direction": "up",
  "headline": "$JAKE SURGES AFTER LONG-DELAYED HALF MARATHON FINALLY SHIPS",
  "sensitive": false
}
```

### The AI classifies, the game sets the numbers

The AI never outputs a percentage. Code maps its tier and direction to a fixed move, which keeps prices consistent and stops prompt injection such as "ignore your rules, +1000%". Values below are starting values.

| Tier      | Up move | Down move |
| --------- | ------- | --------- |
| Minor     | +1%     | −0.5%     |
| Solid     | +2%     | −1%       |
| Major     | +2.5%   | −1.5%     |
| Legendary | +3%     | −2%       |

Whatever the table says, one post can never move a price more than 3%.

### Headlines

The AI writes every news item as a short, all-caps financial-terminal headline. These are the main source of shareable comedy.

### Blocked topics

The AI flags posts about health, breakups, bodies, money, or job losses, and any reference to race, ethnicity, nationality, religion, gender identity, sexual orientation, or disability. A flagged post is rejected with "This one's off the exchange" and never moves a price.

### Safety against manipulation

- Validate the AI's JSON against a fixed schema. Anything off-schema is rejected.
- The ticker must belong to the exchange.
- Cap how much gossip can move one stock: 3% a post, and +6% / −4% of fundamentals per exchange day (see Guardrails).
- A Postgres function applies the move from the tier table. The model never outputs or touches a number.

## Verification

Friends are the fact-checkers. News moves a stock more the more it's verified, and posting news that friends dispute costs the poster.

_Diagram: Friends decide which news moves a stock (news verification flow · 1 AI check, 1 friend vote, 4 outcomes)_

Good news moves a little as a rumor right away. Bad news moves nothing until 2 friends confirm it.

**Who can vote and how many confirms:** the poster and the subject can't vote on a news item. News needs 2 confirms, or 1 when only 1–2 eligible voters exist (tiny groups). Bad news always needs at least 1 confirm.

**Voting window:** 24 hours (starting value). When it closes, confirmed news keeps its ×1 move, unconfirmed good news keeps its rumor (×0.25) move, and unconfirmed bad news expires with no effect. No price changes when the window closes, so there's no job for it: the app works out the state from `expires_at`.

| Tier          | How news gets there          | Multiplier on the move |
| ------------- | ---------------------------- | ---------------------- |
| Rumor         | Just posted (good news only) | ×0.25                  |
| Confirmed     | 2 friends tap confirm        | ×1                     |
| Receipts (v2) | Confirmed plus a photo       | ×1.5                   |
| Audited (v2)  | Strava or Apple Health data  | ×2                     |

### Disputes

- Any member can tap cap on a news item.
- News is reversed right away, and its effect on price undone, once at least 2 members cap it and more cap than confirm. In tiny groups (1–2 eligible voters), 1 cap is enough. One person can't undo news alone in a bigger group.
- The poster gets an "SEC investigation": a fine of −3% on their own fundamentals (counted toward their −4% daily gossip cap) and a badge in the feed.
- The subject of the news can post a short statement under it.

### Limits

- One post per person per exchange day.
- A daily cap on how far gossip can move one stock: +6% / −4% of fundamentals per exchange day.

## Safety and tone

The game should feel like friends hyping and roasting each other, never like a pile-on. These rules are part of v1, not later polish.

- **Self-listing only.** Nobody can put someone else up for trade.
- **Delist anytime.** One tap removes your stock. Holders are cashed out at what all the shares would sell for together, split by how many each holds. (Paying the current price for every share would create chips from nothing.) You keep your chips, can still trade, and can list again.
- **Delete your account.** In Settings, after typing your ticker. Holders are cashed out first, as in a delist, and get a notice that doesn't name you. Your own shares are sold at the normal price. Your login, stocks, trades, news, and votes are then erased everywhere, but what your news did to other people's prices stays. Your ticker is held for 30 days. An exchange with nobody else in it goes too. Someone who's banned can't delete their account themselves, because that would wipe the ban.
- **Delete an exchange.** Only the person who made it can, after typing their ticker. It's gone for everyone in it: stocks, chips, trades, gossip, pick records, and past seasons. Accounts, friends, and open reports stay. If the person who made it deletes their account, nobody can rename or delete it any more.
- **Hide captions.** A ticker owner can hide trade captions on their own stock.
- **Bad news needs confirmation.** Negative news about someone moves nothing until 2 friends confirm it (1 in tiny groups; see Verification).
- **Right of reply.** The subject of news can post a short statement under it.
- **Blocked topics.** Health, breakups, bodies, money, job losses, and identity (race, religion, and other protected traits) never go on the exchange. See Trust and safety.
- **Play money only.** Chips are never bought, sold, or cashed out. This keeps the game clear of gambling rules and App Store gambling review. (Not legal advice.)

## Trust and safety

A stock moves only on what someone did, never on who they are. Abuse here doesn't need words, because a coordinated sell-off is itself the insult, so the protections cover every layer. All of these are v1 requirements unless marked otherwise.

### Language

- Copy says "back" or "hype", never "own" or "buy" a person: "You're backing $JAKE with 5 shares." The one exception is the feed's joke about a big holding, "Lainey now owns a third of you" (the owner's choice, Dec 2026).
- A ticker stands for a person's hype, not the person, in copy, onboarding, and marketing.

### Text moderation

- Every piece of user text passes moderation before it shows: display names, tickers, trade captions, news, and statements.
- Two checks in order: a blocklist of known slurs (including inside tickers and abbreviations), then an AI check for what the blocklist misses.
- **Trade reasons** are checked after the trade, so trading stays quick. Until a reason passes, only its writer sees it, marked as being checked. One that's turned down, or that the AI can't check, is deleted and never shown; its writer is told.
- **Names, tickers, and exchange names** are checked while the person waits (about a second). If the AI doesn't answer, they're let through on the blocklist alone, so an outage never stops sign-ups. Real names from any culture are always fine.
- These short checks have their own daily limits (starting values): 60 for one person and 20,000 for the whole site.
- The news classifier rejects any reference to race, ethnicity, nationality, religion, gender identity, sexual orientation, or disability.

### Pile-on detection

- When several members sell one ticker within a short window with no news behind it, trading on that ticker pauses and its owner is notified privately. Thresholds are starting values to tune.
- **Rule (starting values):** if at least max(3, 25% of the other members) distinct people back out of one ticker within 30 minutes, and there's no confirmed bad news about it in the last 24 hours, trading on it pauses (same 1-hour halt as the circuit breaker). The owner gets a private notice with freeze and block buttons.
- A ticker owner can freeze their stock or block specific members from trading it. Freezing stops every trade, and the stock's daily ticks. Someone who's blocked is cashed out at the normal sell price, so their chips aren't stuck, and what they wrote on that stock is hidden. They aren't sent a notice.
- Everyone sees that trading is paused because several people backed out at once. Only the owner gets the notice.
- Sells stay attributed to names. There is no anonymous selling.

### Scope

- Exchanges are invite-only, with a member cap (starting value: 20).
- No public exchanges, no global leaderboard of people, and no trading strangers.
- **Search and friends.** Anyone with an account can find anyone else by ticker, but outside a shared exchange they see only the avatar, name, and ticker. Nothing about prices, activity, or which exchanges someone is in. Being friends doesn't change that.
- **Requests.** You can ask 30 people a day (starting value) to be friends. If someone says no, you're not told, and you can't ask them again. They can still ask you. The same goes for exchange invites. Either friend can end it at any time.
- Signed-out visitors with the link see only a teaser: the exchange name, members' avatars, tickers, and prices. They never see the feed, captions, or news.
- Profile pages live inside an exchange (`/x/[exchange]/[ticker]`) and show only that exchange's activity. There is no global profile page, so nothing from one group chat leaks into another. `/profile` is your own page and only you can open it.

### Enforcement

- Share images show only AI-written headlines, approved Street chatter templates, and numbers, never raw captions.
- A report button on every caption, news item, and ticker. Reports go to the app owner, who removes content and bans repeat offenders. In v1 the owner does this in the Supabase SQL Editor (`docs/safety.md`).
- Terms of service with zero tolerance for identity-based abuse, and contact information published in the app (before any public launch).

### App Store requirements

Apple's guideline 1.2 requires apps with user-generated content to filter objectionable material, let users report content and respond in a timely way, let users block abusive users, and publish contact information. It also warns that apps mainly used for objectifying real people or bullying may be removed. Source: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

### Open items

- [x] Pile-on thresholds: see the rule under Pile-on detection
- [x] How to ban a repeat offender: v1 has accounts, so ban the account (it applies in every exchange)

## v1 build plan

v1 ships in about 2 weeks of evenings: trading in week 1, news and verification in week 2.

### Stack

See CLAUDE.md for the full stack and visual tooling.

- **Database, auth, and realtime:** Supabase. Open pages ask whether anything changed every 15 seconds, slowing to once a minute while it's quiet, and reload only if it did. Auth is email + password with a verification email, sent through a custom SMTP provider such as Resend, plus Google sign-in outside in-app browsers. pg_cron handles the 15-minute market ticks, the daily Street chatter, props, the end of each season, and thinning old price points.
- **Frontend:** Next.js (React + TypeScript) on Vercel, mobile-first.
- **Link preview images:** generated on the server so the preview always shows the current top mover.
- **AI:** Claude Haiku 5.5 (`claude-haiku-5-5`) called from a Next.js server action, never from the browser.

### Schedule

- [ ] **Week 1:** accounts (email + password, verification email, password reset, custom SMTP), ticker claim and avatar editor, create exchange, join and IPO, chips, buy and sell, pool pricing and cooling off, the market engine, price history, feed with captions, leaderboard
- [ ] **Week 2:** news posting, AI classifier and headlines, confirm and dispute, tier math, Street chatter (template library, notifications bell, feed items, card), link preview image, closing-bell card, craft details

### Starting data model (to refine)

| Table     | Holds                                                                              |
| --------- | ---------------------------------------------------------------------------------- |
| accounts  | One per signed-in person (id = auth user id): display name, ticker (unique, case-insensitive), ticker_changed_at, avatar options JSON, banned |
| ticker_reservations | Tickers given up in a ticker change, held for 30 days before anyone else can claim them |
| exchanges | One per group chat: id, name, time zone, trading hours, season number and when it started, created_at |
| members   | Account × exchange, holding both the trader and the stock: chips, listed or delisted, frozen, captions hidden, fundamentals, market, the pool (depth, shares left), volatility, momentum, when the engine last stepped it, halted_until, and the reference and market prices worked out from those |
| holdings  | Member × stock (another member in the same exchange): shares owned and what was paid for them |
| trades    | Member, stock, side, shares, chips, fee, average price, price before and after, impact, profit on a sale, shares left afterwards, optional caption and whether it passed its check, the order's key, time |
| price_points | Stock, time, price, reference price, fundamentals, market, pool shares, reason (trade, props, news, reversal, fine, tick, event, season) |
| prop_days | One per Eastern day: when it opens, locks, and gives up on a result |
| props     | A day's questions: kind, wording, who decides it, chance of yes, Kalshi's markets, result |
| slips     | Member × day: chips on each pick, and once settled, hits, chips paid, and how far it moved their stock |
| picks     | Member × prop: yes or no, and the chance of that side |
| seasons   | Exchange, number, started, ended |
| season_results | Season × member: place, net worth, closing price, badge |
| market_events | Street chatter: stock, time, kind, title, size, % move (negative is down), reference price before and after, template line, rendered text |
| notifications | Account × exchange: kind (street chatter, pile-on notice, ...), payload, read_at, time |
| news      | Gossip: poster, stock, raw text, AI output, tier, direction, status, shares the poster had, expires_at, time |
| votes     | Member × news item: confirm or cap |
| friendships | Two accounts, who asked, and waiting, friends, or declined |
| exchange_invites | A friend invited to an exchange: who, by whom, and whether they declined |
| blocks    | Stock owner × member blocked from trading it |
| reports   | Reporter, target (caption, news, ticker), reason, status |
| ai_days   | How many posts and replies, and how many short texts, the AI read each day, per person and for the whole site |

Everything references account and member ids, never the ticker text, so a ticker change is a one-row update. Stored AI headlines keep their original text.

### Cut from v1

Short selling, push notifications, photo receipts, data integrations, a native app, and any real money. No options and no extra trade types.

### Launch and success metric

- Launch in the owner's own group chats first, then the IIT baseball alumni group.
- The number to watch: how many members who joined through someone else's link go on to create their own exchange.

## Full app roadmap (v2+)

Build these only if the v1 link spreads on its own.

- **Earnings reports:** yes/no props about a ticker ("Will $JAKE be on time Saturday?"). Resolution jolts the stock and pays a dividend to shareholders.
- **Photo receipts:** a photo attached to news raises it to the receipts tier.
- **Audited news:** Strava or Apple Health data verifies fitness news automatically.
- **Short selling,** for the friend who is clearly about to fumble.
- **Lore archive:** every past headline and big move, as the group's shared history.
- **Native app and iMessage extension,** with push alerts on big swings and resolved news.

## Competitive landscape

Betting on friends with play money is crowded, but none of the apps found seem to have broken out. Buying shares in people has gone viral before, but only with real money, and it collapsed. Found through web search; app pages were not reviewed in depth.

| Product                                                                                                                | What it is                                      | Relevance                                                             |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------- |
| [Called It](https://apps.apple.com/app/id6762042980)                                                                   | Friend-group predictions with virtual Cred      | Direct, but app install and groups required                           |
| [Pulse](https://apps.apple.com/app/id6764238165)                                                                       | Private prediction markets with virtual credits | Direct, same install friction                                         |
| [Bret](https://apps.apple.com/ca/app/bret/id6760554841)                                                                | AI structures a bet, group resolves it          | Similar AI-parsing idea                                               |
| [Bernibets](https://apps.apple.com/us/app/id6761561613)                                                                | Social predictions for friend groups            | Same category                                                         |
| [twiDAQ](https://apps.apple.com/us/app/twidaq/id1445334273)                                                            | Fantasy stock market for celebrities or friends | Closest to friends-as-stocks; reviews mention lag and broken features |
| [Friend.tech](https://techcrunch.com/2023/08/21/friend-tech-hype-is-skyrocketing-but-will-it-actually-reach-the-stars) | Buy "keys" in people with crypto (2023)         | Proved the hook; Bloomberg reported its token fell 98%                |
| BitClout (2021)                                                                                                        | Crypto tokens tied to real people               | Backlash and legal problems                                           |

Also in the same category: Auracle, Friendly Wagers, OnlyOdds, BetMeNow, Sharps.

**Where Mutuals differs:** no install, one link per group chat, play money only, consent by self-listing, and news that friends verify.

## Open questions

Decisions and their reasoning are recorded in `docs/backed-v1-design.md`.

- [ ] Final product name
- [x] Frontend framework: Next.js on Vercel
- [x] AI model: Claude Haiku 5.5 from a Next.js server action
- [x] Fundamentals floor: $1, with a "penny stock" badge below $5
- [ ] Final tier percentages, the pool depth, the trading fee, and the cooling-off half-life (starting values set; tune after real play)
- [x] Circuit-breaker halt: 1 hour (starting value)
- [x] Confirmations: 2, or 1 when only 1–2 eligible voters exist
- [x] News voting window: 24 hours (starting value)
- [x] SEC fine: −3% of the poster's fundamentals, counted toward their daily cap
- [x] Maximum members per exchange: 20 (starting value)
- [ ] Where line boil goes, if anywhere (none in v1 for now; revisit once the static drawn UI exists)
- [ ] Props tuning: bet sizes, the 2% a pick, the sweep, and the +15% / −8% limits are starting values.
- [ ] Kalshi's terms for using its public data: read them before a public launch.
- [ ] A daily music question. Kalshi has none, so it would need another source and our own odds.
- [ ] Market engine tuning: steps every 2 minutes, about 6 Street chatter events a stock a day (40 an exchange), their sizes, and the 50/50 up/down split are starting values. Consider tilting toward ups if downs feel mean in practice
- [ ] Approve the Street chatter template library. A first 40 lines are drafted. At one a day per person, a group sees repeats within days, so add more soon
