-- For now, nobody can back themselves and pump their own price. Anyone who already holds their own shares can still back out.
-- This is the same trade function as before with one new line, the 'own_stock' check.

-- Backs someone ('back') or backs out ('out'). Everything happens together or not at all.
-- p_shown is the quoted amount the person agreed to. A much worse price is refused instead of surprising them.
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
  insert into public.trades (exchange_id, member_id, stock_id, side, shares, chips, caption, created_at)
  values (p_exchange, v_me.id, v_stock.id, p_side, p_shares, v_chips, v_caption, v_now);

  if abs(round((private.current_price(v_stock, v_now) / private.swing_start(v_stock, v_now))::numeric, 6) - 1) > private.rule('haltSwing')::numeric then
    update public.members set halted_until = v_now + make_interval(hours => private.rule('haltHours')::int) where id = v_stock.id;
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'chips', v_chips,
    'shares', coalesce((select shares from public.holdings where member_id = v_me.id and stock_id = v_stock.id), 0)
  );
end;
$$;
