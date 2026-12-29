'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),P=require('../game/ports')(F),X=require('../game/expeditions')(F,P);
const D=require('../game/discoveries')(F,P,require('../game/comets')),Surface=require('../game/surface');
function pilot(){
  const s=F.create();
  s.debugMode=true;
  F.logistics.init(s);
  F.modules.sync(s);
  s.hullHP=F.modules.stats(s).hull;
  return s;
}
function apply(before,cmd,result=F.act(before,cmd,Date.now(),false)){
  assert.ok(result.state,result.error);
  const s=result.state;
  P.loseData(s,cmd);
  D.observe(before,s,cmd,result,()=>1);
  X.observe(before,s,cmd,result);
  return JSON.parse(JSON.stringify(s));
}
const jump=(s,target)=>apply(s,{type:'jump',target});
const scan=s=>apply(s,{type:'scan',frequency:F.spectrum(s,s.location,'survey').center});
function choose(s,id,action){
  const cmd={type:'discovery',id,step:D.entry(s,id).step,action,lock:true};
  const after=apply(s,cmd,D.act(s,cmd));
  assert.ok(D.act(after,cmd).error);
  return after;
}
function dock(s){
  const star=F.generateSystem(s.seed,F.originFor(s));
  const cmd={type:'port-dock',site:P.sites(s.seed,star)[0].id};
  return apply(s,cmd,P.act(s,star,cmd,{},Date.now()));
}
{
  let s=pilot();
  P.fileReport(s,'Previous run',40);
  s=scan(jump(s,'0:0:1'));
  const d=F.navigationDistance(F.recordAt(s.seed,'0:0:0'),F.originFor(s));
  assert.equal(s.expedition.ly,d);
  assert.equal(s.expedition.value,15);
  const p=F.worldPoint(F.originFor(s));
  const site={x:p.x+3,y:p.y+4,target:s.location,site:{returnFuel:0}};
  s=apply(s,{type:'receiver',op:'launch'},{state:{...structuredClone(s),interstice:site}});
  s=apply(s,{type:'exit-interstice'});
  assert.equal(s.expedition.ly,d+10);
  assert.equal(s.expedition.jumps,3);
  assert.equal(s.expedition.newSystems,1);
  const here=F.generateSystem(s.seed,F.originFor(s));
  s=dock(s);
  assert.equal(s.expedition,undefined);
  assert.equal(s.lastExpedition.value,15);
  assert.equal(P.surveySale(s).total,55);
  const sold=P.act(s,here,{type:'port-survey-sale',site:s.portDock},{},Date.now());
  assert.equal(P.wallet(sold.state),P.wallet(s)+55);
  assert.equal(P.surveySale(sold.state).total,0);
  assert.equal(sold.state.lastExpedition.value,15);
  const defeat=apply({...s,portDock:null},{type:'combat-resolve',outcome:'defeat'},{state:structuredClone({...s,portDock:null})});
  assert.equal(P.surveySale(defeat).total,0);
}
{
  let s=scan(jump(pilot(),'0:0:3'));
  const fall=apply(s,{type:'ring-mine',outcome:'defeat'},{state:structuredClone(s)});
  assert.equal(fall.lastExpedition.lost,true);
  assert.equal(fall.lastExpedition.value,15);
  assert.equal(fall.expedition,undefined);
  for(let i=0;i<70;i++)s=jump(s,i%2?'0:0:3':'0:0:1');
  assert.equal(s.expedition.jumps,71);
  assert.equal(s.expedition.route.length,64);
  assert.equal(s.expedition.newSystems,2);
}
{
  const fresh=pilot(),s=structuredClone(fresh);
  P.fileReport(s,'Ship recorder',160);
  const tape=apply(fresh,{type:'derelict'},{state:s,derelict:{report:'Bridge',drill:false}});
  assert.equal(tape.discoveries.postmark.step,1);
  assert.ok(tape.surfaceLead);
}
for(const ending of ['cut','present']){
  let s=pilot();
  D.begin(s,'postmark');
  assert.ok(D.act(s,{id:'postmark',step:0,action:'recorder'}).error);
  s=choose(s,'postmark','recorder');
  const lead=s.surfaceLead;
  s=scan(jump(s,lead.system));
  const star=F.generateSystem(s.seed,F.originFor(s)),course=Surface.course(s,star,lead.body);
  const sites=course.survey.sites;
  assert.equal(sites[3].title,'Silent settlement');
  for(const i of [0,3]){
    const {x,y}=sites[i],cmd={type:'surface-return',system:star.id,body:lead.body,samples:[{i,x,y,altitude:18,speed:14}]};
    s=apply(s,cmd,Surface.act(s,star,cmd,P));
    assert.equal(s.discoveries.postmark.step,i===0?1:2);
    assert.ok(Surface.act(s,star,cmd,P).error);
  }
  assert.equal(s.surfaceLead,undefined);
  assert.notEqual(s.discoveries.postmark.source,lead.system);
  assert.ok(D.act(s,{id:'postmark',step:2,lock:true,action:'rollcall'}).error);
  s=jump(s,s.discoveries.postmark.source);
  s=choose(s,'postmark','rollcall');
  s=choose(s,'postmark',ending);
  assert.equal(s.fieldReports.at(-1).value,ending==='cut'?320:460);
  assert.equal(s.expedition.reports,3);
  assert.equal(s.expedition.value,P.surveySale(s).total);
}
for(const ending of ['split','invite']){
  let s=pilot();
  const base=F.modules.stats(s).capRegen;
  D.begin(s,'escort');
  s=choose(s,'escort','ping');
  s=jump(s,'0:0:1');
  assert.equal(D.blockDock(s),false);
  for(const target of ['0:0:7','0:0:3','0:0:0']){
    s=jump(s,target);
    assert.equal(F.modules.stats(s).capRegen,base*.82);
    assert.ok(D.blockDock(s));
  }
  assert.equal(s.discoveries.escort.step,4);
  s=scan(s);
  const here=F.generateSystem(s.seed,F.originFor(s));
  const cmd={type:'escort-hail',site:P.sites(s.seed,here)[0].id};
  assert.ok(D.intercept(s,{site:'unknown'}).error);
  s=apply(s,cmd,D.intercept(s,cmd));
  assert.equal(s.discoveries.escort.notes.at(-1),D.hail);
  s=choose(s,'escort',ending);
  assert.equal(D.blockDock(s),false);
  assert.equal(F.modules.stats(s).capRegen,base);
  assert.equal(s.fieldReports.at(-1).value,ending==='split'?230:395);
  assert.equal(dock(s).lastExpedition.jumps,4);
}
console.log('Expedition logs, temporary systems, docking, data sales, surface leads and both escort endings passed.');
