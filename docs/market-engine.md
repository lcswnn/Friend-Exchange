# The market engine and the pool

How Mutuals prices move on their own, and how trades are priced. The code is in `supabase/migrations/20261217000005_amm_market_engine.sql`. Every number below is a starting value in `src/lib/price-rules.ts`, mirrored in `private.price_rules()`; a database test fails if the two disagree.

## Two prices

| Name | Formula | Moved by | Column |
| --- | --- | --- | --- |
| Reference price (R) | fundamentals × market | Props and gossip (fundamentals), the engine (market) | `members.reference_price`, generated |
| Market price (P) | R × (L / x)² | The reference price, and trades | `members.market_price`, generated |

- `fundamentals` moves only through `private.set_fundamentals` (props, gossip, reversals, fines), exactly as before.
- `market` moves only through the engine (`private.market_step` and `private.market_event`). It stays between 0.5 and 2.
- `x` is `members.pool_shares`, the shares left in the stock's pool. `L` is `members.pool_depth` (1,000 shares).
- People trade at P. Charts, the leaderboard, net worth, and every "price" in the app are P.
- (L / x)² is what the landing page calls hype. It's 1 when the pool is at rest (x = L), above 1 after people back the stock, and below 1 after people sell into it.

Because `reference_price`, `pool_cash`, and `market_price` are generated columns, nothing can store a price that disagrees with its inputs.

## The pool (constant product)

Each stock has a virtual pool of `x` shares and `y` chips with x × y = k.

- k = L² × R, so at rest (x = L) the pool holds y = L × R and the spot price is y / x = R. **The pool's starting y/x equals the reference price.**
- In general, y = k / x and the spot price is P = y / x = k / x² = R × (L / x)².

### Backing (buying) n shares

```
x' = x − n
cost before fee = k / x' − k / x
fee            = cost × tradeFee (0.5%)
you pay        = cost + fee, rounded up to the cent
price after    = k / x'²
```

- A buy that would leave fewer than `poolFloor` × L shares (10%, so 100) in the pool can't fill. The trade answers `too_big`. That's what stops the pool from running dry: price goes to infinity as x → 0, so the floor is reached long before.
- `private.max_buy` solves the curve for the most shares a balance can buy (fee included), then steps down if cent rounding tipped it over.

### Backing out (selling) n shares

```
x' = x + n
proceeds before fee = k / x − k / x'
fee                 = proceeds × tradeFee
you get             = proceeds − fee, rounded down to the cent
```

- Rounding always favors the pool (buys round up, sells round down), so no sequence of trades can make chips out of thin air.
- The fee is burned: it goes to nobody. Buying and immediately selling always loses chips.

### What the numbers feel like

At L = 1,000 on a $10 stock, starting from rest:

| Order | Price impact |
| --- | --- |
| 1 share | +0.2% |
| 10 shares | +2.0% |
| 50 shares | +10.8% |
| 100 shares | +23.5% |
| 500 shares | +300% |

A whole 1,000-chip balance buys about 90 shares. The 100-shares-per-person and 33-per-friend limits are gone: there's no fixed supply, and the curve makes cornering a stock expensive instead.

### Rules every trade follows (`public.trade`)

1. Lock the trader and the stock, always in id order, so trades at the same moment queue instead of deadlocking.
2. If an idempotency key was sent and a trade with that key already exists for this trader, return that trade's summary with `repeated: true`, without trading again. A unique index on `(member_id, idempotency_key)` backs this up.
3. Check listing, blocks, freeze, halt, trading hours, and shares held. Buying yourself is refused.
4. Quote from the pool **as it is now**, never from what the browser was shown.
5. If the real total is more than 2% (`priceSlip`) worse than the total the browser showed, refuse with `price_moved` and the new total. The browser then shows the new estimate.
6. Move chips, holdings, and `pool_shares` in the same transaction, save a price point, and record the trade with its fee, average price, price before and after, impact, and (on a sale) realized profit.

All chips are `numeric(14,2)`. Balances can't go negative: chips have a `check (chips >= 0)` constraint, and holdings a `check (shares > 0)`.

### Average cost and profit

- `holdings.paid` is what's been paid, fees included, for the shares still held. The average cost is paid ÷ shares.
- A sale takes its share of `paid` with it. Realized profit = what the sale paid − that share of `paid`, saved on the trade (`trades.realized`).
- Unrealized profit = what your shares would sell for right now, after fee and price impact, minus `paid`. It's never priced at the spot price, because selling moves the price.

### Cash-outs nobody chose

Delisting, blocking, bans, and deleted accounts still cash holders out through the pool, with no fee. On delist, all holders' shares are sold together as one order and the chips are split by share count. Then the pool goes back to rest.

## Re-anchoring

When R changes (an engine step, an event, props, gossip), k = L² × R changes with it and **x stays where it is**. So:

- P moves by exactly the same percentage as R. A +10% gossip move is +10% on the market price, once.
- The pool's depth and every trading premium (x below L) or discount (x above L) carry over unchanged.
- Nobody's chips or shares change. Only the pool's virtual chips (y) change, and they belong to nobody.
- Nothing is applied twice: R is the only input that moves, and P is computed from it, never adjusted separately.

### Premium cooling

On every engine step, x drifts back toward L, halving the gap every 72 hours (`premiumHalfLifeHours`). This pulls P back toward R when nobody trades. It replaces the old "hype cooling off" and has the same purpose: a pump with no news behind it fades, and holders can lose chips by waiting. The app calls a stock "cooling" while P is more than 1% away from R.

