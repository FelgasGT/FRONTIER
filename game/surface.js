'use strict';
// Flight and server share surveyed coordinates. The client never quotes its own credits.
(function(factory){
  if(typeof module==='object')module.exports=factory(require('./engine.js'));
  else globalThis.FrontierSurface=factory(Frontier);
})(function(F){
  const groundTypes=new Set([...F.bodyTypes.filter(F.landableBody),...F.moonTypes]);
  const eligible=body=>groundTypes.has(body?.type);
  const reach=178, ceiling=28, limit=32, duration=2.2, exit=55;
  const titles={
    geology:['Shatter cone field','Impact melt basin','Exposed fault scarp'],
    polar:['Glacial caldera','Cryovolcanic vent','Ice fracture network'],
    ocean:['Submerged caldera','Offshore vent','Seabed fracture'],
    volcanic:['Fumarole field','Lava lake','Basalt fissure'],
    ruins:['Buried stone array','Cyclopean observatory','Sunken temple'],
    outpost:['Abandoned refinery','Silent colony','Deserted relay']
  };
  const report={geology:55,outpost:110,ruins:165};
  function course(state,system,key){
    const match=typeof key==='string'&&/^(body|moon)-(0|[1-9]\d?)(?:-(0|[1-9]\d?))?$/.exec(key);
    if(!match||(match[1]==='moon')!==(match[3]!=null))return null;
    const planet=system.planets[+match[2]],body=match[3]!=null?planet?.moons?.[+match[3]]:planet;
    if(!eligible(body))return null;
    const id=system.id+'/'+key,seed=state.seed+'/surface/v1/'+id;
    const roll=tag=>F.random(seed+'/'+tag);
    const practice=system.id==='practice',water=/ocean world/i.test(body.type);
    const geo=water?'ocean':/Ice|Ocean moon/.test(body.type)?'polar':/Volcanic/.test(body.type)?'volcanic':'geology';
    const local=practice||F.distance(F.worldPoint(system),F.mainBubble)<F.mainBubble.radius*1.5;
    const kinds=['geology',practice||roll('relay')<(local?.48:.045)?'outpost':'geology',
      practice||body.type==='Anomalous / Ruin'||roll('relic')<(local?.065:.18)?'ruins':'geology'];
    const lead=state.surfaceLead;
    if(lead?.system===system.id&&lead.body===key&&lead.kind==='outpost')kinds.push('outpost');
    const visited=state.surfaceSurveys?.[id]||0;
    // Keep each landmark clear of sector edges. The starting heading always faces the first return.
    const anchors=[[560,355],[-570,350],[1680,355],[560,-370]];
    const sites=kinds.map((kind,i)=>{
      const variant=i===3?0:(Math.floor(roll('variant')*3)+i)%3;
      const title=i===3?'Silent settlement':titles[kind==='geology'?geo:kind][variant];
      return {i,kind,variant,geo,title,value:report[kind],lead:i===3,logged:!!(visited&(1<<i)),
        seed:Math.floor(roll('paint'+i)*2147483647),
        x:anchors[i][0]+Math.round((roll('x'+i)-.5)*(i?420:88)),
        y:anchors[i][1]+Math.round((roll('y'+i)-.5)*110)};
    });
    const name=F.orbitalName(system,body.name);
    return {name,bodyName:body.name,site:id,system,world:body.type,lunar:/moon/i.test(body.type),water,practice,
      survey:{key,sites},structures:[],props:[],start:[560,690],altitude:47,ceiling:65,scale:.8,w:2240,h:2160};
  }
  function blocked(state){
    if(state.portDock||state.clanDocked||F.logistics.docked(state))return 'Depart before flying a surface survey.';
    if(state.scoop||state.battle||state.sortie||state.interstice)return 'Finish your current flight first.';
    if(!F.surveys(state).includes(state.location))return 'Scan the system first.';
    return '';
  }
  function valid(site,p){
    return [p.x,p.y,p.altitude,p.speed].every(Number.isFinite)&&
      Math.hypot(site.x-p.x,site.y-p.y)<=reach&&p.altitude>=0&&p.altitude<=ceiling&&p.speed>=0&&p.speed<=limit;
  }
  function act(state,system,cmd,ports){
    const error=blocked(state);
    if(error)return {error};
    if(!system||state.location!==cmd.system||system.id!==cmd.system)return {error:'Return to the surveyed system first.'};
    const trip=course(state,system,cmd.body);
    if(!trip||!Array.isArray(cmd.samples)||!cmd.samples.length||cmd.samples.length>trip.survey.sites.length)
      return {error:'No valid surface samples.'};
    const sites=[];
    let mask=state.surfaceSurveys?.[trip.site]||0;
    for(const p of cmd.samples){
      const site=Number.isInteger(p?.i)&&trip.survey.sites[p.i];
      if(!site||!valid(site,p)||(mask&(1<<site.i)))return {error:'Invalid or previously recorded surface sample.'};
      mask|=1<<site.i;
      sites.push(site);
    }
    const next=structuredClone(state);
    (next.surfaceSurveys??={})[trip.site]=mask;
    for(const site of sites)ports.fileReport(next,site.title+' · '+trip.name,site.value);
    const message=trip.name+' · '+sites.map(site=>site.title).join(', ')+' · '+sites.reduce((sum,s)=>sum+s.value,0)+' Mr in survey data. Sell at a port.';
    next.log=[{text:message,kind:'discovery'},...(next.log||[])].slice(0,60);
    return {state:next,message,surface:{body:trip.name,key:cmd.body,sites}};
  }

  function begin(run){
    const {sites}=run.course.survey;
    run.survey={sites:sites.map(site=>({...site,progress:0})),samples:[],value:0};
  }
  const dist=(site,ship)=>Math.hypot(ship.x-site.x,ship.y-site.y);
  function nearest(run){
    const {ship,survey}=run;
    let nearest=null;
    for(const site of survey.sites){
      if(site.logged)continue;
      if(!nearest||dist(site,ship)<dist(nearest,ship))nearest=site;
    }
    return nearest;
  }
  function sample(run,dt){
    const {ship,altitude,survey}=run;
    const site=nearest(run);
    if(!site)return;
    const p={i:site.i,x:ship.x,y:ship.y,altitude,speed:Math.hypot(ship.vx,ship.vy)};
    if(!valid(site,p))return;
    site.progress=Math.min(1,site.progress+dt/duration);
    if(site.progress<1)return;
    site.logged=true;
    survey.samples.push(p);
    survey.value+=site.value;
    survey.last=site;
    survey.until=run.time+3;
    run.flight.tone?.(480,940,.26,'sine',.055);
  }
  function guidance(run,speed){
    if(run.gateClear)return 'J · Return to orbit';
    const target=nearest(run);
    if(!target)return 'All sites logged · Climb to '+exit+' m and press J';
    if(dist(target,run.ship)>reach)return 'Follow the bearing · Enter the scan circle';
    if(run.altitude>ceiling)return 'Descend to '+ceiling+' m or below';
    if(speed>limit)return 'Brake to '+limit+' m/s or below';
    return 'Recording · '+Math.floor(target.progress*100)+'%';
  }
  // Rasterise a ragged height field once per site. The same direction lights the terrain and the ship.
  function relief(ctx,site,{hills,hash}){
    const n=312,mid=n/2,matrix=new Float32Array(n*n),heat=new Float32Array(n*n);
    const tile=document.createElement('canvas');
    tile.width=tile.height=n;
    const t=tile.getContext('2d'),image=t.createImageData(n,n);
    const {seed,variant,geo}=site;
    const tint={ocean:[46,129,137],polar:[143,181,198],volcanic:[86,68,60],geology:[162,127,99]}[geo];
    const vein={ocean:[84,238,238],polar:[56,186,236],volcanic:[255,81,12],geology:[245,193,101]}[geo];
    const bell=x=>Math.exp(-x*x);
    for(let i=0;i<matrix.length;i++){
      const x=i%n-mid,y=Math.floor(i/n)-mid;
      const fault=(hills(x/58,y/58,seed)-.5)*43+(hills(x/19,y/19,seed)-.5)*19+
        (hills(x/7,y/7,seed)-.5)*8+(hash(x,y,seed)-.5)*3;
      const radius=Math.hypot(x,y*1.14)+fault;
      const d=variant===2?Math.abs(y+x*.46+fault):Math.abs(radius-(variant===0?82:55));
      const fissure=variant===2?bell(d/9):bell(Math.max(0,radius-31)/12);
      matrix[i]=fault*.46+21*bell(d/17)+6*bell((d-36)/11)-fissure*12;
      heat[i]=fissure;
    }
    for(let i=n+1;i<matrix.length-n-1;i++){
      const x=i%n-mid,y=Math.floor(i/n)-mid;
      const a=Math.min(1,Math.max(0,(mid-4-Math.hypot(x,y))/62));
      const slope=(matrix[i+1]-matrix[i-1])*.34+(matrix[i+n]-matrix[i-n])*.25;
      const light=.62+.52*Math.tanh(slope)+matrix[i]*.008;
      const f=heat[i]*(.35+.65*hash(x,y,seed));
      for(let j=0;j<3;j++)image.data[i*4+j]=tint[j]*light*(1-f)+vein[j]*f;
      image.data[i*4+3]=255*a*(geo==='ocean'?.72:.89);
    }
    t.putImageData(image,0,0);
    ctx.drawImage(tile,-mid,-mid);
  }
  function landmark(ctx,site,{facility,available,seeded,hills,hash,ground,floatingDeck},x,y){
    const rand=seeded(site.seed);
    ctx.save();ctx.translate(x,y);
    if(site.kind==='geology'){
      relief(ctx,site,{hills,hash});
      ctx.restore();return;
    }
    // Partially buried installations, collapsed spokes and weathered survey markers.
    const fill=ctx.createRadialGradient(0,0,25,0,0,172);
    fill.addColorStop(0,'#090d12ab');fill.addColorStop(1,'#0b070300');
    ctx.fillStyle=fill;ctx.fillRect(-172,-172,344,344);
    ctx.rotate(rand()*1.7);
    const block=(x,y,w,h,top,face)=>{
      ctx.fillStyle='#07090d78';ctx.fillRect(x+6,y+5,w,h);
      ctx.fillStyle=face;ctx.fillRect(x+1,y+2,w,h);
      ctx.fillStyle=top;ctx.fillRect(x,y,w,h);
      ctx.fillStyle='#ffecc550';ctx.fillRect(x,y,w,1);
      ctx.fillStyle='#120e1155';ctx.fillRect(x+w-2,y+2,2,h-2);
      for(let i=0;i<w*h*.29;i++){
        ctx.fillStyle=rand()<.6?'#15100e50':'#f6dfb525';
        ctx.fillRect(x+w*rand(),y+h*rand(),rand()*2.5,rand()*3);
      }
    };
    if(site.kind==='outpost'){
      if(ground.sea)floatingDeck(ctx,{x:0,y:-16,w:223,h:267},2);
      for(let k=0;k<4;k++){
        ctx.rotate(Math.PI*.5);block(-7,0,14,110,'#574d40','#201c1a');
        block(-1,20,2,70,'#a4916e','#201c1a');
      }
      ctx.save();
      if(available){
        ctx.filter='saturate(.38) brightness(.76)';
        ctx.shadowColor='#080708dc';ctx.shadowBlur=6;ctx.shadowOffsetX=8;ctx.shadowOffsetY=6;
      }
      for(const [i,[ox,oy]] of [[-60,-54],[54,-54],[-60,50],[55,52],[0,-112]].entries()){
        ctx.save();ctx.translate(ox,oy);
        const wreck=i===site.variant;
        if(wreck){ctx.rotate(.37);ctx.globalAlpha=.6;}
        const size=i===4?54:87;
        if(available)facility(ctx,[7,5,0,3,6][(i+site.variant)%5],0,0,size,size);
        else {ctx.fillStyle='#484a4b';ctx.fillRect(-30,-27,60,54);}
        ctx.restore();
      }
      ctx.restore();
    }else{
      if(ground.sea)ctx.globalAlpha=.52;
      for(const r of [121,92,42]){
        const n=Math.round(r*.45);
        for(let i=0;i<n;i++){
          ctx.rotate(Math.PI*2/n);
          if(rand()<.18)continue;
          const h=7+rand()*12;
          block(-r*Math.PI/n,r,r*5.7/n,h,rand()<.4?'#a69988':'#817c68','#4a4133');
          if(rand()>.74)block(-3,r-4,6,h+7,'#c9b895','#3f342d');
        }
      }
      for(let i=0;i<8;i++){
        ctx.rotate(Math.PI/4);if(rand()>.21)block(-5,58,10,53,'#797569','#211f25');
      }
      for(let w=56;w>12;w-=12)block(-w/2,-w/2,w,w,'#6c685c','#24201d');
      block(-7,-7,14,14,'#201e27','#34323b');
    }
    for(let i=0;i<780;i++){
      const a=rand()*Math.PI*2,d=rand()*163,s=rand()**3*6+1;
      ctx.globalAlpha=.24+rand()*.45;ctx.fillStyle=ground.rock[i%3];
      ctx.fillRect(Math.cos(a)*d,Math.sin(a)*d,s,s*.66);
    }
    ctx.restore();
  }
  const amber='#ffda91',mint='#84ffe1';
  function markers(ctx,run){
    const {survey,ship}=run;
    ctx.save();
    for(const site of survey.sites){
      if(dist(ship,site)>1400)continue;
      const color=site.logged?'#84ffe18f':site.lead?'#f7baff':amber;
      ctx.lineWidth=1.5;ctx.strokeStyle=color;
      ctx.setLineDash([12,10]);
      ctx.beginPath();ctx.arc(site.x,site.y,reach,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
      if(site.progress&&!site.logged){
        ctx.strokeStyle=mint;ctx.lineWidth=4;
        ctx.beginPath();ctx.arc(site.x,site.y,reach,-Math.PI/2,site.progress*Math.PI*2-Math.PI/2);ctx.stroke();
      }
      const name=(site.logged?'✓ ':'')+(site.lead?'COORDINATES  ':'')+site.title.toUpperCase();
      ctx.font='bold 14px monospace';ctx.textAlign='center';
      const w=ctx.measureText(name).width+18;
      if(Math.abs(ship.y-site.y-reach)<ship.L*.8+16&&Math.abs(ship.x-site.x)<w/2+ship.L*.8)continue;
      ctx.fillStyle='#080e15ed';ctx.fillRect(site.x-w/2,site.y+reach-12,w,24);
      ctx.fillStyle=color;ctx.fillText(name,site.x,site.y+reach+5);
    }
    ctx.restore();
  }
  function hud(ctx,run,width,height){
    const {ship,survey}=run,sites=survey.sites;
    const closest=nearest(run),target=sites.find(s=>!s.logged&&s.lead)||closest;
    ctx.save();ctx.translate(width-99,130);
    ctx.fillStyle='#06141ded';ctx.strokeStyle='#5e8395';ctx.lineWidth=1.4;
    ctx.beginPath();ctx.arc(0,0,82,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.strokeStyle='#365460';
    for(const r of [24,48,72]){ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();}
    for(const site of sites){
      const angle=Math.atan2(site.y-ship.y,site.x-ship.x),d=Math.min(73,dist(site,ship)*.056);
      const x=Math.cos(angle)*d,y=Math.sin(angle)*d;
      ctx.fillStyle=site.logged?'#527584':site.lead?'#f7baff':amber;
      ctx.beginPath();ctx.arc(x,y,site===target?5:3.5,0,Math.PI*2);ctx.fill();
      if(site===target){
        ctx.strokeStyle=ctx.fillStyle;ctx.beginPath();ctx.arc(x,y,9,0,Math.PI*2);ctx.stroke();
      }
    }
    ctx.rotate(ship.a);ctx.fillStyle=mint;ctx.beginPath();ctx.moveTo(9,0);ctx.lineTo(-5,-5);ctx.lineTo(-2,0);ctx.lineTo(-5,5);ctx.closePath();ctx.fill();ctx.restore();
    ctx.save();ctx.translate(width/2,height-51);
    const recent=run.time<survey.until?survey.last:null;
    const item=recent||target;
    const detail=recent?'Recorded '+recent.title+'  +'+recent.value+' Mr':item?
      item.title+'  ·  '+Math.round(dist(ship,item))+' m':'Surface mapped';
    ctx.fillStyle='#06141ded';ctx.fillRect(-247,-29,494,62);
    ctx.textAlign='center';ctx.font='bold 17px monospace';ctx.fillStyle=recent?mint:amber;
    ctx.fillText(detail,0,-6);
    ctx.font='13px monospace';ctx.fillStyle='#d4e5e9';
    ctx.fillText(sites.filter(s=>s.logged).length+'/'+sites.length+' mapped   ·   '+survey.value+' Mr   ·   Climb to 55 m + J to return',0,17);
    if(closest?.progress){ctx.fillStyle=mint;ctx.fillRect(-247,29,494*closest.progress,3);}
    ctx.restore();
  }
  return {eligible,course,blocked,act,begin,sample,guidance,nearest,reach,ceiling,exit,landmark,markers,hud};
});
