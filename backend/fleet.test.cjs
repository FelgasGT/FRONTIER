'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js'),L=F.logistics,M=F.modules;
const Crew=require('../game/crew.js')(F),Ports=require('../game/ports.js')(F),Clan=require('../game/clanbase.js')(F);
const now=Date.now(),fleet=L.hulls.map((hull,index)=>({hull,index})).filter(row=>row.hull);
assert.equal(fleet.length,25);
assert.deepEqual(Array.from(L.hulls.slice(0,6),h=>h?.id),['pathfinder',undefined,'bulk-hauler','vanguard','bastion','supercarrier']);
assert.equal(new Set(fleet.map(({hull})=>hull.id)).size,25);

// Every hull boards, keeps a valid fit, launches with power to spare and saves unchanged.
const board=index=>{
  const s=F.create();
  L.init(s);
  s.hull=index;s.assembly=M.presetAssembly(index);s.layout=null;
  M.sync(s);
  return s;
};
for(const {hull,index} of fleet){
  const s=board(index),fit=M.layout(s),stats=M.stats(s);
  assert.ok(hull.crew.required>=1&&hull.crew.max>=hull.crew.required,hull.id);
  assert.ok(fit.weapons.length<=hull.hardpoints,hull.id+' weapons');
  assert.ok(stats.thrust>0&&stats.mass>0&&stats.hull>0&&Number.isFinite(stats.range),hull.id+' stats');
  assert.ok(stats.draw<=stats.supply,hull.id+' power '+stats.draw+'/'+stats.supply);
  assert.equal(hull.rooms.length>0,true,hull.id);
  const again=structuredClone(s);M.sync(again);
  assert.deepEqual(again.layout,s.layout,hull.id+' settles');
}

// Berths follow the hull. Off-duty essential crew cost 12% each, up to half.
const member=(role,i=0,level=5)=>({id:'crew-'+role+i,kind:'crew',role,level,xp:1600,first:'Ada',last:'Varga',nick:'Halo',hiredAt:now,paidUntil:now+7*86400000});
const crewed=(index,members)=>{
  const s=Object.assign(board(index),{crew:{members,taken:[]},credits:9000});
  Crew.settle(s,now);
  return s;
};
const injured=()=>({until:now+3600000,serious:true,what:'burns'});
const offDuty=index=>{
  const s=crewed(index,[]);
  for(const m of Crew.crewAboard(s))m.injury=injured();
  return s;
};
assert.equal(Crew.berths(crewed(0,[])),3);
assert.equal(Crew.manning(crewed(0,[])).penalty,0);
assert.equal(Crew.manning(offDuty(4)).penalty,.24);
assert.equal(Crew.manning(offDuty(5)).penalty,.5);
assert.equal(Crew.manning(crewed(4,[member('medic'),member('gunner'),member('pilot')])).penalty,0);
const gunner=member('gunner',1);
const escort=crewed(3,[gunner,member('medic')]);
gunner.injury=injured();
assert.equal(Crew.manning(escort).penalty,.12,'a medic cannot cover the injured gunner');
assert.equal(Crew.manning(crewed(3,[gunner,member('medic')])).penalty,0,'a new ship keeps its own gunner when the hire is off duty');
assert.equal(Crew.berths(crewed(6,[])),0);
assert.match(Crew.hireQuote(crewed(6,[]),member('gunner')),/only seats its pilot/);
assert.match(Crew.hireQuote(crewed(0,[member('gunner'),member('pilot')]),member('medic')),/No free crew berths/);
assert.equal(Crew.hireQuote(crewed(0,[member('engineer')]),member('medic')),'');

// Crew past the berths wait ashore with no bonus, and can swap places.
const trio=crewed(0,[member('engineer'),member('pilot'),member('tactician')]);
assert.equal(Crew.crewAshore(trio).length,1);
assert.equal(Crew.bonuses(trio).radarRange,0);
const swapped=Crew.act(trio,{type:'crew-board',id:'crew-tactician0',berth:2},{now});
assert.ok(!swapped.error&&Crew.bonuses(swapped.state).radarRange>.3);
assert.equal(Crew.crewAshore(swapped.state)[0].role,'pilot');
assert.ok(Crew.act(swapped.state,{type:'crew-board',id:'crew-tactician0',berth:2},{now}).error);
// Specialists stack in full until a cap.
const pair=crewed(4,[member('flight_chief'),member('flight_chief',1)]);
assert.ok(Math.abs(Crew.bonuses(pair).hangarTurnaround-.8)<1e-9);
assert.ok(Crew.bonuses(crewed(5,Array.from({length:15},(_,i)=>member('medic',i,10)))).injuryResist<=.8);

// Medics cut both the risk and the time.
const rolls=()=>{let i=0;const list=[.1,.9,.5,.3];return ()=>list[i++%list.length];};
const plain=crewed(4,[member('gunner'),member('pilot')]),treated=crewed(4,[member('gunner'),member('medic')]);
const [a]=Crew.injure(plain,{defeat:true,now,roll:rolls()}),[b]=Crew.injure(treated,{defeat:true,now,roll:rolls()});
assert.ok(b.injury.until-now<a.injury.until-now);

// Capital hulls and carriers belong to the clan drydock; everything else has a shipyard level and a fee.
for(const {hull,index} of fleet){
  assert.equal(Boolean(hull.drydock),hull.sizeClass>=4,hull.id);
  if(hull.drydock)assert.ok(Clan.capitalOrder.includes(index)&&Clan.capitalSpec(index).garrison>0,hull.id);
  else assert.ok(hull.shipyardLevelReq>=1&&hull.shipyardLevelReq<=3);
  assert.ok(Ports.shipyardFees(F.create(),index).total<=400,hull.id+' fee');
}
assert.equal(Ports.shipyardFees({...F.create(),hull:0},3).total,25+60+35+90);
assert.equal(Boolean(L.hulls[5].hangar&&L.hulls[15].hangar&&L.hulls[22].hangar),true);
