'use strict';
// Supply a renderer with a deterministic clock. No dependence on host GPU speed.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Frontier=require('../game/engine.js');
const noop=()=>{};
let now=0,cost=0,uniforms={},draws=[],readbacks=0;
const gl=new Proxy({
  NO_ERROR:0,getError:()=>0,getShaderParameter:()=>true,ACTIVE_UNIFORMS:1,getProgramParameter:(_,key)=>key===1?0:true,
  getExtension:()=>null,isContextLost:()=>false,getUniformLocation:(_,name)=>name,
  uniform1f:(name,x)=>{uniforms[name]=x;},
  uniform2f:(name,x,y)=>{uniforms[name]=[x,y];},
  viewport:(_,y,w,h)=>{uniforms.width=w;uniforms.height=h;},
  readPixels(){readbacks++;},
  drawArrays(){now+=cost;draws.push({...uniforms});}
},{get:(target,key)=>target[key]??noop});
const context={drawImage:noop,clearRect:noop,restore:noop,save:noop,translate:noop,scale:noop,rotate:noop};
const canvas=()=>({addEventListener:noop,getContext:type=>type==='2d'?context:gl});
const ui=vm.createContext({Frontier,performance:{now:()=>now},document:{createElement:canvas},console});
for(const file of ['stellar-plasma','space-models']){
  vm.runInContext(fs.readFileSync(__dirname+'/../game/'+file+'.js','utf8'),ui);
}
const plasma=vm.runInContext('StellarPlasma',ui);
const models=vm.runInContext('SpaceModels',ui);
for(const type of ['Yellow dwarf','R Coronae Borealis','Be star','Blue supergiant','Luminous blue variable','Mira variable','Jet: neutron']){
  const ctx={...context},draw=plasma.prepare(176,type,'sample-'+type);
  draws=[];
  for(let i=0;i<60;i++){
    cost=i===0?250:i<=7?80:3;
    draw(ctx,0,0,i/30);
    if(type==='Jet: neutron')draw(ctx,0,0,i/30);
  }
  assert.equal(draws.length,60,type);
  assert(draws.some(d=>d.width<draws[0].width));
  assert(draws.every(d=>d.width===d.height*(type==='Be star'?2:type==='Jet: neutron'?4:1)));
  assert(draws.every((d,i)=>!i||d.time>draws[i-1].time));
}

// Resolution changes must keep the same patch of the photosphere in frame.
const flight=plasma.prepare(340,'Be star','flight',false,'#ffff00',0,1,null,true);
draws=[];
for(let i=0;i<60;i++){
  cost=i<8?100:3;
  flight(context,600,860,i/30,1680,1200,800);
}
assert(draws.some(d=>d.width!==draws[0].width));
for(const axis of [0,1]){
  const offset=d=>d.cameraOffset[axis]/d.side;
  assert(draws.every(d=>Math.abs(offset(d)-offset(draws[0]))<1e-8));
}

// A slow pair should keep both stars updating instead of starving one.
const pair=['A','B'].map(id=>plasma.prepare(130,'Blue supergiant',id));
cost=45;
const advances=[0,0];
for(let step=0;step<40;step++){
  draws=[];
  pair.forEach((star,i)=>{
    const start=draws.length;
    star(context,0,0,step/30);
    advances[i]+=draws.length-start;
  });
  assert(draws.length>=1);
}
assert(advances.every(n=>n>=19&&n<35));

// Slow rows are hidden until the entire texture is ready. Seeking backwards
// discards unfinished work. A static image is generated once and then reused.
cost=70;
const shade=t=>models.sprite('tail','comet',320,160,t,.03,{seed:1});
let last=-Infinity,completed=0;
for(let i=1;i<=30;i++){
  const entry=shade(i/30);
  assert(entry.image);
  assert(entry.last>=last&&entry.last<=i/30);
  if(entry.last!==last)completed++;
  last=entry.last;
}
assert(completed>4&&completed<30);
assert.equal(shade(0).last,0);
const before=draws.length;
assert.equal(shade(0).last,0);
assert.equal(draws.length,before);
assert.equal(readbacks,0);
console.log('Stellar frame pacing, shared animations, camera stability and sprite caching passed');
