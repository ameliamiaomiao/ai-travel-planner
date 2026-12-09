/* Chinese business names: "中文名（English original）".
   A glossary hit whose Chinese is only the English name plus a generic word
   (酒店, 餐厅, …) stays English. Names the glossary does not list stay English. */
(function (root) {
  'use strict';
  var GENERIC = ['购物中心', '咖啡馆', '咖啡店', '烘焙店', '面包店', '度假村', '博物馆', '餐厅', '餐馆', '市场', '酒店', '旅馆', '客栈', '商场', '海滩', '步道', '牧场', '中心', '冰品', '店', '馆'];
  function table() { return root.GONOW_BUSINESSES || {}; }
  function hasCJK(s) { return /[\u3400-\u9fff]/.test(s); }
  function genericOnly(zh) {
    var s = String(zh || '').trim(), guard = 0;
    while (guard++ < 6) {
      var next = s, i;
      for (i = 0; i < GENERIC.length; i++) {
        if (next.length > GENERIC[i].length && next.slice(-GENERIC[i].length) === GENERIC[i]) {
          next = next.slice(0, -GENERIC[i].length).replace(/[\s·]+$/, '');
        }
      }
      if (next === s) break;
      s = next;
    }
    return !hasCJK(s);
  }
  function has(name) { return Object.prototype.hasOwnProperty.call(table(), String(name || '')); }
  function display(name, lang) {
    var key = String(name || '');
    if (lang !== 'zh-Hans') return key;
    if (!has(key)) return key;
    var zh = table()[key];
    if (!zh || genericOnly(zh)) return key;
    return zh + '（' + key + '）';
  }
  function entries() {
    var seen = {}, out = [];
    Object.keys(table()).forEach(function (en) {
      var shown = display(en, 'zh-Hans');
      var id = shown + '\n' + en;
      if (seen[id]) return;
      seen[id] = 1;
      out.push({en: en, zh: table()[en], shown: shown});
    });
    return out;
  }
  var api = {has: has, display: display, genericOnly: genericOnly, entries: entries};
  root.GoNowBusiness = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
