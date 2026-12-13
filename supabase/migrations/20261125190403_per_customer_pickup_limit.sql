begin;
create index if not exists abdel_reservations_customer_pickup on public.abdel_reservations(user_id,pickup);
create or replace function abdel_private.enforce_daily_pickup_limit() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op = 'UPDATE' and new.pickup = old.pickup and new.user_id = old.user_id then
    return new;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.user_id::text || ':' || (new.pickup - date '2000-01-01')::text, 1872153601)
  );
  if (select count(*) from public.abdel_reservations where pickup = new.pickup and user_id = new.user_id) >= 5 then
    raise exception 'You already have 5 reservations for this pickup date, including cancellations. Please choose another date.';
  end if;
  return new;
end;
$$;
drop trigger abdel_enforce_daily_pickup_limit on public.abdel_reservations;
create trigger abdel_enforce_daily_pickup_limit
before insert or update of pickup,user_id on public.abdel_reservations
for each row execute function abdel_private.enforce_daily_pickup_limit();
commit;
