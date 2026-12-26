'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const F=require('../game/engine.js');
require('../game/logistics.js');
const Colony=require('../game/homebase-v2.js')(F);
const game=__dirname+'/../game/';
const now=Date.parse('2026-12-26T00:00:00Z');

// The same buildings on each kind of world that can be settled, set far enough apart that no synergy links form.
const levels={solar:4,waterplant:3,hydroponics:2,atmos:2,rig:3,drill:2},built=Colony.EXTRA_BUILDINGS;
function colony(world){
  const state=F.create();
  state.home={system:'0:0:0',planet:'Test I',world,buildings:{},resources:[0,0,0],goods:{},jobs:{}};
  const v2=Colony.ensureV2(state,now);
  v2.plot={cols:120,rows:80};
  Object.keys(levels).forEach((id,i)=>{v2.levels[id]=levels[id];v2.positions[id]=[40+i*9,40];});
  assert.equal(v2.originalWorld,world);
  for(const id of Object.keys(levels)){assert.equal(Colony.levelOf(state,id),levels[id],id);assert.deepEqual(Colony.linksOf(state,id),[],id);}
  return state;
}
const worlds=Object.keys(Colony.ELIGIBLE_WORLDS);
assert.ok(Colony.isEligibleWorld('Volcanic / Magma'));
for(const world of worlds){
  const profile=Colony.worldProfile(world);
  assert.equal(profile.stages.length,4,world);
  assert.ok(profile.stages.every((stage,i)=>stage.stage===i+1&&profile.tracks.some(track=>track.id===stage.track)&&stage.cost.length===3&&stage.cost.every(n=>n>=0)&&stage.cost.some(Boolean)&&stage.time>0),world);
  // Four stages fill every track.
  for(const track of profile.tracks)assert.ok(track.start+profile.stages.reduce((sum,stage)=>sum+(stage.delta[track.id]??0),0)>=80,world+' '+track.id);
  assert.ok(Colony.biomeBonus(world)?.summary,world);
}
assert.equal(Colony.biomeBonus('Gas giant'),null);

// Each world lifts what its line says and nothing else. A colony without a bonus is the yardstick.
const read=state=>({supply:Colony.gridStats(state).supply,growth:Colony.growthRatePerMin(state),rates:Colony.extractionRatesPerHour(state),time:Colony.terraformModifiers(state).speedDiscount});
const bare=colony('Rocky');bare.home.v2.originalWorld=bare.home.world='Nowhere';
const plain=read(bare),close=(a,b,text)=>assert.ok(Math.abs(a-b)<.06,text+': '+a+' instead of '+b);
const rig=built.rig.extractPerLvl.map(n=>n*levels.rig),drill=built.drill.extractPerLvl.map(n=>n*levels.drill);
const mined=(r,d)=>rig.map((n,i)=>n*r[i]+drill[i]*d[i]),grown=id=>built[id].growthPerLvl*levels[id],power=id=>built[id].powerSupply*levels[id];
const expected={
  Rocky:{rates:mined([1.1,1.1,1.1],[1,1,1])},
  Desert:{supply:plain.supply+power('solar')*.25},
  'Ocean world':{growth:plain.growth+(grown('waterplant')+grown('hydroponics'))*.25},
  'Ice world':{growth:plain.growth+grown('waterplant')*.3,rates:mined([1,1,1],[1,1.1,1])},
  'Ammonia terrestrial world':{time:levels.atmos*built.atmos.tfSpeedPerLvl*1.2+levels.drill*built.drill.tfSpeedPerLvl},
  'Iron world':{rates:mined([1.3,1,1],[1,1,1])},
  'Volcanic / Magma':{supply:plain.supply+Math.round(power('drill')*1.35)-power('drill'),rates:mined([1,1,1],[1.35,1.35,1.35])},
  'Earthlike world':{growth:plain.growth*1.2},
};
plain.rates.forEach((n,i)=>close(n,mined([1,1,1],[1,1,1])[i],'no bonus '+i));
assert.deepEqual(Object.keys(expected).sort(),[...worlds].sort());
for(const [world,want] of Object.entries(expected)){
  const state=colony(world),got=read(state),aim={...plain,...want};
  for(const key of ['supply','growth','time'])close(got[key],aim[key],world+' '+key);
  aim.rates.forEach((n,i)=>close(got.rates[i],n,world+' '+F.resources[i]));
  // The numbers in the building panels add up to what the colony gets.
  const shown=['rig','drill'].map(id=>Colony.facilityExtractionRate(state,id));
  aim.rates.forEach((n,i)=>close(shown[0][i]+shown[1][i],n,world+' panel '+F.resources[i]));
  assert.equal(got.supply-Math.round(levels.solar*Colony.powerPerLevel(state,'solar'))-Math.round(levels.drill*Colony.powerPerLevel(state,'drill')),plain.supply-power('solar')-power('drill'),world);
}

// The colony keeps the bonus of the world it was founded on when terraforming turns that into an Earthlike one.
const changed=colony('Desert');changed.home.world='Earthlike world';
assert.equal(Colony.biomeBonus(changed).label,Colony.BIOME_BONUSES.Desert.label);

// Every building has its picture, and the yard only asks for ground pictures that exist.
const base=fs.readFileSync(game+'base.js','utf8');
const pictures=base.match(/const SPRITE_IDS = \[([^\]]+)\]/)[1].match(/[a-z]+/g);
for(const id of ['habitat','waterplant','hydroponics','arcology'])assert.ok(pictures.includes(id),id);
for(const id of pictures)assert.ok(fs.existsSync(game+'outpost/facility-'+id+'.webp'),id);
const ground=base.match(/BIOME_TERRAIN_ART = new Set\(\[([^\]]+)\]/)[1].match(/[a-z]+/g);
assert.deepEqual(fs.readdirSync(game+'outpost').filter(name=>name.startsWith('terrain-')).map(name=>name.slice(8,-5)).sort(),[...ground].sort());
console.log('Homebase worlds: '+worlds.length+' kinds, each with its own bonus');
