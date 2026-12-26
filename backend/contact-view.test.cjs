'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine');
const {track}=require('../game/contact-view')(F);
const extent=(angle,flat)=>Math.min(240,110/Math.hypot(Math.sin(angle+.25),flat*Math.cos(angle+.25)));
for(const kind of ['wreck','rescue','relay','dust','patrol','front','faint']){
  const row={kind,id:'0:0:1/'+kind},system='0:0:1';
  const orbit=track(system,row,extent,.5),period=2*Math.PI/orbit.rate;
  const again=track(system,row,extent,.5);
  // A contact keeps its phase after reopening the chart or resolving a neighbour.
  assert.deepEqual(again.at(14),orbit.at(14));
  assert.ok(Math.hypot(orbit.at(period).x-orbit.at(0).x,orbit.at(period).y-orbit.at(0).y)<1e-8);
  const halves=[];
  for(const near of [false,true]){
    let arc;
    orbit.arc({moveTo(){},ellipse(...args){arc=args;}},near);
    assert.ok(arc);
    halves.push(arc);
  }
  let previous,nearCount=0;
  for(let i=0;i<800;i++){
    const p=orbit.at(period*i/800);
    const [cx,cy,a,b,angle,start,end]=halves[+p.near];
    const c=Math.cos(angle),s=Math.sin(angle);
    const u=((p.x-cx)*c+(p.y-cy)*s)/a;
    const v=((p.y-cy)*c-(p.x-cx)*s)/b;
    assert.ok(Math.abs(u*u+v*v-1)<1e-8,'object stays on its guide');
    assert.ok(v>=0?start===0:end===Math.PI*2);
    if(p.near)nearCount++;
    if(previous)assert.ok(Math.hypot(p.x-previous.x,p.y-previous.y)<.012*a,'no jumps between orbit halves');
    previous=p;
  }
  assert.ok(nearCount>350&&nearCount<450);
}
console.log('Orbital contact paths, depth and motion passed.');
