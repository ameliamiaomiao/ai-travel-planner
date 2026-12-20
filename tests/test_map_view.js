/* Map tiles, unnumbered hotel and airport pins, and the combined-map controls. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const ctx = {console};
ctx.window = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/map-tiles.js'), 'utf8'), ctx);
const tiles = ctx.GoNowMapTiles;
assert.equal(tiles.url, 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
assert.equal(tiles.stopRole({kind: 'stay', title: 'Hotel check-in'}), 'hotel');
assert.equal(tiles.stopRole({kind: 'flight', title: 'Land at HNL'}), 'airport');
assert.equal(tiles.stopRole({title: 'Uber to HNL'}), 'airport');
assert.equal(tiles.stopRole({title: 'Diamond Head'}), 'stop');
const numbered = tiles.numberStops([
  {id: 'in', kind: 'stay', title: 'Hotel check-in'},
  {id: 'dh', title: 'Diamond Head'},
  {id: 'air', kind: 'flight', title: 'Land at HNL'},
  {id: 'lunch', title: 'Lunch'}
]);
assert.equal(numbered[0].badge, '🏨');
assert.equal(numbered[0].number, null);
assert.equal(numbered[1].number, 1);
assert.equal(numbered[2].badge, '✈️');
assert.equal(numbered[2].number, null);
assert.equal(numbered[3].number, 2);
console.log('PASS tile module leaves hotel and airport unnumbered');

const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
assert.match(html, /js\/map-tiles\.js/);
assert.doesNotMatch(app, /view-list/);
assert.match(app, /map-full-day/);
assert.match(app, /map-follow/);
assert.match(app, /map-hide/);
assert.match(app, /map-strip/);
assert.match(app, /skip-map/);
assert.match(app, /map-collapsed/);
assert.match(app, /GoNowMapTiles\.add/);
console.log('PASS combined map markup has full-day, follow, hide, and skip controls');
