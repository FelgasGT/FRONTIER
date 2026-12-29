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
    const war=r.sides.length?(r.winner>=0?title(r.sides[r.winner])+' secured system':'⚔ War zone · '+r.scores.join(' / ')):'';
    const aid=r.relief?'Shortage · '+r.relief.name+' × '+r.relief.units:'';
    return [r.zone,war,aid].filter(Boolean).join(' · ');
  }
  // Paint only political boundaries here. Contacts still require a surveyed star.
  function territories(ctx,project,scale,width,height,atlas){
    const home=F.mainBubble,c=project(home),R=home.radius*scale,N=F.neutralRadius*scale;
    if(R<7||c.x+R<0||c.y+R<0||c.x-R>width||c.y-R>height)return;
    const dy=(py)=>(py-c.y)/scale+home.y;
    const start=Math.max(home.y-home.radius,dy(-6));
    const end=Math.min(home.y+home.radius,dy(height+6));
    if(end<=start)return;
    const left=[],right=[];
    for(let i=0;i<=80;i++){
      const y=start+(end-start)*i/80;
      const line=F.frontLine(y,state.warFront);
      left.push(project({x:line.x-line.half,y}));
      right.push(project({x:line.x+line.half,y}));
    }
    const west='#ffb358',east='#74caff';
    ctx.save();
    ctx.beginPath();
    ctx.arc(c.x,c.y,R,0,Math.PI*2);
    ctx.moveTo(c.x+N,c.y);ctx.arc(c.x,c.y,N,0,Math.PI*2);
    ctx.clip('evenodd');
    const strip=(points,color)=>{
      ctx.beginPath();for(const p of points)ctx.lineTo(p.x,p.y);
      ctx.closePath();ctx.fillStyle=color;ctx.fill();
    };
    const flank=(points,x,color)=>strip([...points,{x,y:points[80].y},{x,y:points[0].y}],color);
    flank(left,c.x-R,west+(atlas?'36':'13'));
    flank(right,c.x+R,east+(atlas?'36':'13'));
    strip([...left,...right.slice().reverse()],atlas?'#ef434a62':'#ef434a28');
    ctx.lineWidth=1.1;ctx.strokeStyle='#ff777bb5';ctx.setLineDash([4,3]);
    for(const edge of [left,right]){
      ctx.beginPath();for(const p of edge)ctx.lineTo(p.x,p.y);ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.beginPath();ctx.arc(c.x,c.y,N,0,Math.PI*2);
    ctx.strokeStyle='#9af5d9a0';ctx.lineWidth=1;ctx.stroke();
    if(atlas&&R>=140){
      ctx.beginPath();ctx.arc(c.x,c.y,R,0,Math.PI*2);
      ctx.strokeStyle='#c9d4db65';ctx.stroke();
    }
    if(atlas&&R>=180){
      ctx.save();
      ctx.fillStyle='#06101bce';
      ctx.fillRect(12,height-43,245,30);
      ctx.beginPath();ctx.arc(28,height-28,5,0,Math.PI*2);ctx.strokeStyle='#ff6965';ctx.lineWidth=1.5;ctx.stroke();
      atlasLabel(ctx,'Active war zone · Surveyed systems',42,height-24,'#ffd3c3');
      ctx.restore();
      atlasLabel(ctx,'VANE-KRUPP',c.x-R*.59,c.y,west,'center');
      atlasLabel(ctx,'FREEHOLD COMPACT',c.x+R*.61,c.y,east,'center');
      atlasLabel(ctx,'NEUTRAL',c.x,c.y+N*.56,'#9af5d9','center');
      for(const sign of [-1,1]){
        const y=home.y+sign*home.radius*.64;
        const p=project({x:F.frontLine(y,state.warFront).x,y});
        atlasLabel(ctx,'FRONT',p.x,p.y,'#ffb1b1','center');
      }
    }
    ctx.restore();
  }
  const mapCache=new Map();
  function mapFlag(record){
    const epoch=Math.floor(Date.now()/43200000),revision=state.warFront?.revision??0;
    const cached=mapCache.get(record.id);
    if(cached?.epoch===epoch&&cached.revision===revision)return cached.active;
    const star=worldStore.surveyed(state.seed,record);
    if(!star)return false;
    const site=P.sites(state.seed,star,state.warFront)[0];
    const active=!!site&&!!P.situation(star,site,Date.now(),state.warFront).conflict;
    mapCache.set(record.id,{epoch,revision,active});
    return active;
  }
  function politics(record){
    const star=worldStore.surveyed(state.seed,record);
    const site=P.sites(state.seed,star,state.warFront)[0];
    if(!site)return '';
    return title(site.systemOwner)+(mapFlag(record)?' · ⚔ War zone':'');
  }
  function reliefInfo(m,systems){
    const r=m.front;
    if(!r)return '';
    const clock='Watch ends '+new Date(r.until).toLocaleTimeString();
    const aid=r.relief;
    const suppliers=aid?systems.filter(x=>x.id!==m.id&&x.exports?.includes(aid.name)).slice(0,3):[];
    const causes=r.sides.length?'Fleet mobilization':aid&&r.cargo===aid.id?'Supply disruption':'Local demand';
    const impact=r.conflict?'Wartime demand · +22% on fuel cells, coolant, medicine and machine parts':
      r.power==='vane_krupp'?'Industrial subsidy · −8% on machine parts, composites and electronics':
      r.power==='freehold'?'Compact subsidy · −8% on grain, protein and textiles':'';
    const eta=aid?.convoy?.next;
    const resupply=eta?(aid.convoy.aid?'Relief run ':'Freighter ')+portEscape(aid.convoy.code)+' from '+portEscape(aid.convoy.origin)+' due at '+new Date(eta).toLocaleTimeString()+'. Raiders can delay delivery.':
      aid?.convoy?'No more deliveries this watch.':'Passive recovery in about '+aid?.units+' h if trade and production hold steady.';
    return '<p>'+clock+'</p>'+(impact?'<p>'+impact+'</p>':'')+(aid?'<p>'+causes+' · '+aid.stock+' / '+aid.target+' '+aid.name+
      ' · '+aid.price+' Mr per unit. '+resupply+'</p>'+
      (suppliers.length?'<div class="actions">Known exporters '+suppliers.map(x=>'<button data-economy-system="'+x.id+'">'+portEscape(x.name)+'</button>').join('')+'</div>':''):'');
  }
  function report(star){
    const site=P.sites(state.seed,star,state.warFront)[0];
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
      '<button class="front-link" data-front="'+star.id+'">'+(local?summary(r):r.zone+(r.conflict?' · ⚔':''))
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
      '</b> · Yard repair +30 Mr <button data-field="fix">Patch · 3 hull plates + 1 optical glass</button> '+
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
      (war?'<p>First to three carrier kills takes control of the system, changes its patrols and shifts the front. Scores carry over until a side wins. Support earns 300 Mr, +5 standing and −3 with the opposition. Fighting both costs 5 standing with each. Destroy both to reset the front and collect 450 Mr.</p><div class="actions">'+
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
      if(!sim&&!await change({type:'front-end',down:result.down,hp:result.hull,ammo:result.ammo,outcome:won?'win':result.outcome}))return;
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
  return {politics,territories,fly,summary,intel,contact,briefing,service,mapFlag,reliefInfo};
})();
