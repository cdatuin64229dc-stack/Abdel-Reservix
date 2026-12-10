alter table public.abdel_store_settings add column pickup_advance_days integer not null default 3
  check (pickup_advance_days between 0 and 90);

create function public.abdel_pickup_window() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('days',days,'today',today,'latest',today+days)
  from (select (statement_timestamp() at time zone 'Asia/Manila')::date today,
    coalesce((select pickup_advance_days from public.abdel_store_settings where id=1),3) days) w;
$$;

create function public.abdel_set_pickup_window(p_days integer) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform abdel_private.actor(true,true);
  if p_days is null or p_days not between 0 and 90 then
    raise exception 'Enter a whole number from 0 to 90.';
  end if;
  update public.abdel_store_settings set pickup_advance_days=p_days where id=1;
end;
$$;

create function abdel_private.enforce_pickup_window() returns trigger
language plpgsql security definer set search_path='' as $$
declare bounds jsonb := public.abdel_pickup_window();
begin
  if new.pickup is null or new.pickup not between (bounds->>'today')::date and (bounds->>'latest')::date then
    raise exception 'Choose a pickup date from % through % (Philippine time).',bounds->>'today',bounds->>'latest';
  end if;
  return new;
end;
$$;
create trigger abdel_pickup_window_guard before insert on public.abdel_reservations
for each row execute function abdel_private.enforce_pickup_window();

revoke execute on function abdel_private.enforce_pickup_window(),public.abdel_pickup_window(),public.abdel_set_pickup_window(integer) from public,anon,authenticated;
grant execute on function public.abdel_pickup_window(),public.abdel_set_pickup_window(integer) to authenticated;
notify pgrst,'reload schema';
