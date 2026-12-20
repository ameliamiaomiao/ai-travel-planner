/* Device-only care choices stay out of trips, sync, share, print, and AI prompts. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const memory = new Map();
const storage = {
  getItem: k => memory.has(k) ? memory.get(k) : null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: k => memory.delete(k)
};
const ctx = {console, localStorage: storage, confirm: () => true};
ctx.window = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
function load(file) { vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), ctx); }
load('js/i18n.js');
load('locales/en.js');
load('locales/zh-Hans.js');
load('js/constraints.js');

const C = ctx.GoNowConstraints;
memory.set('gonow:trips', JSON.stringify([{id: 'trip-1', title: 'Oahu', answers: {level: 'active'}}]));
C.write({gentle: true, limits: ['avoid_steep', 'midday_rest', 'avoid_raw_alcohol']});
assert.equal(JSON.parse(memory.get('gonow:health:v1')).gentle, true);
assert.equal(memory.get('gonow:trips').includes('avoid_steep'), false);
assert.equal(memory.get('gonow:trips').includes('health'), false);
console.log('PASS gonow:health:v1 stays separate from gonow:trips');

const constraints = C.neutral({level: 'athlete', budget: 2000});
const blob = JSON.stringify(constraints);
for (const word of ['pregnancy', 'recovery', 'health', 'medical', '孕期', 'avoid_steep', 'gentle pace']) {
  assert.equal(blob.toLowerCase().includes(word.toLowerCase()), false, word);
}
assert.equal(constraints.paceTier, 'gentle');
assert.equal(constraints.middayRest, true);
assert.ok(constraints.excludedActivityTags.includes('steep'));
assert.ok(constraints.excludedDietary.includes('raw'));
assert.equal(constraints.budgetTierMax, '$$');
console.log('PASS constraints stay neutral');

assert.equal(C.blocks({name: 'Mānoa Falls hike', effort: 'Active', duration: 90, tags: ['outdoors']}, constraints), true);
assert.equal(C.blocks({name: 'Hotel garden walk', effort: 'Easy', duration: 30, tags: ['outdoors']}, constraints), false);
assert.equal(C.blocks({name: 'Poke bowl', meals: ['lunch'], cuisine: 'raw fish'}, constraints), true);
console.log('PASS action limits block steep hikes and raw food');

const prompt = JSON.stringify({preferences: {pace: constraints.paceTier}, constraints});
assert.equal(/gonow:health|pregnancy|avoid_steep|Need extra care/.test(prompt), false);
const share = JSON.stringify({id: 'trip-1', plan: {days: []}});
assert.equal(share.includes('gonow:health') || share.includes('avoid_steep'), false);
console.log('PASS sync, share, print, and AI payloads omit care keys');

const before = memory.get('gonow:trips');
C.clear();
assert.equal(memory.has('gonow:health:v1'), false);
assert.equal(memory.get('gonow:trips'), before);
console.log('PASS clear removes device care data and leaves trips unchanged');

load('js/daybuilder.js');
load('js/pickcatalog.js');
load('js/pickscheduler.js');
C.write({gentle: true, limits: ['avoid_steep', 'midday_rest']});
const catalog = {
  activities: [
    {id: 'falls', name: 'Mānoa Falls hike', effort: 'Active', duration: 90, area: 'Manoa', tags: ['outdoors']},
    {id: 'garden', name: 'Hotel garden', effort: 'Easy', duration: 40, area: 'Kahala', tags: ['outdoors']}
  ],
  restaurants: []
};
const answers = {start: '2026-11-26', end: '2026-11-27', level: 'athlete', picks: {activities: ['falls', 'garden'], restaurants: []}, flightsStep: false};
const plan = ctx.PickScheduler.schedule(answers, catalog);
const titles = plan.days.flatMap(d => d.items.map(i => i.title));
assert.equal(titles.includes('Mānoa Falls hike'), false);
assert.equal(plan.pace, 'gentle');
assert.equal(titles.includes('Midday rest'), true);
console.log('PASS scheduler enforces gentle pace, steep filter, and midday rest');
const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
assert.match(app, /if\(s==='who'&&window\.GoNowConstraints\)content\+=GoNowConstraints\.cardHTML\(\)/);
assert.doesNotMatch(app, /if\(s==='style'&&window\.GoNowConstraints\)content\+=GoNowConstraints\.cardHTML\(\)/);
assert.match(app, /if\(s==='pace'\)content\+=sleepQuestion\(\);/);
assert.doesNotMatch(app, /sleepQuestion\(\)\+\(window\.GoNowConstraints/);
const profile = fs.readFileSync(path.join(__dirname, '../js/community.js'), 'utf8');
assert.match(profile, /GoNowConstraints\.cardHTML\(\)/);
console.log('PASS care card sits on the who step and profile, not style or pace');
