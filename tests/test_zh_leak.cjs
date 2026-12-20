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
  rest = rest.replace(/（[^）]*）/g, ' ');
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
    const forbidden = raw.filter(item => item.includes('火奴鲁鲁'));
    if (forbidden.length) { found[width] = found[width] || []; found[width].push(name + ': 火奴鲁鲁'); }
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
    if (await evalJs(`document.documentElement.lang`) === 'zh-Hans') {
      const care = await evalJs(`(()=>{const c=document.querySelector('[data-testid=care-card]'); return c?{open:c.open, title:c.querySelector('strong').textContent}:null;})()`);
      if (!care || care.open || care.title !== '需要额外照顾吗？（可选）') throw new Error('who care card: ' + JSON.stringify(care));
    }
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
    if (await evalJs(`document.documentElement.lang`) === 'zh-Hans' && await evalJs(`!!document.querySelector('[data-testid=care-card]')`)) throw new Error('care card should not be on the style step');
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
      if (await evalJs(`document.documentElement.lang`) === 'zh-Hans' && await evalJs(`!!document.querySelector('[data-testid=care-card]')`)) throw new Error('care card should not be on the pace step');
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
    await click('[data-pick-info]');
    await waitFor(`!!document.querySelector('[data-testid=pick-details]')`, 'restaurant detail');
    const detail = await evalJs(`document.querySelector('[data-testid=pick-details]').innerText`);
    if (!/营业时间/.test(detail) || !/示例菜单/.test(detail) || !/示例评论/.test(detail)) throw new Error('restaurant detail missing Chinese headings: ' + detail.slice(0, 180));
    await grab(width, 'restaurant-detail');
    await evalJs(`document.getElementById('pick-close') && document.getElementById('pick-close').click()`);
    await click('[data-testid=pick-next]');
    await waitFor(`!!document.querySelector('[data-testid=db-more]')`, 'generated plan');
    if (await evalJs(`!!document.querySelector('[data-testid=unfit-notice]')`)) throw new Error('overflow panel should not render');
    await grab(width, 'generated-plan');
    if (await evalJs(`!!document.querySelector('[data-testid=change-answers]')`)) {
      await click('[data-testid=change-answers]');
      await waitFor(`!!document.querySelector('[data-testid=edit-steps]')`, 'edit steps');
      if (await evalJs(`document.documentElement.lang`) === 'zh-Hans') {
        const edit = await evalJs(`(()=>({tabs:[...document.querySelectorAll('[data-edit-step]')].map(b=>b.textContent.trim()), save:(document.querySelector('[data-testid=q-save-trip]')||{}).textContent||''}))()`);
        if (!edit.tabs.includes('日期') || !edit.tabs.includes('同行人') || edit.save !== '保存并更新行程') throw new Error('edit mode copy: ' + JSON.stringify(edit));
      }
      await grab(width, 'edit-answers');
      await click('[data-testid=q-save-trip]');
      await waitFor(`!!document.querySelector('[data-testid=db-more]')`, 'plan after edit save');
    }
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
      const packed = await evalJs(`(document.getElementById('packing-status')||{}).textContent||''`);
      if (!/已打包 \d+ \/ \d+/.test(packed)) throw new Error('packing status not Chinese: ' + packed);
      const add = await evalJs(`var b=document.querySelector('[data-testid=packing-add]'); if(b){b.click(); true;} else false`);
      if (add) { await sleep(200); await grab(width, 'prep-add'); await evalJs(`var b=document.querySelector('[data-testid=form-cancel]'); if(b)b.click();`); }
      const clear = await evalJs(`var b=document.querySelector('[data-testid=reset-packing]'); if(b){b.click(); true;} else false`);
      if (clear) { await sleep(200); await grab(width, 'prep-clear'); }
    }
  }
  const stateReport = [];
  function tripList(which) {
    const draft = {id:'draft-1', destination:'Hawaii', title:'Hawaii', start:'2026-12-20', end:'2026-12-24', answers:{destination:'Hawaii', who:'couple', budget:2000, mode:'trip'}, plan:{id:'hawaii', title:'Hawaii', days:[{date:'2026-12-20', items:[]}]}, snapshot:null};
    const ready = {id:'ready-1', destination:'Oahu', title:'Oahu', start:'2026-11-01', end:'2026-11-05', answers:{destination:'Oahu', who:'solo', budget:4000, mode:'trip', origin:'Los Angeles'}, plan:{id:'oahu-ready', title:'Oahu', days:[{date:'2026-11-01', items:[]}]}, snapshot:{at:'2026-10-01'}};
    const soon = {id:'soon-1', destination:'Honolulu', title:'Honolulu', start:'2026-12-28', end:'2026-12-30', answers:{destination:'Honolulu', who:'friends', budget:1500, mode:'local'}, plan:{id:'hnl', title:'Honolulu', days:[{date:'2026-12-28', items:[]}]}, snapshot:{at:'2026-10-02'}};
    return which === 'zero' ? [] : which === 'one' ? [draft] : [draft, ready, soon];
  }
  async function mockAccount(lang) {
    const person = lang === 'zh-Hans' ? '小山' : 'Alex';
    await evalJs(`(()=>{const real=window.goNowAccount; if(!real) return; const person=${JSON.stringify(person)};
      Object.defineProperty(real,'user',{configurable:true,get(){return {uid:'alex',displayName:person,email:'alex@example.com'};}});
      real.groupFor=id=>id==='ready-1'?{ownerId:'alex',memberIds:['alex','sam','lee']}:null;
      real.groups=()=>[{id:'g1',tripId:'ready-1',title:'Oahu',start:'2026-11-01',end:'2026-11-05',owner:true,ownerName:person,members:3}];
      real.owner=()=>true; real.signOut=()=>Promise.resolve(); real.saveProfile=()=>Promise.resolve();
      real.storageSummary=()=>'Saved on this device'; real.pending=()=>0;
      Object.defineProperty(real,'group',{configurable:true,get(){return {id:'g1',ownerId:'alex',ownerName:person,members:{alex:{name:person}},memberIds:['alex','sam','lee'],votes:{},suggestions:{s1:{name:person,itemId:'x',change:{action:'swap',title:'Matsumoto Shave Ice'}}}};}});
      const btn=document.querySelector('[data-testid=sign-in],[data-testid=account-button]');
      if(btn){btn.dataset.testid='account-button';}
    })()`);
  }
  async function openState(lang, which) {
    await evalJs('localStorage.clear()');
    await evalJs('localStorage.setItem("gonow:trips", ' + JSON.stringify(JSON.stringify(tripList(which))) + ')');
    await send('Page.navigate', {url: base + '?lang=' + lang + '&fast=1#home'});
    await waitFor(which === 'zero' ? `!!document.querySelector('[data-testid=home-screen]')` : `!!document.querySelector('[data-testid=dashboard]')`, 'dashboard ' + which);
    await mockAccount(lang);
    await evalJs(`window.__gonow && window.__gonow.go('home')`);
    await sleep(250);
  }
  for (const lang of ['zh-Hans', 'en']) {
    for (const width of [320, 390, 1280]) {
      await send('Emulation.setDeviceMetricsOverride', {width, height: width < 700 ? 800 : 900, deviceScaleFactor: 1, mobile: width < 700});
      for (const which of ['zero', 'one', 'three']) {
        await openState(lang, which);
        if (lang === 'zh-Hans') {
          const before = (found[width] || []).length;
          const rawBefore = rawSeen[width] ? rawSeen[width].size : 0;
          await grab(width, lang + '-dash-' + which);
          if (which === 'three') {
            const text = await evalJs('document.body.innerText');
            if (!text.includes('檀香山') || text.includes('火奴鲁鲁')) throw new Error('Honolulu must render as 檀香山');
          }
          stateReport.push(lang + ' ' + width + ' dash-' + which + ' raw ' + ((rawSeen[width] ? rawSeen[width].size : 0) - rawBefore) + ' filtered ' + ((found[width] || []).length - before));
        } else {
          const raw = await evalJs('(' + LEAK_JS + ')()');
          const han = raw.filter(item => /[\u3400-\u9fff]/.test(item));
          stateReport.push(lang + ' ' + width + ' dash-' + which + ' raw ' + raw.length + ' filtered ' + han.length);
          han.forEach(item => { found[width] = found[width] || []; found[width].push(lang + '-dash-' + which + ': ' + item); });
        }
      }
      async function pageScan(name, ready) {
        await evalJs(ready);
        await waitFor(`!!document.querySelector('${name === 'profile' ? '[data-testid=profile-page]' : name === 'community' ? '[data-testid=community-page]' : '[data-testid=sign-in-sheet]'}')`, name);
        if (lang === 'zh-Hans') {
          const before = (found[width] || []).length, rawBefore = rawSeen[width].size;
          await grab(width, lang + '-' + name);
          stateReport.push(lang + ' ' + width + ' ' + name + ' raw ' + (rawSeen[width].size - rawBefore) + ' filtered ' + ((found[width] || []).length - before));
        } else {
          const raw = await evalJs('(' + LEAK_JS + ')()');
          const han = raw.filter(item => /[\u3400-\u9fff]/.test(item));
          stateReport.push(lang + ' ' + width + ' ' + name + ' raw ' + raw.length + ' filtered ' + han.length);
          han.forEach(item => { found[width] = found[width] || []; found[width].push(lang + '-' + name + ': ' + item); });
        }
      }
      await pageScan('profile', `window.__gonow && window.__gonow.go('profile')`);
      await pageScan('community', `window.__gonow && window.__gonow.go('community')`);
      if (lang === 'zh-Hans') {
        const langAttr = await evalJs('document.documentElement.lang');
        if (langAttr !== 'zh-Hans') throw new Error('html lang is ' + langAttr);
        for (const tab of ['trip', 'checkin', 'all']) {
          await click('[data-testid=community-tab-' + (tab === 'all' ? 'foryou' : tab) + ']');
          await sleep(200);
          await grab(width, lang + '-community-' + tab);
        }
        await evalJs(`document.querySelector('[data-testid=community-card]') && document.querySelector('[data-testid=community-card]').click()`);
        await waitFor(`!!document.querySelector('[data-testid=community-details]')`, 'community detail');
        await grab(width, lang + '-community-detail');
        await evalJs(`var d=document.querySelector('[data-testid=community-details]'); if(d&&d.open)d.close();`);
        const dup = [1,2,3,4].map(n => ({id:'hw-'+n, destination:'Hawaii', title:'Hawaii', start:'2026-12-20', end:'2026-12-24', answers:{destination:'Hawaii', who:'couple', budget:2000, mode:'trip'}, plan:{id:'hawaii-'+n, title:'Hawaii', days:[{date:'2026-12-20', items:[]}]}}));
        await evalJs('localStorage.setItem("gonow:trips", ' + JSON.stringify(JSON.stringify(dup)) + ')');
        await send('Page.navigate', {url: base + '?lang=zh-Hans&fast=1#home'});
        await waitFor(`!!document.querySelector('[data-testid=dashboard]')`, 'duplicate hawaii');
        const titles = await evalJs(`[...document.querySelectorAll('.trip-title')].map(n=>n.textContent.trim())`);
        if (!titles.includes('夏威夷') || !titles.includes('夏威夷 · 2') || !titles.includes('夏威夷 · 3') || !titles.includes('夏威夷 · 4')) throw new Error('duplicate Hawaii titles: ' + titles.join(' | '));
        if (titles.some(title => /Hawaii/.test(title))) throw new Error('Hawaii stayed English: ' + titles.join(' | '));
        await grab(width, lang + '-dash-dup');
      }
      await pageScan('signin', `window.GoNowAccounts && window.GoNowAccounts.signin()`);
      await evalJs(`var d=document.querySelector('[data-testid=sign-in-sheet]'); if(d&&d.open)d.close();`);
      if (lang === 'zh-Hans') {
        await evalJs('localStorage.clear()');
        await send('Page.navigate', {url: base + '?lang=zh-Hans&fast=1'});
        await waitFor(`!!document.querySelector('[data-testid=demo-oahu]')`, 'home for draft');
        await openDemo();
        await evalJs(`window.__gonow.go('draft')`);
        await waitFor(`!!document.querySelector('[data-testid=draft-screen]')`, 'draft');
        await click('[data-testid=tray-toggle]');
        await sleep(250);
        const closeLabel = await evalJs(`(document.querySelector('[data-testid=tray-close]')||{}).textContent||''`);
        if (closeLabel !== '关闭活动') throw new Error('activities close label: ' + closeLabel);
        await grab(width, 'activities');
        await evalJs(`(()=>{var b=document.querySelector('[data-testid=db-remove]'); if(b) b.click();})()`);
        await sleep(200);
        if (await evalJs(`!!document.querySelector('[data-testid=needs-time]')`)) throw new Error('unscheduled box should not render');
        await click('[data-testid=tray-toggle]');
        await sleep(200);
        const scheduled = await evalJs(`(()=>{window.DayBuilder.addToDay(window.DayBuilder.selectedDate(),{title:'扫描停留',schedule:true}); return !!document.querySelector('[data-testid=schedule-dialog]');})()`);
        if (!scheduled) throw new Error('schedule editor did not open');
        if (scheduled) {
          await waitFor(`!!document.querySelector('[data-testid=schedule-dialog]')`, 'schedule dialog');
          await evalJs(`var f=document.querySelector('[data-testid=schedule-dialog] form'); f.elements.start.value=''; f.requestSubmit();`);
          await sleep(150);
          const need = await evalJs(`(document.querySelector('[data-testid=schedule-dialog] [role=alert]')||{}).textContent||''`);
          if (need !== '请选择开始时间。') throw new Error('start-time error: ' + need);
          await grab(width, 'time-need-start');
          await evalJs(`var f=document.querySelector('[data-testid=schedule-dialog] form'); f.elements.start.value='15:00'; if(f.elements.end) f.elements.end.value='14:00'; f.requestSubmit();`);
          await sleep(150);
          const order = await evalJs(`(document.querySelector('[data-testid=schedule-dialog] [role=alert]')||{}).textContent||''`);
          if (!order.includes('结束时间必须晚于开始时间')) throw new Error('end-after-start error: ' + order);
          await grab(width, 'time-end-order');
          await evalJs(`document.querySelectorAll('dialog[open]').forEach(d=>{d.close(); d.remove();});`);
        }
        stateReport.push(lang + ' ' + width + ' activities+time raw scanned');
      }
    }
  }
  console.log('state scans\\n' + stateReport.join('\\n'));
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
