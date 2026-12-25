'use strict';
// Ship bay: the active ship from above with its sections, systems and module rows. Rendered by renderShip() in app.js.

const shipBay = { deck: 'interior', panel: 'fitting', part: null, renaming: false };
const moduleArtCells = {
  drive:[0,1,2,3], power:[4,5,6], cargo:[7], scoop:[8,9,10], passenger:[11], shield:[12,13], survey:[14,15],
};
const armorFacingLabel={front:'Front',left:'Left',right:'Right',rear:'Back'};
const equipmentLabels={drive:'Jump drive',power:'Power',scoop:'Scoop',shield:'Shield',survey:'Survey',countermeasure:'Countermeasures'};
const deckEngines = ['ion','racer','heavy'];
// Where each hull's art carries its guns and engines, as percentages of the sprite (across, down from the bow).
// pads: turret pads, in hardpoint order. bow: forward mounts. jets: engine nozzles, one list for a single-sprite hull or
// one per fitted engine. turret and gun: mount size as a share of the sprite's width. length: combat length in metres.
// launch: where a carrier's fighters lift off. art: engine blocks the hull has its own sprite for.
const fleetGeometry={
  pathfinder:{length:104,ratio:.678,turret:.17,pads:[[16,56.5],[84,56.5]],bow:[],flame:'#ffb257',
    jets:{ion:[[36,99],[64,99]],racer:[[36.5,99],[63.5,99]],heavy:[[36,99],[50,99],[64,99]]}},
  vanguard:{length:137,ratio:.62,turret:.17,gun:.17,pads:[[18.5,54],[81.5,54]],bow:[[50,3]],
    jets:{ion:[[28.5,98.5],[71.5,98.5]],racer:[[29,98.5],[71.5,98.5]],heavy:[[11.5,98.5],[29,98.5],[71.5,98.5],[88.5,98.5]]}},
  'bulk-hauler':{length:172,ratio:.497,turret:.19,gun:.2,pads:[[16.5,28.5],[83.5,28.5]],bow:[[50,2.5]],jets:[[22.5,98.5],[40,97.5],[60,97.5],[77.5,98.5]]},
  bastion:{length:169,ratio:.53,turret:.21,gun:.18,pads:[[20.5,62],[79.5,62]],bow:[[36,5],[64,5]],art:{racer:'ion'},
    jets:{ion:[[27.5,98.5],[50,98.5],[73,98.5]],racer:[[27.5,98.5],[50,98.5],[73,98.5]],heavy:[[18,98],[39,98.5],[61,98.5],[82,98]]}},
  supercarrier:{length:648,ratio:.496,turret:.12,pads:[[18.5,25.5],[81,25.5],[8,40.5],[92,40.5],[8,60],[92,60],[8,74],[92,74]],bow:[],
    jets:[[27,99],[41.5,97],[58.5,97],[73,99]],launch:[[40,40],[60,40],[40,60.5],[60,60.5]]},
  wasp:{length:44,ratio:.766,gun:.17,pads:[],bow:[[43,3],[57.5,3]],jets:[[39,98.5],[64.5,98.5]]},
  citadel:{length:330,ratio:.521,turret:.17,gun:.15,pads:[[24.5,41.5],[76,41.5],[24.5,71.5],[76,71.5]],bow:[[46,9],[54,9]],
    jets:[[24,97],[37,97],[50,99.5],[64,97],[76,97]]},
  lark:{length:46,ratio:.828,gun:.16,pads:[],bow:[[50,3]],flame:'#7fe9ff',jets:[[37,97.5],[63,97.5]]},
  solstice:{length:108,ratio:.664,turret:.15,pads:[[50,50]],bow:[],flame:'#7fe9ff',
    jets:{ion:[[36,99],[64,99]],racer:[[36.5,93],[63.5,93]],heavy:[[35,98],[65,98]]}},
  celeste:{length:140,ratio:.7,turret:.115,gun:.14,pads:[[50,49],[50,58]],bow:[[50,3]],flame:'#7fe9ff',
    jets:{ion:[[36,98.5],[64.5,98.5]],racer:[[36,95],[64.5,95]],heavy:[[33,98.5],[68,98.5]]}},
  charter:{length:148,ratio:.653,turret:.13,gun:.14,pads:[[36.7,29],[63.3,29]],bow:[[50,3]],flame:'#7fe9ff',
    jets:{ion:[[33.4,87],[42.2,91.5],[57.8,91.5],[67.7,87]],racer:[[33,86.5],[42,86.5],[58,86.5],[67,86.5]],heavy:[[32.5,92.5],[67.5,92.5]]}},
  argosy:{length:190,ratio:.625,turret:.15,pads:[[20,24],[80,24]],bow:[],flame:'#7fe9ff',
    jets:{ion:[[20,99],[80,99]],racer:[[20,99],[80,99]],heavy:[[20,99],[40.5,99],[60.5,99],[80,99]]}},
  aurelia:{length:195,ratio:.569,turret:.115,pads:[[50,18],[50,24.7]],bow:[],flame:'#7fe9ff',
    jets:{ion:[[31,97.5],[50,99],[68.5,97.5]],racer:[[31.5,97],[50,98.5],[68.5,97]],heavy:[[14.5,98],[31,97],[50,98.5],[69,97],[85.5,98]]}},
  sovereign:{length:330,ratio:.704,turret:.125,gun:.12,pads:[[33.5,34.5],[66.5,34.5],[19.5,54],[80,54]],bow:[[42.5,3],[57.5,3]],flame:'#7fe9ff',
    jets:[[29,99],[40.5,98.5],[59.5,98.5],[71.5,99]]},
  ark:{length:620,ratio:.489,turret:.12,pads:[[9,29],[91,29],[9,43.5],[92,43.5],[8,59.5],[92,59.5],[9,72.5],[92,72.5]],bow:[],flame:'#7fe9ff',
    jets:[[13,98],[28,98],[50,99],[72,98],[87,98]],launch:[[50,34.5],[50,46],[50,58.5],[50,70]]},
  mule:{length:48,ratio:.61,gun:.26,pads:[],bow:[[45,14]],flame:'#ffa64a',jets:[[28,99],[62,99]]},
  rivet:{length:102,ratio:.575,turret:.21,gun:.2,pads:[[88,65]],bow:[[57,3]],flame:'#ffa64a',
    jets:{ion:[[33,99],[67,99]],racer:[[32.5,99],[68.5,99]],heavy:[[28,99],[73,99]]}},
  kiln:{length:145,ratio:.523,turret:.2,gun:.2,pads:[[50,36],[50,71.5]],bow:[[50,8]],flame:'#ffa64a',
    jets:{ion:[[22,96],[37,99],[63,99],[78,96]],racer:[[39,97.5],[65,97.5]],heavy:[[19,99],[81,99]]}},
  smelter:{length:188,ratio:.484,turret:.21,gun:.2,pads:[[51,33],[51,65.5]],bow:[[43,5],[57.5,5]],flame:'#ffa64a',
    jets:{ion:[[22,99],[40,99],[61,99],[79,99]],racer:[[20,99],[42.5,99],[61,99],[81.5,99]],heavy:[[30,99],[76,99]]}},
  foundry:{length:340,ratio:.583,turret:.16,gun:.18,pads:[[22.5,25.5],[81,25.5],[14,77.5],[89,77.5]],bow:[[41,14],[62.5,14]],flame:'#ffa64a',
    jets:[[20.5,99],[36,96.5],[51.5,99],[67,96.5],[83,99]]},
  mammoth:{length:360,ratio:.589,turret:.15,pads:[[8.5,39],[91.5,39],[8.5,75.5],[92,75.5]],bow:[],flame:'#ffa64a',
    jets:[[26,97.5],[40,99],[60,99],[74,97.5]]},
  gantry:{length:640,ratio:.615,turret:.11,pads:[[13,29],[90.5,31.5],[9,50],[92,50],[7,71.5],[93.5,71.5]],bow:[],flame:'#ffa64a',
    jets:[[14.5,99],[34,99],[50,99],[65,99],[86,99]],launch:[[65,30],[65,43],[65,56.5],[65,71]]},
  needle:{length:45,ratio:.705,gun:.15,pads:[],bow:[[50,10]],flame:'#6fffe0',jets:[[50,94]]},
  wraith:{length:96,ratio:.766,gun:.12,pads:[],bow:[[43.5,3.5],[56.5,3.5]],flame:'#6fffe0',
    jets:{ion:[[40.5,94.5],[58,94.5]],racer:[[41.5,96],[59,96]],heavy:[[36.5,98],[63.5,98]]}},
  spectre:{length:138,ratio:.707,gun:.13,pads:[],bow:[[45.5,3.5],[55,3.5]],flame:'#6fffe0',
    jets:{ion:[[40,96],[60.5,96]],racer:[[39,97],[61,97]],heavy:[[39.5,98.5],[60.5,98.5]]}},
};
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
  return ['exterior','decks'].includes(shipBay.deck)?shipBay.deck:'interior';
}

