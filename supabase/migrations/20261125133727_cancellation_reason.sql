begin;
alter table public.abdel_reservations add column cancellation_reason text
  check (cancellation_reason is null or char_length(btrim(cancellation_reason)) between 1 and 500);

create function abdel_private.require_cancellation_reason() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.status='Cancelled' and old.status is distinct from new.status
     and auth.uid() is not null and not abdel_private.is_owner()
     and nullif(btrim(new.cancellation_reason),'') is null then
    raise exception 'Enter a reason before cancelling the reservation.';
  end if;
  return new;
end;
$$;
create trigger abdel_require_cancellation_reason before update of status on public.abdel_reservations
for each row execute function abdel_private.require_cancellation_reason();

create function public.abdel_cancel_reservation(p_id text,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare v_actor public.abdel_profiles;
begin
  v_actor := abdel_private.actor();
  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception 'Enter a cancellation reason between 1 and 500 characters.';
  end if;
  update public.abdel_reservations set status='Cancelled',cancellation_reason=btrim(p_reason)
  where id=p_id and user_id=v_actor.id and status in ('Pending','Approved');
  if not found then raise exception 'This reservation is no longer available to cancel.'; end if;
end;
$$;
revoke execute on function abdel_private.require_cancellation_reason() from public,anon,authenticated;
revoke execute on function public.abdel_cancel_reservation(text,text) from public,anon,authenticated;
grant execute on function public.abdel_cancel_reservation(text,text) to authenticated;
notify pgrst,'reload schema';
commit;
