import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const migration = name => readFile(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8');
const alice = '00000000-0000-4000-8000-000000000001';
const bob = '00000000-0000-4000-8000-000000000002';
const query = async sql => (await db.query(sql)).rows[0];
const today = "(statement_timestamp() at time zone 'Asia/Manila')::date";
const reserve = (qty, item = 1, days = 0) =>
    query(`select public.abdel_reserve(${item},${qty},${today}+${days},${item === 1 ? 850 : 350})`);
async function usage(expected) {
    const {a} = await query('select public.abdel_reservation_allowance() a');
    assert.deepEqual([a.used,a.remaining,a.limit], [expected,Math.max(0,5-expected),5]);
    assert.equal(new Date(a.reset_at).toISOString().slice(11), '16:00:00.000Z');
}
try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
        create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
        create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub')::uuid$$;
        grant usage on schema auth to authenticated;
        create table public.abdel_store_settings(id int primary key);`);
    await db.exec(await migration('001_abdel'));
    await db.exec('alter table public.abdel_reservations add column cancellation_reason text');
    await db.exec(await migration('20261209100000_reservation_penalties'));
    await db.exec(await migration('20261210090000_pickup_window'));
    await db.exec(await migration('20261215090000_daily_reservation_units'));
    for (const id of [alice,bob]) {
        await db.query(`insert into auth.users values ($1,$2,now(),'{"name":"Test Customer","phone":"09000000000"}')`,[id,id+'@example.test']);
    }
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${alice}'`);
    await usage(0);
    await assert.rejects(reserve(6), /exceeds your daily allowance/);
    await assert.rejects(reserve(1,1,4), /pickup date from/);
    await assert.rejects(reserve(0), /VALIDATION/);
    await usage(0);
    await assert.rejects(reserve(11), /VALIDATION/);
    await db.exec(`reset role; insert into abdel_private.reservation_penalty_events(customer_id,action,status,reason)
        values ('${alice}','Suspend','Suspended','test'); set role authenticated`);
    await assert.rejects(reserve(1), /suspended/);
    await db.exec(`reset role; insert into abdel_private.reservation_penalty_events(customer_id,action,status,reason)
        values ('${alice}','Reinstate','Active','test'); set role authenticated`);
    await usage(0);
    await reserve(3);
    await usage(3);
    await assert.rejects(reserve(3,2,1), /remaining today: 2/);
    await reserve(2,2,1);
    await usage(5);
    await assert.rejects(reserve(1), /daily reservation limit of 5 units/);
    await db.exec(`set request.jwt.claim.sub='${bob}'`);
    await usage(0);
    await assert.rejects(reserve(8), /STOCK_CHANGED/);
    await reserve(5);
    await usage(5);
    await assert.rejects(db.exec('update public.abdel_reservations set quantity=1'), /permission denied/);
    await db.exec('reset role');
    for (const status of ['Approved','Collected','Rejected','Cancelled']) {
        await db.query('update public.abdel_reservations set status=$1 where user_id=$2',[status,bob]);
        await usage(5);
    }
    await assert.rejects(reserve(1,2), /daily reservation limit of 5 units/);
    await db.exec(`update public.abdel_reservations set created_at=(${today}::timestamp at time zone 'Asia/Manila')-interval '1 microsecond' where user_id='${bob}'`);
    await usage(0);
    await reserve(2,2);
    await usage(2);
    await reserve(3);
    await usage(5);
    assert.equal((await query('select count(*)::int n from public.abdel_reservations')).n,5);
    console.log('PASS daily unit limits, pickup validation, failed requests, account isolation, statuses, history and Manila reset');
} finally {
    await db.close();
}
