'use strict';
const FleetOps=(()=>{
  const P=FrontierPorts;
  const dialog=document.createElement('dialog');
  dialog.className='pilot-dialog discovery-terminal fleet-console';
  dialog.setAttribute('aria-label','Fleet operations');
  document.body.append(dialog);
  const title=f=>F.factionNames[f]||'Independent';

  function summary(r){
    if(!r)return '';
    const war=r.sides.length?(r.winner>=0?title(r.sides[r.winner])+' secured sector':'⚔ War zone · '+r.scores.join(' / ')):'';
    const aid=r.relief?'Shortage · '+r.relief.name+' × '+r.relief.units:'';
    return [r.zone,war,aid].filter(Boolean).join(' · ');
  }
  const mapCache=new Map();
  function mapFlag(record){
    if(record.id===state.location&&state.portMarket?._front?.epoch===Math.floor(Date.now()/43200000)&&
       state.portMarket._front.scores.some(n=>n>=3))return false;
    const epoch=Math.floor(Date.now()/43200000);
    const cached=mapCache.get(record.id);
    if(cached?.epoch===epoch)return cached.active;
    const star=worldStore.surveyed(state.seed,record);
    if(!star)return false;
    const site=P.sites(state.seed,star)[0];
    const active=!!site&&!!P.situation(star,site,Date.now()).sides.length;
    mapCache.set(record.id,{epoch,active});
    return active;
  }
  function reliefInfo(m,systems){
    const r=m.front;
    if(!r)return '';
    const clock='Watch ends '+new Date(r.until).toLocaleTimeString();
    const aid=r.relief;
    const suppliers=aid?systems.filter(x=>x.id!==m.id&&x.exports?.includes(aid.name)).slice(0,3):[];
    const causes=r.sides.length?'Fleet mobilization':aid&&r.cargo===aid.id?'Supply disruption':'Local demand';
    return '<p>'+clock+'</p>'+(aid?'<p>'+causes+' · '+aid.stock+' / '+aid.target+' '+aid.name+
      ' · '+aid.price+' Mr per unit. Passive recovery in about '+aid.units+' h if trade and production hold steady.</p>'+
      (suppliers.length?'<div class="actions">Known exporters '+suppliers.map(x=>'<button data-economy-system="'+x.id+'">'+portEscape(x.name)+'</button>').join('')+'</div>':''):'');
  }
  function report(star){
    const site=P.sites(state.seed,star)[0];
    if(!site)return null;
    const ledger=star.id===state.location?state.portMarket||{}:{};
    const r=P.report(state,star,site,ledger,Date.now());
    return {...r,...P.profile(star,site)};
  }
  function intel(star){
    const r=report(star);
    if(!r)return orbitalStat('⌖','Settlement','No public ports');
    const local=star.id===state.location;
    return orbitalStat('⌖',title(r.owner)+' · '+r.focus,
      '<button class="front-link" data-front="'+star.id+'">'+(local?summary(r):r.zone+(r.sides.length?' · ⚔':''))
      +' · '+r.population.toLocaleString()+' ↗</button>');
  }
  function contact(star){
    const r=report(star);
    if(!r||!r.relief&&(!r.sides.length||r.winner>=0))return [];
    return [{id:'front',name:r.sides.length&&r.winner<0?'War zone':'Relief convoy',site:summary(r),kind:'front'}];
  }
  function service(){
    const fault=state.systemFault;
    return !fault?'':'<section class="panel fleet-repair"><b>⚠ '+fault.part+' · '+(fault.bypass?'90% · bypass until jump':'65% output')+
      '</b> · Yard repair +30 Mr <button data-field="fix">Patch · 3 alloy + 1 crystal</button> '+
      (fault.bypass?'':'<button data-field="bypass">Emergency bypass</button>')+'<span role="status"></span></section>';
  }
  function show(content){
    dialog.innerHTML=content;
    if(!dialog.open)dialog.showModal();
  }
  function briefing(sim=false){
    const star=worldStore.surveyed(state.seed,F.recordAt(state.seed,state.location))||
      F.generateSystem(state.seed,F.recordAt(state.seed,state.location));
    const r=sim?{sides:['vane_krupp','freehold'],scores:[0,0],winner:-1,relief:{name:'Medical supplies',units:8,price:64},zone:'Borderlands'}:report(star);
    if(!r)return;
    dialog.oncancel=null;
    const war=r.sides.length&&r.winner<0;
    const button=(side,text)=>'<button data-join="'+side+'">'+text+'</button>';
    show('<header><small>'+ (sim?'SIMULATION · NO SAVE':portEscape(systemName(star)))+'</small><button data-exit>×</button></header>'+
      '<h2>'+summary(r)+'</h2>'+
      (war?'<p>First to three carrier kills secures the sector this watch. Support earns 300 Mr, +5 standing and −3 with the opposition. Fighting both costs 5 standing with each. Destroy both to reset the front and collect 450 Mr.</p><div class="actions">'+
        r.sides.map((f,i)=>button(i,'Join '+title(f))).join('')+button(2,'Fight both')+'</div>':'')+
      (r.relief?'<h3>Relief traffic</h3><p>Sell '+r.relief.units+' × '+r.relief.name+' at the local market · '+r.relief.price+' Mr each. Or escort two freighters past a raiding party. At least one must reach the beacon.</p>'+
      button('escort','Escort convoy · 180 Mr'):'')+
      (!sim?'<p>Watch ends '+new Date(r.until).toLocaleTimeString()+'. One victory per operation per watch. Hull damage persists.</p>':'')+
      '<p role="status"></p>');
    dialog.querySelector('[data-exit]').onclick=()=>dialog.close();
    for(const b of dialog.querySelectorAll('[data-join]'))b.onclick=async()=>{
      const side=b.dataset.join==='escort'?'escort':Number(b.dataset.join);
      if(sim)return fly({...r,side,hull:F.modules.stats(state).hull},true);
      if(await change({type:'front-start',side}))fly(state.sortie,false);
      else dialog.querySelector('[role=status]').textContent=$('feedback').textContent;
    };
  }
  function fly(op,sim,done){
    if(ShipCombat.active||!op)return;
    dialog.close();
    ShipCombat.open({state,operation:op,scene:combatScene(),practice:sim,onEnd:async result=>{
      const won=result.outcome==='victory';
      if(!sim&&!await change({type:'front-end',hp:result.hull,ammo:result.ammo,outcome:won?'win':result.outcome}))return;
      if(done)done(won);
      else if(op.side==='convoy')DiscoveryUI.open('convoy');
      else if(sim)briefing(true);
    }});
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.id==='battle-lab'&&F.debugMode(state))briefing(true);
    if(b.hasAttribute('data-resume'))fly(state.sortie,false);
    if(b.dataset.front){
      if(state.location===b.dataset.front)briefing();
      else{view='economy';economySystem=b.dataset.front;economyTab='markets';render();loadEconomy(economySystem);}
    }
    if(b.dataset.field){
      if(!await change({type:'field-repair',bypass:b.dataset.field==='bypass'}))b.parentElement.querySelector('[role=status]').textContent=$('feedback').textContent;
    }
  });
  return {fly,summary,intel,contact,briefing,service,mapFlag,reliefInfo};
})();
