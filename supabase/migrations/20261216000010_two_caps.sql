-- One person can't undo news alone any more. It takes as many caps as it would take confirms: 2, or 1 in a tiny group.

-- 'confirm' or 'cap'. Voting again changes your vote. Same as before, except for how many caps it takes.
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
