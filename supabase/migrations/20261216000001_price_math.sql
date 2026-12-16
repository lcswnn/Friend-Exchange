-- The math behind a stock's price: Price = Fundamentals × Hype × Market.
-- Fundamentals move with news, hype with trading, and the market on its own a little every day.
-- These functions only calculate. Trades, news, and scheduled jobs will call them and save the results.

-- Starting values, meant to be tuned. Keep in step with src/lib/price-rules.ts. A test compares them.
create function private.price_rules() returns jsonb
language sql immutable set search_path = ''
as $$
  select '{
    "ipoPrice": 10,
    "fundamentalsFloor": 1,
    "hypeStep": 0.05,
    "hypeHalfLifeDays": 3,
    "marketMin": 0.9,
    "marketMax": 1.1,
    "tickMax": 0.01,
    "tickPull": 0.1,
    "chatterChance": 0.2,
    "chatterMin": 0.02,
    "chatterMax": 0.05,
    "chatterFromHour": 9,
    "chatterToHour": 22,
    "rumor": 0.25,
    "newsDayUp": 0.2,
    "newsDayDown": 0.1,
    "news": {
      "minor": { "up": 0.02, "down": 0.01 },
      "solid": { "up": 0.05, "down": 0.03 },
      "major": { "up": 0.1, "down": 0.06 },
      "legendary": { "up": 0.2, "down": 0.1 }
    }
  }'::jsonb
$$;

-- One rule, such as rule('hypeStep') or rule('news', 'major', 'up'). A misspelled one is an error, not a blank price.
create function private.rule(variadic p_path text[]) returns float8
language plpgsql immutable set search_path = ''
as $$
declare
  v_value text := private.price_rules() #>> p_path;
begin
  if v_value is null then raise exception 'No price rule called %', array_to_string(p_path, '.'); end if;
  return v_value::float8;
end;
$$;

create function private.price(p_fundamentals float8, p_hype float8, p_market float8) returns float8
language sql immutable set search_path = ''
as $$ select p_fundamentals * p_hype * p_market $$;

-- Hype ---------------------------------------------------------------------

-- Hype at p_at, after cooling since it was last saved. The part above 1 halves every few days.
create function private.hype_now(p_hype float8, p_updated_at timestamptz, p_at timestamptz) returns float8
language sql immutable set search_path = ''
as $$
  select 1 + (p_hype - 1) * power(
    0.5::float8,
    greatest(0, extract(epoch from p_at - p_updated_at)::float8) / (private.rule('hypeHalfLifeDays') * 86400)
  )
$$;

-- What an order costs, and the hype it leaves behind. Pass in hype from hype_now().
-- Hype climbs as the order fills, so the buyer pays the average of the hype before and after.
create function private.buy_quote(
  p_fundamentals float8, p_hype float8, p_market float8, p_shares int,
  out chips float8, out hype_after float8
)
language plpgsql immutable set search_path = ''
as $$
begin
  if p_shares is null or p_shares < 1 then raise exception 'An order needs at least 1 share'; end if;
  hype_after := p_hype + p_shares * private.rule('hypeStep');
  chips := private.price(p_fundamentals, (p_hype + hype_after) / 2, p_market) * p_shares;
end;
$$;

-- What a sale pays. Hype slides down the same curve. Once it reaches 1 it stops, and the remaining shares sell at that price.
create function private.sell_quote(
  p_fundamentals float8, p_hype float8, p_market float8, p_shares int,
  out chips float8, out hype_after float8
)
language plpgsql immutable set search_path = ''
as $$
declare
  v_sliding float8;
begin
  if p_shares is null or p_shares < 1 then raise exception 'An order needs at least 1 share'; end if;
  hype_after := greatest(1, p_hype - p_shares * private.rule('hypeStep'));
  v_sliding := least(p_shares, (p_hype - 1) / private.rule('hypeStep'));
  chips := private.price(p_fundamentals, (p_hype + hype_after) / 2, p_market) * v_sliding
    + private.price(p_fundamentals, 1, p_market) * (p_shares - v_sliding);
end;
$$;

-- Fundamentals -------------------------------------------------------------

-- What to multiply fundamentals by when news goes from one strength to another.
-- 0 is not counted, rule('rumor') is a rumor, and 1 is confirmed. So a rumor being confirmed is (rumor, 1).
create function private.news_factor(p_tier text, p_direction text, p_from float8, p_to float8) returns float8
language sql immutable set search_path = ''
as $$
  select (1 + v.move * p_to) / (1 + v.move * p_from)
  from (select private.rule('news', p_tier, p_direction) * case p_direction when 'up' then 1 else -1 end as move) v
