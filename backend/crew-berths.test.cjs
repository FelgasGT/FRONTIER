'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),L=F.logistics,C=require('../game/crew')(F);
const W=require('../game/watch')(F,C,require('../game/deckplans'));
const now=Date.now();
function ship(hull=0){
  const s=L.init(F.create());
  Object.assign(s,L.newShip(s.activeShip,hull),{credits:50000});
  F.modules.sync(s);
  return s;
}
const site={id:'yard',name:'Orbital yard',category:'space_station'};
const home=ship();
// Use a fixed board day so unrelated changes in today's applicant pool
// cannot make the test miss its non-engineer hire.
const ctx={site,now:C.DAY,star:F.generateSystem(home.seed,F.recordAt(home.seed,home.location))};
const board=s=>C.offers(s,ctx.star,site,ctx.now);
function applied(result){
  assert.ok(result.state,result.error);
  return result.state;
}
const order=(s,type,fields)=>applied(C.act(s,{type,...fields},type==='crew-hire'?ctx:{site,now}));

// Every new ship receives exactly the non-pilot roles specified by its hull.
L.hulls.forEach((h,index)=>{
  const s=ship(index);
  C.settle(s,now);
  const manifest=C.manifest(s),aboard=C.crewAboard(s);
  assert.equal(aboard.length,h.crew.required-1,h.id);
  assert.equal(manifest.filter(slot=>!slot.member).length,h.crew.max-h.crew.required,h.id);
  assert.equal(C.manning(s).missing,0,h.id);
  assert.equal(W.roster(s).length,h.crew.required,h.id);
  assert.equal(new Set(aboard.map(m=>m.id)).size,aboard.length,h.id);
  assert.ok(aboard.every(m=>m.included&&m.level===1&&C.wage(m)===0),h.id);
  assert.ok(h.crew.max===1||aboard.some(m=>m.role==='engineer'),h.id);
  const offers=board(s);
  for(const [role,count] of Object.entries(h.stations.required)){
    assert.equal(aboard.filter(m=>m.role===role).length,count,h.id);
    assert.ok(offers.some(m=>m.role===role&&m.level>1),h.id+' offers '+role);
  }
  const snapshot=structuredClone(s);
  assert.equal(C.settle(s,now+10*C.WEEK),false,h.id);
  assert.deepEqual(s,snapshot,h.id);
});

// A ship can fill its optional berth and still upgrade its essential post.
let s=home;
C.commission(s,now);
const original=C.crewAboard(s)[0];
const optional=board(s).find(m=>m.kind==='crew'&&m.role!=='engineer');
assert.ok(optional);
const hire={type:'crew-hire',offer:optional.id,berth:1};
assert.ok(C.act(s,hire,ctx).error,'docking required');
s.portDock=site.id;
assert.ok(C.act(s,{...hire,berth:0},ctx).error,'wrong role');
assert.ok(C.act({...s,credits:C.fee(optional)-1},hire,ctx).error);
s=applied(C.act(s,hire,ctx));
assert.ok(C.act(s,hire,ctx).error,'cannot sign the same contract twice');
const specialist=board(s).find(m=>m.role==='engineer'&&m.level>1);
assert.equal(C.suggested(s,specialist).index,0);
s=order(s,'crew-hire',{offer:specialist.id});
const [engineer,extra]=C.crewAboard(s);
assert.equal(engineer.level,specialist.level);
assert.equal(extra.role,optional.role);
assert.equal(s.credits,home.credits-C.fee(optional)-C.fee(specialist));
assert.ok(!C.crewAboard(s).some(m=>m.id===original.id));
assert.equal(C.bonuses(s).patch,2*engineer.level);
assert.equal(C.settle(s,now+10*C.WEEK),false,'regular hires have no recurring bill');
for(const type of ['crew-dismiss','crew-reserve','crew-board'])
  assert.ok(C.act(s,{type,id:original.id,berth:1},ctx).error,'ship crew cannot be removed');
for(const berth of [0,-1,2,'1'])
  assert.ok(C.act(s,{type:'crew-board',id:extra.id,berth},ctx).error);
s=order(s,'crew-reserve',{id:engineer.id});
assert.deepEqual(C.crewAboard(s)[0],original);
assert.deepEqual(C.crewAshore(s),[engineer]);
s=order(s,'crew-board',{id:engineer.id,berth:0});
assert.deepEqual(C.crewAboard(s),[engineer,extra]);
s=order(s,'crew-reserve',{id:extra.id});
assert.equal(C.manifest(s)[1].member,undefined);

// Returning to the original hull restores its exact assignments and standby crew.
delete s.portDock;
s.debugMode=true;
s=applied(W.act(s,{op:'post',ship:s.activeShip,member:engineer.id,room:'Bridge'}));
const watch=structuredClone(s.shipWatch);
function switchTo(tier){
  s=applied(F.act(s,{type:'base-debug-ship',tier},now));
  C.settle(s,now);
}
switchTo(3);
assert.notEqual(C.manifest(s)[0].base.id,original.id);
assert.equal(C.manifest(s)[1].member.role,'gunner');
switchTo(6);
assert.equal(C.crewAboard(s).length,0);
assert.equal(C.crewAshore(s).length,2);
switchTo(0);
assert.deepEqual(s.shipWatch,watch);
assert.equal(W.roster(s).find(p=>p.id===engineer.id).room,'Bridge');
assert.deepEqual(C.crewAshore(s),[extra]);
s=order(s,'crew-dismiss',{id:engineer.id});
assert.deepEqual(C.crewAboard(s),[original]);
assert.equal(s.shipWatch.posts[engineer.id],undefined);

// Included specialists train and can be hurt. Reserve crew stay off watch.
const before=structuredClone(s);
s.career={xp:{industry:(before.career?.xp?.industry||0)+200}};
C.award(before,s);
assert.equal(C.crewAboard(s)[0].level,2);
assert.deepEqual(C.crewAshore(s),[extra]);
const [hurt]=C.injure(s,{defeat:true,now,roll:()=>0});
assert.equal(hurt.id,original.id);
assert.equal(C.manning(s,now).missing,1);
assert.equal(C.bonuses(s).patch,0);
s.portDock=site.id;
s=order(s,'crew-heal',{id:hurt.id});
assert.equal(C.bonuses(s).patch,4);

// Old saves keep their people, including those now in reserve. Only a
// mercenary continues to bill the pilot after the change to one-time fees.
const old=ship();
const legacy=m=>({...m,paidUntil:now-C.WEEK});
const wing={id:'merc',kind:'merc',first:'Lee',last:'Liu',nick:'Red',level:2,paidUntil:now};
old.crew={members:[legacy(extra),legacy(engineer),wing],taken:['old-offer']};
assert.equal(C.settle(old,now),true);
assert.equal(old.credits,50000-C.wage(wing));
assert.deepEqual(C.crewAboard(old),[engineer,extra]);
assert.deepEqual(old.crew.taken,['old-offer']);
assert.equal(C.settle(old,now),false);
console.log('Crew complements, upgrades, reserve assignments, ship changes, training and legacy contracts passed.');
