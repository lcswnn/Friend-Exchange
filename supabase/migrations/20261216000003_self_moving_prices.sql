-- Prices that move on their own: small ticks every 15 minutes, and now and then some Street chatter.
-- The math is in the price math migration. This saves the results, and schedules the jobs that do it.
-- The jokes are in the next file. Until it has been run there's no Street chatter, only ticks.

create extension if not exists pg_cron;

-- Tables --------------------------------------------------------------------

alter table public.members
  -- The day this stock is ticking through, in its exchange's time zone, and how far along it is (0 to 1).
  add column tick_day date,
  add column tick_open float8,
  add column tick_part float8;

-- Mixed into every day's randomness. Nobody can read it, so nobody can work out tomorrow's prices.
create table private.market_secret (secret text not null);
insert into private.market_secret values (gen_random_uuid()::text || gen_random_uuid()::text);

-- Jokes, with blanks for {trader}, {city}, {shares}, and {ticker}. way is the direction the price goes.
create table private.chatter_lines (
  line text primary key,
  way text not null check (way in ('up', 'down'))
);
-- What goes in the {trader} and {city} blanks.
create table private.chatter_words (
  blank text not null check (blank in ('trader', 'city')),
  word text not null,
  primary key (blank, word)
);

create table public.market_events (
  id bigint generated always as identity primary key,
  stock_id uuid not null references public.members (id) on delete cascade,
  created_at timestamptz not null,
  -- How far the price moved: 0.04 is up 4%.
  move float8 not null,
  -- The joke before its blanks were filled in, so the next one can be different.
  line text not null,
  text text not null
);
create index on public.market_events (stock_id, created_at desc);

