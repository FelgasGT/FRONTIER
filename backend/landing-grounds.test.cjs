'use strict';
// Landings show the ground of the world they are on, whatever the settlement there is.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const F=require('../game/engine.js');
const game=__dirname+'/../game/';
const env=vm.createContext({Image:class{},FrontierPortComms:{representative:()=>null}});
vm.runInContext(fs.readFileSync(game+'landing.js','utf8')+';globalThis.Landing=FrontierLanding;',env);
const {Landing}=env,{groundOf,courseAt,homeCourse}=Landing;

// Every world and moon that can hold a settlement has a ground, and its picture is there.
const settled=[...F.bodyTypes.filter(F.landableBody),...F.moonTypes];
assert.ok(settled.length>=20);
for(const world of settled){
  assert.ok(Landing.worlds.includes(world),world+' has no landing ground');
  const ground=groundOf({world});
  assert.ok(ground.art||ground.cell>=0&&ground.cell<4,world);
  if(ground.art)assert.ok(fs.existsSync(game+'outpost/terrain-'+ground.art+'.webp'),ground.art);
  assert.match(ground.shade,/^#[0-9a-f]{8}$/,world);
  assert.match(ground.soil,/^#[0-9a-f]{6}$/,world);
  if(ground.tint)assert.match(ground.tint,/^#[0-9a-f]{8}$/,world);
  for(const color of [ground.dust,...ground.rock]){
    const parts=/^rgb\((\d+),(\d+),(\d+)\)$/.exec(color);
    assert.ok(parts&&parts.slice(1).every(n=>n<=255),world+' '+color);
  }
}
const art=course=>groundOf(course).art??groundOf(course).cell;

// A settlement takes the ground of its own planet or moon.
const system={id:'0:0:9',planets:[
  {name:'Test I',type:'Volcanic / Magma',moons:[{name:'Test I a',type:'Ice moon'}]},
  {name:'Test II',type:'Ocean world'},{name:'Test III',type:'Gas giant',moons:[{name:'Test III a',type:'Volcanic moon'}]}]};
const site=(subtype,body,extra)=>({id:'0:0:9/'+subtype+'/'+body,name:'Test',subtype,category:F.siteDefinitions[subtype][1],body,...extra});
assert.equal(art(courseAt(site('strip_mine','Test I'),system)),'volcanic');
assert.equal(art(courseAt(site('agri_world','Test I'),system)),'volcanic');
assert.equal(groundOf(courseAt(site('research_dome','Test II'),system)).sea,true);
assert.equal(art(courseAt(site('lunar_settlement','Test I a'),system)),3);
assert.equal(art(courseAt(site('lunar_refinery','Test III a'),system)),'volcanic');
// Extractors at a gas giant and practice pads fall back on what suits the settlement.
assert.equal(art(courseAt(site('cryo_refinery','Test III'),system)),3);
const practice={id:'practice',planets:[]};
assert.deepEqual(['strip_mine','agri_world','cryo_refinery','lunar_settlement'].map(kind=>art(courseAt(site(kind,undefined),practice))),[1,2,3,0]);

// A homebase keeps the ground it was founded on, greens as the base does, and stands on land once its sea is reclaimed.
const home=(world,stage=0,water=false,now=world)=>homeCourse(system,'Test I',now,{world:now,site:{water},v2:{originalWorld:world,tfStage:stage}});
assert.equal(art(homeCourse(system,'Test I','Desert',{site:{water:false}})),'desert');
assert.equal(art(homeCourse(system,'Test I','Desert',{site:undefined})),'desert');
assert.equal(art(home('Volcanic / Magma')),'volcanic');
assert.equal(art(home('Volcanic / Magma',4,false,'Earthlike world')),'volcanic');
assert.deepEqual([0,1,2,3,4].map(stage=>home('Desert',stage).green),[0,.22,.48,.76,.94]);
assert.equal(groundOf(home('Ocean world',1,true)).sea,true);
assert.equal(groundOf(home('Ocean world',2,true)).sea,undefined);
assert.equal(art(home('Earthlike world')),2);
assert.equal(groundOf(home('Earthlike world',0,true)).sea,true);
assert.notEqual(groundOf(home('Ammonia terrestrial world',0,true)).tint,groundOf(home('Earthlike world',0,true)).tint);

// The ground never moves the pad: ships already parked at a homebase were saved against it.
for(const world of ['Rocky','Desert','Ocean world','Ice world','Volcanic / Magma'])
  for(const stage of [0,2,4])assert.deepEqual(home(world,stage).pad,homeCourse(system,'Test I',world).pad,world);
console.log('landing grounds: ok');
