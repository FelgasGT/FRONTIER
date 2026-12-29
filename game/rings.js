(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.FrontierRings=factory(Frontier);
})(function(F){
const ringScanMaterials={
  Icy:['Water ice','Ammonia ice','Methane ice'],
  Rocky:['Olivine','Pyroxene','Plagioclase'],
  Metallic:['Iron–nickel alloy','Cobalt-bearing metal','Platinum-group metals'],
  Dusty:['Silicate grains','Carbonaceous grains','Iron sulfide'],
};
// Whether a ring's star sits inside a nebula. Ring ids start with the star's id; the world seed finds its cloud.
const ringClouds=new Map();
function ringNebula(id,seed) {
  if(seed==null)return null;
  const star=String(id).split('/')[0],key=seed+'|'+star;
  if(ringClouds.has(key))return ringClouds.get(key);
  let cloud=null;
  try{
    const record=F.recordAt(seed,star);
    if(record){const {galaxy,sector}=F.address(star);cloud=F.localNebula(seed,galaxy,sector,record)?.type??null;}
  }catch{}
  if(ringClouds.size>2000)ringClouds.clear();
  ringClouds.set(key,cloud);
  return cloud;
}
// A ring inside a nebula is fed by the cloud: most of its minerals show, and far richer. Pass the world seed so the
// nebula can be found; without it the ring reads as open space.
function ringScanBands(id,material,seed) {
  const materials=Object.values(ringScanMaterials).flat(),rich=Boolean(ringNebula(id,seed));
  return ringScanMaterials[material].map(mineral=>{
    const roll=tag=>F.random(id+'/ring-spectrum/'+mineral+'/'+tag);
    return {material,mineral,center:6+8*materials.indexOf(mineral),
      concentration:rich
        ?(roll('present')<.18?0:.38+.62*roll('density')**.85)
        :(roll('present')<.42?0:.10+.90*roll('density')**2)};
  });
}

function ringComposition(kind,key,type) {
  if(!kind)return [];
  const name=key.split('/').at(-1);
  const materials=Object.keys(ringScanMaterials);
  const roll=tag=>F.random(type+'/'+name+'/rings/'+tag);
  const first=(type==='Ice world'||type==='Ice giant')&&roll('ice')<.7
    ? 'Icy' : materials[Math.floor(roll('primary')*materials.length)];
  const count=kind==='broad'?(roll('layers')<.29?3:2):roll('layers')<.28?2:1;
  const order=[first];
  const remaining=materials.filter(material=>material!==first);
  while(order.length<count){
    const index=Math.floor(roll('layer/'+order.length)*remaining.length);
    order.push(remaining.splice(index,1)[0]);
  }
  return order;
}

function visiblePlanetRings(kind,key,type) {
  return kind||(F.giantBody(type)&&F.random(key.split('/').at(-1)+'/dust-ring')<.035?'faint':null);
}

function planetRingPlane(key,type) {
  const name=key.split('/').at(-1);
  const roll=tag=>F.random(type+'/'+name+'/ring-plane/'+tag);
  const steep=roll('steep')<.12;
  const angle=(roll('side')<.5?-1:1)*(steep?42+roll('tilt')*35:roll('tilt')*38);
  return {angle:angle*Math.PI/180,flatten:.085+.54*roll('opening')**1.45};
}

function ringBandLayout(kind,key,type) {
  if(kind==='debris'&&type==='Hypergiant')return [
    {radius:2.08,width:.46,material:'Dusty',opacity:1},
    {radius:2.74,width:.37,material:'Dusty',opacity:.68},
  ];
  if(kind==='debris')return [
    {radius:1.75,width:.22,material:'Dusty',opacity:1},
    {radius:2.06,width:.13,material:'Dusty',opacity:.68},
  ];
  const name=key.split('/').at(-1);
  const roll=tag=>F.random(type+'/'+name+'/ring-layout/'+tag);
  const giant=F.giantBody(type);
  const oversized=giant&&roll('extended')<.025;
  const inner=1.10+roll('inner')**1.6*.72;
  const span=oversized?2.6+roll('span')*1.85:kind==='broad'?.54+roll('span')*1.48:.16+roll('span')**1.3*.94;
  const materials=ringComposition(kind,key,type);
  const slot=span/materials.length;
  return materials.map((material,index)=>({
    material,radius:inner+slot*(index+.5),
    width:slot*(.62+roll('width/'+index)*.30),
    opacity:(kind==='broad'?1.1:.7)*(oversized?.69:1),
  }));
}

// Dust shed in two outbursts. The server and chart derive the ring from the
// same ID without changing the saved planets or overwriting another disk.
function hypergiantRing(star){
  return star.type==='Hypergiant'&&F.random(star.id+'/hypergiant-rings')<.20;
}

function withRareStellarDisk(star) {
  // A correctly tilted stream or Be disk is already part of the paired renderer.
  if(F.binaryKinds?.[star.systemKind])return star;
  if(!star.disk&&hypergiantRing(star))return {...star,disk:'debris'};
  const ageFactor={Protostar:.20,'Blue giant':.075,'Yellow dwarf':.035,'Orange giant':.025,'Red dwarf':.025,'White dwarf':.01,'White star':.075}[star.type]??0;
  if(star.diskRadiusAu)return star;
  const beltChance={'Yellow dwarf':.10,'Red dwarf':.07,'Orange giant':.055,'Blue giant':.045,'White dwarf':.045,'White star':.08}[star.type]??0;
  if(!star.disk&&F.random(star.id+'/circumstellar-asteroids')<beltChance){
    return {...star,disk:'asteroid-belt',diskRadiusAu:Math.round(9+F.random(star.id+'/asteroid-belt-radius')**2*71)};
  }
  if(F.random(star.id+'/wide-stellar-disk')>=ageFactor)return star;
  const diskRadiusAu=Math.round(36+F.random(star.id+'/wide-disk-radius')**2*440);
  return {...star,disk:'extended',diskRadiusAu};
}

return {ringScanMaterials,ringNebula,ringScanBands,ringComposition,visiblePlanetRings,planetRingPlane,ringBandLayout,hypergiantRing,withRareStellarDisk};
});
