const assert=require('assert');
global.document={addEventListener(){},getElementById(){return null;},createElement(){return {};},head:{append(){}}};
const Community=require('../js/community.js');
const trips=[
 {id:'t1',destination:'Honolulu',title:'Honolulu',start:'2026-11-25',end:'2026-11-29'},
 {id:'t2',destination:'Honolulu',title:'Honolulu',start:'2026-11-25',end:'2026-11-29'},
 {id:'t3',destination:'Honolulu',title:'Honolulu',start:'2026-12-10',end:'2026-12-14'}
];
const left=[];
global.goNowAccount={
 user:{uid:'alex',displayName:'Alex'},
 groups(){return [
  {id:'g1',tripId:'t1',title:'Honolulu',start:'2026-11-25',end:'2026-11-29',owner:false,ownerName:'Sam',members:3},
  {id:'g2',tripId:'t2',title:'Honolulu',start:'2026-11-25',end:'2026-11-29',owner:false,ownerName:'Sam',members:2},
  {id:'g3',tripId:'t3',title:'Honolulu',start:'2026-12-10',end:'2026-12-14',owner:true,ownerName:'Alex',members:2}
 ];},
 leave(id){left.push(id);},
 signOut(){return Promise.resolve();}
};
const app={readTrips:()=>trips,tripConfirmed:()=>false,dateRange:t=>t.start+'–'+t.end,openSaved(){},toast(){},go(){},state:{},currentTrip(){return null;},builderFor(){return null;}};
const pages=Community.create(app);
const view={innerHTML:'',querySelector(){return {hidden:true,name:{focus(){}},onsubmit:null};},querySelectorAll(){return [];}};
pages.render('profile',view);
const html=view.innerHTML;
assert.equal((html.match(/data-testid="profile-group"/g)||[]).length,3,'every group trip is listed');
assert(html.includes('Honolulu · 1')&&html.includes('Honolulu · 2'),'two trips with the same place and dates are numbered');
assert(html.includes('2026-11-25–2026-11-29')&&html.includes('2026-12-10–2026-12-14'),'dates tell the trips apart');
assert.equal((html.match(/data-testid="leave-group"/g)||[]).length,2,'members can leave; the organizer row does not');
assert(html.includes('You’re the organizer'));
console.log('PASS profile lists every group trip');
