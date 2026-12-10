'use strict';

const FrontierLanding = (() => {
  const width=1120,height=720;
  const courses={
    surface:{
      name:'Eos II Strip-Mining Rig', site:'0:0:1/strip_mine/Eos II', start:[530,615],
      pad:{x:790,y:240,w:224,h:200}, altitude:42,
      structures:[
        {x:445,y:275,w:145,h:195,hull:72,label:'CRUSHER'},
        {x:965,y:120,w:144,h:300,hull:85,label:'ORE STORAGE'},
        {x:640,y:70,w:170,h:106,hull:68,label:'PROCESSING'},
        {x:170,y:505,w:245,h:100,hull:58,label:'HAUL ROAD'},
      ],
    },
    hangar:{
      name:'Haven Fuel Depot & Waystation',site:'0:0:0/fuel_depot',start:[560,625],
      pad:{x:560,y:208,w:242,h:202},altitude:26,
      structures:[
        {x:237,y:259,w:282,h:496,hull:100,label:'SERVICE DECK'},
        {x:883,y:259,w:282,h:496,hull:100,label:'FUEL MANIFOLD'},
        {x:406,y:496,w:92,h:102,hull:100,label:''},
        {x:714,y:496,w:92,h:102,hull:100,label:''},
        {x:560,y:51,w:370,h:78,hull:100,label:'BERTH CONTROL'},
      ],
    }
  };
  const courseAt=site=>Object.keys(courses).find(kind=>courses[kind].site===site);
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const box=(ctx,x,y,w,h,fill,edge)=>{
    ctx.fillStyle=fill;
    ctx.fillRect(x-w/2,y-h/2,w,h);
    if(edge){ctx.strokeStyle=edge;ctx.strokeRect(x-w/2+.5,y-h/2+.5,w-1,h-1);}
  };
  const label=(ctx,value,x,y,color='#ded8bb',size=13)=>{
    ctx.fillStyle=color;
    ctx.font='600 '+size+'px monospace';
    ctx.fillText(value,x,y);
  };

  function platform(ctx,{x,y,w,h,label:name},hangar){
    box(ctx,x+9,y+8,w,h,'#10151ab0');
    box(ctx,x,y,w,h,hangar?'#323b43':'#4a4034',hangar?'#657787':'#796850');
    box(ctx,x,y,w-12,h-12,hangar?'#29323a':'#362e26',hangar?'#1e262e':'#262019');
    const left=x-w/2,top=y-h/2;
    for(let i=14;i<w-14;i+=23){
      box(ctx,left+i,top+9,13,5,hangar?'#596a72':'#76614a');
      box(ctx,left+i,top+h-9,13,4,hangar?'#4c6069':'#544636');
    }
    for(let i=23;i<h-16;i+=24){
      box(ctx,left+8,top+i,4,3,'#e1aa63');
      box(ctx,left+w-8,top+i,4,3,'#adc4ca');
    }
    if(!name)return;
    const plateWidth=Math.min(w-32,Math.max(58,name.length*8+14));
    box(ctx,x,y,plateWidth,26,hangar?'#111b24':'#241b17','#74777a77');
    ctx.textAlign='center';
    label(ctx,name,x,y+4,hangar?'#b8c2c8':'#c8af86',11);
    ctx.textAlign='start';
  }

  function paintField(course,hangar){
    const raster=document.createElement('canvas');
    raster.width=width;raster.height=height;
    const ctx=raster.getContext('2d');
    const shade=ctx.createLinearGradient(0,0,width,height);
    shade.addColorStop(0,hangar?'#182129':'#6d4c38');
    shade.addColorStop(1,hangar?'#070b13':'#382b26');
    ctx.fillStyle=shade;ctx.fillRect(0,0,width,height);
    if(hangar){
      ctx.fillStyle='#080e1a';ctx.fillRect(0,518,width,202);
      box(ctx,560,288,398,474,'#27313a','#748999');
      for(let x=390;x<748;x+=32){
        for(let y=87;y<510;y+=30)box(ctx,x,y,30,28,(x+y)%3?'#29353f':'#2e3942','#111922');
      }
      for(const x of [469,651]){
        ctx.fillStyle='#a5d4ce76';ctx.fillRect(x-2,503,4,185);
        for(let y=525;y<687;y+=29)box(ctx,x,y,9,3,'#84ffe4');
      }
      label(ctx,'ACCESS CORRIDOR',484,690,'#8dc1cb');
    }else{
      const dust=ctx.createRadialGradient(400,470,20,400,470,600);
      dust.addColorStop(0,'#e3a06d32');dust.addColorStop(1,'#e3a06d00');
      ctx.fillStyle=dust;ctx.fillRect(0,0,width,height);
      ctx.strokeStyle='#35292084';ctx.lineWidth=52;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(-26,615);ctx.bezierCurveTo(240,656,577,550,748,321);ctx.stroke();
      ctx.strokeStyle='#b6926e62';ctx.lineWidth=2;ctx.setLineDash([12,18]);ctx.stroke();ctx.setLineDash([]);
    }
    let seed=3819;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    for(let i=0;i<3200;i++){
      const x=random()*width,y=random()*height,s=1+random()*3;
      ctx.globalAlpha=hangar?.05+.16*random():.08+.31*random();
      box(ctx,x,y,s*(hangar?.6:1.75),s,random()>.56?(hangar?'#aecdde':'#c99f77'):'#13161b');
    }
    ctx.globalAlpha=1;
    course.structures.forEach(item=>platform(ctx,item,hangar));
    const {x,y,w,h}=course.pad;
    box(ctx,x+7,y+6,w+20,h+20,'#13181cd9');
    box(ctx,x,y,w+14,h+14,'#536065','#9a9d8e');
    box(ctx,x,y,w,h,'#202c32','#a6c1b999');
    ctx.strokeStyle='#d5b67590';ctx.lineWidth=2;ctx.setLineDash([8,10]);ctx.strokeRect(x-w/2+12,y-h/2+12,w-24,h-24);ctx.setLineDash([]);
    ctx.strokeStyle='#88b1b16e';ctx.beginPath();ctx.moveTo(x-15,y-20);ctx.lineTo(x,y-38);ctx.lineTo(x+15,y-20);ctx.stroke();
    ctx.textAlign='center';label(ctx,hangar?'H 02':'M 04',x,y+9,'#94b6b380',29);ctx.textAlign='start';
    return raster;
  }

  // Separating axes for the fitted hull and each structure in the overhead view.
  function overlaps(ship,w,rect){
    const fx=Math.cos(ship.a),fy=Math.sin(ship.a),sx=-fy,sy=fx;
    const halfLength=ship.L*.44,halfWidth=w*.42;
    const dx=rect.x-ship.x,dy=rect.y-ship.y,rx=rect.w/2,ry=rect.h/2;
    return [
      [Math.abs(dx),rx+halfLength*Math.abs(fx)+halfWidth*Math.abs(sx)],
      [Math.abs(dy),ry+halfLength*Math.abs(fy)+halfWidth*Math.abs(sy)],
      [Math.abs(dx*fx+dy*fy),halfLength+rx*Math.abs(fx)+ry*Math.abs(fy)],
      [Math.abs(dx*sx+dy*sy),halfWidth+rx*Math.abs(sx)+ry*Math.abs(sy)],
    ].every(([distance,reach])=>distance<reach);
  }

  function canTouchDown(run){
    const {ship,course}=run,{x,y,w,h}=course.pad;
    const sideways=Math.abs(Math.sin(ship.a));
    const along=Math.abs(Math.cos(ship.a));
    const halfWidth=run.flight.width(ship)*.47,halfLength=ship.L*.47;
    const inside=Math.abs(ship.x-x)+along*halfLength+sideways*halfWidth<=w/2&&
      Math.abs(ship.y-y)+sideways*halfLength+along*halfWidth<=h/2;
    return {inside,aligned:Math.abs(Math.atan2(Math.sin(ship.a+Math.PI/2),Math.cos(ship.a+Math.PI/2)))<.35,
      slow:Math.hypot(ship.vx,ship.vy)<19};
  }

  function update(run,dt){
    const {ship,flight,keys,bindings,vertical,hangar,course}=run;
    run.time+=dt;
    const braking=vertical.has('ShiftLeft')||vertical.has('ShiftRight');
    flight.step(ship,keys,bindings,dt,braking);
    const lift=Number(vertical.has('ArrowUp'))-Number(vertical.has('ArrowDown'));
    const target=lift>0?13:lift<0?-10:0;
    run.verticalSpeed+=clamp(target-run.verticalSpeed,-24*dt,24*dt);
    run.altitude=clamp(run.altitude+run.verticalSpeed*dt,0,65);
    const tug=run.tug;
    if(hangar)tug.x=560+128*Math.sin(run.time*.49+1);
    const shipWidth=flight.width(ship);
    if(ship.x<35||ship.x>width-35||ship.y<25||ship.y>height-28)return 'Left the approach zone';
    if(course.structures.some(item=>run.altitude<item.hull&&overlaps(ship,shipWidth,item)))return hangar?'Contact with the hangar frame':'Contact with a settlement structure';
    if(hangar&&run.altitude<42&&run.altitude>9&&overlaps(ship,shipWidth,tug))return 'Contact with the service tug';
    if(hangar&&ship.y<533&&ship.y>453&&!run.entered){
      if(Math.abs(ship.x-560)>78)return 'Missed the access corridor';
      if(Math.hypot(ship.vx,ship.vy)>105)return 'Exceeded the approach speed at the gate';
      run.entered=true;
    }
    if(run.altitude>0)return '';
    const pad=canTouchDown(run);
    if(hangar&&!run.entered)return 'Touchdown outside the access corridor';
    if(!pad.inside)return 'Touchdown outside the assigned pad';
    if(!pad.aligned)return 'Hull misaligned at touchdown';
    if(!pad.slow)return 'Touchdown with too much lateral speed';
    return 'landed';
  }

  function draw(run){
    const {ctx,ship,raster,tug,course,hangar,time,altitude,flight}=run;
    ctx.drawImage(raster,0,0);
    const {x,y,w,h}=course.pad;
    const pad=canTouchDown(run);
    const cleared=pad.inside&&pad.aligned&&pad.slow&&(!hangar||run.entered);
    const light=cleared?'#93ffbf':'#f3c470';
    ctx.shadowColor=light;ctx.shadowBlur=10;
    for(const i of [-1,1])for(const j of [-1,1]){
      const px=x+i*(w/2-9),py=y+j*(h/2-9);
      box(ctx,px-i*8,py,22,3,light);box(ctx,px,py-j*8,3,22,light);
    }
    ctx.shadowBlur=0;
    if(hangar){
      platform(ctx,{...tug,label:''},true);
      box(ctx,tug.x,tug.y+12,32,5,'#c1772f');
      box(ctx,tug.x+19,tug.y-7,5,5,Math.sin(time*5)>0?'#ffe5a0':'#6e5635');
    }
    const shipWidth=flight.width(ship);
    ctx.save();ctx.translate(ship.x+altitude*.39,ship.y+altitude*.24);ctx.rotate(ship.a+Math.PI/2);
    ctx.fillStyle=hangar?'#050a125e':'#19130f8a';
    ctx.beginPath();ctx.ellipse(0,0,shipWidth*.51,ship.L*.46,0,0,2*Math.PI);ctx.fill();ctx.restore();
    const speed=Math.hypot(ship.vx,ship.vy);
    if(speed>8){
      ctx.strokeStyle='#8de4e4bc';ctx.lineWidth=2;ctx.setLineDash([4,6]);ctx.beginPath();
      ctx.moveTo(ship.x+ship.vx*.48,ship.y+ship.vy*.48);ctx.lineTo(ship.x+ship.vx*.94,ship.y+ship.vy*.94);ctx.stroke();ctx.setLineDash([]);
    }
    flight.paint(ctx,ship);
    const status=cleared?'Ready to set down':hangar&&!run.entered?'Proceed through access corridor':
      !pad.inside?'Center over the pad':!pad.aligned?'Point bow toward pad chevron':'Brake lateral drift';
    const readings=[Math.ceil(altitude)+' m',Math.round(speed)+' m/s',status];
    for(let i=0;i<readings.length;i++)if(run.readouts[i].textContent!==readings[i])run.readouts[i].textContent=readings[i];
  }

  function open(kind,state,{land=null}={}){
    const course=courses[kind],dialog=document.getElementById('landing-dialog');
    if(!course||dialog.open)return;
    const hangar=kind==='hangar',flight=ShipCombat.landingFlight,bindings=flight.controls();
    const keys=new Set(),vertical=new Set(),scope=new AbortController(),{signal}=scope;
    const key=(name)=>bindings[name].toUpperCase();
    dialog.querySelector('h2').textContent=course.name;
    dialog.querySelector('.landing-mode').textContent=land?'Manual approach':'Landing practice';
    dialog.querySelector('.landing-keys').textContent=key('thrust')+'/'+key('reverse')+' thrust · '+key('left')+'/'+key('right')+' turn · '+key('strafeLeft')+'/'+key('strafeRight')+' strafe · Shift brake · ↑ rise / ↓ descend';
    const canvas=dialog.querySelector('canvas'),result=dialog.querySelector('.landing-result');
    const verdict=result.querySelector('strong'),retry=result.querySelector('[data-landing-retry]'),finish=result.querySelector('[data-landing-finish]');
    const raster=paintField(course,hangar),ctx=canvas.getContext('2d');
    const readouts=dialog.querySelectorAll('.landing-readouts output');
    let run,raf=0,previous=0,completing=false;
    const clear=()=>{keys.clear();vertical.clear();};
    function start(){
      cancelAnimationFrame(raf);
      clear();
      const ship=flight.craft(state);
      [ship.x,ship.y]=course.start;
      run={ship,flight,bindings,keys,vertical,course,hangar,raster,ctx,readouts,altitude:course.altitude,
        time:0,verticalSpeed:0,entered:false,tug:{x:560,y:353,w:64,h:27},outcome:''};
      previous=0;
      result.hidden=true;
      canvas.focus();
      raf=requestAnimationFrame(frame);
    }
    function frame(now){
      // Hold position until the pilot takes control. This also keeps backgrounded tabs from advancing.
      const dt=previous?Math.min(.032,(now-previous)/1000):0;
      previous=now;
      const engaged=run.engaged||keys.size||vertical.size;
      if(engaged){run.engaged=true;run.outcome=update(run,dt);}
      draw(run);
      if(!run.outcome){raf=requestAnimationFrame(frame);return;}
      clear();
      const landed=run.outcome==='landed';
      verdict.textContent=landed?'Clean touchdown':run.outcome;
      finish.hidden=!(land&&landed);
      result.hidden=false;
      (finish.hidden?retry:finish).focus();
    }
    const bind=event=>{
      const key=event.key.toLowerCase(),down=event.type==='keydown';
      const alt=['ArrowUp','ArrowDown','ShiftLeft','ShiftRight'].includes(event.code);
      if(run.outcome||(!alt&&!Object.values(bindings).includes(key))||(down&&(event.ctrlKey||event.metaKey||event.altKey)))return;
      event.preventDefault();
      const held=alt?vertical:keys,value=alt?event.code:key;
      if(down)held.add(value);else held.delete(value);
    };
    dialog.addEventListener('keydown',bind,{signal});
    dialog.addEventListener('keyup',bind,{signal});
    window.addEventListener('blur',clear,{signal});
    retry.addEventListener('click',start,{signal});
    dialog.addEventListener('cancel',event=>{if(completing)event.preventDefault();},{signal});
    const close=dialog.querySelector('[data-landing-close]');
    close.addEventListener('click',()=>{if(!completing)dialog.close();},{signal});
    finish.addEventListener('click',async ()=>{
      if(completing||run.outcome!=='landed')return;
      completing=true;
      finish.disabled=retry.disabled=close.disabled=true;
      try{
        if(await land()){dialog.close();return;}
        verdict.textContent='Port could not confirm docking. Try again.';
      }catch{verdict.textContent='Port could not confirm docking. Try again.';}
      finally{completing=false;finish.disabled=retry.disabled=close.disabled=false;}
    },{signal});
    dialog.addEventListener('close',()=>{cancelAnimationFrame(raf);scope.abort();clear();},{signal,once:true});
    dialog.showModal();
    start();
  }
  return {courseAt,open};
})();
