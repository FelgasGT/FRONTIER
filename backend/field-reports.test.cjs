'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const F=require('../game/engine.js'),P=require('../game/ports.js')(F),R=require('../game/receiver.js')(F,P);
const now=1780000000000;
function pilot(location='0:0:1'){
  const s=Object.assign(F.create(),{location,visited:[location],surveyed:[location],credits:347});
  F.logistics.init(s);
  F.modules.sync(s);
  s.hullHP=F.modules.stats(s).hull;
  return s;
}
function port(s,category,market=true){
  const star=F.generateSystem(s.seed,F.originFor(s));
  const site=P.sites(s.seed,star).find(v=>v.category===category&&v.services.includes('market')===market);
  assert.ok(site,star.name);
  return (state,type)=>P.act(state,star,{type,site:site.id},{},now);
}
const reload=s=>JSON.parse(JSON.stringify(s));
const sell='port-survey-sale',dock='port-dock';

// Keep every local contact and long-range source in a known scanner group.
const groups={
  Unresolved:['faint'],Salvage:['wreck','cache','relay','wr_collector','derelict','salvage','mining','ancient'],
  Rescue:['rescue','distress'],Signals:['beacon','plerion_relay','closing','civilian','military'],
  Research:['ruins','hh_probe','bio','dust','echo','fossil','lens','science'],
  Security:['patrol','maw','front'],Investigations:R.anomalies
};
const kinds=new Set();
for(const [group,list] of Object.entries(groups))for(const kind of list){
  const profile=P.contactProfile({kind});
  assert.equal(profile.group,group,kind);
  assert.ok(profile.reward&&Number.isSafeInteger(profile.value)&&profile.value>=0,kind);
  kinds.add(kind);
}
for(const kind of Object.keys({...F.signalTypes,...R.kinds,...R.sweepKinds}))assert.ok(kinds.has(kind),kind);
assert.deepEqual(['Microbial','Complex','Territorial'].map(life=>P.contactProfile({kind:'bio',life}).value),[85,125,185]);

// Use the server's real outcome tables with deterministic rolls and no HTTP or database.
const server=fs.readFileSync(__dirname+'/server.cjs','utf8');
const start=server.indexOf('const SIGNAL_EVENT_PHOTOS='),end=server.indexOf('function trackWithRandomRewards(',start);
assert.ok(start>=0&&end>start);
const api=vm.runInNewContext(server.slice(start,end)+'\n({EVENT_OUTCOME_TABLES,applyRandomOutcomeRewards,investigateWithRandomRewards})',{
  F,Ports:P,Career:require('../game/career.js')(F),structuredClone,ambushFor:()=>null,
  crypto:{randomInt:(min,max)=>max===undefined?Math.min(1,min-1):min}
});
const recorders=new Set(['Recovered Flight Recorder','Encrypted Routing Ledger','Adrift Black Box & Life-Support Core']);
let count=0;
for(const [key,variants] of Object.entries(api.EVENT_OUTCOME_TABLES)){
  const [kind,life]=key.split(':'),signal={kind:kind==='rescueEmpty'?'rescue':kind,life};
  const profile=P.contactProfile(signal);
  assert.ok(kinds.has(signal.kind),key);
  for(const variant of variants){
    const s=pilot(),balance=P.wallet(s),out=api.applyRandomOutcomeRewards(s,s.location,variant,signal);
    if(profile.value||recorders.has(variant.title)){
      assert.equal(out.credits,0,variant.title);
      assert.equal(P.wallet(s),balance,variant.title);
      assert.equal(out.report.value,profile.value||variant.credits(),variant.title);
      assert.equal(out.report.title,profile.value?profile.reward:variant.title);
      assert.deepEqual(s.fieldReports,[{...out.report,source:s.location}]);
      assert.match(out.summary,/Mr at port/);
    }else{
      assert.equal(out.report,null,variant.title);
      assert.equal(s.fieldReports,undefined);
      assert.equal(P.wallet(s),balance+(variant.credits?.()||0),variant.title);
    }
    count++;
  }
}

