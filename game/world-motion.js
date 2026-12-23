'use strict';
// Visual time uses the same compressed seconds as the orbital camera. These are
// deterministic display properties, independent of the stored world catalogue.
(function(root,factory){
  if(typeof module==='object')module.exports=factory;
  else root.WorldMotion=factory(root.Frontier);
})(globalThis,function(F){
  const turn=2*Math.PI, speed=.5;
  const planetFlatten=.31, moonFlatten=.69;
  const depth=Math.sqrt(1-planetFlatten**2);
  function track(planet,index,moonIndex){
    if(moonIndex==null)return {phase:planet.phase??0,rate:turn*speed/(260+index*35)};
    const moon=planet.moons[moonIndex];
    const distance=moon.orbitKm&&planet.diameterKm?moon.orbitKm/planet.diameterKm:3.5+moonIndex*2;
    return {phase:moonIndex*2.39996323+F.random(planet.name+'/moon-view')*turn,
      rate:turn*speed/(114*Math.pow(Math.max(1,distance)/3.5,.65)),distance};
  }
  function model(star,body,index,moonIndex,ringPlane){
    const moon=moonIndex!=null,planet=moon?star?.planets?.[index]:body;
    const orbit=index!=null&&planet&&(!moon||planet.moons?.[moonIndex])?track(planet,index,moonIndex):null;
    const giant=F.giantBody(body.type);
    const roll=tag=>F.random(body.name+'/rotation/'+tag);
    // Ordinal distance is our proxy for proximity on generated systems without AU.
    // Wide protoplanetary orbits, rogues and tilted ring systems spin freely.
    let chance=0;
    if(orbit&&moon)chance=.90/(1+(orbit.distance/16)**1.65);
    else if(orbit&&star&&!ringPlane&&!giant&&star.type!=='Rogue system'&&star.type!=='Protostar'){
      const inner=star.type==='Brown dwarf'?.76:star.type==='Red dwarf'?.62:star.type==='Yellow dwarf'?.27:.14;
      chance=inner*(body.orbitAu!=null?Math.exp(-body.orbitAu*6):.32**index);
    }
    const locked=roll('lock')<chance;
    // Cap free spin at one revolution per minute. Synchronous bodies
    // use their orbital period even when the spin presets change.
    const seconds=giant?60+roll('rate')*15:moon?65+roll('rate')*24:70+roll('rate')*40;
    const rate=locked?orbit.rate:(roll('direction')<.12?-1:1)*turn/seconds;
    const phase=locked?orbit.phase:(roll('start')-.5)*.88;
    const tilt=locked?0:ringPlane?.angle??(roll('tilt')-.5)*.79;
    const pitch=Math.asin(locked?(moon?moonFlatten:planetFlatten):ringPlane?.flatten??(roll('opening')-.5)*.44);
    // The star is distant enough to treat its rays as parallel across a
    // planet and its moons. Moon phase controls spin, never the light source.
    const solarOrbit=orbit&&star&&star.type!=='Rogue system'?(moon?track(planet,index):orbit):null;
    return {phase,rate,tilt,pitch,locked,moon,solarOrbit};
  }
  function frame(model,time=0,plane=0){
    const orbit=model.solarOrbit;
    let sun=null;
    if(orbit){
      // Camera coordinates: x right, y down, z toward the viewer. The
      // overview already rotates its canvas. Close-ups supply that tilt here.
      const theta=orbit.phase+orbit.rate*time;
      const x=-Math.cos(theta),s=-Math.sin(theta),y=s*planetFlatten;
      const c=Math.cos(plane),d=Math.sin(plane);
      sun={x:x*c-y*d,y:x*d+y*c,z:s*depth};
    }
    return {tilt:model.tilt+plane,pitch:model.pitch,angle:(model.phase+model.rate*time)%turn,sun};
  }
  // The shader applies the inverse rotation in y-up coordinates. Project
  // surface features and their two tangent directions for the 2D overlay.
  function project(dx,dy,frame){
    const {angle,tilt,pitch}=frame;
    const ca=Math.cos(angle),sa=Math.sin(angle),ct=Math.cos(tilt),st=Math.sin(tilt);
    const cp=Math.cos(pitch),sp=Math.sin(pitch);
    const dz=Math.sqrt(Math.max(0,1-dx*dx-dy*dy));
    const x=dx*ca-dz*sa,z=dx*sa+dz*ca;
    const y=dy*cp+z*sp;
    const cosLat=Math.sqrt(1-dy*dy);
    const u=x/cosLat,v=z/cosLat;
    return {x:x*ct-y*st,y:x*st+y*ct,z:z*cp-dy*sp,
      eastX:ct*v-st*sp*u,eastY:st*v+ct*sp*u,
      southX:-ct*dy*u-st*(cp*cosLat-sp*dy*v),southY:-st*dy*u+ct*(cp*cosLat-sp*dy*v)};
  }
  return {speed,planetFlatten,moonFlatten,track,model,frame,project};
});
