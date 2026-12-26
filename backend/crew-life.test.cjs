'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),C=require('../game/crew')(F),L=require('../game/crew-life')(F,C);
function craft(tier=0){
  const s=Object.assign(F.logistics.init(F.create()),F.logistics.newShip('demo',tier),{activeShip:'demo',shipWatch:{}});
  F.modules.sync(s);
  C.settle(s);
  return s;
}
function restore(s){
  const next=JSON.parse(JSON.stringify(s));
  C.settle(next);
  return next;
}
function run(s,cmd,patch={},result={}){
  const next=Object.assign(restore(s),patch);
  L.observe(s,next,cmd,result);
  return restore(next);
}
const engineer=s=>L.real(s)[0],gunner=s=>L.real(s).find(m=>m.role==='gunner');
const request=(s,op,m=engineer(s))=>L.act(s,{type:'crew-story',id:m.id,op});
const jump=(s,location)=>run(s,{type:'jump'},{location});
{
  let s=craft();
  const original=L.profile(engineer(s),[]);
  assert.equal(original.loyalty,50);
  assert(request(s,'train').error);
  assert(L.act(s,{id:'stranger',op:'accept'}).error);
  s=request(s,'accept').state;
  assert(request(s,'accept').error);
  s=jump(s,s.location);
  assert.equal(engineer(s).life.steps,0);
  s=jump(s,'A');
  assert.equal(engineer(s).life.steps,1);
  s=jump(s,'B');
  assert.equal(L.story(engineer(s)).goal,'dock');
  assert(request(s,'team').error);
  s=run(s,{type:'port-dock'},{portDock:{id:5}});
  assert(L.story(engineer(s)).ready);
  const oldXP=engineer(s).xp||0,loyalty=L.profile(gunner(s),[]).loyalty;
  const shared=restore(request(s,'team').state);
  assert.equal(L.profile(gunner(shared),[]).loyalty,loyalty+5);
  assert.equal(engineer(shared).xp||0,oldXP);
  assert(request(shared,'train').error);
  const trained=restore(request(s,'train').state);
  assert.equal(engineer(trained).xp,oldXP+150);
  assert.equal(L.profile(engineer(trained),[]).trait,original.trait);
  assert.equal(C.trainingRate(engineer(trained)),1.25);
  assert(request(trained,'team').error);
  assert.equal(L.story(engineer(trained)).done,'train');
}
{
  let s=craft();
  for(let i=0;i<3;i++)s=jump(s,'system-'+i);
  const [a,b]=L.real(s);
  assert.equal(L.profile(a,[a,b]).mate,b);
  assert.equal(L.profile(b,[a,b]).trust,3);
  assert.equal(L.profile(a,[]).fear,'Hull failure');
  s=run(s,{type:'combat-resolve',outcome:'escape'},{hullHP:s.hullHP-1});
  assert.equal(engineer(s).life.shaken,1);
  assert.equal(C.trainingRate(engineer(s)),.75);
  assert.equal(L.exchange(L.real(s),()=>0).a,engineer(s));
  s=jump(s,'safe');
  assert.equal(engineer(s).life.shaken,0);
  const solo=craft();
  gunner(solo).injury={serious:true,until:Date.now()+60000};
  const hurt=run(solo,{type:'combat-resolve',outcome:'escape'},{hullHP:solo.hullHP-1});
  assert.equal(engineer(hurt).life.shaken,2);
  assert(request(hurt,'accept',gunner(hurt)).error);
  const after=restore(hurt);
  after.career={xp:{combat:100}};
  C.award(hurt,after);
  assert.equal(gunner(after).xp,gunner(hurt).xp);
}
{
  let s=craft(5);
  const second=L.real(s)[1],id=second.id;
  const quest=L.story(second,L.real(s));
  assert.equal(quest.title,'Second hand');
  s=request(s,'accept',second).state;
  const search=(s,team,drill)=>run(s,{type:'derelict',op:'search'},{},{derelict:{drill,team}});
  const current=s=>L.real(s).find(m=>m.id===id);
  s=search(s,[id],true);
  s=search(s,[engineer(s).id],false);
  assert.equal(current(s).life.steps,0);
  s=search(s,[id],false);
  assert.equal(current(s).life.steps,1);
  assert.equal(L.story(current(s),L.real(s).reverse()).title,quest.title);
  s=jump(s,'back');
  assert(L.story(current(s)).ready);
  const scared=run(s,{type:'jump'},{location:'mirror'},{encounter:'mirror-flare'});
  assert(L.real(scared).some(m=>m.life.shaken));
}
console.log('Crew profiles, bonds, fears, duty, boarding requests, save reload and reward choices passed.');
