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
  // Original names still key existing saves and contacts, even where a field
  // used to occupy a planet's new number.
  const {s,star}=fixture('0:0:423:2');
  const snapshot=structuredClone(star);
  const names=star.planets.map(p=>F.orbitalName(star,p.name));
  assert.deepEqual(names,['N423-3 I','N423-3 DF-1','N423-3 II','N423-3 III','N423-3 AB-1']);
  const moon=star.planets[3].moons[0];
  assert.equal(F.orbitalName(star,moon.name,'Renamed'),'Renamed III-a');
  assert.equal(F.orbitalNameAt(s,star.id,moon.name),'N423-3 III-a');
  assert.equal(F.orbitalName(star,'Outer orbit'),'Outer orbit');
  s.faintScans=[star.id];
  const contacts=collect(s,star);
  for(const index of [1,4]){
    const row=contacts.find(r=>r.bodyKey==='body-'+index);
    assert.equal(row.site,star.planets[index].name);
    assert.equal(F.orbitalName(star,row.site),names[index]);
  }
  assert.deepEqual(star,snapshot);
  const drift=fixture('0:0:285:10').star;
  assert.deepEqual(drift.planets.map(p=>F.orbitalName(drift,p.name)),[1,2,3,4].map(n=>'Wreck Drift DF-'+n));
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
  const {track}=require('../game/contact-view')(F);
  const orbit=row=>track(star.id,row,()=>300,.5);
  const covered=orbit(masked.find(r=>r.id==='faint')),resolved=orbit(revealed.find(r=>r.id===extra.id));
  assert.deepEqual(covered.at(80),resolved.at(80));
  assert.ok(2*Math.PI/covered.rate>=560);
  assert.ok(revealed.find(r=>r.id===rescue.id).pending);
  const rogue={...star,type:'Rogue system',encounter:'Raiders'};
  assert.ok(collect(s,rogue).some(r=>r.id==='maw'));
  assert.ok(collect(s,rogue).some(r=>r.id==='patrol'));
  assert.ok(!collect({...s,mawSlain:[star.id],victories:[star.id]},rogue).some(r=>['maw','patrol'].includes(r.id)));
}

function investigate(s,signal){
  return F.act(s,{type:'investigate',target:signal.id,proof:String(F.signalPuzzle(s.seed,signal).answer)});
}

// Wreck Drift has four real clusters. Keep its saved beacon and cache intact.
{
  const {s,star}=fixture('0:0:285:10');
  const saved=structuredClone(star);
  const sites=F.systemSignals(s.seed,star);
  assert.deepEqual(star,saved);
  assert.deepEqual(star.signals.map(t=>t.id),[star.id+'/site1',star.id+'/site3']);
  assert.deepEqual(F.systemSignals(s.seed,{...star,signals:sites}),sites);
  assert.deepEqual(sites.map(t=>t.kind),['beacon','cache','wreck','rescue']);
  const rows=collect(s,star);
  assert.equal(rows.filter(t=>t.area==='field').length,3);
  assert.equal(forBody(rows,'body-0')[0].name,'Drifting wreck');
  assert.equal(forBody(rows,'body-2')[0].kind,'rescue');
  assert.equal(forBody(rows,'body-3')[0].name,'Salvage cache');
  const wreck=sites.find(t=>t.kind==='wreck');
  assert.match(investigate({...s,surveyed:[]},wreck).error,/system scan/);
  assert.ok(F.act(s,{type:'investigate',target:wreck.id,proof:'invalid'}).error);
  const result=investigate(s,wreck);
  assert.ifError(result.error);
  assert.ok(result.state.investigated.includes(wreck.id));
  assert.ok(!collect(result.state,star).some(t=>t.id===wreck.id));
  assert.ok(investigate(result.state,wreck).error);
  assert.equal(forBody(collect({...s,investigated:[star.id+'/site3']},star),'body-3').length,0);
  // A generic yield or circumstellar disk does not count as a field body.
  const empty={...star,disk:'debris',planets:[],signals:[]};
  assert.deepEqual(F.systemSignals(s.seed,empty),[]);
}

{
  const {s,star}=fixture('0:0:7:4');
  const beacon=F.systemSignals(s.seed,star).find(t=>t.kind==='beacon'&&t.id.includes('/field-'));
  assert.ok(!star.signals.some(F.faintSignal));
  assert.ok(collect(s,star).some(t=>t.id==='faint'));
  assert.deepEqual(forBody(collect(s,star),'body-3'),[]);
  assert.match(investigate(s,beacon).error,/faint/);
  const scan=F.act(s,{type:'faint',frequency:F.spectrum(s,s.location,'faint').center});
  assert.ifError(scan.error);
  assert.equal(forBody(collect(scan.state,star),'body-3')[0].id,beacon.id);
  assert.ifError(investigate(scan.state,beacon).error);
}

{
  const {s,star}=fixture('0:0:5:2');
  const capsule=forBody(collect(s,star),'body-1')[0];
  const pending=investigate(s,capsule);
  assert.ifError(pending.error);
  assert.equal(pending.state.rescueOffers[capsule.id].site,capsule.site);
  assert.ok(forBody(collect(pending.state,star),'body-1')[0].pending);
  const leave=F.act(pending.state,{type:'rescue-choice',target:'leave|'+capsule.id});
  assert.ifError(leave.error);
  assert.deepEqual(forBody(collect(leave.state,star),'body-1'),[]);
}

{
  const {s,star}=fixture('0:0:297214:0');
  assert.deepEqual(F.filterHumanSignals(s.seed,star,[{kind:'wreck'}]),[]);
  const rows=collect(s,star).filter(r=>r.area==='field');
  assert.ok(rows.some(t=>t.kind==='dust'));
  assert.deepEqual(F.filterHumanSignals(s.seed,star,rows),rows);
}

// K179975-6 originally dropped the pilot back into orbit with no clear next action.
{
  const {s,star}=fixture('0:0:179975:5');
  assert.equal(collect(s,star).filter(r=>r.kind==='faint').length,1);
  const scan=F.act(s,{type:'faint',frequency:F.spectrum(s,s.location,'faint').center});
  assert.ifError(scan.error);
  const found=collect(scan.state,star).filter(F.faintSignal);
  assert.equal(found.length,1);
  assert.equal(found[0].kind,'beacon');
  assert.equal(F.orbitalName(star,found[0].site),'K179975-6 AB-1');
  assert.equal(found[0].action,'Decode beacon');
}

// After isolation every generated site has exactly one contact, on its own host.
const seed=F.create().seed;
for(let cell=1;cell<=24;cell++){
  for(const record of F.catalog(seed,0,0,cell).slice(-3)){
    const {s,star}=fixture(record.id);
    s.faintScans.push(star.id);
    const rows=collect(s,star);
    assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
    assert.deepEqual(rows.filter(r=>r.source==='local').map(r=>r.id),F.systemSignals(s.seed,star).map(t=>t.id));
    for(const row of rows.filter(r=>r.bodyKey)){
      const [kind,p,m]=row.bodyKey.split('-');
      const parent=star.planets[p];
      assert.equal(row.site,kind==='moon'?parent.moons[m].name:parent.name);
    }
  }
}
console.log('System contacts, field encounters, signal isolation and host links passed.');
