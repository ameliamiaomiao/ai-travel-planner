/* Plan estimates only. Count explicit wellness or conservative title/description keywords.
   Travel, prep, meals and stays never count. Generic tours, vehicle sightseeing,
   shopping, photos and free time count zero. Walk/stroll .5; hike/swim/surf/bike/
   class/yoga/pilates/easy run 1; tempo/interval run, strength and steep hike 1.5.
   Walk blocks cap at 60 credited minutes; other movement caps at 90; explicit recovery at 60;
   pool/beach downtime at 30. Sleep ignores implausible ends and caps the last activity at 26:00. */
(function(root){
  'use strict';
  const LEVEL_GOALS={gentle:{sleep:7.5,move:30,rec:20},active:{sleep:8,move:60,rec:30},athlete:{sleep:8.5,move:90,rec:40},unsure:{sleep:8,move:45,rec:25}};
  const clamp=n=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));
  function minutes(value){
    if(typeof value==='number')return Number.isFinite(value)?value:null;
    const m=String(value||'').match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    return m?(+m[1]% (m[3]?12:24)+(m[3]&&m[3].toUpperCase()==='PM'?12:0))*60+(+m[2]):null;
  }
  function selectLevel(trip, override){return override && override!=='trip' ? override : trip;}
  function scoreDay(dayItems,level,nextItems,preferences){
    const goals=Object.assign({},LEVEL_GOALS[level]||LEVEL_GOALS.unsure);
    let move=0,rec=0,last=0,known=false;
    const breakdown=[];
    (dayItems||[]).forEach(i=>{
      const start=minutes(i.start==null?i.time:i.start), end=minutes(i.end);
      const duration=Math.max(0,end!==null&&start!==null?end-start:Number.isFinite(i.duration)?i.duration:60);
      if(start!==null && start<=1620){
        // Bad durations must not erase sleep: ends beyond 27:00 fall back to
        // the known start, and the last activity is capped at 26:00.
        const candidate=end===null?start+duration:end;
        last=Math.max(last,Math.min(1560,candidate>1620?start:candidate));known=true;
      }
      if(['travel','prep','meal','stay'].includes(i.kind))return;
      const text=[i.title,i.desc].join(' ').toLowerCase();
      const w=i.wellness;
      if(!w&&/\b(?:boat|truck|van|shuttle|uber|parasail|parasailing|dive|diving|snorkel|snorkeling)\b/.test(text)&&!/\bswim(?:ming)?\b/.test(text))return;
      if(!w&&/photos/i.test(i.title||'')&&!/walk|stroll|wander|on foot/i.test(i.title||''))return;
      // Incidental walking in a photo/tour description is not a planned movement block.
      if(!w && /photos|shopping|safari|truck|tour|free time/i.test(i.title||'') && !/walk|stroll|wander|on foot|hik|swim|surf|cycl|bike|yoga|pilates|run|jog/i.test(text) && !/pool.*downtime|beach.*downtime/.test(text))return;
      const type=w?w.type:/pool.*downtime|beach.*downtime/.test(text)?'downtime':/\b(?:spa|massage|stretch(?:ing)?|meditation|breathwork|nap|sauna)\b/.test(text)?'recovery':/steep.*hik|tempo.*run|interval.*run|\b(?:strength|gym|weights)\b/.test(text)?'vigorous':/\b(?:walk(?:ing)?|stroll(?:ing)?|wander(?:ing)?|on foot)\b/.test(text)?'walk':/\b(?:hike|hiking|swim(?:ming)?|surf(?:ing)?|cycle|cycling|bike|biking|class|yoga|pilates|run(?:ning)?|jog(?:ging)?)\b/.test(text)?'movement':(i.kind==='rest'?'downtime':null);
      if(!type)return;
      const recovery=['downtime','recovery','spa','massage','stretch','meditation','breathwork','nap','sauna'].includes(type);
      const weight=recovery?1:w&&Number.isFinite(w.weight)?w.weight:type==='walk'?.5:type==='vigorous'?1.5:1;
      const cap=recovery?(type==='downtime'?30:60):type==='walk'?60:90;
      const credited=Math.min(cap,duration*weight);
      if(!credited)return;
      if(recovery)rec+=credited;else move+=credited;
      breakdown.push({name:i.title,group:recovery?'Recovery':'Movement',minutes:duration,weight,credited,cap,type,capped:duration*weight>cap});
    });
    const next=(nextItems||[]).map(i=>minutes(i.start==null?i.time:i.start)).filter(n=>n!==null);
    const wake=next.length?Math.min(...next)-30:480;
    let sleep=known?Math.max(0,Math.min(10,(1440+wake-(last+60))/60)):8;
    if(preferences && (preferences.bedtime || preferences.wake)){
      const bed=minutes(preferences.bedtime), rise=minutes(preferences.wake);
      const start=Math.max(known?last+45:1320,bed===null?0:bed);
      const end=Math.min(wake,rise===null?1440:rise);
      sleep=Math.max(0,(1440+end-start)/60);
    }
    let sleepDetail=null;
    if(preferences && Array.isArray(preferences.previousItems)){
      const previous=preferences.previousItems.filter(i=>minutes(i.end)!==null && minutes(i.end)<=1620).sort((a,b)=>minutes(b.end)-minutes(a.end));
      const first=(dayItems||[]).filter(i=>minutes(i.start)!==null).sort((a,b)=>minutes(a.start)-minutes(b.start))[0];
      const lastItem=previous[0], returned=lastItem?Math.min(1560,minutes(lastItem.end)):null;
      const departure=first?minutes(first.start):510;
      const bed=minutes(preferences.bedtime), rise=minutes(preferences.wake);
      const start=Math.max(returned===null?(bed===null?1320:bed):returned+45,bed===null?0:bed);
      // The morning you actually get up ends the night. A shifted wake only counts when it still leaves 7 hours.
      let end=departure-30;
      if(rise!==null){const clipped=Math.min(end,rise);if((1440+clipped-start)/60>=7)end=clipped;}
      sleep=Math.max(0,Math.min(10,(1440+end-start)/60));
      sleepDetail={returned:returned===null?start:returned,departure,start,end,first,lastItem,stay:preferences.stay||'your stay',bedtime:preferences.usualBedtime,adjusted:preferences.jetlagAdjusted};
    }
    return {sleepDetail,level:LEVEL_GOALS[level]?level:'unsure',sleep:clamp(sleep/goals.sleep),move:clamp(move/goals.move),rec:clamp(rec/goals.rec),values:{sleep,move,rec},goals,breakdown};
  }
  function shortNight(sleep,goal){return sleep<.85*goal || (goal-sleep)*60>60+1e-7;}
  function clock(n){n=(n%1440+1440)%1440;return (Math.floor(n/60)%12||12)+':'+String(n%60).padStart(2,'0')+(n>=720?' PM':' AM');}
  function zh(){return typeof window!=='undefined'&&window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans';}
  function tx(s){return zh()?window.GoNowI18n.phrase(s):s;}
  function showClock(n){return zh()?window.GoNowI18n.time(n):clock(n);}
  function proposal(items,direction){
    const sorted=(items||[]).filter(i=>Number.isFinite(i.start)&&Number.isFinite(i.end)).sort((a,b)=>a.start-b.start);
    const item=direction==='earlier'?sorted.at(-1):sorted[0];
    if(!item||item.locked)return null;
    const start=item.start+(direction==='earlier'?-30:30),end=item.end+(direction==='earlier'?-30:30);
    if(start<0||end>1440||sorted.some(i=>i.id!==item.id&&start<i.end&&end>i.start))return null;
    return {id:item.id,start,end,title:item.title};
  }
  function freeGap(items){for(let start=600;start+30<=1200;start+=5)if(!(items||[]).some(i=>Number.isFinite(i.start)&&start<i.end&&start+30>i.start))return start;return null;}
  function zhLen(mins){var h=Math.floor(mins/60),m=mins%60;return m?h+' 小时 '+m+' 分':h+' 小时';}
  function sleepTime(h){const m=Math.round(h*60);return zh()?zhLen(m):Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')+' m';}
  function sleepGoal(h){return Number.isInteger(h)?h+' h':sleepTime(h);}
  let sequence=0;
  const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function summary(v){var m=Math.round(v.sleep*60);if(zh())return '睡眠 '+zhLen(m)+' · 运动 '+Math.round(v.move)+' 分钟'+(Math.round(v.rec)>0?' · 恢复 '+Math.round(v.rec)+' 分钟':'');return 'Sleep '+Math.floor(m/60)+'h'+String(m%60).padStart(2,'0')+' · Move '+Math.round(v.move)+' min'+(Math.round(v.rec)>0?' · Recover '+Math.round(v.rec)+' min':'');}
  // v2 rings card: one row per ring (label, big numeral, unit). Text reads exactly like summary().
  function summaryHTML(v){var m=Math.round(v.sleep*60);const row=(k,label,num,unit)=>'<span class="cv cv-'+k+'"><i>'+label+'</i> <span class="cv-num">'+(unit===true?num:'<b>'+num+'</b>'+(unit?' <small>'+unit+'</small>':''))+'</span></span>';
    function zhParts(mins){var h=Math.floor(mins/60),min=mins%60;return '<b>'+h+'</b><small>小时</small>'+(min?' <b>'+min+'</b><small>分</small>':'');}
    if(zh())return row('sleep','睡眠',zhParts(m),true)+'<span class="cv-sep"> · </span>'+row('move','运动','<b>'+Math.round(v.move)+'</b><small>分钟</small>',true)+(Math.round(v.rec)>0?'<span class="cv-sep"> · </span>'+row('rec','恢复','<b>'+Math.round(v.rec)+'</b><small>分钟</small>',true):'');
    return row('sleep','Sleep',Math.floor(m/60)+'h'+String(m%60).padStart(2,'0'),'')+'<span class="cv-sep"> · </span>'+row('move','Move',Math.round(v.move),'min')+(Math.round(v.rec)>0?'<span class="cv-sep"> · </span>'+row('rec','Recover',Math.round(v.rec),'min'):'');}
  function render(result,options){
    options=options||{};
    const id='ring-breakdown-'+(++sequence);
    const detail=result.sleepDetail;
    const fly=!!options.flyHome, compact=options.compact, keys=fly?['sleep']:['sleep','move','rec'];
    const sleepMins=Math.round(result.values.sleep*60);const duration=zh()?zhLen(sleepMins):Math.floor(sleepMins/60)+'h'+String(sleepMins%60).padStart(2,'0');
    const sleepText=detail?(zh()?'睡眠大约：'+window.GoNowI18n.timeRange(detail.start,detail.end)+'，含放松和准备的时间。':'Sleep estimate: '+clock(detail.start)+'–'+clock(detail.end)+', with time to wind down and get ready.'):(zh()?'睡眠估算留出了放松和准备的时间。':'Sleep estimate allows time to wind down and get ready.');
    const panel='<button type="button" data-testid="ring-breakdown-toggle" aria-expanded="false" aria-controls="'+id+'">'+(zh()?'怎么算的':'How we count')+'</button><div hidden id="'+id+'" data-testid="ring-breakdown">'+(fly?'':['Movement','Recovery'].map(group=>{const list=result.breakdown.filter(b=>b.group===group);const head=zh()?(group==='Movement'?'运动':'恢复'):group;return list.length?'<h4>'+head+'</h4><ul>'+list.map(b=>'<li>'+esc(zh()&&window.GoNowI18n.phrase?window.GoNowI18n.phrase(b.name):b.name)+' · '+(zh()?b.credited+' 分钟':b.credited+' min')+'</li>').join('')+'</ul>':'';}).join(''))+'<p>'+esc(sleepText)+'</p></div>';
    const advice=options.suppressAdvice?'':shortNight(result.values.sleep,result.goals.sleep)?'<p class="ring-encouragement">'+(zh()?(fly?'睡眠偏短 · 在航班上休息':'睡眠偏短 · '+duration):(fly?'Short night · Rest on your flight':'Short night · '+duration+' sleep'))+'</p>':!fly&&result.values.rec===0?'<p class="ring-encouragement rest-break">'+(zh()?'今天没有休息 · ':'No rest today · ')+'<button type="button" class="text-link rest-break-link" data-testid="ring-rest-break">'+(zh()?'加一段泳池休息':'Add a pool break')+'</button></p>':!fly&&result.move<1?'<p class="ring-encouragement">'+(zh()?'轻松的一天，散散步就够了。':'Easy day — a short walk is plenty.')+'</p>':'';
    const flightShown=zh()&&options.flightLabel&&window.GoNowI18n.phrase?window.GoNowI18n.phrase(options.flightLabel):(options.flightLabel||(zh()?'航班时间未设置':'Flight time not set'));
    const labels=zh()?{sleep:'睡眠',move:'运动',rec:'恢复'}:{sleep:'Sleep',move:'Movement',rec:'Recovery'};
    const unit=zh()?' 分钟':' min';
    const goalWord=zh()?'，目标 ':' planned, goal ';
    const aria=fly?(zh()?'睡眠 '+duration+' · '+(flightShown||'航班时间未设置'):'Sleep '+duration+' · '+(options.flightLabel||'Flight time not set')):keys.map(function(k){
      const value=k==='sleep'?sleepTime(result.values[k]):Math.round(result.values[k])+unit;
      const goal=k==='sleep'?sleepGoal(result.goals[k]):result.goals[k]+unit;
      const bed=k==='sleep'&&detail&&detail.bedtime?(zh()?'，通常'+showClock(minutes(detail.bedtime)):', usual bedtime '+clock(minutes(detail.bedtime))):'';
      return labels[k]+' '+value+goalWord+goal+bed;
    }).join(zh()?'，':', ');
    const rings=keys.map(function(k,i){return '<circle cx="50" cy="50" r="'+(44-i*11)+'" stroke="var(--soft)"/><circle class="ring-'+k+'" cx="50" cy="50" r="'+(44-i*11)+'" pathLength="100" stroke="var(--'+k+')" stroke-dasharray="'+(result[k]*100).toFixed(1)+' 100"/>';}).join('');
    const values=compact?(fly?(zh()?'睡眠 '+duration+' · '+esc(flightShown):'Sleep '+duration+' · '+esc(flightShown)):summaryHTML(result.values)):'<div class="ring-values">'+keys.map(function(k){return '<div class="ring-value ring-value-'+k+'"><strong>'+(k==='sleep'?sleepTime(result.values[k]):Math.round(result.values[k])+unit)+'</strong><span>'+labels[k]+'</span>'+(fly?'':'<small>'+(zh()?'目标 ':'goal ')+(k==='sleep'?sleepGoal(result.goals[k]):result.goals[k]+unit)+'</small>')+'</div>';}).join('')+'</div>';
    return '<figure class="wellness-rings'+(compact?' compact-rings':'')+'" data-testid="wellness-rings"><svg viewBox="0 0 100 100" role="img" aria-label="'+esc(aria)+'"><g transform="rotate(-90 50 50)" fill="none" stroke-width="7" stroke-linecap="round">'+rings+'</g></svg>'+(compact?'<span class="compact-values">'+values+'</span>':values)+(options.caption===false?'':'<figcaption>'+(zh()?'这是计划估算，不是医疗建议':tx('Plan estimates, not medical advice'))+'</figcaption>')+advice+panel+'</figure>';
  }
  if(root.document)root.document.addEventListener('click',e=>{const b=e.target.closest('[data-testid="ring-breakdown-toggle"]');if(!b)return;const open=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',String(open));root.document.getElementById(b.getAttribute('aria-controls')).hidden=!open;});
  root.GoNowRings={summary,LEVEL_GOALS,selectLevel,scoreDay,render,shortNight,proposal,freeGap,clock};
  if(typeof module!=='undefined')module.exports=root.GoNowRings;
})(typeof window==='undefined'?globalThis:window);
