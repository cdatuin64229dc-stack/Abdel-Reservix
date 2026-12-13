begin;
alter table public.abdel_products add column if not exists image_path text not null default '';
alter table public.abdel_products add column if not exists archived boolean not null default false;
alter table public.abdel_products add column if not exists low_stock_threshold integer not null default 5 check(low_stock_threshold between 0 and 1000000);
create sequence if not exists public.abdel_product_id_seq;
select setval('public.abdel_product_id_seq',greatest(coalesce(max(id),0)+1,1),false) from public.abdel_products;
alter table public.abdel_products alter column id set default nextval('public.abdel_product_id_seq');
create table if not exists public.abdel_stock_movements(
 id bigint generated always as identity primary key,
 product_id integer not null references public.abdel_products(id),
 quantity integer not null check(quantity<>0),
 kind text not null check(kind in ('Opening balance','Stock in','Stock out','Collection')),
 reason text not null check(char_length(reason) between 1 and 250),
 actor_id uuid references public.abdel_profiles(id) on delete set null,
 reservation_id text unique references public.abdel_reservations(id) on delete set null,
 created_at timestamptz not null default now()
);
create index if not exists abdel_movements_product_date on public.abdel_stock_movements(product_id,created_at desc);
create table if not exists public.abdel_notifications(
 id bigint generated always as identity primary key,
 user_id uuid not null references public.abdel_profiles(id) on delete cascade,
 title text not null check(char_length(title) between 1 and 100),
 message text not null check(char_length(message) between 1 and 1000),
 reservation_id text references public.abdel_reservations(id) on delete set null,
 read_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists abdel_notifications_user_date on public.abdel_notifications(user_id,created_at desc);
create table if not exists public.abdel_store_settings(
 id integer primary key default 1 check(id=1),
 store_name text not null default 'Abdel Dry Goods Trading' check(char_length(btrim(store_name)) between 2 and 100),
 address text not null default '' check(char_length(address)<=300),
 phone text not null default '' check(char_length(phone)<=30),
 hours text not null default '' check(char_length(hours)<=200),
 updated_at timestamptz not null default now()
);
insert into public.abdel_store_settings(id) values(1) on conflict(id) do nothing;
insert into public.abdel_stock_movements(product_id,quantity,kind,reason)
 select p.id,p.stock-coalesce(r.collected,0),'Opening balance','Opening balance when stock tracking was enabled'
 from public.abdel_products p left join(select item,sum(quantity)::integer collected from public.abdel_reservations where status='Collected' group by item)r on r.item=p.id
 where p.stock-coalesce(r.collected,0)>0 and not exists(select 1 from public.abdel_stock_movements m where m.product_id=p.id);
alter table public.abdel_stock_movements enable row level security;
alter table public.abdel_notifications enable row level security;
alter table public.abdel_store_settings enable row level security;
revoke all on public.abdel_stock_movements,public.abdel_notifications,public.abdel_store_settings from public,anon,authenticated;
grant select on public.abdel_stock_movements,public.abdel_notifications to authenticated;
grant select on public.abdel_store_settings to anon,authenticated;
create policy abdel_movement_owner_read on public.abdel_stock_movements for select to authenticated using((select abdel_private.is_owner()));
create policy abdel_notification_read on public.abdel_notifications for select to authenticated using(user_id=(select auth.uid()) or (select abdel_private.is_owner()));
create policy abdel_store_public_read on public.abdel_store_settings for select to anon,authenticated using(true);
drop policy if exists abdel_public_products on public.abdel_products;
create policy abdel_public_products on public.abdel_products for select to anon,authenticated using(not archived);
create or replace function public.abdel_catalog() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('used',coalesce(r.used,0),'remaining',greatest(0,p.stock-coalesce(r.used,0))) order by p.id),'[]'::jsonb)
 from public.abdel_products p left join(select item,sum(quantity)::integer used from public.abdel_reservations where status in ('Pending','Approved','Collected') group by item)r on r.item=p.id where not p.archived;
