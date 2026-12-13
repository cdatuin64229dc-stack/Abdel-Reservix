create or replace function public.abdel_save_inventory(p_products jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor public.abdel_profiles; v jsonb; v_id integer; v_stock integer; v_price numeric; v_used integer; v_current public.abdel_products;
begin
  v_actor := abdel_private.actor(true,true);
  if jsonb_typeof(p_products) is distinct from 'array' then raise exception 'VALIDATION: Invalid inventory edits.'; end if;
  if jsonb_array_length(p_products) <> (select count(distinct value->>'id') from jsonb_array_elements(p_products)) then
    raise exception 'VALIDATION: Submit each edited product once.';
  end if;
  for v in select value from jsonb_array_elements(p_products) order by (value->>'id')::integer loop
    if jsonb_typeof(v->'stock') is distinct from 'number' or (v->>'stock')::numeric <> trunc((v->>'stock')::numeric)
       or jsonb_typeof(v->'available') is distinct from 'boolean' or jsonb_typeof(v->'price') is distinct from 'number' then
      raise exception 'VALIDATION: Invalid stock, price, or availability.';
    end if;
    v_id := (v->>'id')::integer; v_stock := (v->>'stock')::integer; v_price := round((v->>'price')::numeric,2);
    if v_stock not between 0 and 1000000 or v_price <= 0 or v_price > 1000000 then raise exception 'VALIDATION: Invalid stock or price.'; end if;
    select * into v_current from public.abdel_products where id=v_id and not archived for update;
    if not found then raise exception 'NOT_FOUND: Active product not found.'; end if;
    if v ? 'previousStock' and (
      v_current.stock is distinct from (v->>'previousStock')::integer or
      v_current.price is distinct from (v->>'previousPrice')::numeric or
      v_current.available is distinct from (v->>'previousAvailable')::boolean
    ) then raise exception 'STOCK_CHANGED: Inventory changed since you opened it. Refresh and reapply your edits.'; end if;
    select coalesce(sum(quantity),0) into v_used from public.abdel_reservations where item=v_id and status in ('Pending','Approved','Collected');
    if v_stock < v_used then raise exception 'STOCK_CHANGED: Stock cannot be below reserved and collected units.'; end if;
    update public.abdel_products set stock=v_stock,price=v_price,available=(v->>'available')::boolean where id=v_id;
  end loop;
end;
$$;
