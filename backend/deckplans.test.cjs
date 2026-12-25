'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),D=require('../game/deckplans'),M=F.modules,L=F.logistics;
const slots={},byClass=[];
L.hulls.forEach((hull,index)=>{
  const decks=D.plans(hull),rooms=decks.flatMap(d=>d.rooms);
  assert.ok(decks.length,hull.id);
  assert.deepEqual(rooms.filter(r=>!r.added).map(r=>r.title).sort(),[...hull.rooms].sort(),hull.id);
  const directory=D.directory(hull,decks);
  assert.deepEqual(directory.map(e=>e.room.title),[...hull.rooms,...Array.from({length:hull.hardpoints},(_,i)=>'Weapon bay '+(i+1))],hull.id+' room order');
  for(const entry of directory){
    const deck=decks[entry.floor];
    assert.equal(deck.name,entry.name,hull.id+' deck label');
    assert.equal(deck.rooms[entry.slot],entry.room,hull.id+' room target');
  }
  if(hull.sizeClass>=2)for(const title of ['Brig','Medbay']){
    assert.equal(directory.filter(e=>e.room.title===title).length,1,hull.id+' directory missing '+title);
  }
  const standard=rooms.filter(r=>r.turret===undefined).map(r=>r.title).sort();
  byClass[hull.sizeClass]??=standard;
  assert.deepEqual(standard,byClass[hull.sizeClass],hull.id+' class rooms');
  assert.ok(!standard.some(t=>['Observation Lounge','Passenger Suites','Diplomatic Deck','Shield Core'].includes(t)));
  for(const name of ['Bridge','Engineering',...(hull.sizeClass?['Crew Quarters','Expansion Bays','Brig']:[])])
    assert.ok(standard.includes(name),hull.id+' needs '+name);
  assert.equal(new Set(rooms.map(r=>r.title)).size,rooms.length,hull.id);
  const g=require('../game/hull-geometry')[hull.id];
  assert.equal(rooms.filter(r=>r.turret!==undefined).length,hull.hardpoints||0,hull.id);
  for(const [i,[u,v]] of g.pads.entries()){
    const bay=rooms.find(r=>r.turret===i);
    assert.deepEqual([bay.x,bay.y],[(u-50)*g.ratio,v],hull.id);
  }
  assert.equal(rooms.filter(r=>r.pad!==undefined).length,hull.hangar||0,hull.id);
  assert.equal(rooms.reduce((n,r)=>n+(r.cells||0),0),hull.cells,hull.id);
  for(const deck of decks)deck.rooms.forEach((r,i)=>{
    assert.ok(Number.isInteger(r.tile)&&r.tile>=0&&r.tile<16,hull.id+' '+r.title);
    for(const b of deck.rooms.slice(i+1)){
      assert.ok(Math.abs(r.x-b.x)*2>=r.w+b.w||Math.abs(r.y-b.y)*2>=r.h+b.h,hull.id+' '+r.title+' overlaps '+b.title);
    }
  });
  const s=F.create();
  L.init(s);s.hull=index;s.assembly=M.presetAssembly(index);s.layout=null;M.sync(s);
  slots[hull.id]=M.stats(s).slots;
  assert.equal(slots[hull.id],hull.inventorySlots,hull.id);
  assert.equal(L.roomFor(s,'g0'),hull.inventorySlots*32,hull.id);
  // A save with an overfull hold can unload existing freight, but cannot load more.
  const quantity=hull.inventorySlots*32+1;
  s.cargo.goods[0]=quantity;
  M.sync(s);
  assert.equal(L.roomFor(s,'g0'),0);
  assert.equal(L.roomFor(s,'g1'),0);
  assert.equal(s.cargo.goods[0],quantity);
  if(hull.cells){
    s.layout.grid.push({kind:'cargo',tier:1,at:0});
    assert.equal(M.stats(s).slots,hull.inventorySlots+10,hull.id);
    assert.equal(L.roomFor(s,'g0'),319,hull.id);
  }
});
for(let i=1;i<byClass.length;i++){
  assert.ok(byClass[i].length>byClass[i-1].length);
  assert.ok(byClass[i-1].every(t=>byClass[i].includes(t)),'Missing inherited rooms on class '+i);
}
assert.equal(slots.pathfinder,30);
assert.ok(slots.needle<slots.wasp&&slots.wasp<slots.mule&&slots.mule<slots.pathfinder);
assert.ok(slots.bastion<slots['bulk-hauler']&&slots['bulk-hauler']<slots.mammoth);
console.log('Fleet interiors and inventory checks passed.');
