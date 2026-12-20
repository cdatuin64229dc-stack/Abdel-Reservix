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

    // Supply the SDK client before the deferred account module captures it.
    await cdp('Network.enable');
    await cdp('Network.setBlockedURLs',{urls:['*://*.supabase.co/*']});
    await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
        document.addEventListener('readystatechange',()=>{
            if(document.readyState!=='interactive')return;
        const products=photographedCatalog.map(p=>({...p,available:true,stock:10,remaining:10}));
        let user=null; const rows=[];window.mockCalls=[];
        const customer={id:'customer',name:'Test Customer',phone:'09000000000',email:'customer@example.test',role:'customer',verified:true};
        const client={from(){return {select:async()=>({data:[]})}},channel(){return {on(){return this},subscribe(){return this}}},removeChannel(){},auth:{onAuthStateChange(){},
            async signUp(p){mockCalls.push(['signup',p]);return {data:{session:null},error:null}},
            async resend(p){mockCalls.push(['resend',p]);return {error:null}},
            async verifyOtp(p){mockCalls.push(['verifyOtp',p]);if(p.token!=='012345')return {error:{code:'otp_expired',message:'Token has expired or is invalid'}};user=customer;return {data:{user:{...customer,email_confirmed_at:'2026-11-17T00:00:00Z'},session:{access_token:'test-only'}},error:null}},
            async resetPasswordForEmail(){mockCalls.push(["reset"]);return {error:null}},
            async signInWithPassword(p){user=p.email.startsWith('owner')?{...customer,id:'owner',role:'owner'}:customer;return {data:{user},error:null}},
            async signOut(){user=null;return {error:null}},
            async updateUser(p){mockCalls.push(['password',p]);return {error:null}}
        },async rpc(name,p){

            const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Manila'}).format(new Date());
            if(name==='abdel_catalog')return {data:products};
            if(name==='abdel_pickup_window')return {data:{today,latest:today,days:0}};
            if(name==='abdel_reservation_allowance')return {data:{used:rows.length,remaining:5-rows.length,limit:5,reset_at:new Date().toISOString()}};
            if(name==='abdel_my_reservation_penalty')return {data:{status:'Active'}};
            if(name==='abdel_notifications')return {data:[]};
            if(name==='abdel_bootstrap')return {data:{user,products,bookingCount:rows.filter(r=>r.userId===user?.id).length}};
            if(name==='abdel_reserve'){window.order=p;rows.unshift({id:'AD-TEST-1',userId:user.id,item:p.p_item,customer:user.name,phone:user.phone,email:user.email,quantity:p.p_quantity,pickup:p.p_pickup,unitPrice:p.p_quoted_price,status:'Pending'});return {data:null}};
            if(name==='abdel_reservations')return {data:p.p_admin?rows:rows.filter(r=>r.userId===user?.id)};
            if(name==='abdel_inquiries')return {data:[]};
            return {data:null};
        }};
            Object.defineProperty(window,'supabase',{configurable:true,set(sdk){window.sdkLoaded=typeof sdk.createClient==='function';Object.defineProperty(window,'supabase',{value:{...sdk,createClient:()=>client}})}});
        });
    `});
    await cdp('Page.navigate',{url:base+'/Abdel.html'});
    await sleep(700);
    check(await evaluate('window.sdkLoaded'), 'Bundled Supabase SDK did not load.');

    check(await evaluate("document.querySelectorAll('#products .card').length===items.length && items.length>0"), 'Catalog failed.');
    check(await evaluate("getComputedStyle(document.querySelector('.grid')).display==='grid'"), 'CSS failed.');
    await evaluate("Promise.all([...document.querySelectorAll('.product-photo')].map(i=>{i.loading='eager';return i.decode()}))");

    console.log(await evaluate("({images: document.querySelectorAll('.product-photo').length, products: items.length, expectedImages: items.length})"));
    check(await evaluate("document.querySelectorAll('.product-photo').length===items.length && [...document.querySelectorAll('.product-photo')].every(img=>img.complete && img.naturalWidth>0)"), 'Images failed.')
    const submit = async values => {
        await evaluate("(()=>{const f=dialog.querySelector('form');for(const [k,v] of Object.entries("+JSON.stringify(values)+"))f.elements[k].value=v;f.requestSubmit()})()");
        await sleep(200);
    };
    const credentials={email:'customer@example.test',password:'Abcd123!'};
    const logout=async()=>{await evaluate("accountPanel();storeLogout.click()");await sleep(150)};
    await evaluate("accountPanel('register')");
    check(await evaluate("!!document.querySelector('#storeConfirm')"),'Signup form missing');
    await typeInto('storePassword', 'Abcd12!'); await typeInto('storeConfirm', 'Abcd12!');
    const shortSignupRejected = await evaluate("!document.getElementById('storePassword').checkValidity()&&!document.getElementById('storeConfirm').checkValidity()");
    await typeInto('storePassword', 'Abcd123!'); await typeInto('storeConfirm', 'Abcd123!');
    check(shortSignupRejected && await evaluate("document.getElementById('storePassword').checkValidity()&&document.getElementById('storeConfirm').checkValidity()"), 'Signup must reject seven characters and accept eight.');
    await submit({...credentials,name:'Test Customer',phone:'09000000000',confirm:credentials.password});
    check(await evaluate("dialogTitle.textContent==='Verify your email' && !!storeCodeForm"),'Signup code form missing');
    await evaluate("storeResend.click()");
    await sleep(150);
    check(await evaluate("mockCalls.some(c=>c[0]==='resend')"),'Resend failed');
    await submit({token:'000000'});
    check(await evaluate("!!document.querySelector('#storeCodeForm .auth-error:not([hidden])') && !document.querySelector('#storeLogout')"),'Invalid code accepted');
    await submit({token:'012345'});
    check(await evaluate("!!document.querySelector('#storeLogout') && mockCalls.some(c=>c[0]==='verifyOtp'&&c[1].token==='012345')"),'Signup verification failed');
    await logout();
    await submit(credentials);
    check(await evaluate("!!document.querySelector('#storeLogout') && !document.querySelector('[data-page-action=owner-dashboard]')"),'Customer access');
    await evaluate("reserve(items[0].id)");
    await submit({pickup:await evaluate("dialog.querySelector('[name=pickup]').min"),quantity:1});
    check(await evaluate("order.p_item===items[0].id && order.p_quantity===1 && dialog.innerText.includes('Pending')"),'Reservation failed');
    await evaluate("inquiry(items[0].id)");
    check(await evaluate("!!document.querySelector('#customerInquiryInbox .inbox')"),'Inquiry failed');
    await logout();
    await submit({...credentials,email:'owner@example.test'});
    check(await evaluate("!!document.querySelector('[data-page-action=owner-dashboard]')"),'Owner dashboard access');
    await logout();
    await evaluate("accountPanel('forgot')");
    await submit({email:credentials.email});
    check(await evaluate("!!storeCodeForm && !document.querySelector('#storeNewPassword')"),'Reset verification missing');
    await submit({token:'000000'});
    check(await evaluate("!!document.querySelector('#storeCodeForm .auth-error:not([hidden])') && !document.querySelector('#storeNewPassword')"),'Invalid reset accepted');
    await evaluate("storeResend.click()");
    await sleep(150);
    check(await evaluate("mockCalls.filter(c=>c[0]==='reset').length===2"),'Reset resend failed');
    await submit({token:'012345'});
    check(await evaluate("!!document.querySelector('#storeNewPassword')"),'Reset password form missing');
    await typeInto('storeNewPassword','Abcd12!');
    check(await evaluate("!storeNewPassword.checkValidity()"),'Short password accepted');
    await submit({password:credentials.password,confirm:credentials.password});
    check(await evaluate("mockCalls.some(c=>c[0]==='password') && dialog.innerText.includes('Password updated') && storeAccountButton.textContent==='Sign in'"),'Password reset failed');
    const media = await evaluate("(async()=>{dialog.close();const v=document.getElementById('howVideo');await v.play();for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,100));if(v.textTracks[0].cues?.length===8&&v.webkitAudioDecodedByteCount>0)break;}v.pause();return {duration:v.duration,loop:v.loop,cues:v.textTracks[0].cues?.length,audio:v.webkitAudioDecodedByteCount,error:v.error?.message}})()");
    check(media.loop === false && media.cues === 8 && Math.abs(media.duration-46)<0.5 && media.audio > 0 && !media.error, 'Narration/captions/loop failed: ' + JSON.stringify(media));
    await evaluate("document.querySelectorAll('[data-video-time]')[2].click()");
    await sleep(700);
    check(await evaluate("document.getElementById('howVideo').pause();document.querySelector('[aria-current=step]').dataset.videoTime==='28' && Math.abs(howVideo.currentTime-28)<2"), 'Chapter navigation failed.');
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
