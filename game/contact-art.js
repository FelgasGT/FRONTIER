'use strict';

// Shipboard scopes and the orbit share a silhouette. Bake fine detail once,
// then turn the object and animate only its lights on subsequent frames.
const ContactArt=(()=>{
  const TAU=Math.PI*2;
  const models=new Map();
  const ship=name=>'ship-sprites/'+name+'.webp';
  const blue='#74dfff',gold='#ffb859',mint='#78ffd4',red='#ff694d';
  const hull=['#526171','#e4dfcb','#788493','#343f4d','#15202f','#718192'];
  const copper=['#72351a','#ffde8a','#d88732','#914612','#432621','#b67846'];
  const foil=['#5889c4','#205797','#5286cb','#18385c','#294681','#15233c'];
  function key(s){
    if(s.id==='observer')return 'observer';
    if(s.id?.startsWith?.('clue-'))return s.id.slice(5);
    const k=String(s.kind||s.id||'signal');
    if(k==='patrol'||s.id==='patrol')return /alien/i.test(s.encounter||s.name)?'alien':'pirate';
    if(k==='front'&&/relief/i.test(s.name))return 'relief';
    if(k==='derelict'&&s.hull!=null)return 'derelict/'+s.hull;
    return k;
  }
  // Cargo wreck textures are material sheets. Only the upper left quadrant
  // is the painted ship. The other three squares contain lighting maps.
  const fittings=['components','equipment','prospector-radar','countermeasures','survey-farms'].map(part=>'fitting-'+part+'.webp');
  // A station and a probe can share whole decoded material sheets.
  const partSheets=new Map();
  function loadSheet(src){
    if(partSheets.has(src))return partSheets.get(src);
    const img=new Image();
    img.src=src;
    const ready=img.decode().then(()=>img,()=>null);
    if(fittings.includes(src))partSheets.set(src,ready);
    return ready;
  }
  function sources(k){
    if(k.startsWith('derelict/')){
      const id=globalThis.Frontier?.logistics.hulls[Number(k.split('/')[1])]?.id;
      if(id&&typeof hullSprite==='function')return [hullSprite(id)];
    }
    switch(k){
      case 'wreck':case 'salvage':case 'derelict':return ['wreck-1.webp'];
      case 'returning':return ['wreck-2.webp'];
      case 'convoy':return ['wreck-1.webp','wreck-3.webp'];
      case 'pirate':return ['enemy-pirate-hammerhead-corvette.webp'];
      case 'alien':return [ship('bio-predator')];
      case 'maw':return ['fauna-world-maw.webp'];
      case 'organism':return [ship('bio-leviathan')];
      case 'relief':return [ship('bulk-hauler'),ship('vanguard-ion')];
      case 'front':return ['faction-freehold-compact-charter.webp','faction-iron-reavers-scrapfang.webp'];
      case 'mining':return [ship('mule')];
      case 'observer':return [ship('needle')];
      case 'flight':case 'berth':return [ship('celeste-ion')];
      case 'skin':return [ship('pathfinder-ion')];
      case 'rescue':case 'passenger':case 'distress':return fittings.slice(0,2);
      case 'cache':return fittings.slice(0,1);
      case 'beacon':case 'lighthouse':case 'chorus':case 'relay':case 'wr_collector':
      case 'hh_probe':case 'cartographer':case 'plerion_relay':case 'science':
      case 'military':case 'ruins':case 'civilian':return fittings;
      default:return [];
    }
  }
  function model(k){
    if(models.has(k))return models.get(k);
    const m={};
    models.set(k,m);
    const files=sources(k);
    if(files.length){
      m.ready=Promise.all(files.map(loadSheet)).then(images=>{
        bake(m,k,files[0]===fittings[0]||images.every(Boolean)?images:[]);
      });
    }else bake(m,k,[]);
    return m;
  }
  function gradient(g,colors){
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
    return g;
  }
  function glow(c,x,y,r,color){
    c.fillStyle=gradient(c.createRadialGradient(x,y,0,x,y,r),[color,color+'42',color+'00']);
    c.fillRect(x-r,y-r,2*r,2*r);
  }
  // Light flecks and scored panels for hand-built service hardware.
  let grain;
  function scuff(c,rand){
    if(!grain){
      grain=document.createElement('canvas');
      grain.width=grain.height=96;
      const p=grain.getContext('2d'),noise=p.createImageData(96,96);
      for(let j=0;j<noise.data.length;j+=4){
        const l=rand()<.25?235:12;
        noise.data.set([l,l,l,rand()*52],j);
      }
      p.putImageData(noise,0,0);
    }
    c.save();c.resetTransform();c.globalCompositeOperation='source-atop';
    c.fillStyle=c.createPattern(grain,'repeat');c.fillRect(0,0,c.canvas.width,c.canvas.height);
    c.restore();
  }
  function bake(m,k,images,close=false){
    if(!close)m.images=images;
    const layer=document.createElement('canvas');
    layer.width=layer.height=close?1152:384;
    const c=layer.getContext('2d');
    c.scale(layer.width/120,layer.height/120);c.translate(60,60);
    c.imageSmoothingQuality='high';
    c.lineJoin='round';
    m.lights=[];
    // Seed texture grain locally so that adding detail never changes a save.
    let seed=5731;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const alloy=(x,w,colors=hull)=>gradient(c.createLinearGradient(x,0,x+w,0),colors);
    function finish(fill,edge,weight){
      if(fill){c.fillStyle=fill;c.fill();}
      if(edge){c.lineWidth=weight;c.strokeStyle=edge;c.stroke();}
    }
    function box(x,y,w,h,fill,edge='#080f16',weight=1,r=0){
      c.beginPath();c.roundRect(x,y,w,h,r);finish(fill,edge,weight);
    }
    function oval(x,y,rx,ry,fill,edge,width=1,tilt=0){
      c.beginPath();c.ellipse(x,y,rx,ry,tilt,0,TAU);finish(fill,edge,width);
    }
    function path(coords,fill,edge,width=1){
      c.beginPath();c.moveTo(coords[0],coords[1]);
      for(let i=2;i<coords.length;i+=2)c.lineTo(coords[i],coords[i+1]);
      if(fill)c.closePath();finish(fill,edge,width);
    }
    function flecks(r,spread,n,color){
      if(close)return;
      for(let i=0;i<n;i++){
        const a=rand()*TAU,d=r+rand()*spread,size=rand()**3*1.6+.2;
        c.globalAlpha=.35+rand()*.65;
        oval(d*Math.cos(a),.78*d*Math.sin(a),size,size*.53,i%2?color:'#d7d9de',null,0,rand()*TAU);
      }
      c.globalAlpha=1;
    }
    function light(x,y,color=blue,r=8){m.lights.push([x,y,color,r]);}
    // Close inspection adds subdivisions, weathering and fasteners to the
    // same physical parts. Keeping these off the map avoids shimmer.
    function fastener(x,y,r=.48){
      oval(x,y,r,r,'#0c1016','#a7b2c2',.13);
      oval(x-r*.28,y-r*.28,r*.56,r*.56,'#828588');
    }
    function grille(x,y,w,h){
      box(x,y,w,h,'#131a21','#c3c4c6',.22,.45);
      for(let j=1;j<h-.4;j+=.91)path([x+.4,y+j,x+w-.4,y+j],null,'#8997a2',.27);
    }
    function stripe(x,y,w){
      box(x,y,w,1.9,'#171a1c','#0a1419',.18);
      for(let i=0;i<w-2;i+=2.9)path([x+i+.15,y+1.9,x+i+.97,y+.07,x+i+2.35,y+.07,x+i+1.51,y+1.9],'#e9af44');
    }
    function hatch(x,y,w,h){
      box(x,y,w,h,'#14223466','#2a2824',.4,.75);
      box(x+.25,y+.28,w-.5,h-.56,null,'#f8e9c182',.18,.55);
      for(const a of [x+1,x+w-1])for(const b of [y+1,y+h-1])fastener(a,b,.32);
    }
    function damage(){
      // Keep damage on occupied plating, clear of the intact docking collar.
      const id=Number(k.split('/')[1]);
      const [x,y,angle,length]=({
        2:[8,10,.37,.74], 3:[-12,7,-.48,.78], 4:[0,-33,.23,.94],
        5:[-11,13,1.19,1.14], 10:[9,17,.59,.78], 13:[-5,20,-.61,.64],
        19:[14,-11,-1.34,.83], 21:[-10,-14,.45,.58]
      })[id]||[0,16,0,.8];
      m.breach=[x,y,angle];
      c.save();c.globalCompositeOperation='source-atop';
      // Power is down, including the baked exhaust lights at the stern.
      box(-60,-60,120,120,gradient(c.createLinearGradient(0,-50,0,50),
        ['#0f1c270b','#0e193432','#080f2039','#08102040','#030915ab']),null);
      c.translate(x,y);c.rotate(angle);c.scale(length,length);
      const scorch=gradient(c.createRadialGradient(0,0,0,0,0,18),['#080908fb','#201911d8','#341a1100']);
      box(-18,-18,36,36,scorch,null);
      const cuts=[-15,2,-7,-3,-1,1,7,-4,15,-2];
      path(cuts,null,'#100d0af2',3.3);
      for(let i=0;i<148;i++){
        const f=rand()*3.999,j=Math.floor(f)*2,t=f%1;
        const u=cuts[j]*(1-t)+cuts[j+2]*t,v=cuts[j+1]*(1-t)+cuts[j+3]*t;
        const d=(rand()-.5)*12;
        path([u,v,u+1,v+.28,u+d*.27,v+d],i%4?'#241813':'#b89a79',i%7?'#05070a':'#d28846',.15);
        if(i%9===1)oval(u,v,.27,.15,'#ffb648');
      }
      // Individual impact pits around the opened seam.
      for(let i=0;i<52;i++){
        const u=rand()*28-14,v=rand()*22-11,r=.18+rand()**3*1.1;
        oval(u,v,r,r*.79,'#110e0eab','#080709ca',r*.25);
        oval(u+r*.3,v+r*.42,r*.52,r*.2,'#d7c6ae9b');
      }
      c.restore();light(x,y,'#ff9945',5);
    }
    function vessel(i,x,y,length,angle){
      const img=images[i],wreck=img.src.includes('/wreck-');
      const w=wreck?img.width/2:img.width,h=wreck?img.height/2:img.height;
      const scale=length/Math.max(w,h);
      c.save();c.translate(x,y);c.rotate(angle);
      if(close)c.filter=wreck?'contrast(1.32) saturate(1.28)':'brightness(1.16) contrast(1.04)';
      else c.filter=k==='berth'||k==='flight'||k==='front'?'brightness(1.14)':'brightness(1.48) contrast(1.04)';
      c.drawImage(img,0,0,w,h,-w*scale/2,-h*scale/2,w*scale,h*scale);
      c.restore();
    }
    // The survey dish, avionics, cargo cases and arrays are parts from
    // ship fitting. Reuse their painted metal, glass and insulation at both
    // distances, with thin booms and joints drawn at the sprite resolution.
    function component(image,x,y,w,h,angle=0,col=0,row=0,n=1,m=n){
      // In an offline cache with a missing sheet, keep a plain service module
      // in the same socket rather than losing the entire contact.
      if(!image){
        c.save();c.translate(x,y);c.rotate(angle);
        shell(-w*.35,-h*.35,w*.7,h*.7);
        grille(-w*.24,-h*.21,w*.48,h*.42);
        c.restore();
        return;
      }
      const sw=image.width/n,sh=image.height/m;
      c.save();c.translate(x,y);c.rotate(angle);
      c.drawImage(image,sw*col+1,sh*row+1,sw-2,sh-2,-w/2,-h/2,w,h);
      c.restore();
    }
    function arm(x1,y1,x2,y2,d=2){
      path([x1,y1,x2,y2],null,'#05090e',d+.38);
      path([x1,y1,x2,y2],null,'#454c52',d);
      path([x1-d*.26,y1-d*.26,x2-d*.26,y2-d*.26],null,'#b3af9d',d*.28);
    }
    function shell(x,y,w,h,colors=hull){
      box(x+.65,y+.76,w,h,'#030508b0',null,0,1.3);
      box(x,y,w,h,alloy(x,w,colors),'#0a0c10',.34,1.3);
      box(x+.21,y+.15,w-.42,.32,'#fffada8e',null);
      box(x+.21,y+h-.75,w-.42,.68,'#0407068e',null);
    }
    function vane(side,broken){
      c.save();c.scale(side,1);
      arm(5,2,broken?41:49,2,4);
      for(let j=0;j<2;j++){
        const x=17+j*18;
        if(j&&broken){
          arm(x,-18,x+13,-16,.84);arm(x,20,x+9,22,.86);
          path([x,-17,x+11,-16,x+6,-12,x+11,-8,x+4,-4,x+7,-1,x+1,8,x+3,17,x,18],
            alloy(x,12,foil),'#7a8a99',.24);
          for(let l=0;l<7;l++){
            const u=rand()*11;
            path([x+2,1+l*2,x+8,4+l*1.7,x+8+u,2+l*2.7],null,l%2?'#915425':'#c3cad1',.22);
          }
          continue;
        }
        // Solar laminates with a seam between every string of cells.
        shell(x,-18,17.4,39);
        box(x+.48,-17.4,16.54,37.6,'#090e18',null);
        for(let l=0;l<4;l++)for(let row=0;row<8;row++){
          const u=x+.75+l*4.06,v=-17.12+row*4.65;
          const glint=side===1&&l===3&&j===1;
          box(u,v,3.8,4.38,glint?'#192537':rand()>.5?'#19375c':'#284465',null,0,.4);
          if(close)for(let z=0;z<6;z++)path([u+.18,v+.45+z*.67,u+3.68,v+.45+z*.67],null,'#b3d6fd64',.09);
          path([u+1.93,v,u+1.93,v+4.4],null,'#d7c899',.11);
        }
        box(x,-17.4,17,37.6,gradient(c.createLinearGradient(x,-15,x+19,7),
          ['#05051599','#8cbbe822','#abd5f548','#151f3410','#0b0c1a8b']),null);
        for(const y of [-18,1,20]){arm(x-.5,y,x+18,y,.74);for(const u of [x,x+17])fastener(u,y,.62);}
      }
      shell(11,-1,5,6,copper);
      c.restore();
    }
    function rescuePod(){
      const [parts,gear]=images;
      c.save();c.scale(.88,.9);
      component(parts,0,24,46,43,0,2,0,4);
      for(const s of [-1,1]){
        c.save();c.scale(s,1);
        arm(26,-8,29,-34,.82);
        component(gear,26,8,14,52,0,0,1,3,2);
        c.restore();
      }
      // A hard ceramic shell and recessed, slightly angled pressure hatch.
      const paint=['#626663','#b8b7aa','#faf3da','#a7a493','#5e6263','#182636'];
      box(-24,-43,48,80,alloy(-24,48,paint),'#302d27',.72,18);
      for(const y of [-26,13,28]){
        shell(-24.4,y,48.8,5,['#482017','#fd9947','#fc652a','#a03018','#491c0f']);
        for(let x=-21;x<=21;x+=5.2){fastener(x,y+.9,.36);fastener(x,y+4.1,.36);}
      }
      for(const s of [-1,1]){
        c.save();c.scale(s,1);
        hatch(16,-18,5,17);
        grille(16,3,5,8);
        hatch(7,-36,8,8);
        path([4,-42,5,-29,12,-27],null,'#1d222588',.36);
        for(let i=0;i<4;i++)fastener(19,-17+5*i,.42);
        c.restore();
      }
      component(parts,0,-6,39,39,-Math.PI/2,3,2,4);
      stripe(-14,19,28);
      if(close){
        for(let i=0;i<220;i++){
          const x=rand()*41-20,y=rand()*49-21;
          if(Math.abs(x)<14&&y<14)continue;
          path([x,y,x+.35+rand()*.8,y-.13],null,i%2?'#f7f2eb96':'#241a0e9c',.06+rand()*.22);
        }
        for(const y of [-26,13]){
          box(-7,y+.65,14,3.8,'#251d18b3',null);
          for(let x=-5;x<6;x+=1.15)box(x,y+1,.22+rand()*.63,3,'#e4d8ac',null);
        }
        for(const x of [-14,14])arm(x,-19,x,11,.66);
      }
      for(let i=0;i<11;i++)box(i*2.42-12,22,1.42,4,'#121717a1',null);
      shell(-3,-47,6,6);
      c.restore();
      light(0,-40,red,11);light(1,-8,gold,5);
    }
    function containers(){
      const [parts]=images;
      for(const y of [-20,21])shell(-41,y,82,6);
      for(let i=0;i<3;i++){
        const x=(i-1)*30,offset=i===1?-6:3;
        for(const sign of [-1,1]){
          component(parts,x,offset+sign*16,37,35,Math.PI/2,3,1,4);
          for(const y of [-11,9])stripe(x-8,offset+sign*16+y,16);
        }
        shell(x-14,offset-2,28,5);
        for(const dx of [-12,11])fastener(x+dx,offset,.72);
      }
      shell(-43,-3,86,5);
      grille(-9,-2.5,18,4);
      light(0,-.4,gold,5);
    }
    function reflector(x,y,w,angle=0){
      if(!images[2])return dish(x,y,w/44);
      component(images[2],x,y,w*1.86,w*1.86,angle);
    }
    function instrument(){
      const [parts,gear,,sensor,farm]=images;
      const wind=k==='wr_collector',arrayProbe=k==='hh_probe'||k==='cartographer';
      const station=k==='science'||k==='military'||k==='ruins';
      const mast=k==='beacon'||k==='lighthouse'||k==='chorus';
      const storm=k==='plerion_relay',broken=k==='relay';
      if(station){
        // Empty trusses between the receiver and its service ring.
        oval(0,0,39,31,null,'#111419',8);
        oval(0,0,39,31,null,alloy(-39,78),6);
        for(let i=0;i<24;i++){
          const a=i/24*TAU;
          c.save();c.scale(1,.8);c.rotate(a);
          if(i%3===0)arm(5,0,39,0,3);
          shell(35,-4,8,7,i%3?hull:copper);
          if(i%3===0)grille(35,-3,8,5);
          c.restore();
        }
      }
      if(wind||broken||k==='ruins')flecks(38,17,45,gold);
      if(storm)glow(c,0,0,54,'#51257b');
      for(const s of [-1,1]){
        c.save();c.scale(s,1);
        if(mast){
          const y=k==='lighthouse'?-7:4;
          arm(5,6,26,y,5);arm(6,18,26,y,1);
          component(gear,26,y,19,53,0,0,1,3,2);
          arm(26,y-19,26,y-42,1.3);
          shell(24,y-31,4,8,copper);
          light(26*s,y-41,red,9);
          if(k==='chorus')reflector(27,0,17,.4);
        }else if(wind||arrayProbe){
          // A splayed vane collector, with scaled thermal radiator panels.
          for(let j=0;j<3;j++){
            c.save();c.translate(6+j*2,-2+j*9);c.rotate(.41+j*.21);
            arm(0,3,10,-49,2);
            if(wind){
              component(sensor,8,-25,19,48,0,1,0,2);
              shell(5,-45,9,5,copper);
            }else{
              component(parts,8,-23,18,53,0,3,3,4);
              if(k==='cartographer')component(parts,9,-46,10,12,0,2,1,4);
            }
            c.restore();
          }
        }else if(storm||k==='military'){
          component(farm,29,1,54,30,-.39,1,0,2,1);
          component(gear,23,9,24,44,.68,2,0,3,2);
          if(k==='military')reflector(31,13,16,.21);
          else light(24*s,9,'#b484ff',10);
        }else if(station){
          arm(8,-5,42,-5,4);
          component(parts,34,-4,29,33,Math.PI/2,1,0,4);
          reflector(31,12,20,.17);
        }else vane(1,broken&&s===1);
        c.restore();
      }
      shell(-6,-34,12,67);
      component(farm,0,-31,47,24,-Math.PI/2,0,0,2,1);
      component(gear,0,23,27,42,0,0,1,3,2);
      component(parts,0,4,30,44,Math.PI/2,2,0,4);
      for(const s of [-1,1]){
        shell(s*11-1.6,-6,3.2,30,copper);
        for(let i=0;i<4;i++)shell(s*11-2.2,-4+i*8,4.4,1.6);
      }
      if(storm||k==='science')component(gear,0,2,29,29,0,2,0,3,2);
      else if(wind)component(sensor,0,5,30,28,0,1,0,2);
      else component(sensor,0,6,25,25,0,1,1,2);
      if(wind||k==='ruins')reflector(0,-17,40,-.11);
      else if(mast||k==='military')component(gear,0,-21,28,32,0,0,0,3,2);
      else if(k==='civilian')component(parts,0,-22,37,37,0,2,3,4);
      else reflector(0,-20,arrayProbe?21:34,broken?-.14:0);
      if(broken){
        c.save();c.globalCompositeOperation='source-atop';
        glow(c,34,2,18,'#21160f');
        for(let i=0;i<64;i++){
          const a=rand()*TAU,r=rand()*11;
          oval(34+Math.cos(a)*r,2+Math.sin(a)*r,.2+rand()*.55,.36,i%9?'#080909':'#d68433');
        }
        c.restore();
        light(34,2,'#ff9944',5);
      }
      light(0,-22,wind?gold:storm?'#d590ff':blue,7);
      light(0,36,broken?red:gold,6);
    }
    function dish(x,y,size){
      c.save();c.translate(x,y);c.scale(size,size);
      oval(0,0,22,17,alloy(-22,44),'#b2bfcc',1.5);
      oval(0,0,17,13,'#212937','#0b1521',1);
      for(let i=0;i<16;i++){
        const a=i/16*TAU;
        path([0,-3,17*Math.cos(a),13*Math.sin(a)],null,'#778591',1);
      }
      if(close){
        for(let i=1;i<=9;i++)oval(0,0,i*1.78,i*1.39,null,'#abb8c96e',.3);
        for(let i=0;i<32;i++){
          const a=i/32*TAU;
          fastener(19.2*Math.cos(a),15*Math.sin(a),.58);
          if(i%8===0)path([17*Math.cos(a),13*Math.sin(a),0,-5],null,'#e1e6e1',.67);
        }
      }
      oval(0,-3,5,4,'#0c1421','#b2a57a',1.7);
      c.restore();
    }
    function orrery(){
      for(let i=0;i<5;i++){
        c.save();c.rotate(i*1.01);
        const r=51-i*5,w=19-i*2;
        oval(0,0,r,w,null,'#201009',6);
        oval(0,0,r,w,null,alloy(-r,2*r,copper),4.6);
        oval(0,0,r-.7,w-.7,null,'#ffeeb46b',.9);
        if(close){
          for(let j=0;j<52;j++){
            const a=j*TAU/52,x=r*Math.cos(a),y=w*Math.sin(a);
            c.save();c.translate(x,y);c.rotate(Math.atan2(w*Math.cos(a),-r*Math.sin(a)));
            path([0,-2.16,0,2.16],null,'#28180b',.17);
            path([.18,-2,.18,2],null,'#fff0c47f',.11);
            fastener(1,1.3,.24);
            c.restore();
          }
        }
        for(const x of [r,-r]){
          oval(x,0,2.1,3.8,alloy(x-3,6),'#76635a',.6);
          fastener(x,0,1.3);
        }
        c.restore();
      }
      light(-50,0,gold,9);light(50,0,gold,9);
    }
    // A fractured mineral core surrounded by splintered, gold-bearing prisms.
    function relic(){
      glow(c,-5,-3,49,'#ac5b18');
      function shard(x,y,h,w,tilt,value){
        c.save();c.translate(x,y);c.rotate(tilt);
        const ridge=(rand()-.5)*w*.67,tip=-h-w*(.45+rand()*.65),base=-h+w*.64;
        const shoulder=-h+(rand()-.5)*w,cut=ridge+(rand()-.5)*w;
        const profile=[-w*.63,0,-w,-h,cut,tip,w,shoulder,w*.64,0];
        path(profile,gradient(c.createLinearGradient(0,tip,0,0),['#f5d490','#a77135','#423229','#111419']),'#160d08',.44);
        c.clip();
        path([ridge,base,cut,tip,w,shoulder,w,0,ridge*.6,0],gradient(c.createLinearGradient(ridge,0,w,0),
          ['#201917','#423423','#271f1c','#0a0c11','#9a6329']));
        path([-w,-h,cut,tip,ridge,base],gradient(c.createLinearGradient(-w,-h,ridge,base),
          ['#fff0c5','#f8c46b','#724726']),'#fad691',.21);
        path([cut,tip,w,shoulder,ridge,base],'#794622','#d2a054',.16);
        // Uneven growth striations follow the two faces, breaking at the ridge.
        for(let i=0;i<Math.round(h*1.7);i++){
          const v=-h+rand()*h,u=ridge*(1-.4*(v/h+1));
          path([-w,v-w*.6,u,v,w,v-w*.41],null,rand()<.52?'#100e1470':'#ffce7548',rand()**3*.59+.07);
        }
        for(let i=0;i<7;i++){
          let u=-w+rand()*w*2,v=-h*rand();
          for(let j=0;j<6;j++){
            const du=(rand()-.55)*w*.59,dv=rand()*w*.49;
            path([u,v,u+du,v+dv],null,j%4?'#0c090abc':'#ffd788a8',rand()*.49+.09);
            u+=du;v+=dv;
          }
        }
        path([ridge*.6,0,ridge,base,-w,-h,cut,tip],null,'#ffe7a4ad',.29);
        c.fillStyle='rgba(15,9,13,'+(1-value)+')';c.fillRect(-w,tip,w*2,-tip);
        c.restore();
      }
      for(let i=0;i<39;i++){
        const a=i*2.4,r=7+rand()*11;
        shard(Math.sin(a)*r,-Math.cos(a)*r,9+rand()*18,1+rand()*4,a,.4+rand()*.55);
      }
      shard(-6,13,46,9,-.64,.85);
      shard(5,15,51,12,.14,1);
      shard(3,14,34,8,.95,.93);
      shard(-2,6,27,6,-.38,.94);
      for(let i=0;i<26;i++){
        const a=i*2.4,r=rand()*13;
        shard(Math.sin(a)*r,9-Math.cos(a)*r,4+rand()*15,1+rand()*4,a,.56+rand()*.44);
      }
      flecks(33,22,44,gold);
      light(-4,-30,gold,7);light(17,2,gold,4);
    }

    if(images.length&&(!images[0]||images[0].src.includes('/fitting-'))){
      if(k==='cache')containers();
      else if(k==='rescue'||k==='distress'||k==='passenger')rescuePod();
      else instrument();
      // Cool shadow on the unlit flank, with warm reflected sunlight across the opposing rim.
      c.save();c.globalCompositeOperation='source-atop';
      box(-60,-60,120,120,gradient(c.createLinearGradient(-24,-40,26,34),
        ['#fff0c52d','#fff3c90b','#1c172300','#0a112539','#0306179c']),null);
      c.restore();
      scuff(c,rand);
    }else if(images.length){
      if(k==='front'||k==='relief'){
        const war=k==='front';
        vessel(0,-21,-8,73,.36);
        vessel(1,21,9,65,war?Math.PI+.36:.36);
        light(-28,12,blue);light(27,war?-13:26,war?red:blue);
      }else if(k==='convoy'){
        flecks(17,34,72,gold);
        vessel(1,-15,-24,83,.26);vessel(0,1,1,99,.13);vessel(0,13,28,61,.05);
        light(5,1,gold,8);
      }else if(images[0].src.includes('/wreck-')){
        flecks(26,31,77,gold);
        vessel(0,0,0,120,0);
        // Fire behind the cut, with scorched plates catching the last light.
        c.save();c.globalCompositeOperation='source-atop';
        box(-60,-60,120,120,gradient(c.createLinearGradient(-6,-18,6,26),
          ['#fff9d425','#04112031','#030713c4']),null);
        for(let i=0;i<56;i++){
          const x=12+rand()*11,y=(rand()-.5)*18;
          oval(x,y,.23+rand()*.65,.22+rand()*.37,i%6?'#150d08':'#ffc05c');
        }
        c.restore();
        light(16,-4,gold,7);light(14,3,red,4);
      }else if(k==='observer'){
        c.shadowBlur=22;c.shadowColor='#7892fa';
        vessel(0,0,0,97,0);
      }else{
        const abandoned=k.startsWith('derelict/');
        vessel(0,0,0,100,0);
        if(abandoned&&close)damage();
        else if(abandoned){
          flecks(21,31,61,'#bf9370');
          path([-14,0,-8,-4,-1,0,10,-10,5,-2,18,-2,7,3,3,8,-2,3],'#10111aee');
          light(5,1,'#ff994a',10);
        }else light(0,k==='maw'?-25:36,k==='maw'||k==='alien'?red:blue,10);
      }
    }
    else if(cloudKinds.includes(k)||glintKinds.includes(k)){
      drawField(c,k,{art:clouds(k,cloudKinds.includes(k),144)},0);
    }
    else{
      if(k==='ancient')orrery();
      else if(k==='fossil')relic();
      else instrument();
      scuff(c,rand);
    }
    m.art=layer;
    if(close)return;
    // Tiny sprites need a filtered copy to avoid toggling single pixels as
    // they drift around an orbit. Never downsample the original every frame.
    m.small=document.createElement('canvas');
    m.small.width=m.small.height=84;
    const thumb=m.small.getContext('2d');
    thumb.imageSmoothingQuality='high';
    thumb.drawImage(layer,0,0,84,84);
  }
  // A pair of independently drifting layers gives returns a turbulent
  // surface without evaluating the density field again on every frame.
  const cloudKinds=['dust','garden','wake','bio'];
  const glintKinds=['echo','scar','hunger','mirror','faint','knock','signal'];
  function clouds(k,plume,n=448){
    const map=document.createElement('canvas');
    map.width=map.height=n;
    const c=map.getContext('2d'),pixels=c.createImageData(n,n),p=pixels.data;
    const tint=({dust:[253,159,61],garden:[113,224,142],bio:[66,220,196],wake:[102,174,255],
      scar:[244,48,25],hunger:[252,95,52],faint:[155,175,208],mirror:[119,236,255],
      echo:[114,137,255],knock:[219,103,188]})[k]||[173,123,255];
    const data=new Float32Array(65536);
    let seed=21753;
    for(const char of k)seed=Math.imul(seed,31)+char.charCodeAt(0);
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<data.length;i++)data[i]=rand();
    function noise(x,y,octaves){
      let sum=0;
      for(let j=1;j<=octaves;j*=2){
        const u=x*j,v=y*j,a=Math.floor(u),b=Math.floor(v);
        let fx=u-a,fy=v-b;
        fx*=fx*(3-2*fx);fy*=fy*(3-2*fy);
        const i=(b&255)*256,ii=(b+1&255)*256,t=a&255,tt=a+1&255;
        const left=data[i+t]*(1-fx)+data[i+tt]*fx,right=data[ii+t]*(1-fx)+data[ii+tt]*fx;
        sum+=(left*(1-fy)+right*fy-.5)/j;
      }
      return sum;
    }
    const fade=t=>Math.max(0,Math.min(1,t));
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x=2*i/n-1,y=2*j/n-1,r=Math.sqrt(x*x+y*y),index=(j*n+i)*4;
      if(r>=1||!plume&&r<.18)continue;
      const wind=noise(x*3,y*3,16),angle=r*(plume?1.27:5.8)+wind*(plume?.44:.26);
      const cs=Math.cos(angle),sn=Math.sin(angle),u=cs*x-sn*y,v=sn*x+cs*y;
      const eddy=noise(4*u+wind,6*v+wind*1.72,32);
      const grit=noise(16*u+eddy*2,22*v+wind,8);
      const veil=eddy+.34*grit+.29*wind;
      let energy,edge;
      if(plume){
        // Dense pockets block the light from behind. Only their windswept
        // edges catch direct light, with scattered grains underneath.
        const lane=Math.abs(veil-.13);
        edge=fade(1-r+.31*wind)*fade((1-r)*4);
        const front=1/(1+lane*lane*266);
        energy=(.38+eddy*.82+grit*.37+front*.63)*edge*1.56;
      }else{
        const radius=r+wind*.12+eddy*.055+grit*.013;
        const rim=Math.abs(radius-.395);
        edge=fade(1-Math.abs(radius-.46)*2.1)*fade((radius-.29)*12);
        const folds=Math.sin(38*radius+13*eddy+grit*3);
        energy=edge*(.36+.7*veil+.22*folds+.76/(1+rim*rim*1100)+grit*.48);
      }
      const light=fade(energy+(rand()-.5)*.11),white=fade((light-.68)*2.65);
      for(let z=0;z<3;z++)p[index+z]=tint[z]*(.2+.86*light)+(255-tint[z])*white;
      p[index+3]=255*fade((1-r)*7)*fade(energy*1.38);
    }
    c.putImageData(pixels,0,0);
    c.globalCompositeOperation='lighter';
    for(let i=0;i<1700;i++){
      const a=rand()*TAU,r=(plume?rand()*.93:.40+rand()**2*.49)*n*.5;
      const f=rand()**6,s=n*(.0008+.0025*f);
      c.fillStyle='rgba(255,230,200,'+(.11+f*.79)+')';
      c.fillRect(n*.5+r*Math.cos(a),n*.5+r*Math.sin(a),s,s);
    }
    return map;
  }
  function drawField(c,k,m,t){
    const plume=cloudKinds.includes(k),scar=k==='scar',voidStar=k==='hunger',mirror=k==='mirror';
    const color=scar||voidStar?red:mirror?blue:'#b799ff';
    c.save();
    c.scale(1,plume?.6:scar?.32:k==='faint'?.52:.9);
    const alpha=c.globalAlpha;
    for(let i=0;i<2;i++){
      c.save();
      c.globalAlpha=alpha*(i?.43:.88)*(k==='faint'?.57:1);
      if(i)c.globalCompositeOperation='lighter';
      if(plume)c.translate((i?11:-11)*Math.cos(.17*t),Math.sin(t*.21+i*4)*6);
      c.rotate(t*(plume?(i?-.017:.029):(i?-.054:.087))+2.32*i);
      const s=plume?50:56;
      c.drawImage(m.art,-s,-s,2*s,2*s);
      c.restore();
    }
    if(!plume){
      if(k!=='faint'){
        c.fillStyle=gradient(c.createRadialGradient(0,0,0,0,0,23),['#030510','#05050e','#01020b','#00000000']);
        c.fillRect(-23,-23,46,46);
      }
      c.globalCompositeOperation='lighter';
      if(mirror||scar){
        c.rotate(mirror?t*.41:.055*Math.sin(t*.57));
        c.scale(1,scar?.2:.056);
        glow(c,0,0,55,color);
        c.scale(1,.27);
        glow(c,0,0,55,'#ffffff');
      }
    }
    c.restore();
    if(!plume&&!voidStar)glow(c,0,0,10+Math.sin(t*1.9)*1.6,color);
  }
  function motes(c,t,hot,plume){
    c.save();
    c.globalCompositeOperation='lighter';
    const alpha=c.globalAlpha;
    for(let i=0;i<(plume?290:93);i++){
      const a=i*2.39996+t*(.033+(i%9)*.004);
      const r=plume?(13+i%47):Math.min(58,32+Math.sin(i*107)*22);
      const x=r*Math.cos(a),y=r*Math.sin(a)*(plume?.44:.89);
      const life=.45+.43*Math.cos(i*77+t*1.56);
      c.globalAlpha=alpha*life;
      c.fillStyle=i%5?hot?'#ffcd88':'#d2daec':'#ffffff';
      const w=.08+.49*life;
      c.fillRect(x,y,w*(plume?1:1.75),w);
      if(i%18===0)glow(c,x,y,1.08+life,hot?gold:blue);
    }
    c.restore();
  }
  // Inspection surfaces are generated lazily. Keeping the last two permits
  // a transition between contacts without caching a large texture per ship.
  const closeups=new Map();
  // Exhaust locations from the Hammerhead and Mule mounts in combat.
  const jets={pirate:[[-8,45.5],[8,45.5],[-15.3,42],[15.3,42]],mining:[[-13.4,49],[7.3,49]]};
  function angleFor(k){
    if(['wreck','convoy','salvage','returning','faint','dust','wake'].includes(k))return .21;
    if(k==='scar')return -.8;
    return k==='pirate'||k==='front' ? .45 : -.42;
  }
  function portrait(k,base){
    const plume=cloudKinds.includes(k),field=plume||glintKinds.includes(k);
    let m=closeups.get(k);
    if(!m){
      m={lights:[]};
      if(field)m.art=clouds(k,plume);
      else bake(m,k,base.images,true);
      if(closeups.size>=2)closeups.delete(closeups.keys().next().value);
      closeups.set(k,m);
    }
    return m;
  }
  // A physical split-leaf docking hatch. It stays fixed to the hull centre
  // so the flight simulation and its approach guide share a single origin.
  let hatchArt;
  function collar(){
    if(hatchArt)return hatchArt;
    const plate=document.createElement('canvas');
    plate.width=plate.height=160;
    const c=plate.getContext('2d');
    c.translate(80,80);
    const rim=gradient(c.createLinearGradient(-40,-55,32,63),hull);
    function octagon(radius,paint){
      c.fillStyle=paint;c.beginPath();
      for(let i=0;i<8;i++){
        const a=(i+.5)*TAU/8;
        c.lineTo(Math.cos(a)*radius,Math.sin(a)*radius);
      }
      c.closePath();c.fill();
    }
    octagon(78,'#090d13');octagon(72,rim);octagon(64,'#3c4651');octagon(59,'#111419');
    octagon(53,'#bf823b');octagon(47,'#10151f');octagon(40,rim);
    c.fillStyle='#070e14';c.fillRect(-2,-39,4,78);
    for(const side of [-1,1]){
      c.save();c.scale(side,1);
      c.fillStyle='#303940';c.fillRect(6,-19,21,38);
      c.fillStyle='#999687';c.fillRect(7,-18,18,35);
      c.fillStyle='#474c50';
      for(let y=-13;y<=13;y+=5)c.fillRect(11,y,11,2);
      c.restore();
    }
    for(let i=0;i<8;i++){
      c.rotate(TAU/8);
      c.fillStyle='#131c25';c.fillRect(-3,-63,6,5);
      c.fillStyle=i%2?'#3c4755':'#bbfffd';c.fillRect(-10,-47,20,5);
    }
    hatchArt=plate;
    return plate;
  }
  function vent(c,breach,t){
    const [x,y,angle]=breach;
    c.save();c.translate(x,y);c.rotate(angle);
    const alpha=c.globalAlpha;
    // Tiny, non-solid ejecta. Keep the shower on a single side of the hull.
    for(let i=0;i<18;i++){
      const p=(t*.36+i*.618)%1,spread=Math.sin(i*37);
      c.globalAlpha=alpha*(1-p)*(.39+.61*Math.sin(Math.PI*p));
      const u=spread*(2+5*p),v=-p*(14+9*Math.cos(i));
      c.fillStyle=i%3?'#ffc089':'#bbd9e8';
      c.fillRect(u,v,.18+.23*(1-p),.37+.52*(1-p));
    }
    c.restore();
  }
  // Coordinates use combat world units. The caller owns orientation and drift.
  // Size is the length of the visible hull, excluding detached dust and glow.
  function drawFlight(ctx,row,x,y,size,seconds=0){
    if(!(size>0))return false;
    const k=key(row),base=model(k);
    if(!base.art)return false;
    const m=portrait(k,base),shipwreck=k.startsWith('derelict/');
    const salvage=['wreck','salvage','derelict'].includes(k);
    const pod=['rescue','passenger','distress'].includes(k);
    // Atlas wrecks occupy a little under three quarters of their frame.
    const span=salvage?138:pod?113:100;
    ctx.save();ctx.translate(x,y);ctx.scale(size/100,size/100);
    // Mip filtering keeps the plate seams stable as the camera zooms.
    ctx.imageSmoothingQuality='medium';
    ctx.drawImage(m.art,-span*.6,-span*.6,span*1.2,span*1.2);
    if(shipwreck||salvage)ctx.drawImage(collar(),-5,shipwreck?44:-5,10,10);
    ctx.globalCompositeOperation='lighter';
    const alpha=ctx.globalAlpha;
    if(m.breach||salvage)vent(ctx,m.breach||[15,-1,1.12],seconds);
    // Blue Choir still cycles its four launch beacons on backup power.
    if(k==='derelict/5'){
      for(const u of [-5,5])for(const v of [-10,10]){
        ctx.globalAlpha=alpha*(.62+.37*Math.sin(seconds*2.8+v*.13));
        glow(ctx,u,v,3,blue);
      }
    }
    for(const [u,v,color,r] of m.lights){
      const f=.5+.5*Math.cos(seconds*(pod?4.7:2.4)+u+v);
      const strobe=pod&&color===red;
      ctx.globalAlpha=alpha*(strobe?.18+.82*f**5:.4+.46*f);
      const a=u*span/100,b=v*span/100;
      glow(ctx,a,b,r*(strobe?1.52:1),color);
      glow(ctx,a,b,r*.26,'#fff6e3');
    }
    if(shipwreck||salvage){
      ctx.globalAlpha=alpha*(.49+.26*Math.cos(seconds*2.35));
      for(const side of [-1,1])glow(ctx,side*2.8,0,2.4,mint);
    }
    ctx.restore();
    return true;
  }
  function drawClose(ctx,row,x,y,size,seconds=0){
    if(!(size>0))return false;
    const k=key(row),base=model(k),t=seconds;
    if(!base.art)return false;
    const plume=cloudKinds.includes(k),field=plume||glintKinds.includes(k);
    const m=portrait(k,base);
    const wreck=['convoy','wreck','salvage','returning','derelict'].includes(k)||k.startsWith('derelict/');
    const abandoned=wreck||['relay','wr_collector','plerion_relay'].includes(k);
    const organic=['maw','alien','organism'].includes(k);
    const angle=angleFor(k);
    ctx.save();ctx.translate(x,y);
    ctx.scale(size/120,size/120);
    ctx.rotate(angle+.083*Math.sin(t*.23+k.length)+(k==='ancient'?t*.12:0));
    if(field)drawField(ctx,k,m,t);
    else{
      ctx.save();
      ctx.globalAlpha*=.25;
      glow(ctx,0,0,60,organic?red:abandoned?gold:blue);
      ctx.restore();
      if(jets[k]){
        ctx.save();
        ctx.globalCompositeOperation='lighter';
        for(const [u,v] of jets[k]){
          ctx.save();ctx.translate(u,v);
          ctx.scale(1,2.4+.3*Math.cos(t*7+u));
          glow(ctx,0,0,5,gold);glow(ctx,0,0,2,'#fffada');
          ctx.restore();
        }
        ctx.restore();
      }
      ctx.drawImage(m.art,-60,-60,120,120);
    }
    if(field||abandoned||k==='fossil')motes(ctx,t,abandoned||k==='dust'||k==='fossil',plume);
    ctx.globalCompositeOperation='lighter';
    const alpha=ctx.globalAlpha;
    for(const [a,b,color,r] of m.lights){
      const f=.5+.5*Math.cos(t*2.35+a+b),dark=abandoned?.27:.45;
      ctx.globalAlpha=alpha*(dark+(1-dark)*(color===red?f**6:f));
      glow(ctx,a,b,r,color);
      glow(ctx,a,b,r*.29,'#fffcec');
      ctx.save();ctx.translate(a,b);ctx.rotate(-angle);ctx.scale(1,.035);
      glow(ctx,0,0,r*1.72,color);
      ctx.restore();
    }
    ctx.restore();
    return true;
  }
  function draw(ctx,contact,x,y,size,time=0){
    if(!(size>0))return false;
    const k=key(contact),m=model(k);
    if(!m.art)return false;
    const phase=String(contact.id||k).length*.9;
    ctx.save();ctx.translate(x,y);
    ctx.scale(size/100,size/100);
    const angle=angleFor(k);
    ctx.rotate(angle+.083*Math.sin(phase+time*.2));
    ctx.drawImage(size<53?m.small:m.art,-60,-60,120,120);
    const alpha=ctx.globalAlpha;
    for(const [a,b,color,r] of m.lights){
      const v=.5+.5*Math.cos(time*2.7+phase+a+b);
      ctx.globalAlpha=alpha*(.55+.45*v);
      glow(ctx,a,b,r*(1+.4*v),color);
      glow(ctx,a,b,r*.44,'#ffffff');
    }
    ctx.restore();
    return true;
  }
  return {draw,drawClose,drawFlight,ready:s=>model(key(s)).ready||Promise.resolve()};
})();
