-- Run in your Supabase project's SQL Editor. Objects are prefixed to avoid
-- colliding with unrelated application tables. Existing catalog data is preserved.
begin;
create schema if not exists abdel_private;
revoke all on schema abdel_private from public, anon, authenticated;

create table if not exists public.abdel_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9() -]{7,20}$' and char_length(regexp_replace(phone, '\D', '', 'g')) >= 7),
  role text not null default 'customer' check (role in ('customer','owner')),
  created_at timestamptz not null default now()
);
create table if not exists public.abdel_products (
  id integer primary key,
  name text not null,
  category text not null,
  description text not null,
  price numeric(10,2) not null check (price > 0 and price <= 1000000),
  stock integer not null check (stock between 0 and 1000000),
  available boolean not null default true
);
create table if not exists public.abdel_reservations (
  id text primary key default ('AD-' || upper(replace(gen_random_uuid()::text,'-',''))),
  user_id uuid not null references public.abdel_profiles(id),
  item integer not null references public.abdel_products(id),
  customer text not null,
  phone text not null,
  quantity integer not null check (quantity between 1 and 10),
  pickup date not null,
  unit_price numeric(10,2) not null check (unit_price > 0),
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected','Cancelled','Collected')),
  created_at timestamptz not null default now()
);
create index if not exists abdel_reservations_user_status on public.abdel_reservations(user_id,status);
create index if not exists abdel_reservations_item_status on public.abdel_reservations(item,status);
create table if not exists public.abdel_inquiries (
  id text primary key default ('IQ-' || upper(replace(gen_random_uuid()::text,'-',''))),
  user_id uuid not null references public.abdel_profiles(id),
  subject text not null check (char_length(subject) between 1 and 100),
  question text not null check (char_length(btrim(question)) between 1 and 1000),
  reply text not null default '' check (char_length(reply) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists abdel_inquiries_user on public.abdel_inquiries(user_id);
create table if not exists abdel_private.rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  window_start bigint not null,
  hits integer not null default 1,
  primary key(user_id,action,window_start)
);

create or replace function abdel_private.create_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.abdel_profiles(id,name,phone,role)
  values(new.id,btrim(new.raw_user_meta_data->>'name'),btrim(new.raw_user_meta_data->>'phone'),'customer');
  return new;
end;
$$;
do $$ begin
  if not exists(select 1 from pg_trigger where tgname='abdel_profile_created' and tgrelid='auth.users'::regclass) then
    create trigger abdel_profile_created after insert on auth.users
    for each row execute function abdel_private.create_profile();
  end if;
end $$;

create or replace function abdel_private.actor(p_verified boolean default true,p_owner boolean default false)
returns public.abdel_profiles language plpgsql security definer set search_path = '' as $$
declare v public.abdel_profiles;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED: Sign in to continue.'; end if;
  select * into v from public.abdel_profiles where id=auth.uid();
  if not found then raise exception 'PROFILE_MISSING: Your store profile is missing. Contact the store owner.'; end if;
  if p_verified and not exists(select 1 from auth.users where id=v.id and email_confirmed_at is not null) then
    raise exception 'EMAIL_UNVERIFIED: Verify your email before making requests.';
  end if;
  if p_owner and v.role <> 'owner' then raise exception 'FORBIDDEN: Only the store owner can access this feature.'; end if;
  return v;
end;
$$;
create or replace function abdel_private.is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.abdel_profiles p join auth.users u on u.id=p.id
    where p.id=auth.uid() and p.role='owner' and u.email_confirmed_at is not null);
