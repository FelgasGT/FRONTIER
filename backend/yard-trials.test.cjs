'use strict';
// Reproducible yard trials. Use the same headless craft, guns, armor and drive as the simulator.
// No player progression, officer perks, evasion, reinforcements, spread or fighter damage.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const F=require('../game/engine'),L=F.logistics,M=F.modules,E=require('../game/extraction');
const P=require('../game/ports')(F);
const source=name=>fs.readFileSync(require.resolve('../game/'+name),'utf8');
const env=vm.createContext({Frontier:F,FrontierExtraction:E,F,structuredClone,document:{addEventListener(){}}});
vm.runInContext(source('hull-geometry'),env);
vm.runInContext(source('shipview'),env);
const marker='  return { open, close, partyFight,';
const code=source('combat');
assert.ok(code.includes(marker));
// Keep browser effects and input outside this fixture. Do not expose test bindings in the game.
vm.runInContext(code.replace(marker,`
  g={t:0,net:true,bonus:{}};
  say=jolt=sfx=float=impactFx=image=()=>{};
  function launchTrial(ship){
    const previous=g;
    g={...g,player:playerCraft(ship,true,false),allies:[],hostiles:[{hull:1}],t:30};
    g.player.team=2;
    g.hangar=openHangar(ship);
    hangarStep(.1);
    const launched=g.allies.map(c=>[c.bay.index,c.bay.type.hull,c.team]);
    g=previous;
    return launched;
  }
  globalThis.trial={playerCraft,strike,feed,openHangar,simSubject,loadoutFrom,launchTrial};
`+marker),env);
const B=env.trial;
const ships=L.hulls.flatMap((hull,tier)=>{
  const ship=L.newShip('tester',tier);
  M.sync(ship);
  const fit=M.stats(ship), craft=B.playerCraft(ship,true,false);
  const sim=B.simSubject(F.create(),{...B.loadoutFrom(ship),full:ship});
  assert.equal(M.stats(sim).mass,fit.mass,hull.id);
  assert.deepEqual(B.playerCraft(sim,true,false).weapons.map(w=>w.name),craft.weapons.map(w=>w.name));
  const loaded=B.playerCraft({...ship,cargo:{goods:{0:32*fit.slots}}},true,false);
  assert.ok(craft.top>loaded.top&&loaded.mass===craft.mass+32*fit.slots,hull.id);
  assert.ok(craft.weapons.length&&craft.weapons.every(w=>w.gun.range>0));
  const route={id:'test',ships:[ship.id],leg:8,ly:38};
  const rates=L.rates({home:{ships:[ship],routes:[route],buildings:{dock:1}}},route);
  const drill=E.profile({hardness:2,scanned:true},'drill',false,fit.mining);
  let launch=[];
  if(hull.hangar){
    assert.equal(B.openHangar(ship).bays.length,0);
    const hangar=['wasp',null,'mule','needle'];
    const copy=B.simSubject(F.create(),{...B.loadoutFrom(ship),full:ship,hangar});
    assert.deepEqual(M.hangarSlots(copy),hangar);
    assert.deepEqual(M.hangarSlots(ship),[null,null,null,null]);
    assert.deepEqual(structuredClone(B.launchTrial(copy)),[[0,'wasp',2],[2,'mule',2],[3,'needle',2]]);
    launch=B.openHangar(copy).bays.map(b=>b.at);
  }
  return [{ship,hull,craft,loaded,rate:rates[0]+rates[1],drill,launch,wins:0,losses:0}];
});
assert.equal(ships.length,25);
function fixture(base){
  const {weapons,...body}=base;
  const c=structuredClone(body);
  c.quiet=true;
  c.weapons=weapons.map(w=>({...w,cooldown:0}));
  if(c.shield)c.shield.dir=c.a;
  return c;
}
// Bow-to-bow approach, from 1600 m clearance down to 200 m. Resolve simultaneous
// volleys at 30 Hz. A range trial measures stock weapons, not pilot skill or AI.
function duel(a,b){
  const pair=[fixture(a),fixture(b)], dt=1/30;
  let gap=1600,first;
  for(let tick=0;tick<30*90;tick++){
    for(const c of pair){
      c.cap.hp=Math.min(c.cap.max,c.cap.hp+c.cap.regen*dt);
      gap=Math.max(200,gap-dt*Math.min(c.top,c.accel*tick*dt));
    }
    for(const [i,c] of pair.entries()){
      const other=pair[1-i];
      for(const w of c.weapons){
        const gun=w.gun;
        w.cooldown-=dt;
        if(w.cooldown>0||gun.range<gap||!B.feed(c,w))continue;
        first??=gap;
        w.cooldown=gun.beam?0:1/gun.rate;
        const damage=gun.damage(w.power)*(gun.beam?dt:(gun.pellets||1));
        assert.ok(B.strike(other,damage,w.type,other.x,other.y-other.L*.4,0,1,c));
      }
    }
    if(pair.some(c=>c.hull<=0))break;
  }
  assert.ok(first>0&&pair.every(c=>Number.isFinite(c.hull)));
  return {first,result:Number(pair[1].hull<=0)-Number(pair[0].hull<=0)};
}
let count=0,ties=0;
for(const [i,a] of ships.entries())for(const b of ships.slice(i+1)){
  const {result}=duel(a.craft,b.craft);
  count++;
  if(!result){ties++;continue;}
  (result>0?a:b).wins++;
  (result>0?b:a).losses++;
}
assert.equal(count,300);
const get=id=>ships.find(s=>s.hull.id===id);
for(const [small,big] of [['bulk-hauler','argosy'],['argosy','mammoth']]){
  assert.ok(get(small).rate<get(big).rate,small+' yield');
}
const miners=['mule','rivet','kiln','smelter','foundry'].map(id=>get(id).drill);
assert.ok(miners.every((x,i)=>x.recovery<=1&&(!i||x.cut>miners[i-1].cut&&x.recovery>miners[i-1].recovery)));
const carriers=['supercarrier','ark','gantry'].map(id=>get(id).launch);
assert.ok(carriers.every((b,i)=>b.length>0&&(!i||b[0]>carriers[i-1][0])));
// Sample a real short-haul trade between two generated ports, using independent ledgers
// so later ships get the same market, cash and fuel prices as the first pilot.
const now=1760000000000, pilot=F.create(), offers=[];
L.init(pilot);
let deal;
for(const r of F.visibleCatalog(pilot,F.mainBubble,350,[],F.catalog,0,()=>true)){
  const star=F.generateSystem(pilot.seed,r);
  const site=P.sites(pilot.seed,star).find(p=>p.services.includes('market'));
  if(!site)continue;
  const point=F.worldPoint(star),market=P.market(pilot,star,site,{},now);
  for(const other of offers){
    const ly=Math.hypot(point.x-other.point.x,point.y-other.point.y);
    if(ly>10)continue;
    for(const g of market){
      const sale=other.market[g.id];
      if(g.supply&&sale.demand&&sale.sell>g.buy&&g.stock>=5&&sale.affordableUnits>=5&&sale.demandUnits>=5){
        deal={from:{star,site},to:other,ly,good:g,price:sale.sell,units:Math.min(g.stock,sale.demandUnits,sale.affordableUnits)};
        break;
      }
    }
    if(deal)break;
  }
  if(deal)break;
  offers.push({star,site,point,market});
}
assert.ok(deal);
for(const {ship,hull} of ships){
  let s=Object.assign(structuredClone(pilot),structuredClone(ship),{credits:100000});
  const fit=M.stats(s);
  assert.ok(fit.range>=deal.ly,hull.id);
  const quantity=Math.min(deal.units,L.roomFor(s,'g'+deal.good.id));
  const starting=s.credits;
  for(const [side,{site,star}] of [['buy',deal.from],['sell',deal.to]]){
    s.location=star.id;s.surveyed=[star.id];s.portDock=site.id;
    const r=P.act(s,star,{type:'port-trade',site:site.id,side,quantity,goods:deal.good.id},{},now);
    assert.ok(r.state,hull.id+' '+r.error);
    s=r.state;
  }
  assert.equal(s.credits-starting,quantity*(deal.price-deal.good.buy));
  assert.ok(s.credits-starting>P.fuelCharge(F.jumpFuel(s,deal.ly)));
}
if(process.argv.includes('--report')){
  console.log(deal.from.site.name,'to',deal.to.site.name,deal.ly.toFixed(1),deal.good.name,deal.units,deal.good.buy,deal.price,'fuel',P.fuelCharge(F.jumpFuel(pilot,deal.ly)));
  console.log('Hull | empty speed | full speed | units/min | launch | range | wins | losses');
}
if(process.argv.includes('--report'))for(const s of ships){
  console.log(s.hull.id,s.craft.top.toFixed(0),s.loaded.top.toFixed(0),s.rate.toFixed(2),s.launch[0]?.toFixed(2)||'-',s.craft.weapons[0].gun.range,s.wins,s.losses);
}
console.log(count+' stock bow-on trials, '+ties+' draws. Mining, route and launch curves passed.');
