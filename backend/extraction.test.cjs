'use strict';
const assert=require('node:assert/strict');
const X=require('../game/extraction.js');
const F=require('../game/engine.js');
const P=require('../game/ports.js')(F);
const R=require('../game/rings.js')(F);

const ice={hardness:.6,scanned:true},metal={hardness:2.5,scanned:true};
assert.ok(X.profile(ice,'laser',true).recovery>X.profile(ice,'drill',true).recovery);
assert.ok(X.profile(metal,'laser',true).recovery<X.profile(metal,'drill',true).recovery);
assert.ok(X.profile(metal,'drill').cut>X.profile(metal,'laser').cut);
for(const sample of [ice,metal]){
  for(const tool of ['laser','drill','charge']){
    const blind=X.profile({...sample,scanned:false},tool,true).recovery;
    const manual=X.profile(sample,tool,false).recovery;
    const precision=X.profile(sample,tool,true).recovery;
    assert.ok(blind<manual&&manual<precision&&precision<=1);
  }
  assert.equal(X.profile(sample,'gun',true).recovery,.23);
}
const before=X.profile(metal,'laser').cut;
assert.equal(X.fracture(metal),true);
assert.equal(X.fracture(metal),false);
assert.ok(X.profile(metal,'laser').cut>before);
assert.equal(X.fracture(ice),false);

const residue={},ore={};
const body={minerals:[{mineral:'Olivine',share:.75},{mineral:'Plagioclase',share:.25}],density:1,richness:.8};
for(let i=0;i<100;i++)X.separate(residue,body,100,1,name=>ore[name]=(ore[name]||0)+1);
assert.deepEqual(ore,{Olivine:6,Plagioclase:2});
assert.equal(X.recoverable({...body,geode:true},10000,1),24);
const state=F.create();
F.logistics.init(state); F.modules.sync(state);
state.cargo.goods={3:25,4:32};
const L=F.logistics,bag=L.counts(state.cargo);
const hold={bag,room:L.spaces(state),used:L.cells(bag),units:0,cleanCuts:new Set(),richVeins:true};
for(const name of Object.values(R.ringScanMaterials).flat()){
  const id='g'+P.goods.find(g=>g.name===name).id;
  assert.equal(X.space(hold,id,L.stackSize),L.roomFor(state,id));
}
hold.room=hold.used;
assert.equal(X.space(hold,'g3',32),7);
assert.equal(X.space(hold,'g4',32),0);
assert.equal(X.space(hold,'g5',32),0);
hold.units=X.runCap-1;
assert.equal(X.space(hold,'g3',32),1);
let bonus=0;
for(let i=0;i<100;i++)bonus+=X.pickupBonus(hold,i%2?'g3':'g4');
assert.equal(bonus,17);
console.log('Mining extraction, scanner, fracture, 12 ore IDs, cargo stacks and mastery checks passed.');
