-- Props: three yes-or-no questions a day, taken from real Kalshi markets. People bet chips on them, and how they do moves
-- their own stock. Kalshi is only ever read, through its public list of markets. No account or key is needed.

-- It's Postgres that asks Kalshi, so there's no other server or schedule to keep in step.
create extension if not exists http with schema extensions;

-- Same rules as before, plus props, trading hours, how many shares there are, and seasons. Gossip and Street chatter are smaller.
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
    "sharesPerStock": 100,
    "maxOwned": 33,
    "hypeStep": 0.01,
    "hypeHalfLifeDays": 3,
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
    "marketMin": 0.9,
    "marketMax": 1.1,
    "tickMax": 0.01,
    "tickPull": 0.1,
    "chatterChance": 1,
    "chatterMin": 0.01,
    "chatterMax": 0.02,
    "chatterFromHour": 8,
    "chatterToHour": 20,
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

-- Tables --------------------------------------------------------------------

-- Where questions come from. To add one, check that it really settles by the next day, then add a row.
create table private.prop_sources (
  series text primary key,
  slot text not null check (slot in ('weather', 'music_tv', 'wildcard')),
  -- range: the day's answer falls in one of several ranges, so it asks "at least x".
  -- above: one market per number. name: one market per title. game: one market per team.
  shape text not null check (shape in ('range', 'above', 'name', 'game')),
  -- What comes after the series in the event's name, for series where it's known. {day} looks like 26DEC17.
  event text,
  -- {x} is the number, title, or team. {y} is the other team. {name} is whatever Kalshi's title says it's about.
  question text not null,
  -- How to write the number in {x}.
  format text,
  -- Who decides the answer.
  source text not null
);
insert into private.prop_sources (series, slot, shape, event, question, format, source) values
  ('KXHIGHCHI', 'weather', 'range', '{day}', 'Will it reach {x}° in Chicago today?', 'FM999', 'The Weather Company'),
  ('KXHIGHNY', 'weather', 'range', '{day}', 'Will it reach {x}° in New York today?', 'FM999', 'The Weather Company'),
  ('KXHIGHTBOS', 'weather', 'range', '{day}', 'Will it reach {x}° in Boston today?', 'FM999', 'The Weather Company'),
  ('KXHIGHPHIL', 'weather', 'range', '{day}', 'Will it reach {x}° in Philadelphia today?', 'FM999', 'The Weather Company'),
  ('KXHIGHMIA', 'weather', 'range', '{day}', 'Will it reach {x}° in Miami today?', 'FM999', 'The Weather Company'),
  ('KXHIGHAUS', 'weather', 'range', '{day}', 'Will it reach {x}° in Austin today?', 'FM999', 'The Weather Company'),
  ('KXHIGHTHOU', 'weather', 'range', '{day}', 'Will it reach {x}° in Houston today?', 'FM999', 'The Weather Company'),
  -- Kalshi has no music or TV market that settles every day. These settle weekly, so they're asked the day before they do.
  ('KXNETFLIXRANKSHOW', 'music_tv', 'name', null, 'Will “{x}” be Netflix''s #1 show in the US this week?', null, 'Netflix''s Top 10'),
  ('KXNETFLIXRANKMOVIE', 'music_tv', 'name', null, 'Will “{x}” be Netflix''s #1 movie in the US this week?', null, 'Netflix''s Top 10'),
  ('KXNETFLIXRANKSHOWRUNNERUP', 'music_tv', 'name', null, 'Will “{x}” be Netflix''s #2 show in the US this week?', null, 'Netflix''s Top 10'),
  ('KXNETFLIXRANKMOVIERUNNERUP', 'music_tv', 'name', null, 'Will “{x}” be Netflix''s #2 movie in the US this week?', null, 'Netflix''s Top 10'),
  ('KXALBUMEQUIV', 'music_tv', 'above', null, 'Will “{name}” top {x} album sales for the week, counting streams?', 'FM999,999,999', 'the album chart'),
  ('KXNBAGAME', 'wildcard', 'game', null, 'NBA: will {x} beat {y} today?', null, 'the final score'),
  ('KXNFLGAME', 'wildcard', 'game', null, 'NFL: will {x} beat {y} today?', null, 'the final score'),
  ('KXNHLGAME', 'wildcard', 'game', null, 'NHL: will {x} beat {y} today?', null, 'the final score'),
  ('KXMLBGAME', 'wildcard', 'game', null, 'MLB: will {x} beat {y} today?', null, 'the final score'),
  ('KXWNBAGAME', 'wildcard', 'game', null, 'WNBA: will {x} beat {y} today?', null, 'the final score'),
  ('KXAAAGASD', 'wildcard', 'above', '{next_day}', 'Will gas average more than ${x} a gallon in the US tomorrow?', 'FM0.009', 'AAA'),
  ('KXBTCD', 'wildcard', 'above', '{day}17', 'Will Bitcoin be above ${x} at 5pm Eastern today?', 'FM999,999,999', 'CF Benchmarks');

