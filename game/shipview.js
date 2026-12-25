'use strict';
// Ship bay: the active ship from above with its sections, systems and module rows. Rendered by renderShip() in app.js.

const shipBay = { deck: 'interior', panel: 'fitting', pad: 0, part: null, renaming: false };
const moduleArtCells = {
  drive:[0,1,2,3], power:[4,5,6], cargo:[7], scoop:[8,9,10], passenger:[11], shield:[12,13], survey:[14,15],
};
const armorFacingLabel={front:'Front',left:'Left',right:'Right',rear:'Back'};
const equipmentLabels={drive:'Jump drive',power:'Power',scoop:'Scoop',shield:'Shield',survey:'Survey',countermeasure:'Countermeasures'};
const deckEngines = ['ion','racer','heavy'];
const unit=points=>(points||[]).map(([x,y])=>[x/100,y/100]);
function hullSprite(id,engine='ion') {
  const geometry=fleetGeometry[id];
  if(!geometry)return 'ship-sprites/pathfinder-ion.webp';
  return 'ship-sprites/'+id+(Array.isArray(geometry.jets)?'':'-'+(geometry.art?.[engine]||engine))+'.webp';
}
// Art and mount points for a hull by id: the ship being flown, a clan capital or a warship in a faction fleet.
function fleetHullArt(id,engine='ion') {
  const geometry=fleetGeometry[id];
  if(!geometry)return null;
  return {id,length:geometry.length,ratio:geometry.ratio,turret:geometry.turret||.11,gun:geometry.gun||.17,src:hullSprite(id,engine),
    shoulders:unit(geometry.pads),underslung:unit(geometry.bow),launch:unit(geometry.launch),
    nozzles:unit(Array.isArray(geometry.jets)?geometry.jets:geometry.jets[engine]),flame:geometry.flame||'#66beff'};
}
function fittingHullArt(subject) {
  return fleetHullArt(F.logistics.hulls[subject.hull??0].id,F.modules.assemblyOf(subject).engine);
}
function shipMountPosition(point) {
  return '--mount-x:'+point[0]*100+'%;--mount-y:'+point[1]*100+'%';
}

function fittingModuleArt(kind,tier) {
  const art=F.modules.specs[kind]?.[tier]?.art;
  if(art)return '<img class="fitting-module-art fitting-hardware-art" src="'+art+'" alt="" draggable="false">';
  if(F.modules.specs[kind]?.[tier]?.miningYield)return '<span class="fitting-module-art fitting-mining-art" aria-hidden="true" style="--art-x:'+(kind==='largeWeapon'?100:0)+'%"></span>';
  if(kind==='largeWeapon')return '<span class="fitting-module-art fitting-large-weapons-art" aria-hidden="true" style="--art-x:'+(tier%2)*100+'%;--art-y:'+Math.floor(tier/2)*100+'%"></span>';
  if(kind==='countermeasure'||kind==='weapon'&&tier===3){
    const index=kind==='weapon'?0:tier+1;
    return '<span class="fitting-module-art fitting-defense-art" aria-hidden="true" style="--art-x:'+(index%2)*100+'%;--art-y:'+Math.floor(index/2)*100+'%"></span>';
  }
  if(kind==='weapon'||kind==='engine'){
    const row=kind==='engine'?100:0;
    return '<span class="fitting-module-art fitting-equipment-art" aria-hidden="true" style="--art-x:'+tier*50+'%;--art-y:'+row+'%"></span>';
  }
  const directional=kind==='shield'&&tier>=2;
  const storage=kind==='cargo'||kind==='passenger';
  const index=moduleArtCells[kind][storage?0:directional?tier-2:tier];
  return '<span class="fitting-module-art'+(directional?' shield-directional-art':'')+(storage?' storage-art-'+tier:'')+'" aria-hidden="true" style="--art-x:'+(index%4)*100/3+'%;--art-y:'+
    Math.floor(index/4)*100/3+'%"></span>';
}

