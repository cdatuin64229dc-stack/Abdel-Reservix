begin;

-- The production day helper predates the checked-in migration history.
create or replace function abdel_private.reservation_day(p_at timestamptz)
returns table(day_start timestamptz, reset_at timestamptz)
language sql stable set search_path = '' as $$
  select d::timestamp at time zone 'Asia/Manila', (d+1)::timestamp at time zone 'Asia/Manila'
  from (select (p_at at time zone 'Asia/Manila')::date as d) local_day;
$$;

-- All statuses consume units. Use a half-open interval so midnight starts a new day.
create or replace function abdel_private.daily_reservation_units(p_user uuid, p_at timestamptz)
returns table(used bigint, reset_at timestamptz)
language sql stable set search_path = '' as $$
  select (select coalesce(sum(r.quantity), 0)
          from public.abdel_reservations r
          where r.user_id = p_user and r.created_at >= b.day_start and r.created_at < b.reset_at),
         b.reset_at
  from abdel_private.reservation_day(p_at) b;
$$;
revoke all on function abdel_private.daily_reservation_units(uuid,timestamptz) from public, anon, authenticated;

create or replace function public.abdel_reservation_allowance()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor public.abdel_profiles;
begin
  actor := abdel_private.actor(false,false);
  return (select jsonb_build_object('used', used, 'limit', 5, 'remaining', greatest(0,5-used), 'reset_at', reset_at)
          from abdel_private.daily_reservation_units(actor.id, statement_timestamp()));
end;
$$;
revoke execute on function public.abdel_reservation_allowance() from public, anon;
grant execute on function public.abdel_reservation_allowance() to authenticated;

create or replace function abdel_private.enforce_reservation_submission_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare used_today bigint;
begin
  -- Serialize across products, then read committed usage after acquiring the account lock.
  perform 1 from public.abdel_profiles where id = new.user_id for update;
  new.created_at := clock_timestamp();
  select used into used_today from abdel_private.daily_reservation_units(new.user_id, new.created_at);
  if used_today >= 5 then
    raise exception 'You have reached your daily reservation limit of 5 units. You may reserve again tomorrow.';
  elsif used_today + new.quantity > 5 then
    raise exception 'Quantity exceeds your daily allowance. Units remaining today: %.', 5-used_today;
  end if;
  return new;
end;
$$;
revoke execute on function abdel_private.enforce_reservation_submission_limit() from public, anon, authenticated;

-- Keep the independent pickup-date, penalty and stock checks unchanged.
drop trigger if exists abdel_enforce_submission_limit on public.abdel_reservations;
create trigger abdel_enforce_submission_limit before insert on public.abdel_reservations
for each row execute function abdel_private.enforce_reservation_submission_limit();

commit;
