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
  var urlLocked = false;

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
      if (tag === 'zh' || tag === 'zh-cn' || tag === 'zh-sg' || tag === 'zh-tw' || tag === 'zh-hk' || tag === 'zh-mo' || tag.indexOf('zh-hans') === 0 || tag.indexOf('zh-hant') === 0) return 'zh-Hans';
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
  var PATTERNS = [
    [/^Walk · (\d+) min$/, '步行 · $1 分钟'],
    [/^Uber · (\d+) min$/, 'Uber · $1 分钟'],
    [/^Drive · (\d+) min$/, '开车 · $1 分钟'],
    [/^Drive ~(\d+) min$/, '开车大约 $1 分钟'],
    [/^Uber ~(\d+) min$/, 'Uber 大约 $1 分钟'],
    [/^Walk ~(\d+) min$/, '步行大约 $1 分钟'],
    [/^Shuttle ~(\d+) min$/, '班车大约 $1 分钟'],
    [/^Bus ~(\d+) min$/, '公交大约 $1 分钟'],
    [/^Shuttle · (\d+) min$/, '班车 · $1 分钟'],
    [/^Bus · (\d+) min$/, '公交 · $1 分钟'],
    [/^Day (\d+)$/, '第 $1 天'],
    [/^Traveler (\d+)'s age$/, '第 $1 位的年龄'],
    [/^Upcoming · (\d+) days$/, '还有 $1 天'],
    [/^Trip prep · (\d+) left$/, '出行准备 · 还剩 $1 项'],
    [/^Trip prep · All set$/, '出行准备 · 都齐了'],
    [/^You share · (\d+)$/, '你在分享 · $1 人'],
    [/^Group · (\d+)$/, '群组 · $1 人'],
    [/^Drafts · (\d+)$/, '草稿 · $1'],
    [/^Confirmed · (\d+)$/, '已确认 · $1'],
    [/^Before you go · (\d+) to do$/, '出发前 · 还有 $1 项'],
    [/^(\d+) people · with (.+)$/, '$1 人 · 和 $2 一起'],
    [/^More options for (.+)$/, function (_, name) { return phrase(name) + ' 的更多操作'; }],
    [/^Delete your (.+) trip\?$/, '删除「$1」这趟行程？'],
    [/^Delete (?!booking$)(.+)$/, function (_, name) { return '删除 ' + phrase(name); }],
    [/^Waiting for (.+) to check out$/, '等 $1 结账'],
    [/^(\d+) change waiting to sync$/, '还有 $1 处修改等待同步'],
    [/^(\d+) changes waiting to sync$/, '还有 $1 处修改等待同步'],
    [/^(.+) suggests (.+) for (.+)$/, function (_, a, b, c) { var mid = phrase(b); var place = root.GoNowBusiness ? root.GoNowBusiness.display(c, lang) : phrase(c); return a + ' 建议' + mid + '：「' + place + '」'; }],
    [/^Day (\d+) · nothing planned$/, '第 $1 天 · 还没有安排'],
    [/^(\d+) heads-up$/, '$1 条提醒'],
    [/^All clear$/, '没有需要留意的事'],
    [/^~?(\d+) min$/, '$1 分钟'],
    [/^Explore (.+)\. Allow time for the route\.$/, function (_, name) { var shown = root.GoNowBusiness ? root.GoNowBusiness.display(name, lang) : phrase(name); return '去看看' + shown + '。给路上留出时间。'; }],
    [/^(.+) favorites\. Hours and prices are samples\.$/, function (_, kind) { return phrase(kind) + '招牌。营业时间和价格是示例。'; }],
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
    [/^Change undone$/, '已撤销这次修改'],
    [/^Booked (.+) · outside your dates$/, '已预订 $1 · 不在行程日期内'],
    [/^Booked (.+) · on your travel day$/, '已预订 $1 · 在出行当天'],
    [/^Booked (.+) · time conflict$/, '已预订 $1 · 时间冲突']
  ];
  function phrase(text) {
    if (text == null) return text;
    var s = String(text);
    if (lang === 'en') return s;
    var trimmedEarly = s.replace(/\s+/g, ' ').trim();
    if (root.GoNowBusiness && root.GoNowBusiness.has(trimmedEarly)) return root.GoNowBusiness.display(trimmedEarly, lang);
    var bag = phrases[lang] || {};
    if (Object.prototype.hasOwnProperty.call(bag, s)) return bag[s];
    var trimmed = s.replace(/\s+/g, ' ').trim();
    if (Object.prototype.hasOwnProperty.call(bag, trimmed)) return bag[trimmed];
    for (var p = 0; p < PATTERNS.length; p++) {
      if (PATTERNS[p][0].test(trimmed)) return trimmed.replace(PATTERNS[p][0], PATTERNS[p][1]);
    }
    if (lang === 'zh-Hans' && /\d:\d{2}/.test(s) && /[AP]M/i.test(s)) {
      s = String(s).replace(/(\d{1,2}):(\d{2})\s*(AM|PM)?\s*[–-]\s*(\d{1,2}):(\d{2})\s*(AM|PM)/gi, function(all, h1, m1, ap1, h2, m2, ap2) {
        function mins(h, m, ap) {
          var hour = Number(h) % 12;
          if (String(ap).toUpperCase() === 'PM') hour += 12;
          return hour * 60 + Number(m);
        }
        return timeRange(mins(h1, m1, ap1 || ap2), mins(h2, m2, ap2));
      });
    }
    var meal = trimmed.match(/^(Breakfast|Lunch|Dinner) near your hotel — local café \(pick at booking\)(?: · (.+))?$/);
    if (meal) {
      var mealBase = {Breakfast: '酒店附近的早餐——订的时候再选一家本地咖啡馆', Lunch: '酒店附近的午餐——订的时候再选一家本地咖啡馆', Dinner: '酒店附近的晚餐——订的时候再选一家本地咖啡馆'}[meal[1]];
      return meal[2] ? mealBase + ' · ' + meal[2].split(/, /).map(function(part) { return phrase(part); }).join('、') : mealBase;
    }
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
    btn.setAttribute('aria-label', phrase('Switch language'));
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
      urlLocked = true;
      try { localStorage.setItem('gonow:lang', tag); } catch (e) {}
      try {
        var url = new URL(location.href);
        url.searchParams.set('lang', tag);
        history.replaceState(history.state, '', url.pathname + url.search + url.hash);
      } catch (e) {}
      if (typeof root.__gonowSaveLang === 'function') { try { root.__gonowSaveLang(tag); } catch (e2) {} }
    }
    rerender();
  }
  function canonLang(value) {
    var tag = String(value || '').toLowerCase().replace(/_/g, '-');
    if (tag === 'zh' || tag === 'zh-cn' || tag === 'zh-sg' || tag === 'zh-tw' || tag === 'zh-hk' || tag === 'zh-mo' || tag === 'zh-hans' || tag.indexOf('zh-hans') === 0 || tag.indexOf('zh-hant') === 0) return 'zh-Hans';
    if (tag === 'en' || tag.indexOf('en-') === 0) return 'en';
    return '';
  }
  function boot() {
    var fromUrl = '';
    try { fromUrl = canonLang(new URLSearchParams(location.search).get('lang') || ''); } catch (e) {}
    if (fromUrl) { lang = fromUrl; urlLocked = true; if (typeof document !== 'undefined') document.documentElement.lang = lang; return; }
    var saved = '';
    try { saved = localStorage.getItem('gonow:lang') || ''; } catch (e) {}
    if (saved === 'zh-Hans' || saved === 'en') { lang = saved; explicit = true; if (typeof document !== 'undefined') document.documentElement.lang = lang; return; }
    var nav = (typeof navigator !== 'undefined' && navigator.languages) || [];
    lang = negotiate(nav);
    if (typeof document !== 'undefined') document.documentElement.lang = lang;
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
    if (choice === 'en-US' || choice === 'zh-CN') return choice;
    return metaOf(lang).speech || 'en-US';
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
    get urlLocked() { return urlLocked; },
    t: t, th: th, has: has, setLang: setLang, negotiate: negotiate, onChange: onChange, apply: apply,
    date: date, dateRange: dateRange, weekday: weekday, time: time, timeRange: timeRange, money: money, number: number, list: list,
    tempF: tempF, miles: miles, phrase: phrase, item: item, placeName: placeName, add: add, addContent: addContent, addPhrases: addPhrases,
    meta: function () { return metaOf(lang); }, voiceLang: voiceLang, noteOk: noteOk, mountToggle: mountToggle, boot: boot, canon: canonLang
  };
  root.GoNowI18n = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') {
    boot();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountToggle);
    else mountToggle();
  }
})(typeof window !== 'undefined' ? window : globalThis);
