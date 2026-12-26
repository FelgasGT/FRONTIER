// A peaceful objective in the combat flight loop. All distances use its world units.
const EncounterFlight = (() => {
  const types = {
    rescue: {title:'Capsule recovery', action:'Retrieve', result:'Capsule secured', size:36},
    wreck: {title:'Salvage run', action:'Salvage', result:'Winch secured', size:204},
    derelict: {title:'Boarding approach', action:'Board', result:'Airlock sealed', size:298}
  };
  function supports(row) {
    return !!row && !row.pending && !row.resume &&
      (row.kind === 'derelict' || (row.kind === 'rescue' || row.kind === 'wreck') && (row.area === 'field' || row.area === 'space'));
  }
  function create(row,p,binds,limits=globalThis.Frontier.approachLimits) {
    const kind=row.kind, spec=types[kind];
    const hull=kind==='derelict' && globalThis.Frontier?.logistics.hulls[row.hull];
    const size=hull && globalThis.fleetHullArt?.(hull.id)?.length || spec.size;
    // Leave room for a capital ship's bow and for a complete stop with a heavy load.
    const lead=kind==='derelict'?size*.49:kind==='wreck'?size*.26:0;
    const run=Math.min(560,325+p.top*.5);
    const reserved=new Set(['thrust','reverse','left','right','strafeLeft','strafeRight','brake','boost'].map(id=>binds[id]));
    const [match,grab]=[' ','f','r','z','v','c','g','t','j','k','l'].filter(k=>!reserved.has(k));
    p.x=0; p.y=run+lead+p.L*.46;
    const {range,speed:speedLimit,hold}=limits[kind];
    const a={row,...spec,size,range,speedLimit,hold,match,grab,lead,time:0,held:0,finish:0,ready:false};
    track(a,p);
    globalThis.ContactArt?.ready(row);
    return a;
  }
  function track(a,p) {
    // The target drifts across the bow but remains inside the playable space indefinitely.
    const t=a.time;
    a.x=105*Math.sin(t*.065)-21;
    a.y=-70*Math.sin(t*.042);
    a.vx=6.825*Math.cos(t*.065);
    a.vy=-2.94*Math.cos(t*.042);
    a.angle=a.lead?.052*Math.sin(t*.13):.29*Math.cos(t*.27);
    a.ax=a.x-Math.sin(a.angle)*a.lead;
    a.ay=a.y+Math.cos(a.angle)*a.lead;
    a.bx=p.x+Math.cos(p.a)*p.L*.46;
    a.by=p.y+Math.sin(p.a)*p.L*.46;
    // A glancing impact with the docking face pushes the bow clear. No hull damage in this activity.
    if(a.lead && Math.abs(a.bx-a.ax)<a.size*(a.row.kind==='derelict'?.18:.32) &&
        a.by>a.y && a.by<a.ay+8 && p.y>a.ay){
      p.y+=a.ay+8-a.by;
      a.by=a.ay+8;
      if(p.vy<a.vy)p.vy=a.vy+(a.vy-p.vy)*.38;
    }
    a.distance=Math.hypot(a.ax-a.bx,a.ay-a.by);
    // When a long hull turns on the spot, the bow is still moving.
    a.speed=Math.hypot(p.vx-a.vx-p.va*(a.by-p.y),p.vy-a.vy+p.va*(a.bx-p.x));
    const closing=((a.ax-a.bx)*(p.vx-a.vx)+(a.ay-a.by)*(p.vy-a.vy))/Math.max(.01,a.distance);
    a.brake=closing>0 && a.speed>a.speedLimit && closing*closing/(2.4*p.accel)+closing*.17 >= a.distance-a.range*.55;
    a.near=a.distance<=a.range;
    a.ready=a.near && a.speed<=a.speedLimit;
  }
  function step(a,p,dt,holding) {
    if(a.proof) {
      a.finish+=dt;
      return a.finish>=.58;
    }
    a.time+=dt;
    track(a,p);
    // Slip out of range or release the coupling and it must be secured again.
    a.held=a.ready&&holding?Math.min(a.hold,a.held+dt):0;
    if(a.held>=a.hold) a.proof={distance:a.distance,speed:a.speed,hold:a.held};
    return false;
  }
  function camera(g) {
    const a=g.approach,p=g.player;
    const dx=a.x-p.x,dy=a.y-p.y;
    const span=a.size*.59+p.L*.54;
    const space=Math.max(210,g.h-188);
    const scale=Math.min(space/Math.max(385,span*1.35),g.w/Math.max(360,span*1.14),
      space/(Math.abs(dy)+span+75),(g.w*.86)/(Math.abs(dx)+span+75));
    const zoom=g.zoom*Math.max(scale,Math.min(space,g.w)/(span+1150));
    const pull=Math.min(.5,.36*Math.min(space,g.w)/(Math.hypot(dx,dy)*zoom||1));
    const x=p.x+dx*pull;
    const y=p.y+dy*pull+(p.L-a.size)*.22+17/zoom;
    const c=g.cam;
    return c?{x:c.x+(x-c.x)*.18,y:c.y+(y-c.y)*.18,scale:c.scale+(zoom-c.scale)*.10}:{x,y,scale:zoom};
  }
  function line(ctx,x,y,u,v,color,width) {
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
  }
  function draw(ctx,a,scale) {
    const pod=a.row.kind==='rescue', boarding=a.row.kind==='derelict';
    const progress=a.held/a.hold, capture=progress*progress*(3-2*progress);
    const tint=a.ready?'#71f7cb':(a.near||a.brake)?'#ff986d':'#ffd489';
    const x=a.x+(pod?(a.bx-a.x)*capture:0),y=a.y+(pod?(a.by-a.y)*capture:0);
    ctx.save();
    // Debris-field variants share the actual area's scattered, slowly drifting fragments.
    if(a.row.area==='field'||a.row.kind==='wreck') {
      for(let i=1;i<=88;i++){
        const d=95+(i*137)%540,th=i*2.4+a.time*(i%2?.005:-.006);
        const dx=a.x+Math.cos(th)*d*1.52,dy=a.y+Math.sin(th+.34)*d*.89;
        ctx.save();ctx.translate(dx,dy);ctx.rotate(i+a.time*.06);
        ctx.globalAlpha=.22+(i%5)*.084;
        const r=1+(i%9)**2*.087;
        ctx.fillStyle=i%3?'#8f8781':'#9eb1c0';
        ctx.beginPath();ctx.moveTo(-r*.8,-r*.25);ctx.lineTo(r*.4,-r*.74);ctx.lineTo(r,r*.28);ctx.lineTo(-r*.6,r*.57);ctx.fill();
        ctx.fillStyle='#242533';ctx.fillRect(-r*.5,0,r,r*.44);
        ctx.restore();
      }
    }
    ctx.save();ctx.translate(x,y);
    ctx.rotate(a.angle);
    if(pod&&a.proof)ctx.globalAlpha=Math.max(0,1-a.finish*2.9);
    ContactArt.drawFlight(ctx,a.row,0,0,pod?Math.max(a.size,15/scale):a.size,a.time);
    ctx.restore();
    // Show a physical connection from the bow to the target, independent of the screen HUD.
    if(progress){
      const u=a.bx+((boarding?a.ax:x)-a.bx)*Math.min(1,progress*3);
      const v=a.by+((boarding?a.ay:y)-a.by)*Math.min(1,progress*3);
      if(boarding){
        line(ctx,a.bx,a.by,u,v,'#131d29',15);
        line(ctx,a.bx,a.by,u,v,'#809199',11);
        ctx.setLineDash([2,4]);line(ctx,a.bx,a.by,u,v,'#28394a',12);ctx.setLineDash([]);
      }
      ctx.globalCompositeOperation='lighter';
      line(ctx,a.bx,a.by,u,v,'#45edca44',8/scale);
      ctx.setLineDash([5/scale,7/scale]);ctx.lineDashOffset=a.time*46/scale;
      line(ctx,a.bx,a.by,u,v,'#a4ffea',1.8/scale);
    }else{
      ctx.setLineDash([2/scale,7/scale]);
      line(ctx,a.bx,a.by,a.ax,a.ay,tint+'7d',1/scale);
    }
    ctx.restore();
  }
  function hud(ctx,g) {
    const a=g.approach,{w,h,cam}=g;
    const x=w/2+(a.ax-cam.x)*cam.scale,y=h/2+(a.ay-cam.y)*cam.scale;
    const u=w/2+(a.bx-cam.x)*cam.scale,v=h/2+(a.by-cam.y)*cam.scale;
    const tint=a.ready?'#72ffd1':a.near||a.brake?'#ff9b72':'#ffd589';
    const r=a.range*cam.scale;
    ctx.save();
    ctx.shadowColor='#03080e';ctx.shadowBlur=5;
    ctx.strokeStyle=tint;ctx.lineWidth=1.5;
    const arc=(radius,from,to)=>{ctx.beginPath();ctx.arc(x,y,radius,from,to);ctx.stroke();};
    if(x<22||y<54||x>w-22||y>h-110){
      ctx.save();ctx.translate(Math.max(22,Math.min(w-22,x)),Math.max(60,Math.min(h-114,y)));ctx.rotate(Math.atan2(y-h/2,x-w/2));
      ctx.fillStyle=tint;ctx.beginPath();ctx.moveTo(9,0);ctx.lineTo(-6,-7);ctx.lineTo(-6,7);ctx.fill();ctx.restore();
    }else if(!a.proof){
      ctx.globalAlpha=.28;arc(r,0,Math.PI*2);ctx.globalAlpha=1;
      for(let i=0;i<4;i++)arc(r,i*Math.PI/2-.16,i*Math.PI/2+.16);
      if(a.lead>0){arc(5,0,Math.PI*2);arc(9,0,Math.PI*2);}
      if(a.held){ctx.lineWidth=3;arc(r+4,-Math.PI/2,Math.PI*(2*a.held/a.hold-.5));}
    }
    ctx.fillStyle='#ccfff7';ctx.beginPath();ctx.arc(u,v,2.4,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }
  function mount(g,label) {
    const a=g.approach,root=g.dom.root,bar=root.querySelector('.sc-controls');
    root.classList.add('sc-approach');
    g.dom.canvas.setAttribute('aria-label',a.title+'. Match the target speed and hold to connect.');
    const heading=document.createElement('header');
    heading.className='ap-contact';
    const title=document.createElement('strong');
    title.textContent=a.row.name||a.title;
    heading.append(a.title,title);
    const panel=document.createElement('div');
    panel.className='ap-guide';
    panel.innerHTML='<div><small>Bow range</small><b></b></div><div><strong></strong><span></span></div><div><small>Relative speed</small><b></b></div><i></i>';
    const [range,speed]=panel.querySelectorAll('b');
    a.ui={panel,range,speed,bar:panel.querySelector('i'),hint:panel.querySelector('strong'),keys:panel.querySelector('span')};
    const pair=(x,y)=>label(g.binds[x])+'/'+label(g.binds[y]);
    a.ui.keys.textContent=pair('thrust','reverse')+' thrust   ·   '+pair('left','right')+' turn   ·   '+pair('strafeLeft','strafeRight')+' strafe';
    for(const [key,name] of [[a.match,'Match speed'],[a.grab,'Hold to '+a.action.toLowerCase()]]){
      const button=document.createElement('button');
      button.type='button';button.textContent=name+' ';
      const kbd=document.createElement('kbd');kbd.textContent=label(key);button.append(kbd);
      button.onpointerdown=e=>{
        if(g.paused)return;
        e.preventDefault();button.setPointerCapture(e.pointerId);g.keys.add(key);
      };
      button.onpointerup=button.onpointercancel=button.onlostpointercapture=()=>g.keys.delete(key);
      bar.insertBefore(button,bar.querySelector('[data-sc="decks"]'));
      a.ui[key===a.match?'match':'grab']=button;
    }
    root.append(heading,panel);
    a.matchLabel=label(a.match);a.grabLabel=label(a.grab);
    update(g);
  }
  function update(g){
    const a=g.approach,ui=a.ui;
    const hint=a.proof?a.result:a.held?({rescue:'Retrieving',wreck:'Winching',derelict:'Docking'})[a.row.kind]+' · '+Math.floor(100*a.held/a.hold)+'%':
      a.ready?'Hold '+a.grabLabel+' to '+a.action.toLowerCase():a.near||a.brake?'Hold '+a.matchLabel+' to match speed':
      a.distance<a.range*2?'Ease your bow into the ring':'Fly your bow into the ring';
    if(ui.hint.textContent!==hint){ui.hint.textContent=hint;if(!a.held||a.proof)g.dom.status.textContent=hint;}
    const range=Math.ceil(a.distance)+' / '+a.range+' m',speed=(a.speed<.05?0:Math.ceil(a.speed))+' / '+a.speedLimit+' m/s';
    if(ui.range.textContent!==range)ui.range.textContent=range;
    if(ui.speed.textContent!==speed)ui.speed.textContent=speed;
    ui.range.classList.toggle('ap-ok',a.near);ui.speed.classList.toggle('ap-ok',a.speed<=a.speedLimit);
    ui.panel.classList.toggle('ap-ready',a.ready);
    ui.panel.classList.toggle('ap-fast',!a.ready&&(a.near||a.brake));
    ui.match.classList.toggle('ap-held',g.keys.has(a.match));
    ui.grab.classList.toggle('ap-held',a.ready);
    ui.bar.style.transform='scaleX('+(a.held/a.hold)+')';
  }
  return {supports,create,step,camera,draw,hud,mount,update};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=EncounterFlight;
