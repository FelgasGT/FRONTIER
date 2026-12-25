'use strict';
// A second view of the current watch, independent of the replaceable orbit scene.
const ChartDecks=(()=>{
  const panel=document.getElementById('chart-decks'),column=panel.parentElement;
  const find=selector=>panel.querySelector(selector);
  const sessions=new Map();
  let pinned=false,open=false,pinKey,context,live,signature,session,sortie;
  const paths={
    layers:'<path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
    pin:'<g transform="rotate(40 12 12)"><path d="M7 3h10M9 3l-1 8-3 3v1h14v-1l-3-3-1-8M12 15v7"/></g>',
    close:'<path d="M5 5l14 14M19 5 5 19"/>',
    people:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1a6.5 5 0 0 1 13 0v1M16 5a3.3 3.3 0 0 1 0 6.4M18 15q4 1 4 5"/>',
    expand:'<path d="M14 4h6v6M4 14v6h6M4 10V4h6M20 14v6h-6"/>',
    go:'<path d="M8 5l7 7-7 7"/>'
  };
  const icon=k=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[k]+'</svg>';

  function pilot(name){
    const key='frontier.deck-pin.'+name;
    if(key===pinKey)return;
    pinKey=key;
    suspend();sessions.clear();pinned=false;
    try{pinned=localStorage.getItem(pinKey)==='1';}catch{}
    open=pinned;
  }
  function pin(value){
    if(pinned!==value){
      pinned=value;
      try{localStorage.setItem(pinKey,value?'1':'0');}catch{}
    }
    const b=find('.deck-pin');
    if(!b)return;
    b.setAttribute('aria-pressed',String(value));
    b.title=value?'Unpin decks':'Keep decks open during jumps, scans, combat and mining';
    b.setAttribute('aria-label',b.title);
  }
  function suspend(){
    if(sortie)return; // The chart can refresh underneath the active flight.
    if(!pinned)open=false;
    hide();
  }
  function hide(){
    live?.stop();live=null;signature=null;session=null;
    observer.disconnect();
    panel.hidden=true;panel.replaceChildren();
    column.classList.remove('decks-open');
  }
  function toggle(){
    open=!open;
    if(!open)pin(false);
    if(sortie){
      sortie.display();
      sortie.run.onResize();
      return;
    }
    sync();
    resizeFlightView();
  }
  // Measure the actual rails. Their heights change with screen size, layout
  // and any operations below the cockpit.
  function position(){
    const rail=column.querySelector('.claude-rail'),dash=column.querySelector('.claude-dash');
    if(!rail||!dash||panel.hidden)return;
    const rect=column.getBoundingClientRect();
    panel.style.top=Math.round(rail.getBoundingClientRect().bottom-rect.top)+'px';
    panel.style.bottom=Math.round(rect.bottom-dash.getBoundingClientRect().top)+'px';
  }
  const observer=new ResizeObserver(position);
  // Use one monitor and one animation loop, even when the simulator is
  // flying a different hull. The chart keeps its own deck, zoom and pan.
  function enter(root,run){
    hide();
    open=pinned;
    const toggleKey=root.querySelector('[data-sc="decks"]');
    root.append(panel);
    panel.style.removeProperty('top');
    panel.style.removeProperty('bottom');
    sortie={run,toggle,display,close,hit:(...args)=>sortie.control?.hit(...args),
      get visible(){return !panel.hidden;}};
    function display(){
      root.classList.toggle('sc-decks',open);
      toggleKey.hidden=open;
      if(!open){
        hide();sortie.control=null;
        return;
      }
      panel.hidden=false;
      const subject=run.options.state;
      const ship=subject.activeShip+'/'+(F.logistics.hulls[subject.hull??0].id);
      const prior=sessions.get(ship);
      session={level:prior?.level||0,room:prior?.room,watch:prior?{...prior.watch}:CrewCamera.session()};
      showShip(subject);
    }
    function close(){
      hide();
      sortie=null;
      column.append(panel);
      open=pinned;
      sync();
    }
    display();
    return sortie;
  }
  function sync(){
    if(sortie)return;
    const scene=column.querySelector('#inspect .system-art');
    const target=[selected,flight?'flight':puzzle?.mode||'',orbitalFocus?.key||''].join('/');
    if(!pinned&&context&&target!==context)open=false;
    context=target;
    const show=open&&view==='chart'&&scene&&!orbitalPhoto&&(!state.interstice||flight)&&scene.querySelector('.claude-rail');
    for(const key of column.querySelectorAll('[data-chart-decks]'))key.setAttribute('aria-expanded',String(!!show));
    if(!show){
      if(!panel.hidden)suspend();
      return;
    }
    column.classList.add('decks-open');
    panel.hidden=false;
    observer.disconnect();
    for(const el of scene.querySelectorAll('.claude-rail,.claude-dash'))observer.observe(el);
    observer.observe(scene);
    position();
    showShip(state);
  }
  function showShip(subject){
    const hull=F.logistics.hulls[subject.hull??0],ship=subject.activeShip+'/'+hull.id;
    const people=ShipWatch.roster(subject),guests=ShipWatch.guests(subject),fit=DeckPlans.outfit(F,subject);
    const src=shipOverheadArt(subject),title=subject.hull===state.hull?shipDisplayName():hull.name;
    if(sortie){
      panel.classList.add('deck-busy');
      DeckAction.duties(people,sortie.run.mining);
      mount(hull,src,title,people,guests,fit,subject);
      return;
    }
    // A redraw of the star chart must not rebuild the camera or reset the crew.
    const stamp=JSON.stringify([ship,src,title,people,guests,fit]);
    panel.classList.toggle('deck-busy',!!(flight||puzzle));
    if(signature===stamp){
      for(const b of panel.querySelectorAll('.deck-read,.deck-expand'))b.disabled=!!(flight||puzzle);
      return;
    }
    signature=stamp;
    live?.stop();
    if(!sessions.has(ship))sessions.set(ship,{level:0,watch:CrewCamera.session()});
    session=sessions.get(ship);
    mount(hull,src,title,people,guests,fit,subject);
  }

  function mount(hull,src,title,people,guests,fit,subject){
    const decks=DeckPlans.plans(hull),{watch}=session;
    const initial=decks[session.level].rooms.find(r=>r.title===session.room)||decks[session.level].rooms[0];
    session.room=initial.title;watch.room=initial.title;
    const esc=portEscape;
    panel.innerHTML='<header>'+icon('layers')+'<div><strong title="'+esc(title)+'">'+esc(title)+'</strong><small>'+
      esc(title===hull.name?hull.className+' · '+hull.role:hull.name)+'</small></div>'+
      '<span title="Crew aboard, including pilot">'+icon('people')+people.length+' / '+hull.crew.max+'</span>'+
      '<button class="deck-pin">'+icon('pin')+'</button><button class="deck-close" title="Close decks" aria-label="Close decks">'+icon('close')+'</button></header>'+
      '<div class="deck-switch"></div>'+
      '<div class="crew-stage"><canvas class="cutaway-model" role="img" tabindex="0"></canvas>'+
      '<div class="deck-tags"></div><button class="crew-pause"></button>'+
      '<div class="crew-tools"><div class="crew-zoom"><button class="crew-out" aria-label="Zoom out">−</button>'+
      '<button class="crew-fit" title="Fit ship">100%</button><button class="crew-in" aria-label="Zoom in">+</button></div>'+
      '<button class="deck-expand" title="Open in Ship" aria-label="Open full deck view">'+icon('expand')+'</button></div></div>'+
      '<button class="deck-read" title="Manage this room in Ship"></button>';
    pin(pinned);
    find('.deck-pin').onclick=()=>pin(!pinned);
    find('.deck-close').onclick=toggle;
    const manage=find('.deck-expand'),readout=find('.deck-read');
    manage.disabled=readout.disabled=!!(sortie||flight||puzzle);
    manage.onclick=readout.onclick=()=>{if(!flight&&!puzzle)WatchUI.open(false,session.room);};
    const canvas=find('canvas');
    const labels=find('.deck-tags');
    const pause=find('.crew-pause');
    let lastRoom,lastWidth,lastHeight,working;
    function read(r,person,job){
      const worker=job?.actor.p;
      if(working||job?.repair==='working')lastRoom=null;
      working=job?.repair==='working'?job:null;
      if(working){
        if(!person&&r===working.room)person=worker;
        if(person===worker)r=working.room;
      }
      const team=people.filter(p=>p.room===r.title);
      const group=[guests.passenger,guests.prisoner].find(g=>g.room===r.title&&g.total);
      const lead=person||team[0];
      const member=lead?.id&&subject.crew?.members?.find(m=>m.id===lead.id);
      const picture=member?'<img alt="" src="'+FrontierCrew.portrait(member,88)+'">':icon(lead||group?'people':'layers');
      let who='Unassigned',duty='No crew on watch';
      if(lead){
        who=(lead.nick||lead.name)+' · '+lead.role;
        duty=lead.duty;
        if(lead===worker){
          if(job.repair==='working')duty='Welding damaged fittings';
          if(job.repair==='running')duty='Responding to '+job.destination.title;
          if(job.repair==='returning')duty='Returning to post';
        }
        if(!person&&team.length>1)who+=' +'+(team.length-1);
      }else if(group){
        who=group.total+(group===guests.prisoner?' detained':' aboard');
        duty=group===guests.prisoner?'In secure custody':'Passengers and survivors';
      }else if(r.pad!==undefined){
        who=F.logistics.hulls.find(h=>h?.id===fit.craft[r.pad])?.name||'Empty pad';
        duty='Flight deck';
      }else if(r.turret!==undefined){
        who=fit.weapons[r.turret]?.name||'Empty mount';duty='Turret';
      }
      readout.innerHTML=picture+'<span><b>'+esc(r.title)+'</b><strong>'+esc(who)+'</strong><small title="'+esc(duty)+'">'+esc(duty)+'</small></span>'+icon('go');
    }
    function layout(deck,r,width,height,scale,zoom){
      if(pause.classList.contains('paused')!==watch.paused)pause.classList.toggle('paused',watch.paused);
      if(zoom!==1){
        if(lastRoom){labels.replaceChildren();lastRoom=null;}
        return;
      }
      if(lastRoom===r&&width===lastWidth&&height===lastHeight)return;
      lastRoom=r;lastWidth=width;lastHeight=height;
      drawTags(labels,deck,r,width,height,scale,working);
    }
    // Leave room for callouts beside the outermost rooms, even on wide hulls.
    function fitWidth(w,deck,beam){
      if(w<226)return w;
      const extent=Math.max(...deck.rooms.map(r=>Math.abs(r.x)+r.w/2));
      return Math.min(w*.57,(beam+1)*(w-2*labelEdge(w)-10)/(2*extent));
    }
    const monitor={read,layout,fitWidth};
    if(sortie)monitor.control=sortie.control=DeckAction.mount(panel,sortie.run,hull,people,guests,session,actor=>live.trackRepair(actor));
    live=CrewCamera.mount(canvas,hull,people,watch,fit,guests,monitor);
    DeckPlans.mount(canvas,find('.deck-switch'),hull,src,{
      live,compact:true,level:session.level,room:session.room,
      onLevel:i=>{session.level=i;},
      onRoom:(name,initial)=>{session.room=name;if(!initial)live.focus(name);}
    });
    if(decks.length===1)find('.deck-switch').textContent=decks[0].name+' deck';
  }
  // Attach labels to occupied compartments. Keep the selected room even if
  // empty. The vertical lanes avoid the pause and zoom controls.
  const labelEdge=width=>Math.min(Math.max(74,width*.24),86);
  function drawTags(layer,deck,selected,width,height,scale,working){
    const limit=Math.min(3,Math.floor((height-75)/47));
    layer.replaceChildren();
    if(limit<1||width<226)return;
    const groups=[[],[]],lines=[];
    const wanted=deck.rooms.map((r,i)=>({r,i,actors:deck.actors.filter(a=>(a===working?.actor?working.room:a.home.r)===r)}))
      .filter(o=>o.r===selected||o.actors.length)
      .sort((a,b)=>Number(b.r===selected)-Number(a.r===selected)||Number(a.r.x===0)-Number(b.r.x===0));
    for(const entry of wanted){
      const x=entry.r.x;
      const side=x===0?Number(groups[0].length>groups[1].length):Number(x>0);
      if(groups[side].length<limit)groups[side].push(entry);
    }
    groups.forEach((items,side)=>{
      const sign=side?1:-1;
      let previous=3;
      items.sort((a,b)=>a.r.y-b.r.y).forEach(({r,i,actors},j)=>{
        const x=width/2+(r.x+sign*r.w*.5)*scale,y=height/2+(r.y-50)*scale;
        const cy=Math.min(height-63-47*(items.length-j-1),Math.max(previous+47,y));
        previous=cy;
        const b=document.createElement('button'),person=actors[0]?.p;
        const active=r===selected,span=document.createElement('small');
        b.textContent=r.title;b.title='Locate '+r.title;
        b.className=side?'starboard':'port';
        b.setAttribute('aria-pressed',String(active));
        if(person){
          span.style.setProperty('--role',actors[0].color);
          span.textContent=(person.nick||person.name)+(actors.length>1?' +'+(actors.length-1):'');
          b.append(span);
        }
        const edge=labelEdge(width);
        b.style.top=cy+'px';b.style.width=(edge-9)+'px';
        b.onclick=()=>live.select(i);
        layer.append(b);
        const tx=side?width-edge:edge,elbow=x+sign*Math.min(Math.abs(tx-x)*.55,Math.abs(cy-y));
        lines.push('<g stroke="'+(active?'var(--pan-accent)':'var(--pan-label-ink)')+'" opacity="'+(active?1:.7)+'">'+
          '<path d="M'+tx+' '+cy+' H'+elbow+' L'+x+' '+y+'" fill="none"/>'+
          '<circle cx="'+x+'" cy="'+y+'" r="2" fill="var(--pan-well)"/></g>');
      });
    });
    layer.insertAdjacentHTML('beforeend','<svg aria-hidden="true">'+lines.join('')+'</svg>');
  }
  return {sync,pilot,suspend,toggle,enter};
})();
