-- Weekly seasons: every Sunday night the richest person wins, last place gets a badge for a week, and everyone starts over.
-- Also the newest version of what the pages load, with props, seasons, trading hours, and who holds how much.

-- Tables --------------------------------------------------------------------

alter table public.exchanges
  add column season int not null default 1,
  add column season_started_at timestamptz not null default now();

create table public.seasons (
  id bigint generated always as identity primary key,
  exchange_id uuid not null references public.exchanges (id) on delete cascade,
  number int not null,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  unique (exchange_id, number)
);

-- How everyone finished. Kept for good, so there's something to brag about.
create table public.season_results (
  season_id bigint not null references public.seasons (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  place int not null,
  net_worth numeric(14, 2) not null,
  -- The price their own stock closed at.
  price float8 not null,
  badge text check (badge in ('first', 'last')),
  primary key (season_id, member_id)
);
create index on public.season_results (member_id);

alter table public.seasons enable row level security;
alter table public.season_results enable row level security;
revoke all on public.seasons, public.season_results from anon, authenticated;

-- What gossip had done to a price when its season ended. From then on it can't change the new season's price.
alter table public.news add column final_move float8;

-- Ending a season ---------------------------------------------------------------

-- When this season ends: Sunday night in the exchange's time zone. One that started less than a day before runs a week longer.
create function private.season_end(e public.exchanges) returns timestamptz
language sql stable set search_path = ''
as $$
  select (date_trunc('week', t.local) + interval '6 days' + make_interval(hours => private.rule('seasonEndHour')::int)
    + case when t.local >= date_trunc('week', t.local) + interval '6 days' + make_interval(hours => private.rule('seasonEndHour')::int) then interval '7 days' else interval '0' end)
    at time zone e.time_zone
  from (select (e.season_started_at + interval '1 day') at time zone e.time_zone as local) t
$$;

-- Closes one exchange's season and starts the next.
create function private.end_season(p_exchange uuid, p_at timestamptz) returns void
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
    update public.members set chips = private.rule('startChips')::numeric - private.riding(id), fundamentals = private.rule('ipoPrice'), hype = 1, hype_updated_at = p_at,
      market = 1, tick_open = case when tick_day is not null then 1 end, news_day = null, news_open = null, halted_until = null, pile_on_until = null
    where exchange_id = e.id returning *
  loop
    if m.listed then perform private.save_price(m, p_at, 'season'); end if;
  end loop;
end;
$$;

-- Runs every minute, and does nothing until an exchange's season is over. One going wrong doesn't stop the rest.
create function private.end_seasons(p_at timestamptz default now()) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_exchange uuid;
begin
  for v_exchange in
    select id from public.exchanges e where season_started_at < p_at - interval '1 day' and private.season_end(e) <= p_at order by id limit 50
  loop
    begin
      perform private.end_season(v_exchange, p_at);
    exception when others then
      raise warning 'season in exchange % did not end: %', v_exchange, sqlerrm;
    end;
  end loop;
end;
$$;

-- Charts and swings start over with the season ---------------------------------------

-- The moment a stock's chart begins: when this season reset its price, or the beginning of time in its first season.
create function private.chart_start(p_stock uuid) returns timestamptz
language sql stable set search_path = ''
as $$ select coalesce(max(at), '-infinity') from public.price_points where stock_id = p_stock and reason = 'season' $$;
create index on public.price_points (stock_id, at) where reason = 'season';

-- Same as before, but a new season starts a new day's swing.
create or replace function private.swing_start(m public.members, p_at timestamptz) returns float8
language sql stable set search_path = ''
as $$
  with since as (
    select greatest(
      date_trunc('day', p_at at time zone e.time_zone) at time zone e.time_zone,
      m.listed_at,
      e.season_started_at,
      m.halted_until - make_interval(hours => private.rule('haltHours')::int)
    ) as t
    from public.exchanges e where e.id = m.exchange_id
  )
  select coalesce(
    (select p.price from public.price_points p, since where p.stock_id = m.id and p.at <= since.t order by p.at desc, p.id desc limit 1),
    (select p.price from public.price_points p where p.stock_id = m.id order by p.at, p.id limit 1)
  )
$$;

-- Same as before, but only this season.
create or replace function private.chart_points(p_stock uuid, p_now timestamptz) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_array(private.minutes_ago(at, p_now), round(price::numeric, 4)) order by at, id), '[]'::jsonb)
  from (
    select distinct on (step) id, at, price from (
      select id, at, price, case
        when at > p_now - interval '1 day' or reason in ('listed', 'season') then id
        when at > p_now - interval '7 days' then -1 - floor(extract(epoch from p_now - interval '1 day' - at) / 10800)
        else -1000 - floor(extract(epoch from p_now - interval '7 days' - at) / 86400)
      end as step
      from public.price_points where stock_id = p_stock and at < p_now and at >= private.chart_start(p_stock)
    ) p order by step, at desc, id desc
  ) kept
