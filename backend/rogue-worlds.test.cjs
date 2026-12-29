'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine');
const {collect}=require('../game/system-contacts')(F);
const seed=F.create().seed;
const variants=[
  ['0:0:9002482:6','frozen','Ice world'],
  ['0:0:9002479:4','wandering_giant','Gas giant'],
  ['0:0:9005443:10','geothermal','Volcanic / Magma'],
  ['0:0:9007731:3','geothermal','Volcanic / Magma'],
];
const generate=id=>F.generateSystem(seed,F.recordAt(seed,id));
const oldTrio=['Gas giant','Ice world','Ice world'];
const named=generate('0:0:9002300:11');
assert.equal(named.name,'Lightless Anchorage');
assert.deepEqual(named.planets.map(p=>p.type),oldTrio);
const fresh=variants.map(([id,kind,type])=>{
  const star=generate(id),[planet]=star.planets;
  assert.equal(star.type,'Rogue system');
  assert.equal(star.rogueKind,kind);
  assert.equal(star.companions.length,0);
  assert.equal(star.planets.length,1);
  assert.equal(planet.type,type);
  assert.equal(star.mass,planet.massEarth/332946);
  assert.deepEqual(F.withPlanetaryBodies(seed,id,star.planets,star),star.planets);
  if(kind==='wandering_giant'){
    assert.ok(planet.moons.length>=2&&planet.moons.length<=7);
    for(let i=1;i<planet.moons.length;i++)assert.ok(planet.moons[i].orbitKm>planet.moons[i-1].orbitKm);
  }else assert.deepEqual(planet.moons,[]);
  assert.deepEqual(star.debris.map((n,i)=>n+planet.deposit[i]),star.yield);
  const s=Object.assign(F.create(),{location:id,cell:F.address(id).cell,surveyed:[id]});
  assert.ok(collect(s,star).some(row=>row.id==='maw'));
  assert.ok(!collect({...s,mawSlain:[id]},star).some(row=>row.id==='maw'));
  return star;
});
assert.ok(fresh[3].signals.some(row=>row.kind==='bio'&&row.life==='Microbial'&&row.site===fresh[3].planets[0].name));

// A migration preserves all old body names, moon IDs, site rolls and resource totals.
F.preserveRogueWorlds(fresh.map(star=>star.id));
for(const star of fresh){
  const old=generate(star.id);
  assert.equal(old.rogueKind,undefined);
  assert.deepEqual(old.planets.map(p=>p.type),oldTrio);
  assert.deepEqual(F.worldPoint(old),F.worldPoint(star));
}
assert.deepEqual(generate(named.id),named);
F.preserveRogueWorlds([]);
for(const star of fresh)assert.deepEqual(generate(star.id),star);
console.log('Rogue worlds passed · frozen, gas giant with moons, geothermal, biosignatures, World-Maw and legacy layouts.');
