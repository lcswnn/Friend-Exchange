-- Whoever made an exchange can rename it, or delete it for everyone in it.

-- Same checks as making one.
create function public.rename_exchange(p_exchange uuid, p_name text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := private.one_line(p_name);
begin
  if not exists (select 1 from public.exchanges where id = p_exchange and created_by = private.current_account()) then return 'not_owner'; end if;
  if v_name is null or char_length(v_name) not between 1 and 40 or regexp_replace(v_name, '[‍️\s]', '', 'g') = '' then return 'invalid_name'; end if;
  if private.text_blocked(v_name) then return 'blocked_name'; end if;
  update public.exchanges set name = v_name where id = p_exchange;
  return 'ok';
end;
$$;

-- Deletes an exchange and everything in it: stocks, chips, trades, gossip, props, and past seasons. Nobody's account is touched.
-- They type their ticker, so it can't happen by accident.
create function public.delete_exchange(p_exchange uuid, p_ticker text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := private.current_account();
begin
  -- Lock in the same order as everything else: the exchange (so nobody joins halfway), then gossip, then everyone in it.
  -- "No key" lets trades that have already started finish, instead of each waiting on the other.
  perform 1 from public.exchanges where id = p_exchange and created_by = v_account for no key update;
  if not found then return 'not_owner'; end if;
  if not exists (select 1 from public.accounts where id = v_account and ticker = upper(ltrim(btrim(p_ticker), '$'))) then return 'wrong_ticker'; end if;
  perform 1 from public.news where exchange_id = p_exchange order by id for update;
  perform 1 from public.members where exchange_id = p_exchange order by id for update;
  -- Reports stay open, so deleting an exchange is no way to hide what happened in it. Two from one person would look like copies once
  -- the trades and gossip they point at are gone, and copies aren't allowed, so these forget who sent them.
  update public.reports set reporter_id = null where exchange_id = p_exchange and (trade_id is not null or news_id is not null);
  delete from public.exchanges where id = p_exchange;
  return 'ok';
end;
$$;

-- Same as before, plus whether an exchange is yours.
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
    'owned', coalesce(e.created_by = mine.account_id, false),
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

-- Who can call what -----------------------------------------------------------

revoke all on function public.rename_exchange(uuid, text), public.delete_exchange(uuid, text) from public, anon;
grant execute on function public.rename_exchange(uuid, text), public.delete_exchange(uuid, text) to authenticated;
