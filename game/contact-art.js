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
    c.fillStyle=c.createPattern(grain,'repeat');c.fillRect(0,0,384,384);
    c.restore();
  }
  function bake(m,k,images){
    const layer=document.createElement('canvas');
    layer.width=layer.height=384;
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
      for(let i=0;i<n;i++){
        const a=rand()*TAU,d=r+rand()*spread,size=rand()**3*1.6+.2;
        c.globalAlpha=.35+rand()*.65;
        oval(d*Math.cos(a),.78*d*Math.sin(a),size,size*.53,i%2?color:'#d7d9de',null,0,rand()*TAU);
      }
      c.globalAlpha=1;
    }
    function light(x,y,color=blue,r=8){m.lights.push([x,y,color,r]);}
    function vessel(i,x,y,length,angle){
      const img=images[i],wreck=img.src.includes('/wreck-');
      const w=wreck?img.width/2:img.width,h=wreck?img.height/2:img.height;
      const scale=length/Math.max(w,h);
      c.save();c.translate(x,y);c.rotate(angle);
      c.filter=k==='berth'||k==='flight'||k==='front'?'brightness(1.14)':'brightness(1.48) contrast(1.04)';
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
        if(abandoned){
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
    // Tiny sprites need a filtered copy to avoid toggling single pixels as
    // they drift around an orbit. Never downsample the original every frame.
    m.small=document.createElement('canvas');
    m.small.width=m.small.height=84;
    const thumb=m.small.getContext('2d');
    thumb.imageSmoothingQuality='high';
    thumb.drawImage(layer,0,0,84,84);
  }
  function draw(ctx,contact,x,y,size,time=0){
    if(!(size>0))return false;
    const k=key(contact),m=model(k);
    if(!m.art)return false;
    const phase=String(contact.id||k).length*.9;
    ctx.save();ctx.translate(x,y);
    ctx.scale(size/100,size/100);
    const angle=['wreck','convoy','salvage','returning','faint','dust','wake'].includes(k)?.21:
      k==='scar'?-.8:(k==='pirate'||k==='front')?.45:-.42;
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
  return {draw,ready:s=>model(key(s)).ready||Promise.resolve()};
})();
