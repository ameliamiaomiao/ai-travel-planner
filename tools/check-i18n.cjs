#!/usr/bin/env node
/* Missing keys, placeholders, plural forms, and a ratchet on new hardcoded English. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const sandbox = {window: {}, console, Intl, Set, URLSearchParams};
sandbox.globalThis = sandbox.window;
sandbox.window.GoNowI18n = null;
vm.createContext(sandbox);
function load(rel) {
  vm.runInContext(fs.readFileSync(path.join(root, rel), 'utf8'), sandbox, {filename: rel});
}
load('js/i18n.js');
sandbox.GoNowI18n = sandbox.window.GoNowI18n;
load('locales/en.js');
load('locales/zh-Hans.js');
sandbox.GoNowI18n = sandbox.window.GoNowI18n;
load('locales/content/zh-Hans/phrases.js');
const I = sandbox.window.GoNowI18n || sandbox.GoNowI18n;
const en = sandbox.window.__en || null;
function bag(tag) {
  const prev = I.lang;
  I.setLang(tag);
  return prev;
}
bag('en');
const sampleEn = {
  'day.title': I.t('day.title', {n: 1}),
  'topbar.signIn': I.t('topbar.signIn')
};
I.setLang('zh-Hans');
const zhSign = I.t('topbar.signIn');
I.setLang('en');
if (sampleEn['topbar.signIn'] !== 'Sign in') { console.error('en shell drifted'); process.exit(1); }
if (zhSign !== '登录') { console.error('zh shell missing'); process.exit(1); }

const enSrc = fs.readFileSync(path.join(root, 'locales/en.js'), 'utf8');
const zhSrc = fs.readFileSync(path.join(root, 'locales/zh-Hans.js'), 'utf8');
function keys(src) {
  const out = new Set();
  const re = /'((?:\\'|[^'])+)':/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[1].includes('.')) out.add(m[1]);
  }
  return out;
}
const enKeys = keys(enSrc), zhKeys = keys(zhSrc);
let fail = 0;
for (const k of enKeys) if (!zhKeys.has(k) && !zhKeys.has(k + '_other') && !k.endsWith('_one')) {
  if (![...zhKeys].some(z => z === k || z.startsWith(k + '_'))) { console.error('missing zh key', k); fail++; }
}
for (const k of zhKeys) if (!enKeys.has(k)) { console.warn('extra zh key', k); }
function placeholders(src, key) {
  const m = src.match(new RegExp("'" + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "': '([^']*)'"));
  if (!m) return new Set();
  return new Set([...m[1].matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(x => x[1]));
}
for (const k of enKeys) {
  if (!zhKeys.has(k)) continue;
  const a = [...placeholders(enSrc, k)].sort().join(',');
  const b = [...placeholders(zhSrc, k)].sort().join(',');
  if (a !== b) { console.error('placeholder mismatch', k, a, b); fail++; }
}
const files = [];
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) { if (name !== 'vendor' && name !== 'node_modules') walk(p); }
    else if (/\.(js|html)$/.test(name)) files.push(p);
  }
}
walk(path.join(root, 'js'));
files.push(path.join(root, 'index.html'));
const used = new Set();
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/\bt\(\s*'([^']+)'/g)) used.add(m[1]);
  for (const m of text.matchAll(/\bth\(\s*'([^']+)'/g)) used.add(m[1]);
  for (const m of text.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) used.add(m[1]);
}
for (const key of used) {
  const base = key.replace(/_(one|other|few|many|two)$/, '');
  if (!enKeys.has(key) && !enKeys.has(base) && !enKeys.has(base + '_other') && !enKeys.has(key + '_other')) {
    console.error('used key missing from en', key);
    fail++;
  }
}
const phraseSrc = fs.readFileSync(path.join(root, 'locales/content/zh-Hans/phrases.js'), 'utf8');
const phraseKeys = new Set();
for (const m of phraseSrc.matchAll(/"((?:\\.|[^"\\])*)"\s*:/g)) {
  try { phraseKeys.add(JSON.parse('"' + m[1] + '"')); } catch (e) {}
}
const lookedUp = new Set();
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/\b(?:tx|labelText)\(\s*'([^']+)'/g)) lookedUp.add(m[1]);
  for (const m of text.matchAll(/\.phrase\(\s*'([^']+)'/g)) lookedUp.add(m[1]);
}
for (const text of lookedUp) {
  if ((text.match(/[A-Za-z]{3,}/g) || []).length < 2) continue;
  if (!phraseKeys.has(text)) { console.error('English lookup has no Chinese phrase', text); fail++; }
}
const baselinePath = path.join(root, 'tools/i18n-baseline.json');
let englishStrings = 0;
for (const file of files.filter(f => f.includes('/js/') || f.endsWith('index.html'))) {
  const text = fs.readFileSync(file, 'utf8');
  const covered = new Set();
  for (const m of text.matchAll(/(?:\btx|\.phrase|\bt|\bbtn|\bheading|\bsubheading|\blabelText)\(\s*(['"`])/g)) covered.add(m.index + m[0].length - 1);
  for (const m of text.matchAll(/(['"`])(?:\\.|(?!\1).)*\1/g)) {
    const body = m[0];
    if ((body.match(/[A-Za-z]{3,}/g) || []).length < 2 || /https?:|function |=>/.test(body)) continue;
    const inner = body.slice(1, -1);
    if (covered.has(m.index)) continue;
    englishStrings++;
  }
  for (const m of text.matchAll(/(?:title|aria-label|placeholder)="([A-Za-z][^"\\]{2,80})"/g)) {
    const val = m[1];
    if ((val.match(/[A-Za-z]{2,}/g) || []).length < 2) continue;
    if (text.includes("tx('" + val.replace(/'/g, "\\'") + "'") || text.includes('tx("' + val + '"')) continue;
    englishStrings++;
  }
  if (file.endsWith('index.html')) continue;
  for (const m of text.matchAll(/>([A-Za-z][^<>{}\n]{2,80})</g)) {
    const raw = m[1].trim();
    if (!phraseKeys.has(raw)) continue;
    if (text.includes("tx('" + raw.replace(/'/g, "\\'") + "'") || text.includes('tx("' + raw + '"')) continue;
    console.error('phrase key sits in markup without tx()', path.basename(file) + ': ' + raw.slice(0, 80));
    fail++;
  }
}
const baseline = fs.existsSync(baselinePath) ? JSON.parse(fs.readFileSync(baselinePath, 'utf8')) : null;
if (!baseline || typeof baseline.englishStrings !== 'number') {
  console.error('missing tools/i18n-baseline.json');
  process.exit(1);
} else if (englishStrings !== baseline.englishStrings) {
  console.error('hardcoded English is', englishStrings, 'baseline', baseline.englishStrings);
  fail++;
} else console.log('english literals', englishStrings, 'baseline', baseline.englishStrings);
if (fail) { console.error('check-i18n failed', fail); process.exit(1); }
console.log('PASS check-i18n');
