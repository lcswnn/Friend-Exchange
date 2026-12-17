-- Trading hours, a fixed number of shares in each person, and gossip: friends only, once a day, and smaller than props.
-- Some functions from earlier files are repeated here in full because they gained a line or two. Each says what changed.

-- Tables --------------------------------------------------------------------

alter table public.exchanges
  -- Trading hours, in the exchange's own time zone. It opens on the first hour and closes on the second.
  add column open_hour int not null default (private.rule('tradeFromHour'))::int check (open_hour between 0 and 23),
  add column close_hour int not null default (private.rule('tradeToHour'))::int check (close_hour between 1 and 24);

-- How many shares the person was left with. Empty on trades from before this.
alter table public.trades add column held int;
-- How many shares of the person the poster had when they posted. Empty on news from before this.
alter table public.news add column poster_shares int;

-- Helpers -------------------------------------------------------------------

-- Minutes until trading opens. Null while it's open.
create function private.opens_in(p_exchange uuid, p_at timestamptz) returns float8
language sql stable set search_path = ''
as $$
  select case when local >= date_trunc('day', local) + make_interval(hours => open_hour) and local < date_trunc('day', local) + make_interval(hours => close_hour) then null
    else extract(epoch from (date_trunc('day', local) + make_interval(hours => open_hour)
      + case when local >= date_trunc('day', local) + make_interval(hours => close_hour) then interval '1 day' else interval '0' end) at time zone time_zone - p_at) / 60 end
  from (select *, p_at at time zone time_zone as local from public.exchanges where id = p_exchange) e
$$;

-- How many more shares of someone a person could have. Each stock has a set number, and nobody can have more than about a third.
-- People who had more before this rule keep them, but can't add to them.
create function private.shares_open(p_stock uuid, p_member uuid) returns int
language sql stable set search_path = ''
as $$
  select greatest(0, least(
    private.rule('sharesPerStock') - coalesce(sum(shares), 0),
    private.rule('maxOwned') - coalesce(sum(shares) filter (where member_id = p_member), 0)))::int
  from public.holdings where stock_id = p_stock
$$;

-- Same as before, but one post can never move a price more than its own limit, however big the news.
create or replace function private.news_factor(p_tier text, p_direction text, p_from float8, p_to float8) returns float8
language sql immutable set search_path = ''
as $$
  select (1 + v.move * p_to) / (1 + v.move * p_from)
  from (select least(private.rule('newsPostMax'), private.rule('news', p_tier, p_direction)) * case p_direction when 'up' then 1 else -1 end as move) v
$$;

-- Trading -------------------------------------------------------------------

-- Same as before, plus trading hours and the share limits.
create or replace function public.trade_quote(p_exchange uuid, p_person uuid, p_side text, p_shares int) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me public.members;
  v_stock public.members;
  v_hype float8;
  v_max int;
  v_after float8;
  v_chips numeric;
  v_room int;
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
    v_room := private.shares_open(v_stock.id, v_me.id);
    v_max := least(v_room, private.max_shares(v_stock, v_me.chips, now()));
    select private.cost_chips(q.chips), q.hype_after into v_chips, v_after
    from private.buy_quote(v_stock.fundamentals, v_hype, v_stock.market, p_shares) q;
  else
    v_max := coalesce((select shares from public.holdings where member_id = v_me.id and stock_id = v_stock.id), 0);
    select private.payout_chips(q.chips), q.hype_after into v_chips, v_after
    from private.sell_quote(v_stock.fundamentals, v_hype, v_stock.market, p_shares) q;
  end if;
  return jsonb_build_object(
    'status', case when v_stock.halted_until > now() then 'halted' when private.opens_in(p_exchange, now()) is not null then 'closed' else 'ok' end,
    'chips', v_chips,
    'price_after', private.price(v_stock.fundamentals, v_after, v_stock.market),
    'max', v_max,
    -- True when it's the share limits, not chips, that stop a bigger order.
    'full', coalesce(v_max = v_room, false)
  );
end;
$$;

