-- News: friends post it, AI sizes it up, friends confirm it or call cap, and the price moves by fixed rules.
-- The AI runs on our server. It only picks a size and a direction; every number comes from private.price_rules().
-- Some functions from earlier files are repeated here in full because they gained a line or two. Each says what changed.

-- Same rules as before, plus how news works. Keep in step with src/lib/price-rules.ts.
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

-- The day news last moved a stock, and what its fundamentals were when that day began. The daily limit is measured from there.
alter table public.members add column news_day date, add column news_open float8;

create table public.news (
  id bigint generated always as identity primary key,
  exchange_id uuid not null references public.exchanges (id) on delete cascade,
  poster_id uuid not null references public.members (id) on delete cascade,
  -- Who it's about. The same as the poster for a press release.
  stock_id uuid not null references public.members (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- What they typed. Cleared if it's turned down.
  body text check (char_length(body) between 1 and 280),
  -- checking: the AI hasn't answered yet. open: posted, and not confirmed so far.
  status text not null default 'checking' check (status in ('checking', 'rejected', 'open', 'confirmed', 'reversed')),
  category text,
  tier text check (tier in ('minor', 'solid', 'major', 'legendary')),
  direction text check (direction in ('up', 'down')),
  headline text check (char_length(headline) between 1 and 120),
  -- When voting closes. Nothing happens then: a rumor keeps the part it got, and unconfirmed bad news never moved anything.
  expires_at timestamptz,
  confirmed_at timestamptz,
  -- What fundamentals have really been multiplied by, after the daily limit. Undoing the news divides by it.
  effect float8 not null default 1,
  -- The subject's reply.
  statement text check (char_length(statement) between 1 and 140),
  check (status in ('checking', 'rejected') or (tier is not null and direction is not null and headline is not null and expires_at is not null))
);
create index on public.news (exchange_id, created_at desc);
create index on public.news (poster_id, created_at desc);
create index on public.news (stock_id, created_at desc);

create table public.votes (
  news_id bigint not null references public.news (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  vote text not null check (vote in ('confirm', 'cap')),
  created_at timestamptz not null default now(),
  primary key (news_id, member_id)
);
create index on public.votes (member_id);

alter table public.reports add column news_id bigint references public.news (id) on delete set null;
create index on public.reports (news_id);
drop index public.reports_reporter_id_about_id_coalesce_idx;
create unique index on public.reports (reporter_id, about_id, coalesce(trade_id, 0), coalesce(news_id, 0)) where not done;

alter table public.news enable row level security;
alter table public.votes enable row level security;
revoke all on public.news, public.votes from anon, authenticated;

-- Helpers -------------------------------------------------------------------

-- The poster and the subject can't vote, and neither can anyone the subject has blocked.
create function private.may_vote(n public.news, m public.members) returns boolean
language sql stable set search_path = ''
as $$
  select m.exchange_id = n.exchange_id and m.id not in (n.poster_id, n.stock_id)
    and not exists (select 1 from public.accounts where id = m.account_id and banned)
    and not exists (select 1 from public.blocks where stock_id = n.stock_id and blocked_id = m.id)
$$;

-- The count so far, and how many confirms it takes. In a tiny group, where 1 or 2 people could vote, 1 is enough.
create function private.count_votes(n public.news, out confirms int, out caps int, out needed int)
language sql stable set search_path = ''
as $$
  select count(*) filter (where v.vote = 'confirm')::int, count(*) filter (where v.vote = 'cap')::int,
    case when count(*) <= 2 then 1 else private.rule('newsConfirms')::int end
  from public.members m left join public.votes v on v.member_id = m.id and v.news_id = n.id
  where m.exchange_id = n.exchange_id and private.may_vote(n, m)
$$;

create function private.exchange_day(p_exchange uuid, p_at timestamptz) returns date
language sql stable set search_path = ''
as $$ select (p_at at time zone time_zone)::date from public.exchanges where id = p_exchange $$;

-- The next three expect the stock to be locked already.

-- Saves new fundamentals, puts them on the chart, and pauses trading if that was too big a swing.
create function private.set_fundamentals(p_stock uuid, p_fundamentals float8, p_day date, p_open float8, p_at timestamptz, p_reason text) returns void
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
  update public.members set fundamentals = p_fundamentals, news_day = p_day, news_open = p_open where id = m.id returning * into m;
  if not m.listed then return; end if;
  perform private.save_price(m, p_at, p_reason);
  if abs(round((private.current_price(m, p_at) / private.swing_start(m, p_at))::numeric, 6) - 1) > private.rule('haltSwing')::numeric then
    update public.members set halted_until = p_at + make_interval(hours => private.rule('haltHours')::int) where id = m.id;
  end if;
end;
$$;

-- Moves a stock's fundamentals, within the day's limit. Returns what they were really multiplied by.
create function private.news_move(p_stock uuid, p_factor float8, p_at timestamptz, p_reason text) returns float8
language plpgsql volatile set search_path = ''
as $$
declare
  m public.members;
  v_day date;
  v_open float8;
  v_after float8;
begin
  select * into m from public.members where id = p_stock;
  v_day := private.exchange_day(m.exchange_id, p_at);
  v_open := case when m.news_day = v_day then m.news_open else m.fundamentals end;
  v_after := private.news_fundamentals(m.fundamentals, v_open, p_factor);
  perform private.set_fundamentals(m.id, v_after, v_day, v_open, p_at, p_reason);
  return v_after / m.fundamentals;
end;
$$;

-- Takes back everything a piece of news did. The daily limit doesn't apply, because this puts right something that shouldn't have counted.
create function private.undo_news(n public.news, p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  m public.members;
  v_day date;
  v_open float8;
  v_after float8;
begin
  if n.effect = 1 then return; end if;
  select * into m from public.members where id = n.stock_id;
  v_day := private.exchange_day(m.exchange_id, p_at);
  v_after := greatest(private.rule('fundamentalsFloor'), m.fundamentals / n.effect);
  -- Undoing older news can land outside today's limit. Shift the limit to fit, or the next news would snap the price back inside it.
  v_open := case when m.news_day = v_day then m.news_open else m.fundamentals end;
  v_open := least(greatest(v_open, v_after / (1 + private.rule('newsDayUp'))), v_after / (1 - private.rule('newsDayDown')));
  perform private.set_fundamentals(m.id, v_after, v_day, v_open, p_at, 'reversal');
  update public.news set effect = 1 where id = n.id;
end;
$$;

-- Posting ---------------------------------------------------------------------

-- Step 1, called by the person posting. Checks everything that doesn't need AI, so nobody can run up the bill.
create function public.begin_news(p_exchange uuid, p_person uuid, p_body text) returns jsonb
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
begin
  -- The lock makes someone's own posts line up, so the daily limits hold.
  select * into v_me from public.members where exchange_id = p_exchange and account_id = private.current_account() for update;
  if not found then return jsonb_build_object('status', 'not_member'); end if;
  select * into v_stock from public.members where exchange_id = p_exchange and account_id = p_person;
  select * into v_subject from public.accounts where id = v_stock.account_id and not banned;
  if v_subject.id is null or not v_stock.listed then return jsonb_build_object('status', 'not_listed'); end if;
  if exists (select 1 from public.blocks where stock_id = v_stock.id and blocked_id = v_me.id) then return jsonb_build_object('status', 'blocked'); end if;
  if v_stock.frozen then return jsonb_build_object('status', 'frozen'); end if;
  if char_length(v_body) not between 1 and 280 then return jsonb_build_object('status', 'invalid_body'); end if;
  if private.text_blocked(v_body) then return jsonb_build_object('status', 'blocked_body'); end if;

  select date_trunc('day', now() at time zone time_zone) at time zone time_zone into v_midnight from public.exchanges where id = p_exchange;
  -- One still being checked counts too, unless it's been stuck for a while.
  select count(*) as tries,
    count(*) filter (where counts and stock_id = poster_id) as press,
    count(*) filter (where counts and stock_id <> poster_id) as tips
  into v_count
  from (
    select *, status <> 'rejected' and (status <> 'checking' or created_at > now() - interval '2 minutes') as counts
    from public.news where poster_id = v_me.id and created_at >= v_midnight
  ) today;
  if v_me.id = v_stock.id and v_count.press >= private.rule('pressADay') then return jsonb_build_object('status', 'press_limit'); end if;
  if v_me.id <> v_stock.id and v_count.tips >= private.rule('tipsADay') then return jsonb_build_object('status', 'tip_limit'); end if;
  if v_count.tries >= private.rule('newsTriesADay') then return jsonb_build_object('status', 'too_many_tries'); end if;

  insert into public.news (exchange_id, poster_id, stock_id, body) values (p_exchange, v_me.id, v_stock.id, v_body) returning id into v_id;
  return jsonb_build_object('status', 'ok', 'id', v_id, 'body', v_body, 'name', v_subject.display_name, 'ticker', v_subject.ticker);
end;
$$;

-- Step 2, called only by our server, with what the AI decided: 'ok', 'sensitive', 'not_news', or 'failed' if it couldn't answer.
create function public.finish_news(p_news bigint, p_verdict text, p_category text, p_tier text, p_direction text, p_headline text) returns text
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
    category = p_category, tier = p_tier, direction = p_direction, headline = v_headline, effect = v_effect
  where id = n.id;
  if n.stock_id <> n.poster_id then
    select account_id into v_subject from public.members where id = n.stock_id;
    insert into public.notifications (exchange_id, account_id, payload, created_at)
    values (n.exchange_id, v_subject, jsonb_build_object('kind', 'news', 'text', v_headline, 'news_id', n.id), v_now);
  end if;
  return 'ok';
end;
$$;

-- Voting ------------------------------------------------------------------------

-- 'confirm' or 'cap'. Voting again changes your vote.
create function public.vote_news(p_news bigint, p_vote text) returns text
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

  if v_count.caps > v_count.confirms then
    perform 1 from public.members where id in (n.stock_id, n.poster_id) order by id for update;
    v_now := clock_timestamp();
    perform private.undo_news(n, v_now);
    -- The SEC investigation: the poster's own stock pays for it.
    perform private.news_move(n.poster_id, private.news_factor('solid', 'down', 0, 1), v_now, 'fine');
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

-- The headline, if it's about the person asking and they haven't replied yet. Null if not.
create function public.news_to_answer(p_news bigint) returns text
language sql stable security definer set search_path = ''
as $$
  select n.headline from public.news n join public.members m on m.id = n.stock_id
  where n.id = p_news and n.status not in ('checking', 'rejected') and n.statement is null and m.account_id = private.current_account()
$$;

-- The subject's one reply. Called only by our server, after the AI has checked the words.
create function public.save_statement(p_account uuid, p_news bigint, p_text text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  n public.news;
  v_text text := private.one_line(p_text);
begin
  select * into n from public.news where id = p_news and status not in ('checking', 'rejected') for update;
  if not exists (
    select 1 from public.members m join public.accounts a on a.id = m.account_id where m.id = n.stock_id and a.id = p_account and not a.banned
  ) then return 'not_allowed'; end if;
  if n.statement is not null then return 'already'; end if;
  if char_length(v_text) not between 1 and 140 then return 'invalid'; end if;
  if private.text_blocked(v_text) then return 'blocked'; end if;
  update public.news set statement = v_text where id = n.id;
  return 'ok';
end;
$$;

-- Reports ---------------------------------------------------------------------

create function public.report_news(p_news bigint, p_reason text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_account();
  n public.news;
  v_poster uuid;
begin
  select * into n from public.news where id = p_news and status not in ('checking', 'rejected');
  select account_id into v_poster from public.members where id = n.poster_id;
  if v_poster is null or v_poster = v_me or p_reason is null or p_reason not in ('hateful', 'bullying', 'private', 'other')
    or not exists (select 1 from public.members where exchange_id = n.exchange_id and account_id = v_me) then return 'not_found'; end if;
  insert into public.reports (exchange_id, reporter_id, about_id, news_id, what, reason)
  values (n.exchange_id, v_me, v_poster, n.id,
    n.headline || ' (they typed: ' || n.body || ')' || coalesce(' (reply: ' || n.statement || ')', ''), p_reason)
  on conflict do nothing;
  return 'ok';
end;
$$;

-- Same as before, plus which news a report is about.
create or replace view private.open_reports as
  select r.id, r.created_at, '$' || a.ticker as about, r.what, r.reason, '$' || w.ticker as reporter, e.name as exchange, r.trade_id,
    count(*) over (partition by r.about_id)::int as open_about_them, r.news_id
  from public.reports r
  join public.accounts a on a.id = r.about_id
  left join public.accounts w on w.id = r.reporter_id
  left join public.exchanges e on e.id = r.exchange_id
  where not r.done order by r.created_at;

-- For the app's owner: deletes a piece of news, undoes what it did to the price, and closes the reports about it.
create function private.remove_news(p_news bigint) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  n public.news;
begin
  select * into n from public.news where id = p_news for update;
  perform 1 from public.members where id = n.stock_id for update;
  perform private.undo_news(n, clock_timestamp());
  update public.reports set done = true where news_id = n.id;
  delete from public.notifications where exchange_id = n.exchange_id and payload -> 'news_id' = to_jsonb(n.id);
  delete from public.news where id = n.id;
end;
$$;

-- Functions that gained something ---------------------------------------------------

-- Same as before, but people backing out after confirmed bad news isn't a pile-on.
create or replace function private.check_pile_on(m public.members, p_at timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_until timestamptz := p_at + make_interval(hours => private.rule('haltHours')::int);
  v_people int;
  v_others int;
begin
  if exists (
    select 1 from public.news where stock_id = m.id and status = 'confirmed' and direction = 'down' and confirmed_at > p_at - interval '24 hours'
  ) then return; end if;
  select count(distinct member_id) into v_people from public.trades
  where stock_id = m.id and side = 'out' and member_id <> m.id and created_at > p_at - make_interval(mins => private.rule('pileOnMinutes')::int);
  select count(*) - 1 into v_others from public.members where exchange_id = m.exchange_id;
  if v_people < greatest(private.rule('pileOnPeople'), private.rule('pileOnShare') * v_others) then return; end if;

  update public.members set halted_until = v_until, pile_on_until = v_until where id = m.id;
  insert into public.notifications (exchange_id, account_id, payload, created_at)
  values (m.exchange_id, m.account_id, jsonb_build_object('kind', 'pile_on'), p_at);
end;
$$;

-- Same as before, plus news in the feed.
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

-- Who can call what -----------------------------------------------------------

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function
  public.begin_news(uuid, uuid, text), public.vote_news(bigint, text), public.report_news(bigint, text), public.news_to_answer(bigint),
  public.finish_news(bigint, text, text, text, text, text), public.save_statement(uuid, bigint, text)
  from public, anon, authenticated;
grant execute on function public.begin_news(uuid, uuid, text), public.vote_news(bigint, text), public.report_news(bigint, text), public.news_to_answer(bigint)
  to authenticated;
-- Only our server, which has the secret key. Anyone else could give themselves legendary news.
grant execute on function public.finish_news(bigint, text, text, text, text, text), public.save_statement(uuid, bigint, text) to service_role;
