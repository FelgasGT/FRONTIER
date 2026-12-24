'use strict';
const ReceiverUI=(()=>{
  const R=Radio,TAU=2*Math.PI;
  const dialog=document.createElement('dialog');
  dialog.className='rx';
  dialog.setAttribute('aria-label','Signal receiver');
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
  let lab=null,page='scope',rows=[],near=[],dial=50,frame=0,last=0,recording=null,busy=false,
    note='',sceneTime=0,art=null,armed=false,testTier=0;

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
    c.fillStyle=t?'#77f0d7':'#eff8ff';c.fillRect(dial*w/100-1,2,2,h-4);
  }
  const levels=new Map();
  function scope(s){
    const t=s.radio?.track;
    rows=lab?(t?[t]:[]):R.contacts(s);
    levels.clear();
    for(const v of rows){
      const power=strength(s,v);
      levels.set(v.id,power?.42+.005*power:0);
    }
    near=R.suggestions(s,t);
    const bearings=(t?.readings||[]).map((v,i)=>'<span class="rx-v'+i+'">'+(i+1)+' · '+unit(v.angle)+' ±'+v.error+'°</span>').join('');
    let title='Find a carrier',help='Tune to a peak and record its bearing. Two more readings from different systems will locate the source.';
    if(t){
      title=R.label(t)+' · '+t.freq.toFixed(1)+' MHz';
      help=R.reason(s,t)||'Ready to record from '+name(s)+'.';
      if(t.readings.length&&!t.locked&&R.reason(s,t)&&levels.get(t.id))help='Choose a different system for the next bearing.';
    }
    const trip=t?.locked?R.approach(s,t):null;
    const go=trip?'<p>'+trip.ly.toFixed(1)+' ly · '+trip.fuel+' fuel round trip</p>'+
      btn('launch','Fly to signal','',main+(trip.error?' disabled':'')):'';
    if(trip)help=trip.error||'The source is between systems. Launch and return here.';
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
      (lab&&!t?.readings.length?btn('tune','Tune test carrier'):'')+'</section></div>';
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

  function storyText(s,id,q){
    if(q.done)return 'Archived';
    if(q.stage==='flight')return 'Keep flying · '+q.jumps+' jumps logged';
    if(q.stage==='watching')return 'Look for the observer in your home system';
    if(q.stage==='quarantine'&&R.choices(s,id,q).culture)return 'In quarantine · '+q.mass+' t';
    if(q.stage==='echo'&&R.choices(s,id,q).answer)return 'Incoming call · Storage bay 04';
    if(id==='cartographer')return 'Return to your home system';
    return s.home?'Land at home · '+esc(F.recordAt(s.seed,R.home(s))?.name||'Homebase'):'Dock at a port in Haven';
  }
  function cards(){
    return Object.entries(state.radio?.stories||{}).map(([id,q])=>
      '<article class="panel mission-card"><small>'+storyText(state,id,q)+'</small><h3>'+kinds[id][0]+'</h3>'+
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
    const id=R.anomalies.find(k=>stories[k]&&!stories[k].done&&old?.[k]&&stories[k].notes.length>old[k].notes.length);
    if(!id)return;
    const s=state.location,text=stories[id].notes[0];
    dismiss();
    const show=()=>{
      if(s!==state.location||state.radio?.stories?.[id]?.notes[0]!==text)return;
      if(flight){callTimer=setTimeout(show,350);return;}
      if(dialog.open||document.hidden||state.battle||document.querySelector('dialog[open]'))return;
      call=document.createElement('button');
      call.type='button';call.className='rx-incoming';call.dataset.receiver='log';
      call.innerHTML='<strong>'+kinds[id][0]+'  ↗</strong>'+esc(text);
      document.body.append(call);
      FlightAudio.receiver(kinds[id][2],.32);
      callTimer=setTimeout(dismiss,6800);
    };
    callTimer=setTimeout(show,500);
  }
  function observer(s,id){
    const q=s.radio?.stories?.cartographer;
    return q?.stage==='watching'&&id===R.home(s)&&s.location===id?
      '<button class="rx-observer" data-receiver="log" title="Silent observer" aria-label="Investigate silent observer"></button>':'';
  }
  function journal(s){
    const radio=s.radio||{};
    const stories=Object.entries(radio.stories||{}).sort((a,b)=>Number(a[1].done)-Number(b[1].done));
    const actions=lab&&stories.some(([,q])=>!q.done)?'<div class="rx-line">'+btn('next','Simulate jump')+
      btn('back','Jump home')+btn('dock','Land at home')+'</div>':'';
    return '<div class="rx-list">'+actions+
      stories.map(([id,q])=>{
        const opts=R.choices(s,id,q);
        return '<article><small>'+storyText(s,id,q)+'</small><h3>'+kinds[id][0]+'</h3>'+
          (q.map?'<p>'+q.map.map(v=>esc(v.name)).join(' → ')+'</p>':'')+
          q.notes.map((v,i)=>'<p class="'+(i?'rx-old':'')+'">'+esc(v)+'</p>').join('')+
          Object.entries(opts).map(([key,[label]])=>btn('decide',label,id+'/'+key)).join('')+'</article>';
      }).join('')+
      (radio.journal||[]).filter(q=>!radio.stories?.[q.kind]).map(q=>'<article><small>'+q.freq.toFixed(1)+' MHz · via '+esc(q.from)+'</small><h3>'+kinds[q.kind][1]+'</h3><p>'+
        esc(q.message)+'</p></article>').join('')+
      (!radio.journal?.length?'<p>Recovered transmissions and ongoing investigations will appear here.</p>':'')+'</div>';
  }
  function equipment(s){
    const level=s.radio?.tier||0;
    return '<div class="rx-list"><p>Balance <b>'+FrontierPorts.wallet(s)+' Mr</b> · Install at a port or homebase. Your array moves with you between ships.</p>'+
      R.arrays.map((a,i)=>'<article class="rx-line"><h3>'+a.name+'</h3><span>'+a.range+' ly</span><span>±'+a.error+'°</span>'+
        (level>=i?'<b>'+(i===level?'Installed':'Acquired')+'</b>':btn('upgrade','Install · '+a.cost+' Mr',i,i===level+1?main:'disabled'))+'</article>').join('')+
      '<p>Array III and Experimental can localize with two bearings if they cross at 30° to 150°. Otherwise take a third reading off the first baseline.</p>'+
      (s.radio?.cultivated?'<p>Biological filter active · 1 s faster acquisition</p>':'')+'</div>';
  }
  function labPage(){
    return '<div class="rx-list"><h3>Signal lab</h3><p>Isolated Haven flight · test jumps restore fuel. Nothing here changes your pilot.</p>'+
      '<label>Array <select id="rx-tier">'+R.arrays.map((a,i)=>'<option value="'+i+'" '+(i===testTier?'selected':'')+'>'+a.name+' · ±'+a.error+'°</option>').join('')+'</select></label>'+
      '<div class="rx-samples">'+Object.entries(kinds).map(([id,row])=>btn('sample','<small>'+row[1]+'</small><strong>'+row[0]+'</strong>',id)).join('')+'</div>'+
      '</div>';
  }
  const sprites={mining:'fitting-bulk-hauler-standard',salvage:'wreck-1',returning:'wreck-2',distress:'wreck-3',military:'enemy-pirate-hammerhead-corvette',organism:'enemy-alien-bioship-leviathan'};
  function visit(s){
    const t=s.radio.track,id=t.kind,[title,site,,text]=kinds[id],[label,pay]=R.jobs[id],trip=R.approach(s,t);
    sceneTime=performance.now();art=null;
    if(sprites[id]){
      art=new Image();art.src=sprites[id]+'.webp?v=1';
    }
    return '<canvas id="rx-visit" aria-label="'+site+'"></canvas><div class="rx-arrived">'+
      '<small>'+title+' · '+trip.ly.toFixed(1)+' ly from '+esc(name(s))+'</small><h3>'+site+'</h3><p>'+text+'</p>'+
      btn('recover',label+(pay?' · +'+pay+' Mr':''),'',main)+btn('pass','Leave site')+
      '<span>Return to '+esc(name(s))+' · '+trip.fuel+' fuel total</span></div>';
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
    c.rotate(-.63+.05*seconds);
    if(art?.naturalWidth){
      const k=size/Math.max(art.naturalWidth,art.naturalHeight),a=art.naturalWidth*k,b=art.naturalHeight*k;
      c.drawImage(art,-a/2,-b/2,a,b);
    }else{
      c.scale(size/200,size/200);
      const grad=c.createLinearGradient(-60,-40,70,50);
      for(const [x,col] of [[0,'#2d3742'],[.28,'#a4a8aa'],[.45,'#282e33'],[.8,'#121721'],[1,'#667782']])grad.addColorStop(x,col);
      c.fillStyle=grad;c.strokeStyle='#b8d5df';c.lineWidth=.6;
      if(['science','civilian'].includes(t.kind)){
        c.fillRect(-90,-3,180,6);
        for(const side of [-1,1])for(let i=0;i<6;i++)for(let j=0;j<7;j++){
          c.fillStyle=j%3===0?'#394f71':'#152b49';c.fillRect(side*(31+i*11),j*7-24,side*10,6);
        }
        c.fillStyle=grad;c.fillRect(-10,-49,20,104);
      }
      const n=t.kind==='ancient'?5:3;
      for(let i=0;i<n;i++){
        c.save();c.rotate(i*2+seconds*.12*(i%2?-1:1));c.lineWidth=7;
        c.strokeStyle=grad;c.beginPath();c.ellipse(0,0,31+i*12,18+i*6,0,0,TAU);c.stroke();
        c.lineWidth=1;c.strokeStyle=color;c.stroke();c.restore();
      }
      c.fillStyle=color;c.shadowColor=color;c.shadowBlur=15;c.beginPath();c.arc(0,0,6+Math.sin(seconds*2),0,TAU);c.fill();
    }
    c.restore();FlightAudio.receiver(kinds[t.kind][2],.56);
    if(f===1)dialog.querySelector('.rx-arrived').classList.add('visible');
  }
  function tick(now){
    if(!dialog.open)return;
    frame=requestAnimationFrame(tick);
    if(now-last<33)return;
    last=now;
    if(page==='scope')update(now);
    if(page==='visit')encounter(el('visit'),self().radio.track,now);
  }
  function draw(){
    const s=self(),t=s.radio?.track,gear=R.array(s);
    FlightAudio.receiver();
    cancelAnimationFrame(frame);
    const panels={scope:'Receiver',log:'Signal log',gear:'Arrays'};
    if(F.debugMode(state))panels.lab='Signal lab';
    const tabs=Object.entries(panels).map(([key,title])=>btn('tab',title,key,'aria-pressed="'+(page===key)+'"')).join('');
    const content=page==='lab'?labPage():page==='log'?journal(s):page==='gear'?equipment(s):page==='visit'?visit(s):scope(s);
    dialog.innerHTML='<header><div><small>'+(lab?'Simulation · ':'')+esc(name(s))+'</small><h2>Signals</h2></div>'+
      '<div class="rx-hardware">'+gear.name+'<small>'+gear.range+' ly · ±'+gear.error+'°</small></div>'+
      btn('close','×','','aria-label="Close signals"')+'</header><nav>'+tabs+
      (lab?btn('leave','End simulation'):'')+'</nav><div class="rx-content">'+content+
      '<div role="status" id="rx-note">'+esc(note)+'</div></div>';
    if(page==='scope'){
      el('dial').oninput=e=>{dial=+e.target.value;armed=false;update(performance.now());};
      plot(el('map'),s,t);
      update(performance.now());
    }
    if(page==='scope'||page==='visit')frame=requestAnimationFrame(tick);
  }
  function open(tab){
    if(tab==='lab'&&!F.debugMode(state))return;
    if(flight||restricted(state)||practiceFit){
      $('feedback').textContent='Finish your current flight activity before using Signals.';return;
    }
    dismiss();
    lab=null;page=tab;note='';armed=false;recording=null;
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
      }else if(!await change(cmd)){
        throw new Error($('feedback').textContent||'Receiver busy. Try again.');
      }
      if(!dialog.open)return;
      const s=self(),t=s.radio?.track;
      if(op==='begin'){
        dial=t.freq;
        recording={id:t.id,start:performance.now()};
      }else if(op==='record'){
        note=t.locked?'Location confirmed. Check the return fuel cost.':'Bearing saved. Move across the cone before recording again.';
      }else if(op==='resolve'){
        page='log';note='Returned to '+name(s)+'.';
      }else if(op==='drop'){
        armed=false;dial=50;
      }
    }catch(error){
      recording=null;note=error.message;
    }finally{
      busy=false;
      if(dialog.open&&(!simulated||lab))draw();
    }
  }
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.addEventListener('close',()=>{
    cancelAnimationFrame(frame);FlightAudio.receiver();lab=null;recording=null;art=null;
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
    if(op==='tab'){page=v;armed=false;}
    if(op==='sample'&&F.debugMode(state)){
      testTier=+el('tier').value;lab=R.lab(v,testTier);dial=50;page='scope';
    }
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
      }else{
        dialog.close();selected=v;orbitalMenu=orbitalSignal=orbitalPhoto=orbitalFocus=puzzle=null;
        mapCenter=null;view='chart';render();
        return;
      }
    }
    if(lab&&['next','dock','back'].includes(op)){
      const dest=op==='next'?(s.location==='0:0:1'?'0:0:2':'0:0:1'):s.home.system;
      lab=R.travel(s,dest,op==='dock');note=lab.home.docked?'Landed at home':'Arrived at '+name(lab);
    }
    if(op==='launch')page='visit';
    if(op==='recover'||op==='pass')return submit('resolve',{id:t.id,pass:op==='pass'});
    if(op==='upgrade')return submit('upgrade',{tier:+v});
    if(op==='decide'){
      const [kind,action]=v.split('/');
      return submit('decide',{kind,action});
    }
    draw();
  });
  new ResizeObserver(()=>{
    if(dialog.open&&page==='scope'&&el('map'))plot(el('map'),self(),self().radio?.track);
  }).observe(dialog);
  return {open,cards,overlay,observer,arrive,homeNotice};
})();
