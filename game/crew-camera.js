'use strict';
const CrewCamera=(()=>{
  function session(){
    return {t:0,moves:new Map(),paused:matchMedia('(prefers-reduced-motion: reduce)').matches,mode:'tour'};
  }
  function mount(canvas,hull,people,watch){
    const stage=canvas.closest('.crew-stage'),find=sel=>stage.querySelector(sel);
    const close=find('.crew-close'),roster=find('.crew-roster'),title=find('.crew-deck-title');
    const tour=find('.crew-tour'),pause=find('.crew-pause'),caption=find('.crew-caption');
    const name=caption.querySelector('strong'),role=caption.querySelector('small');
    const place=caption.querySelector('b'),job=caption.querySelector('span');
    const plate=document.createElement('canvas'),base=plate.getContext('2d');
    const accent=getComputedStyle(stage).getPropertyValue('--deck-ink').trim()||'#ffcb7a';
    const id=p=>p.id??'@pilot';
    let deck,crew=[],sequence=[],highlight=-1,beam,unit,wide,zoom,cam,internal=false,dirty=true;
    let last=0,request=0,active=true,previous;
    const live={paint,locate,pick,focus,stop,position};
    function position(member){
      const a=deck?.actors.find(a=>a.p.id===member);
      if(!a||watch.paused||a.p.off)return;
      const {x,y,angle}=CrewMotion.sample(a,watch.t);
      return {x,y,angle,level:deck.level};
    }
    function stop(){
      active=false;cancelAnimationFrame(request);observer.disconnect();
      plate.width=plate.height=1;
    }
    const observer=new ResizeObserver(()=>{dirty=true;});
    observer.observe(canvas);observer.observe(close);
    function refresh(){
      dirty=true;
      pause.textContent=watch.paused?'Resume':'Pause';
      pause.setAttribute('aria-label',pause.textContent+' crew animation');
      tour.setAttribute('aria-pressed',watch.mode==='tour');
      tour.disabled=!deck?.actors.length;
    }
    function follow(a){
      watch.mode='person';watch.id=id(a.p);
      internal=true;
      live.select(deck.rooms.indexOf(a.home.r));
      internal=false;
      refresh();
    }
    function focus(room){
      if(internal)return;
      watch.mode='room';watch.room=room;
      refresh();
    }
    tour.onclick=()=>{watch.mode='tour';watch.start=watch.t;refresh()};
    pause.onclick=()=>{watch.paused=!watch.paused;refresh()};
    function setup(level){
      if(deck&&level!==deck.level){watch.mode='tour';watch.start=watch.t}
      deck=CrewMotion.build(hull,level,people,watch.moves);
      sequence=deck.actors.slice().sort((a,b)=>Number(!!b.round)-Number(!!a.round)||Number(!!a.p.off)-Number(!!b.p.off));
      if(watch.mode==='person'&&!sequence.some(a=>id(a.p)===watch.id))watch.mode='tour';
      if(watch.mode==='room'&&!deck.rooms.some(r=>r.title===watch.room))watch.mode='tour';
      title.textContent=DeckPlans.plans(hull)[level].name+' deck';
      const count=document.createElement('span');count.textContent=sequence.length+' assigned';title.append(count);
      roster.replaceChildren();
      for(const a of deck.actors){
        const p=a.p,b=document.createElement('button');
        b.type='button';b.textContent=p.nick||p.name;b.title=p.name+' · '+p.role+' · '+p.duty;
        b.style.setProperty('--role',a.color);
        b.setAttribute('aria-label','Follow '+p.name+' in '+p.room);
        b.onclick=()=>follow(a);roster.append(b);
      }
      cam=previous=null;
      refresh();
    }
    function paint(ship,atlas,level,mark){
      if(!canvas.isConnected||!active)return;
      highlight=mark;dirty=true;
      if(deck?.level===level)return;
      setup(level);
      // Rasterise the large room atlas just once per deck. Both cameras sample
      // the same plate and use one simulation clock, even during a camera pan.
      beam=100*ship.naturalWidth/ship.naturalHeight;
      plate.width=1800;plate.height=2160;
      unit=Math.min(plate.height/100,plate.width/beam);
      DeckPlans.draw(base,plate.width,plate.height,ship,atlas,hull,level);
      base.save();base.translate(plate.width/2,plate.height/2-unit*50);base.scale(unit,unit);
      CrewArt.floor(base,deck);base.restore();
      if(!request)request=requestAnimationFrame(tick);
    }
    function coords(e){
      const mini=e.currentTarget===canvas,rect=(mini?canvas:close).getBoundingClientRect();
      const v=mini?wide:zoom;
      return {x:v.x+v.w*((e.clientX-rect.left)/rect.width-.5),y:v.y+v.h*((e.clientY-rect.top)/rect.height-.5)};
    }
    function locate(e){
      if(!wide)return -1;
      const p=coords(e);
      return deck.rooms.findIndex(r=>CrewMotion.contains(r,p));
    }
    function pick(e){
      if(!wide)return false;
      const p=coords(e);
      let nearest=null,best=e.currentTarget===canvas?4:2.45;
      for(const w of crew){
        const d=Math.hypot(w.x-p.x,w.y-p.y);
        if(d<best){nearest=w.actor;best=d}
      }
      if(!nearest)return false;
      follow(nearest);return true;
    }
    close.onclick=e=>{if(!pick(e)){const i=locate(e);if(i!==-1)live.select(i)}};
    function resize(el){
      const dpr=Math.min(devicePixelRatio||1,2);
      const w=Math.round(el.clientWidth*dpr),h=Math.round(el.clientHeight*dpr);
      if(el.width!==w||el.height!==h){el.width=w;el.height=h}
      return w>0&&h>0;
    }
    function draw(el,v,subject,mini){
      const c=el.getContext('2d'),scale=el.width/v.w;
      c.clearRect(0,0,el.width,el.height);
      c.save();c.translate(el.width/2,el.height/2);c.scale(scale,scale);c.translate(-v.x,-v.y);
      c.drawImage(plate,-plate.width/2/unit,50-plate.height/2/unit,plate.width/unit,plate.height/unit);
      if(mini&&deck.rooms[highlight]){
        const {x,y,w,h}=deck.rooms[highlight];
        DeckPlans.outline(c,x-w/2,y-h/2,w,h,Math.min(w,h)*.135);
        c.strokeStyle=accent;c.lineWidth=.36;c.stroke();
      }
      CrewArt.draw(c,deck,crew,watch.t,zoom,subject,mini);
      if(mini){
        c.strokeStyle=accent;c.lineWidth=.21;c.globalAlpha=.73;
        c.strokeRect(zoom.x-zoom.w/2,zoom.y-zoom.h/2,zoom.w,zoom.h);
      }
      c.restore();
    }
    function label(subject,r){
      const a=subject?.actor,p=a?.p;
      const where=subject?.destination?'To '+subject.destination.title:subject?.room?.title||r.title;
      if(previous?.where===where&&previous.a===a&&previous.mode===watch.mode)return;
      previous={where,a,mode:watch.mode};
      name.textContent=p?.nick||p?.name||r.title;
      name.title=p?.name||r.title;
      role.textContent=p?.role||'Room camera';
      place.textContent=p?where:'Assigned crew';
      job.textContent=p?.duty||deck.actors.filter(a=>a.home.r===r).map(a=>a.p.nick||a.p.name).join(' · ')||'No crew assigned';
      caption.style.setProperty('--role',a?.color||accent);
      close.setAttribute('aria-label',[name.title,where,job.textContent].join(' · '));
      Array.from(roster.children).forEach((b,i)=>{
        const current=deck.actors[i]===a;
        b.toggleAttribute('data-tracking',current);
        b.setAttribute('aria-pressed',current&&watch.mode==='person');
      });
    }
    function render(dt){
      if(!resize(canvas)||!resize(close))return;
      crew=CrewMotion.frame(deck,watch.t);
      const idx=Math.floor((watch.t-(watch.start||0))/9)%sequence.length;
      const subject=watch.mode==='room'?null:crew.find(w=>watch.mode==='person'?id(w.actor.p)===watch.id:w.actor===sequence[idx]);
      const room=deck.rooms.find(r=>r.title===watch.room)||deck.rooms[0];
      const target=subject||room;
      // Preserve the hull's aspect ratio at every window size.
      const fit=Math.min(canvas.width/(beam+1),canvas.height/103);
      wide={x:0,y:50,w:canvas.width/fit,h:canvas.height/fit};
      const scale=subject?Math.min(close.width/21,close.height/19):Math.min(close.width/(room.w+7),close.height/(room.h+7));
      const w=close.width/scale,h=close.height/scale;
      const x=target.x*.8,y=target.y;
      if(!cam||watch.paused)cam={x,y};
      const f=1-Math.exp(-dt*5.2);
      cam.x+=(x-cam.x)*f;cam.y+=(y-cam.y)*f;
      zoom={x:cam.x,y:cam.y,w,h};
      draw(canvas,wide,subject,true);draw(close,zoom,subject,false);
      label(subject,room);
    }
    function tick(now){
      if(!active||!canvas.isConnected){stop();return}
      request=requestAnimationFrame(tick);
      if(!dirty&&(watch.paused||now-last<32))return;
      const dt=last?Math.min(.1,(now-last)/1000):0;last=now;
      if(!watch.paused)watch.t+=dt;
      dirty=false;render(dt);
    }
    return live;
  }
  return {mount,session};
})();
