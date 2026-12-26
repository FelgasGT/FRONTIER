'use strict';

// Loaded only in event-simulator.html. The boarding UI shares these bindings
// with its own practice pilot. It never has access to a save command here.
let state;
function portEscape(value){
  const node=document.createElement('span');
  node.textContent=value;
  return node.innerHTML.replaceAll('"','&quot;');
}
function change(cmd){
  if(cmd.type!=='derelict'||!(cmd.op==='debug'||(cmd.op==='search'&&cmd.drill===true)))return false;
  const result=FrontierDerelicts.act(state,cmd);
  if(!result.state)return false;
  state=result.state;
  return true;
}

const ContactSimulator=(()=>{
  const F=Frontier;
  const embedded=window.frameElement?.id==='event-practice';
  function boardingPilot(){
    const s=FlightPractice.pilot();
    s.debugMode=true;
    FrontierCrew.commission(s);
    // Single-seat craft do not always have a spare boarding hand.
    if(!FrontierDerelicts.hands(s).length){
      Object.assign(s,F.logistics.newShip('practice',0));
      F.modules.sync(s);
      FrontierCrew.commission(s);
    }
    return s;
  }
  function wrecks(){
    const s=boardingPilot(),byHull=new Map();
    // Read the same deterministic drills as the boarding UI. Store their
    // starting rounds so choosing a hull always opens that exact wreck.
    for(let round=1;round<=256;round++){
      s.derelicts={drill:{round,location:s.location,log:[]}};
      const {hull,name,signal}=FrontierDerelicts.inspect(s,true);
      if(!byHull.has(hull))byHull.set(hull,{
        group:'Boarding',kind:'derelict',area:'space',id:'board-'+hull,hull,round,name,
        site:F.logistics.hulls[hull].name+' class',detail:signal
      });
    }
    return [...byHull.values()].sort((a,b)=>a.hull-b.hull);
  }
  function catalog(puzzles){
    const rows=[];
    const fieldNames={wreck:'Drifting wreck',cache:'Salvage cache'};
    for(const entry of puzzles){
      const {kind}=entry;
      const surface=['cache','beacon','bio','ruins'].includes(kind);
      const nebula=['wr_collector','hh_probe','plerion_relay'].includes(kind);
      const group=surface?'Surface':nebula?'Nebulae':'Open space';
      const row={...entry,group,encounter:entry.enemy,action:F.signalTypes[kind]?.action,
        area:surface?'planet':'space',name:kind==='wreck'?fieldNames.wreck:entry.name};
      rows.push(row);
      if(kind==='wreck')rows.push({...row,id:'surface-wreck',name:entry.name,area:'planet',group:'Surface',site:'Vespera II'});
      if(['wreck','rescue','relay','cache','beacon','dust','fossil'].includes(kind)){
        for(const [i,bodyType] of ['Debris field','Asteroid / Proto-belt'].entries()){
          rows.push({...row,group:i?'Asteroid belt':'Debris field',id:(i?'belt-':'field-')+entry.id,
            area:'field',name:fieldNames[kind]||row.name,site:bodyType,bodyType});
        }
      }
    }
    rows.push({id:'faint',kind:'faint',group:'Open space',name:'Faint interference',site:'Unresolved band',label:'Tune',action:'Isolate signal'});
    rows.push(...wrecks());
    rows.push(
      {id:'maw',kind:'maw',group:'Operations',name:'Odd biological reading',site:'World-Maw · Rogue system',label:'Combat',action:'Engage World-Maw'},
      {id:'front',kind:'front',group:'Operations',name:'War zone',site:'Borderlands',label:'Combat',action:'Join battle'},
      {id:'relief',kind:'front',group:'Operations',name:'Relief convoy',site:'Borderlands',label:'Escort',action:'Escort convoy'}
    );
    for(const [kind,[name,site,,detail]] of Object.entries(Radio.kinds)){
      rows.push({id:'radio-'+kind,kind,name,site,detail,group:'Long range',lab:'radio',label:'Radio',action:'Triangulate'});
    }
    rows.push({id:'observer',kind:'cartographer',name:'Silent observer',site:'Home orbit',group:'Long range',lab:'radio',
      label:'Radio',action:'Trace origin',detail:'A ship holds station above your home. Follow the Cartographer signal to find out why.'});
    for(const [kind,name] of Object.entries(Discoveries.names)){
      const whisper=Discoveries.whispers.includes(kind);
      rows.push({id:'clue-'+kind,kind,name,site:whisper?'Unexplained contact':'Discovery chain',group:'Discoveries',
        lab:'discovery',label:whisper?'Trace':'Story',action:'Investigate'});
    }
    for(const row of rows){
      if(!EncounterFlight.supports(row))continue;
      row.mode='approach';
      row.label='Flight';
      row.action='Approach '+({derelict:'derelict',wreck:'wreck',rescue:'capsule'})[row.kind];
      row.detail??='Match speed with Space, then hold F in range to '+(row.kind==='rescue'?'retrieve the capsule.':'recover salvage.');
    }
    return rows;
  }

  function launch(row){
    if(row.kind==='derelict'){
      state=boardingPilot();
      state.derelicts={drill:{round:row.round-1}};
      return DerelictUI.open(true);
    }
    if(row.lab&&embedded){
      const detail={lab:row.lab,kind:row.kind};
      window.frameElement.dispatchEvent(new CustomEvent('practice-contact',{detail}));
      return;
    }
    if(row.kind==='faint'||row.lab)return tune(row);
    FlightPractice.fight(row.id);
  }

  // Faint-band isolation uses the engine's spectrum and the practice hull's
  // receiver. A direct, stand-alone visit can also rehearse the lock here.
  function tune(row){
    const pilot=FlightPractice.pilot();
    const spectrum=F.spectrum(pilot,pilot.location,'faint');
    const card=document.querySelector('.sim-brief');
    card.innerHTML='<div class="sim-spectrum"></div><input aria-label="Receiver frequency" type="range" min="0" max="100" step="0.1"><output></output>';
    const track=card.querySelector('.sim-spectrum'),dial=card.querySelector('input'),read=card.querySelector('output');
    for(const h of spectrum.bands){
      const i=document.createElement('i');
      i.style.height=h+'%';
      track.append(i);
    }
    dial.oninput=()=>{
      const strength=spectrum.strength(+dial.value);
      read.textContent='Signal coherence '+strength+'%';
      if(strength>=95){
        dial.disabled=true;
        FlightAudio.play('lock');
        read.textContent='Signal isolated · '+(row.lab?row.name:'Gravitational echo');
        if(!row.lab){
          const button=document.createElement('button');
          button.textContent='Investigate echo';
          button.onclick=()=>{
            const filter=document.getElementById('sim-filter');
            if(filter.value){filter.value='';filter.dispatchEvent(new Event('change'));}
            document.querySelector('[data-ev="echo"]').click();
          };
          card.append(button);
        }
      }
    };
    dial.value=spectrum.center<50?85:15;
    dial.oninput();
    dial.focus();
  }

  function preview(stage,row,seed){
    stage.innerHTML='<canvas class="sim-closeup" role="img"></canvas><div class="sim-brief"></div>';
    const canvas=stage.querySelector('canvas'),ctx=canvas.getContext('2d');
    canvas.setAttribute('aria-label',row.name+' · '+row.site);
    const card=stage.querySelector('.sim-brief');
    card.textContent=row.detail||'';
    const rng=i=>F.random(seed+'/stars/'+i);
    const stars=Array.from({length:340},(_,n)=>[rng(n*3),rng(n*3+1),.23+rng(n*3+2)**4]);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Keep the distant rocks and stars on a fixed layer behind the animated target.
    const sky=document.createElement('canvas');
    const bg=sky.getContext('2d');
    let last=-Infinity,bakedY=-1,ready=false;
    function background(width,height,x,y,span,scale){
      sky.width=canvas.width;sky.height=canvas.height;
      bg.setTransform(scale,0,0,scale,0,0);
      bg.fillStyle='#b4ccef';
      for(const [u,v,r] of stars){
        bg.globalAlpha=Math.min(.92,r*.86);
        bg.fillRect(u*width,v*height,r*1.5,r*1.5);
      }
      if(row.area==='field'){
        bg.globalAlpha=.42;
        bg.filter='blur(3px)';
        paintOrbitalFragments(bg,x+span*.23,y-span*.19,span*.94,row.bodyType,row.site,0);
      }
      bakedY=y;
      ready=false;
    }
    function frame(ms){
      if(!canvas.isConnected)return;
      if(ms-last<50){requestAnimationFrame(frame);return;}
      last=ms;
      const width=canvas.clientWidth,height=canvas.clientHeight,scale=Math.min(2,devicePixelRatio||1);
      const w=Math.round(width*scale),h=Math.round(height*scale);
      if(w>0&&h>0){
        const x=width/2,y=(height-card.offsetHeight)/2,t=reduced?0:ms*.001;
        const span=Math.min(width*.80,Math.max(1,y*1.68));
        if(canvas.width!==w||canvas.height!==h||bakedY!==y){
          canvas.width=w;canvas.height=h;
          ctx.setTransform(scale,0,0,scale,0,0);
          background(width,height,x,y,span,scale);
        }
        if(!reduced||!ready){
          ctx.clearRect(0,0,width,height);
          ctx.drawImage(sky,0,0,width,height);
          ready=(ContactArt.drawClose||ContactArt.draw)(ctx,row,x,y,span,t);
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  return {catalog,launch,preview};
})();
