'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),C=require('../game/crew')(F),D=require('../game/deckplans');
const W=require('../game/watch')(F,C,D),motion=require('../game/crew-motion');
function craft(tier){
  const s=Object.assign(F.logistics.init(F.create()),F.logistics.newShip('demo',tier),{
    activeShip:'demo',shipWatch:{},debugMode:true
  });
  F.modules.sync(s);
  C.settle(s);
  return s;
}
const cmd=(s,op,room,member)=>W.act(s,{type:'ship-watch',ship:s.activeShip,op,room,member});
function frameChecks(h,people,now){
  const decks=D.plans(h).map((_,level)=>motion.build(h,level,people));
  for(let i=0;i<42;i++){
    const poses=decks.flatMap(deck=>motion.frame(deck,i*.4,now+i*400));
    for(const p of poses)assert.ok(Number.isFinite(p.x+p.y+p.angle+p.gait),h.id);
    assert.equal(new Set(poses.map(p=>p.actor.p.id)).size,people.length,h.id+' missing patient');
    assert.equal(poses.length,people.length,h.id+' duplicate patient');
    if(i===12&&people.some(p=>p.evac))
      assert.ok(poses.some(p=>p.action==='stretcher'),h.id+' missing stretcher');
  }
}
F.logistics.hulls.forEach((h,tier)=>{
  const s=craft(tier);
  const drill=cmd(s,'debug-medevac');
  if(!C.crewAboard(s).length)assert.ok(drill.error);
  else {
    const p=C.crewAboard(drill.state).find(m=>m.injury);
    const start=p.injury.admitted;
    assert.equal(p.injury.until-start,W.ward(s).tile===6?90000:120000);
    assert.equal(C.manning(drill.state).missing,1);
    frameChecks(h,W.roster(drill.state,start),start);
    assert.equal(C.manning(cmd(drill.state,'debug-stand-down').state).missing,0);
  }
  for(const kind of ['fire','breach','bay']){
    const result=cmd(s,'debug-'+kind);
    if(kind==='bay'&&!C.gunMounts(s).length){assert.ok(result.error);continue;}
    const damaged=result.state;
    const [a]=W.emergencies(damaged);
    const team=W.roster(damaged,a.start);
    assert.equal(a.kind,kind);
    assert.equal(W.emergencies(damaged,a.end).length,0);
    assert.ok(W.rooms(s).some(r=>r.title===a.room));
    if(C.crewAboard(s).length)assert.ok(team.some(p=>p.responding&&p.room===a.room));
    frameChecks(h,team,a.start);
    const live={cap:{regen:20},accel:50,weapons:C.gunMounts(s).map(g=>({post:g.kind+':'+g.point}))};
    W.applyDamage(live,damaged,a.start);
    if(kind==='bay')assert.equal(live.weapons.filter(g=>g.offlineUntil===6).length,1);
    if(kind==='fire')assert.equal(live.cap.regen,15);
    if(kind==='breach')assert.equal(live.accel,40);
    W.tickDamage(live,15);
    assert.equal(live.cap.regen,20);
    assert.equal(live.accel,50);
    assert.ok(cmd(damaged,'priority','unknown').error);
    const priority=cmd(damaged,'priority',a.room).state;
    assert.ok(W.emergencies(priority)[0].end<=Date.now()+12000);
    assert.ok(cmd(priority,'priority',a.room).error);
    assert.equal(cmd(priority,'debug-stand-down').state.shipWatch.alerts.length,0);
  }
});
const s=craft(4);
s.debugMode=false;
assert.ok(cmd(s,'debug-medevac').error);
assert.ok(cmd(s,'debug-breach').error);
const medic={kind:'crew',id:'nurse',role:'medic',nick:'Nurse',level:2};
s.crew={members:[medic],taken:[]};
s.shipWatch.complement.slots[s.shipWatch.complement.included.length]=medic.id;
const damaged=structuredClone(s),now=Date.now();
damaged.hullHP=1;
const m=C.crewAboard(damaged)[0];
m.injury={serious:true,until:now+120000,what:'burns'};
W.observe(s,damaged,{type:'combat-resolve'},{},()=>0,now);
assert.equal(m.injury.until,now+90000);
assert.equal(W.emergencies(damaged).length,1);
const room=W.ward(s).title;
assert.ok(cmd(damaged,'stabilize',room,m.id).error,'casualty still being transported');
m.injury.transit.end=now-1;
const aided=cmd(damaged,'stabilize',room,m.id).state;
const patient=C.crewAboard(aided)[0];
assert.ok(patient.injury.until<=Date.now()+72000);
assert.ok(cmd(aided,'stabilize',room,m.id).error,'no repeat stabilizing');
const repaired=structuredClone(aided);
W.observe(aided,repaired,{type:'port-maintenance',service:'repair'},{});
assert.equal(W.emergencies(repaired).length,0);
assert.ok(C.injured(C.crewAboard(repaired)[0]));

// The combat hooks must apply and release damage even without a pinned deck.
const controls=require('node:vm').runInNewContext(
  require('node:fs').readFileSync(require.resolve('../game/deck-action'),'utf8')+'\nDeckAction',
  {ShipWatch:W,FrontierCrew:C});
const sim={options:{state:s},t:0,player:{hull:50,accel:50,cap:{regen:20},
  weapons:C.gunMounts(s).map(g=>({post:g.kind+':'+g.point}))}};
assert.match(controls.impact(sim,'rear'),/Fire/);
assert.equal(sim.player.cap.regen,15);
assert.equal(controls.impact(sim,'rear'),undefined);
sim.t=18;
controls.tick(sim);
assert.equal(sim.player.cap.regen,20);
assert.match(controls.impact(sim,'left'),/breach/);
assert.equal(sim.player.accel,40);
sim.t=36;
controls.tick(sim);
assert.equal(sim.player.accel,50);
assert.match(controls.impact(sim,'front'),/Weapon failure/);
assert.equal(sim.player.weapons.filter(g=>g.offlineUntil>sim.t).length,1);
console.log('Damage response, emergency effects, transport, medbay and stabilization checks passed.');
