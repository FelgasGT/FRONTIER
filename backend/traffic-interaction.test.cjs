'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const F=require('../game/engine');
const Ports=require('../game/ports')(F),T=Ports.traffic;
const Crew=require('../game/crew')(F);
const src=fs.readFileSync(require.resolve('./server.cjs'),'utf8');
let clock;
const resolve=vm.runInNewContext(src.slice(src.indexOf('function combatResolve('),src.indexOf('const SIGNAL_EVENT_PHOTOS='))+
  '\ncombatResolve',{F,Crew,Ports,structuredClone,Date:{now:()=>clock}});

function fixture(raid=false,condition=()=>true){
  const s=F.create();
  s.surveyed=[s.location];s.credits=700;
  F.logistics.init(s);
  F.modules.sync(s);
  s.hullHP=F.modules.stats(s).hull;
  const star=F.generateSystem(s.seed,F.originFor(s)),lane=T.lanes(s.seed,star).inbound;
  for(let n=0;n<200;n++){
    const now=lane.offset+lane.period*(7000000+n-.15);
    const rows=T.contacts(s,star,now),v=rows.find(row=>row.id==='inbound');
    if(v.threatened!==raid||!condition(v))continue;
    const cmd=(op,ship=v)=>({type:'traffic',op,id:ship.id,token:ship.token});
    clock=now;
    return {s,star,lane,now,rows,v,cmd};
  }
  throw Error('Missing fixture');
}

test('Transfers respect the real hold, cash, finite stock, prices and flight identity',()=>{
  const {s,star,lane,now,v,cmd}=fixture();
  const [offer,need]=T.offers(s,v);
  const buy={...cmd('buy'),goods:offer.item.id,quantity:3,price:offer.price};
  for(const args of [{price:0},{goods:'26'},{quantity:0},{quantity:1.5},{quantity:offer.left+1},{token:'expired'}]){
    assert.ok(T.act(s,star,{...buy,...args},now).error);
  }
  assert.ok(T.act(s,star,buy,now+lane.period).error);
  assert.ok(T.act(s,star,buy,now,{[buy.goods]:999}).error);
  assert.ok(T.act({...s,credits:0},star,buy,now).error);
  const full=structuredClone(s);
  F.logistics.adjustGood(full.cargo,'26',F.logistics.spaces(full)*F.logistics.stackSize);
  assert.ok(T.act(full,star,buy,now).error);
  const after=T.act(s,star,buy,now).state;
  assert.equal(after.credits,s.credits-3*offer.price);
  assert.equal(after.cargo.goods[buy.goods],3);
  assert.equal(T.offers(after,v)[0].left,offer.left-3);
  assert.ok(T.act(after,star,{...buy,quantity:offer.left},now).error);
  const sell={...cmd('sell'),goods:need.item.id,quantity:2,price:need.price};
  assert.ok(T.act(after,star,sell,now).error);
  F.logistics.adjustGood(after.cargo,sell.goods,2);
  const sold=T.act(after,star,sell,now).state;
  assert.equal(sold.credits,after.credits+2*need.price);
  assert.equal(sold.cargo.goods[sell.goods],undefined);
  assert.equal(T.offers(sold,v)[1].left,need.left-2);
});

test('Local ships require a scan and a free ship. Belt miners have separate manifests',()=>{
  const {s,star,now,cmd}=fixture();
  const local={...star,disk:'asteroid-belt',planets:[...star.planets,{type:'Asteroid / Proto-belt'}]};
  const cutters=T.contacts(s,local,now).filter(ship=>ship.kind==='miner');
  assert.ok(cutters.length>=3);
  assert.equal(new Set(cutters.map(ship=>ship.token)).size,cutters.length);
  for(const bad of [{portDock:'Haven'},{home:{docked:true}},{clanDocked:true},{surveyed:[]},{battle:{}},
    {location:'0:0:1'},{scoop:{}},{sortie:{}},{interstice:{}}]){
    assert.ok(T.act({...s,...bad},star,cmd('attack'),now).error);
  }
  assert.ok(T.act(s,star,cmd('assist'),now).error);
  const miner=T.act(s,local,cmd('attack',cutters[0]),now).state.battle.traffic;
  assert.equal(miner.sprite,'mule');
});

