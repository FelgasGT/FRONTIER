'use strict';

let baseView = 'factory';
let floorSelection = 'dock';
let floorCatalog = false;
let floorBay = null;
let floorMoving = false;
const logistics = Frontier.logistics;
const floorTerrain = {
  Desert: { base:'#a67748', shade:'#61452f', bright:'#dfb178', form:'dunes' },
  'Ice world': { base:'#a9c4ce', shade:'#526b81', bright:'#e0f1f3', form:'snow' },
  Rocky: { base:'#797064', shade:'#44413e', bright:'#a9977f', form:'stone' },
  'Ocean world': { base:'#357878', shade:'#183e50', bright:'#7ab6ad', form:'water' },
};
const equipmentPaint = {
  dock:'#e3b678',garage:'#c7b48c',factory:'#d39360',depot:'#a1ad93',shipyard:'#e5ba6f',
  power:'#d5a84a',scanner:'#9caed0',trade:'#ceaa77',refinery:'#b78364',lab:'#9bb4a4',beacon:'#ace0c9',
  wormhole:'#b4a3ff',solar:'#ffc180',
};

function paintHangar(ctx,w,h,world,key) {
  const palette=floorTerrain[world]||floorTerrain.Rocky;
  const ground=ctx.createLinearGradient(0,0,w,h);
  ground.addColorStop(0,palette.bright);ground.addColorStop(.34,palette.base);ground.addColorStop(1,palette.shade);
  ctx.fillStyle=ground;ctx.fillRect(0,0,w,h);
  for(let i=0;i<170;i++){
    const roll=tag=>F.random(key+'/floor/'+i+'/'+tag);
    const x=roll('x')*w,y=roll('y')*h,span=4+roll('r')*26;
    if(palette.form==='stone'||palette.form==='snow'){
      const color=(i%2?palette.bright:palette.shade)+(palette.form==='snow'?'48':'4a');
      sketch(ctx,[[x-span*.4,y],[x-span*.14,y-span*.22],[x+span*.31,y-span*.15],
        [x+span*.45,y+span*.13],[x,y+span*.28]],color);
    }else{
      ctx.strokeStyle=(i%2?palette.bright:palette.shade)+'64';
      ctx.lineWidth=palette.form==='water'?.7:1.6;
      ctx.beginPath();ctx.moveTo(x,y);
      ctx.quadraticCurveTo(x+span*.42,y-(palette.form==='water'?2:5),x+span,y);
      ctx.stroke();
    }
  }
  // Service rails frame the exposed terrain between the pads.
  for(const y of [3,h-9]){
    ctx.fillStyle='#212729';ctx.fillRect(0,y,w,6);
    for(let x=0;x<w;x+=14)
      sketch(ctx,[[x,y],[x+4,y],[x-1,y+6],[x-5,y+6]],'#d5a253a8');
  }
}

