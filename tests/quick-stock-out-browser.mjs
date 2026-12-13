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
try {
    let port;
    for (let i=0;i<100;i++) {
        try { port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]; break; }
        catch { await sleep(100); }
    }
    if (!port) throw Error('Chrome did not start');
    const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');
    socket=new WebSocket(target.webSocketDebuggerUrl);
    socket.addEventListener('message',event=>{
        const r=JSON.parse(event.data), entry=pending.get(r.id);
        if(entry){clearTimeout(entry.timer);pending.delete(r.id);r.error?entry.reject(Error(JSON.stringify(r.error))):entry.resolve(r.result);}
    });
    await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
    await cdp('Page.navigate',{url:base+'/admin.html'});
    await until('typeof mountInventorySku === "function"');
    await evaluate(`(() => {
        document.body.replaceChildren();
        const host=document.createElement('div');
        document.body.append(host);
        window.sales=[];
        const products=[
            {id:1,sku:'SP-1-BLK',name:'Speaker',category:'Audio',variant_label:'Black',price:100,stock:8,remaining:5},
            {id:2,sku:'CH-1',name:'Charger',category:'Accessories',variant_label:'White',price:200,stock:0,remaining:0}
        ];
        const reservations=[{item:1,quantity:1,status:'Collected'}];
        mountInventorySku(host,{products,reservations,refresh:async()=>{},rpc:async(action,args)=>{
            if(action==='abdel_admin_data')return{movements:[]};
            sales.push(args);
            products[0].remaining-=args.p_items[0].quantity;
            products[0].stock-=args.p_items[0].quantity;
            return args.p_reference;
        }});
        document.querySelector('[data-quick-stock-out]').click();
        window.typeSku=value=>{const input=document.querySelector('dialog input[name=search]');input.value=value;input.dispatchEvent(new Event('input'));};
        window.keySku=key=>document.querySelector('dialog input[name=search]').dispatchEvent(new KeyboardEvent('keydown',{key,cancelable:true}));
    })()`);
    check(await evaluate('document.querySelectorAll(".cashier-options button").length===2'),'Shows all SKUs on open');
    for (const term of ['speaker','audio','black','SP-1']) {
        check(await evaluate(`typeSku(${JSON.stringify(term)});document.querySelectorAll(".cashier-options button").length===1`),'Filters by '+term);
    }
    check(await evaluate('typeSku("bad");keySku("Enter");document.querySelector("dialog [role=status]").textContent.includes("exact SKU")'),'Invalid SKU feedback');
    check(await evaluate('typeSku("CH-1");document.querySelector(".cashier-options button").click();document.querySelector("dialog button[type=submit]").disabled'),'Out of stock action disabled');
    check(await evaluate('typeSku("SP-1");keySku("ArrowDown");keySku("Enter");sales.length===0 && document.querySelector("dialog input[name=search]").value==="SP-1-BLK"'),'Keyboard selects before deduction');
    check(await evaluate('typeSku("sp-1-blk");keySku("Enter");document.querySelector("dialog").textContent.includes("Physical stock: 7")'),'Exact SKU selects and shows actual physical stock');
    await evaluate('document.querySelector("[aria-label=\\\"Increase quantity\\\"]").click();document.querySelector("dialog button[type=submit]").click()');
    await until('document.querySelector("dialog [role=status]").textContent.includes("Stock out recorded")');
    check(await evaluate('sales.length===1 && sales[0].p_items[0].quantity===2 && document.activeElement.name==="search" && document.querySelector("dialog input[name=quantity]").value==="1"'),'Sale resets and refocuses cashier');
    check(await evaluate(`(() => {
        const movements = [
            {id:1,quantity:-5}, {id:2,quantity:-4}, {id:3,quantity:3},
            {id:4,adjustment_of:1,effective_quantity:2},
            {id:5,adjustment_of:2,effective_quantity:0}
        ];
        const totals = netReportMovements(movements);
        return totals.length===2 && totals[0].quantity===-2 && totals[1].quantity===3;
    })()`),'Reports count corrected sales once and exclude reversed sales');
    console.log('Passed '+checks+' cashier browser checks with mocked RPCs.');
} finally {
    socket?.close();
    chrome.kill();
    server.close();
}