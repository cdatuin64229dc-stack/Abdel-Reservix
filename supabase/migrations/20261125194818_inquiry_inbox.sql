begin;
alter table public.abdel_inquiries add column attachment_path text, add column replies_paused boolean not null default false;
alter table public.abdel_inquiry_messages add column attachment_path text;

create table public.abdel_chat_state (
  inquiry_id text references public.abdel_inquiries(id) on delete cascade,
  user_id uuid references public.abdel_profiles(id) on delete cascade,
  sender_role text not null check(sender_role in ('owner','customer')),
  delivered_at timestamptz,
  seen_at timestamptz,
  active_at timestamptz not null default now(),
  typing_until timestamptz,
  primary key(inquiry_id,user_id)
);
alter table public.abdel_chat_state enable row level security;
revoke all on public.abdel_chat_state from public,anon,authenticated;
grant select on public.abdel_chat_state to authenticated;
create policy abdel_chat_participant on public.abdel_chat_state for select to authenticated using (
  exists(select 1 from public.abdel_inquiries q where q.id=inquiry_id and (q.user_id=(select auth.uid()) or (select abdel_private.is_owner())))
);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('abdel-enquiry-photos','abdel-enquiry-photos',false,5242880,array['image/jpeg','image/png','image/webp']);
create policy abdel_chat_photo_upload on storage.objects for insert to authenticated with check (
  bucket_id='abdel-enquiry-photos'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.jpg$'
  and exists(select 1 from public.abdel_bootstrap() s where (s->'user'->>'verified')::boolean)
);
create policy abdel_chat_photo_read on storage.objects for select to authenticated using (
  bucket_id='abdel-enquiry-photos' and (
    (storage.foldername(name))[1]=(select auth.uid())::text
    or exists(select 1 from public.abdel_inquiries q where q.attachment_path=objects.name)
    or exists(select 1 from public.abdel_inquiry_messages m where m.attachment_path=objects.name)
  )
);
create index abdel_inquiry_attachment on public.abdel_inquiries(attachment_path) where attachment_path is not null;
create index abdel_message_attachment on public.abdel_inquiry_messages(attachment_path) where attachment_path is not null;

create function abdel_private.enforce_chat_pause() returns trigger language plpgsql set search_path='' as $$
begin
  if new.sender_role='customer' and exists(select 1 from public.abdel_inquiries where id=new.inquiry_id and replies_paused) then
    raise exception 'The store has paused customer replies in this conversation.';
  end if;
  return new;
end;
$$;
create trigger abdel_enforce_chat_pause before insert on public.abdel_inquiry_messages
for each row execute function abdel_private.enforce_chat_pause();

