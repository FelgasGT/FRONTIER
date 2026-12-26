'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const F=require('../game/engine'),C=require('../game/crew')(F);
const source=name=>fs.readFileSync(require.resolve('../game/'+name),'utf8');
let stored,change;
const env=vm.createContext({
  Frontier:F,FrontierCrew:C,FrontierExtraction:require('../game/extraction'),F,
  document:{addEventListener(key,fn){if(key==='change')change=fn;},querySelectorAll:()=>[]},
  localStorage:{getItem:()=>stored,setItem:(key,value)=>{stored=value;}}
});
vm.runInContext(source('hull-geometry'),env);
vm.runInContext(source('shipview'),env);
const marker='  return { open, close, partyFight,';
vm.runInContext(source('combat').replace(marker,`
  sfx=image=spark=boom=()=>{};
  globalThis.test={orderControl,priorityTarget,artPoint,markTarget,fireWeapons,moveShots,moveMissiles,launch,beamWeapon,
    begin(s){
      const p=playerCraft(s,false,false);
      g={player:p,autofire:false,bonus:crewBonus(s),pointer:{sx:0,sy:0},shots:[],particles:[],missiles:[],rocks:[],props:[],
         t:1,hostiles:[],aim:{x:0,y:-250},texts:[],w:1000,h:1000};
      p.ammo=p.ammoMax;
      for(const w of p.weapons)w.cooldown=0;
      return g;
    }
  };
`+marker),env);
const t=env.test;
const s=F.logistics.newShip('test',4);
s.layout.weapons=[0,1];
s.layout.largeWeapons=[null,1];
C.commission(s);
let g=t.begin(s);
const issue=(i,value)=>change({target:{value,dataset:{gunOrder:g.player.weapons[i].key}}});
issue(0,'fighters');issue(1,'capitals');issue(2,'marked');
assert.match(t.orderControl(s,C.gunMounts(s)[2]),/value="marked" selected/);
g=t.begin(s);
const p=g.player, [left,right,beam]=p.weapons;
const enemy=(role,x,y)=>({hull:50,role,x,y,vx:0,vy:0,L:80,name:role,side:'enemy'});
const scout=enemy('scout',-200,-80),capital=enemy('carrier',200,-80),frigate=enemy('frigate',0,0);
g.hostiles=[frigate,scout,capital];
assert.equal(t.priorityTarget(left,p,900,frigate),scout);
assert.equal(t.priorityTarget(right,p,900,frigate),capital);
assert.equal(t.priorityTarget(left,p,270,frigate),frigate,'outside range falls back to default');
g.pointer={sx:500,sy:500};
t.markTarget();
assert.equal(g.marked,frigate);
assert.equal(t.priorityTarget(beam,p,900,capital),frigate);
frigate.hull=0;
assert.equal(t.priorityTarget(beam,p,900,capital),capital,'lost mark falls back');
g.hostiles=[scout,capital];p.weapons=[left,right];
for(let i=0;i<8;i++)t.fireWeapons(p,scout,1/30);
assert.equal(g.shots.length,2);
assert.ok(g.shots.find(x=>x.wi===0).vx<0 && g.shots.find(x=>x.wi===1).vx>0);
issue(0,'2');
assert.equal(left.auto,false);assert.equal(left.group,2);

// Incoming ordnance must actually be hit. A miss or friendly launch survives.
const incoming=(x,y)=>({owner:'enemy',x,y,vx:0,vy:200,speed:200,a:Math.PI/2,life:5,ordnance:true});
g=t.begin(s);
const ship=g.player, gun=ship.weapons[0];
ship.weapons=[gun];issue(0,'missiles');
const base=t.artPoint(ship,...gun.mount);
const threat=incoming(base.x,base.y-320),ally={...threat,owner:'player',y:base.y-100};
g.missiles=[ally,threat];
assert.equal(t.priorityTarget(gun,base,900,null),threat);
t.fireWeapons(ship,null,.03);
assert.equal(g.shots[0].intercept,threat);
assert.ok(threat.life>0);
for(let i=0;i<10;i++){t.moveShots(.03);t.moveMissiles(.03);}
assert.equal(g.missiles.length,1);assert.equal(g.missiles[0],ally);
assert.equal(threat.life,0);assert.equal(g.shots.length,0);
assert.ok(g.texts.some(e=>e.label==='INTERCEPT'));
const miss=incoming(150,-100);
g.shots=[{owner:'player',x:0,y:0,vx:0,vy:-1800,life:1,intercept:miss}];
t.moveShots(.06);assert.ok(miss.life>0);
const bogey=incoming(0,0);
g.missiles=[bogey];
t.launch(ship,bogey,{x:0,y:20},-Math.PI/2,50);
t.moveMissiles(.04);assert.equal(g.missiles.length,0,'counter-missile interception');
const tip=t.artPoint(ship,beam.mount[0],beam.mount[1]-.055),barb=incoming(tip.x,tip.y-130);
t.beamWeapon(ship,beam,barb,true,.02,800,1);
assert.equal(barb.life,0,'beam interception');
console.log('Gunner orders, individual targets, mark, projectile, missile and beam interception passed.');