// The deck view is one fixed frame for every hull, with the art fitted inside it. These turn a point on the sprite
// into a point in that frame.
const DECK_RATIO=.7;
function shipDeckPoint(hull,[x,y]) {
  return hull.ratio<=DECK_RATIO?[.5+(x-.5)*hull.ratio/DECK_RATIO,y]:[x,.5+(y-.5)*DECK_RATIO/hull.ratio];
}
// Where the hardpoint buttons go. Outside they sit on their pads. Inside, equipment and cargo fill the middle of the
// hull, so turret buttons move to rails on either side, spaced so none overlap.
function shipDeckAnchors(hull,interior) {
  const bow=hull.underslung.map(point=>shipDeckPoint(hull,point)), spread=bow.length>1?Math.max(.075,Math.abs(bow[0][0]-bow[1][0])/2):0;
  const large=bow.map(([x,y],i)=>[bow.length>1?(bow[0][0]+bow[1][0])/2+(i?spread:-spread):x,Math.max(.06,y)]);
  const pads=hull.shoulders.map(point=>shipDeckPoint(hull,point));
  if(!interior)return {weapon:pads,largeWeapon:large};
  const rail=pads.map(([x,y],i)=>[x<.495||Math.abs(x-.5)<=.005&&i%2===0?.07:.93,y]);
  for(const side of [.07,.93]){
    const column=rail.filter(point=>point[0]===side).sort((a,b)=>a[1]-b[1]);
    column.forEach((point,i)=>{point[1]=Math.max(point[1],i?column[i-1][1]+.135:.2);});
  }
  return {weapon:rail,largeWeapon:large};
}

function shipOverheadArt(subject) {
  const ship=subject??state;
  return fittingHullArt(ship)?.src||hullSprite('pathfinder');
}

function shipDisplayName() {
  return state.home?.ships?.find(ship=>ship.id===state.activeShip)?.name||state.shipName||logistics.hulls[state.hull??0]?.name||'Ship';
}

function fittingCategories(stats,fit,largeMounts,fixedEngine){
  const selected=shipBay.part||(slot==='passenger'?'cargo':slot);
  const group=(label,items)=>'<optgroup label="'+label+'">'+items.filter(Boolean).map(([id,name])=>
    '<option value="'+id+'"'+(id===selected?' selected':'')+'>'+name+'</option>').join('')+'</optgroup>';
  const expansions=stats.cells||fit.grid.some(item=>item.kind==='passenger'||item.kind==='cargo');
  return '<select id="bay-category" aria-label="Fitting category">'+
    group('Ship systems',F.modules.equipmentBays(state).map(({kind})=>[kind,F.modules.categories[kind]]))+
    (expansions?group('Storage and transport',[['cargo','Expansion bays']]):'')+
    (fit.weapons.length||largeMounts.length?group('Hardpoints',[fit.weapons.length&&['weapon','Weapons'],largeMounts.length&&['largeWeapon',F.modules.miningHardpoint(state)?'Large mining':'Large weapons']]):'')+
    group('Hull and engines',[!fixedEngine&&['engine','Engine block'],...Object.entries(armorFacingLabel).map(([face,name])=>['armor/'+face,name+' armor'])])+
    '</select>';
}

// Compare like-sized alternatives side by side. Persisted tier indices predate
// the compact modules and don't match their footprint, so sort by size.
function expansionOffers(stats,fit,at,current,availability){
  const M=F.modules,debug=F.debugMode(state);
  const end=Math.min(stats.cells,at-at%4+4);
  const occupied=new Set(fit.grid.filter(item=>item!==current).flatMap(M.covered));
  let run=0;
  while(at+run<end&&(debug||!occupied.has(at+run)))run++;
  const order=M.specs.cargo.map(item=>item.size).sort((a,b)=>a-b);
  function card(kind,size){
    const tier=M.specs[kind].findIndex(item=>item.size===size),item=M.specs[kind][tier];
    const target=kind+'/'+at;
    const fitted=current?.kind===kind&&current.tier===tier&&current.at===at;
    const stored=state.home?.moduleStock?.[kind+'/'+tier]||0;
    const quote=M.quote(state,{type:'module-install',target,tier});
    const label=current?'Replace':'Install';
    const action=fitted?'<span class="bay-fitted">✓ Fitted</span>':button(label,'module-install',target,quote.error,
      'data-tier="'+tier+'" aria-label="'+label+' '+item.name+'"');
    const cost=debug||fitted?'':stored?stored+' in home storage':materials(item.cost)+(kind==='cargo'?' · 1 ship component':'');
    const capacity=kind==='cargo'?'+'+item.itemSlots+' inventory slots':'+'+item.seats+' passenger seats';
    const limit=size>run?'Needs '+size+' adjacent cells.':quote.error===availability?'':quote.error;
    return '<div class="expansion-offer'+(fitted?' installed':'')+'">'+
      '<div class="expansion-title">'+fittingModuleArt(kind,tier)+'<div><b>'+item.name+'</b><strong>'+capacity+'</strong></div></div>'+
      '<span>'+size+'×1 · '+item.mass+' t · '+item.draw+' power</span>'+
      (cost?'<span>'+cost+'</span>':'')+
      (fitted?'':limit?reasonText(limit):current?shipFitImpact(stats,quote.candidate):'')+
      '<div class="expansion-install">'+action+'</div></div>';
  }
  return '<div class="expansion-menu"><div class="expansion-row"><span>'+run+' contiguous cell'+(run===1?'':'s')+' from selection</span>'+
    '<span>'+stats.slots+' slots · '+stats.people+' seats</span></div>'+
    '<div class="expansion-grid"><strong>Cargo</strong><strong>Passengers</strong>'+
    order.map(size=>card('cargo',size)+card('passenger',size)).join('')+
    '</div></div>';
}

