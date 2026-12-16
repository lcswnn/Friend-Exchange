-- Exchanges, who's in them, and trading.
-- Nobody can read or write these tables directly. Every look and every trade goes through a function below.

-- Same rules as before, with a smaller step per share and the numbers trading needs.
-- Keep in step with src/lib/price-rules.ts. A test compares them.
create or replace function private.price_rules() returns jsonb
language sql immutable set search_path = ''
as $$
  select '{
    "startChips": 1000,
    "maxMembers": 20,
    "ipoPrice": 10,
    "fundamentalsFloor": 1,
    "hypeStep": 0.01,
    "hypeHalfLifeDays": 3,
    "haltSwing": 0.4,
    "haltHours": 1,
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

-- Tables --------------------------------------------------------------------

create table public.exchanges (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  -- The secret part of the invite link.
  code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  time_zone text not null,
  created_by uuid references public.accounts (id) on delete set null,
  created_at timestamptz not null default now()
);

-- One person in one exchange: both the trader (chips) and the stock (the rest).
create table public.members (
  id uuid primary key default gen_random_uuid(),
  exchange_id uuid not null references public.exchanges (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  joined_at timestamptz not null default now(),
  chips numeric(14, 2) not null check (chips >= 0),
  feed_seen_at timestamptz not null default now(),
  listed boolean not null default true,
  -- When they were last put on, or taken off, the exchange.
  listed_at timestamptz not null default now(),
  delisted_at timestamptz,
  fundamentals float8 not null default (private.rule('ipoPrice')),
  hype float8 not null default 1 check (hype >= 1),
  hype_updated_at timestamptz not null default now(),
  market float8 not null default 1,
  halted_until timestamptz,
  unique (exchange_id, account_id)
);
create index on public.members (account_id);

create table public.holdings (
  member_id uuid not null references public.members (id) on delete cascade,
  stock_id uuid not null references public.members (id) on delete cascade,
  shares int not null check (shares > 0),
  -- Chips spent on the shares still held.
  paid numeric(14, 2) not null,
  primary key (member_id, stock_id)
);
create index on public.holdings (stock_id);

create table public.trades (
  id bigint generated always as identity primary key,
  exchange_id uuid not null references public.exchanges (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  stock_id uuid not null references public.members (id) on delete cascade,
  side text not null check (side in ('back', 'out')),
  shares int not null check (shares > 0),
  chips numeric(14, 2) not null,
  caption text check (char_length(caption) between 1 and 100),
  created_at timestamptz not null default now()
);
create index on public.trades (exchange_id, created_at desc);

create table public.price_points (
  id bigint generated always as identity primary key,
  stock_id uuid not null references public.members (id) on delete cascade,
  at timestamptz not null,
  price float8 not null,
  fundamentals float8 not null,
  hype float8 not null,
  market float8 not null,
  -- 'tick' is the price on its own, with nothing happening.
  reason text not null check (reason in ('listed', 'trade', 'news', 'reversal', 'fine', 'tick', 'chatter'))
);
create index on public.price_points (stock_id, at);

alter table public.exchanges enable row level security;
alter table public.members enable row level security;
alter table public.holdings enable row level security;
alter table public.trades enable row level security;
alter table public.price_points enable row level security;
revoke all on public.exchanges, public.members, public.holdings, public.trades, public.price_points from anon, authenticated;

-- Helpers -------------------------------------------------------------------

-- The signed-in person, if they've finished their account and aren't banned.
create function private.current_account() returns uuid
language sql stable set search_path = ''
as $$ select id from public.accounts where id = auth.uid() and not banned $$;

-- Typed text as one tidy line, without characters that can't be seen.
create function private.one_line(p_text text) returns text
language sql immutable set search_path = ''
as $$
  select btrim(regexp_replace(
    regexp_replace(regexp_replace(normalize(coalesce(p_text, ''), NFC), '\s+', ' ', 'g'),
      '[\u0001-\u001f\u007f-\u009f­​‌‎‏‪-‮⁠-⁩﻿]', '', 'g'),
    ' +', ' ', 'g'))
$$;

-- The blocklist check for sentences. It looks inside each word, so two harmless words side by side can't match together.
-- Letters s p a c e d out are joined up first.
create function private.text_blocked(p_text text) returns boolean
language sql stable set search_path = ''
as $$
  with words as (
    select regexp_split_to_table(
      regexp_replace(private.plain_letters(p_text), '\m([a-z])[^a-z]+(?=[a-z]\M)', '\1', 'g'), '[^a-z]+') as word
  )
  select exists (
    select 1 from words w join private.blocked_words b
      on (b.mode = 'anywhere' and strpos(w.word, b.word) > 0) or (b.mode = 'word' and w.word = b.word)
  );
$$;

create function private.current_price(m public.members, p_at timestamptz) returns float8
language sql immutable set search_path = ''
as $$ select private.price(m.fundamentals, private.hype_now(m.hype, m.hype_updated_at, p_at), m.market) $$;

-- Chips are kept to the hundredth. Rounding always goes against the trader, so tiny trades can't add up to free chips.
create function private.cost_chips(p_chips float8) returns numeric
language sql immutable set search_path = ''
as $$ select ceil(round(p_chips::numeric, 6) * 100) / 100 $$;

create function private.payout_chips(p_chips float8) returns numeric
language sql immutable set search_path = ''
as $$ select floor(round(p_chips::numeric, 6) * 100) / 100 $$;

-- What some shares would pay if they were sold now.
create function private.sale_value(m public.members, p_shares int, p_at timestamptz) returns numeric
language sql immutable set search_path = ''
as $$
  select private.payout_chips(q.chips)
  from private.sell_quote(m.fundamentals, private.hype_now(m.hype, m.hype_updated_at, p_at), m.market, p_shares) q
$$;

-- The most shares some chips can pay for. Solves the buying curve, then steps back if rounding tipped it over.
create function private.max_shares(m public.members, p_chips numeric, p_at timestamptz) returns int
language plpgsql immutable set search_path = ''
as $$
declare
  v_hype float8 := private.hype_now(m.hype, m.hype_updated_at, p_at);
  v_step float8 := private.rule('hypeStep');
  v_max int;
begin
  v_max := floor((sqrt(v_hype ^ 2 + 2 * v_step * p_chips::float8 / private.price(m.fundamentals, 1, m.market)) - v_hype) / v_step + 0.000001);
  if v_max > 0 and private.cost_chips((private.buy_quote(m.fundamentals, v_hype, m.market, v_max)).chips) > p_chips then
    v_max := v_max - 1;
  end if;
  return v_max;
end;
$$;

create function private.save_price(m public.members, p_at timestamptz, p_reason text) returns void
language sql volatile set search_path = ''
as $$
  insert into public.price_points (stock_id, at, price, fundamentals, hype, market, reason)
  values (m.id, p_at, private.current_price(m, p_at), m.fundamentals, private.hype_now(m.hype, m.hype_updated_at, p_at), m.market, p_reason)
$$;

-- Every new member starts with a price on their chart.
create function private.on_member_added() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.save_price(new, new.listed_at, 'listed');
  return null;
end;
$$;
create trigger members_added after insert on public.members
  for each row execute function private.on_member_added();

-- The price today's swing is measured from: the day's open, or where trading last paused, or the first price.
create function private.swing_start(m public.members, p_at timestamptz) returns float8
language sql stable set search_path = ''
as $$
  with since as (
    select greatest(
      date_trunc('day', p_at at time zone e.time_zone) at time zone e.time_zone,
      m.listed_at,
      m.halted_until - make_interval(hours => private.rule('haltHours')::int)
    ) as t
    from public.exchanges e where e.id = m.exchange_id
  )
  select coalesce(
    (select p.price from public.price_points p, since where p.stock_id = m.id and p.at <= since.t order by p.at desc, p.id desc limit 1),
    (select p.price from public.price_points p where p.stock_id = m.id order by p.at, p.id limit 1)
  )
$$;

-- Creating and joining --------------------------------------------------------

create function private.add_member(p_exchange uuid, p_account uuid) returns void
language sql volatile set search_path = ''
as $$
  insert into public.members (exchange_id, account_id, chips)
  values (p_exchange, p_account, private.rule('startChips')::numeric)
$$;

create function public.create_exchange(p_name text, p_time_zone text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := private.current_account();
  v_name text := private.one_line(p_name);
  v_exchange public.exchanges;
begin
  if v_account is null then return jsonb_build_object('status', 'no_account'); end if;
  if char_length(v_name) not between 1 and 40 or regexp_replace(v_name, '[‍️\s]', '', 'g') = '' then
    return jsonb_build_object('status', 'invalid_name');
  end if;
  if private.text_blocked(v_name) then return jsonb_build_object('status', 'blocked_name'); end if;
  if (select count(*) from public.members where account_id = v_account) >= 20 then
    return jsonb_build_object('status', 'too_many');
  end if;

  insert into public.exchanges (name, time_zone, created_by)
  values (v_name, coalesce((select name from pg_catalog.pg_timezone_names where name = p_time_zone), 'UTC'), v_account)
  returning * into v_exchange;
  perform private.add_member(v_exchange.id, v_account);
  return jsonb_build_object('status', 'ok', 'id', v_exchange.id, 'code', v_exchange.code);
end;
$$;

create function public.join_exchange(p_code text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := private.current_account();
  v_exchange uuid;
begin
  if v_account is null then return jsonb_build_object('status', 'no_account'); end if;
  -- The lock makes people joining at once line up, so the member cap holds.
  select id into v_exchange from public.exchanges where code = p_code for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if not exists (select 1 from public.members where exchange_id = v_exchange and account_id = v_account) then
    if (select count(*) from public.members where exchange_id = v_exchange) >= private.rule('maxMembers') then
      return jsonb_build_object('status', 'full');
    end if;
    if (select count(*) from public.members where account_id = v_account) >= 20 then
      return jsonb_build_object('status', 'too_many');
    end if;
    perform private.add_member(v_exchange, v_account);
  end if;
  return jsonb_build_object('status', 'ok', 'id', v_exchange);
end;
$$;

-- What anyone with the link can see before joining. Never names, trades, or reasons.
create function public.exchange_teaser(p_code text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'name', e.name,
    'full', (select count(*) from public.members m where m.exchange_id = e.id) >= private.rule('maxMembers'),
    'joined', exists (select 1 from public.members m where m.exchange_id = e.id and m.account_id = auth.uid()),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('ticker', a.ticker, 'avatar', a.avatar, 'price', private.current_price(m, now())) order by m.joined_at)
      from public.members m join public.accounts a on a.id = m.account_id
      where m.exchange_id = e.id and m.listed
    ), '[]'::jsonb)
  )
  from public.exchanges e where e.code = p_code
$$;

-- Trading -------------------------------------------------------------------

-- What an order would cost or pay right now. max is the biggest order this person could make.
create function public.trade_quote(p_exchange uuid, p_person uuid, p_side text, p_shares int) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me public.members;
  v_stock public.members;
  v_hype float8;
  v_max int;
  v_after float8;
  v_chips numeric;
begin
  select * into v_me from public.members where exchange_id = p_exchange and account_id = private.current_account();
  if not found then return jsonb_build_object('status', 'not_member'); end if;
  select * into v_stock from public.members where exchange_id = p_exchange and account_id = p_person;
  if not found or not v_stock.listed then return jsonb_build_object('status', 'not_listed'); end if;
  if p_side is null or p_side not in ('back', 'out') or p_shares is null or p_shares not between 1 and 100000 then
    return jsonb_build_object('status', 'invalid');
  end if;

  v_hype := private.hype_now(v_stock.hype, v_stock.hype_updated_at, now());
  if p_side = 'back' then
    v_max := private.max_shares(v_stock, v_me.chips, now());
    select private.cost_chips(q.chips), q.hype_after into v_chips, v_after
    from private.buy_quote(v_stock.fundamentals, v_hype, v_stock.market, p_shares) q;
  else
    v_max := coalesce((select shares from public.holdings where member_id = v_me.id and stock_id = v_stock.id), 0);
    select private.payout_chips(q.chips), q.hype_after into v_chips, v_after
    from private.sell_quote(v_stock.fundamentals, v_hype, v_stock.market, p_shares) q;
  end if;
  return jsonb_build_object(
    'status', case when v_stock.halted_until > now() then 'halted' else 'ok' end,
    'chips', v_chips,
    'price_after', private.price(v_stock.fundamentals, v_after, v_stock.market),
    'max', v_max
  );
end;
$$;

-- Backs someone ('back') or backs out ('out'). Everything happens together or not at all.
-- p_shown is the quoted amount the person agreed to. A much worse price is refused instead of surprising them.
create function public.trade(p_exchange uuid, p_person uuid, p_side text, p_shares int, p_caption text, p_shown numeric) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_me public.members;
  v_stock public.members;
  v_held public.holdings;
  v_caption text := nullif(private.one_line(p_caption), '');
  v_now timestamptz;
  v_hype float8;
  v_after float8;
  v_chips numeric;
begin
  select * into v_me from public.members where exchange_id = p_exchange and account_id = private.current_account();
  if not found then return jsonb_build_object('status', 'not_member'); end if;
  select * into v_stock from public.members where exchange_id = p_exchange and account_id = p_person;
  if not found then return jsonb_build_object('status', 'not_listed'); end if;
  if p_side is null or p_side not in ('back', 'out') or p_shares is null or p_shares not between 1 and 100000 then
    return jsonb_build_object('status', 'invalid');
  end if;
  if char_length(v_caption) > 100 then return jsonb_build_object('status', 'invalid_caption'); end if;
  if private.text_blocked(v_caption) then return jsonb_build_object('status', 'blocked_caption'); end if;

  -- Lock the trader and the stock, always in the same order, so trades at the same moment line up instead of clashing.
  perform 1 from public.members where id in (v_me.id, v_stock.id) order by id for update;
  select * into v_me from public.members where id = v_me.id;
  select * into v_stock from public.members where id = v_stock.id;
  -- The clock after any wait for the lock.
  v_now := clock_timestamp();

  if not v_stock.listed then return jsonb_build_object('status', 'not_listed'); end if;
  if v_stock.halted_until > v_now then return jsonb_build_object('status', 'halted'); end if;
  v_hype := private.hype_now(v_stock.hype, v_stock.hype_updated_at, v_now);
  select * into v_held from public.holdings where member_id = v_me.id and stock_id = v_stock.id;

  if p_side = 'back' then
    select private.cost_chips(q.chips), q.hype_after into v_chips, v_after
    from private.buy_quote(v_stock.fundamentals, v_hype, v_stock.market, p_shares) q;
    if v_chips > v_me.chips then return jsonb_build_object('status', 'no_chips'); end if;
    if v_chips > p_shown * 1.02 then return jsonb_build_object('status', 'price_moved'); end if;
    insert into public.holdings as h (member_id, stock_id, shares, paid) values (v_me.id, v_stock.id, p_shares, v_chips)
    on conflict (member_id, stock_id) do update set shares = h.shares + excluded.shares, paid = h.paid + excluded.paid;
    update public.members set chips = chips - v_chips where id = v_me.id;
  else
    if coalesce(v_held.shares, 0) < p_shares then return jsonb_build_object('status', 'no_shares'); end if;
    select private.payout_chips(q.chips), q.hype_after into v_chips, v_after
    from private.sell_quote(v_stock.fundamentals, v_hype, v_stock.market, p_shares) q;
    if v_chips < p_shown * 0.98 then return jsonb_build_object('status', 'price_moved'); end if;
    if v_held.shares = p_shares then
      delete from public.holdings where member_id = v_me.id and stock_id = v_stock.id;
    else
      update public.holdings set shares = shares - p_shares, paid = round(paid * (shares - p_shares) / shares, 2)
      where member_id = v_me.id and stock_id = v_stock.id;
    end if;
    update public.members set chips = chips + v_chips where id = v_me.id;
  end if;

  -- After a quiet spell, mark the price just before this trade, so the chart steps instead of sloping across the gap.
  if not exists (select 1 from public.price_points where stock_id = v_stock.id and at > v_now - interval '1 minute') then
    perform private.save_price(v_stock, v_now - interval '1 second', 'tick');
  end if;
  update public.members set hype = v_after, hype_updated_at = v_now where id = v_stock.id returning * into v_stock;
  perform private.save_price(v_stock, v_now, 'trade');
  insert into public.trades (exchange_id, member_id, stock_id, side, shares, chips, caption, created_at)
  values (p_exchange, v_me.id, v_stock.id, p_side, p_shares, v_chips, v_caption, v_now);

  if abs(round((private.current_price(v_stock, v_now) / private.swing_start(v_stock, v_now))::numeric, 6) - 1) > private.rule('haltSwing')::numeric then
    update public.members set halted_until = v_now + make_interval(hours => private.rule('haltHours')::int) where id = v_stock.id;
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'chips', v_chips,
    'shares', coalesce((select shares from public.holdings where member_id = v_me.id and stock_id = v_stock.id), 0)
  );
