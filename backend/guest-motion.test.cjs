'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),D=require('../game/deckplans'),motion=require('../game/crew-motion');

const guestRoom=r=>r.tile===1||r.tile===15;
function guests(room,n){
  const roleId=room.tile===1?'passenger':'prisoner';
  return Array.from({length:n},(_,i)=>({
    guest:true,id:roleId+i,roleId,task:roleId,face:i,room:room.title
  }));
}
let decks=0,quarters=0,brigs=0;
F.logistics.hulls.forEach(hull=>{
  const plans=D.plans(hull),rooms=plans.flatMap(d=>d.rooms.filter(guestRoom));
  quarters+=rooms.filter(r=>r.tile===1).length;
  brigs+=rooms.filter(r=>r.tile===15).length;
  plans.forEach(({rooms:floor},level)=>{
    decks++;
    const here=floor.filter(guestRoom),label=hull.id+' deck '+level;
    const staff=here.map(r=>({id:'guard'+r.tile,roleId:'medic',task:'post',manual:true,room:r.title}));
    staff.push({id:'tech',roleId:'engineer',task:'engineer',room:floor[0].title});
    const original=motion.build(hull,level,staff);
    for(let n=1;n<=4;n++){
      const visitors=rooms.flatMap(r=>guests(r,n));
      // Stale movement instructions must never route a guest in from a corridor.
      const moves=new Map(visitors.map(p=>[p.id,{...original.doors[0]?.p,level,room:p.room,angle:0,time:0}]));
      const crew=n===4?staff:[];
      const deck=motion.build(hull,level,[...crew,...visitors],moves);
      const actors=deck.actors.filter(a=>a.p.guest);
      assert.equal(actors.length,here.length*n,label);
      if(crew.length)assert.deepEqual(deck.actors.slice(0,crew.length),original.actors,label);
      if(!actors.length)continue;
      const walked=new Set(),paused=new Set(),last=new Map();
      const duration=Math.max(...actors.map(a=>a.round.period));
      for(let f=0;f<=duration*15+1;f++){
        const time=f/15,frame=motion.frame(deck,time);
        if(crew.length&&f%15===0)assert.deepEqual(frame.slice(0,crew.length),motion.frame(original,time),label);
        for(const w of frame.slice(crew.length)){
          const a=w.actor,r=a.home.r;
          assert.equal(a.transfer,undefined);
          assert.equal(w.room,r);
          assert.equal(w.destination,undefined);
          assert.equal(r.tile,a.p.roleId==='prisoner'?15:1);
          assert.ok(Number.isFinite(w.x+w.y+w.angle+w.stride+w.fade+w.gait));
          assert.ok(motion.contains(r,w),label);
          // Leave space for arms and feet, even at the ends of the walk.
          assert.ok(Math.abs(w.x-r.x)+a.size*1.6<r.w/2,label);
          assert.ok(Math.abs(w.y-r.y)+a.size*1.6<r.h/2,label);
          if(r.tile===15)assert.equal(Math.sign(w.x-r.x),Math.sign(a.post.anchor.x-r.x),label);
          const prev=last.get(a);
          if(prev){
            const step=Math.hypot(w.x-prev.x,w.y-prev.y);
            assert.ok(step<.15,label+' discontinuity');
            if(step>.06&&w.action==='walk'&&w.gait>0)walked.add(a);
            if(step===0&&w.gait===0)paused.add(a);
          }
          last.set(a,w);
        }
      }
      assert.equal(walked.size,actors.length,label);
      assert.equal(paused.size,actors.length,label);
    }
  });
});
assert.ok(quarters&&brigs);
console.log('Guest walks and confinement passed for '+decks+' decks, '+quarters+' quarters and '+brigs+' brigs.');
