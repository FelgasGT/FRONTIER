'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js');
const seed=F.create().seed;
const system=id=>F.generateSystem(seed,F.recordAt(seed,id));
const examples={
  wide_binary:['9000010:7','Subgiant','Orange dwarf'],
  circumbinary:['9000004:9','Red giant','Yellow-white dwarf'],
  hierarchical_triple:['9000014:4','Red clump','Orange dwarf'],
  double_white_dwarf:['9000035:3','White dwarf','White dwarf'],
  be_neutron_binary:['9000130:11','Be star','Neutron star'],
  wr_o_binary:['9000172:4','Wolf–Rayet','Blue main-sequence star'],
  blue_black_hole:['9000612:4','Blue supergiant','Accreting black hole'],
  red_neutron_binary:['9000688:6','Red giant','Neutron star'],
};
assert.deepEqual(new Set(Object.keys(F.binaryKinds)),new Set(Object.keys(examples)));
const close=(actual,expected)=>assert.ok(Math.abs(actual/expected-1)<.00006,actual+' vs '+expected);
const period=(a,m)=>365.25*Math.sqrt(a**3/m);
function validate(star,kind){
  const {companions:[b,c],primaryMass,systemKind,binarySeparationAu:a,binaryEccentricity:e}=star;
  assert.equal(systemKind,kind);
  assert.equal(star.companions.length,kind==='hierarchical_triple'?2:1);
  assert.equal(F.systemClassification(star).split(' + ').length,star.companions.length+1);
  assert.ok(b.diameterKm>0&&e>=0&&e<1);
  assert.ok(a*(1-e)>(star.diameterKm+b.diameterKm)/(2*149597870.7));
  close(star.mass,primaryMass+b.mass+(c?.mass??0));
  close(star.binaryPeriodDays,period(a,primaryMass+b.mass));
  if(kind==='be_neutron_binary')assert.ok(e>=.34&&e<=.55);
  if(kind==='wr_o_binary')assert.match(F.systemClassification(star),/ \+ O\d V$/);
  if(kind==='blue_black_hole')assert.ok(F.accretingBlackHole(F.harvestStellarObject(star,'companion-0')));
  if(c){
    close(star.outerPeriodDays,period(star.outerSeparationAu,star.mass));
    assert.ok(star.outerSeparationAu*(1-star.outerEccentricity)>10*a);
  }
  const radii=new Map();
  for(const {hostIndex:i,orbitAu:r,orbitPeriodDays:days} of star.planets){
    if(kind==='wide_binary'){
      assert.ok(i===0||i===1);
      assert.ok(r<.121*a*(1-e));
      close(days,period(r,i?b.mass:primaryMass));
    }else{
      assert.equal(i,-1);
      assert.ok(r>3.99*a*(1+e));
      if(c)assert.ok(r<.121*star.outerSeparationAu*(1-star.outerEccentricity));
      close(days,period(r,primaryMass+b.mass));
    }
    assert.ok(r>(radii.get(i)??0));
    radii.set(i,r);
  }
  if(kind==='wide_binary'&&star.planets.length>=2)assert.equal(radii.size,2);
}
const fresh=[];
for(const [kind,[key,type,companion]] of Object.entries(examples)){
  const star=system('0:0:'+key);
  fresh.push(star);
  assert.equal(star.type,type);
  assert.equal(star.companions[0].type,companion);
  validate(star,kind);
  for(let i=0;i<32;i++)validate(F.binaryExample(kind,'debug-'+i),kind);
}
// All planet IDs, contacts and deposits survive. Only new stars receive
// the additional orbit data. Restore a saved catalogue before replaying it.
const ids=fresh.map(star=>star.id);
F.preserveStellarBinaries(ids);
for(const star of fresh){
  const saved=system(star.id);
  assert.equal(saved.systemKind,undefined);
  assert.equal(saved.companions.length,star.companions.length);
  for(const key of ['id','name','type','primaryMass','x','y','diameterKm','signals','yield','debris','encounter'])
    assert.deepEqual(saved[key],star[key],key+' '+star.id);
  assert.deepEqual(saved.planets,star.planets.map(({hostIndex,orbitAu,orbitPeriodDays,...body})=>body));
}
F.preserveStellarBinaries([]);
assert.deepEqual(ids.map(system),fresh);
assert.equal(system('0:0:29988002:7').systemKind,'close_binary');
assert.equal(system('0:0:53320:11').systemKind,'double_neutron_star');
assert.equal(system('0:0:520:0').systemKind,undefined);
console.log('Verified all binary architectures, preview orbits, planetary hosts and saved catalogues');
