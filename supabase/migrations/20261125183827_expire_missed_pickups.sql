begin;
create extension if not exists pg_cron;
create function abdel_private.expire_missed_pickups() returns integer
language plpgsql set search_path='' as $$
declare expired_count integer;
begin
  update public.abdel_reservations
  set status='Cancelled', cancellation_reason='Automatically cancelled because the pickup date passed.'
  where status in ('Pending','Approved')
    and pickup < (now() at time zone 'Asia/Manila')::date;
  get diagnostics expired_count = row_count;
  return expired_count;
end;
$$;
revoke execute on function abdel_private.expire_missed_pickups() from public,anon,authenticated;
select cron.schedule('abdel-expire-missed-pickups','* * * * *','select abdel_private.expire_missed_pickups();');
commit;