function chooseShipCategory(value){
    shipBay.panel='fitting';
    if(value==='engine'||value.startsWith('armor/'))return shipBayAction('ship-part-select',value);
    shipBay.part=null;
    slot = value;
    moving=null;
    if(slot==='weapon')fitPoint=Math.min(fitPoint,F.modules.layout(state).weapons.length-1);
    if(slot==='largeWeapon')fitPoint=Math.min(fitPoint,F.modules.largeWeaponSlots(state).length-1);
    if(slot!=='weapon'&&slot!=='largeWeapon'){
      const M=F.modules, layout=M.layout(state), occupied=new Set(layout.grid.flatMap(M.covered));
      const installed=layout.grid.find(item=>item.kind===slot);
      const bay=M.equipmentBays(state).find(entry=>entry.kind===slot);
      if(bay){
        const installedHere=installed?.at>=bay.start&&installed.at<bay.start+bay.width;
        const free=Array.from({length:bay.width},(_,i)=>bay.start+i).find(i=>!occupied.has(i));
        if(fitCell<bay.start||fitCell>=bay.start+bay.width)
          fitCell=['power','drive','countermeasure'].includes(slot)?(free??bay.start):(installedHere?installed.at:bay.start);
      }else{
        // Prefer the longest open stretch so every valid size can be compared.
        const cells=M.stats(state).cells;
        let best=0;
        fitCell=layout.grid.find(item=>item.kind==='cargo'||item.kind==='passenger')?.at??0;
        for(let i=0;i<cells;i++){
          let run=0;
          while(i+run<cells&&i%4+run<4&&!occupied.has(i+run))run++;
          if(run>best){best=run;fitCell=i;}
        }
      }
    }
    renderShip();
}

function shipDeckMode() {
  return ['exterior','decks'].includes(shipBay.deck)?shipBay.deck:'interior';
}

function shipDeckSwitch() {
  return '<div class="ship-deck-switch" role="group" aria-label="Ship view">'+
    [['interior','Fitting'],['decks','Decks'],['exterior','Exterior']].map(([mode,label])=>
      button(label,'ship-deck',mode,'','aria-pressed="'+(shipDeckMode()===mode)+'"')).join('')+'</div>';
}

