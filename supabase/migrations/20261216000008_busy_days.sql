-- Keeps the site cheap and quick when a lot of people show up at once: a daily limit on AI checks, a small question open
-- pages can ask instead of reloading everything, and a price job that does a few exchanges at a time.

-- Same rules as before, plus the two AI limits. Keep in step with src/lib/price-rules.ts.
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

-- What the AI can cost -------------------------------------------------------------

-- How many posts and replies the AI has read each day (UTC): one row per person, and one for the whole site.
create table private.ai_days (
  day date not null,
  account_id uuid not null,
  checks int not null,
  primary key (day, account_id)
);

-- Stands in for "everyone" in the table above.
create function private.whole_site() returns uuid
language sql immutable set search_path = ''
as $$ select '00000000-0000-0000-0000-000000000000'::uuid $$;

-- Counts one AI check. 'too_many_tries' if this person is out for the day, or 'closed' if the whole site is.
create function private.use_ai(p_account uuid) returns text
language plpgsql volatile set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
begin
  insert into private.ai_days as d (day, account_id, checks) values (v_today, p_account, 1)
  on conflict (day, account_id) do update set checks = d.checks + 1 where d.checks < private.rule('aiChecksADay');
  if not found then return 'too_many_tries'; end if;
  insert into private.ai_days as d (day, account_id, checks) values (v_today, private.whole_site(), 1)
  on conflict (day, account_id) do update set checks = d.checks + 1 where d.checks < private.rule('siteAiChecksADay');
  if not found then return 'closed'; end if;
  return 'ok';
end;
$$;

-- Same as before, plus the two AI limits.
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

  -- Last, so only posts the AI will read are counted.
  v_budget := private.use_ai(v_me.account_id);
  if v_budget <> 'ok' then return jsonb_build_object('status', v_budget); end if;

  insert into public.news (exchange_id, poster_id, stock_id, body) values (p_exchange, v_me.id, v_stock.id, v_body) returning id into v_id;
  return jsonb_build_object('status', 'ok', 'id', v_id, 'body', v_body, 'name', v_subject.display_name, 'ticker', v_subject.ticker);
end;
$$;

-- Called by the person the news is about, before the AI reads their reply. Replaces news_to_answer, which didn't count tries.
drop function public.news_to_answer(bigint);
create function public.begin_reply(p_news bigint) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_account();
  v_headline text;
  v_budget text;
begin
  select n.headline into v_headline from public.news n join public.members m on m.id = n.stock_id
  where n.id = p_news and n.status not in ('checking', 'rejected') and n.statement is null and m.account_id = v_me;
  if v_headline is null then return jsonb_build_object('status', 'not_allowed'); end if;
  v_budget := private.use_ai(v_me);
  if v_budget <> 'ok' then return jsonb_build_object('status', v_budget); end if;
  return jsonb_build_object('status', 'ok', 'headline', v_headline);
end;
$$;

-- Keeping open pages fresh -----------------------------------------------------------

-- A short code that changes whenever something this person can see does. An open page asks for this every so often, and
-- reloads only when it's different. xmin is Postgres's own mark for the last change to a row.
-- It also changes every 5 minutes, for what only time changes: ages, hype cooling, and votes closing.
create function private.market_version(p_account uuid, p_at timestamptz) returns text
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
    (select max(id) from public.notifications where account_id = p_account)
  ))
$$;

create function public.market_version() returns text
language sql stable security definer set search_path = ''
as $$ select private.market_version(id, now()) from (select private.current_account() as id) me where id is not null $$;

-- Moving prices a few exchanges at a time ----------------------------------------------

-- Which minute of every 15 an exchange's prices move on.
create function private.market_turn(p_exchange uuid) returns int
language sql immutable set search_path = ''
as $$ select (hashtext(p_exchange::text) & 2147483647) % 15 $$;
create index on public.exchanges (private.market_turn(id));

-- Runs every minute, for the exchanges whose turn it is. Moving everyone at once would hold up every trade on the site until
-- it finished. One exchange going wrong doesn't stop the rest. A missed turn does no harm: the next covers the gap.
create function private.run_due_markets(p_at timestamptz default now()) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_exchange uuid;
begin
  for v_exchange in select id from public.exchanges where private.market_turn(id) = extract(minute from p_at)::int % 15 loop
    begin
      perform private.run_market(p_at, v_exchange);
    exception when others then
      raise warning 'prices in exchange % did not move: %', v_exchange, sqlerrm;
    end;
  end loop;
end;
$$;

-- Same as before, but only looks at the past month, so it doesn't reread years of history every night. Also clears old AI counts.
create or replace function private.thin_prices() returns void
language sql volatile set search_path = ''
as $$
  delete from public.price_points p using (
    select id, row_number() over (partition by stock_id, date_trunc('hour', at) order by at desc, id desc) as n
    from public.price_points where reason = 'tick' and at < now() - interval '7 days' and at > now() - interval '31 days'
  ) old where p.id = old.id and old.n > 1;
  delete from private.ai_days where day < current_date - 31;
  -- The scheduler writes down every run and never clears it.
  delete from cron.job_run_details where end_time < now() - interval '2 days';
$$;

-- Who can call what ------------------------------------------------------------------

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.begin_reply(bigint), public.market_version() from public, anon;
grant execute on function public.begin_reply(bigint), public.market_version() to authenticated;

-- Schedule (UTC). Same name, so this replaces the 15-minute job.
select cron.schedule('market', '* * * * *', 'select private.run_due_markets()');