test('Arriving distress can be answered from freighter, patrol or raider and pays once',()=>{
  const {s,star,now,rows,v,cmd}=fixture(true);
  for(const key of ['inbound','patrol','pirate']){
    const ship=rows.find(row=>row.id===key);
    const next=T.act(s,star,cmd('assist',ship),now).state;
    assert.equal(next.battle.traffic.token,v.token);
    assert.equal(next.battle.traffic.sprite,v.sprite);
    assert.equal(Crew.hails(next),false);
    assert.equal(Crew.captainFor(next),null);
    assert.ok(resolve(next,{outcome:'tribute'}).error);
    const rescued=resolve(next,{outcome:'victory',hull:s.hullHP}).state;
    assert.equal(rescued.battle,null);
    assert.equal(rescued.credits,s.credits+v.bounty);
    assert.equal(Ports.standing(rescued,v.authority),4);
    assert.equal(T.contacts(rescued,star,now).some(ship=>ship.kind==='pirate'||ship.threatened),false);
    assert.ok(T.act(rescued,star,cmd('assist'),now).error);
    assert.ok(resolve(rescued,{outcome:'victory'}).error);
    assert.equal(rescued.victories.length,0);
  }
});

test('Saving a diverted relief shipment restores its scheduled delivery',()=>{
  const {s,star,now,v,cmd}=fixture(true,ship=>ship.aid&&ship.job.diverted);
  const receipts=state=>T.relief(state,star,v.arrival,v.arrival-1,v.cargo.id).deliveries;
  assert.equal(receipts(s),0);
  const battle=T.act(s,star,cmd('assist'),now).state;
  const saved=resolve(battle,{outcome:'victory',hull:s.hullHP}).state;
  assert.equal(saved.credits,s.credits+220);
  assert.equal(receipts(saved),1);
  assert.equal(receipts(s),0);
});

test('Loss, retreat and defeat do not pay a rescue or clear an unrelated encounter',()=>{
  const {s,star,now,v,cmd}=fixture(true);
  const battle=T.act(s,star,cmd('assist'),now).state;
  for(const [outcome,trafficLost] of [['defeat',false],['retreat',false],['retreat',true],['victory',true]]){
    const next=resolve(battle,{outcome,trafficLost,hull:s.hullHP}).state;
    assert.equal(next.credits,s.credits);
    assert.equal(Ports.standing(next,v.authority),0);
    assert.equal(T.contacts(next,star,now).some(row=>row.id==='inbound'),!trafficLost);
    assert.equal(next.victories.length,0);
    if(outcome==='defeat')assert.equal(next.hullHP,1);
  }
});

test('Opening fire immediately costs standing, retreat keeps the alert, destruction removes this run only',()=>{
  const {s,star,now,v,lane,cmd}=fixture();
  const attacked=T.act(s,star,cmd('attack'),now).state;
  assert.equal(Ports.standing(attacked,v.authority),-12);
  const retreat=resolve(attacked,{outcome:'retreat',hull:attacked.hullHP}).state;
  assert.equal(Ports.wanted(retreat,v.authority,now+599999),true);
  assert.equal(Ports.wanted(retreat,v.authority,now+600000),false);
  const retry=T.act(retreat,star,cmd('attack'),now+1).state;
  const next=resolve(retry,{outcome:'victory',hull:s.hullHP}).state;
  assert.equal(Ports.standing(next,v.authority),-12);
  assert.equal(next.credits,s.credits);
  assert.equal(next.cargo.goods[v.cargo.id],3);
  assert.equal(T.contacts(next,star,now).some(ship=>ship.id==='inbound'),false);
  assert.equal(T.contacts(next,star,now+lane.period).some(ship=>ship.id==='inbound'),true);
  assert.ok(T.act(next,star,cmd('attack'),now).error);
  assert.equal(next.victories.length,0);
});
