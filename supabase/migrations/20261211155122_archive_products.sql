begin;

alter table public.abdel_products
  add column if not exists archived boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.abdel_products'::regclass
      and conname = 'abdel_archived_products_unavailable'
  ) then
    alter table public.abdel_products
      add constraint abdel_archived_products_unavailable check (not archived or not available);
  end if;
end;
$$;

create or replace function public.abdel_catalog()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object(
    'used', coalesce(r.used, 0), 'remaining', greatest(0, p.stock - coalesce(r.used, 0))
  ) order by p.id), '[]'::jsonb)
  from public.abdel_products p
  left join (
    select item, sum(quantity)::integer as used
    from public.abdel_reservations
    where status in ('Pending', 'Approved', 'Collected')
    group by item
  ) r on r.item = p.id
  where not p.archived;
$$;

create or replace function public.abdel_archive_product(p_id integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform abdel_private.actor(true, true);

  update public.abdel_products
  set archived = true, available = false
  where id = p_id;

  if not found then
    raise exception 'NOT_FOUND: Product not found.';
  end if;
end;
$$;

revoke all on function public.abdel_archive_product(integer) from public, anon, authenticated;
grant execute on function public.abdel_archive_product(integer) to authenticated;

commit;
