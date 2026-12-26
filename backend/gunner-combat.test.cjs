'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const F=require('../game/engine'),C=require('../game/crew')(F);
const source=name=>fs.readFileSync(require.resolve('../game/'+name),'utf8');
const env=vm.createContext({Frontier:F,FrontierCrew:C,FrontierExtraction:require('../game/extraction'),F,document:{addEventListener(){}}});
vm.runInContext(source('hull-geometry'),env);
vm.runInContext(source('shipview'),env);
// Exercise the live firing loop without browser effects, random cooldowns or target damage.
const marker='  return { open, close, partyFight,';
vm.runInContext(source('combat').replace(marker,`
  sfx=image=()=>{};
  rayFirst=(x,y,dx,dy,range)=>({x,y:y-range});
  globalThis.salvo=(s,auto)=>{
    const p=playerCraft(s,false,false),target={x:0,y:-450,vx:0,vy:0,L:80,hull:30};
    g={player:p,autofire:auto,bonus:crewBonus(s),pointer:{down:true},aim:target,shots:[],particles:[],missiles:[]};
    for(const w of p.weapons){w.cooldown=0;w.beamTick=1;}
    p.ammo=p.ammoMax;
    fireWeapons(p,target,.1);
    const bullet=g.shots[0],laser=p.weapons[2];
    return [bullet.damage,bullet.life,g.missiles[0].damage,laser.beamAcc,laser.beam.y0-laser.beam.y1];
  };
`+marker),env);
const s=F.logistics.newShip('test',4);
s.layout.weapons=[0,3];
s.layout.largeWeapons=[null,1]; // Same point number as the missile rack. The first heavy mount is empty.
C.commission(s);
const gunners=C.manifest(s).filter(slot=>slot.gun);
gunners.forEach(({member},i)=>{member.level=1+2*i;});
const manual=env.salvo(s,false);
function check(expected){
  const fired=env.salvo(s,true);
  expected.forEach((value,i)=>assert.ok(Math.abs(fired[i]/manual[i]-value)<1e-8,'salvo measurement '+i));
}
check([1.05,1.04,1.15,1.25,1.20]);
gunners[0].member.injury={serious:true,until:Date.now()+60000};
check([.88,1,1.15*.88,1.25*.88,1.20]);
assert.deepEqual(env.salvo(s,false),manual);
console.log('Per-mount gunner effects, injured crew and manual fire passed.');
