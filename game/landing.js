'use strict';

const FrontierLanding = (() => {
  const width=1120,height=720;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const seeded=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};

  // ---------- The orbital hangar: a deck maze inside the station ----------
  // Cells of open deck between bulkheads. The ship comes in through the access lock at the bottom left and has to
  // find berth H 02, a double-size bay at the top right. Guide lights run along the way in.
  const COLS=9,ROWS=6,CELL=270,WALL=40,EDGE=40;
  const BERTH=[[0,COLS-2],[0,COLS-1],[1,COLS-2],[1,COLS-1]],ENTRY=[ROWS-1,0];
  function buildDeck(){
    const random=seeded(7741),east=[],south=[];
    for(let r=0;r<ROWS;r++){east.push(Array(COLS).fill(true));south.push(Array(COLS).fill(true));}
    // A depth-first carve gives corridors with real dead ends; a few extra openings add loops.
    const seen=new Set([ENTRY+'']),stack=[ENTRY];
    while(stack.length){
      const [r,c]=stack[stack.length-1];
      const next=[[r-1,c],[r+1,c],[r,c-1],[r,c+1]].filter(([a,b])=>a>=0&&b>=0&&a<ROWS&&b<COLS&&!seen.has(a+','+b));
      if(!next.length){stack.pop();continue;}
      const [a,b]=next[Math.floor(random()*next.length)];
      if(a===r)east[r][Math.min(b,c)]=false;else south[Math.min(a,r)][c]=false;
      seen.add(a+','+b);stack.push([a,b]);
    }
    for(let i=0;i<2;i++){
      const r=Math.floor(random()*ROWS),c=Math.floor(random()*COLS);
      if(random()<.5&&c<COLS-1)east[r][c]=false;else if(r<ROWS-1)south[r][c]=false;
    }
    east[0][COLS-2]=east[1][COLS-2]=false;south[0][COLS-2]=south[0][COLS-1]=false;
    const walls=[];
    const add=(x,y,w,h)=>walls.push({x,y,w,h,hull:100,label:''});
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(east[r][c]&&c<COLS-1)add(EDGE+(c+1)*CELL,EDGE+(r+.5)*CELL,WALL,CELL+WALL);
      if(south[r][c]&&r<ROWS-1)add(EDGE+(c+.5)*CELL,EDGE+(r+1)*CELL,CELL+WALL,WALL);
    }
    const W=EDGE*2+COLS*CELL,H=EDGE*2+ROWS*CELL;
    add(W/2,EDGE,W,WALL*2);add(W/2,H-EDGE,W,WALL*2);add(EDGE,H/2,WALL*2,H);add(W-EDGE,H/2,WALL*2,H);
    // The way in, cell by cell, for the guide lights.
    const open=(r,c,a,b)=>a===r?!east[r][Math.min(b,c)]:!south[Math.min(a,r)][c];
    const from=new Map([[ENTRY+'',null]]),queue=[ENTRY];
    while(queue.length){
      const [r,c]=queue.shift();
      if(r===BERTH[2][0]&&c===BERTH[2][1])break;
      for(const [a,b] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]]){
        if(a<0||b<0||a>=ROWS||b>=COLS||from.has(a+','+b)||!open(r,c,a,b))continue;
        from.set(a+','+b,[r,c]);queue.push([a,b]);
      }
    }
    const route=[];
    for(let at=BERTH[2];at;at=from.get(at+''))route.unshift({x:EDGE+(at[1]+.5)*CELL,y:EDGE+(at[0]+.5)*CELL});
    return {walls,east,south,route,w:W,h:H};
  }
  const deck=buildDeck();
  const cellCentre=([r,c])=>[EDGE+(c+.5)*CELL,EDGE+(r+.5)*CELL];

  const courses={
    surface:{
      name:'Eos II Strip-Mining Rig', site:'0:0:1/strip_mine/Eos II', start:[530,615],
      pad:{x:790,y:240,w:224,h:200}, altitude:42, w:width, h:height, ceiling:65,
      structures:[
        {x:445,y:275,w:145,h:195,hull:72,label:'CRUSHER'},
        {x:965,y:120,w:144,h:300,hull:85,label:'ORE STORAGE'},
        {x:640,y:70,w:170,h:106,hull:68,label:'PROCESSING'},
        {x:170,y:505,w:245,h:100,hull:58,label:'HAUL ROAD'},
      ],
    },
    hangar:{
      name:'Haven Fuel Depot & Waystation',site:'0:0:0/fuel_depot',start:cellCentre(ENTRY),
      pad:{x:EDGE+(COLS-1)*CELL,y:EDGE+CELL,w:242,h:202},altitude:26, w:deck.w, h:deck.h, ceiling:48,
      structures:deck.walls,route:deck.route,
    }
  };
  const courseAt=site=>Object.keys(courses).find(kind=>courses[kind].site===site);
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
  function paintPad(ctx,{x,y,w,h},name){
    box(ctx,x+7,y+6,w+20,h+20,'#13181cd9');
    box(ctx,x,y,w+14,h+14,'#536065','#9a9d8e');
    box(ctx,x,y,w,h,'#202c32','#a6c1b999');
    ctx.strokeStyle='#d5b67590';ctx.lineWidth=2;ctx.setLineDash([8,10]);ctx.strokeRect(x-w/2+12,y-h/2+12,w-24,h-24);ctx.setLineDash([]);
    ctx.strokeStyle='#88b1b16e';ctx.beginPath();ctx.moveTo(x-15,y-20);ctx.lineTo(x,y-38);ctx.lineTo(x+15,y-20);ctx.stroke();
    ctx.textAlign='center';label(ctx,name,x,y+9,'#94b6b380',29);ctx.textAlign='start';
  }

  function paintField(course){
    const raster=document.createElement('canvas');
    raster.width=width;raster.height=height;
    const ctx=raster.getContext('2d');
    const shade=ctx.createLinearGradient(0,0,width,height);
    shade.addColorStop(0,'#6d4c38');shade.addColorStop(1,'#382b26');
    ctx.fillStyle=shade;ctx.fillRect(0,0,width,height);
    const dust=ctx.createRadialGradient(400,470,20,400,470,600);
    dust.addColorStop(0,'#e3a06d32');dust.addColorStop(1,'#e3a06d00');
    ctx.fillStyle=dust;ctx.fillRect(0,0,width,height);
    ctx.strokeStyle='#35292084';ctx.lineWidth=52;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(-26,615);ctx.bezierCurveTo(240,656,577,550,748,321);ctx.stroke();
    ctx.strokeStyle='#b6926e62';ctx.lineWidth=2;ctx.setLineDash([12,18]);ctx.stroke();ctx.setLineDash([]);
    const random=seeded(3819);
    for(let i=0;i<3200;i++){
      const x=random()*width,y=random()*height,s=1+random()*3;
      ctx.globalAlpha=.08+.31*random();
      box(ctx,x,y,s*1.75,s,random()>.56?'#c99f77':'#13161b');
    }
    ctx.globalAlpha=1;
    course.structures.forEach(item=>platform(ctx,item,false));
    paintPad(ctx,course.pad,'M 04');
    return raster;
  }

  // The deck, painted once: plated floor under work lights, bulkheads with conduit and status lamps, the berth.
  function paintHangar(course){
    const W=course.w,H=course.h,raster=document.createElement('canvas');
    raster.width=W;raster.height=H;
    const ctx=raster.getContext('2d'),random=seeded(5023);
    ctx.fillStyle='#161d24';ctx.fillRect(0,0,W,H);
    // Deck plates with seams, bevels and corner bolts.
    const P=60;
    for(let y=0;y<H;y+=P)for(let x=0;x<W;x+=P){
      const tone=random();
      ctx.fillStyle=tone<.2?'#28313a':tone<.75?'#2c3640':'#313c47';ctx.fillRect(x,y,P,P);
      ctx.fillStyle='#3d4955';ctx.fillRect(x+1,y+1,P-2,1);ctx.fillRect(x+1,y+1,1,P-2);
      ctx.fillStyle='#141a20';ctx.fillRect(x,y+P-1,P,1);ctx.fillRect(x+P-1,y,1,P);
      ctx.fillStyle='#4b5865';for(const [bx,by] of [[5,5],[P-7,5],[5,P-7],[P-7,P-7]])ctx.fillRect(x+bx,y+by,2,2);
      if(random()<.12){ctx.globalAlpha=.25;ctx.fillStyle='#0b1014';ctx.beginPath();ctx.ellipse(x+random()*P,y+random()*P,6+random()*16,4+random()*9,random()*3,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;}
    }
    // Grated service panels in some bays.
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(BERTH.some(([a,b])=>a===r&&b===c)||random()>.45)continue;
      const [cx,cy]=cellCentre([r,c]),gw=120,gh=120;
      ctx.fillStyle='#0c1116';ctx.fillRect(cx-gw/2,cy-gh/2,gw,gh);
      ctx.fillStyle='#2b3640';
      if(random()<.5)for(let i=4;i<gw;i+=8)ctx.fillRect(cx-gw/2+i,cy-gh/2+3,3,gh-6);
      else for(let i=4;i<gh;i+=8)ctx.fillRect(cx-gw/2+3,cy-gh/2+i,gw-6,3);
      ctx.strokeStyle='#3c4955';ctx.lineWidth=2;ctx.strokeRect(cx-gw/2+1,cy-gh/2+1,gw-2,gh-2);
    }
    // Bay codes stencilled on the deck.
    ctx.textAlign='center';
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(BERTH.some(([a,b])=>a===r&&b===c))continue;
      const [cx,cy]=cellCentre([r,c]);
      label(ctx,String.fromCharCode(65+r)+'-'+String(c+1).padStart(2,'0'),cx+70,cy+104,'#9fb4c41c',24);
    }
    // The berth: lighter plating inside a hazard-striped apron.
    const pad=course.pad,ax=pad.x-210,ay=pad.y-200,aw=420,ah=400;
    ctx.fillStyle='#1f2b33';ctx.fillRect(ax,ay,aw,ah);
    ctx.save();ctx.beginPath();ctx.rect(ax,ay,aw,ah);ctx.rect(ax+16,ay+16,aw-32,ah-32);ctx.clip('evenodd');
    ctx.fillStyle='#d9a13a';ctx.fillRect(ax,ay,aw,ah);ctx.fillStyle='#14181c';
    for(let i=-ah;i<aw+ah;i+=28){ctx.beginPath();ctx.moveTo(ax+i,ay);ctx.lineTo(ax+i+14,ay);ctx.lineTo(ax+i+14-ah,ay+ah);ctx.lineTo(ax+i-ah,ay+ah);ctx.fill();}
    ctx.restore();
    label(ctx,'BERTH H 02',pad.x,ay+ah-30,'#d9e4ea40',20);
    // Work lights: soft pools in each bay.
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      const [cx,cy]=cellCentre([r,c]),pool=ctx.createRadialGradient(cx,cy,10,cx,cy,190);
      pool.addColorStop(0,'rgba(175,215,255,.16)');pool.addColorStop(1,'rgba(175,215,255,0)');
      ctx.fillStyle=pool;ctx.fillRect(cx-190,cy-190,380,380);
    }
    paintPad(ctx,pad,'H 02');
    // Bulkheads cast a soft shadow on the deck, then their tops are drawn with plating, a conduit and lamps.
    ctx.save();ctx.filter='blur(9px)';ctx.fillStyle='rgba(0,0,0,.6)';
    for(const w of course.structures)ctx.fillRect(w.x-w.w/2-8+5,w.y-w.h/2-8+7,w.w+16,w.h+16);
    ctx.restore();
    for(const w of course.structures)bulkhead(ctx,w,random);
    // Posts where bulkheads meet hide the joins.
    const {east,south}=deck,wallAt=(grid,r,c)=>r>=0&&c>=0&&r<ROWS&&c<COLS&&grid[r][c];
    for(let r=0;r<=ROWS;r++)for(let c=0;c<=COLS;c++){
      const border=r===0||c===0||r===ROWS||c===COLS;
      if(!border&&!wallAt(east,r-1,c-1)&&!wallAt(east,r,c-1)&&!wallAt(south,r-1,c-1)&&!wallAt(south,r-1,c))continue;
      const x=EDGE+c*CELL,y=EDGE+r*CELL;
      box(ctx,x,y,WALL+8,WALL+8,'#2c353e','#55636f');
      box(ctx,x,y,WALL-10,WALL-10,'#38434d');
      ctx.fillStyle='#6d7d8a';ctx.fillRect(x-2,y-2,4,4);
    }
    // The access lock in the outer hull behind the start bay.
    const [sx]=cellCentre(ENTRY),ly=H-EDGE;
    ctx.save();ctx.beginPath();ctx.rect(sx-110,ly-14,220,28);ctx.clip();
    ctx.fillStyle='#d9a13a';ctx.fillRect(sx-110,ly-14,220,28);ctx.fillStyle='#14181c';
    for(let i=-40;i<260;i+=24){ctx.beginPath();ctx.moveTo(sx-110+i,ly-14);ctx.lineTo(sx-98+i,ly-14);ctx.lineTo(sx-126+i,ly+14);ctx.lineTo(sx-138+i,ly+14);ctx.fill();}
    ctx.restore();
    box(ctx,sx,ly,120,20,'#11181ee8');label(ctx,'ACCESS LOCK',sx,ly+5,'#ffd27a',12);
    ctx.textAlign='start';
    return raster;
  }
  function bulkhead(ctx,w,random){
    const across=w.w<w.h,len=across?w.h:w.w,thick=across?w.w:w.h,x0=w.x-w.w/2,y0=w.y-w.h/2;
    ctx.save();ctx.translate(w.x,w.y);if(across)ctx.rotate(Math.PI/2);
    const L=len/2,T=thick/2;
    const face=ctx.createLinearGradient(0,-T,0,T);
    face.addColorStop(0,'#5f6f7c');face.addColorStop(.18,'#43515d');face.addColorStop(.82,'#323d47');face.addColorStop(1,'#1e262d');
    ctx.fillStyle=face;ctx.fillRect(-L,-T,len,thick);
    // A conduit runs along the top with clamps.
    ctx.fillStyle='#252e36';ctx.fillRect(-L,-4,len,8);
    ctx.fillStyle='#71838f';ctx.fillRect(-L,-3,len,2);
    // Panel seams, bolts and status lamps.
    for(let s=-L+70;s<L-20;s+=75){
      ctx.fillStyle='#161c22';ctx.fillRect(s,-T,2,thick);
      ctx.fillStyle='#7b8b97';ctx.fillRect(s-6,-T+4,2,2);ctx.fillRect(s-6,T-6,2,2);ctx.fillRect(s+6,-T+4,2,2);ctx.fillRect(s+6,T-6,2,2);
      ctx.fillStyle='#2f3942';ctx.fillRect(s-3,-6,8,12);
    }
    for(let s=-L+35;s<L-20;s+=150){
      const col=random()<.8?'#6dffb0':'#ff6a5a';
      ctx.shadowColor=col;ctx.shadowBlur=8;ctx.fillStyle=col;ctx.fillRect(s,T-9,4,3);ctx.shadowBlur=0;
    }
    ctx.restore();
    // Fine edge highlight in screen space, so light always falls from the top left.
    ctx.strokeStyle='#8ea0ad55';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x0+.5,y0+w.h);ctx.lineTo(x0+.5,y0+.5);ctx.lineTo(x0+w.w,y0+.5);ctx.stroke();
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

  const has=(set,...codes)=>codes.some(code=>set.has(code));
  function update(run,dt){
    const {ship,flight,keys,bindings,vertical,hangar,course}=run;
    run.time+=dt;
    flight.step(ship,keys,bindings,dt,has(vertical,'KeyX'));
    const lift=Number(has(vertical,'Space','ArrowUp'))-Number(has(vertical,'ShiftLeft','ShiftRight','ArrowDown'));
    // Close to the deck the thrusters push back off it, so the last metres of a descent come in gently.
    const sink=clamp(run.altitude*1.3,2.5,10);
    const target=lift>0?13:lift<0?-sink:0;
    run.verticalSpeed+=clamp(target-run.verticalSpeed,-24*dt,24*dt);
    run.altitude=clamp(run.altitude+run.verticalSpeed*dt,0,course.ceiling);
    if(run.altitude>=course.ceiling&&run.verticalSpeed>0)run.verticalSpeed=0;
    wash(run,dt);
    const shipWidth=flight.width(ship);
    if(ship.x<35||ship.x>course.w-35||ship.y<25||ship.y>course.h-28)return 'Left the approach zone';
    if(course.structures.some(item=>run.altitude<item.hull&&overlaps(ship,shipWidth,item)))return hangar?'Contact with a hangar bulkhead':'Contact with a settlement structure';
    if(run.altitude>0)return '';
    const pad=canTouchDown(run);
    if(!pad.inside)return 'Touchdown outside the assigned pad';
    if(!pad.aligned)return 'Hull misaligned at touchdown';
    if(!pad.slow)return 'Touchdown with too much lateral speed';
    return 'landed';
  }
  // Thruster wash: low over the ground the lift jets throw dust (or, on a deck, a shimmer of hot air) outward.
  function wash(run,dt){
    const {ship,altitude}=run,reach=24;
    for(const p of run.wash){p.t+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=1-dt*1.6;p.vy*=1-dt*1.6;}
    run.wash=run.wash.filter(p=>p.t<p.life);
    if(altitude>=reach)return;
    const strength=1-altitude/reach;
    run.washAcc=(run.washAcc||0)+dt*70*strength;
    while(run.washAcc>=1&&run.wash.length<220){
      run.washAcc--;
      const a=Math.random()*Math.PI*2,r=ship.L*(.2+.2*Math.random()),v=(60+120*Math.random())*(.5+strength);
      run.wash.push({x:ship.x+Math.cos(a)*r,y:ship.y+Math.sin(a)*r,vx:Math.cos(a)*v+ship.vx*.5,vy:Math.sin(a)*v+ship.vy*.5,t:0,life:.6+.7*Math.random(),s:3+5*Math.random()});
    }
  }

  // The ship's own outline, blacked out, for a shadow that matches the hull.
  function silhouette(run){
    const {ship,flight}=run,size=Math.ceil(Math.max(ship.L,flight.width(ship))*1.5);
    const c=run.shadowCanvas||(run.shadowCanvas=document.createElement('canvas'));
    if(c.width!==size){c.width=c.height=size;}
    const x=c.getContext('2d');
    x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='source-over';x.clearRect(0,0,size,size);
    x.translate(size/2-ship.x,size/2-ship.y);flight.paint(x,ship);
    x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='source-in';x.fillStyle='#000';x.fillRect(0,0,size,size);
    x.globalCompositeOperation='source-over';
    return c;
  }

  function draw(run){
    const {ctx,ship,raster,course,hangar,time,altitude,flight,cam}=run;
    // The camera follows the ship through the deck, a little ahead of where it is going.
    const goalX=clamp(ship.x+ship.vx*.35-width/2,0,course.w-width),goalY=clamp(ship.y+ship.vy*.35-height/2,0,course.h-height);
    if(cam.snap){cam.x=goalX;cam.y=goalY;cam.snap=false;}else{cam.x+=(goalX-cam.x)*.12;cam.y+=(goalY-cam.y)*.12;}
    ctx.drawImage(raster,cam.x,cam.y,width,height,0,0,width,height);
    ctx.save();ctx.translate(-cam.x,-cam.y);
    const {x,y,w,h}=course.pad;
    const pad=canTouchDown(run);
    const cleared=pad.inside&&pad.aligned&&pad.slow;
    const light=cleared?'#93ffbf':'#f3c470';
    ctx.shadowColor=light;ctx.shadowBlur=10;
    for(const i of [-1,1])for(const j of [-1,1]){
      const px=x+i*(w/2-9),py=y+j*(h/2-9);
      box(ctx,px-i*8,py,22,3,light);box(ctx,px,py-j*8,3,22,light);
    }
    ctx.shadowBlur=0;
    if(course.route)guideLights(ctx,run);
    // Ground under the ship: engine glow, then wash, then the hull's shadow.
    const k=altitude/course.ceiling;
    const glow=ctx.createRadialGradient(ship.x,ship.y,0,ship.x,ship.y,ship.L*(.5+k*.6));
    const glowA=clamp(1-altitude/30,0,1)*.35;
    glow.addColorStop(0,hangar?'rgba(140,220,255,'+glowA+')':'rgba(255,180,110,'+glowA+')');glow.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=glow;ctx.fillRect(ship.x-ship.L*1.2,ship.y-ship.L*1.2,ship.L*2.4,ship.L*2.4);
    for(const p of run.wash){
      const a=(1-p.t/p.life)*(hangar?.16:.32);
      ctx.fillStyle=hangar?'rgba(190,225,255,'+a+')':'rgba(205,160,115,'+a+')';
      ctx.beginPath();ctx.arc(p.x,p.y,p.s*(1+p.t*2.2),0,Math.PI*2);ctx.fill();
    }
    // Light falls from the upper left on the surface and from deck lamps overhead in the hangar: the higher the
    // ship, the further the shadow slides, the softer and fainter it gets.
    const sil=silhouette(run),size=sil.width,drift=hangar?[.55,.75]:[.7,.45];
    ctx.save();
    ctx.globalAlpha=clamp(.8-k*.42,.3,.8);
    ctx.filter='blur('+(altitude*(hangar?.16:.12)).toFixed(1)+'px)';
    const shrink=1-k*.06;
    ctx.translate(ship.x+altitude*drift[0],ship.y+altitude*drift[1]);ctx.scale(shrink,shrink);
    ctx.drawImage(sil,-size/2,-size/2);
    ctx.restore();
    const speed=Math.hypot(ship.vx,ship.vy);
    if(speed>8){
      ctx.strokeStyle='#8de4e4bc';ctx.lineWidth=2;ctx.setLineDash([4,6]);ctx.beginPath();
      ctx.moveTo(ship.x+ship.vx*.48,ship.y+ship.vy*.48);ctx.lineTo(ship.x+ship.vx*.94,ship.y+ship.vy*.94);ctx.stroke();ctx.setLineDash([]);
    }
    // The ship itself: nearer the camera it looks bigger and sits a touch further from the view's centre.
    const cx=cam.x+width/2,cy=cam.y+height/2,lean=1+k*.08,grow=1+k*.32;
    ctx.save();
    ctx.translate(cx+(ship.x-cx)*lean,cy+(ship.y-cy)*lean);ctx.scale(grow,grow);ctx.translate(-ship.x,-ship.y);
    flight.paint(ctx,ship);
    ctx.restore();
    ctx.restore();
    altitudeTape(ctx,run);
    const near=Math.hypot(ship.x-x,ship.y-y)<420;
    const status=cleared?'Ready to set down':hangar&&!near?'Follow the guide lights to berth H 02':
      !pad.inside?'Center over the pad':!pad.aligned?'Point bow toward pad chevron':'Brake lateral drift';
    const vs=run.verticalSpeed;
    const readings=[Math.ceil(altitude)+' m'+(vs>.5?' ▲':vs<-.5?' ▼':''),Math.round(speed)+' m/s',status];
    for(let i=0;i<readings.length;i++)if(run.readouts[i].textContent!==readings[i])run.readouts[i].textContent=readings[i];
  }
  // Amber chevrons along the way in, lit in a running sequence toward the berth.
  function guideLights(ctx,run){
    const route=run.course.route,pad=run.course.pad,pts=[...route,{x:pad.x,y:pad.y+pad.h/2+60}];
    let along=0;
    for(let i=0;i<pts.length-1;i++){
      const a=pts[i],b=pts[i+1],len=Math.hypot(b.x-a.x,b.y-a.y),dx=(b.x-a.x)/len,dy=(b.y-a.y)/len,ang=Math.atan2(dy,dx);
      for(let s=30;s<len;s+=60){
        const px=a.x+dx*s,py=a.y+dy*s,d=along+s;
        if(px<run.cam.x-20||px>run.cam.x+width+20||py<run.cam.y-20||py>run.cam.y+height+20)continue;
        const pulse=Math.max(0,Math.sin(run.time*5-d/70));
        ctx.save();ctx.translate(px,py);ctx.rotate(ang);
        ctx.globalAlpha=.18+.7*pulse*pulse;ctx.fillStyle='#ffb84a';ctx.shadowColor='#ffb84a';ctx.shadowBlur=10*pulse;
        ctx.beginPath();ctx.moveTo(8,0);ctx.lineTo(-4,-8);ctx.lineTo(-1,0);ctx.lineTo(-4,8);ctx.closePath();ctx.fill();
        ctx.restore();
      }
      along+=len;
    }
  }
  // Height scale on the right: the ship's height, which way it is moving, and the tops of what it could clip.
  function altitudeTape(ctx,run){
    const {course,altitude,verticalSpeed:vs,hangar}=run,x=width-46,top=120,bottom=height-90,span=bottom-top;
    const yAt=m=>bottom-m/course.ceiling*span;
    ctx.save();
    ctx.fillStyle='#0b141bd0';ctx.fillRect(x-14,top-22,56,span+44);
    ctx.strokeStyle='#6f899374';ctx.strokeRect(x-13.5,top-21.5,55,span+43);
    ctx.fillStyle='#55707a';ctx.fillRect(x,top,2,span);
    ctx.font='600 10px monospace';ctx.textAlign='left';
    for(let m=0;m<=course.ceiling;m+=10){ctx.fillStyle='#55707a';ctx.fillRect(x-4,yAt(m),10,1);ctx.fillStyle='#8aa3ad';ctx.fillText(String(m),x+9,yAt(m)+3);}
    ctx.fillStyle='#8aa3ad';ctx.fillText(hangar?'DECK':'GND',x-10,bottom+16);ctx.fillText(hangar?'CEIL':'MAX',x-10,top-8);
    for(const s of course.structures)if(s.hull<=course.ceiling){ctx.fillStyle='#e1aa63';ctx.fillRect(x-8,yAt(s.hull),16,2);}
    const y=yAt(altitude);
    ctx.fillStyle='#d5f3ea';ctx.beginPath();ctx.moveTo(x-12,y);ctx.lineTo(x-3,y-5);ctx.lineTo(x-3,y+5);ctx.closePath();ctx.fill();
    if(Math.abs(vs)>.5){ctx.strokeStyle='#93ffbf';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x-8,y);ctx.lineTo(x-8,y-vs*3);ctx.stroke();}
    ctx.restore();
  }

  function open(kind,state,{land=null}={}){
    const course=courses[kind],dialog=document.getElementById('landing-dialog');
    if(!course||dialog.open)return;
    const hangar=kind==='hangar',flight=ShipCombat.landingFlight,bindings=flight.controls();
    const keys=new Set(),vertical=new Set(),scope=new AbortController(),{signal}=scope;
    const key=(name)=>bindings[name].toUpperCase();
    dialog.querySelector('h2').textContent=course.name;
    dialog.querySelector('.landing-mode').textContent=land?'Manual approach':'Landing practice';
    dialog.querySelector('.landing-keys').textContent=key('thrust')+'/'+key('reverse')+' thrust · '+key('left')+'/'+key('right')+' turn · '+key('strafeLeft')+'/'+key('strafeRight')+' strafe · Space rise · Shift descend · X brake';
    const canvas=dialog.querySelector('canvas'),result=dialog.querySelector('.landing-result');
    const verdict=result.querySelector('strong'),retry=result.querySelector('[data-landing-retry]'),finish=result.querySelector('[data-landing-finish]');
    const raster=hangar?paintHangar(course):paintField(course),ctx=canvas.getContext('2d');
    const readouts=dialog.querySelectorAll('.landing-readouts output');
    let run,raf=0,previous=0,completing=false;
    const clear=()=>{keys.clear();vertical.clear();};
    function start(){
      cancelAnimationFrame(raf);
      clear();
      const ship=flight.craft(state);
      [ship.x,ship.y]=course.start;
      run={ship,flight,bindings,keys,vertical,course,hangar,raster,ctx,readouts,altitude:course.altitude,
        time:0,verticalSpeed:0,wash:[],cam:{x:0,y:0,snap:true},outcome:''};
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
      const alt=['Space','ShiftLeft','ShiftRight','KeyX','ArrowUp','ArrowDown'].includes(event.code);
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
  return {courseAt,open,courses};
})();
