'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const F=require('../game/engine.js');
const seed=F.create().seed;
const newer=['Wolf–Rayet wind bubble','Herbig–Haro jet nursery','Pulsar wind plerion'];
const clouds=(from,to)=>Array.from({length:to-from},(_,i)=>from+i).map(cell=>[cell,F.nebulaPatch(seed,0,0,cell)]).filter(([,cloud])=>cloud);
const host=cell=>F.recordAt(seed,'0:0:'+cell+':14');

// All nine kinds are about equally common in space nobody has reached, and each has the star it says it has.
const from=9000000,to=9060000,open=clouds(from,to),count={};
for(const [,cloud] of open)count[cloud.type]=(count[cloud.type]??0)+1;
assert.deepEqual(Object.keys(count).sort(),F.nebulaTypes.map(type=>type.name).sort());
for(const [type,n] of Object.entries(count))assert.ok(n>open.length/9*.7&&n<open.length/9*1.3,type+' '+n+' of '+open.length);
const stars={'Wolf–Rayet wind bubble':['Wolf–Rayet'],'Herbig–Haro jet nursery':['Protostar'],'Pulsar wind plerion':['Pulsar','Magnetar']};
for(const [cell,cloud] of open.filter(([,cloud])=>newer.includes(cloud.type))){
  assert.ok(stars[cloud.type].includes(host(cell).type),cloud.type+' '+host(cell).type);
  if(cloud.type==='Herbig–Haro jet nursery')assert.match(F.stellarClass(host(cell)),/Herbig–Haro/);
}

// Around a system the world already knew, every cloud keeps its kind and every system its signals and salvage.
const [cell,cloud]=open.find(([,cloud])=>newer.includes(cloud.type));
const known='0:0:'+cell+':14',fresh=JSON.stringify(F.generateSystem(seed,host(cell)));
F.preserveNebulaCatalog([known]);
const kept=F.nebulaPatch(seed,0,0,cell);
assert.ok(!newer.includes(kept.type));
assert.deepEqual([kept.name,kept.x,kept.y,kept.radius],[cloud.name,cloud.x,cloud.y,cloud.radius]);
for(const step of [-6001,-6000,-5999,-1,1,5999,6000,6001])assert.ok(!newer.includes(F.nebulaPatch(seed,0,0,cell+step)?.type));
// Setting the list again, or a list from elsewhere, brings the fresh cloud back.
F.preserveNebulaCatalog([]);
assert.equal(JSON.stringify(F.generateSystem(seed,host(cell))),fresh);
// A known system in an old cloud keeps the salvage it was surveyed with.
const [rich]=open.find(([c,cloud])=>cloud.type==='Supernova remnant'&&F.nebulaEffects(cloud).salvageBonus[0]===6);
const before=F.generateSystem(seed,host(rich)).yield;
F.preserveNebulaCatalog(['0:0:'+rich+':14']);
const surveyed=F.generateSystem(seed,host(rich)).yield;
assert.ok(before[0]>surveyed[0]&&before[1]>surveyed[1]);
F.preserveNebulaCatalog([]);

// Fuel comes in faster where the gas is thick.
const state=F.create(),tried=new Set();
for(const [cell,cloud] of open.slice(0,400)){
  const star=F.generateSystem(seed,host(cell)),plain=F.fuelSources(star);
  F.fuelSources(star,state).forEach((source,i)=>{
    assert.ok(Math.abs(source.fuelPerMinute/plain[i].fuelPerMinute-F.nebulaEffects(cloud).fuelMult)<.02,cloud.type);
    tried.add(cloud.type);
  });
}
assert.ok(tried.size>=6,[...tried].join());
// Clear space changes nothing.
const none=F.nebulaEffects(null);
assert.deepEqual([none.fuelMult,none.heatMult,none.miningMult,none.capRegenMult],[1,1,1,1]);

// Every kind has a drawn look to fall back on, a drifter, a line for the Library, and pictures that exist offline too.
const art=fs.readFileSync(__dirname+'/../game/art.js','utf8'),combat=fs.readFileSync(__dirname+'/../game/combat.js','utf8');
for(const type of F.nebulaTypes){
  assert.ok(type.effectsSummary&&type.detail,type.name);
  assert.ok(art.split(type.name).length>3,type.name);
  assert.ok(combat.includes(type.name),type.name);
}
const pictures=[...art.matchAll(/'nebulas\/([a-z-]+)\.webp'/g)].map(match=>match[1]);
assert.equal(new Set(pictures).size,21);
console.log('Nebulae: '+open.length+' clouds in '+(to-from)+' tiles, nine kinds');