function shipDeck(grid,rows,weapons,fit,equipment) {
  if(shipDeckMode()==='decks')return `
    <section class="crew-stage" aria-label="Ship interior">
      <div class="crew-tools">
        <div class="crew-deck-title"></div>
        <div class="crew-zoom">
          <button type="button" class="crew-out" title="Zoom out" aria-label="Zoom out">−</button>
          <button type="button" class="crew-fit" title="Fit ship to view">100%</button>
          <button type="button" class="crew-in" title="Zoom in" aria-label="Zoom in">+</button>
        </div>
      </div>
      <canvas class="cutaway-model" role="img" tabindex="0" aria-label="Ship interior"></canvas>
      <div class="crew-caption"><div><img width="42" height="42" alt="" hidden><strong></strong><small></small></div><div><b></b><span></span></div></div>
      <div class="crew-controls">
        <button type="button" class="crew-pause"></button>
        <div class="crew-roster" role="group" aria-label="Locate crew member"></div>
      </div>
    </section>`;
  const assembly=F.modules.assemblyOf(state);
  const scanner=fit.grid.find(item=>item.kind==='survey');
  const engine=deckEngines.indexOf(assembly.engine);
  const hull=fittingHullArt(state);
  const exterior=shipDeckMode()==='exterior';
  const showPads=(shipBay.panel==='hangar'||exterior)&&hull?.launch.length;
  const interior=!showPads&&shipDeckMode()==='interior';
  const armor=F.modules.armorOf(assembly);
  const armorSlots=Object.entries(armor).map(([facing,part])=>{
    const art='<span class="ship-armor-plate '+part+'" aria-hidden="true"></span>';
    const label=armorFacingLabel[facing]+' armor · '+F.modules.shipParts.armor[part].name;
    return '<div class="ship-armor-slot '+facing+'">'+(interior
      ? button(art,'ship-part-select','armor/'+facing,'','aria-label="'+label+'" title="'+label+
        '" aria-pressed="'+(shipBay.part==='armor/'+facing)+'"')
      : art)+'</div>';
  }).join('');
  const engineArt=fittingModuleArt('engine',engine);
  const engineName=F.modules.shipParts.engine[assembly.engine].name;
  // The Fleet Carrier's engine cluster is part of the hull, so it has no socket to pick from.
  const fixedEngine=logistics.hulls[state.hull??0]?.fixedEngine;
  const engineSocket=fixedEngine?'':button(engineArt+'<span class="ship-mount-label">'+engineName+'</span>','ship-part-select','engine','',
    'aria-pressed="'+(shipBay.part==='engine')+'" aria-label="Engine socket · '+engineName+'" title="'+engineName+'"');
  const surveyArt=scanner&&F.modules.specs.survey[scanner.tier].art;
  const antennae=surveyArt?'<img class="ship-prospector-radar" src="'+surveyArt+'" alt="" draggable="false">':
    scanner?'<div class="ship-antenna-farms survey-'+scanner.tier+'" aria-hidden="true"><i></i><i></i></div>':'';
  const exteriorMount=(kind,tier,point)=>'<span class="ship-exterior-weapon '+(kind==='largeWeapon'?'underslung':'')+'"'+(point?' style="'+shipMountPosition(shipDeckPoint(hull,point))+';--mount-size:'+
    (100*(kind==='largeWeapon'?hull.gun:hull.turret)*Math.min(1,hull.ratio/DECK_RATIO)).toFixed(1)+'%"':'')+'>'+(tier===null?'':fittingModuleArt(kind,tier))+'</span>';
  const underslung=hull?F.modules.largeWeaponSlots(state,fit).map((tier,point)=>exteriorMount('largeWeapon',tier,hull.underslung[point])).join(''):'';
  return '<div class="ship-deck"'+(hull?' data-frame="'+hull.id+'"':'')+' data-deck="'+shipDeckMode()+'">'+underslung+'<img class="ship-deck-hull" src="'+shipOverheadArt(state)+'" alt="'+portEscape(shipDisplayName())+' viewed from above" draggable="false">'+
    antennae+
    '<div class="ship-exterior-weapons">'+fit.weapons.map((tier,point)=>exteriorMount('weapon',tier,hull?.shoulders[point])).join('')+'</div>'+
    (showPads?carrierMap(hull,fit,exterior):interior?armorSlots:'')+
    (interior
      ? '<div class="ship-deck-equipment">'+equipment+'</div>'+
        '<div class="ship-deck-grid" aria-label="Cargo and passenger grid" style="--deck-rows:'+rows+'">'+(rows?button('Expansion bays','fit-expansion','','','class="ship-deck-cargo-label" title="Compare cargo bays and passenger cabins"'):'<span class="ship-deck-cargo-label">No expansion bays</span>')+grid+'</div>'+
        '<div class="ship-deck-mounts" aria-label="Weapon hardpoints">'+weapons+'</div>'+
        '<div class="ship-engine-sockets" aria-label="Engine block">'+engineSocket+'</div>'
      : '')+'</div>';
}

