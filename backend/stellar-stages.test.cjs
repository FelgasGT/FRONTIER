'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const F=require('../game/engine.js');
const seed=F.create().seed;
const ui=vm.createContext({Frontier:F,F,ResizeObserver:class{},IntersectionObserver:class{},addEventListener(){}});
for(const name of ['stellar-plasma','catalogue']){
  vm.runInContext(fs.readFileSync(__dirname+'/../game/'+name+'.js','utf8'),ui);
}
const plasma=vm.runInContext('StellarPlasma',ui);
const within=(value,[min,max],what)=>assert.ok(value>=min&&value<=max,what+' '+value+' outside '+min+'–'+max);

// Look for naturally generated examples, including both the cool and ionizing post-AGB nuclei.
const needed=new Set(['Subgiant','Red clump','Asymptotic giant','Mira variable','Post-AGB star',
  'Blue straggler','Helium star','Cepheid variable','Hypergiant']);
const hosts=new Map([['Post-AGB star','Planetary'],['Born-again giant','Planetary'],['Helium star','Emission']]);
const examples=[];
for(let cell=9000000;cell<9100000&&(needed.size||hosts.size);cell++){
  // Only inspect cloud tiles during the longer search for a rare planetary host.
  if((!needed.size||cell>=9002500)&&!['Planetary','Emission'].includes(F.nebulaPatch(seed,0,0,cell)?.type))continue;
  for(const record of F.catalog(seed,0,0,cell)){
    const {type,nebulaHost}=record;
    if(nebulaHost){
      if(!hosts.has(type))continue;
      assert.equal(nebulaHost,hosts.get(type));
      assert.equal(F.localNebula(seed,0,0,record)?.type,nebulaHost);
      hosts.delete(type);
    }else{
      assert.notEqual(type,'Born-again giant');
      if(!needed.delete(type))continue;
    }
    examples.push(F.generateSystem(seed,record));
  }
}
assert.deepEqual([...needed,...hosts.keys()],[]);

for(const star of examples){
  const {type,nebulaHost}=star,stage=F.stellarStages[type];
  const profile=nebulaHost==='Planetary'&&stage.planetary?stage.planetary:stage;
  const temp=F.stellarTemperatureValue(star);
  within(temp,profile.temperature,type+' K');
  within(star.primaryMass,stage.mass,type+' mass');
  within(star.diameterKm,profile.radius.map(r=>Math.round(r*1391410)),type+' diameter');
  assert.match(F.stellarClass(star),/^[OBAFGKM] class/);
  assert.ok(F.classes[type]&&plasma.supports(type),type);
  const info=ui.catalogueReference({kind:'star',type});
  assert.ok(info.description,type);
  const readings=ui.catalogueReadings(star,{...star,mass:star.primaryMass},'star');
  assert.equal(readings[2],temp);
  readings.forEach((value,i)=>within(value,info.ranges[i],type+' catalogue'));
  const core=type==='Post-AGB star'||type==='Helium star';
  const source=F.primaryFuelSource(star,2);
  assert.equal(source.method,core?'Core siphoning':'Corona tapping');
  assert.ok(source.fuelPerMinute>0);
}

// Saving an existing discovery restores the previous primary without shifting the system.
// Compare both sides of this migration before new binary orbits were added.
const ids=examples.map(star=>star.id);
F.preserveStellarBinaries(ids);
const staged=ids.map(id=>F.generateSystem(seed,F.recordAt(seed,id)));
F.preserveStellarStages(ids);
for(const star of staged){
  const previous=F.generateSystem(seed,F.recordAt(seed,star.id));
  assert.equal(previous.type,F.stellarStages[star.type].base);
  for(const key of ['name','x','y','planets','signals'])assert.deepEqual(previous[key],star[key],star.id+' '+key);
}
F.preserveStellarStages([]);
F.preserveStellarBinaries([]);
for(const star of examples)assert.deepEqual(F.generateSystem(seed,F.recordAt(seed,star.id)),star);

// A Cepheid completes one full cycle in 24 s, including the asymmetric second harmonic.
const cepheid=examples.find(star=>star.type==='Cepheid variable');
const pulse=t=>plasma.cepheidPulse(cepheid.id,t);
assert.equal(plasma.cepheidPeriod,24);
const phases=Array.from({length:24},(_,i)=>pulse(i));
assert.ok(Math.max(...phases)-Math.min(...phases)>1.5);
for(const [i,v] of phases.entries()){
  assert.ok(Math.abs(pulse(i+24)-v)<1e-8);
  assert.ok(Math.abs(pulse(i+1)-v)<.34);
}
// Same layer for the server and the map. The original catalogue record remains unchanged.
const rings=require('../game/rings.js')(F);
const fixture=id=>F.generateSystem(seed,F.recordAt(seed,'0:0:'+id));
const hyper=fixture('9001807:6'),plain=fixture('9000766:7');
assert.equal(hyper.type,'Hypergiant');
assert.equal(plain.type,'Hypergiant');
const ringed=rings.withRareStellarDisk(hyper);
assert.equal(ringed.disk,'debris');
assert.equal(hyper.disk,null);
assert.equal(rings.withRareStellarDisk(plain),plain);
assert.equal(rings.withRareStellarDisk(ringed),ringed);
assert.equal(rings.hypergiantRing(cepheid),false);
assert.equal(rings.withRareStellarDisk({...hyper,disk:'asteroid-belt',diskRadiusAu:34}).disk,'asteroid-belt');
const bands=rings.ringBandLayout(ringed.disk,hyper.id,hyper.type);
assert.equal(bands.length,2);
assert.ok(bands.every(b=>b.material==='Dusty'&&b.radius-b.width/2>1));
assert.ok(rings.ringScanBands(hyper.id+'/ring-disk',bands[0].material,seed).some(b=>b.concentration>0));

// Mira's hot phase delivers more fuel, but the cool phase can never take any back.
const pilot=F.create(),mira=examples.find(star=>star.type==='Mira variable');
F.logistics.init(pilot);
F.modules.sync(pilot);
pilot.layout.grid.find(item=>item.kind==='scoop').tier=1;
Object.assign(pilot,{fuel:0,location:mira.id,cell:F.address(mira.id).cell,surveyed:[mira.id]});
const start=F.act(pilot,{type:'scoop-start',target:'primary'},100000);
assert.ok(!start.error,start.error);
const {state}=start,{startedAt,endsAt}=state.scoop;
const fuel=t=>F.scoopFuelAt(state,startedAt+1000*t);
const heat=t=>F.thermalReading(state,startedAt+1000*t).heat;
assert.ok(fuel(6)>fuel(12)-fuel(6));
assert.ok(heat(15)>heat(21));
for(let t=1;t<=24;t++)assert.ok(fuel(t)>fuel(t-1));
assert.equal(F.scoopFuelAt(state,endsAt),F.capacity(state));
console.log('Stellar stages, nebula hosts, survey readings, saved discoveries and Mira phases passed');
