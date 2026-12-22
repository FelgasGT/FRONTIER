'use strict';
// Ship bay: the active ship from above with its sections, systems and module rows. Rendered by renderShip() in app.js.

const shipBay = { deck: 'interior', panel: 'fitting', part: null, renaming: false };
const moduleArtCells = {
  drive:[0,1,2,3], power:[4,5,6], cargo:[7], scoop:[8,9,10], passenger:[11], shield:[12,13], survey:[14,15],
};
const armorFacingLabel={front:'Front',left:'Left',right:'Right',rear:'Back'};
const equipmentLabels={drive:'Jump drive',power:'Power',scoop:'Scoop',shield:'Shield',survey:'Survey',countermeasure:'Countermeasures'};
const pathfinderHulls={ion:'fitting-pathfinder-relief.webp',racer:'fitting-pathfinder-racer.webp',heavy:'fitting-pathfinder-heavy.webp'};
const deckEngines = ['ion','racer','heavy'];
const hullEngineArt={ion:'standard',racer:'compact',heavy:'heavy'};
const fittedHullGeometry={
  vanguard:{shoulders:[[.32,.333],[.68,.333]],underslung:[[.5,.056]],thrusters:[.32,.68],nozzleY:{ion:.936,racer:.855,heavy:.925},length:137},
  'bulk-hauler':{shoulders:[[.27,.152],[.73,.152]],underslung:[[.5,.052]],thrusters:[.27,.42,.58,.73],nozzleY:{ion:.968,racer:.889,heavy:.976},length:172},
  bastion:{shoulders:[[.31,.255],[.69,.255]],underslung:[[.402,.058],[.598,.058]],thrusters:[.33,.5,.67],nozzleY:{ion:.964,racer:.885,heavy:.977},length:169},
  // One fixed engine cluster, so one image. 3.83 Bastion lengths, six turret sockets.
  supercarrier:{src:'fitting-supercarrier.webp',shoulders:[[.298,.189],[.701,.189],[.127,.303],[.859,.303],[.127,.628],[.859,.628]],underslung:[],
    thrusters:[.259,.405,.552,.718],nozzleY:{ion:.944,racer:.944,heavy:.944},length:648},
};
function fittingHullArt(subject) {
  const id=F.logistics.hulls[subject.hull??0].id;
  const engine=F.modules.assemblyOf(subject).engine;
  const geometry=fittedHullGeometry[id];
  if(!geometry)return null;
  return {...geometry,id,src:geometry.src||'fitting-'+id+'-'+hullEngineArt[engine]+'.webp',
    nozzles:geometry.thrusters.map(x=>[x,geometry.nozzleY[engine]]),flame:'#66beff'};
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

function shipOverheadArt(subject) {
  const ship=subject??state;
  return fittingHullArt(ship)?.src||pathfinderHulls[F.modules.assemblyOf(ship).engine]||pathfinderHulls.ion;
}

function shipDisplayName() {
  return state.home?.ships?.find(ship=>ship.id===state.activeShip)?.name||state.shipName||logistics.hulls[state.hull??0]?.name||'Ship';
}

function chooseShipCategory(value){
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
      }else if(fitCell>=M.cells||!F.debugMode(state)){
        const positions=Array.from({length:M.stats(state).cells},(_,i)=>i);
        const open=positions.find(i=>!occupied.has(i)&&i%4<3&&!occupied.has(i+1))??positions.find(i=>!occupied.has(i));
        if(fitCell>=M.cells||!layout.grid.some(item=>item.kind===slot&&M.covered(item).includes(fitCell)))fitCell=open??0;
      }
    }
    renderShip();
}

function shipDeckMode() {
  return shipBay.deck==='exterior'?'exterior':'interior';
}

function shipDeckSwitch() {
  return '<div class="ship-deck-switch" role="group" aria-label="Ship view">'+
    [['interior','Interior'],['exterior','Exterior']].map(([mode,label])=>
      button(label,'ship-deck',mode,'','aria-pressed="'+(shipDeckMode()===mode)+'"')).join('')+'</div>';
}

function shipDeck(grid,rows,weapons,fit,equipment) {
  const assembly=F.modules.assemblyOf(state);
  const scanner=fit.grid.find(item=>item.kind==='survey');
  const engine=deckEngines.indexOf(assembly.engine);
  const interior=shipDeckMode()==='interior';
  const hull=fittingHullArt(state);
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
  const exteriorMount=(kind,tier,point)=>'<span class="ship-exterior-weapon '+(kind==='largeWeapon'?'underslung':'')+'"'+(point?' style="'+shipMountPosition(point)+'"':'')+'>'+(tier===null?'':fittingModuleArt(kind,tier))+'</span>';
  const underslung=hull?F.modules.largeWeaponSlots(state,fit).map((tier,point)=>exteriorMount('largeWeapon',tier,hull.underslung[point])).join(''):'';
  return '<div class="ship-deck"'+(hull?' data-frame="'+hull.id+'"':'')+' data-deck="'+shipDeckMode()+'">'+underslung+'<img class="ship-deck-hull" src="'+shipOverheadArt(state)+'" alt="'+portEscape(shipDisplayName())+' viewed from above" draggable="false">'+
    antennae+
    '<div class="ship-exterior-weapons">'+fit.weapons.map((tier,point)=>exteriorMount('weapon',tier,hull?.shoulders[point])).join('')+'</div>'+
    (interior?armorSlots:'')+
    (interior
      ? '<div class="ship-deck-equipment">'+equipment+'</div>'+
        '<div class="ship-deck-grid" aria-label="Cargo and passenger grid" style="--deck-rows:'+rows+'"><span class="ship-deck-cargo-label">Cargo space</span>'+grid+'</div>'+
        '<div class="ship-deck-mounts" aria-label="Weapon hardpoints">'+weapons+'</div>'+
        '<div class="ship-engine-sockets" aria-label="Engine block">'+engineSocket+'</div>'
      : '')+'</div>';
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
  return '<header class="bay-head"><div><div class="eyebrow">' + ['Small','Medium','Large'][frame.sizeClass-1] + ' frame · ' + frame.role + '</div>' + title + '</div>' +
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
  if(stats.boostRange)grid.push(['Drive stack','+'+stats.boostRange+' ly']);
  const capacity=F.modules.magazines(state),held=F.modules.ammoOf(state);
  for(const [type,label] of [['Kinetic','Rail slugs'],['Missile','Missiles']])
    if(capacity[type])grid.push([label,held[type]+' / '+capacity[type]]);
  return '<dl class="bay-stats">' + grid.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
}
// Weapon points mount on the ship's turret hardpoints (alternating), so name where each one sits.
function shipBayMount(point) {
  return point===0?'Port shoulder':'Starboard shoulder';
}
function shipBayAction(action,value) {
  if(action==='ship-deck'&&['interior','exterior'].includes(value)){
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
