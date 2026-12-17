-- The market engine and the AMM. This replaces how prices moved and how trading was priced.
--
-- Before: price = fundamentals × hype × market. Hype was a linear curve that trading pushed up, and the market factor followed
-- a seeded ±1% path each day plus one Street chatter move.
--
-- Now there are two prices, each with one source of truth:
--   Reference price = fundamentals × market. Props and gossip move fundamentals, exactly as before. The market engine moves
--     market every few minutes: random ticks sized by each stock's volatility, momentum, a pull back toward 1, and random
--     events (momentum surges, corrections, comebacks...) that come with Street chatter jokes.
--   Market price = what the stock trades at. It comes from a constant-product pool: pool_shares (x) virtual shares and
--     pool_cash (y) virtual chips, with x × y = k = depth² × reference price. Market price = y / x = k / x².
-- Both pool_cash and market_price are generated columns, so the pool can never disagree with the reference price.
-- When the reference price moves (an engine step, an event, props, gossip), k moves with it and pool_shares stays put. That
-- is the re-anchoring: the spot price moves by exactly the reference price's move, the pool's depth is unchanged, and
-- whatever premium trading has built up (x below depth) or discount (x above depth) carries over. Nothing is applied twice,
-- and no one's chips or shares change. docs/market-engine.md has the full explanation.
--
-- Trading premiums still cool off: every engine step, pool_shares drifts back toward the depth, halving the gap every
-- premiumHalfLifeHours. That is the old "hype cooling off", done by the pool instead of a separate number.
--
-- The 100-share limit and the 33-share cap are gone: the pool always has shares to sell and chips to pay, so nobody has to
-- wait for someone else to back out. Prices rise faster the more is bought, which is what keeps one person from cornering a stock.

-- Rules -----------------------------------------------------------------------

-- Same as before, without hype, the share limits, and the old tick path and Street chatter numbers, plus the pool and the engine.
-- Keep in step with src/lib/price-rules.ts. A test compares them.
create or replace function private.price_rules() returns jsonb
language sql immutable set search_path = ''
as $$
  select '{
    "startChips": 1000,
    "maxMembers": 20,
    "ipoPrice": 10,
    "fundamentalsFloor": 1,
    "tradeFromHour": 8,
    "tradeToHour": 20,
    "personShares": 100,
    "poolDepth": 1000,
    "poolFloor": 0.1,
    "tradeFee": 0.005,
    "priceSlip": 0.02,
    "premiumHalfLifeHours": 72,
    "haltSwing": 0.4,
    "haltHours": 1,
    "pileOnPeople": 3,
    "pileOnShare": 0.25,
    "pileOnMinutes": 30,
    "propsOpenHour": 8,
    "propsLockHour": 12,
    "propsVoidHours": 36,
    "betMin": 10,
    "betMax": 100,
    "betMove": 0.02,
    "sweepMove": 0.02,
    "propsDayUp": 0.15,
    "propsDayDown": 0.08,
    "stepMinutes": 2,
    "catchUpSteps": 30,
    "marketMin": 0.5,
    "marketMax": 2,
    "marketPull": 0.3,
    "afterHoursCalm": 0.4,
    "volatilityMin": 0.02,
    "volatilityMax": 0.06,
    "volatilityNormal": 0.04,
    "volatilityCap": 0.2,
    "volatilityHalfLifeHours": 6,
    "volatilitySpike": 2,
    "volatilitySpikeChance": 0.1,
    "momentumKick": 0.06,
    "momentumMax": 0.2,
    "momentumHalfLifeHours": 12,
    "eventsPerDay": 6,
    "eventsPerExchangeDay": 40,
    "eventTilt": 0.2,
    "eventPull": 0.25,
    "eventDownScale": 0.8,
    "eventMax": 0.12,
    "eventNotifyMove": 0.02,
    "events": {
      "small": { "chance": 0.7, "min": 0.005, "max": 0.02 },
      "medium": { "chance": 0.25, "min": 0.02, "max": 0.05 },
      "large": { "chance": 0.05, "min": 0.05, "max": 0.1 }
    },
    "rumor": 0.25,
    "newsHours": 24,
    "newsConfirms": 2,
    "gossipADay": 1,
    "newsTriesADay": 20,
    "aiChecksADay": 40,
    "siteAiChecksADay": 5000,
    "textChecksADay": 60,
    "siteTextChecksADay": 20000,
    "newsPostMax": 0.03,
    "newsDayUp": 0.06,
    "newsDayDown": 0.04,
    "secFine": 0.03,
    "news": {
      "minor": { "up": 0.01, "down": 0.005 },
      "solid": { "up": 0.02, "down": 0.01 },
      "major": { "up": 0.025, "down": 0.015 },
      "legendary": { "up": 0.03, "down": 0.02 }
    },
    "seasonEndHour": 20
  }'::jsonb
$$;

-- Out with the old pricing -------------------------------------------------------
-- Everything that called these is replaced further down.

drop function private.max_shares(public.members, numeric, timestamptz);
drop function private.buy_quote(float8, float8, float8, int);
drop function private.sell_quote(float8, float8, float8, int);
drop function private.price(float8, float8, float8);
drop function private.shares_open(uuid, uuid);
drop function private.tick_market(float8, text, float8, float8, float8);
drop function private.tick_path(text, float8, float8);
drop function private.chatter_roll(text);
drop function private.chatter_market(float8, float8);
drop function private.street_chatter(public.members, text, float8, timestamptz);
drop function private.day_seed(uuid, date);
drop function public.trade(uuid, uuid, text, int, text, numeric);

-- Stocks: the pool and the engine's state ------------------------------------------

alter table public.members
  -- How many virtual shares the pool holds at rest. Deeper pools move less per share.
  add column pool_depth numeric not null default (private.rule('poolDepth'))::numeric check (pool_depth > 0),
  -- The pool's virtual shares now. Below the depth, trading has pushed the price above the reference price.
  add column pool_shares numeric check (pool_shares > 0),
  add column pool_updated_at timestamptz not null default now(),
  -- How much this stock swings: its own resting level, set at random when it's created, and the level now (spikes fade back).
  add column base_volatility float8 not null
    default (private.rule('volatilityMin') + random() * (private.rule('volatilityMax') - private.rule('volatilityMin'))),
  add column volatility float8,
  -- Drift per day, from events. Fades by half every momentumHalfLifeHours.
  add column momentum float8 not null default 0,
  -- The last moment the engine moved this stock. Steps go from here, so a step is never done twice.
  add column market_step_at timestamptz not null default date_trunc('minute', now());

-- Keep today's prices exactly where they are: the pool is set so that its price equals the old fundamentals × hype × market,
-- with hype cooled to now the old way (the extra above 1 halving every 3 days).
update public.members set
  pool_shares = round((pool_depth / sqrt(1 + (hype - 1) * power(0.5::float8, greatest(0, extract(epoch from now() - hype_updated_at)::float8) / (3 * 86400))))::numeric, 10),
  volatility = base_volatility;
