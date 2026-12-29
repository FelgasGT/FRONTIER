'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js'),P=require('../game/ports.js')(F);
const pilot=F.create(),T=P.traffic,chart=F.chart(pilot.seed,0,0),star=chart[0];
const site=P.sites(pilot.seed,star)[0];
const hub=T.lanes(pilot.seed,star);
assert.ok(hub.inbound&&hub.outbound);
assert.equal(T.lanes(pilot.seed,hub.inbound.from.record).outbound,hub.inbound);
assert.equal(T.lanes(pilot.seed,hub.outbound.to.record).inbound,hub.outbound);
assert.equal(T.lanes(pilot.seed,chart.find(s=>!P.sites(pilot.seed,s).length)),null);
assert.equal(T.lanes(pilot.seed,{id:'in-between'}),null);
for(const endpoint of chart){
  const links=T.lanes(pilot.seed,endpoint);
  if(!links)continue;
  assert.notEqual(links.inbound.from.record.id,endpoint.id);
  assert.ok(P.sites(pilot.seed,endpoint).some(p=>p.id===links.inbound.to.site.id));
}
const lane=hub.inbound,t0=lane.offset+lane.period*5000;
const voyage=phase=>T.journey(lane,t0+(phase-.6)*lane.period,{});
assert.equal(voyage(.15).place,'from');
assert.equal(voyage(.28).place,'transit');
assert.equal(voyage(.43).place,'to');
assert.equal(voyage(.85).place,'transit');
assert.equal(voyage(.95).place,'from');

// Use a real local shortage. Aid has to arrive to change stock. A diverted
// ship never unloads and a player sale resets the accounting boundary.
let delivered=false,diverted=false;
for(let epoch=41000;epoch<41150&&!(delivered&&diverted);epoch++){
  const start=epoch*43200000,shock=P.situation(star,site,start,{});
  if(!shock.cargo)continue;
  const read=(now,ledger={})=>P.market(pilot,star,site,ledger,now)[+shock.cargo];
  const item=read(start),eta=item.convoy?.next;
  if(!eta)continue;
  assert.equal(P.report(pilot,star,site,{},start).relief.convoy.code,lane.code);
  for(let n=0;n<3;n++){
    const when=eta+n*1800000,job=T.journey(lane,when,{});
    assert.ok(job.aid);
    assert.equal(job.cargo.id,shock.cargo);
    const before=read(when-1),after=read(when);
    if(job.diverted){
      assert.equal(after.stock,before.stock);
      assert.ok(job.raided);
      diverted=true;
    }else{
      assert.equal(after.stock,Math.min(before.target,before.stock+1));
      assert.ok(after.sell<=before.sell);
      delivered=true;
    }
    const ledger={[shock.cargo]:{stock:after.stock+1,at:when}};
    assert.equal(read(when+1,ledger).stock,after.stock+1);
    assert.equal(read(when).stock,after.stock);
  }
}
assert.ok(delivered&&diverted);
console.log('Civilian routes, port arrivals, diverted shipments and relief prices passed.');