end;
$$;

-- Takes your own stock off the exchange, or puts it back.
-- Going off cashes everyone out at what all the shares would sell for together, split by how many each person has.
-- Paying the current price for every share would hand out more chips than were ever spent on them.
create function public.set_listed(p_exchange uuid, p_listed boolean) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_stock public.members;
  v_now timestamptz;
  v_shares bigint;
  v_total float8;
begin
  -- Everyone in the exchange is locked, in the same order trades use, because any of them could be paid.
  perform 1 from public.members where exchange_id = p_exchange order by id for update;
  v_now := clock_timestamp();
  select * into v_stock from public.members where exchange_id = p_exchange and account_id = private.current_account();
  if not found then return 'not_member'; end if;
  if v_stock.listed = p_listed then return 'ok'; end if;

  if p_listed then
    update public.members set listed = true, listed_at = v_now, hype = 1, hype_updated_at = v_now, halted_until = null
    where id = v_stock.id returning * into v_stock;
    perform private.save_price(v_stock, v_now, 'listed');
    return 'ok';
  end if;

  select sum(shares) into v_shares from public.holdings where stock_id = v_stock.id;
  if v_shares > 0 then
    select q.chips into v_total
    from private.sell_quote(v_stock.fundamentals, private.hype_now(v_stock.hype, v_stock.hype_updated_at, v_now), v_stock.market, v_shares::int) q;
    update public.members m set chips = m.chips + private.payout_chips(v_total * h.shares / v_shares)
    from public.holdings h where h.stock_id = v_stock.id and h.member_id = m.id;
    delete from public.holdings where stock_id = v_stock.id;
  end if;
  update public.members set listed = false, delisted_at = v_now, hype = 1, hype_updated_at = v_now where id = v_stock.id;
  return 'ok';
