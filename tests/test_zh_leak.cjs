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
const BRANDS = ['International Market Place','Aloha Landing','Dive Oʻahu','Dive Oahu','Over Easy','Kalapawai Market','Kalapawai','Twin Fin','X-Treme','Halekulani','Plumeria','Greetwell','Open-Meteo','OpenStreetMap','Wikimedia Commons','Wikimedia','Island Vintage Coffee','Leonard’s Bakery',"Leonard's Bakery",'Musubi Cafe Iyasume','Rainbow Drive-In','Helena’s Hawaiian Food',"Helena's Hawaiian Food",'Giovanni’s Shrimp Truck',"Giovanni's Shrimp Truck",'Matsumoto Shave Ice','Marukame Udon','Ono Seafood','La Mer at Halekulani','Senia Chinatown','Highway Inn','La Mer','Holoholo','TheBus','Google','GoNow','Pexels','Leaflet','Gemini','Apple','Lyft','Senia','Oyster','Fora','UberX','Uber','PADI','DAN','HOLO','KHON2','PDF','AI'];
const LEAK_JS = `()=>{
 const vis=e=>{if(!e)return false;const r=e.getClientRects();if(!r.length)return false;const cs=getComputedStyle(e);return cs.visibility!=='hidden'&&cs.display!=='none'};
 const skip='script,style,.leaflet-tile-pane,.leaflet-control-attribution,[data-user-content],[data-testid=lang-toggle]';
 const out=[];
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;
 while((n=w.nextNode())){const t=n.nodeValue.replace(/\\s+/g,' ').trim();if(!t)continue;const p=n.parentElement;if(!p||p.closest(skip))continue;if(!vis(p))continue;if(/[A-Za-z]{2,}/.test(t))out.push(t.slice(0,160));}
 document.querySelectorAll('[alt],[aria-label],[placeholder],[title]').forEach(e=>{if(e.closest(skip)||e.closest('.leaflet-tile-pane'))return;['alt','aria-label','placeholder','title'].forEach(a=>{const v=e.getAttribute(a);if(v&&/[A-Za-z]{2,}/.test(v))out.push(a+'='+v.slice(0,140));});});
 return [...new Set(out)];
}`;
BRANDS.sort((a, b) => b.length - a.length);
function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function englishLeft(text) {
  let rest = String(text).replace(/^(aria-label|placeholder|title|alt)=/, '');
  if (rest.trim() === 'HA 11') return '';
  if (/^[\w.-]+\.(com|gov|org|net)( ?↗)?$/.test(rest.trim())) return '';
  for (const brand of BRANDS) rest = rest.replace(new RegExp('(?<![A-Za-z])' + escapeRe(brand) + '(?![A-Za-z])', 'g'), ' ');
  return rest;
}
assert.ok(leaksOf(['MAIN MENU']).length, 'AI must not eat MAIN');
assert.ok(leaksOf(['TENT']).length, 'EN is not an allowlisted word');
assert.ok(leaksOf(['AIR MENU']).length, 'AI must not eat AIR');
assert.equal(leaksOf(['AI']).length, 0);
assert.equal(leaksOf(['GoNow']).length, 0);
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
  const rawSeen = {};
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
    rawSeen[width] = rawSeen[width] || new Set();
    raw.forEach(item => rawSeen[width].add(item));
    leaksOf(raw).forEach(item => { found[width] = found[width] || []; found[width].push(name + ': ' + item); });
  }
  async function waitFor(expr, label) {
    for (let i = 0; i < 40; i++) { if (await evalJs(expr)) return; await sleep(120); }
    throw new Error(label || 'timed out');
  }
  async function click(sel) { return evalJs('(document.querySelector(' + JSON.stringify(sel) + ')||{click(){return false}}).click()||true'); }
  async function openDemo() {
    await click('[data-testid=demo-oahu]');
    for (let i = 0; i < 40; i++) { if (await evalJs(`!!document.querySelector('[data-testid=db-more]')`)) return; await sleep(120); }
  }
  async function setField(sel, value) {
    await evalJs(`var el=document.querySelector(${JSON.stringify(sel)}); el.value=${JSON.stringify(value)}; el.dispatchEvent(new Event('input',{bubbles:true}));`);
  }
  async function localFlow(width) {
    await evalJs(`document.querySelector('[data-testid=mode-option][data-value=local]').click()`);
    await sleep(200);
    await setField('[data-testid=local-city]', 'Honolulu');
    await click('[data-testid=local-start]');
    await waitFor(`!!document.querySelector('[data-testid=opt-scenic]')`, 'local style');
    await grab(width, 'local-style');
    await evalJs(`document.querySelector('input[name=styles][value=scenic]').click()`);
    await click('[data-testid=q-continue]');
    await waitFor(`!!document.querySelector('[data-testid=food-chip]')`, 'local food');
    await grab(width, 'local-food');
    await click('[data-testid=q-continue]');
    await waitFor(`!!document.querySelector('[data-testid=pace-summary]')`, 'local pace');
    await grab(width, 'local-pace');
    await click('[data-testid=q-continue]');
    await waitFor(`!!document.querySelector('[data-testid=local-plan]')`, 'local plan');
    await grab(width, 'local-plan');
  }
  async function questions(width, forkYes) {
    await boot(width);
    await setField('[data-testid=home-destination]', 'Oahu');
    await click('[data-testid=start-new-trip]');
    await waitFor(`!!document.querySelector('[data-testid=start-from]')`, 'origin');
    await grab(width, 'q-origin');
    await setField('[data-testid=start-from]', 'Los Angeles');
    await click('[data-testid=start-next]');
    await waitFor(`!!document.querySelector('[data-testid=date-start]')`, 'dates');
    await grab(width, 'q-dates');
    await setField('[data-testid=date-start]', '2026-12-20');
    await setField('[data-testid=date-end]', '2026-12-24');
    await click('[data-testid=q-continue]');
    await waitFor(`!!document.querySelector('[data-testid=arrival-flight]')`, 'flights');
    await grab(width, 'q-flights');
    await click('[data-testid=q-continue]');
    await waitFor(`!!document.querySelector('input[name=budgetChoice]')`, 'budget');
    await grab(width, 'q-budget');
    await evalJs(`document.querySelector('input[name=budgetChoice][value="3000"]').click()`);
    await sleep(200);
    await click('[data-testid=q-continue]');
    await waitFor(`!!document.querySelector('input[name=who]')`, 'who');
    await grab(width, 'q-who');
    await evalJs(`document.querySelector('input[name=who][value=couple]').click()`);
    await sleep(250);
    await grab(width, 'q-track');
    await click('[data-testid=q-continue]');
    await waitFor(`!!document.querySelector('[data-age]')`, 'ages');
    await grab(width, 'q-ages');
    await evalJs(`document.querySelectorAll('[data-age]').forEach(el=>{el.value='30'; el.dispatchEvent(new Event('input',{bubbles:true}));});`);
    await click('[data-testid=q-continue]');
    await waitFor(`!!document.querySelector('input[name=styles]')`, 'style');
    await grab(width, 'q-style');
    await evalJs(`document.querySelector('input[name=styles][value=scenic]').click()`);
    await click('[data-testid=q-continue]');
    await waitFor(`!!document.querySelector('[data-testid=fork-yes]')`, 'fork');
    await grab(width, 'q-fork');
    if (forkYes) {
      await click('[data-testid=fork-yes]');
      await waitFor(`!!document.querySelector('[data-testid=food-chip]')`, 'food');
      await grab(width, 'q-food');
      await click('[data-testid=q-continue]');
      await waitFor(`!!document.querySelector('[data-testid=pace-summary]')`, 'pace');
      await grab(width, 'q-pace');
      await click('[data-testid=q-continue]');
      await waitFor(`!!document.querySelector('[data-testid=mustdos]')`, 'musts');
      await grab(width, 'q-musts');
      await click('[data-testid=q-continue]');
    } else {
      await click('[data-testid=fork-no]');
    }
    await waitFor(`!!document.querySelector('[data-testid=pick-activities]')`, 'picks');
    await grab(width, 'pick-activities');
    await click('[data-testid=pick-next]');
    await waitFor(`!!document.querySelector('[data-testid=pick-food]')`, 'restaurants');
    await grab(width, 'pick-food');
    await click('[data-testid=pick-next]');
    await waitFor(`!!document.querySelector('[data-testid=db-more]')`, 'generated plan');
    await grab(width, 'generated-plan');
  }
  for (const width of [320, 390, 1280]) {
    await boot(width);
    await localFlow(width);
    await questions(width, true);
    await questions(width, false);
    await boot(width);
    await click('[data-testid=sign-in]'); await sleep(200); await grab(width, 'signin');
    await evalJs(`var d=document.querySelector('dialog[open]'); if(d)d.close();`);
    await openDemo();
    await grab(width, 'plan');
    const dayDates = await evalJs(`[...document.querySelectorAll('[data-testid^=db-day-]')].map(b=>b.getAttribute('data-date'))`);
    for (const date of (dayDates || []).slice(2, 5)) {
      await click('[data-testid="db-day-' + date + '"]');
      await sleep(220);
      await evalJs(`document.querySelectorAll('[data-testid=db-expand]').forEach(b=>{if(b.getAttribute('aria-expanded')!=='true')b.click();})`);
      await sleep(200);
      await grab(width, 'expanded-' + date);
    }
    if (await evalJs(`!!document.querySelector('[data-testid=share-menu-toggle]')`)) {
      await click('[data-testid=share-menu-toggle]');
      await sleep(200);
      await grab(width, 'share');
      await evalJs(`var m=document.querySelector('[data-testid=share-menu]'); if(m)m.hidden=true;`);
    }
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
      await click('[data-testid=edit-picks]');
      await waitFor(`!!document.querySelector('[data-testid=pick-activities]')`, 'edit picks');
      await click('[data-testid=pick-next]');
      await waitFor(`!!document.querySelector('[data-testid=pick-food]')`, 'edit restaurants');
      await grab(width, 'edit-food');
      await click('[data-testid=pick-next]');
      await waitFor(`!!document.querySelector('[data-testid=db-note], [data-testid=confirm-plan]')`, 'plan after picks');
      await grab(width, 'plan-warning');
    }
    if (await evalJs(`!!document.querySelector('[data-testid=confirm-plan]')`)) {
      await click('[data-testid=confirm-plan]');
      await waitFor(`!!document.querySelector('[data-testid=trip-prep]')`, 'prep');
      await grab(width, 'prep');
      const add = await evalJs(`var b=document.querySelector('[data-testid=packing-add]'); if(b){b.click(); true;} else false`);
      if (add) { await sleep(200); await grab(width, 'prep-add'); await evalJs(`var b=document.querySelector('[data-testid=form-cancel]'); if(b)b.click();`); }
      const clear = await evalJs(`var b=document.querySelector('[data-testid=reset-packing]'); if(b){b.click(); true;} else false`);
      if (clear) { await sleep(200); await grab(width, 'prep-clear'); }
    }
  }
  chrome.kill(); ws.close(); server.close();
  const summary = [320, 390, 1280].map(w => w + ' raw ' + ((rawSeen[w] && rawSeen[w].size) || 0) + ' filtered ' + ((found[w] || []).length)).join(' | ');
  console.log('zh leak counts', summary);
  const all = Object.values(found).flat();
  if (all.length) {
    console.error([...new Set(all.map(item => item.replace(/^[^:]+: /, '')))].slice(0, 50).join('\n'));
    assert.equal(all.length, 0, all.length + ' English leaks');
  }
  console.log('PASS zh leak scan at 320, 390 and 1280');
})().catch(err => { console.error(err); process.exit(1); });
