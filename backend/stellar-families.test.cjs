'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js');
const seed=F.create().seed;
const system=key=>F.generateSystem(seed,F.recordAt(seed,'0:0:'+key));
const within=(n,[min,max])=>assert.ok(n>=min&&n<=max,n+' outside '+min+'–'+max);

// All stellar readouts use the same component keys as orbital rendering.
const sample={type:'White star',id:'example222'};
assert.equal(F.stellarTemperatureValue(sample),7910);
assert.equal(F.systemClassification(sample),'A6 V');
assert.equal(F.systemClassification(system('283:7')),'A3 V');
assert.equal(F.systemClassification(system('2015:4')),'A1 V + F6 V + F6 V');
F.preserveStellarBinaries(['0:0:2015:4']);
assert.equal(F.systemClassification(system('2015:4')),'A1 V + M6 V + M6 V');
F.preserveStellarBinaries([]);
assert.equal(F.systemClassification(system('53320:11')),'PSR + NS');
assert.equal(F.systemClassification(system('520:0')),'SMBH + NS');
assert.equal(F.systemClassification({type:'Binary black hole',companions:[]}),'BH + BH');
assert.equal(F.systemClassification({type:'Rogue system'}),'');
const contact={...sample,systemKind:'close_binary',companions:[{type:'Red dwarf'}]};
const other=F.stellarClassification({id:sample.id+'/companion/0',type:'Red dwarf'});
assert.equal(F.systemClassification(contact),'A6 V + '+other);
for(const type of Object.keys(F.classes)){
  if(type==='Rogue system')continue;
  const code=F.systemClassification({type,id:'class/'+type});
  assert.ok(code&&!/NaN|undefined|null/.test(code),type);
}

// Natural rolls in Morrow, including the three new ways to light a nebula.
const stars=[
  ['15002642:2','Orange dwarf',/^K\d V$/],
  ['15002676:5','Yellow-white dwarf',/^F\d V$/],
  ['15002593:10','Blue-white dwarf',/^B\d V$/],
  ['15002732:3','Blue main-sequence star',/^O\d V$/],
  ['15002516:9','White giant',/^A\d III$/],
  ['15002885:10','White supergiant',/^A\d I[ab]?$/],
  ['9000050:4','Be star',/^B\d Ve$/],
  ['15002984:9','Symbiotic binary',/^DA[\d.]+$/],
  ['9000180:14','Blue-white dwarf',/^B\d V$/,'Reflection'],
  ['9000304:14','Blue main-sequence star',/^O\d V$/,'Emission'],
  ['9004760:14','Be star',/^B\d Ve$/,'Reflection'],
];
for(const [key,type,classification,cloud] of stars){
  const star=system(key),profile=F.stellarStages[type];
  assert.equal(star.type,type);
  assert.ok(F.classes[type]);
  assert.equal(star.nebulaHost,cloud);
  if(cloud)assert.equal(F.localNebula(seed,0,0,star)?.type,cloud);
  assert.match(F.stellarClassification(star),classification);
  within(star.primaryMass,profile.mass);
  within(F.stellarTemperatureValue(star),profile.temperature);
  within(star.diameterKm,profile.radius.map(r=>Math.round(r*1391410)));
  const source=F.primaryFuelSource(star,2);
  assert.equal(source.method,type==='Symbiotic binary'?'Core siphoning':'Corona tapping');
  assert.ok(source.fuelPerMinute>0);
  if(type==='Be star'){
    assert.equal(star.disk,null);
    assert.equal(F.stellarDisk(seed,star),null);
  }
}
assert.equal(F.stellarDisk(seed,{...system('9000050:4'),type:'Blue giant'}),'debris');

const donors=[
  ['15002755:8','Red dwarf',.61],['15004116:11','Orange dwarf',.29],
  ['15002883:8','Subgiant',.53],['15002947:6','Red giant',.48],
  ['9000772:3','Brown dwarf',.3],['15002984:9','Red giant',.38],
  ['283:8','Orange dwarf',undefined],
];
for(const [key,type] of donors){
  const star=system(key),donor=F.novaDonor(star);
  assert.equal(donor.type,type);
  assert.equal(donor.mass,star.donorMass);
  assert.equal(star.mass,Number((star.primaryMass+donor.mass).toFixed(3)));
  assert.equal(star.companions.length,0);
  assert.ok(donor.diameterKm>0);
  assert.deepEqual(F.novaDonor({id:star.id,type:star.type}),donor);
  assert.equal(F.systemClassification(star),F.stellarClassification(star)+' + '+F.stellarClassification(donor));
  if(type==='Red dwarf')assert.match(F.stellarClassification(donor),/^M\d V$/);
}
assert.equal(system('283:8').primaryMass,1.18);
assert.equal(F.novaDonor({type:'Symbiotic binary'}).type,'Red giant');
assert.equal(F.novaDonor({type:'White dwarf'}),null);
const rates={'Red dwarf':.55,'Orange dwarf':.20,Subgiant:.12,'Red giant':.10,'Brown dwarf':.03};
const counts={};
for(let i=0;i<20000;i++){
  const {type}=F.novaDonor({type:'Nova star',id:'morrow-'+i});
  counts[type]=(counts[type]??0)+1;
}
for(const [type,rate] of Object.entries(rates))assert.ok(Math.abs(counts[type]/20000-rate)<.01,type);

// A later snapshot protects the earlier stages themselves, as well as the
// original donor masses, companions and the unmodified Stolen Fire record.
const keys=new Set([...stars,...donors,['9000612:11'],['9000088:3']].map(([key])=>key));
// Compare the two family catalogues before the later companion migration.
F.preserveStellarBinaries([...keys].map(key=>'0:0:'+key));
const fresh=new Map([...keys].map(key=>[key,system(key)]));
assert.equal(fresh.get('9000612:11').companions[0].type,'Orange dwarf');
F.preserveStellarFamilies([...fresh.values()].map(s=>s.id));
for(const [key,star] of fresh){
  const saved=system(key);
  for(const field of ['name','x','y','planets','signals','debris','yield','encounter'])
    assert.deepEqual(saved[field],star[field],key+' '+field);
}
for(const [key,type] of stars)assert.equal(system(key).type,F.stellarStages[type].base);
for(const [key,,oldMass] of donors){
  const saved=system(key);
  assert.equal(saved.type,'Nova star');
  assert.equal(saved.donorMass,oldMass);
  assert.ok(!Object.hasOwn(saved,'donorType'));
  if(oldMass)assert.equal(F.novaDonor(saved).mass,oldMass);
  else assert.deepEqual(F.novaDonor(saved),F.novaDonor(fresh.get(key)));
}
assert.equal(system('9000612:11').type,'Subgiant');
assert.equal(system('9000612:11').companions[0].type,'Yellow dwarf');
assert.deepEqual(system('9000088:3'),fresh.get('9000088:3'));
F.preserveStellarFamilies([]);
for(const [key,star] of fresh)assert.deepEqual(system(key),star);
F.preserveStellarBinaries([]);
console.log('Stellar families, nebula hosts, donors and saved system records passed');
