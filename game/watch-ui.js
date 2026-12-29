'use strict';
const WatchUI=(()=>{
  const W=ShipWatch,esc=v=>portEscape(String(v));
  let test=null,ship,hullId,room,level=0,busy=false,camera,watch,recovery;
  function unmount(){
    camera?.stop();camera=null;clearTimeout(recovery);clearInterval(countdown);
  }
  let countdown;
  function reset(){
    unmount();watch=null;
    test=ship=hullId=room=null;level=0;
  }
  function focus(s,name){
    ship=s.activeShip;hullId=s.hull;room=name;
    level=W.rooms(s).find(r=>r.title===name)?.floor??0;
  }
  function duePart(s){
    return F.modules.serviceParts.find(part=>F.modules.condition(s,part).factor<1)||s.systemFault?.part;
  }
  function hullAlert(s){
    const due=duePart(s);
    if(!due)return '';
    return due==='bulkheads'?'Hull breach · −1 hull per jump':due==='scanner'?'Scanner interference':
      due==='thrusters'?'Thrusters damaged · slower jump charge':due+' needs service';
  }
  function open(drill=false,destination){
    if(drill&&(!F.debugMode(state)||practiceFit))return;
    if(state.interstice)return;
    reset();
    if(drill){
      test=structuredClone(state);
      delete test.battle;delete test.sortie;delete test.scoop;
      if(test.discoveries)delete test.discoveries.berth;
      W.trigger(test);
    }
    const s=test||state;
    const due=duePart(s);
    focus(s,destination||(due?W.stations(s)[due].title:null)||W.emergencies(s)[0]?.room||W.incident(s)?.room);
    if(shipBay.panel==='crew')shipBay.panel='fitting';
    shipBay.deck='decks';view='ship';render();window.scrollTo(0,0);
  }
  const action=(id,label,disabled=false)=>'<button type="button" data-watch="'+esc(id)+'"'+(disabled?' disabled':'')+'>'+esc(label)+'</button>';
  function banner(){
    if(shipDeckMode()==='decks')return '';
    const alert=W.emergencies(state)[0];
    const review=(name,title)=>'<button type="button" data-watch="room" data-room="'+esc(name)+'">'+esc(title)+'</button>';
    if(alert)return '<div class="fleet-repair panel">'+W.risks[alert.kind].name+' · '+esc(alert.room)+' '+review(alert.room,'Damage control')+'</div>';
    if(W.active(state))return '<div class="fleet-repair panel">Power drain · The Empty Bay '+review(W.incident(state).room,'Inspect '+W.incident(state).room)+'</div>';
    if(hullAlert(state))
      return '<div class="fleet-repair panel">'+esc(hullAlert(state))+' '+action('open','Review condition')+'</div>';
    return '';
  }
  function maintenance(s,title){
    const map=W.stations(s);
    return F.modules.serviceParts.filter(part=>map[part].title===title||/Workshop|Drydock/.test(title)).map(part=>{
      const {wear,patch,fault,factor}=F.modules.condition(s,part);
      if(!wear&&!fault&&(part==='scanner'||part==='bulkheads'||part==='shield'&&!F.modules.stats(s).shield))return '';
      const fix=(op,name)=>'<button data-watch="'+op+'" data-part="'+part+'">'+name+'</button>';
      const {cost:[plates,glass],jumps}=W.repairPlan(s,part);
      const cost=[plates&&plates+' plate'+(plates>1?'s':''),glass&&glass+' optical glass'].filter(Boolean).join(' + ');
      const penalty=Math.round(100/factor-100);
      const effect=part==='bulkheads'?'Breach · −1 hull per jump until sealed':
        part==='scanner'?'Interference · +'+penalty+'% scan time':
        part==='thrusters'?'Jump charge +'+penalty+'% · thrust reduced':'';
      const condition=part==='bulkheads'?(patch?'Sealed':'Pressure loss'):Math.ceil(wear)+'% wear · '+Math.round(factor*100)+'% output';
      return '<div class="watch-part"><div><strong>'+part+'</strong> · '+condition+'</div>'+
        (factor<1&&effect?'<small>'+effect+'</small>':'')+
        (patch?'<small>Temporary repair · '+patch+' jumps left</small>':'')+
        (fault?'<small>'+(s.systemFault.bypass?'Bypass active until jump':'Damage detected')+'</small>':'')+
        (test||practiceFit?'':'<div class="actions">'+
        (fault&&!s.systemFault.bypass?fix('bypass','Bypass until jump'):!fault&&wear>50&&!patch?fix('brace','Patch for '+jumps+' jumps'):'')+
        (wear||fault?fix('service','Repair · '+cost):'')+'</div>')+'</div>';
    }).join('');
  }
  function roomReport(s,title){
    const r=W.rooms(s).find(r=>r.title===title);
    if(!r)return '';
    const fit=DeckPlans.outfit(F,s),lines=[];
    const magazine=F.modules.magazines(s),ammo=F.modules.ammoOf(s);
    if(r.pad!==undefined){
      const craft=F.logistics.hulls.find(h=>h?.id===fit.craft[r.pad]);
      lines.push(craft?craft.name+' · '+craft.role:'Empty pad · Fit a tiny ship in Hangar');
    }
    if(r.turret!==undefined){
      const gun=fit.weapons[r.turret];
      lines.push(gun?.name||'Empty turret mount');
      if(gun?.magazine)lines.push('Shared ammunition · '+ammo[gun.type]+' / '+magazine[gun.type]);
    }
    if(r.cells){
      const bays=fit.modules.slice().sort((a,b)=>a.at-b.at);
      const used=bays.reduce((n,m)=>n+(m.legacy?0:m.size),0);
      lines.push('Expansion bays · '+used+' / '+r.cells+' cells');
      for(const m of bays)lines.push(m.name+' · '+(m.legacy?'Built in':m.size+(m.size===1?' cell':' cells'))+' · '+
        (m.seats?m.seats+' seats':m.slots+' slots'));
    }
    if(r.tile===1||r.tile===15){
      const kind=r.tile===1?'passenger':'prisoner',g=W.guests(s)[kind];
      lines.push((r.tile===1?'Passengers & survivors':'Prisoners')+' · '+g.total+(g.test?' ('+g.test+' test)':''));
      if(g.total>g.visible)lines.push(g.visible+' shown on deck.');
    }
    if(/Armory/.test(title)){
      const guns=F.modules.mountedWeapons(s).map(g=>g.weapon);
      lines.push('Mounted weapons · '+guns.length);
      for(const [type,max] of Object.entries(magazine))lines.push((guns.find(g=>g.type===type)?.name||type)+' · '+ammo[type]+' / '+max);
      if(!Object.keys(magazine).length)lines.push('No ammunition required');
    }
    if(/Workshop|Drydock/.test(title))lines.push('Service any ship system here using materials in the hold.');
    return lines.map(line=>'<p class="watch-spec">'+esc(line)+'</p>').join('');
  }
  const timer=end=>'<b data-response-end="'+end+'">'+Math.max(0,Math.ceil((end-Date.now())/1000))+'s</b>';
  function emergencyPanel(s,title,people){
    const alerts=W.emergencies(s);
    const alert=alerts.find(a=>a.room===title);
    const current=alert&&W.risks[alert.kind];
    const responder=people.find(p=>p.responding?.room===title);
    const alarm=alert?'<div class="watch-part"><strong>'+current.name+'</strong> · '+timer(alert.end)+
      '<p>'+esc(alert.weapon?alert.weapon+' offline at start of combat':current.effect)+'</p><small>'+
      (responder?esc(responder.nick)+' · '+current.work:'Automated containment')+'</small>'+
      (!alert.priority&&alert.end-Date.now()>12000&&!practiceFit&&!test?'<div class="actions">'+action('priority','Prioritize · 12s')+'</div>':'')+'</div>':'';
    const care=W.ward(s);
    if(title!==care.title)return alarm;
    const crew=FrontierCrew.crewAboard(s);
    const medic=crew.find(m=>m.role==='medic'&&!FrontierCrew.injured(m)?.serious);
    return alarm+crew.filter(m=>FrontierCrew.injured(m)?.serious).map(m=>{
      const {transit,stabilized}=m.injury;
      const moving=transit?.ship===s.activeShip&&transit.end>Date.now();
      const arrival=moving?'Stretcher en route · '+timer(transit.end):'In care';
      return '<div class="watch-part"><strong>'+esc(m.nick)+'</strong> · '+arrival+
        '<p>'+esc(m.injury.what)+' · '+Math.max(1,Math.ceil((m.injury.until-Date.now())/60000))+' min left</p><small>'+
        (care.tile===6?'Medbay · 25% shorter recovery':'Field care')+' · '+(stabilized?'Stabilized':medic?esc(medic.nick)+' on duty':'No medic on duty')+'</small>'+
        (medic&&!stabilized&&!moving&&!practiceFit&&!test?'<div class="actions">'+
          action('stabilize','Stabilize · −20% recovery time').replace('data-watch','data-member="'+esc(m.id)+'" data-watch')+'</div>':'')+'</div>';
    }).join('');
  }
  function details(s,title,people){
    if(!title)return '';
    const occupants=people.filter(p=>p.room===title);
    const fault=W.incident(s);
    const tending=occupants.some(p=>p.tending);
    const occupantsHTML=occupants.map(p=>'<div class="watch-post">'+
      (p.portrait?'<img width="44" height="44" alt="" src="'+esc(p.portrait)+'">':'')+
      '<span><b>'+esc(p.name)+'</b> · '+esc(p.role)+(p.test?' · Test':'')+
      '<br>'+esc(p.duty)+(p.manual&&!test&&!practiceFit&&!p.off?action('auto','Auto post').replace('data-watch','data-member="'+esc(p.id)+'" data-watch'):'')+'</span></div>').join('');
    const candidates=people.filter(p=>p.id&&!p.off&&p.room!==title);
    const picker=!test&&!practiceFit&&candidates.length?'<div class="watch-select"><select aria-label="Assign crew to '+esc(title)+'">'+
      candidates.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name+' · '+p.role)+'</option>').join('')+'</select>'+action('post','Assign')+'</div>':'';
    return '<section class="watch-room"><h3>'+esc(title)+'</h3>'+emergencyPanel(s,title,people)+roomReport(s,title)+
      (fault?.room===title?'<p>'+esc(fault.text)+'</p><div class="actions">'+Object.entries(fault.options).map(([id,label])=>action(id,label)).join('')+'</div>':'')+
      (occupantsHTML||'<p class="subtle">No crew assigned</p>')+
      (tending?'<small>Engineer on watch · 25% less wear</small>':'')+picker+maintenance(s,title)+'</section>';
  }
  function mount(grid,canvas){
    unmount();
    if(ship!==state.activeShip||hullId!==state.hull||test&&!F.debugMode(state))reset();
    ship=state.activeShip;hullId=state.hull;
    const s=test||state,hull=logistics.hulls[s.hull??0];
    const people=W.roster(s),fault=W.incident(s),guests=W.guests(s);
    watch??=CrewCamera.session();
    camera=CrewCamera.mount(canvas,hull,people,watch,DeckPlans.outfit(F,s),guests);
    const now=Date.now();
    const alerts=W.emergencies(s,now);
    const patients=FrontierCrew.crewAboard(s).filter(m=>FrontierCrew.injured(m,now)?.serious);
    const transits=patients.map(m=>m.injury.transit?.end).filter(end=>end>now);
    const until=Math.min(...alerts.map(a=>a.end),...transits,...FrontierCrew.crewAboard(s).map(m=>FrontierCrew.injured(m,now)?.until||Infinity));
    if(alerts.length||transits.length)countdown=setInterval(()=>{
      if(!canvas.isConnected){clearInterval(countdown);return;}
      for(const clock of grid.querySelectorAll('[data-response-end]'))
        clock.textContent=Math.max(0,Math.ceil((Number(clock.dataset.responseEnd)-Date.now())/1000))+'s';
      const priority=grid.querySelector('[data-watch=priority]');
      if(priority&&priority.closest('.watch-part').querySelector('[data-response-end]').dataset.responseEnd-Date.now()<=12000)priority.hidden=true;
    },500);
    if(Number.isFinite(until))recovery=setTimeout(()=>{
      if(canvas.isConnected&&view==='ship')renderShip();
    },Math.min(until-now+50,2147483647));
    const dir=grid.querySelector('.cutaway-directory'),info=grid.querySelector('.watch-readout');
    const status=grid.querySelector('.watch-status');
    const labels={};
    for(const r of W.rooms(s)){
      const n=people.filter(p=>p.room===r.title).length;
      if(n)labels[r.title]=n+' assigned';
      for(const g of [guests.passenger,guests.prisoner]){
        if(r.title===g.room&&g.total)labels[r.title]=(n?n+' crew · ':'')+g.total+(r.tile===15?' held':' aboard');
      }
      if(r.title===fault?.room)labels[r.title]='⚠ Draw';
    }
    for(const part of F.modules.serviceParts){
      const v=F.modules.condition(s,part),name=W.stations(s)[part].title;
      if(name!==fault?.room&&(v.wear>50||v.fault)&&labels[name]!=='⚠ Fault')labels[name]=v.fault?'⚠ Fault':'Service';
    }
    if(patients.length)labels[W.ward(s).title]='Triage · '+patients.length;
    for(const a of alerts)labels[a.room]=W.risks[a.kind].name;
    const debugTools=F.debugMode(state)&&!test&&!practiceFit;
    const capacity=FrontierCrew.staffing(s).max;
    status.innerHTML=alerts.map(a=>'<div class="watch-call"><span>'+W.risks[a.kind].name+' · '+timer(a.end)+'</span>'+
      action('room',a.room).replace('data-watch','data-room="'+esc(a.room)+'" data-watch')+'</div>').join('')+
      (patients.length?'<div class="watch-call">Triage · '+patients.length+' off duty '+
        action('room',W.ward(s).title).replace('data-watch','data-room="'+esc(W.ward(s).title)+'" data-watch')+'</div>':'')+
      (debugTools&&capacity>1?'<div class="watch-call"><span>Crew · '+people.length+' / '+capacity+'</span>'+
      (s.shipWatch?.testHands?.length?action('clear-test','Clear test crew'):action('fill','Fill & auto-assign',people.length>=capacity))+'</div>':'')+
      (debugTools&&hull.sizeClass>0?'<div class="watch-guests"><div class="watch-call"><span>Test passengers</span><span>'+guests.free+' free seats</span></div>'+
        '<div class="watch-boarding">'+action('add-passenger','+ Passenger',!guests.free)+action('add-prisoner','+ Prisoner',!guests.free)+
        (guests.hasTests?action('clear-guests','Clear test guests'):'')+'</div></div>':'')+
      (test?'<div class="watch-call">Drill · No save '+action('close','End drill')+'</div>':'')+
      (fault?'<div class="watch-call">The Empty Bay · −12% capacitor recharge '+action('locate','Inspect '+fault.room)+'</div>':'')+
      (s.shipWatch?.last?'<p aria-live="polite">'+esc(s.shipWatch.last)+'</p>':'')+
      (test?.shipWatch?.echo?.choice==='keep'?action('follow','Follow recording · The Vacant Berth'):'')+
      (debugTools?'<div class="watch-guests"><small>Emergency drills</small><div class="watch-boarding">'+
        action('debug-fire','Fire')+action('debug-breach','Breach')+action('debug-bay','Weapon bay',!FrontierCrew.gunMounts(s).length)+
        action('debug-medevac','Medevac',people.length<2)+
        (patients.some(p=>p.injury.drill)||alerts.some(a=>a.drill)?action('debug-stand-down','End drills'):'')+'</div></div>':'')+
      '<span role="status"></span>';
    // Keep the live deck and camera mounted when switching between rooms and crew.
    const panel=info.closest('.watch-panel');
    let showRooms;
    if(!practiceFit&&!test){
      panel.insertAdjacentHTML('beforebegin','<div class="bay-tabs" role="group" aria-label="Deck information">'+
        '<button type="button">Rooms</button><button type="button">Crew</button></div>');
      const [roomsTab,crewTab]=panel.previousElementSibling.children;
      const crew=document.createElement('div');
      crew.className='bay-content';
      panel.after(crew);
      function showCrew(open){
        if(open)crew.innerHTML=CrewRoster.list(s);
        if(open)shipBay.panel='crew';
        else if(shipBay.panel==='crew')shipBay.panel='fitting';
        panel.hidden=open;
        crew.hidden=!open;
        roomsTab.setAttribute('aria-pressed',String(!open));
        crewTab.setAttribute('aria-pressed',String(open));
      }
      showRooms=()=>showCrew(false);
      roomsTab.onclick=showRooms;
      crewTab.onclick=()=>showCrew(true);
      showCrew(shipBay.panel==='crew');
    }
    function select(name,initial){
      room=name;info.innerHTML=details(s,room,people);
      if(!initial){
        camera.focus(name);
        if(panel.hidden)showRooms();
        if(info.getBoundingClientRect().top<panel.getBoundingClientRect().top)panel.scrollTop=0;
      }
    }
    if(!room&&(alerts.length||patients.length))focus(s,alerts[0]?.room||W.ward(s).title);
    if(!room&&fault)focus(s,fault.room);
    if(!room)focus(s,DeckPlans.plans(hull)[level]?.rooms[0]?.title);
    if(watch.mode==='room')watch.room=room;
    DeckPlans.mount(canvas,dir,hull,shipOverheadArt(s),{labels,level,room,live:camera,onRoom:select,onLevel:i=>{level=i;}});
    if(debugTools){
      const box=grid.querySelector('.watch-panel');
      box.insertAdjacentHTML('beforeend','<div class="actions">'+action('drill','Debug · The Empty Bay')+'</div>');
    }
  }
  document.addEventListener('click',async e=>{
    const button=e.target.closest('[data-watch]');
    if(!button||busy)return;
    const op=button.dataset.watch;
    if(op==='room'){open(false,button.dataset.room);return;}
    if(op==='open'||op==='close'||op==='drill'){open(op==='drill');return;}
    const s=test||state;
    if(op==='follow'){DiscoveryUI.berthDrill(test);return;}
    if(op==='locate'){focus(s,W.incident(s)?.room);camera.focus(room);renderShip();return;}
    const cmd={type:'ship-watch',part:button.dataset.part,ship:s.activeShip,op:op==='auto'?'post':op,room:op==='auto'?'':room,
      member:button.dataset.member||button.parentElement.querySelector('select')?.value};
    const status=document.querySelector('.watch-status [role=status]');
    const from=cmd.op==='post'?camera?.position(cmd.member):null;
    busy=true;button.disabled=true;
    try{
      const answer=W.act(s,cmd);
      if(answer.error){status.textContent=answer.error;return;}
      if(test){
        test=answer.state;
        if(op==='keep')test.shipWatch.last='Power restored. Play the recording at home to hear what followed us.';
      }
      else if(practiceFit||!await change(cmd)){
        if(status)status.textContent=$('feedback').textContent||'Please retry.';
        return;
      }
      if(op.startsWith('debug-')&&op!=='debug-stand-down'){
        focus(state,op==='debug-medevac'?W.ward(state).title:W.emergencies(state)[0]?.room);
        watch.mode='room';watch.room=room;
        watch.zoom=1;watch.x=0;watch.y=50;
      }
      if(op==='add-passenger'||op==='add-prisoner'){
        focus(state,op==='add-prisoner'?'Brig':'Crew Quarters');
        watch.mode='room';watch.room=room;
        const r=W.rooms(state).find(r=>r.title===room);
        if(r){watch.x=r.x;watch.y=r.y;watch.zoom=Math.max(watch.zoom,3.2);}
      }
      if(op==='trace'){
        focus(test||state,W.incident(test||state)?.room);
        camera?.focus(room);
      }
      if(watch&&cmd.op==='post'){
        const person=W.roster(state).find(p=>p.id===cmd.member);
        if(person){
          focus(state,person.room);watch.mode='person';watch.id=person.id;
          watch.moves.delete(person.id);
          if(from&&level===from.level)watch.moves.set(person.id,{...from,time:watch.t,room:person.room});
        }
      }
      if(view==='ship')renderShip();
    }finally{busy=false;button.disabled=false;}
  });
  return {mount,open,reset,banner,hullAlert};
})();
