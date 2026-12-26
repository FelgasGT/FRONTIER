'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine');
function fixture(location){
  return Object.assign(F.logistics.init(F.create()),{location,cell:F.address(location).cell,surveyed:[location],faintScans:[]});
}
const eos=fixture('0:0:1'),drift=fixture('0:0:285:10');
function approach(s,site,kind){
  const {range:distance,speed,hold}=F.approachLimits[kind];
  return {type:'investigate',target:s.location+'/'+site,approach:{distance,speed,hold}};
}
for(const [state,site,kind,live] of [
  [eos,'rescue','rescue',true],[eos,'wreck','wreck',false],
  [drift,'field-0','wreck',false],[drift,'field-2','rescue',false],
  [fixture('0:0:5:2'),'field-1','rescue',true]
]){
  const cmd=approach(state,site,kind),a=cmd.approach;
  const {mode,signal}=F.investigationCheck(state,cmd);
  assert.equal(mode,'approach');
  assert.equal(signal.kind,kind);
  for(const delta of [{distance:a.distance+.01},{speed:a.speed+.01},{hold:a.hold-.01}]){
    assert.ok(F.act(state,{...cmd,approach:{...a,...delta}}).error);
  }
  const res=F.act(state,cmd);
  assert.ifError(res.error);
  if(live)assert.equal(res.state.rescueOffers[cmd.target].approached,true);
  else assert.ok(res.state.investigated.includes(cmd.target));
  assert.ok(F.act(res.state,cmd).error);
}
const cmd=approach(eos,'rescue','rescue');
for(const lock of [{battle:{}},{scoop:{}},{sortie:{}},{portDock:{}},{home:{docked:true}},{clanDocked:'id'},{interstice:{}},{surveyed:[]}]){
  assert.ok(F.investigationCheck({...eos,...lock},cmd).error);
}
assert.ok(F.investigationCheck(drift,cmd).error);
for(const site of ['site1','bio2','site0','derelict']){
  assert.ok(F.act(eos,approach(eos,site,'wreck')).error);
}
assert.ok(F.act(drift,approach(drift,'site3','wreck')).error);
const here=F.generateSystem(eos.seed,F.originFor(eos));
for(const signal of here.signals.filter(x=>['rescue','wreck'].includes(x.kind))){
  const proof=F.signalPuzzle(eos.seed,signal).answer;
  const old={type:'investigate',target:signal.id,proof};
  assert.ifError(F.act(eos,old).error);
  assert.ok(F.act(eos,{...old,proof:'incorrect'}).error);
  for(const bad of [null,undefined,[],{},true,'1',{...cmd.approach,speed:'0'},{...cmd.approach,distance:NaN},
    {...cmd.approach,hold:Infinity},{...cmd.approach,distance:-1},{...cmd.approach,speed:-1}]){
    assert.ok(F.act(eos,{...old,approach:bad}).error);
  }
}
console.log('Approach proof, flight guards, replay and legacy investigations passed.');
