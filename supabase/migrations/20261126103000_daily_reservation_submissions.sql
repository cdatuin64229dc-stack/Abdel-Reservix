create index if not exists abdel_reservation_user_created on public.abdel_reservations(user_id,created_at);

create function abdel_private.reservation_day(p_at timestamptz)
returns table(day_start timestamptz, reset_at timestamptz)
language sql stable set search_path='' as $$
  select d::timestamp at time zone 'Asia/Manila', (d+1)::timestamp at time zone 'Asia/Manila'
  from (select (p_at at time zone 'Asia/Manila')::date as d) local_day;
$$;

create function abdel_private.enforce_reservation_submission_limit()
returns trigger language plpgsql security definer set search_path='' as $$
declare bounds record;
begin
  perform 1 from public.abdel_profiles where id=new.user_id for update;
  new.created_at := clock_timestamp();
  select * into bounds from abdel_private.reservation_day(new.created_at);
  if (select count(*) from public.abdel_reservations r where r.user_id=new.user_id
      and r.created_at>=bounds.day_start and r.created_at<bounds.reset_at)>=5 then
    raise exception 'You have reached your daily limit of 5 reservations. Cancelled reservations are included in your daily limit. You may submit another reservation tomorrow.';
  end if;
  return new;
end;
$$;

create trigger abdel_enforce_submission_limit before insert on public.abdel_reservations
for each row execute function abdel_private.enforce_reservation_submission_limit();

create function public.abdel_reservation_allowance() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor public.abdel_profiles; bounds record; used integer;
begin
  actor := abdel_private.actor(false,false);
  select * into bounds from abdel_private.reservation_day(statement_timestamp());
  select count(*) into used from public.abdel_reservations r where r.user_id=actor.id
    and r.created_at>=bounds.day_start and r.created_at<bounds.reset_at;
  return jsonb_build_object('used',used,'limit',5,'remaining',greatest(0,5-used),'reset_at',bounds.reset_at);
end;
$$;

do $$
declare definition text;
begin
  definition := pg_get_functiondef('public.abdel_reservations(boolean)'::regprocedure);
  if strpos(definition,'''unitPrice'',r.unit_price')=0 then raise exception 'Unexpected reservation projection'; end if;
  execute replace(definition,'''unitPrice'',r.unit_price',
    '''customerId'',case when p_admin then r.user_id end,''unitPrice'',r.unit_price');
end;
$$;

revoke execute on function abdel_private.reservation_day(timestamptz),abdel_private.enforce_reservation_submission_limit(),public.abdel_reservation_allowance() from public,anon,authenticated;
grant execute on function public.abdel_reservation_allowance() to authenticated;
notify pgrst,'reload schema';