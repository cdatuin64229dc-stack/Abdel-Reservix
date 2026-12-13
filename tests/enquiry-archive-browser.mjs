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
}try{
 let port;for(let i=0;i<100;i++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await sleep(100);}}
 if(!port)throw Error('Chrome did not start');const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');socket=new WebSocket(target.webSocketDebuggerUrl);socket.addEventListener('message',event=>{const r=JSON.parse(event.data);if(r.method==='Runtime.exceptionThrown')exceptions.push(r.params.exceptionDetails);const p=pending.get(r.id);if(p){pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result);}});await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['*supabase.co/*','*/reservation-dashboard.js']});await cdp('Page.navigate',{url:base+'/admin.html'});await until("window.AbdelAdminFeatures&&window.AbdelInquiryConversation&&window.supabase?.createClient");
 await evaluate(`window.currentUser={id:'owner',name:'Owner',email:'owner@example.test',role:'owner',verified:true};window.archiveCalls=[];window.failArchive=false;window.questions=[
 {id:'q-2',name:'Maria',email:'maria@example.test',contact:'09000000001',subject:'Solar Light Bulb',question:'How much?',reply:'350',created_at:'2026-11-18T00:00:00Z',last_activity_at:'2026-11-18T01:00:00Z',archived_at:null,needs_reply:false,messages:[{id:2,sender_role:'owner',body:'350',created_at:'2026-11-18T01:00:00Z'}]},
 {id:'q-1',name:'Cliff',email:'cliff@example.test',contact:'09000000000',subject:'Bluetooth Speaker',question:'Available?',reply:'Yes',created_at:'2026-11-17T00:00:00Z',last_activity_at:'2026-11-19T00:00:00Z',archived_at:null,needs_reply:true,messages:[{id:1,sender_role:'owner',body:'Yes',created_at:'2026-11-17T01:00:00Z'},{id:3,sender_role:'customer',body:'Can I collect it?',created_at:'2026-11-19T00:00:00Z'}]},
 {id:'q-3',name:'Ana',email:'ana@example.test',contact:'09000000002',subject:'Phone Case',question:'Which model?',reply:'',created_at:'2026-11-16T00:00:00Z',last_activity_at:'2026-11-16T00:00:00Z',archived_at:'2026-11-17T00:00:00Z',needs_reply:true,messages:[]}];
 window.supabase.createClient=()=>({auth:{onAuthStateChange(cb){window.archiveListener=cb;},async signOut(){currentUser=null;archiveListener('SIGNED_OUT');return {};}},async rpc(name,args){archiveCalls.push([name,args]);if(name==='abdel_bootstrap')return {data:{user:currentUser,products:[]}};if(name==='abdel_inquiries')return {data:questions};if(name==='abdel_reservations'||name==='abdel_notifications')return {data:[]};if(name==='abdel_admin_data')return {data:{products:[],customers:[currentUser],movements:[],settings:{store_name:'Abdel Dry Goods Trading'}}};if(name==='abdel_archive_inquiry'){if(failArchive)return {error:{message:'Archive failed'}};questions.find(q=>q.id===args.p_id).archived_at=args.p_archived?new Date().toISOString():null;return {data:null};}if(name==='abdel_reply'){const q=questions.find(q=>q.id===args.p_id);q.reply=args.p_reply;q.needs_reply=false;q.last_activity_at=new Date().toISOString();q.messages.push({id:5,sender_role:'owner',body:args.p_reply,created_at:q.last_activity_at});return {data:null};}return {data:null};}});const originalInterval=window.setInterval;window.setInterval=(callback,delay)=>{if(delay===30000)window.pollEnquiries=callback;return originalInterval(callback,delay);};`);
 await evaluate(await readFile(new URL('../assets/js/admin/reservation-dashboard.js',import.meta.url),'utf8'));await until("!document.getElementById('dashboardShell').hidden");
 check(await evaluate("document.getElementById('inquiryArchiveView').value==='Active'&&document.querySelectorAll('[data-open-inquiry]').length===2"),'Archived conversations hidden by default');check(await evaluate("document.querySelector('[data-open-inquiry]').dataset.openInquiry==='q-1'"),'Most recent message first instead of question creation date');check(await evaluate("document.getElementById('inquirySummary').textContent==='1 awaiting reply'"),'Archived unanswered chats excluded from active attention count');
 await evaluate("document.querySelector('[data-archive-inquiry=q-1]').click()");await until("!document.getElementById('dashboardShell').hidden&&document.querySelector('[data-open-inquiry=q-1]')===null");check(await evaluate("questions.find(q=>q.id==='q-1').archived_at!==null&&archiveCalls.some(c=>c[0]==='abdel_archive_inquiry'&&c[1].p_archived===true)"),'Archive saved through owner RPC');
 await evaluate("document.getElementById('inquiryArchiveView').value='Archived';document.getElementById('inquiryArchiveView').dispatchEvent(new Event('change'))");check(await evaluate("document.querySelectorAll('[data-open-inquiry]').length===2"),'Archived filter finds preserved chats');await evaluate("document.querySelector('[data-open-inquiry=q-1]').click()");check(await evaluate("document.querySelectorAll('.conversation-message').length===3"),'Archived chat retains full conversation');
 await evaluate("document.querySelector('[data-inquiry=q-1] textarea').value='Tomorrow is fine.';document.querySelector('[data-inquiry=q-1]').requestSubmit()");await until("document.getElementById('inquiryMessage').textContent.includes('Your reply was saved')");check(await evaluate("questions.find(q=>q.id==='q-1').archived_at!==null"),'Store reply keeps archived state');
 await evaluate("document.querySelector('[data-archive-inquiry=q-1]').click()");await until("!document.getElementById('dashboardShell').hidden&&document.querySelector('[data-open-inquiry=q-1]')===null");check(await evaluate("questions.find(q=>q.id==='q-1').archived_at===null"),'Manual unarchive');
 await evaluate("document.getElementById('inquiryArchiveView').value='Active';document.getElementById('inquiryArchiveView').dispatchEvent(new Event('change'));document.querySelector('[data-archive-inquiry=q-1]').click()");await until("!document.getElementById('dashboardShell').hidden&&document.querySelector('[data-open-inquiry=q-1]')===null");
 await evaluate("var q=questions.find(q=>q.id==='q-1');q.archived_at=null;q.needs_reply=true;q.last_activity_at=new Date(Date.now()+1000).toISOString();q.messages.push({id:6,sender_role:'customer',body:'Another question',created_at:q.last_activity_at});pollEnquiries()");await until("document.querySelector('[data-open-inquiry]')?.dataset.openInquiry==='q-1'");check(await evaluate("document.querySelector('[data-open-inquiry=q-1]')!==null"),'New customer reply reappears in Active on automatic refresh');
 await evaluate("var q=questions.find(q=>q.id==='q-2');q.last_activity_at=new Date(Date.now()+10000).toISOString();pollEnquiries()");await until("document.querySelector('[data-open-inquiry]')?.dataset.openInquiry==='q-2'");check(true,'Automatic refresh reorders recent conversations');
 await evaluate("document.querySelector('[data-open-inquiry=q-1]').click();var field=document.querySelector('[data-inquiry=q-1] textarea');field.value='Unsent draft';field.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-refresh-inquiry]').click()");await sleep(100);check(await evaluate("document.querySelector('[data-inquiry=q-1] textarea').value==='Unsent draft'"),'Refresh chat preserves unsent draft');
 await evaluate("failArchive=true;document.querySelector('[data-archive-inquiry=q-1]').click()");await until("document.getElementById('inquiryMessage').textContent.includes('Archive failed')");check(await evaluate("questions.find(q=>q.id==='q-1').archived_at===null&&document.querySelector('[data-inquiry=q-1] textarea').value==='Unsent draft'"),'Failed archive preserves active state and draft');
 await evaluate("failArchive=false;document.getElementById('inquiryArchiveView').value='All';document.getElementById('inquiryArchiveView').dispatchEvent(new Event('change'));document.querySelector('[data-open-inquiry=q-1]').click()");check(await evaluate("document.querySelectorAll('[data-open-inquiry]').length===3"),'All conversations filter');
 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});check(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Archive controls fit mobile');
 await evaluate("currentUser=null;archiveListener('SIGNED_OUT')");check(await evaluate("document.getElementById('inquiryRows').textContent===''&&document.querySelector('#inquiryArchiveView option[value=Archived]').textContent==='Archived'"),'Sign-out clears archived counts and conversations');check(exceptions.length===0,'Browser exceptions: '+JSON.stringify(exceptions));console.log('Passed '+checks+' enquiry archive browser checks. All accounts and writes mocked.');
}finally{socket?.close();chrome.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}