$$;
create or replace function public.abdel_reservations(p_admin boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor public.abdel_profiles;v_rows jsonb;
begin
 v_actor:=abdel_private.actor(p_admin,p_admin);
 select coalesce(jsonb_agg(to_jsonb(r)-'unit_price'-'user_id'||jsonb_build_object('unitPrice',r.unit_price,'email',u.email,'productName',p.name) order by r.created_at desc,r.id desc),'[]'::jsonb) into v_rows
 from public.abdel_reservations r join auth.users u on u.id=r.user_id join public.abdel_products p on p.id=r.item where p_admin or r.user_id=v_actor.id;
 return v_rows;
end;
$$;
create or replace function public.abdel_admin_data() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor public.abdel_profiles;
begin
 v_actor:=abdel_private.actor(true,true);
 return jsonb_build_object(
 'products',(select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('used',coalesce(r.used,0),'remaining',greatest(0,p.stock-coalesce(r.used,0))) order by p.id),'[]'::jsonb) from public.abdel_products p left join(select item,sum(quantity)::integer used from public.abdel_reservations where status in ('Pending','Approved','Collected') group by item)r on r.item=p.id),
 'customers',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'email',u.email,'phone',p.phone,'role',p.role,'verified',u.email_confirmed_at is not null,'created_at',p.created_at) order by p.created_at desc),'[]'::jsonb) from public.abdel_profiles p join auth.users u on u.id=p.id),
 'movements',(select coalesce(jsonb_agg(to_jsonb(m)||jsonb_build_object('productName',p.name,'actorName',coalesce(a.name,'System')) order by m.created_at desc,m.id desc),'[]'::jsonb) from public.abdel_stock_movements m join public.abdel_products p on p.id=m.product_id left join public.abdel_profiles a on a.id=m.actor_id),
 'settings',(select to_jsonb(s) from public.abdel_store_settings s where id=1)
 );
