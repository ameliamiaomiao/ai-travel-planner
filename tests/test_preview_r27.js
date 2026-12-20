/* Preview fixes: Who-step care card, seasonal weather label, theme parks, city labels, no unscheduled box. */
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
for (const file of ['styles', 'catalog', 'oahu', 'daybuilder', 'places', 'engine', 'jetlag', 'city-index', 'placesource', 'pickcatalog', 'constraints', 'pickscheduler', 'gemini']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/' + file + '.js'), 'utf8'), ctx);
}

const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
assert.match(app, /if\(s==='who'&&window\.GoNowConstraints\)content\+=GoNowConstraints\.cardHTML\(\)/);
assert.doesNotMatch(app, /s==='style'&&window\.GoNowConstraints/);
assert.match(fs.readFileSync(path.join(__dirname, '../js/community.js'), 'utf8'), /GoNowConstraints\.cardHTML\(\)/);
console.log('PASS care card is on Who and Profile');

ctx.GoNowI18n = {lang: 'zh-Hans', tempF: f => Math.round((f - 32) * 5 / 9) + '°C'};
assert.equal(ctx.GoNowAI.weatherLine({kind: 'lastYear', hi: 57, lo: 54, rainMm: 2}), '往年同期参考 14°C / 12°C · 有雨');
ctx.GoNowI18n.lang = 'en';
assert.equal(ctx.GoNowAI.weatherLine({kind: 'lastYear', hi: 81, lo: 71, rainMm: 0}), 'Typical for this date 81° / 71°');
console.log('PASS historical weather uses the seasonal reference label');

assert.equal(ctx.GoNowPlaceSource.localityFromAddress('1313 Disneyland Dr, Anaheim, CA 92802, USA'), 'Anaheim');
assert.equal(ctx.GoNowPlaceSource.themePark({name: 'Disneyland Park', types: ['amusement_park']}), true);
assert.equal(ctx.GoNowPlaceSource.visitMinutes({name: 'Disneyland Park', duration: 60}), 420);
assert.equal(ctx.GoNowPlaceSource.visitMinutes({name: 'Disneyland Park', duration: 60}, true), 330);

const shanghai = {lat: 31.2304, lng: 121.4737};
const catalog = {
  generic: true,
  city: 'Shanghai',
  center: shanghai,
  activities: [
    {id: 'disney', name: 'Disneyland Park', area: 'Shanghai', address: '1313 Disneyland Dr, Anaheim, CA 92802, USA', lat: 33.8121, lng: -117.9190, duration: 60, category: 'Attraction', types: ['amusement_park'], intro: '', closed: [], hours: {}},
    {id: 'castle', name: 'Sleeping Beauty Castle Walkthrough', area: 'Anaheim', address: 'Anaheim, CA, USA', lat: 33.8128, lng: -117.9189, duration: 60, category: 'Attraction', intro: '', closed: [], hours: {}},
    {id: 'bund', name: 'The Bund', area: 'Shanghai', address: 'Zhongshan East 1st Rd, Shanghai, China', lat: 31.2400, lng: 121.4900, duration: 60, category: 'Attraction', intro: '', closed: [], hours: {}}
  ],
  restaurants: [
    {id: 'wonkok', name: 'Won Kok Restaurant', area: 'Shanghai', address: '213 Alpine St, Los Angeles, CA 90012, USA', lat: 34.0614, lng: -118.2380, duration: 60, meals: ['lunch', 'dinner'], category: 'Restaurant', intro: '', closed: [], hours: {}},
    {id: 'tian', name: "Tian's Dim Sum Restaurant", area: 'Shanghai', address: '8450 E Valley Blvd, Rosemead, CA, USA', lat: 34.0806, lng: -118.0728, duration: 60, meals: ['lunch', 'dinner'], category: 'Restaurant', intro: '', closed: [], hours: {}},
    {id: 'local', name: 'Local Noodles', area: 'Shanghai', address: 'Huangpu, Shanghai, China', lat: 31.23, lng: 121.47, duration: 60, meals: ['lunch', 'dinner'], category: 'Restaurant', intro: '', closed: [], hours: {}}
  ]
};
const answers = {
  destination: 'Shanghai', start: '2027-03-02', end: '2027-03-05', flightsStep: false,
  ages: [30, 30], who: 'couple', level: 'active',
  picks: {activities: ['disney', 'castle', 'bund'], restaurants: ['wonkok', 'tian', 'local']}
};
const plan = ctx.PickScheduler.schedule(answers, catalog);
const items = plan.days.flatMap(d => d.items);
assert(!items.some(i => i.id === 'disney' || i.id === 'wonkok' || i.id === 'tian'), 'Los Angeles places stay out of a Shanghai trip');
assert(!items.some(i => /上海/.test(i.place || '') && /Disneyland|Won Kok|Tian/.test(i.title)), 'no Shanghai label on a Los Angeles stop');
console.log('PASS cross-city places are dropped instead of labeled with the trip city');

