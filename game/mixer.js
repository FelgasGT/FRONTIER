'use strict';
// A separate graph per Web Audio context. Closed scenes release their graph.
const FlightMix = (() => {
  const key='frontier.mix.1', graphs=new Map();
  const labels={master:'Master',engine:'Engines',combat:'Combat',mining:'Mining',cabin:'Cockpit ambience',ui:'Interface',radio:'Radio & comms',world:'Environment'};
  const ranges={Night:[-29,9,.14],Normal:[-18,5,.22],Cinematic:[-10,3,.32]};
  // Preserve the original uncompressed cabin level at the default slider positions.
  const levels={master:90,engine:90,combat:80,mining:76,cabin:70,ui:80,radio:85,world:90,range:'Normal'};
  const cabinUnity=(levels.master*levels.cabin/10000)**1.5;
  function read(){
    try{
      const data=JSON.parse(localStorage.getItem(key))||{};
      for(const id in labels)if(Number.isFinite(data[id]))levels[id]=Math.min(100,Math.max(0,data[id]));
      if(Object.hasOwn(ranges,data.range))levels.range=data.range;
    }catch{}
  }
  read();
  function update(){
    for(const [ctx,{bus,limiter}] of graphs){
      if(ctx.state==='closed'){graphs.delete(ctx);continue;}
      for(const id in bus)bus[id].gain.setTargetAtTime((levels[id]/100)**1.5/(id==='cabin'?cabinUnity:1),ctx.currentTime,.025);
      const [threshold,ratio,release]=ranges[levels.range];
      limiter.threshold.value=threshold;limiter.ratio.value=ratio;limiter.release.value=release;
    }
  }
  function channel(ctx,name){
    if(!graphs.has(ctx)){
      const limiter=ctx.createDynamicsCompressor(),bus={master:ctx.createGain()};
      limiter.attack.value=.003;limiter.knee.value=12;
      limiter.connect(bus.master).connect(ctx.destination);
      for(const id in labels)if(id!=='master'){
        bus[id]=ctx.createGain();bus[id].connect(id==='cabin'?bus.master:limiter);
      }
      graphs.set(ctx,{bus,limiter});update();
      ctx.addEventListener('statechange',()=>{if(ctx.state==='closed')graphs.delete(ctx)});
    }
    return graphs.get(ctx).bus[name];
  }
  function open(){
    let panel=document.getElementById('sound-mixer');
    if(!panel){
      panel=document.createElement('dialog');panel.id='sound-mixer';panel.className='pilot-dialog';
      panel.setAttribute('aria-label','Audio settings');
      panel.innerHTML='<header><h2>Audio settings</h2><form method="dialog"><button>Done</button></form></header>'+
        Object.entries(labels).map(([id,label])=>'<label>'+label+'<input type="range" min="0" max="100" name="'+id+'"><output></output></label>').join('')+
        '<label>Dynamic range<select name="range"><option>Night</option><option>Normal</option><option>Cinematic</option></select></label>';
      const toggles=document.createElement('div');
      toggles.className='actions';
      toggles.append(document.getElementById('sound-toggle'),document.getElementById('cabin-toggle'));
      panel.querySelector('header').after(toggles);
      document.body.append(panel);
      panel.oninput=e=>{
        const el=e.target;
        if(el.name==='range')levels.range=el.value;
        else {levels[el.name]=el.valueAsNumber;el.nextElementSibling.value=el.value+'%'}
        update();try{localStorage.setItem(key,JSON.stringify(levels))}catch{}
      };
    }
    for(const el of panel.querySelectorAll('[name]')){
      el.value=levels[el.name];if(el.type==='range')el.nextElementSibling.value=el.value+'%';
    }
    panel.showModal();
  }
  window.addEventListener('storage',e=>{if(e.key===key){read();update()}});
  return {channel,open};
})();
