'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),L=F.logistics,M=F.modules,P=require('../game/ports')(F);
const C=require('../game/crew')(F),W=require('../game/watch')(F,C,require('../game/deckplans'));
const D=require('../game/discoveries')(F,P,require('../game/comets'));
const pilot=()=>{const s=F.create();L.init(s);M.sync(s);s.hullHP=M.stats(s).hull;return s;};
const member=(id,role)=>({id,role,first:'Alex',last:'Kerr',nick:id,level:2,kind:'crew'});
const command=(s,op,room,extra={})=>W.act(s,{ship:s.activeShip,op,room,...extra});
const jump=s=>W.observe({...s,location:'elsewhere'},s,{type:'jump'},{},()=>.99);
const play=(s,id,action)=>{
  const t=D.describe(s,id);
  s.location=t.target||s.location;
  const cmd={id,step:D.entry(s,id).step,action,lock:true};
  const r=D.act(s,cmd);assert.ok(r.state,action+' '+r.error);
  assert.ok(D.act(r.state,cmd).error,action+' replay');
  return r.state;
};
for(const [i,h] of L.hulls.entries()){
  if(!h)continue;
  const s=Object.assign(pilot(),L.newShip('test',i),{activeShip:'test'});
  const fit=M.stats(s);
  assert.ok(fit.supply>=fit.draw,h.id+' power');
  assert.ok(M.mountedWeapons(s).length,h.id+' default armament');
  const rooms=W.rooms(s).map(r=>r.title);
  Object.values(W.stations(s)).forEach(r=>assert.ok(rooms.includes(r.title)));
  {
    s.debugMode=false;
    assert.ok(command(s,'fill').error);
    s.debugMode=true;
    const commissioned=structuredClone(s);
    C.settle(commissioned);
    const fill=command(commissioned,'fill');
    const {roles,required,max}=C.staffing(s);
    assert.equal(W.roster(commissioned).length,required,h.id);
    for(const {member,gun} of C.manifest(commissioned)){
      if(!gun)continue;
      const post=W.roster(commissioned).find(p=>p.id===member.id);
      assert.ok(post.duty.includes(gun.weapon.name),h.id);
      if(gun.kind==='weapon')assert.equal(post.room,'Weapon bay '+(gun.point+1),h.id);
      else if(!h.sizeClass)assert.equal(post.room,'Bridge',h.id);
    }
    if(max===required)assert.ok(fill.error);
    else{
      assert.ifError(fill.error);
      const full=fill.state,team=C.crewAboard(full);
      assert.equal(W.roster(full).length,max,h.id);
      assert.equal(C.crewAll(full).length,0);
      assert.ok(W.roster(full).every(m=>rooms.includes(m.room)),h.id);
      for(const [role,n] of Object.entries(roles))
        assert.ok(team.filter(m=>m.role===role).length>=n,h.id+' '+role);
      assert.equal(team.filter(m=>m.role==='gunner').length,roles.gunner||0);
      assert.deepEqual(C.crewAboard({...full,debugMode:false}),C.crewAboard(commissioned));
      assert.deepEqual(C.crewAboard(command(full,'clear-test').state),C.crewAboard(commissioned));
      const paid=member('real','engineer');
      s.crew={members:[paid]};
      s.shipWatch={posts:{real:rooms[0]}};
      if(max>2){
        C.settle(s);
        const mixed=command(s,'fill').state;
        assert.equal(C.crewAboard(mixed).length,max-1);
        assert.equal(W.roster(mixed).find(m=>m.id==='real').room,rooms[0]);
        assert.deepEqual(command(mixed,'clear-test').state.crew.members,s.crew.members);
      }
      delete s.crew;delete s.shipWatch;
    }
    const workshop=rooms.find(t=>/Workshop|Drydock/.test(t));
    if(workshop){
      s.shipWatch={wear:{reactor:80}};
      assert.ok(command(s,'brace','Nonexistent Workshop',{part:'reactor'}).error);
      assert.equal(command(s,'brace',workshop,{part:'reactor'}).state.shipWatch.patch.reactor,3);
      delete s.shipWatch;
    }
    s.debugMode=false;
  }
  W.trigger(s);
  assert.ok(M.stats(s).capRegen<fit.capRegen);
  const t=command(s,'trace',W.incident(s).room).state;
  assert.ok(command(t,'trace',W.incident(t).room).error);
  const fixed=command(t,'cut',W.incident(t).room).state;
  assert.equal(M.stats(fixed).capRegen,fit.capRegen);
  assert.ok(!W.active(fixed));
  assert.ok(!fixed.discoveries?.berth);
  s.cargo.goods[0]=100;
  const loaded=M.stats(s);
  assert.equal(loaded.mass,fit.mass+100);
  assert.ok(loaded.agility<fit.agility&&loaded.driveMass<=loaded.mass);
}
{
  const ship=Object.assign(pilot(),L.newShip('test',4),{activeShip:'test',shipWatch:{}});
  ship.layout={...M.layout(ship),weapons:[4,0],largeWeapons:[0,1]};
  C.settle(ship);
  const gunners=s=>W.roster(s).filter(p=>p.roleId==='gunner');
  const crew=gunners(ship);
  assert.equal(crew.length,3);
  assert.equal(crew[0].room,'Weapon bay 2','skip the mining laser');
  assert.match(crew[1].duty,/Forward mount 1 · Rail Gun/);
  assert.match(crew[2].duty,/Forward mount 2 · Concentrated Laser/);
  assert.ok(crew.slice(1).every(p=>['Armory','Bridge'].includes(p.room)));
  const custom=command(ship,'post','Engineering',{member:crew[0].id}).state;
  assert.equal(gunners(custom)[0].room,'Engineering');
  assert.deepEqual(gunners(custom).slice(1),crew.slice(1));
  assert.equal(gunners(command(custom,'post','',{member:crew[0].id}).state)[0].room,'Weapon bay 2');
}
{
  let demo=Object.assign(pilot(),L.newShip('demo',5),{activeShip:'demo',debugMode:false,crew:{members:[]},
    passengerGroups:[{kind:'tourism',people:2},{kind:'prisoners',people:2},{kind:'transport',people:1}],shipWatch:{}});
  demo.cargo.rescued=1;
  const before=F.peopleAboard(demo),manifest=structuredClone(demo.passengerGroups);
  assert.equal(W.guests(demo).passenger.real,4);
  assert.equal(W.guests(demo).prisoner.real,2);
  assert.ok(command(demo,'add-passenger').error);
  assert.ok(command(demo,'add-prisoner').error);
  demo.debugMode=true;
  demo=command(demo,'add-passenger').state;
  demo=command(demo,'add-prisoner').state;
  const list=W.guests(demo);
  assert.equal(list.passenger.total,5);
  assert.equal(list.prisoner.total,3);
  assert.equal(list.actors.length,7);
  assert.equal(new Set(list.actors.map(p=>p.id)).size,7);
  for(const p of list.actors)assert.equal(p.room,p.roleId==='prisoner'?'Brig':'Crew Quarters');
  assert.equal(F.peopleAboard(demo),before);
  assert.equal(W.roster(demo).length,1);
  demo.debugMode=false;
  assert.equal(W.guests(demo).hasTests,false);
  assert.equal(W.guests(demo).prisoner.total,2);
  assert.ok(command(demo,'clear-guests').error);
  demo.debugMode=true;
  demo=command(demo,'clear-guests').state;
  assert.deepEqual(demo.passengerGroups,manifest);
  assert.equal(W.guests(demo).hasTests,false);
  assert.equal(W.guests(demo).passenger.total,4);
  assert.equal(W.guests(demo).prisoner.total,2);
  demo.passengerGroups=[];
  demo.cargo.rescued=0;
  assert.equal(W.guests(demo).actors.length,0);
}
{
  let demo=pilot();
  demo.debugMode=true;
  demo.crew={members:[member('test','engineer')]};
  demo.shipWatch={posts:{test:'Hold'}};
  assert.equal(W.roster(demo)[1].room,'Expansion Bays');
  const free=M.stats(demo).people-1;
  for(let i=0;i<free;i++)demo=command(demo,'add-passenger').state;
  assert.equal(W.guests(demo).free,0);
  assert.ok(command(demo,'add-prisoner').error);
  demo.passengerGroups=[{kind:'prisoners',people:1}];
  assert.equal(W.guests(demo).passenger.test,free-1);
  assert.equal(W.guests(demo).prisoner.real,1);
  const tiny=Object.assign(pilot(),L.newShip('tiny',16),{activeShip:'tiny',debugMode:true});
  assert.ok(command(tiny,'add-passenger').error);
}
let s=pilot();
s.crew={members:[member('test','engineer')]};
W.observe({...s,location:'different'},s,{type:'jump'},{},()=>0,125000);
assert.equal(s.shipWatch.wear.thrusters,.75);
assert.match(s.shipWatch.last,/^test · /);
s=command(s,'post','Expansion Bays',{member:'test'}).state;
jump(s);
assert.equal(s.shipWatch.wear.thrusters,1.75);
s=pilot();
s.crew={members:[member('a','engineer'),member('b','quartermaster'),member('c','gunner'),member('d','medic')]};
assert.deepEqual(W.roster(s).map(x=>x.room),['Bridge','Engineering','Expansion Bays','Weapon bay 1']);
assert.ok(command(s,'post','Bridge',{member:'d'}).error);
assert.ok(command(s,'post','Void',{member:'a'}).error);
assert.ok(command(s,'post','Expansion Bays',{ship:'wrong',member:'a'}).error);
s=command(s,'post','Expansion Bays',{member:'a'}).state;
assert.equal(W.roster(s)[1].room,'Expansion Bays');
s.crew.members[0].injury={what:'Burn',serious:true,until:Date.now()+60000};
assert.equal(W.roster(s)[1].room,'Crew Quarters');
assert.ok(command(s,'post','Bridge',{member:'a'}).error);
delete s.crew.members[0].injury;
s.debugMode=true;
const board=tier=>{const r=L.handle(s,{type:'base-debug-ship',tier},Date.now());assert.ok(!r.error,r.error);};
s.log=[{kind:'salvage'}];
W.observe(s,s,{type:'investigate'},{eventOutcome:{kind:'wreck',materials:[0,0,0]}},()=>0);
W.observe(s,s,{type:'investigate'},{eventOutcome:{kind:'cache',materials:[4,0,0],overflow:true}},()=>0);
assert.ok(!s.shipWatch.countdown);
W.observe(s,s,{type:'investigate'},{eventOutcome:{kind:'wreck',materials:[2,0,0]}},()=>0);
jump(s);assert.ok(!W.active(s));
jump(s);assert.ok(W.active(s));
board(3);assert.ok(!W.active(s));
board(0);assert.ok(W.active(s));assert.equal(W.roster(s)[1].room,'Expansion Bays');
s=command(s,'trace','Expansion Bays').state;
s=command(s,'keep','Engineering').state;
assert.ok(D.act(s,{id:'berth',step:0,action:'intercom',lock:true}).error);
const landing=structuredClone(s);
s.portDock='station';D.observe(landing,s,{type:'port-dock'},{});
assert.equal(s.discoveries.berth.notes.length,2);
D.observe(s,s,{type:'port-dock'},{});
assert.equal(s.discoveries.berth.notes.length,2);
s=play(s,'berth','intercom');s=play(s,'berth','seal');
assert.ok(s.discoveries.berth.done);
s=pilot();
const fresh=M.stats(s);
for(let i=0;i<60;i++)jump(s);
assert.ok(M.stats(s).thrust<fresh.thrust);
assert.equal(M.stats(s).range,fresh.range);
assert.ok(command(s,'service','Engineering',{part:'thrusters'}).error);
s=command(s,'brace','Engineering',{part:'thrusters'}).state;
assert.equal(M.stats(s).thrust,fresh.thrust);
assert.ok(command(s,'brace','Engineering',{part:'thrusters'}).error);
for(let i=0;i<3;i++)jump(s);
assert.ok(M.stats(s).thrust<fresh.thrust);
s.cargo.goods[0]=1;
s=command(s,'service','Engineering',{part:'thrusters'}).state;
assert.equal(M.stats(s).thrust,fresh.thrust);assert.equal(L.components(s.cargo)[0],0);
s.systemFault={part:'thrusters'};
s=command(s,'bypass','Engineering',{part:'thrusters'}).state;
assert.equal(M.stats(s).thrust,fresh.thrust*.9);
s.cargo.goods={0:3,1:1};
s=command(s,'service','Engineering',{part:'thrusters'}).state;
assert.ok(!s.systemFault);
s.credits=500;
const stars=F.visibleCatalog(s,F.mainBubble,350,[],F.catalog,0,()=>true);
for(const r of stars){
  const star=F.generateSystem(s.seed,r),site=P.sites(s.seed,star).find(p=>p.services.includes('repair'));
  if(!site)continue;
  s.location=star.id;s.surveyed=[star.id];s.portDock=site.id;
  const bill=P.serviceQuote(s,site,'repair');
  assert.ok(bill.cost>0);
  const fix=P.act(s,star,{type:'port-maintenance',site:site.id,service:'repair'},{},Date.now());
  assert.ok(fix.state,fix.error);assert.equal(M.serviceCost(fix.state),0);
  assert.equal(fix.state.credits,500-bill.cost);
  break;
}
assert.ok(s.portDock);
s=pilot();
s.discoveries={lighthouse:{done:true},hunger:{done:true,fed:true}};
for(let i=0;i<2;i++)D.observe({location:'elsewhere'},s,{type:'jump'},{},()=>1);
s=play(s,'chorus','splice');s=play(s,'chorus','relay');
s=play(s,'skin','peel');assert.equal(s.cargo.evidence.skin,2);
s.portDock='port';s=play(s,'skin','melt');assert.equal(s.cargo.evidence.skin,undefined);
assert.ok(!D.inScar(F.mainBubble));
const [x,y]=D.scarPaths[0][3];
const point={x:x*F.primaryGalaxy.width/2,y:y*F.primaryGalaxy.height/2};
assert.ok(D.inScar(point));
s=pilot();
s.location=F.visibleCatalog(s,point,200,[],F.catalog,0,()=>true)[0].id;
D.observe({location:'elsewhere'},s,{type:'jump'},{},()=>1);
assert.ok(s.discoveries.scar);
s=play(s,'scar','phase');s=play(s,'scar','lift');
assert.equal(s.cargo.evidence.scar,1);
s.home={system:s.location,docked:true};
const beforeTransmission=s.credits;
s=play(s,'scar','transmit');
assert.equal(s.credits,beforeTransmission);
assert.equal(s.fieldReports.at(-1).value,850);
for(const [id,path] of [['berth',['intercom','admit']],['chorus',['splice','unplug']],['skin',['discard']],['skin',['peel','listenIn']],['scar',['phase','erase']],['scar',['phase','lift','disconnect']]]){
  s=pilot();D.begin(s,id);s.portDock='station';
  for(const action of path)s=play(s,id,action);
  assert.ok(s.discoveries[id].done&&s.discoveries[id].ending===path.at(-1));
  assert.ok(!s.cargo.evidence[id]);
}
console.log('Crew, damage, service, all yard fits and returning anomaly checks passed.');