function paintFacility(ctx,width,height,key,tier) {
  const color=equipmentPaint[key];
  ctx.translate(width/2,height*.53);
  const scale=Math.min(width/124,height/62);
  ctx.scale(scale,scale);
  ctx.lineWidth=1;
  const block=(x,y,w,h,fill='#485053')=>{
    ctx.fillStyle='#191d22a8';ctx.fillRect(x+3,y+3,w,h);
    ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);
    ctx.strokeStyle='#b8b2a46e';ctx.strokeRect(x+.5,y+.5,w-1,h-1);
    ctx.fillStyle=color+'a8';ctx.fillRect(x+2,y+2,Math.max(1,w-4),2);
  };
  const pipe=(points,stroke=color)=>{
    ctx.strokeStyle=stroke;ctx.beginPath();
    points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
  };
  sketch(ctx,[[-45,-14],[-38,-22],[38,-22],[45,-14],[45,20],[-45,20]],'#22282b','#ba965d');
  ctx.strokeStyle='#a9a28d78';ctx.strokeRect(-39,-16,78,31);
  if(key==='dock'||key==='trade'){
    ctx.strokeStyle=color;ctx.strokeRect(-21,-12,42,24);
    pipe([[-13,-7],[-13,7]]);pipe([[13,-7],[13,7]]);pipe([[-13,0],[13,0]]);
    if(key==='trade'){block(-37,-8,12,17);block(24,-8,13,17);}
    else{pipe([[-35,-4],[-25,-4]]);pipe([[25,-4],[35,-4]]);}
  }else if(key==='garage'||key==='depot'){
    for(let i=0;i<(key==='garage'?3:4);i++){
      const x=-34+i*(key==='garage'?23:18);
      block(x,-13,key==='garage'?20:15,key==='garage'?27:20);
      for(let r=2;r<=8;r+=3)pipe([[x+3,r],[x+(key==='garage'?17:12),r]],'#151c24');
    }
  }else if(key==='factory'||key==='shipyard'){
    block(-30,-13,59,23);
    for(const x of [-26,22]) block(x,-18,7,33,'#70614a');
    if(key==='factory'){
      for(const x of [-14,0,14]){block(x-4,-10,8,17,'#704f40');disc(ctx,x,2,2,color);}
    }else{
      sketch(ctx,[[-17,6],[-6,-8],[13,-4],[20,6],[0,9]],'#9ea4a1','#d6bc83');
      pipe([[-18,-12],[18,-12]],'#d5aa61');
    }
  }else if(key==='power'||key==='refinery'){
    for(const x of [-17,11]){
      block(x-10,-11,20,23);
      disc(ctx,x,0,6,'#202828');disc(ctx,x,0,3,color);
    }
    pipe([[-28,10],[-28,15],[26,15],[26,8]],'#c08454');
  }else if(key==='lab'){
    block(-29,-14,58,27,'#475a59');
    for(const x of [-18,-6,6,18]){block(x-4,-7,8,12,'#3f6866');disc(ctx,x,0,2,'#b6e9d0');}
  }else{
    block(-25,4,50,9,'#535852');
    ctx.strokeStyle=color;ctx.lineWidth=1.4;
    const radius=key==='wormhole'?21:key==='scanner'?17:12;
    ctx.beginPath();ctx.arc(0,-5,radius,0,Math.PI*2);ctx.stroke();
    pipe([[0,-17],[0,4]],color);
    glow(ctx,0,-8,radius+4,color+'63');disc(ctx,0,-7,3,color);
  }
  for(let i=0;i<tier;i++) {
    const x=-30+i*8;
    ctx.fillStyle=color;ctx.fillRect(x,16,4,2);
    if(i>0&&i<4)block(20+i*5,-16,4,9,'#77644e');
  }
}

