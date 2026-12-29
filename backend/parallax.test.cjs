'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js');
const R=require('../game/receiver.js')(F,require('../game/ports.js')(F));
const previous='0:0:9002479:3',arrival='0:0:9002479:0',rogue='0:0:9002479:4';
const roundTrip=s=>JSON.parse(JSON.stringify(s));
function visible(s,id){
  const record=F.recordAt(s.seed,id);
  assert.equal(record.type,'Rogue system');
  // Both ordinary fog reveal and callers that unconditionally keep every result.
  const center=F.worldPoint(record);
  const inView=stars=>stars.some(star=>star.id===id);
  const normal=inView(F.visibleCatalog(s,center,1,[center]));
  assert.equal(inView(F.visibleCatalog(s,center,1,[],F.catalog,0,()=>true)),normal);
  return normal;
}
function mark(s,pick,extra={}){
  return R.act(s,{type:'receiver',op:'parallax',target:pick.id,source:pick.source,from:R.previous(s),...extra});
}
function ok(result){
  assert.ok(!result.error,result.error);
  return roundTrip(result.state);
}
// A routine jump, without ever having opened the receiver, supplies both exposures.
const before=F.create();
F.logistics.init(before);
F.modules.sync(before);
Object.assign(before,{location:previous,cell:F.address(previous).cell,visited:[previous]});
before.deepScans[arrival]=F.recordAt(before.seed,arrival).type;
assert.equal(R.parallax(before),null);
const jump={type:'jump',target:arrival};
const s=ok(F.act(before,jump));
R.observe(before,s,jump);
assert.equal(R.previous(s),previous);
assert.equal(s.location,arrival);
const pick=R.parallax(s);
assert.equal(pick.id,rogue);
assert.ok(Number.isInteger(pick.source)&&pick.source>=0&&pick.source<7);
assert.ok(pick.ly>0&&pick.ly<=F.range(s)&&pick.baseline>0);
assert.deepEqual(R.parallax(roundTrip(s)),pick);
assert.equal(visible(s,rogue),false);
assert.equal(visible(s,'0:0:9002300:11'),false,'Lightless Anchorage also requires a sweep');
assert.equal(F.planner.plan(s,rogue),null);
assert.ok(F.deepQuote(s,rogue));
assert.ok(F.act(s,{type:'deep',target:rogue,proof:'Rogue system'}).error);
assert.ok(F.act(s,{type:'bookmark-add',target:rogue}).error);
assert.ok(F.jumpQuote(s,rogue).error);
const debug={...s,debugMode:true};
assert.ok(F.jumpQuote(debug,rogue,true).error);
assert.ok(F.act(debug,{type:'debug-teleport',target:rogue}).error);
assert.ok(F.intersticeQuote({...debug,interstice:{target:previous,...F.worldPoint(F.originFor(s))}},rogue).error);
assert.equal(visible({...s,visited:[...s.visited,rogue]},rogue),true);
assert.equal(visible({...s,surveyed:[rogue]},rogue),true);

// Server recomputes the lock. A stale baseline, a different real target or a wrong point never charts it.
for(const bad of [{from:arrival},{target:'0:0:9002300:11'},{source:(pick.source+1)%7},{source:undefined}])
  assert.ok(mark(s,pick,bad).error);
assert.ok(mark({...s,interstice:{target:previous}},pick).error);
const track=R.lab('salvage').radio.track;
(s.radio??={}).track=track;
const found=ok(mark(s,pick));
assert.equal(s.deepScans[rogue],undefined);
assert.equal(found.deepScans[rogue],'Rogue system');
assert.equal(visible(found,rogue),true);
assert.equal(visible(s,rogue),false,'A second pilot must obtain their own fix');
assert.deepEqual(found.radio.track,track);
for(const key of ['location','fuel','visited','surveyed'])assert.deepEqual(found[key],s[key]);
const next=R.parallax(found);
assert.equal(next.id,'0:0:8996480:4');
assert.ok(next.ly>pick.ly);
assert.equal(visible(found,next.id),false);
assert.equal(visible(ok(mark(found,next)),next.id),true);
assert.ok(mark(found,pick).error);
assert.ok(!F.jumpQuote(found,rogue).error);
assert.ok(F.jumpQuote({...found,fuel:0},rogue).error);
assert.equal(ok(F.act(found,{type:'jump',target:rogue})).location,rogue);

// The isolated Signal lab exercises exactly the live command on each array tier.
for(const [tier] of R.arrays.entries()){
  const pilot=R.parallaxLab(tier),hit=R.parallax(pilot);
  assert.ok(hit&&hit.ly<=R.parallaxRange(pilot));
  assert.equal(ok(mark(pilot,hit)).deepScans[hit.id],'Rogue system');
  assert.equal(R.parallaxLab(tier).deepScans[hit.id],undefined);
}
console.log('Parallax passed · hidden rogues, jump exposures, lock validation, pilot isolation, travel and lab arrays.');
