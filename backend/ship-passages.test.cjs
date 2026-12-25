'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),D=require('../game/deckplans'),motion=require('../game/crew-motion');
let decks=0,rooms=0,doors=0,routes=0;
F.logistics.hulls.forEach(h=>{
  for(const [level,d] of D.plans(h).entries()){
    const label=h.id+' / '+d.name;
    const net=motion.network(h,level,d.rooms);
    const paths=D.passages(h.id,d.rooms,level);
    decks++;rooms+=net.bays.length;doors+=net.doors.length;
    for(const bay of net.bays){
      assert.ok(net.doors.some(v=>v.room===bay.r),label+' inaccessible '+bay.r.title);
      for(const to of net.bays){
        if(bay===to)continue;
        const path=net.route(bay.positions[0].anchor,to.positions[0].anchor);
        assert.ok(path.length>1,label+' cannot walk from '+bay.r.title+' to '+to.r.title);
        routes++;
      }
    }
    for(const [i,{room:r,p,side,hatch}] of net.doors.entries()){
      const clearance=side?r.h/2-Math.abs(r.y-p.y):r.w/2-Math.abs(r.x-p.x);
      assert.ok(clearance>=1.8,label+' hatch at corner '+r.title+' '+clearance);
      assert.ok(motion.contains(r,hatch),label+' hatch outside '+r.title);
      assert.ok(paths.some(([x,y,a,b])=>Math.hypot(p.x-x,p.y-y)<.001||Math.hypot(p.x-a,p.y-b)<.001),label+' floating door');
      for(const other of net.doors.slice(i+1)){
        const dx=Math.abs(hatch.x-other.hatch.x),dy=Math.abs(hatch.y-other.hatch.y);
        assert.ok(dx>=(side?.73:1.5)+(other.side?.73:1.5)||dy>=(side?1.5:.73)+(other.side?1.5:.73),
          label+' hatch conflict '+r.title+' '+other.room.title);
      }
    }
    for(const [x,y,a,b] of paths){
      assert.ok((x===a)!==(y===b),label+' invalid run');
      for(let i=1;i<40;i++)assert.ok(!d.rooms.some(r=>motion.contains(r,{x:x+(a-x)*i/40,y:y+(b-y)*i/40})),label+' passage cuts a room');
    }
  }
});
console.log({decks,rooms,doors,routes});
