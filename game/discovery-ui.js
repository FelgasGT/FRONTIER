'use strict';
const DiscoveryUI=(()=>{
  const D=Discoveries;
  const dialog=document.createElement('dialog');
  dialog.className='pilot-dialog discovery-terminal';
  dialog.setAttribute('aria-label','Discovery receiver');
  document.body.append(dialog);
  const esc=v=>portEscape(String(v));
  let test=null,frame=0,busy=false;
  const destination=(s,t)=>t?.target?passengerStop(s,t.target):'';
  function cards(){
    const bay=ShipWatch.incident(state);
    const warning=bay?'<article class="panel mission-card"><small>Shipboard · Capacitor drain</small><h3>The Empty Bay</h3><p>Inspect '+esc(bay.room)+' on this ship.</p><button data-watch="open">Open decks</button></article>':'';
    return warning+Object.entries(D.names).map(([id,title])=>{
      const q=D.entry(state,id);
      if(!q)return '';
      const task=D.describe(state,id);
      return '<article class="panel mission-card"><small>'+(q.done?'Archived':'Open signal · '+esc(destination(state,task)))+
        '</small><h3>'+title+'</h3><p>'+esc(task?.text||q.notes.at(-1))+'</p><button data-clue="'+id+'">Open record</button></article>';
    }).join('');
  }
  function manifest(){
    const c=state.cargo;
    return Object.entries(c?.evidence||{}).map(([id,n])=>'<p>'+(id==='organism'?'Living sample':D.names[id])+' · Sealed freight · '+n+' t</p>').join('')+
      (c?.rescued?'<p>Rescue cabin · Six survivors'+(D.entry(state,'passenger')?.step>=2?' · 7 vital signs':'')+'</p>':'')+
      (D.entry(state,'passenger')?.done&&D.entry(state,'passenger').choice==='keep'?'<p>Passenger 07 · No seat assigned</p>':'');
  }
  function contacts(){
    const rows=[];
    for(const [id,name] of Object.entries(D.names)){
      const t=D.describe(state,id);
      if(t&&(!t.target||t.target===state.location||id==='mirror'&&D.entry(state,id).step===1&&
        ['Neutron star','Pulsar'].includes(F.recordAt(state.seed,state.location).type))&&(Object.keys(t.choices).length||id==='escort'||t.surface))
      {
        const q=D.entry(state,id),step=q.step;
        const aboard=id==='escort'&&step>0||id==='knock'||id==='skin'&&step===0||id==='passenger'&&(step===2||step===3);
        const port=t.needsDock!==undefined||id==='passenger'&&step===4&&q.choice!=='home';
        const base=(id==='garden'&&step===1||id==='mirror'&&step===4||port)&&state.home?.system===state.location;
        const site=t.surface?q.planet:id==='garden'&&step===0?q.body:base?(state.home.planet||'Homebase'):aboard?'Aboard ship':port?'Port facilities':'Anomalous signal';
        const row={id:'clue-'+id,name,kind:id,site,detail:t.text,action:'Follow lead',area:aboard||port?'ship':'space'};
        if(id==='garden'&&step===2&&FrontierComet(F,state.seed,F.originFor(state))){
          row.bodyKey=row.parentKey='comet';row.site='Passing comet';row.area='comet';
        }
        if(id==='postmark')row.art=step===0?'wreck':'relay';
        rows.push(row);
      }
    }
    return rows;
  }
  function arrive(old){
    const id=D.whispers.find(k=>!old?.[k]&&state.discoveries?.[k]);
    if(!id)return;
    const location=state.location;
    function wait(){
      if(state.location!==location||state.discoveries?.[id]?.done)return;
      if(flight){setTimeout(wait,400);return;}
      if(view==='chart'&&!dialog.open&&!document.querySelector('dialog[open]'))open(id);
    }
    setTimeout(wait,900);
  }
  function shell(content){
    cancelAnimationFrame(frame);
    dialog.innerHTML='<header><small>'+(test?'SIMULATION  /  NO SAVE':'EXPLORATION  /  SIGNAL ARCHIVE')+'</small>'+
      '<button aria-label="Close" data-close>×</button></header>'+content;
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
  }
  dialog.onclose=()=>{if(!dialog.open){cancelAnimationFrame(frame);test=null;}};
  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-clue]');
    if(button)open(button.dataset.clue);
    if(e.target.closest('#discovery-lab')&&F.debugMode(state))lab();
  });
  function lab(){
    test={};
    shell('<h2>Discovery lab</h2><p>Simulates travel, equipment and cargo. Your pilot stays here.</p><div class="actions"><button data-bay-drill>The Empty Bay · Deck drill</button>'+
      Object.entries(D.names).map(([id,title])=>'<button data-test="'+id+'">'+title+'</button>').join('')+'</div>'+
      '<h3>Live test · updates this save</h3><p>Start or restart a chain in your current system.</p><div class="actions">'+
      ['postmark','escort'].map(id=>'<button data-seed="'+id+'">'+D.names[id]+'</button>').join('')+'</div><p role="status"></p>');
    dialog.querySelectorAll('[data-seed]').forEach(b=>b.onclick=async()=>{
      if(busy)return;
      busy=true;
      try{
        if(await change({type:'debug-discovery',id:b.dataset.seed}))open(b.dataset.seed);
        else dialog.querySelector('[role=status]').textContent=$('feedback').textContent||'Finish the current flight action first.';
      }finally{busy=false;}
    });
    dialog.querySelector('[data-bay-drill]').onclick=()=>{dialog.close();WatchUI.open(true);};
    dialog.querySelectorAll('[data-test]').forEach(b=>b.onclick=()=>sample(b.dataset.test));
  }
  function sample(id){
    if(busy||!Object.hasOwn(D.names,id))return;
    test=structuredClone(state);
    test.discoveries={};delete test.mirrorMission;
    D.begin(test,id,'Viridian I');
    if(id==='mirror')test.discoveries.mirror.previous=test.location;
    open(id,true);
  }
  function open(id,sim=false){
    if(!sim)test=null;
    const s=test||state;
    const q=D.entry(s,id), t=D.describe(s,id);
    if(!q)return;
    const choices=Object.entries(t?.choices||{}).filter(([a])=>!q.checked?.includes(a));
    const controls=choices.map(([a,label])=>'<button data-act="'+a+'">'+label+'</button>').join('');
    const travel=!test&&t?.target&&t.target!==s.location;
    const showWorld=!test&&t?.surface&&!travel&&F.surveys(s).includes(s.location);
    const stepLabel=t?.surface?'Simulate settlement scan':id==='escort'?(q.step>=4?'Simulate docking request':'Simulate next jump'):'Simulate three jumps';
    const intro=t?.text||'Record closed'+(q.reward?' · '+q.reward+' Mr':'');
    const needsDock=!test&&t?.needsDock;
    const play=!needsDock&&(!travel||id==='mirror'&&q.step===1)?t?.game:null;
    const sortie=id==='convoy'&&['wreck','fleet'].includes(play);
    shell('<h2>'+D.names[id]+'</h2><small>'+esc(destination(s,t)||'Shipboard')+'</small>'+
      (q.notes.length?'<ol>'+q.notes.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ol>':'')+
      '<p>'+esc(intro)+'</p>'+
      (!sortie&&play&&play!=='name'?'<canvas width="640" height="210" tabindex="0"></canvas><div data-instrument></div>':'')+
      (play==='name'?'<input maxlength="32" aria-label="Family name" placeholder="Family name">':'')+
      '<p role="status"></p><div class="actions">'+(travel?'<button data-locate>Locate system</button>':'')+
      (showWorld?'<button data-planet>Show planet</button>':'')+
      (!travel&&needsDock?'<small>Land at '+(s.home?.system?'your homebase':'a port')+' to continue.</small>':!travel||play?controls:'')+(test?(t&&!choices.length?'<button data-travel>'+stepLabel+'</button>':'')+
        (F.debugMode(state)?'<button data-reset>Back to lab</button>':''):'')+'</div>');
    dialog.querySelector('[data-reset]')?.addEventListener('click',lab);
    dialog.querySelector('[data-travel]')?.addEventListener('click',()=>{
      if(t.surface){test.location=q.target;D.surfaceFound(test,q);}
      else if(id==='escort'&&q.step>=4)D.challenge(test,q);
      else for(let i=0;i<(id==='escort'?1:3);i++)D.observe({location:'sim'},test,{type:'jump'},{},()=>1);
      open(id,true);
    });
    dialog.querySelector('[data-planet]')?.addEventListener('click',()=>{
      dialog.close();view='chart';selected=t.target;puzzle=null;orbitalMenu=orbitalSignal=null;
      orbitalFocus={id:selected,key:t.surface};render();
    });
    dialog.querySelector('[data-locate]')?.addEventListener('click',()=>{
      dialog.close();view='chart';selected=t.target;puzzle=null;orbitalFocus=null;orbitalMenu=null;render();
    });
    const status=dialog.querySelector('[role=status]');
    if(!sortie&&play&&play!=='name')instrument(play,s,status,id);
    dialog.querySelectorAll('[data-act]').forEach(b=>b.onclick=async()=>{
      if(busy)return;
      const cmd={type:'discovery',lock:!b.disabled,id,step:q.step,action:b.dataset.act,family:dialog.querySelector('input[maxlength]')?.value||''};
      busy=true;
      try{
        const result=D.act(s,cmd,!!test);
        if(result.error){status.textContent=result.error;return;}
        if(sortie){
          const sandbox=test, op={side:'convoy',action:cmd.action,step:q.step};
          if(!sim&&!await change({type:'front-start',...op})){status.textContent=$('feedback').textContent;return;}
          dialog.close();
          FleetOps.fly(sim?op:state.sortie,sim,won=>{
            if(sim)test=won?result.state:sandbox;
            open(id,sim);
          });
          return;
        }
        if(test)test=result.state;
        else if(!await change(cmd)){status.textContent=$('feedback').textContent||'Please retry.';return;}
        if(!sim&&id==='escort'&&D.entry(state,id).done&&$('port-contact-dialog').open){
          dialog.close();FrontierPortComms.say(portContactId,D.entry(state,id).notes.at(-1)+' Request approach again when ready.');displayPortContact();
        }else if(dialog.open&&sim===!!test)open(id,sim);
      }finally{busy=false;}
    });
  }
  function instrument(mode,s,status,id){
    const canvas=dialog.querySelector('canvas'),c=canvas.getContext('2d');
    const actions=dialog.querySelectorAll('[data-act]');
    const game=['wreck','fleet','cloud','tune'].includes(mode);
    const wreck=mode==='wreck'||mode==='fleet',cloud=mode==='cloud',tune=mode==='tune';
    if(game)actions.forEach(b=>b.disabled=true);
    let x=65,y=104,tx=x,ty=y,progress=0;
    const start=performance.now();
    let last=start;
    const tip=wreck?'Click to fly · approach the amber beacon':cloud?'Move vertically to hold the sample band':tune?'Tune to the strongest peak':'';
    const box=dialog.querySelector('[data-instrument]');
    if(tune)box.innerHTML='<input aria-label="Frequency" type="range" min="0" max="640" value="65" style="width:100%">';
    canvas.onpointermove=e=>{if(cloud||e.buttons)move(e);};
    canvas.onpointerdown=move;
    function move(e){
      const r=canvas.getBoundingClientRect();
      tx=640*(e.clientX-r.left)/r.width;ty=210*(e.clientY-r.top)/r.height;
      if(tune)box.firstChild.value=tx;
    }
    canvas.onkeydown=e=>{
      if(!e.key.startsWith('Arrow'))return;
      e.preventDefault();e.stopPropagation();
      tx=Math.max(0,Math.min(640,tx+(e.key==='ArrowRight'?15:e.key==='ArrowLeft'?-15:0)));
      ty=Math.max(0,Math.min(210,ty+(e.key==='ArrowDown'?12:e.key==='ArrowUp'?-12:0)));
    };
    const dot=(a,b,r,color)=>{c.fillStyle=color;c.beginPath();c.arc(a,b,r,0,Math.PI*2);c.fill();};
    const peak=215+Math.floor(F.random(s.location+'/carrier')*325);
    const pilot=new Image(),derelict=new Image();
    if(wreck||mode==='flight'||mode==='wake'){
      pilot.src=shipOverheadArt(s);
      derelict.src=hullSprite('bulk-hauler');
    }
    const art=document.createElement('canvas');
    art.width=640;art.height=210;
    if(mode==='echo')paintBody(art.getContext('2d'),320,105,90,s.home?.world||'Earthlike world',s.home?.planet||'echo');
    if(cloud){
      const g=art.getContext('2d');
      for(let i=0;i<300;i++){
        const a=i*137%640,b=i*i*31%210;
        const fog=g.createRadialGradient(a,b,0,a,b,58);
        fog.addColorStop(0,i%3?'#5df89624':'#14464985');fog.addColorStop(1,'#0e423000');
        g.fillStyle=fog;g.fillRect(a-58,b-58,116,116);
      }
    }
    // The port's tracking camera sees two copies of the pilot's actual hull.
    function escortFeed(time){
      const theta=.19*Math.sin(time*.7),shift=16*Math.sin(time*.85);
      const bleed=c.createLinearGradient(0,0,640,165);
      bleed.addColorStop(0,'#2c354944');bleed.addColorStop(.54,'#19232c80');bleed.addColorStop(1,'#b6dcea30');
      c.fillStyle=bleed;c.fillRect(0,0,640,210);
      for(let i=0;i<34;i++){
        const a=i*20-time*26%20;
        c.fillStyle='#aec9cd55';c.fillRect(a,104,10,1);
        for(const y of [41,167]){
          c.shadowBlur=6;c.shadowColor='#65d9ce';
          dot(a,y,i%4?1:1.75,'#68e5e2a8');
          c.shadowBlur=0;
        }
      }
      for(const ghost of [true,false]){
        const x=ghost?185:454,y=(ghost?85:121)+shift;
        const color=ghost?'#edb6ff':'#8de6da';
        c.save();c.translate(x,y);
        c.strokeStyle=color;c.lineWidth=1;
        for(const sign of [-1,1])for(const side of [-1,1]){
          c.beginPath();c.moveTo(sign*61,side*27);c.lineTo(sign*61,side*37);
          c.lineTo(sign*50,side*37);c.stroke();
        }
        c.rotate(theta+Math.PI/2);
        const size=93,w=size*pilot.naturalWidth/(pilot.naturalHeight||1);
        if(ghost){
          c.filter='grayscale(1) brightness(.53)';
          c.shadowColor='#ca78ff';c.shadowBlur=9;
        }else{
          const plume=c.createLinearGradient(0,30,0,115);
          plume.addColorStop(0,'#6abbffec');plume.addColorStop(1,'#2086e000');
          c.fillStyle=plume;c.beginPath();c.moveTo(-w*.26,36);c.lineTo(w*.26,36);c.lineTo(0,115);c.fill();
        }
        if(pilot.naturalWidth)c.drawImage(pilot,-w/2,-size/2,w,size);
        c.restore();
        c.font='bold 11px monospace';c.textAlign='center';c.fillStyle=color;
        c.fillText(ghost?'02   SAME ID':'01   IDENTIFIED',x,y+(ghost?-44:51));
      }
      c.textAlign='left';c.fillStyle='#050910a1';c.fillRect(0,0,640,24);
      c.fillRect(0,186,640,24);c.fillStyle='#b9dbe1';c.font='11px monospace';
      c.fillText('TRAFFIC CONTROL   /   APPROACH FEED',14,16);
      c.fillText('02 CONTACTS',546,16);
      c.fillStyle='#f0bd83';c.fillText('HOLD POSITION',14,202);
      c.fillStyle='#ffffff0a';
      for(let y=0;y<210;y+=4)c.fillRect(0,y,640,1);
    }
    let knock=0;
    function draw(now){
      const dt=Math.min(.25,(now-last)/1000),time=(now-start)/1000;
      last=now;
      c.fillStyle='#050910';c.fillRect(0,0,640,210);
      for(let i=1;i<110;i++)dot((i*179)%640,i*i*47%210,i%4*.34,'#c7e6ff99');
      let locked=false;
      if(mode==='wake'&&id==='escort'&&D.entry(s,id).step===5)escortFeed(time);
      else if(wreck){
        const d=Math.hypot(tx-x,ty-y)||1,k=Math.min(1,dt*230/d);
        x+=(tx-x)*k;y+=(ty-y)*k;
        for(let i=0;i<(mode==='fleet'?7:1);i++){
          const a=i?90+i*73:510,b=i?(i%2?40:170):97;
          c.save();c.translate(a,b);c.rotate(i*2+.3+time*.05);
          if(derelict.naturalWidth){
            c.globalAlpha=.72;c.rotate(1.57);c.drawImage(derelict,-18,-33,36,66);
            paintWreckPiece(c,19,15,12,'tug'+i,'truss');
            c.restore();continue;
          }
          c.fillStyle='#32434a';c.fillRect(-28,-4,54,9);
          for(let j=0;j<5;j++){
            c.fillStyle=j%2?'#736454':'#526572';c.fillRect(j*10-25,-11+j,8,19-j);
          }
          c.restore();
        }
        c.strokeStyle='#ffcb6b';c.beginPath();c.arc(510,97,32+2*Math.sin(time*4),0,7);c.stroke();
        dot(510,97,3,'#ffb054');locked=Math.hypot(x-510,y-97)<34;
        c.save();c.translate(x,y);c.rotate(Math.atan2(ty-y,tx-x));c.fillStyle='#a1eef1';
        if(pilot.naturalWidth){c.rotate(1.57);c.drawImage(pilot,-14,-21,28,42);}
        else dot(0,0,5,'#a1eef1');
        c.restore();
      }else if(cloud){
        const band=105+55*Math.sin(time*1.35);
        const offset=time*80%640;
        c.drawImage(art,-offset,0);c.drawImage(art,640-offset,0);
        c.fillStyle='#befadd40';c.fillRect(0,band-23,640,46);
        y+=(ty-y)*Math.min(1,dt*6);dot(240,y,7,'#fff');locked=Math.abs(y-band)<23;
      }else if(tune){
        x=Number(box.firstChild.value);locked=Math.abs(x-peak)<12;
        c.fillStyle=locked?'#8ffacb':'#ffc470';c.fillRect(x,0,2,210);
        c.strokeStyle='#90c9e8';c.beginPath();
        for(let i=0;i<640;i++){
          const spike=(p,h)=>h*Math.exp(-(((i-p)/19)**2));
          c.lineTo(i,165-spike(peak,127)-spike(100,67)-spike(593,42)+Math.sin(i+time*5)*3);
        }c.stroke();
      }else if(mode==='echo'){
        c.save();c.translate(640,0);c.scale(-1,1);c.drawImage(art,0,0);c.restore();
        c.fillStyle='#86d6ff33';c.fillRect(0,time*68%210,640,6);
      }else if(mode==='knock'){
        const pulse=time%4;
        if(knock<3&&time>knock*.65){FlightAudio.play('miss');knock++;}
        for(let i=0;i<3;i++){
          const t=pulse-i*.65;
          if(t<0||t>1.4)continue;
          c.strokeStyle='rgba(236,195,139,'+(1-t/1.4)+')';c.beginPath();c.arc(320,105,5+t*84,0,7);c.stroke();
        }
      }else{
        const wake=mode==='wake';
        for(let j=0;j<(wake?2:1);j++){
          const p=(time*.32+j*.08)%1,a=40+610*p*p,b=120-60*p+j*20;
          if(pilot.naturalWidth){c.save();c.translate(a,b);c.rotate(1.46);if(wake&&!j){c.globalAlpha=.4+.25*Math.sin(time*5);c.filter='grayscale(1) brightness(1.7)';}c.drawImage(pilot,-12,-17,24,34);c.restore();}
          else dot(a,b,4,'#e1fbff');
          c.fillStyle='#85ddfb55';c.fillRect(a-120*p,b,120*p,2);
        }
      }
      if(game&&progress<1){
        progress=Math.max(0,Math.min(1,progress+dt*(locked?.62:-.08)));
        c.fillStyle='#7ef2cf';c.fillRect(0,205,640*progress,5);
        status.textContent=progress===1?'Signal locked':tip+' · '+Math.floor(progress*100)+'%';
        actions.forEach(b=>b.disabled=progress<1);
      }
      frame=requestAnimationFrame(draw);
    }
    frame=requestAnimationFrame(draw);
  }
  function berthDrill(s){
    if(!F.debugMode(state)||!s?.discoveries?.berth)return;
    test=structuredClone(s);
    open('berth',true);
  }
  return {cards,contacts,open,arrive,manifest,berthDrill,sample};
})();