// A real approach at Eos yields salvage and a recorder. Both a valid
// survey and docking at a market are required to sell the recorder.
const eos=pilot(),{range:distance,speed,hold}=F.approachLimits.wreck;
const approach={type:'investigate',target:eos.location+'/wreck',approach:{distance,speed,hold}};
const result=api.investigateWithRandomRewards(eos,approach,now);
assert.ifError(result.error);
const recovered=reload(result.state),settlement=port(recovered,'populated_world');
assert.equal(result.eventOutcome.report.title,'Recovered Flight Recorder');
assert.equal(recovered.credits,eos.credits);
assert.ok(api.investigateWithRandomRewards(recovered,approach,now).error);
assert.ok(settlement(recovered,sell).error);
const landed=settlement(recovered,dock).state;
assert.ok(settlement({...landed,surveyed:[]},sell).error);
const manifest=P.surveySale(landed);
assert.equal(manifest.offers.length,1);
assert.equal(manifest.total,manifest.charts+result.eventOutcome.report.value);
const sold=settlement(landed,sell).state;
assert.equal(sold.credits,eos.credits+manifest.total);
assert.equal(sold.fieldReports,undefined);
assert.deepEqual(sold.soldSurveyData,[eos.location]);
assert.equal(P.surveySale(sold).total,0);
assert.ok(settlement(reload(sold),sell).error);

// Reports remain saleable when every chart was already sold.
const kestrel=pilot('0:0:3'),station=port(kestrel,'space_station');
kestrel.soldSurveyData=[kestrel.location];
P.fileReport(kestrel,'Navigation archive',95);
P.fileReport(kestrel,'Lens observation',95,eos.location);
const docked=station(kestrel,dock).state;
assert.equal(P.surveySale(docked).charts,0);
const paid=station(reload(docked),sell).state;
assert.equal(paid.credits,kestrel.credits+190);
assert.ok(station(paid,sell).error);
const haven=pilot('0:0:0'),depot=port(haven,'space_station',false);
P.fileReport(haven,'Navigation archive',95);
// The data desk is independent of the commodity market.
assert.ok(depot(haven,sell).error);
const atDepot=depot(haven,dock).state;
assert.equal(depot(atDepot,sell).state.credits,haven.credits+P.surveySale(atDepot).total);

// An emergency jump leaves the pilot's discoveries intact but destroys
// unsold data. A retreat or a lost objective can still bring the data home.
const flight=reload(recovered);
flight.surveyed.push('0:0:0');
flight.soldSurveyData=['0:0:0'];
flight.deepScans={[flight.location]:'Yellow dwarf'};
for(const cmd of [
  {type:'combat-resolve',outcome:'retreat'},{type:'combat-resolve',outcome:'victory'},
  {type:'ring-mine',outcome:'retreat'},{type:'front-end',outcome:'defeat',down:false},
  {type:'squad-hull',hull:1},{type:'jump'}
]){
  const s=reload(flight);
  assert.equal(P.loseData(s,cmd),'');
  assert.deepEqual(s,flight);
}
for(const cmd of [
  {type:'combat-resolve',outcome:'defeat'},{type:'ring-mine',outcome:'defeat'},
  {type:'squad-hull',hull:0},{type:'squad-hull',hull:-1},{type:'front-end',down:true}
]){
  const s=reload(flight);
  assert.ok(P.loseData(s,cmd).includes(manifest.total+' Mr'),JSON.stringify(cmd));
  assert.deepEqual(s.lostSurveyData,[flight.location]);
  assert.equal(s.fieldReports,undefined);
  assert.equal(P.surveySale(reload(s)).total,0);
  assert.equal(P.loseData(s,cmd),'');
  for(const key of ['credits','soldSurveyData','visited','surveyed','deepScans','investigated'])assert.deepEqual(s[key],flight[key]);
  assert.ok(settlement(settlement(s,dock).state,sell).error);
}
console.log('Field reports passed · '+count+' server outcomes, '+kinds.size+' contacts, station and settlement sales, loss and retreat.');
