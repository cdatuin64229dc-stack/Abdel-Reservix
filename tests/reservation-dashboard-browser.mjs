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
    socket.addEventListener('message',event=>{const r=JSON.parse(event.data);if(r.method==='Runtime.exceptionThrown')exceptions.push(r.params.exceptionDetails);const p=pending.get(r.id);if(p){pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result);}});
    await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['*supabase.co/*','*/reservation-dashboard.js']});
    await cdp('Page.navigate',{url:base+'/admin.html'});await until("window.supabase?.createClient && document.getElementById('dashboardLogin')!==null");
    await evaluate(`window.testCalls=[];window.testUser=null;window.failRead=false;window.failReply=false;window.testQuestions=[{id:'q-1',name:'Question Customer',email:'question@example.test',contact:'09000000000',subject:'Speaker stock',question:'Is this available?',reply:null},{id:'q-2',name:'Other Customer',email:'other@example.test',contact:'09000000001',subject:'<img src=x onerror=alert(1)>',question:'What time do you close?',reply:'At 5 PM.'}];window.testRows=[
      {id:'ref-1',customer:'First Customer',email:'first@example.test',phone:'09000000000',item:1,quantity:2,unitPrice:120,pickup:'2026-11-22',status:'Pending'},
      {id:'ref-2',customer:'<img src=x onerror=alert(1)>',email:'second@example.test',phone:'09000000001',item:2,quantity:1,unitPrice:350,pickup:'2026-11-23',status:'Approved'}];
      window.confirm=()=>true;
      window.supabase.createClient=()=>({auth:{onAuthStateChange(cb){window.testListener=cb;},async signInWithPassword(data){testCalls.push(['login',data]);if(data.password==='wrong')return {error:{message:'Invalid login credentials'}};testUser={id:'owner',name:'Owner',email:data.email,verified:true,role:'owner'};return {data:{}};},async signOut(){testUser=null;testListener('SIGNED_OUT');return {}; }},async rpc(name,args){testCalls.push([name,args]);if(name==='abdel_bootstrap'&&window.holdBootstrap)return new Promise(()=>{});if(name==='abdel_bootstrap')return {data:{user:testUser,products:[{id:1,name:'Bluetooth Speaker'},{id:2,name:'Solar Light Bulb'}]}};if(name==='abdel_reservations'){if(failRead)return {error:{message:'Owner access required'}};return {data:testRows};}if(name==='abdel_inquiries')return {data:testQuestions};if(name==='abdel_reply'){if(failReply)return {error:{message:'Reply save failed'}};testQuestions.find(q=>q.id===args.p_id).reply=args.p_reply;return {data:null};}if(name==='abdel_change_reservation'){testRows.find(r=>r.id===args.p_id).status=args.p_status;return {data:null};}return {data:null};}});`);
    const code=await readFile(new URL('../assets/js/admin/reservation-dashboard.js',import.meta.url),'utf8');await evaluate(code);await sleep(80);
    check(await evaluate("document.getElementById('dashboardShell').hidden && !document.getElementById('dashboardLogin').hidden"),'Anonymous visitors gated');
    check(await evaluate("!testCalls.some(c=>['abdel_reservations','abdel_inquiries'].includes(c[0]))"),'No anonymous private reads');
    await evaluate("document.getElementById('dashboardEmail').value='owner@example.test';document.getElementById('dashboardPassword').value='wrong';document.getElementById('dashboardLogin').requestSubmit()");await sleep(80);
    check(await evaluate("document.getElementById('gateMessage').textContent==='Invalid login credentials'"),'Login error displayed');
    await evaluate("testUser={id:'customer',name:'Customer',email:'customer@example.test',verified:true,role:'customer'};document.getElementById('dashboardRefresh').click()");await sleep(80);
    check(await evaluate("document.getElementById('dashboardShell').hidden&&!testCalls.some(c=>['abdel_reservations','abdel_inquiries'].includes(c[0]))"),'Customer denied private reads');
    await evaluate("testUser={id:'owner',name:'Owner',email:'owner@example.test',verified:false,role:'owner'};document.getElementById('dashboardRefresh').click()");await sleep(80);
    check(await evaluate("document.getElementById('dashboardShell').hidden&&!testCalls.some(c=>['abdel_reservations','abdel_inquiries'].includes(c[0]))"),'Unverified owner denied');
    await evaluate("testUser={id:'owner',name:'Owner',email:'owner@example.test',verified:true,role:'owner'};document.getElementById('dashboardRefresh').click()");await until("!document.getElementById('dashboardShell').hidden");
    check(await evaluate("document.querySelectorAll('#reservationRows tr').length===2 && document.getElementById('statPending').textContent==='1' && document.getElementById('statApproved').textContent==='1'"),'Owner sees reservations and counts');
    check(await evaluate("document.querySelector('#reservationRows img')===null && document.getElementById('reservationRows').textContent.includes('<img src=x')"),'Customer text escaped');
    check(await evaluate("document.getElementById('reservationRows').textContent.includes('first@example.test')&&document.getElementById('reservationRows').textContent.includes('240.00')"),'Customer details and reservation totals');
    await evaluate("document.getElementById('reservationFilter').value='Pending';document.getElementById('reservationFilter').dispatchEvent(new Event('change'))");
    check(await evaluate("document.querySelectorAll('#reservationRows tr').length===1"),'Status filter');
    await evaluate("document.getElementById('reservationFilter').value='All';document.getElementById('reservationFilter').dispatchEvent(new Event('change'));document.getElementById('reservationSearch').value='Solar';document.getElementById('reservationSearch').dispatchEvent(new Event('input'))");
    check(await evaluate("document.querySelectorAll('#reservationRows tr').length===1"),'Product search');
    await evaluate("document.getElementById('reservationSearch').value='';document.getElementById('reservationSearch').dispatchEvent(new Event('input'));document.querySelector('[data-id=ref-1][data-status=Approved]').click()");await until("document.getElementById('statApproved').textContent==='2'");
    check(await evaluate("testCalls.some(c=>c[0]==='abdel_change_reservation'&&c[1].p_id==='ref-1'&&c[1].p_status==='Approved')"),'Approval saved through guarded RPC');
    await evaluate("document.querySelector('[data-id=ref-1][data-status=Collected]').click()");await until("document.getElementById('statCollected').textContent==='1'");check(true,'Collected status refreshes');
    check(await evaluate("document.querySelectorAll('.inquiry-card').length===2&&document.getElementById('inquirySummary').textContent==='1 awaiting reply'"),'Owner sees enquiries and unanswered count');
    check(await evaluate("document.querySelector('#inquiryRows img')===null&&document.getElementById('inquiryRows').textContent.includes('question@example.test')"),'Enquiry text escaped and customer shown');
    await evaluate("document.getElementById('inquiryFilter').value='Unanswered';document.getElementById('inquiryFilter').dispatchEvent(new Event('change'))");check(await evaluate("document.querySelectorAll('.inquiry-card').length===1"),'Unanswered filter');
    await evaluate("document.getElementById('inquiryFilter').value='All';document.getElementById('inquiryFilter').dispatchEvent(new Event('change'));document.getElementById('inquirySearch').value='closing';document.getElementById('inquirySearch').dispatchEvent(new Event('input'))");check(await evaluate("!document.getElementById('inquiryEmpty').hidden"),'Enquiry search empty state');
    await evaluate("document.getElementById('inquirySearch').value='Speaker';document.getElementById('inquirySearch').dispatchEvent(new Event('input'))");check(await evaluate("document.querySelectorAll('.inquiry-card').length===1"),'Enquiry subject search');
    check(await evaluate("document.querySelectorAll('[data-open-inquiry]').length===1&&document.querySelector('form[data-inquiry]')===null"),'Enquiries begin as compact customer rows');
    await evaluate("document.querySelector('[data-open-inquiry=q-1]').click()");
    await evaluate("document.querySelector('[data-inquiry=q-1] textarea').value='Yes, it is available.';document.querySelector('[data-inquiry=q-1] textarea').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-inquiry=q-1]').requestSubmit()");await until("document.getElementById('inquirySummary').textContent==='0 awaiting reply'");
    check(await evaluate("testCalls.some(c=>c[0]==='abdel_reply'&&c[1].p_id==='q-1'&&c[1].p_reply==='Yes, it is available.')"),'Reply saved through owner RPC');
    await evaluate("failReply=true;document.querySelector('[data-inquiry=q-1] textarea').value='Draft update';document.querySelector('[data-inquiry=q-1] textarea').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-inquiry=q-1]').requestSubmit()");await until("document.getElementById('inquiryMessage').textContent.includes('Reply save failed')");
    check(await evaluate("document.querySelector('[data-inquiry=q-1] textarea').value==='Draft update'"),'Failed reply preserves draft');
    await evaluate("failReply=false;document.querySelector('[data-inquiry=q-1]').requestSubmit()");await until("testQuestions[0].reply==='Draft update' && !document.getElementById('dashboardShell').hidden");check(true,'Edit existing reply');
    await evaluate("document.getElementById('inquirySearch').value='';document.getElementById('inquirySearch').dispatchEvent(new Event('input'));document.querySelector('[data-inquiry=q-1] textarea').value='Keep this draft';document.querySelector('[data-inquiry=q-1] textarea').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-open-inquiry=q-2]').click()");
    check(await evaluate("document.querySelectorAll('form[data-inquiry]').length===1&&document.querySelector('[data-inquiry=q-2]')!==null"),'Only one customer chat opens at a time');
    await evaluate("document.querySelector('[data-open-inquiry=q-1]').click()");check(await evaluate("document.querySelector('[data-inquiry=q-1] textarea').value==='Keep this draft'"),'Switching chats preserves unsent drafts');
    await evaluate("document.querySelector('[data-open-inquiry=q-1]').click()");check(await evaluate("document.querySelector('form[data-inquiry]')===null"),'Close chat returns to compact rows');
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});check(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Mobile layout');
    await screenshot('reservations-mobile');
    await evaluate("failRead=true;document.getElementById('dashboardRefresh').click()");await until("document.getElementById('gateMessage').textContent==='Owner access required'");
    check(await evaluate("document.getElementById('dashboardShell').hidden&&document.getElementById('reservationRows').textContent===''"),'Read failure removes private contents');
    await evaluate("failRead=false;testUser=null;document.getElementById('gateSignOut').click()");await sleep(80);
    check(await evaluate("document.getElementById('dashboardShell').hidden&&!document.getElementById('dashboardLogin').hidden"),'Sign-out clears dashboard');
    await evaluate("document.getElementById('dashboardEmail').value='owner@example.test';document.getElementById('dashboardPassword').value='Correct1!';document.getElementById('dashboardLogin').requestSubmit()");await until("!document.getElementById('dashboardShell').hidden");check(true,'Owner login succeeds');
    const loginCount=await evaluate("testCalls.filter(c=>c[0]==='login').length");
    await evaluate("holdBootstrap=true;document.getElementById('dashboardRefresh').click()");await sleep(80);
    check(await evaluate("!document.getElementById('dashboardLoading').hidden&&document.getElementById('adminGate').hidden&&document.getElementById('dashboardShell').hidden"),'Saved-session check hides sign-in form while loading');
    await sleep(15200);await until("!document.getElementById('dashboardRetry').hidden");
    check(await evaluate("document.getElementById('dashboardLoading').hidden&&document.getElementById('gateMessage').textContent.includes('taking too long')"),'Stalled reads show bounded connection error');
    await evaluate("holdBootstrap=false;document.getElementById('dashboardRetry').click()");await until("!document.getElementById('dashboardShell').hidden");
    check(await evaluate("testCalls.filter(c=>c[0]==='login').length==="+loginCount+"&&document.getElementById('dashboardLoading').hidden"),'Retry restores saved owner session without another login');
    await evaluate("testListener('SIGNED_OUT')");check(await evaluate("document.getElementById('dashboardShell').hidden&&document.getElementById('reservationRows').textContent===''&&document.getElementById('inquiryRows').textContent===''"),'External sign-out hides private data immediately');
    check(exceptions.length===0,'Unexpected exceptions: '+JSON.stringify(exceptions));console.log('Passed '+checks+' reservation dashboard browser checks; all Auth and database writes mocked.');
}finally{socket?.close();chrome.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
