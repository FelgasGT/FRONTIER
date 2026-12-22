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
assert.deepEqual(fixed.cargo.materials,[0,0,0]);
assert.ok(O.act({...s,portDock:site.id},star,{}, {type:'front-start',side:0},now).error);
console.log('Fleet, market and repair checks passed',star.name);
