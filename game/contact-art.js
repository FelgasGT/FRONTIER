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
      default:return [];
    }
  }
  function model(k){
    if(models.has(k))return models.get(k);
    const m={};
    models.set(k,m);
    const files=sources(k);
    if(files.length){
      m.ready=Promise.all(files.map(src=>{
        const img=new Image();
        img.src=src;
        return img.decode().then(()=>img,()=>null);
      })).then(images=>bake(m,k,images.every(Boolean)?images:[]));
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
      if(close)c.filter=wreck?'contrast(1.16) saturate(1.18)':'brightness(1.16) contrast(1.04)';
      else c.filter=k==='berth'||k==='flight'||k==='front'?'brightness(1.14)':'brightness(1.48) contrast(1.04)';
      c.drawImage(img,0,0,w,h,-w*scale/2,-h*scale/2,w*scale,h*scale);
      c.restore();
    }
    // A ribbed pressure vessel with a detachable ejection collar.
    function lifeboat(){
      for(const side of [-1,1]){
        c.save();c.scale(side,1);
        box(21,-10,8,36,alloy(21,8),'#050608',1,3);
        box(20,23,11,9,alloy(20,11,copper));
        path([26,-9,29,-26],null,'#b1afb9',1.8);
        c.restore();
      }
      box(-16,31,32,14,alloy(-16,32),'#1c2432',1,3);
      box(-23,-43,46,80,alloy(-23,46,['#6d777c','#fffbee','#ece5cd','#b2b1ad','#747674','#324056']),'#394855',1.5,21);
      for(const y of [-27,8,24])box(-23,y,46,8,alloy(-23,46,['#8a280e','#ffad52','#ee5729','#9b2813','#4c281d']),'#40291c',.8,2);
      box(-14,-16,28,18,alloy(-14,28),'#192029',1.4,6);
      box(-12,-14,24,14,'#071424','#568392',1.3,5);
      box(-8,-11,15,2,'#83deff',null);
      for(let x=-13;x<=13;x+=6)box(x,18,2,4,'#635b52',null);
      if(close){
        const glass=gradient(c.createLinearGradient(-7,-16,3,2),['#516470','#2e7594','#071d31','#030a0c','#173344']);
        box(-11.5,-13.6,23,13.2,glass,'#04080e',.38,4);
        path([-10,-8,-7,-13,4,-13,0,-8],'#a2eaff3d');
        for(const y of [-27,8,24])for(let x=-20;x<=20;x+=5){
          fastener(x,y+1.2,.35);fastener(x,y+6.8,.35);
        }
        stripe(-12,33,24);
        for(const side of [-1,1]){
          c.save();c.scale(side,1);
          hatch(15,-13,6,18);hatch(7,-35,7,6);
          grille(16,17,5,6);
          for(let j=0;j<8;j++)box(23,j*3-2,5,.9,'#131b22a8',null);
          for(let j=0;j<3;j++)box(6+j*3,37,2,6,'#1d242a',null);
          path([13,-25,17,-24,17,-21,6,-21,6,-25],null,'#ffd9a1',.33);
          c.restore();
        }
        box(-3,-42,6,13,alloy(-3,6),'#232b30',.38,1.1);
        box(-12,4,24,1.5,'#121d24',null);
      }
      light(-1,-41,red,13);light(0,-10,blue,7);
    }
    function array(side,torn){
      c.save();c.scale(side,1);
      box(6,-3,44,6,alloy(6,44),'#363843');
      for(let i=0;i<(torn?1:2);i++){
        const x=17+i*19;
        box(x,-19,18,38,alloy(x,18,foil),'#abc9f1',1.4);
        for(let j=1;j<6;j++)path([x,-19+j*6.3,x+18,-19+j*6.3],null,'#87a7bf',.6);
        for(let j=1;j<4;j++)path([x+j*4.5,-19,x+j*4.5,19],null,'#071934',.8);
        if(close){
          for(let j=0;j<48;j++)path([x+.4,-19+j*.79,x+17.6,-19+j*.79],null,'#f6cc8642',.15);
          for(let j=0;j<4;j++)for(let row=0;row<6;row++){
            box(x+.5+j*4.5,-18.5+row*6.28,3.55,5.25,rand()>.5?'#111b4550':'#44acfb19','#101c2a',.19,.4);
          }
          for(const y of [-19,0,19])for(const dx of [0,18])fastener(x+dx,y,.65);
        }
        box(x+3,-2,13,4,'#2d4250','#8797a0',.7);
      }
      if(torn){
        path([37,-16,49,-18,42,-10,51,-6,38,10],'#314b81','#a5d5ff',1.2);
        path([36,13,48,20,50,16],null,'#a4a8ba',1.2);
      }
      c.restore();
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
        for(const x of [r,-r])oval(x,0,2.1,3.8,alloy(x-3,6),'#76635a',.6);
        c.restore();
      }
      light(-50,0,gold,9);light(50,0,gold,9);
    }
    function observatory(){
      flecks(34,21,62,gold);
      oval(0,0,45,36,'#3f3627','#978467',2);
      oval(0,0,39,31,'#151921','#e2c788',2);
      for(let i=0;i<15;i++){
        c.save();c.rotate(i*TAU/15);
        box(-5,25,11,15,alloy(-6,12,i%3?copper:hull),'#171c24',.8,2);
        c.restore();
      }
      dish(0,-6,1.31);
      light(0,-10,gold,10);
    }
    function relay(){
      const broken=k==='relay',hot=k==='wr_collector',probe=k==='hh_probe'||k==='cartographer';
      const storm=k==='plerion_relay',station=k==='science'||k==='military';
      if(broken||hot)flecks(34,22,55,gold);
      if(storm)glow(c,0,0,58,'#8640ca');
      if(station)oval(0,0,38,31,null,alloy(-38,76),6);
      if(k==='beacon'||k==='lighthouse'||k==='chorus'){
        for(const side of [-1,1]){
          c.save();c.scale(side,1);
          box(5,-5,37,8,alloy(5,37),'#192029',1,2);
          box(21,-26,13,57,alloy(21,13),'#0a1a2c',1,5);
          for(let j=-15;j<=24;j+=6)box(22,j,11,2,'#1c2432',null);
          path([27,-25,27,-44],null,'#adbdcd',2);
          c.restore();
          light(27*side,-28,red,8);
        }
      }else if(hot||probe){
        for(const side of [-1,1]){
          c.save();c.scale(side,1);
          for(let j=0;j<4;j++){
            const x=49-j*8;
            path([6,20,x,-23-j*4,x+4,-13-j*5,12,25],alloy(5,x,hot?copper:foil),hot?'#ffbf57':'#adc6fc',1.15);
          }
          c.restore();
        }
      }else{array(-1,false);array(1,broken);}
      box(-6,-40,12,78,alloy(-6,12),'#222535');
      box(-12,-14,24,45,alloy(-12,24,probe||k==='military'?hull:copper),'#323030',1.5,5);
      for(let y=3;y<=27;y+=6)box(-11,y,22,2,'#261617ac',null);
      box(-9,27,18,10,alloy(-9,18),'#162330');
      path([-5,-36,-8,-51,0,-38,3,-49,7,-36],null,'#c8d6dd',1.6);
      dish(0,-23,hot||station?1.12:probe?.62:.85);
      if(station||storm){
        for(const side of [-1,1]){
          c.save();c.scale(side,1);
          if(storm){
            path([14,-1,50,-37,32,-14,48,-10,17,5],alloy(12,40),'#e7e8ff',1.25);
            path([19,3,44,9,47,18,23,11],'#252743','#d8b8ff',1.2);
          }else if(k==='military')dish(33,8,.56);
          else{
            box(13,-6,36,13,alloy(13,36),'#0a1a2c',1,5);
            box(19,-4,21,5,'#0e2230','#6bc4ff',1);
          }
          c.restore();
        }
      }
      if(close){
        for(const side of [-1,1]){
          c.save();c.scale(side,1);
          for(let j=0;j<3;j++)box(6+j*2.7,-8,.9,35,alloy(6+j*2.7,.9),'#253644',.24);
          for(const y of [2,14,24])box(5,y,8,1.65,alloy(5,8),'#182430',.28);
          c.restore();
        }
        hatch(-5,-3,10,12);grille(-3,11,6,10);stripe(-7,28,14);
        box(-2.2,33,4.4,6,alloy(-2.2,4.4),'#162330',.35);
      }
      light(0,-25,hot?gold:k==='plerion_relay'?'#d590ff':blue,11);
      light(0,36,broken?red:gold,8);
    }
    function freight(){
      for(let j=0;j<3;j++){
        const x=-43+j*29,y=(j===1?-31:-23);
        box(x,y,28,55,alloy(x,28,j===1?hull:copper),'#13171c',1.7,4);
        for(let i=0;i<4;i++)box(x+6+i*5,y+5,2,43,'#181f287c',null);
        for(const h of [5,40])box(x,y+h,28,6,alloy(x,28),'#2b363d');
      }
      if(close)for(const x of [-43,-14,15]){
        stripe(x+3,18,22);hatch(x+4,-13,20,20);
        for(const y of [-16,14])for(let j=1;j<5;j++)fastener(x+j*5.5,y);
      }
      box(-33,-9,66,8,'#57616a','#13171c',2);
      light(0,-5,gold);
    }
    function distortion(){
      const faint=k==='faint',scar=k==='scar',voidStar=k==='hunger',mirror=k==='mirror';
      const tint=scar||voidStar?red:faint?'#93a9c5':mirror?'#a1f0ff':'#b09aff';
      c.save();
      if(faint)c.globalAlpha=.72;
      c.scale(1,faint?.51:scar?.28:.9);
      glow(c,0,0,54,tint);
      if(!faint)oval(0,0,24,24,'#050611');
      if(!faint){c.shadowColor=tint;c.shadowBlur=7;}
      for(let i=0;i<34;i++){
        c.beginPath();
        const radius=14+(i%13)*2.65,theta=rand()*TAU;
        for(let j=0;j<20;j++){
          const a=theta+j*.105,d=radius+j*.35+rand()*(scar?6:1);
          c.lineTo(Math.cos(a)*d,Math.sin(a)*d*(1+.12*Math.sin(a*3+radius*.12)));
        }
        finish(null,i%4?tint+'7f':'#e9ebffad',.5+rand()*1.8);
      }
      if(!faint)oval(0,0,20,20,'#04050b');
      if(mirror||scar){
        path([-57,-1,0,-6,57,0,0,5],tint+'a0');
        path([-57,0,57,0],null,'#ffffff',1.8);
      }
      flecks(28,27,64,tint);
      c.restore();
      if(!voidStar)light(0,0,tint,faint?11:16);
    }
    function dust(){
      const color=k==='garden'||k==='bio'?mint:k==='wake'?blue:gold;
      c.save();c.scale(1,.65);
      path([-57,-12,-29,-11,-7,4,43,-5,57,3,10,13,-21,6],color+'1a');
      c.globalAlpha=.35;
      for(let i=0;i<150;i++){
        const x=rand()*92-46,y=rand()*34-17+Math.sin(x*.12)*9;
        glow(c,x,y,rand()*13+2,color);
      }
      c.globalAlpha=1;
      flecks(4,51,160,color);
      c.restore();
      light(-6,2,color,16);
    }
    function relic(){
      flecks(26,30,71,gold);
      glow(c,0,0,43,gold);
      for(let i=-2;i<=2;i++){
        c.save();c.rotate(i*.42);
        const y=-50+Math.abs(i)*10+rand()*9;
        path([-12,24,-15,y+15,-4,y,13,y+20,7,30,-3,44],alloy(-14,28,copper),'#ffcf91',1.5);
        path([-4,y,-3,44,12,y+20],'#fdb44a6a','#ffd586',1);
        path([-14,y+15,-4,y,13,y+20,-5,y+27],'#fff6b8bf','#fff0ac',1);
        c.restore();
      }
      light(-10,-16,gold,13);light(26,11,gold,8);
    }

    if(images.length){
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
        vessel(0,0,0,120,0);light(13,-6,gold,10);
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
    else if(['dust','garden','bio','wake'].includes(k))dust();
    else if(['faint','echo','hunger','scar','mirror','signal','knock'].includes(k))distortion();
    else{
      if(['rescue','passenger','distress'].includes(k))lifeboat();
      else if(k==='cache')freight();
      else if(k==='ancient')orrery();
      else if(k==='ruins')observatory();
      else if(k==='fossil')relic();
      else relay();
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
  function clouds(k,plume){
    const map=document.createElement('canvas'),n=448;
    map.width=map.height=n;
    const c=map.getContext('2d'),pixels=c.createImageData(n,n),p=pixels.data;
    const tint=({dust:[255,162,59],garden:[97,244,183],bio:[97,244,183],wake:[115,219,255],
      scar:[255,57,38],hunger:[252,95,52],faint:[155,175,208],mirror:[119,236,255]})[k]||[173,123,255];
    const data=new Float32Array(65536);
    let seed=21753;
    for(let i=0;i<data.length;i++)data[i]=(seed=(1664525*seed+1013904223)>>>0)/4294967296;
    function noise(x,y){
      let sum=0;
      for(let j=1;j<=32;j*=2){
        const u=x*j,v=y*j,a=Math.floor(u),b=Math.floor(v),fx=u-a,fy=v-b;
        const i=(b&255)*256,ii=(b+1&255)*256,t=a&255,tt=a+1&255;
        const left=data[i+t]*(1-fx)+data[i+tt]*fx,right=data[ii+t]*(1-fx)+data[ii+tt]*fx;
        sum+=(left*(1-fy)+right*fy-.5)/j;
      }
      return sum;
    }
    const fade=t=>Math.max(0,Math.min(1,t));
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x=2*i/n-1,y=2*j/n-1,r=Math.sqrt(x*x+y*y),index=(j*n+i)*4;
      if(r>=1||!plume&&r<.27)continue;
      const cs=Math.cos(r*4),sn=Math.sin(r*4);
      const turbulent=noise(x*3,y*3),u=cs*x-sn*y,v=sn*x+cs*y;
      const b=plume?noise(x*5+turbulent*2,y*4+turbulent):noise(u*6,v*6+turbulent*.64);
      const radius=r+turbulent*.096+b*.044;
      const filaments=.5+.5*Math.sin(radius*105+noise(17*u,17*v)*3.1);
      const edge=plume?fade(1-r+b*.54+turbulent*.44):fade(1-Math.abs(radius-.48)*2.34)*fade((radius-.32)*18);
      const l=plume?edge*(.7+1.35*b+filaments*.13):edge*(.54+.77*b+filaments*.51);
      const light=fade(l),white=fade((light-.58)*1.95);
      for(let z=0;z<3;z++)p[index+z]=tint[z]*(.31+.82*light)+(255-tint[z])*white;
      p[index+3]=255*fade((1-r)*9)*fade(l*1.52);
    }
    c.putImageData(pixels,0,0);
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
      c.rotate(t*(i?-.07:.11)+2.32*i);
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
      for(let i=0;i<66;i++){
        const a=i*2.39+t*(.28+Math.sin(i)*.08);
        const d=19.5+(i%17)*.97;
        c.strokeStyle=i%4?color+'77':'#f9eeffbb';
        c.beginPath();c.arc(0,0,d,a,a+.012+.07*Math.abs(Math.cos(i)));c.lineWidth=.14+.17*Math.sin(a)**2;c.stroke();
      }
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
