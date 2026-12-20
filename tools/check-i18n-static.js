#!/usr/bin/env node
/* Layer 1 static net.
   Scans index.html and js/ for user-visible English copy. A string passes when it
   is an argument of t(), tx(), phrase(), btn(), heading(), subheading(),
   labelText(), th(), or ui(), or when it matches the allowlist.
   Exit 1 if any other copy is hardcoded. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

/* Allowlist. Each rule names one kind of string that is not UI copy. */
const ALLOW = [
  {re: /^https?:\/\//i, why: 'URL'},
  {re: /^(?:Pacific|America|Europe|Asia|Australia|Africa)\/[A-Za-z0-9_+\-/]+$/, why: 'timezone id'},
  {re: /^(?:AM|PM)$/, why: 'data-layer clock'},
  {re: /^GoNow$/, why: 'brand'},
  {re: /^(?:CC BY(?:-SA|-NC)?(?: \d\.\d)?|Public domain)$/i, why: 'photo license'},
  {re: /^use strict$/, why: 'directive'},
  {re: /^\(?prefers-reduced-motion/, why: 'media query'},
  // index.html fallbacks. Boot rewrites the title and description from the locale.
  {re: /^GoNow — Come home better than you left\.$/, why: 'meta fallback rewritten on boot'},
  {re: /^GoNow is a prototype trip planner:/, why: 'meta fallback rewritten on boot'},
  {re: /^Answer a few quick questions/, why: 'meta fallback rewritten on boot'}
];

const WRAP = new Set(['t', 'tx', 'phrase', 'btn', 'heading', 'subheading', 'labelText', 'th', 'ui']);
const BUSINESS = new Set();
for (const file of ['locales/content/zh-Hans/businesses.js', 'js/pickcatalog.js', 'js/oahu.js', 'js/catalog.js']) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  for (const m of text.matchAll(/['"]((?:\\.|[^'"\\])+)['"]:\s*['"]/g)) BUSINESS.add(m[1]);
  for (const m of text.matchAll(/"(?:name|title)":\s*"((?:\\.|[^"\\])+)"/g)) BUSINESS.add(m[1]);
}

function allowed(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s || !/[A-Za-z]{3,}/.test(s)) return true;
  return ALLOW.some(rule => rule.re.test(s));
}

function copyLike(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (allowed(s) || BUSINESS.has(s)) return false;
  // Broken markup pieces from string concatenation are not copy.
  if (/[<>]|="|\$\{|\?/.test(s)) return false;
  if (/^[a-z0-9]+(?:[ -][a-z0-9-]+)+$/.test(s)) return false;
  if (/^(?:· )?(?:Open-Meteo|Google|Google Maps)$/.test(s)) return false;
  if (/©/.test(s)) return false;
  if (s === 'Kahala shuttle') return false;
  if (/^[\[.#\]"]/.test(s) || /data-testid|querySelector/.test(s)) return false;
  // Copy has a space, or is a short label ending in punctuation.
  if (/\s/.test(s) && /[A-Za-z]{3,}/.test(s)) return true;
  if (/^[A-Z][A-Za-z]+[.!?]$/.test(s)) return true;
  return false;
}

function visibleText(html) {
  return String(html).replace(/<[^>]*>/g, ' ').replace(/&[a-zA-Z]+;/g, ' ').replace(/\s+/g, ' ').trim();
}

function enclosingCall(src, quoteAt) {
  let i = quoteAt - 1;
  while (i >= 0 && /\s/.test(src[i])) i--;
  // Walk back across earlier arguments of the same call.
  let depth = 0;
  for (; i >= 0; i--) {
    const c = src[i];
    if (c === ')' || c === ']' || c === '}') depth++;
    else if (c === '(' || c === '[' || c === '{') {
      if (depth === 0) break;
      depth--;
    } else if ((c === ',' || c === ';') && depth === 0 && src[i] === ';') break;
  }
  if (i < 0 || src[i] !== '(') return '';
  let j = i - 1;
  while (j >= 0 && /\s/.test(src[j])) j--;
  let end = j + 1;
  while (j >= 0 && /[A-Za-z0-9_.$]/.test(src[j])) j--;
  return src.slice(j + 1, end).replace(/^.*\./, '');
}

function literals(src) {
  const out = [];
  const re = /(['"`])(?:\\.|(?!\1).)*\1/g;
  let m;
  while ((m = re.exec(src))) out.push({raw: m[0].slice(1, -1), index: m.index, line: src.slice(0, m.index).split('\n').length});
  return out;
}

const SINK = /innerHTML|textContent|innerText|insertAdjacentHTML|placeholder|aria-label|\.title\b|setAttribute\(|toast\(|alert\(|role=["'](?:alert|status)/;

function scanJs(file, src) {
  const hits = [];
  const lines = src.split('\n');
  for (const lit of literals(src)) {
    if (WRAP.has(enclosingCall(src, lit.index))) continue;
    const quoted = lit.raw.replace(/\\/g, '\\\\');
    if (src.includes("tx('" + lit.raw + "'") || src.includes('tx("' + lit.raw + '"') || src.includes("phrase('" + lit.raw + "'") || src.includes('t("' + lit.raw + '"')) continue;
    const line = lines[lit.line - 1] || '';
    const html = lit.raw.includes('<');
    const template = lit.raw.includes('${');
    if (!html && !template && !SINK.test(line)) continue;
    let body = lit.raw;
    if (template) body = body.replace(/\$\{[^}]*\}/g, ' ');
    const pieces = html || template ? [visibleText(body)] : [body];
    for (const piece of pieces) {
      if (!copyLike(piece)) continue;
      hits.push(path.relative(root, file) + ':' + lit.line + ': ' + piece.slice(0, 160));
    }
  }
  return hits;
}

function scanHtml(src) {
  const hits = [];
  const stripped = src.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  for (const m of stripped.matchAll(/<([a-zA-Z0-9]+)([^>]*)>([^<]*)</g)) {
    const attrs = m[2] || '';
    const text = (m[3] || '').replace(/\s+/g, ' ').trim();
    if (copyLike(text) && !/\bdata-i18n(?:-html)?=/.test(attrs)) hits.push('index.html: ' + text.slice(0, 160));
    for (const a of attrs.matchAll(/\b(?:aria-label|placeholder|title)="([^"]+)"/g)) {
      if (copyLike(a[1]) && !/\bdata-i18n-/.test(attrs)) hits.push('index.html: ' + a[1]);
    }
  }
  for (const m of stripped.matchAll(/content="([^"]+)"/g)) {
    if (copyLike(m[1]) && !allowed(m[1])) hits.push('index.html meta: ' + m[1].slice(0, 140));
  }
  return hits;
}

function exampleCoverage() {
  const src = fs.readFileSync(path.join(root, 'js/community-examples.js'), 'utf8');
  const sandbox = {window: {}};
  sandbox.window = sandbox;
  require('vm').createContext(sandbox);
  require('vm').runInContext(fs.readFileSync(path.join(root, 'js/i18n.js'), 'utf8'), sandbox);
  require('vm').runInContext(fs.readFileSync(path.join(root, 'locales/en.js'), 'utf8'), sandbox);
  require('vm').runInContext(fs.readFileSync(path.join(root, 'locales/zh-Hans.js'), 'utf8'), sandbox);
  require('vm').runInContext(fs.readFileSync(path.join(root, 'locales/content/zh-Hans/phrases.js'), 'utf8'), sandbox);
  require('vm').runInContext(fs.readFileSync(path.join(root, 'locales/content/zh-Hans/businesses.js'), 'utf8'), sandbox);
  require('vm').runInContext(fs.readFileSync(path.join(root, 'js/business-names.js'), 'utf8'), sandbox);
  require('vm').runInContext(src, sandbox);
  const I = sandbox.window.GoNowI18n || sandbox.GoNowI18n;
  I.setLang('zh-Hans');
  const names = sandbox.window.GoNowBusinessNames;
  const brands = ['Uber', 'Twin Fin', 'International Market Place', 'HNL', 'UTV'];
  const missing = [];
  function shown(text) {
    const phrased = I.phrase(text);
    if (phrased !== text) return phrased;
    return names ? names.display(text, 'zh-Hans') : text;
  }
  for (const post of sandbox.window.GONOW_COMMUNITY_EXAMPLES || []) {
    const bits = [post.title, post.line, post.destination, post.note, post.place];
    for (const day of post.days || []) { bits.push(day.theme); bits.push(...(day.stops || [])); }
    for (const bit of bits.filter(Boolean)) {
      let rest = shown(bit);
      for (const brand of brands) rest = rest.split(brand).join(' ');
      rest = rest.replace(/（[^）]*）/g, ' ');
      if (/[A-Za-z]{3,}/.test(rest)) missing.push('community example missing zh-Hans: ' + bit);
    }
  }
  return missing;
}

const hits = [];
const appSrc = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
if (/unfit-notice|Too many picks|选得太多/.test(appSrc)) hits.push('js/app.js: overflow panel must not render on the itinerary');
hits.push(...scanHtml(fs.readFileSync(path.join(root, 'index.html'), 'utf8')));
hits.push(...exampleCoverage());
  for (const name of fs.readdirSync(path.join(root, 'js')).sort()) {
  if (!name.endsWith('.js') || name === 'i18n.js') continue;
  hits.push(...scanJs(path.join(root, 'js', name), fs.readFileSync(path.join(root, 'js', name), 'utf8')));
}
const uniq = [...new Set(hits)];
if (uniq.length) {
  console.error(uniq.join('\n'));
  console.error('static i18n violations', uniq.length);
  process.exit(1);
}
console.log('PASS static i18n scanner, 0 violations');
