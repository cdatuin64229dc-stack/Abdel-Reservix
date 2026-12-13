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
    if(!port)throw Error('Chrome did not start');
    const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');socket=new WebSocket(target.webSocketDebuggerUrl);
    socket.addEventListener('message',event=>{const r=JSON.parse(event.data);if(r.method==='Runtime.exceptionThrown')exceptions.push(r.params.exceptionDetails);const p=pending.get(r.id);if(p){pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result);}});
    await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');
    await cdp('Network.setBlockedURLs',{urls:['*supabase.co/*','*/store-accounts.js']});
    await cdp('Page.navigate',{url:base+'/Abdel.html'});await until("typeof render==='function' && window.supabase?.createClient");
    await evaluate(`window.fixtureCalls=[];window.fixtureUser=null;window.fixtureLoginError=false;window.fixtureTokenError=false;window.supabase.createClient=()=>({
      auth:{onAuthStateChange(callback){window.fixtureListener=callback;return {};},
        async signUp(data){fixtureCalls.push(['signup',data]);if(window.fixtureAutoConfirm){fixtureUser={id:'fixture',name:data.options.data.name,phone:data.options.data.phone,email:data.email,role:'customer',verified:true};return {data:{session:{access_token:'fixture'},user:fixtureUser},error:null};}return {data:{session:null},error:null};},
        async signInWithPassword(data){fixtureCalls.push(['login',data]);if(fixtureLoginError)return {error:{message:'Invalid login credentials'}};fixtureUser={id:'fixture',name:'Test Customer',phone:'09000000000',email:data.email,role:'customer',verified:true};return {data:{user:fixtureUser}};},
        async verifyOtp(data){fixtureCalls.push(['verify',data]);if(fixtureTokenError)return {error:{message:'Token expired'}};fixtureUser={id:'fixture',name:'Test Customer',email:data.email,phone:'09000000000',role:'customer',verified:true};return {data:{user:{...fixtureUser,email_confirmed_at:'2026-11-20'},session:{access_token:'fixture'}}};},
        async resend(data){fixtureCalls.push(['resend',data]);return {data:{}};},
        async resetPasswordForEmail(email,options){fixtureCalls.push(['forgot',email,options]);return {data:{}};},
        async updateUser(data){fixtureCalls.push(['password',data]);return {data:{}};},
        async signOut(data){fixtureCalls.push(['logout',data]);fixtureUser=null;return {data:{}};}
      },async rpc(name,args){fixtureCalls.push([name,args]);if(name==='abdel_bootstrap')return {data:{user:fixtureUser,bookingCount:0,products:items.map(p=>({...p,stock:p.id===1?10:0,remaining:p.id===1?10:0,used:0}))}};if(name==='abdel_reservations'||name==='abdel_inquiries')return {data:[]};return {data:null};}
    });`);
    const accountScript=await readFile(new URL('../assets/js/auth/store-accounts.js',import.meta.url),'utf8');await evaluate(accountScript);await sleep(100);
    check(await evaluate("document.getElementById('storeAccountButton').textContent==='Sign in' && document.getElementById('storeOwnerButton').hidden"),'Anonymous account controls');
    await evaluate("reserve(1)");check(await evaluate("document.getElementById('storeAuthForm')!==null"),'Reservation must require sign-in');
    await evaluate("accountPanel('register')");
    check(await evaluate("document.getElementById('storePassword').minLength===8&&document.querySelectorAll('.auth-password button').length===2"),'Signup password controls');
    await evaluate(`document.getElementById('storeName').value='Test Customer';document.getElementById('storePhone').value='09000000000';document.getElementById('storeEmail').value='customer@example.test';document.getElementById('storePassword').value='Abcd123!';document.getElementById('storeConfirm').value='Different1';document.getElementById('storeAuthForm').requestSubmit();`);await sleep(50);
    check(await evaluate("document.querySelector('.auth-error').textContent.includes('match')&&!fixtureCalls.some(c=>c[0]==='signup')"),'Reject mismatched passwords');
    await evaluate("document.getElementById('storeConfirm').value='Abcd123!';document.getElementById('storeAuthForm').requestSubmit()");await until("document.getElementById('storeCodeForm')!==null");
    check(await evaluate("fixtureCalls.find(c=>c[0]==='signup')[1].options.data.name==='Test Customer'"),'Signup includes profile metadata');
    await evaluate("fixtureTokenError=true;document.getElementById('storeCode').value='123456';document.getElementById('storeCodeForm').requestSubmit()");await sleep(50);
    check(await evaluate("document.querySelector('.auth-error').textContent==='Token expired'"),'Invalid verification code handled');
    await evaluate("fixtureTokenError=false;document.getElementById('storeCodeForm').requestSubmit()");await until("document.querySelector('input[name=quantity]')!==null");await evaluate('accountPanel()');await until("document.getElementById('storeLogout')!==null");
    check(await evaluate("fixtureCalls.find(c=>c[0]==='verify')[1].type==='email'"),'Signup verifies email OTP');
    await evaluate("document.getElementById('storeLogout').click()");await until("document.getElementById('storeAuthForm')!==null");
    await evaluate("fixtureLoginError=true;document.getElementById('storeEmail').value='customer@example.test';document.getElementById('storePassword').value='Abcd123!';document.getElementById('storeAuthForm').requestSubmit()");await sleep(50);
    check(await evaluate("document.querySelector('.auth-error').textContent==='Invalid login credentials'"),'Invalid sign-in handled');
    await evaluate("fixtureLoginError=false;document.getElementById('storeAuthForm').requestSubmit()");await until("document.getElementById('storeLogout')!==null");
    check(await evaluate("document.getElementById('storeAccountButton').textContent==='My account'&&document.getElementById('storeOwnerButton').hidden"),'Customer sign-in works without admin access');
    await evaluate("document.getElementById('storeLogout').click()");await until("document.getElementById('storeAuthForm')!==null");
    await evaluate("accountPanel('forgot');document.getElementById('storeEmail').value='customer@example.test';document.querySelector('#dialogContent form').requestSubmit()");await until("document.getElementById('storeCodeForm')!==null");
    await evaluate("document.getElementById('storeCode').value='123456';document.getElementById('storeCodeForm').requestSubmit()");await until("document.getElementById('storeNewPassword')!==null");
    check(await evaluate("fixtureCalls.filter(c=>c[0]==='verify').at(-1)[1].type==='recovery'"),'Reset uses recovery OTP');
    await evaluate("document.getElementById('storeNewPassword').value='Newpass1!';document.getElementById('storeNewConfirm').value='Newpass1!';document.querySelector('#dialogContent form').requestSubmit()");await until("document.getElementById('storeAuthForm')!==null");
    check(await evaluate("fixtureCalls.some(c=>c[0]==='logout'&&c[1]?.scope==='global')"),'Reset revokes sessions');
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    check(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Mobile layout');
    const verificationCount=await evaluate("fixtureCalls.filter(c=>c[0]==='verify').length");
    await evaluate("fixtureAutoConfirm=true;accountPanel('register');document.getElementById('storeName').value='Direct Customer';document.getElementById('storePhone').value='09000000000';document.getElementById('storeEmail').value='direct@example.test';document.getElementById('storePassword').value='Abcd123!';document.getElementById('storeConfirm').value='Abcd123!';document.getElementById('storeAuthForm').requestSubmit()");await until("document.getElementById('storeLogout')!==null");
    check(await evaluate("fixtureCalls.filter(c=>c[0]==='verify').length==="+verificationCount+" && document.getElementById('storeAccountButton').textContent==='My account'"),'Signup without email confirmation signs in directly');
    check(exceptions.length===0,'Unexpected browser exception: '+JSON.stringify(exceptions));
    console.log('Passed '+checks+' original frontend account checks; all Auth and RPC calls mocked.');
} finally {socket?.close();chrome.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
