'use strict';

const F=require('./game/engine.js');
const cometAt=require('./game/comets.js');
const Rings=require('./game/rings.js')(F);
const starPoints={
  'Yellow dwarf':2,'Red dwarf':2,'Orange giant':4,'Blue giant':5,'Brown dwarf':4,
  'White dwarf':5,'Protostar':8,'Red supergiant':9,'Blue supergiant':10,'Wolf–Rayet':12,
  'Neutron star':14,Pulsar:16,'Black hole':17,Magnetar:20,
  'Supermassive black hole':30,Quasar:35,'Accreting black hole':30,'Thorne–Żytkow object':35,
  'Binary black hole':35,'Rogue system':25,'White star':4,'Red giant':7,'Nova star':22,
  'Red clump':5,'Asymptotic giant':9,'Post-AGB star':18,Subgiant:4,'Mira variable':13,
  'Blue straggler':14,'Helium star':14,'Cepheid variable':12,Hypergiant:20,'Born-again giant':32,
  'Orange dwarf':2,'Yellow-white dwarf':3,'Blue-white dwarf':4,'Blue main-sequence star':8,
  'White giant':6,'White supergiant':10,'Be star':12,'Symbiotic binary':25,
  'Luminous blue variable':22,'R Coronae Borealis':24,
};
const bodyPoints={
  Rocky:2,'Gas giant':2,'Barren / Airless':2,'Ice world':3,Desert:3,'Asteroid / Proto-belt':3,
  'Ocean world':5,'Toxic / Greenhouse':4,'Volcanic / Magma':5,'Debris field':3,'Anomalous / Ruin':9,
  'Sub-Neptune':4,'Eyeball world':8,'Carbon world':8,
};
const moonPoints={'Rocky moon':3,'Ice moon':3,'Asteroid moon':2,'Volcanic moon':6,'Ocean moon':5,'Haze moon':6,'Two-faced moon':7,'Living moon':15};
const signalPoints={wreck:3,cache:3,beacon:4,dust:5,echo:7,rescue:5,ruins:7,fossil:8,relay:8,wr_collector:8,hh_probe:8,plerion_relay:8};
const mineralPoints={'Ammonia ice':4,'Methane ice':4,'Cobalt-bearing metal':5,'Platinum-group metals':8,'Carbonaceous grains':4,'Iron sulfide':4};
const categories=[
  ['Stars and primary objects',Object.entries(F.classes).map(([type])=>[type,type,starPoints[type]??5])],
  ['Planets and orbital bodies',[...F.bodyTypes.map(type=>[type,type,bodyPoints[type]??3]),['Cold comet','Cold comet',7],['Active comet','Active comet',12]]],
  ['Moons',F.moonTypes.map(type=>[type,type,moonPoints[type]??3])],
  ['Nebulae',F.nebulaTypes.map(({name})=>[name,name,8])],
  ['Life',Object.keys(F.lifeTypes).map((type,index)=>[type,type,4+index*2])],
  ['Investigated signals',Object.entries(F.signalTypes).map(([kind,signal])=>[kind,signal.name,signalPoints[kind]??5])],
  ['Ring minerals',Object.values(Rings.ringScanMaterials).flat().map(name=>[name,name,mineralPoints[name]??3])],
];

function explorationData(state,systems){
  const foundStars=new Set(Object.values(state.deepScans??{}));
  const foundBodies=new Set(),foundMoons=new Set(),foundNebulae=new Set(),foundLife=new Set(),foundSignals=new Set();
  const investigated=new Set(state.investigated??[]);
  // Ring scans are logged as "<ring id>/<mineral>".
  const foundMinerals=new Set((state.ringScans??[]).map(entry=>String(entry).split('/').pop()));
  for(const system of systems){
    const comet=cometAt(F,state.seed,system);
    if(comet)foundBodies.add(comet.type);
    foundStars.add(system.type);
    for(const companion of system.companions)foundStars.add(companion.type);
    for(const body of system.planets){
      foundBodies.add(body.type);
      if(body.life)foundLife.add(body.life);
      for(const moon of body.moons??[]){
        foundMoons.add(moon.type);
        if(moon.life)foundLife.add(moon.life);
      }
    }
    for(const signal of F.systemSignals(state.seed,system)){
      if(investigated.has(signal.id))foundSignals.add(signal.kind);
    }
  }
  for(const id of new Set([...state.visited,...systems.map(system=>system.id)])){
    const record=F.recordAt(state.seed,id);
    if(!record)continue;
    const {galaxy,sector}=F.address(id);
    const nebula=F.localNebula(state.seed,galaxy,sector,record);
    if(nebula)foundNebulae.add(nebula.type);
    if(foundNebulae.size===F.nebulaTypes.length)break;
  }
  const collections=[foundStars,foundBodies,foundMoons,foundNebulae,foundLife,foundSignals,foundMinerals];
  let totalPoints=0,foundCount=0,missingCount=0;
  const groups=categories.map(([name,entries],index)=>{
    const discoveries=entries.filter(([type])=>collections[index].has(type)).map(([,label,points])=>({name:label,points}));
    const missing=entries.length-discoveries.length;
    totalPoints+=discoveries.reduce((sum,entry)=>sum+entry.points,0);
    foundCount+=discoveries.length;
    missingCount+=missing;
    const group={name,discoveries,missing};
    if(F.debugMode(state))group.missingNames=entries.filter(([type])=>!collections[index].has(type)).map(([,label])=>label);
    return group;
  });
  return {totalPoints,foundCount,missingCount,groups};
}

module.exports=explorationData;