alter table public.members alter column pool_shares set not null, alter column volatility set not null;

alter table public.members
  drop column hype,
  drop column hype_updated_at,
  drop column tick_day,
  drop column tick_open,
  drop column tick_part;
drop function private.hype_now(float8, timestamptz, timestamptz);

-- The prices, worked out by Postgres on every change, so nothing can leave them out of step.
alter table public.members
  add column reference_price numeric generated always as (round((fundamentals * market)::numeric, 8)) stored,
  add column pool_cash numeric generated always as (pool_depth * pool_depth * round((fundamentals * market)::numeric, 8) / pool_shares) stored,
  add column market_price numeric generated always as (pool_depth * pool_depth * round((fundamentals * market)::numeric, 8) / (pool_shares * pool_shares)) stored;

-- A new stock's pool starts at rest, and its volatility at its own resting level.
create function private.on_member_new() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.pool_shares := coalesce(new.pool_shares, new.pool_depth);
  new.volatility := coalesce(new.volatility, new.base_volatility);
  return new;
end;
$$;
create trigger members_new before insert on public.members
  for each row execute function private.on_member_new();

-- Price history --------------------------------------------------------------------

alter table public.price_points add column reference float8, add column pool_shares numeric;
update public.price_points set reference = fundamentals * market, pool_shares = round((private.rule('poolDepth') / sqrt(hype))::numeric, 10);
alter table public.price_points alter column reference set not null, alter column pool_shares set not null, drop column hype;
alter table public.price_points drop constraint price_points_reason_check;
-- 'event' is a market event from the engine. 'chatter' is the same from before there were several kinds.
alter table public.price_points add constraint price_points_reason_check
  check (reason in ('listed', 'trade', 'news', 'reversal', 'fine', 'tick', 'chatter', 'event', 'props', 'season'));

-- Market events --------------------------------------------------------------------

alter table public.market_events
  add column kind text not null default 'chatter' check (kind in (
    'chatter', 'momentum_surge', 'loss_of_confidence', 'market_correction', 'comeback',
    'temporary_hype', 'volatility_spike', 'positive_outlook', 'negative_outlook')),
  add column title text not null default 'Street chatter',
  add column size text check (size in ('small', 'medium', 'large')),
  add column direction text generated always as (case when move >= 0 then 'up' else 'down' end) stored,
  add column reference_before float8,
  add column reference_after float8;
alter table public.market_events alter column kind drop default, alter column title drop default;
-- One event per stock per moment. The engine never makes two, and this makes sure of it.
create unique index on public.market_events (stock_id, created_at);

-- Trades ---------------------------------------------------------------------------

alter table public.trades
  -- chips is what changed hands in all, fee included. The rest is how the order filled.
  add column fee numeric(14, 2) not null default 0,
  add column avg_price numeric(14, 4),
  add column price_before float8,
  add column price_after float8,
  -- price_after ÷ price_before − 1.
  add column impact float8,
  -- On a sale: what it paid, less what the shares had cost.
  add column realized numeric(14, 2),
  -- Sent with the order by the app. The same key twice is the same trade, so a retry never trades twice.
  add column idempotency_key uuid;
create unique index on public.trades (member_id, idempotency_key) where idempotency_key is not null;
create index on public.trades (member_id, created_at desc);

-- The AMM ----------------------------------------------------------------------------

-- Chips are kept to the hundredth. Rounding always goes against the trader, so tiny trades can't add up to free chips.
create function private.chips_up(p_chips numeric) returns numeric
language sql immutable set search_path = ''
as $$ select (ceil(round(p_chips, 6) * 100) / 100)::numeric(14, 2) $$;

create function private.chips_down(p_chips numeric) returns numeric
language sql immutable set search_path = ''
as $$ select (floor(round(p_chips, 6) * 100) / 100)::numeric(14, 2) $$;

-- An order against a pool. back takes shares out of the pool and puts chips in; out does the reverse. All numeric.
-- amount: chips before the fee. total: what the trader pays (back) or gets (out), fee included, in whole cents.
-- A buy that would take the pool below poolFloor of its depth can't fill, and comes back with every column empty.
create function private.amm_quote(p_reference numeric, p_depth numeric, p_pool numeric, p_side text, p_shares int, p_fee numeric,
  out amount numeric, out fee numeric, out total numeric, out pool_after numeric, out price_before numeric, out price_after numeric)
language plpgsql immutable set search_path = ''
as $$
declare
  v_k numeric := p_depth * p_depth * p_reference;
begin
  if p_shares is null or p_shares < 1 then raise exception 'An order needs at least 1 share'; end if;
  if p_side = 'back' then
    if p_pool - p_shares < p_depth * private.rule('poolFloor')::numeric then return; end if;
    pool_after := p_pool - p_shares;
    amount := v_k / pool_after - v_k / p_pool;
    fee := amount * p_fee;
    total := private.chips_up(amount + fee);
  elsif p_side = 'out' then
    pool_after := p_pool + p_shares;
    amount := v_k / p_pool - v_k / pool_after;
    fee := amount * p_fee;
    total := private.chips_down(amount - fee);
  else
    raise exception 'An order is back or out, not %', p_side;
  end if;
  price_before := v_k / (p_pool * p_pool);
  price_after := v_k / (pool_after * pool_after);
end;
$$;

-- The same, for one stock as it is now.
create function private.quote(m public.members, p_side text, p_shares int, p_fee numeric default private.rule('tradeFee')::numeric)
returns table (amount numeric, fee numeric, total numeric, pool_after numeric, price_before numeric, price_after numeric)
language sql immutable set search_path = ''
as $$ select * from private.amm_quote(m.reference_price, m.pool_depth, m.pool_shares, p_side, p_shares, p_fee) $$;

-- The most shares some chips can buy. Solves the curve, then steps back if rounding tipped it over.
create function private.max_buy(m public.members, p_chips numeric) returns int
language plpgsql immutable set search_path = ''
as $$
declare
  v_k numeric := m.pool_depth * m.pool_depth * m.reference_price;
  v_max int;
begin
  v_max := floor(least(
    m.pool_shares - v_k / (v_k / m.pool_shares + greatest(p_chips, 0) / (1 + private.rule('tradeFee')::numeric)),
    m.pool_shares - m.pool_depth * private.rule('poolFloor')::numeric));
  v_max := greatest(0, least(v_max, 100000));
  while v_max > 0 and coalesce((select q.total from private.quote(m, 'back', v_max) q), p_chips + 1) > p_chips loop
    v_max := v_max - 1;
  end loop;
  return v_max;
end;
$$;

-- Prices people see ------------------------------------------------------------------

-- p_at is kept so every caller stays the same. The price is the pool's, as of the last change to it.
create or replace function private.current_price(m public.members, p_at timestamptz) returns float8
language sql immutable set search_path = ''
as $$ select m.market_price::float8 $$;

