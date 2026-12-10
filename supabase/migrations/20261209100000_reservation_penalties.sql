begin;
create table abdel_private.reservation_penalty_events (
 id bigint generated always as identity primary key,
 customer_id uuid not null,
 reservation_id text,
 action text not null,
 status text,
 reason text not null,
 expires_at timestamptz,
 actor_id uuid,
 created_at timestamptz not null default clock_timestamp(),
 corrects bigint unique references abdel_private.reservation_penalty_events(id)
);
create unique index abdel_no_show_once on abdel_private.reservation_penalty_events(reservation_id)
 where action='No-show';
create index abdel_penalty_customer on abdel_private.reservation_penalty_events(customer_id,id desc);
alter table abdel_private.reservation_penalty_events enable row level security;
revoke all on abdel_private.reservation_penalty_events from public,anon,authenticated;

create function abdel_private.penalty_state(p_customer uuid) returns jsonb
language sql volatile set search_path='' as $$
 select jsonb_build_object(
 'status', case when e.expires_at<=clock_timestamp() then 'Active' else coalesce(e.status,'Active') end,
 'expires_at',case when e.expires_at>clock_timestamp() then e.expires_at end,
 'reason',case when e.status<>'Active' and (e.expires_at is null or e.expires_at>clock_timestamp()) then e.reason end,
 'violations',v.total,'review',v.total>=4)
 from (select count(*) total from abdel_private.reservation_penalty_events n
 where n.customer_id=p_customer and n.action='No-show'
 and not exists(select 1 from abdel_private.reservation_penalty_events c where c.corrects=n.id)) v
 left join lateral (select status,expires_at,reason from abdel_private.reservation_penalty_events
 where customer_id=p_customer and status is not null order by id desc limit 1) e on true;
$$;

create function abdel_private.record_penalty(p_customer uuid,p_reservation text,p_action text,
 p_status text,p_reason text,p_expires timestamptz,p_actor uuid,p_corrects bigint default null)
returns void language plpgsql set search_path='' as $$
begin
 insert into abdel_private.reservation_penalty_events(customer_id,reservation_id,action,status,reason,expires_at,actor_id,corrects)
 values(p_customer,p_reservation,p_action,p_status,p_reason,p_expires,p_actor,p_corrects);
 insert into public.abdel_notifications(user_id,title,message,reservation_id)
 values(p_customer,'Reservation privileges: '||p_action,
 p_reason||case when p_expires is null then '' else
 ' Ends '||to_char(p_expires at time zone 'Asia/Manila','YYYY-MM-DD HH12:MI AM')||' Philippine time.' end,p_reservation);
end;
$$;

create or replace function abdel_private.expire_missed_pickups() returns integer
language plpgsql set search_path='' as $$
declare customer_key uuid; booking record; violations integer; penalty text; deadline timestamptz;
 total integer := 0; current_state jsonb; explanation text;
