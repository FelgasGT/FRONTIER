'use strict';
const CrewCamera=(()=>{
  function session(){
    return {t:0,moves:new Map(),paused:matchMedia('(prefers-reduced-motion: reduce)').matches,
      mode:'room',x:0,y:50,zoom:1};
  }
  function mount(canvas,hull,people,watch,fit,guests,monitor){
    const stage=canvas.closest('.crew-stage'),find=sel=>stage.querySelector(sel);
    const roster=find('.crew-roster'),title=find('.crew-deck-title');
    const pause=find('.crew-pause'),caption=find('.crew-caption');
    const name=caption?.querySelector('strong'),role=caption?.querySelector('small');
    const place=caption?.querySelector('b'),duty=caption?.querySelector('span'),portrait=caption?.querySelector('img');
    const plus=find('.crew-in'),minus=find('.crew-out'),reset=find('.crew-fit');
    const plate=document.createElement('canvas'),base=plate.getContext('2d');
    const accent=getComputedStyle(stage).getPropertyValue('--deck-ink').trim()||'#ffcb7a';
    const id=p=>p.id??'@pilot';
    const craft=new Map(),pointers=new Map();
    let deck,crew=[],highlight=-1,beam,unit,viewport,internal=false,dirty=true;
    let last=0,request=0,active=true,previous,panStart,suppressClick=false;
    let tracking;
    const live={paint,locate,pick,focus,stop,position,trackRepair,dragging:false};
    function trackRepair(actor){
      if(tracking===actor){fitShip();return;}
      watch.zoom=Math.max(watch.zoom,2.6);
      follow(actor);
      tracking=actor;
    }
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
    observer.observe(canvas);
    function refresh(){
      dirty=true;
      pause.textContent=watch.paused?'Resume':'Pause';
      pause.setAttribute('aria-label',pause.textContent+' crew animation');
      reset.textContent=Math.round(watch.zoom*100)+'%';
      plus.disabled=watch.zoom>=8;minus.disabled=watch.zoom<=1;
    }
    function follow(a){
      tracking=null;
      watch.mode='person';watch.id=id(a.p);
      internal=true;
      live.select(deck.rooms.indexOf(a.home.r));
      internal=false;
      const target=CrewMotion.sample(a,watch.t);
      if(watch.zoom>1){watch.x=target.x;watch.y=target.y}
      refresh();
    }
    function focus(room){
      if(internal)return;
      tracking=null;
      watch.mode='room';watch.room=room;
      const r=deck?.rooms.find(r=>r.title===room);
      if(r&&watch.zoom>1){watch.x=r.x;watch.y=r.y}
      refresh();
    }
    function fitShip(){
      tracking=null;
      watch.x=0;watch.y=50;watch.zoom=1;refresh();
    }
    function zoomAt(factor,x=.5,y=.5){
      if(!viewport)return;
      const old=watch.zoom;
      watch.zoom=Math.min(8,Math.max(1,old*factor));
      if(watch.zoom===1)return fitShip();
      const f=1-old/watch.zoom;
      watch.x+=(x-.5)*viewport.w*f;
      watch.y+=(y-.5)*viewport.h*f;
      refresh();
    }
    plus.onclick=()=>zoomAt(1.38);minus.onclick=()=>zoomAt(1/1.38);
    reset.onclick=fitShip;
    pause.onclick=()=>{watch.paused=!watch.paused;refresh()};
    canvas.addEventListener('wheel',e=>{
      e.preventDefault();
      const r=canvas.getBoundingClientRect();
      zoomAt(Math.exp(-Math.max(-180,Math.min(180,e.deltaY*(e.deltaMode===1?16:1)))*.0024),
        (e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height);
    },{passive:false});
    canvas.onkeydown=e=>{
      if(['+','=','-','0','Home'].includes(e.key)){
        e.preventDefault();
        if(e.key==='Home'||e.key==='0')fitShip();
        else zoomAt(e.key==='-'?1/1.38:1.38);
      }
    };
    function gesture(){
      const [a,b]=pointers.values();
      if(!a)return null;
      return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}:a;
    }
    canvas.onpointerdown=e=>{
      if(e.button!==0||!viewport)return;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      panStart=gesture();suppressClick=pointers.size>1;
    };
    canvas.addEventListener('pointermove',e=>{
      if(!pointers.has(e.pointerId)||!panStart)return;
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      const p=gesture(),dx=p.x-panStart.x,dy=p.y-panStart.y;
      if(!live.dragging&&pointers.size<2&&Math.hypot(dx,dy)<4)return;
      tracking=null;
      live.dragging=suppressClick=true;
      const r=canvas.getBoundingClientRect();
      if(p.d&&panStart.d)zoomAt(p.d/panStart.d,(p.x-r.left)/r.width,(p.y-r.top)/r.height);
      if(watch.zoom>1){
        watch.x-=dx*viewport.w/r.width;watch.y-=dy*viewport.h/r.height;
        dirty=true;
      }
      panStart=p;
    });
    canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
      pointers.delete(e.pointerId);panStart=gesture();
      if(!panStart)live.dragging=false;
    };
    function setup(level){
      if(deck&&level!==deck.level){
        watch.mode='room';watch.room=null;fitShip();
      }
      deck=monitor?.control?.decks[level]??CrewMotion.build(hull,level,[...people,...guests.actors],watch.moves);
      for(const r of deck.rooms)if(r.pad!==undefined)r.craft=fit.craft[r.pad];
      if(watch.mode==='person'&&!deck.actors.some(a=>id(a.p)===watch.id))watch.mode='room';
      previous=viewport=null;
      refresh();
      if(monitor)return;
      title.textContent=DeckPlans.plans(hull)[level].name+' deck';
      const count=document.createElement('span');
      count.textContent=deck.actors.filter(a=>!a.p.guest).length+' crew';title.append(count);
      roster.replaceChildren();
      for(const a of deck.actors){
        const p=a.p,b=document.createElement('button');
        b.type='button';b.textContent=p.nick||p.name;b.title=p.name+' · '+p.role+' · '+p.duty;
        b.dataset.locate=id(p);
        if(p.guest){
          if(deck.actors.find(x=>x.p.roleId===p.roleId)!==a)continue;
          b.className='guest-summary';
          b.textContent=p.role+'s · '+guests[p.roleId].total;
          b.dataset.locate=p.roleId;
          b.title='Locate '+p.role.toLowerCase()+'s in '+p.room;
        }
        b.style.setProperty('--role',a.color);
        b.setAttribute('aria-label',p.guest?b.title:'Locate '+p.name+' in '+p.room);
        b.onclick=()=>follow(a);roster.append(b);
      }
    }
    function paint(ship,atlas,level,mark){
      if(!canvas.isConnected||!active)return;
      highlight=mark;dirty=true;
      if(deck?.level===level)return;
      setup(level);
      // The expensive textured plate is shared between frames and zoom levels.
      beam=100*ship.naturalWidth/ship.naturalHeight;
      plate.height=monitor?1728:2880;plate.width=Math.ceil(plate.height*(beam+1)/100);
      unit=plate.height/100;
      function bake(){
        if(!active||!canvas.isConnected||deck.level!==level)return;
        DeckPlans.draw(base,plate.width,plate.height,ship,atlas,hull,level,-1,false,fit,craft);
        base.save();base.translate(plate.width/2,0);base.scale(unit,unit);
        CrewArt.floor(base,deck);base.restore();dirty=true;
      }
      for(const key of fit.craft){
        if(!key)continue;
        if(!craft.has(key)){
          const img=new Image();craft.set(key,img);img.src=hullSprite(key);
        }
        const img=craft.get(key);
        if(!img.complete)img.onload=bake;
      }
      bake();
      if(!request)request=requestAnimationFrame(tick);
    }
    function coords(e){
      const rect=canvas.getBoundingClientRect(),v=viewport;
      return {x:v.x+v.w*((e.clientX-rect.left)/rect.width-.5),y:v.y+v.h*((e.clientY-rect.top)/rect.height-.5)};
    }
    function locate(e){
      if(!viewport)return -1;
      const p=coords(e),i=deck.rooms.findIndex(r=>CrewMotion.contains(r,p));
      canvas.title=i<0?'Scroll to zoom · Drag to pan':deck.rooms[i].title;
      return i;
    }
    function pick(e){
      if(!viewport||suppressClick)return true;
      const p=coords(e);
      let nearest=null,best=Math.min(2.4,1.15+viewport.h*.012);
      for(const w of crew){
        const d=Math.hypot(w.x-p.x,w.y-p.y);
        if(d<best){nearest=w.actor;best=d}
      }
      if(!nearest)return false;
      follow(nearest);return true;
    }
    function label(subject,r){
      const a=subject?.actor,p=a?.p;
      const where=subject?.destination?'To '+subject.destination.title:subject?.room?.title||r.title;
      const response=deck.response,job=response&&crew.find(w=>w.actor===response.actor);
      if(previous?.where===where&&previous.a===a&&previous.response===response&&previous.phase===job?.repair)return;
      previous={where,a,response,phase:job?.repair};
      if(monitor){monitor.read(r,p,job);return;}
      portrait.hidden=!p?.portrait;
      if(p?.portrait)portrait.src=p.portrait;
      name.textContent=p?.nick||p?.name||r.title;
      name.title=p?.name||r.title;
      role.textContent=p?.role||'Room';
      place.textContent=p?where:'In this room';
      const here=deck.actors.filter(a=>!a.p.guest&&a.home.r===r).map(a=>a.p.nick||a.p.name);
      for(const kind of ['passenger','prisoner']){
        const g=guests[kind];
        if(g.room===r.title&&g.total)here.push(g.total+' '+kind+(g.total===1?'':'s'));
      }
      duty.textContent=p?.duty||here.join(' · ')||'No crew assigned';
      caption.style.setProperty('--role',a?.color||accent);
      for(const b of roster.children)b.setAttribute('aria-pressed',!!p&&b.dataset.locate===(p.guest?p.roleId:id(p)));
    }
    function render(){
      const dpr=Math.min(devicePixelRatio||1,2);
      const width=Math.round(canvas.clientWidth*dpr),height=Math.round(canvas.clientHeight*dpr);
      if(!width||!height)return;
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
      crew=CrewMotion.frame(deck,watch.t);
      const subject=watch.mode==='person'?crew.find(w=>id(w.actor.p)===watch.id):null;
      if(tracking){
        if(subject?.repair){watch.x=subject.x;watch.y=subject.y;}
        else fitShip();
      }
      const room=deck.rooms.find(r=>r.title===watch.room)||deck.rooms[0];
      const available=monitor?monitor.fitWidth(width/dpr,deck,beam)*dpr:width;
      const scale=watch.zoom*Math.min(available/(beam+1),height/103),w=width/scale,h=height/scale;
      const clamp=(v,n)=>Math.max(-n,Math.min(n,v));
      watch.x=clamp(watch.x,Math.max(0,beam*.5-w*.27));watch.y=50+clamp(watch.y-50,Math.max(0,50-h*.29));
      viewport={x:watch.x,y:watch.y,w,h};
      const c=canvas.getContext('2d');
      c.clearRect(0,0,width,height);
      c.save();c.translate(width/2,height/2);c.scale(scale,scale);c.translate(-watch.x,-watch.y);
      c.drawImage(plate,-plate.width/2/unit,0,plate.width/unit,100);
      if(deck.rooms[highlight]){
        const {x,y,w,h}=deck.rooms[highlight];
        DeckPlans.outline(c,x-w/2,y-h/2,w,h,Math.min(w,h)*.135);
        c.strokeStyle=accent;c.lineWidth=Math.max(.11,1.6*dpr/scale);c.stroke();
      }
      CrewArt.draw(c,deck,crew,watch.t,viewport,subject);
      c.restore();
      const selected=subject?.actor.home.r||room;
      label(subject,selected);
      monitor?.layout(deck,selected,width/dpr,height/dpr,scale/dpr,watch.zoom);
      monitor?.control?.update(watch.t);
    }
    function tick(now){
      if(!active||!canvas.isConnected){stop();return}
      request=requestAnimationFrame(tick);
      const paused=watch.paused||monitor?.control?.frozen;
      if(!dirty&&(paused||now-last<(monitor?48:32)))return;
      const dt=last?Math.min(.1,(now-last)/1000):0;last=now;
      if(!paused)watch.t+=dt;
      dirty=false;render();
    }
    return live;
  }
  return {mount,session};
})();