-- What some shares would pay if they were sold now, after the fee.
create or replace function private.sale_value(m public.members, p_shares int, p_at timestamptz) returns numeric
language sql immutable set search_path = ''
as $$ select q.total from private.quote(m, 'out', p_shares) q $$;

create or replace function private.save_price(m public.members, p_at timestamptz, p_reason text) returns void
language sql volatile set search_path = ''
as $$
  insert into public.price_points (stock_id, at, price, reference, fundamentals, market, pool_shares, reason)
  values (m.id, p_at, m.market_price, m.reference_price, m.fundamentals, m.market, m.pool_shares, p_reason)
$$;

-- Pauses trading when the price has swung too far today. Every kind of move checks this.
create function private.check_swing(m public.members, p_at timestamptz) returns void
language sql volatile set search_path = ''
as $$
  update public.members set halted_until = p_at + make_interval(hours => private.rule('haltHours')::int)
  where id = m.id and abs(round((private.current_price(m, p_at) / private.swing_start(m, p_at))::numeric, 6) - 1) > private.rule('haltSwing')::numeric
$$;

-- The market engine -------------------------------------------------------------------

-- A random number from the standard bell curve.
create function private.normal() returns float8
language sql volatile set search_path = ''
as $$ select sqrt(-2 * ln(1 - random())) * cos(2 * pi() * random()) $$;

-- The plain-words name of each kind of event.
create function private.event_title(p_kind text) returns text
language sql immutable set search_path = ''
as $$
  select case p_kind
    when 'momentum_surge' then 'Momentum surge'
    when 'loss_of_confidence' then 'Loss of confidence'
    when 'market_correction' then 'Market correction'
    when 'comeback' then 'Unexpected comeback'
    when 'temporary_hype' then 'Temporary hype'
    when 'volatility_spike' then 'Volatility spike'
    when 'positive_outlook' then 'Positive outlook'
    when 'negative_outlook' then 'Negative outlook'
    else 'Street chatter' end
$$;

-- The chance an event goes up: 50/50, tilted toward momentum, and back toward a market of 1 when the stock has wandered off.
-- Never below 15% or above 85%, so nothing is certain.
create function private.event_up_chance(p_momentum float8, p_market float8) returns float8
language sql immutable set search_path = ''
as $$
  select least(0.85, greatest(0.15,
    0.5 + private.rule('eventTilt') * tanh(p_momentum / private.rule('momentumKick')) - private.rule('eventPull') * tanh(ln(p_market) / 0.1)))
$$;

-- One random event: a jump in the market factor, with a kind, a size, and a Street chatter joke for a reason.
-- Expects the stock to be locked already.
--   Size: small, medium, or large, by chance, then scaled a little by how volatile the stock is.
--   Direction: 50/50, tilted toward the stock's momentum, and back toward a market of 1 when it has wandered off.
--   Down moves are a bit smaller than up moves. A move that would cross the market's limits goes the other way.
--   Kind: decides what it does next. Surges and losses of confidence push momentum, outlooks nudge it, corrections and
--   comebacks turn it around, temporary hype leaves it alone (the pull fades it), and volatility spikes make it jumpier for a while.
create function private.market_event(m public.members, p_at timestamptz) returns public.members
language plpgsql volatile set search_path = ''
as $$
declare
  v_roll float8 := random();
  v_size text;
  v_move float8;
  v_market float8;
  v_kind text;
  v_kick float8 := private.rule('momentumKick');
  v_before numeric := m.reference_price;
  v_joke record;
begin
  v_size := case
    when v_roll < private.rule('events', 'large', 'chance') then 'large'
    when v_roll < private.rule('events', 'large', 'chance') + private.rule('events', 'medium', 'chance') then 'medium'
    else 'small' end;
  v_move := (private.rule('events', v_size, 'min') + random() * (private.rule('events', v_size, 'max') - private.rule('events', v_size, 'min')))
    * least(1.5, greatest(0.7, sqrt(m.volatility / private.rule('volatilityNormal'))));
  if random() >= private.event_up_chance(m.momentum, m.market) then
    v_move := -v_move * private.rule('eventDownScale');
  end if;
  v_move := greatest(-private.rule('eventMax'), least(private.rule('eventMax'), v_move));
  if m.market * (1 + v_move) not between private.rule('marketMin') and private.rule('marketMax') then v_move := -v_move; end if;
  v_market := private.clamp_market(m.market * (1 + v_move));
  v_move := v_market / m.market - 1;

  v_kind := case
    when random() < private.rule('volatilitySpikeChance') then 'volatility_spike'
    when v_move > 0 and m.market < 0.97 then 'comeback'
    when v_move < 0 and m.market > 1.03 then 'market_correction'
    when v_size <> 'small' and random() < 0.5 then case when v_move > 0 then 'momentum_surge' else 'loss_of_confidence' end
    when v_move > 0 and random() < 0.5 then 'temporary_hype'
    when v_move > 0 then 'positive_outlook'
    else 'negative_outlook' end;
  m.momentum := least(private.rule('momentumMax'), greatest(-private.rule('momentumMax'), case v_kind
    when 'momentum_surge' then m.momentum + v_kick
    when 'loss_of_confidence' then m.momentum - v_kick
    when 'positive_outlook' then m.momentum + v_kick / 2
    when 'negative_outlook' then m.momentum - v_kick / 2
    when 'comeback' then v_kick / 2
    when 'market_correction' then -v_kick / 2
    else m.momentum end));
  if v_kind = 'volatility_spike' then
    m.volatility := least(private.rule('volatilityCap'), m.volatility * private.rule('volatilitySpike'));
  end if;

  select * into v_joke from private.chatter_joke(m, gen_random_uuid()::text, case when v_move >= 0 then 'up' else 'down' end);
  update public.members set market = v_market, momentum = m.momentum, volatility = m.volatility where id = m.id returning * into m;
  perform private.save_price(m, p_at, 'event');
  insert into public.market_events (stock_id, created_at, move, line, text, kind, title, size, reference_before, reference_after)
  values (m.id, p_at, v_move, coalesce(v_joke.line, ''), coalesce(v_joke.text, private.event_title(v_kind) || '.'), v_kind,
    private.event_title(v_kind), v_size, v_before, m.reference_price);
  -- Only the bigger ones ring the bell, so a busy day doesn't bury everything else.
  if abs(v_move) >= private.rule('eventNotifyMove') then
    insert into public.notifications (exchange_id, account_id, payload, created_at)
    values (m.exchange_id, m.account_id, jsonb_build_object('text', coalesce(v_joke.text, private.event_title(v_kind)), 'move', v_move, 'title', private.event_title(v_kind)), p_at);
  end if;
  perform private.check_swing(m, p_at);
  return m;
end;
$$;