function baseArt() {
  const hangar=canvas('hangar-art');
  if(hangar) paintHangar(hangar.ctx,hangar.width,hangar.height,state.home.world,state.home.planet);
  for(const element of document.querySelectorAll('#homebase [data-building-art]')){
    const surface=canvas(element);
    if(!surface)continue;
    const {ctx,width,height}=surface;
    if(!element.closest('.hangar-bays')){
      ctx.fillStyle='#282c2d';ctx.fillRect(0,0,width,height);
      glow(ctx,width/2,height*.42,height,'#d1a56b45');
    }
    paintFacility(ctx,width,height,element.dataset.buildingArt,Math.max(1,Number(element.dataset.buildingLevel)||1));
  }
}
const baseTime = ms => {
  const seconds=Math.max(0,Math.ceil(ms/1000));
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
};
const durationText = ms => Math.round(ms / 60000 * 10) / 10 + ' min';
const card = (title, text, contents) => '<article class="panel base-card"><h3>'+title+'</h3><p class="subtle">'+text+'</p>'+contents+'</article>';
const reasonText = reason => reason ? '<p class="detail-note">'+reason+'</p>' : '';
function baseBuildings() {
  const installed=Object.entries(logistics.buildings).filter(([id])=>logistics.level(state,id));
  const selection=logistics.buildings[floorSelection];
  const tier=logistics.level(state,floorSelection);
  const issue=logistics.buildingQuote(state,floorSelection);
  const slots=logistics.floorSlots(state);
  const construction=state.home.jobs.construction;
  const floor=slots.map((id,cell)=>{
    const bay='Bay '+String(cell+1).padStart(2,'0');
    const number='<span class="bay-number">'+bay+'</span>';
    if(id==='construction')return '<div class="facility-tile construction-tile">'+number+'<span><b>'+
      logistics.buildings[construction.id].name+'</b><small>Under construction</small><small data-base-clock="'+construction.endsAt+'">'+
      baseTime(construction.endsAt-Date.now())+'</small></span></div>';
    if(!id)return button(number+'<span class="floor-plus">'+(floorMoving?'↳':'+')+'</span>','floor-bay',cell,'',
      'class="facility-tile floor-add" aria-label="'+(floorMoving?'Move here, ':'Build in ')+bay+'" aria-pressed="'+(floorBay===cell)+'"');
    const spec=logistics.buildings[id];
    const level=logistics.level(state,id);
    const job=state.home.jobs[id];
    const upgrade=construction?.id===id;
    return button(number+'<canvas data-building-art="'+id+'" data-building-level="'+level+'" aria-hidden="true"></canvas><span><b>'+
      spec.name+'</b><small>'+(id==='trade'?level+' berth'+(level===1?'':'s'):'Level '+level)+
      (job?' · Job running':'')+'</small>'+(upgrade?'<small data-base-clock="'+construction.endsAt+'">'+
      baseTime(construction.endsAt-Date.now())+'</small>':'')+'</span>','floor-select',id,'',
      'class="facility-tile installed-bay" aria-pressed="'+(floorSelection===id)+'"');
  }).join('');
  const catalog=floorCatalog?'<div class="blueprint-list"><h3>Blueprints for Bay '+String(floorBay+1).padStart(2,'0')+
    '</h3><div class="blueprint-grid">'+
    Object.entries(logistics.buildings).filter(([id])=>!logistics.level(state,id)).map(([id,spec])=>
      button('<canvas data-building-art="'+id+'" aria-hidden="true"></canvas><span><b>'+spec.name+
        '</b><small>'+materials(logistics.buildCost(state,id))+'</small></span>','floor-select',id,'',
        'class="facility-tile blueprint" aria-pressed="'+(floorSelection===id)+'"')).join('')+'</div></div>':'';
  return '<div class="panel shopfloor"><div class="floor-header"><div><h3>Factory floor</h3><p class="subtle">'+
    installed.length+' installed · '+(floorMoving?'Choose an empty bay to move the facility.':'Select a facility to inspect it or an empty bay to build.')+
    '</p></div></div>'+
    '<div class="floor-layout"><div class="hangar"><canvas id="hangar-art" aria-hidden="true"></canvas><div class="floor-tiles hangar-bays">'+
    floor+'</div>'+
    '</div><aside class="floor-inspector" tabindex="-1"><canvas data-building-art="'+
    floorSelection+'" data-building-level="'+tier+'" aria-hidden="true"></canvas><h3>'+selection.name+
    '</h3><p class="subtle">'+(tier?(floorSelection==='trade'?tier+' berths':'Level '+tier):'Blueprint')+
    (selection.power?' · '+selection.power+' power per level':'')+'</p><p>'+selection.info+'</p>'+
    (floorSelection==='beacon'&&tier?'<p class="trade-rate">'+logistics.beaconRange(state)+' ly trading range</p>':'')+
    (tier<selection.max?'<p class="detail-note">'+materials(logistics.buildCost(state,floorSelection))+' · '+
      durationText(logistics.constructionTime(state,floorSelection))+'</p><div class="actions">'+
      button(floorSelection==='trade'?'Build berth':tier?'Upgrade':'Build','base-build',floorSelection,issue,
        !tier&&floorBay!==null?'data-cell="'+floorBay+'"':'')+'</div>'+reasonText(issue):'')+
    (tier?'<div class="actions">'+button(floorMoving?'Cancel move':'Move facility','floor-move','',
      floorMoving?'':logistics.dockError(state)||(construction?.id===floorSelection?'This facility is under construction.':''))+'</div>':'')+
    '</aside></div>'+catalog+'</div>';
}
function baseProduction() {
  const { jobs, stock, research }=state.home;
  const output=state.home.factoryStock||{};
  const quote=Object.entries(logistics.recipes).map(([id,spec])=>{
    const reason=logistics.productionQuote(state,id);
    return '<div class="base-row"><div><strong>'+spec.name+'</strong><p>'+materials(spec.cost)+' · '+
      durationText(logistics.jobDuration(state,spec.lane,spec.time))+'</p>'+reasonText(reason)+'</div>'+
      button('Queue','base-produce',id,reason)+'</div>';
  }).join('');
  const queues=Object.entries(jobs).filter(([lane])=>lane!=='construction').map(([lane,job])=>'<div class="base-row"><div><strong>'+
    (job.recipe==='hull'?logistics.hulls[job.index].name:logistics.recipes[job.recipe].name)+'</strong><p>'+
    logistics.buildings[lane].name+'</p></div><strong data-base-clock="'+job.endsAt+'">'+baseTime(job.endsAt-Date.now())+'</strong></div>').join('');
  return '<div class="base-split">'+card('Production lines','Each building runs one job at a time. Queued work finishes while you explore.',
    (queues||'<p class="detail-note">No active jobs.</p>')+quote)+
    card('Factory output & Parts depot',logistics.factoryUsed(state)+'/'+logistics.factorySlots+
      ' Factory slots filled'+(jobs.factory?' · one slot reserved for the running job':'')+
      '. Use finished parts directly, or move them to the depot.',
      Object.entries(logistics.items).map(([id,name])=>'<div class="base-row"><div><strong>'+name+'</strong><p>'+
        (output[id]||0)+' Factory · '+(stock[id]||0)+' depot · '+logistics.itemSpace[id]+' cargo '+(logistics.itemSpace[id]===1?'slot':'slots')+'</p></div>'+
        '<div class="actions">'+button('Load aboard','base-load',id,logistics.dockError(state)||(!logistics.availableItem(state,id)?
          'None available.':logistics.occupied(state)+logistics.itemSpace[id]>logistics.spaces(state)?'Insufficient cargo space.':''))+
        (output[id]?button('Store in depot','base-store',id,logistics.dockError(state)||
          (!logistics.level(state,'depot')?'Build the Parts depot first.':'')):'')+'</div></div>').join('')+
      (research.length?'<h3>Deep-field discoveries</h3><ul class="log">'+research.map(text=>'<li>'+text+'</li>').join('')+'</ul>':''))+'</div>';
}
function baseFleet() {
  const { ships,routes }=state.home;
  const rows=logistics.fleet(state).map(info=>{
    if(info.status==='building')return '<div class="fleet-row"><strong>'+info.name+'</strong><p>Under construction · <span data-base-clock="'+info.buildFinishTimestamp+'">'+baseTime(info.buildFinishTimestamp-Date.now())+'</span></p></div>';
    const ship=ships.find(s=>s.id===info.id);
    const active=info.status==='active';
    const route=routes.find(route=>route.ships.includes(ship.id));
    const config=active?state:ship;
    return '<div class="fleet-row"><div class="base-row"><div><strong>'+ship.name+'</strong><p>'+
      (active?'Piloted':route?'On route to '+route.planet+(route.paused?' (paused)':''):'Docked')+' · '+info.stats.range+' ly · '+info.stats.draw+'/'+info.stats.supply+' power · '+logistics.spaces(state,config)+' slots · '+
      F.drives[F.modules.stats(config).drive].name+(!active&&ship.cargo&&logistics.hasCargo(state,ship.cargo)?' · Cargo aboard':'')+'</p></div>'+
      (!active&&!route?button('Board ship','base-select',ship.id,logistics.dockError(state)):'')+
      '</div></div>';
  }).join('');
  const contracts=logistics.hulls.map((hull,index)=>{
    const reason=logistics.hullQuote(state,index);
    return '<div class="base-row"><div><strong>'+hull.name+'</strong><p>'+hull.role+' · '+hull.cells+' grid cells · '+hull.hull+
      ' hull · '+hull.slots+' starting item slots</p><p>'+
      materials(hull.cost)+' · '+hull.parts+' components · '+durationText(logistics.jobDuration(state,'shipyard',hull.time))+
      '</p>'+reasonText(reason)+'</div>'+button('Build hull','base-hull',index,reason)+'</div>';
  }).join('');
  return '<div class="base-split">'+card('Garage',ships.length+' / '+(logistics.level(state,'garage')?8:1)+' ships in roster',rows)+
    card('Shipyard','Build a hull for personal exploration or a trade route.',contracts)+'</div>';
}
function baseRoutes() {
  const home=state.home;
  return card('Trade routes',home.routes.length+' / '+logistics.level(state,'trade')+
    ' berths used. Build a berth, load a packed depot, and deploy it on a landable world.',
    home.routes.length?'<div class="route-grid">'+home.routes.map(route=>{
      const [alloy,crystal]=logistics.rates(state,route);
      return '<article class="trade-card"><h3>'+route.planet+'</h3><p class="subtle">'+route.world+' · '+route.ly.toFixed(1)+
        ' ly · '+route.ships.length+' assigned '+(route.ships.length===1?'ship':'ships')+'</p>'+
        '<p class="trade-rate">'+alloy.toFixed(2)+' alloy/min · '+crystal.toFixed(2)+' crystal/min</p><div class="actions">'+
        button(route.paused?'Resume':'Pause','base-route-pause',route.id)+
        ['balanced','alloy','crystal'].map(mix=>button(mix[0].toUpperCase()+mix.slice(1),'base-route-mix',route.id+'/'+mix,'',
          'aria-pressed="'+(route.mix===mix)+'"')).join('')+'</div><div class="trade-fleet">'+home.ships.filter(ship=>ship.id!==state.activeShip).map(ship=>{
          const assigned=route.ships.includes(ship.id);
          const fit=F.modules.calculateShipStats(ship);
          const reason=assigned?'':logistics.routeEligibility(state,route,ship);
          return '<div class="base-row"><div><strong>'+ship.name+'</strong><p>'+logistics.spaces(state,ship)+' slots · '+
            F.drives[fit.drive].name+'</p>'+reasonText(reason)+'</div>'+button(assigned?'Recall':'Assign','base-route-ship',route.id+'/'+ship.id,reason)+'</div>';
        }).join('')+'</div></article>';
    }).join('')+'</div>':'<p class="detail-note">No depots deployed.</p>');
}
function baseMarket() {
  const range=logistics.beaconRange(state);
  const body=logistics.beaconOffers.map(offer=>{
    const inRange=offer.ly<=range;
    const issue=logistics.barterQuote(state,offer);
    const restock=state.home.beaconTrades?.[offer.id]||0;
    return '<div class="trade-card barter-card"><h3>'+offer.relay+'</h3><p class="subtle">'+offer.ly+' ly · '+
      (inRange?'In range':'Out of range')+'</p><p class="trade-rate">'+(offer.item?'1 '+logistics.items[offer.item].toLowerCase():materials(offer.reward))+
      '</p><p>Give '+materials(offer.cost)+'</p><div class="actions">'+button('Exchange','base-barter',offer.id,issue)+'</div>'+
      (inRange&&restock>Date.now()?'<p class="detail-note" data-barter-reopens="'+restock+'">Restock in '+baseTime(restock-Date.now())+'</p>':
        inRange?reasonText(issue):'')+'</div>';
  }).join('');
  return card('Trade Beacon',range?range+' ly range · Exchanges use and deliver to home stock.':
    'Build the Trade Beacon to open local barter, then upgrade it to reach more suppliers.',
    '<div class="route-grid">'+body+'</div>');
}

