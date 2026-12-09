/* Chinese leak scan across 320, 390 and 1280. Starts its own server.
   The allowlist is exact and case-sensitive: a photo-credit element, a link
   domain by itself, or a whole brand word. It does not excuse a whole sentence. */
const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const TYPES = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.woff2':'font/woff2','.woff':'font/woff'};
const BRANDS = ['International Market Place','Aloha Landing','Dive Oʻahu','Dive Oahu','Over Easy','Kalapawai Market','Kalapawai','Twin Fin','X-Treme','Halekulani','Plumeria','Greetwell','Open-Meteo','OpenStreetMap','Wikimedia','Island Vintage Coffee','Leonard’s Bakery',"Leonard's Bakery",'Musubi Cafe Iyasume','Rainbow Drive-In','Helena’s Hawaiian Food',"Helena's Hawaiian Food",'Giovanni’s Shrimp Truck',"Giovanni's Shrimp Truck",'Matsumoto Shave Ice','Marukame Udon','Ono Seafood','La Mer','Holoholo','TheBus','Google','GoNow','Pexels','Leaflet','Gemini','Apple','Lyft','Senia','Oyster','Fora','UberX','Uber','PADI','DAN','HOLO','AI','EN'];
const LEAK_JS = `()=>{
 const vis=e=>{if(!e)return false;const r=e.getClientRects();if(!r.length)return false;const cs=getComputedStyle(e);return cs.visibility!=='hidden'&&cs.display!=='none'};
 const skip='script,style,.leaflet-tile-pane,.leaflet-control-attribution,[data-user-content],.image-label,.photo-credit,[data-testid=lang-toggle]';
 const out=[];
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;
 while((n=w.nextNode())){const t=n.nodeValue.replace(/\\s+/g,' ').trim();if(!t)continue;const p=n.parentElement;if(!p||p.closest(skip))continue;if(!vis(p))continue;if(/[A-Za-z]{2,}/.test(t))out.push(t.slice(0,140));}
 document.querySelectorAll('[aria-label],[placeholder],[title]').forEach(e=>{if(e.closest(skip)||e.closest('.leaflet-tile-pane'))return;['aria-label','placeholder','title'].forEach(a=>{const v=e.getAttribute(a);if(v&&/[A-Za-z]{2,}/.test(v))out.push(a+'='+v.slice(0,120));});});
 return [...new Set(out)];
}`;
function englishLeft(text) {
  let rest = String(text).replace(/^(aria-label|placeholder|title)=/, '');
  if (/^[\w.-]+\.(com|gov|org|net)( ?↗)?$/.test(rest.trim())) return '';
  for (const brand of BRANDS) rest = rest.split(brand).join(' ');
  return rest;
}
function leaksOf(list) { return list.filter(item => /[A-Za-z]{2,}/.test(englishLeft(item))); }

function startServer() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const rel = url === '/' ? '/index.html' : url;
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream'});
      res.end(data);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