function shipDeckSwitch() {
  return '<div class="ship-deck-switch" role="group" aria-label="Ship view">'+
    [['interior','Fitting'],['decks','Decks'],['exterior','Exterior']].map(([mode,label])=>
      button(label,'ship-deck',mode,'','aria-pressed="'+(shipDeckMode()===mode)+'"')).join('')+'</div>';
}

function shipDeck(grid,rows,weapons,fit,equipment) {
  if(shipDeckMode()==='decks')return `
    <section class="crew-stage" aria-label="Deck cameras">
      <div class="crew-overview">
        <div class="crew-deck-title"></div>
        <canvas class="cutaway-model" role="img"></canvas>
      </div>
      <div class="crew-feed">
        <canvas class="crew-close" role="img" aria-label="Detail camera"></canvas>
        <div class="crew-caption"><div><strong></strong><small></small></div><div><b></b><span></span></div></div>
      </div>
      <div class="crew-controls">
        <button type="button" class="crew-pause"></button>
        <button type="button" class="crew-tour" title="Follow each crew member on this deck">Auto tour</button>
        <div class="crew-roster" role="group" aria-label="Follow a crew member"></div>
      </div>
    </section>`;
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
  const exteriorMount=(kind,tier,point)=>'<span class="ship-exterior-weapon '+(kind==='largeWeapon'?'underslung':'')+'"'+(point?' style="'+shipMountPosition(shipDeckPoint(hull,point))+';--mount-size:'+
    (100*(kind==='largeWeapon'?hull.gun:hull.turret)*Math.min(1,hull.ratio/DECK_RATIO)).toFixed(1)+'%"':'')+'>'+(tier===null?'':fittingModuleArt(kind,tier))+'</span>';
  const underslung=hull?F.modules.largeWeaponSlots(state,fit).map((tier,point)=>exteriorMount('largeWeapon',tier,hull.underslung[point])).join(''):'';
  return '<div class="ship-deck"'+(hull?' data-frame="'+hull.id+'"':'')+' data-deck="'+shipDeckMode()+'">'+underslung+'<img class="ship-deck-hull" src="'+shipOverheadArt(state)+'" alt="'+portEscape(shipDisplayName())+' viewed from above" draggable="false">'+
    antennae+
    '<div class="ship-exterior-weapons">'+fit.weapons.map((tier,point)=>exteriorMount('weapon',tier,hull?.shoulders[point])).join('')+'</div>'+
    (interior?armorSlots:'')+
    (interior
      ? '<div class="ship-deck-equipment">'+equipment+'</div>'+
        '<div class="ship-deck-grid" aria-label="Cargo and passenger grid" style="--deck-rows:'+rows+'"><span class="ship-deck-cargo-label">'+(rows?'Expansion bays':'No expansion bays')+'</span>'+grid+'</div>'+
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
  return '<h3>Rooms</h3><ul class="ship-rooms">'+hull.rooms.map(room=>'<li>'+portEscape(room)+'</li>').join('')+'</ul>'+
    '<dl class="bay-stats ship-stations"><div><dt>Required crew</dt><dd>'+(list(seats.required)||'Pilot')+'</dd></div>'+
    '<div><dt>Optional berths</dt><dd>'+(list(seats.optional)||'None')+'</dd></div>'+
    (hull.hangar?'<div><dt>Hangar</dt><dd>'+hull.hangar+' tiny craft</dd></div>':'')+'</dl>';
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