function baseProgression() {
  const milestones=[
    ['0–45 min · Establish a homebase','Survey a landable world and found a base. Use the one-slot ship for sorting runs. Bring in roughly 55 alloy and 30 crystal, then build a Factory and Parts depot and fit the Veil Drive.'],
    ['45 min–2 h · Set up tooling','Queue components and tools. Fit cargo racks and build a Power plant. Survey at least three field systems and bring home enough exotics for the Halo Drive. Aim for roughly 200 alloy and 110 crystal earned overall.'],
    ['2–5 h · First trade route','Build a Garage, Shipyard, and Trade dock. Build a second ship and a packed depot. One cargo rack gives the starter Pathfinder five item slots. Deploy to a surveyed planet on a short route and assign the second ship.'],
    ['5–12 h · Build a fleet','Upgrade the grid and shipyard, build longer-range Couriers or Bulk Haulers, add more berths, and make an 80-unit fuel cell. Reach the Galactic Core, then Vesper with the Slipstream Drive.'],
    ['12 h onward · Deep-field economy','Build a Research lab and Deep scanner. Dispatch timed searches for rare objects. Expand high-throughput trade and use the Research lab to build the exotic reserve for future industrial projects.'],
  ];
  return '<div class="base-split">'+card('Progression plan','Target playtimes for a steady early grind, including production waits.',
    '<ol class="milestones">'+milestones.map(([title,text])=>'<li><strong>'+title+'</strong><p>'+text+'</p></li>').join('')+'</ol>')+
    card('Late-game plans','Planned systems. No resources are spent on these yet.',
      '<div class="project-card"><canvas data-building-art="wormhole" aria-hidden="true"></canvas><strong>Wormhole aperture</strong>'+
      '<p>Deep-space jumping from home. Planned cost 1,200 alloy, 750 crystal, and 220 exotics.</p></div>'+
      '<div class="project-card"><canvas data-building-art="solar" aria-hidden="true"></canvas><strong>Stellar collector</strong>'+
      '<p>Collect power from a star to supply orbital industry. Planned cost 800 alloy, 450 crystal, and 120 exotics.</p></div>'+
      '<p class="detail-note">Gas-giant and stellar harvesting are later orbital projects. This build supports landable trade depots and personal fuel collection.</p>')+'</div>';
}
function renderHomebase() {
  const home=state.home;
  if(!home){
    $('homebase').innerHTML=card('Homebase','Survey a system, then found your base on a landable planet from its planet list.',
      '<p class="detail-note">Founding provides a personal dock. Come back and land to unload, fit your ship, or begin new construction.</p>');
    return;
  }
  const grid=logistics.grid(state);
  const docked=logistics.docked(state);
  const local=state.location===home.system;
  const repair=Math.ceil((F.modules.stats(state).hull-state.hullHP)/4);
  const tabs={factory:'Factory',fleet:'Garage and shipyard',routes:'Trade routes',market:'Beacon market',progression:'Progression'};
  $('homebase').innerHTML='<div class="panel base-head"><div><div class="eyebrow">'+(docked?'Landed at homebase':'Homebase')+
    '</div><h2>'+home.planet+'</h2><p class="subtle">'+home.world+' · '+grid.draw+'/'+grid.supply+' grid power</p></div>'+
    '<div class="base-stock">'+F.resources.map((name,i)=>'<div class="cargo-card"><span>'+name+'</span><strong data-base-stock="'+i+'">'+
      state.resources[i]+'</strong></div>').join('')+'</div><div class="actions">'+
    (local&&!docked?button('Land at homebase','base-dock','',state.scoop?'Finish fuel collection first.':'','class="primary"'):'')+
    (docked?button('Unload ship','base-unload','',logistics.hasCargo(state)?'':'Cargo hold is empty.','class="primary"')+
      (repair>0?button('Repair hull · '+repair+' alloy','base-repair','',state.resources[0]<repair?'Not enough alloy.':''):'')+
      button('Refuel','refuel','',state.fuel===F.capacity(state)?'Tank full.':'')+
      button('Load probe crystal','base-probe-supply','',state.resources[1]?logistics.cargoError(state,[0,1,0]):'No crystal in storage.')+
      button('Open ship fitting','fitting',''):'')+'</div></div><nav class="tabs base-tabs" aria-label="Homebase views">'+
    Object.entries(tabs).map(([id,name])=>button(name,'base-tab',id,'','aria-pressed="'+(baseView===id)+'"')).join('')+'</nav>'+
    (baseView==='factory'?baseBuildings()+baseProduction():baseView==='fleet'?baseFleet():baseView==='routes'?baseRoutes():
      baseView==='market'?baseMarket():baseProgression());
  baseArt();
}

