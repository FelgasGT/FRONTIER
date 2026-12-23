'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js');
const W=require('../game/world-motion.js')(F);
const seed=F.create().seed;
const system=id=>F.generateSystem(seed,F.recordAt(seed,id));
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);
const turn=2*Math.PI;
const ocean=system('0:0:29915997:11'), giant=system('0:0:29915997:9');
const saved=JSON.stringify([ocean,giant]);

// Check against the projected direction to the parent at both limbs and
// halfway between, including many complete turns on a long session.
function checkLock(star,index,moonIndex,flatten){
  const planet=star.planets[index];
  const body=moonIndex==null?planet:planet.moons[moonIndex];
  const orbit=W.track(planet,index,moonIndex);
  const model=W.model(star,body,index,moonIndex);
  assert.equal(model.locked,true);
  near(model.rate,orbit.rate);
  for(const time of [0,71,251,3600,1e6]){
    const theta=orbit.phase+time*orbit.rate;
    const frame=W.frame(model,time);
    const pin=W.project(-1,0,frame);
    near(pin.x,-Math.cos(theta));
    near(pin.y,-flatten*Math.sin(theta));
    near(pin.z,-Math.sqrt(1-flatten**2)*Math.sin(theta));
    if(moonIndex==null){
      near(pin.x,frame.sun.x);
      near(pin.y,frame.sun.y);
      near(pin.z,frame.sun.z);
    }
  }
}
checkLock(ocean,1,null,.31);
checkLock(giant,3,0,.69);
near(W.track(ocean.planets[1],1).rate,turn/590);
const planet=giant.planets[3];
assert.equal(W.model(giant,planet.moons[1],3,1).locked,false);
const rings={angle:-.32,flatten:.38};
const free=W.model(giant,planet,3,null,rings);
assert.equal(free.locked,false);
near(free.tilt,rings.angle);
near(Math.sin(free.pitch),rings.flatten);
assert.deepEqual(free,W.model(giant,planet,3,null,rings));
assert.equal(W.model({type:'Rogue system'},ocean.planets[1],1).locked,false);
assert.equal(W.model(ocean,ocean.planets[1],1,null,rings).locked,false);
const pin=t=>W.project(.15,.08,W.frame(free,t));
const period=turn/Math.abs(free.rate);
assert.ok(period>=60&&period<=75);
assert.ok(pin(0).z>0&&pin(period/2).z<0);
for(const key of Object.keys(pin(0)))near(pin(0)[key],pin(period)[key]);
// The camera may rotate, but the lit side always points back toward
// the system center, even when the surface turns in the other direction.
for(const star of [ocean,giant]){
  star.planets.forEach((body,index)=>{
    const spin=W.model(star,body,index);
    const orbit=W.track(body,index);
    for(const plane of [0,.38]){
      for(const time of [0,122,367,1102]){
        const theta=orbit.phase+time*orbit.rate;
        const x=Math.cos(theta),y=Math.sin(theta)*.31;
        const frame=W.frame(spin,time,plane);
        const sun=frame.sun;
        near(sun.x,-x*Math.cos(plane)+y*Math.sin(plane));
        near(sun.y,-x*Math.sin(plane)-y*Math.cos(plane));
        near(sun.z,-Math.sin(theta)*Math.sqrt(1-.31**2));
        near(Math.hypot(sun.x,sun.y,sun.z),1);
        if(spin.locked){
          const pin=W.project(-1,0,frame);
          near(pin.x,sun.x);
          near(pin.y,sun.y);
        }
        body.moons?.forEach((moon,i)=>{
          const satellite=W.model(star,moon,index,i);
          assert.deepEqual(W.frame(satellite,time,plane).sun,sun);
          assert.ok(Math.abs(satellite.rate)<=turn/60);
        });
      }
    }
    assert.ok(Math.abs(spin.rate)<=turn/60);
  });
}
assert.equal(W.frame(W.model({type:'Rogue system'},planet,3),0).sun,null);
assert.equal(W.frame(W.model(null,planet),0).sun,null);
assert.equal(JSON.stringify([ocean,giant]),saved);
console.log('Planet spin, locked orbits, stellar illumination and marker projection passed');
