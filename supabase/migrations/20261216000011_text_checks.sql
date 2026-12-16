-- The AI now also checks the short things people type: names, tickers, exchange names, and the reasons on trades.
-- A trade goes through right away. Friends see its reason once our server says it passed.

-- Same rules as before, plus the two limits on short checks. Keep in step with src/lib/price-rules.ts.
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
    "newsHours": 24,
    "newsConfirms": 2,
    "pressADay": 2,
    "tipsADay": 5,
    "newsTriesADay": 20,
    "aiChecksADay": 40,
    "siteAiChecksADay": 5000,
    "textChecksADay": 60,
    "siteTextChecksADay": 20000,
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

-- Where a reason stands. Empty if the trade has none.
-- waiting: not checked yet. shown: passed. refused: turned down. unchecked: the AI couldn't say, so it stays hidden.
alter table public.trades add column caption_state text check (caption_state in ('waiting', 'shown', 'refused', 'unchecked'));
update public.trades set caption_state = 'shown' where caption is not null;

-- Counting short checks ----------------------------------------------------------------

-- Counted apart from posts and replies, so trading with reasons never uses up someone's news.
alter table private.ai_days alter column checks set default 0, add column texts int not null default 0;

-- Counts one short check for whoever is asking. They may not have a ticker yet, because this runs while they claim one.
-- 'too_many_tries' if they're out for the day, or 'closed' if the whole site is.
create function public.begin_text_check() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
begin
  insert into private.ai_days as d (day, account_id, texts) values (v_today, auth.uid(), 1)
  on conflict (day, account_id) do update set texts = d.texts + 1 where d.texts < private.rule('textChecksADay');
  if not found then return 'too_many_tries'; end if;
  insert into private.ai_days as d (day, account_id, texts) values (v_today, private.whole_site(), 1)
  on conflict (day, account_id) do update set texts = d.texts + 1 where d.texts < private.rule('siteTextChecksADay');
  if not found then return 'closed'; end if;
  return 'ok';
end;
$$;

-- Trade reasons ------------------------------------------------------------------------

-- Called only by our server, after the AI has read a reason. One that didn't pass is forgotten.
create function public.finish_caption(p_trade bigint, p_verdict text) returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if p_verdict is null or p_verdict not in ('shown', 'refused', 'unchecked') then return 'invalid'; end if;
  update public.trades set caption_state = p_verdict, caption = case when p_verdict = 'shown' then caption end
  where id = p_trade and caption_state = 'waiting';
  return case when found then 'ok' else 'not_waiting' end;
end;
$$;

-- Same as before, but a reason starts out waiting, and our server gets it back to check.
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
  insert into public.trades (exchange_id, member_id, stock_id, side, shares, chips, caption, caption_state, created_at)
  values (p_exchange, v_me.id, v_stock.id, p_side, p_shares, v_chips, v_caption, case when v_caption is not null then 'waiting' end, v_now)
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

-- Same as before, except that only the person who wrote a reason sees it, or what happened to it, until it passes.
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
      'direction', n.direction, 'move', n.effect - 1, 'statement', n.statement,
      'state', case
        when n.status <> 'open' then n.status
        when n.direction = 'up' then 'rumor'
        when n.expires_at > now() then 'waiting'
        else 'expired' end,
      'open', n.status in ('open', 'confirmed') and n.expires_at > now(),
      'confirms', v.confirms, 'caps', v.caps, 'needed', v.needed,
      'my_vote', (select vote from public.votes where news_id = n.id and member_id = mine.id),
      'can_vote', n.status in ('open', 'confirmed') and n.expires_at > now() and private.may_vote(n, mine))
    from public.news n join stocks w on w.id = n.poster_id join stocks s on s.id = n.stock_id join mine on mine.exchange_id = n.exchange_id
    cross join lateral private.count_votes(n) v
    where n.status in ('open', 'confirmed', 'reversed') and n.created_at > now() - interval '30 days'
      and not exists (select 1 from public.blocks b where b.stock_id = n.stock_id and b.blocked_id = n.poster_id)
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

-- Same as before, plus reasons that just passed.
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
    (select string_agg(t.id || t.caption_state, ',' order by t.id) from public.trades t
      where t.exchange_id in (select exchange_id from mine) and t.created_at > now() - interval '1 hour' and t.caption_state is not null)
  ))
$$;

-- Who can call what --------------------------------------------------------------------

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.begin_text_check(), public.finish_caption(bigint, text) from public, anon, authenticated;
grant execute on function public.begin_text_check() to authenticated;
grant execute on function public.finish_caption(bigint, text) to service_role;
