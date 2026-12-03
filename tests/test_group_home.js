// Organizer on the home page still folds a member's queued change, once.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const nodes = new Map();
function node(key) {
  if (!nodes.has(key)) {
    const el = {
      innerHTML: '', textContent: '', value: '', isConnected: true, className: '', hidden: false,
      style: {setProperty() {}}, dataset: {}, children: [],
      addEventListener() {},
      querySelectorAll() { return []; },
      querySelector(selector) { return node(String(key) + ' ' + selector); },
      closest() { return el; },
      focus() {}, blur() {}, click() {},
      setAttribute() {}, getAttribute() { return ''; }, removeAttribute() {}, hasAttribute() { return false; },
      showModal() {}, close() {}, remove() {}, append() {}, prepend() {}, after() {}, before() {},
      insertAdjacentElement() { return el; },
      insertAdjacentHTML(position, html) { this.innerHTML = (this.innerHTML || '') + String(html); },
      classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
      getBoundingClientRect() { return {width: 100, height: 40, top: 0, left: 0, bottom: 40, right: 100}; },
    };
    nodes.set(key, new Proxy(el, {get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'symbol') return undefined;
      return () => target;
    }}));
  }
  return nodes.get(key);
}
const memory = new Map();
const ctx = {
  document: { addEventListener() {}, removeEventListener() {}, documentElement: { classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } } }, body: node('body'), getElementById: node, querySelector: selector => selector === '[data-testid="tab-content"]' ? null : node(selector), querySelectorAll: () => [], createElement: tag => node('el-' + tag + '-' + Math.random()), createTextNode: text => ({textContent: String(text)}) },
  localStorage: {get length(){return memory.size},key:i=>[...memory.keys()][i],getItem: k => memory.has(k)?memory.get(k):null,setItem: (k,v) => memory.set(k,v),removeItem:k=>memory.delete(k)},
  TextEncoder, TextDecoder, URL, URLSearchParams, location:{search:'?fast=1', hash:'', href:'http://local/index.html?fast=1'}, navigator:{},
  requestAnimationFrame: fn=>fn(), setTimeout, clearTimeout, setInterval, clearInterval, console,
  matchMedia: () => ({matches: false, addEventListener() {}}),
};
ctx.window=ctx;ctx.scrollTo=()=>{};ctx.addEventListener=()=>{};ctx.history={state:null,pushState(s){this.state=s},replaceState(s){this.state=s}};
vm.createContext(ctx);
const jsRoot = `${__dirname}/../js/`;
for (const f of ['styles','catalog','oahu','engine','ai','credits','localinfo','affiliates','rings','diet','checkin','jetlag','dashboard','daybuilder','app']) vm.runInContext(fs.readFileSync(`${jsRoot}${f}.js`,'utf8'),ctx);
const api=ctx.__gonow;
const trip={id:'thome',planId:'lisbon-picks-2026-12-01',destination:'Lisbon',title:'Lisbon',start:'2026-12-01',end:'2026-12-01',answers:{destination:'Lisbon'},builder:{days:{'2026-12-01':{items:[{id:'cafe',title:'Cafe',preferred:600},{id:'tram',title:'Tram',preferred:700}],unscheduled:[]}}}};
memory.set('gonow:trips',JSON.stringify([trip]));
memory.set('gonow:tombstones',JSON.stringify({thome:1}));
api.state.screen='home';api.state.tripId=null;api.state.plan=null;
const writes=[];
ctx.goNowAccount={user:{uid:'sam'},write(list){writes.push(JSON.parse(JSON.stringify(list)));}};
const group={id:'g1',ownerId:'sam',justJoined:true,trip:{id:'thome',planId:trip.planId,destination:'Lisbon',title:'Lisbon',start:'2026-12-01',end:'2026-12-01',builder:JSON.parse(JSON.stringify(trip.builder))},planContent:{cafe:{cid:'c1',time:'4:00 PM',title:'Cafe'}}};
api.acceptGroup(group);
const saved=JSON.parse(memory.get('gonow:trips'))[0];
assert.equal(saved.builder.days['2026-12-01'].items.find(i=>i.id==='cafe').preferred,960,'home screen folds the queued time');
assert.deepEqual(saved.appliedChanges,['c1']);
assert.equal(JSON.parse(memory.get('gonow:tombstones')).thome,undefined,'rejoining clears the local delete');
assert(writes.length>=1,'folded change is pushed for the group');
const once=saved.builder.days['2026-12-01'].items.find(i=>i.id==='cafe').preferred;
api.acceptGroup(group);
const again=JSON.parse(memory.get('gonow:trips'))[0];
assert.equal(again.builder.days['2026-12-01'].items.find(i=>i.id==='cafe').preferred,once,'the same change delivered twice applies once');
ctx.goNowAccount.user={uid:'alex'};
const undone={id:'g1',ownerId:'sam',trip:{id:'thome',planId:trip.planId,destination:'Lisbon',title:'Lisbon restored',start:'2026-12-01',end:'2026-12-01',appliedChanges:['c1'],builder:JSON.parse(JSON.stringify(trip.builder))}};
api.state.screen='home';api.state.tripId=null;api.state.plan=null;
api.acceptGroup(undone);
const member=JSON.parse(memory.get('gonow:trips'))[0];
assert.equal(member.title,'Lisbon restored');
assert.equal(member.builder.days['2026-12-01'].items.find(i=>i.id==='cafe').preferred,600,'undo on the shared copy reaches the other account');
assert.equal(api.state.screen,'home','a background group update stays on the home page');
console.log('PASS home fold, duplicate change, and undo sync');
