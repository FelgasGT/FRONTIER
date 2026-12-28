'use strict';

const flareActivity = {
  'Red dwarf':.66, 'Yellow dwarf':.32, 'Orange giant':.25, 'Blue giant':.30,
  'Red supergiant':.70, 'Blue supergiant':.63, Protostar:.86, 'Wolf–Rayet':.48, 'White dwarf':.035,
  'Red giant':.46, 'White star':.05,
  Subgiant:.21, 'Red clump':.09, 'Asymptotic giant':.04, 'Mira variable':.03, 'Post-AGB star':0,
  'Blue straggler':.13, 'Helium star':.24, 'Cepheid variable':.07, Hypergiant:.19, 'Born-again giant':.04,
  'Orange dwarf':.49, 'Yellow-white dwarf':.16, 'Blue-white dwarf':.055, 'Blue main-sequence star':.14,
  'White giant':.08, 'White supergiant':.18, 'Be star':0,
  'Luminous blue variable':.16, 'R Coronae Borealis':.025,
};
const hasStellarSurface=type=>Object.hasOwn(flareActivity,type)||type==='Thorne–Żytkow object';

function paintStellarCorona(ctx,x,y,radius,type) {
  if (!hasStellarSurface(type)||type==='Be star') return;
  const color = F.classes[type];
  if(type==='Wolf–Rayet'){
    // Multi-layered Wolf–Rayet wind nebula: incandescent blue-violet inner ionization + expanding rose-violet shed-envelope halo.
    const outer=ctx.createRadialGradient(x,y,radius*1.05,x,y,radius*3.85);
    outer.addColorStop(0,'#9e92ff48');
    outer.addColorStop(.28,'#b57eff2b');
    outer.addColorStop(.55,'#d978a81c');
    outer.addColorStop(.78,'#e89a780f');
    outer.addColorStop(1,'#e89a7800');
    disc(ctx,x,y,radius*3.85,outer);
    const inner=ctx.createRadialGradient(x,y,radius*.88,x,y,radius*1.85);
    inner.addColorStop(0,'#eef2ff96');
    inner.addColorStop(.28,'#c6c2ff68');
    inner.addColorStop(.62,color+'2a');
    inner.addColorStop(1,color+'00');
    disc(ctx,x,y,radius*1.85,inner);
    return;
  }
  const corona=ctx.createRadialGradient(x,y,radius,x,y,radius*1.5);
  corona.addColorStop(0,color+'49');
  corona.addColorStop(.24,color+'33');
  corona.addColorStop(.56,color+'1d');
  corona.addColorStop(1,color+'00');
  disc(ctx,x,y,radius*1.5,corona);
}

const stellarSurfaces = new Map();
function stellarSurface(id,type) {
  if (!hasStellarSurface(type)||type==='Be star') return null;
  // Keyed by type too: the debug catalogue reuses one id for every type at a seed.
  const cacheKey=id+'|'+type;
  const cached=stellarSurfaces.get(cacheKey);
  if(cached)return cached;
  const preview=id==='0:0:393340:1';
  const bands=Array.from({length:12},(_,i)=>({
    angle:i*.93+(preview?0:F.random(id+'/wind-angle')*Math.PI*2),
    reach:1.045+F.random(id+'/wind/'+i)*(type==='White dwarf'?.10:.205)
  }));
  const granules=Array.from({length:1450},(_,i)=>{
    const roll=key=>F.random(id+'/granule/'+i+'/'+key);
    const angle=roll('angle')*Math.PI*2, ring=Math.sqrt(roll('radius'));
    return {x:Math.cos(angle)*ring,y:Math.sin(angle)*ring,r:.009+.027*roll('size'),
      alpha:(.035+roll('alpha')*.12)*(1-.55*ring)};
  });
  const spots=preview?[[.28,-.35,.105,.059],[.40,-.28,.070,.042],[-.44,.32,.068,.046]]:
    Array.from({length:Math.floor(F.random(id+'/spot-count')*6)},(_,i)=>{
      const roll=key=>F.random(id+'/spot/'+i+'/'+key);
      const angle=roll('angle')*Math.PI*2, ring=.8*Math.sqrt(roll('radius'));
      const width=.035+roll('width')*.08;
      return [Math.cos(angle)*ring,Math.sin(angle)*ring,width,width*(.38+roll('shape')*.42)];
    });
  const surface={bands,granules,spots,color:F.classes[type],id,burstPeriod:38+30*F.random(id+'/burst-period'),
    burstOffset:68*F.random(id+'/burst-offset')};
  if(type==='Wolf–Rayet'){
    // Wolf–Rayet stars violently shed their outer hydrogen/helium envelopes in concentric, wind-shredded shells.
    surface.wolfRayet=true;
    surface.burstPeriod=8+7*F.random(id+'/burst-period');
    for(const [i,band] of bands.entries())band.reach=1.45+F.random(id+'/wr-wind/'+i)*.85;
    surface.tongues=Array.from({length:16},(_,i)=>{
      const roll=key=>F.random(id+'/wr-tongue/'+i+'/'+key);
      return {angle:i/16*Math.PI*2+roll('a')*.26,length:.34+roll('l')*.68,width:.045+roll('w')*.06,
        speed:.55+roll('s')*.95,phase:roll('p')*Math.PI*2,curl:(roll('c')-.5)*.85};
    });
    // 6 staggered expanding shed layers so multiple detached shells are always visible simultaneously.
    surface.shells=Array.from({length:6},(_,i)=>{
      const roll=key=>F.random(id+'/wr-shell/'+i+'/'+key);
      const arcCount=2+Math.floor(roll('arcs')*2);
      const baseStart=roll('start')*Math.PI*2;
      const arcs=Array.from({length:arcCount},(_,j)=>{
        const rj=k=>F.random(id+'/wr-shell/'+i+'/arc/'+j+'/'+k);
        const start=baseStart+(j/arcCount)*Math.PI*2+(rj('off')-.5)*.42;
        const span=(Math.PI*2/arcCount)*(.58+rj('span')*.34);
        return {start,span,wobble:.055+rj('wob')*.065,freq:3+Math.floor(rj('freq')*4),
          phase:rj('ph')*Math.PI*2,thickness:.75+rj('th')*.55};
      });
      return {
        offset:(i+.18*roll('off'))/6,
        period:18+roll('per')*10,
        tilt:roll('tilt')*Math.PI,
        squash:.85+roll('sq')*.14,
        drift:(roll('dr')-.5)*.14,
        arcs,
      };
    });
    // Clumpy ionized ejecta knots blasted outward inside the shed shells.
    surface.knots=Array.from({length:28},(_,i)=>{
      const roll=key=>F.random(id+'/wr-knot/'+i+'/'+key);
      return {
        angle:roll('a')*Math.PI*2,
        offset:roll('o'),
        period:12+roll('p')*14,
        size:.022+roll('s')*.046,
        stretch:1.5+roll('st')*2.2,
        swirl:(roll('sw')-.5)*.38,
        bright:.45+roll('b')*.55,
      };
    });
  }
  if(stellarSurfaces.size>=8)stellarSurfaces.delete(stellarSurfaces.keys().next().value);
  stellarSurfaces.set(cacheKey,surface);
  return surface;
}