end;
$$;
create or replace function public.abdel_product_save(p_product jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare v_actor public.abdel_profiles;v_id integer;v_stock integer;v_name text;v_category text;v_description text;v_price numeric;v_image text;v_threshold integer;
begin
 v_actor:=abdel_private.actor(true,true);
 if jsonb_typeof(p_product) is distinct from 'object' or jsonb_typeof(p_product->'price') is distinct from 'number' or jsonb_typeof(p_product->'available') is distinct from 'boolean' then raise exception 'VALIDATION: Invalid product fields.';end if;
 v_id:=nullif(p_product->>'id','')::integer;v_name:=btrim(p_product->>'name');v_category:=p_product->>'category';v_description:=btrim(coalesce(p_product->>'description',''));v_price:=round((p_product->>'price')::numeric,2);v_image:=coalesce(p_product->>'image_path','');v_threshold:=coalesce((p_product->>'low_stock_threshold')::integer,5);
 if v_name is null or char_length(v_name) not between 1 and 100 or v_category is null or v_category not in ('Phones','Accessories','Audio','Lighting') or char_length(v_description)>1000 or v_price is null or v_price<=0 or v_price>1000000 or v_threshold not between 0 and 1000000 then raise exception 'VALIDATION: Check name, category, description, price, and low-stock threshold.';end if;
 if v_image<>'' and (v_image !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|png|webp)$' or not exists(select 1 from storage.objects where bucket_id='abdel-product-images' and name=v_image)) then raise exception 'VALIDATION: Upload the product photo first.';end if;
 if v_id is null then
   v_stock:=coalesce((p_product->>'stock')::integer,0);
   if v_stock not between 0 and 1000000 then raise exception 'VALIDATION: Invalid opening stock.';end if;
   insert into public.abdel_products(name,category,description,price,stock,available,image_path,low_stock_threshold) values(v_name,v_category,v_description,v_price,v_stock,(p_product->>'available')::boolean,v_image,v_threshold) returning id into v_id;
   if v_stock>0 then insert into public.abdel_stock_movements(product_id,quantity,kind,reason,actor_id) values(v_id,v_stock,'Stock in','Initial product stock',v_actor.id);end if;
 else
   perform 1 from public.abdel_products where id=v_id and not archived for update;
   if not found then raise exception 'NOT_FOUND: Product not found.';end if;
   update public.abdel_products set name=v_name,category=v_category,description=v_description,price=v_price,available=(p_product->>'available')::boolean,image_path=v_image,low_stock_threshold=v_threshold where id=v_id;
 end if;
 return v_id;
end;
$$;
create or replace function public.abdel_product_delete(p_id integer) returns text language plpgsql security definer set search_path='' as $$
begin
 perform abdel_private.actor(true,true);
 perform 1 from public.abdel_products where id=p_id for update;
 if not found then raise exception 'NOT_FOUND: Product not found.';end if;
 if exists(select 1 from public.abdel_reservations where item=p_id) or exists(select 1 from public.abdel_stock_movements where product_id=p_id) then
   update public.abdel_products set archived=true,available=false where id=p_id;
   return 'Product archived to preserve reservation and stock history.';
 end if;
 delete from public.abdel_products where id=p_id;
 return 'Product deleted.';
end;
$$;
create or replace function public.abdel_adjust_stock(p_id integer,p_quantity integer,p_direction text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare v_actor public.abdel_profiles;v_stock integer;v_used integer;v_delta integer;
begin
 v_actor:=abdel_private.actor(true,true);
 if p_quantity is null or p_quantity not between 1 and 1000000 or p_direction is null or p_direction not in ('Stock in','Stock out') or p_reason is null or char_length(btrim(p_reason)) not between 1 and 250 then raise exception 'VALIDATION: Enter quantity, stock direction, and reason.';end if;
 select stock into v_stock from public.abdel_products where id=p_id and not archived for update;
 if not found then raise exception 'NOT_FOUND: Product not found.';end if;
 select coalesce(sum(quantity),0)::integer into v_used from public.abdel_reservations where item=p_id and status in ('Pending','Approved','Collected');
 v_delta:=case when p_direction='Stock in' then p_quantity else -p_quantity end;
 if v_stock+v_delta<v_used or v_stock+v_delta>1000000 then raise exception 'STOCK_CHANGED: Stock out cannot use reserved units, and stock must stay within the allowed limit.';end if;
 update public.abdel_products set stock=stock+v_delta where id=p_id;
 insert into public.abdel_stock_movements(product_id,quantity,kind,reason,actor_id) values(p_id,v_delta,p_direction,btrim(p_reason),v_actor.id);
end;
$$;
create or replace function abdel_private.reservation_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare v_name text;
begin
 if tg_op='UPDATE' and new.status is not distinct from old.status then return new;end if;
 select name into v_name from public.abdel_products where id=new.item;
 insert into public.abdel_notifications(user_id,title,message,reservation_id) values(new.user_id,'Reservation '||new.status,'Your reservation '||new.id||' for '||v_name||' is now '||new.status||'.',new.id);
 if new.status='Collected' then
  insert into public.abdel_stock_movements(product_id,quantity,kind,reason,actor_id,reservation_id) values(new.item,-new.quantity,'Collection','Customer pickup',auth.uid(),new.id) on conflict(reservation_id) do nothing;
 end if;
 return new;
end;
$$;
create trigger abdel_reservation_activity after insert or update of status on public.abdel_reservations for each row execute function abdel_private.reservation_activity();
create or replace function abdel_private.inquiry_activity() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.reply<>'' and new.reply is distinct from old.reply then insert into public.abdel_notifications(user_id,title,message) values(new.user_id,'Reply to your enquiry','The store replied to your question: '||new.subject||'. Open My enquiries to read it.');end if;
 return new;
end;
$$;
create trigger abdel_inquiry_activity after update of reply on public.abdel_inquiries for each row execute function abdel_private.inquiry_activity();
create or replace function public.abdel_notifications(p_admin boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor public.abdel_profiles;v_rows jsonb;
begin
 v_actor:=abdel_private.actor(p_admin,p_admin);
 select coalesce(jsonb_agg(to_jsonb(n)||jsonb_build_object('customer',p.name,'email',u.email) order by n.created_at desc,n.id desc),'[]'::jsonb) into v_rows from public.abdel_notifications n join public.abdel_profiles p on p.id=n.user_id join auth.users u on u.id=p.id where p_admin or n.user_id=v_actor.id;
 return v_rows;
end;
$$;
create or replace function public.abdel_read_notification(p_id bigint default null) returns void language plpgsql security definer set search_path='' as $$
begin
 perform abdel_private.actor(false,false);
 update public.abdel_notifications set read_at=now() where user_id=auth.uid() and read_at is null and (p_id is null or id=p_id);
end;
$$;
create or replace function public.abdel_store_info() returns jsonb language sql stable security invoker set search_path='' as $$select to_jsonb(s) from public.abdel_store_settings s where id=1;$$;
create or replace function public.abdel_save_settings(p_settings jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 perform abdel_private.actor(true,true);
 if p_settings is null or char_length(btrim(coalesce(p_settings->>'store_name',''))) not between 2 and 100 or char_length(coalesce(p_settings->>'address',''))>300 or char_length(coalesce(p_settings->>'phone',''))>30 or char_length(coalesce(p_settings->>'hours',''))>200 then raise exception 'VALIDATION: Check the store information.';end if;
 update public.abdel_store_settings set store_name=btrim(p_settings->>'store_name'),address=btrim(coalesce(p_settings->>'address','')),phone=btrim(coalesce(p_settings->>'phone','')),hours=btrim(coalesce(p_settings->>'hours','')),updated_at=now() where id=1;
end;
$$;
create or replace function public.abdel_set_admin(p_user uuid,p_owner boolean) returns void language plpgsql security definer set search_path='' as $$
declare v_actor public.abdel_profiles;v_target public.abdel_profiles;
begin
 v_actor:=abdel_private.actor(true,true);
 lock table public.abdel_profiles in share row exclusive mode;
 perform abdel_private.actor(true,true);
 select * into v_target from public.abdel_profiles where id=p_user for update;
 if not found or p_owner is null then raise exception 'NOT_FOUND: Customer account not found.';end if;
 if p_owner and not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null) then raise exception 'VALIDATION: This account must finish registration first.';end if;
 if not p_owner and v_target.role='owner' and (select count(*) from public.abdel_profiles where role='owner')<=1 then raise exception 'LAST_ADMIN: Keep at least one administrator.';end if;
 update public.abdel_profiles set role=case when p_owner then 'owner' else 'customer' end where id=p_user;
end;
$$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('abdel-product-images','abdel-product-images',true,3145728,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create policy abdel_photo_owner_insert on storage.objects for insert to authenticated with check(bucket_id='abdel-product-images' and (select abdel_private.is_owner()) and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy abdel_photo_owner_read on storage.objects for select to authenticated using(bucket_id='abdel-product-images' and (select abdel_private.is_owner()));
create policy abdel_photo_owner_delete on storage.objects for delete to authenticated using(bucket_id='abdel-product-images' and (select abdel_private.is_owner()));
revoke execute on function abdel_private.reservation_activity(),abdel_private.inquiry_activity() from public,anon,authenticated;
revoke execute on function public.abdel_admin_data(),public.abdel_product_save(jsonb),public.abdel_product_delete(integer),public.abdel_adjust_stock(integer,integer,text,text),public.abdel_notifications(boolean),public.abdel_read_notification(bigint),public.abdel_save_settings(jsonb),public.abdel_set_admin(uuid,boolean),public.abdel_store_info() from public,anon,authenticated;
grant execute on function public.abdel_admin_data(),public.abdel_product_save(jsonb),public.abdel_product_delete(integer),public.abdel_adjust_stock(integer,integer,text,text),public.abdel_notifications(boolean),public.abdel_read_notification(bigint),public.abdel_save_settings(jsonb),public.abdel_set_admin(uuid,boolean) to authenticated;
grant execute on function public.abdel_store_info() to anon,authenticated;
notify pgrst,'reload schema';
commit;