$$;
create or replace function abdel_private.hit_limit(p_action text,p_limit integer,p_seconds integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_hits integer; v_window bigint := floor(extract(epoch from now()) / p_seconds)::bigint;
begin
  insert into abdel_private.rate_limits(user_id,action,window_start,hits)
  values(auth.uid(),p_action,v_window,1)
  on conflict(user_id,action,window_start) do update set hits=abdel_private.rate_limits.hits+1
  returning hits into v_hits;
  if v_hits > p_limit then raise exception 'RATE_LIMIT: Too many requests. Please wait before trying again.'; end if;
  delete from abdel_private.rate_limits where window_start < v_window-48 and action=p_action;
end;
$$;

create or replace function public.abdel_catalog()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('used',coalesce(r.used,0),'remaining',greatest(0,p.stock-coalesce(r.used,0))) order by p.id),'[]'::jsonb)
  from public.abdel_products p left join
    (select item,sum(quantity)::integer used from public.abdel_reservations where status in ('Pending','Approved','Collected') group by item) r on r.item=p.id;
$$;
create or replace function public.abdel_bootstrap()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user jsonb := null; v_count integer := 0;
begin
  if auth.uid() is not null then
    select jsonb_build_object('id',p.id,'name',p.name,'phone',p.phone,'email',u.email,'role',p.role,'verified',u.email_confirmed_at is not null)
      into v_user from public.abdel_profiles p join auth.users u on u.id=p.id where p.id=auth.uid();
    if v_user is null then raise exception 'PROFILE_MISSING: Your store profile is missing. Contact the store owner.'; end if;
    select count(*) into v_count from public.abdel_reservations where user_id=auth.uid();
  end if;
  return jsonb_build_object('user',v_user,'products',public.abdel_catalog(),'bookingCount',v_count);
