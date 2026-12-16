-- Lets the picture in an invite link's preview show the day's top mover.

-- Same as before, plus how far each price has moved in the past day, worked out the same way as on the dashboard:
-- from the last price before this time yesterday, or from the first one for someone who joined since.
create or replace function public.exchange_teaser(p_code text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'name', e.name,
    'full', (select count(*) from public.members m where m.exchange_id = e.id) >= private.rule('maxMembers'),
    'joined', exists (select 1 from public.members m where m.exchange_id = e.id and m.account_id = auth.uid()),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('ticker', s.ticker, 'avatar', s.avatar, 'price', s.price, 'change', coalesce(s.price / s.day_open - 1, 0)) order by s.joined_at)
      from (
        select a.ticker, a.avatar, m.joined_at, private.current_price(m, now()) as price, coalesce(
          (select p.price from public.price_points p where p.stock_id = m.id and p.at <= now() - interval '1 day' order by p.at desc, p.id desc limit 1),
          (select p.price from public.price_points p where p.stock_id = m.id order by p.at, p.id limit 1)
        ) as day_open
        from public.members m join public.accounts a on a.id = m.account_id
        where m.exchange_id = e.id and m.listed
      ) s
    ), '[]'::jsonb)
  )
  from public.exchanges e where e.code = p_code
$$;
