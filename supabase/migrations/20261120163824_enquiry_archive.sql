begin;
alter table public.abdel_inquiries add column archived_at timestamptz;
alter table public.abdel_inquiries add column last_activity_at timestamptz not null default now();
update public.abdel_inquiries q set last_activity_at=greatest(q.created_at,coalesce((select max(m.created_at) from public.abdel_inquiry_messages m where m.inquiry_id=q.id),q.created_at));
create index abdel_inquiries_recent_activity on public.abdel_inquiries(last_activity_at desc,id desc);
create or replace function public.abdel_archive_inquiry(p_id text,p_archived boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 perform abdel_private.actor(true,true);
 if p_archived is null then raise exception 'VALIDATION: Choose Archive or Unarchive.';end if;
 perform 1 from public.abdel_inquiries where id=p_id for update;
 if not found then raise exception 'NOT_FOUND: Enquiry not found.';end if;
 update public.abdel_inquiries set archived_at=case when p_archived then coalesce(archived_at,now()) else null end where id=p_id;
end;
$$;
create or replace function abdel_private.inquiry_message_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare v_inquiry public.abdel_inquiries;
begin
 update public.abdel_inquiries set last_activity_at=clock_timestamp(),archived_at=case when new.sender_role='customer' then null else archived_at end where id=new.inquiry_id returning * into v_inquiry;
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
create or replace function public.abdel_inquiries(p_admin boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor public.abdel_profiles;v_rows jsonb;
begin
 v_actor:=abdel_private.actor(p_admin,p_admin);
 select coalesce(jsonb_agg(to_jsonb(q)-'user_id'||jsonb_build_object('name',p.name,'contact',p.phone,'email',u.email,
 'messages',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'sender_role',m.sender_role,'body',m.body,'legacy',m.legacy,'created_at',m.created_at) order by m.id) from public.abdel_inquiry_messages m where m.inquiry_id=q.id),'[]'::jsonb),
 'needs_reply',coalesce((select m.sender_role='customer' from public.abdel_inquiry_messages m where m.inquiry_id=q.id order by m.id desc limit 1),q.reply='')) order by q.last_activity_at desc,q.id desc),'[]'::jsonb) into v_rows
 from public.abdel_inquiries q join public.abdel_profiles p on p.id=q.user_id join auth.users u on u.id=q.user_id where p_admin or q.user_id=v_actor.id;
 return v_rows;
end;
$$;
revoke execute on function public.abdel_archive_inquiry(text,boolean) from public,anon,authenticated;
grant execute on function public.abdel_archive_inquiry(text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
