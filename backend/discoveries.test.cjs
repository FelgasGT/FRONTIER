'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine.js'),ports=require('../game/ports.js')(F);
const D=require('../game/discoveries.js')(F,ports,require('../game/comets.js'));
function pilot(){
  const s=F.create();F.logistics.init(s);F.modules.sync(s);
  s.cargo.materials[0]=3;
  s.home={system:s.location,planet:'Test',buildings:{lab:1}};
  s.layout.grid.push({kind:'passenger',tier:0,at:0},{kind:'survey',tier:2,at:32});
  return s;
}
function play(id,actions){
  let s=pilot();
  if(id==='mirror')s.mirrorMission={system:s.location,previous:'0:0:1',stage:0};
  else D.begin(s,id,'Viridian I');
  for(const action of actions.split(' ')){
    if(action==='fly'){
      for(let i=0;i<3;i++)D.observe({location:'previous'},s,{type:'jump'},{},()=>1);
      continue;
    }
    const t=D.describe(s,id);
    s.location=t.target||s.location;
    s.surveyed=[s.location];
    s.home.docked=['analyse','archive'].includes(action);
    s.portDock=action==='transfer'?'test':null;
    const cmd={id,step:D.entry(s,id).step,action,family:'Veridian',lock:true};
    const result=D.act(s,cmd);
    assert.ok(result.state,id+' '+action+' '+result.error);
    s=JSON.parse(JSON.stringify(result.state));
    assert.ok(D.act(s,cmd).error,'no replay');
    assert.equal(ports.freightUsed(s),1+Number(Boolean(s.discoveries[id].load)));
    assert.equal(F.peopleAboard(s),1+(s.cargo.rescued||0));
  }
  assert.ok(D.entry(s,id).done);
  assert.equal(ports.freightUsed(s),1); // The pilot still carries alloy.
  assert.equal(F.peopleAboard(s),1);
  return s;
}
for(const ending of ['burn','sell','take release','take contain'])play('convoy','record inspect '+ending);
assert.equal(play('garden','sample analyse dust publish').discoveries.garden.family,'Veridian');
for(const ending of ['refuse','accept archive'])play('mirror','trace compare call '+ending);
for(const ending of ['home transfer','isolate transfer','research transfer','keep'])play('passenger','board fly log air talk '+ending);
for(const ending of ['light answer','quiet mute'])play('lighthouse','beacon keeper visit '+ending);
for(const ending of ['feed pulse warn','deny pulse bury'])play('hunger','silence ghost '+ending);
for(const id of D.whispers)play(id,'listen');
const s=pilot();
D.observe({location:'prev'},s,{type:'jump'},{},()=>0);
assert.ok(s.discoveries.knock);
D.begin(s,'convoy');
s.layout.grid=s.layout.grid.filter(x=>x.kind!=='survey');
assert.match(D.act(s,{id:'convoy',step:0,action:'record',lock:true}).error,/Prospector/);
assert.ok(D.act(s,{id:'convoy',step:0,action:'sell'}).error);
console.log('Discovery checks passed');
