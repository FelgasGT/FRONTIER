'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),L=F.logistics,M=F.modules;
const hull=id=>L.hulls.findIndex(h=>h?.id===id);
function fixture(id){
  const state=F.create();
  L.init(state);
  Object.assign(state,L.newShip(state.activeShip,hull(id)));
  state.home={system:state.location,docked:true,buildings:{shipyard:2,factory:1,dock:1},
    routes:[],ships:[L.newShip(state.activeShip,hull(id)),L.newShip('small',hull('pathfinder'))],
    stock:{},jobs:{},research:[]};
  state.resources=[1000,1000,1000];
  M.sync(state);
  return state;
}
const mount=(i,id)=>({type:'module-mount',target:'hangar/'+i,tier:hull(id)});
const clear=i=>({type:'module-unmount',target:'hangar/'+i});
function change(s,action){
  const result=F.act(s,action);
  assert.ifError(result.error);
  assert.ok(result.state);
  return result.state;
}
for(const id of ['supercarrier','ark','gantry']){
  let s=fixture(id);
  const empty=M.stats(s).mass;
  assert.deepEqual(M.hangarSlots(s),[null,null,null,null]);
  const flight=['wasp','lark','mule','needle'];
  for(const [i,tiny] of flight.entries())s=change(s,mount(i,tiny));
  assert.equal(M.stats(s).mass,empty+flight.reduce((sum,id)=>sum+L.hulls[hull(id)].mass,0));
  assert.deepEqual(M.hangarSlots(JSON.parse(JSON.stringify(s))),flight);
  assert.ok(M.quote(s,mount(0,'wasp')).error);
  const paid=s.resources;
  s=change(s,clear(0));
  assert.equal(s.home.moduleStock['hangar/wasp'],1);
  s=change(s,mount(1,'wasp'));
  assert.equal(s.home.moduleStock['hangar/wasp'],0);
  assert.equal(s.home.moduleStock['hangar/lark'],1);
  assert.deepEqual(M.hangarSlots(s),[null,'wasp','mule','needle']);
  assert.deepEqual(s.resources,paid);
  const pilot=s.activeShip;
  s=change(s,{type:'base-select',target:'small'});
  assert.deepEqual(M.hangarSlots(s),[]);
  s=change(s,{type:'base-select',target:pilot});
  assert.deepEqual(M.hangarSlots(s),[null,'wasp','mule','needle']);
}
let s=fixture('supercarrier');
assert.ok(M.quote(fixture('pathfinder'),mount(0,'wasp')).error);
for(const index of [4,-1,1.5,'01','','0/foo'])assert.ok(M.quote(s,mount(index,'wasp')).error);
for(const id of ['vanguard','ark','bad-id'])assert.ok(M.quote(s,mount(0,id)).error);
assert.ok(M.quote(s,clear(2)).error);
s.home.buildings.shipyard=1;
assert.ok(M.quote(s,mount(0,'needle')).error);
s.resources=[0,0,0];
assert.ok(M.quote(s,mount(0,'lark')).error);
s.home.docked=false;
assert.match(M.quote(s,mount(0,'lark')).error,/Land/);
s.debugMode=true;
s=change(s,mount(0,'needle'));
s.debugMode=false;
s.home.docked=true;
s=change(s,clear(0));
assert.equal(s.home.moduleStock?.['hangar/needle'],undefined);
assert.deepEqual(s.resources,[0,0,0]);
console.log('Carrier launch pad fitting, billing, boarding, storage and validation passed.');
