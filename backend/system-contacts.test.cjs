'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine');
const {collect,forBody}=require('../game/system-contacts')(F);

function fixture(id){
  const s=F.logistics.init(F.create());
  s.location=id;
  s.cell=F.address(id).cell;
  s.surveyed=[id];
  s.faintScans=[];
  return {s,star:F.generateSystem(s.seed,F.recordAt(s.seed,id))};
}

{
  const {s,star}=fixture('0:0:4:9');
  const extras={
    discoveries:[{id:'clue-garden',site:star.planets[0].name},{id:'clue-knock',site:'Aboard ship',area:'ship'}],
    front:[{id:'front',kind:'front',name:'Relief convoy',site:'Trade belt'}],
    wreck:{hull:2,name:'Silent hull',log:[]},observer:true
  };
  for(const settings of [{surveyed:[]},{location:'0:0:1'},{interstice:{}}])
    assert.deepEqual(collect({...s,...settings},star,extras),[]);
  const rows=collect(s,star,extras);
  const moon=star.signals.find(t=>t.id.includes('moon-bio'));
  assert.equal(forBody(rows,'moon-6-0')[0].id,moon.id);
  assert.equal(forBody(rows,'body-6')[0].id,moon.id);
  assert.equal(rows.find(r=>r.id===moon.id).area,'moon');
  assert.equal(rows.find(r=>r.id==='clue-knock').area,'ship');
  for(const id of ['front','derelict','observer'])assert.equal(rows.find(r=>r.id===id).area,'space');
  assert.equal(forBody(rows,'body-0').length,2);
  s.investigated=[star.signals[0].id,moon.id];
  const remaining=collect(s,star,extras);
  assert.deepEqual(forBody(remaining,'body-0').map(r=>r.id),['clue-garden']);
  assert.deepEqual(forBody(remaining,'body-6'),[]);
  assert.deepEqual(collect({...s,battle:{enemy:'Raiders'}},star,extras).map(r=>r.id),['patrol']);
}

{
  const {s,star}=fixture('0:0:1');
  const beacon=star.signals.find(t=>t.kind==='beacon');
  const rescue=star.signals.find(t=>t.kind==='rescue');
  const extra={...beacon,id:'second',kind:'echo',site:'Deep-system signal'};
  const system={...star,signals:star.signals.concat(extra)};
  const masked=collect(s,system);
  assert.equal(masked.filter(r=>r.id==='faint').length,1);
  assert.ok(!masked.some(r=>r.id===beacon.id||r.id===extra.id));
  assert.equal(forBody(masked,'body-0').length,0);
  assert.equal(masked.find(r=>r.name==='Drifting wreck').area,'space');
  assert.equal(masked.find(r=>r.name==='Crashed ship').area,'planet');
  s.faintScans.push(star.id);
  s.rescueOffers={[rescue.id]:{id:rescue.id,people:1}};
  const revealed=collect(s,system);
  assert.ok(!revealed.some(r=>r.id==='faint'));
  assert.equal(forBody(revealed,'body-0')[0].id,beacon.id);
  assert.equal(revealed.find(r=>r.id===extra.id).area,'space');
  assert.ok(revealed.find(r=>r.id===rescue.id).pending);
  const rogue={...star,type:'Rogue system',encounter:'Raiders'};
  assert.ok(collect(s,rogue).some(r=>r.id==='maw'));
  assert.ok(collect(s,rogue).some(r=>r.id==='patrol'));
  assert.ok(!collect({...s,mawSlain:[star.id],victories:[star.id]},rogue).some(r=>['maw','patrol'].includes(r.id)));
}

// After isolation every generated site has exactly one contact, on its own host.
const seed=F.create().seed;
for(let cell=1;cell<=24;cell++){
  for(const record of F.catalog(seed,0,0,cell).slice(-3)){
    const {s,star}=fixture(record.id);
    s.faintScans.push(star.id);
    const rows=collect(s,star);
    assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
    assert.deepEqual(rows.filter(r=>r.source==='local').map(r=>r.id),star.signals.map(t=>t.id));
    for(const row of rows.filter(r=>r.bodyKey)){
      const [kind,p,m]=row.bodyKey.split('-');
      const parent=star.planets[p];
      assert.equal(row.site,kind==='moon'?parent.moons[m].name:parent.name);
    }
  }
}
console.log('System contacts, signal isolation and host links passed.');
