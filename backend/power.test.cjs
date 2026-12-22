'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js'),M=F.modules;
const s=F.create();F.logistics.init(s);M.sync(s);
s.home={system:s.location,planet:'Port',docked:true,buildings:{dock:1},stock:{},jobs:{},routes:[],ships:[{hull:0,id:s.activeShip},{id:'P-02',hull:0,drive:0,tank:0,weapon:0}]};
const route=(pilot,routing)=>F.act(pilot,{type:'power-route',routing},Date.now());
const base=M.stats(s);
assert.deepEqual(M.routingOf(s),[2,2,2,2]);
for(const routing of [[],[5,1,1,1],[0,0,0,0],[-1,3,3,3],[2.5,1.5,2,2],['2',2,2,2],null])
  assert.ok(route(s,routing).error);
for(const key of ['scoop','sortie','battle','interstice'])
  assert.ok(route({...s,[key]:{}},[2,2,2,2]).error);
for(const routing of Object.values(M.powerPresets)){
  const result=route(s,routing);
  assert.ok(!result.error,result.error);
  const fit=M.stats(result.state);
  assert.equal(fit.utilityFactor,M.powerScale(routing[3]));
  assert.ok(Math.abs(fit.thrust-base.thrust*M.powerScale(routing[0]))<.001);
  assert.ok(Math.abs(fit.capRegen-base.capRegen*M.powerScale(routing[1]))<.001);
  assert.equal(fit.cargoMass,base.cargoMass);
}
const a=route(s,M.powerPresets.Mining).state;
const board=(pilot,target)=>F.act(pilot,{type:'base-select',target},Date.now()).state;
const b=board(a,'P-02');
assert.equal(b.activeShip,'P-02');
assert.deepEqual(M.routingOf(b),M.powerPresets.Balanced);
assert.deepEqual(M.routingOf(board(b,s.activeShip)),M.powerPresets.Mining);
console.log('Power validation, loadouts, operating limits and per-ship recall passed');