-- Same as before, plus trading hours, the share limits, and how many shares the person was left with.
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
  v_trade bigint;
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
  if private.opens_in(p_exchange, v_now) is not null then return jsonb_build_object('status', 'closed'); end if;
  v_hype := private.hype_now(v_stock.hype, v_stock.hype_updated_at, v_now);
  select * into v_held from public.holdings where member_id = v_me.id and stock_id = v_stock.id;

  if p_side = 'back' then
    if p_shares > private.shares_open(v_stock.id, v_me.id) then return jsonb_build_object('status', 'no_room'); end if;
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
  insert into public.trades (exchange_id, member_id, stock_id, side, shares, chips, caption, caption_state, created_at, held)
  values (p_exchange, v_me.id, v_stock.id, p_side, p_shares, v_chips, v_caption, case when v_caption is not null then 'waiting' end, v_now,
    coalesce((select shares from public.holdings where member_id = v_me.id and stock_id = v_stock.id), 0))
  returning id into v_trade;

  if abs(round((private.current_price(v_stock, v_now) / private.swing_start(v_stock, v_now))::numeric, 6) - 1) > private.rule('haltSwing')::numeric then
    update public.members set halted_until = v_now + make_interval(hours => private.rule('haltHours')::int) where id = v_stock.id;
  end if;

  if p_side = 'out' and v_stock.id <> v_me.id then perform private.check_pile_on(v_stock, v_now); end if;

  return jsonb_build_object(
    'status', 'ok',
    'chips', v_chips,
    'shares', coalesce((select shares from public.holdings where member_id = v_me.id and stock_id = v_stock.id), 0)
  ) || case when v_caption is null then '{}'::jsonb else jsonb_build_object('check', jsonb_build_object('trade', v_trade, 'caption', v_caption)) end;
end;
$$;

-- Gossip ----------------------------------------------------------------------

