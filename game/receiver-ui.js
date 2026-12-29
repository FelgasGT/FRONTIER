'use strict';
const ReceiverUI=(()=>{
  const R=Radio,TAU=2*Math.PI;
  const dialog=document.createElement('dialog');
  dialog.className='rx';
  dialog.setAttribute('aria-label','Scanner');
  document.body.append(dialog);
  const el=id=>dialog.querySelector('#rx-'+id);
  const esc=v=>portEscape(String(v));
  const self=()=>lab||state;
  const name=s=>Frontier.originFor(s)?.name||'Unknown';
  const unit=(a)=>String(Math.round(R.bearing(a))%360).padStart(3,'0')+'°';
  const btn=(op,text,key='',props='')=>'<button type="button" data-rx="'+op+'" data-key="'+esc(key)+'" '+props+'>'+text+'</button>';
  const main='class="rx-main"';
  const restricted=s=>s.scoop||s.interstice||s.battle||s.sortie;
  const kinds=R.kinds;
  let simulatorSession=false,lab=null,page='scope',rows=[],near=[],dial=50,frame=0,last=0,recording=null,busy=false,
    note='',sceneTime=0,armed=false,testTier=0;

  // Both maps project the very same measurements. No source marker until the rays intersect.
  function overlay(c,s,x,y,scale,full=false){
    const t=s.radio?.track,probe=s.radio?.stories?.cartographer;
    c.save();
    if(probe&&!probe.done&&probe.map?.length>1&&s.galaxy===0&&s.sector===0){
      c.strokeStyle='#c398fa';c.lineWidth=1.4;c.setLineDash([2,5]);c.beginPath();
      for(const p of probe.map)c.lineTo(x(p),y(p));
      c.stroke();c.setLineDash([]);
      for(const p of probe.map){c.strokeRect(x(p)-3,y(p)-3,6,6);}
    }
    const escort=s.discoveries?.escort;
    if(escort?.step>=3&&!escort.done&&!s.interstice){
      const p=F.worldPoint(F.originFor(s)),a=Math.max(0,F.compass.indexOf(s.heading))*Math.PI/4;
      const px=x(p),py=y(p),d=Math.max(27,Math.min(70,scale*7));
      const bx=px-d*Math.cos(a),by=py-d*Math.sin(a);
      c.save();
      c.setLineDash([1,4]);c.strokeStyle='#e6acff99';c.beginPath();c.moveTo(px,py);c.lineTo(bx,by);c.stroke();
      c.translate(bx,by);c.rotate(a);c.setLineDash([]);c.fillStyle='#ffceff';
      c.shadowColor='#bc82ff';c.shadowBlur=9;
      c.beginPath();c.moveTo(6,0);c.lineTo(-5,-4);c.lineTo(-2,0);c.lineTo(-5,4);c.fill();
      c.restore();
    }
    if(!R.sameChart(s,t)||!t.readings.length){c.restore();return;}
    const size=scale*R.array(s).range;
    function wedge(v){
      const e=v.error*Math.PI/180;
      c.beginPath();c.moveTo(x(v),y(v));
      c.arc(x(v),y(v),size,v.angle-e,v.angle+e);c.closePath();
    }
    if(t.readings.length>1&&!t.locked){
      c.save();
      for(const v of t.readings){wedge(v);c.clip();}
      c.fillStyle='#ffec993b';c.fill();c.restore();
    }
    for(const [i,v] of t.readings.entries()){
      const color=['#56ddf9','#ffc55e','#bd9efa'][i];
      const px=x(v),py=y(v);
      c.fillStyle=color+(t.locked?'0a':'19');c.strokeStyle=color+'77';c.lineWidth=1;
      wedge(v);c.fill();c.stroke();
      c.setLineDash([4,5]);c.beginPath();c.moveTo(px,py);
      c.lineTo(px+Math.cos(v.angle)*size,py+Math.sin(v.angle)*size);c.stroke();c.setLineDash([]);
      c.beginPath();c.arc(px,py,4,0,TAU);c.fillStyle=color;c.fill();
      if(full){c.font='bold 11px monospace';c.fillText(String(i+1),px-13,py-6);}
    }
    if(t.locked){
      const a=x(t.locked),b=y(t.locked);
      c.translate(a,b);c.rotate(Math.PI/4);c.strokeStyle='#8fffd0';c.lineWidth=2;c.strokeRect(-6,-6,12,12);
      c.rotate(-Math.PI/4);c.fillStyle='#adffdb';c.font='bold 11px monospace';c.fillText('FIX',12,-5);
    }
    c.restore();
  }
  function context(canvas){
    const w=canvas.clientWidth,h=canvas.clientHeight,k=Math.min(2,window.devicePixelRatio||1);
    if(!w||!h)return null;
    if(canvas.width!==Math.round(w*k)||canvas.height!==Math.round(h*k)){
      canvas.width=Math.round(w*k);canvas.height=Math.round(h*k);
    }
    const c=canvas.getContext('2d');
    c.setTransform(k,0,0,k,0,0);c.clearRect(0,0,w,h);
    return {c,w,h};
  }
  function plot(canvas,s,t){
    const g=context(canvas);
    if(!g)return;
    const {w,h,c}=g,p=R.point(s),same=R.sameChart(s,t);
    const points=[p,...near.map(n=>n.pos)];
    if(same){
      points.push(...t.readings);
      if(t.locked)points.push(t.locked);
      else for(const v of t.readings){
        const d=Math.min(R.array(s).range,Math.max(28,F.distance(t,v)*1.25));
        points.push({x:v.x+Math.cos(v.angle)*d,y:v.y+Math.sin(v.angle)*d});
      }
    }
    const bounds=k=>[Math.min(...points.map(v=>v[k])),Math.max(...points.map(v=>v[k]))];
    const [l,r]=bounds('x'),[a,b]=bounds('y');
    const scale=Math.max(.001,Math.min((w-106)/Math.max(45,r-l),(h-68)/Math.max(45,b-a)));
    const x=v=>w/2+(v.x-(l+r)*.5)*scale,y=v=>h/2+(v.y-(a+b)*.5)*scale;
    const cx=x(p),cy=y(p);
    c.strokeStyle='#9fbfd61c';c.lineWidth=1;
    const step=[2,5,10,20,50,100,250,500].find(v=>v*scale>31)||1000;
    c.beginPath();
    for(let i=cx%(step*scale);i<w;i+=step*scale){c.moveTo(i,0);c.lineTo(i,h);}
    for(let j=cy%(step*scale);j<h;j+=step*scale){c.moveTo(0,j);c.lineTo(w,j);}
    c.stroke();c.beginPath();
    for(let i=1;i<=4;i++){const d=step*i*scale;c.moveTo(cx+d,cy);c.arc(cx,cy,d,0,TAU);}
    c.stroke();c.font='11px monospace';c.fillStyle='#a5bdc8';c.fillText(step+' ly / div',11,h-12);
    c.fillText('↑ N',w-35,19);
    overlay(c,s,x,y,scale,true);
    c.font='bold 12px monospace';
    c.textAlign='center';
    for(const [i,v] of near.entries()){
      const u=x(v.pos),z=y(v.pos);
      c.fillStyle='#0d202b';c.strokeStyle='#9ad0e2';c.beginPath();c.arc(u,z,9,0,TAU);c.fill();c.stroke();
      c.fillStyle='#def5ff';c.fillText('ABC'[i],u,z+4);
    }
    c.strokeStyle='#fff5c3';c.beginPath();c.arc(cx,cy,8,0,TAU);c.stroke();
    c.fillStyle='#ffe2a4';c.beginPath();c.arc(cx,cy,3,0,TAU);c.fill();
    c.fillText('YOU',cx,cy+22);c.textAlign='left';
  }
  const strength=(s,t)=>{
    if(!R.sameChart(s,t))return 0;
    const d=F.distance(R.point(s),t),range=R.array(s).range;
    return d>range?0:Math.round(100*(1-d/(range*1.1)));
  };
  function wave(canvas,now){
    const g=context(canvas);
    if(!g)return;
    const {c,w,h}=g,base=h-23,accent=getComputedStyle(dialog).getPropertyValue('--pan-accent').trim()||'#ffcb7a';
    c.font='10px monospace';c.textAlign='center';
    c.strokeStyle='#adc6da24';c.fillStyle='#b9c9d4';
    for(let n=0;n<=100;n+=2){
      const x=n*w/100;
      c.beginPath();c.moveTo(x,n%10?base-4:3);c.lineTo(x,base+3);c.stroke();
      if(n%10===0&&n>0&&n<100)c.fillText(n,x,h-5);
    }
    const data=rows.map(v=>({freq:v.freq,amp:levels.get(v.id)}));
    const path=new Path2D();
    for(let i=0;i<=w;i+=1.5){
      const f=i*100/w;
      let z=.04+.013*Math.sin(i*1.73+now*.002)+.018*Math.cos(i*.29+now*.006);
      for(const v of data){
        const d=f-v.freq;
        const peak=Math.exp(-d*d*.75)*.68+Math.exp(-d*d*.11)*.19;
        z+=v.amp*peak*(.93+.055*Math.sin(i*.65+now*.01)+.02*Math.sin(i*3.1));
      }
      path.lineTo(i,base-Math.min(.99,z)*base);
    }
    c.lineWidth=1.6;c.strokeStyle=accent;c.stroke(path);
    path.lineTo(w,base);path.lineTo(0,base);path.closePath();
    const grad=c.createLinearGradient(0,0,0,base);
    grad.addColorStop(0,'#ffde973b');grad.addColorStop(1,'#ffffff08');c.fillStyle=grad;c.fill(path);
    c.fillStyle=self().radio?.track?'#77f0d7':'#eff8ff';c.fillRect(dial*w/100-1,2,2,h-4);
  }
  const levels=new Map();
  // Cold sources share the receiver with radio bearings, but never replace a tracked carrier.
  let sweep=null,blink=0,sweepFilter='';
  const positions=[[14,35],[41,22],[69,29],[85,54],[49,53],[24,73],[71,74]];
  function radioHint(s){
    if(!R.hasDetection(s))return '';
    return btn('tab','<span>Transmission detected<small>Record a bearing before leaving this system.</small></span>'+
      '<strong>Long range →</strong>','scope','class="rx-ir-open"');
  }
  function sweepHint(s,local){
    const readings=[R.parallax(s,'rogue'),R.parallax(s,'effect')].filter(Boolean);
    if(!readings.length){
      if(local||lab)return '';
      return '<div class="rx-ir-idle"><small>Parallax · '+R.parallaxRange(s)+' ly</small>'+
        (R.previous(s)?'No unresolved cold sources in range.':'Jump to a different system to capture a second exposure.')+'</div>';
    }
    return readings.map(source=>btn('parallax','<span class="rx-ir-icon" aria-hidden="true"></span>'+
      '<span>'+(R.sweepKinds[source.effect]?.hint||'Unresolved cold source')+'<small>Long range · '+source.baseline.toFixed(1)+' ly between exposures</small></span>'+
      '<strong>Parallax sweep →</strong>',source.effect?'effect':'rogue','class="rx-ir-open"')).join('');
  }
  function sweepReadout(s,source){
    const range=source.ly.toFixed(1)+' ly';
    const closing=source.effect==='closing',lens=source.effect==='lens';
    const icon=closing?'<div class="rx-ghost"><img src="'+esc(shipOverheadArt(s))+'" alt="A reflected image of your own hull"></div>':
      '<canvas id="rx-world" aria-hidden="true"></canvas>';
    const summary=lens?'One star split into two images. The mass in front of it emits no light.':
      closing?'The return matches our hull. Its running lights blink a second before ours.':
      source.rogueKind==='geothermal'?'No host star · Internal heat detected':
      source.rogueKind==='wandering_giant'?'No host star · '+source.moons+' moons':
      'No host star · '+source.bodies+' '+(source.bodies===1?'body':'bodies');
    return icon+'<div><small>'+(lens?'Microlensing':closing?'Range decreasing':'Position locked')+'</small><h3>'+esc(source.name)+'</h3>'+
      '<p>'+(lens?'Dark mass':closing?'Hull match':esc(source.type))+' · '+range+'</p><p>'+summary+'</p></div>';
  }
  function sweepScreen(s){
    const source=R.parallax(s,sweepFilter);
    if(!source)return '<p>This reading is no longer available.</p>'+btn('tab','Back to long range','scope');
    if(!sweep||sweep.source.seed!==source.seed||sweep.source.id!==source.id||sweep.lab!==!!lab){
      sweep={source,lab:!!lab,from:R.previous(s),mode:matchMedia('(prefers-reduced-motion: reduce)').matches?'A':'Auto',
        misses:new Set(),locked:false};
    }
    const {locked}=sweep;
    const instruction=source.effect==='lens'?'Select the star whose light bends and splits.':'Select the point that shifts between exposures.';
    const action=source.effect==='lens'?'Record lens · '+R.sweepKinds.lens.pay+' Mr at port':
      source.effect==='closing'?'Track the signal':lab?'Mark on test chart':'Mark on chart';
    const sky='<canvas id="rx-sky" aria-hidden="true"></canvas>';
    const controls=['Auto','A','B'].map(m=>btn('exposure',m,m,'aria-label="'+
      (m==='Auto'?'Alternate exposures automatically':m==='A'?'Previous exposure A':'Current exposure B')+'"')).join('');
    return '<div class="rx-ir"><div class="rx-line"><h3>Parallax sweep</h3>'+
      '<small>Infrared · '+source.baseline.toFixed(1)+' ly baseline</small></div>'+
      '<div class="rx-sky">'+sky+(locked?
        '<div class="rx-ir-result">'+sweepReadout(s,source)+'</div>':
        '<span id="rx-frame"></span>'+positions.map((p,i)=>btn('source','',i,'style="top:'+p[1]+'%"')).join('')+
        '<span role="status" id="rx-guide">'+(sweep.misses.size?'Fixed star. Try another point.':instruction)+'</span>')+
      '</div><div class="rx-line">'+(locked?btn('mark',action,'',main):
        '<div class="rx-exposures" role="group" aria-label="Compare exposures">'+controls+'</div>')+
      btn('tab','Back to long range','scope')+'</div></div>';
  }
  // Two opposed images of a background star, broadened tangentially by the lens.
  function lensArcs(c,x,y,r){
    c.save();c.translate(x,y);c.rotate(-.63);c.lineCap='round';
    c.globalCompositeOperation='lighter';
    for(const dir of [1,-1]){
      c.rotate(Math.PI);
      const arc=dir>0?1.12:.71,rad=r*(1+dir*.1);
      const half=rad*Math.sin(arc),ramp=c.createLinearGradient(0,-half,0,half);
      ramp.addColorStop(0,'#487fc000');ramp.addColorStop(.27,'#4689be');
      ramp.addColorStop(.54,'#efffff');ramp.addColorStop(.65,'#a5eaff');ramp.addColorStop(1,'#468acf00');
      c.strokeStyle=ramp;
      for(let i=1;i<=27;i++){
        c.lineWidth=Math.max(.72,r*.78*(i/27)**2);
        c.globalAlpha=(dir>0?.25:.17)/(1+(i/7)**3);
        c.beginPath();c.arc(0,0,rad,-arc,arc);c.stroke();
      }
      for(let i=1;i<=145;i++){
        const a=Math.sin(i*49)*arc*.98;
        const scatter=Math.sin(i*89)**5*.116;
        c.lineWidth=Math.max(.54,r*.011);
        c.globalAlpha=.58*(1-Math.abs(a)/arc);
        c.beginPath();c.arc(0,0,rad*(1+scatter),a-.085,a+.06);c.stroke();
      }
    }
    c.restore();
  }
  // Reuse the same sky in two exposures. A dark lens bends the nearby field
  // around a blank centre instead of moving a luminous point across the frame.
  function paintSweep(){
    const g=context(el('sky'));
    if(!g)return;
    const {c,w,h}=g,{source,locked}=sweep;
    const lens=source.effect==='lens'&&sweep.current&&!locked;
    const [px,py]=positions[source.source],cx=w*px/100,cy=h*py/100,r=Math.min(27,w*.047,h*.081);
    let seed=Math.floor(F.random(source.seed)*4294967296);
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<w*h*.014;i++){
      const x=random(),y=i%2?random():.85-.72*x+(random()+random()-1)*.23;
      c.globalAlpha=(i%2?.15+.62*random():.05+.18*random());
      c.fillStyle=i%4?'#bdd8ff':'#ffe3bd';
      const size=.2+random()**3,dx=x*w-cx,dy=y*h-cy;
      if(lens&&dx*dx+dy*dy<r*r*16){
        const d=Math.hypot(dx,dy),a=Math.atan2(dy,dx);
        const shift=(Math.hypot(d,2*r)-d)*.5*(1-(d/(4*r))**2)**2;
        const width=size*(1+2*shift/r);
        c.strokeStyle=c.fillStyle;c.lineWidth=size*1.35;
        c.beginPath();c.arc(cx,cy,d+shift,a-width/(d+shift),a+width/(d+shift));c.stroke();
      }else{
        c.beginPath();c.arc(x*w,y*h,size,0,TAU);c.fill();
      }
    }
    c.globalAlpha=1;
    if(lens)lensArcs(c,cx,cy,r);
    if(locked&&el('world')){
      const globe=context(el('world'));
      if(!globe)return;
      const {w:gw,h:gh,c:gc}=globe;
      if(source.effect==='lens')lensArcs(gc,gw/2,gh/2,.31*Math.min(gw,gh));
      else paintBody(gc,gw/2,gh/2,.43*Math.min(gw,gh),source.type,source.name+' I',null,true);
    }
  }
  function expose(mode){
    clearInterval(blink);
    sweep.mode=mode;
    let current=mode==='B';
    const {source,misses}=sweep;
    for(const button of dialog.querySelectorAll('[data-rx=exposure]'))button.setAttribute('aria-pressed',String(button.dataset.key===mode));
    const flip=()=>{
      const frame=el('frame');
      if(!frame||!dialog.open){clearInterval(blink);return;}
      frame.textContent=current?'B  /  Current · '+name(self()):'A  /  Previous · '+source.from;
      sweep.current=current;
      if(source.effect==='lens')paintSweep();
      for(const button of dialog.querySelectorAll('[data-rx=source]')){
        const i=+button.dataset.key,x=positions[i][0];
        const changed=i===source.source&&current,lens=changed&&source.effect==='lens';
        const left=x+(changed&&!lens?(x<50?9:-9):0);
        button.classList.toggle('rx-lensed',lens);
        button.classList.toggle('rx-closing',changed&&source.effect==='closing');
        button.style.left=left+'%';
        button.disabled=misses.has(i);
        button.setAttribute('aria-label','Source '+(i+1)+', column '+left+(lens?', split image':''));
      }
      current=!current;
    };
    flip();
    if(!dialog.contains(document.activeElement)||document.activeElement.disabled||document.activeElement.dataset.rx==='exposure')
      dialog.querySelector('[data-rx=exposure][aria-pressed=true]').focus({preventScroll:true});
    if(mode==='Auto')blink=setInterval(flip,920);
  }
  function scope(s){
    const t=s.radio?.track;
    rows=lab?(t?[t]:[]):R.contacts(s);
    levels.clear();
    if(!rows.length)return '<div class="rx-band"><div class="rx-line"><strong>Radio watch</strong>'+
      '<span id="rx-lock">Listening</span></div><canvas id="rx-wave" aria-label="Quiet radio spectrum"></canvas>'+
      '<p>No transmission here. The receiver checks each system on arrival and alerts you when it picks up a signal.</p></div>';
    for(const v of rows){
      const power=strength(s,v);
      levels.set(v.id,power?.42+.005*power:0);
    }
    near=R.suggestions(s,t);
    const bearings=(t?.readings||[]).map((v,i)=>'<span class="rx-v'+i+'">'+(i+1)+' · '+unit(v.angle)+' ±'+v.error+'°</span>').join('');
    let title='Transmission detected',help='Tune to the peak and record a bearing before you leave. Take one or two more readings in nearby systems to locate the source.';
    if(t){
      title=R.label(t)+' · '+t.freq.toFixed(1)+' MHz';
      help=R.reason(s,t)||'Ready to record from '+name(s)+'.';
      if(t.readings.length&&!t.locked&&R.reason(s,t)&&levels.get(t.id))help='Choose a different system for the next bearing.';
    }
    const trip=t?.locked?R.approach(s,t):null;
    const go=trip?'<div class="scan-reward">'+esc(FrontierPorts.contactProfile(t).group)+' · '+esc(contactYield(t))+'</div>'+
      '<p>'+trip.ly.toFixed(1)+' ly · '+trip.fuel+' fuel each way</p>'+
      btn('launch','Jump to signal','',main+(trip.error?' disabled':'')):'';
    if(trip)help=trip.error||'Temporary destination. Once you jump out, you cannot return.';
    else if(Frontier.modules.condition(s,'scanner').factor<1)help+=' Scanner interference · allow '+(R.timeFor(s)/1000).toFixed(1)+'s per reading.';
    const route=near.length&&(!trip||trip.ly>F.range(s))?
      '<div class="rx-dest"><small>'+(lab?'Test jump':'Select on star chart')+'</small>'+
      near.map((v,i)=>btn('jump','<b>'+'ABC'[i]+'</b> '+esc(v.name)+' <em>'+(v.transit?'Transit · ':'')+v.ly.toFixed(1)+' ly</em>',v.id)).join('')+'</div>':'';
    return '<div class="rx-band"><div class="rx-line"><strong id="rx-frequency"></strong><span id="rx-level"></span>'+
      '<span id="rx-lock"></span></div><canvas id="rx-wave" aria-label="Carrier spectrum"></canvas>'+
      '<input id="rx-dial" aria-label="Receiver frequency in MHz" type="range" min="0" max="100" step="0.1" value="'+dial+'">'+
      '<div class="rx-line"><span id="rx-hint"></span><progress id="rx-progress" value="0" max="1"></progress>'+
      btn('listen','Record bearing','',main)+'</div></div>'+
      '<div class="rx-grid"><canvas id="rx-map" aria-label="Bearing cones and suggested observation points"></canvas>'+
      '<section class="rx-data"><small>Triangulation  /  '+(t?.locked?'FIX':(t?.readings.length||0)+' of 3')+'</small><h3>'+esc(title)+'</h3>'+
      '<div class="rx-angles">'+bearings+'</div>'+(t?.readings.length?'<p class="rx-transmission">'+esc(kinds[t.kind][3])+'</p>':'')+'<p>'+esc(help)+'</p>'+go+route+
      (t&&!lab?btn('drop',armed?'Confirm release of readings':'Release signal'):'')+
      (lab&&t&&!t.readings.length?btn('tune','Tune test carrier'):'')+'</section></div>';
  }
  function update(now){
    const s=self(),active=s.radio?.track;
    const t=rows.find(a=>levels.get(a.id)&&Math.abs(a.freq-dial)<=.85);
    const closest=rows.filter(v=>levels.get(v.id)).sort((a,b)=>Math.abs(a.freq-dial)-Math.abs(b.freq-dial))[0];
    const delta=closest?Math.abs(closest.freq-dial):Infinity;
    const why=t?(active&&active.id!==t.id?'Release the tracked signal to switch.':R.reason(s,t)):'';
    const acquiring=recording&&t?.id===recording.id;
    if(recording&&!acquiring)recording=null;
    const progress=acquiring?Math.min(1,(now-recording.start)/R.timeFor(s)):0;
    wave(el('wave'),now);
    el('frequency').textContent=dial.toFixed(1)+' MHz';
    el('level').textContent=t?R.label(t)+'  ·  '+strength(s,t)+'%':'Noise floor';
    el('lock').textContent=acquiring?'Reading '+Math.floor(progress*100)+'%':t?'Locked':'Seeking';
    el('hint').textContent=acquiring?'Hold this frequency':why||(t?'Carrier isolated':rows.length?'Tune the slider to a peak':'No new signals here. Try another system.');
    const key=dialog.querySelector('[data-rx="listen"]');
    key.disabled=!!(busy||!t||why||recording);
    el('progress').value=progress;
    FlightAudio.receiver(delta<4?kinds[closest.kind][2]:-1,Math.max(0,1-delta/4));
    if(progress>=1&&!busy){
      recording=null;
      submit('record',{id:t.id,freq:dial});
    }
  }

  const storyName=id=>R.sweepKinds[id]?.name||kinds[id][0];
  function storyText(s,id,q){
    if(q.done)return 'Archived';
    if(id==='closing')return q.stage==='alongside'?'Incoming call · Outer hatch':'Keep flying · '+q.ly.toFixed(2)+' ly and closing';
    if(q.stage==='flight')return 'Keep flying · '+q.jumps+' jumps logged';
    if(q.stage==='watching')return 'Look for the observer in your home system';
    if(q.stage==='quarantine'&&R.choices(s,id,q).culture)return 'In quarantine · '+q.mass+' t';
    if(q.stage==='echo'&&R.choices(s,id,q).answer)return 'Incoming call · Storage bay 04';
    if(id==='cartographer')return 'Return to your home system';
    return s.home?'Land at home · '+esc(F.recordAt(s.seed,R.home(s))?.name||'Homebase'):'Dock at a port in Haven';
  }
  function cards(){
    return Object.entries(state.radio?.stories||{}).map(([id,q])=>
      '<article class="panel mission-card"><small>'+storyText(state,id,q)+'</small><h3>'+storyName(id)+'</h3>'+
      '<p>'+esc(q.notes[0])+'</p><button data-receiver="log">Open signal log</button></article>').join('');
  }
  function homeNotice(s){
    const cards=[];
    const stories=s.radio?.stories;
    if(stories?.returning?.stage==='echo')cards.push('Storage bay 04 · Incoming call');
    if(stories?.organism?.stage==='quarantine')cards.push('Quarantine · Living sample · '+stories.organism.mass+' t');
    return cards.length?'<button class="rx-storage" data-receiver="log">'+cards.join('  /  ')+'  ↗</button>':'';
  }
  // Wait for the flight to end. A short in-world call can be reopened from the persistent log.
  let callTimer,call;
  function dismiss(){
    clearTimeout(callTimer);
    if(call){call.remove();call=null;if(!dialog.open)FlightAudio.receiver();}
  }
  function arrive(old){
    const stories=state.radio?.stories;
    if(!stories)return;
    const id=['closing',...R.anomalies].find(k=>stories[k]&&!stories[k].done&&old?.[k]&&stories[k].notes.length>old[k].notes.length);
    if(!id)return;
    const s=state.location,text=stories[id].notes[0];
    dismiss();
    const show=()=>{
      if(s!==state.location||state.radio?.stories?.[id]?.notes[0]!==text)return;
      if(flight){callTimer=setTimeout(show,350);return;}
      if(dialog.open||document.hidden||state.battle||document.querySelector('dialog[open]'))return;
      call=document.createElement('button');
      call.type='button';call.className='rx-incoming';call.dataset.receiver='log';
      call.innerHTML='<strong>'+storyName(id)+'  ↗</strong>'+esc(text);
      document.body.append(call);
      FlightAudio.receiver(kinds[id]?.[2]??5,.32);
      callTimer=setTimeout(dismiss,6800);
    };
    callTimer=setTimeout(show,500);
  }
  function journal(s){
    const radio=s.radio||{};
    const stories=Object.entries(radio.stories||{}).sort((a,b)=>Number(a[1].done)-Number(b[1].done));
    const actions=lab&&stories.some(([,q])=>!q.done)?'<div class="rx-line">'+btn('next','Simulate jump')+
      btn('back','Jump home')+btn('dock','Land at home')+'</div>':'';
    return '<div class="rx-list">'+actions+
      stories.map(([id,q])=>{
        const opts=R.choices(s,id,q);
        return '<article><small>'+storyText(s,id,q)+'</small><h3>'+storyName(id)+'</h3>'+
          (q.map?'<p>'+q.map.map(v=>esc(v.name)).join(' → ')+'</p>':'')+
          q.notes.map((v,i)=>'<p class="'+(i?'rx-old':'')+'">'+esc(v)+'</p>').join('')+
          Object.entries(opts).map(([key,[label]])=>btn('decide',label,id+'/'+key)).join('')+'</article>';
      }).join('')+
      (radio.journal||[]).filter(q=>!radio.stories?.[q.kind]).map(q=>'<article><small>'+
        (q.kind==='lens'?'Parallax':q.freq.toFixed(1)+' MHz')+' · via '+esc(q.from)+'</small><h3>'+(R.sweepKinds[q.kind]?.name||kinds[q.kind][1])+'</h3><p>'+
        esc(q.message)+'</p></article>').join('')+
      (!radio.journal?.length&&!stories.length?'<p>Recovered transmissions and ongoing investigations will appear here.</p>':'')+'</div>';
  }
  function equipment(s){
    const level=s.radio?.tier||0;
    return '<div class="rx-list"><p>Balance <b>'+FrontierPorts.wallet(s)+' Mr</b> · Install at a port or homebase. Your array moves with you between ships.</p>'+
      R.arrays.map((a,i)=>'<article class="rx-line"><h3>'+a.name+'</h3><span>Radio '+a.range+' ly · ±'+a.error+'°</span><span>Parallax '+a.infrared+' ly</span>'+
        (level>=i?'<b>'+(i===level?'Installed':'Acquired')+'</b>':btn('upgrade','Install · '+a.cost+' Mr',i,i===level+1?main:'disabled'))+'</article>').join('')+
      '<p>Array III and Experimental can localize with two bearings if they cross at 30° to 150°. Otherwise take a third reading off the first baseline.</p>'+
      (s.radio?.cultivated?'<p>Biological filter active · 1 s faster acquisition</p>':'')+'</div>';
  }
  function labPage(){
    return '<div class="rx-list"><h3>Signal lab</h3><p>Simulated flight · test jumps restore fuel. Nothing here changes your pilot.</p>'+
      '<label>Array <select id="rx-tier">'+R.arrays.map((a,i)=>'<option value="'+i+'" '+(i===testTier?'selected':'')+'>'+a.name+' · ±'+a.error+'°</option>').join('')+'</select></label>'+
      '<div class="rx-samples">'+btn('sample-ir','<small>Unresolved cold source</small><strong>Parallax sweep</strong>')+
      Object.entries(R.sweepKinds).map(([id,q])=>btn('sample-effect','<small>Parallax · '+q.hint+'</small><strong>'+q.name+'</strong>',id)).join('')+
      Object.entries(kinds).map(([id,row])=>btn('sample','<small>'+row[1]+'</small><strong>'+row[0]+'</strong>',id)).join('')+'</div>'+
      '</div>';
  }
  function visit(s){
    const t=s.interstice.site,id=t.kind,[title,site,,text]=kinds[id];
    sceneTime=performance.now()-(t.outcome?2100:0);
    return '<canvas id="rx-visit" aria-label="'+site+'"></canvas><div class="rx-arrived">'+
      '<small>'+FrontierPorts.contactProfile(t).group+' · '+title+' · Temporary destination</small><h3>'+site+'</h3><p>'+esc(t.outcome||text)+'</p>'+
      (t.outcome?'':btn('recover',R.jobLabel(id),'',main))+
      btn('depart','Jump to '+esc(name(s))+' · '+t.returnFuel+' fuel')+'</div>';
  }
  function encounter(canvas,t,now){
    const g=context(canvas);
    if(!g)return;
    const {w,h,c}=g,seconds=(now-sceneTime)/1000;
    const f=matchMedia('(prefers-reduced-motion: reduce)').matches?1:Math.min(1,seconds/2.1);
    const v=Math.sin(Math.PI*f)**2,phase=f*f*(3-2*f);
    const color=({organism:'#6afab0',cartographer:'#be95ff',ancient:'#ffd88b',returning:'#fd706a'})[t.kind]||'#75d4fc';
    c.save();c.translate(w/2,h/2);
    for(let i=1;i<=360;i++){
      const a=i*2.39996,u=Math.cos(a),b=Math.sin(a);
      const d=(i*.413563+phase*1.6)%1;
      const r=6+d*d*w*.65;
      c.strokeStyle='rgba(198,228,252,'+(.18+.64*d)+')';c.lineWidth=.5+(i%5)/5;
      c.beginPath();c.moveTo(u*r,b*r);c.lineTo(u*(r+1+v*r*.9),b*(r+1+v*r*.9));c.stroke();
    }
    const size=Math.min(w*.75,h*.83)*(.03+.97*phase**3),glow=c.createRadialGradient(0,0,0,0,0,size*.9);
    glow.addColorStop(0,color+'65');glow.addColorStop(.4,color+'1e');glow.addColorStop(1,color+'00');
    c.fillStyle=glow;c.fillRect(-size,-size,size*2,size*2);
    ContactArt.drawClose(c,t,0,0,size*.89,seconds);
    c.restore();FlightAudio.receiver(kinds[t.kind][2],.56);
    if(f===1)dialog.querySelector('.rx-arrived').classList.add('visible');
  }
  function tick(now){
    if(!dialog.open)return;
    frame=requestAnimationFrame(tick);
    if(now-last<33)return;
    last=now;
    if(page==='scope')update(now);
    if(page==='visit')encounter(el('visit'),self().interstice.site,now);
  }
  function draw(){
    const s=self(),t=s.radio?.track,gear=R.array(s);
    FlightAudio.receiver();
    cancelAnimationFrame(frame);
    clearInterval(blink);
    const panels={...(!lab?{local:'Local contacts'}:{}),scope:R.hasDetection(s)?'Long range · 1':'Long range',log:'Signal log',...(!lab?{archive:'Data'+(s.fieldReports?.length?' · '+s.fieldReports.length:'')}:{}),gear:'Arrays'};
    if(F.debugMode(state))panels.lab='Signal lab';
    const active=page==='parallax'?'scope':page;
    const tabs=page==='visit'?'':Object.entries(panels).map(([key,title])=>btn('tab',title,key,'aria-pressed="'+(active===key)+'"')).join('');
    const trail=s.discoveries?.escort;
    const echo=trail?.step>=2&&!trail.done?btn('escort','⚠ '+(trail.step>=3?'Duplicate transponder · 7 ly astern':'Unaccounted load · Capacitor recharge −18%')+'  →'):'';
    const content=page==='local'?echo+radioHint(s)+sweepHint(s,true)+LocalScan.screen():page==='parallax'?sweepScreen(s):
      page==='lab'?labPage():page==='archive'?dataArchive():page==='log'?journal(s):page==='gear'?equipment(s):page==='visit'?visit(s):sweepHint(s,false)+scope(s);
    dialog.innerHTML='<header><div><small>'+(lab?'Simulation · ':'')+esc(lab?name(s):systemName(F.originFor(s)))+'</small><h2>Scanner</h2></div>'+
      '<div class="rx-hardware">'+gear.name+'<small>'+gear.range+' ly · ±'+gear.error+'°</small></div>'+
      btn('close','×','','aria-label="Close scanner"')+'</header><nav>'+tabs+
      (lab?btn('leave','End simulation'):'')+'</nav><div class="rx-content">'+content+
      '<div role="status" id="rx-note">'+esc(note)+'</div></div>';
    if(page==='local')LocalScan.paint(dialog);
    if(page==='parallax'&&el('sky')){
      paintSweep();
      if(sweep.locked)dialog.querySelector('[data-rx=mark]').focus({preventScroll:true});
      else expose(sweep.mode);
    }
    if(page==='scope'){
      if(!rows.length){wave(el('wave'),performance.now());return;}
      el('dial').oninput=e=>{dial=+e.target.value;armed=false;update(performance.now());};
      plot(el('map'),s,t);
      update(performance.now());
    }
    if(page==='scope'||page==='visit')frame=requestAnimationFrame(tick);
  }
  function sample(kind){
    if(!Object.hasOwn(kinds,kind)||busy||dialog.open)return;
    dismiss();
    simulatorSession=true;
    testTier=0;lab=R.lab(kind);page='scope';dial=50;note='';armed=false;recording=null;
    dialog.showModal();draw();
  }
  function open(tab,resolved=[]){
    if(tab==='lab'&&!F.debugMode(state))return;
    if(flight||restricted(state)||practiceFit){
      $('feedback').textContent='Finish your current flight activity before using the scanner.';return;
    }
    dismiss();
    LocalScan.reset(resolved);
    simulatorSession=false;
    lab=null;sweepFilter='';page=tab==='parallax'&&!R.parallax(state)?'scope':tab;note='';armed=false;recording=null;
    dial=state.radio?.track?.freq??50;
    dialog.showModal();draw();
  }
  async function submit(op,args={}){
    if(busy)return;
    busy=true;note='';
    const cmd={type:'receiver',op,...args};
    const simulated=lab;
    try{
      if(lab){
        const result=R.act(lab,cmd);
        if(result.error)throw new Error(result.error);
        lab=result.state;
      }else{
        if(op==='launch'){
          dialog.close();
          view='chart';
          orbitalFocus=orbitalPhoto=orbitalSignal=orbitalMenu=puzzle=null;
          selected=state.location;
          render();
        }
        if(!await change(cmd)){
          if(op==='launch'&&!state.interstice&&!dialog.open)dialog.showModal();
          throw new Error($('feedback').textContent||'Receiver busy. Try again.');
        }
      }
      if(!dialog.open)return;
      const s=self(),t=s.radio?.track;
      if(op==='parallax'){
        sweep=null;
        if(args.effect)page='log';
        else if(lab){
          lab=null;page='lab';note='Test destination charted. Your pilot has not changed.';
        }else selectDestination(args.target);
      }else if(op==='begin'){
        dial=t.freq;
        recording={id:t.id,start:performance.now()};
      }else if(op==='record'){
        note=t.locked?'Location confirmed. Check the return fuel cost.':'Bearing saved. Move across the cone before recording again.';
      }else if(op==='launch'||op==='resolve'){
        page='visit';
      }else if(op==='drop'){
        armed=false;dial=50;
      }
    }catch(error){
      recording=null;note=error.message;
    }finally{
      busy=false;
      if(dialog.open&&(!simulated||lab||page==='lab'))draw();
    }
  }
  function selectDestination(id){
    dialog.close();selected=id;orbitalMenu=orbitalSignal=orbitalPhoto=orbitalFocus=puzzle=null;
    mapCenter=null;view='chart';render();
  }
  dialog.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(!busy&&page==='parallax'&&el('frame')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&/^[ab]$/i.test(e.key))
      expose(e.key.toUpperCase());
  });
  dialog.addEventListener('pointerdown',e=>{
    if(!e.target.closest('[data-rx=source]')||sweep.mode!=='Auto')return;
    // Keep a moving contact under the pointer until the click, even at a frame change.
    clearInterval(blink);
    blink=setTimeout(()=>{if(dialog.open&&el('frame'))expose('Auto');},1400);
  });
  dialog.addEventListener('close',()=>{
    cancelAnimationFrame(frame);clearInterval(blink);FlightAudio.receiver();lab=null;recording=null;
  });
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  dialog.addEventListener('click',e=>{
    e.stopPropagation();
    const key=e.target.closest('button');
    if(!key||busy)return;
    FlightAudio.unlock();
    const {rx:op,key:v}=key.dataset,s=self(),t=s.radio?.track;
    note='';recording=null;
    if(op==='close'){dialog.close();return;}
    if(op==='parallax'){sweepFilter=v;page='parallax';}
    if((op==='sample-ir'||op==='sample-effect')&&F.debugMode(state)){
      sweepFilter=v?'effect':'rogue';
      testTier=+el('tier').value;lab=R.parallaxLab(testTier,v);sweep=null;page='parallax';dial=50;
    }
    if(op==='exposure')return expose(v);
    if(op==='source'){
      if(+v!==sweep.source.source){
        sweep.misses.add(+v);
        el('guide').textContent='Fixed star. Try another point.';
        FlightAudio.play('miss');
        return expose(sweep.mode);
      }
      sweep.locked=true;
      FlightAudio.play('lock');
    }
    if(op==='mark')return submit('parallax',{target:sweep.source.id,source:sweep.source.source,effect:sweep.source.effect,from:sweep.from});
    if(op==='escort'){dialog.close();DiscoveryUI.open('escort');return;}
    if(op==='data-port'&&state.portDock){
      const sites=FrontierPorts.sites(state.seed,portContactSystem(),state.warFront);
      const index=sites.findIndex(site=>site.id===state.portDock);
      if(index>=0){dialog.close();contactPort(index,'archive');}
      return;
    }
    if(op==='contact'){LocalScan.show(dialog,v);return;}
    if(op==='inspect'||op==='analyze'){
      if(!systemScan().some(r=>r.id===v)){note='This contact has cleared.';draw();return;}
      dialog.close();openSystemContact(v,op==='analyze');return;
    }
    if(op==='survey'||op==='tune-local'){dialog.close();LocalScan.survey(op==='tune-local');return;}
    if(op==='tab'){page=v;armed=false;}
    if(op==='sample'&&F.debugMode(state)){
      testTier=+el('tier').value;lab=R.lab(v,testTier);dial=50;page='scope';
    }
    if(op==='leave'&&simulatorSession){dialog.close();return;}
    if(op==='leave'){lab=null;page='scope';dial=state.radio?.track?.freq??50;}
    if(op==='tune'&&lab)dial=t.freq;
    if(op==='listen'){
      const hit=rows.find(v=>Math.abs(v.freq-dial)<=.85);
      if(hit)return submit('begin',{id:hit.id,freq:dial});
    }
    if(op==='drop'){
      if(armed)return submit('drop',{id:t.id});
      armed=true;
    }
    if(op==='jump'){
      if(lab){
        lab=R.travel(lab,v);dial=t.freq;
        note='Test jump complete · '+name(lab);
      }else return selectDestination(v);
    }
    if(lab&&['next','dock','back'].includes(op)){
      const dest=op==='next'?(s.location==='0:0:1'?'0:0:2':'0:0:1'):s.home.system;
      lab=R.travel(s,dest,op==='dock');note=lab.home.docked?'Landed at home':'Arrived at '+name(lab);
    }
    if(op==='launch')return submit('launch',{id:t.id});
    if(op==='recover'&&lab)return submit('resolve',{id:s.interstice.site.id});
    if(op==='depart'&&lab){
      const jump={type:'exit-interstice',target:s.interstice.target};
      const result=F.act(s,jump);
      if(result.error)note=result.error;
      else{
        lab=result.state;
        R.observe(s,lab,jump);
        page='log';note='Returned to '+name(lab)+'.';
      }
    }
    if(op==='upgrade')return submit('upgrade',{tier:+v});
    if(op==='decide'){
      const [kind,action]=v.split('/');
      return submit('decide',{kind,action});
    }
    draw();
  });
  new ResizeObserver(()=>{
    if(dialog.open&&page==='scope'&&el('map'))plot(el('map'),self(),self().radio?.track);
    if(dialog.open&&page==='scope'&&!rows.length&&el('wave'))wave(el('wave'),performance.now());
    if(dialog.open&&page==='parallax'&&el('sky'))paintSweep();
  }).observe(dialog);
  return {open,sample,cards,overlay,arrive,homeNotice};
})();
