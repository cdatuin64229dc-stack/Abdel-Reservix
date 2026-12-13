create table abdel_private.inventory_categories (
  name text primary key,
  prefix text not null unique check (prefix ~ '^[A-Z]{2,5}$')
);
insert into abdel_private.inventory_categories values
 ('Mobile Phones','PH'),('Phone Cases','PC'),('Mini Fans','MF'),('Headlights','HL'),
 ('Flashlights','FL'),('Chargers','CH'),('Speakers','SP'),('Solar Bulbs','SB'),
 ('Radios','RD'),('Earphones','EP'),('Accessories','ACC'),('Audio','AUD'),('Lighting','LGT');

alter table public.abdel_products
 add column sku text unique, add column sku_category text references abdel_private.inventory_categories(name),
 add column sku_model text, add column sku_number integer, add column sku_variant text not null default '',
 add column variant_label text not null default '';

create function abdel_private.assign_product_sku() returns trigger
language plpgsql security definer set search_path='' as $$
declare code text; family text;
begin
 new.sku_category := coalesce(nullif(trim(new.sku_category),''),case
   when new.name ~* 'headlight' then 'Headlights' when new.name ~* 'flashlight' then 'Flashlights'
   when new.name ~* 'ear(phone|bud)' then 'Earphones' when new.name ~* 'speaker' then 'Speakers'
   when new.name ~* 'solar.*bulb' then 'Solar Bulbs' when new.name ~* 'radio' then 'Radios'
   when new.name ~* 'phone case' then 'Phone Cases' when new.name ~* 'mini fan' then 'Mini Fans'
   when new.name ~* 'charger' then 'Chargers' when new.category='Phones' then 'Mobile Phones'
   else new.category end);
 new.sku_model := coalesce(nullif(trim(new.sku_model),''),new.name);
 new.sku_variant := upper(trim(coalesce(new.sku_variant,'')));
 new.variant_label := trim(coalesce(new.variant_label,''));
 if new.sku_variant !~ '^[A-Z0-9]{0,12}$' or length(new.sku_model)>100 or length(new.variant_label)>120 then
   raise exception 'Enter a model and a variant code using up to 12 letters or digits.';
 end if;
 if tg_op='UPDATE' and old.sku is not null and
   (old.sku_category,lower(old.sku_model),old.sku_variant)=(new.sku_category,lower(new.sku_model),new.sku_variant) then
   new.sku:=old.sku;
   new.sku_number:=old.sku_number;
   return new;
 end if;
 select prefix into strict code from abdel_private.inventory_categories where name=new.sku_category for update;
 select p.sku_number, split_part(p.sku,'-',1) into new.sku_number,family
 from public.abdel_products p where p.id<>new.id and p.sku_category=new.sku_category
   and lower(p.sku_model)=lower(new.sku_model) order by p.id limit 1;
 if new.sku_number is null then
   select coalesce(max(p.sku_number),0)+1 into new.sku_number from public.abdel_products p
   where p.sku_category=new.sku_category and p.id<>new.id;
 end if;
 new.sku:=coalesce(family,code)||'-'||new.sku_number||case when new.sku_variant='' then '' else '-'||new.sku_variant end;
 return new;
end;
$$;

create trigger abdel_assign_product_sku before insert or update of sku_category,sku_model,sku_variant,variant_label
on public.abdel_products for each row execute function abdel_private.assign_product_sku();
update public.abdel_products set sku_category=null;
alter table public.abdel_products alter column sku set not null, alter column sku_category set not null,
 alter column sku_model set not null, alter column sku_number set not null;
create unique index abdel_unique_product_variant on public.abdel_products(sku_category,lower(sku_model),sku_variant);

create function public.abdel_inventory_categories() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform abdel_private.actor(true,true);
 return (select jsonb_agg(to_jsonb(c) order by c.name) from abdel_private.inventory_categories c);
end;
$$;

