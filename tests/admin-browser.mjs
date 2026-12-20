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
}
try {
    let port;
    for (let i = 0; i < 100; i++) {
        try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
        catch { await sleep(100); }
    }
    if (!port) throw new Error('Chrome did not start.');
    const target = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find(t => t.type === 'page');
    socket = new WebSocket(target.webSocketDebuggerUrl);
    socket.addEventListener('message', event => {
        const response = JSON.parse(event.data);
        if (response.method === 'Runtime.exceptionThrown') exceptions.push(response.params.exceptionDetails);
        const request = pending.get(response.id);
        if (request) { pending.delete(response.id); response.error ? request.reject(new Error(JSON.stringify(response.error))) : request.resolve(response.result); }
    });
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
    await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
    await cdp('Network.setBlockedURLs', { urls: ['*supabase.co/*'] });
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: base + '/admin.html' });
    await until("typeof loadAdminDashboard==='function' && !adminState.loading");
    check(await evaluate("adminElement('adminShell').hidden && !adminElement('adminLoginForm').hidden"), 'Anonymous visitors saw private dashboard content.');
    await evaluate(`(() => {
        const products=photographedCatalog.map((p,i)=>({...p,available:true,sku_model:p.name,sku:"TEST-"+(i+1),sku_category:"Accessories",stock:10,used:0,remaining:10}));
        const customer={id:'customer',name:'Test Customer',phone:'09000000000',email:'customer@example.test',role:'customer',verified:true};
        const owner={...customer,id:'owner',name:'Store Admin',email:'admin@example.test',role:'owner'};
        const rows=['Pending','Pending','Approved','Approved','Collected'].map((status,i)=>({id:'AD-TEST-'+i,item:products[i].id,customer:i===1?'<img src=x onerror=alert(1)>':'Test Customer',email:'customer@example.test',phone:'09000000000',quantity:1,pickup:localDate(1),unitPrice:850,status}));
        const questions=[{id:'IQ-1',subject:'Product question',question:'<script>alert(1)</script> Does it include a cable?',name:'Test Customer',contact:'09000000000',email:'customer@example.test',reply:'',created_at:new Date().toISOString()},{id:'IQ-2',subject:'Pickup hours',question:'When may I collect?',name:'Another Customer',contact:'09000000000',email:'another@example.test',reply:'During store opening hours.',created_at:new Date().toISOString()}];
        window.adminMock={user:null,owner,customer,calls:[],denyAdmin:false,products,rows,questions};
        storeSupabase={
            channel(){return {on(){return this},subscribe(){return this}}},
            removeChannel(){},
            from(){return {select:async()=>({data:[]})}},
            auth:{
            async signInWithPassword(p){adminMock.user=p.email.startsWith('admin')?owner:customer;return {data:{user:adminMock.user},error:null}},
            async signOut(){adminMock.user=null;return {error:null}},
            async resetPasswordForEmail(){return {error:null}}
        },async rpc(name,p){
            adminMock.calls.push([name,p]);
            if(name==='abdel_bootstrap')return {data:{user:adminMock.user,products,bookingCount:0}};
            if(adminMock.denyAdmin || adminMock.user?.role!=='owner' || !adminMock.user?.verified)return {error:{message:'FORBIDDEN: Only the store owner can access this feature.'}};
            if(name==='abdel_admin_data')return {data:{movements:[{id:1,kind:'Stock in',quantity:8,created_at:new Date().toISOString()},{id:2,kind:'Stock out',reason:'Physical Purchase',quantity:-3,transaction_reference:'SALE-1',created_at:new Date().toISOString()}]}};
            if(name==='abdel_reservations')return {data:rows};
            if(name==='abdel_inquiries')return {data:questions};
            if(name==='abdel_change_reservation'){rows.find(row=>row.id===p.p_id).status=p.p_status;return {data:null}};
            if(name==='abdel_inventory_categories')return {data:[{name:'Accessories',prefix:'ACC'}]};
            if(name==='abdel_save_inventory'){p.p_products.forEach(change=>{const product=products.find(p=>p.id===change.id);Object.assign(product,change,{remaining:change.stock-product.used})});return {data:null}};
            if(name==='abdel_chat_send'){
                const q=questions.find(q=>q.id===p.p_id);
                q.messages=[{id:1,sender_role:'owner',body:p.p_body,created_at:new Date().toISOString()}];
                return {data:q.id};
            }
            if(name==='abdel_reply'){questions.find(q=>q.id===p.p_id).reply=p.p_reply;return {data:null}};
            return {error:{message:'Unexpected mock request'}};
        }};
    })()`);
    await evaluate('loadAdminDashboard()');
    check(await evaluate("adminElement('adminShell').hidden && adminState.reservations.length===0"), 'Anonymous visitor accessed records.');
    await evaluate("adminElement('adminEmail').value='customer@example.test';adminElement('adminPassword').value='Correct-Horse-12345';adminElement('adminLoginForm').requestSubmit()");
    await until("!adminState.loading && accountState.user?.role==='customer'");
    check(await evaluate("adminElement('adminShell').hidden && adminElement('gateTitle').textContent==='Admin access only'"), 'Customer login opened dashboard.');
    check(await evaluate("!adminMock.calls.some(([name])=>name==='abdel_reservations'||name==='abdel_inquiries')"), 'Customer triggered private admin queries.');
    await evaluate("adminMock.user={...adminMock.owner,verified:false};loadAdminDashboard()");
    check(await evaluate("adminElement('adminShell').hidden && !adminMock.calls.some(([name])=>name==='abdel_reservations')"), 'Unverified owner accessed private data.');
    await evaluate('adminSignOut()');
    await evaluate("adminElement('adminEmail').value='admin@example.test';adminElement('adminPassword').value='Correct-Horse-12345';adminElement('adminLoginForm').requestSubmit()");
    await until("!adminElement('adminShell').hidden");
    check(await evaluate("document.querySelectorAll('.admin-stat').length===4 && adminElement('navPending').textContent==='2' && adminElement('navQuestions').textContent==='1'"), 'Overview counts are incorrect.');
    check(await evaluate("!document.querySelector('#adminContent img[src=x]')"), 'Customer name injected HTML.');
    await screenshot('desktop');
    await evaluate("document.querySelector('[data-admin-tab=reservations]').click()");
    check(await evaluate("document.querySelectorAll('.admin-table tbody tr').length===5"), 'Reservation list incomplete.');
    await evaluate("adminElement('adminSearch').value='AD-TEST-2';adminElement('adminSearch').dispatchEvent(new Event('input',{bubbles:true}))");
    check(await evaluate("document.querySelectorAll('.admin-table tbody tr').length===1 && document.activeElement!==null"), 'Reservation search failed.');
    await evaluate("adminElement('adminSearch').value='';adminElement('adminSearch').dispatchEvent(new Event('input',{bubbles:true}));adminElement('adminFilter').value='Pending';adminElement('adminFilter').dispatchEvent(new Event('change',{bubbles:true}))");
    check(await evaluate("document.querySelectorAll('.admin-table tbody tr').length===2"), 'Status filter failed.');
    await evaluate("document.querySelector('[data-reservation-id=AD-TEST-0][data-next-status=Approved]').click()");
    await until("adminMock.rows[0].status==='Approved' && !adminState.loading");
    check(await evaluate("adminElement('adminMessage').textContent.includes('Approved')"), 'Approval feedback missing.');
    await evaluate("document.querySelector('[data-reservation-id=AD-TEST-1][data-next-status=Rejected]').click()");
    await until("adminMock.rows[1].status==='Rejected' && !adminState.loading");
    check(await evaluate("adminElement('navPending').textContent==='0'"), 'Rejection did not refresh pending count.');
    await evaluate("adminElement('adminFilter').value='Approved';adminElement('adminFilter').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-reservation-id=AD-TEST-2][data-next-status=Collected]').click()");
    await until("adminMock.rows[2].status==='Collected' && !adminState.loading");
    check(await evaluate("adminMock.calls.some(([name,p])=>name==='abdel_change_reservation'&&p.p_id==='AD-TEST-2'&&p.p_status==='Collected')"), 'Collection did not use guarded RPC.');
    await evaluate("document.querySelector('[data-reservation-id=AD-TEST-3][data-next-status=Cancelled]').click()");
    await until("adminMock.rows[3].status==='Cancelled' && !adminState.loading");
    check(await evaluate("adminMock.rows[3].status==='Cancelled'"), 'Cancellation failed.');
    await evaluate("openAdminTab('inventory')");
    check(await evaluate("!document.getElementById('adminInventoryForm') && !!document.querySelector('.sku-table')"), 'Only the SKU inventory is shown.');
    check(await evaluate("!document.querySelector('.sku-actions').textContent.includes('Quick Stock Out')"), 'Inventory toolbar has no duplicate Quick Stock Out button.');
    await evaluate("document.querySelector('[aria-label=\"Edit SKU for TEST-1\"]').click()");
    await until("!!document.querySelector('.sku-inventory dialog form input[name=stock]')");
    await evaluate("document.querySelector('[data-editor-stock-out]').click()");
    check(await evaluate("document.querySelector('.cashier-workspace input[name=search]')?.value==='TEST-1'"), 'Edit product opens Quick Stock Out for the selected SKU.');
    await evaluate("document.querySelector('.sku-inventory dialog').close()");
    await evaluate("document.querySelector('[aria-label=\"Edit SKU for TEST-1\"]').click()");
    await until("!!document.querySelector('.sku-inventory dialog form input[name=stock]')");
    await evaluate("const stock=document.querySelector('.sku-inventory dialog input[name=stock]');stock.value='20';stock.form.requestSubmit()");
    await until("adminMock.products[0].stock===20 && !adminState.loading");
    check(await evaluate("adminMock.calls.findLast(([name])=>name==='abdel_save_inventory')[1].p_products.length===1"), 'SKU stock editor saves only the selected product.');
    await evaluate("document.querySelector('[data-admin-tab=inquiries]').click()");
    await until("document.querySelectorAll('.inbox-row').length===2");
    await evaluate("document.querySelector('.inbox-row').click()");
    check(await evaluate("!document.querySelector('#adminContent script, #adminContent img[onerror]')"), 'Inquiry content was not escaped.');
    await evaluate("const chatForm=document.querySelector('.inbox-composer');chatForm.querySelector('textarea').value='Yes, the cable is included.';chatForm.requestSubmit()");
    await until("document.querySelector('.inbox-messages').textContent.includes('Yes, the cable is included.')");
    await evaluate("adminMock.denyAdmin=true;loadAdminDashboard()");
    check(await evaluate("adminElement('adminShell').hidden && adminState.reservations.length===0 && !adminElement('adminContent').textContent && !dialog.open"), 'Server denial left private data visible.');
    await evaluate('adminMock.denyAdmin=false;loadAdminDashboard()');
    await evaluate("openAdminTab('reports')");
    check(await evaluate("document.querySelectorAll('#reportStatuses tr').length===5 && document.querySelector('#reportTotals').textContent.includes('Available units')"), 'Reports displays reservation and inventory totals.');
    check(await evaluate("document.getElementById('reportTo').value===new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Manila'}).format(new Date())"), 'Report end date defaults to today in Manila.');
    await until("document.querySelectorAll('#reportGraphs .report-chart').length===5");
    check(await evaluate("Array.from(document.querySelectorAll('#reportGraphs .report-column')).some(column=>column.querySelector('.report-column-label').textContent==='Units sold' && column.querySelector('.report-column-bar').textContent==='3')"), 'Physical purchase chart uses recorded stock out quantities.');
    await evaluate("const range=document.querySelector('#reportChartsTitle + div select');range.value='Weekly';range.dispatchEvent(new Event('change'))");
    check(await evaluate("(Date.parse(document.getElementById('reportTo').value)-Date.parse(document.getElementById('reportFrom').value))===6*86400000"),'Weekly report includes seven Manila dates.');
    await evaluate("const reportStart=document.getElementById('reportFrom');reportStart.value='2099-01-01';reportStart.dispatchEvent(new Event('change'))");
    check(await evaluate("Array.from(document.querySelectorAll('#reportStatuses td')).every(cell=>cell.textContent==='0')"), 'Reports date filter works.');
    await evaluate("openAdminTab('overview')");
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    check(await evaluate('document.documentElement.scrollWidth<=innerWidth'), 'Mobile overview overflow.');
    check(await evaluate("getComputedStyle(adminElement('adminMobileSignOut')).display!=='none'"), 'Mobile sign-out is inaccessible.');
    await screenshot('mobile');
    for (const tab of ['reservations','inventory','inquiries']) {
        await evaluate(`openAdminTab('${tab}')`);
        check(await evaluate('document.documentElement.scrollWidth<=innerWidth'), 'Mobile overflow on ' + tab);
    }
    await evaluate("adminMock.user=adminMock.customer;api()");
    check(await evaluate("adminElement('adminShell').hidden && !adminElement('adminContent').textContent && adminState.inquiries.length===0"), 'Role revocation left private UI visible.');
    await evaluate('adminMock.user=adminMock.owner;loadAdminDashboard();');
    await evaluate("adminElement('adminMobileSignOut').click()");
    await until("!accountState.user && !adminState.loading");
    check(await evaluate("adminElement('adminShell').hidden && !adminElement('adminLoginForm').hidden"), 'Sign-out did not remove admin access.');
    check(exceptions.length === 0, 'Unexpected browser exceptions: ' + JSON.stringify(exceptions));
    console.log('Passed ' + checks + ' admin browser checks. Supabase network blocked; no live account, email, or data writes.');
} finally {
    if (socket) socket.close();
    chrome.kill();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
}
