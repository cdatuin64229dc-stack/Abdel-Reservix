begin;

alter table public.abdel_stock_movements
  add column adjustment_of bigint references public.abdel_stock_movements(id),
  add column adjustment_reference uuid unique,
  add column previous_effective_quantity integer,
  add column effective_quantity integer;

create index abdel_stock_movement_adjustment_history
  on public.abdel_stock_movements(adjustment_of, id desc) where adjustment_of is not null;

create function public.abdel_correct_stock_out(
  p_movement bigint, p_expected integer, p_quantity integer, p_reason text, p_reference uuid
) returns bigint
language plpgsql security definer set search_path='' as $$
declare
  actor public.abdel_profiles;
  original public.abdel_stock_movements;
  prior public.abdel_stock_movements;
  current_quantity integer;
  delta integer;
  physical integer;
  moved bigint;
begin
  actor := abdel_private.actor(true,true);
  if p_reference is null or p_quantity is null or p_quantity not between 0 and 1000000
     or coalesce(char_length(btrim(p_reason)),0) not between 1 and 250 then
    raise exception 'Enter a valid quantity and a reason of up to 250 characters.';
  end if;

  select * into original from public.abdel_stock_movements
    where id=p_movement and transaction_reference is not null and adjustment_of is null
      and kind='Stock out' for update;
  if not found then raise exception 'Stock out transaction not found.'; end if;

  select * into prior from public.abdel_stock_movements where adjustment_reference=p_reference;
  if found then
    if prior.adjustment_of=p_movement and prior.actor_id=actor.id
       and prior.previous_effective_quantity=p_expected and prior.effective_quantity=p_quantity
       and prior.reason=btrim(p_reason) then return prior.id; end if;
    raise exception 'Adjustment reference already in use.';
  end if;

  select effective_quantity into current_quantity from public.abdel_stock_movements
    where adjustment_of=p_movement order by id desc limit 1;
  current_quantity := coalesce(current_quantity, -original.quantity);
  if current_quantity=0 then raise exception 'This stock out has already been reversed.'; end if;
  if current_quantity is distinct from p_expected then
    raise exception 'This transaction changed. Reload activity and try again.';
  end if;
  delta := current_quantity-p_quantity;
  if delta=0 then raise exception 'Enter a different quantity.'; end if;

  select stock into physical from public.abdel_products where id=original.product_id for update;
  select physical-coalesce(sum(quantity),0) into physical from public.abdel_reservations
    where item=original.product_id and status='Collected';
  perform public.abdel_adjust_stock(original.product_id,abs(delta),
    case when delta>0 then 'Stock in' else 'Stock out' end,btrim(p_reason));
  select max(id) into moved from public.abdel_stock_movements
    where product_id=original.product_id and actor_id=actor.id
      and kind=case when delta>0 then 'Stock in' else 'Stock out' end;
  update public.abdel_stock_movements
    set adjustment_of=p_movement, adjustment_reference=p_reference,
        previous_effective_quantity=current_quantity, effective_quantity=p_quantity,
        previous_stock=physical, updated_stock=physical+delta,
        sku=original.sku, product_name=original.product_name, variant=original.variant
    where id=moved;
  return moved;
end;
$$;

revoke execute on function public.abdel_correct_stock_out(bigint,integer,integer,text,uuid)
  from public, anon, authenticated;
grant execute on function public.abdel_correct_stock_out(bigint,integer,integer,text,uuid)
  to authenticated;
notify pgrst,'reload schema';
commit;