create function public.abdel_chat_pause(p_id text,p_pause boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform abdel_private.actor(true,true);
  update public.abdel_inquiries set replies_paused=p_pause where id=p_id;
  if not found then raise exception 'Enquiry not found.'; end if;
end;
$$;

create function public.abdel_chat_send(p_id text,p_subject text,p_body text,p_attachment text) returns text
language plpgsql security definer set search_path='' as $$
declare actor public.abdel_profiles; thread public.abdel_inquiries; body_text text;
begin
  actor:=abdel_private.actor();
  body_text:=btrim(coalesce(p_body,''));
  if length(body_text)>1000 or (body_text='' and p_attachment is null) then
    raise exception 'Enter a message up to 1000 characters or attach a photo.';
  end if;
  if p_attachment is not null then
    if split_part(p_attachment,'/',1)<>actor.id::text
      or not exists(select 1 from storage.objects o where o.bucket_id='abdel-enquiry-photos' and o.name=p_attachment
        and o.metadata->>'mimetype'='image/jpeg' and (o.metadata->>'size')::bigint between 1 and 5242880) then
      raise exception 'Photo upload was not found or was rejected.';
    end if;
  end if;
  perform abdel_private.hit_limit('chat_message',30,3600);
  if p_attachment is not null then perform abdel_private.hit_limit('chat_photo',12,3600); end if;
  if p_id is null then
    perform abdel_private.hit_limit('inquiry',10,3600);
    if p_subject is null or (p_subject <> 'General question / phone repair' and not exists(select 1 from public.abdel_products where name=p_subject and not archived)) then
      raise exception 'Choose a listed product or service.';
    end if;
    insert into public.abdel_inquiries(user_id,subject,question,attachment_path)
      values(actor.id,p_subject,coalesce(nullif(body_text,''),'Photo attached'),p_attachment)
      returning id into p_id;
    insert into public.abdel_notifications(user_id,title,message)
      select p.id,'New customer enquiry','A customer asked about: '||p_subject from public.abdel_profiles p where p.role='owner' and p.id<>actor.id;
  else
    select * into thread from public.abdel_inquiries where id=p_id for update;
    if not found or (actor.role<>'owner' and thread.user_id<>actor.id) then raise exception 'Enquiry not found.'; end if;
    insert into public.abdel_inquiry_messages(inquiry_id,sender_id,sender_role,body,attachment_path)
      values(p_id,actor.id,actor.role,coalesce(nullif(body_text,''),'Photo attached'),p_attachment);
  end if;
  return p_id;
end;
$$;

create function public.abdel_chat_ack(p_id text,p_seen boolean,p_typing boolean,p_active boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor public.abdel_profiles; thread public.abdel_inquiries; received timestamptz;
begin
  actor:=abdel_private.actor();
  select * into thread from public.abdel_inquiries where id=p_id;
  if not found or (actor.role<>'owner' and thread.user_id<>actor.id) then raise exception 'Enquiry not found.'; end if;
  select max(created_at) into received from public.abdel_inquiry_messages where inquiry_id=p_id and sender_role<>actor.role;
  if actor.role='owner' then received:=greatest(received,thread.created_at); end if;
  insert into public.abdel_chat_state(inquiry_id,user_id,sender_role,delivered_at,seen_at,active_at,typing_until)
    values(p_id,actor.id,actor.role,received,case when p_seen then received end,
      case when p_active then clock_timestamp() else '-infinity'::timestamptz end,
      case when p_typing then clock_timestamp()+interval '5 seconds' end)
  on conflict(inquiry_id,user_id) do update set
    sender_role=excluded.sender_role,
    delivered_at=greatest(public.abdel_chat_state.delivered_at,excluded.delivered_at),
    seen_at=greatest(public.abdel_chat_state.seen_at,excluded.seen_at),
    active_at=case when p_active then excluded.active_at else public.abdel_chat_state.active_at end,
    typing_until=case when p_active then excluded.typing_until else public.abdel_chat_state.typing_until end
  where p_active or excluded.delivered_at>public.abdel_chat_state.delivered_at
    or (excluded.delivered_at is not null and public.abdel_chat_state.delivered_at is null)
    or excluded.seen_at>public.abdel_chat_state.seen_at
    or (excluded.seen_at is not null and public.abdel_chat_state.seen_at is null);
end;
$$;

do $$
declare definition text;
begin
  definition := pg_get_functiondef('public.abdel_inquiries(boolean)'::regprocedure);
  if strpos(definition,'''photo'',m.photo')=0 then raise exception 'Enquiry projection differs'; end if;
  execute replace(definition,'''photo'',m.photo','''photo'',m.photo,''attachment_path'',m.attachment_path');
end;
$$;
revoke execute on function abdel_private.enforce_chat_pause() from public,anon,authenticated;
revoke execute on function public.abdel_chat_send(text,text,text,text),public.abdel_chat_ack(text,boolean,boolean,boolean),public.abdel_chat_pause(text,boolean) from public,anon,authenticated;
grant execute on function public.abdel_chat_send(text,text,text,text),public.abdel_chat_ack(text,boolean,boolean,boolean),public.abdel_chat_pause(text,boolean) to authenticated;
alter publication supabase_realtime add table public.abdel_inquiries,public.abdel_inquiry_messages,public.abdel_chat_state;
notify pgrst,'reload schema';
commit;
