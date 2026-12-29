'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js'),ports=require('../game/ports.js')(F);
const R=require('../game/receiver.js')(F,ports);
const save=s=>JSON.parse(JSON.stringify(s));
function mark(s,pick,extra={}){
  return R.act(s,{type:'receiver',op:'parallax',target:pick.id,source:pick.source,
    effect:pick.effect,from:R.previous(s),...extra});
}
function ok(r){assert.ok(r.state,r.error);return save(r.state);}
const decide=(s,action)=>R.act(s,{type:'receiver',op:'decide',kind:'closing',action});

for(const kind of ['lens','closing']){
  // Both lab sites use real coordinates. With an upgraded array a rogue is in
  // range as well, so each reading must remain available in either order.
  const s=R.parallaxLab(3,kind);
  const pick=R.parallax(s,'effect'),rogue=R.parallax(s,'rogue');
  assert.equal(pick.effect,kind);
  assert.ok(rogue&&rogue.id!==pick.id);
  assert.deepEqual(R.parallax(save(s),'effect'),pick);
  assert.deepEqual(R.parallax(ok(mark(s,rogue)),'effect'),pick);
  assert.ok(mark(s,pick,{effect:kind==='lens'?'closing':'lens'}).error);
  assert.ok(mark(s,pick,{source:(pick.source+1)%7}).error);
  assert.ok(mark(s,pick,{from:s.location}).error);
  assert.ok(mark({...s,interstice:{target:s.location}},pick).error);
  const after=ok(mark(s,pick));
  assert.deepEqual(after.deepScans,s.deepScans);
  assert.deepEqual(R.parallax(after,'rogue'),rogue);
  assert.equal(R.parallax(after,'effect'),null);
  assert.deepEqual(R.parallax(s,'effect'),pick);
  assert.equal(after.fuel,s.fuel);
  assert.ok(mark(after,pick).error);
  if(kind==='lens'){
    assert.equal(after.radio.journal[0].kind,'lens');
    assert.equal(ports.wallet(after),ports.wallet(s));
    assert.equal(after.fieldReports.at(-1).value,R.sweepKinds.lens.pay);
  }else{
    assert.equal(ports.wallet(after),ports.wallet(s));
    let flight=after;
    R.observe(after,flight,{type:'receiver'});
    assert.equal(flight.radio.stories.closing.jumps,0);
    for(let i=1;i<=3;i++){
      assert.ok(decide(flight,'listen').error);
      const last=flight.radio.stories.closing.ly;
      flight=save(R.travel(flight,'0:0:'+i));
      const q=flight.radio.stories.closing;
      assert.equal(q.jumps,i);
      assert.ok(q.ly<last);
    }
    assert.equal(flight.radio.stories.closing.stage,'alongside');
    for(const action of ['listen','silence']){
      const resolved=ok(decide(flight,action));
      assert.equal(resolved.radio.stories.closing.done,true);
      assert.equal(ports.wallet(resolved),ports.wallet(s));
      assert.equal(resolved.fieldReports?.at(-1)?.value??0,action==='listen'?R.sweepKinds.closing.pay:0);
      assert.ok(decide(resolved,'listen').error);
      assert.equal(R.parallax({...s,radio:resolved.radio},'effect'),null);
    }
  }
}
console.log('Parallax passed · invisible lens, three-jump pursuit, active rogue and pilot isolation.');
