-- Settings: change your avatar any time, and your ticker once every 30 days.
-- A ticker someone gives up is held for 30 days, so nobody else can pose as them right away.

create function private.ticker_wait() returns interval
language sql immutable set search_path = ''
as $$ select interval '30 days' $$;

create table private.ticker_reservations (
  ticker text primary key check (ticker ~ '^[A-Z]{2,5}$'),
  account_id uuid references public.accounts (id) on delete set null,
  held_until timestamptz not null
);
alter table private.ticker_reservations enable row level security;

-- True if a ticker is being held for someone other than p_account.
create function private.ticker_held(p_ticker text, p_account uuid) returns boolean
language sql volatile set search_path = ''
as $$
  select exists (
    select 1 from private.ticker_reservations
    where ticker = p_ticker and held_until > now() and account_id is distinct from p_account
  );
$$;

-- Runs for every way a ticker can be set, including a change made by hand in the dashboard.
-- It checks after the write, so it also sees a ticker given up by someone else a moment earlier.
create function private.on_ticker_set() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if private.ticker_held(new.ticker, new.id) then
    raise unique_violation using constraint = 'accounts_ticker_key', message = 'That ticker is being held.';
  end if;
  if tg_op = 'UPDATE' and old.ticker <> new.ticker then
    delete from private.ticker_reservations where ticker = new.ticker;
    insert into private.ticker_reservations (ticker, account_id, held_until)
    values (old.ticker, old.id, now() + private.ticker_wait())
    on conflict (ticker) do update set account_id = excluded.account_id, held_until = excluded.held_until;
  end if;
  return null;
end;
$$;

create trigger accounts_ticker_set
  after insert or update of ticker on public.accounts
  for each row execute function private.on_ticker_set();

-- Same as before, but a held ticker counts as taken.
create or replace function public.ticker_status(p_ticker text) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_ticker text := upper(btrim(coalesce(p_ticker, '')));
begin
  if v_ticker !~ '^[A-Z]{2,5}$' then return 'invalid'; end if;
  if private.ticker_blocked(v_ticker) then return 'blocked'; end if;
  if exists (select 1 from public.accounts where ticker = v_ticker)
    or private.ticker_held(v_ticker, auth.uid()) then return 'taken'; end if;
  return 'available';
end;
$$;

-- Returns 'ok' or the reason it was refused.
create function public.change_ticker(p_ticker text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_ticker text := upper(btrim(coalesce(p_ticker, '')));
  v_account public.accounts;
begin
  -- The lock makes two changes sent at once run one after the other, so the second hits the 30-day rule.
  select * into v_account from public.accounts where id = auth.uid() and not banned for update;
  if not found then return 'no_account'; end if;
  if v_ticker = v_account.ticker then return 'same'; end if;
  if v_account.ticker_changed_at + private.ticker_wait() > now() then return 'too_soon'; end if;
  if v_ticker !~ '^[A-Z]{2,5}$' then return 'invalid_ticker'; end if;
  if private.ticker_blocked(v_ticker) then return 'blocked_ticker'; end if;

  update public.accounts set ticker = v_ticker, ticker_changed_at = now() where id = v_account.id;
  return 'ok';
exception when unique_violation then
  return 'taken';
end;
$$;

create function public.update_avatar(p_avatar jsonb) returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.avatar_ok(p_avatar) then return 'invalid_avatar'; end if;
  update public.accounts set avatar = p_avatar where id = auth.uid() and not banned;
  return case when found then 'ok' else 'no_account' end;
end;
$$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.change_ticker(text) from public, anon;
revoke all on function public.update_avatar(jsonb) from public, anon;
grant execute on function public.change_ticker(text) to authenticated;
grant execute on function public.update_avatar(jsonb) to authenticated;
