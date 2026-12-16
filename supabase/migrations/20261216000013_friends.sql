-- Friends: finding anyone by ticker, asking to be friends, and inviting a friend to an exchange.
-- Being friends never shows anyone an exchange they aren't in.

-- One row per pair, whoever asked first.
create table public.friendships (
  asker_id uuid not null references public.accounts (id) on delete cascade,
  asked_id uuid not null references public.accounts (id) on delete cascade,
  -- A no is kept, so the same person can't keep asking. They're never told.
  status text not null default 'waiting' check (status in ('waiting', 'friends', 'declined')),
  created_at timestamptz not null default now(),
  primary key (asker_id, asked_id),
  check (asker_id <> asked_id)
);
create unique index on public.friendships (least(asker_id, asked_id), greatest(asker_id, asked_id));
create index on public.friendships (asked_id);

create table public.exchange_invites (
  exchange_id uuid not null references public.exchanges (id) on delete cascade,
  to_id uuid not null references public.accounts (id) on delete cascade,
  from_id uuid not null references public.accounts (id) on delete cascade,
  -- Kept after a no, so nobody can keep inviting them. The invite link still works if they change their mind.
  declined boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (exchange_id, to_id)
);
create index on public.exchange_invites (to_id);
create index on public.exchange_invites (from_id);

alter table public.friendships enable row level security;
alter table public.exchange_invites enable row level security;
revoke all on public.friendships, public.exchange_invites from anon, authenticated;

-- So searching by the first letters of a ticker stays quick.
create index on public.accounts (ticker text_pattern_ops);

-- Helpers ------------------------------------------------------------------------------

-- All that someone outside your exchanges can see of a person.
create function private.person_card(a public.accounts) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('id', a.id, 'name', a.display_name, 'ticker', a.ticker, 'avatar', a.avatar) $$;

create function private.are_friends(p_one uuid, p_two uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from public.friendships
    where status = 'friends' and ((asker_id = p_one and asked_id = p_two) or (asker_id = p_two and asked_id = p_one)))
$$;

-- Changes whenever someone's friends, requests, or invites do.
create function private.friends_version(p_account uuid) returns text
language sql stable set search_path = ''
as $$
  select md5(concat_ws('|',
    (select string_agg(concat(f.asker_id, f.asked_id, f.xmin, a.xmin), ',' order by f.asker_id, f.asked_id)
      from public.friendships f join public.accounts a on a.id = case when f.asker_id = p_account then f.asked_id else f.asker_id end
      where p_account in (f.asker_id, f.asked_id)),
    (select string_agg(concat(i.exchange_id, i.to_id, i.xmin), ',' order by i.exchange_id, i.to_id)
      from public.exchange_invites i where p_account in (i.to_id, i.from_id))
  ))
$$;

-- Same as before, plus friends.
create or replace function public.market_version() returns text
language sql stable security definer set search_path = ''
as $$
  select md5(private.market_version(id, now()) || private.friends_version(id))
  from (select private.current_account() as id) me where id is not null
$$;

-- Reading ------------------------------------------------------------------------------

-- People whose ticker starts with these letters, wherever they play. An exact match comes first.
create function public.find_people(p_ticker text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_account();
  v_start text := upper(ltrim(btrim(coalesce(p_ticker, '')), '$'));
begin
  if v_me is null or v_start !~ '^[A-Z]{2,5}$' then return '[]'::jsonb; end if;
  return (
    select coalesce(jsonb_agg(private.person_card(a) order by a.ticker), '[]'::jsonb)
    from (
      select * from public.accounts where ticker like v_start || '%' and id <> v_me and not banned order by ticker limit 8
    ) found join public.accounts a on a.id = found.id
  );
end;
$$;

-- Everything about your friends that only you can see.
create function public.my_friends() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with me as (select private.current_account() as id),
  pairs as (
    select f.*, case when f.asker_id = me.id then f.asked_id else f.asker_id end as other_id, f.asker_id = me.id as i_asked
    from public.friendships f, me where me.id in (f.asker_id, f.asked_id)
  ),
  known as (select p.*, private.person_card(a) as card, a.display_name from pairs p join public.accounts a on a.id = p.other_id where not a.banned)
  select jsonb_build_object(
    'friends', (select coalesce(jsonb_agg(card order by lower(display_name), other_id), '[]'::jsonb) from known where status = 'friends'),
    'asks', (select coalesce(jsonb_agg(card || jsonb_build_object('minutes_ago', private.minutes_ago(created_at, now())) order by created_at desc), '[]'::jsonb)
      from known where status = 'waiting' and not i_asked),
    -- A no looks the same as no answer yet.
    'asked', (select coalesce(jsonb_agg(other_id), '[]'::jsonb) from known where status <> 'friends' and i_asked),
    'invites', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'exchange', e.id, 'name', e.name, 'from', private.person_card(a), 'minutes_ago', private.minutes_ago(i.created_at, now()),
        'people', (select count(*) from public.members m join public.accounts o on o.id = m.account_id where m.exchange_id = e.id and not o.banned)
      ) order by i.created_at desc), '[]'::jsonb)
      from public.exchange_invites i join public.exchanges e on e.id = i.exchange_id join public.accounts a on a.id = i.from_id
      where i.to_id = (select id from me) and not i.declined and not a.banned
        and not exists (select 1 from public.members m where m.exchange_id = e.id and m.account_id = i.to_id)
    ),
    'invited', (
      select coalesce(jsonb_agg(jsonb_build_object('exchange', i.exchange_id, 'person', i.to_id)), '[]'::jsonb)
      from public.exchange_invites i join pairs p on p.other_id = i.to_id and p.status = 'friends'
      where i.exchange_id in (select exchange_id from public.members where account_id = (select id from me))
    )
  )