end;
$$;

create function public.mark_feed_read(p_exchange uuid) returns void
language sql volatile security definer set search_path = ''
as $$
  update public.members set feed_seen_at = now() where exchange_id = p_exchange and account_id = private.current_account()
$$;

-- Everything the signed-in person can see: each exchange they're in, newest first. Ages are in minutes.
create function public.my_market() returns jsonb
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
        'history', (
          select coalesce(jsonb_agg(jsonb_build_array(extract(epoch from now() - p.at) / 60, p.price) order by p.at, p.id), '[]'::jsonb)
          from public.price_points p where p.stock_id = s.id and s.listed and p.at < now()
        ) || jsonb_build_array(jsonb_build_array(0, s.price))
      ) order by s.joined_at)
      from stocks s where s.exchange_id = e.id
    ),
    'holdings', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.account_id, 'shares', h.shares, 'paid', h.paid, 'value', private.sale_value(m, h.shares, now())) order by h.paid desc), '[]'::jsonb)
      from public.holdings h join stocks s on s.id = h.stock_id join public.members m on m.id = s.id where h.member_id = mine.id
    ),
    'feed', (
      select coalesce(jsonb_agg(f.item || jsonb_build_object('minutes_ago', extract(epoch from now() - f.at) / 60) order by f.at desc), '[]'::jsonb)
      from feed f where f.exchange_id = e.id
    )
  ) order by mine.joined_at desc), '[]'::jsonb))
  from mine join public.exchanges e on e.id = mine.exchange_id
$$;

-- Who can call what -----------------------------------------------------------

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function
  public.create_exchange(text, text), public.join_exchange(text), public.exchange_teaser(text),
  public.trade_quote(uuid, uuid, text, int), public.trade(uuid, uuid, text, int, text, numeric),
  public.set_listed(uuid, boolean), public.mark_feed_read(uuid), public.my_market()
  from public, anon, authenticated;
grant execute on function
  public.create_exchange(text, text), public.join_exchange(text),
  public.trade_quote(uuid, uuid, text, int), public.trade(uuid, uuid, text, int, text, numeric),
  public.set_listed(uuid, boolean), public.mark_feed_read(uuid), public.my_market()
  to authenticated;
grant execute on function public.exchange_teaser(text) to anon, authenticated;
