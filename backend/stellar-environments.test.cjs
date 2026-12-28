'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js');
const seed=F.create().seed;
const hosts={
  Emission:['Blue giant','Blue main-sequence star','Wolf–Rayet','Helium star','Luminous blue variable'],
  Reflection:['Blue giant','Blue-white dwarf','Be star','Protostar'],
  Dark:['Protostar','Red dwarf'],
  Planetary:['White dwarf','Post-AGB star','Born-again giant'],
  'Supernova remnant':['Neutron star','Pulsar','Magnetar','Black hole'],
  'Molecular cloud':['Protostar'],
  'Wolf–Rayet wind bubble':['Wolf–Rayet'],
  'Herbig–Haro jet nursery':['Protostar'],
  'Pulsar wind plerion':['Pulsar','Magnetar'],
};
const observed=new Set(),nurseries=new Set();
let clouds=0,pulsars=0,magnetars=0;
for(let cell=9000000;cell<9060000;cell++){
  const cloud=F.nebulaPatch(seed,0,0,cell);
  if(!cloud)continue;
  clouds++;
  const stars=F.catalog(seed,0,0,cell);
  const central=stars.filter(star=>star.nebulaHost);
  assert.equal(central.length,1,cloud.name);
  const [host]=central;
  assert.equal(host.nebulaHost,cloud.type);
  assert.equal(F.localNebula(seed,0,0,host).name,cloud.name);
  assert.ok(hosts[cloud.type].includes(host.type),cloud.name+' '+host.type);
  observed.add(cloud.type+'/'+host.type);
  if(host.type==='Luminous blue variable'){
    const star=F.generateSystem(seed,host);
    assert.ok(F.stellarTemperatureValue(star)>=22000);
    assert.match(F.stellarClassification(star),/^B\d Ia\+ · LBV$/);
  }
  if(cloud.type==='Pulsar wind plerion'){
    if(host.type==='Pulsar')pulsars++;
    else magnetars++;
  }
  for(const star of stars){
    if(star.type==='Protostar'&&!star.nebulaHost)nurseries.add(F.localNebula(seed,0,0,star)?.type);
  }
}
assert.deepEqual(observed,new Set(Object.entries(hosts).flatMap(([cloud,types])=>types.map(type=>cloud+'/'+type))));
assert.ok(magnetars>0&&pulsars>10*magnetars);
assert.deepEqual(nurseries,new Set(['Emission','Reflection','Dark','Molecular cloud','Herbig–Haro jet nursery']));

// Check both discovery snapshots and the reset used when switching worlds.
const ids=['9025040:14','9000197:14','9003374:14','9000039:4','9000129:14'].map(key=>'0:0:'+key);
const read=id=>F.recordAt(seed,id);
const fresh=ids.map(read);
assert.deepEqual(fresh.map(s=>s.type),['Luminous blue variable','Black hole','Protostar','Red dwarf','Pulsar']);
F.preserveStellarVariables(ids.slice(0,2));
F.preserveStellarEnvironments(ids.slice(2));
const old=ids.map(read);
assert.deepEqual(old.map(s=>s.type),['Blue giant','Neutron star','Blue giant','Protostar','Magnetar']);
const position=({id,name,x,y,nebulaHost})=>({id,name,x,y,nebulaHost});
assert.deepEqual(old.map(position),fresh.map(position));
F.preserveStellarVariables([]);
F.preserveStellarEnvironments([]);
assert.deepEqual(ids.map(read),fresh);
console.log('Verified '+clouds+' nebulae, '+observed.size+' host combinations and chart preservation');
