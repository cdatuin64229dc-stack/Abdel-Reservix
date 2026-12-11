import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {PGlite} from '@electric-sql/pglite';
import {createCleanupHandler} from '../supabase/functions/product-image-cleanup/worker.mjs';

const owner = '00000000-0000-4000-8000-000000000021';
const otherOwner = '00000000-0000-4000-8000-000000000022';
const customer = '00000000-0000-4000-8000-000000000023';
const path = (number, user = owner) => `${user}/00000000-0000-4000-8000-${String(number).padStart(12, '0')}.jpg`;
const db = new PGlite();
async function as(role, user = '') {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
    if (role) await db.exec(`set role ${role}`);
}
const register = image => db.query('select public.abdel_register_product_image($1)', [image]);
const abandon = image => db.query('select public.abdel_abandon_product_image($1)', [image]);
const upload = (image, bucket = 'abdel-product-images') =>
    db.query('insert into storage.objects(bucket_id,name) values ($1,$2)', [bucket, image]);
const product = (id, image = '') => db.query(
    "insert into public.abdel_products(id,name,category,description,price,stock,image_path) values ($1,'Fixture','Accessories','',100,0,$2)", [id, image]
);
const deleteProduct = id => db.query('delete from public.abdel_products where id=$1', [id]);
const readImage = async id => (await db.query('select image_path from public.abdel_products where id=$1', [id])).rows[0].image_path;
const job = async image => (await db.query('select * from abdel_private.product_image_cleanup where path=$1', [image])).rows[0];
const expire = image => db.query("update abdel_private.product_image_cleanup set due_at=now()-interval '1 second' where path=$1", [image]);
const claimJobs = async () => {
    await as('service_role');
    const {rows} = await db.query('select * from public.abdel_claim_product_image_cleanup()');
    await as(null);
    return rows;
};
const finish = ({image_path, claim_token}, error = null) =>
    db.query('select public.abdel_finish_product_image_cleanup($1,$2,$3)', [image_path, claim_token, error]);
async function uploaded(image) {
    await as('authenticated', owner);
    await register(image);
    await upload(image);
    await as(null);
}

