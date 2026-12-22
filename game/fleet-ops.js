'use strict';
const FleetOps=(()=>{
  const P=FrontierPorts;
  const dialog=document.createElement('dialog');
  dialog.className='pilot-dialog discovery-terminal fleet-console';
  dialog.setAttribute('aria-label','Fleet operations');
  document.body.append(dialog);
  const title=f=>F.factionNames[f]||'Independent';
  const colors=['#68e6ff','#ff8566','#ffdb83'];
  let stop=null;
  function summary(r){
    if(!r)return '';
    const war=r.sides.length?(r.winner>=0?title(r.sides[r.winner])+' secured sector':'⚔ War zone · '+r.scores.join(' / ')):'';
    const aid=r.relief?'Shortage · '+r.relief.name+' × '+r.relief.units:'';
    return [r.zone,war,aid].filter(Boolean).join(' · ');
  }
  const mapCache=new Map();
  function mapFlag(record){
    if(record.id===state.location&&state.portMarket?._front?.epoch===Math.floor(Date.now()/43200000)&&
       state.portMarket._front.scores.some(n=>n>=3))return false;
    const epoch=Math.floor(Date.now()/43200000);
    const cached=mapCache.get(record.id);
    if(cached?.epoch===epoch)return cached.active;
    const star=worldStore.surveyed(state.seed,record);
    if(!star)return false;
    const site=P.sites(state.seed,star)[0];
    const active=!!site&&!!P.situation(star,site,Date.now()).sides.length;
    mapCache.set(record.id,{epoch,active});
    return active;
  }
  function reliefInfo(m,systems){
    const r=m.front;
    if(!r)return '';
    const clock='Watch ends '+new Date(r.until).toLocaleTimeString();
    const aid=r.relief;
    const suppliers=aid?systems.filter(x=>x.id!==m.id&&x.exports?.includes(aid.name)).slice(0,3):[];
    const causes=r.sides.length?'Fleet mobilization':aid&&r.cargo===aid.id?'Supply disruption':'Local demand';
    return '<p>'+clock+'</p>'+(aid?'<p>'+causes+' · '+aid.stock+' / '+aid.target+' '+aid.name+
      ' · '+aid.price+' Mr per unit. Passive recovery in about '+aid.units+' h if trade and production hold steady.</p>'+
      (suppliers.length?'<div class="actions">Known exporters '+suppliers.map(x=>'<button data-economy-system="'+x.id+'">'+portEscape(x.name)+'</button>').join('')+'</div>':''):'');
  }
  function report(star){
    const site=P.sites(state.seed,star)[0];
    if(!site)return null;
    const ledger=star.id===state.location?state.portMarket||{}:{};
    const r=P.report(state,star,site,ledger,Date.now());
    return {...r,...P.profile(star,site)};
  }
  function intel(star){
    const r=report(star);
    if(!r)return orbitalStat('⌖','Settlement','No public ports');
    const local=star.id===state.location;
    return orbitalStat('⌖',title(r.owner)+' · '+r.focus,
      '<button class="front-link" data-front="'+star.id+'">'+(local?summary(r):r.zone+(r.sides.length?' · ⚔':''))
      +' · '+r.population.toLocaleString()+' ↗</button>');
  }
  function contact(star){
    const r=report(star);
    if(!r||!r.relief&&(!r.sides.length||r.winner>=0))return [];
    return [{id:'front',name:r.sides.length&&r.winner<0?'War zone':'Relief convoy',site:summary(r),kind:'front'}];
  }
  function service(){
    const fault=state.systemFault;
    return !fault?'':'<section class="panel fleet-repair"><b>⚠ '+fault.part+' · '+(fault.bypass?'90% · bypass until jump':'65% output')+
      '</b> · Yard repair +30 Mr <button data-field="fix">Patch · 3 alloy + 1 crystal</button> '+
      (fault.bypass?'':'<button data-field="bypass">Emergency bypass</button>')+'<span role="status"></span></section>';
  }
  function show(content){
    dialog.innerHTML=content;
    if(!dialog.open)dialog.showModal();
  }
  function briefing(sim=false){
    const star=worldStore.surveyed(state.seed,F.recordAt(state.seed,state.location))||
      F.generateSystem(state.seed,F.recordAt(state.seed,state.location));
    const r=sim?{sides:['vane_krupp','freehold'],scores:[0,0],winner:-1,relief:{name:'Medical supplies',units:8,price:64},zone:'Borderlands'}:report(star);
    if(!r)return;
    dialog.oncancel=null;
    const war=r.sides.length&&r.winner<0;
    const button=(side,text)=>'<button data-join="'+side+'">'+text+'</button>';
    show('<header><small>'+ (sim?'SIMULATION · NO SAVE':portEscape(systemName(star)))+'</small><button data-exit>×</button></header>'+
      '<h2>'+summary(r)+'</h2>'+
      (war?'<p>First to three carrier kills secures the sector this watch. Support earns 300 Mr, +5 standing and −3 with the opposition. Fighting both costs 5 standing with each. Destroy both to reset the front and collect 450 Mr.</p><div class="actions">'+
        r.sides.map((f,i)=>button(i,'Join '+title(f))).join('')+button(2,'Fight both')+'</div>':'')+
      (r.relief?'<h3>Relief traffic</h3><p>Sell '+r.relief.units+' × '+r.relief.name+' at the local market · '+r.relief.price+' Mr each. Or escort two freighters past a raiding party. At least one must reach the beacon.</p>'+
      button('escort','Escort convoy · 180 Mr'):'')+
      (!sim?'<p>Watch ends '+new Date(r.until).toLocaleTimeString()+'. One victory per operation per watch. Hull damage persists.</p>':'')+
      '<p role="status"></p>');
    dialog.querySelector('[data-exit]').onclick=()=>dialog.close();
    for(const b of dialog.querySelectorAll('[data-join]'))b.onclick=async()=>{
      const side=b.dataset.join==='escort'?'escort':Number(b.dataset.join);
      if(sim)return fly({...r,side,hull:F.modules.stats(state).hull},true);
      if(await change({type:'front-start',side}))fly(state.sortie,false);
      else dialog.querySelector('[role=status]').textContent=$('feedback').textContent;
    };
  }
  function fly(op,sim){
    if(stop)return;
    const escort=op.side==='escort',team=escort?0:op.side;
    const fit=F.modules.stats(state);
    const sides=escort?['Relief wing','Iron Reavers']:op.sides.map(title);
    show('<header><strong></strong><button data-abort>Withdraw</button></header>'+
      '<canvas tabindex="0" width="1440" height="800"></canvas><div class="fleet-hud"></div>'+
      '<small>WASD thrust · Aim with mouse · Hold left click or space to fire · Shift boost</small>');
    dialog.classList.add('engaged');
    const canvas=dialog.querySelector('canvas'),ctx=canvas.getContext('2d'),hud=dialog.querySelector('.fleet-hud');
    const objective=dialog.querySelector('strong'),abort=dialog.querySelector('[data-abort]');
    const W=1440,H=800,units=[],shots=[],sparks=[],keys=new Set(),images=new Map();
    const length={carrier:194,capital:95,frigate:58,fighter:31,freight:76,pilot:Math.min(150,(fittingHullArt(state)?.length||104)*.3+12)};
    const life={carrier:750,capital:235,frigate:86,fighter:29,freight:250,pilot:op.hull};
    const pilotArt=fittingHullArt(state)?.src||pathfinderHulls[F.modules.assemblyOf(state).engine]||pathfinderHulls.ion;
    const art={carrier:'fitting-supercarrier.webp',capital:'fitting-bastion-standard.webp',frigate:'fitting-vanguard-standard.webp',
      freight:'fitting-bulk-hauler-standard.webp',pilot:pilotArt};
    const cue=(name,v)=>ShipCombat.landingFlight.cue(name,v);
    function spawn(side,role,x,y){
      const src=art[role]||(side?'faction-freehold-compact-charter.webp':'faction-vane-krupp-tollkeeper.webp');
      if(!images.has(src))images.set(src,Object.assign(new Image(),{src}));
      const u={x,y,side,role,hp:life[role],max:life[role],a:side?Math.PI:0,vx:0,vy:0,size:length[role],cd:Math.random(),img:images.get(src)};
      units.push(u);return u;
    }
    const carriers=[],convoy=[];
    for(let i=0;i<2;i++){
      const origin=i?1290:150,dir=i?-1:1;
      if(!escort)carriers.push(spawn(i,'carrier',origin,400));
      for(let j=0;j<(escort?i?11:5:16);j++)
        spawn(i,!escort&&j<2?'capital':j%3===0?'frigate':'fighter',origin+dir*(110+j%4*58),85+((j*171)%640));
    }
    if(escort)for(const y of [345,455])convoy.push(spawn(0,'freight',90,y));
    const pilot=spawn(team,'pilot',team===2?720:team?1070:370,650);
    const aim={x:720,y:390};
    let fire=false,clock=0,launch=9,shield=fit.shield*2,time=performance.now(),frame,boost=1,hits=0;
    const events=new AbortController();
    const listen=(target,type,fn)=>target.addEventListener(type,fn,{signal:events.signal});
    for(const type of ['keydown','keyup'])listen(window,type,e=>{
      if(!['KeyW','KeyS','KeyA','KeyD','ShiftLeft','ShiftRight','Space'].includes(e.code))return;
      e.stopImmediatePropagation();e.preventDefault();
      if(type==='keydown')keys.add(e.code);else keys.delete(e.code);
    });
    function point(e){
      const r=canvas.getBoundingClientRect();aim.x=(e.clientX-r.left)*W/r.width;aim.y=(e.clientY-r.top)*H/r.height;
    }
    listen(canvas,'pointermove',point);listen(canvas,'pointerdown',e=>{point(e);fire=true;canvas.focus();});
    listen(window,'pointerup',()=>fire=false);
    listen(window,'blur',()=>{fire=false;keys.clear();});
    function end(outcome){
      if(!stop)return;
      stop();stop=null;
      dialog.oncancel=e=>{if(!sim)e.preventDefault();};
      dialog.classList.remove('engaged');
      const hp=Math.max(1,Math.floor(pilot.hp));
      const text=outcome==='win'?(escort?'Convoy delivered':'Carrier objective complete'):outcome==='loss'?'Emergency extraction':'Withdrawn';
      show('<small>'+(sim?'SIMULATION':'AFTER ACTION')+'</small><h2>'+text+'</h2><p>Hull '+hp+' · '+hits+' hits · '+Math.floor(clock)+' s</p><p role="status"></p><button data-return>Return</button>');
      const b=dialog.querySelector('[data-return]');
      b.onclick=async()=>{
        b.disabled=true;
        if(sim)return briefing(true);
        if(await change({type:'front-end',hp,outcome}))dialog.close();
        else{b.disabled=false;dialog.querySelector('[role=status]').textContent=$('feedback').textContent;}
      };
    }
    stop=()=>{events.abort();cancelAnimationFrame(frame);};
    abort.onclick=()=>end('withdraw');
    dialog.oncancel=e=>{if(stop){e.preventDefault();end('withdraw');}};
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
    function blast(u){
      for(let i=0;i<26;i++)sparks.push({x:u.x,y:u.y,vx:Math.random()*180-90,vy:Math.random()*180-90,t:Math.random()*.9});
      cue('crunch',u.size>70?.55:.18);
    }
    function step(dt){
      clock+=dt;
      if(clock>launch){
        launch+=10;
        for(const m of carriers)if(m.hp>0&&units.filter(u=>u.hp>0&&u.side===m.side).length<20)
          for(const d of [-1,1])spawn(m.side,'fighter',m.x,m.y+d*48);
      }
      const boostOn=boost>.02&&(keys.has('ShiftLeft')||keys.has('ShiftRight'));
      boost=Math.max(0,Math.min(1,boost+dt*(boostOn?-.45:.13)));
      const speed=Math.min(325,150+fit.thrust*4)*(boostOn?1.8:1);
      const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
      for(const u of units){
        if(u.hp<=0||u.safe)continue;
        const own=u===pilot,heavy=u.role==='carrier'||u.role==='capital';
        let target=own?aim:null,d=Infinity;
        if(!own)for(const v of units){
          if(v.side===u.side||v.hp<=0||v.safe)continue;
          const range=dist(u,v)*(v===pilot?1.18:1);
          if(range<d){target=v;d=range;}
        }
        let vx=0,vy=0;
        if(own){
          vx=axis('KeyD','KeyA')*speed;vy=axis('KeyS','KeyW')*speed;u.a=angle(u,aim);
        }else if(u.role==='freight'){
          vx=35;if(u.x>1340)u.safe=true;
        }else if(target){
          u.a=angle(u,target);
          if(u.role!=='carrier'){
            const closing=Math.max(-1,Math.min(1,(d-(heavy?285:165))/80))*(heavy?32:78);
            const lateral=heavy?12:44*Math.sin(clock*.7+u.max+u.x*.01);
            vx=closing*Math.cos(u.a)-lateral*Math.sin(u.a);vy=closing*Math.sin(u.a)+lateral*Math.cos(u.a);
          }
        }
        if(!own&&u.role!=='carrier'&&u.role!=='freight'){
          for(const v of units){
            if(u===v||v.hp<=0||v.safe)continue;
            const gap=dist(u,v),clearance=(u.size+v.size)*.47;
            if(gap>=clearance||gap<.01)continue;
            const repel=(clearance-gap)*3/gap;
            vx+=(u.x-v.x)*repel;vy+=(u.y-v.y)*repel;
          }
        }
        u.vx+=(vx-u.vx)*dt*4;u.vy+=(vy-u.vy)*dt*4;
        u.x=Math.max(26,Math.min(W-26,u.x+u.vx*dt));u.y=Math.max(26,Math.min(H-26,u.y+u.vy*dt));
        u.cd-=dt;
        if(u.role!=='freight'&&u.cd<=0&&target&&(own?fire||keys.has('Space'):d<(heavy?560:345))){
          const a=u.a+(own?0:(Math.random()-.5)*.23),v=own?750:heavy?320:410;
          shots.push({x:u.x,y:u.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,owner:u,side:u.side,t:own?1.15:1.75,
            damage:own?Math.min(28,6+fit.weaponPower*.6):heavy?10:4});
          u.cd=own?.155:heavy?.73:1.08+Math.random()*.55;
          if(own)cue('laser',.18);
        }
      }
      for(const b of shots){
        b.x+=b.vx*dt;b.y+=b.vy*dt;b.t-=dt;
        for(const u of units){
          if(u.hp<=0||u.safe||u.side===b.side||dist(b,u)>u.size*.38+4)continue;
          let dmg=b.damage;
          if(u===pilot){const absorb=Math.min(shield,dmg);shield-=absorb;dmg-=absorb;}
          if(b.owner===pilot)hits++;
          u.hp-=dmg;b.t=0;
          if(u.hp<=0)blast(u);
          break;
        }
      }
      for(const p of sparks){p.x+=p.vx*dt;p.y+=p.vy*dt;p.t-=dt;}
      for(const list of [shots,sparks])for(let i=list.length-1;i>=0;i--)if(list[i].t<=0)list.splice(i,1);
      if(pilot.hp<=0||clock>180||(!escort&&team!==2&&carriers[team].hp<=0)||escort&&convoy.every(u=>u.hp<=0))return end('loss');
      if(clock>10&&(escort?convoy.some(u=>u.safe):carriers.every(u=>u.side===team||u.hp<=0)))return end(escort||hits?'win':'withdraw');
    }

    const sky=document.createElement('canvas');sky.width=W;sky.height=H;
    const g=sky.getContext('2d'),haze=g.createRadialGradient(800,270,5,850,200,880);
    haze.addColorStop(0,'#1b2c3c');haze.addColorStop(1,'#03060c');
    g.fillStyle=haze;g.fillRect(0,0,W,H);
    for(let i=0;i<1650;i++){g.fillStyle=i%6?'#bdd8ff61':'#fee8c9a1';g.fillRect(Math.random()*W,Math.random()*H,Math.random()*2,1.4);}
    function paint(){
      ctx.drawImage(sky,0,0);
      if(escort){ctx.fillStyle='#78ffb830';ctx.fillRect(1340,0,100,H);}
      for(const u of units){
        if(u.hp<=0||u.safe)continue;
        const l=u.size,col=colors[u.side];
        ctx.save();ctx.translate(u.x,u.y);ctx.rotate(u.a+Math.PI/2);
        ctx.fillStyle=col;ctx.fillRect(-l*.09,l*.43,l*.18,5);
        if(u.img.naturalWidth){const w=l*u.img.naturalWidth/u.img.naturalHeight;ctx.drawImage(u.img,-w*.5,-l*.5,w,l);}
        else ctx.fillRect(-l*.18,-l*.42,l*.36,l*.84);
        ctx.restore();
        ctx.fillStyle='#162230';ctx.fillRect(u.x-l*.35,u.y-l*.49,l*.7,3);
        ctx.fillStyle=col;ctx.fillRect(u.x-l*.35,u.y-l*.49,l*.7*u.hp/u.max,3);
        if(u===pilot||u.role==='freight'){
          ctx.beginPath();ctx.strokeStyle=u===pilot?'#fff':'#74ffc6';ctx.arc(u.x,u.y,l*.58,0,7);ctx.stroke();
          ctx.font='bold 14px monospace';ctx.fillText(u===pilot?'YOU':'AID',u.x-12,u.y+l*.58+17);
        }
      }
      for(const b of shots){
        ctx.strokeStyle=colors[b.side];ctx.lineWidth=b.owner===pilot?3:1.6;
        ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-b.vx*.028,b.y-b.vy*.028);ctx.stroke();
      }
      for(const p of sparks){ctx.fillStyle='#ffbc63';ctx.fillRect(p.x,p.y,5*p.t,5*p.t);}
      objective.textContent=escort?'Escort to the green boundary · '+convoy.filter(u=>u.hp>0).length+' freighters':team===2?'Destroy both carriers':'Protect '+sides[team]+' · destroy enemy carrier';
      hud.innerHTML=sides.map((name,i)=>'<span style="color:'+colors[i]+'">'+name+' · '+units.filter(u=>u.side===i&&u.hp>0).length+
        (escort?'':' · '+Math.max(0,Math.ceil(carriers[i].hp/7.5))+'%')+'</span>').join('')+
        '<b>Hull '+Math.ceil(pilot.hp)+' · Shield '+shield+' · Boost '+Math.floor(boost*100)+'% · '+Math.ceil(180-clock)+'s</b>';
    }
    function run(now){
      let dt=Math.min(.16,(now-time)/1000);time=now;
      while(dt>0&&stop){step(Math.min(dt,.016));dt-=.016;}
      if(stop){paint();frame=requestAnimationFrame(run);}
    }
    canvas.focus();frame=requestAnimationFrame(run);
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.id==='battle-lab'&&F.debugMode(state))briefing(true);
    if(b.hasAttribute('data-resume'))fly(state.sortie,false);
    if(b.dataset.front){
      if(state.location===b.dataset.front)briefing();
      else{view='economy';economySystem=b.dataset.front;economyTab='markets';render();loadEconomy(economySystem);}
    }
    if(b.dataset.field){
      if(!await change({type:'field-repair',bypass:b.dataset.field==='bypass'}))b.parentElement.querySelector('[role=status]').textContent=$('feedback').textContent;
    }
  });
  return {summary,intel,contact,briefing,service,mapFlag,reliefInfo};
})();
