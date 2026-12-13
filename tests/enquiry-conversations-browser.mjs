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
}let question={id:'q-1',name:'Cliff Customer',email:'customer@example.test',contact:'09000000000',subject:'Bluetooth Speaker',question:'Is this available? <img src=x onerror=alert(1)>',reply:'Yes, it is available.',created_at:'2026-11-20T00:00:00Z',needs_reply:false,messages:[{id:1,sender_role:'owner',body:'Yes, it is available.',legacy:true,created_at:'2026-11-20T00:00:00Z'}]};
async function openAs(role){
 await cdp('Page.navigate',{url:base+(role==='owner'?'/admin.html':'/inventory-original.html')});await until(role==='owner'?"window.AbdelAdminFeatures && window.supabase?.createClient && window.AbdelInquiryConversation":"window.AbdelCustomerFeatures && window.supabase?.createClient && window.AbdelInquiryConversation");
 await evaluate(`window.testQuestion=${JSON.stringify(question)};window.testRole=${JSON.stringify(role)};window.failReply=false;window.testCalls=[];window.fixtureUser={id:testRole==='owner'?'00000000-0000-4000-8000-000000000001':'00000000-0000-4000-8000-000000000002',name:testRole==='owner'?'Owner':'Cliff Customer',email:testRole==='owner'?'owner@example.test':'customer@example.test',phone:'09000000000',role:testRole,verified:true};window.supabase.createClient=()=>({auth:{onAuthStateChange(cb){window.fixtureListener=cb;},async signOut(){fixtureUser=null;fixtureListener('SIGNED_OUT');return {data:{}};}},async rpc(name,args){testCalls.push([name,args]);const products=[{id:1,name:'Bluetooth Speaker',category:'Audio',price:120,stock:10,remaining:10,used:0,available:true,low_stock_threshold:5}];if(name==='abdel_bootstrap')return {data:{user:fixtureUser,products,bookingCount:0}};if(name==='abdel_inquiries')return {data:[testQuestion]};if(name==='abdel_reservations'||name==='abdel_notifications')return {data:[]};if(name==='abdel_admin_data')return {data:{products,customers:[fixtureUser],movements:[],settings:{store_name:'Abdel Dry Goods Trading'}}};if(name==='abdel_customer_reply'||name==='abdel_reply'){if(failReply)return {error:{message:'Reply was not saved. Try again.'}};const owner=name==='abdel_reply';const text=owner?args.p_reply:args.p_message;testQuestion.messages.push({id:testQuestion.messages.length+1,sender_role:owner?'owner':'customer',body:text,legacy:false,created_at:new Date().toISOString()});testQuestion.needs_reply=!owner;if(owner)testQuestion.reply=text;return {data:null};}return {data:null};}});`);
 await evaluate(await readFile(new URL('../assets/js/'+(role==='owner'?'admin/reservation-dashboard.js':'auth/store-accounts.js'),import.meta.url),'utf8'));
 if(role==='owner')await until("!document.getElementById('dashboardShell').hidden");else await until("document.getElementById('storeAccountButton').textContent==='My account'");
}
try{
 let port;for(let i=0;i<100;i++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await sleep(100);}}
 if(!port)throw Error('Chrome did not start');const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');socket=new WebSocket(target.webSocketDebuggerUrl);
 socket.addEventListener('message',event=>{const r=JSON.parse(event.data);if(r.method==='Runtime.exceptionThrown')exceptions.push(r.params.exceptionDetails);const p=pending.get(r.id);if(p){pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result);}});await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['*supabase.co/*','*/store-accounts.js','*/reservation-dashboard.js']});
 await openAs('customer');await evaluate('showInquiries()');await until("document.querySelector('form[data-customer-inquiry]')!==null");
 check(await evaluate("document.querySelectorAll('.conversation-message').length===2&&document.getElementById('dialogContent').textContent.includes('Previous store reply')"),'Customer sees original question and previous store answer');check(await evaluate("document.querySelector('#dialogContent img')===null"),'Question HTML escaped');
 check(await evaluate("document.querySelector('form[data-customer-inquiry] textarea').maxLength===1000"),'Customer reply length limited');
 await evaluate("var form=document.querySelector('form[data-customer-inquiry]');form.elements.message.value='   ';form.requestSubmit()");await sleep(60);check(await evaluate("document.querySelector('form[data-customer-inquiry] .auth-error').textContent.includes('Enter a reply')&&!testCalls.some(c=>c[0]==='abdel_customer_reply')"),'Blank reply rejected');
 await evaluate("failReply=true;var form=document.querySelector('form[data-customer-inquiry]');form.elements.message.value='Can I pick up tomorrow?';form.elements.message.dispatchEvent(new Event('input'));form.requestSubmit()");await until("document.querySelector('form[data-customer-inquiry] .auth-error').textContent.includes('not saved')");check(await evaluate("document.querySelector('form[data-customer-inquiry] textarea').value==='Can I pick up tomorrow?'&&document.querySelectorAll('.conversation-message').length===2"),'Failed customer reply preserves draft and history');
 await evaluate("failReply=false;document.querySelector('form[data-customer-inquiry]').requestSubmit()");await until("document.querySelectorAll('.conversation-message').length===3");check(await evaluate("testCalls.some(c=>c[0]==='abdel_customer_reply'&&c[1].p_id==='q-1'&&c[1].p_message==='Can I pick up tomorrow?')"),'Customer reply uses protected RPC');check(await evaluate("document.querySelector('form[data-customer-inquiry] textarea').value===''&&testQuestion.reply==='Yes, it is available.'&&document.querySelector('.customer-enquiry-status').textContent.includes('Waiting')"),'Successful reply clears draft and keeps previous answer');
 await evaluate("var field=document.querySelector('form[data-customer-inquiry] textarea');field.value='Unsaved draft';field.dispatchEvent(new Event('input'));document.getElementById('refreshCustomerInquiries').click()");await sleep(80);check(await evaluate("document.querySelector('form[data-customer-inquiry] textarea').value==='Unsaved draft'"),'Refresh preserves unsent customer draft');
 question=await evaluate('testQuestion');await openAs('owner');check(await evaluate("document.getElementById('inquirySummary').textContent==='1 awaiting reply'&&document.getElementById('inquiryRows').textContent.includes('Can I pick up tomorrow?')"),'Admin sees customer follow-up and attention count');
 await evaluate("document.getElementById('inquiryFilter').value='Unanswered';document.getElementById('inquiryFilter').dispatchEvent(new Event('change'))");check(await evaluate("document.querySelectorAll('.inquiry-card').length===1"),'Follow-up appears in unanswered filter');
 await evaluate("document.getElementById('inquirySearch').value='tomorrow';document.getElementById('inquirySearch').dispatchEvent(new Event('input'))");check(await evaluate("document.querySelectorAll('.inquiry-card').length===1"),'Admin searches conversation text');await evaluate("document.querySelector('[data-open-inquiry=q-1]').click()");check(await evaluate("document.querySelector('form[data-inquiry] textarea').value===''"),'Admin starts a new reply without editing history');
 await evaluate("document.querySelector('form[data-inquiry] textarea').value='Yes, collect it tomorrow.';document.querySelector('form[data-inquiry]').requestSubmit()");await until("document.getElementById('inquirySummary').textContent==='0 awaiting reply'");check(await evaluate("document.querySelectorAll('#inquiryRows .conversation-message').length===0"),'Answered thread leaves unanswered filter');
 await evaluate("document.getElementById('inquiryFilter').value='All';document.getElementById('inquiryFilter').dispatchEvent(new Event('change'))");check(await evaluate("document.querySelectorAll('#inquiryRows .conversation-message').length===4&&testQuestion.messages[0].body==='Yes, it is available.'"),'Admin response appends without erasing history');
 question=await evaluate('testQuestion');await openAs('customer');await evaluate('showInquiries()');await until("document.querySelectorAll('.conversation-message').length===4");check(await evaluate("document.getElementById('dialogContent').textContent.includes('Yes, collect it tomorrow.')"),'Customer sees the new store answer');
 await evaluate("var form=document.querySelector('form[data-customer-inquiry]');form.elements.message.value='Thank you!';form.requestSubmit()");await until("document.querySelectorAll('.conversation-message').length===5");check(await evaluate("testQuestion.messages.length===4&&testQuestion.messages.at(-1).sender_role==='customer'"),'Conversation supports repeated exchanges');
 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});check(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Mobile conversation layout');const shot=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(path.join(tmpdir(),'abdel-enquiry-customer.png'),Buffer.from(shot.data,'base64'));
 await evaluate("fixtureUser=null;fixtureListener('SIGNED_OUT')");check(await evaluate('!dialog.open'),'Sign-out hides customer conversation');await evaluate('showInquiries()');check(await evaluate("document.getElementById('storeAuthForm')!==null"),'Signed-out customers cannot open enquiry threads');check(exceptions.length===0,'Browser exceptions: '+JSON.stringify(exceptions));console.log('Passed '+checks+' enquiry conversation browser checks. All accounts and messages mocked.');
}finally{socket?.close();chrome.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