const la = {
  generic: true,
  city: 'Los Angeles',
  center: {lat: 34.0522, lng: -118.2437},
  activities: [
    {id: 'disney', name: 'Disneyland Park', area: 'Los Angeles', address: '1313 Disneyland Dr, Anaheim, CA 92802, USA', lat: 33.8121, lng: -117.9190, duration: 60, category: 'Attraction', types: ['amusement_park'], intro: '', closed: [], hours: {}},
    {id: 'castle', name: 'Sleeping Beauty Castle Walkthrough', area: 'Anaheim', address: '1313 Disneyland Dr, Anaheim, CA 92802, USA', lat: 33.8128, lng: -117.9189, duration: 60, category: 'Attraction', intro: '', closed: [], hours: {}},
    {id: 'space', name: 'Space Mountain', area: 'Anaheim', address: 'Anaheim, CA, USA', lat: 33.8114, lng: -117.9176, duration: 60, category: 'Attraction', intro: '', closed: [], hours: {}},
    {id: 'griffith', name: 'Griffith Observatory', area: 'Los Angeles', address: '2800 E Observatory Rd, Los Angeles, CA, USA', lat: 34.1184, lng: -118.3004, duration: 90, category: 'Attraction', intro: '', closed: [], hours: {}}
  ],
  restaurants: [
    {id: 'wonkok', name: 'Won Kok Restaurant', area: 'Los Angeles', address: '213 Alpine St, Los Angeles, CA 90012, USA', lat: 34.0614, lng: -118.2380, duration: 60, meals: ['lunch', 'dinner'], category: 'Food', intro: '', closed: [], hours: {}}
  ]
};
ctx.GoNowPlaceSource.labelPlace(la.activities[0], 'Los Angeles');
assert.equal(la.activities[0].area, 'Anaheim');
assert.equal(la.activities[0].duration, 420);
const laPlan = ctx.PickScheduler.schedule({
  destination: 'Los Angeles', start: '2027-03-02', end: '2027-03-06', flightsStep: false,
  ages: [30, 30], who: 'couple', level: 'active',
  picks: {activities: ['disney', 'castle', 'space', 'griffith'], restaurants: ['wonkok']}
}, la);
const laItems = laPlan.days.flatMap(d => d.items);
const park = laItems.find(i => i.id === 'disney');
assert(park, 'Disneyland is scheduled');
assert(park.duration >= 360 && park.duration <= 480, 'theme park lasts 6 to 8 hours, got ' + park.duration);
assert.equal(park.place, 'Anaheim');
assert(!laItems.some(i => i.id === 'castle' || i.id === 'space'), 'in-park stops are not scheduled separately');
const parkDay = laPlan.days.find(d => d.items.some(i => i.id === 'disney'));
assert(!parkDay.items.some(i => i.id === 'griffith'), 'a distant sight is not packed onto the theme-park day');
console.log('PASS theme park duration, Anaheim label, in-park rides, and same-day distance');

const builder = fs.readFileSync(path.join(__dirname, '../js/daybuilder.js'), 'utf8');
assert.doesNotMatch(builder, /data-testid="needs-time"/);
assert.doesNotMatch(builder, /data-testid="unscheduled-section"/);
console.log('PASS daily itinerary no longer renders the unscheduled box');