begin
 for customer_key in select distinct user_id from public.abdel_reservations
 where status in ('Pending','Approved') and pickup<(clock_timestamp() at time zone 'Asia/Manila')::date order by user_id
 loop
  perform 1 from public.abdel_profiles where id=customer_key for update skip locked;
  if not found then continue; end if;
  for booking in select id,status from public.abdel_reservations
   where user_id=customer_key and status in ('Pending','Approved')
   and pickup<(clock_timestamp() at time zone 'Asia/Manila')::date order by pickup,id for update skip locked
  loop
   update public.abdel_reservations set status='Cancelled',cancellation_reason=
    case when booking.status='Approved' then 'Failed to Collect '||chr(8211)||' No-Show'
    else 'Automatically cancelled because the pickup date passed.' end where id=booking.id;
   total:=total+1;
   if booking.status<>'Approved' then continue; end if;
   current_state:=abdel_private.penalty_state(customer_key);
   violations:=(current_state->>'violations')::integer+1;
   penalty:=case when violations=1 then 'Warned' else 'Temporarily Restricted' end;
   deadline:=case when violations=2 then clock_timestamp()+interval '72 hours'
     when violations>=3 then clock_timestamp()+interval '168 hours' end;
   explanation:=case when violations=1 then
    'You failed to collect your approved reservation before the pickup deadline. Repeated failure to collect reserved items may result in temporary reservation restrictions.'
    when violations=2 then 'Your reservation privileges have been temporarily restricted for 3 days due to repeated uncollected reservations.'
    when violations=3 then 'Your reservation privileges have been temporarily restricted for 7 days due to repeated uncollected reservations.'
    else 'Your uncollected reservation was flagged for administrator review. Your reservation privileges are restricted for 7 days.' end;
   if current_state->>'status'='Suspended' or
     (current_state->>'status'='Temporarily Restricted' and
       (deadline is null or (current_state->>'expires_at')::timestamptz>deadline)) then
     penalty:=null; deadline:=null;
     explanation:='Another approved reservation expired without pickup. Your existing reservation penalty still applies.';
   end if;
   perform abdel_private.record_penalty(customer_key,booking.id,'No-show',penalty,explanation,deadline,null);
  end loop;
 end loop;
 return total;
end;
$$;

create function abdel_private.guard_penalized_reservation() returns trigger
language plpgsql security definer set search_path='' as $$
declare state jsonb;
begin
 perform 1 from public.abdel_profiles where id=new.user_id for update;
 state:=abdel_private.penalty_state(new.user_id);
 if state->>'status' in ('Suspended','Temporarily Restricted') then
  raise exception 'Reservation privileges are %. %',lower(state->>'status'),state->>'reason';
 end if;
 return new;
end;
$$;
create trigger abdel_reservation_penalty_guard before insert on public.abdel_reservations
for each row execute function abdel_private.guard_penalized_reservation();

create function abdel_private.guard_late_pickup() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status='Approved' and new.status<>old.status
 and old.pickup<(clock_timestamp() at time zone 'Asia/Manila')::date
 and not (new.status='Cancelled' and new.cancellation_reason is not distinct from
  ('Failed to Collect '||chr(8211)||' No-Show')) then
  raise exception 'The pickup deadline has passed. The reservation will be cancelled automatically.';
 end if;
 return new;
end;
$$;
create trigger abdel_reservation_late_pickup before update of status on public.abdel_reservations
for each row execute function abdel_private.guard_late_pickup();

create or replace function public.abdel_cancel_reservation(p_id text,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare actor public.abdel_profiles;
begin
 actor:=abdel_private.actor();
 if coalesce(char_length(btrim(p_reason)),0) not between 1 and 500 then
   raise exception 'Enter a cancellation reason between 1 and 500 characters.';
 end if;
 update public.abdel_reservations set status='Cancelled',cancellation_reason=btrim(p_reason)
 where id=p_id and user_id=actor.id and status in ('Pending','Approved')
 and pickup >= (clock_timestamp() at time zone 'Asia/Manila')::date;
 if not found then raise exception 'This reservation is no longer available to cancel.'; end if;
end;
$$;

create function public.abdel_my_reservation_penalty() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.abdel_profiles;
begin
 actor:=abdel_private.actor(false,false);
 return abdel_private.penalty_state(actor.id);
end;
$$;

create function public.abdel_customer_penalties() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform abdel_private.actor(true,true);
 return (select coalesce(jsonb_agg(jsonb_build_object(
  'id',p.id,'name',p.name,'email',u.email,'phone',p.phone,'total',r.total,
  'collected',r.collected,'cancelled',r.cancelled,'penalty',abdel_private.penalty_state(p.id)) order by p.name,p.id),'[]')
 from public.abdel_profiles p join auth.users u on u.id=p.id
 left join (select user_id,count(*) total,count(*) filter(where status='Collected') collected,
 count(*) filter(where status='Cancelled') cancelled from public.abdel_reservations group by user_id) r on r.user_id=p.id);
end;
$$;

create function public.abdel_customer_penalty_history(p_customer uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform abdel_private.actor(true,true);
 return jsonb_build_object(
 'reservations',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'product',p.name,'pickup',r.pickup,
 'status',r.status,'quantity',r.quantity,'reason',r.cancellation_reason) order by r.created_at desc),'[]')
 from public.abdel_reservations r join public.abdel_products p on p.id=r.item where r.user_id=p_customer),
 'events',(select coalesce(jsonb_agg(to_jsonb(e)||jsonb_build_object('corrected',exists(
 select 1 from abdel_private.reservation_penalty_events c where c.corrects=e.id)) order by e.id desc),'[]')
 from abdel_private.reservation_penalty_events e where e.customer_id=p_customer));