## The engine

`pg_cron` runs `private.run_due_markets()` every minute. Each exchange takes its turn every `stepMinutes` (2), spread over the minutes by `private.market_turn`, so the site's exchanges never all lock at once.

### One step for one stock (`private.market_step`)

1. **Premium cools** (above).
2. **Momentum fades** (half-life 12 h) and any volatility spike fades back to the stock's own volatility (half-life 6 h).
3. **The market factor takes a log-normal step**:
   ```
   ln M += (momentum × calm − marketPull × ln M) × dt + volatility × calm × √dt × Z
   ```
   - dt is in days, Z is a standard normal draw (Box–Muller).
   - `volatility` is per day. Each stock gets its own at listing, between 2% and 6% (`base_volatility`), so some friends are calm and some are jumpy.
   - `marketPull` (0.3 a day) keeps idle stocks from wandering off over weeks.
   - Outside trading hours, `calm` is 0.4, so nights are quieter but charts still move.
4. **Maybe an event.** During trading hours only, with a chance sized so each stock gets about `eventsPerDay` (6) a day. A busy exchange caps the whole exchange at `eventsPerExchangeDay` (40), so a 3-person group sees about 18 a day and a 20-person group about 40.
5. Save a price point (`tick`, or `event`) and run the 40% circuit-breaker check.

### Events (`private.market_event`)

| Size | Chance | Move |
| --- | --- | --- |
| Small | 70% | 0.5–2% |
| Medium | 25% | 2–5% |
| Large | 5% | 5–10% |

- The size is scaled by √(volatility / 4%), clamped to ×0.7–×1.5, so jumpy stocks jump further. No event moves more than 12%.
- **Direction:** 50/50, tilted toward the stock's momentum, and back toward a market of 1 when it has wandered off. The odds are always between 15% and 85% (`private.event_up_chance`).
- Down moves are ×0.8 the size of up moves, matching the spec's rule that up-moves beat down-moves.
- A move that would leave the 0.5–2 bounds goes the other way.
- **Kinds** decide what happens next:

| Kind | When | Effect afterwards |
| --- | --- | --- |
| Momentum surge / Loss of confidence | Medium or large moves, half the time | Pushes momentum (±0.06 a day) |
| Positive / Negative outlook | Other moves | Nudges momentum (±0.03) |
| Temporary hype | Some small up-moves | None: the pull fades it |
| Unexpected comeback | Up-move when market < 0.97 | Turns momentum up |
| Market correction | Down-move when market > 1.03 | Turns momentum down |
| Volatility spike | 10% of events | Doubles volatility (max 20%/day) for a few hours |

- Each event is saved to `market_events` with its kind, title, size, % move, a Street chatter joke (`private.chatter_joke`, from the approved template library), and the reference price before and after. A unique index on `(stock_id, created_at)` stops a retry saving the same event twice.
- Every event shows in the feed as Street chatter. The owner's bell rings only for moves of 2% or more (`eventNotifyMove`), so a busy day doesn't bury everything else.

### Safe to retry, restart, and run twice

- **Same moment twice:** a stock moves only for whole steps since `market_step_at`, and that moves forward in the same transaction. A second run finds nothing due.
- **Two workers at once:** each locks stocks with `for update skip locked`, then re-checks they're still due. One worker moves a stock; the other skips it.
- **After an outage:** the next run catches up, at most `catchUpSteps` (30) steps a stock, the first covering any extra time. Long outages don't replay hours of events.
- **Frozen or paused stocks** stand still. Their `market_step_at` moves forward anyway, so they don't catch up afterwards.
- **One bad exchange** logs a warning and the rest still move.

## History and charts

Every engine step, event, trade, props move, gossip move, and season start writes a `price_points` row with the market price, reference price, fundamentals, market factor, pool shares, and reason.

- **Dashboard chart (1H, 24H):** comes with the page from `private.chart_points`. It's every point from the past hour, one every 15 minutes for the past day plus every point with a cause, one every 3 hours for a week, then one a day. It starts at the season's start.
- **Longer ranges (7D, 1M, ALL):** fetched when picked, from `public.price_history`, about 240 points, across seasons. Season starts show as the reset they were.
- **Thinning** (`private.thin_prices`, daily): ticks older than a day keep one per 15 minutes; older than a week, one per hour. Points with a cause are kept.
- Charts only ever plot saved points. The curve smoothing in `StockChart` is visual only.

## Running it

- The migration reschedules the existing `market` cron job, so applying it is the whole deploy. `supabase db push` (or the SQL editor) applies it to the hosted project.
- Existing stocks keep their current price: each pool is set to the size that gives the old hype after its decay.
- Tests set `market_step_at` far in the future for stocks they make, so the live cron job doesn't move them. Engine tests call `private.run_market` with explicit times.

## Tuning

All of these live in `src/lib/price-rules.ts`:

- `poolDepth`: deeper pools move less per share. Doubling it roughly halves the impact of an order.
- `stepMinutes`, `eventsPerDay`, `eventsPerExchangeDay`: how often charts and events move.
- `events`, `volatilityMin`/`volatilityMax`, `marketPull`, `marketMin`/`marketMax`: how far.
- `premiumHalfLifeHours`, `tradeFee`, `priceSlip`.

After changing one, change `private.price_rules()` the same way in a new migration.
