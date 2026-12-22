'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js'),P=require('../game/ports.js')(F),O=require('../game/operations.js')(F,P);
const s=F.create(),now=41000*43200000;
F.logistics.init(s);F.modules.sync(s);s.hullHP=40;
const stars=F.visibleCatalog(s,F.mainBubble,490,[],F.catalog,0,()=>true);
let star,site;
for(const r of stars){
  if(F.distance(F.worldPoint(r),F.mainBubble)<360)continue;
  const system=F.generateSystem(s.seed,r),port=P.sites(s.seed,system)[0];
  if(port&&P.situation(system,port,now).sides.length){star=system;site=port;break;}
}
assert.ok(site);
s.location=star.id;s.surveyed=[star.id];
const info=P.report(s,star,site,{},now);
assert.ok(info.relief);
assert.equal(info.zone,'Borderlands');
function launch(side,ledger={},pilot=s){
  const result=O.act(pilot,star,ledger,{type:'front-start',side},now);
  assert.ok(result.state,result.error);return result.state;
}
function win(pilot,ledger={}){
  return O.act(pilot,star,ledger,{type:'front-end',outcome:'win',hp:23},now+12000);
}
const success=win(launch(0));
assert.equal(success.state.credits,P.wallet(s)+300);
assert.equal(success.state.factionReputation.vane_krupp,5);
assert.ok(success.state.systemFault);
assert.ok(O.act(success.state,star,{}, {type:'front-end'},now).error);
assert.ok(O.act(success.state,star,{}, {type:'front-start',side:0},now).error);
let ledger=success.ledger;
for(let i=0;i<2;i++)ledger=win(launch(0,ledger),ledger).ledger;
assert.equal(P.report(s,star,site,ledger,now).winner,0);
assert.ok(O.act(s,star,ledger,{type:'front-start',side:1},now).error);
assert.equal(win(launch(1)).state.factionReputation.freehold,5);
assert.equal(win(launch(2)).state.factionReputation.freehold,-5);
const aid=win(launch('escort'));
assert.ok(!P.report(s,star,site,aid.ledger,now+12000).relief);
const damaged=success.state;
damaged.cargo.materials=[3,1,0];
const bypass=O.act(damaged,star,{}, {type:'field-repair',bypass:true},now).state;
const fixed=O.act(bypass,star,{}, {type:'field-repair'},now).state;
assert.ok(F.modules.stats(damaged).thrust<F.modules.stats(bypass).thrust);
assert.ok(F.modules.stats(fixed).thrust>F.modules.stats(bypass).thrust);
assert.deepEqual(F.logistics.components(fixed.cargo),[0,0,0]);
assert.ok(O.act({...s,portDock:site.id},star,{}, {type:'front-start',side:0},now).error);
const D=require('../game/discoveries.js')(F,P,require('../game/comets.js'));
const recovery=require('../game/operations.js')(F,P,D);
const pilot=structuredClone(s);
D.begin(pilot,'convoy');
const mission={type:'front-start',side:'convoy',step:0,action:'record'};
const enter=pilot=>recovery.act(pilot,star,{},mission,now);
assert.match(enter(pilot).error,/Prospector/);
pilot.layout.grid.push({kind:'survey',tier:2,at:28});
pilot.layout.weapons=[1,0];
const flight=enter(pilot).state;
assert.ok(flight.sortie);
assert.equal(flight.discoveries.convoy.step,0);
const leave=(outcome,delay,ammo)=>recovery.act(flight,star,{},{
  type:'front-end',outcome,hp:35,ammo:{Kinetic:ammo}
},now+delay).state;
const retreat=leave('retreat',7500,17);
assert.equal(retreat.hullHP,35);
assert.equal(retreat.ammo.Kinetic,17);
assert.equal(retreat.discoveries.convoy.step,0);
assert.ok(enter(retreat).state.sortie);
assert.equal(leave('win',500,24).discoveries.convoy.step,0);
const recovered=leave('win',7300,999);
assert.equal(recovered.ammo.Kinetic,24);
assert.equal(recovered.discoveries.convoy.step,1);
assert.ok(!recovered.sortie);
assert.ok(enter(recovered).error);
console.log('Fleet, market and repair checks passed',star.name);
