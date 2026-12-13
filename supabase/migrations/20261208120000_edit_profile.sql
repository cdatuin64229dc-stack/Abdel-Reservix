create function public.abdel_update_profile(p_name text,p_phone text)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform abdel_private.actor(false);
  if p_name is null or char_length(btrim(p_name)) not between 2 and 80
     or p_phone is null or btrim(p_phone) !~ '^[0-9]{11}$' then
    raise exception 'Enter a name of 2–80 characters and an 11-digit mobile number.';
  end if;
  update public.abdel_profiles set name=btrim(p_name),phone=btrim(p_phone) where id=auth.uid();
end;
$$;
revoke execute on function public.abdel_update_profile(text,text) from public,anon;
grant execute on function public.abdel_update_profile(text,text) to authenticated;
notify pgrst,'reload schema';