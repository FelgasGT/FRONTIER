'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine');
const BinaryOrbits=require('../game/binary-orbits')(F);
const motion=require('../game/world-motion')(F);
const ContactView=require('../game/contact-view')(F);
const close=(a,b)=>assert.ok(Math.abs(a-b)<.00001,a+' vs '+b);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

for(const kind of Object.keys(F.binaryKinds)){
  for(let seed=0;seed<12;seed++){
    const star=F.binaryExample(kind,'test-binary/'+seed);
    const mass=[star.primaryMass,...star.companions.map(c=>c.mass)];
    const angle=seed/11*25*Math.PI/180;
    const orbit=BinaryOrbits.layout(star,angle);
    const band=orbit.contacts,wide=kind==='wide_binary';
    const planeRadius=(p,q)=>Math.hypot(p.x-q.x,(p.y-q.y)/motion.planetFlatten);
    const contact=ContactView.track(star.id,{id:'rescue'},null,motion.speed,band);
    assert.equal(band.anchor,wide?0:'center');
    const focus=BinaryOrbits.layout(star,angle,true);
    const near=orbit.at(orbit.periastron),far=orbit.at(orbit.periastron+orbit.period/2);
    close(near.activity,1);
    assert.ok(far.activity<.001);
    const e=star.binaryEccentricity;
    close(distance(near[0],near[1])/distance(far[0],far[1]),(1-e)/(1+e));
    if(kind==='be_neutron_binary'){
      assert.ok(distance(near[0],near[1])<3.5*orbit.radii[0]);
      assert.ok(distance(far[0],far[1])>3.5*orbit.radii[0]);
    }
    const last=new Map();
    for(const [i,planet] of star.planets.entries()){
      const path=orbit.paths[i],track=motion.track(planet,i);
      assert.equal(path.host,planet.hostIndex);
      assert.ok(BinaryOrbits.hostName(planet));
      const prev=last.get(path.host);
      if(prev){
        assert.ok(path.orbit>prev.orbit);
        assert.ok(track.rate<prev.rate);
      }
      last.set(path.host,{orbit:path.orbit,rate:track.rate});
    }
    for(let i=0;i<80;i++){
      const time=i/80*(orbit.outerPeriod??orbit.period);
      const points=orbit.at(time);
      const location=points[band.anchor];
      const signal=contact.at(time),d=planeRadius(signal,{x:0,y:0});
      assert.ok(d>=band.inner&&d<=band.outer);
      for(const path of orbit.paths){
        if(wide){
          const other=1-path.host;
          assert.ok(path.orbit*motion.planetFlatten>orbit.radii[path.host]);
          assert.ok(planeRadius(points[other],points[path.host])>path.orbit+orbit.radii[other]/motion.planetFlatten);
        }else{
          for(let j=0;j<2;j++)assert.ok(planeRadius(points[j],location)+orbit.radii[j]/motion.planetFlatten<path.orbit);
          if(points[2])assert.ok(planeRadius(points[2],location)>path.orbit+orbit.radii[2]/motion.planetFlatten);
        }
      }
      if(wide||points[2]){
        const arcs=[];
        orbit.guides({moveTo(){},ellipse(...a){arcs.push(a);}},points);
        const [cx,cy,a,b]=arcs[0],member=points.at(-1);
        close(((member.x-cx)/a)**2+((member.y-cy)/b)**2,1);
        // The entire outer guide stays outside the moving host's paths.
        assert.ok(a-Math.abs(cx-location.x)>band.outer);
      }
      const view=orbit.screen(points,0,0,1);
      const zoom=focus.at(time);
      close(zoom.phase,points.phase);
      for(const axis of ['x','y','z'])close(points.reduce((sum,p,j)=>sum+p[axis]*mass[j],0),0);
      close(distance(view[0],view[1]),distance(points[0],points[1]));
      for(const [j,p] of view.entries()){
        assert.ok(Math.abs(p.x)+orbit.radii[j]<=orbit.halfWidth);
        assert.ok(Math.abs(p.y)+orbit.radii[j]<=orbit.halfHeight);
      }
      assert.ok(Math.hypot(view[0].x-view[1].x,view[0].y-view[1].y)>orbit.radii[0]+orbit.radii[1]);
    }
  }
}
assert.equal(BinaryOrbits.layout({type:'White dwarf',companions:[]},0),null);
console.log('Binary orbital geometry and camera checks passed');
