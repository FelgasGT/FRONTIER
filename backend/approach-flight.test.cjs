'use strict';
const assert=require('node:assert/strict');
const Flight=require('../game/approach');
const F=require('../game/engine');

for(const kind of ['rescue','wreck']){
  for(const area of ['space','field','planet','moon']){
    assert.equal(Flight.supports({kind,area}),['space','field'].includes(area));
    assert.equal(Flight.supports({kind,area,pending:true}),false);
  }
}
assert.equal(Flight.supports({kind:'derelict',resume:true}),false);
assert.equal(Flight.supports({kind:'beacon',area:'space'}),false);
assert.equal(Flight.supports(null),false);

for(const L of [54,104,300,648]){
  for(const kind of ['rescue','wreck','derelict']){
    const p={L,top:200,accel:74,a:-Math.PI/2,va:0,vx:0,vy:0};
    const a=Flight.create({kind,area:'space'},p,{},F.approachLimits);
    assert(!a.near);
    assert.equal(a.match,' ');
    assert.equal(a.grab,'f');
    for(let i=0;i<100;i++)Flight.step(a,p,.02,true);
    assert.equal(a.held,0);
    // Fly the bow into range. Closing too quickly, turning the bow too fast, or
    // interrupting the hold must not complete the encounter.
    p.x=a.ax;p.y=a.ay+L*.46+45;
    p.vy=-90;
    Flight.step(a,p,.02,true);
    assert(a.near&&!a.ready);
    assert.equal(a.held,0);
    p.vy=a.vy;p.vx=a.vx;
    p.va=2;
    Flight.step(a,p,.02,true);
    assert(!a.ready);
    p.va=0;
    Flight.step(a,p,.02,true);
    assert(a.ready&&a.held>0);
    Flight.step(a,p,.02,false);
    assert.equal(a.held,0);
    for(let i=0;i<Math.ceil(a.hold/.02)+1;i++)assert.equal(Flight.step(a,p,.02,true),false);
    assert(a.proof&&a.proof.hold===a.hold);
    const proof={...a.proof};
    assert.equal(Flight.step(a,p,.6,false),true);
    assert.deepEqual(a.proof,proof);
  }
}
const remapped=Flight.create({kind:'rescue'}, {L:104,a:0,va:0,top:320,vx:0,vy:0},{thrust:' ',strafeRight:'f'},F.approachLimits);
for(const key of [remapped.match,remapped.grab])assert(![' ','f'].includes(key));
assert.notEqual(remapped.match,remapped.grab);
console.log('Bow coupling, hold, speed limits, remapping and contact routing passed.');
