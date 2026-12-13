import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db=new PGlite();let checks=0;
const ids={owner:'00000000-0000-4000-8000-000000000001',alice:'00000000-0000-4000-8000-000000000002',bob:'00000000-0000-4000-8000-000000000003',pending:'00000000-0000-4000-8000-000000000004'};
const check=(value,label)=>{if(!value)throw Error(label);checks++;};
const one=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
async function as(name){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[ids[name]||'']);await db.exec('set role '+(name?'authenticated':'anon'));}
async function denied(sql,args=[],pattern=/permission denied|FORBIDDEN|AUTH_REQUIRED/){try{await db.query(sql,args);}catch(e){check(pattern.test(e.message),e.message);return;}throw Error('Unexpectedly allowed '+sql);}
const product=(name,stock=0)=>({name,category:'Accessories',description:'Test listing',price:100,stock,available:true,low_stock_threshold:3,image_path:''});
try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select,insert,delete on storage.objects to anon,authenticated;create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;`);
 await db.exec(await readFile(new URL('../supabase/migrations/001_abdel.sql',import.meta.url),'utf8'));
 for(const [name,id] of Object.entries(ids))await db.query('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,$3,$4)',[id,name+'@example.test',name==='pending'?null:new Date().toISOString(),JSON.stringify({name:name+' Customer',phone:'09000000000'})]);
 await db.query("update public.abdel_profiles set role='owner' where id=$1",[ids.owner]);
 await db.exec(await readFile(new URL('../supabase/migrations/20261120150230_admin_features.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261125133727_cancellation_reason.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261126103000_daily_reservation_submissions.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261209100000_reservation_penalties.sql',import.meta.url),'utf8'));
 await as('owner');
 const item=await one('select public.abdel_product_save($1)',[product('Penalty test',10)]);
 const today="(now() at time zone 'Asia/Manila')::date";
 const reserve=async()=>{
   await one('select public.abdel_reserve($1,1,'+today+',100)',[item]);
   return (await one('select public.abdel_reservations(false)'))[0].id;
 };
 const status=()=>one('select public.abdel_my_reservation_penalty()');
 const admin=(action,reason,violation=null)=>one('select public.abdel_manage_customer_penalty($1,$2,$3,null,$4)',[ids.alice,action,reason,violation]);
 async function showExpired(id) {
   await as(null); await db.exec('reset role');
   await db.query('update public.abdel_reservations set pickup='+today+'-1 where id=$1',[id]);
   return one('select abdel_private.expire_missed_pickups()');
 }
 async function miss() {
   await as('alice');
   const id=await reserve();
   await as('owner');
   await one("select public.abdel_change_reservation($1,'Approved')",[id]);
   check(await showExpired(id)===1,'Approved reservation expired');
   await as('alice');
   return status();
 }
 await as('bob');
 const cancelled=await reserve();
 await one("select public.abdel_cancel_reservation($1,'Changed plans')",[cancelled]);
 check((await status()).violations===0,'Valid cancellation unpenalized');
 await denied('select public.abdel_customer_penalties()');
 await denied('select public.abdel_customer_penalty_history($1)',[ids.alice]);
 await denied('select public.abdel_manage_customer_penalty($1,$2,$3)',[ids.alice,'Suspension','Unauthorized']);
 const first=await miss();
 check(first.status==='Warned' && first.violations===1,'First violation warns');
 await as(null); await db.exec('reset role');
 check(await one('select abdel_private.expire_missed_pickups()')===0,'No duplicate expiration');
 check((await one('select public.abdel_catalog()')).find(p=>p.id===item).remaining===10,'Stock released');
 const second=await miss();
 check(second.status==='Temporarily Restricted' && second.violations===2 &&
  Math.abs(Date.parse(second.expires_at)-Date.now()-3*86400000)<60000,'Second violation restricts for 3 days');
 await denied('select public.abdel_reserve($1,1,'+today+',100)',[item],/restricted/);
 await as(null);await db.exec('reset role');
 await db.query("update abdel_private.reservation_penalty_events set expires_at=now()-interval '1 second' where customer_id=$1 and status='Temporarily Restricted'",[ids.alice]);
 await as('alice');
 check((await status()).status==='Active' && (await status()).violations===2,'Restriction expires without losing history');
 const third=await miss();
 check(third.violations===3 && Math.abs(Date.parse(third.expires_at)-Date.now()-7*86400000)<60000,'Third violation restricts for 7 days');
 await as('owner');await admin('Restriction removed','Validated explanation');
 const fourth=await miss();
 check(fourth.violations===4 && fourth.review && fourth.status!=='Suspended','Fourth violation flags for review');
 await as('owner');await admin('Suspension','Reviewed repeated missed pickups');
 await as('alice');
 check((await status()).status==='Suspended','Manual suspension');
 await denied('select public.abdel_reserve($1,1,'+today+',100)',[item],/suspended/);
 await as('owner');await admin('Reinstatement','Reviewed explanation');
 const history=await one('select public.abdel_customer_penalty_history($1)',[ids.alice]);
 check(history.reservations.every(r=>r.status==='Cancelled' && r.reason.includes('No-Show')),'Cancellation reasons persisted');
 const violation=history.events.find(event=>event.action==='No-show');
 await admin('Violation corrected','Verified documentation',violation.id);
 await denied('select public.abdel_manage_customer_penalty($1,$2,$3,null,$4)',[ids.alice,'Violation corrected','Duplicate',violation.id],/cannot be corrected/);
 await as('alice');
 check((await status()).status==='Active' && (await status()).violations===3,'Reinstatement and correction retain history');
 check((await one('select public.abdel_notifications(false)')).some(n=>n.title.includes('Reinstatement')),'Customer notified');
 const fifth=await reserve();
 await one("select public.abdel_cancel_reservation($1,'Valid cancellation')",[fifth]);
 await denied('select public.abdel_reserve($1,1,'+today+',100)',[item],/daily limit/);
 console.log('Passed '+checks+' reservation penalty checks in isolated PostgreSQL.');
} catch (error) {
 console.error(error.message,error.query||'');
 process.exitCode=1;
} finally { await db.close(); }