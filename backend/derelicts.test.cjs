'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),C=require('../game/crew')(F);
const D=require('../game/derelicts')(F,C,require('../game/deckplans'),require('../game/ports')(F));
const now=Date.now();
const s=F.logistics.init(F.create());
Object.assign(s,F.logistics.newShip('demo',0),{activeShip:'demo'});
F.modules.sync(s);
C.settle(s,now);
const all=new Map();
for(let i=0;i<2000;i++){
  const check={...s,seed:i,surveyed:[s.location]};
  const site=D.contact(check);
  if(site)all.set(site.hull,check);
}
assert.equal(all.size,8);
let injuries=0;
for(const original of all.values()){
  let current=original;
  const site=D.contact(original);
  assert.equal(D.contact({...current,surveyed:[]}),null);
  assert.equal(D.contact({...current,interstice:{}}),null);
  const rooms=D.rooms(site),bridge=rooms.find(r=>r.bridge),regular=rooms.filter(r=>!r.bridge);
  assert.ok(bridge.locked);
  const team=D.hands(current,now).map(m=>m.id).slice(0,2);
  assert.equal(team.length,2);
  const cmd={type:'derelict',op:'search',id:site.id,step:0,team,room:regular[0].key};
  for(const bad of [{team:[]},{team:['phantom']},{team:[team[0],team[0]]},{room:bridge.key},{room:'0/120'},
    {team:[...team,'x']},{id:'another'},{step:2},{op:'debug'},{drill:true}])
    assert.ok(D.act(current,{...cmd,...bad},now).error);
  assert.ok(D.act({...current,portDock:'site'},cmd,now).error);
  const full=structuredClone(current);
  F.logistics.adjustGood(full.cargo,3,F.logistics.stackSize*F.logistics.spaces(full));
  assert.ok(D.act(full,cmd,now).error);
  let hold=F.logistics.components(current.cargo);
  const itinerary=[regular[0],regular[1],bridge];
  for(const [step,room] of itinerary.entries()){
    const command={...cmd,room:room.key,step};
    const result=D.act(current,command,now);
    assert.ok(result.state,result.error);
    assert.deepEqual(D.act(current,command,now),result);
    assert.equal(result.derelict.complete,step===2);
    hold=hold.map((n,i)=>n+room.loot[i]);
    current=JSON.parse(JSON.stringify(result.state));
    assert.deepEqual(F.logistics.components(current.cargo),hold);
    assert.equal(current.fieldReports?.length??0,room.bridge?1:0);
    if(room.bridge)assert.equal(current.fieldReports[0].value,D.recorderValue);
    if(result.derelict.injured){
      injuries++;
      assert.ok(C.injured(D.hands(current,now).find(m=>m.id===result.derelict.injured),now));
    }
    assert.ok(D.act(current,command,now).error);
    assert.ok(D.act(current,{...command,step:step+1},now).error);
  }
  assert.equal(D.contact(current),null);
  assert.equal(D.inspect(current).log.length,3);
  assert.equal(original.derelicts,undefined);
}
assert.ok(injuries>0);
const debug={...s,debugMode:true};
let practice=D.act(debug,{type:'derelict',op:'debug'},now).state;
const drill=D.inspect(practice,true);
const search={op:'search',id:drill.id,team:[D.hands(practice)[0].id],step:0,room:D.rooms(drill).find(r=>!r.bridge).key,drill:true};
assert.ok(D.act({...practice,debugMode:false},search,now).error);
const result=D.act(practice,search,now);
assert.equal(result.derelict.drill,true);
assert.deepEqual(result.state.cargo,s.cargo);
assert.deepEqual(result.state.shipWatch,s.shipWatch);
assert.ok(!result.state.derelicts.sites);
assert.ok(!result.state.fieldReports);
practice=D.act(result.state,{op:'debug'},now).state;
assert.ok(D.act(practice,search,now).error);
assert.equal(D.inspect(practice,true).log.length,0);
console.log('Eight derelicts, live salvage and injury, boarding checks, replay protection and isolated drill passed.');
