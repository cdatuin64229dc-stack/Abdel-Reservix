begin;
create index if not exists abdel_reservations_pickup_date on public.abdel_reservations(pickup);
create function abdel_private.enforce_daily_pickup_limit() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op = 'UPDATE' and new.pickup = old.pickup then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(1872153601, new.pickup - date '2000-01-01');
  if (select count(*) from public.abdel_reservations where pickup = new.pickup) >= 5 then
    raise exception 'This pickup date already has 5 reservations. Please choose another date.';
  end if;
  return new;
end;
$$;
create trigger abdel_enforce_daily_pickup_limit
before insert or update of pickup on public.abdel_reservations
for each row execute function abdel_private.enforce_daily_pickup_limit();
revoke execute on function abdel_private.enforce_daily_pickup_limit() from public,anon,authenticated;
commit;
