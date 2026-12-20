/* Step 2: day clustering, budget caps, and booking URLs. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const ctx = {console, setTimeout, URL, URLSearchParams, location: {search: '?fast=1'}, matchMedia: () => ({matches: true}), Date, Set, Map,
  localStorage: {getItem() { return null; }, setItem() {}}, document: {}};
ctx.window = ctx;
vm.createContext(ctx);
for (const name of ['styles', 'catalog', 'oahu', 'engine', 'diet', 'ai', 'affiliates', 'daybuilder', 'pickcatalog', 'pickscheduler']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8').replace('window.DayBuilder = {', 'window.DayBuilder = {convert,'), ctx);
}

function km(a, b) {
  const R = 6371, d = x => x * Math.PI / 180;
  const dl = d(+b.lat - +a.lat), dg = d(+b.lng - +a.lng);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(d(+a.lat)) * Math.cos(d(+b.lat)) * Math.sin(dg / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const students = {who: 'friends', adults: 4, ages: [19, 20, 21, 22], budget: 1500, budgetChoice: '1500', start: '2026-11-25', end: '2026-11-29', destination: 'Oahu', level: 'active', foodLoves: [], mustdos: ''};
const mid = {...students, who: 'couple', adults: 2, ages: [30, 31], budget: 3000};
const high = {...students, who: 'couple', adults: 2, ages: [30, 31], budget: 6000};
const catalog = ctx.GONOW_PICKS.oahu;
const B = ctx.GoNowBudget;

assert.equal(B.partySize(students), 4);
assert.ok(B.diningDailyCap(students) < 40);
assert.equal(B.fits({price: '$$$$', name: 'La Mer', meals: ['dinner'], kind: 'meal'}, students), false);
assert.equal(B.fits({price: '$', name: 'Leonard’s Bakery', meals: ['breakfast'], kind: 'meal'}, students), true);
assert.equal(B.fits({price: '$$$', name: 'Mid', meals: ['dinner'], kind: 'meal'}, mid), true);
assert.ok(B.maxRank(mid, {meals: ['dinner'], kind: 'meal'}) >= 3);
assert.equal(B.fits({price: '$$$$', name: 'La Mer', meals: ['dinner'], kind: 'meal'}, high), true);
const autoLow = ctx.PickCatalog.choose(catalog.restaurants, students, 8).map(id => catalog.restaurants.find(i => i.id === id));
assert.equal(autoLow.filter(i => i.price === '$$$$').length, 0);
assert.ok(ctx.PickCatalog.filter(catalog.restaurants, '', 'All', students).some(i => i.id === 'lamer'));
console.log('PASS low budget auto picks skip $$$$ and the full list still offers a manual choice');

const east = ['makapuu', 'koko-crater', 'hanauma', 'lanikai'];
const plan = ctx.PickScheduler.schedule({...students, picks: {activities: east.concat(['manoa']), restaurants: ['leonards', 'rainbow', 'musubi']}}, catalog);
for (const day of plan.days) {
  const pts = day.items.filter(i => Number.isFinite(+i.lat) && Number.isFinite(+i.lng));
  let span = 0;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) span = Math.max(span, km(pts[i], pts[j]));
  assert.ok(span < 28, day.date + ' spans ' + span.toFixed(1) + ' km');
  const locked = day.items.filter(i => i.locked || i.kind === 'flight' || i.kind === 'stay' || i.id === 'pick-airport' || i.id === 'pick-checkin');
  for (const item of locked) assert.ok(item.start != null || item.kind === 'stay' || item.kind === 'flight' || item.locked);
}
const eastDay = plan.days.find(d => d.items.some(i => i.id === 'hanauma'));
assert.ok(eastDay, 'east coast stops landed on a day');
const eastIds = eastDay.items.map(i => i.id);
assert.ok(eastIds.includes('makapuu') || eastIds.includes('koko-crater'));
assert.ok(!eastDay.items.some(i => i.id === 'manoa'), 'Manoa stayed off the east-coast day');
const checkin = plan.days[0].items.find(i => i.id === 'pick-checkin');
const airport = plan.days[plan.days.length - 1].items.find(i => i.id === 'pick-airport');
assert.ok(checkin && checkin.kind === 'stay');
assert.ok(airport && airport.locked);
console.log('PASS days cluster by area and keep hotel and airport anchors');

const values = {destination: 'Oahu, Hawaii', start: '2026-11-25', end: '2026-11-29', adults: 4, fromIata: 'LAX', toIata: 'HNL', yymmdd_start: '261125', yymmdd_end: '261129', query: 'Oahu'};
function ok(target) {
  assert.ok(target && /^https:\/\//.test(target.href), target && target.href);
  assert.ok(!/undefined|#/.test(target.href));
}
ok(ctx.gonowItemBooking({title: 'Land at HNL', kind: 'flight'}, {kind: 'flight', values}));
ok(ctx.gonowItemBooking({title: 'Check in', kind: 'stay'}, {kind: 'stay', destination: 'Oahu, Hawaii', stay: 'The Kahala Hotel & Resort', values}));
ok(ctx.gonowItemBooking({title: 'Kualoa Ranch — Jurassic Adventure', sources: []}, {kind: 'book', destination: 'Oahu, Hawaii', values}));
ok(ctx.gonowItemBooking({title: 'A new cafe', sources: []}, {kind: 'reserve', destination: 'Oahu, Hawaii', values}));
const loose = ctx.gonowItemBooking({title: 'Flight'}, {kind: 'flight', values: {destination: 'Somewhere', query: 'Somewhere'}});
ok(loose);
assert.match(decodeURIComponent(loose.href), /Somewhere|flights/);
const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
assert.match(app, /rel="noopener noreferrer"/);
assert.match(app, /book\.hotel/);
assert.match(app, /budget\.hint/);
assert.match(app, /task\.kind==='book'/);
console.log('PASS booking targets are https and prep keeps a link for each book task');
