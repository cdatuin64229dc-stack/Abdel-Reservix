begin;
alter table public.abdel_inquiries add column photo text check (photo is null or (length(photo)<=350000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'));
alter table public.abdel_inquiry_messages add column photo text check (photo is null or (length(photo)<=350000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'));

create function public.abdel_customer_reply(p_id text,p_message text,p_photo text) returns void
language plpgsql security definer set search_path='' as $$
declare customer public.abdel_profiles;
begin
  if p_photo is null then
    perform abdel_private.post_inquiry_message(p_id,p_message,false);
    return;
  end if;
  customer := abdel_private.actor();
  if char_length(btrim(coalesce(p_message,''))) > 1000 then raise exception 'Reply must be at most 1000 characters.'; end if;
  perform 1 from public.abdel_inquiries where id=p_id and user_id=customer.id for update;
  if not found then raise exception 'Enquiry not found.'; end if;
  perform abdel_private.hit_limit('inquiry_reply',30,3600);
  insert into public.abdel_inquiry_messages(inquiry_id,sender_id,sender_role,body,photo)
  values(p_id,customer.id,'customer',coalesce(nullif(btrim(p_message),''),'Photo attached'),p_photo);
end;
$$;

create function public.abdel_create_inquiry(p_subject text,p_question text,p_photo text) returns void
language plpgsql security definer set search_path='' as $$
declare customer public.abdel_profiles;
begin
  customer := abdel_private.actor();
  perform abdel_private.hit_limit('inquiry',10,3600);
  if p_subject is null or (p_subject <> 'General question / phone repair' and not exists(select 1 from public.abdel_products where name=p_subject and not archived)) then
    raise exception 'Choose a listed product or service.';
  end if;
  insert into public.abdel_inquiries(user_id,subject,question,photo)
  values(customer.id,p_subject,coalesce(nullif(btrim(p_question),''),'Photo attached'),p_photo);
end;
$$;

do $$
declare definition text;
begin
  definition := pg_get_functiondef('public.abdel_inquiries(boolean)'::regprocedure);
  if strpos(definition,'''body'',m.body')=0 then raise exception 'Enquiry projection differs'; end if;
  execute replace(definition,'''body'',m.body','''body'',m.body,''photo'',m.photo');
end;
$$;
revoke execute on function public.abdel_customer_reply(text,text,text),public.abdel_create_inquiry(text,text,text) from public,anon,authenticated;
grant execute on function public.abdel_customer_reply(text,text,text),public.abdel_create_inquiry(text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
