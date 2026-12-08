'use strict';
// Ship bay: the active ship in 3D with its sections, systems and module rows. Rendered by renderShip() in app.js.

const shipBay = { viewer: null, explode: false, camera: null, deck: 'interior', part: null };
const moduleArtCells = {
  drive:[0,1,2,3], power:[4,5,6], cargo:[7], scoop:[8,9,10], passenger:[11], shield:[12,13], survey:[14,15],
};
const armorFacingLabel={front:'Front',left:'Left',right:'Right',rear:'Back'};
const deckEngines = ['ion','racer','heavy'];

function fittingModuleArt(kind,tier) {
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

function shipDeckMode() {
  return (state.hull??0)===0?shipBay.deck:'assembly';
}

function shipDeckSwitch() {
  if((state.hull??0)!==0)return '';
  return '<div class="ship-deck-switch" role="group" aria-label="Ship view">'+
    [['interior','Interior'],['exterior','Exterior'],['assembly','3D Assembly']].map(([mode,label])=>
      button(label,'ship-deck',mode,'','aria-pressed="'+(shipDeckMode()===mode)+'"')).join('')+'</div>';
}

function shipDeck(grid,rows,weapons,fit) {
  const assembly=F.modules.assemblyOf(state);
  const scanner=fit.grid.find(item=>item.kind==='survey');
  const shield=fit.grid.find(item=>item.kind==='shield');
  const engine=deckEngines.indexOf(assembly.engine);
  const interior=shipDeckMode()==='interior';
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
  const engineSocket=side=>button(engineArt,'ship-part-select','engine','',
    'aria-pressed="'+(shipBay.part==='engine')+'" aria-label="'+side+' engine socket" title="'+F.modules.shipParts.engine[assembly.engine].name+'"');
  return '<div class="ship-deck'+(engine>0?' ship-deck-custom-engines':'')+'"><img class="ship-deck-hull" src="fitting-pathfinder-relief.webp" alt="Pathfinder viewed from above" draggable="false">'+
    armorSlots+
    (engine>0?'<div class="ship-exterior-engines engine-'+engine+'">'+engineArt+engineArt+'</div>':'')+
    (interior
      ? '<div class="ship-deck-grid" aria-label="Core module grid" style="--deck-rows:'+rows+'">'+grid+'</div>'+
        '<div class="ship-deck-mounts" aria-label="Weapon hardpoints">'+weapons+'</div>'+
        '<div class="ship-shield-socket">'+button(shield?fittingModuleArt('shield',shield.tier):'<span aria-hidden="true">◇</span>',
          'ship-shield','','','title="Shield generator fitting" aria-label="Shield generator" aria-pressed="'+(slot==='shield'&&!shipBay.part)+'"')+'</div>'+
        '<div class="ship-engine-sockets" aria-label="Linked engine sockets">'+engineSocket('Port')+engineSocket('Starboard')+'</div>'
      : (scanner?'<div class="ship-exterior-scanner scanner-'+scanner.tier+'">'+fittingModuleArt('survey',scanner.tier)+'</div>':'')+
        '<div class="ship-exterior-weapons">'+fit.weapons.map(tier=>'<span class="ship-exterior-weapon">'+
          (tier===null?'':fittingModuleArt('weapon',tier))+'</span>').join('')+'</div>')+'</div>';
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
  const access=logistics.dockError(state)||(!logistics.level(state,'shipyard')?'Build a Shipyard first.':state.scoop?'Finish fuel collection before refitting.':'');
  return '<section class="ship-deck-refit"><h3>'+(engine?'Linked engine sockets':armorFacingLabel[facing]+' armor')+'</h3><p class="subtle">'+
    (engine?'One engine block powers both nacelles.':'Choose armor for this facing.')+'</p>'+
    options.map((id,index)=>{
      const {mass,hull,thrust,slots}=parts[id];
      const title=parts[id].name;
      const stats=mass+' t · '+(engine?thrust+' thrust':hull+' hull'+(slots?' · +'+slots+' item slot':''));
      const quote=F.modules.refitQuote(state,deckRefitCandidate(selection,id));
      const fee=FrontierPorts.refitLabor(state);
      const reason=id===active?'Already fitted.':access||quote.error||(FrontierPorts.wallet(state)<fee?'Requires '+formatMorrows(fee)+' for labor.':'');
      const art=engine?fittingModuleArt('engine',index):'<span class="ship-armor-plate '+id+'" aria-hidden="true"></span>';
      return '<div class="module">'+art+'<div class="module-description"><h3>'+title+'</h3><p>'+stats+'</p>'+
        (id===active?'':quote.error?'':'<p>'+(quote.cost.some(Boolean)?materials(quote.cost)+' · ':'')+formatMorrows(fee)+' labor</p>')+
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
  document.querySelector('.ship-deck-grid [data-value="'+to+'"]')?.focus({preventScroll:true});
}

function fittingTileCell(tile,x) {
  const start=Number(tile.dataset.value);
  const span=Number(tile.dataset.span);
  if(!F.debugMode(state)||span<=1||!Number.isFinite(x))return start;
  const rect=tile.getBoundingClientRect();
  return start+Math.max(0,Math.min(span-1,Math.floor((x-rect.left)*span/rect.width)));
}

function wireShipDeck() {
  const grid=document.querySelector('.ship-deck-grid');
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
function shipBayRowName(index) {
  const M = F.modules, seg = M.assemblyOf(state).spine[index], P = M.shipParts;
  if (!seg) return 'Row ' + (index + 1);
  return [P.spine[seg.part]?.name, seg.radial !== 'none' ? P.radial[seg.radial]?.name : '', seg.hardpoint !== 'none' ? P.hardpoint[seg.hardpoint]?.name : ''].filter(Boolean).join(' · ');
}
function shipBayMeter(label, value, max, tone, note) {
  const pct = max ? Math.max(0, Math.min(100, value / max * 100)) : 0;
  return '<div class="bay-meter ' + tone + '"><div><span>' + label + '</span><strong>' + value + ' / ' + max + '</strong></div>' +
    '<div class="bay-bar" role="meter" aria-label="' + label + '" aria-valuemin="0" aria-valuemax="' + max + '" aria-valuenow="' + value + '"><i style="width:' + pct + '%"></i></div>' +
    (note ? '<small>' + note + '</small>' : '') + '</div>';
}
function shipBayHead(name, stats) {
  const M = F.modules, frame = logistics.hulls[state.hull ?? 0], paint = M.paintOf(state), [tone, text] = shipBayStatus();
  return '<header class="bay-head"><div><div class="eyebrow">' + ['Small','Medium','Large'][frame.sizeClass-1] + ' frame · ' + frame.role + '</div><h2>' + name +
    (paint.registry ? ' <span class="bay-registry">' + paint.registry + '</span>' : '') + '</h2></div>' +
    '<span class="bay-status ' + tone + '">' + text + '</span></header>';
}
function shipBayStats(stats) {
  const fuelNote = state.fuel < stats.fuel ? (logistics.docked(state) ? 'Refuel on the pad' : 'Refuel at homebase or a port') : 'Tank full';
  const hullNote = state.hullHP < stats.hull ? (logistics.docked(state) ? 'Repair on the pad' : 'Repair at homebase or a port') : 'Hull intact';
  const grid = [['Jump range', stats.range + ' ly'], ['Mass', (stats.mass ?? '–') + ' t'], ['Thrust', stats.thrust ?? '–'],
    ['Agility', stats.agility ?? '–'], ['Shield', stats.shield || 'None'], ['Item slots', logistics.occupied(state) + ' / ' + stats.slots],
    ['Route yield', (stats.efficiency ?? 1) + '×'], ['Seats', F.peopleAboard(state) + ' / ' + stats.people]];
  return '<div class="bay-meters">' + shipBayMeter('Hull', state.hullHP, stats.hull, state.hullHP < stats.hull * .4 ? 'bad' : 'hull', hullNote) +
    shipBayMeter('Fuel', state.fuel, stats.fuel, state.fuel < stats.fuel * .25 ? 'bad' : 'fuel', fuelNote) +
    shipBayMeter('Power', stats.draw, stats.supply, stats.draw > stats.supply ? 'bad' : 'power', stats.supply - stats.draw + ' spare') + '</div>' +
    '<dl class="bay-stats">' + grid.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
}
// Section list: bow, segments, engine, read from the bow forward like a spec sheet.
function shipBaySections() {
  const M = F.modules, a = M.assemblyOf(state), P = M.shipParts;
  const row = (label, part, detail) => '<li><span>' + label + '</span><b>' + part + '</b>' + (detail ? '<small>' + detail + '</small>' : '') + '</li>';
  return '<h3>Sections</h3><ol class="bay-sections">' + row('Bow', P.bow[a.bow]?.name || a.bow, P.bow[a.bow]?.info) +
    a.spine.map((seg, i) => row('Row ' + (i + 1), shipBayRowName(i), rowModules(i))).join('') +
    row('Engine', P.engine[a.engine]?.name || a.engine, P.engine[a.engine]?.info) + '</ol>';
}
// Weapon points mount on the ship's turret hardpoints (alternating), so name where each one sits.
function shipBayMount(point) {
  const a = F.modules.assemblyOf(state);
  const rows = a.spine.map((seg, i) => seg.hardpoint === 'turret' && i % 2 === point ? i + 1 : null).filter(Boolean);
  return rows.length ? 'Turret on row ' + rows.join(', ') : 'Internal mount';
}
function shipBayDamage(stats) {
  const hurt = stats.hull ? 1 - state.hullHP / stats.hull : 0;
  if (hurt < .05) return null;
  const sections = F.modules.assemblyOf(state).spine.flatMap((_, i) => ['spine:' + i, 'radial:' + i, 'hardpoint:' + i]).concat(['bow', 'engine']);
  return Object.fromEntries(sections.map(id => [id, hurt * .7]));
}
function mountShipBay(stats) {
  const canvas = $('ship-3d');
  const old = shipBay.viewer;
  if (!canvas || !globalThis.ShipMesh) {
    if(old){
      shipBay.camera={yaw:old.yaw,pitch:old.pitch,zoom:old.zoom};
      old.destroy();
      shipBay.viewer=null;
    }
    return;
  }
  if (old?.canvas !== canvas) {
    if (old) { shipBay.camera = { yaw: old.yaw, pitch: old.pitch, zoom: old.zoom }; old.destroy(); }
    shipBay.viewer = ShipMesh.viewer(canvas, { onPick: shipBayPick });
    if (shipBay.camera) Object.assign(shipBay.viewer, shipBay.camera);
    shipBay.viewer.explode = shipBay.viewer.explodeTarget = shipBay.explode ? 1 : 0;
  }
  const labels = Object.fromEntries(F.modules.assemblyOf(state).spine.map((_, i) => ['spine:' + i, 'Row ' + (i + 1)]));
  shipBay.viewer.set(F.modules.assemblyOf(state), F.modules.paintOf(state), { weapons: hangarWeapons(), labels, damage: shipBayDamage(stats) });
  shipBay.viewer.start();
}
// Clicking the model jumps the fitting panel to that part of the ship.
function shipBayPick(id) {
  if (!id) return;
  const [kind, index] = id.split(':');
  if (kind === 'hardpoint') {
    const seg = F.modules.assemblyOf(state).spine[Number(index)];
    if (seg?.hardpoint === 'turret') { fitPoint = Number(index) % 2; slot = 'weapon'; moving = null; renderShip(); return; }
  }
  if (kind === 'spine' || kind === 'radial' || kind === 'hardpoint') {
    fitCell = Number(index) * 4;
    const item = F.modules.layout(state).grid.find(m => F.modules.covered(m).includes(fitCell));
    if (item && moving === null) slot = item.kind;
    else if (!item && slot === 'weapon') slot = 'cargo';
    renderShip();
    document.querySelector('[data-action=fit-select][data-value="' + fitCell + '"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}
function shipBayAction(action,value) {
  if(action==='ship-deck'&&['interior','exterior','assembly'].includes(value)){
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
  if(action==='ship-shield'){
    const M=F.modules, fit=M.layout(state);
    const mounted=fit.grid.find(item=>item.kind==='shield');
    const used=new Set(fit.grid.flatMap(M.covered));
    const open=Array.from({length:M.stats(state).cells},(_,index)=>index).find(index=>!used.has(index));
    shipBay.part=null;
    moving=null;
    fitCell=mounted?.at??open??fitCell;
    slot='shield';
    renderShip();
    document.querySelector('[data-action=ship-shield]')?.focus({preventScroll:true});
    return;
  }
  if (action === 'ship-explode') {
    shipBay.explode = !shipBay.explode;
    shipBay.viewer?.setExplode(shipBay.explode);
    const toggle = document.querySelector('[data-action=ship-explode]');
    if (toggle) { toggle.textContent = shipBay.explode ? 'Assemble' : 'Exploded view'; toggle.setAttribute('aria-pressed', String(shipBay.explode)); }
    return;
  }
  if (action === 'ship-hangar') { baseView = 'hangar'; view = 'homebase'; render(); }
}
