import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStoreServer } from '../tools/serve.mjs';
const server = createStoreServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const profile = await mkdtemp(path.join(tmpdir(), 'abdel-admin-browser-'));
const chrome = spawn(process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--mute-audio', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket, sequence = 0, checks = 0;
const pending = new Map(), exceptions = [];
function check(condition, message) { if (!condition) throw new Error(message); checks++; }
function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timed out: ' + method)); }, 30000);
        pending.set(id, { resolve(value) { clearTimeout(timer); resolve(value); }, reject(error) { clearTimeout(timer); reject(error); } });
        socket.send(JSON.stringify({ id, method, params }));
    });
}
async function evaluate(expression) {
    const response = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
}
async function until(expression) {
    for (let i = 0; i < 80; i++) { if (await evaluate(expression)) return; await sleep(50); }
    throw new Error('Timed out waiting for: ' + expression);
}
async function screenshot(name) {
    const capture = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    const filename = path.join(tmpdir(), 'abdel-admin-' + name + '.png');
    await writeFile(filename, Buffer.from(capture.data, 'base64'));
    console.log('Screenshot: ' + filename);
}try {
 let port;for(let i=0;i<100;i++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await sleep(100);}}
 if(!port)throw Error('Chrome did not start');const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');socket=new WebSocket(target.webSocketDebuggerUrl);
 socket.addEventListener('message',event=>{const r=JSON.parse(event.data);if(r.method==='Runtime.exceptionThrown')exceptions.push(r.params.exceptionDetails);const p=pending.get(r.id);if(p){pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result);}});await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['*supabase.co/*','*/store-accounts.js']});await cdp('Page.navigate',{url:base+'/Abdel.html'});await until("window.AbdelCustomerFeatures && window.supabase?.createClient");
 await evaluate(`window.testUser={id:'00000000-0000-4000-8000-000000000002',name:'Customer',email:'customer@example.test',phone:'09000000000',role:'customer',verified:true};window.notes=[{id:1,title:'Reservation Approved',message:'Your order is ready.',read_at:null,created_at:'2026-11-20T00:00:00Z'},{id:2,title:'<img src=x onerror=alert(1)>',message:'A reply is available.',read_at:'2026-11-20T00:00:00Z',created_at:'2026-11-20T00:00:00Z'}];window.customerCalls=[];window.allowance={used:4,remaining:1,limit:5,reset_at:'2026-11-26T16:00:00Z'};window.liveProducts=items.filter(p=>p.id!==1).map(p=>({...p,stock:5,remaining:5,used:0}));liveProducts.push({id:30,name:'Uploaded Photo Product',category:'Phones',description:'New listing',price:250,stock:2,remaining:2,used:0,available:true,image_path:'00000000-0000-4000-8000-000000000001/11111111-1111-4111-8111-111111111111.jpg'});window.sdk={auth:{onAuthStateChange(callback){window.authListener=callback;},async signOut(){testUser=null;testUser=null;authListener('SIGNED_OUT');return {data:{}};}},async rpc(name,args){customerCalls.push([name,args]);if(name==='abdel_bootstrap')return {data:{user:testUser,products:liveProducts,bookingCount:0}};if(name==='abdel_store_info')return {data:{store_name:'Abdel Dry Goods Trading',address:'Digos City',phone:'09000000000',hours:'9 AM to 5 PM'}};if(name==='abdel_reservation_allowance')return {data:allowance};if(name==='abdel_notifications')return {data:notes};if(name==='abdel_read_notification'){notes.forEach(n=>n.read_at=new Date().toISOString());return {data:null};}return {data:[]};}};window.supabase.createClient=()=>sdk;`);
 await evaluate(await readFile(new URL('../assets/js/auth/store-accounts.js',import.meta.url),'utf8'));await until("document.getElementById('customerNotificationCount').textContent==='(1)'");
 check(await evaluate("!items.some(p=>p.id===1)&&items.some(p=>p.id===30)"),'Catalog follows live additions and removals');
 check(await evaluate("document.getElementById('storeContactInfo').textContent.includes('Digos City')&&document.title==='Abdel Reservix'"),'Public store settings shown');
 check(await evaluate("document.querySelector('img.product-photo')?.src.includes('/storage/v1/object/public/abdel-product-images/')"),'Uploaded photo shown in catalog');
 await evaluate('details(30)');check(await evaluate("document.querySelector('#dialogContent img.product-photo')!==null"),'Uploaded photo shown in product details');await evaluate('dialog.close()');
 await evaluate('showNotifications()');await until("document.getElementById('dialogTitle').textContent==='Notifications'");check(await evaluate("document.getElementById('dialogContent').textContent.includes('Your order is ready.')&&document.querySelector('#dialogContent img')===null"),'Notifications shown and escaped');
 await evaluate("document.getElementById('markNotificationsRead').click()");await until("document.getElementById('customerNotificationCount').textContent===''");check(await evaluate("customerCalls.some(c=>c[0]==='abdel_read_notification'&&c[1].p_id===null)"),'Customer marks own alerts read');

 await evaluate(`Object.assign(items.find(p=>p.id===30),{sku_model:'Demo',sku_category:'Phones',variant_label:'White'});items.push({...items.find(p=>p.id===30),id:31,variant_label:'Black',price:299,remaining:1});items.push({...items.find(p=>p.id===30),id:32,variant_label:'Blue',remaining:0});details(30)`);
 await evaluate("document.querySelector('[data-reserve-product]').click()");
 await until("!!document.querySelector('form [data-variant-id]')");
 check(await evaluate("document.querySelector('[data-variant-id=\"32\"]').disabled"),'Unavailable variant is disabled');
 await evaluate("document.querySelector('[data-variant-id=\"31\"]').click()");
 check(await evaluate("document.querySelector('[data-variant-id=\"31\"]').getAttribute('aria-pressed')==='true' && document.querySelector('input[name=quantity]').max==='1' && document.getElementById('dialogContent').textContent.includes('299 per unit')"),'Selecting a variant updates the reservation target');
 await evaluate('dialog.close()');
 await evaluate('reserve(30)');
 await until("document.querySelector('#dialogContent progress')?.value===4");
 check(await evaluate("!document.querySelector('#dialogContent button[type=submit]').disabled"),'Remaining slot enables reservation');
 await evaluate("allowance.used=5;allowance.remaining=0;reserve(30)");
 await until("document.querySelector('#dialogContent progress')?.value===5");
 check(await evaluate("document.querySelector('#dialogContent button[type=submit]').disabled && document.querySelector('#dialogContent').textContent.includes('Cancelled reservations are included')"),'Limit disables submission and shows required message');
 await evaluate('showReservations()');
 await until("document.querySelector('#reservationList progress')?.value===5");
 check(await evaluate("document.querySelector('#reservationList').textContent.includes('0 remaining') && document.querySelector('#reservationList').textContent.includes('Asia/Manila')"),'Reservation history shows usage and reset');
 await evaluate(await readFile(new URL('../assets/js/inventory/reservation-usage.js',import.meta.url),'utf8'));
 await evaluate(`window.review=document.body.appendChild(document.createElement('section'));renderReservationUsage(review,Array.from({length:3},(_,i)=>({customerId:'fixture',customer:'Test Customer',created_at:new Date().toISOString(),status:'Cancelled',id:'ref-'+i,cancellation_reason:'Manual reason'})),()=> 'Speaker')`);
 check(await evaluate("review.textContent.includes('3 of 5 today') && review.textContent.includes('Review cancellations (3)') && review.textContent.includes('Manual reason')"),'Admin sees usage and cancellation review history');

 await evaluate(await readFile(new URL('../assets/js/inventory/inventory-sku.js',import.meta.url),'utf8'));
 await evaluate(`window.skuHost=document.body.appendChild(document.createElement('section'));window.skuCalls=[];mountInventorySku(skuHost,{products:[{id:100,sku:'HL-1-S',name:'Headlight',variant_label:'Small',price:100,remaining:6},{id:101,sku:'SP-1',name:'Speaker',price:200,remaining:3}],rpc:async(name,args)=>{skuCalls.push([name,args]);return args.p_reference;},refresh:async()=>{}});Array.from(skuHost.querySelectorAll('button')).find(b=>b.textContent==='Quick Stock Out').click()`);
 check(await evaluate("skuHost.querySelector('dialog').open && skuHost.textContent.includes('HL-1-S')"),'Quick Stock Out opens in the admin inventory panel');
 await evaluate(`var skuForm=skuHost.querySelector('dialog form');skuForm.elements.quantity.value=2;Array.from(skuForm.querySelectorAll('button')).find(b=>b.textContent==='Add product').click();var skuSearch=skuForm.elements.search;skuSearch.value='SP-1';skuSearch.dispatchEvent(new Event('input'));skuForm.elements.quantity.value=1;Array.from(skuForm.querySelectorAll('button')).find(b=>b.textContent==='Add product').click()`);
 check(await evaluate("skuForm.textContent.includes('4 available after') && skuForm.textContent.includes('2 available after')"),'Cart previews remaining quantity for both products');
 await evaluate('skuForm.requestSubmit()');
 await until("skuHost.textContent.includes('Stock out recorded. Reference')");
 check(await evaluate("skuCalls.length===1 && skuCalls[0][1].p_items.length===2"),'Both products submit in one transaction');


 await evaluate(`window.skuProducts=[{id:1,sku:'HL-1-S',name:'Headlight',category:'Lights',sku_category:'Headlights',price:100,remaining:9},{id:2,sku:'SP-2',name:'Speaker',category:'Audio',price:250,remaining:2},{id:3,sku:'SP-3',name:'Spare speaker',category:'Audio',price:50,remaining:0}];mountInventorySku(skuHost,{products:skuProducts,rpc:async(name,args)=>{skuCalls.push([name,args]);return name==='abdel_inventory_categories'?[{name:'Headlights',prefix:'HL'}]:null;},refresh:async()=>{}})`);
 check(await evaluate("skuHost.querySelectorAll('tbody tr').length===3 && skuHost.querySelector('[aria-label=\"Stock Out for SP-3\"]').disabled"),'Table renders all stock states and disables out-of-stock actions');
 await evaluate(`var tableSearch=skuHost.querySelector('input[type=search]');var filters=skuHost.querySelectorAll('.sku-filters select');tableSearch.value='hl-1';tableSearch.dispatchEvent(new Event('input'))`);
 check(await evaluate("skuHost.querySelectorAll('tbody tr').length===1 && skuHost.querySelector('tbody th').textContent==='HL-1-S'"),'SKU search filters rows');
 await evaluate(`tableSearch.value='speaker';tableSearch.dispatchEvent(new Event('input'));filters[0].value='Audio';filters[1].value='low';filters[1].dispatchEvent(new Event('change'))`);
 check(await evaluate("skuHost.querySelector('tbody th').textContent==='SP-2' && skuHost.querySelectorAll('tbody tr').length===1"),'Name, category and stock filters combine');
 await evaluate(`tableSearch.value='';filters[0].value='';filters[1].value='';filters[1].dispatchEvent(new Event('change'));skuHost.querySelector('[data-sort=price] button').click()`);
 check(await evaluate("skuHost.querySelector('tbody th').textContent==='SP-3'"),'Price sorts numerically');
 await evaluate(`skuHost.querySelector('[aria-label="Edit SKU for HL-1-S"]').click()`);
 await until("skuHost.querySelector('dialog').open");
 await evaluate(`skuHost.querySelector('dialog form').elements.sku_variant.value='M';skuHost.querySelector('dialog form').requestSubmit()`);
 await until("skuCalls.some(([name,args])=>name==='abdel_sku_product_save' && args.p_product.sku_variant==='M')");

 await evaluate("testUser=null;authListener('SIGNED_OUT')");check(await evaluate("!dialog.open&&document.getElementById('customerNotificationCount').textContent===''"),'Sign-out clears alerts');
 await evaluate('showNotifications()');check(await evaluate("document.getElementById('storeAuthForm')!==null"),'Notifications require sign-in');check(exceptions.length===0,'Browser exceptions: '+JSON.stringify(exceptions));console.log('Passed '+checks+' customer integration checks. All Auth and RPC calls mocked.');
}finally{socket?.close();chrome.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}