create table public.notifications (
  id bigint generated always as identity primary key,
  exchange_id uuid not null references public.exchanges (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null,
  read_at timestamptz
);
create index on public.notifications (account_id, exchange_id, created_at desc);

alter table public.market_events enable row level security;
alter table public.notifications enable row level security;
revoke all on public.market_events, public.notifications from anon, authenticated;

-- Street chatter --------------------------------------------------------------

-- The seed for one stock's day.
create function private.day_seed(p_stock uuid, p_day date) returns text
language sql stable set search_path = ''
as $$ select p_stock || ':' || to_char(p_day, 'YYYY-MM-DD') || ':' || secret from private.market_secret $$;

-- A joke for a move: the one this exchange has gone longest without, or hasn't had yet. Blanks filled in, or null if there are none.
create function private.chatter_joke(m public.members, p_seed text, p_way text, out line text, out text text)
language plpgsql stable set search_path = ''
as $$
begin
  select l.line into line
  from private.chatter_lines l
  left join (
    select e.line, max(e.created_at) as at
    from public.market_events e join public.members s on s.id = e.stock_id
    where s.exchange_id = m.exchange_id group by e.line
  ) used on used.line = l.line
  where l.way = p_way
  order by used.at nulls first, private.seeded(p_seed, 'joke ' || l.line) limit 1;

  text := replace(line, '{trader}', (select word from private.chatter_words where blank = 'trader' order by private.seeded(p_seed, 'trader ' || word) limit 1));
  text := replace(text, '{city}', (select word from private.chatter_words where blank = 'city' order by private.seeded(p_seed, 'city ' || word) limit 1));
  text := replace(text, '{shares}', (11 + floor(80 * private.seeded(p_seed, 'shares')))::int::text);
  text := replace(text, '{ticker}', '$' || (select ticker from public.accounts where id = m.account_id));
  text := upper(left(text, 1)) || substr(text, 2);
end;
$$;

-- Moves one stock, with a joke for a reason, and tells the person it's about.
create function private.street_chatter(m public.members, p_seed text, p_move float8, p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_market float8 := private.chatter_market(m.market, p_move);
  v_move float8 := v_market / m.market - 1;
  v_joke record;
begin
  select * into v_joke from private.chatter_joke(m, p_seed, case when v_move > 0 then 'up' else 'down' end);
  if v_joke.text is null then return; end if;

  update public.members set market = v_market where id = m.id returning * into m;
  perform private.save_price(m, p_at, 'chatter');
  insert into public.market_events (stock_id, created_at, move, line, text) values (m.id, p_at, v_move, v_joke.line, v_joke.text);
  insert into public.notifications (exchange_id, account_id, payload, created_at)
  values (m.exchange_id, m.account_id, jsonb_build_object('text', v_joke.text, 'move', v_move), p_at);

  -- The same pause a trade can cause.
  if abs(private.current_price(m, p_at) / private.swing_start(m, p_at) - 1) > private.rule('haltSwing') then
    update public.members set halted_until = p_at + make_interval(hours => private.rule('haltHours')::int) where id = m.id;
  end if;
end;
$$;

-- The 15-minute job -------------------------------------------------------------

-- Moves every listed stock to where its day's path is by now, then adds any Street chatter that came due on the way.
-- A missed run does no harm, because the next one covers the whole gap. Running twice for the same moment changes nothing.
-- A stock someone is trading this instant is skipped, and catches up next time.
create function private.run_market(p_at timestamptz default now(), p_exchange uuid default null) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  m public.members;
  v_local timestamp;
  v_part float8;
  v_from float8;
  v_seed text;
  v_chatter record;
begin
  for m in
    select * from public.members
    where listed and (halted_until is null or halted_until <= p_at) and (p_exchange is null or exchange_id = p_exchange)
    order by id for update skip locked
  loop
    select p_at at time zone time_zone into v_local from public.exchanges where id = m.exchange_id;
    v_part := extract(epoch from v_local::time)::float8 / 86400;

    -- New here, so start from this moment.
    if m.tick_day is null then
      update public.members set tick_day = v_local::date, tick_open = market, tick_part = v_part where id = m.id;
      continue;
    end if;
    if (v_local::date, v_part) <= (m.tick_day, m.tick_part) then continue; end if;

    -- Finish the last day before opening a new one.
    if m.tick_day < v_local::date then
      m.market := private.tick_market(m.market, private.day_seed(m.id, m.tick_day), m.tick_open, m.tick_part, 1);
      m.tick_open := m.market;
      m.tick_day := v_local::date;
      m.tick_part := 0;
    end if;

    v_from := m.tick_part;
    v_seed := private.day_seed(m.id, m.tick_day);
    update public.members
    set market = private.tick_market(m.market, v_seed, m.tick_open, v_from, v_part), tick_day = m.tick_day, tick_open = m.tick_open, tick_part = v_part
    where id = m.id returning * into m;
    perform private.save_price(m, p_at, 'tick');

    select * into v_chatter from private.chatter_roll(v_seed) where minute >= v_from * 1440 and minute < v_part * 1440;
    if found then perform private.street_chatter(m, v_seed, v_chatter.move, p_at); end if;
  end loop;
end;
$$;

-- Keeps the history small: after a week, one tick an hour is plenty. Anything with a cause is kept.
create function private.thin_prices() returns void
language sql volatile set search_path = ''
as $$
  delete from public.price_points p using (
    select id, row_number() over (partition by stock_id, date_trunc('hour', at) order by at desc, id desc) as n
    from public.price_points where reason = 'tick' and at < now() - interval '7 days'
  ) old where p.id = old.id and old.n > 1;
  -- The scheduler writes down every run and never clears it.
  delete from cron.job_run_details where end_time < now() - interval '7 days';
$$;

-- What people see ---------------------------------------------------------------

create function private.minutes_ago(p_at timestamptz, p_now timestamptz) returns numeric
language sql immutable set search_path = ''
as $$ select round((extract(epoch from p_now - p_at) / 60)::numeric, 2) $$;

-- A chart's points, oldest first: everything from the past day, then one every 3 hours for a week, then one a day.
-- Open pages ask for these over and over, so they're kept small. Each step keeps its newest point,
-- so the price exactly a day or a week ago is always there to measure from.
create function private.chart_points(p_stock uuid, p_now timestamptz) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_array(private.minutes_ago(at, p_now), round(price::numeric, 4)) order by at, id), '[]'::jsonb)
  from (
    select distinct on (step) id, at, price from (
      select id, at, price, case
        when at > p_now - interval '1 day' or reason = 'listed' then id
        when at > p_now - interval '7 days' then -1 - floor(extract(epoch from p_now - interval '1 day' - at) / 10800)
        else -1000 - floor(extract(epoch from p_now - interval '7 days' - at) / 86400)
      end as step
      from public.price_points where stock_id = p_stock and at < p_now
    ) p order by step, at desc, id desc
  ) kept