function carrierMap(hull,fit,exterior){
  const pads=F.modules.hangarSlots(state,fit);
  return hull.launch.map((pt,i)=>{
    const ship=logistics.hulls.find(h=>h?.id===pads[i]);
    const art=ship?'<img src="'+hullSprite(ship.id)+'" alt="" draggable="false">':'';
    const label='Pad '+(i+1)+' · '+(ship?.name||'Empty');
    if(exterior)return ship?'<span class="hangar-point parked" title="'+label+'" style="'+
      shipMountPosition(shipDeckPoint(hull,pt))+'">'+art+'</span>':'';
    return button(art+'<span>'+(i+1)+'</span>','hangar-point',i,'','class="hangar-point" style="'+
      shipMountPosition(shipDeckPoint(hull,pt))+'" aria-pressed="'+(shipBay.pad===i)+'" aria-label="'+label+'" title="'+label+'"');
  }).join('');
}
function carrierLoadout(pads,stats,availability){
  const index=shipBay.pad, target='hangar/'+index, mounted=pads[index];
  const debug=F.debugMode(state), M=F.modules;
  const clear=M.quote(state,{type:'module-unmount',target});
  const selectors=pads.map((id,i)=>{
    const ship=id&&logistics.hulls.find(h=>h?.id===id);
    return button('Pad '+(i+1)+'<strong>'+(ship?.name||'Empty')+'</strong>','hangar-point',i,'','aria-pressed="'+(index===i)+'"');
  }).join('');
  const roles={wasp:'Fast interceptor · Twin pulse arrays',lark:'Long-range support · Rail emitter',
    mule:'Armored escort · Twin pulse arrays',needle:'Shield breaker · Ion lance'};
  const options=logistics.hulls.map((h,tier)=>{
    if(h.sizeClass!==0)return '';
    const fitted=mounted===h.id;
    const quote=M.quote(state,{type:'module-mount',target,tier});
    const stored=state.home?.moduleStock?.['hangar/'+h.id]||0;
    const action=mounted?'Replace':'Fit';
    const cost=debug||fitted?'':stored?stored+' in home storage':materials(quote.cost||h.cost);
    return '<div class="module'+(fitted?' installed':'')+'">'+
      '<img class="fitting-module-art hangar-craft" src="'+hullSprite(h.id)+'" alt="" draggable="false">'+
      '<div class="module-description"><h3>'+h.name+' · '+h.mass+' t</h3><p>'+(roles[h.id]||h.role)+'</p>'+
      (cost?'<p>'+cost+'</p>':'')+shipFitImpact(stats,quote.candidate)+
      reasonText(fitted||quote.error===availability?'':quote.error)+'</div>'+
      (fitted?'<span class="bay-fitted">✓ Fitted</span>':button(action,'module-mount',target,quote.error,
        'data-tier="'+tier+'" aria-label="'+(mounted?'Replace with ':'Fit ')+h.name+' on pad '+(index+1)+'"'))+'</div>';
  }).join('');
  return '<div class="bay-select"><strong>Strike craft · '+pads.filter(Boolean).length+'/'+pads.length+'</strong><span>'+stats.flightMass+' t aboard</span></div>'+
    '<div class="hangar-pads" role="group" aria-label="Launch pads">'+selectors+'</div>'+
    '<div class="bay-select"><span>Pad '+(index+1)+' · '+(mounted?'Launches in combat':'Ready for a tiny ship')+'</span>'+
    (mounted?button('Clear pad','module-unmount',target,clear.error):'')+'</div>'+
    (availability?'<p class="bay-notice">'+availability+'</p>':'')+
    '<div class="bay-options">'+options+'</div>';
}

function deckRefitCandidate(selection,id) {
  const draft=structuredClone(F.modules.assemblyOf(state));
  if(selection==='engine')draft.engine=id;
  else draft.armor={...F.modules.armorOf(draft),[selection.split('/')[1]]:id};
  return draft;
}

function hullArmorControls() {
  const armor=F.modules.armorOf(F.modules.assemblyOf(state));
  return '<h3>Hull armor</h3><div class="slot-picker fit-categories">'+Object.entries(armor).map(([facing,id])=>
    button(armorFacingLabel[facing]+' · '+F.modules.shipParts.armor[id].name,'ship-part-select','armor/'+facing,'',
      'aria-pressed="'+(shipBay.part==='armor/'+facing)+'"')).join('')+'</div>';
}

