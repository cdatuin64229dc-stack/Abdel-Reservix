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
 await db.exec(await readFile(new URL('../supabase/migrations/20261120155508_enquiry_conversations.sql',import.meta.url),'utf8'));
 await as('alice');await db.query("select public.abdel_create_inquiry('Bluetooth Speaker','First question')");const a=(await one('select public.abdel_inquiries(false)'))[0];
 await as('bob');await db.query("select public.abdel_create_inquiry('Solar Light Bulb','Second question')");const b=(await one('select public.abdel_inquiries(false)'))[0];
 await db.exec('reset role');await db.query("update public.abdel_inquiries set created_at=case when id=$1 then '2026-01-01'::timestamptz else '2026-02-01'::timestamptz end",[a.id]);
 await db.exec(await readFile(new URL('../supabase/migrations/20261120163824_enquiry_archive.sql',import.meta.url),'utf8'));
 await as('owner');let rows=await one('select public.abdel_inquiries(true)');check(rows.length===2&&rows[0].id===b.id,'Backfill preserves records and orders activity');check(rows.every(q=>q.archived_at===null),'Existing chats start active');
 const alerts=(await one('select public.abdel_notifications(true)')).length;await db.query('select public.abdel_archive_inquiry($1,true)',[a.id]);rows=await one('select public.abdel_inquiries(true)');const archived=rows.find(q=>q.id===a.id);check(!!archived.archived_at,'Archive persists in database');check(archived.last_activity_at===rows.find(q=>q.id===a.id).created_at,'Archiving does not fake recent message activity');check((await one('select public.abdel_notifications(true)')).length===alerts,'Archiving does not send a customer notification');
 await denied('select public.abdel_archive_inquiry($1,null)',[a.id],/VALIDATION/);await denied("select public.abdel_archive_inquiry('missing',true)",[],/NOT_FOUND/);
 await as('alice');check((await one('select public.abdel_inquiries(false)'))[0].question==='First question','Customer can still read archived thread');await denied('select public.abdel_archive_inquiry($1,false)',[a.id]);await denied('update public.abdel_inquiries set archived_at=null where id=$1',[a.id]);
 await db.query('select public.abdel_customer_reply($1,$2)',[a.id,'A new follow-up']);let own=(await one('select public.abdel_inquiries(false)'))[0];check(own.archived_at===null&&own.needs_reply,'Customer follow-up automatically reopens thread');check(own.messages.length===1&&own.messages[0].body==='A new follow-up','Follow-up history preserved');
 await as('owner');rows=await one('select public.abdel_inquiries(true)');check(rows[0].id===a.id,'Recently active thread moves above newer original question');
 await db.query('select public.abdel_archive_inquiry($1,true)',[a.id]);await db.query('select public.abdel_reply($1,$2)',[a.id,'Store response']);own=(await one('select public.abdel_inquiries(true)')).find(q=>q.id===a.id);check(!!own.archived_at&&!own.needs_reply,'Store reply does not unexpectedly unarchive thread');check(own.messages.length===2,'Archive retains all messages');
 await db.query('select public.abdel_archive_inquiry($1,false)',[a.id]);check((await one('select public.abdel_inquiries(true)')).find(q=>q.id===a.id).archived_at===null,'Manual unarchive');
 await as('bob');await denied('select public.abdel_archive_inquiry($1,true)',[a.id]);check((await one('select public.abdel_inquiries(false)')).every(q=>q.id!==a.id),'Archive does not weaken thread privacy');
 await as(null);await denied('select public.abdel_archive_inquiry($1,true)',[a.id]);
 console.log('Passed '+checks+' enquiry archive database checks. Isolated PostgreSQL only.');
}finally{await db.close();}