'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js');
const W=require('../game/world-motion.js')(F);
const seed=F.create().seed;
const system=id=>F.generateSystem(seed,F.recordAt(seed,id));

// The special charts in cell 283 show every new type once.
const charts=[1,2,3,4,5,7,8,11].map(i=>system('0:0:283:'+i));
const types=new Set(charts.flatMap(star=>[star.type,...star.planets.flatMap(p=>[p.type,...(p.moons??[]).map(m=>m.type)])]));
for(const type of ['Red giant','White star','Nova star','Sub-Neptune','Eyeball world','Carbon world',
  'Asteroid moon','Volcanic moon','Ocean moon','Haze moon','Two-faced moon','Living moon'])assert.ok(types.has(type),type);
assert.ok(charts.some(star=>F.carbonStar(star))&&charts.some(star=>star.type==='Red giant'&&!F.carbonStar(star)));

// An eyeball world and a two-faced moon never turn away from what they circle.
let locked=0;
for(const star of charts)star.planets.forEach((planet,i)=>{
  if(planet.type==='Eyeball world'){assert.equal(W.model(star,planet,i).locked,true);locked++;}
  (planet.moons??[]).forEach((moon,j)=>{if(moon.type==='Two-faced moon'){assert.equal(W.model(star,moon,i,j).locked,true);locked++;}});
});
assert.ok(locked>=2);
// In the Catalogue, without an orbit, it stands still.
assert.equal(W.model(null,{type:'Eyeball world',name:'x'}).rate,0);

// Every new type has a place in the tables that other code reads.
for(const type of ['Sub-Neptune','Eyeball world','Carbon world'])assert.ok(F.planetTypes[type]&&F.bodyTypes.includes(type)&&F.lifeChance[type]>=0,type);
for(const type of ['Red giant','White star','Nova star'])assert.ok(F.classes[type]&&F.fuelCollectionMethod(type),type);
assert.ok(F.fuelCollectionMethod('Sub-Neptune'));

// Systems on the preserve list keep the types they had. The list can be set again at any time.
const ids=[];
for(let cell=2000;cell<2400;cell++)for(let i=0;i<8;i++)if(F.recordAt(seed,'0:0:'+cell+':'+i))ids.push('0:0:'+cell+':'+i);
const fresh=ids.map(id=>JSON.stringify(system(id)));
F.preserveVarietyCatalog(ids);
const novel=/"type":"(Red giant|White star|Nova star|Sub-Neptune|Eyeball world|Carbon world|(Asteroid|Volcanic|Ocean|Haze|Two-faced|Living) moon)"/;
let changed=0;
ids.forEach((id,i)=>{const kept=JSON.stringify(system(id));assert.ok(!novel.test(kept),id);if(kept!==fresh[i])changed++;});
assert.ok(changed>ids.length*.3,'new types appear in unexplored space');
F.preserveVarietyCatalog([]);
ids.slice(0,60).forEach((id,i)=>assert.equal(JSON.stringify(system(id)),fresh[i]));
console.log('New worlds: '+changed+' of '+ids.length+' unexplored systems hold a new type');