function deckRefitPanel() {
  const selection=shipBay.part;
  const engine=selection==='engine';
  const facing=selection.split('/')[1];
  const parts=F.modules.shipParts[engine?'engine':'armor'];
  const assembly=F.modules.assemblyOf(state);
  const active=engine?assembly.engine:F.modules.armorOf(assembly)[facing];
  const options=engine?deckEngines:Object.keys(parts);
  const debug=F.debugMode(state);
  const access=debug?'':logistics.dockError(state)||(!logistics.level(state,'shipyard')?'Build a Shipyard first.':state.scoop?'Finish fuel collection before refitting.':'');
  return '<section class="ship-deck-refit"><h3>'+(engine?'Engine block':armorFacingLabel[facing]+' armor')+'</h3><p class="subtle">'+
    (engine?'Change the complete engine block.':'Choose armor for this facing.')+'</p>'+
    options.map((id,index)=>{
      const {mass,hull,thrust,slots}=parts[id];
      const title=parts[id].name;
      const stats=mass+' t · '+(engine?thrust+' thrust':hull+' hull'+(slots?' · +'+(slots*10)+' inventory slots':''));
      const quote=F.modules.refitQuote(state,deckRefitCandidate(selection,id));
      const fee=debug?0:FrontierPorts.refitLabor(state);
      const reason=id===active?'Already fitted.':access||quote.error||(FrontierPorts.wallet(state)<fee?'Requires '+formatMorrows(fee)+' for labor.':'');
      const art=engine?fittingModuleArt('engine',index):'<span class="ship-armor-plate '+id+'" aria-hidden="true"></span>';
      return '<div class="module">'+art+'<div class="module-description"><h3>'+title+'</h3><p>'+stats+'</p>'+
        (id===active||quote.error||debug?'':'<p>'+(quote.cost.some(Boolean)?materials(quote.cost)+' · ':'')+formatMorrows(fee)+' labor</p>')+
        reasonText(id===active||access?'':reason)+'</div>'+button(id===active?'Fitted':'Refit','ship-part-fit',id,reason)+'</div>';
    }).join('')+'</section>';
}

async function moveFittingModule(from,to) {
  const previous=fitCell;
  fitCell=to;
  if(!await change({type:'module-move',target:from+'/'+to})){
    fitCell=previous;
    return;
  }
  document.querySelector('#ship .fit-cell[data-value="'+to+'"]')?.focus({preventScroll:true});
}

function fittingTileCell(tile,x) {
  const start=Number(tile.dataset.value);
  const span=Number(tile.dataset.span);
  if(!F.debugMode(state)||span<=1||!Number.isFinite(x))return start;
  const rect=tile.getBoundingClientRect();
  return start+Math.max(0,Math.min(span-1,Math.floor((x-rect.left)*span/rect.width)));
}

function wireShipDeck() {
  const grid=$('ship');
  if(!grid)return;
  const picker=$('bay-category');
  if(picker)picker.onchange=()=>{
    chooseShipCategory(picker.value);
    $('bay-category')?.focus({preventScroll:true});
  };
  const frame=$('bay-frame');
  if(frame)frame.onchange=async()=>{
    const tier=Number(frame.value);
    frame.disabled=true;
    if(await change({type:'base-debug-ship',tier})){
      shipBay.part=null;slot='drive';fitCell=F.modules.equipmentBays(state)[0].start;fitPoint=0;moving=null;
    }
    renderShip();
  };
  const canvas=grid.querySelector('.cutaway-model');
  if(canvas){
    WatchUI.mount(grid,canvas);
  }
  let source=null;
  const cell=event=>event.target.closest('.fit-cell');
  const target=event=>source===null||!cell(event)?null:source+'/'+fittingTileCell(cell(event),event.clientX);
  grid.ondragstart=event=>{
    const tile=cell(event);
    if(!tile?.draggable||!event.dataTransfer){event.preventDefault();return;}
    source=Number(tile.dataset.moduleOrigin??tile.dataset.value);
    event.dataTransfer.setData('text/plain',String(source));
    event.dataTransfer.effectAllowed='move';
  };
  grid.ondragover=event=>{
    const move=target(event);
    if(move===null||F.modules.quote(state,{type:'module-move',target:move}).error)return;
    event.preventDefault();
    event.dataTransfer.dropEffect='move';
  };
  grid.ondrop=async event=>{
    const move=target(event);
    source=null;
    if(move===null)return;
    event.preventDefault();
    if(F.modules.quote(state,{type:'module-move',target:move}).error)return;
    const [from,to]=move.split('/').map(Number);
    await moveFittingModule(from,to);
  };
  grid.ondragend=()=>{source=null;};
}