-- Kalshi shortens cities with two teams to things like "New York G".
create table private.prop_teams (
  series text not null references private.prop_sources (series) on delete cascade,
  kalshi text not null,
  name text not null,
  primary key (series, kalshi)
);
insert into private.prop_teams values
  ('KXNBAGAME', 'Los Angeles L', 'the Lakers'), ('KXNBAGAME', 'Los Angeles C', 'the Clippers'),
  ('KXNFLGAME', 'Los Angeles C', 'the Chargers'), ('KXNFLGAME', 'Los Angeles R', 'the Rams'),
  ('KXNFLGAME', 'New York G', 'the Giants'), ('KXNFLGAME', 'New York J', 'the Jets'),
  ('KXNHLGAME', 'New York I', 'the Islanders'), ('KXNHLGAME', 'New York R', 'the Rangers'),
  ('KXMLBGAME', 'New York Y', 'the Yankees'), ('KXMLBGAME', 'New York M', 'the Mets'),
  ('KXMLBGAME', 'Los Angeles D', 'the Dodgers'), ('KXMLBGAME', 'Los Angeles A', 'the Angels'),
  ('KXMLBGAME', 'Chicago C', 'the Cubs');

-- Days run on Eastern time, because that's the clock Kalshi's markets use. Every exchange gets the same questions.
create table public.prop_days (
  day date primary key,
  opens_at timestamptz not null,
  locks_at timestamptz not null,
  -- Anything without a result by now is called off.
  void_at timestamptz not null,
  -- When we last asked Kalshi for questions.
  tried_at timestamptz
);

create table public.props (
  id bigint generated always as identity primary key,
  day date not null references public.prop_days (day) on delete cascade,
  slot text not null check (slot in ('weather', 'music_tv', 'wildcard')),
  series text not null,
  question text not null,
  source text not null,
  -- How likely yes was when the question went up. It's what bets pay by, and it's the same for everyone.
  chance float8 not null check (chance > 0 and chance < 1),
  -- It's a yes if any of these markets is.
  tickers text[] not null check (cardinality(tickers) > 0),
  result text check (result in ('yes', 'no', 'void')),
  -- When we last asked Kalshi for the result.
  checked_at timestamptz,
  unique (day, series)
);

-- One person's bets for one day in one exchange. The same chips go on each pick.
create table public.slips (
  member_id uuid not null references public.members (id) on delete cascade,
  day date not null references public.prop_days (day) on delete cascade,
  stake int not null check (stake > 0),
  placed_at timestamptz not null,
  settled_at timestamptz,
  -- The rest is filled in with the results. legs leaves out anything called off.
  legs int,
  hits int,
  paid numeric(14, 2),
  -- How far it really moved their stock: 0.08 is up 8%.
  move float8,
  primary key (member_id, day)
);
create index on public.slips (member_id) where settled_at is null;

