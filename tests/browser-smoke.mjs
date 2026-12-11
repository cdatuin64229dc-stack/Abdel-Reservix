import { spawn } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStoreServer } from '../tools/serve.mjs';
const server = createStoreServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const profile = await mkdtemp(path.join(tmpdir(), 'abdel-supabase-browser-'));
const chrome = spawn(process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new', '--mute-audio', '--no-first-run', '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'
], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
let sequence = 0, checks = 0;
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
async function typeInto(id, value) {
    await evaluate(`document.getElementById('${id}').focus();document.getElementById('${id}').select()`);
    await cdp('Input.insertText', { text: value });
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
    await cdp('Page.enable'); await cdp('Runtime.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: base + '/inventory.html' });
    await sleep(700);
    check(await evaluate("typeof window.supabase?.createClient==='function'"), 'Bundled Supabase SDK did not load.');
    
    check(await evaluate("document.querySelectorAll('#products .card').length===items.length && items.length>0"), 'Catalog failed.');
    check(await evaluate("getComputedStyle(document.querySelector('.grid')).display==='grid'"), 'CSS failed.');
    await evaluate("Promise.all([...document.querySelectorAll('.product-photo')].map(i=>{i.loading='eager';return i.decode()}))");
    
    console.log(await evaluate("({images: document.querySelectorAll('.product-photo').length, products: items.length, expectedImages: items.length+4})"));
    check(await evaluate("document.querySelectorAll('.product-photo').length===items.length && [...document.querySelectorAll('.product-photo')].every(img=>img.complete && img.naturalWidth>0)"), 'Images failed.')
    await evaluate("api().catch(error=>{window.liveSetupMessage=error.message;return null})");
    const liveStatus = await evaluate("window.liveSetupMessage||'Live bootstrap succeeded'");
    console.log('Live read-only startup: ' + liveStatus);
    await evaluate(`(() => {
        const products=items.map(p=>({...p,stock:p.available?10:0,remaining:p.available?10:0,used:0}));
        let user=null; const rows=[];window.mockCalls=[];
        const customer={id:'customer',name:'Test Customer',phone:'09000000000',email:'customer@example.test',role:'customer',verified:true};
        storeSupabase={auth:{
            async signUp(p){mockCalls.push(['signup',p]);return {data:{session:null},error:null}},
            async resend(p){mockCalls.push(['resend',p]);return {error:null}},
            async verifyOtp(p){mockCalls.push(['verifyOtp',p]);if(p.token!=='012345')return {error:{code:'otp_expired',message:'Token has expired or is invalid'}};user=customer;return {data:{user:{...customer,email_confirmed_at:'2026-11-17T00:00:00Z'},session:{access_token:'test-only'}},error:null}},
            async resetPasswordForEmail(){return {error:null}},
            async signInWithPassword(p){user=p.email.startsWith('owner')?{...customer,id:'owner',role:'owner'}:customer;return {data:{user},error:null}},
            async signOut(){user=null;return {error:null}},
            async updateUser(p){mockCalls.push(['password',p]);return {error:null}}
        },async rpc(name,p){
            if(name==='abdel_bootstrap')return {data:{user,products,bookingCount:rows.filter(r=>r.userId===user?.id).length}};
            if(name==='abdel_reserve'){rows.unshift({id:'AD-TEST-1',userId:user.id,item:p.p_item,customer:user.name,phone:user.phone,email:user.email,quantity:p.p_quantity,pickup:p.p_pickup,unitPrice:p.p_quoted_price,status:'Pending'});return {data:null}};
            if(name==='abdel_reservations')return {data:p.p_admin?rows:rows.filter(r=>r.userId===user?.id)};
            if(name==='abdel_inquiries')return {data:[]};
            return {data:null};
        }};
    })()`);
    await evaluate("api()");
    await evaluate("document.getElementById('accountButton').click();document.querySelector('.account-tabs button:last-child').click()");
    check(await evaluate("!!document.getElementById('authConfirm')"), 'Signup form missing.');
    await typeInto('authPassword', 'Abcd12!'); await typeInto('authConfirm', 'Abcd12!');
    const shortSignupRejected = await evaluate("!document.getElementById('authPassword').checkValidity()&&!document.getElementById('authConfirm').checkValidity()");
    await typeInto('authPassword', 'Abcd123!'); await typeInto('authConfirm', 'Abcd123!');
    check(shortSignupRejected && await evaluate("document.getElementById('authPassword').checkValidity()&&document.getElementById('authConfirm').checkValidity()"), 'Signup must reject seven characters and accept eight.');
    await evaluate("(() => {const f=document.getElementById('authForm');f.elements.name.value='Test Customer';f.elements.phone.value='09000000000';f.elements.email.value='customer@example.test';f.elements.password.value='Abcd123!';f.elements.confirm.value=f.elements.password.value;f.requestSubmit()})()");
    await sleep(150);
    check(await evaluate("document.getElementById('dialogTitle').textContent==='Verify your email' && !!document.getElementById('verificationForm')"), 'Signup code form missing.');
    await evaluate("resendVerification()");
    check(await evaluate("mockCalls.some(c=>c[0]==='resend')"), 'Pre-login resend failed.');
    await evaluate("document.getElementById('verificationCode').value='000000';document.getElementById('verificationForm').requestSubmit()");
    await sleep(150);
    check(await evaluate("!!document.getElementById('verificationForm') && content.textContent.includes('incorrect, expired, or already used') && !accountState.user"), 'Invalid code must show an error and remain unverified.');
    await evaluate("document.getElementById('verificationCode').value='012345';document.getElementById('verificationForm').requestSubmit()");
    await sleep(150);
    check(await evaluate("accountState.user?.verified && document.getElementById('dialogTitle').textContent==='My account'"), 'Code confirmation failed to sign in the verified customer.');
    check(await evaluate("mockCalls.filter(c=>c[0]==='verifyOtp').at(-1)[1].token==='012345'"), 'Code lost its leading zero.');
    await evaluate("api('logout',{})");
    await evaluate("accountPanel();document.getElementById('authForm').elements.password.value='Correct-Horse-12345';document.getElementById('authForm').requestSubmit()");
    await sleep(150);
    check(await evaluate("accountState.user?.verified && document.getElementById('ownerButton').hidden"), 'Customer state or owner visibility failed.');
    await evaluate("reserve(1);document.getElementById('reservationForm').elements.pickup.value=localDate(1);document.getElementById('reservationForm').requestSubmit()");
    await sleep(150);
    check(await evaluate("document.querySelector('#dialogContent .status')?.textContent==='Pending'"), 'Reservation UI/adapter failed.');
    await evaluate("inquiry(1)");
    check(await evaluate("!!document.getElementById('inquiryForm')"), 'Inquiry UI failed.');
    await evaluate("(async()=>{await api('login',{email:'owner@example.test',password:'Correct-Horse-12345'});await manageInventory()})()");
    check(await evaluate("!!document.getElementById('inventoryForm')"), 'Owner inventory UI failed.');
    await evaluate("(async()=>{await api('logout',{});accountPanel('forgot');document.getElementById('authForm').elements.email.value='customer@example.test';document.getElementById('authForm').requestSubmit()})()");
    await sleep(150);
    check(await evaluate("!!document.getElementById('recoveryCodeForm') && !document.getElementById('resetPasswordForm')"), 'Reset request must open code entry before password editing.');
    await evaluate("document.getElementById('recoveryCode').value='000000';document.getElementById('recoveryCodeForm').requestSubmit()");
    await sleep(150);
    check(await evaluate("!recoveryMode && !!document.getElementById('recoveryCodeForm') && !document.getElementById('resetPasswordForm')"), 'An invalid reset code opened password editing.');
    await evaluate("document.getElementById('resendRecoveryCode').click()");
    await sleep(150);
    check(await evaluate("!!document.getElementById('recoveryCodeForm') && !recoveryCodeBusy"), 'Reset code resend failed.');
    await evaluate("document.getElementById('recoveryCode').value='012345';document.getElementById('recoveryCodeForm').requestSubmit()");
    await sleep(150);
    check(await evaluate("!!document.getElementById('resetPasswordForm') && mockCalls.filter(c=>c[0]==='verifyOtp').at(-1)[1].type==='recovery'"), 'A valid recovery code did not open password editing.');
    await typeInto('newPassword', 'Abcd12!'); await typeInto('confirmPassword', 'Abcd12!');
    const shortResetRejected = await evaluate("!document.getElementById('newPassword').checkValidity()&&!document.getElementById('confirmPassword').checkValidity()");
    await typeInto('newPassword', 'Abcd123!'); await typeInto('confirmPassword', 'Abcd123!');
    check(shortResetRejected && await evaluate("document.getElementById('resetPasswordForm').checkValidity()"), 'Password reset must reject seven characters and accept eight.');
    await evaluate("document.getElementById('resetPasswordForm').requestSubmit()");
    await sleep(150);
    check(await evaluate("document.getElementById('dialogTitle').textContent==='Password updated' && accountState.user===null"), 'Recovery form failed.');
    const media = await evaluate("(async()=>{dialog.close();const v=document.getElementById('howVideo');await v.play();for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,100));if(v.textTracks[0].cues?.length===9&&v.webkitAudioDecodedByteCount>0)break;}v.pause();return {duration:v.duration,loop:v.loop,cues:v.textTracks[0].cues?.length,audio:v.webkitAudioDecodedByteCount,error:v.error?.message}})()");
    check(media.loop && media.cues === 9 && media.audio > 0 && !media.error, 'Narration/captions/loop failed: ' + JSON.stringify(media));
    await evaluate("document.querySelectorAll('[data-video-time]')[2].click()");
    await sleep(700);
    check(await evaluate("document.getElementById('howVideo').pause();document.querySelector('[aria-current=step]').dataset.videoTime==='18'"), 'Chapter navigation failed.');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    check(await evaluate('document.documentElement.scrollWidth<=innerWidth'), 'Mobile layout overflow.');
    check(exceptions.length === 0, 'Unexpected browser exceptions: ' + JSON.stringify(exceptions));
    check((await fetch(base + '/legacy/php/api.php')).status === 404, 'Legacy backend exposed by static server.');
    check((await fetch(base + '/supabase/migrations/001_abdel.sql')).status === 404, 'Private setup files exposed by static server.');
    console.log('Passed ' + checks + ' browser checks. Auth/write actions were mocked; no external email or live data writes occurred.');
} finally {
    if (socket) socket.close();
    chrome.kill();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
}