try {
    await db.exec(`
        create role anon; create role authenticated; create role service_role; create schema auth; create schema storage;
        create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}');
        create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
        grant usage on schema auth,storage to authenticated;
        create table storage.objects(bucket_id text not null,name text not null,primary key(bucket_id,name));
        alter table storage.objects enable row level security;
        grant select,insert,delete on storage.objects to authenticated;
        create policy fixture_storage_insert on storage.objects for insert to authenticated with check (true);
        create policy fixture_storage_read on storage.objects for select to authenticated using (true);
        create policy abdel_photo_owner_delete on storage.objects for delete to authenticated using (bucket_id='abdel-product-images');
    `);
    for (const migration of ['001_abdel.sql','20261211155122_archive_products.sql','20261211155933_product_image_cleanup.sql']) {
        await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), 'utf8'));
    }
    for (const id of [owner, otherOwner, customer]) {
        await db.query("insert into auth.users values ($1,$2,now(),'{\"name\":\"Mock customer\",\"phone\":\"09000000000\"}')", [id, id + '@example.test']);
    }
    await db.query("update public.abdel_profiles set role='owner' where id in ($1,$2)", [owner, otherOwner]);

    await as('authenticated', owner);
    await assert.rejects(upload(path(1)), /row-level security/);
    await assert.rejects(register(path(1, otherOwner)), /Invalid product photo path/);
    await assert.rejects(register('defaults/case.jpg'), /Invalid product photo path/);
    await assert.rejects(db.query('select * from public.abdel_claim_product_image_cleanup()'), /permission denied/);
    await assert.rejects(finish({image_path:path(1),claim_token:owner}), /permission denied/);
    await upload('unrelated.jpg', 'unrelated-bucket');
    await as('authenticated', customer);
    await assert.rejects(register(path(1, customer)), /FORBIDDEN/);
    await as('anon');
    await assert.rejects(register(path(1)), /permission denied/);
    await as(null);
    console.log('PASS upload registration and cleanup permissions are restricted to the intended roles and bucket');

    const oldImage = path(1);
    await uploaded(oldImage);
    await product(101, oldImage);
    assert.equal(await job(oldImage), undefined);
    await as('authenticated', owner);
    await db.query('select public.abdel_archive_product(101)');
    assert.equal((await db.query('delete from storage.objects where name=$1 returning name', [oldImage])).rows.length, 0);
    await as(null);
    assert.equal(await readImage(101), oldImage);
    assert.equal(await job(oldImage), undefined);
    await db.query('update public.abdel_products set archived=false where id=101');
    assert.equal(await readImage(101), oldImage);
    console.log('PASS archive retains the photo for restoration and the owner cannot bypass cleanup through Storage');

    const failedImage = path(2);
    await uploaded(failedImage);
    await assert.rejects(db.query('update public.abdel_products set image_path=$1, price=-1 where id=101', [failedImage]), /check constraint/);
    assert.equal(await readImage(101), oldImage);
    assert.equal(await job(oldImage), undefined);
    assert.ok(await job(failedImage));
    await as('authenticated', owner);
    await abandon(failedImage);
    const [failedUploadJob] = await claimJobs();
    assert.equal(failedUploadJob.image_path, failedImage);
    await as('service_role');
    await finish(failedUploadJob);
    await as(null);
    assert.ok((await job(failedImage)).completed_at);
    console.log('PASS failed save rolls back the replacement and queues only the newly uploaded photo');

    const newImage = path(3);
    await uploaded(newImage);
    await db.query('update public.abdel_products set image_path=$1, price=125 where id=101', [newImage]);
    await as('authenticated', owner);
    // The browser may see a network error even when the database committed the save.
    await abandon(newImage);
    await as(null);
    assert.equal(await readImage(101), newImage);
    assert.equal(await job(newImage), undefined);
    const [replacementJob] = await claimJobs();
    assert.equal(replacementJob.image_path, oldImage);
    await assert.rejects(product(103, oldImage), /Upload the product photo again/);
    await as('service_role');
    await finish(replacementJob, 'Storage unavailable');
    await as(null);
    assert.equal((await job(oldImage)).failures, 1);
    assert.deepEqual(await claimJobs(), []);
    await expire(oldImage);
    const [retry] = await claimJobs();
    assert.notEqual(retry.claim_token, replacementJob.claim_token);
    await as('service_role');
    await finish(replacementJob);
    await as(null);
    assert.equal((await job(oldImage)).completed_at, null);
    await as('service_role');
    await finish(retry);
    await as(null);
    assert.ok((await job(oldImage)).completed_at);
    assert.equal(await readImage(101), newImage);
    console.log('PASS replacement queues the old photo after commit and preserves the new photo after an ambiguous response or cleanup failure');

    const shared = path(4, otherOwner);
    await as('authenticated', otherOwner);
    await register(shared);
    await upload(shared);
    await as(null);
    await product(104, shared);
    await product(105, shared);
    await db.query('update public.abdel_products set archived=true,available=false where id=105');
    await product(106, 'defaults/fallback.jpg');
    await product(107);
    await upload('defaults/fallback.jpg');
    await deleteProduct(106);
    await deleteProduct(107);
    await deleteProduct(104);
    assert.deepEqual(await claimJobs(), []);
    assert.equal(await job('defaults/fallback.jpg'), undefined);
    assert.equal(await readImage(105), shared);
    await deleteProduct(105);
    const [deletedProductJob] = await claimJobs();
    assert.equal(deletedProductJob.image_path, shared);
    assert.equal(await readImage(101), newImage);
    assert.equal(await job(newImage), undefined);
    console.log('PASS permanent deletion preserves default and shared images, including images used by archived products');

    await db.query(`insert into public.abdel_reservations(id,user_id,item,customer,phone,quantity,pickup,unit_price)
                    values ('TEST-PRESERVED',$1,101,'Mock customer','09000000000',1,current_date,125)`, [customer]);
    await assert.rejects(deleteProduct(101), /foreign key constraint/);
    assert.equal(await readImage(101),newImage);
    assert.equal(await job(newImage),undefined);
    console.log('PASS a blocked permanent delete leaves the product, reservation, and photo untouched');

    const forgotten = path(5);
    await uploaded(forgotten);
    assert.deepEqual(await claimJobs(), []);
    await expire(forgotten);
    const [forgottenJob] = await claimJobs();
    assert.equal(forgottenJob.image_path, forgotten);
    await expire(forgotten);
    const [expiredLease] = await claimJobs();
    assert.notEqual(expiredLease.claim_token, forgottenJob.claim_token);
    await db.query("delete from storage.objects where bucket_id='abdel-product-images' and name=$1",[forgotten]);
    await as('authenticated', owner);
    await assert.rejects(upload(forgotten), /row-level security/);
    await as(null);
    console.log('PASS a browser interruption and a lost worker acknowledgement both recover after expiry');
} finally {
    await db.close();
}

