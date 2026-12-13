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

const fixture={id:'test-chat',name:'Demo Shopper',subject:'Bluetooth Speaker',question:'Is this available?',created_at:'2026-11-25T01:00:00Z',messages:[]};
try {
 let port;
 for(let i=0;i<100;i++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await sleep(100);}}
 if(!port)throw Error('Chrome did not start');
 const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');
 socket=new WebSocket(target.webSocketDebuggerUrl);
 socket.addEventListener('message',event=>{const r=JSON.parse(event.data);if(r.method==='Runtime.exceptionThrown')exceptions.push(r.params.exceptionDetails);const p=pending.get(r.id);if(p){pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result);}});
 await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
 await cdp('Page.enable');
 await cdp('Runtime.enable');
 await cdp('Page.navigate',{url:base+'/assets/css/shared/inquiry-inbox.css'});
 await until('Boolean(globalThis.crypto?.getRandomValues && document.body && location.href !== "about:blank")');
 await evaluate("Object.defineProperty(crypto, 'randomUUID', {value: undefined})");
 await evaluate(await readFile(new URL('../assets/js/inquiries/inquiry-inbox.js',import.meta.url),'utf8'));
 const style = await readFile(new URL('../assets/css/shared/inquiry-inbox.css',import.meta.url),'utf8');
 await evaluate("document.body.innerHTML='';document.head.appendChild(document.createElement('style')).textContent="+JSON.stringify(style));
 const setup = (fixture,admin) => {
 window.fixture=fixture;
 window.calls=[];
 window.host=document.body.appendChild(document.createElement('main'));
 const client={
 rpc:async (name,args)=>{
 calls.push([name,args]);
 if(name==='abdel_inquiries')return {data:[{...fixture,id:'older',subject:'Older conversation',created_at:'2026-11-24T01:00:00Z',messages:[]},fixture]};
 if(name==='abdel_bootstrap')return {data:{products:[]}};
 if(name==='abdel_chat_send'){
 fixture.messages.push({id:Date.now(),body:args.p_body||'Photo attached',attachment_path:args.p_attachment,sender_role:admin?'owner':'customer',created_at:new Date().toISOString()});
 return {data:fixture.id};
 }
 return {data:null};
 },
 from:()=>({select:async()=>({data:[]})}),
 channel:()=>({on(_type,_filter,cb){window.notify=cb;return this;},subscribe(){return this;}}),
 removeChannel(){},
 storage:{from:()=>({upload:async(path)=>{calls.push(['upload',path]);return {data:{path}};},createSignedUrl:async()=>({data:{signedUrl:window.testPhoto}})})}
 };
 AbdelInquiryInbox.mount(host,{client,user:{id:admin?'owner':'customer'},admin});
 };
 for(const admin of [false,true]){
 await evaluate('('+setup+')('+JSON.stringify(fixture)+','+admin+')');
 await until("host.querySelector('.inbox-row')");
 check(await evaluate("host.querySelector('.inbox-row').textContent.includes('Bluetooth Speaker')"),'Recent conversation appears first');
 if(admin)check(await evaluate("host.querySelector('.inbox-row .inbox-unread').textContent === '1'"),'Unread customer question is counted');
 await evaluate("host.querySelector('input[type=search]').value='nonexistent';host.querySelector('input[type=search]').dispatchEvent(new Event('input'))");
 check(await evaluate("!host.querySelector('.inbox-row')"),'Search filters conversations');
 await evaluate("host.querySelector('input[type=search]').value='';host.querySelector('input[type=search]').dispatchEvent(new Event('input'));host.querySelector('.inbox-row').click()");
 check(await evaluate("host.querySelector('.inbox-messages').textContent.includes('Is this available?')"),'Existing conversation opens');
 await evaluate("host.querySelector('textarea').value='Test reply';host.querySelector('textarea').dispatchEvent(new Event('input'));host.querySelector('form').requestSubmit()");
 await until("Array.from(host.querySelectorAll('.inbox-bubble.is-sent')).some(bubble=>bubble.textContent.includes('Test reply'))");
 await evaluate(`var canvas=document.createElement('canvas'); window.testPhoto=canvas.toDataURL('image/png'); var bytes=Uint8Array.from(atob(testPhoto.split(',')[1]),c=>c.charCodeAt(0)); var transfer=new DataTransfer();transfer.items.add(new File([bytes],'sample.png',{type:'image/png'})); var input=host.querySelector('input[type=file]:not([capture])');input.files=transfer.files;input.dispatchEvent(new Event('change'))`);
 await until("host.querySelector('.inbox-preview img')");
 await evaluate("host.querySelector('form').requestSubmit()");
 await until("host.querySelector('.inbox-messages .inbox-photo-button img')?.getAttribute('src')");
 check(await evaluate("calls.some(c=>c[0]==='abdel_chat_send' && c[1].p_attachment)"),'Photo-only reply uses private storage path');
 await evaluate("host.querySelector('.inbox-photo-button').click()");
 await until("host.querySelector('.inbox-viewer').open");
 await evaluate("host.querySelector('.inbox-viewer').close();fixture.messages.push({id:999,body:'Realtime fixture',sender_role:"+JSON.stringify(admin?'customer':'owner')+",created_at:new Date().toISOString()});notify()");
 await until("host.querySelector('.inbox-messages').textContent.includes('Realtime fixture')");
 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
 check(await evaluate("getComputedStyle(host.querySelector('.inbox-list')).display==='none' && document.documentElement.scrollWidth<=innerWidth"),'Mobile chat fits and hides conversation list');
 await evaluate("Array.from(host.querySelectorAll('button')).find(button=>button.getAttribute('aria-label')==='Back to conversations').click()");
 check(await evaluate("host.querySelector('.inbox-chat').hidden && getComputedStyle(host.querySelector('.inbox-list')).display!=='none'"),'Back restores conversation list');
 await cdp('Emulation.clearDeviceMetricsOverride');
 await evaluate("AbdelInquiryInbox.close(host);host.remove()");
 }
 check(exceptions.length===0,'Browser exceptions: '+JSON.stringify(exceptions));
 console.log('Passed '+checks+' assertions plus photo preview, full-screen and realtime callback checks for both roles.');
}finally{socket?.close();chrome.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
