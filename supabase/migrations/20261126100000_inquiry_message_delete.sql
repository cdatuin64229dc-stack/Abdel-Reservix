alter table public.abdel_inquiries add column deleted_at timestamptz;
alter table public.abdel_inquiry_messages add column deleted_at timestamptz;

create function public.abdel_chat_delete(p_inquiry text,p_message bigint)
returns void language plpgsql security definer set search_path='' as $$
declare actor public.abdel_profiles;
begin
  actor := abdel_private.actor();
  if p_message is null then
    update public.abdel_inquiries set question='Message deleted', photo=null, attachment_path=null,
      deleted_at=coalesce(deleted_at,now())
    where id=p_inquiry and user_id=actor.id;
  else
    update public.abdel_inquiry_messages set body='Message deleted', photo=null, attachment_path=null,
      deleted_at=coalesce(deleted_at,now())
    where id=p_message and inquiry_id=p_inquiry and sender_id=actor.id;
  end if;
  if not found then raise exception 'You can only delete your own messages.'; end if;
end;
$$;

revoke execute on function public.abdel_chat_delete(text,bigint) from public,anon,authenticated;
grant execute on function public.abdel_chat_delete(text,bigint) to authenticated;

do $$
declare definition text;
begin
  definition := pg_get_functiondef('public.abdel_inquiries(boolean)'::regprocedure);
  if strpos(definition,'''attachment_path'',m.attachment_path')=0 or strpos(definition,'''name'',p.name')=0 then
    raise exception 'Unexpected Inquiry projection';
  end if;
  definition := replace(definition,'''attachment_path'',m.attachment_path',
    '''attachment_path'',m.attachment_path,''deleted_at'',m.deleted_at,''can_delete'',coalesce(m.sender_id=v_actor.id,false)');
  definition := replace(definition,'''name'',p.name','''can_delete'',q.user_id=v_actor.id,''name'',p.name');
  execute definition;
end;
$$;
notify pgrst,'reload schema';