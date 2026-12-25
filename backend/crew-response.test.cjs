'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),D=require('../game/deckplans'),motion=require('../game/crew-motion');
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const staff=(roleId,room,extra={})=>({id:roleId,roleId,room,task:roleId,...extra});
let decks=0,rooms=0;
F.logistics.hulls.forEach(hull=>{
  D.plans(hull).forEach(({rooms:places},level)=>{
    const start=places[0].title,end=places.at(-1).title;
    const label=hull.name+' '+level;
    const paths=D.passages(hull.id,places,level);
    const roster=[staff('engineer',start),staff('quartermaster',end)];
    const deck=motion.build(hull,level,roster);
    const [tech,other]=deck.actors;
    assert.deepEqual(motion.responders(deck),[tech]);
    const watch=JSON.stringify(roster);
    let t=1.3;
    decks++;
    for(const room of deck.rooms){
      const pre=motion.sample(tech,t);
      const job=motion.respond(deck,t,room);
      assert.ok(job,label+' '+room.title);
      assert.equal(job.actor,tech);
      assert.equal(job.room,room);
      assert.equal(motion.respond(deck,job.arrive+1,start),job,'A burst of hits should not restart the trip');
      const working=motion.sample(tech,job.arrive+1);
      assert.equal(working.action,'weld');
      assert.equal(working.repair,'working');
      assert.ok(motion.contains(room,working));
      let last=pre;
      for(let clock=t;clock<=job.end+.1;clock+=.05){
        const p=motion.sample(tech,clock);
        assert.ok(Number.isFinite(p.x+p.y+p.angle+p.gait+p.stride+p.fade),label);
        assert.ok(distance(last,p)<=.651,label+' discontinuous repair run');
        assert.ok(deck.rooms.some(r=>motion.contains(r,p))||paths.some(([x,y,u,v])=>
          p.x>=Math.min(x,u)-.002&&p.x<=Math.max(x,u)+.002&&p.y>=Math.min(y,v)-.002&&p.y<=Math.max(y,v)+.002),
          label+' outside passages '+p.x+', '+p.y);
        last=p;
      }
      const back=motion.frame(deck,job.end+.01)[0];
      assert.equal(back.room,tech.home.r);
      assert.equal(back.repair,undefined);
      assert.equal(deck.response,null);
      assert.equal(other.repair,undefined);
      assert.equal(JSON.stringify(roster),watch);
      t=job.end+1;
      rooms++;
    }
    const ineligible=[
      staff('pilot',start,{task:'helm'}),staff('engineer',end,{off:true}),
      ...places.filter(r=>r.tile===1||r.tile===15).map(r=>staff(r.tile===1?'passenger':'prisoner',r.title,{guest:true}))
    ];
    assert.equal(motion.respond(motion.build(hull,level,ineligible),2),null);
    const reserve=motion.build(hull,level,ineligible.concat(staff('gunner',end)));
    const backup=motion.respond(reserve,2,start);
    assert.equal(backup.actor.p.roleId,'gunner');
    assert.equal(motion.sample(backup.actor,2.1).repair,'running');
    assert.equal(motion.sample(backup.actor,backup.leave+.1).repair,'returning');
    assert.ok(motion.respond(reserve,backup.end+.01));
  });
});
console.log('Damage control and return to post passed on '+decks+' decks across '+rooms+' compartments.');