end;
$$;

create function public.abdel_manage_customer_penalty(p_customer uuid,p_action text,p_reason text,
 p_days integer default null,p_violation bigint default null) returns void
language plpgsql security definer set search_path='' as $$
declare actor public.abdel_profiles; target abdel_private.reservation_penalty_events;
 current_state jsonb; next_status text; deadline timestamptz;
begin
 actor:=abdel_private.actor(true,true);
 if coalesce(char_length(btrim(p_reason)),0) not between 1 and 500 then raise exception 'Enter a reason.'; end if;
 perform 1 from public.abdel_profiles where id=p_customer for update;
 if not found then raise exception 'Customer not found.'; end if;
 current_state:=abdel_private.penalty_state(p_customer);
 case p_action
 when 'Warning' then
  if current_state->>'status' in ('Active','Warned') then next_status:='Warned'; end if;
 when 'Restriction' then
  if current_state->>'status'='Suspended' then raise exception 'Reinstate this customer before restricting them.'; end if;
  if p_days is null or p_days not between 1 and 365 then raise exception 'Enter 1 to 365 days.'; end if;
  next_status:='Temporarily Restricted'; deadline:=clock_timestamp()+p_days*interval '24 hours';
 when 'Suspension' then next_status:='Suspended';
 when 'Restriction removed' then
  if current_state->>'status'<>'Temporarily Restricted' then raise exception 'No active restriction.'; end if;
  next_status:='Active';
 when 'Reinstatement' then
  if current_state->>'status'<>'Suspended' then raise exception 'No active suspension.'; end if;
  next_status:='Active';
 when 'Violation corrected' then
  select * into target from abdel_private.reservation_penalty_events
   where id=p_violation and customer_id=p_customer and action='No-show';
  if not found or exists(select 1 from abdel_private.reservation_penalty_events where corrects=p_violation) then
   raise exception 'This violation cannot be corrected.';
  end if;
  if target.id=(select max(id) from abdel_private.reservation_penalty_events where customer_id=p_customer and status is not null) then
    next_status:='Active';
  end if;
 else raise exception 'Unknown penalty action.';
 end case;
 perform abdel_private.record_penalty(p_customer,target.reservation_id,p_action,next_status,btrim(p_reason),
   deadline,actor.id,target.id);
end;
$$;

revoke execute on function public.abdel_my_reservation_penalty(),public.abdel_customer_penalties(),
 public.abdel_customer_penalty_history(uuid),public.abdel_manage_customer_penalty(uuid,text,text,integer,bigint)
 from public,anon,authenticated;
grant execute on function public.abdel_my_reservation_penalty(),public.abdel_customer_penalties(),
 public.abdel_customer_penalty_history(uuid),public.abdel_manage_customer_penalty(uuid,text,text,integer,bigint)
 to authenticated;
revoke execute on function abdel_private.penalty_state(uuid),abdel_private.record_penalty(uuid,text,text,text,text,timestamptz,uuid,bigint),
 abdel_private.guard_penalized_reservation(),abdel_private.guard_late_pickup() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
