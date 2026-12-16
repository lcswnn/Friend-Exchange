-- Deleting your own account. Everything about the person goes, but friends who backed them are paid back first.

-- Deletes someone's login, and with it their account, stocks, trades, news, votes, and reports about them.
-- What their news did to other people's prices stays. The app's owner can run this for someone who can't do it themselves.
create function private.erase_account(p_account uuid) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_now timestamptz;
  v_exchanges uuid[];
  v_news bigint[];
  v_member uuid;
  v_stock uuid;
  v_before jsonb;
begin
  if not exists (select 1 from auth.users where id = p_account) then raise exception 'Nobody has that account'; end if;
  select coalesce(array_agg(exchange_id), '{}') into v_exchanges from public.members where account_id = p_account;
  -- Lock in the same order as everything else: the exchange (so nobody joins halfway), then news, then everyone who could be paid.
  perform 1 from public.exchanges where id = any (v_exchanges) order by id for no key update;
  perform 1 from public.news n join public.members m on m.id in (n.poster_id, n.stock_id) where m.account_id = p_account order by n.id for update of n;
  perform 1 from public.members where exchange_id = any (v_exchanges) order by id for update;
  v_now := clock_timestamp();

  for v_member in select id from public.members where account_id = p_account loop
    select jsonb_object_agg(m.id, m.chips) into v_before
    from public.holdings h join public.members m on m.id = h.member_id where h.stock_id = v_member and m.id <> v_member;
    perform private.take_off(v_member, v_now);
    -- Their trades vanish from the feed, so this is the only thing that says where the shares went. It doesn't name anyone.
    insert into public.notifications (exchange_id, account_id, payload, created_at)
    select m.exchange_id, m.account_id, jsonb_build_object('kind', 'left', 'chips', m.chips - b.value::numeric), v_now
    from jsonb_each_text(v_before) b join public.members m on m.id = b.key::uuid;
    for v_stock in select stock_id from public.holdings where member_id = v_member loop
      perform private.cash_out(v_member, v_stock, v_now);
    end loop;
  end loop;

  select coalesce(array_agg(n.id), '{}') into v_news
  from public.news n join public.members m on m.id in (n.poster_id, n.stock_id) where m.account_id = p_account;
  delete from public.notifications where exchange_id = any (v_exchanges) and (payload ->> 'news_id')::bigint = any (v_news);
  -- Reports about other people stay open. Two from one person would look like copies once the trades or news they point at are
  -- gone, and copies aren't allowed, so these forget who sent them.
  update public.reports set reporter_id = null
  where news_id = any (v_news) or trade_id in (
    select t.id from public.trades t join public.members m on m.id in (t.member_id, t.stock_id) where m.account_id = p_account);

  -- Hold the ticker like after a ticker change, so nobody can pass as them.
  insert into private.ticker_reservations (ticker, account_id, held_until)
  select ticker, null, v_now + private.ticker_wait() from public.accounts where id = p_account
  on conflict (ticker) do update set account_id = null, held_until = excluded.held_until;

  delete from private.ai_days where account_id = p_account;
  delete from public.exchanges e where id = any (v_exchanges)
    and not exists (select 1 from public.members where exchange_id = e.id and account_id <> p_account);
  delete from auth.users where id = p_account;
end;
$$;

-- Deletes whoever is asking. They type their ticker, so it can't happen by accident.
create function public.delete_account(p_ticker text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := private.current_account();
begin
  -- A banned person stays, or deleting would wipe the ban.
  if v_account is null then return 'no_account'; end if;
  if not exists (select 1 from public.accounts where id = v_account and ticker = upper(ltrim(btrim(p_ticker), '$'))) then
    return 'wrong_ticker';
  end if;
  perform private.erase_account(v_account);
  return 'ok';
end;
$$;

-- Who can call what --------------------------------------------------------------------

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.delete_account(text) from public, anon;
grant execute on function public.delete_account(text) to authenticated;