$$;

-- Friending ----------------------------------------------------------------------------

-- 'asked', or 'friends' if they had already asked you.
create function public.ask_friend(p_person uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_account();
  v_row public.friendships;
begin
  if v_me is null or p_person is null or p_person = v_me
    or not exists (select 1 from public.accounts where id = p_person and not banned) then return 'not_found'; end if;
  if not exists (select 1 from public.friendships where (asker_id = v_me and asked_id = p_person) or (asker_id = p_person and asked_id = v_me))
    and (select count(*) from public.friendships where asker_id = v_me and created_at > now() - interval '1 day') >= 30 then return 'too_many'; end if;

  -- If both ask at once, the second waits here for the first, then finds its row below.
  insert into public.friendships (asker_id, asked_id) values (v_me, p_person) on conflict do nothing;
  if found then return 'asked'; end if;
  update public.friendships set status = 'friends' where asker_id = p_person and asked_id = v_me and status <> 'friends';
  select * into v_row from public.friendships where (asker_id = v_me and asked_id = p_person) or (asker_id = p_person and asked_id = v_me);
  return case when v_row.status = 'friends' then 'friends' else 'asked' end;
end;
$$;

create function public.answer_friend(p_person uuid, p_yes boolean) returns text
language plpgsql security definer set search_path = ''
as $$
begin
  update public.friendships set status = case when p_yes then 'friends' else 'declined' end
  where asker_id = p_person and asked_id = private.current_account() and status = 'waiting';
  return case when found then 'ok' else 'not_found' end;
end;
$$;

create function public.remove_friend(p_person uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_account();
begin
  delete from public.friendships where status = 'friends' and ((asker_id = v_me and asked_id = p_person) or (asker_id = p_person and asked_id = v_me));
  if not found then return 'not_found'; end if;
  delete from public.exchange_invites where not declined and ((from_id = v_me and to_id = p_person) or (from_id = p_person and to_id = v_me));
  return 'ok';
end;
$$;

-- Inviting -----------------------------------------------------------------------------

create function public.invite_friend(p_exchange uuid, p_person uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_account();
begin
  if not exists (select 1 from public.members where exchange_id = p_exchange and account_id = v_me) then return 'not_found'; end if;
  if not private.are_friends(v_me, p_person) then return 'not_friends'; end if;
  if exists (select 1 from public.members where exchange_id = p_exchange and account_id = p_person) then return 'already_in'; end if;
  if (select count(*) from public.members where exchange_id = p_exchange) >= private.rule('maxMembers') then return 'full'; end if;
  insert into public.exchange_invites (exchange_id, to_id, from_id) values (p_exchange, p_person, v_me) on conflict do nothing;
  return 'ok';
end;
$$;

-- Yes joins the exchange, and answers the same way as joining by link.
create function public.answer_invite(p_exchange uuid, p_yes boolean) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_account();
  v_joined jsonb;
begin
  if not exists (select 1 from public.exchange_invites where exchange_id = p_exchange and to_id = v_me and not declined) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_yes is not true then
    update public.exchange_invites set declined = true where exchange_id = p_exchange and to_id = v_me;
    return jsonb_build_object('status', 'ok');
  end if;
  v_joined := public.join_exchange((select code from public.exchanges where id = p_exchange));
  if v_joined ->> 'status' = 'ok' then delete from public.exchange_invites where exchange_id = p_exchange and to_id = v_me; end if;
  return v_joined;
end;
$$;

-- Who can call what --------------------------------------------------------------------

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.market_version(), public.find_people(text), public.my_friends(), public.ask_friend(uuid), public.answer_friend(uuid, boolean),
  public.remove_friend(uuid), public.invite_friend(uuid, uuid), public.answer_invite(uuid, boolean) from public, anon;
grant execute on function public.market_version(), public.find_people(text), public.my_friends(), public.ask_friend(uuid), public.answer_friend(uuid, boolean),
  public.remove_friend(uuid), public.invite_friend(uuid, uuid), public.answer_invite(uuid, boolean) to authenticated;
