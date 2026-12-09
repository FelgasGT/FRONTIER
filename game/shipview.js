'use strict';
// Ship bay: the active ship from above with its sections, systems and module rows. Rendered by renderShip() in app.js.

const shipBay = { deck: 'interior', part: null, renaming: false };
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
};
function fittingHullArt(subject) {
  const id=F.logistics.hulls[subject.hull??0].id;
  const engine=F.modules.assemblyOf(subject).engine;
  const geometry=fittedHullGeometry[id];
  if(!geometry)return null;
  return {...geometry,id,src:'fitting-'+id+'-'+hullEngineArt[engine]+'.webp',
    nozzles:geometry.thrusters.map(x=>[x,geometry.nozzleY[engine]]),flame:'#66beff'};
}
function shipMountPosition(point) {
  return '--mount-x:'+point[0]*100+'%;--mount-y:'+point[1]*100+'%';
}

function fittingModuleArt(kind,tier) {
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

const fittingPreviews = {
  survey: {
    name: 'Prospector',
    description: 'Mining survey bay that scans individual rocks and reveals the minerals inside before you extract them.',
    icon: '<path d="M22 30h20l5 8v13l-6 5H23l-6-5V38z" fill="#394951" stroke="#8b9b9e" stroke-width="2"/>'+
      '<path d="M23 39h18v10H23z" fill="#11222b" stroke="#5d7780"/>'+
      '<path d="M26 46l3-4 3 2 4-4 2 4" fill="none" stroke="#74e8c5" stroke-width="2"/>'+
      '<path d="M15 17l26-5c0 11-7 19-16 20-5-2-8-7-10-15z" fill="#738991" stroke="#b6cecf" stroke-width="2"/>'+
      '<path d="M20 22l20-8m-9 13 9-13" fill="none" stroke="#374b55" stroke-width="2"/>'+
      '<path d="M45 8c5 2 8 5 10 10m-9-3c2 1 4 3 5 5" fill="none" stroke="#74e8c5" stroke-width="2" stroke-linecap="round"/>',
  },
  largeWeapon: {
    name: 'Seismic Charge',
    description: 'Large mining hardpoint designed to fracture dense asteroids and open hard rock deposits. It could also double as a short-range breaching weapon.',
    icon: '<path d="M14 37 31 16l17 14-17 21-12 3-10-8z" fill="#35414b" stroke="#87969c" stroke-width="2"/>'+
      '<path d="M30 22l7-10 5-2 12 10v5l-8 9z" fill="#98704d" stroke="#d4ae7c" stroke-width="2"/>'+
      '<path d="M40 11l-2 5 13 11m-17-5 12 10m-27 4 13 10" fill="none" stroke="#473727" stroke-width="2"/>'+
      '<path d="M21 34l3-4 13 11-3 4z" fill="#e1ae55"/>'+
      '<path d="M12 43l9 8m-11-3 8 7" fill="none" stroke="#a9bec3" stroke-width="2"/>'+
      '<path d="M53 8l-1 5m6 0-5 3" fill="none" stroke="#ffce76" stroke-width="2" stroke-linecap="round"/>',
  },
};

function fittingPreview(kind) {
  const preview=fittingPreviews[kind];
  if(!preview)return '';
  return '<div class="module"><svg class="fitting-module-art fitting-preview-icon" viewBox="0 0 64 64" aria-hidden="true">'+
    preview.icon+'</svg><div class="module-description"><h3>'+preview.name+'</h3><p>'+
    preview.description+'</p><p>Preview · fitting unavailable</p></div></div>';
}

function shipOverheadArt(subject) {
  const ship=subject??state;
  return fittingHullArt(ship)?.src||pathfinderHulls[F.modules.assemblyOf(ship).engine]||pathfinderHulls.ion;
}

function shipDisplayName() {
  return state.home?.ships?.find(ship=>ship.id===state.activeShip)?.name||state.shipName||logistics.hulls[state.hull??0]?.name||'Ship';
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
  const engineSocket=button(engineArt+'<span class="ship-mount-label">'+engineName+'</span>','ship-part-select','engine','',
    'aria-pressed="'+(shipBay.part==='engine')+'" aria-label="Engine socket · '+engineName+'" title="'+engineName+'"');
  const antennae=scanner?'<div class="ship-antenna-farms survey-'+scanner.tier+'" aria-hidden="true"><i></i><i></i></div>':'';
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
      const stats=mass+' t · '+(engine?thrust+' thrust':hull+' hull'+(slots?' · +'+slots+' item slot':''));
      const quote=F.modules.refitQuote(state,deckRefitCandidate(selection,id));
      const fee=debug?0:FrontierPorts.refitLabor(state);
      const reason=id===active?'Already fitted.':access||quote.error||(FrontierPorts.wallet(state)<fee?'Requires '+formatMorrows(fee)+' for labor.':'');
      const art=engine?fittingModuleArt('engine',index):'<span class="ship-armor-plate '+id+'" aria-hidden="true"></span>';
      return '<div class="module">'+art+'<div class="module-description"><h3>'+title+'</h3><p>'+stats+'</p>'+
        (id===active||quote.error||debug?'':'<p>'+(quote.cost.some(Boolean)?materials(quote.cost)+' · ':'')+formatMorrows(fee)+' labor</p>')+
        reasonText(reason)+'</div>'+button(id===active?'Fitted':'Refit','ship-part-fit',id,reason)+'</div>';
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
      ' ' + button('Rename', 'ship-rename-open', '', '', 'class="bay-rename-open"') + '</h2>';
  return '<header class="bay-head"><div><div class="eyebrow">' + ['Small','Medium','Large'][frame.sizeClass-1] + ' frame · ' + frame.role + '</div>' + title + '</div>' +
    '<span class="bay-status ' + tone + '">' + text + '</span></header>';
}
function shipBayStats(stats) {
  const fuelNote = state.fuel < stats.fuel ? (logistics.docked(state) ? 'Refuel on the pad' : 'Refuel at homebase or a port') : 'Tank full';
  const hullNote = state.hullHP < stats.hull ? (logistics.docked(state) ? 'Repair on the pad' : 'Repair at homebase or a port') : 'Hull intact';
  const grid = [['Jump range', stats.range + ' ly'], ['Mass', (stats.mass ?? '–') + ' t'], ['Thrust', stats.thrust ?? '–'],
    ['Agility', stats.agility ?? '–'], ['Shield', stats.shield || 'None'], ['Item slots', logistics.occupied(state) + ' / ' + stats.slots],
    ['Cargo mass', stats.cargoMass + ' t'], ['Bay mass', stats.bayMass + ' t'], ['Route yield', (stats.efficiency ?? 1) + '×'], ['Seats', F.peopleAboard(state) + ' / ' + stats.people]];
  if(stats.boostRange)grid.push(['Drive stack','+'+stats.boostRange+' ly']);
  const capacity=F.modules.magazines(state),held=F.modules.ammoOf(state);
  for(const [type,label] of [['Kinetic','Rail slugs'],['Missile','Missiles']])
    if(capacity[type])grid.push([label,held[type]+' / '+capacity[type]]);
  return '<div class="bay-meters">' + shipBayMeter('Hull', state.hullHP, stats.hull, state.hullHP < stats.hull * .4 ? 'bad' : 'hull', hullNote) +
    shipBayMeter('Fuel', state.fuel, stats.fuel, state.fuel < stats.fuel * .25 ? 'bad' : 'fuel', fuelNote) +
    shipBayMeter('Power', stats.draw, stats.supply, stats.draw > stats.supply ? 'bad' : 'power', stats.supply - stats.draw + ' spare') + '</div>' +
    '<dl class="bay-stats">' + grid.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
}
// Weapon points mount on the ship's turret hardpoints (alternating), so name where each one sits.
function shipBayMount(point) {
  return point===0?'Port shoulder':'Starboard shoulder';
}
function shipBayAction(action,value) {
  if(action==='ship-deck'&&['interior','exterior'].includes(value)){
    shipBay.deck=value;
    shipBay.part=null;
    renderShip();
    document.querySelector('.ship-deck-switch [aria-pressed=true]')?.focus({preventScroll:true});
    return;
  }
  if(action==='ship-part-select'){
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