-- Same as before, but only about friends, with one limit a day.
create or replace function public.begin_news(p_exchange uuid, p_person uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_me public.members;
  v_stock public.members;
  v_subject public.accounts;
  v_body text := private.one_line(p_body);
  v_midnight timestamptz;
  v_id bigint;
  v_count record;
  v_budget text;
begin
  -- The lock makes someone's own posts line up, so the daily limits hold.
  select * into v_me from public.members where exchange_id = p_exchange and account_id = private.current_account() for update;
  if not found then return jsonb_build_object('status', 'not_member'); end if;
  select * into v_stock from public.members where exchange_id = p_exchange and account_id = p_person;
  select * into v_subject from public.accounts where id = v_stock.account_id and not banned;
  if v_stock.id = v_me.id then return jsonb_build_object('status', 'own_news'); end if;
  if v_subject.id is null or not v_stock.listed then return jsonb_build_object('status', 'not_listed'); end if;
  if exists (select 1 from public.blocks where stock_id = v_stock.id and blocked_id = v_me.id) then return jsonb_build_object('status', 'blocked'); end if;
  if v_stock.frozen then return jsonb_build_object('status', 'frozen'); end if;
  if char_length(v_body) not between 1 and 280 then return jsonb_build_object('status', 'invalid_body'); end if;
  if private.text_blocked(v_body) then return jsonb_build_object('status', 'blocked_body'); end if;

  select date_trunc('day', now() at time zone time_zone) at time zone time_zone into v_midnight from public.exchanges where id = p_exchange;
  -- One still being checked counts too, unless it's been stuck for a while.
  select count(*) as tries,
    count(*) filter (where counts) as posts
  into v_count
  from (
    select *, status <> 'rejected' and (status <> 'checking' or created_at > now() - interval '2 minutes') as counts
    from public.news where poster_id = v_me.id and created_at >= v_midnight
  ) today;
  if v_count.posts >= private.rule('gossipADay') then return jsonb_build_object('status', 'gossip_limit'); end if;
  if v_count.tries >= private.rule('newsTriesADay') then return jsonb_build_object('status', 'too_many_tries'); end if;

  -- Last, so only posts the AI will read are counted.
  v_budget := private.use_ai(v_me.account_id);
  if v_budget <> 'ok' then return jsonb_build_object('status', v_budget); end if;

  insert into public.news (exchange_id, poster_id, stock_id, body) values (p_exchange, v_me.id, v_stock.id, v_body) returning id into v_id;
  return jsonb_build_object('status', 'ok', 'id', v_id, 'body', v_body, 'name', v_subject.display_name, 'ticker', v_subject.ticker);
end;
$$;

-- Same as before, plus whether the poster had shares in the person at the time.
create or replace function public.finish_news(p_news bigint, p_verdict text, p_category text, p_tier text, p_direction text, p_headline text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  n public.news;
  v_now timestamptz;
  v_headline text := private.one_line(p_headline);
  v_effect float8 := 1;
  v_subject uuid;
begin
  select * into n from public.news where id = p_news and status = 'checking' for update;
  if not found then return 'not_found'; end if;
  if p_verdict = 'ok' and private.text_blocked(v_headline) then p_verdict := 'sensitive'; end if;
  if p_verdict <> 'ok' then
    update public.news set status = 'rejected', body = null where id = n.id;
    return p_verdict;
  end if;

  perform 1 from public.members where id = n.stock_id for update;
  v_now := clock_timestamp();
  if p_direction = 'up' then
    v_effect := private.news_move(n.stock_id, private.news_factor(p_tier, p_direction, 0, private.rule('rumor')), v_now, 'news');
  end if;
  update public.news set status = 'open', created_at = v_now, expires_at = v_now + make_interval(hours => private.rule('newsHours')::int),
    category = p_category, tier = p_tier, direction = p_direction, headline = v_headline, effect = v_effect,
    poster_shares = coalesce((select shares from public.holdings where member_id = n.poster_id and stock_id = n.stock_id), 0)
  where id = n.id;
  if n.stock_id <> n.poster_id then
    select account_id into v_subject from public.members where id = n.stock_id;
    insert into public.notifications (exchange_id, account_id, payload, created_at)
    values (n.exchange_id, v_subject, jsonb_build_object('kind', 'news', 'text', v_headline, 'news_id', n.id), v_now);
  end if;
  return 'ok';
end;
$$;

-- Same as before, except that the fine for gossip that's called cap has its own size.
create or replace function public.vote_news(p_news bigint, p_vote text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  n public.news;
  v_me public.members;
  v_now timestamptz;
  v_count record;
begin
  select * into n from public.news where id = p_news and status not in ('checking', 'rejected') for update;
  select * into v_me from public.members where exchange_id = n.exchange_id and account_id = private.current_account();
  if v_me.id is null or p_vote is null or p_vote not in ('confirm', 'cap') then return 'not_found'; end if;
  if not private.may_vote(n, v_me) then return 'not_allowed'; end if;
  v_now := clock_timestamp();
  if n.status = 'reversed' or n.expires_at <= v_now then return 'closed'; end if;

  insert into public.votes (news_id, member_id, vote) values (n.id, v_me.id, p_vote)
  on conflict (news_id, member_id) do update set vote = excluded.vote;
  select * into v_count from private.count_votes(n);

  if v_count.caps >= v_count.needed and v_count.caps > v_count.confirms then
    perform 1 from public.members where id in (n.stock_id, n.poster_id) order by id for update;
    v_now := clock_timestamp();
    perform private.undo_news(n, v_now);
    -- The SEC investigation: the poster's own stock pays for it.
    perform private.news_move(n.poster_id, 1 - private.rule('secFine'), v_now, 'fine');
    update public.news set status = 'reversed' where id = n.id;
    insert into public.notifications (exchange_id, account_id, payload, created_at)
    select n.exchange_id, account_id, jsonb_build_object('kind', 'sec', 'text', n.headline, 'news_id', n.id), v_now from public.members where id = n.poster_id;
    return 'reversed';
  end if;

  if n.status = 'open' and v_count.confirms >= v_count.needed then
    perform 1 from public.members where id = n.stock_id for update;
    v_now := clock_timestamp();
    update public.news set status = 'confirmed', confirmed_at = v_now, effect = effect * private.news_move(
      n.stock_id, private.news_factor(n.tier, n.direction, case n.direction when 'up' then private.rule('rumor') else 0 end, 1), v_now, 'news')
    where id = n.id;
    return 'confirmed';
  end if;
  return 'ok';
end;
$$;

-- Who can call what -----------------------------------------------------------

revoke all on all functions in schema private from public, anon, authenticated;
