'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js'),P=require('../game/ports.js')(F);
const O=require('../game/operations.js')(F,P);
const s=F.create(),watch=43200000,now=41000*watch;
F.logistics.init(s);F.modules.sync(s);s.hullHP=40;
const records=F.visibleCatalog(s,F.mainBubble,490,[],F.catalog,0,()=>true);
const seen=new Set();
let star;
for(const r of records){
  const pos=F.worldPoint(r),dist=F.distance(pos,F.mainBubble),line=F.frontLine(pos.y);
  assert.ok(line.half>=40&&line.half<=75);
  const station=F.publicStation(s.seed,r);
  if(!station)continue;
  const report=P.situation(r,station,now);
  if(dist<120){
    assert.equal(station.ownerFaction,'independent');
    assert.equal(report.conflict,false);
    seen.add('haven');
  }else if(F.random('port-control-v1/'+r.id)>=.9){
    assert.equal(station.ownerFaction,'independent');
    assert.equal(report.conflict,false);
    seen.add('independent');
  }else{
    assert.equal(station.ownerFaction,pos.x<line.x?'vane_krupp':'freehold');
    assert.equal(report.conflict,Math.abs(pos.x-line.x)<=line.half);
    seen.add(station.ownerFaction);
    if(!star&&report.conflict&&station.ownerFaction==='freehold')star=F.generateSystem(s.seed,r);
  }
  if(seen.size===4&&star)break;
}
assert.ok(star&&seen.size===4);
const site=P.sites(s.seed,star)[0];
assert.equal(site.systemOwner,'freehold');
s.location=star.id;s.surveyed=[star.id];s.warFront={};
let pilot=s,ledger={};
const fresh=()=>({...structuredClone(s),warFront:structuredClone(pilot.warFront)});
const battle=(actor,side,at)=>{
  const launch=O.act(actor,star,ledger,{type:'front-start',side},at);
  assert.ok(launch.state,launch.error);
  const result=O.act(launch.state,star,ledger,{type:'front-end',outcome:'win',hp:40},at+12000);
  assert.ok(result.state,result.error);
  ledger=result.ledger;return result.state;
};
const before=P.market(s,star,site,{},now);
const line=F.frontLine(F.worldPoint(star).y);
pilot=battle(s,0,now);
assert.equal(pilot.warFront.revision,1);
assert.ok(O.act(pilot,star,ledger,{type:'front-start',side:0},now+30000).error);
pilot=battle(fresh(),0,now+watch);
assert.deepEqual(pilot.warFront.records[star.id].scores,[2,0]);
const rogue=battle(fresh(),2,now+watch);
assert.deepEqual(rogue.warFront.records[star.id].scores,[0,0]);
assert.ok(!rogue.warFront.control);
pilot=battle(pilot,0,now+2*watch);
assert.deepEqual(pilot.warFront.records[star.id].scores,[3,0]);
const newPilot=fresh(),front=newPilot.warFront;
const ports=P.sites(s.seed,star,front);
assert.equal(front.control[star.id],'vane_krupp');
assert.ok(ports.every(port=>port.systemOwner==='vane_krupp'&&port.ownerFaction==='vane_krupp'));
assert.ok(F.frontLine(F.worldPoint(star).y,front).x>line.x);
const report=P.report(newPilot,star,ports[0],ledger,now+2*watch+30000);
assert.equal(report.winner,0);
assert.equal(report.conflict,false);
assert.ok(O.act(newPilot,star,ledger,{type:'front-start',side:1},now+2*watch+30000).error);
const after=P.market(newPilot,star,ports[0],{},now+2*watch+30000);
assert.ok(after[20].buy<before[20].buy);
assert.equal(P.report(newPilot,star,ports[0],ledger,now+3*watch).winner,-1);
for(let i=0;i<30;i++)P.applyBattle(front,star,[0,3],41003+i);
assert.ok(F.frontLine(F.worldPoint(star).y,front).x>=line.x-250);
assert.equal(P.sites(s.seed,star,front)[0].ownerFaction,'freehold');
console.log('Territory checks passed',star.name);
