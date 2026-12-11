import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { PGlite } = process.env.PGLITE_MODULE
    ? await import(pathToFileURL(process.env.PGLITE_MODULE).href)
    : await import('@electric-sql/pglite');
const db = new PGlite();
let checks = 0;
function check(value, message) { if (!value) throw new Error(message); checks++; }
async function denied(sql, args = [], pattern = /permission denied|FORBIDDEN/) {
    try { await db.query(sql, args); } catch (error) { check(pattern.test(error.message), error.message); return; }
    throw new Error('An unauthorized/invalid operation succeeded: ' + sql);
}
const ids = { alice: '00000000-0000-4000-8000-000000000001', bob: '00000000-0000-4000-8000-000000000002', owner: '00000000-0000-4000-8000-000000000003', pending: '00000000-0000-4000-8000-000000000004' };
async function as(name) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [name ? ids[name] : '']);
    await db.exec('set role ' + (name ? 'authenticated' : 'anon'));
}
const state = async () => (await db.query('select public.abdel_bootstrap() as state')).rows[0].state;
const list = async (admin = false) => (await db.query('select public.abdel_reservations($1) as rows', [admin])).rows[0].rows;
try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}');
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;
      grant execute on function auth.uid() to anon,authenticated;`);
    const migration = await readFile(new URL('../supabase/migrations/001_abdel.sql', import.meta.url), 'utf8');
    await db.exec(migration);
    const additionalProducts = await readFile(new URL('../supabase/seeds/additional-products.sql', import.meta.url), 'utf8');
    await db.exec(additionalProducts);
    check(true, 'Migration installed.');
    for (const [name, id] of Object.entries(ids)) {
        await db.query('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,$3,$4)', [id, name + '@example.test', name === 'pending' ? null : new Date().toISOString(), JSON.stringify({ name: name + ' Customer', phone: '09000000000', role: 'owner', verified: true })]);
    }
    check((await db.query('select count(*)::int as count from public.abdel_profiles where role=$1', ['owner'])).rows[0].count === 0, 'Signup metadata must not grant owner access.');
    await db.query("update public.abdel_profiles set role='owner' where id=$1", [ids.owner]);
    await as(null);
    check((await state()).products.length === 15, 'Public catalog missing.');
    check((await state()).user === null, 'Anonymous user leaked.');
    await denied('select * from public.abdel_profiles');
    await denied("select public.abdel_reserve(1,1,(now() at time zone 'Asia/Manila')::date,850)");
    await as('pending');
    check((await state()).user.verified === false, 'Verification comes from auth.users.');
    await denied("select public.abdel_reserve(1,1,(now() at time zone 'Asia/Manila')::date,850)", [], /EMAIL_UNVERIFIED/);
    await denied("select public.abdel_create_inquiry('Bluetooth Speaker','Question')", [], /EMAIL_UNVERIFIED/);
    await as('alice');
    check((await state()).user.role === 'customer', 'Profile role is authoritative.');
    await denied("update public.abdel_profiles set role='owner' where id=auth.uid()");
    await denied("insert into public.abdel_reservations(id,user_id,item,customer,phone,quantity,pickup,unit_price) values('fake',auth.uid(),1,'Fake','09000000000',1,(now() at time zone 'Asia/Manila')::date,1)");
    await denied('select * from abdel_private.rate_limits');
    await denied('select abdel_private.actor(false,false)');
    await denied('select public.abdel_reservations(true)', [], /FORBIDDEN/);
    await denied("select public.abdel_reserve(1,1,date '2000-01-01',850)", [], /VALIDATION/);
    await denied("select public.abdel_reserve(1,11,(now() at time zone 'Asia/Manila')::date,850)", [], /VALIDATION/);
    await denied("select public.abdel_reserve(1,1,(now() at time zone 'Asia/Manila')::date,1)", [], /PRICE_CHANGED/);
    await db.query("select public.abdel_reserve(1,2,(now() at time zone 'Asia/Manila')::date+1,850)");
    const aliceBooking = (await list())[0];
    check(aliceBooking.customer === 'alice Customer' && aliceBooking.unitPrice === 850, 'Account/price snapshot incorrect.');
    check((await state()).products[0].remaining === 8, 'Stock deduction incorrect.');
    await as('bob');
    check((await list()).length === 0, 'Private reservation RPC leaked another account.');
    check((await db.query('select * from public.abdel_reservations')).rows.length === 0, 'Reservation RLS leaked another account.');
    check((await db.query('select * from public.abdel_profiles')).rows.length === 1, 'Profile RLS leaked other profiles.');
    await denied('select public.abdel_change_reservation($1,$2)', [aliceBooking.id, 'Cancelled'], /NOT_FOUND/);
    await denied("select public.abdel_reserve(1,9,(now() at time zone 'Asia/Manila')::date+1,850)", [], /STOCK_CHANGED/);
    await db.query("select public.abdel_reserve(1,1,(now() at time zone 'Asia/Manila')::date+1,850)");
    const bobBooking = (await list())[0];
    await denied('select public.abdel_change_reservation($1,$2)', [bobBooking.id, 'Approved'], /STATUS/);
    await denied('select public.abdel_save_inventory($1)', ['[]'], /FORBIDDEN/);
    await as('owner');
    check((await list(true)).length === 2, 'Owner cannot review all bookings.');
    check((await db.query('select * from public.abdel_reservations')).rows.length === 2, 'Owner RLS cannot read requests.');
    await db.query('select public.abdel_change_reservation($1,$2)', [aliceBooking.id, 'Approved']);
    await db.query('select public.abdel_change_reservation($1,$2)', [aliceBooking.id, 'Collected']);
    await denied('select public.abdel_change_reservation($1,$2)', [aliceBooking.id, 'Rejected'], /STATUS/);
    const inventory = (await state()).products;
    inventory[0].stock = 1;
    await denied('select public.abdel_save_inventory($1)', [JSON.stringify(inventory)], /STOCK_CHANGED/);
    inventory[0].stock = 20; inventory[0].price = 899;
    await db.query('select public.abdel_save_inventory($1)', [JSON.stringify(inventory)]);
    check((await state()).products[0].price === 899, 'Owner price edit failed.');
    await as('bob');
    await db.query('select public.abdel_change_reservation($1,$2)', [bobBooking.id, 'Cancelled']);
    check((await state()).products[0].remaining === 18, 'Cancelled stock was not released.');
    await as('alice');
    for (let i = 0; i < 5; i++) await db.query("select public.abdel_reserve(2,1,(now() at time zone 'Asia/Manila')::date+1,350)");
    await denied("select public.abdel_reserve(2,1,(now() at time zone 'Asia/Manila')::date+1,350)", [], /ACTIVE_LIMIT/);
    await db.query('select public.abdel_create_inquiry($1,$2)', ['Bluetooth Speaker', '<script>alert(1)</script> A question']);
    const question = (await db.query('select public.abdel_inquiries(false) as rows')).rows[0].rows[0];
    await as('bob');
    check((await db.query('select public.abdel_inquiries(false) as rows')).rows[0].rows.length === 0, 'Inquiry RPC privacy failed.');
    check((await db.query('select * from public.abdel_inquiries')).rows.length === 0, 'Inquiry RLS privacy failed.');
    await denied('select public.abdel_reply($1,$2)', [question.id, 'Impersonated owner'], /FORBIDDEN/);
    await as('owner');
    await db.query('select public.abdel_reply($1,$2)', [question.id, 'Inspect during pickup.']);
    await as('alice');
    check((await db.query('select public.abdel_inquiries(false) as rows')).rows[0].rows[0].reply === 'Inspect during pickup.', 'Owner reply was not visible to its customer.');
    for (let i = 0; i < 9; i++) await db.query('select public.abdel_create_inquiry($1,$2)', ['Bluetooth Speaker', 'Rate-limit test']);
    await denied('select public.abdel_create_inquiry($1,$2)', ['Bluetooth Speaker', 'One too many'], /RATE_LIMIT/);
    await db.exec('reset role');
    await db.exec(migration);
    await db.exec(additionalProducts);
    check((await db.query('select price::float as price from public.abdel_products where id=1')).rows[0].price === 899, 'Rerunning migration overwrote inventory.');
    check((await db.query('select count(*)::int as count from public.abdel_reservations')).rows[0].count === 7, 'Rerunning migration lost bookings.');
    await db.exec(await readFile(new URL('../supabase/migrations/20261211155122_archive_products.sql', import.meta.url), 'utf8'));
    await as(null);
    await denied('select public.abdel_archive_product(2)');
    await as('alice');
    await denied('select public.abdel_archive_product(2)');
    const pendingBooking = (await list()).find(row => row.item === 2 && row.status === 'Pending');
    await as('owner');
    await db.query('select public.abdel_archive_product(2)');
    await db.query('select public.abdel_archive_product(2)');
    check(!(await state()).products.some(product => product.id === 2), 'Archived product is still in the catalog.');
    await db.query('select public.abdel_change_reservation($1,$2)', [pendingBooking.id, 'Approved']);
    check((await list(true)).some(row => row.id === pendingBooking.id && row.status === 'Approved'), 'Archiving blocked an existing reservation.');
    await as('bob');
    await denied("select public.abdel_reserve(2,1,(now() at time zone 'Asia/Manila')::date+1,350)", [], /STOCK_CHANGED|UNAVAILABLE/);
    console.log('Passed ' + checks + ' PostgreSQL checks: migration/idempotence, verification, RLS, role protection, private records, stock/price limits, owner actions, and rate limits.');
} finally { await db.close(); }