end;
$$;
create or replace function public.abdel_reservations(p_admin boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_actor public.abdel_profiles; v_rows jsonb;
begin
  v_actor := abdel_private.actor(p_admin,p_admin);
  select coalesce(jsonb_agg(to_jsonb(r)-'unit_price'-'user_id' || jsonb_build_object('unitPrice',r.unit_price,'email',u.email) order by r.created_at desc,r.id desc),'[]'::jsonb)
  into v_rows from public.abdel_reservations r join auth.users u on u.id=r.user_id where p_admin or r.user_id=v_actor.id;
  return v_rows;
end;
$$;
create or replace function public.abdel_reserve(p_item integer,p_quantity integer,p_pickup date,p_quoted_price numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor public.abdel_profiles; v_product public.abdel_products; v_used integer; v_today date := (now() at time zone 'Asia/Manila')::date;
begin
  v_actor := abdel_private.actor();
  perform abdel_private.hit_limit('reservation',10,3600);
  if p_quantity is null or p_quantity not between 1 and 10 or p_pickup is null or p_pickup < v_today or p_pickup > v_today+90 then
    raise exception 'VALIDATION: Choose 1-10 units and a pickup date within 90 days.';
  end if;
  perform 1 from public.abdel_profiles where id=v_actor.id for update;
  if (select count(*) from public.abdel_reservations where user_id=v_actor.id and status in ('Pending','Approved')) >= 5 then
    raise exception 'ACTIVE_LIMIT: You can have up to five active reservations.';
  end if;
  select * into v_product from public.abdel_products where id=p_item for update;
  if not found or not v_product.available then raise exception 'STOCK_CHANGED: This item is unavailable.'; end if;
  select coalesce(sum(quantity),0) into v_used from public.abdel_reservations where item=p_item and status in ('Pending','Approved','Collected');
  if p_quantity > v_product.stock-v_used then raise exception 'STOCK_CHANGED: There is not enough available stock.'; end if;
  if p_quoted_price is null or round(p_quoted_price,2) <> v_product.price then raise exception 'PRICE_CHANGED: Reopen the product to check the current price.'; end if;
  insert into public.abdel_reservations(user_id,item,customer,phone,quantity,pickup,unit_price)
    values(v_actor.id,p_item,v_actor.name,v_actor.phone,p_quantity,p_pickup,v_product.price);
end;
$$;
create or replace function public.abdel_change_reservation(p_id text,p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor public.abdel_profiles; v_row public.abdel_reservations; v_allowed boolean;
begin
  v_actor := abdel_private.actor();
  select * into v_row from public.abdel_reservations where id=p_id for update;
  if not found or (v_actor.role <> 'owner' and v_row.user_id <> v_actor.id) then raise exception 'NOT_FOUND: Reservation not found.'; end if;
  v_allowed := p_status='Cancelled' and v_row.status in ('Pending','Approved');
  if v_actor.role='owner' then
    v_allowed := v_allowed or (v_row.status='Pending' and p_status in ('Approved','Rejected')) or (v_row.status='Approved' and p_status='Collected');
  end if;
  if p_status is null or not coalesce(v_allowed,false) then raise exception 'STATUS: This status change is not allowed.'; end if;
  update public.abdel_reservations set status=p_status where id=p_id;
end;
$$;
create or replace function public.abdel_save_inventory(p_products jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor public.abdel_profiles; v jsonb; v_id integer; v_stock integer; v_price numeric; v_used integer; v_count integer;
begin
  v_actor := abdel_private.actor(true,true);
  if jsonb_typeof(p_products) is distinct from 'array' then raise exception 'VALIDATION: Submit the complete inventory.'; end if;
  select count(*) into v_count from public.abdel_products;
  if jsonb_array_length(p_products) <> v_count or (select count(distinct value->>'id') from jsonb_array_elements(p_products)) <> v_count then
    raise exception 'VALIDATION: Submit each product exactly once.';
  end if;
  for v in select value from jsonb_array_elements(p_products) order by (value->>'id')::integer loop
    if jsonb_typeof(v->'stock') is distinct from 'number' or (v->>'stock')::numeric <> trunc((v->>'stock')::numeric)
       or jsonb_typeof(v->'available') is distinct from 'boolean' or jsonb_typeof(v->'price') is distinct from 'number' then
      raise exception 'VALIDATION: Invalid stock, price, or availability.';
    end if;
    v_id := (v->>'id')::integer; v_stock := (v->>'stock')::integer; v_price := round((v->>'price')::numeric,2);
    if v_stock not between 0 and 1000000 or v_price <= 0 or v_price > 1000000 then raise exception 'VALIDATION: Invalid stock or price.'; end if;
    perform 1 from public.abdel_products where id=v_id for update;
    if not found then raise exception 'NOT_FOUND: Product not found.'; end if;
    select coalesce(sum(quantity),0) into v_used from public.abdel_reservations where item=v_id and status in ('Pending','Approved','Collected');
    if v_stock < v_used then raise exception 'STOCK_CHANGED: Stock cannot be below reserved and collected units.'; end if;
    update public.abdel_products set stock=v_stock,price=v_price,available=(v->>'available')::boolean where id=v_id;
  end loop;
end;
$$;
create or replace function public.abdel_create_inquiry(p_subject text,p_question text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor public.abdel_profiles;
begin
  v_actor := abdel_private.actor();
  perform abdel_private.hit_limit('inquiry',10,3600);
  if p_subject is null or (p_subject <> 'General question / phone repair' and not exists(select 1 from public.abdel_products where name=p_subject)) then
    raise exception 'VALIDATION: Choose a listed product or service.';
  end if;
  if p_question is null or char_length(btrim(p_question)) not between 1 and 1000 then raise exception 'VALIDATION: Enter a question up to 1000 characters.'; end if;
  insert into public.abdel_inquiries(user_id,subject,question) values(v_actor.id,p_subject,btrim(p_question));
end;
$$;
create or replace function public.abdel_inquiries(p_admin boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_actor public.abdel_profiles; v_rows jsonb;
begin
  v_actor := abdel_private.actor(p_admin,p_admin);
  select coalesce(jsonb_agg(to_jsonb(q)-'user_id' || jsonb_build_object('name',p.name,'contact',p.phone,'email',u.email) order by q.created_at desc,q.id desc),'[]'::jsonb)
    into v_rows from public.abdel_inquiries q join public.abdel_profiles p on p.id=q.user_id join auth.users u on u.id=q.user_id
    where p_admin or q.user_id=v_actor.id;
  return v_rows;
end;
$$;
create or replace function public.abdel_reply(p_id text,p_reply text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor public.abdel_profiles;
begin
  v_actor := abdel_private.actor(true,true);
  if p_reply is null or char_length(btrim(p_reply)) not between 1 and 1000 then raise exception 'VALIDATION: Enter a reply up to 1000 characters.'; end if;
  update public.abdel_inquiries set reply=btrim(p_reply) where id=p_id;
  if not found then raise exception 'NOT_FOUND: Inquiry not found.'; end if;
end;
$$;

alter table public.abdel_profiles enable row level security;
alter table public.abdel_products enable row level security;
alter table public.abdel_reservations enable row level security;
alter table public.abdel_inquiries enable row level security;
alter table abdel_private.rate_limits enable row level security;
revoke all on public.abdel_profiles,public.abdel_products,public.abdel_reservations,public.abdel_inquiries from public,anon,authenticated;
grant select on public.abdel_products to anon,authenticated;
grant select on public.abdel_profiles,public.abdel_reservations,public.abdel_inquiries to authenticated;
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='abdel_products' and policyname='abdel_public_products') then
    create policy abdel_public_products on public.abdel_products for select to anon,authenticated using(true);
    create policy abdel_own_profile on public.abdel_profiles for select to authenticated using(id=(select auth.uid()));
    create policy abdel_private_reservations on public.abdel_reservations for select to authenticated using(user_id=(select auth.uid()) or (select abdel_private.is_owner()));
    create policy abdel_private_inquiries on public.abdel_inquiries for select to authenticated using(user_id=(select auth.uid()) or (select abdel_private.is_owner()));
  end if;
end $$;
revoke execute on all functions in schema abdel_private from public,anon,authenticated;
grant usage on schema abdel_private to authenticated;
grant execute on function abdel_private.is_owner() to authenticated;
revoke execute on function public.abdel_catalog(),public.abdel_bootstrap(),public.abdel_reservations(boolean),public.abdel_reserve(integer,integer,date,numeric),public.abdel_change_reservation(text,text),public.abdel_save_inventory(jsonb),public.abdel_create_inquiry(text,text),public.abdel_inquiries(boolean),public.abdel_reply(text,text) from public,anon,authenticated;
grant execute on function public.abdel_catalog(),public.abdel_bootstrap() to anon,authenticated;
grant execute on function public.abdel_reservations(boolean),public.abdel_reserve(integer,integer,date,numeric),public.abdel_change_reservation(text,text),public.abdel_save_inventory(jsonb),public.abdel_create_inquiry(text,text),public.abdel_inquiries(boolean),public.abdel_reply(text,text) to authenticated;

insert into public.abdel_products(id,name,category,description,price,stock,available) values
 (1,'Bluetooth Speaker','Audio','Portable audio for everyday listening.',850,10,true),
 (2,'Solar Light Bulb','Lighting','A lighting option for home and outdoor use.',350,10,true),
 (3,'Rechargeable Flashlight','Lighting','Portable lighting for work and travel.',280,10,true),
 (4,'Phone Accessories','Accessories','Explore accessories for your mobile phone.',150,10,true),
 (5,'Mobile Phone','Phones','Stay connected with an everyday phone.',4500,10,true),
 (6,'AM/FM Radio','Audio','Listen to music, local news, and updates.',650,10,true),
 (7,'Rechargeable Headlight','Lighting','Hands-free lighting for outdoor tasks.',320,0,false),
 (8,'Diving Light','Lighting','Explore lighting equipment for diving.',780,10,true)
on conflict(id) do nothing;
commit;
