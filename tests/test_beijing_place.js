/* A non-Hawaii trip must not fall back to Waikiki, and the overflow box stays off the itinerary. */
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');

const memory = new Map();
const ctx = {
  console, Date, Intl, Set, Map,
  localStorage: {
    getItem: k => memory.has(k) ? memory.get(k) : null,
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: k => memory.delete(k)
  }
};
ctx.window = ctx;
vm.createContext(ctx);
for (const file of ['styles', 'catalog', 'oahu', 'daybuilder', 'places', 'engine', 'jetlag', 'city-index', 'placesource', 'pickcatalog', 'pickscheduler']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/' + file + '.js'), 'utf8'), ctx);
}

const snap = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/cities/beijing.json'), 'utf8'));
const catalog = {
  generic: true,
  city: 'Beijing',
  center: snap.center,
  activities: snap.activities.slice(0, 8).map(p => ({...p, duration: p.duration || 60, closed: p.closed || [], hours: p.hours || {}})),
  restaurants: snap.restaurants.slice(0, 4).map(p => ({...p, duration: p.duration || 60, meals: p.meals || ['lunch', 'dinner'], closed: p.closed || [], hours: p.hours || {}}))
};
const answers = {
  destination: '北京', origin: 'Shanghai', start: '2027-03-02', end: '2027-03-04',
  flightsStep: false, ages: [30, 30], who: 'couple', level: 'active', stay: '',
  picks: {activities: catalog.activities.map(p => p.id), restaurants: catalog.restaurants.map(p => p.id)}
};
const plan = ctx.PickScheduler.schedule(answers, catalog);
assert(plan.unfit.length > 0, 'crowded Beijing picks should overflow the schedule');
const checkin = plan.days[0].items.find(i => i.id === 'pick-checkin');
assert(checkin, 'Day 1 has a hotel check-in');
assert.equal(checkin.place, '北京');
assert(!/Waikiki|威基基|Honolulu|Hawaii/i.test(JSON.stringify(plan.days)), 'scheduled Beijing days stay free of Hawaii fallbacks');

const mountedPlan = {
  id: 'beijing-picks-2027-03-02',
  title: '北京',
  destinationId: 'beijing',
  start: answers.start,
  end: answers.end,
  stay: '',
  days: plan.days
};
const root = {
  innerHTML: '',
  classList: {add() {}, remove() {}, toggle() {}, contains() { return false; }},
  querySelector() { return root; },
  querySelectorAll() { return []; },
  addEventListener() {},
  append() {}
};
ctx.document = {
  body: {append() {}},
  documentElement: {classList: {add() {}, remove() {}, toggle() {}, contains() { return false; }}},
  createElement: () => root,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  removeEventListener() {}
};
ctx.matchMedia = () => ({matches: false, addEventListener() {}});
ctx.addEventListener = () => {};
ctx.requestAnimationFrame = fn => fn();
const stale = {
  days: {
    [answers.start]: {
      date: answers.start,
      items: [{id: 'pick-checkin', title: 'Hotel check-in', kind: 'stay', place: 'Waikiki', preferred: 900, duration: 30}],
      unscheduled: []
    }
  }
};
memory.set('gonow:daybuilder:' + mountedPlan.id, JSON.stringify(stale));
const builder = ctx.DayBuilder.mount(root, {plan: mountedPlan, flightAnswers: answers});
const day = builder.getDay();
const shown = day.items.find(i => i.id === 'pick-checkin');
assert(shown, 'saved check-in is still on Day 1');
assert.notEqual(shown.place, 'Waikiki');
assert(!/Waikiki|威基基/i.test(shown.place || ''));
const converted = ctx.DayBuilder.convert({id: 'pick-checkin', title: 'Hotel check-in', kind: 'stay', time: '3:00 PM', duration: 30});
assert(!/Waikiki|威基基/i.test(converted.place || ''), 'convert does not invent Waikiki for Beijing');
console.log('PASS Beijing Day 1 check-in uses the trip city, including a saved Waikiki fallback');

const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
assert.doesNotMatch(app, /unfit-notice/);
assert.doesNotMatch(app, /选得太多/);
console.log('PASS overflow panel is not rendered on the itinerary');
