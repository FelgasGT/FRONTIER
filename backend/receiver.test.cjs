'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js'),ports=require('../game/ports.js')(F);
const R=require('../game/receiver.js')(F,ports);
function cmd(s,op,extra={},time=1000){
  const t=s.radio?.track??s.interstice?.site;
  return R.act(s,{type:'receiver',op,id:t?.id,freq:t?.freq,...extra},time);
}
function ok(res){assert.ok(res.state,res.error);return res.state;}
function depart(s,target=s.interstice.target){
  const jump={type:'exit-interstice',target};
  const result=F.act(s,jump);
  assert.ifError(result.error);
  const arrived=ok(result);
  R.observe(s,arrived,jump);
  return arrived;
}
function record(s){
  const a=ok(cmd(s,'begin'));
  const early=cmd(a,'record',{},999+R.timeFor(a));
  assert.match(early.error,/complete reading/);
  const b=ok(cmd(a,'record',{},1000+R.timeFor(a)));
  assert.ok(cmd(b,'begin').error);
  assert.ok(cmd(b,'record').error);
  return JSON.parse(JSON.stringify(b));
}
function trace(kind,tier){
  let s=R.lab(kind,tier);
  assert.match(cmd(s,'begin',{freq:-1}).error,/Tune/);
  assert.ok(cmd(s,'resolve').error);
  for(let i=0;i<3;i++){
    s=record(s);
    if(s.radio.track.locked)break;
    const dest=R.suggestions(s,s.radio.track)[0];
    assert.ok(dest&&dest.ly<=F.range(s));
    s=R.travel(s,dest.id);
  }
  const t=s.radio.track;
  assert.equal(t.readings.length,tier>=3?2:3);
  assert.ok(F.distance(t,t.locked)<.00001);
  if(R.approach(s,t).error)s=R.travel(s,R.suggestions(s,t)[0].id);
  assert.equal(R.approach(s,t).error,'');
  return s;
}
const contacts=new Set();
for(const kind of Object.keys(R.kinds)){
  for(const tier of [0,1,2,3,4]){
    const s=trace(kind,tier),t=s.radio.track;
    contacts.add(t.freq);
    const trip=R.approach(s,t);
    assert.ok(cmd({...s,fuel:2*trip.fuel-1},'launch').error);
    assert.ok(cmd({...s,portDock:'Haven'},'launch').error);
    assert.ok(cmd(s,'resolve').error);
    assert.ok(cmd(s,'launch',{id:'forged'}).error);
    const visit=JSON.parse(JSON.stringify(ok(cmd(s,'launch',{x:0,y:0}))));
    assert.equal(visit.interstice.site.kind,kind);
    assert.equal(visit.interstice.target,s.location);
    assert.equal(visit.radio.track,undefined);
    assert.ok(F.distance(R.point(visit),t)<.00001);
    assert.equal(visit.fuel,s.fuel-trip.fuel);
    assert.ok(cmd(visit,'launch').error);
    assert.ok(cmd(visit,'resolve',{id:'forged'}).error);
    assert.ok(F.act(visit,{type:'jump',target:'0:0:1'}).error);
    const passed=depart(visit);
    assert.equal(passed.credits,s.credits);
    assert.equal(passed.radio.stories,undefined);
    assert.equal(passed.fuel,s.fuel-2*trip.fuel);
    assert.ok(cmd(passed,'launch',{id:t.id}).error);
    assert.ok(!R.contacts(passed).some(v=>v.id===t.id));
    const recovered=ok(cmd(visit,'resolve'));
    assert.ok(recovered.interstice.site.outcome);
    assert.ok(cmd(recovered,'resolve').error);
    const next=depart(recovered);
    assert.equal(next.interstice,undefined);
    assert.equal(next.fuel,s.fuel-2*trip.fuel);
    assert.equal(next.location,s.location);
    const archived=['civilian','military','science'].includes(kind);
    assert.equal(next.credits,s.credits+(archived?0:R.jobs[kind][1]));
    if(archived)assert.equal(next.fieldReports.at(-1).value,R.jobs[kind][1]);
    assert.ok(cmd(next,'resolve',{id:t.id}).error);
    assert.ok(!R.contacts(next).some(v=>v.id===t.id));
    if(R.jobs[kind][3])assert.equal(next.cargo.goods[R.jobs[kind][3]],R.jobs[kind][4]);
    const minimal=ok(cmd({...s,fuel:2*trip.fuel},'launch'));
    assert.equal(depart(ok(cmd(minimal,'resolve'))).fuel,0);
  }
}
assert.equal(contacts.size,10);
function follow(kind,jumps){
  let s=depart(ok(cmd(ok(cmd(trace(kind,0),'launch')),'resolve')));
  for(let i=1;i<jumps;i++){
    const before=F.modules.stats(s).cargoMass;
    s=R.travel(s,s.location==='0:0:2'?'0:0:1':'0:0:2');
    if(kind==='organism')assert.equal(F.modules.stats(s).cargoMass,before+1);
  }
  return s;
}
let s=follow('organism',3);
assert.equal(s.cargo.evidence.organism,4);
const decide=(s,kind,action)=>cmd(s,'decide',{kind,action});
assert.ok(decide(s,'organism','culture').error);
assert.equal(ok(decide(s,'organism','vent')).cargo.evidence.organism,undefined);
s=R.travel(s,s.home.system,true);
assert.equal(s.cargo.evidence.organism,undefined);
assert.equal(s.radio.stories.organism.mass,4);
for(const action of ['burn','culture','contain']){
  const closed=ok(decide(s,'organism',action));
  assert.equal(R.timeFor(closed),action==='culture'?4600:5600);
  assert.ok(decide(closed,'organism','culture').error);
}
s=follow('returning',5);
assert.ok(s.radio.stories.returning.notes[0].includes('0 ly'));
s=R.travel(s,s.home.system,true);
assert.equal(s.radio.stories.returning.stage,'echo');
assert.ok(ok(decide(s,'returning','answer')).radio.stories.returning.done);
s=follow('cartographer',3);
assert.equal(s.radio.stories.cartographer.map.at(-1).id,s.home.system);
s=R.travel(s,s.home.system);
assert.equal(s.radio.stories.cartographer.stage,'watching');
assert.ok(ok(decide(s,'cartographer','watch')).radio.stories.cartographer.done);
// Passive radio watch. A detection comes from travel, never a scanner refresh.
s=F.create();F.logistics.init(s);F.modules.sync(s);
assert.deepEqual(R.contacts(s),[]);
function arrive(from,target){
  const command={type:'jump',target};
  const state=ok(F.act({...from,surveyed:[...F.surveys(from),target]},command,Date.now(),false));
  R.observe(from,state,command);
  return JSON.parse(JSON.stringify(state));
}
const quiet=arrive(s,'0:0:1');
assert.equal(R.hasDetection(quiet),false);
assert.deepEqual(R.contacts(quiet),[]);
assert.equal(R.hasDetection(arrive(arrive(quiet,'0:0:0'),'0:0:1')),false);
s=arrive(s,'0:0:3');
assert.equal(R.hasDetection(s),true);
assert.match(s.log[0].text,/Kestrel.*Scanner.*Long range/);
assert.equal(R.contacts(s).length,1);
const a=R.contacts(s)[0];
const back=arrive(arrive(s,'0:0:0'),'0:0:3');
assert.deepEqual(R.contacts(back),[a]);
assert.equal(back.log.filter(v=>v.text.includes('Transmission detected at Kestrel')).length,1);
back.radio.tier=4;
assert.deepEqual(R.contacts(back),[a]);
back.radio.resolved=[a.id];
assert.deepEqual(R.contacts(back),[]);
assert.ok(cmd(back,'begin',{id:a.id,freq:a.freq}).error);
assert.ok(cmd(quiet,'begin',{id:a.id,freq:a.freq}).error);
// Two-stage server clock, real travel, upgrades, no client-provided source.
assert.ok(cmd(s,'begin',{id:'forged',freq:10}).error);
assert.ok(cmd(s,'upgrade',{tier:1}).error);
const started=ok(cmd(s,'begin',{id:a.id,freq:a.freq,kind:'organism',locked:true}));
assert.equal(started.radio.track.kind,a.kind);
assert.ok(!started.radio.track.locked);
assert.equal(s.radio.track,undefined);
assert.equal(R.hasDetection(started),false);
s=ok(cmd(started,'record',{},6600));
const dest=R.suggestions(s,s.radio.track)[0],jump={type:'jump',target:dest.id};
s.surveyed=[...F.surveys(s),dest.id];
const next=ok(F.act(s,jump,Date.now(),false));
R.observe(s,next,jump);
assert.deepEqual(R.contacts(next),[s.radio.track]);
assert.equal(next.radio.track.readings.length,1);
assert.equal(record(next).radio.track.readings.length,2);
assert.equal(ok(cmd(s,'drop')).radio.track,undefined);
s.portDock='station';s.credits=5000;
for(let tier=1;tier<5;tier++){
  const before=s.credits;
  s=ok(cmd(s,'upgrade',{tier}));
  assert.equal(s.credits,before-R.array(s).cost);
  assert.ok(cmd(s,'upgrade',{tier}).error);
}
console.log('Signal receiver passed · 10 contacts × 5 arrays, live travel, rewards, quarantine, observer and echo.');
