/* Device-only care choices become a neutral constraints object.
   Health labels stay in gonow:health:v1 and never enter a trip, sync payload, or AI prompt. */
(function (root) {
  var KEY = 'gonow:health:v1';
  var LIMITS = ['avoid_steep', 'less_walking', 'no_high_impact', 'prefer_flat', 'avoid_raw_alcohol', 'midday_rest'];
  function t(key) {
    var I = root.GoNowI18n;
    return I && I.t ? I.t(key) : key;
  }
  function blank() { return {gentle: false, limits: []}; }
  function read() {
    try {
      var raw = JSON.parse(root.localStorage.getItem(KEY) || 'null');
      if (!raw || typeof raw !== 'object') return blank();
      return {gentle: !!raw.gentle, limits: LIMITS.filter(function (id) { return (raw.limits || []).indexOf(id) >= 0; })};
    } catch (e) { return blank(); }
  }
  function write(next) {
    var value = {gentle: !!(next && next.gentle), limits: LIMITS.filter(function (id) { return next && (next.limits || []).indexOf(id) >= 0; })};
    try { root.localStorage.setItem(KEY, JSON.stringify(value)); } catch (e) {}
    return value;
  }
  function clear() { try { root.localStorage.removeItem(KEY); } catch (e) {} }
  function budgetTierMax(answers) {
    var total = Number(answers && (answers.budget || answers.budgetTotal));
    if (!Number.isFinite(total) || total <= 0) return '';
    if (total < 1500) return '$';
    if (total < 3500) return '$$';
    if (total < 7000) return '$$$';
    return '$$$$';
  }
  function neutral(answers) {
    answers = answers || {};
    var care = read();
    var limits = care.limits;
    var pace = care.gentle ? 'gentle' : (['gentle', 'active', 'athlete'].indexOf(answers.level) >= 0 ? answers.level : 'active');
    var tags = [];
    if (limits.indexOf('avoid_steep') >= 0) tags.push('steep', 'stairs', 'summit', 'hike');
    if (limits.indexOf('no_high_impact') >= 0) tags.push('high-impact', 'jump', 'surf');
    if (limits.indexOf('less_walking') >= 0) tags.push('long-walk');
    return {
      paceTier: pace,
      maxWalkMinutes: limits.indexOf('less_walking') >= 0 ? 20 : pace === 'gentle' ? 40 : 90,
      middayRest: limits.indexOf('midday_rest') >= 0,
      excludedActivityTags: tags,
      excludedDietary: limits.indexOf('avoid_raw_alcohol') >= 0 ? ['raw', 'alcohol'] : [],
      preferAccessible: limits.indexOf('prefer_flat') >= 0,
      budgetTierMax: budgetTierMax(answers)
    };
  }
  function textOf(item) {
    return [item && item.name, item && item.title, item && item.intro, item && item.desc, item && item.category, item && item.cuisine, ((item && item.tags) || []).join(' ')].join(' ').toLowerCase();
  }
  function blocks(item, constraints) {
    if (!item || !constraints) return false;
    var text = textOf(item);
    var tags = constraints.excludedActivityTags || [];
    if (tags.indexOf('steep') >= 0 && /steep|stairs|summit|hike|pillbox|diamond head|trail/.test(text)) return true;
    if (tags.indexOf('high-impact') >= 0 && (/active/.test(String(item.effort || '').toLowerCase()) || /jump|surf|cliff|run/.test(text))) return true;
    if (tags.indexOf('long-walk') >= 0 && ((item.duration || 0) > (constraints.maxWalkMinutes || 20) && /walk|hike|trail/.test(text))) return true;
    if (constraints.preferAccessible && /steep|stairs|trail|summit/.test(text)) return true;
    var diet = constraints.excludedDietary || [];
    if (diet.indexOf('raw') >= 0 && /raw|sashimi|poke|ceviche|tartare|sushi/.test(text)) return true;
    if (diet.indexOf('alcohol') >= 0 && /alcohol|wine|beer|cocktail|\bbar\b|brewery/.test(text)) return true;
    return false;
  }
  function cardHTML() {
    var care = read();
    var chips = [
      ['avoid_steep', 'care.avoidSteep'],
      ['less_walking', 'care.lessWalking'],
      ['no_high_impact', 'care.noImpact'],
      ['prefer_flat', 'care.preferFlat'],
      ['avoid_raw_alcohol', 'care.avoidRaw'],
      ['midday_rest', 'care.middayRest']
    ];
    return '<details class="care-card" data-testid="care-card"><summary><strong>' + t('care.title') + '</strong><small>' + t('care.subtitle') + '</small></summary>' +
      '<label class="care-toggle"><input type="checkbox" data-testid="care-gentle"' + (care.gentle ? ' checked' : '') + '> ' + t('care.gentle') + '</label>' +
      '<div class="activity-chips" data-testid="care-limits">' + chips.map(function (chip) {
        var on = care.limits.indexOf(chip[0]) >= 0;
        return '<button type="button" data-care-limit="' + chip[0] + '" aria-pressed="' + on + '">' + t(chip[1]) + '</button>';
      }).join('') + '</div>' +
      '<p class="muted" data-testid="care-privacy">' + t('care.privacy') + '</p>' +
      '<button type="button" class="outline" data-testid="care-clear">' + t('care.clear') + '</button></details>';
  }
  function bind(scope) {
    var card = scope && scope.querySelector && scope.querySelector('[data-testid=care-card]');
    if (!card) return;
    var gentle = card.querySelector('[data-testid=care-gentle]');
    if (gentle) gentle.onchange = function () { var care = read(); care.gentle = gentle.checked; write(care); };
    card.querySelectorAll('[data-care-limit]').forEach(function (btn) {
      btn.onclick = function () {
        var care = read(), id = btn.getAttribute('data-care-limit'), on = care.limits.indexOf(id) < 0;
        care.limits = on ? care.limits.concat([id]) : care.limits.filter(function (x) { return x !== id; });
        write(care);
        btn.setAttribute('aria-pressed', String(on));
      };
    });
    var clearBtn = card.querySelector('[data-testid=care-clear]');
    if (clearBtn) clearBtn.onclick = function () {
      if (!root.confirm(t('care.clearConfirm'))) return;
      clear();
      card.querySelector('[data-testid=care-gentle]').checked = false;
      card.querySelectorAll('[data-care-limit]').forEach(function (btn) { btn.setAttribute('aria-pressed', 'false'); });
    };
  }
  root.GoNowConstraints = {KEY: KEY, read: read, write: write, clear: clear, neutral: neutral, blocks: blocks, cardHTML: cardHTML, bind: bind};
})(typeof window === 'undefined' ? globalThis : window);
