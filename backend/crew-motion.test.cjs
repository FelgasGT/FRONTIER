'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),C=require('../game/crew')(F),D=require('../game/deckplans');
const W=require('../game/watch')(F,C,D),motion=require('../game/crew-motion');
const jobs=['engineer','flight_chief','quartermaster','explorer','medic','gunner','tactician','pilot'];
const member=(role,i)=>({kind:'crew',id:'crew'+i,role,nick:'Nick'+i,face:i,first:'Test',last:'Pilot',level:2});
function ship(tier,roles){
  const s=F.create();F.logistics.init(s);
  Object.assign(s,F.logistics.newShip('demo',tier),{activeShip:'demo',crew:{members:roles.map(member)}});
  s.crew.members.unshift({...member('gunner','wing'),kind:'merc'});
  return s;
}
const decks=s=>D.plans(F.logistics.hulls[s.hull]).map((_,i)=>motion.build(F.logistics.hulls[s.hull],i,W.roster(s)));
let hulls=0,floors=0;
F.logistics.hulls.forEach((h,tier)=>{
  const max=C.staffing(F.logistics.newShip('demo',tier)).max;
  const s=ship(tier,Array.from({length:max+1},(_,i)=>jobs[i%jobs.length]));
  const plans=decks(s),roster=W.roster(s);
  const aboard=plans.flatMap(d=>d.actors.map(a=>a.p.id));
  assert.deepEqual(aboard.sort(),[undefined,...C.crewAboard(s).map(m=>m.id)].sort(),h.id);
  assert.equal(aboard.length,max);
  hulls++;floors+=plans.length;
  for(const d of plans){
    const paths=D.passages(h.id,d.rooms,d.level);
    for(const a of d.actors){
      assert.deepEqual(a.p,roster.find(p=>p.id===a.p.id));
      assert.ok(motion.contains(a.home.r,a.post.anchor));
      const dur=a.round?.period||2;
      let last;
      for(let f=0;f<=dur*15+1;f++){
        const w=motion.sample(a,f/15);
        assert.ok(Number.isFinite(w.x+w.y+w.angle+w.gait+w.stride+w.fade),h.id);
        if(last)assert.ok(Math.hypot(w.x-last.x,w.y-last.y)<.31,h.id+' discontinuity');
        const walkable=d.rooms.some(r=>motion.contains(r,w))||paths.some(([x,y,u,v])=>
          w.x>=Math.min(x,u)-.002&&w.x<=Math.max(x,u)+.002&&w.y>=Math.min(y,v)-.002&&w.y<=Math.max(y,v)+.002);
        assert.ok(walkable,h.id+' outside deck '+w.x+', '+w.y);
        last=w;
      }
    }
  }
  // With only the player aboard there must be no synthetic background crew.
  s.crew.members=[];
  const only=decks(s);
  assert.equal(only.flatMap(d=>motion.frame(d,10)).length,1);
  assert.equal(motion.frame(only[0],10)[0].action,'helm');
  if(only[1])assert.deepEqual(motion.frame(only[1],1),[]);
});
let s=ship(0,['engineer','explorer','medic']);
const engineer=()=>decks(s)[0].actors.find(a=>a.p.id==='crew0');
assert.equal(engineer().p.nick,'Nick0');
assert.ok(engineer().round);
assert.ok(engineer().round.path.length>10);
const moving=motion.sample(engineer(),2.3);
s=W.act(s,{type:'ship-watch',ship:'demo',op:'post',member:'crew0',room:'Expansion Bays'}).state;
const moves=new Map([['crew0',{...moving,level:0,time:2.3,room:'Expansion Bays'}]]);
const transfer=motion.build(F.logistics.hulls[0],0,W.roster(s),moves).actors.find(a=>a.p.id==='crew0');
const first=motion.sample(transfer,2.3);
assert.equal(first.destination.title,'Expansion Bays');
assert.ok(Math.hypot(moving.x-first.x,moving.y-first.y)<.01);
const arrived=motion.sample(transfer,2.3+transfer.transfer.path.duration+.1);
assert.equal(arrived.room.title,'Expansion Bays');
assert.equal(arrived.action,'scan');
const assigned=engineer();
assert.equal(assigned.action,'scan');assert.equal(assigned.p.duty,'Testing the cargo restraints');
for(let i=0;i<80;i++)assert.ok(motion.contains(assigned.home.r,motion.sample(assigned,i)));
W.trigger(s);
assert.match(engineer().p.duty,/power draw/);
const m=C.crewAboard(s)[0];
m.injury={what:'Burn',serious:true,until:Date.now()+90000};
const hurt=engineer();
assert.equal(hurt.p.room,'Crew Quarters');
assert.equal(hurt.action,'rest');assert.equal(hurt.round,undefined);
m.injury.until=Date.now()-1;
assert.equal(engineer().p.room,'Expansion Bays');
s=ship(5,['flight_chief','medic','engineer']);
const [flight,support]=decks(s);
const chief=flight.actors.find(a=>a.p.roleId==='flight_chief');
assert.equal(chief.round.target.r.tile,12);assert.equal(chief.round.action,'guide');
assert.ok(support.actors.some(a=>a.p.roleId==='medic'));
s.shipWatch={posts:{crew0:'Armory'}};
const [top,bottom]=decks(s);
assert.ok(!top.actors.some(a=>a.p.id==='crew0'));
assert.equal(bottom.actors.find(a=>a.p.id==='crew0').action,'fit');
console.log('Crew motion, assignments and recovery passed for '+hulls+' hulls and '+floors+' decks.');