create table public.picks (
  member_id uuid not null,
  day date not null,
  prop_id bigint not null references public.props (id) on delete cascade,
  yes boolean not null,
  -- How likely their side was.
  chance float8 not null,
  primary key (member_id, prop_id),
  foreign key (member_id, day) references public.slips (member_id, day) on delete cascade
);
create index on public.picks (prop_id);
create index on public.picks (member_id, day);

alter table public.prop_days enable row level security;
alter table public.props enable row level security;
alter table public.slips enable row level security;
alter table public.picks enable row level security;
revoke all on public.prop_days, public.props, public.slips, public.picks from anon, authenticated;

alter table public.price_points drop constraint price_points_reason_check;
alter table public.price_points add constraint price_points_reason_check
  check (reason in ('listed', 'trade', 'news', 'reversal', 'fine', 'tick', 'chatter', 'props', 'season'));

-- Turning Kalshi's markets into questions -----------------------------------------------

-- Markets from Kalshi's public list. Null if it didn't answer properly, which is never an error here.
create function private.kalshi(p_query text) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_answer record;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '8000');
  -- Kalshi turns away anyone who asks too fast. Wait a little before each question, and longer before asking again.
  for v_try in 1..2 loop
    perform pg_sleep(case v_try when 1 then 0.3 else 2 end);
    select status, content into v_answer
    from extensions.http_get('https://external-api.kalshi.com/trade-api/v2/markets?limit=1000&' || p_query);
    exit when v_answer.status <> 429;
  end loop;
  if v_answer.status <> 200 then
    raise warning 'Kalshi answered % to %', v_answer.status, p_query;
    return null;
  end if;
  return coalesce(v_answer.content::jsonb -> 'markets', '[]'::jsonb);
exception when others then
  raise warning 'Kalshi did not answer %: %', p_query, sqlerrm;
  return null;
end;
$$;

-- How likely a yes is: halfway between what buyers offer and sellers want. Null if they're too far apart to mean anything.
create function private.market_chance(m jsonb) returns float8
language sql immutable set search_path = ''
as $$
  select case when ask > 0 and ask - bid <= 0.1 then (bid + ask) / 2 end
  from (select (m ->> 'yes_bid_dollars')::float8 as bid, (m ->> 'yes_ask_dollars')::float8 as ask) p
$$;

-- The best question in a list of markets: the one closest to 50/50. No row if none of them is between 20% and 80%.
-- It must still be open when picks lock, and be due by the next afternoon.
create function private.best_question(s private.prop_sources, p_markets jsonb, p_locks timestamptz)
returns table (question text, chance float8, tickers text[])
language sql stable set search_path = ''
as $$
  with markets as (
    select m ->> 'ticker' as ticker, m ->> 'event_ticker' as event, m ->> 'yes_sub_title' as label, m ->> 'strike_type' as strike,
      (m ->> 'floor_strike')::numeric as floor, private.market_chance(m) as chance,
      substring(m ->> 'title' from '^Will (.+) by .+ have above ') as name
    from jsonb_array_elements(p_markets) m
    where m ->> 'status' = 'active' and (m ->> 'close_time')::timestamptz > p_locks
      and (m ->> 'expected_expiration_time')::timestamptz between p_locks + case when s.shape = 'game' then interval '3 hours 15 minutes' else interval '0' end
        and p_locks + interval '28 hours'
  ),
  -- Ranges add up from the top: "36 or more" is every range from 36 up. The lowest one has no bottom, so nothing starts there.
  ranges as (
    select low, sum(chance) over up / nullif(sum(chance) over (partition by event), 0) as chance, array_agg(ticker) over up as tickers,
      sum(chance) over (partition by event) as total, bool_or(chance is null) over (partition by event) as patchy
    from (select *, case strike when 'greater' then floor + 1 when 'between' then floor end as low from markets) r
    window up as (partition by event order by low desc nulls last)
  ),
  teams as (
    select m.*, coalesce(t.name, m.label) as team from markets m left join private.prop_teams t on t.series = s.series and t.kalshi = m.label
  ),
  options as (
    select replace(s.question, '{x}', to_char(low, s.format)) as question, chance, tickers
    from ranges where s.shape = 'range' and low is not null and not patchy and total between 0.9 and 1.15
    union all
    select replace(replace(s.question, '{x}', to_char(round(floor, 3), s.format)), '{name}', coalesce(name, '')), chance, array[ticker]
    from markets where s.shape = 'above' and floor is not null and (name is not null or strpos(s.question, '{name}') = 0)
    union all
    select replace(s.question, '{x}', label), chance, array[ticker] from markets where s.shape = 'name' and label is not null
    union all
    -- Skips names still cut short, like "New York X".
    select replace(replace(s.question, '{x}', a.team), '{y}', b.team), a.chance, array[a.ticker]
    from teams a join teams b on b.event = a.event and b.ticker <> a.ticker
    where s.shape = 'game' and a.team !~ ' [A-Z]{1,2}$' and b.team !~ ' [A-Z]{1,2}$'
  )
  select o.question, o.chance, o.tickers from options o
  where o.chance between 0.2 and 0.8 and char_length(o.question) <= 200
  order by abs(o.chance - 0.5), o.question limit 1
