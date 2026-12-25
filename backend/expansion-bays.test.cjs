'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),M=F.modules,L=F.logistics;
const fit=(s,kind,tier,at=0)=>M.apply(s,{type:'module-install',target:kind+'/'+at,tier});
function ship(){
  const s=F.create();
  L.init(s);M.sync(s);
  s.home={system:s.location,docked:true,buildings:{factory:1},stock:{parts:10}};
  s.resources=[1000,1000,1000];
  return s;
}
const seats=[0,2,4,7,10];
for(const [tier,bay] of M.specs.passenger.entries()){
  const s=ship(),base=M.stats(s);
  assert.equal(fit(s,'passenger',tier).error,undefined);
  assert.equal(M.stats(s).people,base.people+seats[bay.size]);
  assert.equal(M.stats(s).slots,base.slots);
  assert.equal(M.covered(s.layout.grid.find(item=>item.kind==='passenger')).length,bay.size);
  assert.equal(fit(s,'cargo',tier).error,undefined);
  assert.equal(s.home.moduleStock['passenger/'+tier],1);
  assert.equal(M.stats(s).slots,base.slots+M.specs.cargo[tier].itemSlots);
  assert.equal(M.stats(s).people,base.people);
  const before=s.resources.slice();
  assert.equal(fit(s,'passenger',tier).error,undefined);
  assert.equal(s.home.moduleStock['cargo/'+tier],1);
  assert.equal(s.home.moduleStock['passenger/'+tier],0);
  assert.deepEqual(s.resources,before);
}
const loaded=ship(),base=M.stats(loaded);
assert.equal(fit(loaded,'cargo',0).error,undefined);
loaded.cargo.goods[0]=base.slots*32+1;
assert.match(fit(loaded,'passenger',0).error,/Unload cargo/);
assert.equal(M.stats(loaded).slots,base.slots+20);
loaded.cargo.goods[0]=0;
assert.equal(fit(loaded,'passenger',0).error,undefined);
loaded.passengerGroups.push({people:base.people+2});
assert.match(fit(loaded,'cargo',0).error,/Drop off passengers/);
assert.match(fit(loaded,'passenger',1).error,/Drop off passengers/);
assert.equal(F.peopleAboard(loaded),base.people+3);
// A legacy booking stays aboard until its drop-off, including after layout sync.
loaded.passengerGroups[0].people=45;
M.sync(loaded);
assert.equal(F.peopleAboard(loaded),46);
assert.match(fit(loaded,'cargo',1).error,/Drop off passengers/);
const blocked=ship();
assert.equal(fit(blocked,'passenger',1,1).error,undefined);
assert.match(fit(blocked,'cargo',0).error,/occupied/);
assert.match(fit(blocked,'passenger',3,2).error,/same expansion row/);
console.log('Passenger capacities, cargo exchanges, occupied cells and legacy bookings passed.');