$$;

create function public.mark_notices_read(p_exchange uuid) returns void
language sql volatile security definer set search_path = ''
as $$
  update public.notifications set read_at = now()
  where exchange_id = p_exchange and account_id = private.current_account() and read_at is null
$$;

-- Same as before, plus Street chatter, notices, whether a stock's hype is cooling, and the shorter history.
-- Everything the signed-in person can see: each exchange they're in, newest first. Ages are in minutes.
create or replace function public.my_market() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with mine as (
    select * from public.members where account_id = private.current_account()
  ),
  stocks as (
    select m.*, a.display_name, a.ticker, a.avatar, private.current_price(m, now()) as price,
      m.chips + coalesce((
        select sum(private.sale_value(s, h.shares, now())) from public.holdings h join public.members s on s.id = h.stock_id where h.member_id = m.id
      ), 0) as net_worth
    from public.members m join public.accounts a on a.id = m.account_id
    where m.exchange_id in (select exchange_id from mine)
  ),
  feed as (
    select t.exchange_id, t.at, t.item from (
      select t.exchange_id, t.created_at as at, jsonb_build_object(
          'kind', 'trade', 'key', 'trade-' || t.id, 'who', w.account_id, 'about', s.account_id, 'side', t.side,
          'shares', t.shares, 'price', t.chips / t.shares, 'caption', t.caption) as item,
        row_number() over (partition by t.exchange_id order by t.created_at desc) as n
      from public.trades t join stocks w on w.id = t.member_id join stocks s on s.id = t.stock_id
    ) t where t.n <= 200
    union all
    select s.exchange_id, c.created_at, jsonb_build_object(
      'kind', 'chatter', 'key', 'chatter-' || c.id, 'about', s.account_id, 'text', c.text, 'move', c.move)
    from public.market_events c join stocks s on s.id = c.stock_id where c.created_at > now() - interval '30 days'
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
    'chips', mine.chips,
    'feed_seen', extract(epoch from now() - mine.feed_seen_at) / 60,
    'members', (
      select jsonb_agg(jsonb_build_object(
        'id', s.account_id, 'name', s.display_name, 'ticker', s.ticker, 'avatar', s.avatar,
        'listed', s.listed, 'price', s.price, 'net_worth', s.net_worth,
        'halted_minutes', case when s.halted_until > now() then extract(epoch from s.halted_until - now()) / 60 end,
        'backers', (select count(*) from public.holdings h where h.stock_id = s.id),
        'cooling', private.hype_now(s.hype, s.hype_updated_at, now()) > 1.01,
        'history', case when s.listed then private.chart_points(s.id, now()) else '[]'::jsonb end || jsonb_build_array(jsonb_build_array(0, s.price))
      ) order by s.joined_at)
      from stocks s where s.exchange_id = e.id
    ),
    'holdings', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.account_id, 'shares', h.shares, 'paid', h.paid, 'value', private.sale_value(m, h.shares, now())) order by h.paid desc), '[]'::jsonb)
      from public.holdings h join stocks s on s.id = h.stock_id join public.members m on m.id = s.id where h.member_id = mine.id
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

-- Who can call what -----------------------------------------------------------

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.mark_notices_read(uuid) from public, anon;
grant execute on function public.mark_notices_read(uuid) to authenticated;

-- Schedule (UTC) ----------------------------------------------------------------

select cron.schedule('market', '*/15 * * * *', 'select private.run_market()');
select cron.schedule('thin-prices', '10 4 * * *', 'select private.thin_prices()');
