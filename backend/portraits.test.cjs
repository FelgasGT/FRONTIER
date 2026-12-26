'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const F=require('../game/engine'),C=require('../game/crew')(F);
const W=require('../game/watch')(F,C,require('../game/deckplans'));
const state=F.create();
F.logistics.init(state);
state.credits=50000;
state.portDock='test';
C.commission(state);
const ctx={star:F.generateSystem(state.seed,F.recordAt(state.seed,state.location)),
  site:{id:state.portDock,name:'Shipyard',category:'space_station'}};
const assets=new Set();
function checkBoard(list){
  const paths=list.map(C.portrait);
  assert.equal(new Set(paths).size,list.length,'a portrait appeared twice on the same board');
  for(const src of paths)assets.add(src);
}

for(let day=1;day<=45;day++){
  ctx.now=day*C.DAY;
  const offers=C.offers(state,ctx.star,ctx.site,ctx.now);
  checkBoard(offers);
  assert.ok(offers.length>=3);
  for(const offer of offers){
    const berth=offer.role==='gunner'?C.assignable(state,offer)[0].index:undefined;
    const hire=C.act(state,{type:'crew-hire',offer:offer.id,berth},ctx);
    assert.ok(hire.state,hire.error);
    const m=hire.state.crew.members[0];
    const renamed=C.act(hire.state,{type:'crew-rename',id:m.id,nick:'Signal'},ctx);
    assert.ok(renamed.state,renamed.error);
    const src=C.portrait(offer);
    assert.equal(C.portrait(renamed.state.crew.members[0]),src);
    if(m.kind==='crew')assert.equal(W.roster(renamed.state).find(p=>p.id===m.id).portrait,src);
    checkBoard([m,...C.offers(renamed.state,ctx.star,ctx.site,ctx.now)]);
  }
  checkBoard(C.wanted(ctx.now,day));
}
F.logistics.hulls.forEach((_,hull)=>{
  const s={...state,hull,shipWatch:{}};
  C.commission(s);
  checkBoard([...C.crewAboard(s),...C.testHands(s)]);
});
assert.equal(C.portrait({kind:'crew',face:0}),'portraits/crew-1.webp');
assert.equal(C.portrait({kind:'merc',face:0}),'portraits/merc-1.webp');
assert.equal(assets.size,27);
for(const src of assets){
  const data=fs.readFileSync(path.join(__dirname,'../game',src));
  assert.equal(data.toString('ascii',8,12),'WEBP');
}
console.log('Crew, mercenary, watch and captain portraits passed.');