$$;

-- Same as before, but only this season.
create or replace function public.exchange_teaser(p_code text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'name', e.name,
    'full', (select count(*) from public.members m where m.exchange_id = e.id) >= private.rule('maxMembers'),
    'joined', exists (select 1 from public.members m where m.exchange_id = e.id and m.account_id = auth.uid()),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('ticker', s.ticker, 'avatar', s.avatar, 'price', s.price, 'change', coalesce(s.price / s.day_open - 1, 0)) order by s.joined_at)
      from (
        select a.ticker, a.avatar, m.joined_at, private.current_price(m, now()) as price, coalesce(
          (select p.price from public.price_points p where p.stock_id = m.id and p.at <= now() - interval '1 day' and p.at >= private.chart_start(m.id) order by p.at desc, p.id desc limit 1),
          (select p.price from public.price_points p where p.stock_id = m.id and p.at >= private.chart_start(m.id) order by p.at, p.id limit 1)
        ) as day_open
        from public.members m join public.accounts a on a.id = m.account_id
        where m.exchange_id = e.id and m.listed
      ) s
    ), '[]'::jsonb)
  )
  from public.exchanges e where e.code = p_code
$$;

-- What people see ---------------------------------------------------------------

-- Same as before, plus props, pick records, seasons, trading hours, how many shares are taken, and whether a poster had shares.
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
          'shares', t.shares, 'price', t.chips / t.shares, 'held', t.held,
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
      'kind', 'chatter', 'key', 'chatter-' || c.id, 'about', s.account_id, 'text', c.text, 'move', c.move)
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
    'chips', mine.chips,
    'feed_seen', extract(epoch from now() - mine.feed_seen_at) / 60,
    'opens_in', private.opens_in(e.id, now()),
    'open_hour', e.open_hour,
    'close_hour', e.close_hour,
    'riding', private.riding(mine.id),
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

-- Same as before, plus props, seasons, and trading opening or closing.
create or replace function private.market_version(p_account uuid, p_at timestamptz) returns text
language sql stable set search_path = ''
as $$
  with mine as (select id, exchange_id from public.members where account_id = p_account),
  recent as (select n.* , n.xmin as changed from public.news n where n.exchange_id in (select exchange_id from mine) and n.created_at > now() - interval '2 days')
  select md5(concat_ws('|',
    floor(extract(epoch from p_at) / 300),
    -- Trades, ticks, Street chatter, pauses, and settings all change a member. Reading the feed does too, but that's nothing new to show.
    (select string_agg((to_jsonb(m) - 'feed_seen_at')::text || coalesce(m.halted_until > p_at, false) || a.xmin, ',' order by m.id)
      from public.members m join public.accounts a on a.id = m.account_id where m.exchange_id in (select exchange_id from mine)),
    (select string_agg(changed::text, ',' order by id) from recent),
    (select string_agg(v.xmin::text, ',' order by v.news_id, v.member_id) from public.votes v where v.news_id in (select id from recent)),
    (select string_agg(b.xmin::text, ',' order by b.stock_id, b.blocked_id) from public.blocks b
      join public.members s on s.id = b.stock_id where s.exchange_id in (select exchange_id from mine)),
    (select max(id) from public.notifications where account_id = p_account),
    -- New questions, results, picks locking, seasons, and trading opening or closing.
    (select string_agg(q.id || coalesce(q.result, '') || (d.locks_at <= p_at), ',' order by q.id)
      from public.props q join public.prop_days d using (day) where d.opens_at <= p_at and d.opens_at > p_at - interval '7 days'),
    (select string_agg(e.season || coalesce(private.opens_in(e.id, p_at) > 0, false)::text, ',' order by e.id) from public.exchanges e where e.id in (select exchange_id from mine)),
    (select string_agg(t.id || t.caption_state, ',' order by t.id) from public.trades t
      where t.exchange_id in (select exchange_id from mine) and t.created_at > now() - interval '1 hour' and t.caption_state is not null)
  ))
$$;

-- Who can call what -----------------------------------------------------------

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

select cron.schedule('seasons', '* * * * *', 'select private.end_seasons()');
