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
    let port;
    for(let i=0;i<100;i++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await sleep(100);}}
    if(!port)throw Error('Chrome did not start');
    const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');
    socket=new WebSocket(target.webSocketDebuggerUrl);
    socket.addEventListener('message',event=>{const response=JSON.parse(event.data);if(response.method==='Runtime.exceptionThrown')exceptions.push(response.params.exceptionDetails);const p=pending.get(response.id);if(p){pending.delete(response.id);response.error?p.reject(Error(JSON.stringify(response.error))):p.resolve(response.result);}});
    await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
    await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');
    await cdp('Network.setBlockedURLs',{urls:['*supabase.co/*']});
    await cdp('Page.navigate',{url:base+'/inventory.html'});
    await until("typeof accountPanel==='function' && document.querySelectorAll('#products .card').length===19");
    check(await evaluate("document.getElementById('accountButton').textContent==='Sign in'"),'Sign-in button missing');
    await evaluate(`window.loginCalls=[];api=async(action,data)=>{loginCalls.push({action,data});if(action==='login')applyAccountState({user:{id:'fixture',name:'Test Customer',email:data.email,phone:'09000000000',verified:true,role:'customer'},bookingCount:0});return {};};accountPanel();`);
    await evaluate(`document.getElementById('authEmail').value='customer@example.test';document.getElementById('authPassword').value='test-only-password';document.getElementById('authForm').requestSubmit();`);
    await until("document.getElementById('dialogTitle').textContent==='My account'");
    check(await evaluate("loginCalls.length===1 && loginCalls[0].action==='login' && accountState.user.verified"),'Sign-in form failed');
    await evaluate("applyAccountState({user:null,bookingCount:0});accountPanel('register')");
    check(await evaluate("document.getElementById('authPassword').minLength===8 && document.querySelectorAll('.password-toggle').length===2"),'Signup password controls failed');
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await evaluate('dialog.close()');
    check(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Mobile overflow');
    check(exceptions.length===0,'Unexpected browser exceptions: '+JSON.stringify(exceptions));
    console.log('Passed '+checks+' storefront login browser checks. Accounts mocked; no email sent.');
} finally {
    socket?.close();chrome.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}