-- One step of the engine for one stock, covering p_minutes up to p_at. Expects the stock to be locked already.
--   1. The trading premium cools: pool_shares drifts back toward the depth. This moves the market price toward the reference
--      price without touching the reference price.
--   2. Momentum and any volatility spike fade.
--   3. The market factor takes a random step (log-normal): momentum, a pull back toward 1, and noise sized by volatility.
--      Outside trading hours it moves more calmly.
--   4. While trading is open, there's a chance of an event, sized so each stock gets about p_rate events a trading day.
-- Every step is saved to the price history, as a tick or as the event.
create function private.market_step(m public.members, p_at timestamptz, p_minutes float8, p_rate float8) returns public.members
language plpgsql volatile set search_path = ''
as $$
declare
  v_days float8 := p_minutes / 1440;
  v_hours float8 := p_minutes / 60;
  v_open boolean := private.opens_in(m.exchange_id, p_at) is null;
  v_calm float8 := case when v_open then 1 else private.rule('afterHoursCalm') end;
  v_trading float8;
  v_log float8;
begin
  m.pool_shares := round(m.pool_depth + (m.pool_shares - m.pool_depth) * power(0.5::float8, v_hours / private.rule('premiumHalfLifeHours'))::numeric, 10);
  m.momentum := m.momentum * power(0.5::float8, v_hours / private.rule('momentumHalfLifeHours'));
  m.volatility := m.base_volatility + (m.volatility - m.base_volatility) * power(0.5::float8, v_hours / private.rule('volatilityHalfLifeHours'));
  v_log := ln(m.market) + (m.momentum * v_calm - private.rule('marketPull') * ln(m.market)) * v_days
    + m.volatility * v_calm * sqrt(v_days) * private.normal();
  update public.members
  set market = private.clamp_market(exp(v_log)), pool_shares = m.pool_shares, momentum = m.momentum, volatility = m.volatility
  where id = m.id returning * into m;

  if v_open then
    select (close_hour - open_hour) * 60 into v_trading from public.exchanges where id = m.exchange_id;
    if random() < p_rate * p_minutes / greatest(v_trading, 60) then return private.market_event(m, p_at); end if;
  end if;
  perform private.save_price(m, p_at, 'tick');
  perform private.check_swing(m, p_at);
  return m;
end;
$$;

-- Moves every listed stock that's due, one step every stepMinutes, from where it last stopped.
--   Running twice for the same moment does nothing the second time: a stock only moves for whole steps since market_step_at,
--   and that moves forward in the same transaction. Two runs at once can't both move a stock: each locks it first, skips it if
--   the other has it, and checks again that it's still due once it holds the lock.
--   After an outage the market catches up, at most catchUpSteps steps per stock, the first of them covering any extra time.
--   A frozen or paused stock stands still, and doesn't catch up afterwards either.
create or replace function private.run_market(p_at timestamptz default now(), p_exchange uuid default null) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  m public.members;
  v_step float8 := private.rule('stepMinutes');
  v_most int := private.rule('catchUpSteps')::int;
  v_steps int;
  v_extra int;
  v_rate float8;
begin
  for m in
    select * from public.members
    where listed and (p_exchange is null or exchange_id = p_exchange) and market_step_at + make_interval(mins => v_step::int) <= p_at
    order by id for update skip locked
  loop
    v_steps := floor(extract(epoch from p_at - m.market_step_at) / (v_step * 60));
    if not m.frozen and coalesce(m.halted_until <= p_at, true) then
      select least(private.rule('eventsPerDay'), private.rule('eventsPerExchangeDay') / greatest(count(*), 1)) into v_rate
      from public.members where exchange_id = m.exchange_id and listed;
      v_extra := greatest(0, v_steps - v_most);
      for i in 1..least(v_steps, v_most) loop
        m := private.market_step(m, m.market_step_at + make_interval(mins => (v_step * (i + v_extra))::int),
          v_step * case when i = 1 then 1 + v_extra else 1 end, v_rate);
      end loop;
    end if;
    update public.members set market_step_at = market_step_at + make_interval(mins => (v_step * v_steps)::int) where id = m.id;
  end loop;
end;
$$;

-- Runs every minute, for the exchanges whose turn it is: each one every stepMinutes, spread over the minutes so they don't
-- all hold up trades at once. One exchange going wrong doesn't stop the rest. A missed turn does no harm: the next covers the gap.
create or replace function private.run_due_markets(p_at timestamptz default now()) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_exchange uuid;
  v_step int := private.rule('stepMinutes')::int;
begin
  for v_exchange in select id from public.exchanges where private.market_turn(id) % v_step = extract(minute from p_at)::int % v_step loop
    begin
      perform private.run_market(p_at, v_exchange);
    exception when others then
      raise warning 'prices in exchange % did not move: %', v_exchange, sqlerrm;
    end;
  end loop;
end;
$$;

-- Keeps the history small. A tick every few minutes is worth having for a day; after that one every 15 minutes, and after a
-- week one an hour. Anything with a cause (trades, events, news, props, seasons) is kept for good.
create or replace function private.thin_prices() returns void
language sql volatile set search_path = ''
as $$
  delete from public.price_points p using (
    select id, row_number() over (partition by stock_id, date_trunc('hour', at), case when at > now() - interval '7 days' then floor(extract(minute from at) / 15) end
      order by at desc, id desc) as n
    from public.price_points where reason = 'tick' and at < now() - interval '1 day' and at > now() - interval '31 days'
  ) old where p.id = old.id and old.n > 1;
  delete from private.ai_days where day < current_date - 31;
  -- The scheduler writes down every run and never clears it.
  delete from cron.job_run_details where end_time < now() - interval '2 days';
$$;

-- Trading -------------------------------------------------------------------------

-- What an order would do right now, worked out the same way the trade will be. Nothing here is final: the trade works it out
-- again from the pool as it is then. max is the biggest order this person could make.
create or replace function public.trade_quote(p_exchange uuid, p_person uuid, p_side text, p_shares int) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me public.members;
  v_stock public.members;
  v_held int;
  v_q record;
begin
  select * into v_me from public.members where exchange_id = p_exchange and account_id = private.current_account();
  if not found then return jsonb_build_object('status', 'not_member'); end if;
  select * into v_stock from public.members where exchange_id = p_exchange and account_id = p_person;
  if not found or not v_stock.listed then return jsonb_build_object('status', 'not_listed'); end if;
  if p_side is null or p_side not in ('back', 'out') or p_shares is null or p_shares not between 1 and 100000 then
    return jsonb_build_object('status', 'invalid');
  end if;

  v_held := coalesce((select shares from public.holdings where member_id = v_me.id and stock_id = v_stock.id), 0);
  select * into v_q from private.quote(v_stock, p_side, p_shares);
  return jsonb_build_object(
    'status', case when v_stock.halted_until > now() then 'halted' when private.opens_in(p_exchange, now()) is not null then 'closed' else 'ok' end,
    'chips', v_q.total,
    'cost', round(v_q.amount, 2),
    'fee', round(v_q.fee, 2),
    'avg_price', round(v_q.amount / p_shares, 4),
    'price_before', round(v_stock.market_price, 4),
    'price_after', round(v_q.price_after, 4),
    'impact', round(v_q.price_after / v_stock.market_price - 1, 6),
    'max', case when p_side = 'back' then private.max_buy(v_stock, v_me.chips) else v_held end,
    'held', v_held,
    'cash', v_me.chips
  );
