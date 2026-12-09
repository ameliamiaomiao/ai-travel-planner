/* GoNow i18n. Classic script, no build. Safe to load in Node without window. */
(function (root) {
  'use strict';
  var locales = {};
  var content = {};
  var phrases = {};
  var lang = 'en';
  var missing = new Set();
  var warned = new Set();
  var listeners = [];
  var explicit = false;

  function metaOf(tag) {
    return (locales[tag] && locales[tag].meta) || (locales.en && locales.en.meta) || {htmlLang: 'en', intl: 'en-US', speech: 'en-US', aiName: 'English', dir: 'ltr', name: 'English', short: 'EN'};
  }
  function messagesOf(tag) { return (locales[tag] && locales[tag].messages) || {}; }
  function debug() {
    try {
      if (typeof location !== 'undefined' && /(?:\?|&)i18n=debug\b/.test(location.search)) return true;
      if (typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /(?:\?|&)i18n=debug\b/.test(location.search)) return true;
    } catch (e) {}
    return false;
  }
  function negotiate(languages) {
    var list = Array.isArray(languages) ? languages : (languages ? [languages] : []);
    for (var i = 0; i < list.length; i++) {
      var tag = String(list[i] || '').toLowerCase().replace(/_/g, '-');
      if (!tag) continue;
      if (tag === 'zh-tw' || tag === 'zh-hk' || tag === 'zh-mo' || tag.indexOf('zh-hant') === 0) continue;
      if (tag === 'zh' || tag === 'zh-cn' || tag === 'zh-sg' || tag.indexOf('zh-hans') === 0) return 'zh-Hans';
      if (tag === 'en' || tag.indexOf('en-') === 0) return 'en';
    }
    return 'en';
  }
  function pluralKey(key, params) {
    if (!params || params.count == null) return key;
    var n = Number(params.count);
    var cat = 'other';
    try { cat = new Intl.PluralRules(metaOf(lang).intl).select(n); } catch (e) { cat = n === 1 ? 'one' : 'other'; }
    var bag = messagesOf(lang);
    var en = messagesOf('en');
    if (bag[key + '_' + cat] || en[key + '_' + cat]) return key + '_' + cat;
    if (bag[key + '_other'] || en[key + '_other']) return key + '_other';
    return key;
  }
  function fill(text, params) {
    if (!params) return text;
    return String(text).replace(/\{([a-zA-Z0-9_]+)\}/g, function (_, name) {
      if (params[name] == null) {
        warn('missing param ' + name);
        return '{' + name + '}';
      }
      return String(params[name]);
    });
  }
  function warn(msg) {
    if (warned.has(msg)) return;
    warned.add(msg);
    try { console.warn('[i18n] ' + msg); } catch (e) {}
  }
  function lookup(key) {
    var bag = messagesOf(lang);
    if (Object.prototype.hasOwnProperty.call(bag, key)) return bag[key];
    var en = messagesOf('en');
    if (Object.prototype.hasOwnProperty.call(en, key)) return en[key];
    return null;
  }
  function t(key, params) {
    var chosen = pluralKey(key, params);
    var text = lookup(chosen);
    if (text == null) {
      missing.add(key);
      warn('missing ' + key);
      return debug() ? '⟦' + key + '⟧' : key;
    }
    return fill(text, params);
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; });
  }
  function th(key, params) {
    var raw = lookup(pluralKey(key, params));
    if (raw == null) return esc(t(key, params));
    var safe = String(raw).replace(/<(?!\/?(?:b|em|br)\b)[^>]*>/gi, '');
    if (!params) return safe;
    var link = params.link ? String(params.link) : '';
    return safe.replace(/\{link\}/g, link).replace(/\{([a-zA-Z0-9_]+)\}/g, function (_, name) {
      if (name === 'link') return link;
      if (params[name] == null) return '{' + name + '}';
      return esc(params[name]);
    });
  }
  function has(key) { return lookup(key) != null || lookup(key + '_other') != null; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function time(minutes) {
    var m = ((Number(minutes) % 1440) + 1440) % 1440;
    var h = Math.floor(m / 60), min = m % 60;
    if (lang === 'zh-Hans') {
      var hour = h % 12 || 12;
      var mer = h < 12 ? '上午' : (h < 18 ? '下午' : '晚上');
      if (h === 12) mer = '中午';
      return mer + ' ' + hour + ':' + pad(min);
    }
    return (h % 12 || 12) + ':' + pad(min) + (h >= 12 ? ' PM' : ' AM');
  }
  function timeRange(a, b) {
    if (lang !== 'zh-Hans') return time(a) + '–' + time(b);
    var start = time(a), end = time(b);
    var sm = start.split(' '), em = end.split(' ');
    if (sm[0] === em[0]) return sm[0] + ' ' + sm[1] + '–' + em[1];
    return start + '–' + end;
  }
  function intlLocale() { return metaOf(lang).intl || 'en-US'; }
  function date(iso, style) {
    if (!iso) return '';
    var d = new Date(String(iso).slice(0, 10) + 'T12:00:00Z');
    var opt = style || {month: 'short', day: 'numeric', timeZone: 'UTC'};
    opt.timeZone = opt.timeZone || 'UTC';
    try { return new Intl.DateTimeFormat(intlLocale(), opt).format(d); } catch (e) { return String(iso); }
  }
  function dateRange(a, b) {
    try {
      var fmt = new Intl.DateTimeFormat(intlLocale(), {month: 'short', day: 'numeric', timeZone: 'UTC'});
      if (fmt.formatRange) return fmt.formatRange(new Date(a + 'T12:00:00Z'), new Date((b || a) + 'T12:00:00Z'));
    } catch (e) {}
    return date(a) + '–' + date(b || a);
  }
  function weekday(iso) {
    return date(iso, {weekday: 'short', timeZone: 'UTC'});
  }
  function money(n) {
    var v = Math.round(Number(n) || 0);
    try { return new Intl.NumberFormat(intlLocale(), {style: 'currency', currency: 'USD', maximumFractionDigits: 0}).format(v); }
    catch (e) { return '$' + v.toLocaleString('en-US'); }
  }
  function number(n) {
    try { return new Intl.NumberFormat(intlLocale()).format(n); }
    catch (e) { return String(n); }
  }
  function list(arr) {
    var items = arr || [];
    try { return new Intl.ListFormat(intlLocale(), {type: 'conjunction'}).format(items); }
    catch (e) { return items.join(', '); }
  }
  function tempF(f) {
    var n = Math.round(Number(f));
    if (lang !== 'zh-Hans') return n + '°';
    return Math.round((n - 32) * 5 / 9) + '°C';
  }
  function miles(mi) {
    var n = Number(mi);
    if (lang !== 'zh-Hans') return (Math.round(n * 10) / 10) + ' mi';
    var km = n * 1.60934;
    return (km >= 10 ? Math.round(km) : Math.round(km * 10) / 10) + ' 公里';
  }
  function skipNode(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest && el.closest('[data-user-content],script,style,textarea')) return true;
    return false;
  }
  var PATTERNS = [
    [/^Walk · (\d+) min$/, '步行 · $1 分钟'],
    [/^Uber · (\d+) min$/, 'Uber · $1 分钟'],
    [/^Shuttle · (\d+) min$/, '班车 · $1 分钟'],
    [/^Bus · (\d+) min$/, '公交 · $1 分钟'],
    [/^Day (\d+)$/, '第 $1 天'],
    [/^Day (\d+) · nothing planned$/, '第 $1 天 · 还没有安排'],
    [/^(\d+) heads-up$/, '$1 条提醒'],
    [/^All clear$/, '没有需要留意的事'],
    [/^~?(\d+) min$/, '$1 分钟'],
    [/^\+(\d+) min$/, '+$1 分钟'],
    [/^Saved on this device\.?$/, '已保存在这台设备上'],
    [/^Saved on this device\. Sign in to sync\.?$/, '已保存在这台设备上。登录后可以同步。'],
    [/^Photo credits$/, '图片来源'],
    [/^Sign in$/, '登录'],
    [/^Sign out$/, '退出登录'],
    [/^Home$/, '首页'],
    [/^Community$/, '社区'],
    [/^Profile$/, '我的'],
    [/^Cancel$/, '取消'],
    [/^Close$/, '关闭'],
    [/^Save$/, '保存'],
    [/^Add$/, '添加'],
    [/^Keep$/, '保留'],
    [/^Reset$/, '恢复'],
    [/^Yours$/, '你的时间'],
    [/^Arrival$/, '抵达'],
    [/^Return$/, '返程'],
    [/^Fly home$/, '返程'],
    [/^List$/, '列表'],
    [/^Map$/, '地图'],
    [/^Edit$/, '编辑'],
    [/^Swap$/, '换成别的'],
    [/^Remove$/, '移除'],
    [/^Locked$/, '已锁定'],
    [/^Booked$/, '已预订'],
    [/^auto$/, '自动'],
    [/^est\.$/, '估计'],
    [/^Draft$/, '草稿'],
    [/^Confirmed$/, '已确认'],
    [/^Follow the site$/, '跟随网站'],
    [/^English$/, '英文'],
    [/^Undo$/, '撤销'],
    [/^↶ Undo$/, '↶ 撤销'],
    [/^Change undone$/, '已撤销这次修改']
  ];
  function localizeText(s) {
    var next = phrase(s);
    if (next !== s) return next;
    if (lang === 'zh-Hans') {
      var trimmed = s.replace(/\s+/g, ' ').trim();
      for (var p = 0; p < PATTERNS.length; p++) {
        if (PATTERNS[p][0].test(trimmed)) return trimmed.replace(PATTERNS[p][0], PATTERNS[p][1]);
      }
      var bag = phrases[lang] || {};
      var keys = Object.keys(bag).filter(function (k) { return k.length >= 20 && bag[k] && bag[k] !== k; }).sort(function (a, b) { return b.length - a.length; });
      var woven = trimmed;
      keys.forEach(function (k) { if (woven.indexOf(k) >= 0) woven = woven.split(k).join(bag[k]); });
      var bits = [
        ['Locked time — unlock to move', '已锁定时间——解锁后才能移动'],
        ['Locked booking — times are fixed', '已锁定预订——时间不能改'],
        ['Last year on this date · not a forecast', '去年的这一天 · 不是预报'],
        ['· verify before booking', ' · 预订前请再核对'],
        ['No verified activity photo.', '没有经过核对的活动照片。'],
        ['Meal pick · Local area', '用餐选择 · 附近'],
        ['Meal pick · Near hotel', '用餐选择 · 酒店附近'],
        ['Edit time:', '修改时间：'],
        ['Details for ', '详情：'],
        ['Move up ', '上移 '],
        ['Move down ', '下移 '],
        ['More actions for ', '更多操作：'],
        ['Unlock time — ', '解锁时间——'],
        ['Unlock time', '解锁时间'],
        ['Speak your change', '说出你的修改'],
        ['Apply change', '应用修改'],
        ['Ask AI to change your plan…', '让 AI 调整你的计划…'],
        ['Change your plan with AI', '用 AI 调整你的计划'],
        [' with AI', ''],
        [' to ', ' 到 '],
        ['GoNow home', 'GoNow 首页'],
        ['Choose add-own-start', '选择开始时间'],
        ['Choose add-own-end', '选择结束时间'],
        ['Lock ', '锁定 '],
        ['Remove from day ', '从这一天移除 '],
        ['Choose time', '选择时间'],
        ['Diamond Head', '钻石头山'],
        ['Twin Fin, 2570 Kalākaua (Kualoa shuttle stop)', '双鳍餐厅，卡拉卡乌阿大道2570号（库阿洛亚班车站）'],
        ['Kualoa Ranch', '库阿洛亚牧场'],
        ['Kahala palms', '卡哈拉椰树'],
        ['the Kahala', '卡哈拉'],
        ['Walk ~10 min', '步行约10分钟'],
        ['Walk ~5 min', '步行约5分钟']
      ];
      var out = woven;
      bits.forEach(function (pair) { if (out.indexOf(pair[0]) >= 0) out = out.split(pair[0]).join(pair[1]); });
      if (/planned, goal/.test(out)) {
        out = out.replace(/Sleep /g, '睡眠 ').replace(/Movement /g, '活动 ').replace(/Recovery /g, '恢复 ').replace(/ planned, goal /g, '，目标 ').replace(/ min/g, '分钟').replace(/, usual bedtime /g, '，通常睡觉 ');
      }
      if (out !== trimmed) return out;
    }
    if (lang !== 'zh-Hans') return s;
    return s;
  }
  function localize(rootNode) {
    var scope = rootNode || (typeof document !== 'undefined' ? document.body : null);
    if (!scope || lang === 'en') return;
    var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, null);
    var node, batch = [];
    while ((node = walker.nextNode())) batch.push(node);
    batch.forEach(function (n) {
      if (!n.parentElement || skipNode(n.parentElement)) return;
      var raw = n.nodeValue;
      if (!raw || !/[A-Za-z]{3}/.test(raw)) return;
      var next = localizeText(raw);
      if (next !== raw) n.nodeValue = next;
    });
    scope.querySelectorAll('[aria-label],[placeholder],[title]').forEach(function (el) {
      if (skipNode(el)) return;
      ['aria-label', 'placeholder', 'title'].forEach(function (attr) {
        if (!el.hasAttribute(attr)) return;
        var raw = el.getAttribute(attr);
        var next = localizeText(raw);
        if (next !== raw) el.setAttribute(attr, next);
      });
    });
  }
  function phrase(text) {
    if (text == null) return text;
    var s = String(text);
    if (lang === 'en') return s;
    var bag = phrases[lang] || {};
    if (Object.prototype.hasOwnProperty.call(bag, s)) return bag[s];
    var trimmed = s.replace(/\s+/g, ' ').trim();
    if (Object.prototype.hasOwnProperty.call(bag, trimmed)) return bag[trimmed];
    return s;
  }
  function item(item) {
    var copy = Object.assign({}, item || {});
    if (lang === 'en' || !item) return copy;
    if (item.custom || item.userEdited) return copy;
    var bags = content[lang] || {};
    var found = null;
    Object.keys(bags).forEach(function (id) {
      var pack = bags[id];
      if (found || !pack || !pack.items) return;
      if (pack.items[item.id]) found = pack.items[item.id];
    });
    if (!found) {
      ['title', 'desc', 'price', 'bestTime', 'travelToNext', 'place', 'detail', 'overlapNote'].forEach(function (k) {
        if (copy[k]) copy[k] = phrase(copy[k]);
      });
      return copy;
    }
    Object.keys(found).forEach(function (k) { if (found[k] != null) copy[k] = found[k]; });
    return copy;
  }
  function placeName(name) { return phrase(name); }
  function apply(rootNode) {
    var scope = rootNode || (typeof document !== 'undefined' ? document : null);
    if (!scope || !scope.querySelectorAll) return;
    scope.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    scope.querySelectorAll('[data-i18n-html]').forEach(function (el) { el.innerHTML = th(el.getAttribute('data-i18n-html')); });
    ['aria-label', 'placeholder', 'title'].forEach(function (attr) {
      scope.querySelectorAll('[data-i18n-' + attr + ']').forEach(function (el) {
        el.setAttribute(attr, t(el.getAttribute('data-i18n-' + attr)));
      });
    });
    if (typeof document !== 'undefined') {
      var m = metaOf(lang);
      document.documentElement.lang = m.htmlLang || lang;
      var title = t('meta.title');
      if (title && title !== 'meta.title') document.title = title;
      var desc = document.querySelector('meta[name=description]');
      var d = t('meta.description');
      if (desc && d && d !== 'meta.description') desc.setAttribute('content', d);
    }
  }
  function paintToggle() {
    if (typeof document === 'undefined') return;
    var btn = document.querySelector('[data-testid=lang-toggle]');
    if (!btn) return;
    btn.innerHTML = '<span lang="zh-Hans"' + (lang === 'zh-Hans' ? ' class="is-current"' : '') + '>中</span> / <span lang="en"' + (lang === 'en' ? ' class="is-current"' : '') + '>EN</span>';
    btn.setAttribute('aria-label', '切换语言 / Switch language');
  }
  function mountToggle() {
    if (typeof document === 'undefined') return;
    var bar = document.querySelector('.topbar');
    if (!bar || bar.querySelector('[data-testid=lang-toggle]')) { paintToggle(); return; }
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lang-toggle';
    btn.dataset.testid = 'lang-toggle';
    bar.appendChild(btn);
    btn.addEventListener('click', function () { setLang(lang === 'en' ? 'zh-Hans' : 'en', {persist: true, user: true}); });
    paintToggle();
  }
  function rerender() {
    apply(typeof document !== 'undefined' ? document : null);
    paintToggle();
    var app = root.__gonow;
    if (app && typeof app.go === 'function' && app.state && app.state.screen) {
      try { app.go(app.state.screen, true); } catch (e) {}
    }
    if (typeof document !== 'undefined') localize(document.body);
    try { root.dispatchEvent(new CustomEvent('gonow:langchange', {detail: {lang: lang}})); } catch (e) {}
    listeners.forEach(function (fn) { try { fn(lang); } catch (e) {} });
  }
  function setLang(tag, opts) {
    opts = opts || {};
    if (tag !== 'en' && tag !== 'zh-Hans') tag = 'en';
    if (root.speechSynthesis && root.speechSynthesis.cancel) { try { root.speechSynthesis.cancel(); } catch (e) {} }
    if (typeof root.__gonowAbortVoice === 'function') { try { root.__gonowAbortVoice(); } catch (e) {} }
    lang = tag;
    if (opts.persist && opts.user) {
      explicit = true;
      try { localStorage.setItem('gonow:lang', tag); } catch (e) {}
      if (typeof root.__gonowSaveLang === 'function') { try { root.__gonowSaveLang(tag); } catch (e) {} }
    }
    rerender();
  }
  function boot() {
    var fromUrl = '';
    try { fromUrl = new URLSearchParams(location.search).get('lang') || ''; } catch (e) {}
    if (fromUrl === 'zh-Hans' || fromUrl === 'en') { lang = fromUrl; return; }
    var saved = '';
    try { saved = localStorage.getItem('gonow:lang') || ''; } catch (e) {}
    if (saved === 'zh-Hans' || saved === 'en') { lang = saved; explicit = true; return; }
    var nav = (typeof navigator !== 'undefined' && navigator.languages) || [];
    lang = negotiate(nav);
  }
  function add(tag, pack) { locales[tag] = pack || {meta: {}, messages: {}}; }
  function addContent(tag, id, pack) {
    content[tag] = content[tag] || {};
    content[tag][id] = pack || {};
    var items = (pack && pack.items) || {};
    phrases[tag] = phrases[tag] || {};
    Object.keys(items).forEach(function (k) {
      var row = items[k] || {};
      Object.keys(row).forEach(function (field) {
        if (typeof row[field] === 'string' && pack._en && pack._en[k] && pack._en[k][field]) phrases[tag][pack._en[k][field]] = row[field];
      });
    });
  }
  function addPhrases(tag, map) { phrases[tag] = Object.assign(phrases[tag] || {}, map || {}); }
  function onChange(fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; }
  function voiceLang() {
    var choice = '';
    try { choice = localStorage.getItem('gonow:voice-lang') || ''; } catch (e) {}
    var site = metaOf(lang).speech || 'en-US';
    if (choice === site) {
      try { localStorage.removeItem('gonow:voice-lang'); } catch (e) {}
      choice = '';
    }
    if (choice === 'en-US' || choice === 'zh-CN') return choice;
    return site;
  }
  function noteOk(text) {
    var s = String(text || '');
    if (lang !== 'zh-Hans') return !!s.trim();
    return /[\u3400-\u9fff]/.test(s);
  }

  var api = {
    get lang() { return lang; },
    get missing() { return missing; },
    get explicit() { return explicit; },
    t: t, th: th, has: has, setLang: setLang, negotiate: negotiate, onChange: onChange, apply: apply, localize: localize,
    date: date, dateRange: dateRange, weekday: weekday, time: time, timeRange: timeRange, money: money, number: number, list: list,
    tempF: tempF, miles: miles, phrase: phrase, item: item, placeName: placeName, add: add, addContent: addContent, addPhrases: addPhrases,
    meta: function () { return metaOf(lang); }, voiceLang: voiceLang, noteOk: noteOk, mountToggle: mountToggle, boot: boot
  };
  root.GoNowI18n = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') {
    boot();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountToggle);
    else mountToggle();
    var queued = false;
    var watch = function () {
      if (!document.body) return;
      new MutationObserver(function () {
        if (lang === 'en' || queued) return;
        queued = true;
        (root.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); })(function () {
          queued = false;
          localize(document.body);
          apply(document);
          paintToggle();
        });
      }).observe(document.body, {childList: true, subtree: true, characterData: true});
    };
    if (document.body) watch();
    else document.addEventListener('DOMContentLoaded', watch);
  }
})(typeof window !== 'undefined' ? window : globalThis);
