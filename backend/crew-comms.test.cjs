'use strict';
const assert=require('node:assert/strict');
const F=require('../game/engine'),C=require('../game/crew')(F);
const W=require('../game/watch')(F,C,require('../game/deckplans'));
const {channel,reply}=require('../game/crew-comms')(C);
const member=(id,role)=>({kind:'crew',id,nick:id,face:43,role,level:2});
const eng=member('Wrench','engineer'),explorer=member('Sparrow','explorer');
const s=F.create();
F.logistics.init(s);
s.crew={members:[eng,explorer]};
const ready=()=>channel(()=>0);
const radio=ready();
const before=structuredClone(s);
const reading=radio(s,'rockScan',{material:'Cobalt'},0);
assert.equal(reading.id,explorer.id);
assert.equal(reading.portrait,C.portrait(explorer));
assert.match(reading.text,/Cobalt/);
assert.equal(radio(s,'mining',{},6000),undefined,'routine cooldown');
const damage=radio(s,'damage',{side:'port'},7000);
assert.ok(damage.urgent);
assert.match(damage.text,/port/);
assert.equal(damage.id,eng.id);
assert.equal(radio(s,'damage',{},14000),undefined,'avoid repeated hits');
assert.ok(radio(s,'damage',{critical:true},15000).urgent);
assert.equal(radio(s,'rockScan',{},52000),undefined,'repeat scan cooldown');
assert.ok(radio(s,'rockScan',{},63000));
assert.deepEqual(s,before,'no changes to crew or game state');
assert.equal(channel(()=>.98)(s,'scan'),undefined,'routine events can pass quietly');

const vacant={...s,crew:{members:[]}};
assert.equal(ready()(vacant,'damage'),undefined);
const trial={...vacant,shipWatch:{testHands:[explorer]},debugMode:true};
assert.equal(ready()(trial,'survey').name,explorer.nick);
assert.equal(ready()({...trial,debugMode:false},'survey'),undefined);
const off={...eng,injury:{serious:true,until:Date.now()+60000}};
const crew={members:[off,{...eng,kind:'merc'},member('Bolt','gunner'),explorer,eng]};
assert.equal(ready()({...s,hull:0,crew},'shieldDown'),undefined,'injured, mercenary and ashore excluded');
assert.equal(ready()(s,'launch'),undefined,'no flight chief');
const roles={pilot:'escape',gunner:'kill',medic:'damage',quartermaster:'ore',flight_chief:'launch',
  tactician:'combat',explorer:'faint',engineer:'hot'};
for(const [role,key] of Object.entries(roles)){
  const m=member(role,role);
  const msg=ready()({...s,crew:{members:[m]}},key,{material:'Titanium'});
  assert.equal(msg.role,C.ROLES[role].name);
  assert.ok(msg.text&&!msg.text.includes('{'));
}
const rotating=ready();
assert.equal(rotating(s,'scan',{},0).id,eng.id);
assert.equal(rotating(s,'scan',{},61000).id,explorer.id);
W.observe({...s,location:'different'},s,{type:'jump'},{},()=>0,125000);
const logged=ready()(s,'jump',s.shipWatch.speech);
assert.equal(logged.name+' · '+logged.text,s.shipWatch.last);
assert.equal(ready()(vacant,'jump',s.shipWatch.speech),undefined);
// Both scripted arrivals must cut through ongoing traffic. A lone crew
// member gets a usable line, never an address to a nonexistent colleague.
for(const key of ['mirror','between']){
  const pick=ready();
  assert.ok(pick(s,'survey',{},1000));
  const first=pick(s,key,{},1100);
  assert.ok(first.uncanny);
  assert.equal(first.id,eng.id);
  const partner=reply(s,first);
  assert.equal(partner.id,explorer.id);
  assert.equal(partner.portrait,C.portrait(explorer));
  assert.equal(reply(vacant,first),undefined);
  assert.equal(reply({...s,crew:{members:[off,explorer]}},first),undefined);
  assert.equal(ready()(vacant,key),undefined);
  for(const role of Object.keys(C.ROLES)){
    const solo=member('Only',role);
    const run=channel(()=>.99);
    for(let i=0;i<3;i++){
      const call=run({...s,crew:{members:[solo]}},key);
      assert.equal(call.id,solo.id);
      assert.ok(!call.reply&&!call.text.includes('{'));
    }
  }
}
for(const key of ['ruins','scar','echo','dust','lattice','parallax']){
  const run=ready();
  assert.ok(run(s,key,{},0).uncanny);
  assert.equal(run(s,key,{},1000),undefined,'opening an object twice stays quiet');
}
assert.equal(ready()(trial,'casual'),undefined);
const manual=ready();
assert.ok(manual(s,'scan',{},0));
assert.equal(manual(s,'casual',{},100),undefined);
const preview=manual(s,'casual',{preview:true},100);
assert.equal(reply(s,preview).id,explorer.id);
assert.notEqual(manual(s,'casual',{preview:true},101).text,preview.text);
assert.equal(manual(s,'casual',{},200),undefined,'manual preview leaves normal cooldown in place');
assert.equal(manual(vacant,'casual',{preview:true},300),undefined);
for(let i=0;i<15;i++){
  const solo=manual(trial,'casual',{preview:true},400+i);
  assert.equal(solo.id,explorer.id);
  assert.ok(!solo.reply&&!solo.text.includes('{other}'));
}
const chat=ready(),heard=new Set();
for(let i=0;i<10;i++){
  const first=chat(s,'casual',{},i*160000);
  const second=reply(s,first);
  assert.notEqual(first.id,second.id);
  assert.ok(!first.text.includes('{')&&!second.text.includes('{'));
  heard.add(first.text);
}
assert.equal(heard.size,10);
const interrupt=ready();
assert.ok(interrupt(s,'casual',{},0));
assert.ok(interrupt(s,'damage',{critical:true},100).urgent);
console.log('Crew comms, duty checks, anomaly reactions, exchanges, cooldowns and jump log passed.');