$$;

-- Asks Kalshi for one source's markets and saves the best question. 'added', 'nothing', or 'down' if Kalshi isn't answering.
create function private.add_prop(s private.prop_sources, p_day public.prop_days) returns text
language plpgsql volatile set search_path = ''
as $$
declare
  v_markets jsonb;
  v_best record;
begin
  v_markets := private.kalshi(case when s.event is null then 'status=open&series_ticker=' || s.series
    else 'event_ticker=' || s.series || '-' || replace(replace(s.event,
      '{day}', upper(to_char(p_day.day, 'YYMonDD'))), '{next_day}', upper(to_char(p_day.day + 1, 'YYMonDD'))) end);
  if v_markets is null then return 'down'; end if;
  select * into v_best from private.best_question(s, v_markets, p_day.locks_at);
  if v_best.question is null then return 'nothing'; end if;
  insert into public.props (day, slot, series, question, source, chance, tickers)
  values (p_day.day, s.slot, s.series, v_best.question, s.source, v_best.chance, v_best.tickers) on conflict do nothing;
  return 'added';
end;
$$;

-- Gets today's questions: one about weather, one about music or TV, and a wildcard. On days with nothing in music or TV due,
-- a second wildcard takes its place. If Kalshi is down it tries again every 5 minutes, and the day goes on with what it has.
create function private.make_props(p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_today date := (p_at at time zone 'America/New_York')::date;
  v_day public.prop_days;
  v_slot text;
  s private.prop_sources;
  v_done text;
begin
  insert into public.prop_days (day, opens_at, locks_at, void_at)
  select v_today, o.at, l.at, l.at + make_interval(hours => private.rule('propsVoidHours')::int)
  from (select (v_today + make_interval(hours => private.rule('propsOpenHour')::int)) at time zone 'America/New_York' as at) o,
    (select (v_today + make_interval(hours => private.rule('propsLockHour')::int)) at time zone 'America/New_York' as at) l
  where p_at >= o.at and p_at < l.at
  on conflict do nothing;

  -- A question that shows up in the last half hour would be easy to miss, so it stops looking then.
  select * into v_day from public.prop_days
  where day = v_today and p_at >= opens_at and p_at < locks_at - interval '30 minutes' and (tried_at is null or tried_at <= p_at - interval '5 minutes')
    and (select count(*) from public.props where props.day = prop_days.day) < 3
  for no key update skip locked;
  if not found then return; end if;
  update public.prop_days set tried_at = p_at where day = v_day.day;

  foreach v_slot in array array['weather', 'wildcard', 'music_tv', 'spare'] loop
    if v_slot = 'spare' then
      if (select count(*) from public.props where day = v_day.day) >= 3
        or (select count(*) from public.props where day = v_day.day and slot = 'wildcard') >= 2 then continue; end if;
    elsif exists (select 1 from public.props where day = v_day.day and slot = v_slot) then continue;
    end if;
    for s in
      select * from private.prop_sources p
      where p.slot = case v_slot when 'spare' then 'wildcard' else v_slot end
        -- Two wildcards in a day should be different kinds of thing.
        and not exists (select 1 from public.props t join private.prop_sources q using (series) where t.day = v_day.day and (q.series = p.series or (p.shape = 'game' and q.shape = 'game')))
      order by private.seeded(v_day.day::text || (select secret from private.market_secret), p.series)
    loop
      v_done := private.add_prop(s, v_day);
      if v_done = 'down' then return; end if;
      exit when v_done = 'added';
    end loop;
  end loop;
end;
$$;

-- Results -----------------------------------------------------------------------

-- What a question's markets add up to, once they're final. Null while there's still something to wait for.
create function private.read_result(p_markets jsonb, p_tickers text[]) returns text
language sql immutable set search_path = ''
as $$
  select case
    when bool_or(m ->> 'result' = 'yes') then 'yes'
    when count(*) < cardinality(p_tickers) then null
    when bool_and(m ->> 'result' = 'no') then 'no'
    else 'void' end
  from jsonb_array_elements(p_markets) m
  where m ->> 'ticker' = any (p_tickers) and m ->> 'status' = 'finalized'
$$;

-- Asks Kalshi about everything that's still waiting on a result, at most every 5 minutes.
create function private.check_props(p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  p record;
  v_markets jsonb;
begin
  for p in
    select q.id, q.tickers, d.void_at from public.props q join public.prop_days d using (day)
    where q.result is null and d.locks_at <= p_at and (q.checked_at is null or q.checked_at <= p_at - interval '5 minutes')
    order by q.id for no key update of q skip locked
  loop
    v_markets := private.kalshi('tickers=' || array_to_string(p.tickers, ','));
    update public.props set checked_at = p_at,
      result = coalesce(private.read_result(coalesce(v_markets, '[]'::jsonb), p.tickers), case when p_at >= p.void_at then 'void' end)
    where id = p.id;
  end loop;
end;
$$;

-- How far a day's bets move someone's stock: in step with what they won or lost, so longer odds and bigger bets move it more.
-- Getting all three right, or all three wrong, adds a bit on top. p_won is each pick's odds, positive if it hit and negative if not.
create function private.props_move(p_picks float8[], p_stake int) returns float8
language sql immutable set search_path = ''
as $$
  select greatest(-private.rule('propsDayDown'), least(private.rule('propsDayUp'), p_stake / private.rule('betMax') * (
    private.rule('betMove') * sum(case when c > 0 then 1 / c - 1 else -1 end)
    + private.rule('sweepMove') * case when count(*) < 3 then 0 when bool_and(c > 0) then 1 when bool_and(c < 0) then -1 else 0 end)))
  from unnest(p_picks) c
$$;

-- Pays out one person's day and moves their stock. Expects every question that day to have a result.
create function private.settle_slip(p_member uuid, p_day date, p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  m public.members;
  v_slip public.slips;
  v_sum record;
  v_before float8;
  v_after float8;
begin
  select * into m from public.members where id = p_member for update;
  select * into v_slip from public.slips where member_id = p_member and day = p_day and settled_at is null for update;
  if not found then return; end if;

  select count(*) filter (where won is not null)::int as legs, count(*) filter (where won)::int as hits,
    -- A hit pays the bet times the odds. A question that was called off gives the bet back.
    coalesce(sum(case when won then private.payout_chips(v_slip.stake / chance) when won is null then v_slip.stake else 0 end), 0) as paid,
    array_agg(case when won then chance else -chance end) filter (where won is not null) as odds
  into v_sum
  from (
    select k.chance, case when q.result <> 'void' then (q.result = 'yes') = k.yes end as won
    from public.picks k join public.props q on q.id = k.prop_id where k.member_id = p_member and k.day = p_day
  ) r;

  v_before := m.fundamentals;
  v_after := v_before;
  -- A frozen stock stands still, and one that's off the exchange has no price to move.
  if v_sum.legs > 0 and m.listed and not m.frozen then
    v_after := greatest(private.rule('fundamentalsFloor'), v_before * (1 + private.props_move(v_sum.odds, v_slip.stake)));
    -- Gossip's daily limit moves along, so this doesn't use any of it up.
    perform private.set_fundamentals(m.id, v_after, m.news_day, m.news_open * v_after / v_before, p_at, 'props');
  end if;
  update public.members set chips = chips + v_sum.paid where id = m.id;
  update public.slips set settled_at = p_at, legs = v_sum.legs, hits = v_sum.hits, paid = v_sum.paid, move = v_after / v_before - 1
  where member_id = p_member and day = p_day;
end;
$$;

-- Settles everyone whose questions all have results, some at a time so trades never wait long.
-- People are locked in the same order trades lock them.
create function private.settle_props(p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v record;
begin
  for v in
    select s.member_id, s.day from public.slips s join public.prop_days d using (day)
    where s.settled_at is null and d.locks_at <= p_at and not exists (select 1 from public.props q where q.day = s.day and q.result is null)
    order by s.member_id, s.day limit 200
  loop
    perform private.settle_slip(v.member_id, v.day, p_at);
  end loop;
end;
$$;

-- Runs every minute. Each part does nothing until it's needed. One going wrong doesn't stop the others.
create function private.run_props(p_at timestamptz default now()) returns void
language plpgsql volatile set search_path = ''
as $$
begin
  begin perform private.make_props(p_at); exception when others then raise warning 'making props: %', sqlerrm; end;
  begin perform private.check_props(p_at); exception when others then raise warning 'checking props: %', sqlerrm; end;
  begin perform private.settle_props(p_at); exception when others then raise warning 'settling props: %', sqlerrm; end;
end;
$$;

-- Betting -----------------------------------------------------------------------

-- Sets your picks for the day, replacing any you had: [{"prop": 12, "yes": true}], with the same chips on each. None takes them back.
create function public.place_picks(p_exchange uuid, p_day date, p_picks jsonb, p_stake int) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_me public.members;
  v_day public.prop_days;
  v_count int;
  v_real int;
  v_back numeric;
begin
  -- The same lock a trade takes, so the same chips can't be spent twice.
  select * into v_me from public.members where exchange_id = p_exchange and account_id = private.current_account() for update;
  if not found then return 'not_member'; end if;
  select * into v_day from public.prop_days where day = p_day;
  if not found then return 'invalid'; end if;
  if clock_timestamp() >= v_day.locks_at or clock_timestamp() < v_day.opens_at then return 'locked'; end if;

  if jsonb_typeof(p_picks) is distinct from 'array' then return 'invalid'; end if;
  select count(*), count(distinct q.id) into v_count, v_real
  from jsonb_array_elements(p_picks) k left join public.props q on q.id::text = k ->> 'prop' and q.day = p_day and jsonb_typeof(k -> 'yes') = 'boolean';
  if v_count <> v_real then return 'invalid'; end if;
  if v_count > 0 and (p_stake is null or p_stake not between private.rule('betMin') and private.rule('betMax')) then return 'invalid'; end if;

  select coalesce(sum(s.stake), 0) into v_back from public.slips s join public.picks k using (member_id, day) where s.member_id = v_me.id and s.day = p_day;
  if v_me.chips + v_back < v_count * coalesce(p_stake, 0) then return 'no_chips'; end if;

  delete from public.slips where member_id = v_me.id and day = p_day;
  if v_count > 0 then
    insert into public.slips (member_id, day, stake, placed_at) values (v_me.id, p_day, p_stake, clock_timestamp());
    insert into public.picks (member_id, day, prop_id, yes, chance)
    select v_me.id, p_day, q.id, (k ->> 'yes')::boolean, case when (k ->> 'yes')::boolean then q.chance else 1 - q.chance end
    from jsonb_array_elements(p_picks) k join public.props q on q.id::text = k ->> 'prop';
  end if;
  update public.members set chips = chips + v_back - case when v_count > 0 then v_count * p_stake else 0 end where id = v_me.id;
  return 'ok';
end;
$$;

-- What people see ---------------------------------------------------------------

-- Chips riding on questions that aren't settled yet. They still count toward what someone's worth.
create function private.riding(p_member uuid) returns numeric
language sql stable set search_path = ''
as $$ select coalesce(sum(s.stake), 0)::numeric from public.slips s join public.picks k using (member_id, day) where s.member_id = p_member and s.settled_at is null $$;

-- How good someone's picks are: this week (from Monday, Eastern time), ever, and how many they've got right in a row.
create function private.pick_record(p_member uuid, p_now timestamptz) returns jsonb
language sql stable set search_path = ''
as $$
  with done as (
    select k.day, (q.result = 'yes') = k.yes as hit, row_number() over (order by k.day desc, k.prop_id desc) as n
    from public.picks k join public.props q on q.id = k.prop_id join public.slips s on s.member_id = k.member_id and s.day = k.day
    where k.member_id = p_member and s.settled_at is not null and q.result <> 'void'
  )
  select jsonb_build_object(
    'week_hits', count(*) filter (where hit and day >= w.monday), 'week', count(*) filter (where day >= w.monday),
    'hits', count(*) filter (where hit), 'total', count(n),
    'streak', coalesce(min(n) filter (where not hit), count(n) + 1) - 1)
  from (select date_trunc('week', p_now at time zone 'America/New_York')::date as monday) w left join done on true
$$;

-- One exchange's Props tab: the newest day, and any before it still waiting on results. Friends' picks stay out until they lock.
create function private.props_board(p_exchange uuid, p_member uuid, p_now timestamptz) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'day', d.day,
    'today', d.day = (p_now at time zone 'America/New_York')::date,
    'locks_in', case when d.locks_at > p_now then extract(epoch from d.locks_at - p_now) / 60 end,
    'slip', (
      select jsonb_build_object('stake', s.stake, 'settled', s.settled_at is not null, 'legs', s.legs, 'hits', s.hits, 'paid', s.paid, 'move', s.move)
      from public.slips s where s.member_id = p_member and s.day = d.day),
    'questions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', q.id, 'slot', q.slot, 'question', q.question, 'source', q.source, 'chance', q.chance, 'result', q.result,
        'mine', (select k.yes from public.picks k where k.prop_id = q.id and k.member_id = p_member),
        'picks', case when d.locks_at <= p_now then (
          select coalesce(jsonb_agg(jsonb_build_object('id', m.account_id, 'yes', k.yes) order by m.joined_at), '[]'::jsonb)
          from public.picks k join public.members m on m.id = k.member_id join public.accounts a on a.id = m.account_id
          where k.prop_id = q.id and m.exchange_id = p_exchange and not a.banned) else '[]'::jsonb end
      ) order by array_position(array['weather', 'music_tv', 'wildcard'], q.slot), q.id), '[]'::jsonb)
      from public.props q where q.day = d.day)
  ) order by d.day desc), '[]'::jsonb)
  from public.prop_days d
  where d.opens_at <= p_now and d.opens_at > p_now - interval '7 days' and (
    d.day = (select max(day) from public.prop_days where opens_at <= p_now)
    or exists (select 1 from public.props q where q.day = d.day and q.result is null)
    -- Yesterday's results stay up until the day after.
    or d.day = (p_now at time zone 'America/New_York')::date - 1)
$$;

-- Who can call what -----------------------------------------------------------

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.place_picks(uuid, date, jsonb, int) from public, anon;
grant execute on function public.place_picks(uuid, date, jsonb, int) to authenticated;

select cron.schedule('props', '* * * * *', 'select private.run_props()');
