(function() {
    'use strict';
  function travelIcon(t){ t=String(t||'').toLowerCase(); if(/uber|lyft|rideshare|taxi|ride/.test(t)) return ''+icon('transport')+''; if(/shuttle|bus|transit/.test(t)) return ''+icon('transport')+''; if(/walk/.test(t)) return ''+icon('who')+''; return ''+icon('transport')+''; }
    // Legacy pick IDs remain valid so saved builder keys never move.
    function isPickPlan(plan){return !!(plan&&(/^[a-z0-9-]+-picks-/.test(plan.id)||/^picks-/.test(plan.id)));}
    function isOahuPlan(plan){
        if(!plan)return false;
        if(plan.destinationId)return plan.destinationId==='oahu';
        if(plan.id==='oahu-demo-2026-11'||/^oahu-picks-/.test(plan.id))return true;
        // Before destination-aware IDs, only Oahu had a pick catalog.
        return !!(/^picks-/.test(plan.id)&&plan.days&&plan.days.some(function(d){return d.items.some(function(i){return !!i.pick;});}));
    }
    var KEY='gonow:', OLD_KEY='way'+'fare:';
    (function migrateKeys(){ try { var moves=[]; for(var i=0;i<localStorage.length;i++){ var k=localStorage.key(i); if(k&&k.indexOf(OLD_KEY)===0) moves.push(k); } moves.forEach(function(k){ var nk=KEY+k.slice(OLD_KEY.length); if(localStorage.getItem(nk)===null) localStorage.setItem(nk, localStorage.getItem(k)); localStorage.removeItem(k); }); } catch(e) {} })();
    var view=document.getElementById('view'), dialog=document.getElementById('sheet'), toastEl=document.getElementById('toast');
    function read(key, fallback) {
        try {
            return JSON.parse(localStorage.getItem(key))||fallback;
        } catch(e) {
            return fallback;
        }
    }
    function write(key, data) {
        if(state&&state.shared&&!/gonow:(rank|view)$/.test(key))return;
        try {
            localStorage.setItem(key, JSON.stringify(data));
        } catch(e) {
            toast(tx('Could not save on this device. Your plan is still open.'));
        }
    }
    function erase(key) {
        try {
            localStorage.removeItem(key);
        } catch(e) {}
    }
    var defaults= {
        track:'together', mode:'trip', localCity:'', localLength:'half', bedtime:'22:30', wake:'06:30', diet:[], dietNotes:'', dayPaces:{}, travelers:[], level:'unsure', activities:[], origin:'', destination:'', start:'', end:'', flexible:false, length:5, month:'', budget:null, includeFlights:true, covers:['flights','hotel','food','activities','transport'], completed:[], who:'', ages:[], adults:2, kids:0, styles:[], food:[], allergies:'', pace:'Moderate', mustdos:'', stay:''
    };
    function normalizeAnswers(a){
        a=a&&typeof a==='object'&&!Array.isArray(a)?a:{};
        if(window.GoNowFlights)window.GoNowFlights.migrate(a);
        Object.keys(a).forEach(function(k){if(/^ages?(?:band|range|choice)/i.test(k))delete a[k];});
        a.ages=Array.isArray(a.ages)?a.ages.map(function(x){
            return (typeof x==='number'||typeof x==='string')&&String(x).trim()!==''&&Number.isFinite(Number(x))&&Number(x)>=0&&Number(x)<=110?Number(x):'';
        }):[];
        if(a.track!=='each'&&a.track!=='together'){
            var people=a.travelers||[],first=(people[0]||{}).level||'unsure';
            var personal=people.some(function(t){return !!String(t.name||'').trim()&&!/^Traveler \d+$/.test(t.name)||!!t.level&&t.level!=='unsure'&&t.level!==first;});
            var records=read('gonow.checkin.v1',{});
            a.track=personal||Object.keys(records).some(function(date){return Object.keys(records[date]||{}).some(function(id){return /^traveler-[1-9]\d*$/.test(id)&&Object.keys(records[date][id]||{}).length>0;});})?'each':'together';
        }
        // Nov 21, 2026: "I'm not sure yet" (destination recommendations) was removed; the destination is always typed.
        delete a.unsure;
        a.picks=a.picks||{activities:[],restaurants:[]};
        window.GoNowDiet.migrate(a);
        a.mode=a.mode==='local'?'local':'trip';
        a.styles=window.GoNowStyles.normalize(a.styles);
        if(!a.level)a.level=({'Easy':'gentle','Moderate':'active','Full-on':'athlete'})[a.pace]||'unsure';
        a.pace=({gentle:'Easy',active:'Moderate',athlete:'Full-on',unsure:'Moderate'})[a.level]||'Moderate';
        return a;
    }
    var state= {
        screen:'start', answers:Object.assign({}, defaults, normalizeAnswers(read(KEY+'answers',{}))), plan:null, tab:'plan', edits: {}, packed: {}, packMeta: {}, hidePacked:false
    };
    if(!read(KEY+'answers',{}).covers&&state.answers.includeFlights===false)state.answers.covers=defaults.covers.filter(function(k){return k!=='flights';});
    var steps=['dates', 'flights', 'budget', 'who', 'ages', 'style'], extra=['food', 'pace', 'musts'];
    function questionPages(){return state.answers.mode==='local'?['style','food','pace']:steps.concat(extra);}
    var reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
    document.documentElement.classList.toggle('reduce-motion', reduceMotion.matches);
    reduceMotion.addEventListener('change', function(e){document.documentElement.classList.toggle('reduce-motion',e.matches);});
    var flipNext=false, openTile='day-0';
    var activeGeneration=0, toastTimer, undoPending=false;
    // Only web links reach href; javascript:, data: and other schemes become inert.
    function safeHref(u){u=String(u==null?'':u).trim();return /^https?:\/\//i.test(u)?u:'#';}
    function v2i(name,size,cls){return window.GoNowIcons?window.GoNowIcons.icon(name,size||16,cls):'';}
    function esc(s, keepEmoji) {
        var text=String(s==null?'':s);
        if(!keepEmoji)text=text.replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu,'');
        return text.replace(/[&<>"']/g, function(c) {
            return {
                '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
            }
            [c];
        });
    }
    function save() {
        normalizeAnswers(state.answers);
        if(state.shared)return;
        write(KEY+'answers', state.answers);
        if(state.plan&&state.tripId&&['plan','draft','food','pace','musts'].includes(state.screen)){var trips=readTrips(), trip=trips.find(function(t){return t.id===state.tripId;});if(trip){trip.answers=cloneData(state.answers);writeTrips(trips);}}
    }
    function monthName(m) {
        return new Date(2026, m-1, 1).toLocaleString('en', { month:'long' });
    }
    function announce(msg) {
        var live=document.getElementById('live');
        if(!live)return;
        var text=tx(msg);
        live.textContent='';
        setTimeout(function(){ live.textContent=text; }, 30);
    }
    function money(n) {
        if(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')return window.GoNowI18n.money(n);
        return'$'+Math.round(n).toLocaleString('en-US');
    }
    function btn(label, id, cls, attrs) {
        var text=typeof label==='string'&&label.indexOf('<')<0?tx(label):label;
        return'<button data-testid="'+id+'" '+(attrs||'')+' class="'+(cls||'')+'">'+text+'</button>';
    }
    function creditHTML(credit) {
        if(!credit) return '';
        var source=credit.source||'Pexels';
        return '<span class="image-label">'+icon('info')+' '+tx('Photo:')+' <span data-user-content><a href="'+esc(safeHref(credit.photoUrl))+'" target="_blank" rel="noopener">'+esc(credit.photographer)+'</a></span> / '+esc(source)+'</span>';
    }
    function photo(src, alt, cls, caption) {
        if(window.GoNowPlaceSource&&GoNowPlaceSource.photoSrc)src=GoNowPlaceSource.photoSrc(src);
        var eager=/hero-photo|banner-photo/.test(cls||'');
        var id=(src||'').split('/').pop().replace('.jpg', '');
        var credit=window.PHOTO_CREDITS.find(function(c) {
            return c.id===id;
        });
        return'<div class="photo '+(cls||'')+'"><img src="'+esc(src)+'" '+(eager?'loading="eager" fetchpriority="high"':'loading="lazy"')+' alt="'+esc(tx(credit?credit.alt:alt))+'">'+creditHTML(credit)+(caption||'')+'</div>';
    }
    function creditsScreen() {
        view.innerHTML='<div class="shell">'+heading('Photo credits', 'Any-city picks use Google Places photos (credited to each photographer), destination photos are from Pexels, and built-in activities use Wikimedia Commons.')+btn('← Back', 'credits-back', 'outline')+'<div class="credits-grid">'+window.PHOTO_CREDITS.map(function(c) {
            return'<article class="card credit-card" data-user-content>'+photo('images/'+c.id+'.jpg', c.alt)+'<h2>'+esc(c.alt)+'</h2><p>'+esc(c.photographer)+'</p><div class="row"><a href="'+esc(safeHref(c.photoUrl))+'" target="_blank" rel="noopener">'+(c.source||'Source')+' ↗</a><a href="'+esc(safeHref(c.licenseUrl))+'" target="_blank" rel="noopener">'+esc(c.license)+' ↗</a></div></article>';
        }).join('')+'</div></div>';
        on('credits-back', function() {
            go(state.creditsFrom||'start');
        });
    }
    function dateLabel(value, options) {
        if(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')return window.GoNowI18n.date(value, options||{month:'short', day:'numeric', year:'numeric'});
        return new Date(value+'T12:00:00').toLocaleDateString('en-US', options|| {
            month:'short', day:'numeric', year:'numeric'
        });
    }
    function planBanner(p) {
        var dest=Engine.matchDestination(state.answers.destination);
        p.meta=Engine.planMeta(p.start||p.days[0].date,p.end||p.days[p.days.length-1].date,p.days.length,state.answers);
        var image=dest.id==='custom'?'images/hero.jpg':'images/'+dest.id+'.jpg';
        var visual=state.answers.templateOahu&&dest.id==='oahu'?'':photo(image, p.title, 'banner-photo');
        if(visual){ var bid=image.split('/').pop().replace('.jpg',''); var bc=window.PHOTO_CREDITS.find(function(c){return c.id===bid;}); visual+='<div class="banner-credit">'+creditHTML(bc)+'</div>'; }
        return'<header class="plan-header">'+visual+'<div class="plan-title">'+(tripConfirmed(currentTrip())?'<div class="eyebrow">'+tx('YOUR NEXT CHAPTER, ALL PLANNED')+'</div>':'')+'<div class="plan-heading-row">'+heading(esc(tx(p.title)), '')+shareMenuHTML()+'</div><p class="muted plan-meta" data-testid="plan-meta">'+esc(p.meta)+(state.shared?'':' <button type="button" class="text-link" data-testid="trip-length">'+tx('Change dates')+'</button>')+'</p><form class="trip-length-form" data-testid="trip-length-form" hidden><label>'+tx('Start')+'<input type="date" name="start" value="'+esc(state.answers.start||p.start||'')+'" required></label><label>'+tx('End')+'<input type="date" name="end" value="'+esc(state.answers.end||p.end||'')+'" required></label><button class="outline" data-testid="trip-length-save">'+tx('Save')+'</button></form>'+stayLine(p)+'<small class="local-times" data-testid="time-diff">'+esc(timeDiffLine())+'</small>'+(flightEstimateLine()?'<small class="local-times" data-testid="flight-estimate">'+esc(flightEstimateLine())+'</small>':'')+originAsk()+hotelForm()+'<div class="draft-confirm-row plan-actions">'+planPrimaryHTML()+'</div>'+planLinksHTML()+'</div></header>';
    }
    function shareMenuHTML() {
        return '<div class="share-controls"><button type="button" data-testid="share-menu-toggle" aria-haspopup="menu" aria-expanded="false" aria-controls="plan-share-menu"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 16V3m-5 5 5-5 5 5M5 13v7h14v-7"/></svg>'+tx('Share')+'</button><div id="plan-share-menu" data-testid="share-menu" role="menu" aria-label="'+tx('Share')+'" hidden>'+[[tx('Print / Save as PDF'),'print-plan'],[tx('Copy as text'),'copy'],[tx('Share link'),'share-link'],[tx('Download calendar'),'download-ics'],[tx('Invite friends'),'invite-friends']].map(function(item){var wrapper=item[1]==='print-plan'?'print':item[1]==='share-link'?'share':'';return (wrapper?'<span data-testid="'+wrapper+'">':'')+btn(tx(item[0]),item[1],'','role="menuitem" tabindex="-1"')+(wrapper?'</span>':'');}).join('')+'</div></div>';
    }
    var shareMenuCleanup;
    function bindShareMenu() {
        if(shareMenuCleanup)shareMenuCleanup();
        var toggle=get('share-menu-toggle'), menu=get('share-menu');
        var items=Array.from(menu.querySelectorAll('[role="menuitem"]'));
        function close(){menu.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.focus({preventScroll:true});}
        function open(last){menu.hidden=false;toggle.setAttribute('aria-expanded','true');items[last?items.length-1:0].focus();}
        toggle.onclick=function(){if(menu.hidden)open();else close();};
        menu.addEventListener('click',function(e){if(e.target.closest('[role="menuitem"]'))close();},true);
        function outside(e){if(!menu.hidden&&!toggle.parentElement.contains(e.target))close();}
        function keys(e){
            if(!toggle.isConnected)return;
            if(e.target===toggle&&(e.key==='ArrowDown'||e.key==='ArrowUp')){e.preventDefault();open(e.key==='ArrowUp');return;}
            if(menu.hidden)return;
            if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return;}
            if(e.key==='Tab'){close();return;}
            var i=items.indexOf(document.activeElement);
            if(i<0)return;
            if(['ArrowDown','ArrowUp','Home','End'].indexOf(e.key)<0)return;
            e.preventDefault();
            items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:items.length-1))%items.length].focus();
        }
        document.addEventListener('click',outside);
        document.addEventListener('keydown',keys,true);
        shareMenuCleanup=function(){document.removeEventListener('click',outside);document.removeEventListener('keydown',keys,true);};
    }
    // One quiet hotel line; booking/editing the hotel lives in the ⋯ More sheet.
    function stayLine(p){var local=state.answers.mode==='local',unsure=!local&&state.answers.stayUnsure,find=!local?' · '+partnerLink('booking','',false,t('book.hotel'),'find-hotel'):'';var full=String(p.stay||''),bits=full.split(' · '),hotel=bits[0],addr=bits.slice(1).join(' · ');var shown=(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')?tx(hotel):full;var tip=(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')?'':(addr||full);var name=unsure?'':(state.shared?esc(shown):'<button type="button" class="text-link" data-testid="stay-edit"'+(tip?' title="'+esc(tip)+'"':'')+'>'+esc(shown)+'</button>');var aroundPlace=tx(window.GoNowJetlag.center(Engine.matchDestination(state.answers.destination)));var aroundNote=(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')?('暂时按'+aroundPlace+'来安排'):('Planning around '+aroundPlace+' for now');return '<p class="plan-stay">'+icon('hotel')+' '+(unsure?'<span data-testid="stay-later-note">'+aroundNote+'</span>':tx('Staying:')+' '+name)+find+'</p>';}
    function hotelForm(){if(state.answers.mode==='local')return '';return '<form class="trip-hotel-form" data-testid="trip-hotel-form" hidden><label>'+tx('Hotel name')+'<input data-testid="trip-hotel-name" value="'+esc(state.answers.stay)+'" required></label><button data-testid="trip-hotel-save">'+tx('Save')+'</button><button type="button" data-testid="trip-hotel-cancel">'+tx('Cancel')+'</button></form>';}
    function hotelControls(){if(state.answers.mode==='local')return '';return '<button type="button" data-testid="trip-add-hotel">'+(state.answers.stayUnsure||!state.answers.stay?t('book.addHotel'):t('book.editHotel'))+'</button>'+partnerLink('booking','',false,t('book.hotel'),'find-hotel');}
    // Secondary trip actions, one tap away: Edit picks (added by bindPlanPrep), answers, edits, tracking, hotel.
    // One primary action: Confirm plan on a draft, Trip prep once confirmed (none on a shared read-only view).
    function prepButtonText(n){return n?('Trip'+' prep · '+n+' left'):('Trip'+' prep · '+'All'+' set');}
    function planPrimaryHTML(){if(state.shared)return '';return tripConfirmed(currentTrip())?btn(prepButtonText(prepRemaining()),'trip-prep-button','prep-header'):'<span class="badge">'+tx('Draft')+'</span>'+btn(tx('Confirm plan'),'confirm-plan','primary');}
    function planLinksHTML(){
        var links=[];
        if(!state.shared&&(isPickPlan(state.plan)||curatedCatalog()))links.push(btn(tx('Edit picks'),'edit-picks','text-link'));
        links.push(btn(tx('Change my answers'),'change-answers','text-link'));
        links.push(btn(tx('Reset my edits'),'reset-edits','text-link'));
        return '<p class="plan-links" data-testid="plan-links">'+links.join('<span class="plan-link-sep" aria-hidden="true"> · </span>')+'</p>';
    }
    var planMoreCleanup;
    function bindPlanMore(){
        if(planMoreCleanup)planMoreCleanup();
        var toggle=get('plan-more'),menu=get('plan-more-menu');if(!toggle||!menu)return;
        function close(focus){menu.hidden=true;toggle.setAttribute('aria-expanded','false');if(focus)toggle.focus({preventScroll:true});}
        toggle.onclick=function(){if(menu.hidden){menu.hidden=false;toggle.setAttribute('aria-expanded','true');var first=menu.querySelector('button');if(first)first.focus({preventScroll:true});}else close(true);};
        menu.addEventListener('click',function(e){if(e.target.closest('button'))close(false);});
        function outside(e){if(!menu.hidden&&!toggle.parentElement.contains(e.target))close(false);}
        function keys(e){if(!toggle.isConnected||menu.hidden)return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close(true);}}
        document.addEventListener('click',outside);document.addEventListener('keydown',keys,true);
        planMoreCleanup=function(){document.removeEventListener('click',outside);document.removeEventListener('keydown',keys,true);};
    }
    function applyStay(){var name=state.answers.stayUnsure||!state.answers.stay?window.GoNowJetlag.center(Engine.matchDestination(state.answers.destination)):state.answers.stay;var old=state.plan.stay;state.plan.stay=name;window.DayBuilder.setStay(name);state.plan.days.forEach(function(d){if(!mergedPlan())d.items=window.DayBuilder.replanStay(d.items,old,name);d.items.forEach(function(it,i){['place','from','to','desc','title'].forEach(function(k){if(typeof it[k]==='string'&&old)it[k]=it[k].split(old).join(name);});if(it.kind==='stay')it.desc=name;if(i<d.items.length-1){var next=d.items[i+1];it.travelToNext='approx. '+window.DayBuilder.commuteMinutes(it.place||name,next.place||next.title)+' '+tx('min from')+' '+(it.kind==='stay'?name:it.place||it.title)+' '+tx('— confirm route');}});});}
    function closeHotelForm(restore){var form=get('trip-hotel-form');if(!form)return;var input=get('trip-hotel-name');if(restore&&input)input.value=input.dataset.original!=null?input.dataset.original:(state.answers.stay||'');form.hidden=true;var name=get('stay-edit');if(name)name.focus();}
    function bindHotel(){on('track-toggle',function(){state.answers.track=eachPerson()?'together':'each';checkinSelected={};save();rememberTrip();render();});on('stay-edit',function(){var form=get('trip-hotel-form');if(!form)return;var input=get('trip-hotel-name');form.hidden=false;if(input){input.dataset.original=state.answers.stay||'';input.value=input.dataset.original;input.focus();}});on('trip-hotel-cancel',function(){closeHotelForm(true);});on('trip-length',function(){var form=get('trip-length-form');if(form)form.hidden=!form.hidden;});var lengthForm=get('trip-length-form');if(lengthForm)lengthForm.onsubmit=function(e){e.preventDefault();resizeTrip(lengthForm.start.value,lengthForm.end.value);};var form=get('trip-hotel-form');if(form){form.onsubmit=function(e){e.preventDefault();var name=get('trip-hotel-name').value.trim();if(!name)return;state.answers.stay=name;state.answers.stayUnsure=false;state.answers.hotelEdited=true;applyStay();save();rememberTrip();write(KEY+'lastTrip',{answers:state.answers});render();};form.onkeydown=function(e){if(e.key==='Escape'){e.preventDefault();closeHotelForm(true);}};}}
    function shiftISO(iso,days){var d=new Date(iso+'T12:00:00Z');if(isNaN(d.getTime()))return iso;d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
    function resizeTrip(start,end){
        if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||end<start||!state.plan||!(state.plan.days||[]).length)return;
        var n=Math.round((new Date(end+'T12:00:00Z')-new Date(start+'T12:00:00Z'))/86400000)+1;
        if(n<1||n>21)return;
        var old=state.plan.days,dates=[];
        for(var i=0;i<n;i++)dates.push(shiftISO(start,i));
        var logistics=function(it){return it&&(it.kind==='flight'||it.kind==='travel'||it.kind==='stay'||it.flight||/check[- ]?in|check[- ]?out|airport|land at|\bhnl\b|depart/i.test(it.title||''));};
        // Keep the day's original identity so dive-day and Diamond Head rules follow the content, not the new calendar date.
        function carry(src){var day=cloneData(src);day.sourceDate=src.sourceDate||src.date;day.theme='';return day;}
        var first=carry(old[0]),last=carry(old[old.length-1]);
        first.items=(first.items||[]).filter(logistics);
        last.items=(last.items||[]).filter(logistics);
        var middle=old.slice(1,-1);
        var days=dates.map(function(date,i){
            if(n===1){var both=cloneData(first);both.date=date;both.items=first.items.concat(last.items.filter(function(it){return !first.items.some(function(have){return have.id&&have.id===it.id;});}));return both;}
            if(i===0){var arrive=cloneData(first);arrive.date=date;return arrive;}
            if(i===n-1){var home=cloneData(last);home.date=date;return home;}
            var src=middle[i-1];
            if(!src)return {date:date,theme:'',items:[],unscheduled:[]};
            var day=carry(src);day.date=date;return day;
        });
        if(!days.length)return;
        var planId=state.plan.id,key='gonow:daybuilder:'+planId,stored=read(key,null),nextStored=null;
        if(stored&&stored.days){
            nextStored={flightTime:stored.flightTime||'',days:{}};
            var oldDates=old.map(function(d){return d.date;});
            function copyDay(from,to){if(from&&to&&stored.days[from])nextStored.days[to]=cloneData(stored.days[from]);}
            if(n===1){copyDay(oldDates[0],dates[0]);}
            else {copyDay(oldDates[0],dates[0]);copyDay(oldDates[oldDates.length-1],dates[dates.length-1]);for(var m=0;m<n-2;m++)copyDay(oldDates[m+1],dates[m+1]);}
        }
        var prevPlan=state.plan,prevStart=state.answers.start,prevEnd=state.answers.end;
        try {
            state.plan=Object.assign({},state.plan,{days:days,start:start,end:end});
            state.answers.start=start;state.answers.end=end;
            if(window.DayBuilder&&DayBuilder.buildSuggested&&DayBuilder.reflow)days.forEach(function(day){DayBuilder.reflow(DayBuilder.buildSuggested(day.date));});
        } catch(err) {
            state.plan=prevPlan;state.answers.start=prevStart;state.answers.end=prevEnd;
            toast(tx('Those dates didn’t fit. Nothing was changed.'));
            return;
        }
        state.plan=prevPlan;
        state.plan.days=days;state.plan.start=start;state.plan.end=end;
        state.answers.start=start;state.answers.end=end;
        if(nextStored)write(key,nextStored);
        save();rememberTrip();render();
    }
    function planNotices(p) {
        var a=state.answers, html='';
        if(p.curatedMismatch)html+='<aside class="warning demo-notice" data-testid="curated-notice"><p>'+tx('Curated Oahu demo · not tailored to you')+'</p>'+btn('Use my answers instead', 'build-template', 'outline')+'</aside>';
        if(!a.personal&&!(a.picks&&a.picks.initialized))html+='<aside class="banner" data-testid="quick-notice">'+tx('Quick plan — answer 3 more questions to personalize')+' '+btn('Personalize my plan', 'personalize-plan', 'outline')+'</aside>';
        return html;
    }
    function heading(title, helper) {
        return'<h1 tabindex="-1" id="step-title">'+tx(title)+'</h1>'+(helper?'<p class="muted">'+tx(helper)+'</p>':'');
    }
    function subheading(title, helper) {
        return'<h2 class="tab-heading">'+tx(title)+'</h2>'+(helper?'<p class="muted">'+tx(helper)+'</p>':'');
    }
    function sources(urls) {
        if(!urls||!urls.length)return'';
        return'<span class="sources">'+tx('Sources:')+' '+urls.map(function(u, i) {
            var host;
            try {
                host=new URL(u).hostname.replace('www.', '');
            } catch(e) {
                host='Source';
            }
            return'<a href="'+esc(safeHref(u))+'" target="_blank" rel="noopener noreferrer" data-testid="source-'+i+'">'+esc(host)+' ↗</a>';
        }).join(' · ')+'</span>';
    }
    function toast(msg, undo) {
        clearTimeout(toastTimer);
        undoPending=!!undo;
        toastEl.innerHTML=esc(tx(msg))+(undo?' <button data-testid="undo" style="color:white;text-decoration:underline">'+tx('Undo')+'</button>':'');
        toastEl.setAttribute('data-testid','toast');
        toastEl.classList.toggle('plan-ready',msg==='Your plan is ready.');
        var ms=undo?8000:msg==='Your plan is ready.'?2500:3000;
        function hide() {
            toastEl.innerHTML='';
            toastEl.classList.remove('plan-ready');
            undoPending=false;
        }
        function arm() {
            clearTimeout(toastTimer);
            toastTimer=setTimeout(hide, ms);
        }
        if(undo) {
            toastEl.querySelector('button').onclick=function() {
                hide();
                undo();
            };
            toastEl.onmouseenter=toastEl.onfocusin=function(){ clearTimeout(toastTimer); };
            toastEl.onmouseleave=toastEl.onfocusout=arm;
        } else toastEl.onmouseenter=toastEl.onfocusin=toastEl.onmouseleave=toastEl.onfocusout=null;
        arm();
    }
    function showModal(title, body, buttons) {
        var previous=document.activeElement;
        var shownTitle=typeof title==='string'&&title.indexOf('<')<0?tx(title):title, shownBody=typeof body==='string'&&body.indexOf('<')<0?tx(body):body;
        dialog.innerHTML='<h2 id="dialog-title">'+shownTitle+'</h2><p>'+shownBody+'</p><div class="row">'+buttons.map(function(b, i) {
            return btn(b.text, 'modal-'+i, i===0?'primary':'outline');
        }).join('')+'</div>';
        dialog.onclose=function(){ if(previous&&previous.isConnected&&document.activeElement===document.body)previous.focus(); };
        dialog.showModal();
        buttons.forEach(function(b, i) {
            dialog.querySelector('[data-testid="modal-'+i+'"]').onclick=function() {
                dialog.close();
                if(b.action)b.action();
                if(previous&&previous.isConnected)previous.focus();
            };
        });
    }
    function go(screen, fromHistory) {
        if(screen==='prep'&&!tripConfirmed(currentTrip()))screen=state.plan?'plan':'home';
        if(voiceCleanup){voiceCleanup();voiceCleanup=null;}
        clearFeelVoices();
        if(!undoPending) {
            clearTimeout(toastTimer);
            toastEl.innerHTML='';
        }
        if(!state.shared&&!fromHistory&&screen!=='loading') {
            try {
                if(history.state&&history.state.screen===screen)history.replaceState({screen:screen}, '', '#'+screen);
                else history.pushState({screen:screen}, '', '#'+screen);
            } catch(e) {}
        }
        if(state.screen==='loading'&&screen!=='plan')activeGeneration++;
        if(screen!=='pace')state.paceEditing=false;
        state.screen=screen;
        save();
        render();
        flipNext=false;
        window.scrollTo(0, 0);
        var title=document.getElementById('step-title');
        if(title)title.focus( {
            preventScroll:true
        });
    }
    window.addEventListener('popstate', function(e) {
        var target=e.state&&e.state.screen;
        if(!target)target='home';
        if((target==='plan'||target==='draft'||target==='prep')&&!state.plan)target='home';
        if(state.screen==='loading')activeGeneration++;
        go(target, true);
    });
    function get(id) {
        return document.querySelector('[data-testid="'+id+'"]');
    }
    function on(id, fn, event) {
        var el=get(id);
        if(el)el.addEventListener(event||'click', fn);
    }
    function start() {
        var a=state.answers;
        if(state.fromHome)a.destination=window.GoNowPlaces.normalize(a.destination).name;
        var combinedMode=!state.fromHome||window.GoNowPlaces.isJunk(a.destination);
        view.innerHTML='<div class="shell"><div class="start-grid"><section class="intro"><div class="eyebrow">'+tx('MOVE YOUR WAY.')+'</div>'+heading('Come home better than you left.', 'Beautifully planned days that make room for movement, calm and sleep.')+'<div class="form-stack"><div>'+'<label class="field-label" for="to">'+tx('Where do you want to go?')+'</label><label class="destination-label"><input id="to" data-testid="start-to" placeholder="'+esc(tx('City, region or country'))+'" value="'+esc(a.destination)+'"></label><div class="error" id="dest-error" role="alert"></div>'+'</div><div><label class="'+(combinedMode?'field-label':'sr-only')+'" data-topic="origin" for="from">'+(combinedMode?tx('Flying from'):tx('Where are you flying from?'))+'</label><input id="from" data-testid="start-from" placeholder="'+esc(tx('City or airport code'))+'" value="'+esc(a.origin)+'" autocomplete="off"><small>'+tx('We use this to estimate flights.')+'</small><div class="error" id="origin-error" role="alert"></div></div>'+btn(tx('Next')+' <span aria-hidden="true">↗</span>', 'start-next', 'primary full')+'</div><div class="demo"><div class="eyebrow">'+tx('A LITTLE INSPIRATION')+'</div><strong>'+tx('Try the demo: Oahu, Nov 25–29')+'</strong><p>'+tx('Couple aged 18 & 19 · The Kahala Hotel & Resort')+'</p>'+btn('Open the Oahu sample ↗', 'demo-oahu', 'outline full')+'</div><p class="footer-note">'+tx('Free to use. Your answers stay on this device until you save.')+'</p></section>'+photo('images/hero.jpg', tx('A sunlit island coastline, an invitation to slow down'), 'hero-photo', '<div class="photo-caption"><span class="eyebrow" style="color:white">'+tx('YOUR NEXT CHAPTER')+'</span><strong>'+tx('Somewhere feels like you.')+'</strong><span>'+tx('We’ll help you find it.')+'</span></div>')+'</div><div class="start-footer"><span>'+icon('style')+' '+tx('Made for your kind of travel')+'</span><span>'+tx('Thoughtful plans, down to the little things')+'</span><span>'+tx('Always yours to change')+'</span></div></div>';
        var heroPhoto=view.querySelector('.hero-photo');if(heroPhoto)heroPhoto.remove();
        var startGrid=view.querySelector('.start-grid');if(startGrid)startGrid.classList.add('origin-question');
        var startEyebrow=view.querySelector('.intro .eyebrow');if(startEyebrow)startEyebrow.remove();
        var startHeading=view.querySelector('.intro h1');if(startHeading)startHeading.textContent=tx(combinedMode?'Plan your trip':'Where are you flying from?');
        var subtitle=view.querySelector('.intro h1 + p');if(subtitle)subtitle.remove();
        var startDemo=view.querySelector('.demo');if(startDemo)startDemo.remove();
        var startFooter=view.querySelector('.start-footer');if(startFooter)startFooter.remove();

        bindWellness();
        if(get('start-to'))setupVoice('start-to','start-');
        var destinationInput=get('start-to');if(destinationInput&&state.fromHome&&!window.GoNowPlaces.isJunk(a.destination)){var destBlock=destinationInput.closest('.form-stack>div');destBlock.innerHTML='<div class="origin-destination">'+tx('Trip to')+' '+esc(tx(a.destination))+' · '+btn('Edit destination','edit-destination','text-button')+'</div><div id="dest-error" class="error" role="alert"></div>';on('edit-destination',function(){go('home');});}
        on('start-from', function(e) {
            a.origin=e.target.value;
            save();
        }, 'input');
        on('start-to', function(e) {
            a.destination=e.target.value;
            save();
        }, 'input');
        on('start-next', function() {
            var valid=true;
            a.origin=window.GoNowPlaces.normalize(a.origin).name;
            a.destination=window.GoNowPlaces.normalize(a.destination).name;
            get('start-from').value=a.origin;
            if(get('start-to'))get('start-to').value=a.destination;
            ['origin','dest'].forEach(function(id){var error=document.getElementById(id+'-error');if(error)error.textContent='';});
            get('start-from').removeAttribute('aria-invalid');
            if(get('start-to'))get('start-to').removeAttribute('aria-invalid');
            save();
            if(window.GoNowPlaces.isJunk(a.origin)) {
                var originError=document.getElementById('origin-error');if(originError)originError.textContent=tx('Enter a city or airport code.');
                var fromField=get('start-from');if(fromField)fromField.setAttribute('aria-invalid', 'true');
                valid=false;
            }
            if(!a.destination.trim()) {
                var destMissing=document.getElementById('dest-error');if(destMissing)destMissing.textContent=tx('Add a city, region or country.');
                if(get('start-to'))get('start-to').setAttribute('aria-invalid', 'true');
                valid=false;
            } else if(window.GoNowPlaces.isJunk(a.destination)) {
                var destJunk=document.getElementById('dest-error');if(destJunk)destJunk.textContent=tx('Enter a city or airport code.');
                if(get('start-to'))get('start-to').setAttribute('aria-invalid', 'true');
                valid=false;
            }
            if(valid){flipNext=true;go('dates');}
        });
        on('demo-oahu', demo);
    }
    var openingDemo=false;
    function demo() {
        openingDemo=true;
        archiveTrip();
        erase('gonow:daybuilder:oahu-demo-2026-11');
        erase(KEY+'edits:oahu-demo-2026-11');
        erase(KEY+'packing:oahu-demo-2026-11');
        state.viewing='live';
        newTripFlow=false;
        state.tripId=null;
        state.answers=Object.assign( {}, defaults,  {
            level:state.answers.level, activities:state.answers.activities, origin:'Los Angeles (LAX)', destination:'Oahu', unsure:false, start:'2026-11-25', end:'2026-11-29', budget:6000, budgetChoice:'5000+', who:'couple', ages:[18, 19], styles:['hotel', 'scenic'], mustdos:'Diamond Head, Kualoa Ranch, intro dive, parasailing, birthday dinner 11/26 7:30 PM, Black Friday shopping', stay:'The Kahala Hotel & Resort', personal:true
        });
        save();
        generate();
    }
    var TRIPS='gonow:trips';
    // One-line reminder of the clock change, e.g. "Honolulu is 2 hrs behind LA". Unknown zones say nothing they cannot know.
    function destinationZone(){var known=Engine.matchDestination(state.answers.destination);return known&&known.tz||state.answers.destinationTz||(window.GoNowJetlag&&GoNowJetlag.zone?GoNowJetlag.zone(state.answers.destination):null);}
    // The profile's home city (if it maps to a known zone) wins over the trip's starting city.
    function homeBase(j){var hc='';try{hc=(localStorage.getItem(KEY+'home-city')||'').trim();}catch(e){}var tz=hc&&j.zone?j.zone(hc):null;if(!tz){var o=String(state.answers.origin||'').trim();if(!o||!j.zone(o))return null;return j.home(o);}var known=j.home(hc),matched=known.tz===tz&&(known.name!=='LA'||/los angeles|\blax\b|^la$/i.test(hc));return {tz:tz,name:matched?known.name:hc.split(',')[0].trim()};}
    // No origin and no home city: ask once in a single line instead of guessing Los Angeles.
    function knownHome(){var hc='';try{hc=(localStorage.getItem(KEY+'home-city')||'').trim();}catch(e){}return !!(hc||String(state.answers.origin||'').trim());}
    function originAsk(){if(state.shared||state.answers.mode==='local'||knownHome())return '';return '<form class="origin-ask" data-testid="origin-ask"><label>Where are you starting from?<input name="origin" data-testid="origin-ask-input" placeholder="Your home city" autocomplete="address-level2"></label><button type="submit" class="outline">'+tx('Save')+'</button></form>';}
    document.addEventListener('submit',function(e){var f=e.target.closest&&e.target.closest('[data-testid=origin-ask]');if(!f)return;e.preventDefault();var v=String(f.elements.origin.value||'').trim().slice(0,80);if(!v)return;state.answers.origin=v;var t=currentTrip();if(t&&t.answers){var list=readTrips();list.forEach(function(x){if(x.id===t.id){x.answers=Object.assign({},x.answers,{origin:v});}});writeTrips(list);}save();go(state.screen);});
    function timeDiffLine(){
        var tz=destinationZone(),j=window.GoNowJetlag;if(!tz||!j||state.answers.mode==='local')return 'Times shown are local';
        var h=homeBase(j);if(!h)return 'Times shown are local';var date=(state.plan&&state.plan.start)||state.answers.start||new Date().toISOString().slice(0,10),d=j.offset(date,tz)-j.offset(date,h.tz);
        var known=Engine.matchDestination(state.answers.destination),name=known.id==='oahu'?'Honolulu':known.id!=='custom'?known.name:String(state.answers.destination||'Your destination').split(',')[0].trim();
        var hrs=Math.abs(d)/60,text=(hrs%1?String(Math.round(hrs*10)/10):String(hrs))+(hrs===1?' hr':' hrs');
        if(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'){
            var place=window.GoNowI18n.phrase(name), home=window.GoNowI18n.phrase(h.name);
            if(!d)return '和'+home+'同一时间';
            return place+'比'+home+(d<0?'晚 ':'早 ')+(hrs%1?String(Math.round(hrs*10)/10):String(hrs))+' 小时';
        }
        if(!d)return 'Same time as '+h.name;
        return name+' is '+text+(d<0?' behind ':' ahead of ')+h.name;
    }
    function flightEstimateLine(){
        var j=window.GoNowJetlag,a=state.answers;if(!j||!j.flightEstimate||a.mode==='local'||!knownHome())return '';
        var date=(state.plan&&state.plan.start)||a.start||'2026-11-25',est=j.flightEstimate(a.origin||'',a.destination||'',date);
        if(!est)return '';
        var pretty=function(n){return (n%1?String(n):String(n))+(n===1?' hr':' hrs');};
        if(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')return '飞行时间 · 空中 '+(est.air%1?String(est.air):String(est.air))+' 小时 · 从出门到到达 '+(est.door%1?String(est.door):String(est.door))+' 小时';
        return 'Flight estimate · '+pretty(est.air)+' in the air · '+pretty(est.door)+' door to door';
    }
    function readTrips(){try{var list=JSON.parse(localStorage.getItem(TRIPS));return Array.isArray(list)?list.filter(function(t){return t&&typeof t==='object'&&typeof t.id==='string';}):[];}catch(e){return [];}}
    function writeTrips(list){var previous=readTrips();list.forEach(function(t){var old=previous.find(function(p){return p.id===t.id;});if(JSON.stringify(old)!==JSON.stringify(t))t.updatedAt=Date.now();});var data=JSON.stringify(list);try{localStorage.setItem(TRIPS,data);}catch(e){
        // Storage full: free the place cache, then retry once; tell the traveler if it still fails.
        if(window.GoNowPlaceSource)GoNowPlaceSource.prune(localStorage,true);try{localStorage.setItem(TRIPS,data);}catch(e2){if(typeof toast==='function')toast(tx('Couldn’t save: this browser’s storage is full'));return;}}try{if(window.goNowAccount)window.goNowAccount.write(list);}catch(e){}}
    function cloneData(value){return JSON.parse(JSON.stringify(value||null));}
    function prepTripKey(){return state.shared?'shared:'+state.plan.id+':'+location.hash:(state.tripId||state.plan.id);}
    function currentTrip(){return readTrips().find(function(t){return t.id===state.tripId;})||null;}
    function storedDraftExport(){
        if(!state.plan||!window.DayBuilder)return null;
        try{
            var raw=JSON.parse(localStorage.getItem('gonow:daybuilder:'+state.plan.id))||{};
            return window.DayBuilder.exportDays(raw.days||{}, raw.flightTime||'');
        }catch(e){return null;}
    }
    function draftDirty(){
        var trip=currentTrip();
        if(!trip||!trip.snapshot)return false;
        var builderSame=JSON.stringify(storedDraftExport())===JSON.stringify(trip.snapshot.builder||null);
        var editsSame=JSON.stringify(state.edits||{})===JSON.stringify(trip.snapshot.edits||{});
        return !(builderSame&&editsSame);
    }
    function weatherBlock(){
        var start=state.answers.start||(state.plan&&state.plan.start)||'';
        var inWindow=false;
        if(/^\d{4}-\d{2}-\d{2}$/.test(start)){
            var now=new Date(); now.setHours(12,0,0,0);
            var when=new Date(start+'T12:00:00');
            var ahead=(when-now)/86400000;
            inWindow=ahead>=-1&&ahead<=15;
        }
        var seasonal=(state.plan&&state.plan.weather&&state.plan.weather.text)||'Seasonal conditions were not researched for these dates.';
        if(!inWindow){
            return {kind:'seasonal', label:'Typical for the season, not a forecast.', text:seasonal};
        }
        return {kind:'forecast', label:'Live forecast when it loads.', text:''};
    }
    function tripConfirmed(trip){return !!(trip&&(trip.confirmed===true||trip.snapshot));}
    function confirmTrip(){
        rememberTrip();
        var list=readTrips(),trip=list.find(function(t){return t.id===state.tripId;});
        if(!trip)return;
        trip.confirmed=true;
        trip.snapshot={builder:window.DayBuilder?window.DayBuilder.exportState():null, edits:cloneData(state.edits), packed:cloneData(state.packed), at:new Date().toISOString(), weather:weatherBlock()};
        writeTrips(list);
        go('prep');
        announce(tx('Plan confirmed. Trip prep is ready.'));
    }
    function rememberTrip(){
        if(!state.plan||state.shared)return;
        var list=readTrips();
        var trip=list.find(function(t){return t.id===state.tripId;});
        if(!trip){
            state.tripId=state.tripId||'trip-'+Date.now().toString(36);
            trip={id:state.tripId, snapshot:null};
            list.unshift(trip);
        }
        trip.destination=state.answers.destination||state.plan.title;
        trip.start=state.answers.start||state.plan.start||'';
        trip.end=state.answers.end||state.plan.end||'';
        trip.title=state.plan.title;
        trip.plan=cloneData(state.plan);
        trip.timeZone=Engine.matchDestination(state.answers.destination).tz||'UTC';
        trip.prepLeft=prepRemaining();
        trip.planId=state.plan.id;
        trip.answers=cloneData(state.answers);
        writeTrips(list);write(KEY+'activeTrip',state.tripId);write(KEY+'activeTripView',state.viewing==='finished'?'finished':'plan');
    }
    function migrateLegacyTrip(){
        try {
        var answers=read(KEY+'answers', null);
        var last=read(KEY+'lastTrip', null);
        if(!answers||!answers.destination||state.shared)return;
        var list=readTrips();
        if(localStorage.getItem(TRIPS)!==null)return;
        list.push({id:'legacy-'+String(answers.destination).toLowerCase().replace(/\s+/g,'-'), legacy:true, destination:answers.destination, start:answers.start||'', end:answers.end||'', title:answers.destination, planId:(last&&last.id)||'', answers:answers, snapshot:last&&last.id?{builder:null,edits:read(KEY+'edits:'+last.id,{}),packed:read(KEY+'packing:'+last.id,{}),at:''}:null});
        writeTrips(list);
        state.tripId=list[0].id;
        } catch(e) {}
    }
    function archiveTrip(){
        if(!state.tripId||!state.plan||state.shared)return;
        var list=readTrips(),t=list.find(function(t){return t.id===state.tripId;});
        if(t){t.packed=cloneData(state.packed);if(state.viewing!=='finished'){t.draftEdits=cloneData(state.edits);t.builder=read('gonow:daybuilder:'+state.plan.id,{});}writeTrips(list);}
    }
    function openSaved(id, mode){
        archiveTrip();
        var trip=readTrips().find(function(t){return t.id===id;});
        if(!trip)return;
        if(trip.builder&&read(KEY+'activeTrip',null)!==id)write('gonow:daybuilder:'+trip.planId,trip.builder);
        if(trip.draftEdits&&read(KEY+'activeTrip',null)!==id)write(KEY+'edits:'+trip.planId,trip.draftEdits);
        if(trip.packed&&read(KEY+'activeTrip',null)!==id)write(KEY+'packing:'+trip.planId,trip.packed);
        state.tripId=id;write(KEY+'activeTrip',id);write(KEY+'activeTripView',mode==='finished'?'finished':'plan');
        state.answers=Object.assign({}, defaults, normalizeAnswers(trip.answers||{}));
        save();
        state.viewing=mode==='finished'?'finished':'live';
        if(mode==='finished'&&!trip.snapshot)return;
        // Picks plans have no legacy draft editor: a draft opens as the plan with Draft, Confirm and Edit picks.
        if(mode==='draft'&&isPickPlan(trip.plan))mode='plan';
        state.afterPlan=mode==='draft'?'draft':mode==='prep'&&tripConfirmed(trip)?'prep':'plan';
        if(trip.plan)showPlan(cloneData(trip.plan),true);else generate(true);
    }
    function wellnessPicker(){
        var a=state.answers;
        return '<fieldset data-topic="pace" data-testid="pace-picker"><legend>'+tx('What pace feels right for you?')+'</legend><p class="muted">'+tx('Change it any time.')+'</p><div class="pace-options">'+[['gentle','Gentle','Easy walks, stretching, yoga and meditation.'],['active','Active','Jogs, hikes and classes a few times a week.'],['athlete','Athlete','Long runs, rides and strength sessions.'],['unsure',"Not sure? We'll adjust",'We will start in the middle.']].map(function(o){return '<label class="pace-option"><input type="radio" name="wellness-level" data-testid="pace-option" data-value="'+o[0]+'" value="'+o[0]+'" '+(a.level===o[0]?'checked':'')+'><span><strong>'+tx(o[1])+'</strong><small>'+tx(o[2])+'</small></span></label>';}).join('')+'</div></fieldset><fieldset data-topic="activities"><legend>'+tx('What would you love to do?')+'</legend><div class="activity-chips">'+['Walking','Pilates','Yoga','Meditation','Running','Hiking','Cycling','Strength','Swimming'].map(function(name){return '<button type="button" data-testid="activity-chip" data-value="'+name.toLowerCase()+'" aria-pressed="'+(a.activities||[]).includes(name.toLowerCase())+'">'+tx(name)+'</button>';}).join('')+'</div></fieldset>';
    }
    function bindWellness(){
        view.querySelectorAll('[data-testid=pace-option]').forEach(function(el){el.onchange=function(){state.answers.level=el.value;save();};});
        view.querySelectorAll('[data-testid=activity-chip]').forEach(function(el){el.onclick=function(){var values=state.answers.activities||[];state.answers.activities=values.includes(el.dataset.value)?values.filter(function(v){return v!==el.dataset.value;}):values.concat(el.dataset.value);el.setAttribute('aria-pressed',String(state.answers.activities.includes(el.dataset.value)));save();};});
    }
    function modeSwitch(){
        return '<div class="mode-switch" role="radiogroup" aria-label="'+tx('Planning mode')+'" data-topic="mode" data-testid="mode-switch">'+[['trip',tx('Plan a trip')],['local',tx('Out in my city')]].map(function(o){var selected=state.answers.mode===o[0];return '<button type="button" role="radio" data-testid="mode-option" data-value="'+o[0]+'" aria-checked="'+selected+'" tabindex="'+(selected?'0':'-1')+'">'+tx(o[1])+'</button>';}).join('')+'</div>';
    }
    function localFields(){
        return '<p class="muted">'+tx('A healthy day or weekend out, close to home')+'</p><label class="field-label" data-topic="city" for="local-city">'+tx('Which city?')+'</label><label class="destination-label"><input id="local-city" data-testid="local-city" placeholder="'+esc(tx('City'))+'" required value="'+esc(state.answers.localCity)+'"></label><div id="local-city-error" role="alert"></div><fieldset data-topic="length" data-testid="local-length"><legend>'+tx('How long do you have?')+'</legend><div class="local-length-options">'+[['half',tx('Half day')],['full',tx('Full day')],['weekend','Weekend']].map(function(o){return '<label><input type="radio" name="local-length" data-value="'+o[0]+'" value="'+o[0]+'" '+(state.answers.localLength===o[0]?'checked':'')+'>'+tx(o[1])+'</label>';}).join('')+'</div></fieldset>'+btn('Start planning','local-start','primary');
    }
    function bindMode(){
        var options=Array.from(view.querySelectorAll('[data-testid=mode-option]'));
        options.forEach(function(b,i){b.onclick=function(){state.answers.mode=b.dataset.value;save();home();view.querySelector('[data-testid=mode-option][data-value="'+state.answers.mode+'"]').focus();};b.onkeydown=function(e){var next;if(['ArrowRight','ArrowDown'].includes(e.key))next=(i+1)%2;else if(['ArrowLeft','ArrowUp'].includes(e.key))next=(i+1)%2;else if(e.key==='Home')next=0;else if(e.key==='End')next=1;else return;e.preventDefault();options[next].click();};});
        if(state.answers.mode!=='local')return;
        on('local-city',function(e){state.answers.localCity=e.target.value;save();},'input');
        setupVoice('local-city','local-');
        view.querySelectorAll('input[name=local-length]').forEach(function(el){el.onchange=function(){state.answers.localLength=el.value;save();};});
        on('local-start',function(){var cityError=document.getElementById('local-city-error');if(!state.answers.localCity.trim()){if(cityError)cityError.textContent=tx('Please enter your city.');var cityField=get('local-city');if(cityField)cityField.focus();return;}go('style');});
    }
    function localPlan(){
        var plan=window.GoNowLocal.generate(state.answers,window.CATALOG);
        view.innerHTML='<section class="shell local-plan" data-testid="local-plan">'+heading('A little time for yourself.',esc(tx(plan.city)))+(plan.comingSoon?'<p data-testid="local-coming-soon">'+tx('Local plans for')+' '+esc(tx(plan.city))+' '+tx("are coming soon. Here's a starter day")+'</p>': '<p>'+tx('Ideas from our Oahu catalog. Check access and opening hours before you go.')+'</p>')+plan.days.map(function(day){return '<section>'+(plan.days.length===1?'':'<h2>'+tx('Day')+' '+day.day+'</h2>')+day.blocks.map(function(b){return '<article class="card" data-testid="local-block"><time>'+esc((function(t){var m=String(t).match(/^(\d{1,2}):(\d{2}) (AM|PM)$/);if(!(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'&&m))return t;var h=Number(m[1])%12;if(m[3]==='PM')h+=12;return window.GoNowI18n.time(h*60+Number(m[2]));})(b.time))+'</time><h3>'+esc(tx(b.title))+'</h3><p>'+esc(tx(b.note))+'</p>'+(b.kind==='meal'?dietTag(b):'')+(b.source==='catalog'?'<small data-testid="local-source">'+tx('From GoNow’s Oahu guide')+'</small>':'')+'</article>';}).join('')+'</section>';}).join('')+btn('Change plan','local-change','outline')+'</section>';
        on('local-change',function(){go('home');});
    }
    var newTripFlow=false;
    function dashboard(trips){
        var override=new URLSearchParams(location.search).get('today');
        function prepCount(t){
            var plan=t.plan||(t.planId==='oahu-demo-2026-11'?window.OAHU_SAMPLE:null);
            if(!plan)return 0;
            var previous={plan:state.plan,answers:state.answers,tripId:state.tripId,packed:state.packed,edits:state.edits,viewing:state.viewing};
            try{state.plan=plan;state.answers=Object.assign({},defaults,t.answers||{});state.tripId=t.id;state.packed=t.packed||{};state.edits=t.snapshot&&t.snapshot.edits||t.draftEdits||{};state.viewing=t.snapshot?'finished':'draft';return prepRemaining();}finally{Object.assign(state,previous);}
        }
        // One-line card meta: "Nov 25–29" (year only when it isn't this year); the status tag carries the countdown.
        function cardDates(t){
            if(!t.start)return tx('Dates not set');
            if(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')return window.GoNowI18n.dateRange(t.start, t.end||t.start);
            var a=new Date(t.start+'T12:00:00'),b=new Date((t.end||t.start)+'T12:00:00'),M=function(d){return d.toLocaleDateString('en-US',{month:'short'});},yr=b.getFullYear()!==new Date().getFullYear()?', '+b.getFullYear():'';
            return (t.end&&t.end!==t.start?(M(a)===M(b)&&a.getFullYear()===b.getFullYear()?M(a)+' '+a.getDate()+'–'+b.getDate():M(a)+' '+a.getDate()+(a.getFullYear()!==b.getFullYear()?', '+a.getFullYear():'')+' – '+M(b)+' '+b.getDate()):M(a)+' '+a.getDate())+yr;
        }
        function fullDates(t){if(!t.start)return tx('Dates not set');if(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')return window.GoNowI18n.date(t.start,{month:'long',day:'numeric',year:'numeric'})+(t.end&&t.end!==t.start?' – '+window.GoNowI18n.date(t.end,{month:'long',day:'numeric',year:'numeric'}):'');return dateLabel(t.start)+(t.end?' – '+dateLabel(t.end):'');}
        function placeTitle(value){
            return String(value||'').trim().replace(/[\p{L}\p{M}]+|[A-Za-z0-9]+/gu,function(word){
                if(/^[A-Z0-9]{2,4}$/.test(word))return word.toUpperCase();
                return word.charAt(0).toUpperCase()+word.slice(1).toLowerCase();
            })||tx('Trip');
        }
        function tripSubtitle(t){
            var a=t.answers||{},who={solo:'Solo',couple:'Couple',family:'Family',friends:'Friends',group:'Group'}[a.who]||'';
            var budget=Number(a.budget);
            var bits=[];
            if(who)bits.push(tx(who));
            if(budget>0)bits.push('$'+budget.toLocaleString('en-US'));
            return bits.join(' · ');
        }
        function zone(t){return t.timeZone||Engine.matchDestination(t.destination||'').tz||'UTC';}
        function todayBlock(t,status){
            if(status.kind!=='progress')return '';
            var plan=t.plan||(t.planId==='oahu-demo-2026-11'?window.OAHU_SAMPLE:null),day=plan&&plan.days.find(function(d){return d.date===status.today;});
            if(!day)return '';
            var parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:zone(t),hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(function(p){return [p.type,p.value];}));
            var minutes=window.GoNowDashboard.parseToday(override)?0:Number(parts.hour)*60+Number(parts.minute);
            var builder=t.builder||t.snapshot&&t.snapshot.builder;
            var ringDays=plan.days.map(function(d){var stored=builder&&builder.days&&builder.days[d.date];if(!stored)return d;return {date:d.date,items:window.DayBuilder.reflow(stored,{flightTime:builder&&builder.flightTime}).items};});
            var dayIndex=plan.days.findIndex(function(d){return d.date===day.date;}),todayItems=ringDays[dayIndex].items,nextDay=ringDays[dayIndex+1];
            var next=todayItems.find(function(it){var n=it.start==null?parseClock(it.time):it.start;return n!==null&&n>=minutes;});
            var savedPlan=state.plan,savedAnswers=state.answers;state.plan=plan;state.answers=t.answers;
            var values=dayRingContext(day,todayItems,nextDay&&nextDay.items,ringDays).ringResult.values;var rings=window.GoNowRings.summary(values);state.plan=savedPlan;state.answers=savedAnswers;
            var when=next?(next.start==null?next.time:(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?window.GoNowI18n.time(next.start):window.DayBuilder.clock(next.start))):'';
            var zhNow=window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans';
            return '<section class="card today-block" data-testid="today-block"><h2>'+tx('Today')+'</h2><p>'+esc(zhNow?window.GoNowI18n.date(day.date):dateLabel(day.date))+' · '+esc(tx(day.theme||day.title||('Your'+' day')))+'</p><p>'+esc(tx(rings))+'</p><p>'+esc(next?(zhNow?tx('Coming up'):'Next')+' · '+when+' · '+(zhNow?tx(next.title):next.title):tx('No more scheduled activities today'))+'</p><button data-open-trip="'+esc(t.id)+'" data-today="'+day.date+'">'+tx('Open today')+'</button></section>';
        }
        var titleCounts={};
        trips.forEach(function(t){var key=placeTitle(t.destination||t.title)+'|'+cardDates(t);titleCounts[key]=(titleCounts[key]||0)+1;});
        var titleSeen={};
        view.innerHTML='<div class="shell dashboard" data-testid="dashboard"><h1>'+tx('Your trips')+'</h1>'+btn('+ New trip','new-trip','primary')+trips.map(function(t){return todayBlock(t,window.GoNowDashboard.status(t,{today:override,timeZone:zone(t)}));}).join('')+'<div class="dashboard-grid">'+trips.map(function(t){var status=window.GoNowDashboard.status(t,{today:override,timeZone:zone(t)}),left=prepCount(t);var base=placeTitle(t.destination||t.title),key=base+'|'+cardDates(t),name=tx(base);if(titleCounts[key]>1){titleSeen[key]=(titleSeen[key]||0)+1;if(titleSeen[key]>1)name=name+' · '+titleSeen[key];}var sub=tripSubtitle(t);return '<article class="card trip-card" data-testid="trip-card" data-trip="'+esc(t.id)+'"><h2><button class="trip-title" data-open-trip="'+esc(t.id)+'">'+esc(name)+'</button></h2><div class="trip-meta" data-testid="trip-meta"><span class="trip-dates" aria-hidden="true">'+esc(cardDates(t))+'</span><span class="sr-only">'+esc(fullDates(t))+'</span><span class="badge" data-testid="trip-status">'+esc(tx(status.label))+'</span></div>'+(sub?'<p class="trip-sub" data-testid="trip-sub">'+esc(sub)+'</p>':'')+'<div class="trip-card-actions">'+(tripConfirmed(t)?btn(prepButtonText(left),'card-trip-prep','outline','data-trip="'+esc(t.id)+'"'):btn('Continue planning','card-continue','outline','data-trip="'+esc(t.id)+'"'))+'<div class="trip-menu"><button type="button" data-trip-more aria-expanded="false" aria-label="'+esc(tx('More options')+' · '+name)+'">'+v2i('more',20)+'</button><div hidden>'+btn('Edit draft','edit-draft','outline','data-trip="'+esc(t.id)+'"')+btn('Delete','delete-trip','outline','data-trip="'+esc(t.id)+'"')+'</div></div></div></article>';}).join('')+'</div></div>';
        view.querySelectorAll('[data-trip-more]').forEach(function(b){b.onclick=function(){var open=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',String(open));b.nextElementSibling.hidden=!open;};});
        on('new-trip',function(){archiveTrip();newTripFlow=true;state.tripId=null;state.plan=null;state.answers=Object.assign({},defaults,{level:state.answers.level,activities:(state.answers.activities||[]).slice()});home();});
        function open(id){var t=trips.find(function(t){return t.id===id;});newTripFlow=false;openSaved(id,t.snapshot?'plan':'draft');}
        view.querySelectorAll('[data-open-trip]').forEach(function(b){b.onclick=function(){open(b.dataset.openTrip);if(b.dataset.today&&window.DayBuilder)window.DayBuilder.selectDay(b.dataset.today,false);};});
        view.querySelectorAll('[data-testid=view-finished]').forEach(function(b){b.onclick=function(){var t=trips.find(function(t){return t.id===b.dataset.trip;});newTripFlow=false;openSaved(t.id,t.snapshot?'finished':'draft');};});
        view.querySelectorAll('[data-testid=card-trip-prep]').forEach(function(b){b.onclick=function(){newTripFlow=false;openSaved(b.dataset.trip,'prep');};});
        view.querySelectorAll('[data-testid=edit-draft],[data-testid=card-continue]').forEach(function(b){b.onclick=function(){newTripFlow=false;openSaved(b.dataset.trip,'draft');};});
        view.querySelectorAll('[data-testid=delete-trip]').forEach(function(b){b.onclick=function(){var t=trips.find(function(t){return t.id===b.dataset.trip;}),dialog=document.createElement('dialog');dialog.setAttribute('role','alertdialog');dialog.setAttribute('aria-labelledby','delete-trip-title');dialog.innerHTML='<h2 id="delete-trip-title">'+tx('Delete'+' your '+(t.destination||t.title||'')+' trip?')+'</h2><p>'+(function(){var acct=window.goNowAccount,g=acct&&acct.groupFor&&acct.groupFor(t.id);return tx(g&&acct.user&&g.ownerId===acct.user.uid?'This removes it from this device and ends sharing for everyone in the group.':'This removes it from this device.');})()+'</p><button data-cancel>'+tx('Cancel')+'</button><button data-delete>'+tx('Delete')+'</button>';document.body.append(dialog);function close(){dialog.close();dialog.remove();if(b.isConnected)b.focus();}dialog.querySelector('[data-cancel]').onclick=close;dialog.oncancel=function(e){e.preventDefault();close();};dialog.querySelector('[data-delete]').onclick=function(){if(window.goNowAccount&&window.goNowAccount.stopSharing)window.goNowAccount.stopSharing(t.id).catch(function(){});if(window.goNowAccount&&window.goNowAccount.remove)window.goNowAccount.remove(t.id);var remaining=readTrips().filter(function(x){return x.id!==t.id;});writeTrips(remaining);var records=read('gonow.prep.v1',{});delete records[t.id];write('gonow.prep.v1',records);if(!remaining.some(function(x){return x.planId===t.planId;})&&t.planId){['daybuilder:','edits:','packing:','packing-meta:'].forEach(function(key){erase(KEY+key+t.planId);});}if(state.tripId===t.id){state.tripId=null;state.plan=null;state.answers=Object.assign({},defaults);erase(KEY+'activeTrip');}erase(KEY+'answers');erase(KEY+'lastTrip');close();home();var target=view.querySelector('h1');if(target){target.tabIndex=-1;target.focus();}};dialog.showModal();dialog.querySelector('[data-cancel]').focus();};});
    }
    function home(){
        archiveTrip();
        migrateLegacyTrip();
        var trips=readTrips();
        if(trips.length&&!newTripFlow){dashboard(trips);return;}
        view.innerHTML='<div class="shell home-screen" data-testid="home-screen"><div class="wellness-hero"><section class="intro"><p class="eyebrow">'+tx('WELLNESS IS THE NEW LUXURY')+'</p>'+heading(tx('Come home better than you left.'),tx('Beautifully planned days that make room for movement, calm and sleep.'))+photo('images/activity-lanikai.jpg',tx('Morning light on the coast'),'hero-photo home-banner')+modeSwitch()+wellnessPicker()+(state.answers.mode==='local'?localFields():'<label class="field-label" data-topic="destination" for="home-destination">'+tx('Where would you like to go?')+'</label><label class="destination-label"><input id="home-destination" data-testid="home-destination" placeholder="'+esc(tx('City, region or country'))+'" value="'+esc(state.answers.destination)+'"></label><p id="home-dest-error" class="error" role="alert"></p>'+'<div class="row">'+btn('Start planning','start-new-trip','primary')+'</div>')+'<p data-testid="storage-note" class="footer-note"><span data-save-summary="home">'+tx('Saved on this device. Sign in to sync.')+'</span></p></section>'+''+'</div>'+(trips.length?btn('← Your trips','back-dashboard','outline'):'<p class="muted">'+tx('First visit — no saved trips yet.')+'</p>')+'<div class="demo"><strong>'+tx('A little inspiration: Oahu')+'</strong><p>'+tx('Nov 25–29 · couple, ages 18 and 19.')+'</p>'+btn('Open the Oahu sample ↗','demo-oahu','outline')+'</div></div>';
        on('back-dashboard',function(){newTripFlow=false;home();});
        bindWellness();
        bindMode();
        on('home-destination',function(e){state.answers.destination=e.target.value;save();},'input');
        if(get('home-destination'))setupVoice('home-destination','home-');
        function startFromHome(){state.tripId=null;state.viewing='live';state.fromHome=true;go('start');}
        on('start-new-trip',function(){var destError=document.getElementById('home-dest-error');if(!state.answers.destination.trim()){if(destError)destError.textContent=tx('Add a city, region or country.');var destField=get('home-destination');if(destField)destField.focus();return;}if(window.GoNowPlaces.isJunk(state.answers.destination)){if(destError)destError.textContent=tx('Enter a city or airport code.');var badDest=get('home-destination');if(badDest)badDest.setAttribute('aria-invalid','true');return;}state.answers.destination=window.GoNowPlaces.normalize(state.answers.destination).name;get('home-destination').value=state.answers.destination;save();startFromHome();});
        on('demo-oahu', demo);
    }
    var citySnapshotCatalog=null,citySnapDest='',citySnapPending=null,libraryOpen=new Set();
    function libraryNameKey(value){
        return String(value||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
            .normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s*\([^)]*\)\s*/g,' ')
            .replace(/[^a-z0-9]+/g,' ').trim();
    }
    function libraryHas(entries,item){
        var id=item.sourceId||item.id,key=libraryNameKey(item.title||item.name);
        return entries.some(function(e){return e.id===item.id||(id&&(e.id===id||e.sourceId===id))||(key&&libraryNameKey(e.title)===key);});
    }
    function libraryRank(entry,q){
        if(!q)return 0;
        var title=String(entry.title||'').toLowerCase(),place=String(entry.place||'').toLowerCase();
        var rest=[entry.desc,entry.intro,(Array.isArray(entry.tags)?entry.tags.join(' '):entry.tags),entry.kind,entry.category,entry.type].join(' ').toLowerCase();
        if(title.indexOf(q)>=0)return 3;
        if(place.indexOf(q)>=0)return 2;
        if(rest.indexOf(q)>=0)return 1;
        return 0;
    }
    function libraryMeta(entry){
        var bits=[],place=String(entry.place||'').trim(),cat=String(entry.category||entry.type||'').trim();
        if(!cat&&entry.kind&&entry.kind!=='activity')cat=entry.kind;
        if(place)bits.push(place);
        if(cat&&cat.toLowerCase()!==place.toLowerCase())bits.push(cat);
        return bits.join(' · ');
    }
    function resetCitySnapshot(){
        var dest=String((state.answers&&state.answers.destination)||'');
        if(citySnapDest!==dest){citySnapDest=dest;citySnapshotCatalog=null;citySnapPending=null;}
        return dest;
    }
    function ensureCitySnapshot(){
        var dest=resetCitySnapshot();
        if(!dest||!window.GoNowPlaceSource||curatedCatalog())return Promise.resolve(null);
        if(citySnapshotCatalog)return Promise.resolve(citySnapshotCatalog);
        if(citySnapPending)return citySnapPending;
        var src=nearbySource;
        if(!src){
            try{src=makeSource();nearbySource=src;}catch(err){return Promise.resolve(null);}
        }
        citySnapPending=src.snapshot(dest).then(function(catalog){
            if(citySnapDest!==dest)return null;
            citySnapshotCatalog=catalog||null;
            return citySnapshotCatalog;
        }).catch(function(){return null;}).finally(function(){citySnapPending=null;});
        return citySnapPending;
    }
    function libraryEntries(){
        resetCitySnapshot();
        var entries=[];
        var ages=(Array.isArray(state.answers.ages)?state.answers.ages:[]).filter(function(x){return (typeof x==='number'||typeof x==='string')&&String(x).trim()!==''&&Number.isFinite(Number(x))&&Number(x)>=0&&Number(x)<=110;}).map(Number);
        function rule(text, extra){return Object.assign({text:text, source:'', url:'', unconfirmed:false, optional:false, minAge:0}, extra||{});}
        if(window.DayBuilder&&state.plan&&state.plan.id==='oahu-demo-2026-11'){
            window.DayBuilder.trayItems().forEach(function(item){
                var rules=[];
                if(item.id==='chest-bar'||(item.tags||[]).indexOf('alcohol')>=0){
                    rules.push(rule('Alcohol service is 21+ in the United States. This stop is the drinks, so the age rule applies to the whole add.', {minAge:21, source:'23 U.S.C. § 158, national minimum drinking age', url:'https://www.law.cornell.edu/uscode/text/23/158'}));
                }
                if(item.id==='chest-0'){
                    rules.push(rule('The intro dive says no certification is required. Medical fitness is unconfirmed here.', {unconfirmed:true, source:'Dive Oʻahu', url:'https://www.diveoahu.com/tours-charters'}));
                }
                if(item.id==='chest-1'){
                    rules.push(rule('Operator age and weight limits are unconfirmed in our sources. Check with the operator.', {unconfirmed:true, source:'X-Treme Parasail', url:'https://www.xtremeparasail.com/parasailing'}));
                }
                if(/Diamond Head/.test(item.title)){
                    rules.push(rule('A reservation is required. No age minimum is stated for this party.', {source:'Diamond Head State Monument', url:'https://dlnr.hawaii.gov/dsp/parks/oahu/diamond-head-state-monument/'}));
                }
                if(/Pillbox|Lanikai/.test(item.title)){
                    rules.push(rule('The ridge is steep and can be slippery. No minimum age is stated in our source.', {unconfirmed:true, source:'Lanikai beach notes', url:'https://loveoahu.org/beaches/lanikai-beach/'}));
                }
                entries.push({id:item.id, chestId:item.id, kind:item.kind, desc:item.desc, tags:item.tags, title:item.title, place:item.place, duration:item.duration, estimate:true, sourceId:item.sourceId, rules:rules});
            });
            entries.push({id:'opt-dinner', kind:'meal', title:'Hotel dinner with optional drinks', place:'Kahala', duration:90, estimate:true, rules:[rule('Alcohol is 21+. The dinner itself is still available without it.', {optional:true, minAge:21, source:'23 U.S.C. § 158, national minimum drinking age', url:'https://www.law.cornell.edu/uscode/text/23/158'})]});
        }
        var dest=Engine.matchDestination(state.answers.destination||'');
        if(dest&&dest.activities){
            Object.keys(dest.activities).forEach(function(style){
                (dest.activities[style]||[]).forEach(function(title){
                    var item={kind:style==='food'?'meal':'activity', id:'cat-'+dest.id+'-'+title.toLowerCase().replace(/[^a-z0-9]+/g,'-'), title:title, place:dest.name, duration:90, estimate:true, category:style, rules:[rule('Requirements for this catalog idea are unconfirmed. It is not a checked operator.', {unconfirmed:true, source:'GoNow destination catalog'})]};
                    if(libraryHas(entries,item))return;
                    entries.push(item);
                });
            });
        }
        function pushPlace(place,kind){
            if(!place)return;
            var item={id:place.id,sourceId:place.id,title:place.name,kind:kind,place:place.area,duration:place.duration,desc:place.intro,category:place.category||place.type,type:place.type,tags:place.tags,closed:place.closed,hours:place.hours,rules:place.minAge?[rule('Minimum age '+place.minAge,{minAge:place.minAge})]:[]};
            if(libraryHas(entries,item))return;
            entries.push(item);
            if(place.photo)ITEM_PHOTOS[place.id]=place.photo;
        }
        if(state.plan&&isPickPlan(state.plan)&&pickCatalog()){
            var picked=pickCatalog();
            (picked.activities||[]).forEach(function(i){pushPlace(i,'activity');});
            (picked.restaurants||[]).forEach(function(i){pushPlace(i,'meal');});
        }
        if(citySnapshotCatalog&&!curatedCatalog()){
            (citySnapshotCatalog.activities||[]).forEach(function(i){pushPlace(i,'activity');});
            (citySnapshotCatalog.restaurants||[]).forEach(function(i){pushPlace(i,'meal');});
        }
        if(window.DayBuilder)window.DayBuilder.draftItems().forEach(function(item){
            var source=item.sourceId||item.id;
            if(libraryHas(entries,{id:'draft-'+source,sourceId:source,title:item.title}))return;
            entries.push({id:'draft-'+source, sourceId:source, kind:item.kind, desc:item.desc, tags:item.tags, title:item.title, place:item.place, duration:item.duration, estimate:item.estimate, rules:[]});
        });
        entries.forEach(function(entry){
            if(window.DayBuilder&&window.DayBuilder.operatingRules)Object.assign(entry,window.DayBuilder.operatingRules(entry));
            var blocked=null;
            (entry.rules||[]).forEach(function(r){
                if(r.optional||r.unconfirmed)return;
                if(r.minAge&&!ages.length){r.unconfirmed=true; r.text+=' Party ages are not entered, so this is not confirmed.'; return;}
                if(r.minAge&&ages.some(function(age){return age<r.minAge;}))blocked='Your party includes age '+ages.filter(function(age){return age<r.minAge;}).join(' and ')+'. '+r.text;
            });
            entry.blocked=blocked;
        });
        return entries;
    }
    function restrictionHTML(entry){
        return (entry.rules||[]).map(function(r){
            var tag=r.unconfirmed?'Unconfirmed':(r.optional?'Optional — does not block this outing':(entry.blocked?'Not a match':'Requirement'));
            return '<p class="library-rule" data-testid="activity-restriction"><strong>'+esc(tag)+'.</strong> '+esc(r.text)+(r.url?' <a href="'+esc(safeHref(r.url))+'" target="_blank" rel="noopener">'+esc(r.source||'Source')+'</a>':(r.source?' <span>'+esc(r.source)+'</span>':''))+'</p>';
        }).join('');
    }
    function bindLibrary(aside){
        if(aside.dataset.bound)return;
        aside.dataset.bound='1';
        aside.addEventListener('input', function(e){if(e.target&&e.target.dataset.testid==='activity-search')renderLibraryResults(aside, e.target.value);});
        aside.addEventListener('click', function(e){
            var row=e.target.closest('[data-testid=activity-result]');
            if(row&&!e.target.closest('select,input,textarea,a,details,summary,.library-actions,.library-form label,[data-testid=activity-add],[data-testid=activity-add-again],[data-testid=activity-edit-time],[data-testid=activity-time-choice],[data-time-choices]')){
                var openId=row.dataset.id;
                if(libraryOpen.has(openId))libraryOpen.delete(openId);else libraryOpen.add(openId);
                renderLibraryResults(aside, (aside.querySelector('[data-testid=activity-search]')||{}).value);
                var next=Array.from(aside.querySelectorAll('[data-testid=activity-result]')).find(function(el){return el.dataset.id===openId;});
                if(next&&libraryOpen.has(openId)){
                    var day=next.querySelector('[data-testid=activity-day]');
                    if(day)day.focus();
                }
                return;
            }
            var edit=e.target.closest('[data-testid=activity-edit-time], [data-testid=activity-time-choice]');
            if(edit){
                var timeCard=edit.closest('[data-testid=activity-result]');
                if(edit.dataset.testid==='activity-time-choice'){
                    window.DayBuilder.openTime(edit.dataset.date, edit.dataset.instance); return;
                }
                var timeEntry=libraryEntries().find(function(item){return item.id===timeCard.dataset.id;});
                var instances=window.DayBuilder.timeInstances(timeEntry.sourceId||timeEntry.id);
                if(instances.length===1)window.DayBuilder.openTime(instances[0].date,instances[0].id);
                else timeCard.querySelector('[data-time-choices]').innerHTML='<p>'+tx('Choose a time:')+'</p>'+instances.map(function(i){return '<button type="button" data-testid="activity-time-choice" data-date="'+esc(i.date)+'" data-instance="'+esc(i.id)+'">'+esc(dateLabel(i.date))+' · '+esc(i.time)+'</button>';}).join('');
                return;
            }
            var add=e.target.closest('[data-testid=activity-add], [data-testid=activity-add-again]');
            if(!add||add.disabled)return;
            var card=add.closest('[data-testid=activity-result]');
            var entry=libraryEntries().find(function(item){return item.id===card.dataset.id;});
            if(!entry||entry.blocked)return;
            var day=card.querySelector('[data-testid=activity-day]').value;
            var result=window.DayBuilder.addToDay(day, {origin:card,chestId:entry.chestId, sourceId:entry.sourceId||entry.id, title:entry.title, place:entry.place, duration:entry.duration, time:card.querySelector('[data-testid=activity-add-time]').value, closed:entry.closed, hours:entry.hours, rules:entry.rules, tags:entry.tags});
            // Successful adds repaint results; write feedback into the current row.
            var noteCard=Array.from(aside.querySelectorAll('[data-testid=activity-result]')).find(function(row){return row.dataset.id===entry.id;})||card;
            var note=noteCard.querySelector('[data-testid=activity-add-note]');
            if(note){note.textContent=result&&result.ok?tx('Added · booking still needed'):(result&&result.reason)||tx('Could not add');var blocked=document.querySelector('[data-testid=blocked-message]');if(result&&!result.ok&&blocked)note.replaceChildren(blocked);}
        });
        aside.addEventListener('dragstart', function(e){
            var card=e.target.closest('[data-testid=activity-result]');
            if(!card||card.draggable===false){e.preventDefault();return;}
            e.dataTransfer.setData('text/gonow-activity', card.dataset.id);
        });

    }
    function renderLibraryResults(aside, query){
        var q=String(query||'').trim().toLowerCase();
        var all=window.GoNowDiet.rank(libraryEntries(),state.answers);
        var list=all.map(function(entry,index){return {entry:entry,index:index,rank:libraryRank(entry,q)};}).filter(function(row){return q&&row.rank>0;}).sort(function(a,b){return b.rank-a.rank||a.index-b.index;}).map(function(row){return row.entry;});
        var days=state.plan?state.plan.days:[];
        var dayOpts=days.map(function(d){return '<option value="'+esc(d.date)+'">'+esc(dateLabel(d.date))+'</option>';}).join('');
        var host=aside.querySelector('[data-testid=activity-results]');
        if(!q){host.innerHTML='';return;}
        if(!list.length){
            host.innerHTML='<p data-testid="activity-no-results">'+tx('No places found')+'</p>';
            return;
        }
        host.innerHTML=list.map(function(entry){
            var photoSrc=entry.sourceId&&ITEM_PHOTOS[entry.sourceId];
            var img=photoSrc?photo(photoSrc, entry.title, 'library-photo'):'<p class="activity-fallback">'+icon('info')+' '+esc(entry.title)+' in '+esc(entry.place)+'. No verified activity photo.</p>';
            var trayTitles={
                'Royal Hawaiian Center & International Market Place':'Waikiki shopping',
                'Kahala Beach “Jennie” palms — sunset photos':'Kahala sunset photos',
                'Waikiki Beach sunset with Diamond Head':'Waikiki sunset',
                'Lanikai Pillbox (Kaʻiwa Ridge) sunrise':'Lanikai Pillbox sunrise',
                'Hotel dinner with optional drinks':'Hotel dinner',
                'Land at HNL (Daniel K. Inouye Intl).':'Arrive at HNL',
                'Check in at The Kahala Hotel & Resort':'Kahala check-in',
                'Uber to Twin Fin, 2570 Kalākaua (Kualoa shuttle stop)':'Uber to Twin Fin',
                'Kualoa Ranch shuttle from Twin Fin':'Shuttle to Kualoa',
                'Free time at the Kahala (pool / beach downtime)':'Kahala free time',
                'Uber to Kewalo Basin (Dive Oʻahu)':'Uber to Kewalo Basin',
                'Uber from Ala Moana to The Kahala':'Uber to Kahala',
                'Uber Reserve to Kailua Beach Park':'Uber to Kailua Beach',
                'Uber to the Makapuʻu Lighthouse Trail lot':'Uber to Makapuʻu',
                'Free Kahala shuttle from International Market Place':'Kahala shuttle'
            };
            var shortTitle=trayTitles[entry.title]||entry.title.split(/ [—–] /)[0];
            var ageRule=(entry.rules||[]).find(function(r){return r.minAge&&!r.optional&&!r.unconfirmed;});
            var exists=window.DayBuilder.draftItems().some(function(i){return (i.sourceId||i.id)===(entry.sourceId||entry.id);});
            var open=libraryOpen.has(entry.id);
            var meta=libraryMeta(entry);
            var compact='<div class="library-compact"><div class="library-copy"><h3>'+esc(shortTitle)+'</h3>'+(meta?'<p class="library-meta" data-testid="activity-meta">'+esc(meta)+'</p>':'')+(entry.blocked?'<p data-testid="activity-age-notice">'+tx('Requires age')+' '+esc(ageRule?ageRule.minAge:21)+'+</p>':'')+'</div><button type="button" class="library-expand" data-testid="activity-expand" aria-expanded="'+(open?'true':'false')+'" aria-label="Choose when to add '+esc(shortTitle)+'">+</button></div>';
            var form=open?'<div class="library-form"><details><summary>Details</summary>'+dietTag(entry)+(shortTitle!==entry.title?'<p>'+esc(entry.title)+'</p>':'')+img+restrictionHTML(entry)+'</details><label>Day <select data-testid="activity-day">'+dayOpts+'</select></label><label>Time (optional)<input type="time" data-testid="activity-add-time"></label><div class="library-actions"><button type="button" data-testid="activity-add"'+(entry.blocked?' disabled':'')+'>'+tx('Add')+'</button>'+(exists?'<button type="button" data-testid="activity-edit-time">'+tx('Edit time')+'</button><button type="button" data-testid="activity-add-again"'+(entry.blocked?' disabled':'')+'>Add again</button>':'')+'</div>'+(exists?'<div data-time-choices></div>':'')+'<p data-testid="activity-add-note"></p></div>':'';
            return '<article class="library-card'+(open?' is-open':'')+'" data-testid="activity-result" data-id="'+esc(entry.id)+'" draggable="'+(!entry.blocked)+'">'+compact+form+'</article>';

        }).join('');
        host.querySelectorAll('[data-testid=activity-day]').forEach(function(select){select.value=window.DayBuilder.selectedDate();});
    }
    function ensureLibrary(aside){
        if(!aside.querySelector('[data-testid=activity-search]')){
            aside.insertAdjacentHTML('afterbegin','<div class="library-search"><p data-testid="search-honesty">'+tx('Saved places for this city')+'</p><label>'+tx('Search activities')+'<input data-testid="activity-search" type="search" placeholder="'+esc(tx('Try dive, sunset, walk'))+'"></label><div data-testid="activity-results"></div></div>');
            bindLibrary(aside);
        }
        var loaded=citySnapshotCatalog;
        ensureCitySnapshot().then(function(catalog){
            if(!aside.isConnected||catalog===loaded)return;
            var input=aside.querySelector('[data-testid=activity-search]');
            if(input)renderLibraryResults(aside,input.value);
        });
        renderLibraryResults(aside, aside.querySelector('[data-testid=activity-search]').value);

    }
    function closeActivityTray(){
        var tray=document.querySelector('.draft-screen .db-dock-tray.is-open');
        if(!tray)return;
        tray.classList.remove('is-open');
        var toggle=get('tray-toggle');
        toggle.setAttribute('aria-expanded','false');
        toggle.focus();
    }
    document.addEventListener('keydown', function(e){
        if(e.key!=='Escape' || document.querySelector('dialog[open]'))return;
        var timeEditorOpen=Array.from(document.querySelectorAll('[data-testid=activity-time-form]')).some(function(form){
            return form.getClientRects().length>0 && getComputedStyle(form).visibility!=='hidden';
        });
        if(timeEditorOpen)return;
        if(document.querySelector('.draft-screen .db-dock-tray.is-open')){
            e.preventDefault();
            e.stopImmediatePropagation();
            closeActivityTray();
        }
    }, true);
    function draftScreen(){
        if(!state.plan){go('home');return;}
        state.viewing='live';
        state.edits=read(KEY+'edits:'+state.plan.id, state.edits||{});
        var dirty=draftDirty();
        view.innerHTML='<div class="shell draft-screen" data-testid="draft-screen">'+heading('Draft', esc(tx(state.plan.title)))+'<p>'+esc(tx(state.answers.destination||''))+' · '+esc(dateLabel(state.answers.start||state.plan.start))+' – '+esc(dateLabel(state.answers.end||state.plan.end))+'</p><p data-testid="storage-note"><span data-save-summary>'+tx('Saved on this device')+'</span><span hidden>'+tx('Edits stay in the draft until you generate.')+'</span></p>'+(dirty?'<p class="banner" data-testid="changes-pending">'+tx('Changes not yet generated')+'</p>':'')+'<div class="row">'+btn('Generate my plan','generate-plan','primary')+btn('Activities','tray-toggle','outline','aria-expanded="false" aria-controls="activity-tray"')+btn('Home','draft-home','')+'</div><section class="db-root db-dock" data-testid="db-root" aria-label="'+tx('Draft days')+'"></section></div>';
        var db=view.querySelector('.db-root');
        var ctx=builderContext();
        ctx.plan=state.plan;
        ctx.dock=true;
        ctx.shared=false;
        ctx.initial=null;
        var previous=ctx.afterRender;
        ctx.afterRender=function(scope){
            if(previous)previous(scope);
            var aside=db.querySelector('.db-dock-tray');
            if(aside){
                ensureLibrary(aside);
                if(!aside.querySelector('[data-testid=tray-close]')){
                    var close=document.createElement('button');
                    close.type='button';
                    close.dataset.testid='tray-close';
                    close.textContent=t('activities.close');
                    close.addEventListener('click', closeActivityTray);
                    aside.prepend(close);
                }
            }
            if(draftDirty()){
                if(!view.querySelector('[data-testid=changes-pending]'))view.querySelector('.draft-screen').insertAdjacentHTML('afterbegin','<p class="banner" data-testid="changes-pending">'+tx('Changes not yet generated')+'</p>');
            }
        };
        window.DayBuilder.mount(db, ctx);

        db.addEventListener('dragover', function(e){if(e.target.closest('[data-testid=db-day-list]'))e.preventDefault();});
        db.addEventListener('drop', function(e){
            if(!e.target.closest('[data-testid=db-day-list]'))return;
            e.preventDefault();
            var entry=libraryEntries().find(function(i){return i.id===e.dataTransfer.getData('text/gonow-activity');});
            if(entry&&!entry.blocked)window.DayBuilder.addToDay(window.DayBuilder.selectedDate(),{origin:e.target.closest('[data-testid=db-day-list]'),chestId:entry.chestId,sourceId:entry.sourceId||entry.id,title:entry.title,place:entry.place,duration:entry.duration, closed:entry.closed, hours:entry.hours, rules:entry.rules, tags:entry.tags, schedule:true});
        });
        on('generate-plan', function(){
            var list=readTrips();
            var trip=list.find(function(t){return t.id===state.tripId;})||{id:state.tripId, snapshot:null};
            if(!list.some(function(t){return t.id===trip.id;}))list.unshift(trip);
            trip.confirmed=true;
            trip.snapshot={builder:window.DayBuilder?window.DayBuilder.exportState():null, edits:cloneData(state.edits), packed:cloneData(state.packed), at:new Date().toISOString(), weather:weatherBlock()};
            trip.destination=state.answers.destination||trip.destination;
            trip.start=state.answers.start||trip.start;
            trip.end=state.answers.end||trip.end;
            trip.planId=state.plan.id;
            trip.answers=cloneData(state.answers);
            writeTrips(list);
            state.viewing='finished';
            go('plan');
        });
        on('tray-toggle', function(){
            var aside=document.querySelector('.db-dock-tray');
            var open=!aside.classList.contains('is-open');
            aside.classList.toggle('is-open', open);
            get('tray-toggle').setAttribute('aria-expanded', String(open));
        });
        on('draft-home', function(){go('home');});
    }
    function option(value, label, sub, key, multi) {
        var a=state.answers, selected=multi?(a[key]||[]).indexOf(value)>=0:a[key]===value;
        var shownLabel=(typeof label==='string'&&label.indexOf('<')<0)?tx(label):label;
        var shownSub=sub?((typeof sub==='string'&&sub.indexOf('<')<0)?tx(sub):sub):'';
        return'<label class="option '+(selected?'stamped':'')+'" data-testid="opt-'+esc(value)+'"><input type="'+(multi?'checkbox':'radio')+'" name="'+key+'" value="'+esc(value)+'" '+(selected?'checked':'')+'><span><strong>'+shownLabel+'</strong>'+(shownSub?'<small>'+shownSub+'</small>':'')+'</span></label>';
    }
    function validQuestion() {
        var a=state.answers, s=state.screen;
        if(s==='dates') {
            if(a.flexible){var month=Number(a.month),length=Number(a.length);return month>=1&&month<=12&&length>=2&&length<=10;}
            return!!a.start&&!!a.end&&a.end>a.start&&a.start>=new Date().toLocaleDateString('en-CA');
        }
        if(s==='budget')return a.budgetChoice==='flexible'||(a.budgetChoice&&Number(a.budget)>100);
        if(s==='who')return!!a.who;
        if(s==='ages') {
            var n=a.who==='solo'?1:a.who==='couple'?2:Number(a.adults)+Number(a.kids);
            return a.ages.length===n&&Array.from( {
                length:n
            }, function(_, i) {
                return a.ages[i];
            }).every(function(x) {
                return (typeof x==='number'||typeof x==='string')&&String(x).trim()!==''&&Number.isFinite(Number(x))&&Number(x)>=0&&Number(x)<=110;
            });
        }
        if(s==='style')return a.styles.length>0;
        return true;
    }
    function updateContinue() {
        var el=get('q-continue');
        if(el)el.disabled=!validQuestion();
        var saveTrip=get('q-save-trip');
        if(saveTrip)saveTrip.disabled=!validQuestion();
    }
    var voiceCleanup;
    function setupVoice(fieldId, prefix, opts){
        prefix=prefix||'';opts=opts||{};
        function voiceGet(id){return get(prefix+id);}
        if(voiceCleanup)voiceCleanup();
        var field=get(fieldId||'mustdos'), Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
        var voiceLabel=field&&field.closest&&field.closest('label');if(!voiceLabel)return;voiceLabel.insertAdjacentHTML('afterend','<div class="voice-controls"><button type="button" data-testid="'+prefix+'voice-btn" aria-pressed="false" aria-label="'+tx('Start voice input')+'">'+tx('Voice input')+'</button><span data-testid="'+prefix+'voice-status" role="status" aria-live="polite"></span></div>');
        var button=voiceGet('voice-btn'), status=voiceGet('voice-status'), recognition, listening=false;
        if(opts.icon){button.innerHTML=opts.icon;button.setAttribute('aria-label',tx('Speak your change'));}
        if(opts.place)opts.place(button,button.closest('.voice-controls'));
        function speechLang(){return (window.GoNowI18n&&window.GoNowI18n.voiceLang())||((navigator.language||'').toLowerCase().startsWith('zh')?'zh-CN':'en-US');}
        function reset(){if(!button)return;listening=false;button.setAttribute('aria-pressed','false');button.setAttribute('aria-label',tx(opts.icon?'Speak your change':'Start voice input'));button.classList.remove('is-listening');if(opts.icon)button.innerHTML=opts.icon;else button.textContent=tx('Voice input');}
        function voiceFail(message){reset();status.textContent=message;}
        function applyHeard(text){if(!field.isConnected||!text)return;if(opts.replace)field.value=text;else if(field.value.indexOf(text)<0)field.value+=(field.value.trim()?(speechLang()==='zh-CN'?'，':', '):'')+text;field.dispatchEvent(new Event('input',{bubbles:true}));status.textContent=tx('Heard you. Applying…');if(opts.onFinal)setTimeout(opts.onFinal,0);}
        voiceCleanup=function(){if(recognition){recognition._userStop=true;recognition.onresult=recognition.onerror=recognition.onend=null;try{recognition.abort();}catch(e){}}reset();};
        window.__gonowAbortVoice=voiceCleanup;
        if(!Recognition||!window.isSecureContext){var voiceWrap=button.closest('.voice-controls');if(voiceWrap)voiceWrap.hidden=true;return;}
        button.onclick=function(){
            if(listening){if(Date.now()-(recognition._startedAt||0)<450)return;var heard=(field.value||recognition._interim||'').trim(),already=!!recognition._applied;recognition._userStop=true;try{recognition.stop();}catch(e){}reset();if(!already&&heard)applyHeard(heard);else if(!already)status.textContent=tx('Nothing heard. Type your change and press send.');return;}
            function begin(){
                recognition=new Recognition();recognition.lang=speechLang();recognition.interimResults=true;recognition.continuous=false;recognition._startedAt=Date.now();recognition._interim='';
                var heardFinal=false,failed=false;
                recognition.onresult=function(event){if(!field.isConnected)return;var interim=[];
                    for(var i=event.resultIndex;i<event.results.length;i++){var result=event.results[i],text=result[0].transcript.trim();if(result.isFinal&&text){heardFinal=true;recognition._interim='';if(!recognition._applied){recognition._applied=true;applyHeard(text);}}else if(text)interim.push(text);}
                    if(!heardFinal&&interim.length){recognition._interim=interim.join(' ');status.textContent=recognition._interim;}
                };
                recognition.onerror=function(event){if(recognition._userStop||recognition._applied)return;failed=true;var code=event&&event.error;voiceFail(({'not-allowed':'Microphone permission is blocked. Type your change and press send.','service-not-allowed':'Voice isn’t available on this page. Type your change and press send.','audio-capture':'No microphone was found. Type your change and press send.','no-speech':'Didn’t catch that. Try again, or type your change and press send.',network:'Voice isn’t available on this page. Type your change and press send.','aborted':'Voice isn’t available on this page. Type your change and press send.'})[code]||'Voice isn’t available here. Type your change and press send.');};
                recognition.onend=function(){if(recognition._userStop||recognition._applied){reset();return;}var pending=(recognition._interim||'').trim(),quick=Date.now()-(recognition._startedAt||0)<1200;reset();if(heardFinal)return;if(pending){applyHeard(pending);return;}if(failed)return;status.textContent=quick?tx('Voice isn’t available in this browser. Type your change and press send.'):tx('Didn’t catch that. Try again, or type your change and press send.');};
                listening=true;button.setAttribute('aria-pressed','true');button.setAttribute('aria-label',tx('Stop voice input'));button.classList.add('is-listening');if(!opts.icon)button.textContent=tx('Listening… tap to stop');if(status)status.textContent=tx('Listening…');
                try{recognition.start();}catch(e){voiceFail('Voice isn’t available in this browser. Type your change and press send.');}
            }
            var ask=navigator.permissions&&navigator.permissions.query;
            if(!ask){begin();return;}
            navigator.permissions.query({name:'microphone'}).then(function(state){if(state.state==='denied'){voiceFail('Microphone permission is blocked. Type your change and press send.');return;}begin();}).catch(begin);
        };
    }
    function question() {
        var a=state.answers, s=state.screen, index=steps.indexOf(s), isExtra=extra.indexOf(s)>=0, idx=questionPages().indexOf(s), total=questionPages().length;
        var copy= {
            flights:['Add your flights?', 'Optional · skip if you’re still deciding.'], dates:['When are you going?', 'Pick your travel dates. Weather and prices depend on them.'], budget:["What’s your budget?", 'Total for everyone traveling.'], who:["Who’s coming?", 'This shapes pace, rooms and activities.'], ages:[state.answers.who==='solo'?'How old are you?':'How old is everyone?', 'We check activity age limits.'], style:['What kind of trip do you want?', 'Pick up to two. A third pick swaps out your first.'], food:['Food that fits your day', "Pick any. We’ll plan meals near where you’re staying."], pace:[state.answers.mode==='local'?'Your day':'Your days', 'Make room for movement, rest and sleep.'], musts:['Anything we must include?', "Bookings, birthdays, places, or things to skip. We’ll fit them in."]
        }
        [s];
        var content='';
        if(s==='dates') {
            content='<label class="checkrow"><input type="checkbox" data-testid="flexible" '+(a.flexible?'checked':'')+'>'+tx('My dates are flexible')+'</label>';
            if(a.flexible) {
                content+='<label>'+tx('Month')+'<select data-testid="month"><option value=""'+(!Number(a.month)?' selected':'')+'>'+tx('Choose a month')+'</option>'+Array.from( {
                    length:12
                }, function(_, i) {
                    return'<option value="'+(i+1)+'" '+(Number(a.month)===i+1?'selected':'')+'>'+new Date(2026, i, 1).toLocaleString(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?'zh-CN':'en',  {
                        month:'long'
                    })+'</option>';
                }).join('')+'</select></label><label>'+tx('Trip length (days)')+'<input data-testid="length" type="number" min="2" max="10" placeholder="2–10" value="'+(Number(a.length)>=2?esc(a.length):'')+'"></label>';
            } else content+='<div class="two"><label>'+tx('Start date')+'<input data-testid="date-start" type="date" value="'+esc(a.start)+'"></label><label>'+tx('End date')+'<input data-testid="date-end" type="date" value="'+esc(a.end)+'"></label></div><p id="date-summary">'+(a.start&&a.end&&a.end>a.start?(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?Engine.tripDays(a)+' 天 · '+(Engine.tripDays(a)-1)+' 晚':Engine.tripDays(a)+' '+tx('days')+' · '+(Engine.tripDays(a)-1)+' '+tx('nights')):tx('Pick your dates to see trip length.'))+'</p><p class="error" id="date-error" role="alert"></p>';
        } else if(s==='flights') {
            a.flightsStep=true;content=window.GoNowFlights.fields(a,esc);
        } else if(s==='budget') {
            content='<div class="options">'+[['1500', tx('Under $1,500'), 1400], ['3000', tx('$1,500–$3,000'), 3000], ['5000', tx('$3,000–$5,000'), 5000], ['5000+', tx('$5,000+'), 6000], ['custom', tx("I’ll type a number"), 0]].map(function(r) {
                return option(r[0], r[1], '', 'budgetChoice', false);
            }).join('')+'</div>'+(a.budgetChoice==='custom'?'<label>'+tx('Total budget (USD)')+'<input type="number" data-testid="budget-custom" min="101" value="'+esc(a.budget||'')+'"></label><small>'+tx('Enter a number above $100.')+'</small>':'');
        } else if(s==='who') {
            content='<div class="options">'+[['solo', '<span aria-hidden="true">'+icon('who')+'</span> '+tx('Solo'), tx('Just me')], ['couple', '<span aria-hidden="true">'+icon('who')+'</span> '+tx('Couple'), tx('Two of us')], ['family', '<span aria-hidden="true">'+icon('who')+'</span> '+tx('Family'), tx('With kids')], ['friends', '<span aria-hidden="true">'+icon('who')+'</span> '+tx('Friends'), tx('A group of friends')]].map(function(r) {
                return option(r[0], r[1], r[2], 'who');
            }).join('')+'</div>';
            if(a.who==='family'||a.who==='friends')content+='<div class="two"><label>'+tx('Adults')+'<input type="number" data-testid="adults" min="1" max="12" value="'+a.adults+'"></label><label>'+tx('Kids')+'<input type="number" data-testid="kids" min="0" max="12" value="'+a.kids+'"></label></div>';
            content+=trackChoice();
        } else if(s==='ages') {
            var count=a.who==='solo'?1:a.who==='couple'?2:Number(a.adults)+Number(a.kids);
            a.ages=Array.from({length:count},function(_,i){return a.ages[i]===undefined?'':a.ages[i];});
            content='<div class="two">'+Array.from( {
                length:count
            }, function(_, i) {
                return'<label>'+(a.who==='solo'?tx('Your age'):tx('Traveler '+(i+1)+"'s age"))+'<input type="number" min="0" max="110" data-testid="age-'+i+'" data-age="'+i+'" value="'+esc(a.ages[i]===undefined?'':a.ages[i])+'"></label>';
            }).join('')+'</div>';
        } else if(s==='style') {
            content='<div class="options style-options">'+window.GONOW_STYLES.map(function(r) {
                if(state.answers.mode==='local'&&r[0]==='hotel')r=['hotel','Taking it easy','A quiet break, pool or spa'];
                return option(r[0], '<span aria-hidden="true">'+icon(r[0])+'</span> '+esc(tx(r[1])), tx(r[2]), 'styles', true);
            }).join('')+'</div><p id="style-limit" class="hint" aria-live="polite"></p>';
        } else if(s==='food') {
            content=foodQuestion();
        } else if(s==='pace') {
            content=paceSummary();
        } else {
            content='<label>'+tx('Bookings, birthdays and places')+'<textarea data-testid="mustdos" placeholder="'+esc(tx('e.g., birthday dinner on 11/26 at 7:30 PM'))+'">'+esc(a.mustdos)+'</textarea></label><div class="row">'+[tx('Special occasion'), 'Shopping', tx('Photo spots'), tx('Water activity'), tx('A specific tour')].map(function(v, i) {
                return btn(v, 'must-chip-'+i, 'outline', 'data-chip="'+v+'"');
            }).join('')+'</div><label>'+tx('Where are you staying?')+'<input data-testid="stay" value="'+esc(a.stay)+'" '+(a.stayUnsure?'disabled aria-disabled="true"':'aria-disabled="false"')+'></label><button type="button" class="outline stay-pill" data-testid="stay-unsure" aria-pressed="'+!!a.stayUnsure+'">'+tx('Not sure yet')+'</button>';
        }
        if(s==='flights')content+=partnerLink('skyscanner','',false,t('book.flights'),'book-flights');
        if(s==='who'&&window.GoNowConstraints)content+=GoNowConstraints.cardHTML();
        if(s==='pace')content+=sleepQuestion();
        if(a.mode==='local'){if(s==='style')copy[0]='What kind of day do you want?';if(s==='food')copy[1]="Pick any. We’ll suggest places that fit.";}
        var stepLine=(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')?('第 '+(idx+1)+' 步，共 '+total+' 步'):('Step '+(idx+1)+' of '+total);
        var editTabs=state.editingAnswers?'<nav class="edit-steps" data-testid="edit-steps" aria-label="'+esc(t('edit.steps'))+'">'+questionPages().map(function(step){var labels={dates:'edit.dates',flights:'edit.flights',budget:'edit.budget',who:'edit.who',ages:'edit.ages',style:'edit.style',food:'edit.food',pace:'edit.pace',musts:'edit.musts'};return '<button type="button" data-testid="edit-step-'+step+'" data-edit-step="'+step+'" aria-current="'+(step===s?'step':'false')+'">'+esc(t(labels[step]))+'</button>';}).join('')+'</nav>':'';
        view.innerHTML='<section class="question" data-topic="'+({style:'styles',pace:'sleep'}[s]||s)+'">'+editTabs+'<p>'+stepLine+'</p><div class="progress" role="progressbar" aria-label="'+stepLine+'" aria-valuenow="'+(idx+1)+'" aria-valuemin="0" aria-valuemax="'+total+'"><span style="width:'+((idx+1)/total*100)+'%"></span></div>'+heading(copy[0], copy[1])+(s==='food'||s==='pace'||s==='flights'?'':'<fieldset><legend'+(s==='ages'?' class="sr-only"':'')+'>'+tx({
            flights:'Your flights', dates:'Travel dates', budget:'Total trip budget', who:'Travel group', ages:'Traveler ages', style:state.answers.mode==='local'?'Day styles':'Trip styles', food:'Food preferences', pace:'Your days', musts:'Your requests'
        }
        [s])+'</legend>')+content+(s==='food'||s==='pace'||s==='flights'?'':'</fieldset>')+'<div class="qfooter">'+btn('← Back', 'q-back', '')+(s==='dates'||s==='musts'?'':btn('Skip', 'q-skip', ''))+(state.editingAnswers?btn(t('edit.save'), 'q-save-trip', 'outline', validQuestion()?'':'disabled'):'')+btn(s==='musts'?'Next':(a.mode==='local'&&s==='pace')?'Build my plan':s==='style'&&a.unsure?'See my options':'Continue →', 'q-continue', 'primary', validQuestion()?'':'disabled')+'</div></section>';

        on('pace-summary-edit',function(){state.paceEditing=!state.paceEditing;question();});
        if(window.GoNowConstraints)GoNowConstraints.bind(view);
        requestAnimationFrame(function(){
            var question=view.querySelector('.question'),footer=view.querySelector('.qfooter');
            if(question&&footer)question.style.setProperty('--qfooter-height',footer.getBoundingClientRect().height+'px');
        });
        journal(s);
        view.querySelectorAll('[data-flight-field]').forEach(function(el){el.oninput=function(){a[el.dataset.flightField]=el.value;save();};});
        if(s==='musts')setupVoice();
        view.querySelectorAll('.option input').forEach(function(el) {
            el.onchange=function() {
                el.closest('.option').classList.toggle('stamped',el.checked);
                var key=el.name;
                if(key==='styles')a.styleSkipped=false;
                if(key==='who')a.whoSkipped=false;
                if(el.type==='checkbox') {
                    var values=a[key]||[];
                    if(el.checked&&key==='styles'&&values.length>=2) {
                        var dropped=values[0];
                        a.styles=values.slice(1).concat(el.value);
                        var drop=view.querySelector('input[name="styles"][value="'+dropped+'"]');
                        if(drop){drop.checked=false;drop.closest('.option').classList.remove('stamped');}
                        var label=function(v){ var o=view.querySelector('[data-testid="opt-'+v+'"] strong'); return o?o.textContent.trim():v; };
                        var msg=(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')?('已把'+label(dropped)+'换成'+label(el.value)+'。最多选两个。'):('Swapped '+label(dropped)+' for '+label(el.value)+'. You can pick two.');
                        document.getElementById('style-limit').textContent=msg;
                        save();
                        updateContinue();
                        return;
                    }
                    a[key]=el.checked?values.concat(el.value):values.filter(function(v) {
                        return v!==el.value;
                    });
                } else {
                    a[key]=el.value;
                    if(key==='budgetChoice') {
                        a.budget= {
                            '1500':1400, '3000':3000, '5000':5000, '5000+':6000, custom:null
                        }
                        [el.value];
                    }
                    if(key==='who') {
                        a.ages=[];
                    }
                    if(key==='budgetChoice'||key==='who'||key==='track') {
                        save();
                        question();
                        var again=view.querySelector('input[name="'+key+'"][value="'+el.value+'"]');
                        if(again)again.focus({preventScroll:true});
                        if(key==='who'&&el.value!=='solo')requestAnimationFrame(function(){var track=view.querySelector('[data-testid=track-choice]');if(track)track.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('reduce-motion')?'auto':'smooth'});});
                        if(key!=='track')announce(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?(key==='who'?'同行的人已选好。':'已选择预算。'):(key==='who'?'Travel group: '+el.value+'.':'Budget selected.'));
                        return;
                    }
                }
                save();
                updateContinue();
            };
        });
        on('flexible', function(e) {
            a.flexible=e.target.checked;
            if(a.flexible){
                if(!a.monthSet)a.month='';
                if(!a.lengthSet)a.length='';
            }
            save();
            question();
            var f=get('flexible');
            if(f)f.focus();
            announce(a.flexible?'Flexible dates: pick a month and trip length.':'Pick your start and end dates.');
        }, 'change');
        bindWellness();
        bindWellnessDetails();on('stay-unsure',function(){a.stayUnsure=!a.stayUnsure;if(a.stayUnsure)a.stay='';save();question();if(!a.stayUnsure)get('stay').focus();});
        ['month', 'length', 'adults', 'kids', 'mustdos', 'stay'].forEach(function(k) {
            on(k, function(e) {
                if(k==='month'||k==='length'){
                    if(k==='month')a.monthSet=true; else a.lengthSet=true;
                    a[k]=e.target.value===''?'':Math.max(k==='length'?2:1, Math.min(k==='length'?10:12, Math.floor(Number(e.target.value))));
                } else a[k]=['adults', 'kids'].indexOf(k)>=0?Math.max(k==='kids'?0:1, Math.min(12, Math.floor(Number(e.target.value)))):e.target.value;
                save();
                if(k==='adults'||k==='kids')a.ages=[];
                updateContinue();
            }, 'input');
            if(k==='adults'||k==='kids')on(k,function(){question();},'change');
        });
        ['start', 'end'].forEach(function(k) {
            on('date-'+k, function(e) {
                a[k]=e.target.value;
                save();
                var error=document.getElementById('date-error');
                error.textContent=a.start&&a.end&&a.end<=a.start?tx('End date must be after your start date.'):a.start&&a.start<new Date().toLocaleDateString('en-CA')?tx('Pick dates in the future.'):'';
                document.getElementById('date-summary').textContent=a.start&&a.end&&a.end>a.start?(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?Engine.tripDays(a)+' 天 · '+(Engine.tripDays(a)-1)+' 晚':Engine.tripDays(a)+' '+tx('days')+' · '+(Engine.tripDays(a)-1)+' '+tx('nights')):'';
                updateContinue();
            }, 'input');
        });
        on('budget-custom', function(e) {
            a.budget=Number(e.target.value);
            save();
            updateContinue();
        }, 'input');

        view.querySelectorAll('[data-age]').forEach(function(el) {
            el.oninput=function() {
                var n=Number(el.dataset.age);
                a.agesSkipped=false;
                a.ages[n]=el.value===''?'':Number(el.value);
                save();
                updateContinue();
            };
        });
        view.querySelectorAll('[data-chip]').forEach(function(el) {
            el.onclick=function() {
                a.mustdos+=(a.mustdos?', ':'')+el.dataset.chip;
                get('mustdos').value=a.mustdos;
                save();
            };
        });
        on('q-back', function() {
            var pages=questionPages(),at=pages.indexOf(s);go(at===0?(a.mode==='local'?'home':'start'):pages[at-1]);
        });
        on('q-skip', function() {
            if(s==='dates')return;
            if(s==='flights'){a.arrivalTime='';a.returnTime='';a.arrivalFlight='';a.returnFlight='';a.flightsStep=true;}
            if(s==='budget') {
                a.budget=null;
                a.budgetChoice='flexible';
            }
            if(s==='who') {
                a.whoSkipped=true;
                a.who='';
                a.agesSkipped=true;
                a.ages=[];
            }
            if(s==='ages') {
                a.agesSkipped=true;
                a.ages=[];
            }
            if(s==='style') {
                a.styles=[];
                a.styleSkipped=true;
            }
            nextQuestion(true);
        });
        on('q-continue', function(){nextQuestion(false);});
        view.querySelectorAll('[data-edit-step]').forEach(function(tab){tab.onclick=function(){save();go(tab.getAttribute('data-edit-step'));};});
        on('q-save-trip', function(){
            if(!validQuestion())return;
            state.answers.completed=Array.from(new Set((state.answers.completed||[]).concat(state.screen)));
            state.editingAnswers=false;
            save();
            if(state.answers.picks&&state.answers.picks.initialized&&pickCatalog())checkoutPicks();
            else generate(false,true);
        });
    }
    function nextQuestion(skipped) {
        if(!skipped&&validQuestion()&&(state.screen!=='food'||state.answers.foodLoves.length||state.answers.dietNeeds.length||state.answers.allergens.length)&&(state.screen!=='musts'||state.answers.mustdos.trim()||state.answers.stay.trim()))earn('Question: '+state.screen);
        state.answers.completed=Array.from(new Set((state.answers.completed||[]).concat(state.screen)));
        flipNext=true;
        save();
        var s=state.screen, i=steps.indexOf(s), j=extra.indexOf(s);
        if(state.answers.mode==='local'){var localPages=questionPages(),next=localPages[localPages.indexOf(s)+1];go(next||'local-plan');return;}
        if(i>=0) {
            if(i<steps.length-1)go(steps[i+1]);
            else go('fork');
        } else if(j<extra.length-1)go(extra[j+1]);
        else generate();
    }
    function icon(key){
        var paths={lock:'M6 10h12v11H6z M8 10V6a4 4 0 0 1 8 0v4',unlock:'M6 10h12v11H6z M8 10V6a4 4 0 0 1 8 0',dates:'M5 7h14v13H5z M8 4v6 M16 4v6 M5 12h14',budget:'M4 8c0-4 16-4 16 0s-16 4-16 0 M4 8v8c0 4 16 4 16 0V8 M4 12c0 4 16 4 16 0',who:'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M2 20v-3c0-5 12-5 12 0v3 M16 5a3 3 0 0 1 0 6 M18 14c4 0 4 3 4 6',ages:'M6 3h12 M6 21h12 M8 3v5l8 8v5 M16 3v5l-8 8v5',style:'M12 2v20 M2 12h20 M16 8l-3 5-5 3 3-5z',flights:'M2 13l8-3V3l3-1 1 8 7 3v2l-7-1v5l3 2H7l3-2v-5l-8 1z',wandering:'M4 20c12 0-5-12 7-12 M11 8l-3-3 M11 8l-3 3 M18 3v6 M15 6h6',scenic:'M3 19l6-10 4 6 3-4 5 8z M16 5a2 2 0 1 0 4 0 2 2 0 0 0-4 0',culture:'M3 8l9-5 9 5z M5 10v8 M10 10v8 M14 10v8 M19 10v8 M3 21h18',nature:'M4 21h16 M12 21V4 M12 4C3 3 2 11 12 13 M12 8c9-4 11 4 0 8',hotel:'M3 20V8 M21 20V8 M3 15h18 M6 9h5v5H6z M13 9h5v5h-5z',food:'M5 3v7c0 3 6 3 6 0V3 M8 3v19 M19 3c-5 3-5 10 0 10V3v19',activities:'M3 6h18v4c-4 0-4 4 0 4v4H3v-4c4 0 4-4 0-4z',transport:'M3 18V11l3-6h12l3 6v7z M3 11h18 M6 18v3 M18 18v3 M6 14h2 M16 14h2',bring:'M6 8h12l2 13H4z M9 8V4h6v4 M8 13h8v5H8z',info:'M12 10v8 M12 6v1 M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20'};
        return '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" class="line-icon" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[key]||paths.style)+'"/></svg>';
    }
    function journal(s){
        var hints={flights:'Keep your first evening easy.',dates:'Leave room for a little discovery.',budget:'Leave some room for the unexpected.',who:'Good company makes the journey.',ages:'A few details now mean fewer surprises later.',style:'Follow your curiosity.',food:'Leave space for a new favorite.',pace:'There’s no finish line here.',musts:'The little details can make the best memories.'};
        var page=view.querySelector('.question');
        page.insertAdjacentHTML('afterbegin','<div class="guide" data-testid="guide" aria-live="polite"><span>'+tx(hints[s])+'</span></div>');
        if(s==='budget'){
            var covers=state.answers.covers||defaults.covers;
            var field=document.createElement('fieldset');field.className='covers';field.innerHTML='<legend>'+tx('What does this budget cover?')+'</legend><div class="covers-grid">'+Object.entries({flights:'Flights',hotel:'Hotel',food:'Food',activities:'Activities',transport:tx('Getting around (Uber/transit)')}).map(function(r){return '<label class="checkrow"><input type="checkbox" data-testid="cover-'+r[0]+'" value="'+r[0]+'" '+(covers.includes(r[0])?'checked':'')+'>'+icon(r[0])+'<span>'+tx(r[1])+'</span></label>';}).join('')+'</div>';
            page.querySelector('.qfooter').before(field);
            field.onchange=function(){state.answers.covers=Array.from(field.querySelectorAll('input:checked')).map(function(e){return e.value;});state.answers.includeFlights=state.answers.covers.includes('flights');save();};
        }
    }
    function budgetHTML(){
        var p=state.plan,b=Engine.estimateCost(Object.assign({},state.answers,{includeFlights:true}),Engine.matchDestination(state.answers.destination)).breakdown, curated=p.id==='oahu-demo-2026-11';
        var amounts=curated?{flights:tx('Not researched yet'),hotel:tx('Not researched yet'),food:tx('Not researched yet'),activities:(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?'830–950美元':'$830–950'),transport:(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?'286–367美元，不含小费':'$286–367 before tips')}:{flights:money(b.flights),hotel:money(b.stay),food:money(b.food),activities:money(b.activities),transport:money(b.localTransport)};
        var covers=state.answers.covers||defaults.covers, estimateSum=0, priced=false;
        ['flights','hotel','food','activities','transport'].forEach(function(k){if(covers.indexOf(k)<0)return;var n=Number(String(amounts[k]).replace(/,/g,'').match(/\d+(?:\.\d+)?/));if(n){estimateSum+=n;priced=true;}});
        var over=priced&&state.answers.budget&&estimateSum>state.answers.budget;
        return '<section class="card budget" data-testid="budget-buckets"><h2>'+tx('Budget')+'</h2><p>'+tx('Rough estimates, not quotes.')+' '+(curated?tx('For two.'):tx('Based on the existing destination cost estimates.'))+'</p>'+(over?'<p class="warning" data-testid="budget-warning">'+tx('These estimates add up to about')+' '+money(estimateSum)+tx(', which is over your ')+money(state.answers.budget)+tx(' budget. They’re rough — change the plan or your budget before you book.')+'</p>':'')+Object.entries({flights:'Flights',hotel:'Hotel',food:'Food',activities:'Activities',transport:'Getting around (Uber/transit)'}).map(function(r){return '<div class="bucket '+((state.answers.covers||defaults.covers).includes(r[0])?'included':'excluded')+'" data-testid="bucket-'+r[0]+'"><span class="bucket-icon">'+icon(r[0])+'</span><strong>'+tx(r[1])+'</strong><span class="bucket-amount '+(/\d/.test(amounts[r[0]])?'':'bucket-unknown')+'">'+(/\d/.test(amounts[r[0]])?(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?tx('approx.'):'approx. '):'')+esc(amounts[r[0]])+'</span><small data-testid="bucket-status">'+tx((state.answers.covers||defaults.covers).includes(r[0])?'Included in your budget':'Not included')+'</small></div>';}).join('')+(curated?'<p class="bucket-note">'+tx('Flights, hotel and food weren’t researched for this demo — check prices when booking.')+'</p>':'')+'</section>';
    }
    function prepRecord(){var all=read('gonow.prep.v1',{});var record=all[prepTripKey()]||{seen:false,checked:{}};record.checked=record.checked||{};Object.keys(state.packed||{}).forEach(function(id){if(record.checked['pack-'+id]===undefined)record.checked['pack-'+id]=!!state.packed[id];});prepTasks().forEach(function(t){if(t.legacyIds&&record.checked[t.id]===undefined)record.checked[t.id]=t.legacyIds.every(function(id){return !!record.checked[id];});});return record;}
    function savePrep(record){var list=readTrips(),t=list.find(function(t){return t.id===state.tripId;});if(t){t.prepLeft=prepTasks().filter(function(task){return task.group!=='pack'&&!record.checked[task.id];}).length;writeTrips(list);}var all=read('gonow.prep.v1',{});all[prepTripKey()]=record;write('gonow.prep.v1',all);}
    function normalizePrep(text){return String(text||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
    function prepTasks(){
        var tasks=[],seen=new Set(),a=state.answers||{},edits=state.edits||{};
        var trip=typeof currentTrip==='function'?currentTrip():null,rawDays=trip&&trip.builder&&trip.builder.days;
        if(state.viewing==='finished'&&trip&&trip.snapshot)rawDays=trip.snapshot.builder&&window.DayBuilder?window.DayBuilder.importForPlan(trip.snapshot.builder,state.plan).days:null;
        var originals=state.plan.days.flatMap(function(d){return d.items;});
        function add(id,text,kind,date,full){if(seen.has(id)||seen.has(normalizePrep(text)))return;seen.add(id);seen.add(normalizePrep(text));tasks.push({id:id,text:text,kind:kind,group:'before',date:date||'',full:full||text});}
        state.plan.days.forEach(function(d){
            var items=typeof dayModel==='function'?dayModel(d,state.plan.days.indexOf(d)).items:d.items;
            if(rawDays&&rawDays[d.date])items=rawDays[d.date].items.map(function(it){return Object.assign({},originals.find(function(o){return o.id===(it.sourceId||it.id);})||{},it);}).filter(function(it){return !(edits.removed||[]).includes(it.sourceId||it.id);});
            items.forEach(function(it){
                var kind=bookingKind(it);if(!kind||kind==='flight')return;
                var title=String(it.bookingLabel||it.title).replace(/\p{Extended_Pictographic}/gu,'').split(/ [—–] /)[0].trim();
                if(/Jurassic Adventure/i.test(it.title))title='Kualoa Jurassic Adventure';
                if(/intro dive/i.test(title))title='intro dive';
                if(/parasail/i.test(title))title='Waikiki parasail';
                var full=((kind==='reserve'?'Reserve ':'Book ')+title).trim();
                var text=full.split(/\s+/).slice(0,8).join(' ').trim();while(text.length>48)text=text.split(' ').slice(0,-1).join(' ');
                add('book-'+(it.sourceId||it.id),text,'book',d.date,full);
            });
        });
        if(a.mode!=='local'){add('book-flights','Book flights','book');if(!a.stay||a.stayUnsure)add('book-hotel','Find a hotel','book');}
        var rides=tasks.filter(function(t){return /Book Uber Reserve/i.test(t.text);});
        if(rides.length){tasks=tasks.filter(function(t){return !rides.includes(t);});tasks.unshift({id:'book-uber-reserve',text:'Book '+rides.length+' Uber Reserve ride'+(rides.length===1?'':'s'),kind:'book',group:'before',legacyIds:rides.map(function(t){return t.id;}),rides:rides.map(function(t){return (t.full||t.text).replace(/^Book /,'');})});}
        if(a.mode!=='local'){
            var destination=typeof Engine!=='undefined'?Engine.matchDestination(a.destination||state.plan.title):{country:'USA'};
            var origin=typeof Engine!=='undefined'&&Engine.originRegion?Engine.originRegion(a):'us';
            var originText=String(a.origin||'').toLowerCase();
            var originCountries={Japan:/tokyo|osaka|nrt|hnd|kix/, 'South Korea':/seoul|icn/,Taiwan:/taipei|tpe/,China:/beijing|pek|shanghai|pvg/,'Hong Kong':/hong kong|hkg/,Singapore:/singapore|sin/,UK:/london|lhr/,France:/paris|cdg/,Germany:/berlin|ber|frankfurt|fra/,Netherlands:/amsterdam|ams/,Spain:/madrid|mad/,Italy:/rome|fco/,Ireland:/dublin|dub/};
            var homeCountry=a.originCountry||(origin==='canada'?'Canada':/^us/.test(origin)?'USA':Object.keys(originCountries).find(function(country){return originCountries[country].test(originText);})||'');
            var international=a.international===true || !!(destination.country&&homeCountry&&destination.country!==homeCountry);
            if(international&&!packingGroups().some(function(g){return g.items.some(function(it){return /passport/i.test(it.id+' '+it.name);});}))add('action-id','Bring passport','id');
            add('action-insurance','Get travel insurance','insurance');
            if(international)add('action-visa','Check visa rules','visa');
        }
        return tasks.concat(packingGroups().flatMap(function(g){return g.items.map(function(it){return {id:'pack-'+it.id,text:it.name,group:'pack'};});}));
    }
    function prepRemaining(){var r=prepRecord();return prepTasks().filter(function(t){return t.group!=='pack'&&!r.checked[t.id];}).length;}
    function prepScreen(){
        state.screen='prep';if(toastEl.classList.contains('plan-ready')){clearTimeout(toastTimer);toastEl.innerHTML='';toastEl.classList.remove('plan-ready');}var r=prepRecord();r.seen=true;savePrep(r);
        var packing=packingHTML().replace(/<h2/g,'<h3').replace(/<\/h2>/g,'</h3>').replace(/data-testid="pack-item" data-pack-id="([^"]+)"/g,'data-testid="prep-item" data-prep-id="pack-$1" data-pack-id="$1"').replace(/<div class="checkrow"><input type="checkbox" data-testid="prep-item"/g,'<div class="checkrow" data-testid="pack-item"><input type="checkbox" data-testid="prep-item"');
        function tasks(){return prepTasks().filter(function(task){return task.group==='before';}).map(function(task){var link='';if(!r.checked[task.id]){if(task.id==='book-flights')link=partnerLink('skyscanner','',false,t('book.flights'),'book-flights');else if(task.id==='book-hotel')link=partnerLink('booking','',false,t('book.hotel'),'book-hotel');else if(task.kind==='book'){var stop=state.plan.days.flatMap(function(d){return d.items;}).find(function(it){return 'book-'+(it.sourceId||it.id)===task.id;});if(stop)link=bookingLink(stop);}}return '<label class="checkrow" data-action-kind="'+esc(task.kind)+'"><input type="checkbox" data-testid="prep-item" data-prep-id="'+esc(task.id)+'" '+(r.checked[task.id]?'checked':'')+'><span>'+esc((function(text){if(!(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'))return text;var source=task.full||text;var whole=tx(source);if(whole!==source)return whole;text=source;var rides=String(text).match(/^Book (\d+) Uber Reserve rides?$/);if(rides)return '预订 '+rides[1]+' 趟 Uber 预约车';var m=String(text).match(/^(Book|Reserve) (.+)$/);if(!m)return tx(text);return (m[1]==='Reserve'?'预约 ':'预订 ')+tx(m[2]);})(task.text))+'</span></label>'+link+(task.rides?'<details class="prep-rides"><summary>'+tx('Ride details')+'</summary>'+task.rides.map(function(ride){return '<p>'+esc(tx(ride))+'</p>';}).join('')+'</details>':'')+(task.sources?sources(task.sources):'');}).join('');}
        view.innerHTML='<div class="shell" data-testid="trip-prep">'+'<h1 tabindex="-1">'+tx('Trip prep')+'</h1><section data-testid="prep-section"><h2>'+icon('budget')+' '+tx('Budget')+'</h2><p>'+tx('Estimates')+'</p><details><summary>'+tx('Budget breakdown')+'</summary>'+budgetHTML().replace('<h2>Budget</h2>','').replace('<h2>'+tx('Budget')+'</h2>','')+(state.plan.costs||[]).map(function(c){var price=c.price;if(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'){var n=String(price).match(/\$(\d+)/);price=n&&/pp/i.test(price)?'每人'+n[1]+'美元':tx(price);}return '<p>'+esc(tx(c.item))+' · '+esc(price)+sources(c.sources)+'</p>';}).join('')+'</details></section>' +(prepTasks().some(function(t){return t.group==='before';})?'<details data-testid="prep-section" id="trip-essentials"><summary data-testid="trip-essentials">'+tx('Before'+' you go · '+prepRemaining()+' to do')+'</summary>'+tasks()+'</details>':'')+'<section data-testid="prep-section"><h2>'+icon('bring')+' '+tx('What to bring')+'</h2><div data-testid="packing-list">'+packing+'</div>'+'</section>'+btn('Continue to my plan','prep-continue','primary')+'</div>';

        view.querySelectorAll('[data-prep-id]').forEach(function(el){el.onchange=function(){var r=prepRecord();r.checked[el.dataset.prepId]=el.checked;if(el.dataset.prepId.startsWith('pack-')){state.packed[el.dataset.prepId.slice(5)]=el.checked;write(KEY+'packing:'+state.plan.id,state.packed);}savePrep(r);if(get('trip-prep-button'))get('trip-prep-button').textContent=tx(prepButtonText(prepRemaining()));var essentials=get('trip-essentials');if(essentials)essentials.textContent=tx('Before'+' you go · '+prepRemaining()+' to do');if(el.dataset.packId)tick(el.dataset.packId,el.checked);};});
        bindPacking();
        on('trip-prep-button',function(){view.querySelector('h1').focus();});
        on('prep-continue',function(){state.tab='plan';go('plan');rememberTrip();var h=view.querySelector('h1');if(h){h.tabIndex=-1;h.focus();}});
        view.querySelector('h1').focus();
    }
    function bindPlanPrep(){
        if(state.shared)return;
        var confirmed=tripConfirmed(currentTrip());
        // The primary action and Edit picks are rendered with the header (planPrimaryHTML / planMoreHTML).
        on('edit-picks',beginEditPicks);
        on('confirm-plan',confirmTrip);
        on('trip-prep-button',function(){go('prep');});
    }
    function fork() {
        view.innerHTML='<section class="question"><div class="eyebrow">'+tx('A PLAN THAT FEELS LIKE YOU')+'</div>'+heading('Want it more personal?', 'How detailed should we go? You can always refine later.')+'<div class="card"><span class="badge">'+tx('ABOUT 1 MINUTE')+'</span><h2>'+tx('Yes, answer 3 more')+'</h2><p>'+tx('Food, sleep and must-dos.')+'</p>'+btn('Ask me →', 'fork-yes', 'primary full')+'</div><div class="card" style="margin-top:16px"><h2>'+tx('No, pick places now')+'</h2><p>'+tx('Choose activities and food next.')+'</p>'+btn('Pick places →', 'fork-no', 'outline full')+'</div><div class="qfooter">'+btn('← Back', 'fork-back', '')+'</div></section>';
        on('fork-back', function() {
            go('style');
        });
        on('fork-yes', function() {
            state.answers.personal=true;
            go('food');
        });
        on('fork-no', function() {
            state.answers.personal=false;
            state.answers.foodLoves=[];
            normalizeAnswers(state.answers);
            state.answers.mustdos='';
            state.answers.stay='';
            generate();
        });
    }
    function pickBackPage(){return ['fork'].concat(extra).includes(state.answers.pickBack)?state.answers.pickBack:(state.answers.personal?'musts':'fork');}
    function nearbyKey(){return GoNowPlaceSource.normalize(state.answers.destination)+'|'+JSON.stringify(state.answers.hotelCoordinates||state.answers.hotelCoords||null);}
    var nearbyCatalogs={},nearbySource;
    // Any-city catalogs are kept per destination+hotel so Edit picks and Swap work after a reload.
    var PICK_CACHE='gonow:catalog:';
    function curatedCatalog(){return window.GONOW_PICKS&&window.GONOW_PICKS[Engine.matchDestination(state.answers.destination).id];}
    function storeCatalog(identity,catalog){if(catalog&&catalog.source==='google'){var lean=function(p){var c=Object.assign({},p);delete c.photo;delete c.address;delete c.creditName;delete c.creditUrl;delete c.rating;delete c.ratingCount;delete c.openingHours;return c;};catalog={generic:true,source:'google',city:catalog.city,center:catalog.center,savedAt:Date.now(),activities:catalog.activities.map(lean),restaurants:catalog.restaurants.map(lean)};}try{localStorage.setItem(PICK_CACHE+identity,JSON.stringify(catalog));}catch(e){if(window.GoNowPlaceSource&&GoNowPlaceSource.prune)GoNowPlaceSource.prune(localStorage,true);try{localStorage.setItem(PICK_CACHE+identity,JSON.stringify(catalog));}catch(e2){}}}
    function storedCatalog(identity){try{var c=JSON.parse(localStorage.getItem(PICK_CACHE+identity));if(c&&c.source==='google'&&Date.now()-(c.savedAt||0)>30*86400000)return null;return c&&Array.isArray(c.activities)&&Array.isArray(c.restaurants)?c:null;}catch(e){return null;}}
    // Keep catalogs only for saved trips; drop expired place-cache rows.
    function pruneCatalogs(){try{var keep={};readTrips().forEach(function(t){var a=t.answers||{};keep[PICK_CACHE+GoNowPlaceSource.normalize(a.destination)+'|'+JSON.stringify(a.hotelCoordinates||a.hotelCoords||null)]=true;});Object.keys(localStorage).filter(function(k){return k.indexOf(PICK_CACHE)===0&&!keep[k];}).forEach(function(k){localStorage.removeItem(k);});GoNowPlaceSource.prune(localStorage);}catch(e){}}
    function pickCatalog(){var curated=curatedCatalog();if(curated)return curated;if(!window.GoNowPlaceSource)return undefined;var k=nearbyKey();if(!nearbyCatalogs[k]){var stored=storedCatalog(k);if(stored)nearbyCatalogs[k]=stored;}return nearbyCatalogs[k];}
    var loadingNearby=null,nearbyFailed={};
    // Place data: Google first, the shared per-city ID list when the cloud SDK is already loaded (signed-in clients publish IDs).
    function makeSource(){return GoNowPlaceSource.create({sharedIds:function(slug){var c=window.goNowAccount;return c&&c.placeIds?c.placeIds(slug):null;},saveIds:function(slug,city,ids){var c=window.goNowAccount;return c&&c.savePlaceIds?c.savePlaceIds(slug,city,ids):false;}});}
    function ensureNearby(){if(pickCatalog()||curatedCatalog()||!window.GoNowPlaceSource)return Promise.resolve(pickCatalog());if(loadingNearby)return loadingNearby;if(Date.now()-(nearbyFailed[nearbyKey()]||0)<30000)return Promise.resolve(null);var identity=nearbyKey();if(!nearbySource)nearbySource=makeSource();loadingNearby=nearbySource.load(state.answers.destination,state.answers.hotelCoordinates||state.answers.hotelCoords).then(function(r){if(r.catalog){nearbyCatalogs[identity]=r.catalog;storeCatalog(identity,r.catalog);}else nearbyFailed[identity]=Date.now();return r.catalog;}).finally(function(){loadingNearby=null;});return loadingNearby;}
    var pickFilter='All',pickQuery='';
    var editingPicks=null;
    function pickLocked(id){return !!(editingPicks&&editingPicks.locked.includes(id));}
    function beginEditPicks(){
        var builder=DayBuilder.exportState(),raw=DayBuilder.importForPlan(builder,state.plan);
        // Undo restores only this plan's own state, never account, invite, sync or cache keys.
        var storage={},planKeys=['daybuilder:','edits:','packing:','packing-meta:'].map(function(k){return KEY+k+state.plan.id;}).concat([KEY+'answers']);planKeys.forEach(function(k){storage[k]=localStorage.getItem(k);});storage.trip=cloneData(currentTrip());
        editingPicks={plan:cloneData(state.plan),answers:cloneData(state.answers),builder:builder,raw:raw,storage:storage,locked:[]};
        state.plan.days.forEach(function(d){(raw.days[d.date]?raw.days[d.date].items:d.items).forEach(function(i){if(i.locked||i.booked){var id=i.sourceId||i.id;editingPicks.locked.push(id);var c=pickCatalog(),key=c?(c.restaurants.some(function(p){return p.id===id;})?'restaurants':'activities'):(i.kind==='meal'?'restaurants':'activities');if(!state.answers.picks[key].includes(id))state.answers.picks[key].push(id);}});});
        pickFilter='All';pickQuery='';go('pick-activities');
    }
    function updatePicks(){
        var previous=editingPicks,result=PickScheduler.update(previous.plan,previous.raw,state.answers.picks,state.answers,pickCatalog()),p=cloneData(previous.plan);
        p.days=result.days;p.unfit=result.unfit;p.bookingIssues=result.bookingIssues;
        var days={};p.days.forEach(function(d){var old=previous.raw.days[d.date];days[d.date]={date:d.date,chronological:old&&old.chronological,unscheduled:d.unscheduled||[],items:d.items.map(function(i){var prior=old&&old.items.find(function(x){return x.id===i.id;});return prior&&prior.preferred===i.start?prior:DayBuilder.convert(i);})};});
        var builder={days:days,flightTime:previous.raw.flightTime||result.flightTime};
        write('gonow:daybuilder:'+p.id,builder);
        var savedTrips=readTrips(),savedTrip=savedTrips.find(function(t){return t.id===state.tripId;});if(savedTrip){GC().noteTombstones(savedTrip,builder);memberEdits(savedTrip,savedTrip.builder,builder);savedTrip.builder=cloneData(builder);writeTrips(savedTrips);}
        editingPicks=null;save();showPlan(p,true);
        var trips=readTrips(),trip=trips.find(function(t){return t.id===state.tripId;});if(tripConfirmed(trip)){trip.snapshot.builder=DayBuilder.exportState();writeTrips(trips);}
        toast(tx('Plan updated ·'),function(){
            var keep=previous.storage;Object.keys(keep).forEach(function(k){if(k==='trip')return;if(keep[k]===null)localStorage.removeItem(k);else localStorage.setItem(k,keep[k]);});
            ['daybuilder:','edits:','packing:','packing-meta:'].forEach(function(k){if(p.id!==previous.plan.id)localStorage.removeItem(KEY+k+p.id);});
            if(keep.trip){var list=readTrips(),at=list.findIndex(function(t){return t.id===keep.trip.id;});if(at>=0)list[at]=keep.trip;else list.unshift(keep.trip);writeTrips(list);}
            state.answers=previous.answers;showPlan(previous.plan,true);
        });
        toastEl.setAttribute('data-testid','plan-toast');toastEl.querySelector('button').setAttribute('data-testid','plan-undo');
    }
    function checkoutPicks(opts){
        opts=opts&&(opts.ai===true||opts.resume===true)?opts:null; // click handlers pass an Event
        if(window.goNowAccount&&window.goNowAccount.group&&!window.goNowAccount.owner())return;
        if(window.goNowAccount?.group){var voted=Object.keys(window.goNowAccount.group.votes||{}).filter(function(id){return window.goNowAccount.group.votes[id].length;});var catalog=pickCatalog();['activities','restaurants'].forEach(function(key){voted.forEach(function(id){if(catalog[key].some(function(p){return p.id===id;})&&!state.answers.picks[key].includes(id))state.answers.picks[key].push(id);});});}
        if(editingPicks){updatePicks();return;}
        state.answers.level=PickScheduler.pace(state.answers);
        var p=Engine.buildTemplatePlan(state.answers,Engine.matchDestination(state.answers.destination));
        var picked=[].concat(state.answers.picks.activities||[],state.answers.picks.restaurants||[]);
        if(!picked.length){state.viewing='live';p.curatedMismatch=false;p.banner='';showPlan(Engine.applyAgeRules(p,state.answers),false);return;}
        var savedTrip=readTrips().find(function(t){return t.id===state.tripId;});
        var args=Object.assign({},state.answers,{start:p.start,end:p.end,builderFlightTime:savedTrip&&savedTrip.builder&&savedTrip.builder.flightTime});
        var result=window.PickScheduler.schedule(args,pickCatalog());
        // A saved AI arrangement is replayed through the planner on reload: no new AI call, same days.
        var key=aiKey(args),saved=state.answers.aiPlan&&state.answers.aiPlan.key===key?state.answers.aiPlan:null;
        if(!(opts&&opts.ai)&&saved&&saved.stops){var again=PickScheduler.schedule(args,pickCatalog(),{prefer:saved.stops});if(again.aiPlaced&&again.unfit.length<=result.unfit.length&&again.bookingIssues.length<=result.bookingIssues.length){finishCheckout(p,again,saved);return;}}
        if(window.GoNowAI&&!state.shared&&(opts&&opts.ai||!(opts&&opts.resume)&&!saved&&GoNowAI.autoPlan())){aiCheckout(p,args,result,Object.assign({key:key},opts||{}));return;}
        finishCheckout(p,result);
    }
    function finishCheckout(p,result,ai,resume){
        state.viewing='live';
        var trips=readTrips(),trip=trips.find(function(t){return t.id===state.tripId;});
        if(trip&&!state.shared){trip.confirmed=false;trip.snapshot=null;writeTrips(trips);}
        result.days.forEach(function(d){var template=p.days.find(function(t){return t.date===d.date;});if(template&&template.car)d.car=template.car;});
        p.destination=state.answers.destination;p.destinationId=Engine.matchDestination(state.answers.destination).id;if(pickCatalog().generic)p.destinationId=GoNowPlaceSource.slug(state.answers.destination);
        var pickBase=p.destinationId+'-picks-'+p.start,ownId=trip&&trip.planId&&String(trip.planId).indexOf(pickBase)===0?trip.planId:'';
        var pickTaken=readTrips().some(function(t){return t.id!==state.tripId&&(t.planId===pickBase||(t.plan&&t.plan.id===pickBase));});
        p.id=ownId||(pickTaken?pickBase+'-'+Date.now().toString(36):pickBase);p.days=result.days;p.unfit=result.unfit;p.bookingIssues=result.bookingIssues;p.curatedMismatch=false;p.banner='';
        p.start=result.days[0].date;p.end=result.days[result.days.length-1].date;p.flightTime=result.flightTime;
        p.meta=Engine.planMeta(p.start,p.end,p.days.length,state.answers);
        result.days.forEach(function(d){d.items.forEach(function(i){if(i.photo)ITEM_PHOTOS[i.id]=i.photo;});});
        if(ai)p.ai={note:ai.note||'',placed:result.aiPlaced||0};
        showPlan(Engine.applyAgeRules(p,state.answers),!!resume);
    }
    // Free AI (js/gemini.js) proposes days and times; PickScheduler still checks every stop. Any failure keeps the standard plan.
    var aiRun=0;
    function aiDates(start,end){var out=[];for(var t=Date.parse(start+'T12:00:00Z');t<=Date.parse(end+'T12:00:00Z')&&out.length<31;t+=86400000)out.push(new Date(t).toISOString().slice(0,10));return out;}
    function aiPlanInput(args,p){
        var c=pickCatalog(),picks=args.picks||{},dates=aiDates(p.start,p.end),hm=GoNowAI.hm;
        var care=window.GoNowConstraints?GoNowConstraints.neutral(args):null;
        var chosen=c.activities.concat(c.restaurants).filter(function(i){if(care&&GoNowConstraints.blocks(i,care))return false;return i.reservation||(picks.activities||[]).includes(i.id)||(picks.restaurants||[]).includes(i.id);});
        var fw=GoNowFlights.windowFor(Object.assign({},args)),dep=PickScheduler.departure(Object.assign({},args,{generic:c.generic})),T=window.GoNowTheme;
        var feel={};dates.forEach(function(d){feel[d]=T?T.LABEL[T.stateName(T.valueFor(d))]:'High';});
        var wd=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
        var list=chosen.map(function(i){var h=i.parsedHours||i.hours,o={id:i.id,name:i.name,kind:i.meals?'meal':'activity',minutes:i.duration||60,area:i.area||''};if(i.meals)o.meals=i.meals;if(i.effort)o.effort=i.effort;if(i.category)o.category=i.category;if(h&&h.open!=null&&h.close!=null&&Number.isFinite(+h.open))o.hours=hm(+h.open)+'-'+hm(+h.close);var closed=(i.closed||[]).flatMap(function(r){return (r.weekdays||[]).map(function(n){return wd[n];});});if(closed.length)o.closed=closed;if(i.reservation)o.booked=i.reservation.date+' '+i.reservation.time;return o;});
        var input={destination:args.destination||'',dates:dates,pace:PickScheduler.pace(args),capacity:PickScheduler.capacity(args),arrival:hm(Math.min(1410,Math.max(1140,fw.arrivalStart)))+' (meals only)',leave:hm(dep.leave),feel:feel,weather:{},picks:list,preferences:{pace:PickScheduler.pace(args),styles:args.styles||[],food:args.foodLoves||[]},constraints:care||{}};
        var spot=planCoords(chosen);
        return Promise.race([spot?GoNowAI.weather(spot.lat,spot.lng,dates):Promise.resolve({}),new Promise(function(ok){setTimeout(function(){ok({});},3000);})]).then(function(w){Object.keys(w||{}).forEach(function(k){input.weather[k]=GoNowAI.weatherLine(w[k]);});return input;});
    }
    function aiKey(a){var picks=a.picks||{};return JSON.stringify([a.start,a.end,PickScheduler.pace(a),(picks.activities||[]).slice().sort(),(picks.restaurants||[]).slice().sort()]);}
    function aiCheckout(p,args,ruleResult,opts){
        var run=++aiRun,base=cloneData(p),prior=state.answers.aiPlan?cloneData(state.answers.aiPlan):null;
        function remember(v){if(v)state.answers.aiPlan=v;else delete state.answers.aiPlan;save();}
        function rule(note){if(opts.undo){opts.undo();toast(note);return;}finishCheckout(cloneData(base),cloneData(ruleResult));if(note)toast(note);}
        view.innerHTML='<section class="loading ai-loading" data-testid="ai-planning">'+heading('Arranging your picks','Free AI is fitting them to your pace, energy and weather.')+'<div class="spinner" aria-hidden="true"></div>'+btn(opts.undo?'Keep my plan':'Use the standard plan','ai-skip','outline')+'</section>';
        on('ai-skip',function(){aiRun++;if(!opts.undo)remember({key:opts.key,standard:true});rule('');});
        aiPlanInput(args,p).then(GoNowAI.planFromPicks).then(function(ai){
            if(run!==aiRun)return;
            var r=PickScheduler.schedule(args,pickCatalog(),{prefer:ai.stops});
            // Never accept an AI arrangement that fits fewer picks or breaks a booking.
            if(!r.aiPlaced||r.unfit.length>ruleResult.unfit.length||r.bookingIssues.length>ruleResult.bookingIssues.length){rule(opts.undo?'AI plan didn’t fit · plan unchanged':'AI plan didn’t fit · standard plan');return;}
            var undo=opts.undo;remember({key:opts.key,stops:ai.stops,note:ai.note});
            if(undo){var id=state.plan&&state.plan.id;if(id)localStorage.removeItem('gonow:daybuilder:'+id);}
            finishCheckout(cloneData(base),r,ai,!!undo);
            toast(tx('Planned with AI ·'),function(){var id=state.plan&&state.plan.id;if(undo){remember(prior);undo();return;}remember({key:opts.key,standard:true});if(id)localStorage.removeItem('gonow:daybuilder:'+id);finishCheckout(cloneData(base),cloneData(ruleResult),null,true);});
            toastEl.setAttribute('data-testid','ai-toast');
        }).catch(function(){
            if(run!==aiRun)return;
            var st=GoNowAI.status();rule(st.state==='ready'||st.state==='retry'?(opts.undo?'AI didn’t answer · plan unchanged':'AI didn’t answer · standard plan'):st.line.split(' · ')[0]+(opts.undo?' · plan unchanged':' · standard plan'));
        });
    }
    // ---------- Free AI: change the plan by voice or text (js/gemini.js) ----------
    function aiBarHTML(p){
        if(!window.GoNowAI||state.shared||state.viewing==='finished')return '';
        if(window.goNowAccount&&window.goNowAccount.group&&!window.goNowAccount.owner())return '';
        var picks=/-picks-/.test(p.id||'')&&!!pickCatalog(),st=GoNowAI.status();
        var line=p.ai&&p.ai.note?tx('Planned with AI')+' · '+p.ai.note:tx(st.line),intro=false;
        try{intro=!localStorage.getItem(KEY+'ai-intro');}catch(e){}
        return '<section class="ai-bar'+(intro?' ai-intro':'')+'" data-testid="ai-bar" aria-label="'+tx('Change your plan with AI')+'">'
            +'<div class="ai-head"><span class="ai-badge" aria-hidden="true">'+v2i('sparkle',22)+'</span><h3>'+tx('Change your plan')+'</h3><span class="ai-tag">AI</span></div>'
            +'<div class="ai-pill"><label class="ai-ask"><span class="sr-only">'+tx('Your change')+'</span><input type="text" data-testid="ai-edit-input" autocomplete="off" maxlength="300" placeholder="'+tx('Ask AI to change your plan…')+'" enterkeyhint="send"></label>'
            +'<button type="button" class="ai-send" data-testid="ai-apply" aria-label="'+tx('Apply change')+'">'+v2i('arrow',20)+'</button></div>'
            +'<div class="ai-foot"></div>'
            +'<p class="ai-status" data-testid="ai-status" role="status" aria-live="polite">'+esc(line)+'</p></section>';
    }
    // Phone: a floating AI button appears once the bar scrolls out of view; it brings the bar back and focuses the field.
    var aiFabObserver=null;
    function aiFab(bar,input){
        var fab=document.getElementById('ai-fab');
        if(!fab){fab=document.createElement('button');fab.type='button';fab.id='ai-fab';fab.className='ai-fab';fab.dataset.testid='ai-fab';fab.setAttribute('aria-label',tx('Change your plan with AI'));fab.hidden=true;fab.innerHTML=v2i('sparkle',24);document.body.appendChild(fab);}
        fab.onclick=function(){if(!input.isConnected)return;bar.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});setTimeout(function(){input.focus({preventScroll:true});},250);};
        if(!fab.dataset.bound){fab.dataset.bound='1';addEventListener('scroll',function(){if(!get('ai-bar'))fab.hidden=true;},{passive:true});addEventListener('hashchange',hideAiFab);}
        if(aiFabObserver)aiFabObserver.disconnect();
        if(!window.IntersectionObserver)return;
        aiFabObserver=new IntersectionObserver(function(es){var e=es[es.length-1];fab.hidden=!bar.isConnected||e.isIntersecting||e.boundingClientRect.top>0;});
        aiFabObserver.observe(bar);
    }
    function hideAiFab(){var fab=document.getElementById('ai-fab');if(fab&&!get('ai-bar')){fab.hidden=true;if(aiFabObserver){aiFabObserver.disconnect();aiFabObserver=null;}}}
    function aiDescribe(ok){
        if(ok.length>1)return 'Made '+ok.length+' changes';
        var o=ok[0],title=GoNowAI.short(o.title,32);
        var name=tx(title);
        if(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'){
            if(o.type==='remove'||o.landed==null)return '已将 '+name+' 移到待定时间';
            var whenZh=window.GoNowI18n.time(o.landed),dayZh=o.date!==o.from?dateLabel(o.date,{weekday:'short'})+' ':'';
            return '已将 '+name+' 移到 '+dayZh+whenZh+(o.nudged?' · 最近的空档':o.overlap?' · 和另一项重叠':'');
        }
        if(o.type==='remove')return 'Moved '+title+' to Needs a time';
        var when=o.landed==null?null:GoNowAI.clock(o.landed),day=o.date!==o.from?dateLabel(o.date,{weekday:'short'})+' ':'';
        return when?'Moved '+title+' to '+day+when+(o.nudged?' · nearest free time':o.overlap?' · overlaps a stop':''):'Moved '+title+' to Needs a time';
    }
    function aiFailLine(b){
        if(!b)return 'No change made';
        if(b.reason==='missing')return 'Couldn’t find that stop';
        if(b.reason==='locked')return tx(GoNowAI.short(b.title,80))+' '+tx('is locked');
        if(b.reason==='already')return GoNowAI.short(b.title,32)+' already needs a time';
        if(b.reason==='unclear')return 'Say a day or a time';
        return GoNowAI.short(b.title,32)+' · '+String(b.reason).replace(/^./,function(c){return c.toLowerCase();});
    }
    function bindAiBar(){
        var bar=get('ai-bar');if(!bar)return;
        var input=get('ai-edit-input'),status=get('ai-status'),apply=get('ai-apply'),busy=false;
        function done(){busy=false;apply.disabled=false;}
        function run(){
            if(busy||!window.DayBuilder||!input.isConnected)return;
            var text=input.value.trim();if(!text){status.textContent=tx('Try “Move the hike to the morning”');input.focus();return;}
            busy=true;apply.disabled=true;status.textContent=tx('Working on it…');
            var items=DayBuilder.editableItems(),dates=state.plan.days.map(function(d){return d.date;});
            GoNowAI.edit(text,items,dates).then(function(r){
                if(!r.ops.length){status.textContent=tx(r.say)||tx('Couldn’t match that · name a stop and a time');return;}
                var out=DayBuilder.applyEdits(r.ops),ok=out.results.filter(function(x){return x.ok;}),bad=out.results.filter(function(x){return !x.ok;});
                if(!ok.length){status.textContent=aiFailLine(bad[0]);return;}
                input.value='';
                var msg=aiDescribe(ok)+(bad.length?' · '+aiFailLine(bad[0]):'');
                status.replaceChildren();
                var text=document.createElement('span');text.className='ai-status-text';text.textContent=msg;status.append(text);
                var undo=document.createElement('button');
                undo.type='button';undo.className='ai-undo';undo.dataset.testid='undo';undo.textContent='↶ '+tx('Undo');
                undo.onclick=function(){DayBuilder.restore(out.before);status.textContent=tx('Change undone');};
                status.append(undo);
            }).catch(function(){var st=GoNowAI.status();status.textContent=st.state==='ready'?tx('AI didn’t answer · try a simpler change'):tx(st.line);}).then(done,done);
        }
        apply.onclick=run;
        input.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();run();}});
        var pill=bar.querySelector('.ai-pill'),foot=bar.querySelector('.ai-foot');
        setupVoice('ai-edit-input','ai-',{replace:true,onFinal:run,icon:v2i('mic',20),place:function(b,row){b.classList.add('ai-mic');pill.insertBefore(b,pill.querySelector('.ai-send'));if(row){row.classList.add('ai-voice-row');foot.appendChild(row);}}});
        if(bar.classList.contains('ai-intro')){try{localStorage.setItem(KEY+'ai-intro','1');}catch(e){}}
        aiFab(bar,input);
    }
    // ---------- Free daily weather (Open-Meteo, no key) ----------
    var weatherDays={},weatherFor='';
    function loadWeather(p){
        if(!window.GoNowAI||!p||!p.days||!p.days.length)return;
        var id=p.id+':'+p.days[0].date+':'+p.days.length;if(weatherFor===id){paintWeather(document);return;}
        weatherFor=id;weatherDays={};
        var spot=planCoords(p.days.flatMap(function(d){return d.items||[];}));if(!spot)return;
        GoNowAI.weather(spot.lat,spot.lng,p.days.map(function(d){return d.date;})).then(function(w){if(weatherFor!==id)return;weatherDays=w||{};paintWeather(document);});
    }
    function paintWeather(scope){
        (scope||document).querySelectorAll('[data-weather-date]').forEach(function(node){
            var date=node.getAttribute('data-weather-date'),w=weatherDays[date];if(!w){node.hidden=true;return;}
            var stops=GoNowAI.wet(w)&&window.DayBuilder&&DayBuilder.editableItems?DayBuilder.editableItems().filter(function(i){return i.date===date&&i.start!=null;}):[];
            var outdoor=stops.filter(function(i){return /outdoor|water|beach|hike|park/i.test(i.category||'');}).map(function(i){return i.title;});
            var tip=GoNowAI.wet(w)&&outdoor.length?'<p data-testid="weather-tip">'+tx('Rain likely · consider moving')+' '+esc(outdoor.slice(0,2).map(function(t){return GoNowAI.short(t,28);}).join(' or '))+'</p>':'';
            var open=node.querySelector('details')&&node.querySelector('details').open;
            node.innerHTML='<details'+(open?' open':'')+'><summary>'+v2i(w.icon,16)+'<span>'+esc(GoNowAI.weatherLine(w))+'</span></summary><p>'+(w.kind==='forecast'?tx('Forecast'):tx('Typical for this date · not a forecast'))+' · <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a></p>'+tip+'</details>';
            node.hidden=false;
        });
    }
    function planCoords(items){
        var pts=(items||[]).filter(function(i){return Number.isFinite(+i.lat)&&Number.isFinite(+i.lng)&&(+i.lat||+i.lng);}).map(function(i){return [+i.lat,+i.lng];});
        if(pts.length){var mid=function(k){var v=pts.map(function(x){return x[k];}).sort(function(a,b){return a-b;});return v[Math.floor(v.length/2)];};return {lat:mid(0),lng:mid(1)};}
        var id=window.Engine&&Engine.matchDestination?Engine.matchDestination(state.answers.destination||'').id:'',info=window.LocalInfo&&LocalInfo.table[id];
        return info?{lat:info.latitude,lng:info.longitude}:null;
    }

    function uiClock(mins){return window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?window.GoNowI18n.time(mins):DayBuilder.clock(mins);}
    function uiDuration(mins){if(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')return mins<60?mins+' 分钟':(mins%60?(mins/60).toFixed(1):mins/60)+' 小时';return PickCatalog.duration(mins);}
    function pickDetailHTML(i, food, credit, selected){
        var zh=window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans';
        var days=(i.closedDays||[]).map(function(d){return zh?['周日','周一','周二','周三','周四','周五','周六'][d]:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d];}).join(zh?'、':', ');
        var booked='';
        if(i.reservation){var mins=Number(i.reservation.time.slice(0,2))*60+Number(i.reservation.time.slice(3));booked='<p>'+v2i('lock',14)+t('pick.booked')+' '+esc(zh?window.GoNowI18n.date(i.reservation.date)+' '+window.GoNowI18n.time(mins):i.reservation.date+' '+i.reservation.time)+'</p>';}
        return '<button id="pick-close" aria-label="'+esc(t('common.close'))+'">×</button><img class="pick-detail-photo" src="'+i.photo+'" alt="'+esc(tx(i.name))+'">'+(i.exampleDish?'<small>'+t('pick.exampleDish')+'</small>':'')+(credit?'<small class="pick-photo-credit">'+tx('Photo:')+' <span data-user-content><a href="'+credit.photoUrl+'" target="_blank" rel="noopener">'+esc(credit.photographer)+'</a> · '+esc(credit.license)+'</span></small>':'')+'<h2>'+esc(tx(i.name))+'</h2><p>'+esc(tx(i.intro))+'</p><p>'+t('pick.hours')+' · '+uiClock(i.hours.open)+'–'+uiClock(i.hours.close)+'</p>'+(days?'<p>'+t('pick.closed')+' · '+days+'</p>':'')+(i.closedDates&&i.closedDates.length?'<p>'+t('pick.closed')+' · '+esc(i.closedDates.join(', '))+'</p>':'')+'<p>'+t('pick.howLong')+' · '+uiDuration(i.duration)+'</p><p>'+t('pick.price')+' · '+esc(tx(i.price))+'</p>'+booked+(food?'<h3>'+t('pick.sampleMenu')+'</h3>'+(i.sampleMenu||[]).map(function(m){return '<p>'+esc(tx(m.name))+' · '+esc(m.price)+'</p>';}).join(''):'')+'<h3>'+t('pick.sampleReviews')+'</h3>'+(i.sampleReviews||[]).map(function(r){return '<p>'+r.stars+' ★ · '+esc(tx(r.text))+'</p>';}).join('')+(!i.reservation&&!pickLocked(i.id)?'<footer class="pick-detail-footer"><button class="'+(selected?'outline':'primary')+' full" id="pick-detail-toggle">'+(selected?t('pick.remove'):t('pick.add'))+'</button></footer>':'');
    }
    function nearbyDetailHTML(p, selected){
        var hours=p.parsedHours&&p.openingHours?p.openingHours:t('pick.hoursMissing');
        var src=window.GoNowPlaceSource&&GoNowPlaceSource.photoSrc?GoNowPlaceSource.photoSrc(p.photo):p.photo;
        var img=src?'<img class="pick-detail-photo" src="'+esc(src)+'" alt="'+esc(tx(p.name))+'">':'';
        return '<button id="pick-close" aria-label="'+esc(t('common.close'))+'">×</button>'+img+'<h2>'+esc(tx(p.name))+'</h2>'+(p.intro?'<p>'+esc(tx(p.intro))+'</p>':'')+(p.rating?'<p>'+esc(GoNowPlaceSource.ratingLabel(p))+' '+t('pick.onGoogle')+'</p>':'')+'<p>'+esc(hours)+'</p><p>'+t('pick.howLong')+' · '+esc(GoNowPlaceSource.durationLabel(p))+'</p><p>'+t('pick.effort')+' · '+esc(tx(p.effort))+'</p>'+(p.address?'<p>'+esc(p.address)+'</p>':p.area?'<p>'+esc(tx(p.area))+'</p>':'')+'<p><a href="'+esc(safeHref(p.mapUrl))+'" target="_blank" rel="noopener">'+t('pick.openMap')+'</a></p>'+(p.photo&&p.creditUrl&&p.source!=='google'?'<small class="pick-photo-credit"><a href="'+esc(p.creditUrl)+'" target="_blank" rel="noopener">'+labelText('Photo:')+' '+labelText('Wikimedia Commons')+'</a></small>':'')+'<footer class="pick-detail-footer"><button class="primary full" id="pick-detail-toggle">'+(selected?t('pick.remove'):t('pick.add'))+'</button></footer>';
    }
    function pickScreen(){
        var food=state.screen==='pick-food',catalog=pickCatalog(),key=food?'restaurants':'activities';
        if(!catalog||catalog.generic){nearbyPickScreen();return;}
        var a=normalizeAnswers(state.answers);
        if(!a.picks.initialized){a.picks.activities=catalog.activities.filter(function(i){return PickCatalog.eligible(i,a)&&PickCatalog.must(i,a);}).map(function(i){return i.id;});a.picks.initialized=true;}
        var from=a.start||'2026-11-25',to=a.end||'2026-11-29';catalog.restaurants.filter(function(i){return i.reservation&&i.reservation.date>=from&&i.reservation.date<=to&&(!window.GoNowBudget||GoNowBudget.fits(i,a)||GoNowBudget.explicit(a,i));}).forEach(function(i){if(!a.picks.restaurants.includes(i.id))a.picks.restaurants.push(i.id);});save();
        var chips=food?['All','Breakfast','Lunch','Dinner','Snacks']:['All','Outdoors','Water','Culture','Shopping','Chill'];
        view.innerHTML='<section class="shell pick-screen" data-testid="'+state.screen+'"><h1>'+tx(food?'Pick restaurants':'Pick activities')+'</h1><div class="pick-chips">'+chips.map(function(c){return '<button data-pick-filter="'+c+'" aria-pressed="'+(pickFilter===c)+'">'+tx(c)+'</button>';}).join('')+'</div><label class="pick-search">'+tx('Search')+'<input type="search" data-testid="pick-search" value="'+esc(pickQuery)+'"></label><p class="muted">'+tx('Sample places for now')+'</p><div id="pick-results"></div><div class="pick-footer"><button data-testid="pick-back">'+tx('Back')+'</button><span id="pick-count" aria-live="polite"></span>'+btn(food?(editingPicks?tx('Update plan'):tx('See my plan')):'Next: restaurants','pick-next','primary')+'</div></section>';
        function results(){
            var items=PickCatalog.filter(catalog[key],pickQuery,pickFilter,a),mixed=!!pickQuery||pickFilter!=='All';
            function cards(list){return '<div class="pick-grid">'+list.map(function(i){var selected=a.picks[key].includes(i.id),locked=!!i.reservation||pickLocked(i.id);return '<article class="pick-card '+(selected?'picked':'')+'" data-testid="pick-card" data-pick-id="'+i.id+'"><button class="pick-toggle" data-pick-toggle="'+i.id+'" aria-pressed="'+selected+'" aria-label="'+esc(tx(i.name))+'" '+(locked?'aria-disabled="true"':'')+'><img src="'+i.photo+'" alt="'+esc(tx(i.name))+'"><span><strong>'+esc(tx(i.name))+'</strong><small>'+(locked&&food&&mixed&&i.section==='picks'?v2i('leaf',14)+tx('GoNow Pick'):esc((function(){var zh=window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans';if(!zh)return food?i.cuisine+' · '+i.area+' · '+i.price:PickCatalog.duration(i.duration)+' · '+i.effort+' · '+i.price;var dur=i.duration<60?i.duration+' 分钟':(i.duration%60? (i.duration/60).toFixed(1):i.duration/60)+' 小时';var price=i.price==='Free'?'免费':(String(i.price).match(/\d+/)? '每人'+String(i.price).match(/\d+/)[0]+'美元':i.price);var effort={Easy:'轻松',Moderate:'适中',Active:'运动量大'}[i.effort]||tx(i.effort||'');return food?tx(i.cuisine)+' · '+tx(i.area)+' · '+price:dur+' · '+effort+' · '+price;})(),true))+'</small>'+(pickLocked(i.id)?'<small>'+tx('Locked')+'</small>':locked?'<small>'+v2i('lock',14)+(function(){var mins=Number(i.reservation.time.slice(0,2))*60+Number(i.reservation.time.slice(3));if(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')return '已订 '+window.GoNowI18n.weekday(i.reservation.date)+' '+window.GoNowI18n.time(mins);return 'Booked '+new Date(i.reservation.date+'T12:00:00').toLocaleDateString('en-US',{weekday:'short'})+' '+DayBuilder.clock(mins);})()+'</small>':!food&&PickCatalog.must(i,a)?'<small>'+tx('Must-do')+'</small>':food&&mixed&&i.section==='picks'?'<small>'+v2i('leaf',14)+tx('GoNow Pick')+'</small>':'')+'</span><b aria-hidden="true">'+(selected?'✓':'')+'</b></button><button class="pick-info" data-pick-info="'+i.id+'" aria-label="'+tx('Details')+(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?'：':': ')+esc(tx(i.name))+'">ⓘ</button></article>';}).join('')+'</div>';}
            document.getElementById('pick-results').innerHTML=!items.length?'<p>'+tx('No matches · try another word')+'</p>':food&&!mixed?['popular','picks'].map(function(s){return '<h2>'+(s==='popular'?tx('Popular'):tx('GoNow Picks'))+'</h2>'+cards(items.filter(function(i){return i.section===s;}));}).join(''):cards(items);
            var count=a.picks[key].length,total=catalog.activities.filter(function(i){return a.picks.activities.includes(i.id);}).reduce(function(s,i){return s+i.duration;},0);
            var daysNeeded=Math.max(1,Math.ceil(total/PickScheduler.capacity(a)));document.getElementById('pick-count').textContent=food?(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?'已选 '+count:'Picked '+count):(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?(count?'已选 '+count+' · 大约 '+daysNeeded+' 天':'已选 0'):PickCatalog.count(count,total,PickScheduler.capacity(a)));var over=a.picks[key].some(function(id){var item=catalog[key].find(function(p){return p.id===id;});return item&&window.GoNowBudget&&item.price&&!GoNowBudget.fits(item,a);});var hint=document.getElementById('budget-hint');if(over&&!hint){hint=document.createElement('p');hint.id='budget-hint';hint.dataset.testid='budget-hint';hint.className='budget-hint';document.getElementById('pick-count').parentNode.appendChild(hint);}if(hint){hint.hidden=!over;hint.textContent=over?t('budget.hint'):'';}
            view.querySelectorAll('[data-pick-toggle]').forEach(function(b){b.onclick=function(){var i=catalog[key].find(function(i){return i.id===b.dataset.pickToggle;});if(i.reservation||pickLocked(i.id))return;a.picks[key]=a.picks[key].includes(i.id)?a.picks[key].filter(function(id){return id!==i.id;}):a.picks[key].concat(i.id);save();results();};});
            view.querySelectorAll('[data-pick-info]').forEach(function(b){b.onclick=function(){var i=catalog[key].find(function(i){return i.id===b.dataset.pickInfo;}),sheet=document.getElementById('sheet'),credit=window.PHOTO_CREDITS.find(function(c){return i.photo==='images/'+c.id+'.jpg';});sheet.innerHTML=pickDetailHTML(i, food, credit, a.picks[key].includes(i.id));sheet.setAttribute('data-testid','pick-details');sheet.showModal();document.getElementById('pick-close').onclick=function(){sheet.close();};if(document.getElementById('pick-detail-toggle'))document.getElementById('pick-detail-toggle').onclick=function(){view.querySelector('[data-pick-toggle="'+i.id+'"]').click();sheet.close();};};});
        }
        results();view.querySelectorAll('[data-pick-filter]').forEach(function(b){b.onclick=function(){pickFilter=b.dataset.pickFilter;pickScreen();};});view.querySelector('input').oninput=function(e){pickQuery=e.target.value;results();};
        on('pick-back',function(){if(!food&&editingPicks){state.answers=editingPicks.answers;editingPicks=null;save();go('plan');return;}pickFilter='All';pickQuery='';go(food?'pick-activities':pickBackPage());});on('pick-next',function(){pickFilter='All';pickQuery='';if(food)checkoutPicks();else go('pick-food');});
    }

    function nearbyPickScreen(){
        var labelText=typeof tx==='function'?tx:function(s){return s;};
        var food=state.screen==='pick-food',screen=state.screen,city=state.answers.destination,key=food?'restaurants':'activities',identity=nearbyKey(),catalog=nearbyCatalogs[identity];
        var credit=catalog&&catalog.source==='google'?'<small class="place-attribution">Places data © Google Maps</small>':'<small class="place-attribution">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></small>';
        if(!catalog){
            view.innerHTML='<section class="shell pick-screen" data-testid="'+screen+'"><p role="status" data-testid="place-loading">Finding places near '+esc(city)+'…</p><div class="pick-skeletons" aria-hidden="true">'+'<div class="pick-skeleton"><span></span><i></i><i></i></div>'.repeat(6)+'</div>'+btn('Skip · plan without picks','pick-skip-loading','outline')+credit+'</section>';
            on('pick-skip-loading',function(){state.answers.picks={activities:[],restaurants:[],initialized:false};generate(false,true);});
            if(!nearbySource)nearbySource=makeSource();
            var hotel=state.answers.hotelCoordinates||state.answers.hotelCoords;
            function failure(){
                // A half-loaded (partial) list never stands in for the full catalog after a failure.
                if(nearbyCatalogs[identity]&&nearbyCatalogs[identity].partial)delete nearbyCatalogs[identity];
                if(nearbyKey()!==identity||state.screen!==screen)return;
                view.innerHTML='<section class="shell pick-screen" data-testid="'+screen+'"><p role="status" data-testid="place-failure">Couldn’t load places nearby. Try again or plan without picks.</p><div class="row">'+btn('Try again','pick-retry','outline')+btn('Plan without picks','pick-fallback','primary')+'</div>'+credit+'</section>';
                on('pick-retry',function(){nearbyPickScreen();});
                on('pick-fallback',function(){state.answers.picks={activities:[],restaurants:[],initialized:false};generate(false,true);});
            }
            var started=Date.now(),shownPartial=false;
            // The first half of the categories can render while the rest arrives.
            var onPartial=function(partial){if(nearbyCatalogs[identity]||nearbyKey()!==identity||state.screen!==screen)return;if(!(food?partial.restaurants:partial.activities).length)return;shownPartial=true;nearbyCatalogs[identity]=partial;nearbyPickScreen();};
            Promise.resolve().then(function(){return nearbySource.load(city,hotel,{onPartial:onPartial});}).then(function(result){
                window.__placeTiming={city:city,source:result.source||'none',ms:Date.now()-started};
                if(shownPartial&&result.catalog&&nearbyCatalogs[identity]&&nearbyCatalogs[identity].partial){nearbyCatalogs[identity]=result.catalog;storeCatalog(identity,result.catalog);if(nearbyKey()===identity&&/^pick-(activities|food)$/.test(state.screen))nearbyPickScreen();return;}
                if(result.catalog){nearbyCatalogs[identity]=result.catalog;storeCatalog(identity,result.catalog);}
                if(nearbyKey()!==identity||state.screen!==screen)return;
                if(result.fallback||!result.catalog)failure();
                else nearbyPickScreen();
            }).catch(failure);return;
        }
        var a=normalizeAnswers(state.answers);
        if(a.picks.city!==identity){a.picks={activities:[],restaurants:[],initialized:true,city:identity};var paceCount=a.level==='athlete'?4:a.level==='gentle'?2:3;a.picks.activities=PickCatalog.choose(catalog.activities,a,paceCount);a.picks.restaurants=PickCatalog.choose(catalog.restaurants,a,3);}
        save();
        var chips=food?['All','Breakfast','Lunch','Dinner','Snacks']:['All'].concat(Array.from(new Set(catalog.activities.map(function(p){return p.category;}))));
        view.innerHTML='<section class="shell pick-screen nearby-picks" data-testid="'+screen+'"><h1>Pick '+(food?'restaurants':'activities')+'</h1><div class="pick-chips">'+chips.map(function(c){return '<button data-pick-filter="'+esc(c)+'" aria-pressed="'+(pickFilter===c)+'">'+esc(c)+'</button>';}).join('')+'</div><label class="pick-search">Search<input type="search" data-testid="pick-search" value="'+esc(pickQuery)+'"></label><div id="pick-results"></div>'+credit+'<div class="pick-footer"><button data-testid="pick-back">'+labelText('Back')+'</button><span id="pick-count" aria-live="polite"></span>'+btn(food?(editingPicks?tx('Update plan'):tx('See my plan')):'Next: restaurants','pick-next','primary')+'</div></section>';
        var observer;
        function media(p,detail){var src=window.GoNowPlaceSource&&GoNowPlaceSource.photoSrc?GoNowPlaceSource.photoSrc(p.photo):p.photo;return src?'<img loading="lazy" '+(detail?'class="pick-detail-photo" ':'')+'src="'+esc(src)+'" alt="'+esc(p.name)+'">'+(detail?photoCreditHtml(p,true):''):GoNowPlaceSource.placeholder(p);}
        // Google Places photos: linked author credit on every card and in details, plus "Google" attribution.
        // On cards it sits outside the pick button (no link nested in a button), over the photo's bottom edge.
        function photoCreditHtml(p,detail){if(p.source!=='google'||!p.creditName)return '';var src=window.GoNowPlaceSource&&GoNowPlaceSource.photoSrc?GoNowPlaceSource.photoSrc(p.photo):p.photo;if(!src)return '';
            return '<small class="photo-credit'+(detail?'':' card-credit')+'" data-testid="photo-credit">'+labelText('Photo:')+' '+(p.creditUrl&&/^https:\/\//.test(p.creditUrl)?'<span data-user-content><a href="'+esc(p.creditUrl)+'" target="_blank" rel="noopener">'+esc(p.creditName)+'</a></span>':'<span data-user-content>'+esc(p.creditName)+'</span>')+(detail?' · Google':'')+'</small>';}
        function details(p){
            var sheet=document.getElementById('sheet');
            sheet.innerHTML=nearbyDetailHTML(p, a.picks[key].includes(p.id));
            sheet.setAttribute('data-testid','pick-details');sheet.showModal();document.getElementById('pick-close').onclick=function(){sheet.close();};document.getElementById('pick-detail-toggle').onclick=function(){toggle(p.id);sheet.close();};
        }
        function toggle(id){if(pickLocked(id))return;a.picks[key]=a.picks[key].includes(id)?a.picks[key].filter(function(x){return x!==id;}):a.picks[key].concat(id);save();results();}
        function results(){
            if(observer)observer.disconnect();
            var items=PickCatalog.filter(catalog[key],pickQuery,pickFilter,a);
            document.getElementById('pick-results').innerHTML=(items.length?'<h2>'+labelText('Popular nearby')+'</h2>':'')+(!items.length?'<p>'+(catalog[key].length?labelText('No matches · try another word'):labelText('No places found nearby'))+'</p>':'<div class="pick-grid">'+items.map(function(p){var selected=a.picks[key].includes(p.id);var line=GoNowPlaceSource.cardLine(p);if(p.area&&line.indexOf(p.area)<0)line=p.area+' · '+line;var because=PickCatalog.why(p,a);return '<article class="pick-card '+(selected?'picked':'')+'" data-testid="pick-card" data-pick-id="'+p.id+'"><button class="pick-toggle" data-pick-toggle="'+p.id+'" aria-label="'+esc(p.name)+'" aria-pressed="'+selected+'" '+(pickLocked(p.id)?'aria-disabled="true"':'')+'><div class="place-media">'+media(p,false)+'</div><span><strong>'+esc(p.name)+'</strong><small>'+esc(line)+'</small>'+(because?'<small data-testid="pick-why">'+esc(because)+'</small>':'')+(pickLocked(p.id)?'<small>'+labelText('Locked')+'</small>':'')+'</span><b aria-hidden="true">'+(selected?'✓':'')+'</b></button><button class="pick-info" data-pick-info="'+p.id+'" aria-label="Details: '+esc(p.name)+'">ⓘ</button>'+photoCreditHtml(p,false)+'</article>';}).join('')+'</div>');
            document.getElementById('pick-count').textContent=food?'Picked '+a.picks.restaurants.length:PickCatalog.count(a.picks.activities.length,catalog.activities.filter(function(p){return a.picks.activities.includes(p.id);}).reduce(function(n,p){return n+p.duration;},0),PickScheduler.capacity(a));
            view.querySelectorAll('[data-pick-toggle]').forEach(function(b){b.onclick=function(){toggle(b.dataset.pickToggle);};});
            view.querySelectorAll('[data-pick-info]').forEach(function(b){b.onclick=function(){details(catalog[key].find(function(p){return p.id===b.dataset.pickInfo;}));};});
            function hydrate(el){var p=items.find(function(p){return p.id===el.dataset.pickId;});if(!p||(!p.wikipedia&&!p.wikidata))return;if(!nearbySource)nearbySource=makeSource();nearbySource.enrich(p).then(function(){if(!el.isConnected)return;el.querySelector('.place-media').innerHTML=media(p,false);var img=el.querySelector('img');if(img)img.onerror=function(){p.photo='';el.querySelector('.place-media').innerHTML=media(p,false);};});}
            if(window.IntersectionObserver){observer=new IntersectionObserver(function(entries){entries.forEach(function(e){if(e.isIntersecting){observer.unobserve(e.target);hydrate(e.target);}});});view.querySelectorAll('[data-pick-id]').forEach(function(el){observer.observe(el);});}
        }
        results();view.querySelector('input').oninput=function(e){pickQuery=e.target.value;results();};
        view.querySelectorAll('[data-pick-filter]').forEach(function(b){b.onclick=function(){pickFilter=b.dataset.pickFilter;nearbyPickScreen();};});
        on('pick-back',function(){if(observer)observer.disconnect();if(!food&&editingPicks){state.answers=editingPicks.answers;editingPicks=null;save();go('plan');return;}pickFilter='All';pickQuery='';go(food?'pick-activities':pickBackPage());});on('pick-next',function(){if(observer)observer.disconnect();pickFilter='All';pickQuery='';if(food)checkoutPicks();else go('pick-food');});
    }

    function generate(resume,withoutPicks) {
        normalizeAnswers(state.answers);
        if(resume&&!openingDemo&&state.answers.picks&&state.answers.picks.initialized&&pickCatalog()){checkoutPicks({resume:true});return;}
        if(!resume&&!withoutPicks&&!openingDemo&&state.answers.mode!=='local'&&(pickCatalog()||window.GoNowPlaceSource)){state.answers.pickBack=['fork'].concat(extra).includes(state.screen)?state.screen:pickBackPage();pickFilter='All';pickQuery='';go('pick-activities');return;}
        normalizeAnswers(state.answers);
        var generation=++activeGeneration;
        go('loading');
        var lines=['Checking the weather for your dates…', 'Finding places to stay…', 'Lining up meals near your hotel…', 'Ordering sights by the best time to go…', 'Adding what to bring…'], i=0;
        var timer=setInterval(function() {
            var el=document.getElementById('loading-line');
            if(el)el.textContent=lines[++i%lines.length];
        }, 2500);
        AI.generatePlan(state.answers, {fast:!!resume,demo:openingDemo}).then(function(plan) {
            clearInterval(timer);openingDemo=false;
            if(generation!==activeGeneration)return;
            try {
                showPlan(plan, resume);
            } catch(err) {
                console.error(err);
                failed();
            }
        }, function(err) {
            clearInterval(timer);openingDemo=false;
            if(generation!==activeGeneration)return;
            console.error(err);
            failed();
        });
    }
    function failed() {
        view.innerHTML='<section class="question">'+heading('Let’s try your plan again.', 'Your answers are saved.')+'<div class="row">'+btn('Try again', 'retry', 'primary')+btn('Edit answers', 'retry-edit', 'outline')+'</div></section>';
        on('retry', function(){ generate(); });
        on('retry-edit', function(){ go('dates'); });
    }
    function showPlan(plan, resume) {
            state.plan=plan;
            state.packed=state.shared?{}:read(KEY+'packing:'+plan.id,  {});
            state.packMeta=state.shared?{}:read(KEY+'packing-meta:'+plan.id,  {});
            if(state.viewing==='finished'){
                var frozen=currentTrip();
                state.edits=frozen&&frozen.snapshot?cloneData(frozen.snapshot.edits):{};
            } else {
                state.edits=state.shared?state.sharedEdits:read(KEY+'edits:'+plan.id, {});
            }
            if(state.viewing!=='finished'&&(state.edits.quantities||state.edits.customPacking)) {
                state.packMeta.quantities=Object.assign({}, state.edits.quantities||{}, state.packMeta.quantities||{});
                state.packMeta.customPacking=(state.packMeta.customPacking||[]).concat(state.edits.customPacking||[]);
                delete state.edits.quantities;
                delete state.edits.customPacking;
                write(KEY+'edits:'+plan.id, state.edits);
                write(KEY+'packing-meta:'+plan.id, state.packMeta);
            }
            state.tab='plan';
            write(KEY+'lastTrip',  {
                answers:state.answers,
                id:plan.id
            });
            if(!resume){earn('Finished a plan');if(extra.every(function(k){return (state.answers.completed||[]).includes(k);}))earn('Personalized food, pace and musts');}
            if(!state.tripId&&!state.shared)state.tripId='trip-'+Date.now().toString(36);
            var next=state.afterPlan||'plan';
            state.afterPlan=null;
            go(next);
            rememberTrip();
    }
    function packingGroups() {
        function packingLabel(value){
            return String(value==null?'':value).replace(/\s+/g,' ').trim();
        }
        function packingGroupName(group, items, index){
            var named=packingLabel(group&&(group.group||group.name||group.category||group.title||group.label||group.heading));
            if(named)return named;
            var blob=(items||[]).map(function(it){return (it.id||'')+' '+(it.name||'');}).join(' ').toLowerCase();
            if(/passport|photo id|\bid\b|document|wallet|cash|confirm|qr/.test(blob))return 'Documents';
            if(/swim|sunscreen|beach|towel|reef|snorkel/.test(blob))return 'Beach & water';
            if(/shirt|shoe|cloth|outfit|jacket|sock|underwear/.test(blob))return 'Clothes';
            if(/tooth|toiletr|medic|shampoo|lotion/.test(blob))return 'Toiletries';
            if(/phone|charger|adapter|battery|camera|cable/.test(blob))return 'Tech';
            return ['Documents','Clothes','Toiletries','Gear','Health','Extras'][index%6];
        }
        function packingSource(plan){
            var raw=plan&&plan.packing;
            if(Array.isArray(raw))return raw;
            if(raw&&typeof raw==='object')return Object.keys(raw).map(function(key){var value=raw[key];return Array.isArray(value)?{group:key,items:value}:value;});
            return [];
        }
        var groups=packingSource(state.plan).map(function(entry, index){
            var box=Array.isArray(entry)?{items:entry}:entry||{};
            var rawItems=Array.isArray(box.items)?box.items:Array.isArray(box.list)?box.list:Array.isArray(box.packing)?box.packing:[];
            var items=rawItems.map(function(it, n){
                if(typeof it==='string')it={name:it};
                if(!it||typeof it!=='object')return null;
                var name=packingLabel(it.name||it.title||it.label||it.text);
                if(!name)return null;
                var qty=Math.max(1, Math.min(99, Number(it.qty!=null?it.qty:it.quantity)||1));
                return {id:packingLabel(it.id)||('pack-'+index+'-'+n), name:name, qty:qty, from:Array.isArray(it.from)?it.from:[]};
            }).filter(Boolean);
            return {group:packingGroupName(box, items, index), items:items};
        }).filter(function(g){return g.items.length;});
        (state.packMeta.customPacking||[]).forEach(function(item) {
            var name=packingLabel(item&&(item.name||item.title));
            if(!name)return;
            var title=packingLabel(item.group)||'Extras';
            var group=groups.find(function(g){return g.group===title;});
            if(!group){group={group:title,items:[]};groups.push(group);}
            group.items.push({id:item.id||('pack-custom-'+groups.length), name:name, qty:Math.max(1, Number(item.qty)||1), from:[]});
        });
        groups.forEach(function(g) {
            g.items.forEach(function(it) {
                if(state.packMeta.quantities&&state.packMeta.quantities[it.id]!=null)it.qty=state.packMeta.quantities[it.id];
            });
        });
        groups.forEach(function(g){g.items=g.items.filter(function(it){return it.id!=='insurance'&&!/travel insurance details/i.test(it.name)&&it.id!=='adapter';});});
        // A plug adapter only when the destination's plugs differ from home.
        var plug=plugAdapter();if(plug&&groups.length){var tech=groups.find(function(g){return /tech|electronic|gear/i.test(g.group);})||groups[groups.length-1];if(!tech.items.some(function(it){return it.id==='plug-adapter';}))tech.items.push({id:'plug-adapter',name:'Plug adapter (Type '+plug+')',qty:1,from:[]});}
        return groups.filter(function(g){return g.group&&g.items.length;});
    }
    function plugAdapter(){
        if(!window.LocalInfo||state.answers.mode==='local')return null;
        var id=isOahuPlan(state.plan)?'oahu':Engine.matchDestination(state.answers.destination).id,info=LocalInfo.table[id];if(!info)return null;
        // Home plugs from the home zone; an unknown home omits the line rather than guessing.
        var j=window.GoNowJetlag,h=j?homeBase(j):null;if(!h)return null;var tz=h.tz||'';
        var home=/^Europe\/(London|Dublin)$/.test(tz)?'G':/^Europe\//.test(tz)?'C/F':/^Australia\//.test(tz)?'I':/^Asia\/(Kolkata|Calcutta)$/.test(tz)?'C/D/M':/^Asia\/(Hong_Kong|Singapore|Kuala_Lumpur|Dubai)$/.test(tz)?'G':/^(America|Pacific\/Honolulu|Asia\/(Tokyo|Taipei))/.test(tz)?'A/B':null;if(!home)return null;
        return info.plugs===home?null:info.plugs;
    }
    function packingItem(id) {
        return packingGroups().flatMap(function(g) {
            return g.items;
        }).find(function(i) {
            return i.id===id;
        });
    }
    function persistPackMeta() {
        write(KEY+'packing-meta:'+state.plan.id, state.packMeta);
    }
    function persistEdits() {
        if(state.viewing==='finished')return;
        write(KEY+'edits:'+state.plan.id, state.edits);
    }
    function tick(id, value) {
        state.packed[id]=value;var r=prepRecord();r.checked['pack-'+id]=value;savePrep(r);var prepButton=get('trip-prep-button');if(prepButton)prepButton.textContent=tx(prepButtonText(prepRemaining()));
        write(KEY+'packing:'+state.plan.id, state.packed);
        document.querySelectorAll('[data-pack-id]').forEach(function(el) {
            if(el.dataset.packId===id)el.checked=value;
        });
        var all=packingGroups().flatMap(function(g) {
            return g.items;
        }), n=all.filter(function(it) {
            return state.packed[it.id];
        }).length;
        if(n>=all.length/2)earn('Packed at least half');
        var progress=document.getElementById('packing-progress');
        if(progress) {
            progress.setAttribute('aria-valuenow', n);
            progress.querySelector('span').style.width=(n/all.length*100)+'%';
        }
        var status=document.getElementById('packing-status');
        if(status)status.textContent=t('pack.progress',{packed:n,total:all.length})+(n===all.length?t('pack.allDone'):'');
        if(state.hidePacked&&state.screen==='prep')prepScreen();
    }
    function checkHTML(it, test) {
        return'<label class="checkrow"><input type="checkbox" data-testid="'+test+'" data-pack-id="'+esc(it.id)+'" '+(state.packed[it.id]?'checked':'')+'><span>'+esc(it.name)+' <small>×'+it.qty+'</small></span></label>';
    }
    function partnerLink(key, title, activity, label, testid) {
        var a=state.answers, p=state.plan||{start:a.start,end:a.end};
        var destination=isOahuPlan(p)?'Oahu, Hawaii':Engine.matchDestination(a.destination).name;
        // Only explicit airport choices are accepted; ambiguous city/region names fall back.
        var airports={'los angeles (lax)':'LAX','los angeles':'LAX','lax':'LAX','hnl':'HNL','honolulu':'HNL','oahu':'HNL','oahu, hawaii':'HNL','hawaii':'HNL','lisbon':'LIS','portugal':'LIS','kyoto':'KIX','osaka':'KIX','tokyo':'NRT','japan':'NRT','barcelona':'BCN','spain':'BCN','reykjavik':'KEF','reykjavík':'KEF','iceland':'KEF','bali':'DPS','indonesia':'DPS','cancun':'CUN','cancún':'CUN','riviera maya':'CUN','banff':'YYC','calgary':'YYC','costa rica':'SJO','cape town':'CPT','new york':'JFK','nyc':'JFK'};
        var values={destination:destination,start:p.start||'',end:p.end||'',adults:a.who==='solo'?1:a.who==='couple'?2:(a.adults||2),
            // Search on the activity name only: drop "— details" and "(notes)" so partner searches stay useful.
            query:(title?String(title).split(/\s+[—–-]\s+/)[0].replace(/\s*\([^)]*\)/g,'').trim()+' ':'')+destination,
            fromIata:(function(){var t=(a.origin||'').trim().toLowerCase();return airports[t]||airports[Object.keys(airports).filter(function(k){return t.indexOf(k)>=0;}).sort(function(x,y){return y.length-x.length;})[0]];})(),toIata:(function(){var t=destination.toLowerCase();return airports[t]||airports[Object.keys(airports).filter(function(k){return t.indexOf(k)>=0;}).sort(function(x,y){return y.length-x.length;})[0]];})(),
            yymmdd_start:(p.start||'').slice(2).replace(/-/g,''),yymmdd_end:(p.end||'').slice(2).replace(/-/g,'')};
        var href=window.gonowPartnerURL(key,values);if(!/^https:\/\//i.test(href))href='https://www.google.com/search?q='+encodeURIComponent(values.query||values.destination||'travel');
        return '<a class="partner-link" data-partner="'+key+'"'+(testid?' data-testid="'+testid+'"':activity?' data-testid="book-this"':'')+' href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(label||'Search on '+window.GONOW_AFFILIATES.partners[key].name)+'</a>';
    }
    // Keep checklist needs and item links in sync; flights remain useful even with fixed times.
    function bookingKind(it){
        if(it.kind==='flight'||it.flight||it.flightDirection)return 'flight';
        var edit=((state.edits||{}).items||{})[it.sourceId||it.id]||{};
        if(it.booked||it.fixedBooking||it.locked||edit.locked||((state.edits||{}).booked||[]).includes(it.sourceId||it.id))return '';
        if((it.kind==='stay'||/^check[ -]?in\b/i.test(it.title||''))&&state.answers&&state.answers.stay&&!state.answers.stayUnsure)return 'stay';
        if(it.kind==='meal'||it.category==='restaurant'){
            if(/food court|grab.and.go|counter spot|food stalls/i.test((it.title||'')+' '+(it.desc||'')))return '';
            if(/bakery|food truck|shave ice|walk-in/i.test(it.title||''))return '';
            if(it.reservation||it.bookable||it.needsTicket||!it.title||/reserve|reservation|dinner|restaurant|cafe|inn|seafood|drive-in/i.test(it.title||''))return 'reserve';
            return '';
        }
        if(it.bookable||it.needsTicket||it.booking||it.tour)return 'book';
        return '';
    }
    function bookingValues(){
        var a=state.answers, p=state.plan||{start:a.start,end:a.end};
        var destination=isOahuPlan(p)?'Oahu, Hawaii':Engine.matchDestination(a.destination).name;
        var airports={'los angeles (lax)':'LAX','los angeles':'LAX','lax':'LAX','hnl':'HNL','honolulu':'HNL','oahu':'HNL','hawaii':'HNL','lisbon':'LIS','portugal':'LIS','kyoto':'KIX','osaka':'KIX','tokyo':'NRT','japan':'NRT','barcelona':'BCN','spain':'BCN','reykjavik':'KEF','reykjavík':'KEF','iceland':'KEF','bali':'DPS','indonesia':'DPS','cancun':'CUN','cancún':'CUN','riviera maya':'CUN','banff':'YYC','calgary':'YYC','costa rica':'SJO','cape town':'CPT','new york':'JFK','nyc':'JFK'};
        function code(text){var t=String(text||'').trim().toLowerCase();return airports[t]||airports[Object.keys(airports).filter(function(k){return t.indexOf(k)>=0;}).sort(function(x,y){return y.length-x.length;})[0]];}
        return {destination:destination,start:p.start||'',end:p.end||'',adults:a.who==='solo'?1:a.who==='couple'?2:(a.adults||2),fromIata:code(a.origin),toIata:code(destination),yymmdd_start:(p.start||'').slice(2).replace(/-/g,''),yymmdd_end:(p.end||'').slice(2).replace(/-/g,'')};
    }
    function bookingLink(it){
        var kind=bookingKind(it);if(!kind)return '';
        var target=window.gonowItemBooking(it,{kind:kind,destination:bookingValues().destination,stay:state.answers.stay,values:bookingValues()});
        var href=/^https:\/\//i.test(target.href||'')?target.href:'https://www.google.com/search?q='+encodeURIComponent((it.title||it.name||'booking')+' '+(bookingValues().destination||''));
        return '<a class="partner-link book-btn"'+(target.partner?' data-partner="'+target.partner+'"':'')+' data-testid="'+target.testid+'" data-book-for="'+esc(it.id)+'" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(t(target.label==='Reserve'?'book.reserve':target.label==='Book flights'?'book.flights':'book.book'))+'</a>';
    }
    function itemHTML(it, dayIndex) {
        var edit=state.edits.items&&state.edits.items[it.id]|| {}, time=edit.time||it.time;
        return'<li data-item-id="'+esc(it.id)+'" id="item-'+esc(it.id)+'"><time>'+esc(time)+'</time>'+itemArticle(it)+'</li>';
    }
    // Real photos that show the stop itself (credited in credits.js).
    // Verified photographs of the stop itself. Generic island art is not reused here.
    var ITEM_PHOTOS={
        '2026-11-25-0':'images/activity-hnl.jpg',
        '2026-11-25-1':'images/activity-kahala-hotel.jpg',
        '2026-11-26-1':'images/activity-diamond-head-summit.jpg',
        '2026-11-26-5':'images/activity-kualoa.jpg',
        '2026-11-26-8':'images/activity-kahala-lagoon.jpg',
        '2026-11-26-11':'images/activity-halekulani.jpg',
        '2026-11-27-1':'images/activity-kewalo.jpg',
        '2026-11-28-1':'images/activity-lanikai.jpg',
        '2026-11-28-4':'images/activity-makapuu.jpg',
        '2026-11-28-9':'images/activity-waikiki-sunset.jpg',
        '2026-11-29-0':'images/activity-hnl.jpg'
    };
    function personalNotes(it){
        if(mergedPlan()||it.locked||!state.plan||!eachPerson())return '';
        var day=state.plan.days.find(function(d){return d.items.some(function(i){return i.id===it.id;});});
        if(!day)return '';
        return travelers().map(function(t,i){var c=window.GoNowCheckin.get('gonow.checkin.v1',day.date,personId(i)),alt=(c.alternatives||{})[it.id];return alt?'<small class="traveler-alternative" data-testid="traveler-alternative">'+esc(t.name)+': '+esc(alt.title.toLowerCase())+' instead</small>':'';}).join('');
    }
    function itemArticle(it, opts) {
        it=window.GoNowDiet.safeMeal(it,state.answers);
        opts=opts||{};
        if(it.pick&&it.photo)ITEM_PHOTOS[it.id]=it.photo;
        opts.photo=opts.photo&&['activity','meal','sight','rest'].includes(it.kind);
        var edit=state.edits.items&&state.edits.items[it.id]|| {}, title=edit.title||it.title, note=edit.note||'';
        var showTitle=(edit.title||it.custom)?title:tx(title);
        var showDesc=edit.desc!=null&&edit.desc!==''?edit.desc:(it.custom?it.desc:tx(it.desc||''));
        if(edit.swapped)it=Object.assign( {}, it,  {
            sources:[], bring:[], prep:[], tips:[], price:'', bestTime:'', bookable:false
        });
        return'<article class="item '+esc(it.kind)+'">'+(['travel','flight'].includes(it.kind)?icon('transport'):'')+(opts.photo&&ITEM_PHOTOS[it.id]&&!edit.swapped&&!it.dietReplacement?photo(ITEM_PHOTOS[it.id], title, 'db-photo'):(opts.photo?'<p class="activity-fallback">'+icon('info')+' '+tx('No verified activity photo.')+'</p>':''))+'<div class="row" style="gap:5px">'+(it.requested?'<span class="badge">'+icon('info')+' '+tx('You requested this')+'</span>':'')+(it.kind==='meal'?'<span class="badge">'+tx('Meal pick')+' · '+tx((/hotel|Kahala|Plumeria|Veranda|Alan Wong|birthday dinner/i.test(title+' '+(it.desc||''))&&!/La Mer|Waikiki|Ala Moana|Kailua|Aunty Pat/i.test(title)?'Near hotel':'Local area'))+'</span>':'')+'</div><h3>'+esc(showTitle)+'</h3>'+(it.price?'<p><strong>'+tx('approx.')+(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?'':' ')+esc(tx(it.price))+'</strong><small> '+tx('· verify before booking')+'</small></p>':'')+(it.bestTime?'<p><strong>'+tx('Best at:')+'</strong> '+esc(tx(it.bestTime))+'</p>':'')+'<p>'+esc(showDesc)+'</p>'+dietTag(it)+personalNotes(it)+(note?'<p class="banner">'+tx('Your note:')+' '+esc(note, true)+'</p>':'')+sources(it.sources)+bookingLink(it)+(it.tips?it.tips.map(function(t) {
            return'<a class="badge tip-chip" data-testid="activity-tip" href="'+esc(safeHref(t.url))+'" target="_blank" rel="noopener noreferrer">'+esc(tx(t.sourceType))+' · '+esc(tx(t.text))+' ↗</a>';
        }).join(''):'')+(opts.noActions?'':'<div class="row"><details class="item-more"><summary aria-label="More actions for '+esc(title)+'">'+v2i('more',20)+'</summary>'+btn('Edit', 'item-edit', '', 'data-edit="'+esc(it.id)+'"')+btn('Swap', 'item-swap', '', 'data-swap="'+esc(it.id)+'"')+btn('Remove', 'item-remove', '', 'data-remove="'+esc(it.id)+'"')+'</details>'+(opts.noLock?'':btn((edit.locked||it.locked)?icon('lock'):icon('unlock'),'item-lock','icon-button','aria-label="'+((edit.locked||it.locked)?'Unlock ':'Lock ')+esc(title)+'" data-lock="'+esc(it.id)+'"'))+'</div><div id="edit-'+esc(it.id)+'"></div>')+(opts.travel&&it.travelToNext?'<p class="travel-chip db-next" data-testid="travel-chip">'+travelIcon(it.travelToNext)+' <strong>'+tx('Getting to the next stop:')+'</strong> '+esc(tx(it.travelToNext))+'</p>':'')+'</article>';
    }
    function noteCount(count){return count+' '+(count===1?'note':'notes');}
    function dayBookings(items) {
        var bookable=items.filter(function(it){return it.bookable&&!((state.edits.items||{})[it.id]||{}).swapped;});
        if(!bookable.length)return '';
        return '<p class="book-summary">'+icon('dates')+' '+bookable.length+' thing'+(bookable.length>1?'s':'')+' to book ahead today: '+bookable.map(function(it){
            return '<a href="#item-'+esc(it.id)+'">'+esc(it.title.split(' — ')[0])+'</a>';
        }).join(' · ')+'</p>';
    }
    function dayModel(d, i) {
        var edits=state.edits, relaxed=edits.relax&&edits.relax[i], rain=edits.rain&&edits.rain[i];
        var items=d.items.concat((edits.added|| {})[i]||[]).map(function(it){return it.locked?it:Object.assign({},it,(edits.items||{})[it.id]||{});}).filter(function(it) {
            if((edits.removed||[]).indexOf(it.id)>=0)return false;
            if(relaxed) {
                if(state.plan.id==='oahu-demo-2026-11') {
                    if(i===1&&/Diamond Head|Uber to Diamond/.test(it.title))return false;
                    if(i===2&&/Ala Moana|Magic Island|Makai Market/.test(it.title))return false;
                    if(i===3&&/Pillbox/.test(it.title))return false;
                } else if(it.kind==='activity'&&!it.requested)return false;
            }
            return true;
        });
        if(relaxed&&i===2&&state.plan.id==='oahu-demo-2026-11') {
            var afterDive=items.findIndex(function(it){return /intro dive/i.test(it.title);})+1;
            items.splice(afterDive||items.length,0, {
                id:'relax-kahala', time:'~11:15 AM', kind:'rest', title:'Uber back to the Kahala, then hotel beach / pool before getting ready for Senia', desc:'A gentler afternoon after the dive. Check the Uber app for the fare from Kewalo Basin.', bring:[], prep:[], sources:[]
            });
        }
        if(relaxed&&i===3&&state.plan.id==='oahu-demo-2026-11') {
            items=items.map(function(it) {
                if(!/Uber Reserve to Kailua/.test(it.title))return it;
                return Object.assign({}, it, { time:'~7:30 AM', title:'Uber to Kailua (later start, no sunrise hike)', desc:'Same ride as the sunrise plan, just later: approx. $38–55 one way, about 40 min; verify the fare in the app.', prep:[] });
            });
        }
        return {items:items.map(function(it){return window.GoNowDiet.safeMeal(it,state.answers);}), relaxed:relaxed, rain:rain};
    }
    function sleepQuestion(){return '<section class="optional-section"><span class="section-label">'+tx('Optional')+'</span><h2>'+tx('Your usual sleep at home')+'</h2><p>'+tx(state.answers.mode==='local'?'Helps us keep plans out of your sleep.':'Helps us ease you into local time.')+'</p><details class="about-tap" data-testid="sleep-about"><summary>'+tx('About sleep times')+'</summary><p>'+tx('We assume 10:30 PM–6:30 AM unless you change these. Clear both fields to use itinerary estimates.')+'</p></details><label>'+tx('Bedtime')+'<input type="time" data-testid="sleep-bedtime" value="'+esc(state.answers.bedtime===undefined?'22:30':state.answers.bedtime)+'"></label><label>'+tx('Wake time')+'<input type="time" data-testid="sleep-wake" value="'+esc(state.answers.wake)+'"></label></section>';}
    function groupPaceLabel(group){if(group.every(function(t){return t.level==='unsure';}))return 'Pace not set yet';if(group.every(function(t){return t.level===group[0].level;}))return (group.length===2?'Both':'Everyone')+': '+paceLabels[group[0].level]+' pace';return group.map(function(t,i){return esc(t.name||(i?'Partner':'You'))+': '+paceLabels[t.level];}).join(' · ');}
    function paceSummary(){var level=({gentle:'Gentle',active:'Active',athlete:'Athlete',unsure:'Not sure'})[state.answers.level];var acts=(state.answers.activities||[]).map(function(v){return tx(v.charAt(0).toUpperCase()+v.slice(1));});return '<div data-testid="pace-summary">'+esc(tx('Pace & activities:'))+' '+esc(tx(level))+(acts.length?' · '+esc(acts.join('、')):'')+'</div>'+btn('Edit','pace-summary-edit','outline','aria-expanded="'+!!state.paceEditing+'" aria-controls="pace-inline"')+'<div id="pace-inline" '+(state.paceEditing?'':'hidden')+'>'+(state.paceEditing?wellnessPicker().replace(/ data-topic="(?:pace|activities)"/g,''):'')+'</div>';}
    function foodQuestion(){
        var a=state.answers;
        function chips(key,values){return '<div class="activity-chips">'+values.map(function(v){return '<button type="button" data-testid="food-chip" data-key="'+key+'" data-value="'+esc(v)+'" aria-pressed="'+a[key].includes(v)+'">'+esc(tx(v))+'</button>';}).join('')+'</div>';}
        return '<fieldset class="food-group"><legend>'+tx('Any dietary needs?')+'</legend>'+chips('dietNeeds',window.GoNowDiet.needs)+'<p>'+tx('Allergies')+'</p>'+chips('allergens',['Nuts','Shellfish','Other'])+'<label '+(a.allergens.includes('Other')?'':'hidden')+' id="allergy-other-label" data-testid="allergy-other-label">'+tx('Other allergy')+'<input data-testid="allergy-other" value="'+esc(a.allergyOther)+'"></label><label>'+tx('Dietary notes')+'<input data-testid="diet-notes" value="'+esc(a.dietNotes)+'"></label></fieldset><fieldset class="food-group"><legend>'+tx('What do you love to eat?')+'</legend>'+chips('foodLoves',window.GoNowDiet.loves)+'</fieldset>';
    }
    function bindWellnessDetails(){
        ['bedtime','wake'].forEach(function(k){on('sleep-'+k,function(e){state.answers[k]=e.target.value;save();},'input');});
        on('diet-notes',function(e){state.answers.dietNotes=e.target.value;save();},'input');
        on('allergy-other',function(e){state.answers.allergyOther=e.target.value;save();},'input');
        view.querySelectorAll('[data-testid=food-chip]').forEach(function(el){el.onclick=function(){var k=el.dataset.key,v=el.dataset.value,arr=state.answers[k];state.answers[k]=arr.includes(v)?arr.filter(function(x){return x!==v;}):arr.concat(v);el.setAttribute('aria-pressed',state.answers[k].includes(v));if(k==='allergens')get('allergy-other-label').hidden=!state.answers.allergens.includes('Other');save();};});
    }
    function dietTag(item){if(item.kind!=='meal')return '';var m=window.GoNowDiet.match(item,state.answers);return '<small class="badge" data-testid="diet-tag">'+esc(tx(m.reason))+'</small>';}
    var checkinSelected={},feelVoiceCleanups=[];
    function clearFeelVoices(){(feelVoiceCleanups||[]).forEach(function(stop){stop();});feelVoiceCleanups=[];}
    function personId(i){return 'traveler-'+i;}
    function personalItems(items,c){return items.map(function(it){return Object.assign({},it,it.locked?{}:(c.alternatives||{})[it.id]||{});});}
    function checkinClock(minutes){return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');}
    function moodFace(i){return '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="10"/><circle cx="8" cy="9" r=".8" fill="currentColor"/><circle cx="16" cy="9" r=".8" fill="currentColor"/><path d="'+['M7 17 Q12 11 17 17','M7 15 H17','M7 14 Q12 20 17 14'][i]+'"/></svg>';}
    function suggestionCopy(s,items,c,group,name){
        if(s.type==='add')return '<p>'+tx('Feeling great — add an optional 30-min sunrise run before your first plan?')+'</p>';
        var original=items.find(function(it){return it.id===s.id;})||{},alt=s.alternative.title.toLowerCase(),reason=c.energy==='low'?tx('Low energy today'):c.soreness==='some'||c.soreness==='a lot'?tx('Feeling sore'):tx('Poor sleep today');
        if(group.length>1){var you=name==='You',sore=c.soreness==='some'||c.soreness==='a lot';return '<p>'+esc((you?(sore?tx('You’re sore'):tx('You could use an easier day')):name+(sore?' '+tx('is sore'):' '+tx('could use an easier day')))+' · '+tx('Gentle')+' '+alt+'?')+'</p><details class="checkin-detail"><summary>'+tx('Details')+'</summary><p>'+esc(tx('Replaces')+' '+tx(original.title)+' '+tx('for')+' '+(you?tx('you'):name)+' '+tx('only. Others keep their plan.'))+'</p></details>';}
        return '<p>'+esc(reason+' — '+tx('swap')+' '+tx(original.title)+(original.start!=null?' ('+window.DayBuilder.clock(original.start)+')':'')+' '+tx('for a gentle')+' '+alt+' '+tx('at the same time?'))+'</p>';
    }
    var todayOverride=window.GoNowCheckin.validDate(new URLSearchParams(location.search).get('today'));
    function dayFeelHTML(day,items){
        if(!['plan','draft'].includes(state.screen)||day.date!==window.GoNowCheckin.today(Engine.matchDestination(state.answers.destination).tz||'Pacific/Honolulu',todayOverride))return '';
        var C=window.GoNowCheckin,group=trackedTravelers(),index=eachPerson()?(checkinSelected[day.date]||0):0,id=personId(index),name=group[index].name||(index?'Partner':'You'),c=C.get('gonow.checkin.v1',day.date,id);
        var choices={energy:['low','ok','high'],mood:['low','okay','good'],soreness:['none','some','a lot'],sleep:['poor','ok','great']};
        var html='<section class="day-feel" data-testid="day-feel" data-date="'+day.date+'" data-person="'+id+'">';
        if(group.length>1)html+='<div class="feel-selector" aria-label="'+tx('Traveler')+'">'+group.map(function(t,i){var done=C.get('gonow.checkin.v1',day.date,personId(i));return '<button type="button" data-testid="checkin-traveler" data-index="'+i+'" aria-pressed="'+(i===index)+'">'+esc(t.name||(i?tx('Partner'):tx('You')))+(done.done?' · '+tx('checked in'):done.skipped?' · '+tx('skipped'):'')+'</button>';}).join('')+'</div>';
        html+=c.done||c.skipped?'<p data-testid="checkin-complete">'+(group.length>1?esc(name)+' · ':'')+(c.skipped?tx('Morning check-in skipped'):tx('Morning check-in saved'))+' · <button type="button" data-testid="checkin-edit">'+tx('Edit')+'</button></p>':'<details data-testid="morning-checkin"><summary>'+tx('Morning feel · optional')+'</summary><div class="feel-fields">'+Object.keys(choices).map(function(k){return '<fieldset><legend>'+tx(k[0].toUpperCase()+k.slice(1))+'</legend>'+choices[k].map(function(v,i){var label=k==='mood'?[tx('Low mood'),tx('Okay mood'),tx('Good mood')][i]:tx(v);return '<button type="button" data-testid="checkin-'+k+'" data-field="'+k+'" data-value="'+v+'" aria-label="'+label+'" aria-pressed="'+(c[k]===v)+'">'+(k==='mood'?moodFace(i):esc(label))+'</button>';}).join('')+'</fieldset>';}).join('')+'</div><div class="feel-input"><label>'+tx('Anything to add?')+'<textarea data-testid="checkin-text">'+esc(c.text)+'</textarea></label>'+feelVoiceHTML('checkin')+'</div><button type="button" data-testid="checkin-save">'+tx('Save check-in')+'</button><button type="button" data-testid="checkin-skip">'+tx('Skip today')+'</button></details>';
        var suggestions=C.suggest(items,c).suggestions.filter(function(s){return !(c.dismissed||[]).includes(s.id)&&!(c.alternatives||{})[s.id];});
        if(c.done&&C.gentle(c)){var eased=C.score(items,window.GoNowRings.selectLevel(group[index].level,(state.answers.dayPaces||{})[day.date]||'trip'),[],state.answers,c);html+='<p class="muted">'+(group.length>1&&name!=='You'?esc(name)+"’s movement":group.length>1?'Your movement':'Movement')+' goal eased to '+Math.round(eased.goals.move)+' '+tx('min today.')+'</p>';}
        if(c.done)html+='<div data-testid="checkin-suggestions">'+suggestions.map(function(s){return '<article data-testid="checkin-suggestion">'+suggestionCopy(s,items,c,group,name)+'<button type="button" data-testid="checkin-apply" data-id="'+esc(s.id)+'">'+(s.type==='add'?'Add':group.length>1?'Swap for '+(name==='You'?'you':esc(name)):'Swap')+'</button><button type="button" data-testid="checkin-dismiss" data-id="'+esc(s.id)+'">'+(s.type==='add'?'No thanks':'Keep plan')+'</button></article>';}).join('')+'</div>';
        if((c.extras||[]).length)html+='<p>'+esc(name)+': '+tx('Sunrise run · 30 min added')+'</p>';
        html+='</section>';
        return html;
    }
    function feelVoiceHTML(prefix){return '<div class="voice-controls"><button type="button" data-testid="'+prefix+'-mic" aria-pressed="false">'+tx('Hold to speak')+'</button><span role="status" aria-live="polite" data-testid="'+prefix+'-status"></span><span class="voice-interim muted" data-testid="'+prefix+'-interim"></span></div>';}
    function bindFeel(scope,items){
        clearFeelVoices();
        scope.querySelectorAll('[data-testid=day-feel]').forEach(function(box){
            var C=window.GoNowCheckin,date=box.dataset.date,id=box.dataset.person,c=C.get('gonow.checkin.v1',date,id);
            function store(){C.put('gonow.checkin.v1',date,id,c);}
            function refresh(){render();}
            box.querySelectorAll('[data-testid=checkin-traveler]').forEach(function(b){b.onclick=function(){checkinSelected[date]=Number(b.dataset.index);refresh();};});
            var edit=box.querySelector('[data-testid=checkin-edit]');if(edit)edit.onclick=function(){c.done=false;c.skipped=false;store();refresh();var details=view.querySelector('[data-testid=morning-checkin]');if(details)details.open=true;};
            function pressed(){box.querySelectorAll('[data-field]').forEach(function(b){b.setAttribute('aria-pressed',String(c[b.dataset.field]===b.dataset.value));});}
            box.querySelectorAll('[data-field]').forEach(function(b){b.onclick=function(){c[b.dataset.field]=b.dataset.value;pressed();store();};});
            var text=box.querySelector('[data-testid=checkin-text]');if(text)text.oninput=function(){c.text=text.value;Object.assign(c,C.parse(text.value));pressed();store();};
            ['save','skip'].forEach(function(action){var b=box.querySelector('[data-testid=checkin-'+action+']');if(b)b.onclick=function(){c.skipped=action==='skip';c.done=action==='save';store();refresh();};});

            box.querySelectorAll('[data-testid=checkin-apply],[data-testid=checkin-dismiss]').forEach(function(b){b.onclick=function(){var schedule=window.DayBuilder.schedule(),day=schedule&&schedule.days.find(function(d){return d.date===date;}),dayItems=day?day.items:(state.plan.days.find(function(d){return d.date===date;})||{}).items||[],s=C.suggest(dayItems,c).suggestions.find(function(s){return s.id===b.dataset.id;});if(!s)return;
                if(b.dataset.testid==='checkin-apply'){
                    if(eachPerson()){if(s.type==='swap'){c.alternatives=c.alternatives||{};c.alternatives[s.id]=s.alternative;}else{c.extras=(c.extras||[]).concat(s.alternative);}}
                    else if(s.type==='swap'){if(mergedPlan())window.DayBuilder.swapItem(s.id,s.alternative);else {var it=state.plan.days.find(function(d){return d.date===date;}).items.find(function(i){return i.id===s.id;});if(it&&!it.locked){state.edits.items=state.edits.items||{};state.edits.items[it.id]=Object.assign({},state.edits.items[it.id],s.alternative);persistEdits();}}}
                    else if(mergedPlan())window.DayBuilder.addToDay(date,Object.assign({},s.alternative,{time:checkinClock(s.alternative.preferred)}));else {var di=state.plan.days.findIndex(function(d){return d.date===date;});state.edits.added=state.edits.added||{};state.edits.added[di]=(state.edits.added[di]||[]).concat(Object.assign({},s.alternative,{id:'checkin-extra-'+date,kind:'activity',time:checkinClock(s.alternative.preferred),bring:[],sources:[]}));persistEdits();}
                }
                c.dismissed=(c.dismissed||[]).concat(s.id);store();refresh();
            };});
            ['checkin'].forEach(function(prefix){bindFeelVoice(box,prefix);});
        });
    }
    function bindFeelVoice(box,prefix){
        var b=box.querySelector('[data-testid='+prefix+'-mic]');if(!b)return;
        var status=box.querySelector('[data-testid='+prefix+'-status]'),field=box.querySelector('[data-testid='+prefix+'-text]'),R=window.SpeechRecognition||window.webkitSpeechRecognition,r,listening=false,pointer=false,pressedAt=0,wasListening=false;
        function reset(){listening=false;b.setAttribute('aria-pressed','false');b.classList.remove('is-listening');b.textContent='Hold to speak';}
        function stop(){if(listening){r.stop();reset();status.textContent=tx('Voice input stopped.');}}
        function start(){if(listening)return;if(!R){status.textContent=tx('Voice input needs Chrome, Edge or Safari.');return;}r=new R();r.lang=(window.GoNowI18n&&window.GoNowI18n.voiceLang())||'en-US';r.interimResults=true;r.continuous=false;
            r.onresult=function(e){if(!field.isConnected)return;var interim=box.querySelector('[data-testid='+prefix+'-interim]');interim.textContent='';for(var j=e.resultIndex;j<e.results.length;j++)if(!e.results[j].isFinal)interim.textContent+=e.results[j][0].transcript;for(var i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal){field.value+=(field.value?' ':'')+e.results[i][0].transcript;field.dispatchEvent(new Event('input',{bubbles:true}));}status.textContent=listening?'Listening…':tx('Voice input added.');};
            r.onerror=function(e){status.textContent=({'not-allowed':tx('Microphone permission was blocked.'),'no-speech':tx('No speech heard. Try again.'),network:tx('Voice input network error. Try again.')})[e.error]||tx('Voice input could not start. Try again.');reset();};r.onend=function(){reset();if(status.textContent==='Listening…')status.textContent=tx('Voice input ended.');};
            listening=true;b.setAttribute('aria-pressed','true');b.classList.add('is-listening');b.textContent='Listening…';status.textContent='Listening…';try{r.start();}catch(e){reset();status.textContent=tx('Voice input could not start. Try again.');}
        }
        feelVoiceCleanups.push(function(){if(r){r.onresult=r.onerror=r.onend=null;r.abort();}reset();});
        b.onpointerdown=function(e){if(e.button!==0)return;pointer=true;pressedAt=Date.now();wasListening=listening;start();};b.onpointerup=function(){stop();};b.onpointerleave=function(){stop();pointer=false;};b.onpointercancel=function(){stop();pointer=false;};b.onclick=function(e){if(pointer){pointer=false;if(Date.now()-pressedAt>250||wasListening)return;}if(listening)stop();else start();};
    }


    var paceLabels={gentle:'Gentle',active:'Active',athlete:'Athlete',unsure:'Not sure',trip:'Same as trip'};
    function partySize(a){a=a||state.answers;return a.who==='solo'?1:a.who==='couple'?2:Number(a.adults||0)+Number(a.kids||0);}
    function eachPerson(){return partySize()>1&&state.answers.track==='each';}
    function trackedTravelers(){return eachPerson()?travelers():[{name:'',level:state.answers.level}];}
    function trackChoice(){return partySize()>1?'<fieldset class="track-choice"><legend>'+tx('How should we track?')+'</legend><div class="options" data-testid="track-choice">'+option('together','Track together','One shared plan','track')+option('each','Track each person','Per-person check-ins','track')+'</div></fieldset>':'';}
    function trackToggle(){return partySize()>1?'<button type="button" data-testid="track-toggle" aria-label="Switch tracking" aria-pressed="'+eachPerson()+'">'+(eachPerson()?tx('Tracking: Each person'):tx('Tracking: Together'))+'</button>':'';}
    function hasSectionContent(body){return /<(?:input|button|select|textarea|svg|img|canvas)\b/i.test(body)||!!String(body).replace(/<[^>]*>/g,'').replace(/&(?:nbsp|#160);/g,' ').trim();}
    function section(title,body,tag,attrs){return hasSectionContent(body)?'<'+(tag||'section')+(attrs?' '+attrs:'')+'>'+(tag==='details'?'<summary>'+title+'</summary>':'<h3>'+title+'</h3>')+body+'</'+(tag||'section')+'>':'';}
    function pruneEmptySections(scope){
        Array.from(scope.querySelectorAll('h2,h3,h4,summary')).reverse().forEach(function(head){
            var body='',next=head.nextSibling;
            while(next&&!/^(H[2-4]|SUMMARY)$/.test(next.nodeName)){body+=next.outerHTML||next.textContent||'';next=next.nextSibling;}
            if(!hasSectionContent(body)){if(head.tagName==='SUMMARY'&&head.parentElement.tagName==='DETAILS')head.parentElement.remove();else head.remove();}
        });
    }

    function travelers(){var a=state.answers,n=a.who==='solo'?1:a.who==='couple'?2:Number(a.adults)+Number(a.kids);a.travelers=(a.travelers||[]).slice(0,n);while(a.travelers.length<n)a.travelers.push({name:'',level:a.level});a.travelers.forEach(function(t){if(/^Traveler \d+$/.test(t.name||''))t.name='';});return a.travelers;}
    function paceClock(n){return (Math.floor(n/60)%12||12)+':'+String(n%60).padStart(2,'0')+(n>=720?' PM':' AM');}
    // Headers, builder/print views and traveler rings share departure detection.
    function dayFlightContext(day,items){
        var planDays=state.plan.days,last=planDays[planDays.length-1];
        var all=(items||[]).concat(day.items||[]);
        function departing(it){return it.flightDirection!=='arrival'&&(it.flightDirection==='departure'||it.flightDirection==='return'||it.kind==='flight'||it.flight||it.id==='pick-airport'||/airport|\bHNL\b/i.test(it.title||'')||it.airport||it.inboundRide&&it.inboundRide.airport);}
        var flyHome=!!last&&day.date===last.date&&all.some(departing);
        var flight=all.find(function(it){return it.flightDirection==='departure'||it.flightDirection==='return';});
        // Raw demo rides have a clock string; scheduled rides have numeric starts.
        var ringItems=(items||[]).slice();
        if(flyHome)ringItems=ringItems.concat((day.items||[]).filter(function(it){return departing(it)&&!ringItems.some(function(scheduled){return it.id&&(scheduled.id===it.id||scheduled.sourceId===it.id);});}));
        ringItems=ringItems.map(function(it){
            if(it.start!=null)return it;
            var start=parseClock(it.time),sampleLeave=flyHome&&state.plan.id==='oahu-demo-2026-11'&&String(it.desc||'').match(/leave (\d{1,2}:\d{2}\s*(?:AM|PM))/i);
            if(start==null&&sampleLeave)start=parseClock(sampleLeave[1]);
            return Object.assign({},it,{start:start});
        });
        return {flyHome:flyHome,items:ringItems,flightLabel:flight?flight.title:(window.GoNowFlights?window.GoNowFlights.label(state.answers,'return'):tx('Flight time not set'))};
    }
    function dayRingContext(day,items,next,scheduleDays){
        var flightContext=dayFlightContext(day,items);items=flightContext.items;
        var raw=state.answers,ji=state.plan.days.findIndex(function(d){return d.date===day.date;}),j=window.GoNowJetlag.adjustment({date:day.date,day:ji+1,origin:raw.origin,destinationZone:Engine.matchDestination(raw.destination).tz||'America/Los_Angeles',bedtime:raw.bedtime,wake:raw.wake,local:raw.mode==='local'});var a=Object.assign({},raw,(raw.bedtime||raw.wake)?{bedtime:j.bedtime,wake:j.wake}:{}),override=(a.dayPaces||{})[day.date]||'trip',level=window.GoNowRings.selectLevel(a.level,override);
        var schedule=!scheduleDays&&window.DayBuilder&&window.DayBuilder.schedule(),previous=scheduleDays?scheduleDays[ji-1]:schedule?schedule.days[ji-1]:state.plan.days[ji-1];
        a.previousItems=previous?previous.items:[];a.stay=state.plan.stay||'your stay';a.usualBedtime=raw.bedtime;a.jetlagAdjusted=!j.aligned;
        var ringResult=window.GoNowCheckin.score(personalItems(items,window.GoNowCheckin.get("gonow.checkin.v1",day.date,personId(0))),level,next,a,window.GoNowCheckin.get("gonow.checkin.v1",day.date,personId(0)));return {a:a,j:j,previous:previous,override:override,level:level,ringResult:ringResult,flightContext:flightContext};
    }
    function paceDayHTML(day,items,next){
        var context=dayRingContext(day,items,next),override=context.override,level=context.level,ringResult=context.ringResult;
        var flyHome=context.flightContext.flyHome;
        return window.GoNowRings.render(ringResult,{override:override==='trip'?'':paceLabels[override],compact:true,caption:false,flyHome:flyHome,flightLabel:context.flightContext.flightLabel,suppressAdvice:!flyHome&&window.GoNowRings.shortNight(ringResult.values.sleep,ringResult.goals.sleep)})+(flyHome?'':sleepNudgeHTML(day,items,context));
    }
    function sleepNudgeHTML(day,items,context){
        var ringResult=context.ringResult,previous=context.previous,html='';
        var R=window.GoNowRings,detail=ringResult.sleepDetail,first=detail&&detail.first,direction=first&&first.start<480?'later':'earlier',targetDate=previous&&previous.date,proposal=direction==='later'?null:R.proposal(previous&&previous.items,'earlier');
        var earliest=items.filter(function(it){return Number.isFinite(it.start);}).sort(function(a,b){return a.start-b.start;})[0];
        if(earliest&&(earliest.kind==='flight'||earliest.flight||earliest.id==='pick-airport'||/\b(?:airport|HNL)\b/i.test(earliest.title||'')&&(earliest.locked||earliest.kind==='travel')||earliest.locked&&(earliest.airport||earliest.inboundRide?.airport||(earliest.tags||[]).some(function(t){return /flight|airport/i.test(t);}))))return '';
        var dismissed=false;try{dismissed=localStorage.getItem('gonow.sleep-nudge.'+day.date)==='keep';}catch(e){}
        if(R.shortNight(ringResult.values.sleep,ringResult.goals.sleep)&&!dismissed){
            html+='<aside class="sleep-nudge" data-testid="sleep-nudge" data-date="'+day.date+'"><span>'+tx('Short night')+'</span> ';
            // Later start is gone on every day. An earlier night is still offered when the morning is not the problem.
            if(direction!=='later'){
                html+='<button data-testid="sleep-nudge-accept">'+tx('Earlier night')+'</button>';
                html+='<div data-testid="sleep-proposal" hidden>'+(proposal?'<p>Move '+esc(proposal.title)+' to '+R.clock(proposal.start)+' (30 minutes earlier).</p><button data-testid="sleep-proposal-apply" data-date="'+targetDate+'" data-id="'+esc(proposal.id)+'" data-start="'+proposal.start+'">Apply</button>':'<p>'+tx('The reserved times stay in place. An earlier wind-down tonight can help.')+'</p>')+'<button data-testid="sleep-proposal-cancel">'+tx('Cancel')+'</button></div>';
            }
            html+='<button data-testid="sleep-nudge-keep">'+tx('Keep')+'</button></aside>';
        }
        return html;
    }
    function dayPeopleHTML(day,items,next){
        var context=dayRingContext(day,items,next),a=context.a,override=context.override,html=dayFeelHTML(day,items);items=context.flightContext.items;
        var group=travelers();if(eachPerson())html+='<section data-testid="group-section"><button type="button" data-testid="group-toggle" aria-expanded="'+!!state.groupOpen+'" aria-controls="group-'+day.date+'">Each person</button><div id="group-'+day.date+'" '+(state.groupOpen?'':'hidden')+' class="travelers">'+group.map(function(t,i){return '<div data-testid="traveler-row"><label><span class="sr-only">'+tx('Name')+'</span><input data-testid="traveler-name" placeholder="'+(i===0?tx('Your name'):i===1?tx("Partner's name"):tx('Traveler')+' '+(i+1)+tx('’s name'))+'" data-index="'+i+'" value="'+esc(t.name)+'"></label><label><span class="sr-only">Pace</span><select data-testid="traveler-pace" data-index="'+i+'">'+['gentle','active','athlete','unsure'].map(function(v){return '<option value="'+v+'" '+(v===t.level?'selected':'')+'>'+paceLabels[v]+'</option>';}).join('')+'</select></label><div data-testid="traveler-rings" aria-label="'+esc(t.name||(i?'Partner':'You'))+'">'+window.GoNowRings.render(window.GoNowCheckin.score(personalItems(items,window.GoNowCheckin.get("gonow.checkin.v1",day.date,personId(i))).concat(window.GoNowCheckin.get("gonow.checkin.v1",day.date,personId(i)).extras||[]),window.GoNowRings.selectLevel(t.level,override),next,a,window.GoNowCheckin.get("gonow.checkin.v1",day.date,personId(i))),{caption:false,name:t.name||(i?'Partner':'You'),compact:true,flyHome:context.flightContext.flyHome,flightLabel:context.flightContext.flightLabel})+'</div></div>';}).join('')+'</div></section>';
        return html;
    }
    function bindPace(scope){
        scope.querySelectorAll('[data-testid=ring-rest-break]').forEach(function(b){b.onclick=function(){var button=view.querySelector('[data-testid=day-add-own]');button.dispatchEvent(new CustomEvent('add-own',{bubbles:true,detail:{name:'Pool or stretch break',focusStart:true}}));};});
        scope.querySelectorAll('[data-testid=day-pace-link]').forEach(function(b){b.parentElement.ontoggle=function(){b.setAttribute('aria-expanded',String(b.parentElement.open));state.paceOpen=b.parentElement.open?b.nextElementSibling.dataset.date:null;};});
        scope.querySelectorAll('[data-testid=sleep-nudge]').forEach(function(box){
            var keep=box.querySelector('[data-testid=sleep-nudge-keep]');if(keep)keep.onclick=function(){try{localStorage.setItem('gonow.sleep-nudge.'+box.dataset.date,'keep');}catch(e){}box.remove();};
            var accept=box.querySelector('[data-testid=sleep-nudge-accept]');if(accept)accept.onclick=function(){var proposal=box.querySelector('[data-testid=sleep-proposal]');if(proposal)proposal.hidden=false;};
            var cancel=box.querySelector('[data-testid=sleep-proposal-cancel]');if(cancel)cancel.onclick=function(){box.querySelector('[data-testid=sleep-proposal]').hidden=true;};
            var apply=box.querySelector('[data-testid=sleep-proposal-apply]');if(apply)apply.onclick=function(){window.DayBuilder.shiftUnlocked(apply.dataset.date,apply.dataset.id,Number(apply.dataset.start));};
        });
        bindFeel(scope);scope.querySelectorAll('[data-testid=group-toggle]').forEach(function(b){b.onclick=function(){state.groupOpen=!state.groupOpen;render();var toggle=view.querySelector('[data-testid=group-toggle]');if(toggle)toggle.focus();};});
        scope.querySelectorAll('[data-testid=day-pace-option]').forEach(function(el){el.onchange=function(){state.answers.dayPaces=Object.assign({},state.answers.dayPaces);state.answers.dayPaces[el.closest('[data-date]').dataset.date]=el.value;save();render();};});
        scope.querySelectorAll('[data-testid=traveler-name],[data-testid=traveler-pace]').forEach(function(el){el.onchange=function(){var t=travelers()[Number(el.dataset.index)];t[el.tagName==='SELECT'?'level':'name']=el.value;save();render();};});
    }
    function daySubtitle(day, items) {
        var named=(items||[]).filter(function(it){
            if(!it||it.kind==='prep')return false;
            if(it.kind==='travel'&&!it.flight)return false;
            if(/^(uber|lyft|taxi|shuttle|walk)\b/i.test(it.title||''))return false;
            return true;
        }).map(function(it){
            var raw=String(it.title||'');
            var title=raw.replace(/\s*[—–].*$/,'').replace(/\s*\([^)]*\)/g,'').trim();
            var tripDays=state.plan&&state.plan.days||[];
            var flyHome=tripDays.length>1&&day.date===tripDays[tripDays.length-1].date;
            if(it.flight||/land at|arriv/i.test(raw))return (flyHome||/depart|return|flight\s*\(\s*add/i.test(raw))?'Fly home':'Arrival';
            if(/check[- ]?in/i.test(title))return 'Check in';
            if(/check[- ]?out/i.test(title))return 'Check out';
            var full=tx(raw);
            return full===raw?title:full.replace(/\s*[—–].*$/,'').replace(/\s*（[^）]*）/g,'').trim();
        }).filter(Boolean);
        named=named.filter(function(title,index){return named.indexOf(title)===index;}).slice(0,4);
        if(named.length)return named.map(function(title){return tx(title);}).join(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?'、':', ');
        var fly=(items||[]).some(function(it){return it&&(it.flight||/airport|\bhnl\b|land at|depart/i.test(it.title||''));});
        if(fly)return state.plan&&state.plan.days&&day.date===state.plan.days[state.plan.days.length-1].date&&day.date!==state.plan.days[0].date?'Fly home':'Arrive';
        return '';
    }
    function dayHeadHTML(d, i, m) {
        var car=d.car||{},carRaw=[car.level,car.note].filter(function(v){return typeof v==='string'&&v.trim();}).map(function(v){return v.trim();}),carText=carRaw.map(function(v){return v.split(' / ').map(function(part){return tx(part.trim());}).join(' / ');}).join(' · ');
        var transfers=state.plan.id.startsWith('template-')&&d.items.length>1?'<div class="template-transfers">'+d.items.slice(0,-1).map(function(item,index){return '<p class="travel-chip" data-testid="travel-chip">'+esc(tx(item.title))+' → '+esc(tx(d.items[index+1].title))+'：'+esc(tx(item.travelToNext||'Local transfer — confirm route'))+'</p>';}).join('')+'</div>':'';
        var hint=/uber|rideshare|taxi/i.test(carRaw.join(' '))?'Uber':/not needed|no car/i.test(carRaw.join(' '))?'No car':(carRaw[0]||'Transfers').trim().split(/\s+/).slice(0,2).join(' ');
        var aroundLabel='Getting around · '+hint;var aroundShown=(typeof GoNowI18n!=='undefined'&&GoNowI18n.lang==='zh-Hans')?tx('Getting around')+' · '+tx(hint):aroundLabel;var info=carText||transfers?'<details data-testid="day-info"><summary><span class="day-info-chevron" aria-hidden="true">▸</span>'+esc(aroundShown)+'</summary>'+(carText?'<p>'+esc(tx(carText))+'</p>':'')+transfers+'</details>':'';
        var label=(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')?window.GoNowI18n.date(d.date,{weekday:'short',month:'short',day:'numeric'}):new Date(d.date+'T12:00:00').toLocaleDateString('en-US',  {
            weekday:'short', month:'short', day:'numeric'
        });
        var schedule=window.DayBuilder?window.DayBuilder.schedule():null;
        var days=schedule?schedule.days:state.plan.days;
        var current=days.find(function(day){return day.date===d.date;});
        var next=days[days.findIndex(function(day){return day.date===d.date;})+1];
        var ringItems=schedule&&current?current.items:m.items;
        if(window.DayBuilder&&window.DayBuilder.withYours)ringItems=DayBuilder.withYours(ringItems,d.date);
        var dayName=(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')?window.GoNowI18n.t('day.title',{n:i+1}):('Day '+(i+1));
        var dayHeading=(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans')?'<span class="nw">'+dayName+'</span> · <span class="nw">'+window.GoNowI18n.date(d.date,{month:'short',day:'numeric'})+'</span> <span class="nw">'+window.GoNowI18n.weekday(d.date)+'</span>':dayName+' · '+label;return '<div class="day-head"><div class="day-title"><h2>'+dayHeading+'</h2>'+(daySubtitle(d,ringItems)?'<p>'+esc(daySubtitle(d,ringItems))+'</p>':'')+'<div class="day-weather" data-testid="day-weather" data-weather-date="'+esc(d.date)+'" hidden></div></div>'+paceDayHTML(d,ringItems,next&&next.items)+info+'</div>'+dayPeopleHTML(d,ringItems,next&&next.items)+(m.relaxed?'<div class="banner">'+tx('Relaxed version')+': '+esc(tx(d.relax))+'</div>':'')+(m.rain?'<div class="banner">'+icon('info')+' '+tx('Rain backup')+': '+esc(tx(d.rain))+'</div>':'');
    }
    function dayFooterHTML(d, i, m) {
        if(!d.relax&&!d.rain)return '';
        return '<details class="day-options"><summary>'+tx('Day options')+'</summary><div class="day-footer row">'+(d.relax?'<label><input type="checkbox" data-testid="relax-toggle" data-relax="'+i+'" '+(m.relaxed?'checked':'')+'>'+tx('Make this day more relaxing')+'</label>':'')+(d.rain?'<label><input type="checkbox" data-testid="rain-toggle" data-rain="'+i+'" '+(m.rain?'checked':'')+'>'+tx('Rain backup')+'</label>':'')+'</div></details>';
    }
    function dayHTML(d, i) {
        var m=dayModel(d, i), items=m.items;
        return'<section class="card day" id="day-'+i+'" data-testid="plan-day">'+dayHeadHTML(d, i, m)+'<ol class="timeline">'+items.map(function(it, j) {
            return itemHTML(it, i)+(j<items.length-1?'<li class="travel-chip" data-testid="travel-chip" style="display:block">'+travelIcon(it.travelToNext)+' '+esc(it.travelToNext||'approx. 5–10 min walk / local transfer — confirm route')+'</li>':'');
        }).join('')+'</ol>'+dayFooterHTML(d, i, m)+'</section>';
    }
    // The Oahu demo shows each day once, inside the day builder.
    function mergedPlan() {
        return !!(state.plan&&state.answers.mode!=='local'&&state.tab==='plan'&&window.DayBuilder);
    }
    function builderContext() {
        var p=state.plan;
        function day(date){var i=p.days.findIndex(function(d){return d.date===date;});return {d:p.days[i],i:i};}
        function model(date){var x=day(date);return x.d?dayModel(x.d,x.i):{items:[]};}
        function find(id,date){return model(date).items.find(function(it){return it.id===id;});}
        return {
            flightAnswers:Object.assign({},state.answers,{start:p.start,end:p.end}),saveFlights:function(a){Object.assign(state.answers,a);save();},
            saveDraft:function(raw){if(state.shared||state.viewing==='finished')return;var list=readTrips(),t=list.find(function(t){return t.id===state.tripId;});if(t){var prev=t.builder;GC().noteTombstones(t,raw);memberEdits(t,prev,raw);t.builder=cloneData(raw);t.answers=cloneData(state.answers);writeTrips(list);}},
            swapCatalog:function(){var c=pickCatalog();if(c)return (c.activities||[]).concat(c.restaurants||[]);if(isPickPlan(state.plan)&&!curatedCatalog()&&window.GoNowPlaceSource){ensureNearby().catch(function(){});return loadingNearby?null:[];}return [];},
            swapPicks:function(oldPick,newPick){var before=cloneData(state.answers.picks||{activities:[],restaurants:[]});state.answers.picks=cloneData(before);var c=pickCatalog();[oldPick,newPick].forEach(function(p,index){if(!p)return;var key=c.restaurants.some(function(x){return x.id===p.id;})?'restaurants':'activities';state.answers.picks[key]=(state.answers.picks[key]||[]).filter(function(id){return id!==p.id;});if(index)state.answers.picks[key].push(p.id);});save();return function(){state.answers.picks=before;save();};},
            undo:function(message,restore){toast(message,restore);toastEl.setAttribute('data-testid','plan-toast');toastEl.querySelector('button').setAttribute('data-testid','plan-undo');},
            ages:state.answers.ages, shared:!!state.shared||state.viewing==='finished', initial:(state.viewing==='finished'&&currentTrip()&&currentTrip().snapshot)?(currentTrip().snapshot.builder||null):(state.sharedBuilder||null),
            dayHead:function(date){var x=day(date);return x.d?dayHeadHTML(x.d,x.i,dayModel(x.d,x.i)):'';},
            dayFooter:function(date){var x=day(date);return x.d?dayFooterHTML(x.d,x.i,dayModel(x.d,x.i)):'';},
            // Stops the builder does not schedule: your own added items and the relaxed-day swap.
            dayExtras:function(date){
                var x=day(date);if(!x.d)return '';
                var known=x.d.items.map(function(it){return it.id;});
                var extra=dayModel(x.d,x.i).items.filter(function(it){return known.indexOf(it.id)<0;});
                return extra.length?'<div class="db-extras"><h3 class="section-label">'+tx('Your added stops')+'</h3><ol class="timeline">'+extra.map(function(it){return itemHTML(it,x.i);}).join('')+'</ol></div>':'';
            },
            hidden:function(date){
                var x=day(date);if(!x.d)return new Set();
                var shown=dayModel(x.d,x.i).items.map(function(it){return it.id;});
                return new Set(x.d.items.map(function(it){return it.id;}).filter(function(id){return shown.indexOf(id)<0;}));
            },
            // Relax and a hand-edited clock time change the builder's start, not only the label.
            // Locked reservations and user locks keep the time the traveler pinned.
            adjust:function(src, date, item){
                if(!item||item.locked)return null;
                var edit=(state.edits.items||{})[src]||{};
                var raw=day(date).d&&day(date).d.items.find(function(o){return o.id===src;});
                if(edit.time&&raw&&edit.time!==raw.time){
                    var edited=parseClock(edit.time);
                    if(edited!=null)return {preferred:edited};
                }
                var idx=day(date).i;
                if(date==='2026-11-28'&&state.edits.relax&&state.edits.relax[idx]&&src==='2026-11-28-0'){
                    return {preferred:7*60+30, duration:40};
                }
                return null;
            },
            photoFor:function(src){var v=ITEM_PHOTOS[src]||(state.plan.days.flatMap(function(d){return d.items;}).find(function(i){return i.id===src;})||{}).photo;return v&&window.GoNowPlaceSource&&GoNowPlaceSource.photoSrc?GoNowPlaceSource.photoSrc(v):v;},
            titleFor:function(src,date,item){
                var it=find(src,date);if(!it)return '';
                var edit=(state.edits.items||{})[src]||{}, original=day(date).d.items.find(function(o){return o.id===src;});
                if(item&&(item.checkinSwap||item.originalTitle||item.routeReview))return item.title;
                if(item&&(item.flight||item.flightDirection))return item.title;
                if(item&&item.locked&&original)return original.title.replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu,'').trim();
                if(it.kind==='meal'&&window.GoNowDiet.match(it,state.answers).status==='conflict'&&item&&!item.locked)return 'A place that fits your needs';
                if(edit.title)return edit.title;
                return original&&it.title!==original.title?it.title.replace(/\p{Extended_Pictographic}/gu,'').trim():'';
            },
            detail:function(src,date,item){
                if(item&&item.checkinSwap)return '<p>'+esc(tx(item.title))+' · '+tx('A gentler option at the same time.')+'</p>';
                var chest=item&&(/^(chest-|instance-)/.test(item.id)||item.sourceId!==item.id);
                var it=find(src,date)||p.days.flatMap(function(d){return d.items;}).find(function(o){return o.id===src;});if(!it&&item&&(item.flight||item.flightDirection))it=item;if(!it)return '<p>'+icon('info')+' '+esc(tx(item.title))+' · '+esc(tx(item.place||''))+'。'+tx('No verified activity photo.')+'</p>';
                if(item&&item.locked){var booked=p.days.flatMap(function(d){return d.items;}).find(function(o){return o.id===src;});if(booked)it=Object.assign({},booked,{locked:true});}
                if(item)it=Object.assign({},it,{bookable:item.bookable||it.bookable,needsTicket:item.needsTicket||it.needsTicket,booking:item.booking||it.booking,tour:item.tour||it.tour,booked:item.booked,fixedBooking:item.fixedBooking,locked:item.locked,flight:item.flight,flightDirection:item.flightDirection});
                if(item&&item.originalTitle)it=Object.assign({},it,{title:item.title,time:item.start!=null?window.DayBuilder.range(item.start,item.end):it.time});
                var html='<div class="db-item" data-item-id="'+esc(it.id)+'"'+(chest?'':' id="item-'+esc(it.id)+'"')+'>'+itemArticle(it,{photo:!['travel','flight'].includes(item.kind),travel:!chest,noActions:true,noLock:true})+'</div>';
                (item&&item.extraSources||[]).forEach(function(id){var ride=find(id,date);if(ride)html+='<div class="db-item db-item-ride" data-item-id="'+esc(ride.id)+'" id="item-'+esc(ride.id)+'"><p class="section-label">'+tx('Getting there and back')+'</p>'+itemArticle(ride,{travel:true,noActions:true,noLock:true})+'</div>';});
                var by=(item&&item.photoBy)||(it&&it.photoBy);if(by&&by.name)html+='<small class="photo-credit">'+tx('Photo:')+' '+(by.url&&/^https:\/\//.test(by.url)?'<span data-user-content><a href="'+esc(by.url)+'" target="_blank" rel="noopener">'+esc(by.name)+'</a></span>':'<span data-user-content>'+esc(by.name)+'</span>')+' · '+tx('Google')+'</small>';
                return html;
            },
            photoCredit:function(src){var it=state.plan.days.flatMap(function(d){return d.items;}).find(function(i){return i.id===src;});return it&&it.photoBy&&it.photoBy.name?tx('Photo:')+' '+it.photoBy.name+' · Google':'';},
            afterRender:function(scope){pruneEmptySections(scope);paintWeather(scope);bindItems(scope);bindPace(scope);scope.querySelectorAll('[data-db-source]').forEach(function(row){var src=row.dataset.dbSource,it=p.days.flatMap(function(d){return d.items;}).find(function(i){return i.id===src;});var host=row.querySelector('.db-activity');if(host){if(it&&window.GoNowMapTiles&&!row.querySelector('.stop-badge')){var role=window.GoNowMapTiles.stopRole(it);var badge=document.createElement('span');badge.className='stop-badge'+(role==='stop'?'':' '+role);badge.textContent=role==='hotel'?'🏨':role==='airport'?'✈️':'';if(badge.textContent)row.insertBefore(badge,row.firstChild);}if(it){var book=bookingLink(Object.assign({},it,{locked:it.locked||row.classList.contains('db-locked'),booked:it.booked||row.classList.contains('db-locked')}));if(book&&!host.querySelector('.book-btn'))host.insertAdjacentHTML('beforeend',book);if(window.GoNowBudget&&it.price&&!GoNowBudget.fits(it,state.answers)&&!host.querySelector('[data-testid=budget-hint]'))host.insertAdjacentHTML('beforeend','<p class="budget-hint" data-testid="budget-hint">'+esc(t('budget.hint'))+'</p>');var safe=window.GoNowDiet.safeMeal(Object.assign({},it,{locked:it.locked||row.classList.contains('db-locked')}),state.answers);if(window._gonowPaintBadges)window._gonowPaintBadges();if(window._gonowPlaceMap)window._gonowPlaceMap();if(window._gonowRedrawMap)window._gonowRedrawMap();host.insertAdjacentHTML('beforeend',dietTag(safe));if(safe.title!==it.title){var title=host.querySelector('.db-expand strong,strong[id^=db-title]');if(title)title.textContent=safe.title;}}(eachPerson()?travelers():[]).forEach(function(t,i){var c=window.GoNowCheckin.get('gonow.checkin.v1',window.DayBuilder.selectedDate(),personId(i)),alt=(c.alternatives||{})[row.dataset.dbId];if(alt&&!row.classList.contains('db-locked'))host.insertAdjacentHTML('beforeend','<small class="traveler-alternative" data-testid="traveler-alternative">'+esc(t.name)+': '+esc(alt.title.toLowerCase())+' instead</small>');});}});}
        };
    }
    function planRender(moveFocus) {
        if(!undoPending) {
            clearTimeout(toastTimer);
            toastEl.innerHTML='';
        }
        var p=state.plan;
        if(!p) {
            go('start');
            return;
        }
        if(state.answers.mode!=='local'&&(state.answers.stayUnsure||state.answers.hotelEdited))applyStay();
        state.tab='plan';
        view.innerHTML='<div class="shell">'+(state.viewing==='finished'?'<div data-testid="finished-banner"><p>'+tx('Saved finished plan')+'</p>'+(currentTrip()&&currentTrip().snapshot&&currentTrip().snapshot.weather?'<p data-testid="snapshot-weather">'+esc(currentTrip().snapshot.weather.label)+' '+esc(currentTrip().snapshot.weather.text)+'</p>':'')+'</div>':'')+planBanner(p)+planNotices(p)+'<div id="tab-content">'+(mergedPlan()?'':'<nav class="daynav" aria-label="Jump to day">'+p.days.map(function(d,i){return '<a href="#day-'+i+'" data-testid="day-nav-'+i+'">Day '+(i+1)+' · '+esc(dateLabel(d.date,{weekday:'short'})+' '+dateLabel(d.date,{day:'numeric'}))+'</a>';}).join('')+'</nav><div class="itinerary-days">'+p.days.map(dayHTML).join('')+'</div>')+'</div><p class="footer-note"><span data-save-summary>'+tx('Saved on this device')+'</span></p></div>';
        if(p.bookingIssues&&p.bookingIssues.length){
            view.querySelector('.shell').insertAdjacentHTML('afterbegin',p.bookingIssues.map(function(i){return '<p class="booking-issue" data-testid="booking-issue">'+(i.sampleReservation!==false&&i.reservation?'<span class="example-tag">'+tx('Example')+'</span> ':'')+esc(i.id==='lamer'?'La Mer':i.name.replace(/ Chinatown$/, ''))+' '+esc(PickScheduler.reason(i,state.answers).replace(/^Booked/,'booked'))+' <button class="outline" data-booking-fix="'+i.id+'">Fix</button></p>';}).join(''));
            view.querySelectorAll('[data-booking-fix]').forEach(function(b){b.onclick=function(){go('dates');};});
        }

        bindPlanPrep();
        bindHotel();
        bindPace(view);
        if(mergedPlan()){
            var db=document.createElement('section');db.className='db-root';db.dataset.testid='db-root';db.setAttribute('aria-label',tx('Your days'));
            document.getElementById('tab-content').insertAdjacentHTML('beforeend',aiBarHTML(p));
            document.getElementById('tab-content').append(db);
            var built=builderContext();
            built.plan=p;window.DayBuilder.mount(db,built);
        }
        // Apply the persisted view only after the builder exists. List is the default.
        expeditionUI();
        bindAiBar();loadWeather(p);
        on('build-template', function() {
            state.answers.templateOahu=true;
            save();
            generate();
        });
        on('personalize-plan', function() {
            state.answers.personal=true;
            go('food');
        });
        if(state.tab==='plan'&&'IntersectionObserver' in window) {
            var navLinks=view.querySelectorAll('.daynav a');
            var io=new IntersectionObserver(function(entries) {
                entries.forEach(function(en) {
                    if(!en.isIntersecting)return;
                    var idx=en.target.id.replace('day-', '');
                    navLinks.forEach(function(l, li){ if(String(li)===idx)l.setAttribute('aria-current', 'true'); else l.removeAttribute('aria-current'); });
                });
            }, { rootMargin:'-45% 0px -50% 0px' });
            view.querySelectorAll('section.day').forEach(function(sec){ io.observe(sec); });
        }
        on('change-answers', function() {
            state.editingAnswers=true;
            go('dates');
        });
        on('reset-edits', function() {
            showModal(tx('Reset my edits?'), tx('Your itinerary changes will be cleared. Your packing list, ticks, quantities and added items stay.'), [ {
                text:tx('Reset edits'), action:function() {
                    state.edits= {};
                    persistEdits();
                    planRender();
                }
            },  {
                text:'Cancel'
            }
            ]);
        });
        bindShareMenu();
        bindPlanMore();
        on('print-plan', function() { earn('Printed a plan'); window.print(); });
        on('share-link', shareTrip);
        on('download-ics', downloadICS);
        on('copy', copyPlan);
        bindItems(view);
        bindPacking();
        if(moveFocus!==false) {
            var h=document.getElementById('step-title');
            if(h)h.focus( {
                preventScroll:true
            });
        }
    }
    function bindItems(scope) {
        scope.querySelectorAll('[data-lock]').forEach(function(b){b.onclick=function(){var id=b.dataset.lock;state.edits.items=state.edits.items||{};var edit=state.edits.items[id]=state.edits.items[id]||{};edit.locked=!edit.locked;persistEdits();planRender(false);};});
        scope.querySelectorAll('[data-pack-id]').forEach(function(el) {
            el.onchange=function() {
                tick(el.dataset.packId, el.checked);
            };
        });
        scope.querySelectorAll('[data-relax],[data-rain]').forEach(function(el) {
            el.onchange=function() {
                var type=el.hasAttribute('data-relax')?'relax':'rain', idx=el.dataset[type], y=window.scrollY;
                state.edits[type]=state.edits[type]|| {};
                state.edits[type][idx]=el.checked;
                persistEdits();
                planRender(false);
                window.scrollTo(0, y);
            };
        });
        scope.querySelectorAll('[data-remove]').forEach(function(el) {
            el.onclick=function() {
                var id=el.dataset.remove, y=window.scrollY;
                state.edits.removed=state.edits.removed||[];
                state.edits.removed.push(id);
                persistEdits();
                planRender(false);
                window.scrollTo(0, y);
                toast(tx('Item removed. Undo is available for 8 seconds.'), function() {
                    state.edits.removed=state.edits.removed.filter(function(x) {
                        return x!==id;
                    });
                    persistEdits();
                    planRender(false);
                });
            };
        });
        scope.querySelectorAll('[data-edit]').forEach(function(el) {
            el.onclick=function() {
                editItem(el.dataset.edit);
            };
        });
        scope.querySelectorAll('[data-swap]').forEach(function(el) {
            el.onclick=function() {
                var id=el.dataset.swap, it=state.plan.days.flatMap(function(d) {
                    return d.items;
                }).concat(Object.values(state.edits.added|| {}).flat()).find(function(x) {
                    return x.id===id;
                });
                if(!it)return;
                var edit=(state.edits.items|| {})[id]|| {};
                var dest=Engine.matchDestination(state.answers.destination);
                var choices=it.kind==='meal'?['Local café near your stay', 'Casual market meal near your stay']:it.kind==='travel'?['Pre-book a licensed transfer','Use local transit after checking the route']:['rest','stay'].indexOf(it.kind)>=0?['Downtime at your hotel','A gentle walk near your stay']:(dest.activities.scenic);
                var next=choices[(choices.indexOf(edit.title)+1)%choices.length];
                showModal('Swap this stop?', esc(next)+' — template suggestion; confirm timing, availability and suitability.', [ {
                    text:'Use this suggestion', action:function() {
                        state.edits.items=state.edits.items|| {};
                        state.edits.items[id]=Object.assign( {}, edit,  {
                            swapped:true, title:next+(it.kind==='meal'&&state.answers.foodLoves.length?' · '+state.answers.foodLoves.join(', '):''), desc:'Your swapped template suggestion. Confirm local details before setting out.'
                        });
                        persistEdits();
                        planRender(false);
                    }
                },  {
                    text:'Cancel'
                }
                ]);
            };
        });


    }
    function editItem(id) {
        var it=state.plan.days.flatMap(function(d) {
            return d.items;
        }).concat(Object.values(state.edits.added|| {}).flat()).find(function(x) {
            return x.id===id;
        });
        if(!it)return;
        var edit=(state.edits.items|| {})[id]|| {};
        var div=document.getElementById('edit-'+id);
        div.innerHTML='<form data-testid="item-edit-form"><label>'+tx('Time')+'<input name="time" data-testid="edit-time" value="'+esc(edit.time||it.time)+'"></label><label>'+tx('Note')+'<textarea name="note" data-testid="edit-note">'+esc(edit.note||'')+'</textarea></label>'+btn('Save changes', 'edit-save', 'primary', 'type="submit"')+btn('Cancel', 'edit-cancel', '', 'type="button"')+'</form>';
        div.querySelector('input').focus();
        div.querySelector('form').onsubmit=function(e) {
            e.preventDefault();
            state.edits.items=state.edits.items|| {};
            state.edits.items[id]=Object.assign( {}, state.edits.items[id],  {
                time:div.querySelector('[name=time]').value, note:div.querySelector('[name=note]').value
            });
            persistEdits();
            var y=window.scrollY;
            planRender(false);
            window.scrollTo(0, y);
            toast(tx('Item updated.'));
        };
        div.querySelector('[data-testid=edit-cancel]').onclick=function() {
            div.innerHTML='';
        };
    }
    function showForm(title, body, submit) {
        var previous=document.activeElement;
        dialog.onclose=function(){ if(previous&&previous.isConnected)previous.focus(); };
        dialog.innerHTML='<h2 id="dialog-title">'+title+'</h2><form>'+body+'<div class="row" style="margin-top:15px">'+btn('Add item', 'form-add', 'primary', 'type="submit"')+btn('Cancel', 'form-cancel', '', 'type="button"')+'</div></form>';
        dialog.showModal();
        dialog.querySelector('form').onsubmit=function(e) {
            e.preventDefault();
            submit(e.target.elements);
            dialog.close();
        };
        dialog.querySelector('[data-testid=form-cancel]').onclick=function() {
            dialog.close();
        };
    }
    function packingHTML() {
        var groups=packingGroups(), all=groups.flatMap(function(g) {
            return g.items;
        }), n=all.filter(function(it) {
            return state.packed[it.id];
        }).length;
        var shown=groups.map(function(g, i){
            var items=g.items.filter(function(it){return it.name&&(!state.hidePacked||!state.packed[it.id]);});
            return items.length?{group:g.group, items:items, index:i}:null;
        }).filter(Boolean);
        var packedLine=t('pack.progress',{packed:n,total:all.length})+(n===all.length?t('pack.allDone'):'');
        return '<p id="packing-status" aria-live="polite">'+packedLine+'</p><div class="progress" id="packing-progress" role="progressbar" aria-label="'+tx('Packing progress')+'" aria-valuemin="0" aria-valuemax="'+all.length+'" aria-valuenow="'+n+'"><span style="width:'+(n/all.length*100)+'%"></span></div><div class="row"><label class="checkrow"><input type="checkbox" data-testid="hide-packed" '+(state.hidePacked?'checked':'')+'>'+tx('Hide packed')+'</label>'+btn('Reset ticks', 'reset-packing', 'outline')+'</div>'+shown.map(function(g, i) {
            return'<details class="packing-category" data-testid="packing-category" '+(i===0?'open':'')+'><summary><span class="packing-title">'+esc(tx(g.group))+'</span></summary>'+g.items.map(function(it) {
                return'<div class="checkrow"><input type="checkbox" data-testid="pack-item" data-pack-id="'+esc(it.id)+'" aria-label="'+tx('Pack')+' '+esc(tx(it.name))+'" '+(state.packed[it.id]?'checked':'')+'><span>'+esc(tx(it.name))+'</span><label class="pack-quantity-control"><span class="muted" aria-hidden="true">×</span><input type="number" min="1" max="99" value="'+it.qty+'" data-quantity="'+esc(it.id)+'" data-testid="pack-quantity" aria-label="'+tx('Quantity for')+' '+esc(tx(it.name))+'"></label></div>';
            }).join('')+btn('+ Add your own item', 'packing-add', '', 'data-pack-group="'+g.index+'"')+'</details>';
        }).join('')+'<p class="footer-note">'+tx('Counts are suggestions. Change any number.')+'</p>';
    }
    function bindPacking() {
        on('hide-packed', function(e) {
            state.hidePacked=e.target.checked;
            if(state.screen==='prep')prepScreen();else planRender(false);
        }, 'change');
        on('reset-packing', function() {
            showModal('Clear all ticks?', 'Your items stay.', [ {
                text:'Clear ticks', action:function() {
                    state.packed= {};var r=prepRecord();Object.keys(r.checked).forEach(function(id){if(id.startsWith('pack-'))delete r.checked[id];});savePrep(r);
                    write(KEY+'packing:'+state.plan.id,  {});
                    if(state.screen==='prep')prepScreen();else planRender(false);
                }
            },  {
                text:'Cancel'
            }
            ]);
        });
        view.querySelectorAll('[data-quantity]').forEach(function(el) {
            el.onchange=function() {
                state.packMeta.quantities=state.packMeta.quantities|| {};
                var q=Math.max(1, Math.min(99, Number(el.value)||1));
                state.packMeta.quantities[el.dataset.quantity]=q;
                persistPackMeta();
                announce(window.GoNowI18n&&window.GoNowI18n.lang==='zh-Hans'?'数量改成 '+q+'。':'Quantity updated to '+q+'.');
            };
        });
        view.querySelectorAll('[data-pack-group]').forEach(function(el) {
            el.onclick=function() {
                var group=packingGroups()[Number(el.dataset.packGroup)].group;
                showForm(tx('Add to')+' '+esc(tx(group)), '<label>'+tx('Item name')+'<input name="title" required data-testid="packing-name"></label><label>'+tx('Quantity')+'<input data-testid="packing-add-quantity" name="qty" type="number" min="1" max="99" value="1"></label>', function(f) {
                    state.packMeta.customPacking=state.packMeta.customPacking||[];
                    state.packMeta.customPacking.push( {
                        id:'pack-'+Date.now(), name:f.title.value, qty:Math.max(1, Number(f.qty.value)||1), group:group, from:[]
                    });
                    persistPackMeta();
                    if(state.screen==='prep')prepScreen();else planRender(false);
                });
            };
        });
    }
    function parseClock(text) {
        var m=String(text||'').match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
        return m?(Number(m[1])%12)*60+Number(m[2])+( /pm/i.test(m[3])?720:0):null;
    }
    // Oahu days follow the builder's current order and reflowed start/end, including after a reorder or Relax.
    function builderExport() {
        var p=state.plan;
        if(!p||state.answers.mode==='local'||!window.DayBuilder||!window.DayBuilder.schedule)return null;
        var sched=window.DayBuilder.schedule();
        if(!sched||!sched.days)return null;
        var ctx=builderContext();
        return sched.days.map(function(day) {
            var info=p.days.find(function(d){return d.date===day.date;});
            var index=p.days.indexOf(info);
            var known={};
            var rows=day.items.map(function(item) {
                var src=window.DayBuilder.sourceOf(item, day.date);
                known[src]=true; known[item.id]=true;
                var card=dayModel(info, index).items.find(function(it){return it.id===src;});
                var edit=(state.edits.items||{})[src]||{};
                var title=(ctx.titleFor&&ctx.titleFor(src, day.date, item))||item.title;
                var desc=edit.desc||(card&&card.desc)||item.detail||'';
                if(edit.note)desc+=(desc?'\n':'')+'Note: '+edit.note;
                var start=item.start, end=item.end, time='';
                if(item.flight&&sched.flightTime){
                    start=parseClock(sched.flightTime); end=start==null?null:start+60; time=sched.flightTime;
                } else if(item.kind==='flight') {
                    // The flight label already carries its clock; name it when there is no flight number.
                    time='';if(!/^[A-Z0-9]{2,3}\s?\d{1,4}\s·/.test(String(title)))title=(item.flightDirection==='return'||/departs/.test(title)?'Flight home · ':'Flight · ')+title;
                } else if(item.start!=null&&item.end!=null) {
                    time=item.end>item.start?window.DayBuilder.clock(item.start)+'–'+window.DayBuilder.clock(item.end):window.DayBuilder.clock(item.start);
                } else time=item.textTime||'';
                return {id:item.id, title:title, desc:desc, time:time, start:start, end:end, kind:item.kind||(card&&card.kind), location:(card&&(card.location||card.address))||''};
            });
            return {date:day.date, theme:info.theme, items:info.items, rows:rows};
        });
    }
    function staticPlanBody(p) {
        return p.days.map(function(d) {
            return dateLabel(d.date)+' — '+d.theme+'\n'+d.items.filter(function(it) {
                return(state.edits.removed||[]).indexOf(it.id)<0;
            }).map(function(it) {
                var e=(state.edits.items|| {})[it.id]|| {},title=e.title||it.title||'',time=e.time||it.time||'',desc=e.desc||it.desc||'';
                // Flight labels already carry their clock; name them when there is no flight number.
                if(it.kind==='flight'||/^(Est\. )?(lands|departs)\b/i.test(title)){time='';if(!/^[A-Z0-9]{2,3}\s?\d{1,4}\s·/.test(title))title=(it.flightDirection==='return'||/departs/.test(title)?'Flight home · ':'Flight · ')+title;}
                return (time?time+' ':'')+title+(desc?'\n'+desc:'')+(e.note?'\nNote: '+e.note:'');
            }).join('\n');
        }).join('\n\n');
    }
    function planText() {
        var p=state.plan;
        if(!p)return '';
        var built=builderExport();
        var body=built?built.map(function(day) {
            return dateLabel(day.date)+' — '+day.theme+'\n'+day.rows.map(function(row) {
                return (row.time?row.time+' ':'')+row.title+(row.desc?'\n'+row.desc:'');
            }).join('\n');
        }).join('\n\n'):staticPlanBody(p);
        return [p.title,p.meta,p.stay,p.banner].filter(Boolean).join('\n')+'\n\n'+body;
    }
    function copyPlan() {
        var text=planText();
        function fallback() {
            var ta=document.createElement('textarea');
            ta.value=text;
            document.body.appendChild(ta);
            ta.select();
            try {
                document.execCommand('copy');
                toast(tx('Copied as text.'));
            } catch(e) {
                showModal('Copy your plan', 'Select the text to copy it.', [ {
                    text:'Got it'
                }
                ]);
            }
            ta.remove();
        }
        if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(function() {
            toast(tx('Copied as text.'));
        }).catch(fallback);
        else fallback();
    }
    function earn(action) {}
    function visibleItems(day,i){
        // Use the same renderer as the list so relax mode and edited times stay in sync.
        var holder=document.createElement('div');holder.innerHTML=dayHTML(day,i);
        return Array.from(holder.querySelectorAll('[data-item-id]')).map(function(el){
            return {id:el.dataset.itemId,title:el.querySelector('h3').textContent,time:el.querySelector('time').textContent,
                desc:Array.from(el.querySelectorAll('.item > p')).map(function(p){return p.textContent;}).join('\n')};
        });
    }
    function icsEscape(value){return String(value||'').replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');}
    function foldICS(line){var lines=[],part='',bytes=0;Array.from(line).forEach(function(c){var n=new TextEncoder().encode(c).length;if(bytes+n>75){lines.push(part);part=' ';bytes=1;}part+=c;bytes+=n;});lines.push(part);return lines.join('\r\n');}
    function buildICS(){
        if(!state.plan)return '';
        var p=state.plan, oahu=isOahuPlan(p);
        var lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//GoNow//Trip planner//EN','CALSCALE:GREGORIAN'];
        if(oahu)lines.push('BEGIN:VTIMEZONE','TZID:Pacific/Honolulu','BEGIN:STANDARD','DTSTART:19700101T000000','TZOFFSETFROM:-1000','TZOFFSETTO:-1000','TZNAME:HST','END:STANDARD','END:VTIMEZONE');
        function event(day,id,title,desc,start,end,allDay){
            lines.push('BEGIN:VEVENT','UID:'+icsEscape(p.id+'-'+id)+'@gonow','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z'),
                'DTSTART'+(allDay?';VALUE=DATE':oahu?';TZID=Pacific/Honolulu':'')+':'+start,
                'DTEND'+(allDay?';VALUE=DATE':oahu?';TZID=Pacific/Honolulu':'')+':'+end,
                'SUMMARY:'+icsEscape(title),'DESCRIPTION:'+icsEscape(desc));
            var original=day.items.concat(Object.values(state.edits.added||{}).flat()).find(function(it){return it.id===id;});
            if(original&&(original.location||original.address||original.kind==='stay'))lines.push('LOCATION:'+icsEscape(original.location||original.address||p.stay));
            lines.push('END:VEVENT');
        }
        function stampOn(date, minutes){var d=new Date(date+'T00:00:00Z');d.setUTCMinutes(minutes);return d.toISOString().slice(0,19).replace(/[-:]/g,'');}
        var built=builderExport();
        if(built){
            built.forEach(function(day,i){
                var timed=day.rows.filter(function(row){return row.start!=null;});
                if(!timed.length){
                    if(day.rows.length){var next=new Date(day.date+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);event(day,'day-'+i,day.theme,day.rows.map(function(row){return row.title+'\n'+row.desc;}).join('\n'),day.date.replace(/-/g,''),next.toISOString().slice(0,10).replace(/-/g,''),true);}
                    return;
                }
                timed.forEach(function(row){
                    var end=row.end!=null&&row.end>row.start?row.end:row.start+60;
                    event(day,row.id,row.title,row.desc,stampOn(day.date,row.start),stampOn(day.date,end),false);
                });
            });
        } else p.days.forEach(function(day,i){
            var items=visibleItems(day,i),timed=0;
            items.forEach(function(it){var m=it.time.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);if(!m)return;
                var h=Number(m[1])%12+(/pm/i.test(m[3])?12:0),minutes=h*60+Number(m[2]);
                function stamp(offset){var d=new Date(day.date+'T00:00:00Z');d.setUTCMinutes(minutes+offset);return d.toISOString().slice(0,19).replace(/[-:]/g,'');}
                // End at the next timed stop, or one hour later if no end is supplied.
                var next=items.slice(items.indexOf(it)+1).map(function(x){return x.time.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);}).find(Boolean);
                var end=next?(Number(next[1])%12+(/pm/i.test(next[3])?12:0))*60+Number(next[2])-minutes:60;
                event(day,it.id,it.title,it.desc,stamp(0),stamp(end>0?end:60),false);timed++;
            });
            if(!timed&&items.length){var next=new Date(day.date+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);event(day,'day-'+i,day.theme,items.map(function(it){return it.title+'\n'+it.desc;}).join('\n'),day.date.replace(/-/g,''),next.toISOString().slice(0,10).replace(/-/g,''),true);}
        });
        lines.push('END:VCALENDAR');return lines.map(foldICS).join('\r\n')+'\r\n';
    }
    var printSnapshot;
    function beginPlanPrint(){
        if(!state.plan||printSnapshot)return;
        printSnapshot={tab:state.tab,details:[]};
        if(state.tab!=='plan'){state.tab='plan';planRender(false);}
        if(mergedPlan())window.DayBuilder.print(true);
        view.querySelectorAll('details').forEach(function(d){printSnapshot.details.push([d,d.open]);d.open=true;});
    }
    window.addEventListener('beforeprint',beginPlanPrint);
    function endPlanPrint(){if(window.DayBuilder&&window.DayBuilder.print)window.DayBuilder.print(false);if(!printSnapshot)return;printSnapshot.details.forEach(function(pair){pair[0].open=pair[1];});if(state.tab!==printSnapshot.tab){state.tab=printSnapshot.tab;planRender(false);}printSnapshot=null;}
    window.addEventListener('afterprint',endPlanPrint);
    var printMedia=window.matchMedia('print');
    printMedia.addEventListener('change',function(e){if(e.matches)beginPlanPrint();else endPlanPrint();});
    function downloadICS(){
        var url=URL.createObjectURL(new Blob([buildICS()],{type:'text/calendar;charset=utf-8'})),a=document.createElement('a');
        a.href=url;a.download='gonow-'+Engine.matchDestination(state.answers.destination).id+'-'+state.plan.days[0].date+'.ics';document.body.append(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);earn('Downloaded a calendar');
    }
    function encodeTrip(data){var bytes=new TextEncoder().encode(JSON.stringify(data)),binary='';bytes.forEach(function(b){binary+=String.fromCharCode(b);});return 'j.'+btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
    function shareTrip(){
        var data={answers:state.answers,edits:state.edits,id:state.plan.id};
        if(window.DayBuilder){var builder=window.DayBuilder.exportState();if(builder)data.db=builder;}
        var url=location.href.split('#')[0]+'#trip='+encodeTrip(data);
        showModal('Share link', 'Anyone with this link can open a copy. Packing ticks stay private.<label>Trip link<input readonly data-testid="share-url" value="'+esc(url)+'"></label>',[{text:'Close'}]);
        var field=get('share-url');field.onclick=function(){field.select();};field.select();
        if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(url).catch(function(){});
        earn('Created a share link');
    }
    function restoreShared(){
        try{
            var raw=location.hash.slice(6);if(raw.length>30000||raw.slice(0,2)!=='j.')throw new Error('format');
            var b=atob(raw.slice(2).replace(/-/g,'+').replace(/_/g,'/'));
            var data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(b,function(c){return c.charCodeAt(0);})));
            if(!data||!data.answers||typeof data.answers.destination!=='string'||!data.answers.destination||!data.edits||typeof data.edits!=='object'||Array.isArray(data.edits))throw new Error('data');
            var edits=data.edits;
            ['removed','todos'].forEach(function(k){if(edits[k]&&(!Array.isArray(edits[k])||!edits[k].every(function(x){return typeof x==='string';})))throw new Error('edits');});
            ['items','added','relax','rain'].forEach(function(k){if(edits[k]&&(typeof edits[k]!=='object'||Array.isArray(edits[k])))throw new Error('edits');});
            Object.values(edits.items||{}).forEach(function(it){if(!it||typeof it!=='object')throw new Error('item');});
            Object.values(edits.added||{}).forEach(function(items){if(!Array.isArray(items)||!items.every(function(it){return it&&typeof it.id==='string'&&typeof it.title==='string'&&typeof it.time==='string';}))throw new Error('added');});
            var a=Object.assign({},defaults,normalizeAnswers(data.answers));
            if(!Array.isArray(a.ages)||!Array.isArray(a.styles)||!Array.isArray(a.foodLoves)||(a.flexible?!(Number(a.month)>=1&&Number(a.month)<=12&&a.length>=2&&a.length<=30):(!/^\d{4}-\d{2}-\d{2}$/.test(a.start)||!/^\d{4}-\d{2}-\d{2}$/.test(a.end)||!(new Date(a.end)>=new Date(a.start))||(new Date(a.end)-new Date(a.start)>29*864e5))))throw new Error('answers');
            if(data.db!==undefined&&(!data.db||typeof data.db!=='object'||Array.isArray(data.db)))throw new Error('builder');
            state.shared=true;state.sharedEdits=data.edits;state.sharedBuilder=data.db||null;state.answers=a;openingDemo=data.id==='oahu-demo-2026-11';generate(true);
        }catch(e){state.shared=true;state.answers=Object.assign({},defaults);go('start');view.insertAdjacentHTML('afterbegin','<p class="banner" role="status">'+tx('This trip link couldn’t be opened. Start a new adventure below.')+'</p>');}
    }
    var leafletMap, stopLayers, mapDrawToken=0, mapGeoCache, mapGeoTail=Promise.resolve(), mapGeoLast=0, knownPlaces, cityCatalog;
    function foldPlace(value){return String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();}
    function finiteCoord(lat,lng){lat=+lat;lng=+lng;if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180||(!lat&&!lng))return null;return {lat:lat,lng:lng};}
    function readCoord(obj){if(!obj||typeof obj!=='object')return null;var c=finiteCoord(obj.lat!=null?obj.lat:obj.latitude, obj.lng!=null?obj.lng:(obj.lon!=null?obj.lon:obj.longitude));return c?{lat:c.lat,lng:c.lng,approx:!!obj.approx,name:obj.name||''}:null;}
    function knownPlaceList(){
        if(knownPlaces)return knownPlaces;
        var geo=window.GONOW_GEO||{places:{},builderPlaces:{}}, list=[];
        Object.keys(geo.places||{}).forEach(function(key){var point=readCoord(geo.places[key]);if(point)list.push({names:[foldPlace(geo.places[key].name),foldPlace(key)].filter(function(n){return n.length>3;}),point:point});});
        Object.keys(geo.builderPlaces||{}).forEach(function(name){var point=geo.places&&readCoord(geo.places[geo.builderPlaces[name]]);if(point)list.push({names:[foldPlace(name)],point:point});});
        knownPlaces=list;return list;
    }
    function matchKnown(text){
        var blob=foldPlace(text), best=null;
        if(blob.length<4)return null;
        knownPlaceList().forEach(function(entry){entry.names.forEach(function(name){if(name.length<4)return;if(blob.indexOf(name)>=0||(name.indexOf(blob)>=0&&blob.length>=6)){if(!best||name.length>best.n)best={n:name.length,point:entry.point};}});});
        return best&&best.point;
    }
    function matchCatalog(rows, item){
        var title=foldPlace(item.title), place=foldPlace(item.place||item.area), best=null;
        (rows||[]).forEach(function(row){var name=foldPlace(row.name);if(name.length<4)return;if(title.indexOf(name)>=0||place===name||(place.length>=5&&(name.indexOf(place)>=0||place.indexOf(name)>=0))){if(!best||name.length>best.n)best={n:name.length,point:{lat:+row.lat,lng:+row.lng,approx:false,name:row.name}};}});
        return best&&best.point;
    }
    function locateStop(item, catalog){
        var direct=readCoord(item)||readCoord(item.pick)||(item.location&&typeof item.location==='object'?readCoord(item.location):null);
        if(direct)return direct;
        var geo=window.GONOW_GEO||{};
        var key=geo.demoItems&&(geo.demoItems[item.sourceId]||geo.demoItems[item.id]);
        if(key&&geo.places&&geo.places[key])return readCoord(geo.places[key]);
        return matchKnown([item.place,item.area,item.venue,item.to,item.title].filter(Boolean).join(' '))||matchCatalog(catalog, item);
    }
    function destinationCenter(){
        var dest=String((state.answers&&state.answers.destination)||(state.plan&&(state.plan.title||state.plan.stay))||'');
        var snap=window.GoNowPlaceSource&&GoNowPlaceSource.matchSnapshot&&GoNowPlaceSource.matchSnapshot(dest);
        if(!snap&&window.GoNowPlaceSource&&/oahu|honolulu|waikiki|hawaii/i.test(dest))snap=GoNowPlaceSource.matchSnapshot('Honolulu');
        if(snap&&snap.center&&finiteCoord(snap.center.lat,snap.center.lng))return {lat:+snap.center.lat,lng:+snap.center.lng,approx:true,name:snap.name||dest};
        var matched=window.Engine&&Engine.matchDestination(dest);
        var info=matched&&window.LocalInfo&&LocalInfo.table[matched.id];
        if(info&&finiteCoord(info.latitude,info.longitude))return {lat:info.latitude,lng:info.longitude,approx:true,name:matched.name};
        return null;
    }
    function cityCatalogRows(){
        if(cityCatalog)return cityCatalog;
        var dest=String((state.answers&&state.answers.destination)||(state.plan&&state.plan.title)||'');
        var snap=window.GoNowPlaceSource&&GoNowPlaceSource.matchSnapshot&&GoNowPlaceSource.matchSnapshot(dest);
        if(!snap&&window.GoNowPlaceSource&&/oahu|honolulu|waikiki|hawaii/i.test(dest+' '+(state.plan&&state.plan.title||'')))snap=GoNowPlaceSource.matchSnapshot('Honolulu');
        if(!snap||!snap.file){cityCatalog=Promise.resolve([]);return cityCatalog;}
        cityCatalog=fetch('data/cities/'+snap.file).then(function(r){if(!r.ok)throw new Error('city');return r.json();}).then(function(data){
            var rows=[];
            ['activities','restaurants','wellness'].forEach(function(key){(data[key]||[]).forEach(function(row){if(row&&row.name&&finiteCoord(row.lat,row.lng))rows.push(row);});});
            if(data.center&&finiteCoord(data.center.lat,data.center.lng))rows.center={lat:+data.center.lat,lng:+data.center.lng,approx:true,name:data.city||snap.name};
            return rows;
        }).catch(function(){return [];});
        return cityCatalog;
    }
    function mapGeoStore(){if(!mapGeoCache){try{mapGeoCache=JSON.parse(localStorage.getItem('gonow:map-geo:v1')||'{}');}catch(e){mapGeoCache={};}if(!mapGeoCache||typeof mapGeoCache!=='object')mapGeoCache={};}return mapGeoCache;}
    function geoQuery(item){
        var dest=String((state.answers&&state.answers.destination)||'');
        var snap=window.GoNowPlaceSource&&GoNowPlaceSource.matchSnapshot&&(GoNowPlaceSource.matchSnapshot(dest)||(/oahu|hawaii|honolulu|waikiki/i.test(dest)?GoNowPlaceSource.matchSnapshot('Honolulu'):null));
        var city=(snap&&snap.name)||dest;
        var place=String(item.place||item.area||item.venue||'').trim();
        var title=String(item.title||'').replace(/[🎂]/g,'').trim();
        var tail=title.split(/[—–]/).pop().trim();
        var hint=place.length>2?place:(tail||title);
        if(/chinatown|waikiki|downtown|neighborhood/i.test(place)&&tail)hint=tail.replace(/\s*\([^)]*\)/g,'').trim()||place;
        return [hint,city].filter(Boolean).join(', ').slice(0,160);
    }
    function mapGeocode(query){
        var key=foldPlace(query);
        if(!key)return Promise.resolve(null);
        var saved=mapGeoStore()[key];
        if(saved)return Promise.resolve(saved.lat?saved:null);
        var job=mapGeoTail.then(function(){return new Promise(function(ok){setTimeout(ok,Math.max(0,1100-(Date.now()-mapGeoLast)));});}).then(function(){
            mapGeoLast=Date.now();
            var email=window.GoNowPlaceSource&&GoNowPlaceSource.CONTACT||'gonow-preview@users.noreply.github.com';
            return fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q='+encodeURIComponent(query)+'&email='+encodeURIComponent(email),{headers:{Accept:'application/json'}}).then(function(r){if(!r.ok)throw new Error('geo');return r.json();}).then(function(rows){
                var row=rows&&rows[0], point=row&&finiteCoord(row.lat,row.lon);
                var value=point?{lat:point.lat,lng:point.lng,approx:true,name:query}:null;
                mapGeoStore()[key]=value||{miss:1};
                try{localStorage.setItem('gonow:map-geo:v1',JSON.stringify(mapGeoStore()));}catch(e){}
                return value;
            });
        }).catch(function(){return null;});
        mapGeoTail=job.then(function(){},function(){});
        return job;
    }
    function pinBox(label){
        var text=String(label||''), group=text.indexOf(' ')>=0;
        return {w:group?Math.min(180, Math.max(52, 20+text.length*9)):40, h:40, group:group};
    }
    function pinIcon(label, tilt){
        var text=String(label||''), box=pinBox(text);
        var inner=box.group?'<span>'+text+'</span>':'<span style="display:block;transform:rotate('+tilt+'deg)">'+text+'</span>';
        return L.divIcon({className:'map-pin'+(box.group?' map-pin-group':''),html:inner,iconSize:[box.w,box.h],iconAnchor:[Math.round(box.w/2),box.h/2]});
    }
    var leafletMap, stopLayers, pinLayer, pinStops=[];
    function bindCombinedMap(){
        var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var follow=true, lockUntil=0, currentId='';
        if(window.innerWidth<768&&window.innerHeight<=700)document.body.classList.add('map-collapsed');
        else document.body.classList.remove('map-collapsed');
        function cards(){return [].slice.call(document.querySelectorAll('[data-testid=db-day-list] [data-db-id]'));}
        function paintBadges(){
            var schedule=window.DayBuilder&&DayBuilder.schedule&&DayBuilder.schedule();
            var date=window.DayBuilder&&DayBuilder.selectedDate&&DayBuilder.selectedDate();
            var day=schedule&&schedule.days.find(function(d){return d.date===date;});
            var cardsNow=[].slice.call(document.querySelectorAll('[data-testid=db-day-list] [data-db-id]'));
            var scheduleItems=day?day.items:[];
            var n=0;
            var rows=cardsNow.map(function(card){
                var item=scheduleItems.find(function(it){return it.id===card.dataset.dbId;})||{id:card.dataset.dbId,title:(card.innerText||'')};
                var role=window.GoNowMapTiles?window.GoNowMapTiles.stopRole(item):'stop';
                return {item:item, role:role, number:role==='stop'?++n:null, badge:role==='hotel'?'🏨':role==='airport'?'✈️':String(n)};
            });
            cardsNow.forEach(function(card){
                var row=rows.find(function(r){return r.item.id===card.dataset.dbId;});
                if(!row)return;
                var old=card.querySelector('.stop-badge'); if(old)old.remove();
                var badge=document.createElement('span');
                badge.className='stop-badge'+(row.role==='stop'?'':' '+row.role);
                badge.textContent=row.badge;
                badge.setAttribute('aria-label', row.role==='hotel'?t('map.hotel'):row.role==='airport'?t('map.airport'):row.badge);
                card.insertBefore(badge, card.firstChild);
            });
            if(!rows.length)cardsNow.forEach(function(card, index){if(card.querySelector('.stop-badge'))return; var badge=document.createElement('span'); badge.className='stop-badge'; badge.textContent=String(index+1); card.insertBefore(badge, card.firstChild);});
        }
        function setCurrent(id, moveMap){
            if(!id)return;
            currentId=id;
            cards().forEach(function(card){card.classList.toggle('is-current', card.dataset.dbId===id);});
            var row=pinStops.find(function(s){return s.row&&s.row.item&&s.row.item.id===id;});
            var strip=document.querySelector('[data-testid=map-strip]');
            if(strip&&row){strip.querySelector('[data-strip-badge]').textContent=row.row.badge||'';strip.querySelector('[data-strip-title]').textContent=tx(row.row.title||'');}
            if(moveMap&&follow&&leafletMap&&row&&row.point){
                if(reduce)leafletMap.setView([row.point.lat,row.point.lng], Math.max(leafletMap.getZoom(),14), {animate:false});
                else leafletMap.panTo([row.point.lat,row.point.lng], {animate:true, duration:.4});
            }
        }
        function pickCurrent(){
            var list=cards(); if(!list.length)return '';
            var line=window.innerWidth<768?(document.querySelector('.plan-mapcol')||document.body).getBoundingClientRect().bottom+22:Math.round(window.innerHeight*0.36);
            var chosen=list[0];
            list.forEach(function(card){if(card.getBoundingClientRect().top<=line)chosen=card;});
            return chosen.dataset.dbId;
        }
        function jump(id){
            var card=document.querySelector('[data-db-id="'+id+'"]');
            if(!card)return;
            lockUntil=Date.now()+700;
            setCurrent(id, true);
            var top=card.getBoundingClientRect().top+window.scrollY-(window.innerWidth<768?((document.querySelector('.plan-mapcol')||{}).offsetHeight||180)+64:120);
            window.scrollTo({top:Math.max(0,top), behavior:reduce?'auto':'smooth'});
        }
        function setFollow(on){
            follow=on;
            document.querySelectorAll('[data-testid=map-follow],[data-testid=map-follow-phone]').forEach(function(b){b.setAttribute('aria-pressed', String(on)); b.textContent=on?t('map.following'):t('map.follow');});
            document.querySelectorAll('[data-testid=map-full-day],[data-testid=map-full-day-phone]').forEach(function(b){b.setAttribute('aria-pressed', String(!on));});
        }
        function fullDay(){
            setFollow(false);
            if(!leafletMap||!pinStops.length)return;
            var pts=pinStops.filter(function(s){return s.point;}).map(function(s){return [s.point.lat,s.point.lng];});
            if(pts.length)leafletMap.fitBounds(pts,{padding:[36,36], animate:!reduce});
        }
        function setCollapsed(collapsed){
            var card=document.querySelector('.is-current')||cards()[0];
            var before=card?card.getBoundingClientRect().top:0;
            document.body.classList.toggle('map-collapsed', collapsed);
            if(card){var after=card.getBoundingClientRect().top; window.scrollTo(0, Math.max(0, window.scrollY+(after-before)));}
            if(!collapsed&&leafletMap)leafletMap.invalidateSize();
        }
        paintBadges();
        var skip=document.querySelector('[data-testid=skip-map]');
        if(skip)skip.onclick=function(e){e.preventDefault(); var mapEl=document.getElementById('trip-map'); if(mapEl){mapEl.focus({preventScroll:true}); mapEl.scrollIntoView({block:'nearest', behavior:reduce?'auto':'smooth'});}};
        document.querySelectorAll('[data-testid=map-follow],[data-testid=map-follow-phone]').forEach(function(b){b.onclick=function(){setFollow(true); setCurrent(currentId||pickCurrent(), true);};});
        document.querySelectorAll('[data-testid=map-full-day],[data-testid=map-full-day-phone]').forEach(function(b){b.onclick=fullDay;});
        var hide=document.querySelector('[data-testid=map-hide]'); if(hide)hide.onclick=function(){setCollapsed(true);};
        var strip=document.querySelector('[data-testid=map-strip]'); if(strip)strip.onclick=function(){setCollapsed(false);};
        if(!window._gonowMapScroll){
            window._gonowMapScroll=true;
            window.addEventListener('scroll', function(){
                if(Date.now()<lockUntil||!document.querySelector('[data-testid=treasure-map]'))return;
                var id=pickCurrent();
                if(id&&id!==currentId)setCurrent(id, false);
                clearTimeout(window._gonowMapSettle);
                window._gonowMapSettle=setTimeout(function(){if(follow)setCurrent(currentId, true);}, 220);
            }, {passive:true});
        }
        var box=document.getElementById('trip-map');
        if(box&&!box._gonowPinJump){
            box._gonowPinJump=true;
            box.addEventListener('click', function(e){
                var pin=e.target.closest('.leaflet-marker-icon');
                if(!pin||!pinStops.length)return;
                var text=(pin.textContent||'').replace(/\s+/g,' ').trim();
                var hit=pinStops.find(function(s){return String(s.row.badge||s.row.number)===text;})||pinStops.find(function(s){return text.split(/\s+/).indexOf(String(s.row.badge||''))>=0;});
                if(!hit)return;
                if(pinStops.filter(function(s){return String(s.row.badge)===text;}).length>3){
                    var sheet=document.querySelector('[data-testid=map-range-sheet]');
                    if(sheet){sheet.hidden=false; sheet.innerHTML=pinStops.filter(function(s){return text.indexOf(String(s.row.badge||''))>=0||true;}).slice(0,8).map(function(s){return '<button type="button" data-jump="'+esc(s.row.item.id)+'">'+(s.row.badge||'')+' '+esc(tx(s.row.title))+'</button>';}).join(''); sheet.onclick=function(ev){var b=ev.target.closest('[data-jump]'); if(b){sheet.hidden=true; jump(b.dataset.jump);}};}
                    return;
                }
                e.preventDefault(); e.stopPropagation();
                jump(hit.row.item.id);
            }, true);
        }
        window._gonowPaintBadges=paintBadges;
        window._gonowPlaceMap=function(){
            var content=document.getElementById('tab-content');
            var mapcol=document.querySelector('.plan-mapcol');
            var root=content&&content.querySelector('.db-root');
            if(!content||!mapcol||!root)return;
            var split=content.querySelector('.plan-split');
            if(!split){split=document.createElement('div'); split.className='plan-split'; content.insertBefore(split, mapcol); split.appendChild(root); split.appendChild(mapcol);}
            var days=root.querySelector('.db-days');
            if(window.innerWidth<768&&days) days.after(mapcol);
            else if(mapcol.parentNode!==split) split.appendChild(mapcol);
        };
        window._gonowPlaceMap();
        setTimeout(function(){paintBadges(); setCurrent(pickCurrent(), false);}, 80);
    }
    function expeditionUI(){
        if(leafletMap&&!leafletMap.getContainer().isConnected){leafletMap.remove();leafletMap=stopLayers=pinLayer=null;}
        var shell=view.querySelector('.shell');
        if(state.shared){shell.insertAdjacentHTML('afterbegin','<aside class="banner" data-testid="shared-banner">'+tx('Shared trip — view only copy; changes stay on this device')+' '+btn('Make it mine','adopt-shared','outline')+'</aside>');on('adopt-shared',function(){if(window.DayBuilder&&window.DayBuilder.persist)window.DayBuilder.persist();state.shared=false;state.sharedBuilder=null;var prep=prepRecord();prep.seen=true;savePrep(prep);save();persistEdits();write(KEY+'lastTrip',{answers:state.answers});history.replaceState({screen:'plan'},'','#plan');planRender(false);});}
        shell.insertAdjacentHTML('beforeend','<p class="stamped-footer '+(state.shared?'shared-stamp':'')+'" data-testid="stamped-footer">'+tx('Planned with GoNow · ameliamiaomiao.github.io/ai-travel-planner')+'</p>');
        if(state.tab!=='plan')return;
        var pref;try{pref=localStorage.getItem(KEY+'view');}catch(e){}
        var map= !state.shared&&pref==='map';
        var content=document.getElementById('tab-content');
        var selectedDay=window.DayBuilder&&DayBuilder.selectedDate&&DayBuilder.selectedDate();
        var mapDay=Math.max(0,state.plan.days.findIndex(function(d){return d.date===selectedDay;}));
        content.insertAdjacentHTML('afterbegin','<a class="skip-map" href="#trip-map" data-testid="skip-map">'+t('map.skip')+'</a><aside class="plan-mapcol" data-testid="plan-mapcol"><button type="button" class="map-strip" data-testid="map-strip"><span class="stop-badge" data-strip-badge></span><span data-strip-title></span><span>'+t('map.show')+'</span></button><section id="treasure-map" class="treasure-map plan-mapcard" data-testid="treasure-map"><div class="mapctl-desk" data-testid="map-controls"><button type="button" data-testid="map-follow" aria-pressed="true">'+t('map.following')+'</button><button type="button" data-testid="map-full-day" aria-pressed="false">'+t('map.fullDay')+'</button></div><p class="map-note" data-testid="map-fallback" hidden></p><div id="trip-map" data-testid="trip-map" role="region" tabindex="-1" aria-label="'+tx('Selected day itinerary map')+'"></div><p data-testid="map-tile-error" role="status" hidden>'+tx("Map couldn't load. Today's stops are listed below.")+'</p><ol class="map-stops" data-testid="map-stop-list" hidden></ol><div class="map-foot" data-testid="map-foot"><button type="button" data-testid="map-follow-phone" aria-pressed="true">'+t('map.following')+'</button><button type="button" data-testid="map-full-day-phone" aria-pressed="false">'+t('map.fullDay')+'</button><button type="button" data-testid="map-hide">'+t('map.hide')+'</button></div><div class="map-range-sheet" data-testid="map-range-sheet" hidden></div></section></aside>');
        var mapBox=get('trip-map');
        function stopClock(it, built){
            if(built&&it.start!=null&&it.end!=null&&window.DayBuilder)return DayBuilder.range(it.start,it.end);
            if(it.textTime&&it.textTime!=='Add flight time')return it.textTime;
            return it.time||'';
        }
        function paintMap(groups, note){
            var list=get('map-stop-list'), fallback=get('map-fallback'), box=get('trip-map');
            var placed=groups.filter(function(g){return g.point;});
            var listed=placed.reduce(function(all,g){return all.concat(g.rows);},[]).slice().sort(function(a,b){return (a.number||99)-(b.number||99);});
            list.innerHTML=listed.map(function(r){return '<li><button type="button" class="map-stop-jump" data-stop-no="'+(r.number||'')+'"><span class="map-stop-no">'+(r.number||'')+'</span><span><strong>'+esc(tx(r.title))+'</strong><small>'+esc(visTime(r))+'</small></span></button></li>';}).join('');
            list.onclick=function(ev){var btn=ev.target.closest('[data-stop-no]');if(!btn||!leafletMap)return;var num=btn.getAttribute('data-stop-no');var pins=[].slice.call(leafletMap.getContainer().querySelectorAll('.leaflet-marker-icon'));var pin=pins.find(function(p){return (' '+p.textContent.replace(/\s+/g,' ').trim()+' ').indexOf(' '+num+' ')>=0;});if(!pin||!pinLayer)return;var marker=null;pinLayer.eachLayer(function(layer){if(layer.getElement&&layer.getElement()===pin)marker=layer;});if(!marker)return;var mapEl=get('trip-map');if(mapEl)mapEl.scrollIntoView({block:'center',behavior:'smooth'});leafletMap.panTo(marker.getLatLng(),{animate:false});function showPage(){var popup=marker.getPopup(),el=popup&&popup.getElement(),content=el&&el.querySelector('.leaflet-popup-content');if(!content)return;var stop=content.querySelector('.map-pop-stop[data-stop-no="'+num+'"]');if(!stop)return;var pages=content._gonowPages||[],at=pages[Number(stop.dataset.page)||0];if(!at)return;content._gonowLock=true;content.style.height=at.height+'px';content.scrollTop=at.start;content._gonowLock=false;};if(marker.getPopup()&&marker.getPopup().isOpen())showPage();else{leafletMap.once('popupopen',showPage);marker.openPopup();}};
            fallback.hidden=!note;
            fallback.textContent=note||'';
            if(!window.L){box.hidden=true;fallback.hidden=false;fallback.textContent=tx("Map couldn't load. Today's stops are listed below.");list.innerHTML=groups.map(function(g,i){return '<li><span class="map-stop-no">'+(i+1)+'</span><span><strong>'+esc(g.rows[0].title)+'</strong><small>'+esc(g.rows[0].time)+'</small></span></li>';}).join('');return;}
            box.hidden=false;
            if(leafletMap&&leafletMap.getContainer()!==box){leafletMap.remove();leafletMap=stopLayers=pinLayer=null;}
            if(!leafletMap){
                leafletMap=L.map(box,{zoomControl:false,attributionControl:true});
                leafletMap.attributionControl.setPrefix('');
                L.control.zoom({position:'topleft',zoomInTitle:tx('Zoom in'),zoomOutTitle:tx('Zoom out')}).addTo(leafletMap);
                stopLayers=L.featureGroup().addTo(leafletMap);
                var failures=0;
                if(window.GoNowMapTiles)window.GoNowMapTiles.add(leafletMap,function(){if(++failures>=3)get('map-tile-error').hidden=false;});
                else L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).on('tileerror',function(){if(++failures>=3)get('map-tile-error').hidden=false;}).addTo(leafletMap);
            }
            leafletMap.closePopup();
            stopLayers.clearLayers();
            var flat=[];
            placed.forEach(function(g){g.rows.forEach(function(r){if(g.point)flat.push({point:g.point,row:r});});});
            flat.sort(function(a,b){return (a.row.number||0)-(b.row.number||0);});
            var points=flat.map(function(s){return [s.point.lat,s.point.lng];});
            if(points.length>1){
                L.polyline(points,{color:'#E4CBA8',weight:8,opacity:.95,lineCap:'round'}).addTo(stopLayers);
                L.polyline(points,{color:'#C23B22',weight:2.5,opacity:.85,dashArray:'1 9',lineCap:'round'}).addTo(stopLayers);
                flat.forEach(function(stop, index){
                    if(!index)return;
                    var prev=flat[index-1], item=stop.row.item||{}, mins=item.travel&&item.travel.minutes;
                    if(!mins&&window.DayBuilder&&DayBuilder.commuteMinutes)mins=DayBuilder.commuteMinutes(prev.row.title, stop.row.title);
                    if(!mins)return;
                    var mode=/walk/i.test((item.travel&&item.travel.label)||'')?tx('Walk'):/shuttle/i.test((item.travel&&item.travel.label)||'')?tx('Shuttle'):'Uber';
                    var label=t('map.minutes',{mode:mode,n:mins});
                    var mid=[(prev.point.lat+stop.point.lat)/2,(prev.point.lng+stop.point.lng)/2];
                    L.marker(mid,{interactive:false,keyboard:false,icon:L.divIcon({className:'map-leg-label',html:label,iconSize:[120,24]})}).addTo(stopLayers);
                });
            }
            pinStops=flat;
            if(!pinLayer){pinLayer=L.featureGroup().addTo(leafletMap);}
            if(!leafletMap._gonowPinZoom){
                leafletMap._gonowPinZoom=true;
                leafletMap.on('zoomend',function(){redrawPins();applyPinZoomLimit();});
                leafletMap.on('popupopen',function(ev){if(!ev.popup)return;var closer=ev.popup.getElement&&ev.popup.getElement()&&ev.popup.getElement().querySelector('.leaflet-popup-close-button');if(closer){closer.title=tx('Close popup');closer.setAttribute('aria-label',tx('Close popup'));}fitPopupStops(ev.popup);nudgePopup(ev.popup);});
            }
            leafletMap.invalidateSize();
            if(points.length){
                leafletMap.options.zoomSnap=1;
                leafletMap.setMaxZoom(19);
                leafletMap.fitBounds(L.latLngBounds(points),{padding:[52,52],maxZoom:points.length===1?14:15,animate:false});
            }
            redrawPins();
            applyPinZoomLimit();
        }
        // The next zoom level is allowed only when every pin still sits fully inside the map and clear of +/-.
        function containerPointAt(latlng, zoom){
            var size=leafletMap.getSize();
            var projected=leafletMap.project(L.latLng(latlng.lat, latlng.lng), zoom);
            var center=leafletMap.project(leafletMap.getCenter(), zoom);
            return L.point(projected.x-center.x+size.x/2, projected.y-center.y+size.y/2);
        }
        function pinFrame(){
            var size=leafletMap.getSize();
            var ctrl=leafletMap.getContainer().querySelector('.leaflet-control-zoom');
            var mapRect=leafletMap.getContainer().getBoundingClientRect();
            var box={l:12,t:12,r:46,b:86};
            if(ctrl){
                var r=ctrl.getBoundingClientRect();
                box={l:r.left-mapRect.left,t:r.top-mapRect.top,r:r.right-mapRect.left,b:r.bottom-mapRect.top};
            }
            return {w:size.x,h:size.y,ctrl:box,inset:4,gap:4};
        }
        function clusterFits(c, frame){
            var box=pinBox(c.label);
            var left=c.px.x-box.w/2, top=c.px.y-box.h/2, right=left+box.w, bottom=top+box.h;
            if(left<frame.inset||top<frame.inset||right>frame.w-frame.inset||bottom>frame.h-frame.inset)return false;
            var ctrl=frame.ctrl;
            var overlap=right>ctrl.l-frame.gap&&left<ctrl.r+frame.gap&&bottom>ctrl.t-frame.gap&&top<ctrl.b+frame.gap;
            return !overlap;
        }
        function pinsFitAt(zoom){
            if(!pinStops.length)return true;
            var frame=pinFrame();
            var clusters=screenClusters(pinStops, zoom);
            for(var i=0;i<clusters.length;i++)if(!clusterFits(clusters[i], frame))return false;
            return true;
        }
        function applyPinZoomLimit(){
            if(!leafletMap||!leafletMap._loaded)return;
            leafletMap.options.zoomSnap=0.5;
            var max=leafletMap.getZoom(), guard=0;
            while(max<19&&guard++<16){
                var full=Math.round((max+1)*2)/2, half=Math.round((max+0.5)*2)/2;
                if(pinsFitAt(full))max=full;
                else if(half>max+0.01&&pinsFitAt(half))max=half;
                else break;
            }
            max=Math.round(max*2)/2;
            if(leafletMap.getMaxZoom()!==max)leafletMap.setMaxZoom(max);
        }
        function popupPages(heights, available){
            var pages=[], i=0, offset=0;
            while(i<heights.length){
                var h=0, n=0;
                while(i+n<heights.length&&h+heights[i+n]<=available+1){h+=heights[i+n];n++;}
                if(!n){h=heights[i];n=1;}
                pages.push({start:offset, height:h});
                offset+=h;
                i+=n;
            }
            return pages;
        }
        function settlePopupPage(content, popup){
            var pages=content._gonowPages||[];
            if(!pages.length||content._gonowLock)return;
            var y=content.scrollTop, best=pages[0];
            pages.forEach(function(p){if(Math.abs(p.start-y)<Math.abs(best.start-y))best=p;});
            content._gonowLock=true;
            content.style.height=best.height+'px';
            if(Math.abs(content.scrollTop-best.start)>1)content.scrollTop=best.start;
            var el=popup.getElement();
            if(el&&popup._gonowOpenHeight){
                var extra=best.height-popup._gonowOpenHeight;
                var dx=popup._gonowDx||0, dy=(popup._gonowDy||0)+extra;
                var base=popup._gonowBaseTransform||'';
                el.style.transform=base+((dx||dy)?' translate('+dx+'px,'+dy+'px)':'');
                var mapRect=leafletMap.getContainer().getBoundingClientRect();
                var tip=el.querySelector('.leaflet-popup-tip');
                var tr=tip&&tip.getBoundingClientRect();
                var pad=4;
                if(tr&&tr.bottom>mapRect.bottom-pad){
                    dy-=tr.bottom-(mapRect.bottom-pad);
                    el.style.transform=base+' translate('+dx+'px,'+dy+'px)';
                }
            }
            content._gonowLock=false;
        }
        function fitPopupStops(popup){
            popup._gonowShrink=0;
            var content=popup.getElement()&&popup.getElement().querySelector('.leaflet-popup-content');
            if(!content)return;
            var stops=[].slice.call(content.querySelectorAll('.map-pop-stop'));
            if(stops.length<2)return;
            var available=content.clientHeight, natural=content.scrollHeight;
            if(natural<=available+1)return;
            var pages=popupPages(stops.map(function(s){return s.offsetHeight;}), available);
            if(pages.length<2)return;
            var maxH=0, last=pages[pages.length-1];
            pages.forEach(function(p){if(p.height>maxH)maxH=p.height;});
            var old=content.querySelector('[data-pop-spacer]');
            if(old)old.remove();
            var spacerH=Math.max(0, maxH-last.height);
            if(spacerH){
                var spacer=document.createElement('div');
                spacer.setAttribute('data-pop-spacer','');
                spacer.style.height=spacerH+'px';
                content.appendChild(spacer);
            }
            var cursor=0,pi=0;
            stops.forEach(function(s){while(pi+1<pages.length&&pages[pi+1].start<=cursor+1)pi++;s.dataset.page=String(pi);cursor+=s.offsetHeight;});
            content.style.height=pages[0].height+'px';
            content.style.overflowY='auto';
            content.style.overflowX='hidden';
            popup._gonowAvail=available;
            popup._gonowOpenHeight=pages[0].height;
            popup._gonowShrink=available-pages[0].height;
            content._gonowPages=pages;
            if(!content._gonowSnap){
                content._gonowSnap=true;
                var holding=0;
                content.addEventListener('pointerdown',function(){holding++;});
                content.addEventListener('pointerup',function(){holding=Math.max(0,holding-1);settlePopupPage(content,popup);});
                content.addEventListener('pointercancel',function(){holding=Math.max(0,holding-1);settlePopupPage(content,popup);});
                content.addEventListener('scroll',function(){
                    if(content._gonowLock)return;
                    var pages=content._gonowPages||[], last=pages.length?pages[pages.length-1].start:0;
                    if(content.scrollTop>last){content._gonowLock=true;content.scrollTop=last;content._gonowLock=false;}
                });
                content.addEventListener('scrollend',function(){if(!holding)settlePopupPage(content,popup);});
            }
        }
        function nudgePopup(popup){
            var el=popup.getElement();
            if(!el)return;
            var base=(el.style.transform||'').replace(/ translate\([^)]*\)/g,'');
            el.style.transform=base;
            var shift=popup._gonowShrink||0;
            if(shift)el.style.transform=base+' translate(0px,'+shift+'px)';
            var mapRect=leafletMap.getContainer().getBoundingClientRect();
            var popRect=el.getBoundingClientRect();
            var pad=6, dx=0, dy=shift;
            if(popRect.left<mapRect.left+pad)dx=(mapRect.left+pad)-popRect.left;
            if(popRect.right+dx>mapRect.right-pad)dx+=(mapRect.right-pad)-(popRect.right+dx);
            if(popRect.top<mapRect.top+pad)dy+=(mapRect.top+pad)-popRect.top;
            if(popRect.bottom+(dy-shift)>mapRect.bottom-pad)dy+=(mapRect.bottom-pad)-(popRect.bottom+(dy-shift));
            var ctrl=leafletMap.getContainer().querySelector('.leaflet-control-zoom');
            if(ctrl){
                var cr=ctrl.getBoundingClientRect();
                var left=popRect.left+dx, right=popRect.right+dx, top=popRect.top+(dy-shift), bottom=popRect.bottom+(dy-shift);
                var hit=left<cr.right&&right>cr.left&&top<cr.bottom&&bottom>cr.top;
                if(hit){
                    var pushX=(cr.right+pad)-left, pushY=(cr.bottom+pad)-top;
                    var roomX=(mapRect.right-pad)-right, roomY=(mapRect.bottom-pad)-bottom;
                    if(pushX<=roomX+0.5)dx+=pushX;
                    else if(pushY<=roomY+0.5)dy+=pushY;
                }
            }
            el.style.transform=base+((dx||dy)?' translate('+dx+'px,'+dy+'px)':'');
            popup._gonowBaseTransform=base;
            popup._gonowDx=dx;
            popup._gonowDy=dy;
        }
        // Pins that overlap at the zoom on screen share one marker. Zooming in splits them again.
        function screenClusters(stops, zoom){
            var clusters=stops.map(function(s){return {members:[s]};});
            function place(c){
                var lat=0,lng=0;
                c.members.forEach(function(m){lat+=m.point.lat;lng+=m.point.lng;});
                c.point={lat:lat/c.members.length,lng:lng/c.members.length};
                c.px=zoom==null?leafletMap.latLngToContainerPoint([c.point.lat,c.point.lng]):containerPointAt(c.point, zoom);
                c.rows=c.members.map(function(m){return m.row;}).sort(function(a,b){return (a.number||0)-(b.number||0);});
                c.label=c.rows.map(function(r){return r.badge||r.number;}).filter(Boolean).join(' ');
            }
            clusters.forEach(place);
            function hit(a,b){
                var A=pinBox(a.label), B=pinBox(b.label), gap=8;
                return Math.abs(a.px.x-b.px.x)<(A.w+B.w)/2+gap && Math.abs(a.px.y-b.px.y)<(A.h+B.h)/2+gap;
            }
            var changed=true, guard=0;
            while(changed && guard++<40){
                changed=false;
                for(var i=0;i<clusters.length;i++){
                    for(var j=i+1;j<clusters.length;j++){
                        if((clusters[i].rows[0]&&clusters[i].rows[0].role&&clusters[i].rows[0].role!=='stop')||(clusters[j].rows[0]&&clusters[j].rows[0].role&&clusters[j].rows[0].role!=='stop'))continue;
                        if(!hit(clusters[i],clusters[j]))continue;
                        clusters[i].members=clusters[i].members.concat(clusters[j].members);
                        clusters.splice(j,1);
                        place(clusters[i]);
                        changed=true;
                        break;
                    }
                    if(changed)break;
                }
            }
            return clusters;
        }
        function redrawPins(){
            if(!leafletMap||!pinLayer)return;
            pinLayer.clearLayers();
            if(!pinStops.length||!leafletMap._loaded)return;
            var tilts=[-3,2,-1,3,-2];
            var clusters=screenClusters(pinStops);
            clusters.forEach(function(c){
                if(!(c.rows[0]&&c.rows[0].role==='hotel'))return;
                var clash=clusters.some(function(other){return other!==c&&Math.hypot(other.px.x-c.px.x, other.px.y-c.px.y)<36;});
                if(!clash)return;
                var shifted=leafletMap.containerPointToLatLng([c.px.x+28, c.px.y-28]);
                c.point={lat:shifted.lat,lng:shifted.lng};
            });
            clusters.forEach(function(c){
                var pinText=c.rows.length>=4?((c.rows[0].badge||'')+'–'+(c.rows[c.rows.length-1].badge||'')): (c.label||String(c.rows[0]&&c.rows[0].badge||''));
                var popup=c.rows.map(function(r){return '<div class="map-pop-stop" data-stop-id="'+esc((r.item&&r.item.id)||'')+'" data-stop-no="'+(r.badge||r.number||'')+'">'+(r.badge?'<span class="map-pop-no">'+r.badge+'</span> ':'')+'<strong>'+esc(tx(r.title))+'</strong>'+(visTime(r)?'<small>'+esc(visTime(r))+'</small>':'')+'</div>';}).join('');
                var mapSize=leafletMap.getSize();
                var maxW=Math.min(280, Math.max(120, (mapSize.x||280)-110));
                var maxH=Math.max(160, (mapSize.y||320)-72);
                L.marker([c.point.lat,c.point.lng],{title:tx('Stops')+' '+pinText+': '+c.rows.map(function(r){return tx(r.title);}).join('，'),icon:pinIcon(pinText,tilts[((c.rows[0]&&c.rows[0].number||1)-1)%tilts.length])}).bindPopup(popup,{autoPan:false,maxWidth:maxW,minWidth:maxW,maxHeight:maxH}).addTo(pinLayer);
            });
        }
        function drawMap(){
            if(!map || !mapBox || !mapBox.isConnected)return;
            var token=++mapDrawToken;
            var day=state.plan.days[mapDay];
            var schedule=window.DayBuilder&&typeof window.DayBuilder.schedule==='function'&&window.DayBuilder.schedule();
            var built=schedule&&schedule.days.find(function(d){return d.date===day.date;});
            var items=built?built.items:dayModel(day,mapDay).items;
            var edgeDay=state.plan.days.length&&(day.date===state.plan.days[0].date||day.date===state.plan.days[state.plan.days.length-1].date);
            if(false&&edgeDay)items=items.filter(function(it){var added=it&&(it.custom||/^instance-/.test(String(it.id||'')));return it&&(added||it.kind==='flight'||it.kind==='travel'||it.kind==='stay'||it.flight||/check[- ]?in|check[- ]?out|airport|land at|\bhnl\b|depart/i.test(it.title||''));});
            var catalog=[];
            function assemble(rows){
                var stops=items.filter(function(it){
                    if(it.kind==='prep')return false;
                    var connector=it.kind==='travel'||it.kind==='flight'||it.flight;
                    if(!connector)return true;
                    return !!(it.flight||it.kind==='flight')||/airport|\bhnl\b|land at/i.test(it.title||'')||!!readCoord(it);
                });
                return stops.map(function(it){
                    return {point:locateStop(it, rows), rows:[{title:it.title,time:stopClock(it,!!built),item:it}]};
                });
            }
            // Number every placed stop. Pins that overlap are joined later from their on-screen pixels, not from a fixed distance.
            function clusterStops(groups){
                var stops=[];
                groups.forEach(function(g){(g.rows||[]).forEach(function(r){stops.push({point:r.point||g.point, row:r});});});
                var n=0, out=[];
                stops.forEach(function(s){
                    if(!s.point){delete s.row.number;out.push({point:null,rows:[s.row]});return;}
                    var role=window.GoNowMapTiles?window.GoNowMapTiles.stopRole(s.row.item||{}):'stop';
                    var cardBadge=s.row.item&&document.querySelector('[data-db-id="'+s.row.item.id+'"] .stop-badge');
                    s.row.role=role;
                    s.row.number=role==='stop'?(cardBadge&&/^\d+$/.test(cardBadge.textContent)?+cardBadge.textContent:++n):null;
                    s.row.badge=cardBadge?cardBadge.textContent:(role==='hotel'?'🏨':role==='airport'?'✈️':String(s.row.number));
                    out.push({point:s.point,rows:[s.row]});
                });
                return out;
            }
            var groups=assemble(catalog);
            var missing=groups.filter(function(g){return !g.point;}).length;
            var center=destinationCenter();
            if(!groups.some(function(g){return g.point;})&&center){
                groups=[{point:center,number:1,rows:[{title:center.name||'Your destination',time:''}]}].concat(groups);
                paintMap(clusterStops(groups).filter(function(g){return g.point;}), missing?tx('Showing the area. A few stops don’t have a precise pin yet.'):'');
            } else paintMap(clusterStops(groups), missing?tx('A few stops don’t have a precise pin yet.'):'');
            cityCatalogRows().then(function(rows){
                if(token!==mapDrawToken)return;
                catalog=rows||[];
                if(rows.center)center=rows.center;
                var next=assemble(catalog);
                var still=next.filter(function(g){return !g.point;});
                if(!still.length){paintMap(clusterStops(next),'');return;}
                var anchor=center;
                var chain=Promise.resolve();
                still.slice(0,6).forEach(function(group){
                    chain=chain.then(function(){
                        if(token!==mapDrawToken||group.point)return;
                        return mapGeocode(geoQuery(group.rows[0].item)).then(function(point){
                            if(!point||token!==mapDrawToken)return;
                            if(anchor){
                                var km=Math.hypot((point.lat-anchor.lat)*111,(point.lng-anchor.lng)*111*Math.cos(anchor.lat*Math.PI/180));
                                if(km>80)return;
                            }
                            group.point=point;
                        });
                    });
                });
                return chain.then(function(){
                    if(token!==mapDrawToken)return;
                    var placed=next.filter(function(g){return g.point;});
                    var left=next.length-placed.length;
                    if(!placed.length&&center){placed=[{point:center,number:1,rows:[{title:center.name||'Your destination',time:''}]}];left=next.length;}
                    paintMap(clusterStops(placed), left?tx('A few stops don’t have a precise pin yet.'):'');
                });
            }).catch(function(){});
        }
        view.querySelectorAll('[data-map-select]').forEach(function(b){b.onclick=function(){mapDay=+b.dataset.mapSelect;view.querySelectorAll('[data-map-select]').forEach(function(el){el.setAttribute('aria-pressed',String(el===b));});drawMap();};});
        function setMap(value){map=true;requestAnimationFrame(drawMap);var panel=get('treasure-map');if(panel)panel.hidden=false;var builder=content.querySelector('.db-root');if(builder)builder.hidden=false;}
        setMap(true);bindCombinedMap();
        window._gonowRedrawMap=function(){var date=window.DayBuilder&&DayBuilder.selectedDate&&DayBuilder.selectedDate();var i=state.plan.days.findIndex(function(d){return d.date===date;});if(i>=0)mapDay=i;if(window._gonowPaintBadges)window._gonowPaintBadges();drawMap();};
    }
    // Review sample for the after-trip card (variation A). A later trip-driven card can fill
    // nights from the date span, hours outside from time away from the stay, and slow afternoons
    // from the day's rest blocks. This screen always shows the Oahu sample so the card can be reviewed.
    function afterTripScreen(){
        view.innerHTML='<div class="shell after-trip-screen" data-testid="after-trip"><article class="after-card" data-testid="after-card"><p class="after-kicker">'+tx('After your trip')+'</p><h1 id="step-title">'+tx('Oahu')+'</h1><p class="after-dates">'+tx('Nov 25–29')+'</p><hr class="after-rule"><div class="after-stats"><div class="after-stat"><strong>4</strong><span>'+tx('Full nights')+'</span></div><div class="after-stat"><strong>9</strong><span>'+tx('Hours outside')+'</span></div><div class="after-stat"><strong>3</strong><span>'+tx('Slow afternoons')+'</span></div></div><p class="after-line">'+tx('One sunrise you didn’t set an alarm for.')+'</p><p class="after-close">'+tx('Come home better than you left.')+'</p></article></div>';
    }
    function render() {
        hideAiFab();
        if(state.screen==='prep')prepScreen();
        else if(state.screen==='credits')creditsScreen();
        else if(state.screen==='home')home();
        else if(state.screen==='after')afterTripScreen();
        else if(state.screen==='local-plan')localPlan();
        else if(state.screen==='pick-activities'||state.screen==='pick-food')pickScreen();
        else if(state.screen==='draft')draftScreen();
        else if(state.screen==='start')start();
        else if(steps.indexOf(state.screen)>=0||extra.indexOf(state.screen)>=0)question();
        else if(state.screen==='fork')fork();
        else if(state.screen==='recommendations'){go(String(state.answers.destination||'').trim()?'fork':'start');return;}
        else if((state.screen==='profile'||state.screen==='community')&&pages)pages.render(state.screen,view);
        else if(state.screen==='loading') {
            view.innerHTML='<section class="loading">'+heading('Planning your trip', 'A few thoughtful details make all the difference.')+'<div class="spinner"></div><p id="loading-line" aria-live="polite">'+tx('Checking the weather for your dates…')+'</p><small>'+tx('This usually takes under 30 seconds.')+'</small><p>'+btn('Cancel', 'cancel-plan', 'outline')+'</p></section>';
            on('cancel-plan', function() {
                activeGeneration++;
                go('fork');
            });
        } else if(state.screen==='plan')planRender();
        else start();
        if(['plan','draft','prep','local-plan'].includes(state.screen))pruneEmptySections(view);
        if(window.GoNowShell)window.GoNowShell.update();
    }
    document.getElementById('photo-credits').onclick=function() {
        if(state.screen==='credits')return;
        state.creditsFrom=state.screen==='loading'?'fork':state.screen;
        go('credits');
    };
    function restart() {
        activeGeneration++;
        var wasShared=state.shared; state.shared=false;
        if(!wasShared){
        erase(KEY+'answers');
        erase(KEY+'lastTrip');
        }
        state.answers=Object.assign( {}, defaults,  {
            ages:[], styles:[], food:[]
        });
        state.plan=null;
        go('home');
    }
    function goHome(){state.viewing='live';newTripFlow=false;go('home');}
    document.querySelector('.logo').onclick=function(e) {
        e.preventDefault();
        goHome();
    };
    // Where the in-page Start over shows: questions after the first page, pick pages and unconfirmed drafts.
    function midFlow(){var s=state.screen;if(state.shared)return false;if(steps.indexOf(s)>=0||extra.indexOf(s)>=0||['fork','pick-activities','pick-food'].indexOf(s)>=0)return true;if((s==='plan'||s==='draft')&&state.plan&&!tripConfirmed(currentTrip()))return true;return false;}
    // Same reorder rule as DayBuilder: unlocked items run in order from the day's first start.
    function releaseTimes(d){var first=null,seen=false;d.items.forEach(function(x){if(x.locked||x.booked||x.textTime||x.kind==='flight'||x.kind==='prep')return;if(!seen){seen=true;first=Number.isFinite(x.preferred)?x.preferred:null;}x.preferred=null;delete x.manualTime;delete x.hoursOk;});var lead=d.items.find(function(x){return !(x.locked||x.booked||x.textTime||x.kind==='flight'||x.kind==='prep');});if(lead&&first!==null)lead.preferred=first;}
    var groupSeen={},appliedGroupChanges={},applyingGroup=false;
    // Earlier preview builds stored Google photo URLs with the key; rewrite them to key-free tokens.
    function scrubPhotoKeys(){try{var re=/https:\/\/places\.googleapis\.com\/v1\/(places\/[\w-]+\/photos\/[\w-]+)\/media\?[^"\s]*/g;Object.keys(localStorage).filter(function(k){return k.indexOf('gonow')===0;}).forEach(function(k){var v=localStorage.getItem(k);if(v&&v.indexOf('places.googleapis.com/v1/places/')>=0&&/key=/.test(v)){if(k.indexOf('gonow:places:')===0)localStorage.removeItem(k);else localStorage.setItem(k,v.replace(re,'gplace:$1'));}});}catch(e){}}
    function tripRange(t){var a=t.start||(t.plan&&t.plan.start)||'',b=t.end||(t.plan&&t.plan.end)||'';if(!a)return '';try{return dateLabel(a,{month:'short',day:'numeric'})+(b&&b!==a?'–'+dateLabel(b,{month:'short',day:'numeric'}):'');}catch(e){return a;}}
    function builderFor(trip){if(trip.id===state.tripId&&window.DayBuilder&&window.DayBuilder.exportState)try{return window.DayBuilder.exportState();}catch(e){}return trip.builder||read('gonow:daybuilder:'+trip.planId,null);}
    // Community "Copy to my trips": a new local draft from a public (or example) trip.
    function webOnly(v){if(Array.isArray(v))return v.map(webOnly).filter(function(x){return x!==undefined;});if(v&&typeof v==='object'){var o={};Object.keys(v).forEach(function(k){var x=v[k];if(/^(url|href|link|sources?)$|Url$/i.test(k)&&typeof x==='string'&&!/^(https?:\/\/|images\/)/i.test(x.trim()))return;if(/^sources$/i.test(k)&&Array.isArray(x))x=x.filter(function(u){return typeof u==='string'&&/^https?:\/\//i.test(u);});o[k]=webOnly(x);});return o;}return v;}
    // Copies always start on the traveler's own date: every day shifts by the same number of days (same times of day).
    function isoAdd(iso,n){var d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
    function shiftDates(v,n){var ISO=/^\d{4}-\d{2}-\d{2}$/;if(!n)return v;if(typeof v==='string')return ISO.test(v)?isoAdd(v,n):v;if(Array.isArray(v))return v.map(function(x){return shiftDates(x,n);});if(v&&typeof v==='object'){var o={};Object.keys(v).forEach(function(k){o[ISO.test(k)?isoAdd(k,n):k]=shiftDates(v[k],n);});return o;}return v;}
    function copyStart(post){var t=post&&post.trip||{},plan=t.plan||{};return String(t.start||plan.start||(plan.days&&plan.days[0]&&plan.days[0].date)||'').slice(0,10);}
    function suggestStart(orig){var d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+14);if(/^\d{4}-\d{2}-\d{2}$/.test(orig)){var want=new Date(orig+'T12:00:00').getDay();while(d.getDay()!==want)d.setDate(d.getDate()+1);}return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
    function askCopyDate(post){var orig=copyStart(post),t=post&&post.trip||{},n=(t.plan&&t.plan.days&&t.plan.days.length)||t.nights||1;
        var d=document.createElement('dialog');d.className='confirm-sheet';d.dataset.testid='copy-date';d.setAttribute('aria-labelledby','copy-date-title');
        d.innerHTML='<h2 id="copy-date-title">When does your trip start?</h2><p class="muted">Same '+n+' day'+(n===1?'':'s')+', moved to your dates.</p><form><label>Start date<input type="date" name="start" data-testid="copy-date-input" required value="'+esc(suggestStart(orig))+'"></label><div class="row"><button class="primary" data-testid="copy-date-confirm">Copy trip</button><button type="button" class="outline" data-testid="copy-date-cancel">'+tx('Cancel')+'</button></div></form>';
        document.body.append(d);d.showModal();var done=function(){d.close();d.remove();};
        d.querySelector('[data-testid=copy-date-cancel]').onclick=done;d.addEventListener('cancel',function(){d.remove();});
        d.querySelector('form').onsubmit=function(e){e.preventDefault();var v=d.querySelector('input').value;if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return;done();copyTrip(post,v);};}
    function copyTrip(post,startDate){if(!startDate&&copyStart(post)){askCopyDate(post);return;}post=webOnly(cloneData(post));
        var from=copyStart(post),shift=from&&startDate?Math.round((new Date(startDate+'T12:00:00Z')-new Date(from+'T12:00:00Z'))/86400000):0;
        if(shift&&post.trip){post.trip=shiftDates(post.trip,shift);}
        var t=post&&post.trip||{};var id='trip-'+Date.now().toString(36);var plan=t.plan?cloneData(t.plan):null;
        var planId=plan?String(plan.id||'plan').slice(0,80)+'-copy-'+id.slice(5):'';if(plan){if(!plan.destinationId&&isOahuPlan(t.plan))plan.destinationId='oahu';plan.id=planId;}
        var answers=Object.assign({},defaults,normalizeAnswers(Object.assign({},t.answers||{},{destination:t.destination||post.destination||'',start:t.start||(plan&&plan.start)||'',end:t.end||(plan&&plan.end)||''})));
        var trip={id:id,destination:answers.destination,start:answers.start,end:answers.end,title:(plan&&plan.title)||post.title,plan:plan,planId:planId,answers:answers,snapshot:null,copiedFrom:String(post.id||'').slice(0,120),timeZone:Engine.matchDestination(answers.destination).tz||'UTC'};
        if(t.builder&&planId)trip.builder=cloneData(t.builder);
        var list=readTrips();list.unshift(trip);writeTrips(list);
        if(plan){openSaved(id,'plan');toast(tx('Copied to your trips as a draft'));}else{state.tripId=id;state.answers=answers;save();go('start');}
    }
    // A member's day-plan edits (order, tray, hand-set times) go to the group as small changes; the owner folds them in.
    function GC(){return window.GoNowCloud||{shareable:function(t){return t;},dropDead:function(b){return b;},noteTombstones:function(t){return t;}};}
    function clockText(m){var h=Math.floor(m/60)%24,mm=m%60;return ((h%12)||12)+':'+(mm<10?'0':'')+mm+' '+(h<12?'AM':'PM');}
    function tx(s){var I=window.GoNowI18n;if(!I||I.lang!=='zh-Hans'||s==null)return s;return I.phrase(s);}
    function t(key, params){var I=window.GoNowI18n;if(I&&I.t)return I.t(key, params);var en={'pick.hours':'Hours','pick.closed':'Closed','pick.howLong':'How long','pick.price':'Price','pick.booked':'Booked','pick.sampleMenu':'Sample menu','pick.sampleReviews':'Example reviews','pick.exampleDish':'Example dish','pick.add':'Add','pick.remove':'Remove','pick.effort':'Effort','pick.openMap':'Open in map','pick.hoursMissing':'Hours not listed','pick.onGoogle':'on Google','activities.close':'Close activities','pack.progress':'Packed {packed} of {total}','pack.allDone':' — All packed. Have a great trip.','time.needStart':'Pick a start time.','time.endAfterStart':'End must be after start','time.invalid':'Enter valid times. End must be after start.','common.close':'Close','book.flights':'Book flights','book.hotel':'Find a hotel','book.book':'Book','book.reserve':'Reserve','book.editHotel':'Edit your hotel','book.addHotel':'Add your hotel','budget.hint':'This pick is above the daily budget. You can keep it.','map.skip':'Skip to map','map.hide':'Hide map','map.show':'Show map','map.fullDay':'See full day','map.follow':'Follow itinerary','map.following':'Following','map.hotel':'Hotel','map.airport':'Airport','map.here':'Stops here','map.zoomHere':'Zoom in to these'};var text=en[key]||key;if(params)text=text.replace(/\{(\w+)\}/g,function(_,name){return params[name];});return text;}
    function visTime(r){var I=window.GoNowI18n;if(I&&I.lang==='zh-Hans'&&r&&r.start!=null&&r.end!=null)return I.timeRange(r.start,r.end);return r&&r.time||'';}
    // Only a person's own edits count: saves from re-rendering or adopting the group copy never become group changes.
    var lastUserInput=0;['pointerdown','keydown','drop','touchend'].forEach(function(t){document.addEventListener(t,function(){lastUserInput=Date.now();},true);});
    function memberEdits(trip,prev,next){var acct=window.goNowAccount;if(applyingGroup||!acct||!acct.groupFor||!acct.user||Date.now()-lastUserInput>4000)return;var g=acct.groupFor(trip.id);if(!g||g.ownerId===acct.user.uid||!next||!next.days)return;
        var idOf=function(i){return i&&i.id;},prevDays=(prev&&prev.days)||{},prevItems=[];Object.values(prevDays).forEach(function(d){(d.items||[]).forEach(function(i){prevItems.push(i);});});
        Object.keys(next.days).forEach(function(date){var b=next.days[date],a=prevDays[date];if(!b||!Array.isArray(b.items))return;
            if(!a)return;var was=[(a.items||[]).map(idOf),(a.unscheduled||[]).map(idOf)],now=[b.items.map(idOf),(b.unscheduled||[]).map(idOf)];
            if(JSON.stringify(was)!==JSON.stringify(now))acct.change('day_'+String(date).replace(/[^A-Za-z0-9_-]/g,''),{action:'order',date:date,ids:now[0].join(','),tray:now[1].join(',')});
            b.items.forEach(function(i){var old=prevItems.find(function(x){return x.id===i.id;});if(old&&i.manualTime&&Number.isFinite(i.preferred)&&i.preferred!==old.preferred&&!(g.locks||{})[i.id])acct.change(i.id,{time:clockText(i.preferred),title:String(i.title||'').slice(0,100)});});});
        // Removed from the plan entirely (not moved to another day or the tray): the owner removes it too.
        var still={};Object.values(next.days).forEach(function(d){(d.items||[]).concat(d.unscheduled||[]).forEach(function(i){still[i.id]=1;});});prevItems.forEach(function(i){if(i&&i.id&&!still[i.id]&&!i.custom&&!['flight','travel','prep','hotel'].includes(i.kind))acct.change(i.id,{action:'remove',title:String(i.title||'').slice(0,100)});});}
    var pages=window.GoNowCommunity?window.GoNowCommunity.create({state:state,go:go,toast:toast,readTrips:readTrips,currentTrip:currentTrip,openSaved:openSaved,tripConfirmed:tripConfirmed,dateRange:tripRange,copyTrip:copyTrip,builderFor:builderFor}):null;
    window.__gonow= {
        currentTrip:currentTrip,copyTrip:copyTrip,pages:function(){return pages;},
        acceptGroup:function(group){applyingGroup=true;try{window.__gonow.acceptGroupNow(group);}finally{applyingGroup=false;}},
        acceptGroupNow:function(group){
            var acct=window.goNowAccount,tid=group&&group.trip&&group.trip.id;if(!tid)return;
            var stable=(window.GoNowCloud&&window.GoNowCloud.stable)||JSON.stringify,seen=groupSeen[group.id],first=!seen,version=stable(group.trip),changed=!seen||seen!==version;groupSeen[group.id]=version;
            if(group.justJoined){var tombs=read('gonow:tombstones',{})||{};if(tombs[tid]){delete tombs[tid];write('gonow:tombstones',tombs);}if(acct&&acct.revive)acct.revive(tid);}
            if((read('gonow:tombstones',{})||{})[tid])return;
            var owner=!!(acct&&(acct.user?group.ownerId===acct.user.uid:acct.owner&&acct.owner())),list=readTrips(),mine=list.find(function(t){return t.id===tid;});
            // The owner's device holds the real trip: never import the shared copy over it (it may be stale); a newer
            // local copy is pushed back instead. Members adopt only the shared part and keep their own answers and notes.
            if(!(owner&&mine)&&(changed||!mine)){var shared=cloneData(group.trip);shared.builder=GC().dropDead(shared.builder,shared.tombstones);
                var merged=Object.assign({},mine||{answers:{destination:shared.destination||'',start:shared.start||'',end:shared.end||''},updatedAt:Date.now()},shared);
                if(mine&&mine.answers)merged.answers=mine.answers;
                list=list.filter(function(t){return t.id!==tid;});list.unshift(merged);localStorage.setItem(TRIPS,JSON.stringify(list));
                // The builder now matches the owner's: changes already folded into it are done.
                appliedGroupChanges={};write('gonow:applied:'+group.id,(shared.appliedChanges||[]).slice(-500));
                if(shared.builder&&shared.planId&&(state.tripId===tid||read(KEY+'activeTrip',null)!==tid))write('gonow:daybuilder:'+shared.planId,shared.builder);}
            // Only a fresh join opens the group trip; other groups update quietly in the background.
            if(first&&!owner&&state.tripId!==tid&&(group.justJoined||!state.tripId))openSaved(tid,'plan');
            var folded=0, junk=[];
            Object.keys(group.planContent||{}).forEach(function(id){
                var change=group.planContent[id];
                if(!change||typeof change!=='object'||!change.cid){if(owner)junk.push(id);return;}
                if(window.__gonow.applyGroupChange({itemId:id,change:change,gid:group.id,owner:owner,tripId:tid}))folded++;
                else if(owner&&(read('gonow:applied:'+group.id,[])||[]).indexOf(change.cid)<0)junk.push(id);
            });
            if(owner&&junk.length&&acct&&acct.dropContent)acct.dropContent(group.id,junk);
            if(owner&&mine&&typeof acct.write==='function'){var fresh=readTrips().find(function(t){return t.id===tid;});if(fresh&&stable(GC().shareable(fresh))!==version)acct.write(readTrips());}
            if(folded&&state.screen==='home')toast(tx('A group change is saved in')+' '+(mine&&(mine.destination||mine.title)||tx('your trip')));
            if(state.tripId!==tid)return;
            if(!first&&changed&&!(owner&&mine)&&state.screen==='plan')go('plan');
            if(!owner&&state.plan){
                var raw=window.DayBuilder.importForPlan(window.DayBuilder.exportState(),state.plan),lockChanged=false;
                if(raw&&raw.days)Object.values(raw.days).forEach(function(d){(d.items||[]).forEach(function(i){if(Object.prototype.hasOwnProperty.call(group.locks||{},i.id)&&i.locked!==group.locks[i.id]){i.locked=group.locks[i.id];i.userLocked=i.locked;lockChanged=true;}});});
                if(lockChanged){write('gonow:daybuilder:'+state.plan.id,raw);if(state.screen==='plan')go('plan');}
            }
        },
        // Each change applies exactly once per device: by its change id (cid), or for old cid-less changes by content.
        applyGroupChange:function(s){
            if(!s||!s.change)return false;var gid=s.gid||(window.goNowAccount&&window.goNowAccount.group&&window.goNowAccount.group.id)||'';
            var cid=s.change.cid,applied=read('gonow:applied:'+gid,[])||[];
            var signature=JSON.stringify(s.change);
            var tripId=s.tripId||state.tripId,trips=readTrips(),trip=trips.find(function(t){return t.id===tripId;});
            var live=!!(tripId&&state.tripId===tripId&&state.plan&&window.DayBuilder),raw=null,planId=live?state.plan.id:(trip&&(trip.planId||trip.plan&&trip.plan.id));
            // A member's open screen can still be showing an older copy. Apply the owner's unpublished edit on the shared builder that was just saved, not on that stale copy.
            var sharedBase=!s.owner&&trip&&trip.builder&&trip.builder.days?cloneData(trip.builder):null;
            if(sharedBase)raw=sharedBase;
            else if(live){raw=window.DayBuilder.importForPlan(window.DayBuilder.exportState(),state.plan);state.plan.days.forEach(function(d){if(!raw.days[d.date])raw.days[d.date]=window.DayBuilder.buildSuggested(d.date);});}
            else if(trip&&trip.builder&&trip.builder.days)raw=cloneData(trip.builder);
            else if(trip&&planId){var stored=read('gonow:daybuilder:'+planId,null);if(stored&&stored.days)raw=stored;else if(stored&&window.DayBuilder&&trip.plan)raw=window.DayBuilder.importForPlan(stored,trip.plan);}
            if(!raw||!raw.days)return false;
            var landed=false;
            if(s.change.time&&window.DayBuilder&&window.DayBuilder.parseClock){var want=window.DayBuilder.parseClock(s.change.time);Object.values(raw.days).forEach(function(d){(d.items||[]).forEach(function(i){if(i.id===s.itemId&&i.preferred===want)landed=true;});});}
            if(cid?applied.indexOf(cid)>=0&&(!s.change.time||landed):appliedGroupChanges[s.itemId]===signature)return false;
            var change=s.change,changed=false;
            if(change.action==='order'&&raw.days[change.date]){var day=raw.days[change.date],ids=String(change.ids||'').split(',').filter(Boolean),trayIds=String(change.tray||'').split(',').filter(Boolean),before=JSON.stringify([day.items.map(function(i){return i.id;}),(day.unscheduled||[]).map(function(i){return i.id;})]);
                // An item named in this day's order is taken from wherever it is now (another day, or the tray).
                var take=function(id){var found=null;Object.values(raw.days).forEach(function(d){if(found)return;var k=d.items.findIndex(function(i){return i.id===id;});if(k>=0){found=d.items.splice(k,1)[0];if(d!==day)releaseTimes(d);return;}var u=(d.unscheduled||[]).findIndex(function(i){return i.id===id;});if(u>=0)found=d.unscheduled.splice(u,1)[0];});return found;};
                var ordered=ids.map(take).filter(Boolean),tray=trayIds.map(take).filter(Boolean);day.items=ordered.concat(day.items);day.unscheduled=(day.unscheduled||[]).concat(tray);
                if(JSON.stringify([day.items.map(function(i){return i.id;}),day.unscheduled.map(function(i){return i.id;})])!==before){day.chronological=false;releaseTimes(day);changed=true;}}
            Object.values(raw.days).forEach(function(d){if(!d||!d.items)return;var index=d.items.findIndex(function(i){return i.id===s.itemId;}),item=d.items[index];if(!item||change.action==='order')return;
                if(change.time){var start=window.DayBuilder.parseClock(change.time);if(item.preferred!==start){item.preferred=start;item.manualTime=true;changed=true;}}
                if(change.action==='move-day'&&raw.days[change.date]&&raw.days[change.date]!==d){d.items.splice(index,1);raw.days[change.date].items.push(item);changed=true;}
                if(change.action==='remove'){d.items.splice(index,1);releaseTimes(d);changed=true;}
                if(change.action==='tray'){d.items.splice(index,1);d.unscheduled=(d.unscheduled||[]).concat([item]);releaseTimes(d);changed=true;}
                if(['up','down','position'].includes(change.action)){var at=change.action==='up'?index-1:change.action==='down'?index+1:change.target;d.items.splice(index,1);d.items.splice(Math.max(0,Math.min(d.items.length,at)),0,item);d.chronological=false;releaseTimes(d);changed=true;}
                if(change.alternative){Object.assign(item,change.alternative);changed=true;}
            });
            appliedGroupChanges[s.itemId]=signature;
            if(cid&&applied.indexOf(cid)<0){applied.push(cid);write('gonow:applied:'+gid,applied.slice(-500));}
            if(changed&&planId)write('gonow:daybuilder:'+planId,raw);
            // The owner folds the change into the real trip and records its id, so the shared queue can be cleared.
            var acct=window.goNowAccount;
            if(trip&&(changed||(cid&&s.owner))){if(changed)trip.builder=cloneData(raw);if(cid&&s.owner)trip.appliedChanges=(trip.appliedChanges||[]).filter(function(x){return x!==cid;}).concat([cid]).slice(-300);writeTrips(trips);}
            var was=applyingGroup;applyingGroup=true;try{if(changed&&live&&state.screen==='plan')go('plan');}finally{applyingGroup=was;}
            return !!changed;
        },
        restart:restart, home:goHome, startFromHome:function(){state.tripId=null;state.viewing='live';state.fromHome=true;go('start');}, midFlow:midFlow, tripConfirmed:tripConfirmed,
        state:state, go:go, isOahuPlan:isOahuPlan, isPickPlan:isPickPlan, buildICS:buildICS, planText:planText
    };
    window.addEventListener('hashchange',function(){if(location.hash.indexOf('#trip=')===0)restoreShared();});
    if(location.hash.indexOf('#trip=')===0)restoreShared();
    else {
        migrateLegacyTrip();scrubPhotoKeys();if(window.GoNowPlaceSource)pruneCatalogs();
        newTripFlow=false;go(/^(community|profile)$/.test(location.hash.slice(1))&&pages?location.hash.slice(1):location.hash==='#after'?'after':'home');
    }
}
());

/* Print: open every disclosure so printed plans include all details; restore afterwards. */
(function(){var opened=[];window.addEventListener('beforeprint',function(){opened=[].slice.call(document.querySelectorAll('details:not([open])'));opened.forEach(function(d){d.open=true;});});window.addEventListener('afterprint',function(){opened.forEach(function(d){d.open=false;});opened=[];});}());
