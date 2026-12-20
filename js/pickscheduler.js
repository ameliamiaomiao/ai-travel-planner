/* Destination-local flight windows; estimates never imply a flight lookup. */
(function(root){
'use strict';
const parse=s=>{if(typeof s==='number')return s>=0&&s<1440?s:null;const m=String(s||'').trim().match(/^(\d{1,2}):([0-5]\d)\s*(AM|PM)?$/i);if(!m||+m[1]>(m[3]?12:23)||(m[3]&&+m[1]<1))return null;return (m[3]?+m[1]%12*60+(m[3].toUpperCase()==='PM'?720:0):+m[1]*60)+ +m[2];};
const clock=n=>(Math.floor(n/60)%12||12)+':'+String(n%60).padStart(2,'0')+(n<720?' AM':' PM');
function migrate(a){if(!a.returnTime&&a.flightTime)a.returnTime=a.flightTime;delete a.flightTime;return a;}
function route(a){
 // Unknown starting point: generic, clearly estimated flight times instead of assuming Los Angeles.
 if(!String(a.origin||'').trim())return {international:false,hours:5.5,landing:840,departure:1020,unknownZone:true,unknownOrigin:true};
 const j=root.GoNowJetlag,home=j?j.home(a.origin):{tz:'America/Los_Angeles'},dest=j?j.home(a.destination):{tz:'Pacific/Honolulu'};
 const zones={kyoto:'Asia/Tokyo',bali:'Asia/Makassar',lisbon:'Europe/Lisbon',barcelona:'Europe/Madrid',cancun:'America/Cancun',reykjavik:'Atlantic/Reykjavik',banff:'America/Edmonton',costarica:'America/Costa_Rica',capetown:'Africa/Johannesburg'};
 const known=root.Engine&&root.Engine.matchDestination?root.Engine.matchDestination(a.destination):null;
 const key=String(a.destination||'').toLowerCase().replace(/\s/g,'');const found=known&&known.tz||zones[key]||a.destinationTz||(j&&j.zone?j.zone(a.destination):dest.tz);const unknownZone=!found;dest.tz=found||home.tz;
 const countries=z=>/Honolulu|America\/(Los_Angeles|New_York|Chicago)/.test(z)?'US':/Tokyo/.test(z)?'JP':z;
 let international=countries(home.tz)!==countries(dest.tz);
 if(root.Engine&&root.Engine.originRegion){const r=root.Engine.originRegion(a);if(/^us/.test(r)&&known&&known.country)international=known.country!=='USA';if(r==='canada'&&known&&known.country)international=known.country!=='Canada';}
 const region=root.Engine&&root.Engine.originRegion?root.Engine.originRegion(a):'west';
 const hawaii=/oahu|hawaii|honolulu|hnl/i.test(a.destination||'');
 let hours=hawaii?({usWest:6,usEast:11,usCentral:9,eastAsia:10,canada:7,europe:17}[region]||(/New_York/.test(home.tz)?11:/Asia/.test(home.tz)?10:6)):international?(/Tokyo/.test(dest.tz)?12:/Europe/.test(dest.tz)?(region==='usEast'?7:11):10):home.tz===dest.tz?2.5:5.5;
 const date=a.start||'2026-11-25',delta=j?j.offset(date,dest.tz)-j.offset(date,home.tz): -120;
 const estimated=j&&j.flightEstimate&&j.flightEstimate(a.origin,a.destination,date);
 if(estimated)hours=estimated.air;
 // Unknown destination zone: no fake jet-lag math. Assume a mid-afternoon arrival and an early-evening departure.
 if(unknownZone)return {international,hours,landing:840,departure:1020,unknownZone:true};
 return {international,hours,air:hours,door:estimated?estimated.door:null,landing:((540+hours*60+delta)%1440+1440)%1440,departure:((1080-hours*60+delta)%1440+1440)%1440};
}
function windowFor(a){a=migrate({...a});const r=route(a),landing=parse(a.arrivalTime)??r.landing,departure=parse(a.returnTime)??r.departure;
 const road=root.DayBuilder?root.DayBuilder.estimateTravel({area:a.stay||'Hotel'},{area:'Airport'}).minutes:35;
 return {landing,departure,unknownZone:!!r.unknownZone,arrivalStart:landing+75,leave:Math.max(0,departure-(r.international?180:120)-road),road,international:r.international,arrivalEstimated:parse(a.arrivalTime)===null,returnEstimated:parse(a.returnTime)===null};}
function durationLine(a){const r=route(a);if(!r||!r.air)return 'Estimate, not a booked flight.';const pretty=n=>n%1?String(n):String(n);return 'About '+pretty(r.air)+' hrs in the air · about '+pretty(r.door)+' hrs door to door. Estimate, not a booked flight.';}
function added(a,direction){a=migrate({...(a||{})});return direction==='arrival'?!!(a.arrivalTime||a.arrivalFlight):!!(a.returnTime||a.returnFlight);}
function label(a,direction){const w=windowFor(a),arrival=direction==='arrival',number=a[arrival?'arrivalFlight':'returnFlight']||'',est=w[arrival?'arrivalEstimated':'returnEstimated'];const when=w[arrival?'landing':'departure'];const I=root.GoNowI18n;if(I&&I.lang==='zh-Hans')return (number?number+' · ':'')+(est?'预计':'')+(arrival?'约':'')+I.time(when)+(arrival?' 落地':' 起飞');return (number?number+' · ':'')+(est?'Est. ':'')+(arrival?'lands ':'departs ')+(est?'~':'')+clock(when);}
function fields(a,escape){const e=escape||String;const I=root.GoNowI18n;const tx=s=>I&&I.lang==='zh-Hans'?I.phrase(s):s;return '<p>'+tx('Times at your destination')+'</p>'+['arrival','return'].map((k,i)=>'<div class="flight-row"><strong>'+ tx(i?'Return':'Arrival')+'</strong><label>'+tx('Flight number (optional)')+'<input data-flight-field="'+k+'Flight" data-testid="'+k+'-flight" placeholder="'+(i?tx('Flight number'):'HA 11')+'" value="'+e(a[k+'Flight']||'')+'"></label><label>'+ tx(i?'Departs · last day':'Lands · day 1')+'<input type="time" data-flight-field="'+k+'Time" data-testid="'+k+'-time" value="'+e(parse(a[k+'Time'])===null?'':String(Math.floor(parse(a[k+'Time'])/60)).padStart(2,'0')+':'+String(parse(a[k+'Time'])%60).padStart(2,'0'))+'"></label></div>').join('')+'<span data-flight-booking-hook hidden></span>';}
root.GoNowFlights={parse,clock,migrate,route,windowFor,label,fields,durationLine,added};
})(typeof window==='undefined'?globalThis:window);
/* Pure local scheduling: constrained picks first, then area clusters and free slots. */
(function(){
'use strict';
const minute=t=>{if(typeof t==='number')return t;if(/[AP]M/i.test(String(t)))return window.DayBuilder.parseClock(String(t));const m=String(t||'').match(/^(\d+):(\d+)/);return m?+m[1]*60 + +m[2]:null;};
// Match the legacy Moderate default when the pace question was skipped.
const pace=a=>{const care=window.GoNowConstraints&&window.GoNowConstraints.neutral(a);if(care&&window.GoNowConstraints.read().gentle)return 'gentle';return ['gentle','active','athlete'].includes(a.level)?a.level:({'Easy':'gentle','Moderate':'active','Full-on':'athlete'}[a.pace]||'active');};
const capacity=a=>({gentle:300,active:420,athlete:540}[pace(a)]);
function departure(a){if(window.GoNowFlights&&(a.flightsStep||a.returnTime||a.arrivalTime)){const w=window.GoNowFlights.windowFor(a);return {flight:w.departure,leave:w.leave};}const sample=!a.generic&&a.start==='2026-11-25'&&a.end==='2026-11-29';const flight=minute(a.flightTime||a.builderFlightTime)??(sample?480:null);return {flight,leave:flight===null?600:Math.max(0,flight-185)};}

const travel=(a,b)=>!a||!b?0:window.DayBuilder.estimateTravel(a,b).minutes;
function km(a,b){if(!a||!b||!Number.isFinite(+a.lat)||!Number.isFinite(+b.lat))return null;const R=6371,d=x=>x*Math.PI/180,dl=d(+b.lat-+a.lat),dg=d(+b.lng-+a.lng),h=Math.sin(dl/2)**2+Math.cos(d(+a.lat))*Math.cos(d(+b.lat))*Math.sin(dg/2)**2;return 2*R*Math.asin(Math.min(1,Math.sqrt(h)));}
function hoursOk(p,start,duration){const hrs=p.ruleHours||p.hours;return !(hrs&&hrs.open!=null&&(start<minute(hrs.open)||start+duration>minute(hrs.close)));}
// Keep locked times. Walk the flexible stops in nearest-neighbor order through the slots they already hold.
function sequenceDays(days){
 for(const d of days){
  const acts=d.items.filter(i=>i.kind==='activity'&&!i.locked&&!i.pinned&&Number.isFinite(+i.lat)&&i.start!=null);
  if(acts.length<2)continue;
  const slots=acts.map(i=>i.start).sort((a,b)=>a-b);
  const before=d.items.filter(i=>(i.pinned||i.locked)&&Number.isFinite(+i.lat)&&i.start!=null&&i.start<=slots[0]).sort((a,b)=>b.start-a.start)[0];
  let from=before||acts.slice().sort((a,b)=>a.start-b.start)[0];
  const left=acts.slice(),ordered=[];
  while(left.length){left.sort((a,b)=>(km(from,a)??1e9)-(km(from,b)??1e9)||String(a.title).localeCompare(String(b.title)));const next=left.shift();ordered.push(next);from=next;}
  const snapshot=acts.map(i=>({id:i.id,start:i.start,time:i.time}));
  ordered.forEach((item,i)=>{item.start=slots[i];item.time=window.DayBuilder.clock(slots[i]);});
  const seq=d.items.filter(i=>i.start!=null).slice().sort((a,b)=>a.start-b.start);
  let ok=ordered.every(item=>hoursOk(item.pick||item,item.start,item.duration||60));
  for(let i=0;ok&&i<seq.length-1;i++)if(seq[i].start+(seq[i].duration||0)>seq[i+1].start)ok=false;
  if(!ok)snapshot.forEach(s=>{const item=acts.find(i=>i.id===s.id);item.start=s.start;item.time=s.time;});
 }
}
 // Walk flexible stops from the first anchor outward. Locked hotel, flight, and timed items stay put.
 function routeDays(days){
  for(const d of days){
   const flex=d.items.filter(i=>!i.locked&&!i.pinned&&!i.booked&&i.kind==='activity'&&Number.isFinite(+i.lat)&&i.start!=null);
   if(flex.length<2)continue;
   const slots=flex.map(i=>i.start).sort((a,b)=>a-b);
   const anchors=d.items.filter(i=>(i.locked||i.pinned||i.kind==='stay')&&Number.isFinite(+i.lat)&&i.start!=null).sort((a,b)=>a.start-b.start);
   let from=anchors[0]||flex.slice().sort((a,b)=>a.start-b.start)[0];
   const left=flex.slice(), ordered=[];
   while(left.length){
    left.sort((a,b)=>(km(from,a)??1e9)-(km(from,b)??1e9)||a.start-b.start);
    const next=left.shift();ordered.push(next);from=next;
   }
   const snapshot=flex.map(i=>({id:i.id,start:i.start,time:i.time}));
   ordered.forEach((item,i)=>{item.start=slots[i];item.time=window.DayBuilder.clock(slots[i]);});
   const seq=d.items.filter(i=>i.start!=null).slice().sort((a,b)=>a.start-b.start);
   let ok=ordered.every(item=>hoursOk(item.pick||item,item.start,item.duration||60));
   for(let i=0;ok&&i<seq.length-1;i++)if(seq[i].start+(seq[i].duration||0)>seq[i+1].start)ok=false;
   // A route that doubles back across the island is worse than the clock order.
   const path=list=>{let n=0;for(let i=1;i<list.length;i++)n+=km(list[i-1],list[i])||0;return n;};
   const before=snapshot.map(s=>flex.find(i=>i.id===s.id)).sort((a,b)=>snapshot.find(s=>s.id===a.id).start-snapshot.find(s=>s.id===b.id).start);
   if(!ok||path(ordered)>path(before)+1)snapshot.forEach(s=>{const item=flex.find(i=>i.id===s.id);item.start=s.start;item.time=s.time;});
  }
 }
 // Seven hours asleep, plus time to wind down and get out the door. Locked stops stay put.
function protectSleep(days){
 const MIN=7*60,WIND=45,READY=30,MORNING=7*60;
 for(let i=1;i<days.length;i++){
  const prev=days[i-1].items.filter(it=>it.start!=null&&it.kind!=='flight');
  const last=prev.reduce((m,it)=>Math.max(m,(it.start||0)+(it.duration||60)),0);
  if(!last)continue;
  const floor=Math.max(MORNING,last+WIND+MIN+READY-1440);
  const flex=days[i].items.filter(it=>it.start!=null&&!it.locked&&!it.pinned&&!it.booked&&it.kind!=='flight'&&it.kind!=='travel');
  if(!flex.length)continue;
  const earliest=Math.min(...flex.map(it=>it.start));
  if(earliest>=floor)continue;
  const shift=floor-earliest;
  flex.forEach(it=>{it.start+=shift;it.time=window.DayBuilder.clock(it.start);});
 }
}
function scheduleOnce(a,catalog,attempt=0,seed,prefer){
 const start=a.start||'2026-11-25',end=a.end||'2026-11-29',days=[];
 for(let t=Date.parse(start+'T12:00:00Z');t<=Date.parse(end+'T12:00:00Z')&&days.length<31;t+=86400000)days.push({date:new Date(t).toISOString().slice(0,10),theme:'',items:[],prep:[],unscheduled:[]});
 // Sample reservations only apply when their date is inside this trip; otherwise they are ordinary places.
 const sample=p=>p.reservation&&(p.reservation.date<start||p.reservation.date>end)?(({reservation,...rest})=>rest)(p):p;
 const picks=a.picks||{},gentle=!!(window.GoNowConstraints&&window.GoNowConstraints.read().gentle);
 const parkLike=p=>window.GoNowPlaceSource&&GoNowPlaceSource.themePark?GoNowPlaceSource.themePark(p):/amusement[_ ]park|theme[_ ]park|disneyland|disney california|disneysea|universal studios|six flags|legoland|seaworld|knott'?s berry|europa-park|chimelong|迪士尼|环球影城|长隆/i.test([p&&p.name,p&&p.title,p&&p.category,p&&p.type].join(' '));
 const visit=p=>window.GoNowPlaceSource&&GoNowPlaceSource.visitMinutes?GoNowPlaceSource.visitMinutes(p,gentle):(parkLike(p)?(gentle?330:420):(Number(p.duration)||60));
 const anchor=catalog.center||null;
 const local=p=>!anchor||!Number.isFinite(+p.lat)||(km(p,anchor)??0)<=80;
 let all=[...catalog.activities,...catalog.restaurants].map(sample).map(p=>catalog.generic?{...p,area:p.area||'',duration:p.duration||60,price:p.price||'',intro:p.intro||'',closed:p.closed||[],hours:p.parsedHours||p.hours||{}}:p).filter(local).map(p=>({...p,duration:visit(p)}));
 const pickedIds=new Set([...(picks.activities||[]),...(picks.restaurants||[])]);
 const parks=all.filter(p=>parkLike(p)&&(pickedIds.has(p.id)||p.reservation||p.locked||p.booked));
 all=all.filter(p=>!(window.GoNowPlaceSource&&GoNowPlaceSource.parkChild?GoNowPlaceSource.parkChild(p,parks):false));
 const budget=window.GoNowBudget;
 // A sample reservation is not a real booking. Skip pricey ones the traveler did not ask for.
 const autoOk=p=>!budget||budget.fits(p,a);
 const care=window.GoNowConstraints&&window.GoNowConstraints.neutral(a);
 const selected=all.filter(i=>{if(care&&window.GoNowConstraints.blocks(i,care))return false;const chosen=(picks.activities||[]).includes(i.id)||(picks.restaurants||[]).includes(i.id);if(chosen)return true;return (i.reservation||i.locked||i.booked)&&autoOk(i);});
 if(seed)days.forEach(d=>{d.items=JSON.parse(JSON.stringify(seed[d.date]||[]));});
 let aiPlaced=0;const fw=window.GoNowFlights.windowFor(a);const unfit=[],bookingIssues=[];const {flight,leave}=departure({...a,start,end,generic:catalog.generic});
 function fits(p,d,t){
  const length=p.duration||60,close=d.date===end?Math.min(1320,leave):1320;
  if(d.date===end&&a.flightsStep&&fw.departure<=480)return false;
  if(d.date===end&&leave<=600&&(!p.meals||!p.meals.includes('breakfast')||length>60))return false;
  if(d.date===start&&!p.meals)return false;
  const morning=p.fixed!=null||p.reservation?360:420;
 if(t<(d.date===start?Math.max(1140,fw.arrivalStart):morning)||t+length+(d.date===end?(a.flightsStep||a.returnTime||a.arrivalTime?Math.max(0,travel(p,{area:"Airport"})-fw.road):travel(p,{area:"Airport"})):0)>close)return false;
  const hrs=p.ruleHours&&(!p.ruleHours.date||p.ruleHours.date===d.date)?p.ruleHours:p.hours;
  if(hrs&&hrs.open!=null&&(t<minute(hrs.open)||t+length>minute(hrs.close)))return false;
  if(window.DayBuilder.closedOn({...p,title:p.name},d.date))return false;
  if(window.DayBuilder.blockedOn({...p,title:p.name,preferred:t,duration:length},d.date,{departureDate:end,flightTime:flight?window.DayBuilder.clock(flight):''}))return false;
  const parkDay=d.items.some(i=>parkLike(i.pick||i));
  if(parkDay&&!p.meals&&!parkLike(p)){const park=d.items.find(i=>parkLike(i.pick||i));if((km(p,park)??99)>12)return false;}
  if(parkLike(p)&&d.items.some(i=>i.kind==='activity'&&(km(p,i)??99)>12))return false;
  const used=d.items.reduce((s,i)=>s+i.duration,0);
  if(used+length>capacity(a)&&!(parkLike(p)&&!d.items.some(i=>i.kind==='activity')))return false;
  return !d.items.some(i=>t<i.start+i.duration+travel(p,i.pick||i)+((i.tags||[]).includes('dive')?30:0)&&t+length+travel(p,i.pick||i)+((p.tags||[]).includes('dive')?30:0)>i.start);
 }
 const add=(p,d,t,hold)=>{d.items.push({id:p.id,title:p.name,kind:p.meals?'meal':'activity',time:window.DayBuilder.clock(t),start:t,duration:p.duration,desc:'About '+p.duration+' min. '+p.intro,category:p.category||'Food',area:p.area,lat:p.lat,lng:p.lng,movementMinutes:/Active|Moderate/.test(p.effort)?p.duration:0,wellness:/Active|Moderate/.test(p.effort)?{type:'movement'}:undefined,costEstimate:p.generic?undefined:p.meals?({'$':15,'$$':30,'$$$':70,'$$$$':150}[p.price]||30):Number(((p.price||'').match(/\d+/)||[0])[0]),place:p.area,photo:p.photo,...(p.source==='google'&&p.photo?{photoBy:{name:String(p.creditName||'Google Maps').slice(0,80),url:/^https:\/\//.test(p.creditUrl||'')?p.creditUrl:''}}:{}),price:p.price,locked:!!(p.reservation||p.locked||p.booked),booked:!!(p.reservation||p.booked),pinned:!!(p.reservation||p.locked||p.booked||p.fixed!=null)||!!hold,bookable:!!p.bookable,needsTicket:!!p.needsTicket,booking:p.booking,tour:p.tour,closed:p.closed,hours:p.ruleHours&&(!p.ruleHours.date||p.ruleHours.date===d.date)?p.ruleHours:p.hours,tags:p.tags||[],prep:p.bookable?[{type:'book',text:'Reserve '+p.name}]:[],bring:[],sources:[],pick:p});};
 const mealAt=t=>t<630?'breakfast':t<870?'lunch':t<1080?'snack':'dinner';
 const mealRanges={breakfast:[420,600],lunch:[690,810],dinner:[1080,1200],snack:[870,1020]};
 const taken=d=>new Set(d.items.filter(i=>i.kind==='meal'&&i.start!=null).map(i=>mealAt(i.start)));
 function slotsFor(p,d){
  if(p.reservation)return [minute(p.reservation.time)];
  if(p.fixed!=null)return [p.fixed];
  if(p.meals){const out=[];for(const meal of ['breakfast','lunch','dinner','snack'].filter(m=>p.meals.includes(m)&&!taken(d).has(m))){const range=mealRanges[meal];for(let t=range[0];t+p.duration<=range[1];t+=15)out.push(t);}return out;}
  const out=[],until=parkLike(p)?1320:1080;for(let t=parkLike(p)?480:540;t+p.duration<=until;t+=15)out.push(t);return out;
 }
 // Keep opposite sides of the island off the same day when another day is closer.
 function clusterDays(){
  const flex=i=>i&&i.pick&&!i.locked&&!i.pinned&&!i.booked&&Number.isFinite(+i.lat)&&(i.kind==='activity'||i.kind==='meal');
  const span=day=>{const pts=day.items.filter(i=>Number.isFinite(+i.lat));let max=0;for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++)max=Math.max(max,km(pts[i],pts[j])||0);return max;};
  for(let guard=0;guard<6;guard++){
   let moved=false;
   for(const d of days){
    if(span(d)<18)continue;
    for(const item of d.items.slice()){
     if(!flex(item))continue;
     const others=d.items.filter(i=>i!==item&&Number.isFinite(+i.lat));
     if(!others.length)continue;
     const here=Math.min(...others.map(i=>km(item,i)??1e9));
     if(here<16)continue;
     let best=null,bestDist=here,bestTime=null;
     for(const other of days){
      if(other===d)continue;
      const near=other.items.filter(i=>Number.isFinite(+i.lat));
      if(!near.length)continue;
      const dist=Math.min(...near.map(i=>km(item,i)??1e9));
      if(dist+4>=bestDist)continue;
      const open=slotsFor(item.pick,other).filter(t=>fits(item.pick,other,t));
      const preferred=item.kind==='meal'?open.filter(t=>mealAt(t)===mealAt(item.start)):open;
      const t=(preferred.length?preferred:open)[0];
      if(t==null)continue;
      best=other;bestDist=dist;bestTime=t;
     }
     if(!best)continue;
     d.items=d.items.filter(i=>i!==item);
     item.start=bestTime;item.time=window.DayBuilder.clock(bestTime);
     best.items.push(item);moved=true;
    }
   }
   if(!moved)break;
  }
 }
 // Pull a flexible stop onto the day where the nearest activity actually is, when that day can hold it.
 function regroupDays(){
  const flex=i=>i&&i.pick&&!i.locked&&!i.pinned&&!i.booked&&Number.isFinite(+i.lat)&&(i.kind==='activity'||i.kind==='meal');
  const nearest=(day,item)=>day.items.filter(i=>i!==item&&i.kind==='activity'&&Number.isFinite(+i.lat)).reduce((best,i)=>!best||(km(item,i)??1e9)<(km(item,best)??1e9)?i:best,null);
  for(let guard=0;guard<8;guard++){
   let moved=false;
   for(const d of days){
    for(const item of d.items.slice()){
     if(!flex(item))continue;
     const here=nearest(d,item), hereDist=here?(km(item,here)??50):50;
     let best=null, bestDist=hereDist, bestTime=null;
     for(const other of days){
      if(other===d)continue;
      const near=nearest(other,item);if(!near)continue;
      const dist=km(item,near)??1e9;if(dist+3>=bestDist)continue;
      const open=slotsFor(item.pick,other).filter(t=>fits(item.pick,other,t));
      const preferred=item.kind==='meal'?open.filter(t=>mealAt(t)===mealAt(item.start)):open;
      const t=preferred[0];
      if(t==null)continue;
      best=other;bestDist=dist;bestTime=t;
     }
     if(!best)continue;
     d.items=d.items.filter(i=>i!==item);
     item.start=bestTime;item.time=window.DayBuilder.clock(bestTime);
     best.items.push(item);moved=true;
    }
   }
   if(!moved)break;
  }
 }
 let ordered=selected.slice().sort((x,y)=>Number(!!(y.reservation||y.locked||y.booked))-Number(!!(x.reservation||x.locked||x.booked))||Number(!!y.meals)-Number(!!x.meals)||((x.meals?x.meals.length:9)-(y.meals?y.meals.length:9))||Number(y.fixed!=null)-Number(x.fixed!=null)||(attempt%2?y.area.localeCompare(x.area):x.area.localeCompare(y.area))||(attempt%3?x.duration-y.duration:y.duration-x.duration));
 if(window.goNowAccount?.group)ordered=window.goNowAccount.sort(ordered);
 const done=new Set(),placeOne=p=>{
  if(done.has(p.id))return;done.add(p.id);
  if(days.some(d=>d.items.some(i=>(i.sourceId||i.id)===p.id)))return;
  if(p.minAge&&(a.ages||[]).some(age=>String(age).trim()!==''&&Number(age)<p.minAge)){((p.reservation||p.locked||p.booked)?bookingIssues:unfit).push(p);return;}
  let placed=false;
  const rotated=days.slice(attempt%days.length).concat(days.slice(0,attempt%days.length));
  const proximity=d=>{const activities=d.items.filter(i=>i.kind==='activity');return activities.length?Math.min(...activities.map(i=>travel(p,i.pick||i))):999;};
  const mealOpen=d=>!p.meals||p.meals.some(m=>!taken(d).has(m));
  const candidates=rotated.slice().sort((x,y)=>p.meals?Number(!mealOpen(x))-Number(!mealOpen(y))||Number(x.date===start)-Number(y.date===start)||proximity(x)-proximity(y):proximity(x)-proximity(y)||y.items.filter(i=>i.pick&&i.area===p.area).length-x.items.filter(i=>i.pick&&i.area===p.area).length);
  for(const d of candidates){
   if(p.reservation&&d.date!==p.reservation.date)continue;
   if(p.meals&&!p.reservation&&d!==candidates[0])continue;
   let slots=[];
   const ranges=mealRanges;
   if(p.reservation)slots=[minute(p.reservation.time)];else if(p.fixed!=null)slots=[p.fixed];else if(!p.meals){const until=parkLike(p)?1320:1080;for(let t=parkLike(p)?480:540;t+p.duration<=until;t+=15)slots.push(t);}
   const beside=(t)=>{let best=999;const end=t+(p.duration||60);for(const i of d.items){if(i.start==null)continue;if(i.start<end&&i.start+(i.duration||0)>t)continue;const gap=i.start+(i.duration||0)<=t?t-(i.start+(i.duration||0)):i.start-end;if(gap<=120)best=Math.min(best,travel(p,i.pick||i));}return best;};
   let t, host=d;
   if(p.meals&&!p.reservation&&p.fixed==null){
    // Try breakfast on every day before a bakery becomes a snack on the nearest day.
    if(d!==candidates[0])continue;
    meal:for(const meal of ['breakfast','lunch','dinner','snack'].filter(m=>p.meals.includes(m))){
     for(const day of candidates){
      if(taken(day).has(meal))continue;
      const range=mealRanges[meal], openMeal=[];
      for(let s=range[0];s+p.duration<=range[1];s+=15)if(fits(p,day,s))openMeal.push(s);
      if(!openMeal.length)continue;
      t=openMeal[0];host=day;break meal;
     }
    }
   }else{
    const open=slots.filter(s=>fits(p,d,s));
    t=p.reservation||p.fixed!=null?open[0]:open.slice().sort((a,b)=>beside(a)-beside(b)||a-b)[0];
   }
   if(t===undefined)continue;
   add(p,host,t);placed=true;break;
  }
  if(!placed)((p.reservation||p.locked||p.booked)?bookingIssues:unfit).push(p);
 };
 // Bookings and locks keep their slots before any AI proposal is tried.
 if(prefer&&prefer.length)ordered.filter(p=>p.reservation||p.locked||p.booked).forEach(placeOne);
 // AI proposals (GoNowAI): try each pick near its proposed day and time first. Every slot still passes fits().
 if(prefer&&prefer.length)for(const want of prefer){
  const p=selected.find(x=>x.id===want.id),d=days.find(x=>x.date===want.date);
  if(!p||!d||p.reservation||(p.minAge&&(a.ages||[]).some(age=>String(age).trim()!==''&&Number(age)<p.minAge))||days.some(x=>x.items.some(i=>(i.sourceId||i.id)===p.id)))continue;
  let slots=[];if(p.fixed!=null)slots=[p.fixed];else if(p.meals)slots=slotsFor(p,d);else for(let t=Math.max(420,want.start-120);t<=Math.min(1200,want.start+120);t+=15)slots.push(t);
  slots.sort((x,y)=>Math.abs(x-want.start)-Math.abs(y-want.start));
  const t=slots.find(t=>fits(p,d,t));if(t!==undefined){add(p,d,t,true);aiPlaced++;}
 }
 ordered.forEach(placeOne);
 regroupDays();
 clusterDays(days);
 sequenceDays(days);
 routeDays(days);
 for(const d of days){d.items.sort((a,b)=>(a.start??9999)-(b.start??9999));const names=[...new Set(d.items.filter(i=>i.kind==='activity').map(i=>i.area))];d.theme=names.slice(0,2).join(' & ')||[...new Set(d.items.map(i=>i.area))].slice(0,1).join('')||(d.date===end?'Fly home':d.date===start?'Arrive & settle in':'Free day');}
 if(!seed&&days.length)days[days.length-1].items.push({id:'pick-airport',title:catalog.generic?'Leave for the airport':'Uber to HNL',kind:'travel',time:window.DayBuilder.clock(leave),start:leave,duration:a.flightsStep?fw.road:35,locked:true,desc:a.flightsStep?'About '+fw.road+' min.':'Leave for the airport.',prep:[],bring:[],sources:[]});
 if(days[0]){days[0].unscheduled=unfit.map(p=>({id:p.id,title:p.name,place:p.area,duration:p.duration,kind:p.meals?'meal':'activity',custom:true,tags:p.tags||[],closed:p.closed,hours:p.hours}));if(!seed&&fw.arrivalStart<1410&&!days[0].items.some(i=>i.start<1140)){const checkin=Math.max(900,fw.arrivalStart);const home=String(a.stay||a.destination||'').split(',')[0].trim();days[0].items.unshift({id:'pick-checkin',title:'Hotel check-in',kind:'stay',time:window.DayBuilder.clock(checkin),start:checkin,desc:'About 30 min. Settle in.',duration:30,place:home,area:home,prep:[],bring:[],sources:[]});
  // An early landing gets a light, optional afternoon instead of a blank gap before dinner.
  const stroll=checkin+60,dinner=Math.max(1170,fw.arrivalStart+30),busy=days[0].items.some(i=>i.start!=null&&i.start<dinner&&i.start+(i.duration||0)>stroll&&i.id!=='pick-checkin'&&!(i.kind==='meal'&&i.start<720));
  if(!busy&&stroll+60<=dinner-30)days[0].items.push({id:'pick-arrival-stroll',title:catalog.generic?'Easy walk near your hotel':'Beach time near your hotel',kind:'activity',time:window.DayBuilder.clock(stroll),start:stroll,desc:'About 60 min. Optional, keep it easy after the flight.',duration:60,area:String(a.stay||a.destination||'').split(',')[0].trim(),place:String(a.stay||a.destination||'').split(',')[0].trim(),prep:[],bring:[],sources:[]});}}
 if(!seed&&days[0]&&Math.max(1170,fw.arrivalStart+30)+60<=1440&&!days[0].items.some(i=>(i.kind==='meal'&&i.start>=1110)||i.start>=1110))days[0].items.push({id:'pick-arrival-meal',title:'Evening meal near hotel',kind:'meal',time:window.DayBuilder.clock(Math.max(1170,fw.arrivalStart+30)),desc:'About 60 min. Choose nearby.',duration:60,place:String(a.stay||a.destination||'').split(',')[0].trim(),area:String(a.stay||a.destination||'').split(',')[0].trim(),prep:[],bring:[],sources:[]});
 protectSleep(days);
 if(a.flightsStep&&!seed){const note=window.GoNowFlights.durationLine(a);if(window.GoNowFlights.added(a,'arrival'))days[0].items.unshift({id:'arrival-flight',title:window.GoNowFlights.label(a,'arrival'),kind:'flight',time:window.DayBuilder.clock(fw.landing),duration:0,locked:true,flightDirection:'arrival',desc:note,prep:[],bring:[],sources:[]});if(window.GoNowFlights.added(a,'return'))days.at(-1).items.push({id:'return-flight',title:window.GoNowFlights.label(a,'return'),kind:'flight',time:window.DayBuilder.clock(fw.departure),duration:0,locked:true,flightDirection:'return',desc:note,prep:[],bring:[],sources:[]});}
 if(care&&care.middayRest)days.forEach(d=>{if(d.items.some(i=>i.id==='care-midday-rest'))return;if(d.items.some(i=>i.start<780&&i.start+(i.duration||0)>720))return;d.items.push({id:'care-midday-rest',title:'Midday rest',kind:'rest',time:window.DayBuilder.clock(720),start:720,duration:45,desc:'A quiet break in the middle of the day.',prep:[],bring:[],sources:[]});d.items.sort((x,y)=>(x.start||0)-(y.start||0));});
 return {days,unfit:unfit.map(p=>({...p,reason:reason(p,{...a,start,end})})),bookingIssues,flightTime:flight===null?'':window.DayBuilder.clock(flight),leaveTime:leave,pace:pace(a),aiPlaced};
}
function schedule(a,catalog,opts){
 const prefer=opts&&opts.prefer;
 let best=scheduleOnce(a,catalog,0,null,prefer);
 // Repack in alternative area, duration and day orders before reporting unfit.
 for(let attempt=1;best.unfit.length&&attempt<18;attempt++){
  const candidate=scheduleOnce(a,catalog,attempt,null,prefer);
  if(candidate.bookingIssues.length<best.bookingIssues.length||candidate.bookingIssues.length===best.bookingIssues.length&&candidate.unfit.length<best.unfit.length)best=candidate;
 }
 return best;
}
// Builder times and locks are authoritative; keep all surviving slots first.
function update(prevPlan,builderState,newPicks,answers,catalog){
 const copy=x=>JSON.parse(JSON.stringify(x)),a={...answers,picks:copy(newPicks),start:prevPlan.start,end:prevPlan.end};
 catalog=catalog||answers.catalog||(window.GONOW_PICKS&&(window.GONOW_PICKS[prevPlan.destinationId]||window.GONOW_PICKS.oahu))||{activities:[],restaurants:[]};
 const selected=new Set([...(newPicks.activities||[]),...(newPicks.restaurants||[])]),old=new Set(prevPlan.days.flatMap(d=>d.items.filter(i=>i.pick).map(i=>i.id)));
 const raw=builderState&&builderState.d?window.DayBuilder.importForPlan(builderState,prevPlan):builderState||{},seed={};
 for(const d of prevPlan.days){
  seed[d.date]=(raw.days&&raw.days[d.date]?raw.days[d.date].items:d.items).filter(i=>!old.has(i.sourceId||i.id)||selected.has(i.sourceId||i.id)||i.locked||i.booked).map(i=>{
   const original=d.items.find(p=>p.id===(i.sourceId||i.id))||prevPlan.days.flatMap(d=>d.items).find(p=>p.id===(i.sourceId||i.id))||{};
   const start=i.preferred!==undefined?i.preferred:minute(i.time);
   return {...copy(original),...copy(i),start,time:start===null?i.time:window.DayBuilder.clock(start),pick:original.pick};
  });
 }
 let result=scheduleOnce(a,catalog,0,seed);
 for(let attempt=1;result.unfit.length&&attempt<18;attempt++){const trial=scheduleOnce(a,catalog,attempt,seed);if(trial.unfit.length<result.unfit.length)result=trial;}
 // Only additions may overflow. Retry by releasing movable picks if necessary.
 if(result.unfit.length){
  const fixed={};for(const [date,items] of Object.entries(seed))fixed[date]=items.filter(i=>!i.pick||i.locked||i.booked||i.manualTime);
  for(let attempt=0;result.unfit.length&&attempt<18;attempt++){
   const retry=scheduleOnce(a,catalog,attempt,fixed);
   if(retry.unfit.length<result.unfit.length&&!retry.unfit.some(i=>old.has(i.id)))result=retry;
  }
 }
 result.unfit=result.unfit.filter(i=>!old.has(i.id)&&!i.locked&&!i.booked&&!i.reservation);
 return result;
}
function reason(p,a){
 if(p.reservation){
  const date=p.reservation.date,day=new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'});
  return 'Booked '+day+' · '+(date<a.start||date>a.end?'outside your dates':date===a.start||date===a.end?'on your travel day':'time conflict');
 }
 if(p.locked||p.booked)return 'Booked · time conflict';
 const dates=[];for(let t=Date.parse(a.start+'T12:00:00Z');t<=Date.parse(a.end+'T12:00:00Z');t+=86400000)dates.push(new Date(t).toISOString().slice(0,10));return dates.length&&dates.every(d=>window.DayBuilder.closedOn({...p,title:p.name},d))?'Closed those days':'No time left';
}
function remove(a,id){for(const key of ['activities','restaurants'])a.picks[key]=(a.picks[key]||[]).filter(x=>x!==id);return a;}
// Generic food also has a category; use meal membership for its selection list.
function swap(a,id,catalog){const all=[...catalog.activities,...catalog.restaurants],old=all.find(i=>i.id===id);if(!old)return null;for(const next of all.filter(i=>i.id!==id&&(old.meals?!!i.meals&&(old.generic?i.category===old.category:i.section===old.section):!i.meals&&i.category===old.category)&&!Object.values(a.picks).flat().includes(i.id))){const copy=JSON.parse(JSON.stringify(a));remove(copy,id);copy.picks[old.meals?'restaurants':'activities'].push(next.id);if(!schedule(copy,catalog).unfit.some(i=>i.id===next.id)){a.picks=copy.picks;return next;}}return null;}
window.PickScheduler={schedule,update,remove,swap,capacity,travel,reason,pace,departure};
})();
