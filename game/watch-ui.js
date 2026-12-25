'use strict';
const WatchUI=(()=>{
  const W=ShipWatch,esc=v=>portEscape(String(v));
  let test=null,ship,hullId,room,level=0,busy=false,camera,watch,recovery;
  function unmount(){
    camera?.stop();camera=null;clearTimeout(recovery);
  }
  function reset(){
    unmount();watch=null;
    test=ship=hullId=room=null;level=0;
  }
  function focus(s,name){
    ship=s.activeShip;hullId=s.hull;room=name;
    level=W.rooms(s).find(r=>r.title===name)?.floor??0;
  }
  function open(drill=false){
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
    const due=F.modules.serviceParts.find(part=>F.modules.condition(s,part).wear>50);
    focus(s,W.incident(s)?.room||W.stations(s)[s.systemFault?.part||due]?.title);
    shipBay.deck='decks';view='ship';render();window.scrollTo(0,0);
  }
  const action=(id,label,disabled=false)=>'<button type="button" data-watch="'+esc(id)+'"'+(disabled?' disabled':'')+'>'+esc(label)+'</button>';
  function banner(){
    if(shipDeckMode()==='decks')return '';
    if(W.active(state))return '<div class="fleet-repair panel">Power drain · The Empty Bay '+action('open','Inspect '+W.incident(state).room)+'</div>';
    if(F.modules.serviceParts.some(part=>F.modules.condition(state,part).wear>50))
      return '<div class="fleet-repair panel">Components need maintenance '+action('open','Review condition')+'</div>';
    return '';
  }
  function maintenance(s,title){
    const map=W.stations(s);
    return F.modules.serviceParts.filter(part=>map[part].title===title).map(part=>{
      const {wear,patch,fault,factor}=F.modules.condition(s,part);
      if(part==='shield'&&!F.modules.stats(s).shield&&!wear&&!fault)return '';
      const fix=(op,name)=>'<button data-watch="'+op+'" data-part="'+part+'">'+name+'</button>';
      const cost=fault?'3 plates + 1 glass':part==='thrusters'?'1 plate':'1 plate + 1 glass';
      return '<div class="watch-part"><div><strong>'+part+'</strong> · '+Math.ceil(wear)+'% wear · '+Math.round(factor*100)+'% output</div>'+
        (patch?'<small>Temporary repair · '+patch+' jumps left</small>':'')+
        (fault?'<small>'+(s.systemFault.bypass?'Bypass active until jump':'Damage detected')+'</small>':'')+
        (test||practiceFit?'':'<div class="actions">'+
        (fault&&!s.systemFault.bypass?fix('bypass','Bypass until jump'):!fault&&wear>50&&!patch?fix('brace','Patch for 3 jumps'):'')+
        (wear||fault?fix('service','Repair · '+cost):'')+'</div>')+'</div>';
    }).join('');
  }
  function details(s,title,people){
    if(!title)return '';
    const occupants=people.filter(p=>p.room===title);
    const fault=W.incident(s);
    const tending=occupants.some(p=>p.tending);
    const occupantsHTML=occupants.map(p=>'<div class="watch-post"><b>'+esc(p.name)+'</b> · '+esc(p.role)+
      '<br>'+esc(p.duty)+(p.manual&&!test&&!practiceFit&&!p.off?action('auto','Auto post').replace('data-watch','data-member="'+esc(p.id)+'" data-watch'):'')+'</div>').join('');
    const candidates=people.filter(p=>p.id&&!p.off&&p.room!==title);
    const picker=!test&&!practiceFit&&candidates.length?'<div class="watch-select"><select aria-label="Assign crew to '+esc(title)+'">'+
      candidates.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name+' · '+p.role)+'</option>').join('')+'</select>'+action('post','Assign')+'</div>':'';
    return '<section class="watch-room"><h3>'+esc(title)+'</h3>'+
      (fault?.room===title?'<p>'+esc(fault.text)+'</p><div class="actions">'+Object.entries(fault.options).map(([id,label])=>action(id,label)).join('')+'</div>':'')+
      (occupantsHTML||'<p class="subtle">No crew assigned</p>')+
      (tending?'<small>Engineer on watch · 25% less wear</small>':'')+picker+maintenance(s,title)+'</section>';
  }
  function mount(grid,canvas){
    unmount();
    if(ship!==state.activeShip||hullId!==state.hull||test&&!F.debugMode(state))reset();
    ship=state.activeShip;hullId=state.hull;
    const s=test||state,hull=logistics.hulls[s.hull??0];
    const people=W.roster(s),fault=W.incident(s);
    watch??=CrewCamera.session();
    camera=CrewCamera.mount(canvas,hull,people,watch);
    const now=Date.now();
    const until=Math.min(...FrontierCrew.crewAboard(s).map(m=>FrontierCrew.injured(m,now)?.until||Infinity));
    if(Number.isFinite(until))recovery=setTimeout(()=>{
      if(canvas.isConnected&&view==='ship')renderShip();
    },Math.min(until-now+50,2147483647));
    const dir=grid.querySelector('.cutaway-directory'),info=grid.querySelector('.watch-readout');
    const status=grid.querySelector('.watch-status');
    const labels={};
    for(const r of W.rooms(s)){
      const n=people.filter(p=>p.room===r.title).length;
      if(n)labels[r.title]=n+' assigned';
      if(r.title===fault?.room)labels[r.title]='⚠ Draw';
    }
    for(const part of F.modules.serviceParts){
      const v=F.modules.condition(s,part),name=W.stations(s)[part].title;
      if(name!==fault?.room&&(v.wear>50||v.fault)&&labels[name]!=='⚠ Fault')labels[name]=v.fault?'⚠ Fault':'Service';
    }
    status.innerHTML=(test?'<div class="watch-call">Drill · No save '+action('close','End drill')+'</div>':'')+
      (fault?'<div class="watch-call">The Empty Bay · −12% capacitor recharge '+action('locate','Inspect '+fault.room)+'</div>':'')+
      (s.shipWatch?.last?'<p aria-live="polite">'+esc(s.shipWatch.last)+'</p>':'')+
      (test?.shipWatch?.echo?.choice==='keep'?action('follow','Follow recording · The Vacant Berth'):'')+
      '<span role="status"></span>';
    function select(name,initial){
      room=name;info.innerHTML=details(s,room,people);
      if(!initial)camera.focus(name);
    }
    if(!room&&fault)focus(s,fault.room);
    if(fault?.room===room&&room&&watch.mode==='tour'&&!watch.t)camera.focus(room);
    if(!room)focus(s,DeckPlans.plans(hull)[level]?.rooms[0]?.title);
    DeckPlans.mount(canvas,dir,hull,shipOverheadArt(s),{labels,level,room,live:camera,onRoom:select,onLevel:i=>{level=i;}});
    if(F.debugMode(state)&&!test&&!practiceFit){
      const box=grid.querySelector('.watch-panel');
      box.insertAdjacentHTML('beforeend','<div class="actions">'+action('drill','Debug · The Empty Bay')+'</div>');
    }
  }
  document.addEventListener('click',async e=>{
    const button=e.target.closest('[data-watch]');
    if(!button||busy)return;
    const op=button.dataset.watch;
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
  return {mount,open,reset,banner};
})();