(async () => {
  const server = await startServer();
  const base = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const debugPort = 9500 + Math.floor(Math.random() * 400);
  const chrome = spawn('google-chrome', ['--headless=new','--disable-gpu','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=' + debugPort,'--user-data-dir=/tmp/chrome-zh-leak-' + debugPort,'about:blank'], {stdio:'ignore'});
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let page;
  for (let i = 0; i < 40 && !page; i++) {
    try { page = (await fetch('http://127.0.0.1:' + debugPort + '/json/list').then(r => r.json())).find(t => t.type === 'page'); } catch (e) {}
    if (!page) await sleep(150);
  }
  assert(page, 'chrome did not start');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });
  let seq = 0; const pending = new Map();
  ws.onmessage = ev => { const msg = JSON.parse(ev.data); if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, {resolve: res, reject: rej}); ws.send(JSON.stringify({id, method, params})); });
  await send('Page.enable'); await send('Runtime.enable');
  const evalJs = async expr => {
    const result = await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true});
    if (result.exceptionDetails) throw new Error((result.exceptionDetails.exception && result.exceptionDetails.exception.description) || result.exceptionDetails.text);
    return result.result.value;
  };
  const found = {};
  async function boot(width) {
    await send('Emulation.setDeviceMetricsOverride', {width, height: width < 700 ? 800 : 900, deviceScaleFactor: 1, mobile: width < 700});
    await send('Page.navigate', {url: base + '?lang=zh-Hans&fast=1'});
    for (let i = 0; i < 30; i++) { if (await evalJs(`location.protocol==='http:'`)) break; await sleep(100); }
    await evalJs('localStorage.clear()');
    await send('Page.reload', {ignoreCache: true});
    for (let i = 0; i < 40; i++) { if (await evalJs(`!!document.querySelector('[data-testid=demo-oahu]')`)) return; await sleep(120); }
    throw new Error('home did not load');
  }
  async function grab(width, name) {
    const raw = await evalJs('(' + LEAK_JS + ')()');
    leaksOf(raw).forEach(item => { found[width] = found[width] || []; found[width].push(name + ': ' + item); });
  }
  async function click(sel) { return evalJs('(document.querySelector(' + JSON.stringify(sel) + ')||{click(){return false}}).click()||true'); }
  async function openDemo() {
    await click('[data-testid=demo-oahu]');
    for (let i = 0; i < 40; i++) { if (await evalJs(`!!document.querySelector('[data-testid=db-more]')`)) return; await sleep(120); }
  }
  for (const width of [320, 390, 1280]) {
    await boot(width);
    await evalJs(`document.querySelector('[data-testid=mode-option][data-value=local]').click()`);
    await sleep(250); await grab(width, 'local');
    await evalJs(`document.querySelector('[data-testid=mode-option][data-value=trip]').click()`);
    await sleep(200);
    await click('[data-testid=sign-in]'); await sleep(200); await grab(width, 'signin');
    await evalJs(`var d=document.querySelector('dialog[open]'); if(d)d.close();`);
    await openDemo();
    await grab(width, 'plan');
    await click('[data-testid=db-more]'); await sleep(200); await grab(width, 'menu');
    if (await evalJs(`!!document.querySelector('[data-testid=db-swap]')`)) {
      await click('[data-testid=db-swap]'); await sleep(250); await grab(width, 'swap');
      await evalJs(`var d=document.querySelector('[data-testid=swap-sheet]'); if(d){d.close(); d.remove();}`);
    }
    await evalJs(`var b=document.querySelector('[data-testid=ring-breakdown-toggle]'); if(b)b.click();`);
    await sleep(150); await grab(width, 'rings');
    await evalJs(`var input=document.querySelector('[data-testid=ai-edit-input]'); if(input){input.value='把外带早餐挪到上午10点'; input.dispatchEvent(new Event('input',{bubbles:true}));} document.querySelector('[data-testid=ai-apply]')&&document.querySelector('[data-testid=ai-apply]').click();`);
    await sleep(400); await grab(width, 'ai');
    await evalJs(`var u=document.querySelector('[data-testid=undo]'); if(u)u.click();`);
    await sleep(200); await grab(width, 'undo');
    await evalJs(`var move=[...document.querySelectorAll('[data-db-action=move-day]')].find(b=>b.offsetParent); if(move)move.click();`);
    await sleep(200); await grab(width, 'move');
    await evalJs(`document.querySelectorAll('dialog[open]').forEach(d=>{d.close(); d.remove();});`);
    if (await evalJs(`!!document.querySelector('[data-testid=edit-picks]')`)) {
      await click('[data-testid=edit-picks]'); await sleep(300); await grab(width, 'picks');
      await click('[data-testid=pick-back]'); await sleep(300);
    }
    if (await evalJs(`!!document.querySelector('[data-testid=change-answers]')`)) {
      await click('[data-testid=change-answers]'); await sleep(250); await grab(width, 'questions');
      for (let step = 0; step < 8; step++) {
        if (!(await evalJs(`!!document.querySelector('[data-testid=q-continue]')`))) break;
        await click('[data-testid=q-continue]'); await sleep(180); await grab(width, 'question-' + (step + 2));
      }
    }
    await evalJs(`if(window.__gonow)window.__gonow.go('plan');`);
    for (let i = 0; i < 30; i++) { if (await evalJs(`!!document.querySelector('[data-testid=confirm-plan]')`)) break; await sleep(100); }
    if (await evalJs(`!!document.querySelector('[data-testid=confirm-plan]')`)) {
      await click('[data-testid=confirm-plan]'); await sleep(300); await grab(width, 'prep');
    }
  }
  chrome.kill(); ws.close(); server.close();
  const summary = [320, 390, 1280].map(w => w + ':' + ((found[w] || []).length)).join(' ');
  console.log('zh leak counts', summary);
  const all = Object.values(found).flat();
  if (all.length) {
    console.error(all.slice(0, 40).join('\n'));
    assert.equal(all.length, 0, all.length + ' English leaks');
  }
  console.log('PASS zh leak scan at 320, 390 and 1280');
})().catch(err => { console.error(err); process.exit(1); });