function paintStellarStreamers(ctx,x,y,radius,color,surface) {
  for(const [band,{angle,reach}] of surface.bands.entries()){
    const extent=radius*reach;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    const base=radius*(.075+(band%3)*.025);
    const root=Math.sqrt((radius*.95)**2-base*base);
    const rimAngle=Math.asin(base/(radius*.95));
    const length=extent-root;
    const light=ctx.createLinearGradient(root,0,extent,0);
    light.addColorStop(0,color+'88');
    light.addColorStop(.35,color+'40');
    light.addColorStop(1,color+'00');
    ctx.fillStyle=light;
    ctx.beginPath();
    ctx.moveTo(root,-base);
    ctx.quadraticCurveTo(root+length*.52,-base*.8,extent,base*.42);
    ctx.quadraticCurveTo(root+length*.36,base*.66,root,base);
    ctx.arc(0,0,radius*.95,rimAngle,-rimAngle,true);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function wolfRayetShellColor(cycle) {
  // Spectral cooling as the shed atmospheric layer expands outward:
  // hot ionized blue-white -> intense violet-lavender -> ionized rose-magenta -> warm dusty coral-gold.
  if (cycle < 0.28) {
    const t = cycle / 0.28;
    const r = Math.round(218 + (186 - 218) * t);
    const g = Math.round(234 + (174 - 234) * t);
    const b = 255;
    return [r, g, b];
  }
  if (cycle < 0.64) {
    const t = (cycle - 0.28) / 0.36;
    const r = Math.round(186 + (232 - 186) * t);
    const g = Math.round(174 + (132 - 174) * t);
    const b = Math.round(255 + (192 - 255) * t);
    return [r, g, b];
  }
  const t = Math.min(1, (cycle - 0.64) / 0.36);
  const r = Math.round(232 + (244 - 232) * t);
  const g = Math.round(132 + (164 - 132) * t);
  const b = Math.round(192 + (134 - 192) * t);
  return [r, g, b];
}

// The outer shock expands over many seconds. Cache its filaments separately
// from the rapidly changing stellar surface, including in multi-star systems.
const windTextures=new Map();
function windTexture(ctx,kind,id,diameter,tint){
  const side=Math.max(80,Math.min(kind==='wrWind'?576:224,Math.ceil(diameter*SpaceModels.pixelScale(ctx)/48)*48));
  const values={seed:F.random(id+'/'+kind)*27};
  if(tint)values.tint=[1,3,5].map(i=>parseInt(tint.slice(i,i+2),16)/255);
  return SpaceModels.sprite(kind,id+(tint||''),side,side,0,1,values,undefined,windTextures,12)?.image;
}
function paintWolfRayetLayers(ctx,x,y,radius,surface,time=0) {
  if(!surface?.wolfRayet||!surface.shells)return;
  const t=time||0;
  if(SpaceModels.ready){
    const cloud=windTexture(ctx,'wrWind',surface.id,5*radius);
    if(!cloud)return; // Don't flash the old vector arcs during compilation.
    ctx.save();ctx.translate(x,y);
    ctx.globalCompositeOperation='lighter';
    const first=surface.shells[0];
    for(let i=0;i<2;i++){
      const shell=surface.shells[i];
      const age=(first.offset+t/first.period+i*.5)%1;
      const extent=radius*(1.65+age*1.72);
      ctx.save();
      ctx.rotate(shell.tilt+i*2.7+t*shell.drift*.35);
      ctx.globalAlpha*=Math.sin(age*Math.PI)**1.4;
      ctx.scale(1,.86+.13*shell.squash);
      ctx.drawImage(cloud,-extent,-extent,2*extent,2*extent);
      ctx.restore();
    }
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(x,y);
  ctx.globalCompositeOperation='lighter';
  ctx.lineCap='round';

  // 1. Expanding peeled-off atmospheric shells (multi-pass billowing shock arcs + trailing gas veils)
  for(const shell of surface.shells){
    const cycle=(shell.offset+t/shell.period)%1;
    // Accelerating stellar wind expansion curve from photosphere limb (1.06r) out to 3.45r
    const reach=radius*(1.06+Math.pow(cycle,0.88)*2.38);
    // Smooth fade-in as layer lifts off the photosphere, lingering bright through mid-shell, dissolving at outer rim
    const fadeIn=Math.min(1,cycle/0.11);
    const fadeOut=Math.pow(Math.max(0,1-Math.max(0,cycle-0.25)/0.75),1.25);
    const alpha=fadeIn*fadeOut;
    if(alpha<=0.015)continue;

    const [cr,cg,cb]=wolfRayetShellColor(cycle);
    const rot=shell.tilt+t*shell.drift;

    ctx.save();
    ctx.rotate(rot);
    for(const arc of shell.arcs){
      // Each layer fractures wider and billows more as wind shreds it outward
      const span=arc.span*(1-cycle*0.18);
      const start=arc.start+cycle*0.22;
      const steps=28;
      const pts=[];
      for(let i=0;i<=steps;i++){
        const u=i/steps;
        const a=start+span*u;
        const ripple=1
          +arc.wobble*(0.65+cycle*0.9)*Math.sin(a*arc.freq+arc.phase+t*0.35)
          +arc.wobble*0.42*Math.sin(a*(arc.freq*2+1)-arc.phase*1.3);
        const taper=Math.sin(u*Math.PI);
        const rad=reach*ripple*(0.96+0.04*taper);
        pts.push([Math.cos(a)*rad,Math.sin(a)*rad*shell.squash]);
      }

      // Soft trailing shed-gas veil (thick translucent ribbon)
      const trace=()=>{
        ctx.beginPath();
        for(let i=0;i<pts.length;i++){
          if(i)ctx.lineTo(pts[i][0],pts[i][1]);
          else ctx.moveTo(pts[i][0],pts[i][1]);
        }
      };

      const baseWidth=radius*(0.055+cycle*0.17)*arc.thickness;
      const p0=pts[0], pEnd=pts[pts.length-1];
      const grad=ctx.createLinearGradient(p0[0],p0[1],pEnd[0],pEnd[1]);
      grad.addColorStop(0,`rgba(${cr},${cg},${cb},0)`);
      grad.addColorStop(0.22,`rgba(${cr},${cg},${cb},${(0.42*alpha).toFixed(3)})`);
      grad.addColorStop(0.5,`rgba(${cr},${cg},${cb},${(0.68*alpha).toFixed(3)})`);
      grad.addColorStop(0.78,`rgba(${cr},${cg},${cb},${(0.42*alpha).toFixed(3)})`);
      grad.addColorStop(1,`rgba(${cr},${cg},${cb},0)`);

      // Pass A: Wide billowing diffuse gas cloud layer
      ctx.strokeStyle=grad;
      ctx.lineWidth=baseWidth*2.1;
      ctx.globalAlpha=0.22;
      trace();ctx.stroke();

      // Pass B: Luminous ionized shell body
      ctx.lineWidth=baseWidth*0.78;
      ctx.globalAlpha=.44;
      ctx.stroke();

      // Pass C: Crisp glowing shock-front ridge (gives unmistakable "peeling shell" edge!)
      const hotGrad=ctx.createLinearGradient(p0[0],p0[1],pEnd[0],pEnd[1]);
      hotGrad.addColorStop(0,`rgba(255,255,255,0)`);
      hotGrad.addColorStop(0.32,`rgba(${Math.min(255,cr+35)},${Math.min(255,cg+35)},${Math.min(255,cb+35)},${(0.65*alpha).toFixed(3)})`);
      hotGrad.addColorStop(0.5,`rgba(255,250,255,${(0.82*alpha).toFixed(3)})`);
      hotGrad.addColorStop(0.68,`rgba(${Math.min(255,cr+35)},${Math.min(255,cg+35)},${Math.min(255,cb+35)},${(0.65*alpha).toFixed(3)})`);
      hotGrad.addColorStop(1,`rgba(255,255,255,0)`);
      ctx.strokeStyle=hotGrad;
      ctx.lineWidth=Math.max(1.1,radius*(0.022+cycle*0.025));
      ctx.globalAlpha=.72;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Clumpy ionized ejecta knots & torn filaments riding the stellar wind outward
  for(const knot of surface.knots){
    const cycle=(knot.offset+t/knot.period)%1;
    const dist=radius*(1.08+Math.pow(cycle,0.92)*2.45);
    const a=knot.angle+cycle*knot.swirl;
    const kx=Math.cos(a)*dist, ky=Math.sin(a)*dist;
    const env=Math.sin(cycle*Math.PI);
    const alpha=env*env*knot.bright*0.78;
    if(alpha<=0.02)continue;
    const [cr,cg,cb]=wolfRayetShellColor(cycle);
    const kr=Math.max(1.2,radius*knot.size*(0.7+cycle*0.85));
    ctx.save();
    ctx.translate(kx,ky);
    ctx.rotate(a);
    ctx.scale(knot.stretch,1);
    const g=ctx.createRadialGradient(0,0,0,0,0,kr);
    g.addColorStop(0,`rgba(255,250,255,${(alpha*0.95).toFixed(3)})`);
    g.addColorStop(0.38,`rgba(${cr},${cg},${cb},${(alpha*0.7).toFixed(3)})`);
    g.addColorStop(1,`rgba(${cr},${cg},${cb},0)`);
    ctx.fillStyle=g;
    ctx.beginPath();ctx.arc(0,0,kr,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function paintWolfRayetFlames(ctx,x,y,radius,color,surface,time) {
  // First paint the signature expanding shed atmospheric shells & wind-blown ejecta knots
  paintWolfRayetLayers(ctx,x,y,radius,surface,time||0);
  // Then paint intense high-velocity inner photospheric wind tongues lifting off the stripped core
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  ctx.filter='blur('+Math.max(.5,radius*.022).toFixed(2)+'px)';
  for(const tongue of surface.tongues){
    const flicker=.62+.28*Math.sin(time*tongue.speed*2.2+tongue.phase)+.12*Math.sin(time*tongue.speed*5.4+tongue.phase*2);
    const length=radius*tongue.length*flicker,base=radius*tongue.width*.75,root=radius*.97,tip=root+length;
    const sway=length*(tongue.curl+.24*Math.sin(time*tongue.speed+tongue.phase));
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(tongue.angle+.05*Math.sin(time*.7+tongue.phase));
    const light=ctx.createLinearGradient(root,0,tip,0);
    light.addColorStop(0,'#e8eeff26');light.addColorStop(.26,'#c2b6ff66');light.addColorStop(.68,'#d684c428');light.addColorStop(1,'#e89a7800');
    ctx.fillStyle=light;
    ctx.beginPath();
    ctx.moveTo(root,-base);
    ctx.bezierCurveTo(root+length*.35,-base*.85,root+length*.7,sway-base*.18,tip,sway);
    ctx.bezierCurveTo(root+length*.65,sway+base*.22,root+length*.3,base*.85,root,base);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function paintStellarBursts(ctx,x,y,radius,color,surface,time) {
  if(surface.wolfRayet)paintWolfRayetFlames(ctx,x,y,radius,color,surface,time||0);
  if(!(time>0))return;
  const clock=time+surface.burstOffset;
  const cycle=Math.floor(clock/surface.burstPeriod);
  const roll=tag=>F.random(surface.id+'/corona-burst/'+cycle+'/'+tag);
  const progress=(clock%surface.burstPeriod)/(4+2*roll('duration'));
  if(progress>=1)return;
  const envelope=Math.sin(Math.PI*progress)**.85;
  const angle=roll('angle')*Math.PI*2;
  const base=radius*(.07+.04*roll('width'));
  const root=Math.sqrt((radius*.95)**2-base*base);
  const rimAngle=Math.asin(base/(radius*.95));
  const length=radius*(.33+.2*roll('height'))*envelope;
  const tip=root+length;
  const sweep=length*(roll('sweep')-.5);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.globalAlpha*=envelope;
  const light=ctx.createLinearGradient(root,0,tip,0);
  light.addColorStop(0,color+'c4');
  light.addColorStop(.28,color+'9c');
  light.addColorStop(1,color+'00');
  ctx.fillStyle=light;
  ctx.beginPath();
  ctx.moveTo(root,-base);
  ctx.quadraticCurveTo(root+length*.46,-base*.68,tip,sweep);
  ctx.quadraticCurveTo(root+length*.35,base*.42,root,base);
  ctx.arc(0,0,radius*.95,rimAngle,-rimAngle,true);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function paintStellarSurface(ctx,x,y,radius,surface,limbDarkening=true) {
  if(surface.wolfRayet&&limbDarkening){
    // No dark limb: a faint violet lift lets the edge blend into the flames.
    paintStellarSurface(ctx,x,y,radius,surface,false);
    const edge=ctx.createRadialGradient(x,y,radius*.6,x,y,radius*1.08);
    edge.addColorStop(0,'#c8c0ff00');edge.addColorStop(.75,'#c8c0ff22');edge.addColorStop(.9,'#c8c0ff30');edge.addColorStop(1,'#c8c0ff00');
    disc(ctx,x,y,radius*1.08,edge);
    return;
  }
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(radius,radius);
  ctx.beginPath();
  ctx.arc(0,0,1,0,Math.PI*2);
  ctx.clip();
  const grainStep=radius<24?4:radius<42?2:1;
  for(let i=0;i<surface.granules.length;i+=grainStep){
    const grain=surface.granules[i];
    ctx.globalAlpha=grain.alpha;
    disc(ctx,grain.x,grain.y,grain.r,'#fff8ff');
  }
  ctx.globalAlpha=1;
  if(limbDarkening){
    const limb=ctx.createRadialGradient(0,0,.55,0,0,1);
    limb.addColorStop(0,'#15102000');
    limb.addColorStop(1,'#23151e46');
    disc(ctx,0,0,1,limb);
  }
  ctx.rotate(-.30);
  for(const [sx,sy,rx,ry] of surface.spots){
    const shade=ctx.createRadialGradient(sx,sy,0,sx,sy,rx);
    shade.addColorStop(0,'#20172629');
    shade.addColorStop(.58,'#20172616');
    shade.addColorStop(1,'#20172600');
    ctx.fillStyle=shade;
    ctx.beginPath();
    ctx.ellipse(sx,sy,rx,ry,0,0,Math.PI*2);
    ctx.fill();
  }
  ctx.restore();
  if(limbDarkening){
    const feather=ctx.createRadialGradient(x,y,radius*.98,x,y,radius*1.024);
    feather.addColorStop(0,surface.color+'00');
    feather.addColorStop(.45,surface.color+'48');
    feather.addColorStop(1,surface.color+'00');
    disc(ctx,x,y,radius*1.024,feather);
  }
}

const stellarArtProfiles={
  'Yellow dwarf':{cells:12,contrast:.13,warm:'#fff0cc'},
  'Orange dwarf':{cells:15,contrast:.16,warm:'#ffd58a',rim:'#ff8025',shade:'#b5431627'},
  'Yellow-white dwarf':{cells:19,contrast:.11,warm:'#ffffed',wash:'#fffae785',rim:'#fff1b1'},
  'Blue-white dwarf':{cells:12,contrast:.12,warm:'#f3faff',wash:'#edfaff81',rim:'#8bcaff'},
  'Blue main-sequence star':{cells:9,contrast:.19,warm:'#bbf5ff',shade:'#1547dc4c',rim:'#2983ff'},
  'White giant':{cells:9,contrast:.18,warm:'#ffffff',wash:'#e2efffb0',rim:'#bacfff'},
  'White supergiant':{cells:5,contrast:.29,warm:'#fff9e7',shade:'#476bb429',rim:'#e4eeff',spread:.4},
  'Red dwarf':{cells:5,contrast:.12,warm:'#ffc397'},
  'Orange giant':{cells:8,contrast:.19,warm:'#ffe0a0'},
  'Red supergiant':{cells:5,contrast:.32,warm:'#ffd39e',rim:'#ee8d65',spread:.42},
  'Red giant':{cells:4,contrast:.30,warm:'#ffa477',rim:'#d9502f',shade:'#4a0c0440',spread:.42},
  Subgiant:{cells:11,contrast:.16,warm:'#ffebbd',rim:'#ffb561'},
  'Red clump':{cells:15,contrast:.12,warm:'#fff4c2',rim:'#ffb558'},
  'Asymptotic giant':{cells:5,contrast:.41,warm:'#ffc376',rim:'#e95823',shade:'#520c1250',spread:.46},
  'Mira variable':{cells:4,contrast:.45,warm:'#ffb782',rim:'#ff4835',shade:'#48000c62',spread:.48},
  'Post-AGB star':{cells:0,warm:'#fff6df',wash:'#fffcf3c0',rim:'#c6deff'},
  'Blue straggler':{cells:8,contrast:.08,warm:'#c6f4ff',wash:'#dbfbff88',rim:'#7cc1ff'},
  'Helium star':{cells:6,contrast:.1,warm:'#f3f5ff',wash:'#e1daffc0',rim:'#ae99ff'},
  'Cepheid variable':{cells:9,contrast:.21,warm:'#fffbe0',rim:'#ffe999'},
  'Luminous blue variable':{cells:8,contrast:.2,warm:'#edfaff',rim:'#9ccfff'},
  'R Coronae Borealis':{cells:7,contrast:.31,warm:'#ffdfa7',rim:'#ff8a40'},
  Hypergiant:{cells:6,contrast:.29,warm:'#fff9bd',rim:'#ffc16f',spread:.36},
  'Born-again giant':{cells:5,contrast:.33,warm:'#ffcf9f',rim:'#fe6534',shade:'#4f143342',spread:.39},
  'White star':{cells:0,warm:'#ffffff',wash:'#ffffffa0',rim:'#c3d6ff'},
  'Blue giant':{cells:7,contrast:.12,warm:'#ebf7ff',wash:'#daeaff65'},
  'Blue supergiant':{cells:7,contrast:.16,warm:'#f1f8ff',wash:'#e2efff78',rim:'#a4cbff'},
  'Wolf–Rayet':{cells:3,contrast:.10,warm:'#ffffff',wash:'#f6f4ffd0',rim:'#d4ceff'},
  'Protostar':{cells:4,contrast:.14,warm:'#ffdab4'},
  'White dwarf':{cells:0,warm:'#f0f7ff',wash:'#f3f8ff97'},
  'Brown dwarf':{cells:0,warm:'#dab19a',shade:'#34152454'}
};
function paintStellarDetail(ctx,x,y,r,type,key,hasDisk=false){
  const style=stellarArtProfiles[type];
  if(!style||r<7)return;
  const roll=tag=>F.random(key+'/stellar-detail/'+tag);
  ctx.save();
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.clip();
  if(style.wash){
    const white=ctx.createRadialGradient(x-r*.28,y-r*.22,0,x,y,r);
    white.addColorStop(0,style.wash);white.addColorStop(1,style.warm+'00');
    disc(ctx,x,y,r,white);
  }
  if(style.shade)disc(ctx,x,y,r,style.shade);
  for(let i=0;i<style.cells;i++){
    const angle=roll(i+'/angle')*Math.PI*2,spread=Math.sqrt(roll(i+'/distance'))*.83;
    const px=x+Math.cos(angle)*r*spread,py=y+Math.sin(angle)*r*spread;
    const wide=r*(.08+roll(i+'/width')*(style.spread??.22));
    ctx.globalAlpha=style.contrast*(.5+.5*roll(i+'/brightness'));
    const cell=ctx.createRadialGradient(px-wide*.20,py-wide*.18,0,px,py,wide);
    cell.addColorStop(0,style.warm);cell.addColorStop(.47,style.warm+'88');cell.addColorStop(1,style.warm+'00');
    disc(ctx,px,py,wide,cell);
  }
  ctx.restore();
  if(style.rim){
    const rim=ctx.createRadialGradient(x,y,r*.92,x,y,r*1.52);
    rim.addColorStop(0,style.rim+'00');rim.addColorStop(.30,style.rim+'39');rim.addColorStop(1,style.rim+'00');
    disc(ctx,x,y,r*1.52,rim);
  }
  if(type==='White dwarf'&&!hasDisk&&roll('dust')<.24){
    ctx.save();ctx.strokeStyle='#acccee42';ctx.lineWidth=Math.max(.45,r*.016);
    ctx.beginPath();ctx.ellipse(x,y,r*1.36,r*.29,-.32,0,Math.PI*2);ctx.stroke();ctx.restore();
  }
}

// The near edge of the disk passes in front of the oblate star.
function paintBeStar(ctx,x,y,r,key){
  const {angle,flatten}=beStarPlane(key);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.scale(r,r);
  const gasDisk=front=>{
    ctx.save();
    if(front){
      ctx.beginPath();
      ctx.ellipse(0,0,1,.826,0,0,Math.PI);
      ctx.clip();
    }
    ctx.scale(1,flatten);
    const gas=ctx.createRadialGradient(0,0,.92,0,0,3.78);
    gas.addColorStop(0,'#e1faff00');gas.addColorStop(.065,'#bedbffbd');
    gas.addColorStop(.24,'#c895f283');gas.addColorStop(.52,'#f3718c57');gas.addColorStop(1,'#ff686e00');
    disc(ctx,0,0,3.78,gas);
    ctx.lineWidth=.024;
    for(let i=0;i<48;i++){
      const start=F.random(key+'/be-gas/'+i)*Math.PI*2;
      const distance=1.04+2.42*(i/48)**1.5;
      ctx.globalAlpha=.55*(1-i/48);
      ctx.strokeStyle=distance<1.6?'#ebf9ff':'#ffb4c0';
      ctx.beginPath();ctx.arc(0,0,distance,start,start+1.93);ctx.stroke();
    }
    ctx.restore();
  };
  gasDisk(false);
  ctx.save();
  ctx.scale(1,.826);
  glow(ctx,0,0,1.58,'#498bffed');
  const poles=ctx.createLinearGradient(0,-1,0,1);
  poles.addColorStop(0,'#eefaff');poles.addColorStop(.36,'#6fafff');
  poles.addColorStop(.54,'#3f76de');poles.addColorStop(1,'#e5f7ff');
  disc(ctx,0,0,1,poles);
  ctx.restore();
  gasDisk(true);
  ctx.globalCompositeOperation='lighter';
  for(const sign of [-1,1])glow(ctx,sign,0,.46,'#c9e8ffdf');
  ctx.restore();
}

function solarFlares(seed, star) {
  if(star.type==='Be star')return [];
  const roll = salt => F.random(seed+'/'+star.id+'/solar-flare/'+salt);
  if (star.type==='Wolf–Rayet') return Array.from({length:5+Math.floor(roll('count')*3)},(_,i) => ({
    angle:roll(i+'/angle')*Math.PI*2,
    wind:true,span:.10+roll(i+'/span')*.14,
    height:.45+roll(i+'/height')*.55,
    period:16+roll(i+'/period')*18,
    phase:roll(i+'/phase'),
  }));
  if (!star.primaryRadiusSolar && roll('activity') >= (flareActivity[star.type] ?? 0)) return [];
  return Array.from({length:2+Math.floor(roll('count')*3)},(_,i) => ({
    angle:roll(i+'/angle')*Math.PI*2,
    wind:star.type==='Blue main-sequence star'||star.type==='White supergiant',
    span:.07+roll(i+'/span')*.10,
    height:.10+roll(i+'/height')*.23,
    period:38+roll(i+'/period')*38,
    phase:roll(i+'/phase'),
  }));
}

// Field lines share a pair of footpoints. Fine strands shimmer at different
// rates, so a prominence lifts and breaks up without changing the flare roll.
function paintPlasmaFlares(ctx,x,y,r,flares,time,color,close=false){
  ctx.save();
  ctx.translate(x,y);
  ctx.globalCompositeOperation='lighter';
  ctx.lineCap='round';
  for(const flare of flares){
    const cycle=time==null?.325:time/flare.period+flare.phase;
    const age=(cycle%1)/.83;
    if(age>=1)continue;
    const angle=flare.angle+Math.floor(cycle)*2.399963;
    const power=Math.sin(age*Math.PI)**.72;
    const w=flare.span*r, rise=flare.height*r*(.30+age*1.04);
    const drift=Math.sin(angle*7+age*3)*rise*.28;
    const root=Math.sqrt(r*r-w*w)*.994;
    const clock=(time??0)*.79+angle;
    ctx.save();ctx.rotate(angle);
    for(const sign of [-1,1]){
      ctx.globalAlpha=(close?.13:.54)*power;
      glow(ctx,root,sign*w,Math.max(1,w*1.67),color+'d9');
    }
    // On hot, wind-dominated stars brighten the outflow locally instead
    // of tracing discrete solar loops. Keep the same eruption clock.
    if(flare.wind){
      ctx.globalAlpha=.37*power;
      ctx.translate(root+rise*.18,drift*.25);
      ctx.rotate(drift/rise);
      ctx.scale(rise*1.18,w*1.27);
      glow(ctx,0,0,1,color+'d9');
      ctx.restore();
      continue;
    }
    const paint=ctx.createLinearGradient(root,0,root+rise*1.2,0);
    paint.addColorStop(0,'#ffefe2');
    paint.addColorStop(.24,color);
    paint.addColorStop(.87,color+'cb');
    paint.addColorStop(1,color+'00');
    ctx.strokeStyle=paint;
    const strands=r>48?17:8;
    for(let i=0;i<strands;i++){
      const u=i/strands;
      const h=rise*(.60+.56*u+.11*Math.sin(i*31.+clock));
      const spread=w*(.76+u*.85);
      ctx.beginPath();
      for(let j=0;j<=32;j++){
        const a=Math.PI*j/32,s=Math.sin(a);
        const wave=.04*Math.sin(a*7+i*.36+clock)+.027*Math.sin(14*a+i*4-clock*1.7);
        const px=root+h*s*(1.+wave)+.066*r*flare.span*Math.sin(i+a);
        const py=Math.cos(a)*(w*(.9+.15*u)+spread*s)+s*(drift+wave*w*2);
        if(!j)ctx.moveTo(px,py);else ctx.lineTo(px,py);
      }
      ctx.globalAlpha=power*(i<3?.104:(.32+.25*Math.sin(clock-i*.9)**2));
      if(close)ctx.globalAlpha*=.38;
      ctx.lineWidth=close?(i<3?w*.042:Math.max(.8,r*.00055)):i<3?w*(.82-i*.2):Math.max(.66,r*(.0038+.0018*Math.sin(i)));
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

function plasmaCore(ctx,type,id,time,radius,color){
  const matrix=ctx.getTransform(),scale=Math.hypot(matrix.a,matrix.b);
  const texture=StellarPlasma.prepare(radius,type,id,false,color,0,scale);
  if(!texture)return false;
  texture(ctx,0,0,time);
  return true;
}

// Project a pair of opposed jets in the local frame. Both share the same
// frame of plasma, with the opposite pole rotated through 180 degrees.
function paintJetPair(ctx,plume,angle,time,root,length,width,depth=0){
  ctx.save();
  ctx.rotate(angle);
  ctx.globalCompositeOperation='lighter';
  for(const side of [1,-1]){
    ctx.save();
    ctx.scale(side,side);
    ctx.translate(root,0);
    plume(ctx,time,length*(1+side*.05*depth)-root,width*(1+side*.1*depth));
    ctx.restore();
  }
  ctx.restore();
}

function paintSolarFlares(ctx,x,y,radius,flares,time,color) {
  if(StellarPlasma.enabled&&!StellarPlasma.failed)return paintPlasmaFlares(ctx,x,y,radius,flares,time,color);
  const coreColor = 'rgb(' + [1,3,5].map(offset => {
    const channel = parseInt(color.slice(offset,offset+2),16);
    return Math.round(channel+(255-channel)*.48);
  }).join(',') + ')';
  for (const {angle,span,height,period,phase} of flares) {
    const position = time===null ? .34 : time/period+phase;
    const eruption = Math.floor(position);
    const cycle = position-eruption;
    if (cycle>=.75) continue;
    const progress = cycle/.75;
    const brightness = Math.sin(progress*Math.PI)**1.25;
    const rise = radius*height*(.18+.82*progress);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate((angle+eruption*2.39996323)%(Math.PI*2));
    const footX = Math.cos(span)*radius*.96;
    const footY = Math.sin(span)*radius;
    const crestX = footX*.25+radius*.75+rise*.80;
    const glowStroke=ctx.createLinearGradient(footX,0,crestX,0);
    glowStroke.addColorStop(0,color);
    glowStroke.addColorStop(.55,color+'c4');
    glowStroke.addColorStop(1,color+'3e');
    const coreStroke=ctx.createLinearGradient(footX,0,crestX,0);
    coreStroke.addColorStop(0,coreColor);
    coreStroke.addColorStop(.58,color+'bc');
    coreStroke.addColorStop(1,color+'0c');
    ctx.beginPath();
    ctx.moveTo(footX,-footY);
    ctx.bezierCurveTo(radius+rise*.74,-footY*1.7,radius+rise*1.35,footY*.95,footX,footY);
    ctx.lineCap='round';
    ctx.globalAlpha=brightness;
    ctx.shadowColor=color;
    ctx.shadowBlur=Math.max(1,radius*.12);
    ctx.strokeStyle=glowStroke;
    ctx.lineWidth=Math.max(.45,radius*.045);
    ctx.stroke();
    ctx.shadowBlur=0;
    ctx.strokeStyle=coreStroke;
    ctx.lineWidth=Math.max(.25,radius*.018);
    ctx.stroke();
    ctx.restore();
  }
}

const terrain = {
  Rocky: ['#171c33', '#82685e', '#423735', '#a9866f'],
  'Ice world': ['#172c55', '#9bdce9', '#325c72', '#c5f5ff'],
  'Ocean world': ['#0c284d', '#479ca8', '#0d425e', '#6ad9d4'],
  Desert: ['#352139', '#d78e53', '#61384b', '#f8b97c'],
  'Barren / Airless': ['#121623','#a0a4ad','#434951','#bcc1c5'],
  'Iron world':['#101725','#838d98','#3d4149','#c9d8db'],
  'Earthlike world':['#15294b','#a8cae3','#4f7554','#d8eaf0'],
  'Ammonia ocean world':['#182635','#9ab7a5','#375c51','#e4e6aa'],
  'Ammonia terrestrial world':['#232231','#ab9d7d','#635442','#f2d394'],
  'Volcanic / Magma': ['#2b1327','#f4803e','#531f22','#ffa750'],
  'Toxic / Greenhouse': ['#24312d','#9dbc5e','#354a33','#c6ce70'],
  'Anomalous / Ruin': ['#282043','#ac8cda','#42346a','#79caca'],
  'Eyeball world': ['#2b2547','#e39a6b','#4b5a3c','#ffc08a'],
  'Carbon world': ['#17130f','#8a6a4e','#26262b','#dfe8f4'],
};
const planetTones = {
  Rocky: ['#e7ba98', '#673f37'], 'Ice world': ['#d7f5ff', '#367399'],
  'Iron world':['#a2abb2','#333640'], 'Ice giant':['#b2f3e5','#15587d'],
  'Earthlike world':['#477ab0','#0b234f'],
  'Ammonia ocean world':['#899759','#1a3940'], 'Ammonia terrestrial world':['#d0bc93','#584b54'],
  'Gas giant': ['#ffe0aa', '#6f465d'], 'Ocean world': ['#3567a6', '#061938'], Desert: ['#ffd091', '#974345'],
  'Barren / Airless': ['#beb8ae','#50515f'], 'Volcanic / Magma': ['#ff944b','#631f37'],
  'Toxic / Greenhouse': ['#c5d784','#446759'], 'Anomalous / Ruin': ['#baa4ec','#523b82'],
  'Asteroid / Proto-belt': ['#d6a881','#5e484d'], 'Debris field': ['#b2c4cd','#586c7a'],
  'Sub-Neptune': ['#a9d3da','#2f5566'], 'Eyeball world': ['#d79a66','#24485e'], 'Carbon world': ['#8b8f98','#1c1b1f'],
  'Asteroid moon': ['#a3907c','#3a322c'], 'Volcanic moon': ['#e2c766','#7a4a26'], 'Ocean moon': ['#e2ebee','#6f8795'],
  'Haze moon': ['#e0a552','#6b3f1c'], 'Two-faced moon': ['#e6e3da','#3b322b'], 'Living moon': ['#5d93b8','#12304f'],
};

function sketch(ctx, points, fill, stroke) {
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}
let infallBrush;
function paintProtostarInfall(ctx,inner,r,id,time){
  if(r<3)return;
  if(!infallBrush){
    infallBrush=document.createElement('canvas');
    infallBrush.width=infallBrush.height=64;
    const g=infallBrush.getContext('2d');
    const falloff=g.createRadialGradient(32,32,0,32,32,32);
    falloff.addColorStop(0,'#ffeddc');
    falloff.addColorStop(.18,'#ffc39785');
    falloff.addColorStop(.54,'#fc86532d');
    falloff.addColorStop(1,'#ff784600');
    g.fillStyle=falloff;
    g.fillRect(0,0,64,64);
  }
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  const base=ctx.globalAlpha*Math.min(1,(r-3)/10);
  const phase=F.random(id+'/infall')*Math.PI*2;
  // Follow the inner dust rim. Density ripples travel down each winding stream.
  for(let i=0;i<3;i++){
    const start=phase+i*2.08+.31*Math.sin(i*4.4)+time*.015;
    const twist=(1.34+.42*Math.cos(i*3.8))*Math.log(inner/r);
    const fall=Math.log(inner*1.10/(.86*r));
    const samples=144;
    for(let j=0;j<=samples;j++){
      const u=j/samples;
      const flow=16*u-time*1.35+i*4;
      const a=start+twist*u*(.7+.3*u)+.026*Math.sin(flow*.56);
      const d=inner*1.10*Math.exp(-fall*u);
      const x=d*Math.cos(a),y=d*.31*Math.sin(a)+r*.058*Math.sin(flow*.64)*Math.sin(Math.PI*u);
      const limb=Math.min(1,Math.max(0,(Math.hypot(x,y)/r-.90)*6));
      const w=r*(.26-.16*u)*(1+.16*Math.sin(flow));
      // Compensate for overlapping samples on the foreshortened sides.
      const turn=twist*(.7+.6*u);
      const step=d/samples*Math.hypot(fall*Math.cos(a)+turn*Math.sin(a),.31*(fall*Math.sin(a)-turn*Math.cos(a)));
      ctx.globalAlpha=base*limb*Math.min(1,u*7)*Math.min(.52,step/w)*(.32+.12*Math.sin(flow)+.06*Math.cos(flow*2.47))*(1-i*.15);
      ctx.drawImage(infallBrush,x-w,y-w,2*w,2*w);
    }
  }
  ctx.restore();
}

function paintProtoplanetaryDisk(ctx,x,y,r,angle,systemId,starRadius,dense=false,time=0,infall=false,textureRadius=192) {
  const inner=(starRadius*(dense?.40:1)+r*(dense?.009:.012))/.31;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  if(dense){
    // Draw the whole translucent disk once. The star occludes only the far-side half
    // within its own silhouette, so no clipped edges meet in the surrounding disk.
    ctx.beginPath();
    ctx.rect(-r,-r,r*2,r*2);
    ctx.moveTo(-starRadius,0);
    ctx.arc(0,0,starRadius,Math.PI,2*Math.PI);
    ctx.closePath();
    ctx.clip('evenodd');
  }
  if(infall)paintProtostarInfall(ctx,inner,starRadius,systemId,time??0);
  ctx.scale(1,.31);
  // Rotate in the disk plane, after setting up the fixed sky projection.
  ctx.rotate((time??0)*.010);
  // Keep the same full-resolution dust field through the entire jump. Only the
  // destination rectangle scales, even when the star itself is subpixel.
  const texture=StellarPlasma.prepare(textureRadius,'Disk dust','disk/'+systemId,dense,'#ffffff',Math.round(inner/r*1e4)/1e4);
  if(texture){
    ctx.imageSmoothingEnabled=true;
    ctx.imageSmoothingQuality='medium';
    texture(ctx,0,0,time,r/1.77);
    ctx.restore();
    return;
  }
  const haze=ctx.createRadialGradient(0,0,0,0,0,r);
  haze.addColorStop(0,'#ffb97900');
  haze.addColorStop(inner/r,'#ffb97900');
  haze.addColorStop(inner/r+.043,dense?'#d09568b3':'#d0956875');
  haze.addColorStop(.66,dense?'#955f568a':'#955f563b');
  haze.addColorStop(1,'#85657900');
  disc(ctx,0,0,r,haze);
  const bands=dense?260:148;
  for(let i=0;i<bands;i++){
    const fraction=(i+1)/bands;
    const orbit=r*fraction;
    if(orbit<inner)continue;
    const streak=F.random('cradle-disk/'+i);
    ctx.strokeStyle=i%4===0?'#ffd4a2':'#c79177';
    ctx.globalAlpha=(.028+streak*.17)*(dense?1.55:1)*(1-fraction**1.5);
    ctx.lineWidth=r*(.002+streak*.007);
    ctx.beginPath();
    ctx.ellipse(0,0,orbit,orbit,0,0,Math.PI*2);
    ctx.stroke();
  }
  ctx.restore();
}

const ringMaterials={
  Icy:['#d9f3ffcf','#9cccf2a3'],
  Rocky:['#d2b292cb','#a58068a1'],
  Metallic:['#c9d0dfcf','#8e91abaf'],
  Dusty:['#d3a882ad','#bb978375'],
};

const {ringScanBands,ringComposition,visiblePlanetRings,planetRingPlane,ringBandLayout}=FrontierRings;

function ringResponse(frequency,band) {
  const offset=Math.min(1,Math.abs(frequency-band.center)/3.7);
  return band.concentration*(.5+.5*Math.cos(offset*Math.PI));
}

function planetRingCamera(width,height,planet) {
  const bands=ringBandLayout(planet.rings,planet.name,planet.type);
  const radius=Math.max(width*.49,height*.79)/Math.sqrt(bands.at(-1).radius/1.6);
  const angle=-.43;
  return {x:width*.94,y:height*.40,radius,angle,flatten:.51,bands,planet};
}

function paintPlanetRingBackdrop(ctx,camera,time,pose) {
  const {x,y,radius,angle,flatten,bands,planet}=camera;
  paintBody(ctx,x,y,radius,planet.type,planet.name,planet.rings,true,time,pose);
  paintRingForeground(ctx,x,y,radius,angle,flatten,bands,planet.name,SpaceWorlds.squash(planet.type,planet.name));
}

function paintRingBands(ctx,x,y,radius,angle,flatten,bands,front,key) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.scale(1,flatten);
  const end=front?Math.PI:Math.PI*2;
  for(const [index,band] of bands.entries()){
    const [light,dark]=ringMaterials[band.material];
    const orbit=radius*band.radius;
    const width=radius*band.width;
    ctx.strokeStyle=dark.slice(0,7);
    const haze=band.material==='Dusty'?[[1.65,.07],[1.28,.10],[.88,.12]]:
      band.material==='Icy'?[[1.12,.08],[.94,.18]]:[[1.02,.08],[.92,.22]];
    for(const [spread,opacity] of haze){
      ctx.globalAlpha=opacity*band.opacity;
      ctx.lineWidth=width*spread;
      ctx.beginPath();
      ctx.arc(0,0,orbit,0,end);
      ctx.stroke();
    }
    const strands=Math.max(3,Math.min(36,Math.ceil(width*.76)));
    for(let i=0;i<strands;i++){
      const offset=(i+.5)/strands-.5;
      const dust=F.random(key+'/ring-dust/'+index+'/'+i);
      const strand=orbit+offset*width;
      ctx.globalAlpha=(.11+dust*.32)*(1-Math.abs(offset))*band.opacity;
      ctx.strokeStyle=(i%3===0?dark:light).slice(0,7);
      ctx.lineWidth=Math.max(.24,width/strands*(.35+.60*dust));
      ctx.beginPath();
      ctx.arc(0,0,strand,0,end);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function ringScanFragments(id,material,dense=false,rocky=false) {
  const count=dense?(material==='Dusty'?2400:1850):material==='Dusty'?280:120;
  return Array.from({length:count},(_,index)=>{
    const roll=tag=>F.random(id+'/ring-particle/'+index+'/'+tag);
    return {
      x:roll('x'),y:roll('y'),angle:roll('angle')*Math.PI*2,
      speed:.0014+roll('speed')*.0019,
      size:.21+roll('size')**1.8*.79,
      outline:dense&&(!rocky||index%13!==0)?null:Array.from({length:7},(_,i)=>.65+roll('edge/'+i)*.35),
    };
  });
}

function prepareGasSkim(job,spin=null,plane=0) {
  const palette=job.type==='Gas giant'?SpaceWorlds.clouds(job.name):atmospherePalette(job.type,job.name);
  const darken=(hex,amount)=>'#'+[1,3,5].map(i=>
    Math.round(parseInt(hex.slice(i,i+2),16)*amount).toString(16).padStart(2,'0')).join('');
  const planet=document.createElement('canvas');
  planet.width=planet.height=540;
  const ctx=planet.getContext('2d');
  const world=SpaceWorlds.has(job.type)?null:worldSurface(ctx,300,job.type,job.name,palette,job.rings);
  if(!world&&!spin)paintBody(ctx,270,270,240,job.type,job.name,null,true);
  const roll=(index,tag)=>F.random(job.name+'/cloud-skim/'+index+'/'+tag);
  const clouds=Array.from({length:104},(_,i)=>({
    x:(roll(i,'x')-.5)*3.25,y:(roll(i,'y')-.37)*1.75,z:roll(i,'depth'),
    spread:.14+roll(i,'spread')*.41,shade:darken(palette[i%2===0?1:3],.38+roll(i,'shade')*.29),
  }));
  const rain=Array.from({length:54},(_,i)=>({
    x:(roll(i,'rain-x')-.5)*2.6,y:(roll(i,'rain-y')-.49)*2.2,phase:roll(i,'rain-phase'),
    speed:.9+roll(i,'rain-speed')*.65,
  }));
  const weather={
    near:skimWeatherSchedule(job.name+'/near',3.2,8.5,.28),
    distant:skimWeatherSchedule(job.name+'/distant',.45,1.55,.18),
    hull:skimWeatherSchedule(job.name+'/hull',1.4,4.6,.24),
  };
  return {palette:palette.map((color,i)=>darken(color,i===2?.55:.50)),planet,world,spin,plane,type:job.type,clouds,rain,weather,name:job.name,deck:StellarPlasma.cloudDeck(job.name,palette[1])};
}

function skimWeatherSchedule(key,min,max,lifetime) {
  let index=0,previous=-Infinity,next=min+(max-min)*F.random(key+'/0');
  return elapsed=>{
    while(next<=elapsed){
      previous=next;
      index++;
      next+=min+(max-min)*F.random(key+'/'+index);
    }
    const age=elapsed-previous;
    return age>=0&&age<lifetime?{id:index,intensity:1-age/lifetime}:null;
  };
}

function paintGasSkim({ctx,width,height},{palette,planet,world,spin,plane,type,clouds,rain,weather,deck,name},elapsed,exitProgress,still,descent=elapsed,globeTime=elapsed) {
  const smooth=t=>t*t*(3-2*t);
  const unit=t=>Math.max(0,Math.min(1,t));
  const exiting=exitProgress!=null;
  const exit=exiting?unit(exitProgress):0;
  const depth=still?1:smooth(unit(descent/2.5));
  const atmosphere=exiting?1-smooth(unit(exit/.72)):smooth(unit((depth-.30)/.60));
  const planetAlpha=exiting?smooth(unit((exit-.57)/.43)):1-atmosphere;
  if(planetAlpha>0){
    const size=Math.min(width,height)*(exiting?.94-exit*.29:.55+depth**2.25*4.2);
    const cx=width*(exiting?1.32-.55*exit:.57+.34*depth);
    const cy=height*(exiting?1.05-.33*exit:.75+.83*depth);
    ctx.save();
    ctx.globalAlpha=planetAlpha;
    ctx.translate(cx,cy);
    ctx.rotate(exiting?.37*(1-exit):-.16-.46*depth);
    const t=still?0:globeTime;
    const pose=spin&&WorldMotion.frame(spin,t,plane);
    if(world)world(ctx,0,0,t,size*240/540,pose);
    else if(spin)paintBody(ctx,0,0,size*240/540,type,name,null,true,t,pose);
    else ctx.drawImage(planet,-size/2,-size/2,size,size);
    ctx.restore();
  }
  if(!atmosphere)return null;
  const clock=still?0:elapsed;
  const pitch=still?0:height*(Math.sin(clock*2.7)*.078+Math.sin(clock*6.8)*.031+Math.sin(clock*11)*.011);
  const roll=still?0:Math.sin(clock*1.35)*.072+Math.sin(clock*3.1)*.025;
  const horizon=height*.46+pitch+(exiting?exit*height*.43:0);
  ctx.save();
  ctx.globalAlpha=atmosphere;
  const active=!still&&!exiting&&depth>=.95;
  const near=active&&weather.near(clock),distant=active&&weather.distant(clock),hull=active&&weather.hull(clock);
  const strike=near||distant, close=!!near;
  const rand=s=>F.random(name+'/bolt/'+close+'/'+strike?.id+'/'+s);
  const sx=(rand(1)-.5)*.98,sy=rand(2)*.24;
  const flash=strike?strike.intensity*(close?1:.27):0;
  const frame=deck?.(clock,sx,sy,flash);
  if(frame){
    ctx.translate(width/2,horizon);ctx.rotate(roll*.52);
    const h=Math.max(height*1.5,width*27/32,horizon*2+width*.13);
    ctx.drawImage(frame,-h*8/9,-h/2,h*16/9,h);
  }else{
      const sky=ctx.createLinearGradient(0,horizon-height*.52,0,horizon+height*.48);
      sky.addColorStop(0,palette[2]);
      sky.addColorStop(.52,palette[1]);
      sky.addColorStop(.64,palette[0]);
      sky.addColorStop(1,palette[2]);
      ctx.fillStyle=sky;
      ctx.fillRect(0,0,width,height);
      ctx.translate(width/2,horizon);
      ctx.rotate(roll);
      const layers=ctx.createLinearGradient(0,-height*.65,0,height*.68);
      layers.addColorStop(0,'#070d2168');
      layers.addColorStop(.47,'#c7d7e516');
      layers.addColorStop(.53,'#c7d7e526');
      layers.addColorStop(.63,'#07101b08');
      layers.addColorStop(1,'#070d218f');
      ctx.fillStyle=layers;
      ctx.fillRect(-width,-height,width*2,height*2);
      for(const cloud of clouds){
        // Increasing scale carries each cloud out from the vanishing point toward the camera.
        const distance=(cloud.z+clock*.30)%1;
        const scale=.05+distance**2*2.4;
        const spread=width*cloud.spread*scale;
        const x=cloud.x*width*scale,y=cloud.y*height*scale;
        const fade=Math.sin(Math.PI*distance)**.59;
        ctx.save();
        ctx.globalAlpha=atmosphere*fade*.87;
        ctx.translate(x,y);
        ctx.scale(1,.31);
        const mist=ctx.createRadialGradient(0,0,0,0,0,spread);
        mist.addColorStop(0,cloud.shade+'ef');
        mist.addColorStop(.50,cloud.shade+'a3');
        mist.addColorStop(1,cloud.shade+'00');
        disc(ctx,0,0,spread,mist);
        ctx.restore();
      }
  }
  if(strike&&!exiting&&depth>.85){
   ctx.save();const scale=Math.max(height/576,width/1024);ctx.scale(scale,scale);ctx.globalCompositeOperation='lighter';
   const x=sx*768,y=-sy*768;
   let index=15;
   function branch(x,y,dx,dy,w,n){
     const pts=[[x,y]];
     for(let i=0;i<n;i++){
       x+=dx*(.4+rand(index++))+(rand(index++)-.5)*17;
       y+=dy*(.4+rand(index++))+(rand(index++)-.5)*18;
       pts.push([x,y]);
       if(w>.45&&i<n*.8&&rand(index++)<.16)branch(x,y,dx*.36+(rand(index++)-.5)*13,dy*.28+5,w*.38,Math.floor(n*.32));
     }
     for(const [size,alpha] of [[15,.042],[5,.16],[1,.95]]){
       ctx.globalAlpha=flash*atmosphere*alpha;ctx.strokeStyle='#c9dfff';ctx.lineWidth=w*size;ctx.lineJoin='round';
       ctx.beginPath();for(const p of pts)ctx.lineTo(...p);ctx.stroke();
     }
   }
   branch(x-180,y-355,4.6,8,close?1.7:.6,close?75:33);
   ctx.restore();
  }
  if(!still){
    for(const drop of rain){
      const t=(drop.phase+clock*drop.speed)%1;
      const scale=.10+t*t*1.6;
      const tail=Math.max(.04,scale-.025-.092*t);
      const dx=drop.x*width/2,dy=drop.y*height/2;
      ctx.globalAlpha=atmosphere*Math.sin(Math.PI*t)*(.07+.25*t);
      ctx.strokeStyle='#c9dded';
      ctx.lineWidth=.38+t*.82;
      ctx.beginPath();
      ctx.moveTo(dx*tail,dy*tail);
      ctx.lineTo(dx*scale,dy*scale);
      ctx.stroke();
    }
  }
  ctx.restore();
  if(still||exiting||depth<.95)return null;
  return {near,distant,hull};
}

function paintScoopCameraBackdrop({ctx,width,height},job) {
  const gas=F.giantBody(job.type);
  const x=width*(gas?.52:.27),y=height*(gas?1.54:1.40);
  const radius=Math.max(width*(gas?.58:.46),height*(gas?.94:1.0));
  const color=gas?atmospherePalette(job.type,job.name)[0]:F.classes[job.type]??'#abd8ff';
  glow(ctx,x,y,radius*1.18,color+'48');
  if(!gas)paintStellarCorona(ctx,x,y,radius,job.type);
  paintBody(ctx,x,y,radius,job.type,job.name,null,true);
  const limb=ctx.createRadialGradient(x,y,radius*.94,x,y,radius*1.04);
  limb.addColorStop(0,color+'00');
  limb.addColorStop(.60,color+(gas?'65':'96'));
  limb.addColorStop(1,color+'00');
  disc(ctx,x,y,radius*1.04,limb);
  const particles=Array.from({length:gas?48:32},(_,i)=>({
    phase:F.random(job.name+'/scoop-phase/'+i),
    spread:F.random(job.name+'/scoop-spread/'+i)-.5,
    speed:.18+F.random(job.name+'/scoop-speed/'+i)*.32,
  }));
  return {gas,color,particles};
}

function paintScoopCameraFlight({ctx,width,height},{gas,color,particles},time) {
  const scale=Math.min(width/570,height/320);
  const x=width*.56+Math.sin(time*(gas?.48:.29))*width*(gas?.045:.012);
  const y=height*.37+Math.sin(time*.67)*height*(gas?.022:.010);
  for(const particle of particles){
    const phase=(particle.phase+time*particle.speed)%1;
    const spread=particle.spread*(1-phase);
    const sx=x+(gas?-1:1)*width*(1-phase)*(.46+particle.spread*.21);
    const sy=y+height*((1-phase)*.36+spread*.32);
    ctx.globalAlpha=Math.sin(Math.PI*phase)*.52;
    ctx.strokeStyle=gas?'#b9ebf5':color;
    ctx.lineWidth=.6+phase*1.2;
    ctx.beginPath();
    ctx.moveTo(sx,sy);
    ctx.quadraticCurveTo(sx+(gas?1:-1)*10,sy-2,sx+(gas?1:-1)*(12+phase*8),sy-5);
    ctx.stroke();
  }
  ctx.globalAlpha=1;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate((gas?-.07:-.14)+Math.sin(time*.48)*(gas?.10:.025));
  ctx.scale(scale,scale);
  const cooling=gas?'#9ae6ff':'#ffc17b';
  glow(ctx,-40,6,25,'#68caff82');
  glow(ctx,12,17,19,cooling+'8c');
  sketch(ctx,[[-61,-8],[-34,-16],[20,-14],[53,-5],[61,3],[30,11],[-48,13],[-62,7]],'#52677b','#9eb6cc');
  sketch(ctx,[[-41,-8],[-50,-24],[-30,-17],[-12,-7]],'#374b64','#7d97b0');
  sketch(ctx,[[-8,-15],[3,-24],[25,-18],[33,-11]],'#253a53','#92b0ce');
  sketch(ctx,[[-16,-3],[35,-4],[20,5],[-31,7]],'#78899b','#b2becd');
  sketch(ctx,[[-10,9],[24,8],[18,18],[-13,19]],'#26394a',cooling);
  disc(ctx,13,16,2.4,cooling);
  ctx.restore();
}

function paintStellarDebrisBackdrop(ctx,width,height,star) {
  const x=width*.5,y=height*.55,radius=Math.min(width*.34,height*.52);
  const plasma=StellarPlasma.prepare(radius,star.type,star.id,sheddingGiant(star.type,star.id));
  if(plasma)plasma(ctx,x,y,0);
  else {
    const surface=stellarSurface(star.id,star.type);
    paintStellarCorona(ctx,x,y,radius,star.type);
    paintBody(ctx,x,y,radius,star.type,star.id,null,true);
    if(surface)paintStellarSurface(ctx,x,y,radius,surface);
  }

  const edge=height*.57;
  const dust=ctx.createLinearGradient(0,edge,0,height);
  dust.addColorStop(0,'#1c162300');
  dust.addColorStop(.045,'#77604bdb');
  dust.addColorStop(.18,'#574535eb');
  dust.addColorStop(1,'#0d0b14f4');
  ctx.fillStyle=dust;
  ctx.fillRect(0,edge,width,height-edge);
  for(let i=0;i<42;i++){
    const distance=i/42;
    const streak=F.random(star.id+'/edge-on-disk/'+i);
    ctx.globalAlpha=.05+.18*streak;
    ctx.fillStyle=i%4===0?'#ead6b0':'#967d61';
    ctx.fillRect(0,edge+distance**1.8*(height-edge),width,.35+1.6*streak);
  }
  ctx.globalAlpha=1;
}

function paintRingCloseup(ctx,width,height,material,fragments,time,camera=null,band=null,stellarDisk=false,asteroidBelt=false) {
  const dense=Boolean(camera);
  const [light,dark]=ringMaterials[material];
  const maxRadius=dense?Math.min(1.35,Math.min(width,height)*.004):
    Math.min(width,height)*(asteroidBelt?.008:stellarDisk?.024:material==='Dusty'?.018:.072);
  for(const fragment of fragments){
    const margin=maxRadius+4;
    let x,y;
    if(camera){
      const orbit=camera.radius*(band.radius+(fragment.y-.5)*band.width);
      const phase=(fragment.x+time*fragment.speed)*Math.PI*2;
      const localX=orbit*Math.cos(phase),localY=orbit*Math.sin(phase)*camera.flatten;
      const cos=Math.cos(camera.angle),sin=Math.sin(camera.angle);
      const dx=localX*cos-localY*sin,dy=localX*sin+localY*cos;
      if(localY<0&&dx*dx+dy*dy<camera.radius**2)continue;
      x=camera.x+dx;
      y=camera.y+dy;
      if(x<-margin||x>width+margin||y<-margin||y>height+margin)continue;
    }else{
      x=(fragment.x+time*fragment.speed)%1*(width+2*margin)-margin;
      y=asteroidBelt?height*(.69+fragment.y*.25):stellarDisk?height*(.58+fragment.y*.45):
        height*(.18+fragment.y*.58)+Math.sin(time*.26+fragment.angle)*height*.018;
    }
    const radius=maxRadius*fragment.size*(stellarDisk?.25+.95*fragment.y:1);
    if(dense||!fragment.outline){
      const size=Math.max(.45,Math.min(1.75,radius*1.35));
      ctx.fillStyle=light;
      ctx.globalAlpha=.25+fragment.size*.40;
      ctx.fillRect(x,y,size,size);
      ctx.globalAlpha=1;
      continue;
    }
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(fragment.angle+time*fragment.speed*14);
    const shade=ctx.createLinearGradient(-radius,-radius,radius,radius);
    shade.addColorStop(0,material==='Dusty'?light:light.slice(0,7));
    shade.addColorStop(1,material==='Dusty'?dark:dark.slice(0,7));
    ctx.fillStyle=shade;
    ctx.beginPath();
    fragment.outline.forEach((edge,i)=>{
      const angle=i*Math.PI*2/fragment.outline.length;
      const px=Math.cos(angle)*radius*edge,py=Math.sin(angle)*radius*edge*.68;
      if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
    });
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function paintRingSpectrum(canvas,bands,frequency) {
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(!width||!height)return;
  const density=Math.min(3,globalThis.devicePixelRatio||1);
  const pixelWidth=Math.round(width*density),pixelHeight=Math.round(height*density);
  if(canvas.width!==pixelWidth)canvas.width=pixelWidth;
  if(canvas.height!==pixelHeight)canvas.height=pixelHeight;
  const ctx=canvas.getContext('2d');
  ctx.setTransform(pixelWidth/width,0,0,pixelHeight/height,0,0);
  ctx.clearRect(0,0,width,height);
  const x=band=>9+(width-18)*band/100;
  const baseline=height-4;
  // The trace takes the cockpit theme's accent; outside a themed cockpit it keeps its own violet.
  const style=getComputedStyle(canvas),themed=name=>style.getPropertyValue(name).trim();
  const accent=themed('--pan-accent'),cursor=themed('--pan-scale-hot')||themed('--pan-heading');
  ctx.beginPath();
  ctx.moveTo(x(0),baseline);
  const samples=Math.max(200,Math.ceil(width));
  for(let i=0;i<=samples;i++){
    const band=100*i/samples;
    const signal=Math.max(...bands.map(entry=>ringResponse(band,entry)));
    ctx.lineTo(x(band),baseline-signal*(height-8));
  }
  ctx.strokeStyle=accent||'#b8c5fa';
  ctx.lineWidth=2;
  ctx.stroke();
  ctx.lineTo(x(100),baseline);
  ctx.lineTo(x(0),baseline);
  ctx.closePath();
  ctx.fillStyle=accent||'#8c80db';
  ctx.globalAlpha=accent?.22:.28;
  ctx.fill();
  ctx.globalAlpha=1;
  ctx.strokeStyle=cursor||'#ffd38f';
  ctx.lineWidth=1;
  ctx.beginPath();
  ctx.moveTo(x(frequency),1);
  ctx.lineTo(x(frequency),height);
  ctx.stroke();
}

function paintRingForeground(ctx,x,y,r,angle,flatten,bands,key,squash=0) {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x,y,r,r*Math.hypot((1-squash)*Math.sqrt(1-flatten*flatten),flatten),angle,0,Math.PI*2);
  ctx.clip();
  paintRingBands(ctx,x,y,r,angle,flatten,bands,true,key);
  ctx.restore();
}

function paintRings(ctx,x,y,r,kind,front,key,type,tilt,time=0) {
  const bands=ringBandLayout(kind,key,type);
  const name=key.split('/').at(-1);
  const plane=kind==='debris'?{angle:-.32,flatten:.27}:planetRingPlane(key,type);
  const angle=tilt??plane.angle,flatten=plane.flatten;
  if(type==='Hypergiant'&&kind==='debris'&&typeof SpaceWorlds!=='undefined'&&StellarPlasma.supports(type)){
    if(!front||SpaceWorlds.ejecta(ctx,x,y,r,angle,flatten,bands,key,time))return;
    // During shader startup use the same two rings with a cutout on the far side.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x-4*r,y-4*r,8*r,8*r);
    ctx.moveTo(x+r*Math.cos(angle),y+r*Math.sin(angle));
    ctx.arc(x,y,r,angle,angle+Math.PI,true);
    ctx.closePath();
    ctx.clip('evenodd');
    paintRingBands(ctx,x,y,r,angle,flatten,bands,null,name);
    ctx.restore();
    return;
  }
  if(front)paintRingForeground(ctx,x,y,r,angle,flatten,bands,name);
  else paintRingBands(ctx,x,y,r,angle,flatten,bands,null,name);
}
// How much light a planet's rings stop, sampled from their inner edge to their outer edge: broad sheets, a few clean gaps
// and hundreds of ringlets. The same samples draw the rings and the shadow they cast on the clouds.
const ringSheets=new Map();
function ringSheet(kind,key,type) {
  const name=key.split('/').at(-1),id=kind+'|'+type+'|'+name,known=ringSheets.get(id);
  if(known)return known;
  const bands=ringBandLayout(kind,key,type),roll=tag=>F.random(type+'/'+name+'/ringlets/'+tag);
  const inner=bands[0].radius-bands[0].width/2,outer=bands.at(-1).radius+bands.at(-1).width/2,span=outer-inner,count=384;
  const layer=(tag,cells)=>{
    const values=Array.from({length:cells+2},(_,i)=>roll(tag+i));
    return u=>{const at=u*cells,i=Math.floor(at),t=at-i;return values[i]+(values[i+1]-values[i])*t*t*(3-2*t);};
  };
  const broad=layer('broad',Math.ceil(span*7)),fine=layer('fine',Math.ceil(span*30)),thread=layer('thread',Math.ceil(span*95));
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const gaps=bands.flatMap((band,i)=>Array.from({length:1+Math.floor(roll('gaps'+i)*2.4)},(_,j)=>
    [band.radius+(roll('gap'+i+'/'+j)-.5)*band.width*.80,band.width*(.008+.030*roll('gap-width'+i+'/'+j)**2)]));
  // Red, green, blue and cover, with the colour already multiplied by the cover so that samples can be averaged.
  const samples=Array.from({length:count},(_,i)=>{
    const u=(i+.5)/count,at=inner+u*span;
    let index=bands.findIndex(band=>Math.abs(at-band.radius)<=band.width/2);
    const between=index<0;
    if(between)index=bands.reduce((best,band,j)=>Math.abs(at-band.radius)<Math.abs(at-bands[best].radius)?j:best,0);
    const band=bands[index],[light,dark]=ringMaterials[band.material].map(rgb),grain=.5*fine(u)+.5*thread(u);
    // Faint dust fills the space between two sheets.
    let cover=.05;
    if(!between){
      const edge=Math.min(1,(band.width/2-Math.abs(at-band.radius))/(band.width*.05+.004));
      cover=Math.min(1,band.opacity*.94)*edge*(band.material==='Dusty'?.18+.62*broad(u):.30+.78*broad(u))*(.70+.52*grain);
      for(const [middle,half] of gaps)cover*=Math.min(1,.05+Math.max(0,Math.abs(at-middle)/half-.7)*1.6);
      cover=Math.min(.95,cover);
    }
    const shade=.70+.42*grain,tint=.12+.50*broad(1-u);
    // Real rings are paler than what they are made of: ice under a thin coat of dust.
    return [...light.map((v,k)=>{const c=v+(dark[k]-v)*tint;return Math.min(255,(c+([226,212,192][k]-c)*.42)*shade)*cover;}),cover];
  });
  // Averaged down to about one sample per pixel, or the ringlets would shimmer.
  const fills=new Map();
  const fill=(ctx,pixels,bright)=>{
    let step=1;
    while(step<16&&count/step>pixels*1.25)step*=2;
    const id=step+'/'+bright,ready=fills.get(id);
    if(ready)return ready;
    const gradient=ctx.createRadialGradient(0,0,0,0,0,outer);
    for(let i=0;i<count;i+=step){
      const sum=[0,0,0,0];
      for(let j=i;j<i+step;j++)for(let k=0;k<4;k++)sum[k]+=samples[j][k]/step;
      const cover=sum[3],light=(bright?1:.94-.38*cover)/Math.max(.001,cover);
      gradient.addColorStop((inner+(i+step/2)/count*span)/outer,'rgba('+sum.slice(0,3).map(v=>Math.round(v*light)).join()+','+cover.toFixed(3)+')');
    }
    fills.set(id,gradient);
    return gradient;
  };
  // Ninety-six samples are enough for the shadow.
  const veil=new Float32Array(96);
  samples.forEach((sample,i)=>{veil[i>>2]+=Math.min(1,sample[3]*1.12)/4;});
  const sheet={inner,outer,fill,shade:{veil,rim:[inner,outer]}};
  ringSheets.set(id,sheet);
  if(ringSheets.size>60)ringSheets.delete(ringSheets.keys().next().value);
  return sheet;
}
const stillSun={x:-.66,y:-.52,z:.54};
// The star as the rings see it: its direction x,y within their plane and its height above the side that faces us.
// The globe's shadow on them is as wide as the globe and reaches this many radii.
function ringLight(key,type,pose) {
  const {angle:own,flatten}=planetRingPlane(key,type),angle=pose?.tilt??own,sun=pose?.sun??stillSun;
  const c=Math.cos(angle),s=Math.sin(angle),deep=Math.sqrt(1-flatten*flatten),polar=1-SpaceWorlds.squash(type,key);
  const height=sun.x*s*deep-sun.y*c*deep+sun.z*flatten,low=Math.max(.02,Math.abs(height));
  return {angle,flatten,height,low,x:sun.x*c+sun.y*s,y:(sun.y*c-sun.x*s)*flatten+sun.z*deep,
    outline:Math.hypot(polar*deep,flatten),reach:Math.sqrt(1+polar*polar*(1-low*low)/(low*low))};
}
// False where the globe's shadow covers the ring. The turn counts clockwise from the right end of the ellipse.
function ringInLight(key,type,pose,radius,turn) {
  const {x,y,reach}=ringLight(key,type,pose),long=Math.hypot(x,y)||1,px=radius*Math.cos(turn),py=radius*Math.sin(turn);
  const behind=-(px*x+py*y)/long,aside=(px*y-py*x)/long;
  return behind<=0||(behind/reach)**2+(aside/1.2)**2>1;
}
// Rings in the light of the star. The globe's shadow falls across them, and from their dark side only thin parts let light through.
function paintPlanetRings(ctx,x,y,r,kind,front,key,type,pose) {
  const {angle,flatten,height,low,x:sx,y:sy,outline,reach}=ringLight(key,type,pose),sheet=ringSheet(kind,key,type),{inner,outer}=sheet;
  const transform=ctx.getTransform(),pixels=(outer-inner)*r*Math.hypot(transform.a,transform.b)*(front?.06+.94*flatten:.35+.65*flatten);
  const annulus=new Path2D(),shadow=new Path2D();
  annulus.arc(0,0,outer,0,Math.PI*2);
  annulus.moveTo(inner,0);
  annulus.arc(0,0,inner,0,Math.PI*2);
  shadow.ellipse(0,0,reach,1,Math.atan2(-sy,-sx),-Math.PI/2,Math.PI/2);
  shadow.closePath();
  const sunny=new Path2D(shadow);
  sunny.rect(-9,-9,18,18);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  if(front){
    // The near half passes in front of the flattened globe.
    ctx.beginPath();
    ctx.ellipse(0,0,r,r*outline,0,0,Math.PI*2);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(-r*1.1,0,r*2.2,r*1.1);
    ctx.clip();
  }
  ctx.scale(r,r*flatten);
  ctx.fillStyle=sheet.fill(ctx,pixels,height>0);
  const strength=ctx.globalAlpha;
  for(const [area,light] of [[sunny,.80+.20*Math.min(1,low*2.5)],[shadow,.07]]){
    ctx.save();
    ctx.clip(area,'evenodd');
    ctx.globalAlpha=strength*light;
    ctx.fill(annulus,'evenodd');
    ctx.restore();
  }
  ctx.restore();
}
// The shadow of the rings on the globe, for worlds whose own shader does not draw it.
const ringShadows=new Map();
function paintRingShadow(ctx,x,y,r,kind,key,type,pose) {
  const transform=ctx.getTransform(),shown=2*r*Math.hypot(transform.a,transform.b);
  if(shown<14)return;
  const size=Math.min(320,Math.ceil(shown/32)*32),id=[kind,type,key,size].join('|'),plane=planetRingPlane(key,type);
  const sun=pose?.sun??stillSun,tilt=pose?.tilt??plane.angle,pitch=pose?.pitch??Math.asin(plane.flatten),light=[sun.x,sun.y,sun.z,tilt,pitch];
  let entry=ringShadows.get(id);
  if(!entry||light.some((value,i)=>Math.abs(value-entry.light[i])>.012)){
    const image=entry?.image??Object.assign(document.createElement('canvas'),{width:size,height:size});
    const g=image.getContext('2d'),data=g.createImageData(size,size),{veil,rim:[inner,outer]}=ringSheet(kind,key,type).shade;
    const ct=Math.cos(tilt),st=Math.sin(tilt),cp=Math.cos(pitch),sp=Math.sin(pitch);
    // Turned so that the rings lie in the plane y=0.
    const own=(a,b,z)=>{const v=b*ct-a*st;return [a*ct+b*st,v*cp-z*sp,z*cp+v*sp];};
    const [lx,ly,lz]=own(sun.x,sun.y,sun.z);
    for(let i=0;i<size*size;i++){
      const a=(i%size+.5)*2/size-1,b=(Math.floor(i/size)+.5)*2/size-1,depth=1-a*a-b*b;
      if(depth<0)continue;
      const z=Math.sqrt(depth),day=a*sun.x+b*sun.y+z*sun.z,[qx,qy,qz]=own(a,b,z);
      if(day<-.05||qy*ly>=0)continue;
      const k=qy/ly,u=(Math.hypot(qx-lx*k,qz-lz*k)-inner)/(outer-inner)*96-.5;
      if(u<=-1||u>=96)continue;
      const j=Math.max(0,Math.floor(u)),next=veil[Math.min(95,j+1)],stop=(veil[j]+(next-veil[j])*Math.max(0,u-j))*Math.min(1,u+1,96-u);
      data.data[i*4+3]=255*(1-(1-.86*stop)**.4545)*Math.min(1,(day+.05)*6);
    }
    g.putImageData(data,0,0);
    entry={image,light};
    ringShadows.delete(id);
    ringShadows.set(id,entry);
    if(ringShadows.size>24)ringShadows.delete(ringShadows.keys().next().value);
  }
  ctx.drawImage(entry.image,x-r,y-r,2*r,2*r);
}
function brownDwarfBandAngle(key) {
  const orbit=orbitalPlaneAngle(key.split('/')[0]);
  const roll=F.random(key+'/cloud/obliquity');
  const degrees=F.random(key+'/cloud/tilt')*2-1;
  const offset=roll<.85?degrees*5:Math.sign(degrees)*(15+Math.abs(degrees)*20);
  return orbit+offset*Math.PI/180;
}

function atmospherePalette(type,key) {
  if(type==='Sub-Neptune')return SpaceWorlds.sky(key);
  const brown=type==='Brown dwarf', ice=type==='Ice giant';
  const roll=tag=>F.random(key+'/cloud/'+tag);
  const gasPalettes=[
    ['#fff1c8','#cf927e','#65465e','#ffcc9a'],
    ['#ffc9a9','#c16546','#622d42','#f59365'],
    ['#e0e9fb','#7f9cbb','#344163','#b4cde4'],
    ['#f4e3b2','#98ad8f','#425e62','#cddec4'],
  ];
  const rarePalettes=[
    ['#ffdaed','#df85a8','#774568','#f6afcf'],['#eddaff','#ad7ccf','#4f356f','#c4a4e7'],
    ['#e1f4bd','#86ac72','#3c5a51','#b3cc89'],['#f5c2df','#82b8e3','#4b4c85','#e994bd'],
    ['#def6ae','#a483c4','#535475','#a4bc78'],['#ebfbff','#83c9e8','#4278aa','#b0e5f7'],
    ['#ecae94','#86a975','#723b4b','#b0c582'],
  ];
  const vividPalettes=[
    ['#2588e7','#154fae','#080f48','#44c5fb'],
    ['#64ee22','#358924','#35253a','#a5fc4e'],
    ['#7439cc','#582598','#211049','#e378df'],
  ];
  const icePalettes=[
    ['#d9fff3','#6cc1c6','#256d95','#a9e3ed'],['#b8e9ff','#4385d5','#17336e','#79ace6'],
    ['#ccfff5','#48c1b6','#147975','#80e6d4'],
  ];
  const previewPalette=key.match(/^debug-catalogue\/gas-(\d+)\//);
  const showcase=previewPalette?Number(previewPalette[1]):showcaseBodyIndex(key,'Banded Court');
  const iceShowcase=showcaseBodyIndex(key,'Azure Giants');
  const unusual=showcase<0&&roll('unusual-palette')<.06;
  const vivid=unusual&&roll('vivid-palette')<.05;
  const palettes=vivid?vividPalettes:unusual?rarePalettes:gasPalettes;
  const gas=showcase>=0?[...gasPalettes,...rarePalettes,...vividPalettes][showcase]:palettes[Math.floor(roll('palette')*palettes.length)];
  return brown?[
    ['#ef7947','#871915','#350809','#d54524'],['#ffac69','#b83312','#560b09','#ee6227'],
    ['#c4548e','#741843','#300e2c','#a03263'],['#ff82ac','#a52a5f','#3f1236','#df4578'],
    ['#e1ddfa','#837faa','#332b52','#adaad3'],['#bebade','#645e90','#25203e','#9893bd']
  ][brownDwarfStyle(key)]
    :ice?icePalettes[iceShowcase>=0?iceShowcase%3:Math.floor(roll('palette')*icePalettes.length)]:gas;
}

function paintAtmosphere(ctx,x,y,r,type,key,tilt) {
  const brown=type==='Brown dwarf', ice=type==='Ice giant';
  const roll=tag=>F.random(key+'/cloud/'+tag);
  const palette=atmospherePalette(type,key);
  const hasEye=!ice&&roll('eye')<(brown?.29:.38);
  const sx=(roll('eye-x')-.5)*r,sy=(roll('eye-y')-.5)*r*.95;
  const eyeWidth=r*(.14+roll('eye-width')*.11);
  const aspect=.51+roll('eye-aspect')*.14;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(brown?brownDwarfBandAngle(key):tilt??(roll('tilt')-.5)*.52);
  ctx.lineCap='round';
  for(let i=0;i<31;i++){
    if(ice&&i%3!==0)continue;
    const latitude=(i/30*2-1)*r;
    const gradient=ctx.createLinearGradient(-r,0,r,0);
    const color=palette[i%palette.length];
    const opacity=Math.round((ice?5:36)+roll('opacity/'+i)*(ice?18:100)).toString(16).padStart(2,'0');
    gradient.addColorStop(0,color+'00');
    gradient.addColorStop(.34,color+opacity);
    gradient.addColorStop(.76,color+opacity);
    gradient.addColorStop(1,color+(ice?'04':'10'));
    ctx.strokeStyle=gradient;
    ctx.lineWidth=r*(ice?.13+.15*roll('width/'+i):.015+.105*roll('width/'+i));
    const bend=ice?0:(roll('bend/'+i)-.5)*r*.35;
    ctx.beginPath();
    ctx.moveTo(-r,latitude-r*.08);
    if(!hasEye||Math.abs(latitude-sy)>eyeWidth*1.65||r<7){
      ctx.bezierCurveTo(-r*.4,latitude+bend,r*.46,latitude-bend,r,latitude+r*.04);
    }else{
      const side=latitude<sy?-1:1;
      for(let j=1;j<=48;j++){
        const t=j/48,u=1-t;
        const px=r*(-(u**3)-1.2*u*u*t+1.38*u*t*t+t**3);
        const py=latitude-r*.08*u**3+3*bend*u*t*(u-t)+r*.04*t**3;
        const dx=(px-sx)/(eyeWidth*1.44);
        const influence=Math.exp(-dx*dx*1.7);
        const clearance=eyeWidth*aspect*.78;
        const displaced=side*Math.hypot(py-sy,clearance);
        const lift=displaced-(py-sy);
        ctx.lineTo(px,py+lift*influence);
      }
    }
    ctx.stroke();
  }
  if(ice){
    const season=Math.sin((Date.now()/(24*60*60*1000*24)+roll('season'))*2*Math.PI);
    for(const pole of [-1,1]){
      const light=Math.round(43+23*pole*season).toString(16).padStart(2,'0');
      glow(ctx,0,pole*r*.82,r*.68,'#baffeb'+light);
    }
  }
  if(hasEye){
    ctx.save();
    ctx.translate(sx,sy);
    ctx.scale(1,aspect);
    const vortex=ctx.createRadialGradient(0,0,0,0,0,eyeWidth);
    vortex.addColorStop(0,palette[2]+'b0');
    vortex.addColorStop(.36,palette[1]+'85');
    vortex.addColorStop(.66,palette[3]+'48');
    vortex.addColorStop(1,palette[3]+'00');
    disc(ctx,0,0,eyeWidth,vortex);
    for(let i=0;i<3;i++){
      ctx.strokeStyle=palette[(i+3)%palette.length]+['56','43','36'][i];
      ctx.lineWidth=eyeWidth*.075;
      ctx.beginPath();
      ctx.arc(0,0,eyeWidth*(.43+i*.21),-.48+i*.52,Math.PI*(1.16+i*.18));
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

const fragmentFieldCache=new Map();

// Realistic lumpy 3D asteroid rock with directional terminator shading, ridge facets, and recessed impact craters.
function paintAsteroidRock(ctx,px,py,size,key,palette,lightX=-.58,lightY=-.58){
  const roll=k=>F.random(key+'/'+k);
  const sides=size>10?18:size>4?14:9;
  const rot=roll('rot')*Math.PI*2;
  const elong=.72+roll('elong')*.52;
  const p2=roll('p2')*Math.PI*2,a2=.14+roll('a2')*.14;
  const p3=roll('p3')*Math.PI*2,a3=.06+roll('a3')*.11;
  const p4=roll('p4')*Math.PI*2,a4=.04+roll('a4')*.07;
  const dentA=roll('da')*Math.PI*2,dentD=roll('dd')<.55?(.08+roll('dd2')*.14):0;
  const pts=[];
  for(let j=0;j<sides;j++){
    const th=j/sides*Math.PI*2;
    let rad=1+a2*Math.cos(2*th+p2)+a3*Math.cos(3*th+p3)+a4*Math.sin(4*th+p4)+(roll('v'+j)-.5)*.14;
    if(dentD){
      const da=Math.atan2(Math.sin(th-dentA),Math.cos(th-dentA));
      rad-=dentD*Math.exp(-da*da*7.5);
    }
    const lx=Math.cos(th)*rad*size,ly=Math.sin(th)*rad*size*elong;
    const c=Math.cos(rot),s=Math.sin(rot);
    pts.push([px+lx*c-ly*s,py+lx*s+ly*c]);
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0][0],pts[0][1]);
  for(let j=1;j<pts.length;j++)ctx.lineTo(pts[j][0],pts[j][1]);
  ctx.closePath();

  if(size<2.1){
    ctx.fillStyle=palette.mid;
    ctx.fill();
    ctx.restore();
    return;
  }

  // Directional 3D lighting gradient (bright sunlit regolith to deep vacuum terminator shadow).
  const gx0=px+lightX*size*.92,gy0=py+lightY*size*.92;
  const gx1=px-lightX*size*1.05,gy1=py-lightY*size*1.05;
  const baseGrad=ctx.createLinearGradient(gx0,gy0,gx1,gy1);
  baseGrad.addColorStop(0,palette.hi);
  baseGrad.addColorStop(.38,palette.mid);
  baseGrad.addColorStop(.70,palette.dark);
  baseGrad.addColorStop(1,'#09080e');
  ctx.fillStyle=baseGrad;
  ctx.fill();

  ctx.clip();
  // Organic irregular ridge planes & shadowed rock facets (not radial pie slices).
  const ridgeCount=size>14?7:size>5?4:2;
  for(let f=0;f<ridgeCount;f++){
    const fx=px+(roll('fx'+f)-.5)*size*1.25;
    const fy=py+(roll('fy'+f)-.5)*size*1.25;
    const fr=size*(.32+roll('fr'+f)*.45);
    const fa=roll('fa'+f)*Math.PI*2;
    const lit=((fx-px)*lightX+(fy-py)*lightY)>-size*.18;
    const poly=[];
    for(let k=0;k<5;k++){
      const ka=fa+k/5*Math.PI*2+(roll('fk'+f+k)-.5)*.4;
      const kr=fr*(.55+roll('kr'+f+k)*.55);
      poly.push([fx+Math.cos(ka)*kr,fy+Math.sin(ka)*kr]);
    }
    sketch(ctx,poly,lit?(roll('fl'+f)>.4?palette.facetHi:'rgba(14,11,18,.26)'):'rgba(8,7,13,.46)');
  }

  // Subtle mineral dust grain & regolith mottling.
  if(size>=4){
    const specks=Math.min(45,Math.floor(size*1.7));
    for(let s=0;s<specks;s++){
      const sx=px+(roll('sx'+s)*2-1)*size;
      const sy=py+(roll('sy'+s)*2-1)*size;
      const sr=Math.max(.35,size*(.018+roll('sr'+s)*.032));
      disc(ctx,sx,sy,sr,roll('sc'+s)>.55?'rgba(255,240,220,.14)':'rgba(10,8,14,.28)');
    }
  }

  // Recessed 3D impact craters (soft sunlit far-lip gradient + deep shadow bowl on lightward inner wall).
  if(size>=4.5){
    const craters=Math.min(12,Math.max(2,Math.floor(size*.38)));
    for(let c=0;c<craters;c++){
      const cx=px+(roll('cx'+c)-.5)*size*1.32;
      const cy=py+(roll('cy'+c)-.5)*size*1.32;
      const cr=size*(.065+roll('cs'+c)**2.1*.17);
      const inLight=((cx-px)*lightX+(cy-py)*lightY)>-size*.22;
      const aspect=.58+roll('ca'+c)*.38;
      const cRot=roll('cr'+c)*Math.PI;
      ctx.save();
      ctx.translate(cx,cy);
      ctx.rotate(cRot);
      ctx.scale(1,aspect);
      // Soft far-light sunlit rim highlight
      if(inLight){
        const lip=ctx.createRadialGradient(-lightX*cr*.28,-lightY*cr*.28,cr*.45,-lightX*cr*.24,-lightY*cr*.24,cr*1.12);
        lip.addColorStop(0,'rgba(255,238,214,0)');
        lip.addColorStop(.72,'rgba(255,238,214,.18)');
        lip.addColorStop(1,'rgba(255,238,214,0)');
        disc(ctx,-lightX*cr*.22,-lightY*cr*.22,cr*1.12,lip);
      }
      // Deep shadow bowl shifted slightly toward the light (cast by near crater rim)
      const bowl=ctx.createRadialGradient(lightX*cr*.28,lightY*cr*.28,0,0,0,cr);
      bowl.addColorStop(0,'rgba(7,5,11,.62)');
      bowl.addColorStop(.62,'rgba(18,14,22,.28)');
      bowl.addColorStop(1,'rgba(18,14,22,0)');
      disc(ctx,0,0,cr,bowl);
      ctx.restore();
    }
  }

  // Soft terminator limb darkening + crisp sunlit edge catchlight.
  const term=ctx.createRadialGradient(px+lightX*size*.45,py+lightY*size*.45,size*.12,px-lightX*size*.15,py-lightY*size*.15,size*1.28);
  term.addColorStop(0,'rgba(255,244,228,.11)');
  term.addColorStop(.52,'rgba(0,0,0,0)');
  term.addColorStop(1,'rgba(4,4,8,.70)');
  ctx.fillStyle=term;
  ctx.fillRect(px-size*1.5,py-size*1.5,size*3,size*3);

  ctx.restore();
  // Subtle sunlit rim highlight on light-facing rock edge.
  if(size>=3.5){
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0][0],pts[0][1]);
    for(let j=1;j<pts.length;j++)ctx.lineTo(pts[j][0],pts[j][1]);
    ctx.closePath();
    const rimG=ctx.createLinearGradient(gx0,gy0,gx1,gy1);
    rimG.addColorStop(0,palette.rim);
    rimG.addColorStop(.38,'rgba(255,240,220,0)');
    rimG.addColorStop(1,'rgba(0,0,0,0)');
    ctx.strokeStyle=rimG;
    ctx.lineWidth=Math.max(.45,Math.min(1.2,size*.045));
    ctx.stroke();
    ctx.restore();
  }
}

// Realistic orbital wreckage pieces: torn hull plating, structural truss girders, shattered solar wings, split bulkheads, and metal shards.
function paintWreckPiece(ctx,px,py,size,key,kind){
  const roll=k=>F.random(key+'/'+k);
  const rot=roll('rot')*Math.PI*2;
  ctx.save();
  ctx.translate(px,py);
  ctx.rotate(rot);

  if(kind==='truss'){
    const len=size*(1.45+roll('len')*.75);
    const w=Math.max(1.2,size*(.28+roll('w')*.14));
    const bays=Math.max(3,Math.min(7,Math.round(len/(w*1.15))));
    const lw=Math.max(.55,w*.19);
    ctx.lineCap='butt';
    ctx.lineJoin='miter';
    // Dark shadow under-frame
    ctx.strokeStyle='#151c27';
    ctx.lineWidth=lw*1.45;
    ctx.beginPath();
    ctx.moveTo(-len*.52,-w*.5);ctx.lineTo(len*.48,-w*.5);
    ctx.moveTo(-len*.48,w*.5);ctx.lineTo(len*.54,w*.5);
    for(let b=0;b<bays;b++){
      const x0=-len*.5+b/bays*len,x1=-len*.5+(b+1)/bays*len;
      ctx.moveTo(x0,-w*.5);ctx.lineTo(x1,w*.5);
      if(b%2===0||roll('x'+b)>.35){ctx.moveTo(x0,w*.5);ctx.lineTo(x1,-w*.5);}
    }
    ctx.stroke();
    // Sunlit brushed-steel top girders
    const tg=ctx.createLinearGradient(-len*.5,-w,len*.5,w);
    tg.addColorStop(0,'#cad9e6');
    tg.addColorStop(.5,'#6f8295');
    tg.addColorStop(1,'#242e3c');
    ctx.strokeStyle=tg;
    ctx.lineWidth=lw;
    ctx.stroke();
    // Bent snapped girder tip
    ctx.beginPath();
    ctx.moveTo(len*.48,-w*.5);ctx.lineTo(len*.64,-w*.72);
    ctx.moveTo(-len*.52,-w*.5);ctx.lineTo(-len*.66,-w*.18);
    ctx.stroke();
  }else if(kind==='array'){
    const len=size*(1.35+roll('len')*.55);
    const w=size*(.56+roll('w')*.22);
    const skew=(roll('sk')-.5)*.28;
    // Jagged broken solar wing outline (engineered straight sides + ripped broken end)
    const poly=[
      [-len*.52,-w*.48],
      [len*.38,-w*.48+len*skew*.2],
      [len*.52,-w*.12+len*skew*.2],
      [len*.32,w*.08+len*skew*.2],
      [len*.46,w*.44+len*skew*.2],
      [-len*.52,w*.48]
    ];
    ctx.beginPath();
    ctx.moveTo(poly[0][0],poly[0][1]);
    for(let j=1;j<poly.length;j++)ctx.lineTo(poly[j][0],poly[j][1]);
    ctx.closePath();
    const pg=ctx.createLinearGradient(-len*.5,-w*.5,len*.5,w*.5);
    pg.addColorStop(0,'#274168');
    pg.addColorStop(.42,'#14243e');
    pg.addColorStop(.78,'#0d1729');
    pg.addColorStop(1,'#070b14');
    ctx.fillStyle=pg;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Fine metallic photovoltaic cell busbars
    const cols=Math.max(4,Math.min(10,Math.round(len/Math.max(2.6,size*.24))));
    ctx.strokeStyle='rgba(148,184,218,.34)';
    ctx.lineWidth=Math.max(.35,size*.032);
    ctx.beginPath();
    for(let c=1;c<cols;c++){
      const xx=-len*.52+c/cols*len;
      ctx.moveTo(xx,-w*.6);ctx.lineTo(xx,w*.6);
    }
    ctx.moveTo(-len*.55,0);ctx.lineTo(len*.55,0);
    ctx.stroke();
    // Missing shattered cell dark void + crisp diagonal sun reflection band
    ctx.fillStyle='rgba(5,7,12,.72)';
    ctx.fillRect(len*.08,-w*.48,len*.20,w*.44);
    const sheen=ctx.createLinearGradient(-len*.3,-w*.5,len*.2,w*.5);
    sheen.addColorStop(0,'rgba(210,235,255,0)');
    sheen.addColorStop(.48,'rgba(210,235,255,.22)');
    sheen.addColorStop(.58,'rgba(210,235,255,0)');
    ctx.fillStyle=sheen;
    ctx.fillRect(-len*.6,-w*.6,len*1.2,w*1.2);
    ctx.restore();
    // Bent metallic frame edge
    ctx.strokeStyle='#889eb0b0';
    ctx.lineWidth=Math.max(.55,size*.06);
    ctx.stroke();
  }else if(kind==='bulkhead'){
    const len=size*(1.25+roll('len')*.45);
    const w=size*(.78+roll('w')*.28);
    // Torn cylindrical/curved station hull drum with ripped open dark interior
    ctx.beginPath();
    ctx.moveTo(-len*.5,-w*.48);
    ctx.lineTo(len*.28,-w*.5);
    ctx.lineTo(len*.52,-w*.22);
    ctx.lineTo(len*.34,w*.04);
    ctx.lineTo(len*.48,w*.32);
    ctx.lineTo(len*.18,w*.5);
    ctx.lineTo(-len*.52,w*.44);
    ctx.quadraticCurveTo(-len*.64,0,-len*.5,-w*.48);
    ctx.closePath();
    const cyl=ctx.createLinearGradient(0,-w*.55,0,w*.55);
    cyl.addColorStop(0,'#cad8e4');
    cyl.addColorStop(.26,'#8d9fae');
    cyl.addColorStop(.58,'#425060');
    cyl.addColorStop(.86,'#1a222e');
    cyl.addColorStop(1,'#0b0e16');
    ctx.fillStyle=cyl;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Recessed hull rib seams & weathered industrial ochre band
    ctx.fillStyle=roll('band')<.55?'rgba(196,144,78,.42)':'rgba(122,158,186,.32)';
    ctx.fillRect(-len*.22,-w*.55,len*.18,w*1.1);
    ctx.strokeStyle='rgba(10,14,22,.65)';
    ctx.lineWidth=Math.max(.5,size*.05);
    ctx.beginPath();
    ctx.moveTo(-len*.24,-w*.6);ctx.lineTo(-len*.24,w*.6);
    ctx.moveTo(len*.08,-w*.6);ctx.lineTo(len*.08,w*.6);
    ctx.stroke();
    // Dark torn interior cavity + soot scorch around breach
    const cav=ctx.createRadialGradient(len*.36,0,size*.05,len*.32,0,size*.58);
    cav.addColorStop(0,'rgba(4,5,9,.96)');
    cav.addColorStop(.58,'rgba(12,14,20,.78)');
    cav.addColorStop(1,'rgba(12,14,20,0)');
    ctx.fillStyle=cav;
    ctx.fillRect(-len*.1,-w*.6,len*.8,w*1.2);
    ctx.restore();
    // Dangling broken conduits/cables from the ripped bulkhead opening
    ctx.strokeStyle='#6e8192a8';
    ctx.lineWidth=Math.max(.45,size*.045);
    ctx.beginPath();
    ctx.moveTo(len*.34,-w*.12);ctx.quadraticCurveTo(len*.58,-w*.28,len*.72,-w*.04);
    ctx.moveTo(len*.30,w*.18);ctx.quadraticCurveTo(len*.56,w*.34,len*.68,w*.42);
    ctx.stroke();
    // Subtle dying internal amber spark deep inside torn bulkhead (rare, tiny, never a giant glow blob)
    if(roll('ember')<.42){
      glow(ctx,len*.26,w*.02,size*.42,'rgba(255,168,92,.48)');
      disc(ctx,len*.26,w*.02,Math.max(.6,size*.06),'#ffe3b8');
    }
  }else if(kind==='hull'){
    // Torn armor plating: straight engineered edges on one side, jagged ripped edges on the other.
    const w=size*(1.1+roll('w')*.55),h=size*(.62+roll('h')*.44);
    const poly=[
      [-w*.5,-h*.46],
      [w*.42,-h*.48],
      [w*.54,-h*.14],
      [w*.36,h*.12],
      [w*.48,h*.44],
      [w*.05,h*.52],
      [-w*.22,h*.36],
      [-w*.52,h*.46]
    ];
    ctx.beginPath();
    ctx.moveTo(poly[0][0],poly[0][1]);
    for(let j=1;j<poly.length;j++)ctx.lineTo(poly[j][0],poly[j][1]);
    ctx.closePath();
    const hg=ctx.createLinearGradient(-w*.5,-h*.5,w*.5,h*.5);
    hg.addColorStop(0,roll('tone')<.28?'#c7b89c':'#c4d3df');
    hg.addColorStop(.45,'#5e6f81');
    hg.addColorStop(.82,'#222b38');
    hg.addColorStop(1,'#0d111a');
    ctx.fillStyle=hg;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Panel seam + heat scorch along the ripped edge
    ctx.strokeStyle='rgba(12,16,24,.6)';
    ctx.lineWidth=Math.max(.4,size*.045);
    ctx.beginPath();
    ctx.moveTo(-w*.55,-h*.04);ctx.lineTo(w*.55,-h*.04);
    ctx.moveTo(-w*.06,-h*.55);ctx.lineTo(-w*.06,h*.55);
    ctx.stroke();
    const scorch=ctx.createRadialGradient(w*.42,h*.1,0,w*.38,h*.08,size*.75);
    scorch.addColorStop(0,'rgba(7,8,12,.85)');
    scorch.addColorStop(1,'rgba(7,8,12,0)');
    ctx.fillStyle=scorch;
    ctx.fillRect(-w*.6,-h*.6,w*1.2,h*1.2);
    ctx.restore();
    // Crisp sunlit sheared metal bevel along top edge
    ctx.strokeStyle='rgba(218,236,248,.45)';
    ctx.lineWidth=Math.max(.45,size*.045);
    ctx.beginPath();
    ctx.moveTo(poly[0][0],poly[0][1]);ctx.lineTo(poly[1][0],poly[1][1]);
    ctx.stroke();
  }else{
    // Smaller jagged alloy / thermal-foil shard
    const foil=roll('foil')<.18;
    const pts=Array.from({length:5},(_,j)=>{
      const a=j/5*Math.PI*2+(roll('sa'+j)-.5)*.45;
      const rad=size*(.48+roll('sr'+j)*.62);
      return [Math.cos(a)*rad,Math.sin(a)*rad*(.45+roll('sy')*.45)];
    });
    ctx.beginPath();
    ctx.moveTo(pts[0][0],pts[0][1]);
    for(let j=1;j<pts.length;j++)ctx.lineTo(pts[j][0],pts[j][1]);
    ctx.closePath();
    const sg=ctx.createLinearGradient(-size,-size,size,size);
    if(foil){
      sg.addColorStop(0,'#f0d08a');sg.addColorStop(.5,'#9e7a3b');sg.addColorStop(1,'#292012');
    }else{
      sg.addColorStop(0,'#c6d6e4');sg.addColorStop(.48,'#566678');sg.addColorStop(1,'#141a24');
    }
    ctx.fillStyle=sg;
    ctx.fill();
  }
  ctx.restore();
}

function renderProtoBeltLayer(ctx,cx,cy,r,key,rich){
  const roll=tag=>F.random(key+'/protobelt/'+tag);
  const gauss=tag=>(roll(tag+'1')+roll(tag+'2')+roll(tag+'3'))/1.5-1;
  ctx.save();
  ctx.translate(cx,cy);
  ctx.rotate((roll('angle')-.5)*.92);

  // Broad 3D perspective orbital stream with smooth Gaussian density tapering at both ends (zero chopped C-arc!).
  const streamPt=(t,radOff,zOff=0)=>{
    const a=t*1.32;
    const rad=r*(1.04+radOff);
    return [Math.sin(a)*rad*1.34, (Math.cos(a)-.74)*rad*.56+radOff*r*.46+zOff*r*.34];
  };

  // Layer 1: Broad wispy protoplanetary silicate & carbonaceous dust lanes weaving through the belt.
  const dustPuffs=rich?42:16;
  for(let i=0;i<dustPuffs;i++){
    const t=gauss('dt'+i)*.90;
    const ro=gauss('dr'+i)*.38;
    const [px,py]=streamPt(t,ro,gauss('dz'+i)*.25);
    const fade=Math.exp(-t*t*1.75);
    const rad=r*(.22+roll('ds'+i)*.38);
    ctx.save();
    ctx.translate(px,py);
    ctx.rotate(-t*.48);
    ctx.scale(1.75,.48);
    const col=i%3===0?'184,150,118':i%3===1?'122,102,96':'148,124,104';
    const a=(.024+roll('da'+i)*.048)*fade;
    const dg=ctx.createRadialGradient(0,0,0,0,0,rad);
    dg.addColorStop(0,`rgba(${col},${a.toFixed(4)})`);
    dg.addColorStop(.55,`rgba(${col},${(a*.40).toFixed(4)})`);
    dg.addColorStop(1,`rgba(${col},0)`);
    disc(ctx,0,0,rad,dg);
    ctx.restore();
  }

  // Layer 2: Fine regolith dust grains & sunlit micro-pebbles spanning the full belt width.
  const gritCount=rich?920:210;
  for(let i=0;i<gritCount;i++){
    const t=gauss('gt'+i)*1.02;
    const ro=gauss('gr'+i)*.54;
    const [px,py]=streamPt(t,ro,gauss('gz'+i)*.42);
    const fade=Math.exp(-t*t*1.25);
    if(roll('gk'+i)>fade*1.15)continue;
    const sz=Math.max(.35,r*(.0026+roll('gs'+i)**4*.012));
    const lit=roll('gl'+i);
    ctx.globalAlpha=(.15+lit*.60)*Math.min(1,fade*1.25);
    disc(ctx,px,py,sz,lit>.65?'#ecd6bc':lit>.30?'#a69282':'#6a5f61');
  }
  ctx.globalAlpha=1;

  // Spectral asteroid palettes: S-type stony, C-type dark carbonaceous, M-type iron-nickel, dusty reddish silicate.
  const rockPalettes=[
    {hi:'#dcc1a1',mid:'#967d69',dark:'#4b3e3c',facetHi:'rgba(246,224,198,.22)',rim:'rgba(255,238,214,.32)'},
    {hi:'#948c89',mid:'#5d5657',dark:'#2d292e',facetHi:'rgba(186,178,176,.18)',rim:'rgba(218,212,214,.26)'},
    {hi:'#bcc4ce',mid:'#767f8b',dark:'#39404b',facetHi:'rgba(220,232,244,.22)',rim:'rgba(235,244,255,.34)'},
    {hi:'#caa182',mid:'#866355',dark:'#443130',facetHi:'rgba(240,204,178,.20)',rim:'rgba(255,222,196,.30)'},
  ];

  // Build depth-sorted asteroid roster (wide 3D scatter + power-law boulders + 3 hero proto-planetesimals).
  const count=rich?78:30;
  const rocks=[];
  for(let i=0;i<count;i++){
    const hero=rich&&i<3;
    const outlier=!hero&&i<15;
    const t=hero?((i-1)*.44+(roll('ht'+i)-.5)*.22):(gauss('rt'+i)*(outlier?1.02:.92));
    const ro=hero?(gauss('hr'+i)*.22):(gauss('rr'+i)*(outlier?.66:.46));
    const zo=hero?(gauss('hz'+i)*.18):(gauss('rz'+i)*(outlier?.62:.34));
    const [px,py]=streamPt(t,ro,zo);
    const depth=roll('dep'+i);
    const size=hero?r*(.098+roll('hs'+i)*.068):r*(.011+roll('rs'+i)**2.5*.076)*(.70+.45*depth);
    const pal=rockPalettes[Math.floor(roll('pal'+i)*rockPalettes.length)];
    rocks.push({px,py,size,depth:hero?.76+i*.06:depth,pal,key:key+'/rock/'+i,hero});
  }
  rocks.sort((a,b)=>a.depth-b.depth);

  // Far-side rocks -> subtle mid-stream dust veil -> near-side crisp sunlit rocks & hero planetoids.
  let dustPass=false;
  for(const rock of rocks){
    if(!dustPass&&rock.depth>.48){
      dustPass=true;
      ctx.save();
      ctx.scale(1.75,.42);
      const veil=ctx.createRadialGradient(0,r*.15,r*.08,0,r*.15,r*1.05);
      veil.addColorStop(0,'rgba(176,146,118,.072)');
      veil.addColorStop(.58,'rgba(120,98,84,.030)');
      veil.addColorStop(1,'rgba(120,98,84,0)');
      disc(ctx,0,r*.15,r*1.05,veil);
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha=.66+.34*rock.depth;
    paintAsteroidRock(ctx,rock.px,rock.py,rock.size,rock.key,rock.pal);
    // Tiny co-orbiting regolith moonlets around hero proto-planetoids
    if(rock.hero){
      for(let m=0;m<5;m++){
        const ma=F.random(rock.key+'/ma'+m)*Math.PI*2;
        const md=rock.size*(1.28+F.random(rock.key+'/md'+m)*1.25);
        const ms=Math.max(.75,rock.size*(.09+F.random(rock.key+'/ms'+m)*.13));
        paintAsteroidRock(ctx,rock.px+Math.cos(ma)*md,rock.py+Math.sin(ma)*md*.72,ms,rock.key+'/m'+m,rock.pal);
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

function renderDebrisFieldLayer(ctx,cx,cy,r,key,rich){
  const roll=tag=>F.random(key+'/debris/'+tag);
  const gauss=tag=>(roll(tag+'1')+roll(tag+'2')+roll(tag+'3'))/1.5-1;
  ctx.save();
  ctx.translate(cx,cy);
  ctx.rotate((roll('angle')-.5)*1.05);

  // 2–3 natural breakup sub-clusters so the debris reads like fractured sections of a vessel/station drifting apart.
  const hubs=[
    [-r*.54,(roll('h0y')-.5)*r*.28],
    [r*.04,(roll('h1y')-.5)*r*.22],
    [r*.58,(roll('h2y')-.5)*r*.30],
  ];

  // Layer 1: Faint sheared cryo-vapor & soot drift pockets around the breakup clusters.
  const mistCount=rich?24:10;
  for(let i=0;i<mistCount;i++){
    const hub=hubs[i%hubs.length];
    const mx=hub[0]+gauss('mx'+i)*r*.62;
    const my=hub[1]+gauss('my'+i)*r*.38+mx*.08;
    const rad=r*(.20+roll('ms'+i)*.32);
    const a=.020+roll('ma'+i)*.038;
    const col=i%2?'114,142,168':'78,94,114';
    const mg=ctx.createRadialGradient(mx,my,0,mx,my,rad);
    mg.addColorStop(0,`rgba(${col},${a.toFixed(4)})`);
    mg.addColorStop(.55,`rgba(${col},${(a*.35).toFixed(4)})`);
    mg.addColorStop(1,`rgba(${col},0)`);
    disc(ctx,mx,my,rad,mg);
  }

  // Layer 2: Shimmering micro-shrapnel, paint flakes & gold thermal-foil specks.
  const speckCount=rich?680:160;
  for(let i=0;i<speckCount;i++){
    const hub=hubs[i%hubs.length];
    const sx=hub[0]+gauss('sx'+i)*r*.86;
    const sy=hub[1]+gauss('sy'+i)*r*.48+sx*.08;
    const sz=Math.max(.35,r*(.0024+roll('ss'+i)**4*.011));
    const t=roll('sc'+i);
    ctx.globalAlpha=.18+roll('sa'+i)*.66;
    disc(ctx,sx,sy,sz,t<.14?'#e2bf76':t<.45?'#d8e6f4':t<.78?'#8094a8':'#495360');
  }
  ctx.globalAlpha=1;

  // Layer 3: Depth-sorted diverse spacecraft/station wreckage archetypes grouped naturally around breakup hubs.
  const count=rich?48:22;
  const pieces=[];
  for(let i=0;i<count;i++){
    const hero=rich&&i<5;
    const hub=hubs[i%hubs.length];
    const px=hero?(hub[0]+(roll('hx'+i)-.5)*r*.34):(hub[0]+gauss('wx'+i)*r*.78);
    const py=hero?(hub[1]+(roll('hy'+i)-.5)*r*.28):(hub[1]+gauss('wy'+i)*r*.46+px*.08);
    const depth=hero?.72+i*.055:roll('wd'+i);
    const size=hero?r*(.11+roll('hs'+i)*.07):r*(.018+roll('ws'+i)**2.2*.092)*(.70+.45*depth);
    let kind;
    if(hero){
      kind=['bulkhead','array','truss','hull','bulkhead'][i%5];
    }else{
      const kRoll=roll('wk'+i);
      kind=size<r*.038?'shard':kRoll<.30?'hull':kRoll<.56?'truss':kRoll<.76?'array':kRoll<.88?'bulkhead':'shard';
    }
    pieces.push({px,py,size,depth,kind,key:key+'/wreck/'+i,glint:roll('gl'+i)<.12&&size>r*.04});
  }
  pieces.sort((a,b)=>a.depth-b.depth);

  for(const p of pieces){
    ctx.save();
    ctx.globalAlpha=.62+.38*p.depth;
    paintWreckPiece(ctx,p.px,p.py,p.size,p.key,p.kind);
    // Subtle crisp sunlight glint on occasional sunlit metallic corners.
    if(rich&&p.glint){
      const gx=p.px-p.size*.22,gy=p.py-p.size*.22,arm=Math.max(1.8,p.size*.34);
      glow(ctx,gx,gy,arm*.9,'rgba(220,240,255,.28)');
      ctx.strokeStyle='rgba(240,248,255,.58)';
      ctx.lineWidth=.55;
      ctx.beginPath();
      ctx.moveTo(gx-arm,gy);ctx.lineTo(gx+arm,gy);
      ctx.moveTo(gx,gy-arm);ctx.lineTo(gx,gy+arm);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

function paintOrbitalFragments(ctx,x,y,r,type,key,time=0,pose=null){
  const belt=type==='Asteroid / Proto-belt';
  if(SpaceModels[belt?'belt':'wreck'](ctx,x,y,r,key,time,pose))return;
  // Reuse the detailed wreckage and rock sprites at a readable scale.
  if(r<22){
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(r/32,r/32);
    paintOrbitalFragments(ctx,0,0,32,type,key);
    ctx.restore();
    return;
  }
  const transform=ctx.getTransform();
  const scale=Math.min(2,Math.max(1,Math.hypot(transform.a,transform.b)||1));
  const rBucket=Math.round(r*2)/2;
  const cacheKey=[type,key,rBucket,Math.round(scale*2)].join('/');
  let entry=fragmentFieldCache.get(cacheKey);
  if(!entry){
    const padX=Math.ceil(r*2.05),padY=Math.ceil(r*1.28);
    const c=document.createElement('canvas');
    c.width=Math.max(1,Math.ceil(padX*2*scale));
    c.height=Math.max(1,Math.ceil(padY*2*scale));
    const g=c.getContext('2d');
    g.scale(scale,scale);
    const rich=r>=22;
    if(belt)renderProtoBeltLayer(g,padX,padY,r,key,rich);
    else renderDebrisFieldLayer(g,padX,padY,r,key,rich);
    entry={canvas:c,padX,padY};
    if(fragmentFieldCache.size>=18)fragmentFieldCache.delete(fragmentFieldCache.keys().next().value);
    fragmentFieldCache.set(cacheKey,entry);
  }
  ctx.drawImage(entry.canvas,x-entry.padX,y-entry.padY,entry.padX*2,entry.padY*2);
}

const oceanPalettes=[
  {name:'Blue ocean world',dark:[5,20,52],light:[37,96,157]},
  {name:'Green algae ocean world',dark:[7,39,34],light:[64,135,79]},
  {name:'Red algae ocean world',dark:[55,11,32],light:[169,67,62]},
  {name:'Purple pigment ocean world',dark:[28,13,61],light:[124,67,169]},
];
function showcaseBodyIndex(key,name){
  const designation=key.split('/').at(-1);
  if(!designation.startsWith(name+' '))return -1;
  return ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV'].indexOf(designation.slice(name.length+1));
}

function oceanPalette(key){
  const variant=showcaseBodyIndex(key,'Pelagic Quartet');
  if(variant>=0)return oceanPalettes[variant];
  const roll=F.random(key+'/ocean-color');
  return oceanPalettes[roll<.55?0:roll<.70?1:roll<.85?2:3];
}
const isOceanArt=type=>['Ocean world','Earthlike world','Ammonia ocean world','Ammonia terrestrial world'].includes(type);
const oceanDisplayType=(type,key)=>type==='Ocean world'?oceanPalette(key).name:type;
const rollAmmoniaTone=key=>F.random(key+'/ammonia-tone')<.36;
function oceanCloudCoverage(key){
  if(showcaseBodyIndex(key,'Pelagic Quartet')===0)return 0;
  const roll=F.random(key+'/ocean-coverage');
  return roll<.12?0:roll>.9?.91+(roll-.9)*.8:(roll-.12)/.78*.86;
}
const terrainTextures=new Map();
function terrainImpactRelief(key,seed){
  const clamp=value=>Math.max(0,Math.min(1,value));
  const smooth=t=>t*t*(3-2*t);
  const roll=tag=>F.random(key+'/impact-v2/'+tag);
  const fields=Array.from({length:64},(_,i)=>({
    x:(roll(i+'x')*2-1)*1.48,y:(roll(i+'y')*2-1)*.92,
    size:.024+roll(i+'radius')**2*.19,age:roll(i+'age'),phase:roll(i+'shape')*6.28,aspect:.78+roll(i+'shape2')*.38
  }));
  function height(u,v){
    let h=0;
    for(const crater of fields){
      const x=(u-crater.x)/crater.size,y=(v-crater.y)/(crater.size*crater.aspect);
      const radial=x*x+y*y;
      if(radial>2.65)continue;
      const angle=Math.atan2(y,x);
      const rim=1+.09*Math.sin(angle*3+crater.phase)+.07*Math.cos(angle*5-crater.phase)+.045*Math.sin(angle*8);
      const distance=Math.sqrt(radial)/rim;
      if(distance>1.3)continue;
      const basin=-smooth(clamp((1.02-distance)/.63))*(.20+.22*crater.age);
      const width=.20-crater.age*.08;
      const raised=Math.exp(-((distance-.93)**2)/(width**2))*(.035+crater.age*.047);
      const erosion=nebulaNoise(u*35+crater.phase,v*37,seed)*.6+.4;
      h+=(basin+raised)*crater.size*erosion;
    }
    return h;
  }
  return (u,v,x,y,z)=>{
    const step=.004;
    const slope=(height(u+step,v)+height(u,v+step)-height(u-step,v)-height(u,v-step))/(4*step);
    const lit=clamp(.65-x*.35-y*.35);
    return Math.max(-.11,Math.min(.10,slope*.16))*(.34+.66*lit)*Math.sqrt(z);
  };
}

function orbitalTerrainTexture(type,key,opts){
  const baseKey=type+'/'+key;
  const noClouds=!!opts?.noClouds;
  const atlas=!!opts?.atlas;
  const cacheKey=atlas?baseKey+'/globe':noClouds?baseKey+'/surface':baseKey;
  if(terrainTextures.has(cacheKey))return terrainTextures.get(cacheKey);
  const resolution=type==='Volcanic / Magma'?400:type==='Desert'?304:
    ['Ice world','Toxic / Greenhouse'].includes(type)||isOceanArt(type)?224:112, tile=document.createElement('canvas');
  const size=atlas?Math.max(96,Math.round(resolution*.71)):resolution;
  const width=atlas?Math.round(size*2.2):size;
  tile.width=width;tile.height=size;
  const ctx=tile.getContext('2d'),image=ctx.createImageData(width,size);
  const seed=Math.floor(F.random(baseKey+'/terrain')*0xffffffff);
  const colors={
    Rocky:[[64,37,43],[225,169,116]], 'Iron world':[[38,43,53],[210,222,228]],
    'Ice world':[[21,61,103],[217,247,255]], Desert:[[111,56,40],[255,207,129]],
    'Ocean world':[[5,20,52],[37,96,157]], 'Ammonia ocean world':[[13,29,26],[80,118,51]], 'Earthlike world':[[5,20,52],[37,96,157]],
    'Ammonia terrestrial world':[[13,29,26],[80,118,51]], 'Toxic / Greenhouse':[[36,59,46],[212,224,124]],
    'Volcanic / Magma':[[21,16,27],[255,151,48]], 'Anomalous / Ruin':[[54,31,96],[181,155,227]],
  };
  if(!colors[type])return null;
  const ocean=isOceanArt(type), ammonia=type.startsWith('Ammonia');
  const continents=type==='Earthlike world'||type==='Ammonia terrestrial world';
  const volcanoes=type==='Volcanic / Magma'?Array.from({length:3+Math.floor(F.random(baseKey+'/volcano-count')*4)},(_,i)=>({
    x:(F.random(baseKey+i+'/volcano-x')-.5)*1.48,
    y:(F.random(baseKey+i+'/volcano-y')-.5)*1.35,
    size:.012+F.random(baseKey+i+'/volcano-size')*.028,
    aspect:.47+F.random(baseKey+i+'/vent-aspect')*.38,
    orientation:F.random(baseKey+i+'/vent-orientation')*Math.PI*2,
  })):[];
  const lavaFlows=volcanoes.flatMap((crater,index)=>Array.from({length:1+Math.floor(F.random(baseKey+index+'/spring-count')*3)},(_,branch)=>({
    ...crater,angle:F.random(baseKey+index+'/flow-angle')*Math.PI*2+branch*2.1,
    index,
    width:.012+F.random(baseKey+index+'/'+branch+'/flow-width')*.030,
    length:.33+F.random(baseKey+index+'/'+branch+'/flow-length')*.52,
    curve:.10+(F.random(baseKey+index+'/'+branch+'/flow-curve')-.5)*.24,
  })));
  // Don't evaluate trigonometry and noise for every volcano on every texel.
  // The cutoffs below are beyond the sub-pixel tails of the heat curves.
  for(const vent of volcanoes){vent.cos=Math.cos(vent.orientation);vent.sin=Math.sin(vent.orientation);}
  for(const flow of lavaFlows){flow.cos=Math.cos(flow.angle);flow.sin=Math.sin(flow.angle);}
  const lavaPools=lavaFlows.filter((flow,i)=>flow.index%2===0&&lavaFlows[i-1]?.index!==flow.index).map(flow=>{
    const roll=tag=>F.random(baseKey+'/lava-pool/'+flow.index+'/'+tag);
    const angle=flow.angle+(roll('angle')-.5)*1.3;
    const distance=.07+roll('distance')*.085;
    return {
      x:flow.x+Math.cos(flow.angle)*distance,y:flow.y+Math.sin(flow.angle)*distance,
      cos:Math.cos(angle),sin:Math.sin(angle),
      radius:.095+roll('size')*.065,aspect:.48+roll('shape')*.32, phase:roll('edge')*Math.PI*2,
    };
  });
  const palette=type==='Ocean world'?oceanPalette(key):null;
  const magma=showcaseBodyIndex(key,'Cinder Crucible');
  const redMagma=magma===2;
  const impactRelief=['Rocky','Iron world'].includes(type)?terrainImpactRelief(key,seed):null;
  const toxic=showcaseBodyIndex(key,'Caustic Garden');
  const dunes=showcaseBodyIndex(key,'Dune Meridian');
  const showcasePalette=magma>=0?[
    [[24,14,24],[255,115,31]],[[24,18,24],[255,202,99]],
    [[34,11,30],[239,76,103]],[[43,22,18],[255,190,133]]
  ][magma]:toxic>=0?[
    [[25,40,25],[209,218,87]],[[20,42,37],[98,185,148]],
    [[53,34,32],[225,153,67]],[[31,23,52],[181,147,205]]
  ][toxic]:dunes>=0?[
    [[111,56,40],[255,207,129]],[[131,57,38],[230,156,98]],
    [[111,88,65],[234,218,176]],[[82,68,71],[188,155,134]]
  ][dunes]:null;
  const brownAmmonia=ammonia&&rollAmmoniaTone(key);
  const [dark,light]=palette?[palette.dark,palette.light]:brownAmmonia?[[35,22,17],[133,93,53]]:showcasePalette??colors[type];
  const coverage=ocean&&!noClouds?oceanCloudCoverage(key):0;
  const roll=tag=>F.random(baseKey+'/weather/'+tag);
  const desert=type==='Desert';
  const caps=ocean?[.64+roll('north-cap')*.29,.65+roll('south-cap')*.28]
    :desert?[.73+roll('north-cap')*.16,.74+roll('south-cap')*.16]:null;
  const dustStorms=Array.from({length:desert&&!noClouds?(roll('dust-storms')<.23?2:roll('dust-storms')<.77?1:0):0},(_,i)=>({
    x:(roll(i+'/dust-x')-.5)*.98,
    y:(i===0?1:-1)*(.09+roll(i+'/dust-y')*.43),
    size:.18+roll(i+'/dust-size')*.25,
    turn:roll(i+'/dust-turn')*Math.PI*2,
  }));
  const toxicAtmosphere=type==='Toxic / Greenhouse';
  const stormCount=noClouds?0:toxicAtmosphere?(roll('storms')<.34?2:1)
    :coverage>.18?(roll('storms')<.24?2:roll('storms')<.83?1:0):0;
  const storms=Array.from({length:stormCount},(_,i)=>({
    x:(roll(i+'/longitude')-.5)*.8,
    y:(i===0?1:-1)*(.13+roll(i+'/latitude')*.32),
    radius:.17+roll(i+'/size')*.16,
    phase:roll(i+'/phase')*Math.PI*2,
    skew:roll(i+'/skew')*.52+.38,
    stretch:.78+roll(i+'/stretch')*.36,
  }));
  for(let j=0;j<size;j++)for(let i=0;i<width;i++){
    const x=(i+.5)*2/size-width/size,y=(j+.5)*2/size-1;
    const z=atlas?1:Math.sqrt(Math.max(0,1-x*x-y*y));
    const u=atlas?x:Math.atan2(x,z)/1.57,v=atlas?y:Math.asin(y)/1.57;
    const base=nebulaNoise(u*4,v*4,seed),medium=nebulaNoise(u*11+base*2,v*11,seed);
    const detail=nebulaNoise(u*38,v*38,seed);
    let value=.28+base*.49+medium*.16;
    let ice=0, cloud=0, land=0, ground=0, dust=0, ash=0, redBasin=0;
    if(type==='Rocky'||type==='Iron world'){
      const ridge=1-Math.abs(2*medium-1);
      const blend=Math.max(0,Math.min(1,(base-.43)/.23));
      if(type==='Iron world'){
        const fold=v+Math.sin(u*2.7+base*.45)*.15;
        const luster=nebulaNoise(u*2.6,fold*5.1,seed);
        value=.29+base*.17+luster*luster*.19+medium*.038;
      }else value=.23+base*.44+Math.max(0,ridge-.43)*.23*blend+detail*.07;
    }else if(type==='Ice world'){
      const flow=nebulaNoise(u*2.7+6,v*2.4-3,seed)-.5;
      const sweep=v*.72+u*.36+flow*.53;
      const streak=nebulaNoise(u*2.4+sweep*3,sweep*14,seed);
      const veil=nebulaNoise(u*3.2-flow,v*3.2+flow,seed);
      const frost=streak*streak*(.32+.68*veil);
      value=.48+base*.16+veil*.17+frost*.18+medium*.035;
    }else if(type==='Desert'){
      const wind=nebulaNoise(u*1.6,v*2.7,seed);
      value=.55+wind*.14+base*.055+medium*.035;
      const swept=v+Math.sin(u*3.1+wind*.55)*.17;
      const seam=nebulaNoise(u*2.9,swept*8.6,seed);
      value-=Math.max(0,seam-.54)**2*.18;
      const field=nebulaNoise(u*5.7+medium,v*7.2,seed);
      const envelope=Math.min(1,Math.max(0,(field-.48)*5.5))**1.5;
      const heading=u*.28+v*.93+(wind-.5)*.24;
      const slope=Math.sin(heading*134+(medium-.5)*2.1);
      const relief=Math.sign(slope)*Math.abs(slope)**1.7;
      value+=envelope*(relief*.085+(detail-.5)*.042);
      const capEdge=caps[v<0?0:1]+(nebulaNoise(u*8,v*6,seed)-.5)*.10;
      ice=Math.max(0,Math.min(.88,(Math.abs(v)-capEdge)*15));
      if(!noClouds){
        const cirrus=nebulaNoise(u*4+wind,v*11+medium,seed);
        cloud=Math.max(0,cirrus-.56)*.19;
        for(const storm of dustStorms){
          const dx=(u-storm.x)/storm.size,dy=(v-storm.y)/(storm.size*.59);
          const distance=Math.hypot(dx,dy);
          if(distance>1.5)continue;
          const swirl=Math.atan2(dy,dx)+distance*4.4+storm.turn+medium;
          const plume=.48+.31*Math.cos(swirl)+.17*detail;
          dust=Math.max(dust,plume*Math.max(0,1-distance/1.5)**1.45*.72);
        }
      }
    }else if(ocean){
      value=.21+base*.30+medium*.09;
      if(continents){
        const coast=nebulaNoise(u*3.1+medium*.24,v*3.8,seed)*.72+base*.19+medium*.09;
        land=Math.max(0,Math.min(1,(coast-.48)*14));
        ground=Math.min(1,Math.max(0,(medium*.5+base*.6-.33)*1.5));
      }
      const capEdge=caps[v<0?0:1]+(nebulaNoise(u*8,v*5,seed)-.5)*.12;
      ice=Math.max(0,Math.min(1,(Math.abs(v)-capEdge)*23));
      if(coverage>0){
        let wx=u,wy=v,stormCloud=0,eyeMask=1;
        for(const storm of storms){
          const dx=(wx-storm.x)/storm.radius,dy=(wy-storm.y)/(storm.radius*storm.stretch);
          const radius=Math.hypot(dx,dy);
          if(radius>2.65)continue;
          const direction=storm.y>0?1:-1;
          const angle=Math.atan2(dy,dx);
          const influence=Math.max(0,1-radius/2.65);
          const twist=direction*influence*influence*(2.9+storm.skew);
          wx=storm.x+radius*Math.cos(angle+twist)*storm.radius;
          wy=storm.y+radius*Math.sin(angle+twist)*storm.radius*storm.stretch;
          if(radius>1.45)continue;
          const turbulence=nebulaNoise(dx*3.1+storm.phase,dy*3.1,seed);
          const curl=angle*direction-radius*(5.8+storm.skew)+storm.phase
            +storm.skew*Math.sin(angle+radius*3)+(turbulence-.5)*.8;
          const arm=Math.max(0,.40+.43*Math.cos(curl*2)+.18*Math.cos(curl+.7)+.22*turbulence)**2.4;
          const envelope=Math.min(1,Math.max(0,(1.39-radius)/.65));
          const eye=Math.min(1,radius/.15);
          eyeMask=Math.min(eyeMask,eye);
          stormCloud=Math.max(stormCloud,arm*envelope*eye*.88);
        }
        const drift=nebulaNoise(wx*4,wy*4,seed), texture=nebulaNoise(wx*11+drift*2,wy*11,seed);
        const belt=nebulaNoise(wx*4+texture*.7,wy*8+drift*2,seed);
        const filaments=nebulaNoise(wx*38,wy*38,seed);
        const density=belt*.57+texture*.28+filaments*.15;
        const cover=coverage>.90?.79+.20*density:Math.max(0,Math.min(.86,(density-(.77-.54*coverage))*3.3));
        cloud=Math.min(.99,Math.max(stormCloud,cover)*eyeMask);
      }
    }else if(type==='Ammonia terrestrial world'){
      const frost=nebulaNoise(u*4.5-medium,v*6+base,seed);
      value=.18+base*.24+Math.max(0,frost-.30)*.83+medium*.09;
    }else if(type==='Toxic / Greenhouse'){
      if(noClouds){
        const ridge=1-Math.abs(2*medium-1);
        value=.22+base*.44+Math.max(0,ridge-.42)*.22+detail*.08;
      }else{
        let windX=u,windY=v,vortex=0;
        for(const storm of storms){
          const dx=(windX-storm.x)/storm.radius,dy=(windY-storm.y)/(storm.radius*storm.stretch);
          const radial=Math.hypot(dx,dy);
          if(radial>=2.6)continue;
          const direction=storm.y>0?1:-1;
          const bearing=Math.atan2(dy,dx);
          const influence=1-radial/2.6;
          const rotation=direction*influence*influence*3.1;
          windX=storm.x+radial*Math.cos(bearing+rotation)*storm.radius;
          windY=storm.y+radial*Math.sin(bearing+rotation)*storm.radius*storm.stretch;
          const coil=bearing*direction-radial*4.8+storm.phase+.46*Math.sin(bearing+.6);
          const arms=Math.max(0,.37+.54*Math.cos(coil*2)+.18*Math.cos(coil))**1.8;
          const envelope=Math.min(1,Math.max(0,(1.48-radial)/.66));
          const eye=Math.min(1,radial/.21);
          vortex=Math.max(vortex,arms*envelope*eye);
        }
        const haze=nebulaNoise(windX*3.2,windY*3.8,seed);
        const veil=nebulaNoise(windX*7+haze*1.6,windY*10,seed);
        const swell=Math.sin(windY*15+haze*8+Math.sin(windX*6)*2)*.5+.5;
        const highDeck=nebulaNoise(windX*3.5+haze*.72,windY*6.9+veil*.41,seed+7);
        const cover=Math.min(.74,Math.max(0,(highDeck-.36)*1.46));
        value=.20+swell*.30+veil*.19+vortex*.34;
        value+=(.44+.30*highDeck-value)*cover;
      }
    }else if(type==='Volcanic / Magma'){
      let lava=0;
      let flowNoise;
      for(const stream of lavaFlows){
        const dx=u-stream.x,dy=v-stream.y;
        const along=dx*stream.cos+dy*stream.sin,across=dy*stream.cos-dx*stream.sin;
        if(along<=-.07||along>2*stream.length||Math.abs(across)>Math.abs(stream.curve)+.02+11*stream.width)continue;
        const bend=Math.sin(along*4.6)*stream.curve+Math.sin(along*9)*.020;
        const progress=Math.max(0,along)/stream.length;
        const width=stream.width*(.78+.34*Math.sin(along*7+.7));
        if(Math.abs(across-bend)>9*width)continue;
        const heat=Math.exp(-((along/stream.length)**4))*Math.min(1,Math.max(0,(along+.07)/.085));
        const channel=Math.exp(-(((across-bend)/width)**2));
        const fringe=Math.exp(-(((across-bend)/(width*2.6))**2));
        flowNoise??=nebulaNoise(u*19,v*19,seed);
        const flicker=.54+.25*Math.sin(along*19+stream.angle)+.19*flowNoise;
        lava=Math.max(lava,heat*Math.max(0,1-progress*.29)*flicker*(.43*channel+.12*fringe));
      }
      for(const crater of volcanoes){
        const dx=u-crater.x,dy=v-crater.y;
        if(dx*dx+dy*dy>36*crater.size*crater.size)continue;
        const vx=dx*crater.cos+dy*crater.sin,vy=(dy*crater.cos-dx*crater.sin)/crater.aspect;
        const theta=Math.atan2(vy,vx);
        const edge=crater.size*(.84+.18*Math.sin(theta*3+crater.orientation)+.11*Math.cos(theta*5));
        const vent=Math.exp(-((Math.hypot(vx,vy)/edge)**1.65));
        lava=Math.max(lava,vent*.74);
      }
      for(const pool of lavaPools){
        const dx=u-pool.x,dy=v-pool.y;
        if(dx*dx+dy*dy>(pool.radius*(redMagma?2.45:1.8))**2)continue;
        const px=dx*pool.cos+dy*pool.sin,py=(dy*pool.cos-dx*pool.sin)/pool.aspect;
        const angle=Math.atan2(py,px);
        const shape=redMagma?Math.max(.38,1+.43*Math.sin(angle*2+pool.phase)+.30*Math.sin(angle*3-pool.phase)+
          .18*Math.cos(angle*5+pool.phase)+.10*Math.cos(angle*7)):
          1+.24*Math.sin(angle*3+pool.phase)+.15*Math.sin(angle*5-pool.phase);
        const turbulence=nebulaNoise(u*34,v*34,seed);
        const edge=Math.hypot(px,py)/(pool.radius*shape)+(turbulence-.5)*.52+(detail-.5)*.28;
        const melt=Math.max(0,Math.min(1,(1.14-edge)*1.65));
        const crust=.34+turbulence*.42+detail*.24;
        if(redMagma){
          const brokenEdge=Math.max(0,1-Math.abs(edge-.84)/.57)**2;
          const crusted=Math.min(1,Math.max(0,(medium-.29)*1.8));
          redBasin=Math.max(redBasin,melt*.8);
          lava=Math.max(lava,brokenEdge*(.19+crusted*.39)*(.65+.35*turbulence)+melt*.19*crusted);
        }else lava=Math.max(lava,melt*crust*.82);
      }
      const intensity=magma>=0?[.83,1.15,.85,1.35][magma]:1;
      if(!noClouds){
        const plume=nebulaNoise(u*3.4+base*.9,v*4.8+medium*.6,seed);
        const clouds=plume*.62+medium*.28+detail*.10;
        const highAsh=redMagma?nebulaNoise(u*7.4+plume,v*5.2,seed+53):0;
        ash=redMagma?Math.min(.86,Math.max(0,(clouds*.64+highAsh*.36-.28)*2.24)):
          Math.min(.83,Math.max(0,(clouds-.36)*2.12));
      }
      value=.21+base*.23+medium*.085+lava*intensity;
    }
    const impactShade=impactRelief&&z>0?1+impactRelief(u*1.57,v*1.57,x,y,z)*(type==='Iron world'?.78:1):1;
    const offset=(j*width+i)*4;
    for(let channel=0;channel<3;channel++){
      let color=dark[channel]+(light[channel]-dark[channel])*value;
      if(ocean){
        if(continents){
          const landDark=ammonia?(brownAmmonia?[109,60,37]:[128,89,61]):[33,75,43];
          const landLight=ammonia?(brownAmmonia?[191,136,82]:[218,189,111]):[161,157,83];
          const landColor=landDark[channel]+(landLight[channel]-landDark[channel])*ground;
          color+=(landColor-color)*land;
        }
        color+=((ammonia?[218,219,168]:[197,224,236])[channel]-color)*ice;
        color+=((ammonia?[239,242,217]:[246,251,255])[channel]-color)*cloud;
      }
      if(desert){
        color+=([231,186,128][channel]-color)*dust;
        color+=([232,226,207][channel]-color)*ice;
        color+=([247,241,222][channel]-color)*cloud;
      }
      if(type==='Volcanic / Magma'){
        const ashTone=redMagma?[23,15,23]:[45,31,42];
        color+=(ashTone[channel]-color)*ash;
        if(redMagma){
          const heat=Math.max(0,Math.min(1,(value-.34)/.48));
          color*=.43+.56*heat+.12*redBasin*heat;
        }
      }
      image.data[offset+channel]=color*impactShade;
    }
    image.data[offset+3]=type==='Volcanic / Magma'?246:213;
  }
  ctx.putImageData(image,0,0);
  if(terrainTextures.size>=70)terrainTextures.delete(terrainTextures.keys().next().value);
  terrainTextures.set(cacheKey,tile);
  return tile;
}

const anomalyShowcaseForms={
  'Broken Geometry I':'hexagon',
  'Broken Geometry II':'circle',
  'Broken Geometry III':'missing chunk',
  'Fold Archive I':'hexagon',
  'Fold Archive II':'circle',
  'Fold Archive III':'missing chunk',
  'Fold Archive IV':'fractured arcs',
};
function anomalyLandform(key){
  const designation=key.split('/').at(-1);
  if(anomalyShowcaseForms[designation])return anomalyShowcaseForms[designation];
  const roll=F.random(key+'/anomaly-landform');
  return roll<.50?'hexagon':roll<.80?'circle':'missing chunk';
}

// Deterministic 3D fractured geometry for a missing-chunk anomalous world:
// Broad concave sheared tectonic chasm with stepped rocky shelves (never a pointy chevron or saw-tooth).
function anomalyCutSpec(x,y,r,key){
  const roll=tag=>F.random(key+'/bite/'+tag);
  const angle=(F.random(key+'/bite-angle')-.5)*Math.PI*2;
  const halfSpan=.55+roll('span')*.14;
  const maxDepth=r*(.34+roll('depth')*.09);
  const steps=32;
  const p1=roll('p1')*Math.PI*2,p2=roll('p2')*Math.PI*2,p3=roll('p3')*Math.PI*2;
  const asym=(roll('asym')-.5)*.28; // natural off-center fracture bias
  const backRim=[],frontLip=[],midStrata=[],deepStrata=[];
  for(let i=0;i<=steps;i++){
    const f=i/steps; // 0..1 from +halfSpan to -halfSpan
    const s=1-2*f;   // +1..-1
    const th=angle+s*halfSpan;
    // Broad concave bowl profile (sin^0.54) with subtle asymmetry so it looks like a cleaved planetary chunk, not a V-dent
    const fSkew=Math.max(0,Math.min(1,f+asym*Math.sin(f*Math.PI)));
    const arch=Math.pow(Math.max(0,Math.sin(fSkew*Math.PI)),.54);
    const edgeFade=Math.sin(f*Math.PI);
    // Broad geological fracture steps & ledges
    const shelf=(.042*Math.sin(f*Math.PI*2.5+p1)+.022*Math.cos(f*Math.PI*6+p2)+.011*Math.sin(f*Math.PI*11+p3))*edgeFade;
    const fShelf=(.038*Math.cos(f*Math.PI*3.2+p2)+.021*Math.sin(f*Math.PI*7.5+p1)+.010*Math.cos(f*Math.PI*13+p3)+(roll('f'+i)-.5)*.014)*edgeFade;
    const rBack=r-maxDepth*.54*arch+r*shelf;
    const rFront=Math.min(rBack-r*.030*edgeFade, r-maxDepth*1.12*arch+r*fShelf);
    const rMid=rBack*.34+rFront*.66;
    const rDeep=rBack*.68+rFront*.32;
    const c=Math.cos(th),sn=Math.sin(th);
    backRim.push([x+c*rBack,y+sn*rBack,th,rBack,arch]);
    frontLip.push([x+c*rFront,y+sn*rFront,th,rFront,arch]);
    midStrata.push([x+c*rMid,y+sn*rMid]);
    deepStrata.push([x+c*rDeep,y+sn*rDeep]);
  }
  return {angle,halfSpan,maxDepth,backRim,frontLip,midStrata,deepStrata};
}

function anomalyBite(ctx,x,y,r,key){
  const {angle,halfSpan,backRim}=anomalyCutSpec(x,y,r,key);
  const outerR=r*1.36;
  ctx.beginPath();
  ctx.moveTo(x+Math.cos(angle+halfSpan)*outerR,y+Math.sin(angle+halfSpan)*outerR);
  // Wrap around the entire intact hemisphere + atmosphere halo without clipping limb glow.
  ctx.arc(x,y,outerR,angle+halfSpan,angle-halfSpan+Math.PI*2);
  ctx.lineTo(backRim[backRim.length-1][0],backRim[backRim.length-1][1]);
  for(let i=backRim.length-2;i>=0;i--)ctx.lineTo(backRim[i][0],backRim[i][1]);
  ctx.closePath();
  ctx.clip();
}

function paintPlanetGeology(ctx,x,y,r,type,key,opts){
  const texture=orbitalTerrainTexture(type,key,opts);
  if(texture){
    const w=opts?.atlas?texture.width/texture.height*r*2:r*2;
    ctx.drawImage(texture,x-w/2,y-r,w,r*2);
  }
  const roll=tag=>F.random(key+'/geology/'+tag);
  if(type==='Barren / Airless'){
    for(let i=0;i<52;i++){
      const cx=x+(roll(i+'/x')*2-1)*r,cy=y+(roll(i+'/y')*2-1)*r;
      const size=r*(.025+roll(i+'/size')**2*.16);
      const angle=roll(i+'/slope')*Math.PI*2;
      const dx=Math.cos(angle)*size,dy=Math.sin(angle)*size;
      const depth=.65+roll(i+'/depth')*.35;
      ctx.save();
      ctx.globalAlpha*=depth;
      const bowl=ctx.createRadialGradient(cx+dx*.22,cy+dy*.22,0,cx,cy,size);
      bowl.addColorStop(0,'#50485168');
      bowl.addColorStop(.58,'#5d545749');
      bowl.addColorStop(.83,'#695f6319');
      bowl.addColorStop(1,'#695f6300');
      disc(ctx,cx,cy,size,bowl);
      const lip=ctx.createRadialGradient(cx-dx*.56,cy-dy*.56,0,cx-dx*.56,cy-dy*.56,size*.46);
      lip.addColorStop(0,'#fff0d64c');
      lip.addColorStop(.42,'#e1d4c335');
      lip.addColorStop(1,'#e1d4c300');
      disc(ctx,cx-dx*.56,cy-dy*.56,size*.46,lip);
      ctx.restore();
    }
  }
  const landform=type==='Anomalous / Ruin'?anomalyLandform(key):null;
  if(landform&&landform!=='missing chunk'){
    const circle=landform==='circle'||landform==='fractured arcs';
    ctx.save();
    const side=roll('side')<.5?-1:1;
    ctx.translate(x+r*(circle?side*.47:-.16),y+r*(circle?.20:.03));
    ctx.rotate(circle?side*-.38+(roll('tilt')-.5)*.24:(roll('tilt')-.5)*1.6);
    ctx.globalAlpha*=circle?.24:.22;
    ctx.lineJoin='round';
    ctx.lineCap='round';
    const trench=ctx.createLinearGradient(-r*.53,-r*.4,r*.48,r*.36);
    trench.addColorStop(0,'#38305d25');
    trench.addColorStop(.55,'#28194656');
    trench.addColorStop(1,'#65518316');
    const lip=ctx.createLinearGradient(-r*.54,-r*.35,r*.45,r*.34);
    lip.addColorStop(0,'#b6b0d121');
    lip.addColorStop(.53,'#c5b7df29');
    lip.addColorStop(1,'#8e80ab0b');
    for(const [width,color,offset] of [[.075,'#7c649825',0],[.040,trench,0],[.013,lip,-.008]]){
      ctx.lineWidth=r*width;
      ctx.strokeStyle=color;
      ctx.beginPath();
      if(circle){
        if(landform==='fractured arcs'){
          for(const [a,b] of [[-.4,.65],[1.10,2.4],[2.95,4.35]]){
            ctx.moveTo(Math.cos(a)*r*.265,r*offset+Math.sin(a)*r*.145);
            ctx.ellipse(0,r*offset,r*.265,r*.145,0,a,b);
          }
        }else ctx.ellipse(0,r*offset,r*.265,r*.145,0,0,Math.PI*2);
        ctx.stroke();
        continue;
      }
      for(let i=0;i<6;i++){
        if(i===3)continue;
        const start=i*Math.PI/3,end=(i+1)*Math.PI/3;
        const ax=Math.cos(start),ay=Math.sin(start),bx=Math.cos(end),by=Math.sin(end);
        for(let j=0;j<=8;j++){
          const t=j/8,xx=ax+(bx-ax)*t,yy=ay+(by-ay)*t;
          const curve=1-.18*yy*yy;
          const px=r*xx*.57*curve,py=r*(yy*.40+offset)-r*xx*xx*.075;
          if(j===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
    paintAnomalyTraces(ctx,x,y,r,key,landform);
  }
}

// Fold traces: the landform's outline glows teal, with a fainter inner echo and scattered ruin lights.
function paintAnomalyTraces(ctx,x,y,r,key,landform){
  const roll=tag=>F.random(key+'/geology/'+tag);
  const circle=landform==='circle'||landform==='fractured arcs';
  ctx.save();
  const side=roll('side')<.5?-1:1;
  ctx.translate(x+r*(circle?side*.47:-.16),y+r*(circle?.20:.03));
  ctx.rotate(circle?side*-.38+(roll('tilt')-.5)*.24:(roll('tilt')-.5)*1.6);
  ctx.lineJoin='round';
  ctx.lineCap='round';
  const trace=scale=>{
    ctx.beginPath();
    if(circle){
      if(landform==='fractured arcs'){
        for(const [a,b] of [[-.4,.65],[1.10,2.4],[2.95,4.35]]){
          ctx.moveTo(Math.cos(a)*r*.265*scale,Math.sin(a)*r*.145*scale);
          ctx.ellipse(0,0,r*.265*scale,r*.145*scale,0,a,b);
        }
      }else ctx.ellipse(0,0,r*.265*scale,r*.145*scale,0,0,Math.PI*2);
      return;
    }
    for(let i=0;i<6;i++){
      if(scale===1&&i===3)continue;
      const start=i*Math.PI/3,end=(i+1)*Math.PI/3;
      const ax=Math.cos(start),ay=Math.sin(start),bx=Math.cos(end),by=Math.sin(end);
      for(let j=0;j<=8;j++){
        const t=j/8,xx=(ax+(bx-ax)*t)*scale,yy=(ay+(by-ay)*t)*scale;
        const curve=1-.18*yy*yy;
        const px=r*xx*.57*curve,py=r*yy*.40-r*xx*xx*.075;
        if(j===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
      }
    }
  };
  ctx.globalCompositeOperation='lighter';
  for(const [scale,alpha] of [[1,.55],[.55,.28]]){
    trace(scale);
    ctx.shadowColor='#59ffe0';
    ctx.shadowBlur=r*.06;
    ctx.strokeStyle='#59ffe0';ctx.globalAlpha=alpha*.5;ctx.lineWidth=r*.022;ctx.stroke();
    ctx.shadowBlur=0;
    ctx.strokeStyle='#d8fff6';ctx.globalAlpha=alpha;ctx.lineWidth=r*.006;ctx.stroke();
  }
  if(!circle){
    ctx.globalAlpha=.18;ctx.strokeStyle='#8fffe8';ctx.lineWidth=r*.004;
    ctx.beginPath();
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      ctx.moveTo(0,0);
      ctx.lineTo(r*Math.cos(a)*.57*(1-.18*Math.sin(a)**2),r*Math.sin(a)*.40-r*Math.cos(a)**2*.075);
    }
    ctx.stroke();
  }
  for(let i=0;i<26;i++){
    const a=roll('light-a/'+i)*Math.PI*2,d=.35+roll('light-d/'+i)*.7;
    ctx.globalAlpha=.35+.5*roll('light-b/'+i);
    disc(ctx,Math.cos(a)*r*(circle?.265:.5)*d,Math.sin(a)*r*(circle?.145:.36)*d,
      Math.max(.4,r*(.004+.006*roll('light-s/'+i))),'#bffff2');
  }
  ctx.restore();
}

// Realistic 3D fractured cross-section for a missing-chunk anomalous world:
// exposed layered crust & basaltic mantle chasm, intact-clipped branching surface fractures, recessed geological magma pockets, and detached 3D crust slabs.
function paintAnomalyCut(ctx,x,y,r,key){
  const spec=anomalyCutSpec(x,y,r,key);
  const {angle,halfSpan,maxDepth,backRim,frontLip,midStrata,deepStrata}=spec;
  const ux=Math.cos(angle),uy=Math.sin(angle);
  const tx=-uy,ty=ux;
  const roll=tag=>F.random(key+'/cut/'+tag);
  const lx=-.58,ly=-.58; // Upper-left solar light matching planet shading

  // 1. Subtle scorched regolith collar & organic branching stress fractures clipped STRICTLY to the intact crust (never bleeding into the empty void).
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(frontLip[0][0],frontLip[0][1]);
  ctx.arc(x,y,r*.998,angle+halfSpan,angle-halfSpan+Math.PI*2);
  for(let i=frontLip.length-1;i>=0;i--)ctx.lineTo(frontLip[i][0],frontLip[i][1]);
  ctx.closePath();
  ctx.clip();

  const umbraX=x+ux*(r-maxDepth*.62),umbraY=y+uy*(r-maxDepth*.62);
  const collar=ctx.createRadialGradient(umbraX,umbraY,maxDepth*.20,umbraX,umbraY,maxDepth*1.45);
  collar.addColorStop(0,'rgba(10,6,20,.58)');
  collar.addColorStop(.52,'rgba(16,10,28,.22)');
  collar.addColorStop(1,'rgba(16,10,28,0)');
  disc(ctx,umbraX,umbraY,maxDepth*1.45,collar);

  const crackCount=r>=24?6:3;
  ctx.lineCap='round';
  for(let c=0;c<crackCount;c++){
    const tPos=.14+roll('cp'+c)*.72;
    const idx=Math.floor(tPos*(frontLip.length-1));
    const [sx,sy,th]=frontLip[idx];
    const len=r*(.06+roll('cl'+c)*.16);
    let dir=th+Math.PI+(roll('ca'+c)-.5)*1.05;
    let cx0=sx,cy0=sy;
    const segs=5;
    for(let s=1;s<=segs;s++){
      const step=(len/segs)*(.72+roll('cs'+c+s)*.54);
      dir+=(roll('cb'+c+s)-.5)*.68;
      const nx=cx0+Math.cos(dir)*step,ny=cy0+Math.sin(dir)*step;
      const taper=1-(s-1)/segs;
      ctx.strokeStyle=`rgba(10,6,18,${(.64*taper).toFixed(3)})`;
      ctx.lineWidth=Math.max(.35,r*.0072*taper);
      ctx.beginPath();ctx.moveTo(cx0,cy0);ctx.lineTo(nx,ny);ctx.stroke();
      if(s===2&&r>=24&&roll('cf'+c)<.65){
        const bDir=dir+(roll('cfd'+c)<.5?.62:-.62);
        const bx=nx+Math.cos(bDir)*len*.34,by=ny+Math.sin(bDir)*len*.34;
        ctx.strokeStyle='rgba(12,8,22,.38)';
        ctx.lineWidth=Math.max(.3,r*.0036);
        ctx.beginPath();ctx.moveTo(nx,ny);ctx.lineTo(bx,by);ctx.stroke();
      }
      cx0=nx;cy0=ny;
    }
  }
  ctx.restore();

  // 2. Exposed 3D fractured interior cross-section (curved rocky cliff wall between backRim and frontLip).
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(backRim[0][0],backRim[0][1]);
  for(let i=1;i<backRim.length;i++)ctx.lineTo(backRim[i][0],backRim[i][1]);
  for(let i=frontLip.length-1;i>=0;i--)ctx.lineTo(frontLip[i][0],frontLip[i][1]);
  ctx.closePath();

  // Directional chasm lighting: sunlit rock face on the sun-facing side, deep abyssal shadow on the opposite cliff.
  const wallStart=[backRim[0][0],backRim[0][1]];
  const wallEnd=[backRim[backRim.length-1][0],backRim[backRim.length-1][1]];
  const startDot=(wallStart[0]-x)*lx+(wallStart[1]-y)*ly;
  const endDot=(wallEnd[0]-x)*lx+(wallEnd[1]-y)*ly;
  const litEnd=startDot>endDot?wallStart:wallEnd;
  const darkEnd=startDot>endDot?wallEnd:wallStart;
  const wallGrad=ctx.createLinearGradient(litEnd[0],litEnd[1],darkEnd[0],darkEnd[1]);
  wallGrad.addColorStop(0,'#5d4c7a');
  wallGrad.addColorStop(.28,'#372950');
  wallGrad.addColorStop(.60,'#1b132b');
  wallGrad.addColorStop(1,'#090612');
  ctx.fillStyle=wallGrad;
  ctx.fill();

  ctx.clip();
  // Crust-to-mantle radial depth shading (upper fractured crust catches light; deep concave recess plunges into dark shadow).
  const depthGrad=ctx.createLinearGradient(
    x+ux*(r-maxDepth*1.16),y+uy*(r-maxDepth*1.16),
    x+ux*(r-maxDepth*.28),y+uy*(r-maxDepth*.28)
  );
  depthGrad.addColorStop(0,'rgba(128,108,166,.32)');
  depthGrad.addColorStop(.32,'rgba(38,27,58,.18)');
  depthGrad.addColorStop(.68,'rgba(14,9,24,.58)');
  depthGrad.addColorStop(1,'rgba(4,2,10,.88)');
  ctx.fillStyle=depthGrad;
  ctx.fillRect(x-r*1.2,y-r*1.2,r*2.4,r*2.4);

  // Soft, deep-recessed anomalous thermal/mantle glow diffused inside the darkest fractured core (no sharp neon stripes).
  const coreX=x+ux*(r-maxDepth*.76),coreY=y+uy*(r-maxDepth*.76);
  for(let p=0;p<3;p++){
    const pf=.26+p*.24+(roll('gp'+p)-.5)*.08;
    const gi=Math.max(2,Math.min(deepStrata.length-3,Math.floor(pf*(deepStrata.length-1))));
    const gx=deepStrata[gi][0]*.65+midStrata[gi][0]*.35;
    const gy=deepStrata[gi][1]*.65+midStrata[gi][1]*.35;
    const gr=maxDepth*(.34+roll('gr'+p)*.22);
    const pg=ctx.createRadialGradient(gx,gy,0,gx,gy,gr);
    pg.addColorStop(0,p===1?'rgba(232,124,228,.34)':'rgba(184,92,226,.24)');
    pg.addColorStop(.45,'rgba(126,54,186,.12)');
    pg.addColorStop(1,'rgba(80,32,140,0)');
    disc(ctx,gx,gy,gr,pg);
  }
  const coreGlow=ctx.createRadialGradient(coreX,coreY,0,coreX,coreY,maxDepth*.92);
  coreGlow.addColorStop(0,'rgba(218,118,236,.26)');
  coreGlow.addColorStop(.44,'rgba(142,64,204,.12)');
  coreGlow.addColorStop(1,'rgba(76,30,136,0)');
  disc(ctx,coreX,coreY,maxDepth*.92,coreGlow);

  // Layered stepped rock terraces & cliff facets (drawn OVER the deep glow so dark rocky ledges naturally partially occlude it).
  for(let i=0;i<backRim.length-2;i+=2){
    const n=Math.min(backRim.length-1,i+2);
    const mp=midStrata[i+1];
    const facetLit=((mp[0]-x)*lx+(mp[1]-y)*ly)>-r*.12;
    sketch(ctx,[frontLip[i],frontLip[n],midStrata[n],midStrata[i]],
      facetLit?(roll('uf'+i)>.42?'rgba(186,164,224,.22)':'rgba(24,17,40,.34)'):'rgba(8,5,15,.52)');
    sketch(ctx,[midStrata[i],midStrata[n],deepStrata[n],deepStrata[i]],
      facetLit?(roll('mf'+i)>.52?'rgba(104,84,142,.22)':'rgba(16,10,28,.48)'):'rgba(6,3,12,.68)');
    sketch(ctx,[deepStrata[i],deepStrata[n],backRim[n],backRim[i]],'rgba(5,3,10,.70)');
  }

  // Subtle horizontal basaltic strata shelves catching oblique sunlight
  ctx.strokeStyle='rgba(210,192,242,.18)';
  ctx.lineWidth=Math.max(.5,r*.0065);
  ctx.beginPath();
  ctx.moveTo(midStrata[0][0],midStrata[0][1]);
  for(let i=1;i<midStrata.length;i++)ctx.lineTo(midStrata[i][0],midStrata[i][1]);
  ctx.stroke();

  // Delicate, irregular molten/Fold hairline fissures glowing quietly between rocky shelves (broken & natural, never bright neon vectors).
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  ctx.lineCap='round';
  for(let f=0;f<4;f++){
    const aF=.18+f*.18+(roll('fa'+f)-.5)*.06;
    const spanF=.10+roll('fs'+f)*.08;
    const i0=Math.max(2,Math.floor(aF*(deepStrata.length-1)));
    const i1=Math.min(deepStrata.length-3,Math.floor((aF+spanF)*(deepStrata.length-1)));
    if(i1<=i0)continue;
    const blend=.32+roll('fb'+f)*.45;
    ctx.beginPath();
    for(let i=i0;i<=i1;i++){
      const bx=midStrata[i][0]*(1-blend)+deepStrata[i][0]*blend+(roll('fox'+f+i)-.5)*r*.018;
      const by=midStrata[i][1]*(1-blend)+deepStrata[i][1]*blend+(roll('foy'+f+i)-.5)*r*.018;
      if(i===i0)ctx.moveTo(bx,by);else ctx.lineTo(bx,by);
    }
    ctx.strokeStyle='rgba(218,118,244,.28)';
    ctx.lineWidth=Math.max(.8,r*.012);
    ctx.stroke();
    ctx.strokeStyle='rgba(255,216,246,.34)';
    ctx.lineWidth=Math.max(.35,r*.0032);
    ctx.stroke();
  }
  ctx.restore();

  // Dark overhanging lip shadow cast directly beneath the broken front crust edge
  ctx.strokeStyle='rgba(6,3,12,.62)';
  ctx.lineWidth=Math.max(1.0,r*.018);
  ctx.beginPath();
  ctx.moveTo(frontLip[0][0]+ux*r*.010,frontLip[0][1]+uy*r*.010);
  for(let i=1;i<frontLip.length;i++)ctx.lineTo(frontLip[i][0]+ux*r*.010,frontLip[i][1]+uy*r*.010);
  ctx.stroke();
  ctx.restore();

  // 3. Crisp beveled sunlit/shadowed crust lip edge tracing frontLip (physical broken crust rim).
  ctx.save();
  ctx.lineJoin='round';
  ctx.lineCap='round';
  for(let i=0;i<frontLip.length-1;i++){
    const a=frontLip[i],b=frontLip[i+1];
    const nx=(a[0]+b[0])*.5-x,ny=(a[1]+b[1])*.5-y;
    const d=(nx*lx+ny*ly)/Math.max(1,r);
    const alpha=Math.max(.14,Math.min(.72,.34+d*.46));
    ctx.strokeStyle=d>-.15?`rgba(222,206,248,${alpha.toFixed(3)})`:`rgba(54,40,78,${(alpha+.24).toFixed(3)})`;
    ctx.lineWidth=Math.max(.6,r*.010);
    ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();
  }
  ctx.restore();

  // 4. Irregular wispy rock-dust ejecta pockets + 3D tumbling detached crust slabs & boulders escaping the cavity.
  for(let d=0;d<5;d++){
    const sp=(roll('dp'+d)-.5)*halfSpan*1.55;
    const dist=r*(.01+roll('dd'+d)*.30);
    const dx=x+Math.cos(angle+sp)*(r-maxDepth*.28+dist);
    const dy=y+Math.sin(angle+sp)*(r-maxDepth*.28+dist);
    const dr=r*(.13+roll('ds'+d)*.16);
    const dg=ctx.createRadialGradient(dx,dy,0,dx,dy,dr);
    dg.addColorStop(0,'rgba(148,128,184,.055)');
    dg.addColorStop(.55,'rgba(98,82,132,.020)');
    dg.addColorStop(1,'rgba(86,68,120,0)');
    disc(ctx,dx,dy,dr,dg);
  }

  const shardPalettes=[
    {hi:'#ab98cc',mid:'#6d5b8e',dark:'#2d2342',facetHi:'rgba(218,200,248,.22)',rim:'rgba(232,216,255,.34)'},
    {hi:'#84769d',mid:'#4f4369',dark:'#211a33',facetHi:'rgba(182,168,214,.18)',rim:'rgba(206,192,235,.28)'},
    {hi:'#bfa6d6',mid:'#796094',dark:'#332445',facetHi:'rgba(244,212,255,.22)',rim:'rgba(252,226,255,.32)'},
  ];

  // Fine trailing pulverized crust grit drifting out of the gap
  const gritN=r>=26?64:22;
  for(let i=0;i<gritN;i++){
    const spread=(roll('ga'+i)-.5)*halfSpan*2.1;
    const dist=r*(.01+roll('gd'+i)**1.35*.64);
    const gx=x+Math.cos(angle+spread)*(r-maxDepth*.36+dist)+tx*(roll('gt'+i)-.5)*r*.12;
    const gy=y+Math.sin(angle+spread)*(r-maxDepth*.36+dist)+ty*(roll('gt'+i)-.5)*r*.12;
    const sz=Math.max(.35,r*(.0028+roll('gs'+i)**3*.0092));
    ctx.globalAlpha=Math.max(.12,.72-dist/(r*.76));
    disc(ctx,gx,gy,sz,roll('gc'+i)<.12?'#e0b4f8':'#9c8cb8');
  }
  ctx.globalAlpha=1;

  // Tumbling 3D faceted crust chunks & rock fragments escaping the fracture cavity
  const shardN=r>=26?26:11;
  for(let i=0;i<shardN;i++){
    const hero=i<3,big=i<7;
    const spread=(roll('sa'+i)-.5)*halfSpan*(hero?1.15:big?1.45:1.95);
    const out=hero?r*(.04+roll('sd'+i)*.22):big?r*(.06+roll('sd'+i)*.32):r*(.06+roll('sd'+i)**1.15*.58);
    const baseR=r-maxDepth*(hero?.40:big?.32:.24)+out;
    const sx=x+Math.cos(angle+spread)*baseR;
    const sy=y+Math.sin(angle+spread)*baseR;
    const sz=hero?r*(.046+roll('ss'+i)*.038):big?r*(.026+roll('ss'+i)*.024):r*(.009+roll('ss'+i)**1.8*.022);
    const pal=shardPalettes[i%shardPalettes.length];
    ctx.save();
    ctx.globalAlpha=Math.max(.42,.97-out/(r*.84));
    paintAsteroidRock(ctx,sx,sy,sz,key+'/cutshard/'+i,pal,lx,ly);
    // Subtle warm-violet reflected glow on the planet-facing underside of the closest inner slabs
    if(big&&r>=20&&roll('sg'+i)<.55){
      glow(ctx,sx-ux*sz*.38,sy-uy*sz*.38,sz*.62,'rgba(208,118,244,.20)');
    }
    ctx.restore();
  }
}

// Material indices correspond to world() in stellar-plasma.js.
const worldSurfaces={
  'Gas giant':[0,'#ffd9b2'],'Ice giant':[1,'#93e7fd'],'Ice world':[2,'#9bdbff'],
  Desert:[3,'#ffb474'],'Volcanic / Magma':[4,'#ff4e0b'],'Toxic / Greenhouse':[5,'#c7e989'],
  'Ocean world':[6,'#629dfc'],'Earthlike world':[7,'#65adff'],
  'Ammonia ocean world':[6,'#e1d487'],'Ammonia terrestrial world':[7,'#d7c788'],
  Rocky:[8,'#ce996e'],'Barren / Airless':[9,'#b7b9b9'],'Iron world':[10,'#bac9d4'],
  'Anomalous / Ruin':[11,'#aa77ff'],
  // These have shaders of their own in space-worlds.js. The indices serve only if that context is lost.
  'Sub-Neptune':[1,'#a9dcea'],'Eyeball world':[7,'#7fb0ee'],'Carbon world':[8,'#a88468'],'Asteroid moon':[9,'#b7b9b9'],
  'Volcanic moon':[8,'#e0b060'],'Ocean moon':[2,'#c4e2ee'],'Haze moon':[5,'#e8a550'],'Two-faced moon':[9,'#b7b9b9'],'Living moon':[7,'#65adff'],
};
// Bake all longitudes once. The extra strip either side of the antimeridian
// crossfades into its opposite edge, including the painted gas bands.
function globeTexture(type,key,planet,size){
  const height=Math.min(384,Math.max(112,Math.ceil(size*.50))),width=2*height;
  if(SpaceWorlds.has(type))return SpaceWorlds.map(type,key,height);
  const margin=Math.round(height*.1),mid=width/2+margin;
  const base=document.createElement('canvas');
  base.width=2*mid;base.height=height;
  const g=base.getContext('2d');
  g.fillStyle=planet[0];g.fillRect(0,0,base.width,height);
  if(F.giantBody(type)){
    g.save();
    g.translate(mid,height/2);g.scale(base.width/height,1);
    paintAtmosphere(g,0,0,height/2,type,key,0);
    g.restore();
  }else paintPlanetGeology(g,mid,height/2,height/2,type,key,{atlas:true});
  const tile=document.createElement('canvas');
  tile.width=width;tile.height=height;
  const c=tile.getContext('2d');
  c.drawImage(base,-margin,0);
  // Overwrite the seam with one continuous blend, split at longitude ±180°.
  const band=document.createElement('canvas');
  band.width=margin*2;band.height=height;
  const b=band.getContext('2d');
  b.drawImage(base,0,0);
  b.globalCompositeOperation='destination-in';
  const fade=b.createLinearGradient(0,0,band.width,0);
  fade.addColorStop(0,'transparent');fade.addColorStop(1,'#fff');
  b.fillStyle=fade;b.fillRect(0,0,band.width,height);
  b.globalCompositeOperation='destination-over';
  b.drawImage(base,-width,0);
  c.drawImage(band,-margin,0);c.drawImage(band,width-margin,0);
  return tile;
}

// The Canvas renderer reuses a latitude/longitude lookup between turns.
const classicGlobes=new Map();
function canvasGlobe(ctx,x,y,r,type,key,planet,pose){
  const size=Math.max(24,Math.min(360,Math.ceil(2*r/8)*8));
  const id=[key,type,size,pose.tilt,pose.pitch].join('/');
  let surface=classicGlobes.get(id);
  if(!surface){
    const map=globeTexture(type,key,planet,Math.max(256,size*2));
    const pixels=map.getContext('2d').getImageData(0,0,map.width,map.height);
    const image=document.createElement('canvas');
    image.width=image.height=size;
    const g=image.getContext('2d'),data=g.createImageData(size,size);
    const u=new Uint16Array(size*size),row=new Int32Array(size*size).fill(-1);
    const ct=Math.cos(pose.tilt),st=Math.sin(pose.tilt),cp=Math.cos(pose.pitch),sp=Math.sin(pose.pitch);
    for(let i=0;i<size*size;i++){
      const dx=((i%size)+.5)*2/size-1,dy=(Math.floor(i/size)+.5)*2/size-1;
      const z=1-dx*dx-dy*dy;
      if(z<0)continue;
      const a=dx*ct+dy*st,b=dy*ct-dx*st;
      u[i]=Math.floor((.5+Math.atan2(a,Math.sqrt(z)*cp+b*sp)/(2*Math.PI))*map.width);
      const lat=Math.asin(Math.max(-1,Math.min(1,b*cp-Math.sqrt(z)*sp)));
      row[i]=Math.min(map.height-1,Math.floor((.5+lat/Math.PI)*map.height))*map.width;
    }
    surface={image,g,data,u,row,width:map.width,src:pixels.data};
    if(classicGlobes.size>=24)classicGlobes.delete(classicGlobes.keys().next().value);
    classicGlobes.set(id,surface);
  }
  const {image,g,data,u,row,width,src}=surface;
  const shift=Math.round(width*(1+pose.angle/(2*Math.PI)));
  const sun=pose.sun;
  const previous=surface.sun;
  const relight=!!sun!==!!previous||(sun&&Math.hypot(sun.x-previous.x,sun.y-previous.y,sun.z-previous.z)>.006);
  if(shift!==surface.shift||relight){
    const out=data.data;
    const floor=type==='Volcanic / Magma'?.68:.16;
    const atmosphere=F.giantBody(type)||isOceanArt(type)||['Ice world','Toxic / Greenhouse','Haze moon','Living moon','Eyeball world'].includes(type);
    for(let i=0;i<u.length;i++){
      if(row[i]<0)continue;
      const offset=4*(row[i]+(u[i]+shift)%width);
      let light=1,rim=0;
      if(sun){
        const dx=(i%size+.5)*2/size-1,dy=(Math.floor(i/size)+.5)*2/size-1;
        const z=Math.sqrt(1-dx*dx-dy*dy);
        const mu=dx*sun.x+dy*sun.y+z*sun.z;
        // Scatter on the sunward limb keeps narrow crescents legible.
        if(atmosphere)rim=205*(1-z)**2*Math.max(0,Math.min(1,(mu+.12)*3.4));
        const t=Math.max(0,Math.min(1,(mu+.18)/.61));
        light=floor+(1-floor)*t*t*(3-2*t)*(.37+.69*Math.sqrt(Math.max(0,mu)));
      }
      out[i*4]=src[offset]*light+rim*.67;
      out[i*4+1]=src[offset+1]*light+rim*.86;
      out[i*4+2]=src[offset+2]*light+rim;
      out[i*4+3]=src[offset+3];
    }
    surface.sun=sun;
    g.putImageData(data,0,0);
    surface.shift=shift;
  }
  ctx.drawImage(image,x-r,y-r,2*r,2*r);
}
// A shaded ball while the shader of a newer world is still compiling.
function paintPendingWorld(ctx,x,y,r,[light,dark],sun){
  const lx=sun?sun.x:-.6,ly=sun?sun.y:-.5,front=sun?Math.max(-.2,sun.z):.6;
  const shade=ctx.createRadialGradient(x+lx*r*.55,y+ly*r*.55,0,x+lx*r*.2,y+ly*r*.2,r*(1.15+.35*front));
  shade.addColorStop(0,light);shade.addColorStop(.55,dark);shade.addColorStop(1,'#07080f');
  disc(ctx,x,y,r,shade);
}
const moonRock={hi:'#a99a88',mid:'#6f6357',dark:'#241f1c',facetHi:'rgba(226,212,194,.22)',rim:'rgba(240,228,210,.34)'};
// Returns the pose it used, or null when the type has no shader or WebGL 2 is missing.
function paintNewWorld(ctx,x,y,r,type,key,time,pose,rings,casting){
  if(!SpaceWorlds.has(type))return null;
  const at=pose??WorldMotion.frame(WorldMotion.model(null,{type,name:key},null,null,rings?planetRingPlane(key,type):null),time??0);
  const drawn=SpaceWorlds.picture(ctx,x,y,r,type,key,time,at,casting&&type==='Gas giant'?ringSheet(casting,key,type).shade:null);
  if(drawn===null)paintPendingWorld(ctx,x,y,r,type==='Gas giant'?SpaceWorlds.clouds(key):planetTones[type],at.sun);
  else if(!drawn&&type==='Asteroid moon'){
    // Too small to be round, so the classic art draws a turning rock.
    ctx.save();ctx.translate(x,y);ctx.rotate(at.angle);
    const lx=at.sun?.x??-.58,ly=at.sun?.y??-.58,c=Math.cos(at.angle),s=Math.sin(at.angle);
    paintAsteroidRock(ctx,0,0,r,key,moonRock,lx*c+ly*s,ly*c-lx*s);
    ctx.restore();
  }else if(!drawn)return null;
  return at;
}
function worldSurface(ctx,r,type,key,planet,rings){
  const material=worldSurfaces[type];
  if(!material||!StellarPlasma.enabled||StellarPlasma.failed)return null;
  const transform=ctx.getTransform(),scale=Math.hypot(transform.a,transform.b);
  if(r*scale<2)return null;
  const tint=type==='Volcanic / Magma'&&showcaseBodyIndex(key,'Cinder Crucible')===2?'#ff1d32':material[1];
  return StellarPlasma.prepare(r,type,type+'/'+key,false,tint,material[0],scale,{
    coverage:isOceanArt(type)?oceanCloudCoverage(key):0,
    get motion(){return WorldMotion.model(null,{type,name:key},null,null,rings?planetRingPlane(key,type):null);},
    paint:size=>globeTexture(type,key,planet,size)
  });
}
function paintBody(ctx, x, y, r, type, key, rings, hideRings=false,time=0,pose=null) {
  if(type==='Be star'&&!hideRings)return paintBeStar(ctx,x,y,r,key);
  const surfaceRings=visiblePlanetRings(rings,key,type);
  // A caller that draws the rings itself still names them, so that their shadow falls on the globe.
  const casting=hideRings&&!rings?null:surfaceRings;
  rings=hideRings?null:surfaceRings;
  const atmosphere=F.giantBody(type)?atmospherePalette(type,key):null;
  const planet=atmosphere?[atmosphere[0],atmosphere[2]]:planetTones[type];
  if(type==='Asteroid / Proto-belt'||type==='Debris field'){
    paintOrbitalFragments(ctx,x,y,r,type,key,time,pose);
    return;
  }
  const bitten=type==='Anomalous / Ruin'&&anomalyLandform(key)==='missing chunk';
  if(bitten){ctx.save();anomalyBite(ctx,x,y,r,key);}
  const color = F.classes[type] || '#d4ecff';
  const compact = /hole|Quasar/.test(type);
  const beam = /Neutron|Magnetar|Pulsar|Quasar/.test(type);
  if (!planet) glow(ctx, x, y, r * 2, color + '86');
  // Rings need the light before the world is drawn.
  const ringPose=rings&&planet?pose??WorldMotion.frame(WorldMotion.model(null,{type,name:key},null,null,planetRingPlane(key,type)),time??0):null;
  const paintRing=planet?front=>paintPlanetRings(ctx,x,y,r,rings,front,key,type,ringPose):front=>paintRings(ctx,x,y,r,rings,front,key,type,pose?.tilt);
  if(rings)paintRing(false);
  const fresh=planet&&paintNewWorld(ctx,x,y,r,type,key,time,pose,surfaceRings,casting);
  const world=fresh||planet&&worldSurface(ctx,r,type,key,planet,surfaceRings);
  if(fresh)pose=fresh;
  else if(world)pose=world(ctx,x,y,time,r,pose);
  else if (compact) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.38);
    if(type!=='Black hole'){
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, r * .18);
      ctx.beginPath(); ctx.ellipse(0, 0, r * 1.55, r * .40, 0, 0, Math.PI * 2); ctx.stroke();
    }
    disc(ctx, 0, 0, r * .62, '#050611');
    ctx.restore();
  } else {
    const shade = ctx.createRadialGradient(x - r * .42, y - r * .42, 0, x + r * .12, y + r * .1, r * 1.25);
    shade.addColorStop(0, planet ? planet[0] : type==='Brown dwarf'?'#e4ad85':
      ['Blue supergiant','White dwarf','Blue-white dwarf','Blue main-sequence star','White giant','Be star'].includes(type)?'#f2f8ff':'#fff7df');
    shade.addColorStop(.54, planet ? planet[0] : color);
    shade.addColorStop(1, planet ? planet[1] : type==='Brown dwarf'?'#4b2940':color+'65');
    disc(ctx, x, y, r, shade);
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    if(SpaceWorlds.has(type))pose??=WorldMotion.frame(WorldMotion.model(null,{type,name:key},null,null,surfaceRings?planetRingPlane(key,type):null),time??0);
    const globe=pose&&worldSurfaces[type]&&r>=2;
    const sun=globe&&pose.sun;
    if(globe)canvasGlobe(ctx,x,y,r,type,key,planet,pose);
    else if(F.giantBody(type)||type==='Brown dwarf')paintAtmosphere(ctx,x,y,r,type,key,surfaceRings?planetRingPlane(key,type).angle:null);
    else if(planet)paintPlanetGeology(ctx,x,y,r,type,key);
    if(!sun&&type==='Toxic / Greenhouse'){
      const haze=ctx.createRadialGradient(x-r*.26,y-r*.29,0,x,y,r*1.14);
      haze.addColorStop(0,'#e1de9b3a');
      haze.addColorStop(.60,'#969b4870');
      haze.addColorStop(1,'#646f2dc9');
      disc(ctx,x,y,r,haze);
    }
    if(!sun&&(F.giantBody(type)||isOceanArt(type))){
      const haze=ctx.createRadialGradient(x-r*.28,y-r*.31,0,x,y,r*1.1);
      const tint=type==='Ice giant'?'#d8fff7':isOceanArt(type)?'#bddff6':'#fff0dd';
      haze.addColorStop(0,tint+'20');
      haze.addColorStop(.59,tint+'13');
      haze.addColorStop(1,tint+'2b');
      disc(ctx,x,y,r,haze);
    }
    if(!sun&&type==='Ice world'){
      const haze=ctx.createRadialGradient(x-r*.25,y-r*.32,0,x,y,r*1.08);
      haze.addColorStop(0,'#e6fbff42');
      haze.addColorStop(.63,'#bde6f82a');
      haze.addColorStop(1,'#a5e0f25c');
      disc(ctx,x,y,r,haze);
    }
    if(!sun){
      const night = ctx.createLinearGradient(x - r * .2, y - r * .5, x + r, y + r);
      night.addColorStop(0, 'transparent');
      night.addColorStop(1, type==='Volcanic / Magma'?'#10071a72':planet?'#050919a8':'#1111256a');
      disc(ctx, x, y, r, night);
    }
    ctx.restore();
  }
  if (beam) {
    ctx.strokeStyle = color + 'ba'; ctx.lineWidth = Math.max(1, r * .1);
    ctx.beginPath(); ctx.moveTo(x - r * .44, y + r * 1.55); ctx.lineTo(x + r * .44, y - r * 1.55); ctx.stroke();
  }
  if(!world&&!pose?.sun&&type==='Ice world'){
    const limb=ctx.createRadialGradient(x,y,r*.92,x,y,r*1.06);
    limb.addColorStop(0,'#c6f4ff00');
    limb.addColorStop(.55,'#c6f4ff71');
    limb.addColorStop(.76,'#9bdef727');
    limb.addColorStop(1,'#9bdef700');
    disc(ctx,x,y,r*1.06,limb);
  }
  if(!world&&!pose?.sun&&(F.giantBody(type)||isOceanArt(type))&&r>=5){
    const tint=type==='Ice giant'?'#a1e5e9':isOceanArt(type)?'#99c9fc':'#f6d5bd';
    const haze=ctx.createRadialGradient(x,y,r*.94,x,y,r*1.036);
    haze.addColorStop(0,tint+'00');
    haze.addColorStop(.58,tint+'39');
    haze.addColorStop(1,tint+'00');
    disc(ctx,x,y,r*1.036,haze);
  }
  if(bitten){
    ctx.restore();
    if(r>=5)paintAnomalyCut(ctx,x,y,r,key);
  }
  if(casting&&planet&&!(fresh&&type==='Gas giant'))paintRingShadow(ctx,x,y,r,casting,key,type,pose);
  if(rings)paintRing(true);
  return pose;
}
function paintSurface(ctx, w, h, body, key) {
  const [sky, haze, ground, highlight] = terrain[body.type];
  const gradient = ctx.createLinearGradient(0, 0, 0, h * .73);
  gradient.addColorStop(0, sky);
  gradient.addColorStop(1, haze);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  glow(ctx, w * .76, h * .27, h * .75, highlight + '6e');
  disc(ctx, w * .76, h * .27, h * .095, highlight + 'bd');
  for (let layer = 0; layer < 3; layer++) {
    const ridge = Array.from({ length: 13 }, (_, i) => {
      const noise = F.random(key + '/ridge/' + layer + '/' + i);
      const depth = body.type === 'Ocean world' ? .09 : body.type === 'Ice world' ? .32 : .23;
      return [i * w / 12, h * (.53 + layer * .15 - noise * depth)];
    });
    sketch(ctx, [...ridge, [w, h], [0, h]], [haze, ground, '#101520'][layer] + (layer < 2 ? 'bf' : 'e9'));
  }
  for (let i = 0; i < 28; i++) {
    const x = F.random(key + '/shore/' + i) * w;
    const y = h * (.65 + F.random(key + '/ground/' + i) * .39);
    ctx.strokeStyle = highlight + '53'; ctx.lineWidth = .6 + (i % 3) * .35;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + w * (.02 + i % 4 * .01), y + (body.type === 'Ice world' ? -4 : 1)); ctx.stroke();
  }
}
function paintMicrobialSample(ctx,id){
  const radius=.91;
  const roll=(index,key)=>F.random(id+'/microbial-sample/'+index+'/'+key);
  ctx.save();
  ctx.translate(0,-.12);
  glow(ctx,0,0,1.08,'#48b3a03b');
  disc(ctx,0,0,radius,'#091c24');
  ctx.save();
  ctx.clip();
  const field=ctx.createRadialGradient(-.18,-.21,.04,0,0,radius);
  field.addColorStop(0,'#366d6899');
  field.addColorStop(.58,'#123b3f');
  field.addColorStop(1,'#0b1722');
  disc(ctx,0,0,radius,field);
  for(let i=0;i<80;i++){
    const angle=roll(i,'angle')*Math.PI*2;
    const distance=Math.sqrt(roll(i,'distance'))*radius;
    const x=Math.cos(angle)*distance,y=Math.sin(angle)*distance;
    if(i%3===0){
      const size=.02+roll(i,'cell-size')*.029;
      const orientation=roll(i,'orientation')*Math.PI;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(orientation);
      ctx.beginPath();
      ctx.ellipse(0,0,size*2.35,size,0,0,Math.PI*2);
      ctx.fillStyle=i%2?'#5cae988c':'#76cdc979';
      ctx.fill();
      ctx.strokeStyle='#cef7bcaa';
      ctx.lineWidth=.009;
      ctx.stroke();
      disc(ctx,-size*.57,.001,size*.31,'#def7a080');
      disc(ctx,size*.71,-size*.1,size*.39,'#c9efab94');
      ctx.restore();
    }else{
      const size=.006+roll(i,'spore')*.014;
      disc(ctx,x,y,size,i%5?'#b8e3b067':'#e0d38b9e');
    }
  }
  ctx.restore();
  ctx.strokeStyle='#9dc4bc79';
  ctx.lineWidth=.018;
  ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle='#bdded6a0';
  ctx.lineWidth=.017;
  ctx.beginPath();ctx.moveTo(.44,.67);ctx.lineTo(.68,.67);ctx.stroke();
  ctx.restore();
}

function paintContact(ctx, w, h, signal, surface) {
  // The finds inside nebulae are drawn as the kind of craft they are.
  const craft={wr_collector:'wreck',hh_probe:'beacon',plerion_relay:'relay'}[signal.kind];
  if(craft)signal={...signal,kind:craft};
  const x = w * .43, y = h * (surface ? .68 : .52);
  const size = Math.min(w / 6, h / 2.9);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.lineCap = 'round';
  ctx.lineWidth = .033;
  if (surface) {
    ctx.save(); ctx.scale(1, .22); disc(ctx, .12, 2.15, .95, '#090b16b7'); ctx.restore();
  } else if (signal.kind === 'wreck') ctx.rotate(-.29);
  if (signal.kind === 'wreck') {
    sketch(ctx, [[-.96,.25],[-.38,-.31],[.12,-.38],[.25,-.15],[.07,.06],[.33,.29],[-.23,.49]], '#333b54', '#9aaec1');
    sketch(ctx, [[.26,-.41],[.85,-.26],[1,.05],[.83,.24],[.42,.14],[.31,-.10],[.48,-.23]], '#45516a', '#c2d1d5');
    sketch(ctx, [[-.52,.06],[-.22,-.19],[.08,-.22],[-.06,-.06]], '#7bbdcc', '#abdae4');
    sketch(ctx, [[-.71,.25],[-.19,.13],[.07,.27],[-.32,.38]], '#713e3d');
    for (let i = 0; i < 8; i++) {
      const a = F.random(signal.id + '/scrap/' + i) * 6.28;
      const r = .53 + F.random(signal.id + '/radius/' + i) * .5;
      disc(ctx, Math.cos(a) * r, Math.sin(a) * r * .65, .023, i % 2 ? '#e2b184' : '#6badc7');
    }
  } else if (signal.kind === 'rescue') {
    glow(ctx,0,0,.95,'#ffac7166');
    sketch(ctx,[[-.66,.19],[-.45,-.27],[.28,-.36],[.62,-.06],[.46,.31],[-.45,.34]],'#6b5348','#efc68c');
    sketch(ctx,[[-.24,-.18],[.17,-.24],[.32,-.05],[-.06,.04]],'#367d90','#92f8ef');
    pipeBeacon(ctx,-.74,.16);
  } else if (signal.kind==='ruins') {
    sketch(ctx,[[-.81,.45],[-.61,.34],[.65,.34],[.86,.46]],'#654d55','#cca98c');
    for(const cy of [-.53,0,.53]){
      sketch(ctx,[[cy-.095,.33],[cy-.05,-.37],[cy+.12,-.47],[cy+.14,.33]],'#8e7772','#c8b5a1');
    }
    ctx.strokeStyle='#99ffe3';ctx.beginPath();ctx.arc(.05,-.46,.22,Math.PI,2*Math.PI);ctx.stroke();
  } else if (signal.kind==='fossil') {
    glow(ctx,0,0,1.1,'#d9a2ff83');
    sketch(ctx,[[-.58,.11],[-.49,-.35],[-.01,-.6],[.46,-.31],[.62,.11],[.27,.43],[-.25,.45]],'#675078','#d5afff');
    sketch(ctx,[[-.49,-.35],[-.01,-.6],[-.06,.13],[.27,.43],[-.25,.45]],'#a880b9','#dac6fc');
    disc(ctx,-.07,.02,.075,'#f1d9ff');
  } else if (signal.kind === 'beacon'||signal.kind==='relay') {
    glow(ctx, 0, -.22, .97, '#75e7ed61');
    if(signal.kind==='relay'){
      sketch(ctx,[[-.84,.17],[-.41,-.31],[.56,-.25],[.82,.15],[.33,.36],[-.30,.43]],'#3d5268','#92babe');
      sketch(ctx,[[.41,-.13],[.74,-.67],[.87,-.56],[.54,.06]],'#294873','#9abadd');
    } else if (surface) {
      sketch(ctx, [[-.4,.40],[.4,.40],[.29,.2],[-.26,.2]], '#33415a', '#99b5d0');
    } else {
      sketch(ctx, [[-.81,.08],[.76,.05],[.76,.23],[-.81,.26]], '#283d69', '#99b5d0');
      for (let i = 0; i < 6; i++) {
        const panel = i * .24 - .72;
        sketch(ctx, [[panel,.10],[panel+.13,.10],[panel+.13,.21],[panel,.21]], '#4f87b3');
      }
    }
    sketch(ctx, [[-.11,.30],[.08,.30],[.13,-.31],[-.06,-.31]], '#606d83', '#b9d7dc');
    ctx.strokeStyle = '#94eff1'; ctx.beginPath(); ctx.ellipse(.03,-.29,.52,.17,-.25,0,Math.PI); ctx.stroke();
    disc(ctx, .04, -.44, .08, '#d5ffff');
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = '#9df9ff84'; ctx.beginPath(); ctx.arc(.04,-.44,.25 + i * .18,-2.31,-.64); ctx.stroke();
    }
  } else if (signal.kind === 'cache') {
    sketch(ctx, [[-.66,-.12],[-.41,-.35],[.48,-.35],[.68,-.09],[.54,.36],[-.57,.36]], '#766b54', '#d5c095');
    sketch(ctx, [[-.65,-.09],[.67,-.09],[.55,.32],[-.56,.32]], '#455269', '#9cacc7');
    sketch(ctx, [[-.34,-.07],[-.19,-.07],[-.19,.33],[-.34,.33]], '#baa37c');
    sketch(ctx, [[.22,-.07],[.37,-.07],[.37,.33],[.22,.33]], '#baa37c');
    disc(ctx, 0, .06, .063, '#ffc884');
  } else if (signal.life==='Microbial' && signal.kind==='bio') {
    paintMicrobialSample(ctx,signal.id);
  } else if (signal.kind === 'bio') {
    const color = signal.life === 'Territorial' ? '#ff987f' : '#89f5c3';
    glow(ctx, 0, -.13, 1.05, color + '73');
    for (const [i, offset] of [-.49,-.19,.12,.42].entries()) {
      const height = .26 + F.random(signal.id + i) * .54;
      ctx.strokeStyle = color + 'b5';
      ctx.beginPath(); ctx.moveTo(offset * .68, .47); ctx.quadraticCurveTo(offset - .22, .23, offset, -height); ctx.stroke();
      disc(ctx, offset, -height, .053 + height * .16, color + '91');
      disc(ctx, offset - .03, -height - .03, .026, '#fcffeb');
    }
  } else {
    const color = signal.kind === 'dust' ? '#f4adf8' : '#84ddff';
    glow(ctx, 0, -.06, 1.14, color + '86');
    for (let i = 0; i < 27; i++) {
      const r = F.random(signal.id + '/fleck/' + i), a = i * 2.399;
      disc(ctx, Math.cos(a) * r, Math.sin(a) * r * .63, .018 + (i % 3) * .01, color);
    }
    if (signal.kind === 'echo') for (let i = 0; i < 5; i++) {
      ctx.strokeStyle = color + 'a0'; ctx.beginPath(); ctx.ellipse(0,-.05,.23+i*.17,.13+i*.085,-.35,0,Math.PI*2); ctx.stroke();
    }
  }
  ctx.restore();
}
function pipeBeacon(ctx,x,y){
  glow(ctx,x,y,.22,'#ffb99080');disc(ctx,x,y,.065,'#ffe3b3');
  ctx.strokeStyle='#ffc78e9c';ctx.beginPath();ctx.arc(x,y,.15,0,Math.PI*2);ctx.stroke();
}
const nebulaPalettes = {
  Emission: [[88,18,54],[198,48,92],[255,158,128]],
  Reflection: [[20,44,96],[66,144,224],[206,238,255]],
  Dark: [[16,12,24],[68,42,66],[214,148,124]],
  Planetary: [[16,58,82],[46,192,174],[216,252,210]],
  'Supernova remnant': [[42,102,158],[216,88,44],[255,216,144]],
  'Molecular cloud': [[28,24,68],[112,72,164],[222,184,242]],
  'Wolf–Rayet wind bubble': [[14,72,96],[44,202,226],[214,252,255]],
  'Herbig–Haro jet nursery': [[72,38,16],[212,126,48],[255,222,164]],
  'Pulsar wind plerion': [[42,26,88],[132,92,226],[224,208,255]],
};
const nebulaForms = {
  Emission:['Butterfly','Mushroom','Veil'], Reflection:['Veil','Butterfly'],
  Dark:['Pillars','Mushroom'], Planetary:['Shell','Butterfly'],
  'Supernova remnant':['Shell','Veil'], 'Molecular cloud':['Mushroom','Pillars'],
  'Wolf–Rayet wind bubble':['Shell','Veil'],
  'Herbig–Haro jet nursery':['Pillars','Butterfly'],
  'Pulsar wind plerion':['Shell','Butterfly'],
};
// Some clouds of the first six kinds keep the drawn look (null); the rest use a picture.
const nebulaSpriteVariants = {
  Emission: [null, 'nebulas/emission-carina-pillars.webp', 'nebulas/emission-rosette-cavity.webp'],
  Reflection: [null, 'nebulas/reflection-pleiades-cirrus.webp', 'nebulas/reflection-iris-dust-halo.webp'],
  Dark: [null, 'nebulas/dark-horsehead-ridge.webp', 'nebulas/dark-barnard-bok-web.webp'],
  Planetary: [null, 'nebulas/planetary-helix-knots.webp', 'nebulas/planetary-catseye-lobes.webp'],
  'Supernova remnant': [null, 'nebulas/remnant-crab-synchrotron.webp', 'nebulas/remnant-cygnus-veil.webp'],
  'Molecular cloud': [null, 'nebulas/molecular-orion-spine.webp', 'nebulas/molecular-rho-ophiuchi.webp'],
  'Wolf–Rayet wind bubble': ['nebulas/wolfrayet-crescent-shell.webp', 'nebulas/wolfrayet-thors-helmet.webp', 'nebulas/wolfrayet-ruptured-ring.webp'],
  'Herbig–Haro jet nursery': ['nebulas/herbig-haro-twin-jets.webp', 'nebulas/herbig-haro-hourglass-outflow.webp', 'nebulas/herbig-haro-pillar-breakout.webp'],
  'Pulsar wind plerion': ['nebulas/plerion-torus-polar-jets.webp', 'nebulas/plerion-magnetar-cage.webp', 'nebulas/plerion-bowshock-comet.webp'],
};
const nebulaSpriteCache = new Map();
let nebulaNotifyTimer = 0;
// The cloud's picture, null for a drawn cloud, or undefined while its picture is still on the way.
function nebulaSprite(cloud) {
  const pool = nebulaSpriteVariants[cloud.type];
  const pick = pool?.[Math.floor(F.random((cloud.name || cloud.type) + '/sprite-variant') * pool.length)];
  if (!pick || typeof Image === 'undefined') return null;
  let entry = nebulaSpriteCache.get(pick);
  if (!entry) {
    entry = { image: new Image(), state: 'loading' };
    nebulaSpriteCache.set(pick, entry);
    const settle = state => () => {
      entry.state = state;
      nebulaNotifyTimer ||= setTimeout(() => { nebulaNotifyTimer = 0; dispatchEvent(new Event('nebula-art-ready')); }, 60);
    };
    entry.image.onload = settle('ready');
    entry.image.onerror = settle('failed');
    entry.image.src = pick;
  }
  return entry.state === 'ready' ? entry.image : entry.state === 'failed' ? null : undefined;
}

function nebulaVisualForm(cloud) {
  const forms=nebulaForms[cloud.type]??nebulaForms.Emission;
  return forms[Math.floor(F.random(cloud.name+'/silhouette')*forms.length)];
}

// Fast inlined quintic value noise (zero closure allocations, eliminates cubic grid artifacts).
function nebulaNoise(x,y,seed) {
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
  const u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10);
  const s0=seed|0,ix1=ix+1,iy1=iy+1;
  let h00=Math.imul(s0^Math.imul(ix,198491317)^Math.imul(iy,6542989),1597334677);
  h00=Math.imul(h00^(h00>>>16),73244475);
  let h10=Math.imul(s0^Math.imul(ix1,198491317)^Math.imul(iy,6542989),1597334677);
  h10=Math.imul(h10^(h10>>>16),73244475);
  let h01=Math.imul(s0^Math.imul(ix,198491317)^Math.imul(iy1,6542989),1597334677);
  h01=Math.imul(h01^(h01>>>16),73244475);
  let h11=Math.imul(s0^Math.imul(ix1,198491317)^Math.imul(iy1,6542989),1597334677);
  h11=Math.imul(h11^(h11>>>16),73244475);
  const a=((h00^(h00>>>15))>>>0)*2.3283064365386963e-10;
  const b=((h10^(h10>>>15))>>>0)*2.3283064365386963e-10;
  const c=((h01^(h01>>>15))>>>0)*2.3283064365386963e-10;
  const d=((h11^(h11>>>15))>>>0)*2.3283064365386963e-10;
  return (a+(b-a)*u)+((c+(d-c)*u)-(a+(b-a)*u))*v;
}

// Rotated-octave FBM to completely remove axis-aligned texture bias.
function rotatedFbm(x,y,seed,octaves=4) {
  let sum=0,amp=.52,norm=0,px=x,py=y,s=seed|0;
  for(let o=0;o<octaves;o++){
    sum+=nebulaNoise(px,py,s)*amp;
    norm+=amp;
    const nx=(px*.8-py*.6)*2.03+13.7;
    const ny=(px*.6+py*.8)*2.03-9.3;
    px=nx;py=ny;amp*=.5;s=(s+1013904223)|0;
  }
  return sum/norm;
}

function nebulaDensity(form,x,y) {
  const puff=(cx,cy,rx,ry)=>Math.exp(-2*(((x-cx)/rx)**2+((y-cy)/ry)**2));
  if(form==='Butterfly'){
    const wing=Math.abs(x);
    return puff(x<0?-.62:.62,-.02,.52,.38+wing*.28)*.96
      +puff(x<0?-.48:.48,.22,.46,.28)*.56+puff(0,0,.22,.19)*.34;
  }
  if(form==='Mushroom'){
    return puff(0,.28,.24,.64)*.74+puff(0,-.44,.74,.31)*1.02+
      puff(-.42,-.32,.40,.28)*.66+puff(.43,-.31,.41,.30)*.66;
  }
  if(form==='Shell'){
    const r=Math.hypot(x,y*1.08);
    const oTerm=(r-.62-.032*Math.sin(x*10+y*8))/.13;
    const iTerm=(r-.38+.024*Math.cos(x*9-y*11))/.14;
    const outer=Math.exp(-oTerm*oTerm)*.92;
    const inner=Math.exp(-iTerm*iTerm)*.42;
    return outer+inner+puff(.02,.03,.42,.38)*.26;
  }
  if(form==='Pillars'){
    return puff(-.54,.16,.24,.66)*.82+puff(-.03,.01,.23,.88)*.98+
      puff(.46,.30,.24,.60)*.82+puff(.02,.58,.88,.38)*.58;
  }
  const ridge=.28*Math.sin(x*3.4)-.11*x;
  return Math.exp(-((y-ridge)**2)/.048)*Math.exp(-1.75*x*x)*1.06+
    puff(.34,.18,.60,.34)*.42;
}

const nebulaTextures=new Map();
function nebulaTexture(cloud) {
  const detailed=StellarPlasma.enabled&&!StellarPlasma.failed;
  const key=cloud.name+(detailed?'/hq512':'/hq384');
  if(nebulaTextures.has(key))return nebulaTextures.get(key);
  const side=detailed?512:384;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=side;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(side,side);
  const data=image.data;
  const seed=Math.floor(F.random(cloud.name+'/texture')*0xffffffff)|0;
  const form=nebulaVisualForm(cloud);
  const type=cloud.type;
  const palette=nebulaPalettes[type]??nebulaPalettes.Emission;
  const shift=Math.round((F.random(cloud.name+'/shade')-.5)*30);
  const isDark=type==='Dark';
  const isRemnant=type==='Supernova remnant';
  const isPlanetary=type==='Planetary';
  const isReflection=type==='Reflection';
  const invSide=2.7/side;

  for(let row=0;row<side;row++){
    const y=(row+.5)*invSide-1.35;
    const edgeY=Math.max(0,Math.min(1,(1.34-Math.abs(y))*5.2));
    if(edgeY<=0)continue;
    for(let col=0;col<side;col++){
      const x=(col+.5)*invSide-1.35;
      const edgeX=Math.max(0,Math.min(1,(1.34-Math.abs(x))*5.2));
      const edge=edgeX<edgeY?edgeX:edgeY;
      if(edge<=0)continue;
      const radial=Math.max(0,1-Math.max(0,(Math.hypot(x,y)-1.02)/.32));
      const mask=edge*radial;
      if(mask<=.002)continue;

      // Primary domain warp (2-octave rotated FBM) + early silhouette cull for fast 512px generation.
      const qx=rotatedFbm(x*2.4+3.1,y*2.4-1.7,seed,2)-.5;
      const qy=rotatedFbm(x*2.4-4.6,y*2.4+5.2,seed+17,2)-.5;
      const rx=nebulaNoise(x*5.4+qx*2.8,y*5.4+qy*2.8,seed+41)-.5;
      const ry=nebulaNoise(x*5.4-qy*2.5+7.3,y*5.4+qx*2.5-3.8,seed+73)-.5;
      const wx=x+qx*.42+rx*.14;
      const wy=y+qy*.42+ry*.14;
      const baseDens=nebulaDensity(form,wx,wy);
      if(!isRemnant&&baseDens<.012)continue;
      if(isRemnant&&baseDens<.012&&wx*wx+wy*wy>1.65)continue;

      const broad=rotatedFbm(x*2.8+qx*1.5+rx*.55,y*2.8+qy*1.5+ry*.55,seed+109,3);
      const medium=rotatedFbm(x*7.6+rx*2.2,y*7.6+ry*2.2,seed+151,2);
      const fine=nebulaNoise(x*25+rx*4.2,y*25+ry*4.2,seed+211);
      const micro=detailed?nebulaNoise(x*66+fine*3.2,y*66+medium*3.2,seed+269):0.5;

      // Sharp ridged shockwave filaments + carved dark dust veins.
      const ridge1=1-Math.abs(2*medium-1);
      const ridge2=1-Math.abs(2*fine-1);
      const filaments=ridge1*ridge1*.68+ridge2*ridge2*.32;
      const dustVeins=Math.max(0,1-Math.abs(2*rotatedFbm(x*5.8-rx*1.8,y*5.8+ry*1.8,seed+313,2)-1));

      let opacity=0,r=0,g=0,b=0;
      if(isDark){
        // Deep absorbing Bok globules & pillars with warm feathered backlit copper-sepia edges.
        const coreCloud=Math.max(0,baseDens-.10)*(.58+.78*broad);
        const rimTerm=(baseDens-.22)/.135;
        const rimGlow=Math.exp(-rimTerm*rimTerm)*(.34+.82*filaments)*(.55+.45*micro)*(.48+.52*broad);
        const coreAbsorb=Math.min(1,coreCloud*1.48*(.78+.32*dustVeins));
        const a=Math.min(.95,Math.max(coreAbsorb*.90,rimGlow*.72))*mask;
        if(a<.005)continue;
        const glowMix=Math.min(1,rimGlow*1.32*(1-coreAbsorb*.76));
        const innerTint=Math.min(1,coreAbsorb*(.22+.38*filaments));
        r=palette[0][0]*(1-glowMix)+palette[1][0]*innerTint*.5+palette[2][0]*glowMix+shift*.3;
        g=palette[0][1]*(1-glowMix)+palette[1][1]*innerTint*.42+palette[2][1]*glowMix;
        b=palette[0][2]*(1-glowMix)+palette[1][2]*innerTint*.46+palette[2][2]*glowMix-shift*.2;
        opacity=a;
      }else if(isRemnant){
        // Lace-like supernova shock filaments: electric blue-cyan O-III interior + fiery orange H-alpha shell.
        const lace=Math.pow(Math.max(0,filaments-.18)/.82,1.65);
        const shell=Math.max(0,baseDens-.05);
        const inner=Math.exp(-2.2*(wx*wx+wy*wy))*(.35+.65*broad);
        const shock=shell*(.28+1.45*lace)*(.72+.48*micro);
        const a=Math.min(1,(shock+inner*.38)*mask);
        if(a<.005)continue;
        const hot=Math.min(1,shock*1.15+.25*fine);
        const o3=Math.min(1,inner*1.5*(1-hot*.45));
        r=palette[0][0]*o3+palette[1][0]*(1-o3)+hot*(palette[2][0]-palette[1][0])*.85+shift*.5;
        g=palette[0][1]*o3+palette[1][1]*(1-o3)+hot*(palette[2][1]-palette[1][1])*.85;
        b=palette[0][2]*o3+palette[1][2]*(1-o3)+hot*(palette[2][2]-palette[1][2])*.7-shift*.3;
        opacity=a*.94;
      }else if(isPlanetary){
        // Crisp luminous bi-ring shell with delicate radial spokes and glowing O-III interior.
        const rad=Math.hypot(wx,wy*1.08);
        const ang=Math.atan2(wy,wx);
        const spokes=.82+.18*Math.sin(ang*14+broad*5)+.14*Math.cos(ang*23-medium*6);
        const ringDens=Math.max(0,baseDens-.04)*spokes;
        const a=Math.min(1,ringDens*(.52+.68*filaments)*(.76+.34*micro)*mask);
        if(a<.005)continue;
        const rimT=Math.min(1,Math.max(0,(rad-.22)/.55));
        const bright=Math.min(1,ringDens*.92+filaments*.35);
        r=palette[0][0]*(1-bright)+palette[1][0]*bright*(1-rimT*.35)+palette[2][0]*rimT*.55+shift*.4;
        g=palette[0][1]*(1-bright)+palette[1][1]*bright+palette[2][1]*rimT*.35;
        b=palette[0][2]*(1-bright)+palette[1][2]*bright*(1-rimT*.15)+palette[2][2]*rimT*.35-shift*.3;
        opacity=a*.92;
      }else{
        // Emission, Reflection, Molecular: rich multi-layer gas with carved dust lanes & glowing ionization ridges.
        const dustCarve=isReflection?(1-.22*dustVeins*dustVeins):(1-.48*Math.pow(dustVeins,2.4)*Math.min(1,baseDens*1.4));
        const combed=isReflection?(.62+.58*Math.pow(1-Math.abs(2*nebulaNoise(x*14+qx*4,y*32+qy*2,seed+389)-1),1.4)):1;
        const front=Math.pow(filaments,1.4)*(.48+.52*micro);
        const raw=Math.max(0,baseDens-.04)*(.44+.72*broad+.42*front)*dustCarve*combed;
        const a=Math.min(1,raw*1.08*mask);
        if(a<.005)continue;
        const ionize=Math.min(2,Math.max(0,(broad*.52+filaments*.36+micro*.12)*1.55+baseDens*.42+front*.55));
        const band=Math.min(1,Math.floor(ionize)),blend=ionize-band;
        r=palette[band][0]*(1-blend)+palette[band+1][0]*blend+shift;
        g=palette[band][1]*(1-blend)+palette[band+1][1]*blend+shift*.2;
        b=palette[band][2]*(1-blend)+palette[band+1][2]*blend-shift*.65;
        opacity=a*.92;
      }

      const pixel=(row*side+col)*4;
      data[pixel]=Math.max(0,Math.min(255,r));
      data[pixel+1]=Math.max(0,Math.min(255,g));
      data[pixel+2]=Math.max(0,Math.min(255,b));
      data[pixel+3]=Math.max(0,Math.min(255,opacity*242));
    }
  }
  ctx.putImageData(image,0,0);

  // Leave the planetary shell clear for actual system markers.
  ctx.save();
  if(!isPlanetary&&!isDark){
    const starCount=isReflection?18:isRemnant?9:24;
    for(let i=0;i<starCount;i++){
      const roll=tag=>F.random(cloud.name+'/emb/'+i+'/'+tag);
      const ang=roll('a')*Math.PI*2;
      const dist=Math.pow(roll('d'),.78)*side*.32;
      const sx=side*.5+Math.cos(ang)*dist;
      const sy=side*.5+Math.sin(ang)*dist;
      const sr=side*(.0009+Math.pow(roll('r'),4.2)*.0021);
      const col=isReflection?'#d8eeff':(roll('c')<.7?'#e8f3ff':'#ffe4c4');
      ctx.globalAlpha=.38+roll('o')*.56;
      if(sr>side*.0019)glow(ctx,sx,sy,sr*4.8,col+'44');
      disc(ctx,sx,sy,sr,col);
    }
  }
  ctx.restore();

  if(nebulaTextures.size>=32)nebulaTextures.delete(nebulaTextures.keys().next().value);
  nebulaTextures.set(key,canvas);
  return canvas;
}

function paintNebulaCloud(ctx,cloud,x,y,radius,opacity=1){
  // Nothing yet while a picture loads: whoever drew this repaints on nebula-art-ready.
  const sprite=nebulaSprite(cloud);
  if(sprite===undefined)return;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(cloud.rotation);
  ctx.scale(1,.74+cloud.aspect*.26);
  ctx.globalAlpha*=opacity;
  if(sprite&&cloud.type!=='Dark')ctx.globalCompositeOperation='screen';
  ctx.drawImage(sprite??nebulaTexture(cloud),-radius*1.35,-radius*1.35,radius*2.7,radius*2.7);
  ctx.restore();
}

function paintNebula(ctx,width,height,cloud) {
  if(!cloud)return;
  ctx.fillStyle=cloud.color+'18';
  ctx.fillRect(0,0,width,height);
  paintNebulaCloud(ctx,cloud,width*.57,height*.51,Math.max(width,height)*.61,.68);
}
function renderSurveyArt(system, signals) {
  signals.forEach((signal, index) => {
    const art = canvas('signal-art-' + index);
    if (!art) return;
    const { ctx, width: w, height: h } = art;
    const scene = F.signalBackdrop(state.seed, system, signal);
    if (scene.setting === 'surface') {
      paintSurface(ctx, w, h, scene.body, signal.id);
    } else {
      backdrop(ctx, w, h, 108, signal.id);
      paintNebula(ctx,w,h,scene.cloud);
      paintBody(ctx, w * .81, h * .28, Math.min(w * .23, h * .58), scene.body.type, scene.body.name, scene.body.rings);
    }
    paintContact(ctx, w, h, signal, scene.setting === 'surface');
  });
}

function compactMotionType(type) {
  if (/black hole|quasar/i.test(type)) return 'disk';
  if (type === 'Pulsar' || type === 'Neutron star') return 'polar';
  if (type === 'Magnetar') return 'magnetar';
  if (type === 'Nova star' || type === 'Symbiotic binary') return 'nova';
  return null;
}

function pulsarPeriod(id) {
  if (id === '0:0:29316004:0') return 10;
  if (id === '0:0:209978:6') return 50;
  const speed = F.random(id + '/pulsar-period');
  return speed < .20 ? Math.round((1.5 + speed * 77.5)*10)/10 : Math.round(80 + (speed-.20)*1350);
}

function polarSpinPeriod(type,id) {
  if(id==='0:0:520:0/companion/0')return 100;
  return type==='Pulsar'?pulsarPeriod(id):2000*Math.PI/.85;
}

const polarPalettes={
  Blue:{core:'#d8f6ff',jet:'#79bdff',tail:'#4d7bf2'},
  White:{core:'#fffefa',jet:'#e2efff',tail:'#a0b7da'},
  Purple:{core:'#f0e2ff',jet:'#bd94ff',tail:'#8053eb'},
  Pink:{core:'#ffe5f1',jet:'#fda1ca',tail:'#dc538f'},
};
const polarPaletteNames=Object.keys(polarPalettes);
const magnetarPaletteNames=['Blue','Purple'];
function magnetarPalette(id,variant){
  const name=magnetarPaletteNames.includes(variant)?variant:
    magnetarPaletteNames[Math.floor(F.random(id+'/magnetar-palette')*magnetarPaletteNames.length)];
  return polarPalettes[name];
}
function polarPalette(id,variant){
  return polarPalettes[variant]??polarPalettes[polarPaletteNames[Math.floor(F.random(id+'/polar-palette')*polarPaletteNames.length)]];
}

function polarBeamProjection(inclination,tilt,orientation,spin){
  const px=Math.sin(tilt)*Math.cos(spin);
  const py=-Math.cos(tilt)*Math.sin(inclination)+Math.sin(tilt)*Math.sin(spin)*Math.cos(inclination);
  const depth=Math.cos(tilt)*Math.cos(inclination)+Math.sin(tilt)*Math.sin(spin)*Math.sin(inclination);
  return {angle:Math.atan2(py,px)+orientation,depth};
}

function paintPolarBeams(ctx, type, id, time, phase, span, radius, palette=polarPalette(id), widthScale=1) {
  const pulsar = type === 'Pulsar';
  const roll = salt => F.random(id + '/polar/' + salt);
  const inclination = .9 + roll('inclination')*.47;
  const tilt = .10 + roll('obliquity')*(pulsar ? .52 : .39);
  const orientation = (roll('orientation')-.5)*1.20;
  const rotationRate = Math.PI*2000/polarSpinPeriod(type,id);
  const spin = phase + time * rotationRate;
  const plume=StellarPlasma.plume(pulsar?'pulsar':'neutron',phase,palette.jet);
  if(plume){
    // The projected wind stays normal to the spin axis while the narrower
    // magnetic beam sweeps across it. Each pole shares the same texture.
    const reach=radius*(pulsar?7.2:5.7);
    if(SpaceModels.ready&&reach*SpaceModels.pixelScale(ctx)>12){
      const texture=windTexture(ctx,'polarWind',id,reach*2,palette.jet);
      if(texture){
        ctx.save();
        ctx.globalCompositeOperation='lighter';
        ctx.globalAlpha*=(pulsar?.75:.38)*(.84+.16*Math.cos(spin));
        ctx.rotate(orientation);
        ctx.scale(1,Math.cos(inclination));
        ctx.rotate(.22*time+phase);
        ctx.drawImage(texture,-reach,-reach,2*reach,2*reach);
        ctx.restore();
      }
    }
    const sample=(at,alpha)=>{
      const {angle,depth}=polarBeamProjection(inclination,tilt,orientation,at);
      ctx.globalAlpha=alpha;
      paintJetPair(ctx,plume,angle,time,radius*.74,span*1.86,(pulsar?16:12)*widthScale,depth);
    };
    ctx.save();
    // Exposure trails for fast rotators, with a bright instantaneous beam.
    const blur=Math.min(Math.PI*2,rotationRate*.033);
    const count=blur>.55?9:3;
    for(let i=1;i<=count;i++)sample(spin-i*blur/count,.44/count);
    sample(spin-rotationRate*.085,.085);
    sample(spin,blur>.55?.81:1);
    ctx.restore();
    const {angle,depth}=polarBeamProjection(inclination,tilt,orientation,spin);
    paintPolarDust(ctx,angle,depth,span,radius,time,phase,palette,widthScale);
    return;
  }
  for(const [delay,opacity] of [[.16,.045],[.09,.075],[.045,.105]]){
    paintPolarBeamSample(ctx,pulsar,inclination,tilt,orientation,spin-delay*rotationRate,span,radius,opacity,palette,widthScale);
  }
  const exposure = Math.min(Math.PI*2,rotationRate*.033);
  const samples = exposure > .55 ? 14 : 1;
  for (let sample=0; sample<samples; sample++) {
    const offset = samples===1 ? 0 : exposure*((sample+.5)/samples-.5);
    paintPolarBeamSample(ctx,pulsar,inclination,tilt,orientation,spin+offset,span,radius,1/samples,palette,widthScale);
  }
  const {angle,depth}=polarBeamProjection(inclination,tilt,orientation,spin);
  paintPolarDust(ctx,angle,depth,span,radius,time,phase,palette,widthScale);
}

function paintPolarDust(ctx,angle,depth,span,radius,time,phase,palette,widthScale=1){
  ctx.save();
  ctx.rotate(angle);
  for(const side of [-1,1]){
    const length=span*(.95+.05*side*depth)*1.95;
    for(let i=0;i<58;i++){
      const drift=(i*.61803398875+time*(.25+(i%7)*.016))%1;
      const twist=phase+side*(time*3.1-drift*13.4)+i*2.39996;
      const front=(1+Math.cos(twist))*.5;
      const width=(1.1+span*.045*drift)*(1-drift*.6);
      const across=Math.sin(twist)*width*(.53+(i%9)*.14)*widthScale;
      const fade=Math.min(1,drift*16)*(1-drift)**1.65;
      ctx.globalAlpha=fade*(.16+front*.46);
      ctx.fillStyle=i%5===0?palette.core:palette.jet;
      const size=(.32+(i%4)*.18)*(.72+front*.45);
      const along=side*(radius*.9+drift*(length-radius));
      const lean=Math.sin(twist+i)*size*.48;
      const half=size*widthScale*.55;
      ctx.beginPath();
      ctx.moveTo(along-side*size*.48,across+lean);
      ctx.lineTo(along+side*size*.36,across-half);
      ctx.lineTo(along+side*size*(.83+(i%3)*.17),across+lean*.24);
      ctx.lineTo(along+side*size*.31,across+half*.77);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function paintPolarBeamSample(ctx,pulsar,inclination,tilt,orientation,spin,span,radius,opacity,palette,widthScale) {
  const {angle,depth}=polarBeamProjection(inclination,tilt,orientation,spin);
  ctx.save();
  ctx.rotate(angle);
  for (const side of [-1,1]) {
    const length = span * (.95 + .05*side*depth);
    const start = radius*.86;
    const spread = ((pulsar ? 6.1 : 4.7) + depth*side)*widthScale;
    const tail = length*1.95;
    const fadeStart = (length-start)/(tail-start);
    const beam = ctx.createLinearGradient(side*start,0,side*tail,0);
    beam.addColorStop(0,palette.core+'ef');
    beam.addColorStop(.15,palette.jet+(pulsar?'db':'ae'));
    beam.addColorStop(fadeStart,palette.tail+'6e');
    beam.addColorStop(.76,palette.tail+'2a');
    beam.addColorStop(.91,palette.tail+'10');
    beam.addColorStop(1,palette.tail+'00');
    for (const width of [2.4,1]) {
      ctx.globalAlpha = opacity * (width > 1 ? .23 : .87);
      ctx.fillStyle = beam;
      ctx.beginPath(); ctx.moveTo(side*start,0);
      ctx.quadraticCurveTo(side*length*.55,-spread*.54*width,side*length,-spread*width);
      ctx.quadraticCurveTo(side*length*1.58,-spread*.86*width,side*tail,0);
      ctx.quadraticCurveTo(side*length*1.58,spread*.86*width,side*length,spread*width);
      ctx.quadraticCurveTo(side*length*.55,spread*.54*width,side*start,0);
      ctx.fill();
    }
  }
  ctx.restore();
}

let lensedBackdrop=null;
function bendBlackHoleLight(ctx,x,y,radius,type,skyKey) {
  const scale=ctx.getTransform().a;
  const centerX=Math.round(x*scale),centerY=Math.round(y*scale);
  const reach=Math.floor(Math.min(radius*1.35*scale,centerX,centerY,ctx.canvas.width-centerX,ctx.canvas.height-centerY));
  if (reach<4) return;
  const size=reach*2;
  const left=centerX-reach,top=centerY-reach;
  const key=skyKey?[skyKey,ctx.canvas.width,ctx.canvas.height,type,left,top,reach].join('/'):null;
  if(key&&lensedBackdrop?.key===key){
    ctx.putImageData(lensedBackdrop.image,left,top);
    return;
  }
  const background=ctx.getImageData(left,top,size,size);
  const lensed=ctx.createImageData(size,size);
  lensed.data.set(background.data);
  const strength=reach*(type==='Supermassive black hole'?.48:.40);
  for (let row=0; row<size; row++) for (let col=0; col<size; col++) {
    const dx=col-reach,dy=row-reach;
    const distance=Math.hypot(dx,dy);
    if (distance<reach*.14 || distance>=reach) continue;
    const falloff=1-Math.pow(distance/reach,2);
    const projection=1-strength*strength*falloff/(distance*distance);
    const sx=Math.max(0,Math.min(size-1,reach+dx*projection));
    const sy=Math.max(0,Math.min(size-1,reach+dy*projection));
    const x0=Math.floor(sx),y0=Math.floor(sy);
    const x1=Math.min(size-1,x0+1),y1=Math.min(size-1,y0+1);
    const fx=sx-x0,fy=sy-y0;
    const out=(row*size+col)*4;
    for (let channel=0; channel<3; channel++) {
      const top=(background.data[(y0*size+x0)*4+channel]*(1-fx)+background.data[(y0*size+x1)*4+channel]*fx);
      const bottom=(background.data[(y1*size+x0)*4+channel]*(1-fx)+background.data[(y1*size+x1)*4+channel]*fx);
      lensed.data[out+channel]=top*(1-fy)+bottom*fy;
    }
  }
  if(key)lensedBackdrop={key,image:lensed};
  ctx.putImageData(lensed,left,top);
}

const stellarDisplayType=type=>type==='Black hole'?'Inactive black hole':type;

function blackHoleActive(system){return F.accretingBlackHole(system);}

function contactBinaryOutline(left,right,r1,r2) {
  const shoulder=Math.min(r1,r2)*.46;
  const edge1=Math.asin(shoulder/r1),edge2=Math.asin(shoulder/r2);
  const x1=left+Math.cos(edge1)*r1,x2=right-Math.cos(edge2)*r2;
  const h1=shoulder,h2=shoulder;
  const span=x2-x1;
  const outline=new Path2D();
  outline.arc(left,0,r1,edge1,2*Math.PI-edge1);
  outline.bezierCurveTo(x1+span*.40,-h1*.70,x2-span*.40,-h2*.70,x2,-h2);
  outline.arc(right,0,r2,Math.PI+edge2,3*Math.PI-edge2);
  outline.bezierCurveTo(x2-span*.40,h2*.70,x1+span*.40,h1*.70,x1,h1);
  outline.closePath();
  return outline;
}

function paintContactBinary(ctx,outline,components) {
  const [primary,secondary]=components;
  for(const component of components){
    const {x,r,type,color,surface}=component;
    glow(ctx,x,0,r*1.95,color+'55');
    paintStellarCorona(ctx,x,0,r,type);
    if(surface)paintStellarStreamers(ctx,x,0,r,color,surface);
  }
  ctx.save();
  ctx.clip(outline);
  const envelope=ctx.createLinearGradient(primary.x,0,secondary.x,0);
  envelope.addColorStop(0,primary.color);
  envelope.addColorStop(1,secondary.color);
  ctx.fillStyle=envelope;
  ctx.fill(outline);
  for(const {x,r,color,surface} of components){
    const light=ctx.createRadialGradient(x-r*.30,-r*.32,0,x,0,r*1.12);
    light.addColorStop(0,'#fff8ed');
    light.addColorStop(.58,color);
    light.addColorStop(1,color+'00');
    disc(ctx,x,0,r*1.12,light);
    if(surface)paintStellarSurface(ctx,x,0,r,surface,false);
  }
  ctx.restore();
}

function paintThorneZytkow(ctx,x,y,radius,color,time,surface) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(-.16+Math.sin(time*.33)*.08);
  const plume=StellarPlasma.plume('giant',surface?.id??'tzo',color);
  if(plume)paintJetPair(ctx,plume,Math.PI*.5,time,radius*.95,radius*7.3,radius*.77);
  else for(const side of [-1,1]){
    const root=side*radius;
    const length=radius*7.3;
    const light=ctx.createLinearGradient(0,root,0,side*length);
    light.addColorStop(0,'#e1edff');
    light.addColorStop(.30,color+'dc');
    light.addColorStop(.74,color+'74');
    light.addColorStop(1,color+'00');
    ctx.fillStyle=light;
    for(let i=0;i<6;i++){
      const drift=Math.sin(time*1.35+i*2.4)*radius*.11;
      const width=radius*(.15+i*.053);
      ctx.globalAlpha=.18+(5-i)*.065;
      ctx.beginPath();
      ctx.moveTo(-radius*.07,root);
      ctx.bezierCurveTo(-width,side*radius*1.52,drift-width,side*length*.63,drift,side*length*(.78+i*.035));
      ctx.bezierCurveTo(drift+width,side*length*.54,width,side*radius*1.45,radius*.07,root);
      ctx.fill();
    }
  }
  ctx.restore();
  const plasma=StellarPlasma.prepare(radius,'Thorne–Żytkow object',surface?.id??'tzo');
  if(plasma){plasma(ctx,x,y,time);return;}
  const envelope=ctx.createRadialGradient(x,y,0,x,y,radius);
  envelope.addColorStop(0,'#aad4ff79');
  envelope.addColorStop(.45,color+'bb');
  envelope.addColorStop(.83,color+'d8');
  envelope.addColorStop(1,color+'91');
  glow(ctx,x,y,radius*1.7,color+'5c');
  paintStellarCorona(ctx,x,y,radius,'Thorne–Żytkow object');
  if(surface){
    paintStellarStreamers(ctx,x,y,radius,color,surface);
    paintStellarBursts(ctx,x,y,radius,color,surface,time);
  }
  disc(ctx,x,y,radius,envelope);
  if(surface)paintStellarSurface(ctx,x,y,radius,surface);
  glow(ctx,x,y,radius*.58,'#6ea7ff78');
  glow(ctx,x,y,radius*.22,'#bbd2f686');
  disc(ctx,x,y,radius*.16,'#b3c9f155');
}

function paintQuasarJets(ctx,span,time,phase,intensity=1,outflow=false) {
  const matrix=ctx.getTransform();
  const scale=Math.hypot(matrix.a,matrix.b);
  const reach=2*Math.hypot(ctx.canvas.width,ctx.canvas.height)/scale;
  const width=span*.085;
  const plume=StellarPlasma.plume('hole',phase,'#a6abff');
  if(plume){
    if(intensity){
      ctx.save();
      ctx.globalAlpha=intensity;
      const extent=Math.max(span*3.6,reach*.52);
      paintJetPair(ctx,plume,-Math.PI*.5,time,span*.10,extent,width*2.35);
      ctx.restore();
    }
    return;
  }
  ctx.save();
  ctx.rotate(-Math.PI/2);
  for(const side of [-1,1]){
    const root=side*span*.10, tip=side*reach;
    const light=ctx.createLinearGradient(root,0,tip,0);
    light.addColorStop(0,'#e5eaff');
    light.addColorStop(.045,'#c7c0ffdb');
    light.addColorStop(.20,'#879dffc2');
    light.addColorStop(1,'#667be273');
    ctx.fillStyle=light;
    for(const [spread,opacity] of [[2.3,.16],[1,.47],[.34,.83]]){
      const base=width*.25*spread, fringe=width*spread;
      const pulse=.89+.11*Math.sin(time*1.35+phase+side*.6);
      ctx.globalAlpha=intensity*opacity*pulse;
      ctx.beginPath();
      ctx.moveTo(root,-base);
      ctx.bezierCurveTo(side*span*.46,-fringe*.68,side*span*1.65,-fringe,tip,-fringe*1.4);
      ctx.lineTo(tip,fringe*1.4);
      ctx.bezierCurveTo(side*span*1.65,fringe,side*span*.46,fringe*.68,root,base);
      ctx.closePath();
      ctx.fill();
    }
    if(outflow){
      const spacing=span*.36, start=span*.17, range=Math.min(reach,span*4);
      const offset=((time*span*1.35+phase*spacing+side*spacing*.24)%spacing+spacing)%spacing;
      for(let distance=start+offset-spacing;distance<range;distance+=spacing){
        if(distance<=start)continue;
        const length=span*.18;
        const brightness=Math.min(1,(distance-start)/(spacing*.8));
        const knot=ctx.createLinearGradient(side*(distance-length),0,side*(distance+length),0);
        knot.addColorStop(0,'#a4aaff00');
        knot.addColorStop(.52,'#dfe5ff58');
        knot.addColorStop(.78,'#f3f5ffb8');
        knot.addColorStop(1,'#e1deff00');
        ctx.globalAlpha=brightness*.36;
        ctx.fillStyle=knot;
        ctx.beginPath();
        ctx.ellipse(side*distance,0,length,width*.46,0,0,Math.PI*2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function paintPhotonRing(ctx,radius,active) {
  const light=ctx.createLinearGradient(-radius,-radius,radius,radius);
  light.addColorStop(0,active?'#ffe1b589':'#becfff4a');
  light.addColorStop(.55,active?'#ffc18a4d':'#92abde28');
  light.addColorStop(1,active?'#fa8d4a22':'#92abde12');
  ctx.strokeStyle=light;
  ctx.lineWidth=Math.max(.55,Math.min(1.05,radius*.07))*(active?1:.5);
  ctx.beginPath();
  ctx.arc(0,0,radius,0,Math.PI*2);
  ctx.stroke();
}

const accretionDiskPalettes = {
  orange: ['#bd3c143e','#7c16040d','#ed4e18a3','#ffb83dee','#fd6c20ce','#77130518'],
  white: ['#c5c8cb38','#8e91990d','#d5d8dda3','#ffffffee','#e8ebeece','#989ba218'],
  iceBlue: ['#558ee449','#2f60b814','#8bbdffa8','#f1fafff5','#a4d5ffd9','#315eb521'],
  palePurple: ['#9b69e949','#693ab814','#c29affa8','#fbf3fff5','#d7b6ffd9','#6e42af21'],
};
const accretionDiskColors = {
  '0:0:15001530:11': 'white', // The Furnace
  '0:0:15001020:11': 'iceBlue', // Far Lantern
};

function accretionDiskPalette(type,id) {
  const roll=F.random(id+'/disk-palette');
  return accretionDiskPalettes[accretionDiskColors[id] ??
    (id==='0:0:15002550:11'?'orange':type==='Binary black hole'
      ? ['orange','white','iceBlue','palePurple'][Math.floor(roll*4)]
      : roll<.70?'orange':roll<.81?'white':roll<.92?'iceBlue':'palePurple')];
}

function orbitalPlaneAngle(id) {
  // Preserve Far Lantern's established tilt magnitude.
  if(id==='0:0:15001020:11')return Math.abs(Math.sin(F.random(id+'/compact-motion')*Math.PI*2))*.24;
  return Math.abs(F.random(id+'/orbital-plane')*2-1)*25*Math.PI/180;
}

// Normalized projected orbit shared by the disk, jets, cockpit and scoop camera.
function binaryHoleOrbit(time){
  const phase=(time||0)*Math.PI/4;
  return {x:.24*Math.cos(phase),y:.08*Math.sin(phase)};
}

function paintAccretionDisk(ctx,span,time,phase,palette,paintShadows,frontOpacity=1) {
  const orbit=paintShadows?binaryHoleOrbit(time):null;
  const separation=orbit?Math.abs(orbit.x)/.24:0;
  const crown=(dx,r,shift)=>{
    const q=(dx/r)**2;
    return r*Math.sqrt(.18*Math.log1p(Math.exp((1-q)/.18)))+shift*Math.exp(-.38*q);
  };
  const [halo,outerLeft,left,core,right,outerRight]=palette;
  glow(ctx,0,0,span,halo);
  const heat = ctx.createLinearGradient(-span,0,span,0);
  heat.addColorStop(0,outerLeft);
  heat.addColorStop(.24,left);
  heat.addColorStop(.42,core);
  heat.addColorStop(.64,right);
  heat.addColorStop(1,outerRight);
  ctx.strokeStyle=heat;
  for (let strand=0; strand<30; strand++) {
    const t=strand/29;
    const r=span*(.24+t*.76), lift=span*(paintShadows?.172+t*.045:.17+t*.18);
    const lowerDepth=span*(.18+t*.23)*.73*(paintShadows?.26:1);
    ctx.globalAlpha=(.54+.29*Math.sin(strand*2.7+time*1.6+phase))*(paintShadows?.48:1);
    ctx.lineWidth=1.15+t*.7;
    if(paintShadows){
      const arc=height=>{
        ctx.beginPath();
        for(let i=-54;i<=54;i++){
          const x=i/54*(.59+.41*t);
          const a=crown(x+orbit.x,Math.abs(height/span),-Math.sign(height)*orbit.y);
          const b=crown(x-orbit.x,Math.abs(height/span)*.79,Math.sign(height)*orbit.y);
          ctx.lineTo(x*span,Math.sign(height)*span*Math.max(0,a,b));
        }
        ctx.stroke();
      };
      ctx.globalAlpha*=.82;
      arc(-lift);
      ctx.globalAlpha*=.48;
      arc(lift*.91);
      // A narrow band of the shared disk remains visible between the two shadows.
      ctx.globalAlpha*=.85*separation;
      ctx.beginPath();
      ctx.ellipse(0,0,span*(.115+t*.028),span*(.006+t*.031),0,0,Math.PI*2);
      ctx.stroke();
    }else{
      // Back-side light wraps above the shadow and forms a fainter image below it.
      ctx.beginPath();
      ctx.moveTo(-r,0);
      traceDiskCrown(ctx,r,lift);
      ctx.stroke();
      ctx.globalAlpha*=.52;
      ctx.beginPath();
      ctx.ellipse(0,0,span*(.235+t*.15),lowerDepth,0,.06,Math.PI-.06);
      ctx.stroke();
    }
  }
  ctx.globalAlpha=1;
  if(paintShadows)paintShadows();
  else {
    disc(ctx,0,0,span*.22,'#020309');
    paintPhotonRing(ctx,span*.228,true);
  }
  if(frontOpacity<=0)return;
  ctx.strokeStyle=heat;
  for (let strand=0; strand<29; strand++) {
    const t=strand/28, inner=orbit ? .376 : .22;
    const r=span*(inner+(1-inner)*t);
    const offset=orbit?-.019*orbit.x/.24*span*(1-t):0;
    ctx.globalAlpha=(.58+.27*Math.sin(strand*2.4-time*2+phase))*frontOpacity;
    ctx.lineWidth=.9+t*.52;
    const depth=span*(orbit ? .038+t*.047 : .032+t*.113);
    ctx.beginPath();
    if(orbit){
      for(let j=0;j<=64;j++){
        const angle=Math.PI*j/64,x=(offset+r*Math.cos(angle))/span;
        const left=(x+orbit.x)/.19,right=(x-orbit.x)/.18;
        const bend=.06*orbit.y*(Math.exp(-right*right)-Math.exp(-left*left));
        ctx.lineTo(x*span,depth*Math.sin(angle)+span*bend);
      }
    }else ctx.ellipse(offset,0,r,depth,0,0,Math.PI);
    ctx.stroke();
  }
  ctx.globalAlpha=1;
}

let coreDiskTexture=null;
function paintCachedCoreDisk(ctx,span,phase,palette,frontOpacity) {
  const scale=Math.hypot(ctx.getTransform().a,ctx.getTransform().b);
  const textureScale=Math.min(scale,1000/(span*2.35));
  const key=[span,textureScale,phase,frontOpacity,...palette].join('/');
  if(coreDiskTexture?.key!==key){
    const image=document.createElement('canvas');
    image.width=Math.ceil(span*2.35*textureScale);
    image.height=Math.ceil(span*2.15*textureScale);
    const paint=image.getContext('2d');
    paint.translate(image.width/2,image.height/2);
    paint.scale(textureScale,textureScale);
    paintAccretionDisk(paint,span,0,phase,palette,undefined,frontOpacity);
    coreDiskTexture={key,image,width:image.width/textureScale,height:image.height/textureScale};
  }
  const {image,width,height}=coreDiskTexture;
  ctx.drawImage(image,-width/2,-height/2,width,height);
}

// Anchorage 520's neutron star orbits in the disk plane with the same law as the gas,
// so it moves in the same direction and at the same speed as the disk around it.
const coreDiskTilt=Math.sin(.15);
function coreInfallPosition(span,time=0,phase=0){
  const orbit=span*.62,angle=phase+time*1.35*(span*.161/orbit)**1.5;
  return {angle,orbit,x:Math.cos(angle)*orbit,y:Math.sin(angle)*orbit*coreDiskTilt,front:Math.sin(angle)>=0};
}

function paintCoreInfall(ctx,span,time,phase,{span:beamSpan=span*.27,widthScale=.78}={}){
  const {angle,orbit,x,y}=coreInfallPosition(span,time||0,phase);
  const flatten=orbit*coreDiskTilt;
  // Tidal stream trailing behind it along the orbit.
  ctx.save();
  ctx.lineCap='round';
  for(let i=0;i<24;i++){
    const a0=angle-i*.03,a1=angle-(i+1)*.03;
    ctx.globalAlpha=.55*(1-i/24);
    ctx.strokeStyle=i<6?'#dcf5ff':'#ffb16b';
    ctx.lineWidth=Math.max(.6,span*.009)*(1-i/30);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a0)*orbit,Math.sin(a0)*flatten);
    ctx.lineTo(Math.cos(a1)*orbit,Math.sin(a1)*flatten);
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.translate(x,y);
  const radius=Math.max(2.2,span*.017);
  const palette=polarPalette('0:0:520:0/companion/0');
  glow(ctx,0,0,radius*6,palette.jet+'88');
  paintPolarBeams(ctx,'Neutron star','0:0:520:0/companion/0',time,phase,beamSpan,radius,palette,widthScale);
  if(!plasmaCore(ctx,'Compact core','0:0:520:0/companion/0',time,radius,palette.jet)){
    disc(ctx,0,0,radius,palette.core);
    disc(ctx,-radius*.2,-radius*.2,radius*.42,'#ffffff');
  }
  ctx.restore();
}

// Extra light stays off the shadow so the hole remains black.
function clipOutsideShadow(ctx,span){
  ctx.beginPath();
  ctx.rect(-span*4,-span*4,span*8,span*8);
  ctx.arc(0,0,span*.23,0,Math.PI*2,true);
  ctx.clip('evenodd');
}

function traceDiskCrown(ctx,r,lift){
  const shoulder=Math.min(r*.85,lift*1.24);
  ctx.bezierCurveTo(-shoulder,0,-lift*.92,-lift,0,-lift);
  ctx.bezierCurveTo(lift*.92,-lift,shoulder,0,r,0);
}

// Re-traces the disk's front strands and lensed back arcs with an extra light.
function paintDiskLight(ctx,span,light,strands,reach,depth,lift,frontAlpha,backAlpha){
  ctx.strokeStyle=light;
  for(let strand=0;strand<strands;strand++){
    const t=strand/(strands-1),r=span*(.22+t*(reach+.07));
    ctx.globalAlpha=frontAlpha*(1-t*(reach<.5?1:.4));
    ctx.lineWidth=.9+t*.52;
    ctx.beginPath();ctx.ellipse(0,0,r,span*(.032+t*(depth+.008)),0,0,Math.PI);ctx.stroke();
  }
  for(let strand=0;strand<strands+1;strand++){
    const t=strand/strands,r=span*(.24+t*(reach+.05)),rise=span*(.17+t*lift);
    ctx.globalAlpha=backAlpha*(1-t*(reach<.5?1:.5));
    ctx.lineWidth=1.15+t*.7;
    ctx.beginPath();
    ctx.moveTo(-r,0);
    traceDiskCrown(ctx,r,rise);
    ctx.stroke();
  }
}

// Quasars: a blue-white glow behind the hole (drawn before the disk), then a white-hot inner disk,
// plasma knots travelling out along the jets and a helical thread around each jet.
function paintQuasarHalo(ctx,span){
  const halo=ctx.createRadialGradient(0,0,span*.15,0,0,span*1.5);
  halo.addColorStop(0,'#f4f7ffb0');halo.addColorStop(.25,'#b9c8ff55');halo.addColorStop(.6,'#8a9cff18');halo.addColorStop(1,'#8a9cff00');
  disc(ctx,0,0,span*1.5,halo);
}
function paintQuasarHighlights(ctx,span,time,phase){
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  const light=ctx.createLinearGradient(-span*.7,0,span*.7,0);
  light.addColorStop(0,'#cfe0ff00');light.addColorStop(.3,'#f4f8ff');light.addColorStop(.6,'#dfe8ff90');light.addColorStop(1,'#cfe0ff00');
  ctx.save();
  clipOutsideShadow(ctx,span);
  paintDiskLight(ctx,span,light,16,.4,.06,.1,.4,.3);
  ctx.restore();
  ctx.globalCompositeOperation='source-over';
  paintQuasarJets(ctx,span,time,phase,0,true);
  ctx.globalCompositeOperation='lighter';
  ctx.rotate(-Math.PI/2);
  ctx.filter='blur(.6px)';
  ctx.strokeStyle='#d6dcff';
  ctx.lineWidth=Math.max(.6,span*.006);
  ctx.globalAlpha=.2;
  for(const side of [-1,1]){
    for(const strand of [0,Math.PI]){
      ctx.beginPath();
      for(let i=0;i<=80;i++){
        const distance=span*(.27+i/80*2.3);
        const width=span*.085*(.35+.5*(distance/span));
        const offset=Math.sin(distance/span*9-time*3*side+strand+phase)*width*.7;
        if(i===0)ctx.moveTo(side*distance,offset);else ctx.lineTo(side*distance,offset);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Relativistic beaming brightens the approaching (left) side of the disk; small hot spots orbit
// in front of the hole, and a thin photon ring spans the top of the shadow from disk to disk.
function paintSupermassiveHighlights(ctx,span,time,id){
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  const light=ctx.createLinearGradient(-span,0,span*.25,0);
  light.addColorStop(0,'#ffe9c400');light.addColorStop(.25,'#fff0d8');light.addColorStop(.55,'#ffd9a060');light.addColorStop(1,'#ffc27a00');
  ctx.save();
  clipOutsideShadow(ctx,span);
  paintDiskLight(ctx,span,light,29,.71,.105,.18,.35,.22);
  ctx.restore();
  for(let i=0;i<7;i++){
    const roll=key=>F.random(id+'/hotspot/'+i+'/'+key);
    const orbit=span*(.3+roll('r')*.55);
    const angle=roll('a')*Math.PI*2+time*.9*(span*.3/orbit)**1.5;
    if(Math.sin(angle)<0)continue;
    const hx=-Math.cos(angle)*orbit,hy=Math.sin(angle)*orbit*(.04+.105*(orbit/span));
    ctx.globalAlpha=Math.cos(angle)>0?.45:.18;
    const spot=ctx.createRadialGradient(hx,hy,0,hx,hy,span*.025);
    spot.addColorStop(0,'#fff3dc');spot.addColorStop(.4,'#ffd08a66');spot.addColorStop(1,'#ff8a3a00');
    ctx.fillStyle=spot;
    ctx.beginPath();ctx.ellipse(hx,hy,span*.025,span*.01,0,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=.7+.2*Math.sin(time*3);
  ctx.strokeStyle='#fff4dc';
  ctx.lineWidth=Math.max(.6,span*.004);
  ctx.shadowColor='#ffcf8a';
  ctx.shadowBlur=span*.03;
  ctx.beginPath();ctx.arc(0,0,span*.226,Math.PI*.97,Math.PI*2.03);ctx.stroke();
  ctx.restore();
}

// The ray traced hole with its jets: the far jet passes behind the disk, the near one over it.
function paintTracedHole(ctx,span,type,id,time,phase,palette,companionFront,coreBeam,front){
  const name=Object.keys(accretionDiskPalettes).find(key=>accretionDiskPalettes[key]===palette);
  const model=SpaceModels.hole(ctx,span,type,id,time,name,front);
  if(!model)return false;
  const jets=near=>{
    if(type!=='Quasar'&&type!=='Binary black hole'&&id!=='0:0:520:0')return;
    const orbit=type==='Binary black hole'?binaryHoleOrbit(model.time):null;
    for(const side of orbit?[-1,1]:[0]){
      ctx.save();
      if(orbit)ctx.translate(side*span*orbit.x,side*span*orbit.y);
      ctx.beginPath();
      ctx.rect(-span*40,near?-span*40:0,span*80,span*40);
      ctx.clip();
      paintQuasarJets(ctx,orbit?span*.62:span,time,phase+side*.9,orbit?.76:1,id==='0:0:520:0');
      ctx.restore();
    }
  };
  jets(false);
  if(companionFront===false)paintCoreInfall(ctx,span,time,phase,coreBeam);
  model.draw();
  jets(true);
  if(companionFront)paintCoreInfall(ctx,span,time,phase,coreBeam);
  return true;
}

function compactMotionSpan(type,mode,maxRadius,id) {
  if(mode==='nova')return Math.min(maxRadius*.80,100);
  return Math.min(maxRadius,type==='Supermassive black hole'?178:mode==='disk'?110:mode==='polar'?130:75);
}

function paintCompactMotion(ctx, x, y, type, source, time, maxRadius, active = true, planeAngle = orbitalPlaneAngle(source.id??source), diskPalette, showCoreCompanion = false, polarVariant, coreBeam, diskFrontOpacity=1) {
  const id=source.id??source;
  const mode = compactMotionType(type);
  const palette=mode==='polar'?polarPalette(id,polarVariant):
    type==='Magnetar'?magnetarPalette(id,polarVariant):null;
  const color=palette?.core??F.classes[type];
  const phase = F.random(id + '/compact-motion') * Math.PI * 2;
  const span = compactMotionSpan(type,mode,maxRadius,id);
  const coreCompanion=id==='0:0:520:0'&&showCoreCompanion;
  const companionFront=coreCompanion&&coreInfallPosition(span,time||0,phase).front;

  ctx.save();
  ctx.translate(x,y);
  if (mode === 'disk') {
    active=active&&type!=='Black hole';
    const palette=diskPalette??accretionDiskPalette(type,id);
    ctx.rotate(planeAngle);
    if(active&&paintTracedHole(ctx,span,type,id,time||0,phase,palette,coreCompanion?companionFront:null,coreBeam,diskFrontOpacity)){
      ctx.restore();
      return;
    }
    if (type==='Quasar') paintQuasarHalo(ctx,span);
    if (type==='Quasar'||id==='0:0:520:0') {
      paintQuasarJets(ctx,span,time,phase,1,id==='0:0:520:0');
    }
    if(coreCompanion&&!companionFront)paintCoreInfall(ctx,span,time,phase,coreBeam);
    // The classic disk turns the other way, so mirror it to match the neutron star.
    ctx.save();
    if(coreCompanion)ctx.scale(-1,1);
    const matrix=ctx.getTransform();
    const disk=StellarPlasma.prepare(span*1.12/1.77,active?type:'Black hole',id,false,palette[4],diskFrontOpacity,Math.hypot(matrix.a,matrix.b));
    if(type==='Binary black hole'){
      const orbit=binaryHoleOrbit(time);
      for(const side of [-1,1]){
        ctx.save();
        ctx.translate(side*span*orbit.x,side*span*orbit.y);
        paintQuasarJets(ctx,span*.62,time,phase+side*.9,.76);
        ctx.restore();
      }
      if(disk)disk(ctx,0,0,time);
      else paintAccretionDisk(ctx,span,time,phase,palette,()=>{
        const shadows=[[-1,span*.155],[1,span*.117]];
        if(orbit.y<0)shadows.reverse();
        for(const [side,radius] of shadows){
          ctx.save();
          ctx.translate(side*span*orbit.x,side*span*orbit.y);
          disc(ctx,0,0,radius,'#020309');
          paintPhotonRing(ctx,radius*1.04,true);
          ctx.restore();
        }
      },diskFrontOpacity);
    } else if(disk){
      disk(ctx,0,0,time);
    } else if (active) {
      if(id==='0:0:520:0')paintCachedCoreDisk(ctx,span,phase,palette,diskFrontOpacity);
      else paintAccretionDisk(ctx,span,time,phase,palette,undefined,diskFrontOpacity);
      if(type==='Supermassive black hole')paintSupermassiveHighlights(ctx,span,time||0,id);
      else if(type==='Quasar')paintQuasarHighlights(ctx,span,time||0,phase);
    }
    ctx.restore();
    if(companionFront)paintCoreInfall(ctx,span,time,phase,coreBeam);
    if(!active&&!disk){
      disc(ctx,0,0,span*.16,'#020309');
      paintPhotonRing(ctx,span*.167,false);
    }
  } else if(mode==='nova'){
    ctx.rotate(planeAngle);
    SpaceWorlds.nova(ctx,span,id,time||0,source.type===type?source:{id,type});
  } else if(mode==='magnetar'){
    SpaceModels.magnetar(ctx,span,time||0,phase,palette,id);
  } else {
    const pulse = .5 + .5*Math.sin(phase + time*(type === 'Pulsar' ? 3.2 : 2.1));
    glow(ctx,0,0,span*(.39+pulse*.15),(palette?.jet??color)+'94');
    const radius = 4.25 + pulse*.65;
    paintPolarBeams(ctx,type,id,time,phase,span,radius,palette);
    if(!plasmaCore(ctx,'Compact core',id,time,radius,palette.jet)){
      disc(ctx,0,0,radius,color);
      disc(ctx,-1,-1.5,1.8,'#f1ffff');
    }
  }
  ctx.restore();
}
const cometIce={hi:'#f3fcff',mid:'#9caeba',dark:'#374052',facetHi:'#deefff48',rim:'#d6faff90'};
function paintOrbitalComet(ctx,x,y,r,id,angle,activity,time=0){
  if(SpaceModels.comet(ctx,x,y,r,id,angle,time,activity,true))return;
  const key='comet/'+id;
  let entry=fragmentFieldCache.get(key);
  if(!entry){
    const canvas=document.createElement('canvas');
    canvas.width=480;canvas.height=192;
    const g=canvas.getContext('2d');
    g.translate(72,96);
    {
      g.globalCompositeOperation='lighter';
      // A straight ion tail and a softer, swept-back fan of dust.
      for(const [length,bend,spread,color] of [[295,-46,52,'#ffd7a3'],[400,0,15,'#84cbff']]){
        const fade=g.createLinearGradient(0,0,length,0);
        fade.addColorStop(0,color+'24');fade.addColorStop(.38,color+'0b');fade.addColorStop(1,color+'00');
        g.strokeStyle=fade;
        for(let i=0;i<80;i++){
          const dy=(F.random(key+i)+F.random(key+'dust'+i)-1)*spread;
          g.lineWidth=1+F.random(key+'width'+i)*3;
          g.beginPath();g.moveTo(0,0);
          g.quadraticCurveTo(length*.36,dy*.36,length,bend+dy);g.stroke();
        }
      }
    }
    const nucleus=document.createElement('canvas');
    nucleus.width=nucleus.height=112;
    const rock=nucleus.getContext('2d');
    paintAsteroidRock(rock,56,56,24,id,cometIce,-.86,-.25);
    glow(rock,42,52,23,'#c6ebffac');
    entry={canvas,nucleus};
    if(fragmentFieldCache.size>=18)fragmentFieldCache.delete(fragmentFieldCache.keys().next().value);
    fragmentFieldCache.set(key,entry);
  }
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  if(activity>0){
    ctx.save();
    ctx.globalAlpha*=Math.sqrt(activity);
    glow(ctx,0,0,r*(2+3*activity),'#6dbfffbc');
    // Keep the unresolved base of the tail connected to the tiny nucleus.
    const plume=ctx.createLinearGradient(0,0,r*(3+8*activity),0);
    plume.addColorStop(0,'#def7ffb0');plume.addColorStop(1,'#93cdff00');
    ctx.fillStyle=plume;
    ctx.fillRect(0,-r*.45,r*(3+8*activity),r*.9);
    ctx.scale(.45+3.1*activity,1+activity);
    ctx.drawImage(entry.canvas,-3*r,-4*r,20*r,8*r);
    ctx.restore();
  }
  ctx.drawImage(entry.nucleus,-r*2.33,-r*2.33,4.66*r,4.66*r);
  ctx.restore();
}
function paintComet(ctx,x,y,r,comet,id,angle,time,activity=comet.active?1:0) {
  if(SpaceModels.comet(ctx,x,y,r,id,angle,time,activity))return;
  const roll=tag=>F.random(id+'/comet-art/'+tag);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  const detailed=StellarPlasma.enabled&&!StellarPlasma.failed&&r>=5;
  if(activity>0){
    ctx.save();
    ctx.globalAlpha*=Math.sqrt(activity);
    glow(ctx,0,0,r*2.35,'#c7e9fd86');
    ctx.scale(.13+.87*activity,1);
    if(detailed){
      ctx.save();
      ctx.globalCompositeOperation='lighter';
      for(const [length,width,color,bend] of [[8,1.5,'#ffcc91',-.87],[11,.53,'#79bbff',0]]){
        const gradient=ctx.createLinearGradient(0,0,r*length,0);
        gradient.addColorStop(0,color+'2a');gradient.addColorStop(.23,color+'18');gradient.addColorStop(1,color+'00');
        ctx.strokeStyle=gradient;
        for(let i=0;i<90;i++){
          const a=(roll(i+'tail')-.5)*width;
          ctx.lineWidth=r*(.015+.11*roll(i+'line')**3);
          ctx.beginPath();ctx.moveTo(0,0);
          ctx.bezierCurveTo(r,0,r*length*.4,a*r*.9,r*length,(a*1.4+bend)*r);ctx.stroke();
        }
      }
      ctx.restore();
    }else for(const [length,spread,color,sweep] of [[7,1.35,'#d9b795',0],[10,.42,'#77caff',0]]){
      const haze=ctx.createLinearGradient(0,0,r*length,0);
      haze.addColorStop(0,color+'9c');
      haze.addColorStop(1,color+'00');
      ctx.fillStyle=haze;
      ctx.beginPath();
      ctx.moveTo(-r*.25,0);
      ctx.quadraticCurveTo(r*length*.36,-r*spread,r*length,r*sweep);
      ctx.quadraticCurveTo(r*length*.30,r*spread,-r*.25,0);
      ctx.fill();
    }
    for(let i=0;i<36;i++){
      const drift=(roll('jet/'+i)+(time||0)*(.12+roll('speed/'+i)*.14))%1;
      const spread=(roll('spread/'+i)-.5)*r*drift*1.6;
      ctx.globalAlpha=(1-drift)*.57*Math.sqrt(activity);
      disc(ctx,r*(.5+drift*6),spread,.02*r+roll('grain/'+i)*r*.044,'#e1edec');
    }
    ctx.restore();
  }
  ctx.rotate((time||0)*.16);
  ctx.beginPath();
  for(let i=0;i<18;i++){
    const a=i/18*Math.PI*2,edge=r*(.76+roll('edge/'+i)*.27);
    const px=Math.cos(a)*edge,py=Math.sin(a)*edge*.78;
    if(i===0)ctx.moveTo(px,py);
    else ctx.lineTo(px,py);
  }
  ctx.closePath();
  if(detailed){paintAsteroidRock(ctx,0,0,r,id,cometIce,-.86,-.25);ctx.restore();return;}
  const rock=ctx.createLinearGradient(-r,-r,r,r);
  rock.addColorStop(0,'#a5afb0');
  rock.addColorStop(.42,'#646771');
  rock.addColorStop(1,'#282433');
  ctx.fillStyle=rock;
  ctx.fill();
  ctx.clip();
  for(let i=0;i<35;i++){
    disc(ctx,(roll('x/'+i)*2-1)*r,(roll('y/'+i)*2-1)*r,r*(.03+roll('grain/'+i)*.14),i%3?'#1e21362c':'#d5e0dc55');
  }
  ctx.restore();
}
// half<0 paints only the upper jet (seen in front of the disk), half>0 only the
// lower one (behind it), so callers can sandwich the disk between the two.
function paintProtostarJets(ctx,x,y,r,planeAngle,time=0,half=0) {
  ctx.save();
  ctx.translate(x,y);
  const tilt=planeAngle+Math.sin(time*.47)*.085;
  ctx.rotate(tilt);
  if(half){
    const reach=r*16;
    ctx.beginPath();
    ctx.rect(-reach,half<0?-reach:0,reach*2,reach);
    ctx.clip();
  }
  const plume=StellarPlasma.plume('protostar',planeAngle,'#ffc980');
  if(plume)paintJetPair(ctx,plume,Math.PI*.5,time,r*.96,r*11.6,r*.56);
  else for(const side of [-1,1]){
    const length=r*11.6;
    const jet=ctx.createLinearGradient(0,side*r,0,side*length);
    jet.addColorStop(0,'#fff2cbe0');
    jet.addColorStop(.24,'#edc29099');
    jet.addColorStop(1,'#be9eff00');
    ctx.fillStyle=jet;
    ctx.beginPath();
    const sway=Math.sin(time*.7)*r*.16;
    ctx.moveTo(-r*.21,side*r*.99);
    ctx.quadraticCurveTo(-r*.31+sway,side*r*3,-r*.09+sway,side*length);
    ctx.lineTo(r*.09+sway,side*length);
    ctx.quadraticCurveTo(r*.34+sway,side*r*2,r*.20,side*r*.99);
    ctx.fill();
    for(let i=0;i<5;i++){
      const motion=(i*.196+time*.075)%1;
      const distance=r*(1.6+motion*9.5),size=r*(.14+motion*.23);
      const offset=sway*motion+Math.sin(i*1.3+side-time*1.2)*r*.12;
      ctx.globalAlpha=Math.min(1,motion*9)*(1-motion)**1.4;
      glow(ctx,offset,side*distance,size*2.7,'#d7e4f782');

    }
    ctx.globalAlpha=1;
  }
  paintPolarDust(ctx,Math.PI*.5,.5,r*5.7,r,time*.55,0,{core:'#fff4d7',jet:'#e1bc9c'},1.13);
  ctx.restore();
}

function paintLightEater(ctx,x,y,r,time) {
  const plasma=StellarPlasma.prepare(r,'Light-Eater','in-between');
  if(plasma)plasma(ctx,x,y,time);
  else{
    glow(ctx,x,y,r*1.65,'#ef123e55');
    disc(ctx,x,y,r,'#020409');
  }
  for(let i=0;i<125;i++){
    const seed=F.random('light-eater/'+i),phase=(seed+(time||0)*(.15+seed*.1))%1;
    const angle=i*2.39996+phase*5.4;
    const range=r*(1.55-phase*1.5);
    ctx.strokeStyle=i%5===0?'#e4f0ff':'#8faeca';
    ctx.globalAlpha=Math.sin(phase*Math.PI)*(.23+.50*seed)*(plasma?.57:1);
    ctx.lineWidth=.55+seed*1.15;
    ctx.beginPath();
    ctx.moveTo(x+Math.cos(angle)*range,y+Math.sin(angle)*range);
    ctx.quadraticCurveTo(x+Math.cos(angle+.085)*range*.96,y+Math.sin(angle+.085)*range*.96,
      x+Math.cos(angle+.17)*range*.91,y+Math.sin(angle+.17)*range*.91);
    ctx.stroke();
  }
  ctx.globalAlpha=1;
  if(plasma)return;
  for(let ring=0;ring<3;ring++){
    ctx.beginPath();
    for(let i=0;i<=144;i++){
      const a=i/144*Math.PI*2;
      const rim=r*(1+ring*.025+.035*Math.sin(a*7)+.018*Math.sin(a*21+ring+(time||0)*1.5)+.013*Math.sin(a*37));
      const px=x+Math.cos(a)*rim,py=y+Math.sin(a)*rim;
      if(i)ctx.lineTo(px,py);
      else ctx.moveTo(px,py);
    }
    ctx.strokeStyle=['#a5143c','#f92d4e','#ff8a86'][ring];
    ctx.lineWidth=r*[.062,.033,.011][ring];
    ctx.stroke();
  }
}
function paintNeutronPair(ctx,star,x,y,r,time,beamSpan=r*.87,mark){
  const phase=(time||0)*5.8;
  if(StellarPlasma.enabled&&!StellarPlasma.failed){
    ctx.save();ctx.translate(x,y);
    ctx.globalCompositeOperation='lighter';
    // A pair of tapering magnetospheric wakes in the actual orbital plane.
    // Avoid a detached, permanently closed wire ring behind the two bodies.
    for(const side of [-1,1]){
      const color=polarPalette(side<0?star.id:star.id+'/companion/0',side<0?star.polarVariant:star.companions[0].polarVariant).jet;
      const trail=ctx.createRadialGradient(side*r*.61*Math.cos(phase),side*r*.25*Math.sin(phase),0,
        side*r*.61*Math.cos(phase),side*r*.25*Math.sin(phase),r*.78);
      trail.addColorStop(0,color+'c4');trail.addColorStop(.51,color+'44');trail.addColorStop(1,color+'00');
      ctx.strokeStyle=trail;
      for(let i=0;i<11;i++){
        ctx.lineWidth=r*(i<2?.039:.006);
        ctx.globalAlpha=i<2?.058:.12;
        ctx.beginPath();
        for(let j=0;j<=23;j++){
          const u=j/23,a=phase-u*(1.38+.28*Math.sin(i*3.71));
          const spread=(.12*Math.sin(i*4.6)+.06*Math.sin(i*7.8+u*7.5+time*2.4))*u;
          const orbit=1+.22*u+spread;
          const dx=side*r*.61*orbit*Math.cos(a),dy=side*r*.25*(orbit*Math.sin(a)+spread);
          if(!j)ctx.moveTo(dx,dy);else ctx.lineTo(dx,dy);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  const companion=star.companions[0];
  const components=[[star,star.id,-1],[companion,star.id+'/companion/0',1]];
  if(Math.sin(phase)<0)components.reverse();
  for(const [body,id,side] of components){
    const offsetX=side*r*.61*Math.cos(phase);
    const offsetY=side*r*.25*Math.sin(phase);
    mark?.(side<0?'primary':'companion-0',x+offsetX,y+offsetY,5);
    paintCompactMotion(ctx,x+offsetX,y+offsetY,body.type,id,time,beamSpan,true,undefined,undefined,false,body.polarVariant);
  }
}
// A red giant always sheds: that is what ends its life.
const sheddingOdds={'Red giant':1,'Orange giant':.21,'Blue giant':.09,'Red supergiant':.38,'Blue supergiant':.16,
  'Asymptotic giant':1,'Mira variable':1,'Hypergiant':1,'Born-again giant':1};
function sheddingGiant(type,id){
  const chance=sheddingOdds[type]??0;
  return chance>0&&F.random(id+'/ejected-envelope')<chance;
}

function paintSheddingGiant(ctx,x,y,r,type,id,time){
  const roll=tag=>F.random(id+'/shedding/'+tag);
  const phase=roll('phase')*Math.PI*2;
  const live=time??0;
  const brightness=.63*Math.sin(phase+live*Math.PI*2/(32+roll('cycle')*22))+
    .37*Math.sin(phase*.74+live*Math.PI*2/(68+roll('slow')*32));
  const color=F.classes[type];
  ctx.save();
  ctx.translate(x,y);
  ctx.lineCap='round';
  for(let plume=0;plume<5;plume++){
    const cycle=(roll(plume+'/delay')+live/(40+roll(plume+'/period')*32))%1;
    const start=roll(plume+'/angle')*Math.PI*2;
    const range=.48+roll(plume+'/arc')*1.52;
    const reach=r*(1.025+cycle*.95);
    const strength=Math.sin(cycle*Math.PI)**.9;
    ctx.beginPath();
    for(let i=0;i<=36;i++){
      const angle=start+range*i/36;
      const wave=1+.09*Math.sin(angle*5+plume)+.045*Math.sin(angle*11+phase);
      const px=Math.cos(angle)*reach*wave,py=Math.sin(angle)*reach*wave;
      if(i)ctx.lineTo(px,py);
      else ctx.moveTo(px,py);
    }
    const fade=ctx.createLinearGradient(Math.cos(start)*reach,Math.sin(start)*reach,
      Math.cos(start+range)*reach,Math.sin(start+range)*reach);
    fade.addColorStop(0,color+'00');
    fade.addColorStop(.46,color+'90');
    fade.addColorStop(1,color+'00');
    ctx.strokeStyle=fade;
    for(const [width,opacity] of [[.23,.19],[.11,.26],[.043,.31]]){
      ctx.globalAlpha=opacity*strength;
      ctx.lineWidth=r*width;
      ctx.stroke();
    }
  }
  ctx.globalAlpha=1;
  if(brightness>0){
    ctx.globalAlpha=brightness*.48;
    ctx.globalCompositeOperation='screen';
    glow(ctx,0,0,r*1.88,color+'ae');
  }else{
    ctx.globalAlpha=-brightness*.44;
    disc(ctx,0,0,r,'#23121d');
  }
  ctx.restore();
}

function paintCircumstellarBelt(ctx,x,y,r,angle,id,time=0){
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  if(SpaceModels.starBelt(ctx,r,id,time)){
    ctx.restore();
    return;
  }
  const roll=tag=>F.random(id+'/stellar-belt-art/'+tag);
  ctx.scale(1,.23);
  const dust=ctx.createRadialGradient(0,0,r*.75,0,0,r);
  dust.addColorStop(0,'#8f827000');
  dust.addColorStop(.28,'#b1a08a31');
  dust.addColorStop(.75,'#897b6948');
  dust.addColorStop(1,'#8f827000');
  disc(ctx,0,0,r,dust);
  for(let i=0;i<460;i++){
    const phase=roll(i+'/angle')*Math.PI*2;
    const orbit=r*(.77+roll(i+'/orbit')*.21);
    const rock=Math.max(.23,r*(.001+roll(i+'/size')**5*.005));
    ctx.globalAlpha=.23+roll(i+'/light')*.65;
    ctx.fillStyle=['#a69683','#d6c6b7','#806d62','#c5b7a3'][i%4];
    ctx.beginPath();
    ctx.ellipse(Math.cos(phase)*orbit,Math.sin(phase)*orbit,rock,rock*2.35,phase,0,Math.PI*2);
    ctx.fill();
  }
  ctx.restore();
}
function prepareSingularityPass(job,system){
  const sourceId=job.sourceId??(job.type===system.type?'primary':'compact-core');
  const source=F.harvestStellarObject(system,sourceId)??{id:system.id+'/compact-core',type:job.type};
  const {id,polarVariant:variant}=source;
  const polar=compactMotionType(job.type)==='polar';
  const magnetar=job.type==='Magnetar';
  const blackHole=!polar&&!magnetar;
  const hasJet=!blackHole||['Quasar','Binary black hole'].includes(job.type)||id==='0:0:520:0';
  const color=polar?polarPalette(id,variant).jet:
    magnetar?magnetarPalette(id,variant).jet:'#c7c0ff';
  const dust=Array.from({length:144},(_,i)=>{
    const roll=tag=>F.random(id+'/tapping/'+i+'/'+tag);
    return {depth:roll('depth'),angle:roll('angle')*Math.PI*2,
      radius:.14+roll('radius')*.86,speed:.58+roll('speed')*.6,light:.11+roll('light')*.54};
  });
  const active=blackHole&&blackHoleActive(source);
  return {id,type:job.type,active,hasJet,color,dust,variant};
}

function paintJetInterior(ctx,width,height,color,dust,time,entry){
  const reach=Math.hypot(width,height)*.72;
  const x=width*(.50+Math.sin(time*.66)*.018);
  const y=height*(.48+Math.cos(time*.54)*.024);
  const spin=time*2.7;
  const wall=(depth,lane,offset=1)=>{
    const angle=lane+spin-depth*5.2;
    const spread=reach*(.032+depth**1.45*1.35)*offset;
    const radius=spread*(1+.11*Math.cos(lane*3-depth*5)+.07*Math.sin(lane*5+depth*7));
    return [x+Math.cos(angle)*radius,y+Math.sin(angle)*radius*.84];
  };
  ctx.save();
  ctx.globalAlpha=entry;
  const wash=ctx.createRadialGradient(x,y,0,x,y,reach);
  wash.addColorStop(0,'#04050cf4');
  wash.addColorStop(.19,'#090a19dc');
  wash.addColorStop(.57,color+'48');
  wash.addColorStop(1,color+'70');
  ctx.fillStyle=wash;
  ctx.fillRect(0,0,width,height);

  // The wall is projected from the jet axis. Ribs translate toward the cockpit
  // while the asymmetric filaments rotate around the full circumference.
  for(let i=0;i<18;i++){
    const lane=i*Math.PI/9;
    ctx.beginPath();
    for(let n=0;n<=22;n++)ctx.lineTo(...wall(n/22,lane));
    for(let n=22;n>=0;n--)ctx.lineTo(...wall(n/22,lane+.19));
    ctx.closePath();
    ctx.fillStyle=color;
    ctx.globalAlpha=entry*(.075+.095*(.5+.5*Math.sin(i*2.3+time*1.5)));
    ctx.fill();
    ctx.globalAlpha=entry*(.21+.24*(.5+.5*Math.sin(i*2.3+time*1.5)));
    ctx.strokeStyle=color;
    ctx.lineWidth=.8+(i%3)*.65;
    ctx.beginPath();
    for(let n=1;n<=24;n++)ctx.lineTo(...wall(n/24,lane));
    ctx.stroke();
  }
  ctx.strokeStyle=color;
  for(let i=0;i<12;i++){
    const depth=(i/12+time*.46)%1;
    ctx.globalAlpha=entry*Math.sin(depth*Math.PI)*.21;
    ctx.lineWidth=.6+depth*2.8;
    ctx.beginPath();
    for(let n=0;n<=54;n++)ctx.lineTo(...wall(depth,n*Math.PI/27));
    ctx.closePath();
    ctx.stroke();
  }
  ctx.lineCap='round';
  for(const grain of dust){
    const depth=(grain.depth+time*.36*grain.speed)%1;
    const offset=.68+grain.radius*.4;
    ctx.globalAlpha=entry*grain.light*Math.sin(Math.PI*depth)**.65;
    ctx.lineWidth=.6+depth*2.4;
    ctx.beginPath();
    ctx.moveTo(...wall(depth,grain.angle,offset));
    ctx.lineTo(...wall(depth+.014+.04*depth,grain.angle,offset));
    ctx.stroke();
  }
  ctx.restore();
}

// Keep independent sky textures for the cockpit and the catalogue overlay.
const binaryLenses=new Map();
function prepareBinaryLens({ctx,width,height},x,y,span,angle){
  const key=ctx.canvas.id==='system-art'?'cockpit':'preview';
  if(!binaryLenses.has(key))binaryLenses.set(key,createHarvestLens()??createSoftwareHarvestLens());
  const lens=binaryLenses.get(key);
  const reach=span*1.55;
  const sx=ctx.canvas.width/width,sy=ctx.canvas.height/height;
  const left=Math.max(0,Math.floor((x-reach)*sx)),top=Math.max(0,Math.floor((y-reach)*sy));
  const w=Math.min(ctx.canvas.width,Math.ceil((x+reach)*sx))-left;
  const h=Math.min(ctx.canvas.height,Math.ceil((y+reach)*sy))-top;
  if(w<2||h<2)return null;
  const sky=document.createElement('canvas');
  sky.width=w;sky.height=h;
  sky.getContext('2d').drawImage(ctx.canvas,left,top,w,h,0,0,w,h);
  lens.capture(sky,w,h);
  const cos=Math.cos(angle),sin=Math.sin(angle);
  return time=>{
    const orbit=binaryHoleOrbit(time);
    const dx=orbit.x*cos-orbit.y*sin,dy=orbit.x*sin+orbit.y*cos;
    ctx.save();
    ctx.setTransform(1,0,0,1,left,top);
    lens.draw(ctx,w,h,x*sx-left,y*sy-top,span*sx,1,{dx,dy});
    ctx.restore();
  };
}

let harvestLens;
function prepareHarvestLens({ctx,width,height}){
  if(harvestLens===undefined)harvestLens=createHarvestLens();
  const lens=harvestLens??createSoftwareHarvestLens();
  lens.capture(ctx.canvas,width,height);
  return lens.draw;
}

function createHarvestLens(){
  const target=document.createElement('canvas');
  const gl=target.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true});
  if(!gl)return null;
  const shader=(type,source)=>{
    const stage=gl.createShader(type);
    gl.shaderSource(stage,source);
    gl.compileShader(stage);
    return stage;
  };
  const vertex=shader(gl.VERTEX_SHADER,`
    attribute vec2 point;
    varying vec2 uv;
    void main(){uv=point*.5+.5;gl_Position=vec4(point,0.,1.);}
  `);
  const fragment=shader(gl.FRAGMENT_SHADER,`
    precision mediump float;
    uniform sampler2D sky;
    uniform vec2 center;
    uniform vec2 metric;
    uniform float well;
    uniform float proximity;
    uniform vec2 pairAxis;
    varying vec2 uv;
    vec2 deflection(vec2 delta,float mass){
      float d2=dot(delta,delta);
      float fade=max(0.,1.-d2/1.69);
      return delta*(mass*fade*fade/(d2+.012));
    }
    void main(){
      vec2 ray=(uv-center)*metric;
      if(pairAxis.x!=0.||pairAxis.y!=0.){
        // Sum the two deflections before sampling so neither lens overwrites the other.
        vec2 p=ray/well;
        vec2 pull=deflection(p+pairAxis,.112)+deflection(p-pairAxis,.084);
        vec2 source=uv-pull*well/metric;
        gl_FragColor=texture2D(sky,1.-abs(mod(source,2.)-1.));
        return;
      }
      float radius=max(length(ray),0.008);
      float bend=proximity*well*well/(radius*radius+well*well*.12);
      float drag=proximity*.58*exp(-radius/(well*2.7));
      vec2 deflected=mat2(cos(drag),-sin(drag),sin(drag),cos(drag))*ray;
      vec2 lookup=center+(deflected*(1.-bend*1.48))/metric;
      vec2 folded=1.-abs(mod(lookup,2.)-1.);
      gl_FragColor=texture2D(sky,folded);
    }
  `);
  const program=gl.createProgram();
  gl.attachShader(program,vertex);
  gl.attachShader(program,fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
  gl.useProgram(program);
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const point=gl.getAttribLocation(program,'point');
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point,2,gl.FLOAT,false,0,0);
  const texture=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  const uniform=Object.fromEntries(['center','metric','well','proximity','pairAxis'].map(name=>[name,gl.getUniformLocation(program,name)]));
  return {
    capture(canvas,width,height){
      const resolution=Math.min(1,1400/Math.max(width,height));
      target.width=Math.max(1,Math.round(width*resolution));
      target.height=Math.max(1,Math.round(height*resolution));
      gl.viewport(0,0,target.width,target.height);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
    },
    draw(ctx,width,height,x,y,radius,approach,pair){
      if(gl.isContextLost())return false;
      gl.uniform2f(uniform.pairAxis,pair?.dx??0,-(pair?.dy??0));
      const scale=Math.min(width,height);
      gl.uniform2f(uniform.center,x/width,1-y/height);
      gl.uniform2f(uniform.metric,width/scale,height/scale);
      gl.uniform1f(uniform.well,radius/scale);
      gl.uniform1f(uniform.proximity,approach);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      ctx.drawImage(target,0,0,width,height);
      return true;
    },
  };
}

function createSoftwareHarvestLens(){
  const target=document.createElement('canvas');
  const paint=target.getContext('2d',{alpha:false,willReadFrequently:true});
  let sky,frame;
  const reflect=(value,size)=>{
    const limit=size-1;
    const wrapped=((value%(limit*2))+limit*2)%(limit*2);
    return Math.round(limit-Math.abs(wrapped-limit));
  };
  return {
    capture(canvas,width,height){
      const resolution=Math.min(1,360/Math.max(width,height));
      target.width=Math.max(2,Math.round(width*resolution));
      target.height=Math.max(2,Math.round(height*resolution));
      paint.drawImage(canvas,0,0,target.width,target.height);
      sky=paint.getImageData(0,0,target.width,target.height).data;
      frame=paint.createImageData(target.width,target.height);
    },
    draw(ctx,width,height,x,y,radius,approach,pair){
      const w=target.width,h=target.height;
      const cx=x*w/width,cy=y*h/height,well=radius*w/width;
      const wellSquared=well*well;
      const ax=(pair?.dx??0)*well,ay=(pair?.dy??0)*well;
      const pull=(u,v,mass)=>{
        const d2=(u*u+v*v)/wellSquared;
        return mass*Math.max(0,1-d2/1.69)**2/(d2+.012);
      };
      for(let row=0;row<h;row++)for(let col=0;col<w;col++){
        const dx=col-cx,dy=row-cy,r2=dx*dx+dy*dy;
        let sx,sy;
        if(pair){
          const a=pull(dx+ax,dy+ay,.112),b=pull(dx-ax,dy-ay,.084);
          sx=reflect(col-(dx+ax)*a-(dx-ax)*b,w);
          sy=reflect(row-(dy+ay)*a-(dy-ay)*b,h);
        }else{
          const bend=1-approach*wellSquared*1.48/(r2+wellSquared*.12);
          const drag=approach*.58*Math.exp(-Math.sqrt(r2)/(well*2.7));
          sx=reflect(cx+(dx*Math.cos(drag)+dy*Math.sin(drag))*bend,w);
          sy=reflect(cy+(dy*Math.cos(drag)-dx*Math.sin(drag))*bend,h);
        }
        const from=(sy*w+sx)*4,to=(row*w+col)*4;
        frame.data[to]=sky[from];
        frame.data[to+1]=sky[from+1];
        frame.data[to+2]=sky[from+2];
        frame.data[to+3]=255;
      }
      paint.putImageData(frame,0,0);
      ctx.drawImage(target,0,0,width,height);
      return true;
    },
  };
}

function paintDiskInterior(ctx,width,height,x,y,angle,palette,dust,time,entry){
  const reach=Math.hypot(width,height);
  const [,edge,mid,hot,warm]=palette;
  const color=hot.slice(0,7);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  for(let i=0;i<9;i++){
    const layer=i-4;
    const shift=layer*height*.11+Math.sin(layer*2.1+time*(.8+i*.055))*height*.055;
    const thickness=height*(.13+(i%3)*.035);
    const haze=ctx.createLinearGradient(0,shift-thickness,0,shift+thickness);
    haze.addColorStop(0,color+'00');
    haze.addColorStop(.38,layer%2===0?warm:mid);
    haze.addColorStop(.53,color+'64');
    haze.addColorStop(1,color+'00');
    ctx.fillStyle=haze;
    ctx.globalAlpha=entry*(.20+Math.abs(layer)*.047);
    ctx.beginPath();
    ctx.moveTo(-reach,shift-thickness);
    ctx.quadraticCurveTo(-reach*.09,shift-height*.17,reach,shift-thickness*.45);
    ctx.lineTo(reach,shift+thickness*.80);
    ctx.quadraticCurveTo(reach*.08,shift+height*.18,-reach,shift+thickness);
    ctx.fill();
  }

  // Nearby plasma travels above and below the camera, with thinner lanes extending
  // toward the center of the disk.
  ctx.lineCap='round';
  for(let i=0;i<dust.length*2;i++){
    const grain=dust[i%dust.length];
    const depth=(grain.depth+time*grain.speed*.34+(i>=dust.length?.47:0))%1;
    const side=grain.angle<Math.PI?-1:1;
    const lane=Math.sin(grain.angle*2.9)*height*.87;
    const position=d=>[side*reach*(.01+d*d*.96),lane*d**1.25+Math.sin(d*3.8+grain.angle+time*.65)*height*.105*d];
    const end=depth+.06+.17*depth;
    ctx.globalAlpha=entry*grain.light*Math.sin(Math.PI*depth)*.91;
    ctx.strokeStyle=grain.speed>.93?color:grain.speed>.71?warm:edge;
    ctx.lineWidth=.6+depth*(i%9===0?11:4.7);
    ctx.beginPath();
    ctx.moveTo(...position(depth));
    ctx.quadraticCurveTo(...position((depth+end)/2),...position(end));
    ctx.stroke();
  }
  ctx.restore();
}

function paintSingularityPass({ctx,width,height},scene,elapsed,exitProgress,still,descent){
  const {id,type,active,hasJet,color,dust,variant}=scene;
  const size=Math.min(width,height);
  const time=still?0:elapsed;
  const entry=still?1:easeJump(Math.min(1,descent/3.15));
  const exit=exitProgress==null?0:easeJump(Math.max(0,Math.min(1,exitProgress)));
  const approach=entry*(1-exit);
  const angle=orbitalPlaneAngle(id);
  const drawCompact=(x,y,span,palette,diskFrontOpacity)=>{
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(span/100,span/100);
    paintCompactMotion(ctx,0,0,type,id,time,100,active,angle,palette,false,variant,undefined,diskFrontOpacity);
    ctx.restore();
  };
  if(hasJet){
    const inside=easeJump(Math.max(0,(approach-.48)/.52));
    if(inside<1){
      let pole=-Math.PI/2+angle;
      if(compactMotionType(type)==='polar'){
        const roll=tag=>F.random(id+'/polar/'+tag);
        const phase=F.random(id+'/compact-motion')*Math.PI*2;
        const spin=phase+time*Math.PI*2000/polarSpinPeriod(type,id);
        pole=polarBeamProjection(.9+roll('inclination')*.47,.10+roll('obliquity')*(type==='Pulsar'?.52:.39),
          (roll('orientation')-.5)*1.20,spin).angle;
      }
      const span=size*(.15+.81*approach);
      const axis=span*.94*approach;
      const orbit=type==='Binary black hole'?binaryHoleOrbit(time):null;
      const entryX=orbit?(Math.cos(angle)*orbit.x-Math.sin(angle)*orbit.y)*span*approach:0;
      const entryY=orbit?(Math.sin(angle)*orbit.x+Math.cos(angle)*orbit.y)*span*approach:0;
      drawCompact(width*.5-Math.cos(pole)*axis-entryX,height*.48-Math.sin(pole)*axis-entryY,span);
    }
    if(inside>0)paintJetInterior(ctx,width,height,color,dust,time,inside);
    return;
  }

  const gx=width*(.50+(active?.19:.13)*approach)+Math.sin(time*.54)*size*.061*approach;
  const gy=height*(.47-(active?.13:.028)*approach)+Math.cos(time*.69)*size*.041*approach;
  const span=size*(.21+(active?2.36:2.94)*approach);
  const well=span*(active?.22:.16);
  if(approach>.002&&!scene.lens?.(ctx,width,height,gx,gy,well,approach)){
    bendBlackHoleLight(ctx,gx,gy,well*(.9+.9*approach),type);
  }
  const vanishingX=width*.22,vanishingY=height*.36;
  const screenReach=Math.hypot(width,height);
  const project=(angle,distance)=>{
    const x=vanishingX+Math.cos(angle)*distance;
    const y=vanishingY+Math.sin(angle)*distance;
    const dx=x-gx,dy=y-gy;
    const r=Math.hypot(dx,dy);
    const stretch=1+approach*.92*well**2/(well**2+r*r);
    const twist=approach*.44*Math.exp(-r/(well*1.45));
    return [gx+(dx*Math.cos(twist)-dy*Math.sin(twist))*stretch,gy+(dx*Math.sin(twist)+dy*Math.cos(twist))*stretch];
  };
  ctx.save();
  const shadow=ctx.createRadialGradient(gx,gy,well*.55,gx,gy,well*2.7);
  shadow.addColorStop(0,'#010208e8');
  shadow.addColorStop(.65,'#03040b75');
  shadow.addColorStop(1,'#03040b00');
  ctx.globalAlpha=approach;
  ctx.fillStyle=shadow;
  ctx.fillRect(0,0,width,height);
  ctx.strokeStyle='#c8d8ff';
  for(const streak of dust){
    const depth=((streak.depth-time*.17*streak.speed)%1+1)%1;
    const reach=screenReach*streak.radius;
    const start=depth*reach,trail=(.055+.12*depth)*reach;
    ctx.globalAlpha=approach*streak.light*Math.sin(Math.PI*depth)*.94;
    ctx.lineWidth=.65+depth*1.65;
    ctx.beginPath();
    ctx.moveTo(...project(streak.angle,start));
    for(let i=1;i<=8;i++)ctx.lineTo(...project(streak.angle,start+trail*i/8));
    ctx.stroke();
  }
  ctx.restore();
  const palette=active?accretionDiskPalette(type,id):undefined;
  const inside=active?easeJump(Math.max(0,(approach-.52)/.48)):0;
  const outsideRing=1-easeJump(Math.min(1,2*inside));
  drawCompact(gx,gy,span,palette,outsideRing);
  if(inside>0)paintDiskInterior(ctx,width,height,width*.25,height*.47+Math.sin(time*.72)*size*.087,
    angle-.10+Math.sin(time*.45)*.23,palette,dust,time,inside);
}

function prepareCoronaPass(job,core=false){
  // Both kinds of accreting pair tap the white dwarf.
  const color=F.classes[job.type]??'#ffd08d';
  if(compactMotionType(job.type)==='nova')job={...job,type:'White dwarf',donor:true};
  const system=F.recordAt(state.seed,job.location);
  const source=system&&F.harvestStellarObject(system,job.sourceId??'primary');
  const id=source?.type===job.type||job.donor&&source?source.id:job.location+'/'+job.name;
  const plasma=StellarPlasma.prepare(340,job.type,id,source?.shedding??sheddingGiant(job.type,id),'#ffffff',0,1,null,true);
  let surface;
  if(!plasma){
    surface=document.createElement('canvas');
    surface.width=surface.height=720;
    const ctx=surface.getContext('2d'),radius=340;
    ctx.beginPath();
    ctx.arc(360,360,radius,0,Math.PI*2);
    ctx.clip();
    paintBody(ctx,360,360,radius,job.type,job.name,null,true);
    const skin=stellarSurface(id,job.type);
    if(skin)paintStellarSurface(ctx,360,360,radius,skin);
  }
  const filaments=Array.from({length:44},(_,index)=>{
    const roll=tag=>F.random(job.name+'/corona-pass/'+index+'/'+tag);
    return {phase:roll('phase'),latitude:roll('latitude'),length:.03+roll('length')*.19,
      drift:.031+roll('drift')*.047,opacity:.08+roll('brightness')*.22};
  });
  const flares=solarFlares(state.seed,{type:job.type,id});
  const spikes=plasma?[]:Array.from({length:12},(_,i)=>{
    const roll=tag=>F.random(job.location+'/corona-spike/'+i+'/'+tag);
    return {phase:roll('phase'),x:roll('x'),rise:.045+roll('rise')**1.5*.23,
      width:.014+roll('width')*.037,period:7+roll('period')*22};
  });
  return {color,surface,plasma,filaments,spikes,flares,core};
}

function paintCoronaPass({ctx,width,height},{color,surface,plasma,filaments,spikes,flares,core},elapsed,exitProgress,still,descent){
  const entering=still?1:easeJump(Math.min(1,descent/(core?1.4:3.2)));
  const exit=exitProgress==null?0:easeJump(Math.min(1,Math.max(0,exitProgress)));
  const approach=entering*(1-exit);
  const time=still?0:elapsed;
  const radius=Math.min(width,height)*(.34+(core?4.05:3.1)*approach);
  const cx=width*(.63-.15*approach)+Math.sin(time*.49)*width*.015*approach;
  const cy=height*(.73+(core?-.49:.25)*approach)+radius*(core?approach:.82*approach)+Math.sin(time*.64)*height*.018*approach;
  ctx.save();
  if(!core)glow(ctx,cx,cy,radius*1.14,color+'50');
  // The colored limb fades upward into the existing starfield.
  const halo=ctx.createRadialGradient(cx,cy,radius*.98,cx,cy,radius*(1+(core?.038:.09)+.016*Math.sin(time*.4)));
  halo.addColorStop(0,color+'00');
  halo.addColorStop(.24,color+'8c');
  halo.addColorStop(1,color+'00');
  disc(ctx,cx,cy,radius*1.11,halo);
  if(plasma)plasma(ctx,cx,cy,time,radius,width,height);
  else {
    ctx.save();
    ctx.translate(cx,cy);
    ctx.rotate(-.16+time*.032);
    const imageRadius=radius*360/340;
    ctx.drawImage(surface,-imageRadius,-imageRadius,2*imageRadius,2*imageRadius);
    ctx.restore();
  }
  if(approach>.15)paintCoronaProminences(ctx,width,height,cx,cy,radius,color,time,approach,spikes,flares,core);
  ctx.beginPath();
  ctx.arc(cx,cy,radius,0,Math.PI*2);
  ctx.clip();
  ctx.globalCompositeOperation='screen';
  for(const filament of filaments){
    const phase=(filament.phase+time*filament.drift)%1;
    const x=width*(1.16-1.42*phase);
    const y=cy-radius+height*(.08+filament.latitude*.43)+height*.024*Math.sin(phase*Math.PI*4);
    const length=filament.length*width;
    const streak=ctx.createLinearGradient(x,y,x+length,y);
    streak.addColorStop(0,color+'00');
    streak.addColorStop(.4,color+'ac');
    streak.addColorStop(1,color+'00');
    ctx.globalAlpha=filament.opacity*approach;
    ctx.strokeStyle=streak;
    ctx.lineWidth=.6+filament.latitude*2.7;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+length*.43,y-height*.028,x+length,y+height*.016);
    ctx.stroke();
  }
  ctx.restore();
}

function paintCoronaProminences(ctx,width,height,cx,cy,radius,color,time,approach,spikes,flares,core){
  const horizon=x=>cy-Math.sqrt(Math.max(0,radius**2-(x-cx)**2));
  ctx.save();
  ctx.globalCompositeOperation='screen';
  for(const spike of spikes){
    const cycle=(spike.phase+time/spike.period)%1;
    const strength=Math.sin(Math.PI*cycle)**2*approach;
    const x=width*(.03+.94*spike.x)-Math.sin(time*.12+spike.phase*6.28)*width*.04;
    if(Math.abs(x-cx)>=radius*.98)continue;
    const y=horizon(x),tip=y-height*spike.rise*strength;
    const halfWidth=width*spike.width;
    const light=ctx.createLinearGradient(0,y,0,tip-1);
    light.addColorStop(0,color+'9c');
    light.addColorStop(.58,color+'55');
    light.addColorStop(1,color+'00');
    ctx.fillStyle=light;
    ctx.beginPath();
    ctx.moveTo(x-halfWidth,y+3);
    ctx.bezierCurveTo(x-halfWidth*.65,y-height*spike.rise*.11,x+halfWidth*.75,tip,x+halfWidth*.37,tip);
    ctx.quadraticCurveTo(x+halfWidth*1.6,y-height*spike.rise*.15,x+halfWidth,y+3);
    ctx.fill();
  }
  const flareLoops=core?[{x:-.19,span:1.39,rise:.49,strength:1}]:[];
  for(const flare of flares){
    const cycle=(flare.phase+time/(flare.period*.47))%1;
    if(cycle>.65)continue;
    const strength=Math.sin(Math.PI*cycle/.65)**.8;
    flareLoops.push({x:.12+.58*(1+Math.sin(flare.angle))*.5,span:.14+flare.span*.9,
      rise:.26+flare.height*1.7,strength});
  }
  for(const loop of flareLoops){
    const left=width*loop.x,right=width*(loop.x+loop.span);
    const y1=horizon(left),y2=horizon(right);
    const rise=height*loop.rise;
    if(StellarPlasma.enabled&&!StellarPlasma.failed){
      const start=Math.atan2(y1-cy,left-cx),end=Math.atan2(y2-cy,right-cx);
      ctx.save();
      ctx.translate(cx,cy);
      ctx.rotate((start+end)/2);
      // Keep the large siphoning arch overhead for the entire collection.
      const age=Math.asin(Math.min(1,loop.strength*approach)**(1/.72))/Math.PI;
      paintPlasmaFlares(ctx,0,0,radius,[{
        angle:0,span:Math.sin((end-start)/2),height:rise/radius,
        phase:.83*age-time/20,period:20,
      }],time,color,true);
      ctx.restore();
      continue;
    }
    const crown=Math.min(y1,y2)-rise*(.91+.09*Math.sin(time*.83));
    for(let i=0;i<5;i++){
      const bend=width*(core?.22-i*.026:.035+i*.011);
      ctx.beginPath();
      ctx.moveTo(left,y1+4);
      ctx.bezierCurveTo(left+bend,crown-i*height*.015,right-bend,crown+i*height*.013,right,y2+4);
      ctx.strokeStyle=i===0?'#fff1c8':color;
      ctx.lineWidth=i===0?2:3+i*2.7;
      ctx.globalAlpha=loop.strength*approach*(i===0?.81:.26-i*.038);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Preserve fractional refresh time across frames so a slightly early vsync
// doesn't turn 30 fps into a repeating 20/30 fps stutter.
function stellarCadence(){
  const step=1000/30;
  let next;
  return now=>{
    if(next!=null&&now+1<next)return false;
    next=next==null||now-next>step?now+step:next+step;
    return true;
  };
}
