'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js');
const S=require('../game/surface.js');
const ports=require('../game/ports.js')(F);
const pilot=F.create(),system=F.generateSystem(pilot.seed,F.originFor(pilot));
const body='body-0',own=system.id;
pilot.surveyed=[own];
F.logistics.init(pilot);

for(const type of [...F.bodyTypes,...F.moonTypes]){
  assert.equal(S.eligible({type}),F.landableBody(type));
}
assert.equal(S.course(pilot,system,'body-1'),null,'No solid ground on a gas giant');
assert.equal(S.course(pilot,system,'body-0-0'),null);
assert.equal(S.course(pilot,system,'moon-0'),null);
const lunar=S.course(pilot,system,'moon-1-0');
assert.ok(lunar.lunar&&lunar.site!==S.course(pilot,system,body).site);

const course=S.course(pilot,system,body),site=course.survey.sites[0];
assert.deepEqual(course,S.course(structuredClone(pilot),structuredClone(system),body));
const run={course,ship:{x:site.x,y:site.y,vx:0,vy:0},altitude:43,time:1,flight:{}};
S.begin(run);
const fly=()=>{for(let i=0;i<140;i++)S.sample(run,.02);};
fly();
assert.equal(run.survey.samples.length,0,'Too high to scan');
run.altitude=16;run.ship.vx=50;fly();
assert.equal(run.survey.samples.length,0,'Too fast to scan');
run.ship.vx=0;fly();fly();
assert.equal(run.survey.samples.length,1,'One record per site');
const cmd={type:'surface-return',system:own,body,samples:run.survey.samples};
const act=(s=pilot,c=cmd)=>S.act(s,system,c,ports);
const result=act();
assert.equal(result.surface.sites.length,1);
assert.equal(result.state.credits,pilot.credits);
assert.equal(result.state.fieldReports[0].value,55);
assert.equal(ports.surveySale(result.state).total-ports.surveySale(pilot).total,55);
assert.ok(!pilot.surfaceSurveys);
assert.ok(act(result.state).error);
assert.ok(act({...pilot,surveyed:[]}).error);
assert.ok(act({...pilot,portDock:'Haven'}).error);
assert.ok(act({...pilot,battle:{}}).error);
assert.ok(act(pilot,{...cmd,system:'0:0:1'}).error);
assert.ok(act(pilot,{...cmd,samples:[...cmd.samples,...cmd.samples]}).error);
for(const invalid of [{i:-1},{x:9000},{speed:-1},{altitude:35},{altitude:null},{x:NaN}]){
  assert.ok(act(pilot,{...cmd,samples:[{...cmd.samples[0],...invalid}]}).error);
}
const done={...pilot,surfaceSurveys:{[course.site]:7},surfaceLead:{system:own,body,kind:'outpost'}};
const mission=S.course(done,system,body).survey.sites;
assert.ok(mission.slice(0,3).every(s=>s.logged));
assert.ok(!mission[3].logged&&mission[3].lead);
const {x,y}=mission[3];
const lead=act(done,{...cmd,samples:[{i:3,x,y,altitude:12,speed:14}]});
assert.equal(lead.surface.sites[0].title,'Silent settlement');
assert.equal(lead.surface.key,body);
assert.ok(act(lead.state,{...cmd,samples:[{i:3,x,y,altitude:12,speed:14}]}).error);
console.log('Surface flight, archive, lead and duplicate checks passed.');
