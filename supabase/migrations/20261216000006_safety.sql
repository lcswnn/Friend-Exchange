-- Safety: freezing your own stock, blocking people from it, hiding the reasons they write, pausing pile-ons, and reports.
-- Some functions from earlier files are repeated here in full because they gained a line or two. Each says what changed.

-- Tables --------------------------------------------------------------------

alter table public.members
  add column frozen boolean not null default false,
  add column captions_hidden boolean not null default false,
  -- Matches halted_until when the pause came from a pile-on instead of a price swing.
  add column pile_on_until timestamptz;

-- Who can't trade whose stock.
create table public.blocks (
  stock_id uuid not null references public.members (id) on delete cascade,
  blocked_id uuid not null references public.members (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (stock_id, blocked_id),
  check (stock_id <> blocked_id)
);
create index on public.blocks (blocked_id);

create table public.reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  exchange_id uuid references public.exchanges (id) on delete set null,
  reporter_id uuid references public.accounts (id) on delete set null,
  about_id uuid not null references public.accounts (id) on delete cascade,
  -- Set when it's about a reason they wrote. Otherwise it's about the person: their name, ticker, or how they're playing.
  trade_id bigint references public.trades (id) on delete set null,
  -- What it said at the time, in case it changes.
  what text not null,
  reason text not null check (reason in ('hateful', 'bullying', 'private', 'other')),
  done boolean not null default false
);
-- Reporting the same thing again doesn't add another.
create unique index on public.reports (reporter_id, about_id, coalesce(trade_id, 0)) where not done;
create index on public.reports (about_id);
create index on public.reports (exchange_id);
create index on public.reports (trade_id);
create index on public.trades (stock_id, created_at desc);

alter table public.blocks enable row level security;
alter table public.reports enable row level security;
revoke all on public.blocks, public.reports from anon, authenticated;

-- Same rules as before, plus what counts as a pile-on. Keep in step with src/lib/price-rules.ts.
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
    "pileOnPeople": 3,
    "pileOnShare": 0.25,
    "pileOnMinutes": 30,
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

-- Helpers -------------------------------------------------------------------
-- Both expect the people involved to be locked already.