const authorized = () => new Request('https://fixture.test/cleanup', {
    method: 'POST', headers: {'x-product-image-cleanup-secret': 'test-secret'}
});
const calls = [];
const first = path(11);
const second = path(12);
const worker = createCleanupHandler({
    url: 'https://fixture.test', serviceKey: 'mock-service-key', secret: 'test-secret',
    request: async (url, options) => {
        const body = JSON.parse(options.body);
        calls.push({url, method: options.method, body});
        if (url.endsWith('/abdel_claim_product_image_cleanup')) return Response.json([
            {image_path:first,claim_token:'one'}, {image_path:second,claim_token:'two'}
        ]);
        if (options.method === 'DELETE') {
            assert.deepEqual(body.prefixes, [body.prefixes[0]]);
            return new Response(null, {status: body.prefixes[0] === first ? 200 : 503});
        }
        return new Response(null, {status:204});
    }
});
assert.equal((await worker(new Request('https://fixture.test/cleanup', {method:'POST'}))).status, 401);
assert.deepEqual(calls, []);
const reportedErrors = [];
const previousConsoleError = console.error;
let result;
try {
    console.error = (_message,error) => reportedErrors.push(error.message);
    result = await worker(authorized());
} finally {
    console.error = previousConsoleError;
}
assert.equal(result.status, 503);
assert.deepEqual(reportedErrors, ['HTTP 503']);
assert.deepEqual(await result.json(), {claimed:2,failed:1});
assert.deepEqual(calls.filter(call => call.method === 'DELETE').map(call => call.body.prefixes), [[first],[second]]);
assert.deepEqual(calls.filter(call => call.url.endsWith('/abdel_finish_product_image_cleanup')).map(call => call.body), [
    {p_path:first,p_claim:'one',p_error:null}, {p_path:second,p_claim:'two',p_error:'HTTP 503'}
]);
console.log('PASS worker deletes exact keys through Storage, records a simulated HTTP 503 for retry, and rejects untrusted requests');

const inventory = await readFile(new URL('../assets/js/inventory/inventory-sku.js', import.meta.url),'utf8');
const browser = {
    window:{}, console:{warn(){}}, Blob,
    crypto:{getRandomValues: bytes => bytes.fill(1)},
    createImageBitmap: async () => ({width:10,height:10,close(){}}),
    document:{createElement: () => ({
        getContext: () => ({fillRect(){},drawImage(){}}),
        toBlob: callback => callback(new Blob(['mock encoded photo'],{type:'image/jpeg'}))
    })}
};
vm.runInNewContext(inventory.replace('    window.mountInventorySku =', '    window.saveTest = saveProductWithPhoto;\n    window.mountInventorySku ='), browser);
const steps = [];
const uploadError = new Error('Upload status unknown');
const sdk = {storage:{from:bucket => ({upload:async (image, blob, options) => {
    assert.equal(bucket,'abdel-product-images');
    assert.equal(options.upsert,false);
    steps.push(['upload',image]);
    return {error:uploadError};
}})}};
const track = async (name, params) => steps.push([name,params.p_path]);
await assert.rejects(browser.window.uploadSkuPhoto({type:'image/jpeg',size:50},sdk,owner,track), error => error === uploadError);
assert.deepEqual(steps.map(([name]) => name), ['abdel_register_product_image','upload','abdel_abandon_product_image']);
assert.equal(new Set(steps.map(([,image]) => image)).size,1);
console.log('PASS browser registers the photo before upload and queues uncertain upload outcomes');

const rpcCalls = [];
const saveError = new Error('Product save failed');
const rpc = async (name, params) => {
    rpcCalls.push([name, params]);
    if (name === 'abdel_sku_product_save') throw saveError;
    throw new Error('Cleanup request failed');
};
await assert.rejects(browser.window.saveTest(rpc, {image_path:first}, first), error => error === saveError);
assert.deepEqual(rpcCalls.map(([name]) => name), ['abdel_sku_product_save','abdel_abandon_product_image']);
assert.equal(rpcCalls[1][1].p_path, first);
rpcCalls.length = 0;
await assert.rejects(browser.window.saveTest(rpc, {image_path:second}, ''), error => error === saveError);
assert.deepEqual(rpcCalls.map(([name]) => name), ['abdel_sku_product_save']);
console.log('PASS failed saves queue only a new upload and preserve the original error if cleanup also fails');
