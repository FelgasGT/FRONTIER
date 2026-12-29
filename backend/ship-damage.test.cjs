'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),L=F.logistics,M=F.modules,P=require('../game/ports')(F);
const C=require('../game/crew')(F),W=require('../game/watch')(F,C,require('../game/deckplans'));
const Radio=require('../game/receiver')(F,P);
const pilot=()=>{
  const s=F.create();
  L.init(s);
  M.sync(s);
  s.hullHP=M.stats(s).hull;
  return s;
};
function impact(before,type='combat-resolve',severity=.4){
  const s=structuredClone(before);
  s.hullHP=Math.max(1,s.hullHP-Math.ceil(M.stats(s).hull*severity));
  W.observe(before,s,{type},{},()=>.99);
  return s;
}
function step(s){
  W.observe({...s,location:'elsewhere'},s,{type:'jump'},{},()=>.99);
}
const fix=(s,part,op='service',room=W.stations(s)[part].title)=>W.act(s,{type:'ship-watch',ship:s.activeShip,op,room,part});
const original=pilot();
const base=M.stats(original);
const noise=impact(original,'ring-mine',.17);
assert.ok(M.condition(noise,'scanner').factor<1);
assert.ok(Radio.timeFor(noise)>Radio.timeFor(original));
assert.equal(M.condition(noise,'thrusters').factor,1);
assert.equal(W.breached(noise),false);
const drive=impact(original,'port-incident',.27);
assert.ok(M.condition(drive,'thrusters').factor<1);
assert.equal(W.breached(drive),false);
for(const type of ['combat-resolve','front-end','squad-hull','port-incident','ring-mine','scoop-finish','scoop-cancel']){
  const s=JSON.parse(JSON.stringify(impact(original,type)));
  assert.equal(W.breached(s),true,type);
  const fit=M.stats(s);
  assert.equal(fit.range,base.range);
  assert.equal(fit.surveyRange,base.surveyRange);
  assert.ok(fit.thrust<base.thrust);
  const hp=s.hullHP;
  step(s);
  assert.equal(s.hullHP,hp-1);
  s.hullHP=1;
  step(s);
  assert.equal(s.hullHP,1);
  assert.ok(fix(s,'bulkheads').error);
  assert.ok(fix(s,'bulkheads','brace','bogus').error);
  const patched=fix(s,'bulkheads','brace').state;
  patched.hullHP=11;
  assert.ok(fix(patched,'bulkheads','brace').error);
  for(let i=0;i<3;i++)step(patched);
  assert.equal(patched.hullHP,11);
  step(patched);
  assert.equal(patched.hullHP,10);
}
// Off-chart sorties and wingmen pay the same stress as regular jumps.
const temp=impact(original);
const hp=temp.hullHP;
const away={...temp,interstice:{site:true}};
W.observe(temp,away,{type:'receiver',op:'launch'},{},()=>.99);
assert.equal(away.hullHP,hp-1);
const home={...away,interstice:null};
W.observe(away,home,{type:'exit-interstice'},{},()=>.99);
assert.equal(home.hullHP,hp-2);
W.travelWear({...home,location:'elsewhere'},home,{type:'jump'});
assert.equal(home.hullHP,hp-3);
const engineer=impact(original);
engineer.crew={members:[{id:'tech',role:'engineer',first:'Bea',last:'Sky',nick:'Bea',level:2,kind:'crew'}]};
assert.equal(fix(engineer,'scanner','brace').state.shipWatch.patch.scanner,5);
engineer.cargo.goods={0:2,1:1};
const fixed=fix(fix(engineer,'bulkheads').state,'scanner').state;
assert.ok(!W.breached(fixed));
assert.equal(Radio.timeFor(fixed),Radio.timeFor(original));
assert.deepEqual(L.components(fixed.cargo),[0,0,0]);
assert.ok(fix(fixed,'scanner').error);
const station=impact(original);
station.credits=500;
for(const r of F.visibleCatalog(station,F.mainBubble,350,[],F.catalog,0,()=>true)){
  const star=F.generateSystem(station.seed,r),site=P.sites(station.seed,star).find(p=>p.services.includes('repair'));
  if(!site)continue;
  station.location=star.id;station.surveyed=[star.id];station.portDock=site.id;
  const bill=P.serviceQuote(station,site,'repair');
  const done=P.act(station,star,{type:'port-maintenance',site:site.id,service:'repair'},{},Date.now()).state;
  assert.equal(done.credits,500-bill.cost);
  assert.equal(M.serviceCost(done),0);
  assert.equal(M.stats(done).thrust,base.thrust);
  assert.equal(done.hullHP,base.hull);
  assert.ok(!W.breached(done));
  break;
}
assert.ok(station.portDock);
original.discoveries={escort:{step:2}};
assert.ok(Math.abs(M.stats(original).capRegen/base.capRegen-.82)<1e-8);
original.discoveries.escort.done=true;
assert.equal(M.stats(original).capRegen,base.capRegen);
console.log('Persistent damage, emergency patches, repairs, scanner and power draw checks passed.');