$$;

-- Fundamentals after a news move, held to the daily limit around where the day opened, and to the floor.
create function private.news_fundamentals(p_fundamentals float8, p_day_open float8, p_factor float8) returns float8
language sql immutable set search_path = ''
as $$
  select greatest(
    private.rule('fundamentalsFloor'),
    p_day_open * (1 - private.rule('newsDayDown')),
    least(p_day_open * (1 + private.rule('newsDayUp')), p_fundamentals * p_factor)
  )
$$;

-- Market -------------------------------------------------------------------

-- p_seed is one stock's day: its id, the date, and a secret. Without the secret, anyone could work out tomorrow's prices.

-- A number from 0 up to 1 that is always the same for the same seed and label.
create function private.seeded(p_seed text, p_label text) returns float8
language sql immutable set search_path = ''
as $$ select ('x' || substr(md5(p_seed || ':' || p_label), 1, 8))::bit(32)::bigint / 4294967296.0::float8 $$;

create function private.clamp_market(p_market float8) returns float8
language sql immutable set search_path = ''
as $$ select least(private.rule('marketMax'), greatest(private.rule('marketMin'), p_market)) $$;

-- Where the day's path is, compared with the open: 1.004 is up 0.4%. p_part is how much of the day has passed, 0 to 1.
-- It heads for a random close, pulled toward a market of 1, and wanders on the way in whatever room is left inside the limit.
create function private.tick_path(p_seed text, p_open float8, p_part float8) returns float8
language plpgsql immutable set search_path = ''
as $$
declare
  v_max float8 := private.rule('tickMax');
  v_part float8 := least(1, greatest(0, p_part));
  v_close float8;
  v_wander float8 := 0;
  v_total float8 := 0;
  v_size float8;
begin
  v_close := (2 * private.seeded(p_seed, 'close') - 1) * v_max - private.rule('tickPull') * ln(p_open);
  v_close := least(v_max, greatest(-v_max, v_close));
  v_close := private.clamp_market(p_open * (1 + v_close)) / p_open - 1;

  -- Waves that are all 0 at both ends of the day. Dividing by their total size keeps the sum between -1 and 1.
  for k in 1..8 loop
    v_size := (2 * private.seeded(p_seed, 'wave' || k) - 1) / k;
    v_wander := v_wander + v_size * sin(pi() * k * v_part);
    v_total := v_total + abs(v_size);
  end loop;
  if v_part in (0, 1) or v_total = 0 then v_wander := 0; else v_wander := v_wander / v_total; end if;

  return 1 + v_close * v_part + v_wander * (v_max - abs(v_close) * v_part);
end;
$$;

-- The market after ticking from one part of the day to a later one. p_open is the market when the day opened.
-- It moves by the path's change, so it carries on from wherever Street chatter or a pause left it.
create function private.tick_market(p_market float8, p_seed text, p_open float8, p_from float8, p_to float8) returns float8
language sql immutable set search_path = ''
as $$ select private.clamp_market(p_market * private.tick_path(p_seed, p_open, p_to) / private.tick_path(p_seed, p_open, p_from)) $$;

-- The day's Street chatter: one row if this stock gets any, none if not. minute counts from midnight, exchange time.
create function private.chatter_roll(p_seed text) returns table (minute int, move float8)
language sql immutable set search_path = ''
as $$
  select
    floor(60 * (r.from_hour + private.seeded(p_seed, 'chatter-time') * (private.rule('chatterToHour') - r.from_hour)))::int,
    (r.smallest + private.seeded(p_seed, 'chatter-size') * (private.rule('chatterMax') - r.smallest))
      * case when private.seeded(p_seed, 'chatter-way') < 0.5 then 1 else -1 end
  from (select private.rule('chatterFromHour') as from_hour, private.rule('chatterMin') as smallest) r
  where private.seeded(p_seed, 'chatter') < private.rule('chatterChance')
$$;

-- The market after Street chatter. A move that would cross a limit goes the other way instead.
create function private.chatter_market(p_market float8, p_move float8) returns float8
language sql immutable set search_path = ''
as $$
  select private.clamp_market(p_market * (1 + case
    when p_market * (1 + p_move) between private.rule('marketMin') and private.rule('marketMax') then p_move
    else -p_move
  end))
$$;

revoke all on all functions in schema private from public, anon, authenticated;