-- Sells everything one person holds in a stock, at the normal price, without a feed post.
create function private.cash_out(p_holder uuid, p_stock uuid, p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_stock public.members;
  v_shares int;
  v_sale record;
begin
  delete from public.holdings where member_id = p_holder and stock_id = p_stock returning shares into v_shares;
  if v_shares is null then return; end if;
  select * into v_stock from public.members where id = p_stock;
  select q.chips, q.hype_after into v_sale
  from private.sell_quote(v_stock.fundamentals, private.hype_now(v_stock.hype, v_stock.hype_updated_at, p_at), v_stock.market, v_shares) q;
  update public.members set chips = chips + private.payout_chips(v_sale.chips) where id = p_holder;
  update public.members set hype = v_sale.hype_after, hype_updated_at = p_at where id = p_stock returning * into v_stock;
  perform private.save_price(v_stock, p_at, 'trade');
end;
$$;

-- Takes a stock off its exchange. Everyone is cashed out at what all the shares would sell for together, split by how many
-- each person has. Paying the current price for every share would hand out more chips than were ever spent on them.
create function private.take_off(p_stock uuid, p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_stock public.members;
  v_shares bigint;
  v_total float8;
begin
  select * into v_stock from public.members where id = p_stock;
  if not v_stock.listed then return; end if;
  select sum(shares) into v_shares from public.holdings where stock_id = v_stock.id;
  if v_shares > 0 then
    select q.chips into v_total
    from private.sell_quote(v_stock.fundamentals, private.hype_now(v_stock.hype, v_stock.hype_updated_at, p_at), v_stock.market, v_shares::int) q;
    update public.members m set chips = m.chips + private.payout_chips(v_total * h.shares / v_shares)
    from public.holdings h where h.stock_id = v_stock.id and h.member_id = m.id;
    delete from public.holdings where stock_id = v_stock.id;
  end if;
  update public.members set listed = false, delisted_at = p_at, hype = 1, hype_updated_at = p_at where id = v_stock.id;
end;
$$;

-- When enough different people back out of someone in a short time, trading pauses and only that person is told why.
-- Once there's news, confirmed bad news will be a reason not to pause.
create function private.check_pile_on(m public.members, p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_until timestamptz := p_at + make_interval(hours => private.rule('haltHours')::int);
  v_people int;
  v_others int;
begin
  select count(distinct member_id) into v_people from public.trades
  where stock_id = m.id and side = 'out' and member_id <> m.id and created_at > p_at - make_interval(mins => private.rule('pileOnMinutes')::int);
  select count(*) - 1 into v_others from public.members where exchange_id = m.exchange_id;
  if v_people < greatest(private.rule('pileOnPeople'), private.rule('pileOnShare') * v_others) then return; end if;

  update public.members set halted_until = v_until, pile_on_until = v_until where id = m.id;
  insert into public.notifications (exchange_id, account_id, payload, created_at)
  values (m.exchange_id, m.account_id, jsonb_build_object('kind', 'pile_on'), p_at);
end;
$$;

-- Controls for your own stock -----------------------------------------------------

create function public.set_frozen(p_exchange uuid, p_frozen boolean) returns text
language plpgsql security definer set search_path = ''
as $$
begin
  update public.members set frozen = p_frozen where exchange_id = p_exchange and account_id = private.current_account();
  return case when found then 'ok' else 'not_member' end;
end;
$$;

create function public.set_captions_hidden(p_exchange uuid, p_hidden boolean) returns text
language plpgsql security definer set search_path = ''
as $$
begin
  update public.members set captions_hidden = p_hidden where exchange_id = p_exchange and account_id = private.current_account();
  return case when found then 'ok' else 'not_member' end;
end;
$$;

-- Keeps someone from trading your stock. Shares they already have are sold, so their chips aren't stuck. They aren't told.
create function public.set_blocked(p_exchange uuid, p_person uuid, p_blocked boolean) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select id from public.members where exchange_id = p_exchange and account_id = private.current_account());
  v_them uuid := (select id from public.members where exchange_id = p_exchange and account_id = p_person);
begin
  if v_me is null or v_them is null or v_me = v_them then return 'not_member'; end if;
  -- The same lock a trade takes, so a trade can't slip in between the block and the sale.
  perform 1 from public.members where id in (v_me, v_them) order by id for update;
  if p_blocked then
    insert into public.blocks (stock_id, blocked_id) values (v_me, v_them) on conflict do nothing;
    perform private.cash_out(v_them, v_me, clock_timestamp());
  else
    delete from public.blocks where stock_id = v_me and blocked_id = v_them;
  end if;
  return 'ok';
end;
$$;

-- Same as before, with the cashing out moved to private.take_off. Listing again also unfreezes.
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
    update public.members set listed = true, listed_at = v_now, hype = 1, hype_updated_at = v_now, halted_until = null, frozen = false
    where id = v_stock.id returning * into v_stock;
    perform private.save_price(v_stock, v_now, 'listed');
  else
    perform private.take_off(v_stock.id, v_now);
  end if;
  return 'ok';
end;
$$;

-- Reports ---------------------------------------------------------------------

-- p_trade is the trade whose reason is being reported, or null to report the person.
create function public.report(p_exchange uuid, p_person uuid, p_trade bigint, p_reason text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_account();
  v_what text;
begin
  if p_person = v_me or p_reason is null or p_reason not in ('hateful', 'bullying', 'private', 'other')
    or not exists (select 1 from public.members where exchange_id = p_exchange and account_id = v_me) then return 'not_found'; end if;
  if p_trade is null then
    select a.display_name || ' ($' || a.ticker || ')' into v_what
    from public.members m join public.accounts a on a.id = m.account_id where m.exchange_id = p_exchange and m.account_id = p_person;
  else
    select t.caption into v_what
    from public.trades t join public.members m on m.id = t.member_id
    where t.id = p_trade and t.exchange_id = p_exchange and m.account_id = p_person;
  end if;
  if v_what is null then return 'not_found'; end if;
  insert into public.reports (exchange_id, reporter_id, about_id, trade_id, what, reason)
  values (p_exchange, v_me, p_person, p_trade, v_what, p_reason) on conflict do nothing;
  return 'ok';
end;
$$;

-- For the app's owner, in the SQL Editor. How to use them is in docs/safety.md.

create view private.open_reports as
  select r.id, r.created_at, '$' || a.ticker as about, r.what, r.reason, '$' || w.ticker as reporter, e.name as exchange, r.trade_id,
    count(*) over (partition by r.about_id)::int as open_about_them
  from public.reports r
  join public.accounts a on a.id = r.about_id
  left join public.accounts w on w.id = r.reporter_id
  left join public.exchanges e on e.id = r.exchange_id
  where not r.done order by r.created_at;

-- Closes a report without doing anything about it.
create function private.dismiss_report(p_report bigint) returns void
language sql volatile set search_path = ''
as $$ update public.reports set done = true where id = p_report $$;

-- Deletes the reason on a trade, and closes the reports about it. The trade itself stays.
create function private.remove_caption(p_trade bigint) returns void
language sql volatile set search_path = ''
as $$
  update public.trades set caption = null where id = p_trade;
  update public.reports set done = true where trade_id = p_trade;
$$;

-- Removes someone from every exchange for good. Everyone gets their chips back, and nobody sees them any more.
create function private.ban(p_ticker text) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_account uuid;
  v_member uuid;
  v_stock uuid;
begin
  update public.accounts set banned = true where ticker = upper(ltrim(btrim(p_ticker), '$')) returning id into v_account;
  if v_account is null then raise exception 'Nobody has the ticker %', p_ticker; end if;
  perform 1 from public.members where exchange_id in (select exchange_id from public.members where account_id = v_account) order by id for update;
  for v_member in select id from public.members where account_id = v_account loop
    perform private.take_off(v_member, clock_timestamp());
    for v_stock in select stock_id from public.holdings where member_id = v_member loop
      perform private.cash_out(v_member, v_stock, clock_timestamp());
    end loop;
  end loop;
  update public.reports set done = true where about_id = v_account;
end;
$$;

-- Functions that gained something ---------------------------------------------------

-- Same as before, plus blocked and frozen stocks, and the pile-on check after someone backs out.
create or replace function public.trade(p_exchange uuid, p_person uuid, p_side text, p_shares int, p_caption text, p_shown numeric) returns jsonb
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
  if p_side = 'back' and v_stock.id = v_me.id then return jsonb_build_object('status', 'own_stock'); end if;
  if char_length(v_caption) > 100 then return jsonb_build_object('status', 'invalid_caption'); end if;
  if private.text_blocked(v_caption) then return jsonb_build_object('status', 'blocked_caption'); end if;

  -- Lock the trader and the stock, always in the same order, so trades at the same moment line up instead of clashing.
  perform 1 from public.members where id in (v_me.id, v_stock.id) order by id for update;
  select * into v_me from public.members where id = v_me.id;
  select * into v_stock from public.members where id = v_stock.id;
  -- The clock after any wait for the lock.
  v_now := clock_timestamp();

  if not v_stock.listed then return jsonb_build_object('status', 'not_listed'); end if;
  if exists (select 1 from public.blocks where stock_id = v_stock.id and blocked_id = v_me.id) then return jsonb_build_object('status', 'blocked'); end if;
  if v_stock.frozen then return jsonb_build_object('status', 'frozen'); end if;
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

  if p_side = 'out' and v_stock.id <> v_me.id then perform private.check_pile_on(v_stock, v_now); end if;

  return jsonb_build_object(
    'status', 'ok',
    'chips', v_chips,
    'shares', coalesce((select shares from public.holdings where member_id = v_me.id and stock_id = v_stock.id), 0)
  );
end;
$$;

-- Same as before, but a frozen stock stands still.
create or replace function private.run_market(p_at timestamptz default now(), p_exchange uuid default null) returns void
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
    where listed and not frozen and (halted_until is null or halted_until <= p_at) and (p_exchange is null or exchange_id = p_exchange)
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

-- Same as before, plus who's frozen or has blocked you, whose reasons are hidden, and without anyone who's banned.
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
    where m.exchange_id in (select exchange_id from mine) and not a.banned
  ),
  feed as (
    select t.exchange_id, t.at, t.item from (
      select t.exchange_id, t.created_at as at, jsonb_build_object(
          'kind', 'trade', 'key', 'trade-' || t.id, 'who', w.account_id, 'about', s.account_id, 'side', t.side,
          'shares', t.shares, 'price', t.chips / t.shares,
          'caption', case when not s.captions_hidden
            and not exists (select 1 from public.blocks b where b.stock_id = s.id and b.blocked_id = w.id) then t.caption end) as item,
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
        'pile_on', coalesce(s.halted_until = s.pile_on_until, false),
        'frozen', s.frozen,
        'captions_hidden', s.captions_hidden,
        'blocks_me', exists (select 1 from public.blocks b where b.stock_id = s.id and b.blocked_id = mine.id),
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

-- Who can call what -----------------------------------------------------------

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function
  public.set_frozen(uuid, boolean), public.set_captions_hidden(uuid, boolean), public.set_blocked(uuid, uuid, boolean),
  public.report(uuid, uuid, bigint, text)
  from public, anon;
grant execute on function
  public.set_frozen(uuid, boolean), public.set_captions_hidden(uuid, boolean), public.set_blocked(uuid, uuid, boolean),
  public.report(uuid, uuid, bigint, text)
  to authenticated;