function shipBayStatus() {
  if (state.battle) return ['alert', 'Engaged in combat'];
  if (state.scoop) return ['busy', 'Collecting fuel at ' + state.scoop.name];
  if (logistics.docked(state)) return ['home', 'Landed at ' + state.home.planet + ' · refuel and refit available'];
  if (state.clan?.base && FrontierClan.landed(state, state.clan.base)) return ['home', 'Landed at the ' + state.clan.name + ' clan base · free refuel'];
  if (state.portDock) return ['home', 'Docked at port'];
  if (state.home && state.location === state.home.system) return ['flight', 'In orbit over homebase'];
  return ['flight', 'In flight' + (state.home ? ' · homebase on remote command' : '')];
}
function shipBayMeter(label, value, max, tone, note) {
  const pct = max ? Math.max(0, Math.min(100, value / max * 100)) : 0;
  return '<div class="bay-meter ' + tone + '"><div><span>' + label + '</span><strong>' + value + ' / ' + max + '</strong></div>' +
    '<div class="bay-bar" role="meter" aria-label="' + label + '" aria-valuemin="0" aria-valuemax="' + max + '" aria-valuenow="' + value + '"><i style="width:' + pct + '%"></i></div>' +
    (note ? '<small>' + note + '</small>' : '') + '</div>';
}
function shipBayHead(name, stats) {
  const M = F.modules, frame = logistics.hulls[state.hull ?? 0], paint = M.paintOf(state), [tone, text] = shipBayStatus();
  const title = shipBay.renaming
    ? '<form class="bay-rename" data-ship-rename><input id="ship-name-input" aria-label="Ship name" maxlength="24" autocomplete="off" value="' + name + '">' +
      '<button type="submit">Save</button>' + button('Cancel', 'ship-rename-cancel', '', '', 'type="button"') + '</form>'
    : '<h2>' + name + (paint.registry ? ' <span class="bay-registry">' + paint.registry + '</span>' : '') +
      ' ' + button('✎', 'ship-rename-open', '', '', 'class="bay-rename-open" aria-label="Rename ship" title="Rename ship"') + '</h2>';
  return '<header class="bay-head"><div><div class="eyebrow">' + frame.className + ' frame · ' + frame.role + ' · ' + frame.maker + '</div>' + title + '</div>' +
    '<span class="bay-status ' + tone + '">' + text + '</span></header>';
}
function shipFitImpact(current,candidate){
  if(!candidate)return '';
  const next=F.modules.stats(state,candidate);
  const changes=[['range','Range',' ly'],['supply','Supply',''],['draw','Power use',''],['shield','Shield',''],
    ['fuel','Tank',''],['people','Seats',''],['slots','Slots',''],['mass','Mass',' t']].flatMap(([key,label,unit])=>{
      const from=current[key],to=next[key];
      if(!Number.isFinite(from)||!Number.isFinite(to)||from===to)return [];
      const loss=['draw','mass'].includes(key)?to>from:to<from;
      return ['<span'+(loss?' class="loss"':'')+'>'+label+' '+from+' → '+to+unit+'</span>'];
    });
  return changes.length?'<p class="bay-impact">'+changes.join('')+'</p>':'';
}
function shipInstruments(stats){
  return '<div class="bay-meters">'+
    shipBayMeter('Hull',state.hullHP,stats.hull,state.hullHP<stats.hull*.4?'bad':'hull')+
    shipBayMeter('Fuel',state.fuel,stats.fuel,state.fuel<stats.fuel*.25?'bad':'fuel')+
    shipBayMeter('Power',stats.draw,stats.supply,stats.draw>stats.supply?'bad':'power')+'</div>';
}
function shipBayStats(stats) {
  const grid = [['Thrust',stats.thrust??'–'],['Agility',stats.agility??'–'],['Route yield',(stats.efficiency??1)+'×'],
    ['Cargo mass',stats.cargoMass+' t'],['Bay mass',stats.bayMass+' t'],['Inventory slots',logistics.occupied(state)+' / '+stats.slots]];
  if(stats.mining>1)grid.push(['Mining rate','+'+Math.round((stats.mining-1)*100)+'%']);
  const shape=F.modules.hullSpec(state);
  if(shape.freighter)grid.push(['Handling mass',Math.round(stats.driveMass)+' t']);
  if(shape.flightCycle)grid.push(['Flight deck speed',Math.round(shape.flightCycle*100)+'%']);
  if(stats.boostRange)grid.push(['Drive stack','+'+stats.boostRange+' ly']);
  const capacity=F.modules.magazines(state),held=F.modules.ammoOf(state);
  for(const [type,label] of [['Kinetic','Rail slugs'],['Missile','Missiles']])
    if(capacity[type])grid.push([label,held[type]+' / '+capacity[type]]);
  return '<dl class="bay-stats">' + grid.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
}
// Weapon points mount on the ship's turret hardpoints (alternating), so name where each one sits.
function shipBayMount(point) {
  const pads=fittingHullArt(state)?.shoulders||[], [x,y]=pads[point]||[0,0];
  if(pads.length===1)return Math.abs(x-.5)<.1?'Spine mount':x<.5?'Port mount':'Starboard mount';
  if(pads.length===2)return Math.abs(x-.5)<.1?(point?'Aft spine mount':'Forward spine mount'):point===0?'Port shoulder':'Starboard shoulder';
  const side=pads.filter(pad=>(pad[0]<.5)===(x<.5)).sort((a,b)=>a[1]-b[1]), place=side.findIndex(pad=>pad[1]===y);
  return (x<.5?'Port ':'Starboard ')+(side.length===1?'mount':place===0?'forward':place===side.length-1?'aft':side.length===3?'midships':'midships '+place);
}
// What the hull is built around: its rooms, and who has to sit in them.
function shipRooms(hull) {
  if(!hull?.rooms?.length)return '';
  const seats=hull.stations||{}, name=role=>role==='pilot'?'Pilot':globalThis.FrontierCrew?.ROLES[role]?.name||role;
  const list=roles=>Object.entries(roles||{}).map(([role,count])=>name(role)+(count>1?' ×'+count:'')).join(', ');
  return '<h3>Rooms</h3><ul class="ship-rooms">'+DeckPlans.directory(hull).map(({room,name})=>
    '<li><button type="button" data-watch="room" data-room="'+portEscape(room.title)+'">'+portEscape(room.title)+
    '<small>'+portEscape(name)+' deck</small></button></li>').join('')+'</ul>'+
    '<dl class="bay-stats ship-stations"><div><dt>Included crew</dt><dd>'+(list(seats.required)||'Pilot only')+'</dd></div>'+
    '<div><dt>Optional berths</dt><dd>'+(hull.crew.max-hull.crew.required)+'</dd></div>'+
    (hull.hangar?'<div><dt>Hangar</dt><dd>'+F.modules.hangarSlots(state).filter(Boolean).length+'/'+hull.hangar+' pads occupied</dd></div>':'')+'</dl>';
}
function shipBayAction(action,value) {
  if(action==='ship-deck'&&['interior','decks','exterior'].includes(value)){
    if(value!=='decks')WatchUI.reset();
    shipBay.deck=value;
    renderShip();
    document.querySelector('.ship-deck-switch [aria-pressed=true]')?.focus({preventScroll:true});
    return;
  }
  if(action==='ship-part-select'){
    if(value==='engine'&&logistics.hulls[state.hull??0]?.fixedEngine)return;
    shipBay.panel='fitting';
    shipBay.part=value;
    moving=null;
    renderShip();
    document.querySelector('[data-action=ship-part-select][aria-pressed=true]')?.focus({preventScroll:true});
    return;
  }
  if(action==='ship-part-fit'&&shipBay.part){
    change({type:'base-refit',assembly:deckRefitCandidate(shipBay.part,value)});
    return;
  }
  if(action==='ship-rename-open'||action==='ship-rename-cancel'){
    shipBay.renaming=action==='ship-rename-open';
    renderShip();
    if(shipBay.renaming){const input=$('ship-name-input');input?.focus();input?.select();}
    return;
  }
}

async function shipRenameSubmit() {
  const name=$('ship-name-input')?.value.trim()??'';
  if(!name||name===shipDisplayName()){shipBay.renaming=false;renderShip();return;}
  if(await change({type:'ship-rename',name})){shipBay.renaming=false;renderShip();}
}

document.addEventListener('submit',event=>{
  if(!event.target.matches?.('[data-ship-rename]'))return;
  event.preventDefault();
  shipRenameSubmit();
});
