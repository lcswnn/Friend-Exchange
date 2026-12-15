-- Accounts: one row per person who has finished setup (name, ticker, avatar).
-- Rows are created only by public.claim_account(). Nobody can write to the table directly.

-- Helpers and the blocklist live in `private`, which the API does not expose.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  ticker text not null constraint accounts_ticker_key unique check (ticker ~ '^[A-Z]{2,5}$'),
  ticker_changed_at timestamptz,
  avatar jsonb not null,
  banned boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.accounts enable row level security;
revoke all on public.accounts from anon, authenticated;
grant select on public.accounts to authenticated;

create policy "People can read their own account"
  on public.accounts for select to authenticated
  using (id = (select auth.uid()));

-- mode: 'anywhere' = even inside a longer word; 'word' = only as a whole word or whole ticker;
-- 'ticker' = only as a whole ticker (for abbreviations that are harmless in names).
create table private.blocked_words (
  word text not null check (word ~ '^[a-z]+$'),
  mode text not null check (mode in ('anywhere', 'word', 'ticker')),
  primary key (word, mode)
);

-- Lowercase, without accents, and with common digit-for-letter swaps undone.
create function private.plain_letters(p_text text) returns text
language sql immutable set search_path = ''
as $$
  select translate(
    regexp_replace(lower(normalize(p_text, NFKD)), '[̀-ͯ]', '', 'g'),
    '0134578@$!|', 'oieastbasil'
  );
$$;

create function private.name_blocked(p_name text) returns boolean
language sql stable set search_path = ''
as $$
  with t as (select private.plain_letters(p_name) as plain)
  select exists (
    select 1 from private.blocked_words b, t
    where (b.mode = 'anywhere' and strpos(regexp_replace(t.plain, '[^a-z]', '', 'g'), b.word) > 0)
       or (b.mode = 'word' and b.word = any (regexp_split_to_array(t.plain, '[^a-z]+')))
  );
$$;

create function private.ticker_blocked(p_ticker text) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from private.blocked_words b
    where b.word = lower(p_ticker) or (b.mode = 'anywhere' and strpos(lower(p_ticker), b.word) > 0)
  );
$$;

-- Checks the shape only. The app also checks each value against the real Open Peeps options.
create function private.avatar_ok(p_avatar jsonb) returns boolean
language plpgsql immutable set search_path = ''
as $$
begin
  if p_avatar is null or jsonb_typeof(p_avatar) <> 'object' then
    return false;
  end if;
  return (select array_agg(key order by key) from jsonb_object_keys(p_avatar) as key)
      = array['accessories', 'clothingColor', 'face', 'facialHair', 'head', 'headContrastColor', 'skinColor']
    and not exists (
      select 1 from jsonb_each(p_avatar) as part
      where jsonb_typeof(part.value) <> 'string' or (part.value #>> '{}') !~ '^[A-Za-z0-9]{1,20}$'
    );
end;
$$;

-- Live "is it taken?" check. Says nothing about who holds a ticker.
create function public.ticker_status(p_ticker text) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_ticker text := upper(btrim(coalesce(p_ticker, '')));
begin
  if v_ticker !~ '^[A-Z]{2,5}$' then return 'invalid'; end if;
  if private.ticker_blocked(v_ticker) then return 'blocked'; end if;
  if exists (select 1 from public.accounts where ticker = v_ticker) then return 'taken'; end if;
  return 'available';
end;
$$;

-- The only way to create an account row. Returns 'ok' or the reason it was refused.
create function public.claim_account(p_name text, p_ticker text, p_avatar jsonb) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(regexp_replace(normalize(coalesce(p_name, ''), NFC), '\s+', ' ', 'g'));
  v_ticker text := upper(btrim(coalesce(p_ticker, '')));
  v_constraint text;
begin
  if not exists (select 1 from auth.users where id = v_user and email_confirmed_at is not null) then
    return 'not_verified';
  end if;
  if exists (select 1 from public.accounts where id = v_user) then return 'already_claimed'; end if;

  if char_length(v_name) not between 1 and 30
    -- control, zero-width, and text-direction characters can fake or hide a name
    or v_name ~ '[\u0001-\u001f\u007f-\u009f­​‌‎‏‪-‮⁠-⁩﻿]'
    -- the emoji joiner is fine inside an emoji, but not as the whole name
    or regexp_replace(v_name, '[‍️\s]', '', 'g') = ''
  then return 'invalid_name'; end if;
  if private.name_blocked(v_name) then return 'blocked_name'; end if;

  if v_ticker !~ '^[A-Z]{2,5}$' then return 'invalid_ticker'; end if;
  if private.ticker_blocked(v_ticker) then return 'blocked_ticker'; end if;

  if not private.avatar_ok(p_avatar) then return 'invalid_avatar'; end if;

  insert into public.accounts (id, display_name, ticker, avatar)
  values (v_user, v_name, v_ticker, p_avatar);
  return 'ok';
exception when unique_violation then
  -- Two claims at once: the unique constraint picks the winner.
  get stacked diagnostics v_constraint = constraint_name;
  return case when v_constraint = 'accounts_ticker_key' then 'taken' else 'already_claimed' end;
end;
$$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.ticker_status(text) from public, anon;
revoke all on function public.claim_account(text, text, jsonb) from public, anon;
grant execute on function public.ticker_status(text) to authenticated;
grant execute on function public.claim_account(text, text, jsonb) to authenticated;
