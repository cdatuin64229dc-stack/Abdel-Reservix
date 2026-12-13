begin;
create table public.abdel_inquiry_messages(
 id bigint generated always as identity primary key,
 inquiry_id text not null references public.abdel_inquiries(id) on delete cascade,
 sender_id uuid references public.abdel_profiles(id) on delete set null,
 sender_role text not null check(sender_role in ('customer','owner')),
 body text not null check(char_length(btrim(body)) between 1 and 1000),
 legacy boolean not null default false,
 created_at timestamptz not null default now()
);
create index abdel_messages_inquiry_order on public.abdel_inquiry_messages(inquiry_id,id);
alter table public.abdel_inquiry_messages enable row level security;
revoke all on public.abdel_inquiry_messages from public,anon,authenticated;
grant select on public.abdel_inquiry_messages to authenticated;
create policy abdel_message_participants on public.abdel_inquiry_messages for select to authenticated using(
 exists(select 1 from public.abdel_inquiries q where q.id=inquiry_id and (q.user_id=(select auth.uid()) or (select abdel_private.is_owner())))
);
insert into public.abdel_inquiry_messages(inquiry_id,sender_role,body,legacy,created_at)
 select id,'owner',reply,true,created_at from public.abdel_inquiries where btrim(reply)<>'';
create or replace function abdel_private.inquiry_activity() returns trigger language plpgsql security definer set search_path='' as $$
begin
 return new;
end;
$$;
create or replace function abdel_private.inquiry_message_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare v_inquiry public.abdel_inquiries;
begin
 select * into v_inquiry from public.abdel_inquiries where id=new.inquiry_id;
 if new.sender_role='owner' then
   update public.abdel_inquiries set reply=new.body where id=new.inquiry_id;
   insert into public.abdel_notifications(user_id,title,message) values(v_inquiry.user_id,'Reply to your enquiry','The store replied to your question: '||v_inquiry.subject||'. Open My enquiries to read it.');
 else
   insert into public.abdel_notifications(user_id,title,message)
   select p.id,'Customer replied to an enquiry','A customer sent a follow-up about: '||v_inquiry.subject||'. Open Customer enquiries to read it.' from public.abdel_profiles p where p.role='owner' and p.id is distinct from new.sender_id;
 end if;
 return new;
end;
$$;
create trigger abdel_inquiry_message_activity after insert on public.abdel_inquiry_messages for each row execute function abdel_private.inquiry_message_activity();
create or replace function abdel_private.post_inquiry_message(p_id text,p_message text,p_owner boolean) returns void language plpgsql security definer set search_path='' as $$
declare v_actor public.abdel_profiles;v_inquiry public.abdel_inquiries;
begin
 v_actor:=abdel_private.actor(true,p_owner);
 if p_message is null or char_length(btrim(p_message)) not between 1 and 1000 then raise exception 'VALIDATION: Enter a reply up to 1000 characters.';end if;
 select * into v_inquiry from public.abdel_inquiries where id=p_id for update;
 if not found or (not p_owner and v_inquiry.user_id<>v_actor.id) then raise exception 'NOT_FOUND: Enquiry not found.';end if;
 if not p_owner then perform abdel_private.hit_limit('inquiry_reply',30,3600);end if;
 insert into public.abdel_inquiry_messages(inquiry_id,sender_id,sender_role,body) values(p_id,v_actor.id,case when p_owner then 'owner' else 'customer' end,btrim(p_message));
end;
$$;
create or replace function public.abdel_reply(p_id text,p_reply text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform abdel_private.post_inquiry_message(p_id,p_reply,true);
end;
$$;
create or replace function public.abdel_customer_reply(p_id text,p_message text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform abdel_private.post_inquiry_message(p_id,p_message,false);
end;
$$;
create or replace function public.abdel_inquiries(p_admin boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor public.abdel_profiles;v_rows jsonb;
begin
 v_actor:=abdel_private.actor(p_admin,p_admin);
 select coalesce(jsonb_agg(to_jsonb(q)-'user_id'||jsonb_build_object('name',p.name,'contact',p.phone,'email',u.email,
 'messages',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'sender_role',m.sender_role,'body',m.body,'legacy',m.legacy,'created_at',m.created_at) order by m.id) from public.abdel_inquiry_messages m where m.inquiry_id=q.id),'[]'::jsonb),
 'needs_reply',coalesce((select m.sender_role='customer' from public.abdel_inquiry_messages m where m.inquiry_id=q.id order by m.id desc limit 1),q.reply='')) order by q.created_at desc,q.id desc),'[]'::jsonb) into v_rows
 from public.abdel_inquiries q join public.abdel_profiles p on p.id=q.user_id join auth.users u on u.id=q.user_id where p_admin or q.user_id=v_actor.id;
 return v_rows;
end;
$$;
revoke execute on function abdel_private.inquiry_message_activity(),abdel_private.post_inquiry_message(text,text,boolean) from public,anon,authenticated;
revoke execute on function public.abdel_customer_reply(text,text) from public,anon,authenticated;
grant execute on function public.abdel_customer_reply(text,text) to authenticated;
notify pgrst,'reload schema';
commit;