end;
$$;

-- What a finished trade did, for whoever made it.
create function private.trade_summary(t public.trades, p_repeated boolean) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'status', 'ok',
    'repeated', p_repeated,
    'side', t.side,
    'traded', t.shares,
    'chips', t.chips,
    'fee', t.fee,
    'avg_price', t.avg_price,
    'price_before', round(t.price_before::numeric, 4),
    'price_after', round(t.price_after::numeric, 4),
    'impact', round(t.impact::numeric, 6),
    'realized', t.realized,
    -- How many shares they have now.
    'shares', coalesce((select shares from public.holdings where member_id = t.member_id and stock_id = t.stock_id), 0),
    'cash', (select chips from public.members where id = t.member_id)
  )
$$;

-- Backs someone ('back') or backs out ('out') through their stock's pool. Everything happens together or not at all: the
-- chips, the shares, the pool, the trade, and the price history.
-- p_shown is the total the person agreed to. A price more than priceSlip worse is refused instead of surprising them, and a
-- better one goes through. p_key is a fresh id for each order the person confirms: sending the same one again returns the
-- first result instead of trading twice.
create function public.trade(p_exchange uuid, p_person uuid, p_side text, p_shares int, p_caption text, p_shown numeric, p_key uuid default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_me public.members;
  v_stock public.members;
  v_held public.holdings;
  v_caption text := nullif(private.one_line(p_caption), '');
  v_now timestamptz;
  v_q record;
  v_paid numeric;
  v_trade public.trades;
begin
  select * into v_me from public.members where exchange_id = p_exchange and account_id = private.current_account();
  if not found then return jsonb_build_object('status', 'not_member'); end if;
  select * into v_stock from public.members where exchange_id = p_exchange and account_id = p_person;
  if not found then return jsonb_build_object('status', 'not_listed'); end if;
  if p_side is null or p_side not in ('back', 'out') or p_shares is null or p_shares not between 1 and 100000 then
    return jsonb_build_object('status', 'invalid');
  end if;

  -- Lock the trader and the stock, always in the same order, so trades at the same moment line up instead of clashing.
  perform 1 from public.members where id in (v_me.id, v_stock.id) order by id for update;
  if p_key is not null then
    select * into v_trade from public.trades where member_id = v_me.id and idempotency_key = p_key;
    if found then return private.trade_summary(v_trade, true); end if;
  end if;
  if p_side = 'back' and v_stock.id = v_me.id then return jsonb_build_object('status', 'own_stock'); end if;
  if char_length(v_caption) > 100 then return jsonb_build_object('status', 'invalid_caption'); end if;
  if private.text_blocked(v_caption) then return jsonb_build_object('status', 'blocked_caption'); end if;
  select * into v_me from public.members where id = v_me.id;
  select * into v_stock from public.members where id = v_stock.id;
  -- The clock after any wait for the lock.
  v_now := clock_timestamp();

  if not v_stock.listed then return jsonb_build_object('status', 'not_listed'); end if;
  if exists (select 1 from public.blocks where stock_id = v_stock.id and blocked_id = v_me.id) then return jsonb_build_object('status', 'blocked'); end if;
  if v_stock.frozen then return jsonb_build_object('status', 'frozen'); end if;
  if v_stock.halted_until > v_now then return jsonb_build_object('status', 'halted'); end if;
  if private.opens_in(p_exchange, v_now) is not null then return jsonb_build_object('status', 'closed'); end if;
  select * into v_held from public.holdings where member_id = v_me.id and stock_id = v_stock.id;
  if p_side = 'out' and coalesce(v_held.shares, 0) < p_shares then return jsonb_build_object('status', 'no_shares'); end if;

  -- The price from the pool as it is now, never the one the app was shown.
  select * into v_q from private.quote(v_stock, p_side, p_shares);
  if v_q.total is null then return jsonb_build_object('status', 'too_big'); end if;

  if p_side = 'back' then
    if v_q.total > v_me.chips then return jsonb_build_object('status', 'no_chips'); end if;
    if v_q.total > p_shown * (1 + private.rule('priceSlip')::numeric) then return jsonb_build_object('status', 'price_moved', 'chips', v_q.total); end if;
    insert into public.holdings as h (member_id, stock_id, shares, paid) values (v_me.id, v_stock.id, p_shares, v_q.total)
    on conflict (member_id, stock_id) do update set shares = h.shares + excluded.shares, paid = h.paid + excluded.paid;
    update public.members set chips = chips - v_q.total where id = v_me.id;
  else
    if v_q.total < p_shown * (1 - private.rule('priceSlip')::numeric) then return jsonb_build_object('status', 'price_moved', 'chips', v_q.total); end if;
    -- What the shares being sold had cost: their part of what's been paid for the shares still held.
    v_paid := case when v_held.shares = p_shares then v_held.paid else v_held.paid - round(v_held.paid * (v_held.shares - p_shares) / v_held.shares, 2) end;
    if v_held.shares = p_shares then
      delete from public.holdings where member_id = v_me.id and stock_id = v_stock.id;
    else
      update public.holdings set shares = shares - p_shares, paid = paid - v_paid where member_id = v_me.id and stock_id = v_stock.id;
    end if;
    update public.members set chips = chips + v_q.total where id = v_me.id;
  end if;

  -- After a quiet spell, mark the price just before this trade, so the chart steps instead of sloping across the gap.
  if not exists (select 1 from public.price_points where stock_id = v_stock.id and at > v_now - interval '1 minute') then
    perform private.save_price(v_stock, v_now - interval '1 second', 'tick');
  end if;
  update public.members set pool_shares = v_q.pool_after, pool_updated_at = v_now where id = v_stock.id returning * into v_stock;
  perform private.save_price(v_stock, v_now, 'trade');
  insert into public.trades (exchange_id, member_id, stock_id, side, shares, chips, caption, caption_state, created_at, held,
    fee, avg_price, price_before, price_after, impact, realized, idempotency_key)
  values (p_exchange, v_me.id, v_stock.id, p_side, p_shares, v_q.total, v_caption, case when v_caption is not null then 'waiting' end, v_now,
    coalesce((select shares from public.holdings where member_id = v_me.id and stock_id = v_stock.id), 0),
    round(v_q.fee, 2), round(v_q.amount / p_shares, 4), v_q.price_before, v_q.price_after, v_q.price_after / v_q.price_before - 1,
    case when p_side = 'out' then v_q.total - v_paid end, p_key)
  returning * into v_trade;

  perform private.check_swing(v_stock, v_now);
  if p_side = 'out' and v_stock.id <> v_me.id then perform private.check_pile_on(v_stock, v_now); end if;

  return private.trade_summary(v_trade, false)
    || case when v_caption is null then '{}'::jsonb else jsonb_build_object('check', jsonb_build_object('trade', v_trade.id, 'caption', v_caption)) end;
end;
$$;

-- Leaving, blocking, and seasons ---------------------------------------------------------
-- These sell shares without a trade: someone else decided it, so there's no fee.

-- Sells everything one person holds in a stock, through the pool, without a feed post. Expects both to be locked.
create or replace function private.cash_out(p_holder uuid, p_stock uuid, p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_stock public.members;
  v_shares int;
  v_q record;
begin
  delete from public.holdings where member_id = p_holder and stock_id = p_stock returning shares into v_shares;
  if v_shares is null then return; end if;
  select * into v_stock from public.members where id = p_stock;
  select * into v_q from private.quote(v_stock, 'out', v_shares, 0);
  update public.members set chips = chips + v_q.total where id = p_holder;
  update public.members set pool_shares = v_q.pool_after, pool_updated_at = p_at where id = p_stock returning * into v_stock;
  perform private.save_price(v_stock, p_at, 'trade');
end;
$$;

-- Takes a stock off its exchange. Everyone is cashed out at what all the shares would sell for together through the pool, split
-- by how many each person has. Paying the current price for every share would hand out more chips than the pool would.
-- The pool goes back to rest, so a stock that lists again starts fresh.
create or replace function private.take_off(p_stock uuid, p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_stock public.members;
  v_shares bigint;
  v_total numeric;
begin
  select * into v_stock from public.members where id = p_stock;
  if not v_stock.listed then return; end if;
  select sum(shares) into v_shares from public.holdings where stock_id = v_stock.id;
  if v_shares > 0 then
    select q.amount into v_total from private.quote(v_stock, 'out', v_shares::int, 0) q;
    update public.members m set chips = m.chips + private.chips_down(v_total * h.shares / v_shares)
    from public.holdings h where h.stock_id = v_stock.id and h.member_id = m.id;
    delete from public.holdings where stock_id = v_stock.id;
  end if;
  update public.members set listed = false, delisted_at = p_at, pool_shares = pool_depth, pool_updated_at = p_at, momentum = 0
  where id = v_stock.id;
end;
$$;

-- Same as before, but listing again starts a fresh pool, and the market picks up from now.
create or replace function public.set_listed(p_exchange uuid, p_listed boolean) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_stock public.members;
  v_now timestamptz;
begin
  -- Everyone in the exchange is locked, in the same order trades use, because any of them could be paid.
  perform 1 from public.members where exchange_id = p_exchange order by id for update;
  v_now := clock_timestamp();
  select * into v_stock from public.members where exchange_id = p_exchange and account_id = private.current_account();
  if not found then return 'not_member'; end if;
  if v_stock.listed = p_listed then return 'ok'; end if;

  if p_listed then
    update public.members set listed = true, listed_at = v_now, pool_shares = pool_depth, pool_updated_at = v_now, momentum = 0,
      volatility = base_volatility, market_step_at = v_now, halted_until = null, frozen = false
    where id = v_stock.id returning * into v_stock;
    perform private.save_price(v_stock, v_now, 'listed');
  else
    perform private.take_off(v_stock.id, v_now);
  end if;
  return 'ok';
end;
$$;

-- Same as before, but everyone's pool, momentum, and volatility start over too.
create or replace function private.end_season(p_exchange uuid, p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  e public.exchanges;
  m public.members;
  v_season bigint;
begin
  -- The exchange, then gossip, then everyone in it: the same order as everything else that locks them.
  select * into e from public.exchanges where id = p_exchange for no key update;
  if private.season_end(e) > p_at then return; end if;
  perform 1 from public.news where exchange_id = e.id order by id for update;
  perform 1 from public.members where exchange_id = e.id order by id for update;

  insert into public.seasons (exchange_id, number, started_at, ended_at) values (e.id, e.season, e.season_started_at, p_at) returning id into v_season;
  insert into public.season_results (season_id, member_id, place, net_worth, price, badge)
  select v_season, id, place, worth, price,
    -- No badges when everyone's tied, and nobody's last in a group of two.
    case when top = bottom then null when worth = top then 'first' when worth = bottom and people > 2 then 'last' end
  from (
    select w.*, rank() over (order by worth desc) as place, max(worth) over () as top, min(worth) over () as bottom, count(*) over () as people
    from (
      select s.id, private.current_price(s, p_at) as price, s.chips + private.riding(s.id) + coalesce((
        select sum(private.sale_value(h_s, h.shares, p_at)) from public.holdings h join public.members h_s on h_s.id = h.stock_id where h.member_id = s.id), 0) as worth
      from public.members s join public.accounts a on a.id = s.account_id where s.exchange_id = e.id and not a.banned
    ) w
  ) ranked;

  -- Everyone back to the start. Chips still riding on Sunday's props come out of the new season's, because that's where they pay.
  delete from public.holdings h using public.members s where s.id = h.member_id and s.exchange_id = e.id;
  update public.news set final_move = coalesce(final_move, effect - 1), effect = 1, expires_at = least(expires_at, p_at) where exchange_id = e.id and status not in ('checking', 'rejected');
  update public.exchanges set season = season + 1, season_started_at = p_at where id = e.id;
  for m in
    update public.members set chips = private.rule('startChips')::numeric - private.riding(id), fundamentals = private.rule('ipoPrice'),
      market = 1, pool_shares = pool_depth, pool_updated_at = p_at, momentum = 0, volatility = base_volatility,
      news_day = null, news_open = null, halted_until = null, pile_on_until = null
    where exchange_id = e.id returning *
  loop
    if m.listed then perform private.save_price(m, p_at, 'season'); end if;
  end loop;
end;
$$;

-- Same as before, with the swing check shared with everything else that moves a price.
create or replace function private.set_fundamentals(p_stock uuid, p_fundamentals float8, p_day date, p_open float8, p_at timestamptz, p_reason text) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  m public.members;
begin
  select * into m from public.members where id = p_stock;
  -- After a quiet spell, mark the price just before, so the chart steps instead of sloping across the gap.
  if m.listed and not exists (select 1 from public.price_points where stock_id = m.id and at > p_at - interval '1 minute') then
    perform private.save_price(m, p_at - interval '1 second', 'tick');
  end if;
  -- The pool re-anchors on its own: its prices are worked out from fundamentals.
  update public.members set fundamentals = p_fundamentals, news_day = p_day, news_open = p_open where id = m.id returning * into m;
  if not m.listed then return; end if;
  perform private.save_price(m, p_at, p_reason);
  perform private.check_swing(m, p_at);
end;
$$;

-- Charts ------------------------------------------------------------------------------

-- A chart's points for the page, oldest first: everything from the past hour, then one every 15 minutes for the past day,
-- one every 3 hours for a week, then one a day. Anything with a cause in the past day is always there, so a trade or event
-- shows as the jump it was. Each step keeps its newest point, so the price exactly a day or a week ago is there to measure from.
create or replace function private.chart_points(p_stock uuid, p_now timestamptz) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_array(private.minutes_ago(at, p_now), round(price::numeric, 4)) order by at, id), '[]'::jsonb)
  from (
    select distinct on (step) id, at, price from (
      select id, at, price, case
        when at > p_now - interval '1 hour' or reason in ('listed', 'season') or (reason <> 'tick' and at > p_now - interval '1 day') then id
        when at > p_now - interval '1 day' then -1 - floor(extract(epoch from p_now - interval '1 hour' - at) / 900)
        when at > p_now - interval '7 days' then -100000 - floor(extract(epoch from p_now - interval '1 day' - at) / 10800)
        else -1000000 - floor(extract(epoch from p_now - interval '7 days' - at) / 86400)
      end as step
      from public.price_points where stock_id = p_stock and at < p_now and at >= private.chart_start(p_stock)
    ) p order by step, at desc, id desc
  ) kept
$$;

-- A stock's real price history over the past p_days days (null: all of it, across seasons), for anyone in its exchange.
-- About 240 points: the newest in each equal slice of time, plus the last price before the window so the line starts at its edge.
-- Ages are in minutes.
create function public.price_history(p_exchange uuid, p_person uuid, p_days int) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_stock uuid;
  v_from timestamptz;
  v_slice float8;
begin
  if not exists (select 1 from public.members where exchange_id = p_exchange and account_id = private.current_account()) then return null; end if;
  select id into v_stock from public.members where exchange_id = p_exchange and account_id = p_person and listed;
  if v_stock is null then return '[]'::jsonb; end if;
  v_from := coalesce(now() - make_interval(days => p_days), (select min(at) from public.price_points where stock_id = v_stock));
  v_slice := greatest(60, extract(epoch from now() - v_from) / 240);
  return (
    select coalesce(jsonb_agg(jsonb_build_array(private.minutes_ago(at, now()), round(price::numeric, 4)) order by at, id), '[]'::jsonb)
    from (
      (select id, at, price from public.price_points where stock_id = v_stock and at < v_from order by at desc, id desc limit 1)
      union all
      (select distinct on (floor(extract(epoch from at - v_from) / v_slice)) id, at, price
       from public.price_points where stock_id = v_stock and at >= v_from and at < now()
       order by floor(extract(epoch from at - v_from) / v_slice), at desc, id desc)
    ) kept
  );
end;
$$;

-- What people see ---------------------------------------------------------------------

-- Same as before, plus how each trade of yours filled, your profit and loss, each stock's premium and volatility, and what
-- kind of event each piece of Street chatter was. Hype is gone: a stock is "cooling" while trading has its price away from
-- the reference price, because the pool drifts back.
create or replace function public.my_market() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with mine as (
    select * from public.members where account_id = private.current_account()
  ),
  stocks as (
    select m.*, a.display_name, a.ticker, a.avatar, private.current_price(m, now()) as price,
      m.chips + private.riding(m.id) + coalesce((
        select sum(private.sale_value(s, h.shares, now())) from public.holdings h join public.members s on s.id = h.stock_id where h.member_id = m.id
      ), 0) as net_worth
    from public.members m join public.accounts a on a.id = m.account_id
    where m.exchange_id in (select exchange_id from mine) and not a.banned
  ),
  feed as (
    select t.exchange_id, t.at, t.item from (
      select t.exchange_id, t.created_at as at, jsonb_build_object(
          'kind', 'trade', 'key', 'trade-' || t.id, 'who', w.account_id, 'about', s.account_id, 'side', t.side,
          'shares', t.shares, 'price', coalesce(t.avg_price, t.chips / t.shares), 'held', t.held,
          'caption', case when c.visible and (c.state = 'shown' or (c.state = 'waiting' and w.id = mine.id)) then t.caption end,
          'caption_state', case when c.visible and c.state <> 'shown' and w.id = mine.id then c.state end) as item,
        row_number() over (partition by t.exchange_id order by t.created_at desc) as n
      from public.trades t join stocks w on w.id = t.member_id join stocks s on s.id = t.stock_id join mine on mine.exchange_id = t.exchange_id
      cross join lateral (
        select not s.captions_hidden and not exists (select 1 from public.blocks b where b.stock_id = s.id and b.blocked_id = w.id) as visible,
          case when t.caption_state = 'waiting' and t.created_at < now() - interval '2 minutes' then 'unchecked' else t.caption_state end as state
      ) c
    ) t where t.n <= 200
    union all
    select s.exchange_id, c.created_at, jsonb_build_object(
      'kind', 'chatter', 'key', 'chatter-' || c.id, 'about', s.account_id, 'text', c.text, 'move', c.move, 'title', c.title, 'event', c.kind)
    from public.market_events c join stocks s on s.id = c.stock_id where c.created_at > now() - interval '30 days'
    union all
    select n.exchange_id, n.created_at, jsonb_build_object(
      'kind', 'news', 'key', 'news-' || n.id, 'id', n.id, 'by', w.account_id, 'about', s.account_id, 'headline', n.headline,
      'direction', n.direction, 'move', n.moved, 'statement', n.statement, 'poster_shares', n.poster_shares,
      'state', case
        when n.status <> 'open' then n.status
        when n.direction = 'up' then 'rumor'
        when n.expires_at > now() then 'waiting'
        else 'expired' end,
      'open', n.status in ('open', 'confirmed') and n.expires_at > now(),
      'confirms', v.confirms, 'caps', v.caps, 'needed', v.needed,
      'my_vote', (select vote from public.votes where news_id = n.id and member_id = mine.id),
      'can_vote', n.status in ('open', 'confirmed') and n.expires_at > now() and private.may_vote(v.news, mine))
    from (select *, coalesce(final_move, effect - 1) as moved from public.news) n join stocks w on w.id = n.poster_id join stocks s on s.id = n.stock_id join mine on mine.exchange_id = n.exchange_id
    cross join lateral (select r as news, c.* from public.news r, private.count_votes(r) c where r.id = n.id) v
    where n.status in ('open', 'confirmed', 'reversed') and n.created_at > now() - interval '30 days'
      and not exists (select 1 from public.blocks b where b.stock_id = n.stock_id and b.blocked_id = n.poster_id)
    union all
    select s.exchange_id, p.settled_at, jsonb_build_object(
      'kind', 'props', 'key', 'props-' || s.id || '-' || p.day, 'about', s.account_id, 'hits', p.hits, 'legs', p.legs, 'move', p.move)
    from public.slips p join stocks s on s.id = p.member_id where p.legs > 0 and p.settled_at > now() - interval '30 days'
    union all
    select z.exchange_id, z.ended_at, jsonb_build_object(
      'kind', 'season', 'key', 'season-' || z.id, 'about', w.account_id, 'number', z.number, 'net_worth', w.net_worth,
      'last', (select jsonb_agg(s.account_id) from public.season_results l join stocks s on s.id = l.member_id where l.season_id = z.id and l.badge = 'last'))
    from public.seasons z cross join lateral (
      select s.account_id, r.net_worth from public.season_results r join stocks s on s.id = r.member_id where r.season_id = z.id and r.badge = 'first' order by s.joined_at limit 1
    ) w where z.ended_at > now() - interval '30 days'
    union all
    select exchange_id, listed_at, jsonb_build_object('kind', 'listed', 'key', 'listed-' || id, 'about', account_id, 'back', delisted_at is not null)
    from stocks where listed
    union all
    select exchange_id, delisted_at, jsonb_build_object('kind', 'delisted', 'key', 'delisted-' || id, 'about', account_id)
    from stocks where not listed
  )
  select jsonb_build_object('me', private.current_account(), 'exchanges', coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'name', e.name,
    'code', e.code,
    'owned', coalesce(e.created_by = mine.account_id, false),
    'chips', mine.chips,
    'feed_seen', extract(epoch from now() - mine.feed_seen_at) / 60,
    'opens_in', private.opens_in(e.id, now()),
    'open_hour', e.open_hour,
    'close_hour', e.close_hour,
    'riding', private.riding(mine.id),
    -- Profit and loss this season: from shares sold, and on shares still held if they were sold now.
    'realized', (select coalesce(sum(t.realized), 0) from public.trades t where t.member_id = mine.id and t.created_at >= e.season_started_at),
    'season', jsonb_build_object('number', e.season, 'ends_in', extract(epoch from private.season_end(e) - now()) / 60),
    'seasons', (
      select coalesce(jsonb_agg(jsonb_build_object('number', z.number, 'minutes_ago', private.minutes_ago(z.ended_at, now()), 'results', (
        select coalesce(jsonb_agg(jsonb_build_object('id', s.account_id, 'net_worth', r.net_worth, 'badge', r.badge) order by r.place, s.joined_at), '[]'::jsonb)
        from public.season_results r join stocks s on s.id = r.member_id where r.season_id = z.id and r.badge is not null)) order by z.number desc), '[]'::jsonb)
      from (select * from public.seasons where exchange_id = e.id order by number desc limit 10) z
    ),
    'props', private.props_board(e.id, mine.id, now()),
    'members', (
      select jsonb_agg(jsonb_build_object(
        'id', s.account_id, 'name', s.display_name, 'ticker', s.ticker, 'avatar', s.avatar,
        'listed', s.listed, 'price', s.price, 'net_worth', s.net_worth,
        'halted_minutes', case when s.halted_until > now() then extract(epoch from s.halted_until - now()) / 60 end,
        'pile_on', coalesce(s.halted_until = s.pile_on_until, false),
        'frozen', s.frozen,
        'captions_hidden', s.captions_hidden,
        'blocks_me', exists (select 1 from public.blocks b where b.stock_id = s.id and b.blocked_id = mine.id),
        'backers', (select count(*) from public.holdings h where h.stock_id = s.id),
        'shares_out', (select coalesce(sum(h.shares), 0) from public.holdings h where h.stock_id = s.id),
        'record', private.pick_record(s.id, now()),
        'badge', (select r.badge from public.season_results r join public.seasons z on z.id = r.season_id
          where r.member_id = s.id and z.exchange_id = e.id and z.number = e.season - 1),
        -- How far trading has the price from the reference price. The pool drifts back, so this cools off.
        'premium', round(s.market_price / s.reference_price - 1, 6),
        'cooling', abs(s.market_price / s.reference_price - 1) > 0.01,
        'volatility', round(s.volatility::numeric, 4),
        'history', case when s.listed then private.chart_points(s.id, now()) else '[]'::jsonb end || jsonb_build_array(jsonb_build_array(0, s.price))
      ) order by s.joined_at)
      from stocks s where s.exchange_id = e.id
    ),
    'holdings', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.account_id, 'shares', h.shares, 'paid', h.paid, 'value', private.sale_value(m, h.shares, now())) order by h.paid desc), '[]'::jsonb)
      from public.holdings h join stocks s on s.id = h.stock_id join public.members m on m.id = s.id where h.member_id = mine.id
    ),
    -- Your own trades, with how each one filled. Only you see these numbers.
    'my_trades', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'key', 'trade-' || t.id, 'about', s.account_id, 'side', t.side, 'shares', t.shares, 'chips', t.chips, 'fee', t.fee,
        'avg_price', coalesce(t.avg_price, t.chips / t.shares), 'price_before', t.price_before, 'price_after', t.price_after,
        'impact', t.impact, 'realized', t.realized, 'minutes_ago', private.minutes_ago(t.created_at, now())) order by t.created_at desc), '[]'::jsonb)
      from (select * from public.trades where member_id = mine.id order by created_at desc limit 20) t join public.members s on s.id = t.stock_id
    ),
    -- Only who you've blocked. Nobody can see that someone else did.
    'blocked', (
      select coalesce(jsonb_agg(s.account_id), '[]'::jsonb) from public.blocks b join stocks s on s.id = b.blocked_id where b.stock_id = mine.id
    ),
    'feed', (
      select coalesce(jsonb_agg(f.item || jsonb_build_object('minutes_ago', private.minutes_ago(f.at, now())) order by f.at desc), '[]'::jsonb)
      from feed f where f.exchange_id = e.id
    ),
    'notices', (
      select coalesce(jsonb_agg(n.payload || jsonb_build_object(
        'key', 'notice-' || n.id, 'minutes_ago', private.minutes_ago(n.created_at, now()), 'read', n.read_at is not null) order by n.created_at desc), '[]'::jsonb)
      from (
        select * from public.notifications where exchange_id = e.id and account_id = mine.account_id order by created_at desc limit 20
      ) n
    )
  ) order by mine.joined_at desc), '[]'::jsonb))
  from mine join public.exchanges e on e.id = mine.exchange_id
$$;

-- Who can call what -----------------------------------------------------------------

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.trade(uuid, uuid, text, int, text, numeric, uuid), public.price_history(uuid, uuid, int) from public, anon;
grant execute on function public.trade(uuid, uuid, text, int, text, numeric, uuid), public.price_history(uuid, uuid, int) to authenticated;

-- Schedule (UTC). The same jobs: the market job now does whichever exchanges are due each minute.
select cron.schedule('market', '* * * * *', 'select private.run_due_markets()');