create function public.abdel_inventory_category_save(p_name text,p_prefix text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform abdel_private.actor(true,true);
 p_name:=trim(p_name);
 p_prefix:=upper(trim(p_prefix));
 if p_name is null or length(p_name) not between 2 and 60 or p_prefix is null or p_prefix !~ '^[A-Z]{2,5}$' then
   raise exception 'Enter a category name and a prefix of 2–5 letters.';
 end if;
 if exists(select 1 from public.abdel_products where split_part(sku,'-',1)=p_prefix and sku_category<>p_name) then
   raise exception 'This prefix is already used on product labels.';
 end if;
 insert into abdel_private.inventory_categories(name,prefix) values(p_name,p_prefix)
 on conflict(name) do update set prefix=excluded.prefix;
end;
$$;

do $sku$
declare definition text;
begin
 definition:=pg_get_functiondef('public.abdel_product_save(jsonb)'::regprocedure);
 if strpos(definition,'image_path,low_stock_threshold) values')=0 then raise exception 'Unexpected product save definition.'; end if;
 definition:=replace(definition,'image_path,low_stock_threshold) values','image_path,low_stock_threshold,sku_category,sku_model,sku_variant,variant_label) values');
 definition:=replace(definition,'v_image,v_threshold) returning','v_image,v_threshold,p_product->>''sku_category'',p_product->>''sku_model'',coalesce(p_product->>''sku_variant'',''''),coalesce(p_product->>''variant_label'','''')) returning');
 execute definition;
end;
$sku$;

create function public.abdel_sku_product_save(p_product jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare pid integer;
begin
 perform abdel_private.actor(true,true);
 pid:=public.abdel_product_save(p_product);
 update public.abdel_products set sku_category=p_product->>'sku_category', sku_model=p_product->>'sku_model',
   sku_variant=p_product->>'sku_variant',variant_label=p_product->>'variant_label' where id=pid;
 return pid;
end;
$$;

create table abdel_private.inventory_transactions (
 reference uuid primary key,
 actor_id uuid references public.abdel_profiles(id) on delete set null,
 request jsonb not null
);
alter table public.abdel_stock_movements
 add column transaction_reference uuid references abdel_private.inventory_transactions(reference),
 add column sku text, add column product_name text, add column variant text,
 add column previous_stock integer, add column updated_stock integer;

create function public.abdel_quick_stock_out(p_reference uuid,p_items jsonb,p_reason text) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor public.abdel_profiles; request_body jsonb; existing abdel_private.inventory_transactions;
 line record; product public.abdel_products; before_stock integer; movement bigint;
begin
 actor:=abdel_private.actor(true,true);
 if p_reference is null or p_reason is null or p_reason not in ('Physical Purchase','Damaged Product','Lost Product','Inventory Correction')
    or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Invalid stock out transaction.'; end if;
 if jsonb_array_length(p_items) not between 1 and 50 then raise exception 'Add 1–50 products.'; end if;
 request_body:=jsonb_build_object('items',p_items,'reason',p_reason);
 insert into abdel_private.inventory_transactions values(p_reference,actor.id,request_body) on conflict do nothing;
 if not found then
   select * into existing from abdel_private.inventory_transactions where reference=p_reference;
   if existing.actor_id is distinct from actor.id or existing.request<>request_body then
     raise exception 'Transaction reference is already in use.';
   end if;
   return p_reference;
 end if;
 if exists(select 1 from jsonb_to_recordset(p_items) as l(id integer,quantity integer)
           where id is null or quantity is null or quantity not between 1 and 1000000)
    or (select count(distinct id) from jsonb_to_recordset(p_items) as l(id integer))<>jsonb_array_length(p_items) then
   raise exception 'Enter a positive quantity once per product.';
 end if;
 for line in select * from jsonb_to_recordset(p_items) as l(id integer,quantity integer) order by id loop
   select * into product from public.abdel_products where id=line.id and not archived for update;
   if not found then raise exception 'Product is unavailable.'; end if;
   select product.stock-coalesce(sum(quantity),0) into before_stock from public.abdel_reservations
     where item=line.id and status='Collected';
   perform public.abdel_adjust_stock(line.id,line.quantity,'Stock out',p_reason);
   select max(id) into movement from public.abdel_stock_movements where product_id=line.id and actor_id=actor.id and kind='Stock out';
   update public.abdel_stock_movements set transaction_reference=p_reference,sku=product.sku,product_name=product.name,
     variant=product.variant_label,previous_stock=before_stock,updated_stock=before_stock-line.quantity where id=movement;
 end loop;
 return p_reference;
end;
$$;

revoke execute on function abdel_private.assign_product_sku(), public.abdel_inventory_categories(),
 public.abdel_inventory_category_save(text,text),public.abdel_sku_product_save(jsonb),
 public.abdel_quick_stock_out(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.abdel_inventory_categories(),public.abdel_inventory_category_save(text,text),
 public.abdel_sku_product_save(jsonb),public.abdel_quick_stock_out(uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';