'use strict';
// A combat watch has its own clock and crew routes. The combat simulation
// owns all armor, hull, injuries and cargo, including in network play.
const DeckAction=(()=>{
  const facings={front:'Bow',right:'Starboard',rear:'Stern',left:'Port'};
  // Damage is calculated in the simulation, whether or not the deck is
  // pinned. Only the crew animation follows the monitor's pause/zoom clock.
  function impact(run,side){
    if(run.t<(run.nextIncident||0)||run.player.hull<=0)return;
    const s=run.options.state;
    const engineer=FrontierCrew.crewAboard(s).some(m=>m.role==='engineer'&&!FrontierCrew.injured(m)?.serious);
    const guns=FrontierCrew.gunMounts(s),gun=guns[Math.floor(Math.random()*guns.length)];
    const kind=side==='front'&&gun?'bay':side==='rear'?'fire':'breach';
    const at=ShipWatch.stations(s);
    const room=kind==='fire'?at.reactor:kind==='breach'?at.bay:
      ShipWatch.rooms(s).find(r=>gun.kind==='weapon'&&r.turret===gun.point)||at.shield;
    const duration=(kind==='bay'?5:10)*(engineer?.7:1);
    const incident={kind,room:room.title,duration};
    if(kind==='bay')incident.post=gun.kind+':'+gun.point;
    run.nextIncident=run.t+duration+8;
    ShipWatch.impair(run.player,incident,run.t+duration);
    run.decks?.hit(side,room.x,room.y,true,incident);
    return ShipWatch.risks[kind].name+' · '+(kind==='bay'?gun.weapon.name:room.title)+' · '+Math.ceil(duration)+' s';
  }
  function tick(run){
    ShipWatch.tickDamage(run.player,run.t);
  }
  function duties(people,mining){
    for(const p of people){
      if(p.off||p.responding||p.task==='treat'||p.task==='fault')continue;
      if(p.roleId==='pilot')p.duty=mining?'Flying the mining run':'At the combat helm';
      if(p.roleId==='engineer')p.duty='On damage control';
      if(p.roleId==='gunner')p.duty=mining?'Monitoring hardpoints':'Tracking hostiles';
      if(mining&&p.roleId==='quartermaster')p.duty='Securing recovered ore';
    }
  }

  function mount(panel,run,hull,people,guests,session,track){
    const plans=DeckPlans.plans(hull);
    // Keep repair trips running on their home deck while the pilot inspects another.
    const crew=[...people,...guests.actors];
    const decks=plans.map((_,i)=>CrewMotion.build(hull,i,crew));
    const staffed=decks.filter(d=>CrewMotion.responders(d).length);
    const engineers=staffed.filter(d=>CrewMotion.responders(d)[0].p.roleId==='engineer');
    const teams=engineers.length?engineers:staffed;
    const strip=document.createElement('div');
    strip.className='deck-condition';
    strip.innerHTML='<div class="deck-plating" aria-label="Armor remaining">'+
      Object.entries(facings).map(([id,name])=>'<span data-side="'+id+'">'+name+'<b></b><i></i></span>').join('')+
      '</div><button class="deck-response" disabled><small></small><strong></strong><span></span></button>';
    panel.querySelector('.deck-read').before(strip);
    const button=strip.querySelector('.deck-response');
    const bars=Array.from(strip.querySelectorAll('[data-side]'));
    const tabs=panel.querySelector('.deck-switch');
    let active=null,pending=null,previous,owner=run.player,lastSample=-1;
    let follow=session.watch.zoom===1;
    tabs.addEventListener('click',e=>{if(e.isTrusted)follow=false;});
    function locate(){
      if(!active?.job)return;
      const level=active.deck.level;
      if(level!==session.level)tabs.querySelectorAll('button')[level]?.click();
    }
    button.onclick=()=>{
      locate();
      if(active?.job)track(active.job.actor);
    };

    // The impact is projected onto the closest compartment on a staffed deck.
    // The network only reports a damaged face, so use its centre as a fallback.
    function dispatch(hit,t){
      const {side,x,y,incident}=hit;
      const px=side==='right'?24:side==='left'?-24:x??0;
      const py=side==='front'?0:side==='rear'?100:y??50;
      let best=Infinity,deck,room;
      for(const d of teams)for(const r of d.rooms){
        const dist=Math.hypot(px-r.x,py-r.y);
        if(dist<best){best=dist;deck=d;room=r;}
      }
      if(incident){
        const target=decks.find(d=>d.rooms.some(r=>r.title===incident.room));
        if(target){
          deck=target;
          room=deck.rooms.find(r=>r.title===incident.room);
          deck.incident={...incident,until:t+incident.duration};
        }
      }
      const job=deck&&CrewMotion.respond(deck,t,room);
      active={...hit,deck,job,end:job?.end??t+3.5};
      if(follow&&session.watch.zoom===1)locate();
    }
    function hit(side,x,y,hullHit,incident){
      // A stream of fire must not keep restarting a run. Keep one follow-up,
      // with hull damage taking precedence over a new scrape to the armor.
      if(incident||!pending||!pending.incident&&(hullHit||!pending.hullHit))pending={side,x,y,hullHit,incident};
    }
    function status(phase,title,summary,detail){
      const key=phase+title+summary+detail;
      if(key===previous)return;
      previous=key;
      button.dataset.phase=phase;
      button.dataset.facing=active?.side||'';
      button.disabled=!active?.job;
      button.title=button.disabled?'':'Follow responder · Click again to fit the deck';
      button.children[0].textContent=title;
      button.children[1].textContent=summary;
      button.children[2].textContent=detail;
      for(const [i,b] of Array.from(tabs.querySelectorAll('button')).entries()){
        b.classList.toggle('responding',i===active?.deck?.level);
      }
    }
    function update(t){
      const p=run.player;
      if(owner!==p||(p.hull<=0&&(active||pending))){
        owner=p;active=pending=null;
        for(const d of decks){
          d.response=null;
          d.incident=null;
          for(const a of d.actors)delete a.repair;
        }
      }
      if(active&&t>=active.end)active=null;
      if(pending?.incident&&active&&!active.incident)active=null;
      if(!active&&pending){dispatch(pending,t);pending=null;}
      if(lastSample>=0&&t-lastSample<.10)return;
      lastSample=t;
      for(const bar of bars){
        const side=bar.dataset.side,plate=p.armor[side];
        const pct=plate?.max?Math.ceil(100*Math.max(0,plate.hp)/plate.max):0;
        if(bar.dataset.value!==String(pct)){
          bar.dataset.value=pct;
          bar.querySelector('b').textContent=plate?.max?pct+'%':'—';
          bar.style.setProperty('--armor',pct+'%');
          bar.classList.toggle('critical',pct<=25);
        }
        bar.classList.toggle('damage-side',side===active?.side);
      }
      if(p.hull<=0)return status('disabled','Damage control','Hull offline','Crew signal lost');
      if(!active){
        const miners=run.mining;
        const units=miners&&Object.values(run.haul).reduce((sum,n)=>sum+n,0);
        return status('ready',miners?'Mining watch':'Combat watch',miners?units+' ore recovered':'Action stations',
          teams.length?'Damage control standing by':'No spare hands for repairs');
      }
      const {job,side,hullHit}=active;
      const heading=(facings[side]?facings[side]+' · ':'')+(active.incident?ShipWatch.risks[active.incident.kind].name:hullHit?'Hull hit':'Armor hit');
      if(!job)return active.incident?status('uncrewed',heading,'Remote containment',active.incident.room):
        status('uncrewed',heading,'No repair crew available','All hands committed');
      const name=job.actor.p.nick||job.actor.p.name;
      const phase=t<job.arrive?'running':t<job.leave?'working':'returning';
      const duty=phase==='running'?'Responding':phase==='working'?(active.incident?.kind==='fire'?'Suppressing':'Welding'):'Returning to post';
      status(phase,heading,name+' · '+duty,plans[active.deck.level].name+' / '+job.room.title);
    }
    return {decks,update,hit,get frozen(){return run.paused&&!run.net;}};
  }
  return {mount,duties,impact,tick};
})();
