'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const F=require('../game/engine');

// Advance the real mount loop without a display or an audio device.
const noop=()=>{};
const brush=new Proxy({addColorStop:noop},{get:(target,key)=>target[key]||(()=>brush)});
const buttons={},head={},controls={'.contact-head-status':head,'.probe-lock':{
  classList:{toggle:(key,flag)=>buttons[key]=flag},addEventListener:(key,fn)=>buttons[key]=fn
}};
const panel={querySelector:key=>controls[key]||{},contains:()=>false};
const canvas={isConnected:true,clientWidth:960,clientHeight:256,closest:()=>panel,
  getContext:()=>brush,addEventListener:(key,fn)=>buttons[key]=fn};
let tick,clock=0;
const scope=vm.runInNewContext(fs.readFileSync(require.resolve('../game/probe-triangulation'),'utf8')+'\nProbeTriangulation',{
  window:{addEventListener:(key,fn)=>buttons[key]=fn,removeEventListener:key=>delete buttons[key]},
  document:{documentElement:{dataset:{}},createElement:()=>({getContext:()=>brush})},
  matchMedia:()=>({matches:false}),requestAnimationFrame:fn=>tick=fn,
  Frontier:F,ContactArt:{ready:noop,draw:noop},FlightAudio:{unlock:noop,play:noop}
});
const advance=ms=>{for(let i=0;i<ms&&tick;i+=10){const fn=tick;tick=null;fn(clock+=10);}};
const space=repeat=>buttons.keydown({target:{},code:'Space',repeat,preventDefault:noop});
const state=F.create();
state.surveyed.push(state.location);
for (const kind of ['cache','relay','wr_collector','wreck']) {
  const signal={kind,id:state.location+'/'+kind,site:'Outer orbit'};
  const task=F.signalPuzzle(state.seed,signal);
  const responses=[],attempt={};
  const mount=()=>scope.mount({canvas,task,signal,attempt,readPalette:()=>({}),onSolve:proof=>responses.push(proof)});
  mount();
  advance(1000);
  assert.ok(buttons['is-ready']);
  space(true);
  assert.equal(attempt.fixes,undefined,'key repeat must not lock');
  space(false);
  assert.equal(attempt.fixes,1);
  buttons.click();
  advance(50);
  assert.equal(attempt.fixes,1,'miss must preserve existing bearings');
  canvas.clientHeight=140;
  advance(850);
  buttons.pointerdown({isPrimary:true,button:0});
  assert.equal(attempt.fixes,2);
  advance(810);
  buttons.click();
  assert.equal(attempt.fixes,3);
  assert.equal(responses.length,0);
  advance(700);
  assert.equal(responses.length,1);
  assert.equal(tick,null);
  assert.equal(buttons.keydown,undefined);
  const cmd={type:'investigate',target:signal.id,proof:responses[0]};
  assert.equal(F.investigationCheck(state,cmd,{id:state.location,signals:[signal]}).mode,'triangulate');

  // Cancelling during the reveal must leave the contact unresolved.
  mount();
  advance(150);
  canvas.isConnected=false;
  advance(800);
  assert.equal(responses.length,1);
  assert.equal(buttons.keydown,undefined);
  canvas.isConnected=true;
}
console.log('Probe timing, input, cancellation and investigation proofs passed.');
