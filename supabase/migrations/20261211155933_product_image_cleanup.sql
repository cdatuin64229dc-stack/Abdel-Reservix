begin;

-- Older baseline projects do not have the hosted catalog's image column yet.
alter table public.abdel_products add column if not exists image_path text not null default '';

create table abdel_private.product_image_cleanup (
  path text primary key,
  due_at timestamptz not null,
  retired boolean not null default false,
  lease uuid,
  failures integer not null default 0,
  last_error text,
  completed_at timestamptz
);
revoke all on abdel_private.product_image_cleanup from public, anon, authenticated;
create index product_image_cleanup_due on abdel_private.product_image_cleanup (due_at)
  where completed_at is null;
create index if not exists abdel_products_image_path_idx on public.abdel_products (image_path);

create function abdel_private.is_managed_product_image(p_path text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_path ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$', false);
$$;

create function abdel_private.product_image_lock_key(p_path text)
returns bigint language sql immutable set search_path = '' as $$
  select pg_catalog.hashtextextended('abdel-product-images/' || p_path, 0);
$$;

create function public.abdel_register_product_image(p_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform abdel_private.actor(true, true);
  if not abdel_private.is_managed_product_image(p_path)
    or split_part(p_path, '/', 1) <> auth.uid()::text then
    raise exception 'VALIDATION: Invalid product photo path.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(abdel_private.product_image_lock_key(p_path));
  if exists (select 1 from storage.objects where bucket_id = 'abdel-product-images' and name = p_path) then
    raise exception 'VALIDATION: This product photo path is already in use.';
  end if;
  insert into abdel_private.product_image_cleanup(path, due_at)
  values (p_path, now() + interval '1 hour')
  on conflict (path) do nothing;
  if not found then
    raise exception 'VALIDATION: This product photo path is already in use.';
  end if;
end;
$$;

create function public.abdel_abandon_product_image(p_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform abdel_private.actor(true, true);
  if not abdel_private.is_managed_product_image(p_path)
    or split_part(p_path, '/', 1) <> auth.uid()::text then
    raise exception 'VALIDATION: Invalid product photo path.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(abdel_private.product_image_lock_key(p_path));
  update abdel_private.product_image_cleanup
  set due_at = least(due_at, now())
  where path = p_path and not retired;
end;
$$;

create function abdel_private.product_image_upload_allowed(p_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not abdel_private.is_managed_product_image(p_path)
    or split_part(p_path, '/', 1) is distinct from auth.uid()::text then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(abdel_private.product_image_lock_key(p_path));
  return exists (
    select 1 from abdel_private.product_image_cleanup
    where path = p_path and not retired and due_at > now()
  );
end;
$$;

-- The existing permissive INSERT policy still requires a store owner.
create policy abdel_product_image_registered_upload on storage.objects
  as restrictive for insert to authenticated
  with check (bucket_id <> 'abdel-product-images' or abdel_private.product_image_upload_allowed(name));
create policy abdel_product_image_worker_delete on storage.objects
  as restrictive for delete to anon, authenticated
  using (bucket_id <> 'abdel-product-images');

create function abdel_private.track_product_image_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  old_path text := case when tg_op <> 'INSERT' then old.image_path end;
  new_path text := case when tg_op <> 'DELETE' then new.image_path end;
  image text;
begin
  if old_path is distinct from new_path then
    -- Serialize changes to a path with the cleanup worker, including shared photos.
    for image in select distinct path from unnest(array[old_path, new_path]) as paths(path)
      where abdel_private.is_managed_product_image(path) order by path
    loop
      perform pg_catalog.pg_advisory_xact_lock(abdel_private.product_image_lock_key(image));
    end loop;

    if abdel_private.is_managed_product_image(new_path) then
      if exists (select 1 from abdel_private.product_image_cleanup where path = new_path and retired)
        or not exists (select 1 from storage.objects where bucket_id = 'abdel-product-images' and name = new_path) then
        raise exception 'VALIDATION: Upload the product photo again.';
      end if;
      delete from abdel_private.product_image_cleanup where path = new_path;
    end if;

    if abdel_private.is_managed_product_image(old_path) then
      insert into abdel_private.product_image_cleanup(path, due_at)
      values (old_path, now())
      on conflict (path) do update set due_at = least(product_image_cleanup.due_at, excluded.due_at)
      where not product_image_cleanup.retired;
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger abdel_track_product_image_change
before insert or delete or update of image_path on public.abdel_products
for each row execute function abdel_private.track_product_image_change();

create function public.abdel_claim_product_image_cleanup()
returns table (image_path text, claim_token uuid)
language plpgsql security definer set search_path = '' as $$
declare
  candidate text;
  claimed integer := 0;
begin
  for candidate in
    select q.path from abdel_private.product_image_cleanup q
    where q.completed_at is null and q.due_at <= now()
    order by q.due_at, q.path limit 50
  loop
    exit when claimed >= 10;
    if not pg_catalog.pg_try_advisory_xact_lock(abdel_private.product_image_lock_key(candidate)) then
      continue;
    end if;
    if not exists (select 1 from abdel_private.product_image_cleanup q
      where q.path = candidate and q.completed_at is null and q.due_at <= now()) then
      continue;
    end if;
    if exists (select 1 from public.abdel_products p where p.image_path = candidate) then
      delete from abdel_private.product_image_cleanup q where q.path = candidate and not q.retired;
      continue;
    end if;

    -- Keep a tombstone even after deletion so retries cannot remove a reused key.
    return query update abdel_private.product_image_cleanup q
      set retired = true, lease = gen_random_uuid(), due_at = now() + interval '2 minutes'
      where q.path = candidate returning q.path, q.lease;
    claimed := claimed + 1;
  end loop;
end;
$$;

create function public.abdel_finish_product_image_cleanup(p_path text, p_claim uuid, p_error text)
returns void language sql security definer set search_path = '' as $$
  update abdel_private.product_image_cleanup
  set lease = null,
      completed_at = case when p_error is null then now() end,
      failures = failures + case when p_error is null then 0 else 1 end,
      last_error = left(p_error, 250),
      due_at = now() + least(failures + 1, 60) * interval '1 minute'
  where path = p_path and lease = p_claim and completed_at is null;
$$;

revoke all on function abdel_private.is_managed_product_image(text),
  abdel_private.product_image_lock_key(text), abdel_private.product_image_upload_allowed(text),
  abdel_private.track_product_image_change() from public, anon, authenticated;
grant execute on function abdel_private.product_image_upload_allowed(text) to authenticated;

revoke all on function public.abdel_register_product_image(text),
  public.abdel_abandon_product_image(text), public.abdel_claim_product_image_cleanup(),
  public.abdel_finish_product_image_cleanup(text, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.abdel_register_product_image(text),
  public.abdel_abandon_product_image(text) to authenticated;
grant execute on function public.abdel_claim_product_image_cleanup(),
  public.abdel_finish_product_image_cleanup(text, uuid, text) to service_role;

commit;
