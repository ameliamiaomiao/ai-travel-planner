/* Chinese leak scan: every day and the panels a traveler opens. Photo credits, link domains, Uber, and business names still waiting on Amelia are allowed. */
const assert = require('assert');
const { spawn } = require('child_process');
const LEAK_JS = `(lang)=>{
 const vis=e=>{if(!e)return false;const r=e.getClientRects();if(!r.length)return false;const cs=getComputedStyle(e);return cs.visibility!=='hidden'&&cs.display!=='none'};
 const out={leaks:[],attrs:[]};
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;
 while((n=w.nextNode())){const t=n.nodeValue.replace(/\\s+/g,' ').trim();if(!t)continue;const p=n.parentElement;if(!p||p.closest('script,style,.leaflet-tile-pane,.leaflet-control-attribution'))continue;if(!vis(p))continue;
  if(p.closest('[data-user-content]'))continue;
  if(/[A-Za-z]{2,}[\\s,'’.-]+[A-Za-z]{2,}/.test(t))out.leaks.push(t.slice(0,140));
  else if(/\\b[A-Za-z]{4,}\\b/.test(t)&&!/^(GoNow|Uber|Pexels|Wikimedia|OpenStreetMap|Leaflet|Open-Meteo|Google|Apple|Lyft|Gemini|Example)$/.test(t))out.leaks.push('[1w] '+t.slice(0,140));}
 document.querySelectorAll('[aria-label],[placeholder],[title]').forEach(e=>{if(e.closest('.leaflet-tile-pane,[data-user-content]'))return;['aria-label','placeholder','title'].forEach(a=>{const v=e.getAttribute(a);if(!v)return;if(/[A-Za-z]{3,}[\\s,'’.-]+[A-Za-z]{2,}/.test(v))out.attrs.push(a+'='+v.slice(0,120));});});
 out.leaks=[...new Set(out.leaks)];out.attrs=[...new Set(out.attrs)];return out;}`;
const BRANDS = 'GoNow|UberX|Uber|Google|Pexels|Wikimedia|OpenStreetMap|Leaflet|Open-Meteo|Apple|Lyft|Gemini|Example|Holoholo|Oyster|Fora|KHON2|KHON|DAN|PADI|TheBus|Twin Fin|Greetwell|La Mer|Senia|Kalapawai|Over Easy|Dive Oʻahu|Dive Oahu|X-Treme|Aloha Landing|International Market Place|Halekulani|Plumeria';
function allowed(text) {
  if (/photo\s*:/i.test(text)) return true;
  if (/\b(Ave|Blvd|Road|Street)\b/.test(text) && /Honolulu|Kahala|Kalākaua|Ala Moana/.test(text)) return true;
  const rest = String(text).replace(/\[[^\]]+\]/g, ' ').replace(/\b[\w.-]+\.(com|gov|org|net)\b/gi, ' ').replace(new RegExp('\\b(?:' + BRANDS + ')\\b', 'gi'), ' ');
  return !(/[A-Za-z]{2,}[\s,'’.-]+[A-Za-z]{2,}/.test(rest) || /\b[A-Za-z]{4,}\b/.test(rest));
}
function keep(list) { return list.filter(item => !allowed(item)); }

(async () => {
  const port = 9400 + Math.floor(Math.random() * 200);
  const chrome = spawn('google-chrome', ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', '--remote-debugging-port=' + port, '--user-data-dir=/tmp/chrome-gonow-leak-' + port, 'about:blank'], {stdio: 'ignore'});
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let page;
  for (let i = 0; i < 40; i++) {
    try {
      const list = await fetch('http://127.0.0.1:' + port + '/json/list').then(r => r.json());
      page = list.find(t => t.type === 'page');
      if (page) break;
    } catch (e) {}
    await sleep(150);
  }
  assert(page, 'chrome did not start');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let seq = 0; const pending = new Map();
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    }
  };
  const send = (m, p = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, {resolve: res, reject: rej}); ws.send(JSON.stringify({id, method: m, params: p})); });
  await send('Page.enable'); await send('Runtime.enable');
  const evalJs = async e => {
    const r = await send('Runtime.evaluate', {expression: e, awaitPromise: true, returnByValue: true});
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 1, mobile: true});
  await send('Page.navigate', {url: 'http://127.0.0.1:8765/index.html?lang=zh-Hans&fast=1'});
  for (let i = 0; i < 30; i++) { if (await evalJs(`location.protocol==='http:'`)) break; await sleep(100); }
  await evalJs('localStorage.clear()');
  await send('Page.reload', {ignoreCache: true});
  for (let i = 0; i < 40; i++) { if (await evalJs(`!!document.querySelector('[data-testid=demo-oahu]')`)) break; await sleep(120); }
  const found = [];
  async function grab(name) {
    const r = await evalJs('(' + LEAK_JS + ')("zh")');
    keep(r.leaks.concat(r.attrs)).forEach(item => found.push(name + ': ' + item));
  }
  async function click(sel) { await evalJs('(document.querySelector(' + JSON.stringify(sel) + ')||{click(){}}).click()'); }
  await grab('home');
  await click('[data-testid=sign-in]'); await sleep(250); await grab('signin');
  await evalJs('var d=document.querySelector("dialog[open]"); if(d)d.close();');
  await click('[data-testid=nav-toggle]'); await sleep(120);
  await click('[data-testid=nav-profile]'); await sleep(250); await grab('profile');
  await click('[data-testid=nav-toggle]'); await sleep(120);
  await click('[data-testid=nav-community]'); await sleep(300); await grab('community');
  await click('[data-testid=photo-credits]'); await sleep(250); await grab('credits');
  await click('[data-testid=nav-toggle]'); await sleep(120);
  await click('[data-testid=nav-home]'); await sleep(300);
  await click('[data-testid=demo-oahu]');
  for (let i = 0; i < 40; i++) { if (await evalJs(`!!document.querySelector('[data-testid^=db-day-]')`)) break; await sleep(120); }
  await sleep(250); await grab('plan');
  for (let d = 0; d < 5; d++) {
    await evalJs('var days=document.querySelectorAll("[data-testid^=db-day-]"); if(days[' + d + ']) days[' + d + '].click();');
    await sleep(180);
    const n = await evalJs('document.querySelectorAll("[data-testid=db-expand]").length');
    for (let i = 0; i < n; i++) await evalJs('var xs=document.querySelectorAll("[data-testid=db-expand]"); if(xs[' + i + ']) xs[' + i + '].click();');
    await sleep(120); await grab('day' + (d + 1));
  }
  await click('[data-testid=day-add-own]'); await sleep(200); await grab('add-own');
  await evalJs('var d=document.querySelector("dialog[open]"); if(d)d.close();');
  await evalJs('var t=document.querySelector("button.db-time"); if(t) t.click();'); await sleep(180); await grab('time');
  await click('[data-testid=share-menu-toggle]'); await sleep(150); await grab('share');
  chrome.kill();
  ws.close();
  if (found.length) {
    console.error(found.slice(0, 30).join('\n'));
    assert.equal(found.length, 0, found.length + ' English leaks in Chinese');
  }
  console.log('PASS zh leak scan, 0 leaks after the allowlist');
})().catch(err => { console.error(err); process.exit(1); });
