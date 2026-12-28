'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const F=require('../game/engine.js');
const seed=F.create().seed;
const system=key=>F.generateSystem(seed,F.recordAt(seed,'0:0:'+key));
const within=(n,[min,max])=>assert.ok(n>=min&&n<=max,n+' outside '+min+'–'+max);
const ui=vm.createContext({Frontier:F,SpaceModels:{shaders:{}}});
for(const name of ['stellar-groups','stellar-weather']){
  vm.runInContext(fs.readFileSync(__dirname+'/../game/'+name+'.js','utf8'),ui);
}
const groups=vm.runInContext('StellarGroups',ui),weather=vm.runInContext('StellarWeather',ui);
// Compare five seconds on several display clocks, including early vsyncs.
const scene=vm.createContext({FrontierRings:{}});
vm.runInContext(fs.readFileSync(__dirname+'/../game/art.js','utf8'),scene);
for(const hz of [60,75,90,120,144,165,240]){
  const due=scene.stellarCadence();
  let draws=0;
  for(let i=0;i<5*hz;i++)if(due(1000*i/hz+Math.sin(i)*.78))draws++;
  assert.equal(draws,150);
  assert(due(8000));
  assert(!due(8005));
}

const blue=system('9000007:4'),carbon=system('9000105:4');
for(const [star,type,code,rate] of [
  [blue,'Luminous blue variable',/^B\d Ia\+ · LBV$/,55],
  [carbon,'R Coronae Borealis',/^[FG]\d I · R CrB$/,40],
]){
  assert.equal(star.type,type);
  assert.ok(F.classes[type]);
  assert.match(F.stellarClassification(star),code);
  const stage=F.stellarStages[type];
  within(star.primaryMass,stage.mass);
  within(F.stellarTemperatureValue(star),stage.temperature);
  within(star.diameterKm,stage.radius.map(r=>Math.round(r*1391410)));
  assert.equal(F.primaryFuelSource(star,1).method,'Corona tapping');
  assert.equal(F.primaryFuelSource(star,1).fuelPerMinute,rate);
  const activity=Array.from({length:240},(_,i)=>weather.activity(star,i/4));
  activity.forEach(value=>within(value,[0,1]));
  assert.ok(Math.max(...activity)-Math.min(...activity)>.9);
}
assert.ok(F.carbonStar(carbon));
const echoes=['9000087:9','9005362:8'].map(system);
assert.deepEqual(echoes.map(s=>s.type),['Luminous blue variable','Hypergiant']);
for(const star of echoes){
  assert.equal(star.lightEcho,true);
  const sample=Array.from({length:100},(_,i)=>weather.echo(star,i/4));
  assert.ok(sample.some(p=>p.visible)&&sample.some(p=>!p.visible));
  assert.ok(sample.every(p=>p.x===sample[0].x&&p.y===sample[0].y));
  assert.ok(!weather.echo({...star,lightEcho:false},0).visible);
}
assert.ok(!blue.lightEcho);

// Detached pairs pass in front of one another twice per orbit. Both eclipses
// must register a loss of light, with unobscured intervals between them.
const binaries=['9000011:9','9000037:10','9000079:2','9000211:7','9005581:6'].map(system);
for(const star of binaries){
  assert.equal(star.systemKind,'eclipsing_binary');
  assert.equal(star.disk,null);
  assert.equal(star.companions.length,1);
  const [companion]=star.companions;
  assert.match(F.systemClassification(star),/^[AFGKM]\d V \+ [KM]\d V$/);
  assert.ok(star.binarySeparationAu*149597870.7>(star.diameterKm+companion.diameterKm)/2);
  const period=F.eclipsePeriod(star),orbit=groups.eclipse(star);
  within(period,[16,32]);
  const survey=groups.eclipse(F.recordAt(seed,star.id));
  for(let t=0;t<period;t+=.2)assert.equal(survey.at(t).loss,orbit.at(t).loss);
  const cycle=Array.from({length:360},(_,i)=>orbit.at(period*i/360));
  const ingress=cycle.filter((p,i)=>p.loss>0&&!cycle.at(i-1).loss);
  assert.equal(ingress.length,2);
  assert.notEqual(ingress[0].front,ingress[1].front);
  cycle.forEach((p,i)=>{
    within(p.loss,[0,1]);
    assert.ok(Math.abs(orbit.at(period*(1+i/360)).loss-p.loss)<1e-8);
  });
}

// The host and its siblings refer to a real molecular cloud on the chart.
const nurseries=['9000243:14','9001428:14'].map(system);
assert.deepEqual(nurseries.map(s=>s.companions.length),[3,2]);
for(const star of nurseries){
  assert.equal(star.systemKind,'stellar_nursery');
  assert.equal(star.nebulaHost,'Molecular cloud');
  assert.equal(F.localNebula(seed,0,0,star)?.type,star.nebulaHost);
  assert.equal(star.disk,null);
  for(const member of [star,...star.companions]){
    assert.equal(member.type,'Protostar');
    assert.ok(member.diameterKm>0);
  }
  assert.equal(star.mass,Number(star.companions.reduce((sum,c)=>sum+c.mass,star.primaryMass).toFixed(2)));
}
const jet=system('9000349:14');
assert.equal(jet.disk,'protoplanetary');
assert.ok(jet.jetProtostar&&!jet.systemKind);

const symbiotic=system('15002984:9');
assert.equal(F.novaDonor(symbiotic).type,'Red giant');
assert.deepEqual(F.symbioticDonorTypes,['Red giant','Asymptotic giant','Mira variable','Red clump','Orange giant']);
for(const donorType of F.symbioticDonorTypes){
  const preview={id:'preview',type:'Symbiotic binary',donorType};
  const donor=F.novaDonor(preview);
  assert.equal(donor.type,donorType);
  assert.ok(donor.diameterKm>0&&donor.mass>0);
  assert.equal(F.systemClassification(preview),F.stellarClassification(preview)+' + '+F.stellarClassification(donor));
}
assert.equal(F.novaDonor({type:'Symbiotic binary',donorType:'Brown dwarf'}).type,'Red giant');

// Known systems keep the last generation of stellar families and donors.
const unchanged=[symbiotic,jet,system('9001807:6'),system('9004760:14')];
const fresh=[blue,carbon,...echoes,...binaries,...nurseries,...unchanged];
const byId=id=>F.generateSystem(seed,F.recordAt(seed,id));
F.preserveStellarVariables(fresh.map(star=>star.id));
for(const star of unchanged)assert.deepEqual(byId(star.id),star);
for(const star of fresh){
  const saved=byId(star.id);
  for(const field of ['name','x','y','planets','signals','debris','yield','encounter','disk','nebulaHost']){
    assert.deepEqual(saved[field],star[field],star.id+' '+field);
  }
  assert.ok(!saved.lightEcho);
  if([blue,carbon,echoes[0]].includes(star))assert.equal(saved.type,F.stellarStages[star.type].base);
  if(nurseries.includes(star))assert.ok(!saved.systemKind&&!saved.companions.length&&saved.mass===star.primaryMass);
  if(binaries.includes(star)){
    const {systemKind,binarySeparationAu,...original}=star;
    assert.deepEqual(saved,original);
  }
}
F.preserveStellarVariables([]);
for(const star of fresh)assert.deepEqual(byId(star.id),star);
console.log('Variable stars, light echoes, eclipses, stellar nurseries, wind donors and saved charts passed');
