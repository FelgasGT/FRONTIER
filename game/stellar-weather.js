'use strict';

// Stellar distances in photosphere radii. The survey display, moving gas and
// derelict all use the same clock, including the still view at time zero.
const StellarWeather=(()=>{
  const blue='Luminous blue variable',carbon='R Coronae Borealis';
  const roll=(body,key)=>Frontier.random(body.id+'/weather/'+key);
  function phase(body,t){
    const cycle=t/(14+5*roll(body,'period'))+.34+.05*roll(body,'epoch');
    return cycle-Math.floor(cycle);
  }
  const angle=body=>(roll(body,'tilt')<.5?-1:1)*(.22+.12*roll(body,'axis'));
  function smooth(a,b,t){
    const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
    return u*u*(3-2*u);
  }
  function activity(body,t=0){
    if(body.type===blue){
      const p=phase(body,t);
      return 1-smooth(.065,.31,p)+smooth(.93,1,p);
    }
    if(body.type!==carbon)return 0;
    // New dust condenses quickly, then thins more slowly. Some episodes
    // produce a second puff before the photosphere has fully cleared.
    const clock=t+4,cycle=Math.floor(clock/26),age=clock-cycle*26;
    const at=tag=>roll(body,cycle+'/'+tag);
    const start=at('start')*2,peak=4.5+2*at('peak'),fade=7+4*at('hold');
    const dip=smooth(start,peak,age)*(1-smooth(fade,16+8*at('end'),age));
    const puff=at('puff')**2*.88*smooth(11,15,age)*(1-smooth(16,24,age));
    return dip+(1-dip)*puff;
  }
  function echo(body,t=0){
    const p=phase(body,t),side=roll(body,'wreck')<.5?-1:1;
    // Keep the wreck clear of both lobes, at the first flash's 3.1 R crossing.
    const a=-Math.sign(angle(body))*(.36+.12*roll(body,'latitude'));
    return {x:side*3.1*Math.cos(a),y:side*3.1*Math.sin(a),visible:body.lightEcho===true&&p>=.30&&p<.64};
  }

  // A single, cached picture holds the static bipolar nebula above a map
  // of the dust that reflects the flash. Only the illumination moves.
  SpaceModels.shaders.stellarEjecta=`
uniform float reach,base;
uniform int bipolar,echoes;
float scattering(vec2 p,float r){
  if(r<.85||r>5.9)return 0.;
  float haze=0.;
  if(echoes==1&&r<4.96){
    vec3 q=vec3(p*1.14,seed+7.);
    float drift=fb(q,4);
    float dust=fb(q*3.8+1.3*drift,4);
    float lace=fb(q*14.+dust+.47*drift,4);
    // Patchy foreground dust catches slices of the flash. Leave dark gaps
    // between clouds instead of lighting an unbroken rim at every radius.
    float knots=max(.0,.37+.70*drift+.74*dust+.49*lace);
    float cover=smoothstep(-.55,.28,drift+.32*dust+.27*sin(p.y+seed+.6*p.x));
    haze=knots*(.15+.85*cover)*(1.-smoothstep(3.54,4.93,r+.24*drift));
  }
  if(bipolar==1){
    vec2 dir=p/r;
    float lanes=fb(vec3(dir*13.,r*.73+seed),4);
    float threads=fb(vec3(dir*65.,r*1.42+seed)+.5*lanes,3);
    float rays=max(.0,.37+.90*lanes+.82*threads);
    float halo=length(p/vec2(5.87,2.91));
    haze+=rays*(.20+exp(-sq(dir.y/.54)))*(1.-smoothstep(.59,1.,halo+.08*abs(lanes)));
  }
  return clamp(haze,0.,1.);
}
vec3 lobes(vec2 p,float r){
  float x=abs(p.x),y=p.y;
  // Feather the ejecta along the tilted shell, not the rectangular atlas.
  float envelope=length(p/vec2(5.93,2.94));
  if(envelope>=1.||r<.84)return vec3(0.);
  vec2 dir=p/r;
  // The near cap is broader. Dust folds at the rim of the two hollow shells.
  vec3 q=vec3(p*vec2(1.09,1.42),seed);
  float swell=fb(q,5);
  float fold=fb(q*3.2+1.54*swell,4);
  float curl=fb(q*11.4+1.56*fold+.72*swell,4);
  float fine=fb(q*33.+1.47*curl+.87*fold,3);
  float turbulence=.27*swell+.17*fold+.085*curl+.027*fine;
  float side=y+turbulence+.08*sin(x*2.+seed);
  float width=(.68+.327*x)*(1.+.085*sign(p.x));
  float wall=length(vec2((x-2.46+.76*turbulence)/2.46,side/width));
  float shell=1.-smoothstep(.88,1.15,wall);
  float rim=exp(-abs(wall-1.)*16.)+.42*exp(-abs(wall-.88)*24.);
  float grainy=max(.045,.65+.60*swell+.79*fold+.74*curl+.48*fine);
  float lace=exp(-abs(fold+.78*curl+.38*fine)*5.);
  float light=(.27*shell+.72*rim+.29*shell*lace)*grainy;
  vec3 color=mix(vec3(.39,.052,.021),vec3(1.,.51,.19),smoothstep(.27,1.52,grainy+.42*rim));
  vec3 c=light*color*(.92+.19*sign(p.x));
  c+=vec3(.064,.30,.55)*grainy*(.20+lace)*exp(-abs(wall-1.11)*9.);
  float rays=max(0.,.39+fb(vec3(dir*33.,r+seed),4)+.21*fine);
  c+=vec3(.11,.46,1.)*rays*(.09+exp(-sq(dir.y/.49)))*exp(-max(.0,r-1.)*1.59);
  // Thin equatorial skirt seen along the waist of the nebula.
  c+=vec3(.16,.56,.90)*rays*exp(-sq((p.x+.12*fold)/.37)-sq(y/1.85))*.62;
  return c*(1.-smoothstep(.79,1.,envelope+max(.0,.14*turbulence)));
}
void main(){
  float h=size.y-base;
  vec2 p=(gl_FragCoord.xy-vec2(.5*size.x,.5*h))*(2.*reach/size.x);
  if(gl_FragCoord.y<h){
    frag=vec4(scattering(p,length(p)));
    return;
  }
  p.y-=reach*size.y/size.x;
  vec3 c=lobes(p,length(p));
  c=pow(max(c,0.)/(1.+.53*max(c,0.)),vec3(.64));
  frag=vec4(c,clamp(max(c.r,max(c.g,c.b)),0.,1.));
}`;

  // Bake the slower outer shell and the dense foreground puff side by side.
  // Their independent motion can then follow the clock without re-rendering
  // the turbulence on every change in stellar brightness.
  SpaceModels.shaders.carbonVeil=`
void main(){
  vec2 uv=gl_FragCoord.xy/size.y;
  bool foreground=uv.x>=1.;
  float reach=foreground?1.95:2.52;
  vec2 p=(fract(uv)-.5)*2.*reach;
  float r=length(p);
  if(r>reach){frag=vec4(0.);return;}
  vec3 q=vec3(p*vec2(1.45,1.1),seed+(foreground?.31:0.));
  float billow=fb(q,5);
  float eddy=fb(q*3.4+1.42*billow,5);
  float soot=fb(q*10.+1.65*eddy+.72*billow,4);
  float silk=fb(q*31.+.85*soot+eddy,3);
  float clumps=.50*billow+.34*eddy+.19*soot+.085*silk;
  float filament=exp(-abs(eddy+.74*soot+.39*silk)*6.);
  if(!foreground){
    float edge=r+.37*clumps;
    float haze=max(.0,.55+clumps+.51*eddy+.39*soot+.18*silk);
    float puff=exp(-abs(edge-1.37)*4.)+.36*exp(-abs(edge-1.94)*6.);
    vec3 c=vec3(.69,.225,.064)*smoothstep(.86,1.33,r)*haze*puff*(.36+.57*filament);
    frag=vec4(c,c.r)*(1.-smoothstep(1.92,reach,r));
    return;
  }
  float cloud=(1.38-r)*1.83+1.26*clumps-.13*p.x;
  float cover=smoothstep(-.45,.69,cloud);
  float depth=(.51+.48*smoothstep(-.28,1.02,cloud))*cover;
  vec3 c=vec3(.048,.026,.032)*depth;
  // Warm light seeps through the thinnest smoke, leaving a russet rim.
  c+=vec3(.20,.05,.011)*exp(-abs(cloud-.19)*2.91)*cover*(.8+.54*filament);
  c+=vec3(.265,.082,.021)*depth*max(0.,.45+clumps+.52*soot+.33*silk)*(.27+.6*filament);
  frag=vec4(c,max(depth,c.r))*(1.-smoothstep(1.72,reach,r));
}`;

  const store=new Map();
  function veil(ctx,r,body,t,decline){
    if(!SpaceModels.ready)return false;
    const span=5.04*r,shown=span*SpaceModels.pixelScale(ctx);
    const width=Math.max(64,Math.min(512,Math.ceil(shown/80)*64));
    const entry=SpaceModels.sprite('carbonVeil',body.id,2*width,width,0,1,
      {seed:roll(body,'dust')*24},undefined,store,12);
    if(!entry)return false;
    ctx.rotate(.023*t);
    ctx.drawImage(entry.image,0,0,width,width,-span/2,-span/2,span,span);
    if(decline>0){
      const size=3.9*r*(.72+.28*decline);
      ctx.translate(r*(1.64*(decline-1)+.075*Math.sin(.51*t)),r*.09*Math.sin(.36*t));
      ctx.rotate(-.061*t);
      ctx.globalAlpha*=smooth(.02,.94,decline);
      ctx.drawImage(entry.image,width,0,width,width,-size/2,-size/2,size,size);
    }
    return true;
  }

  // The gradients have a fixed profile. Reuse them at different scales as a
  // light front travels across the dust, including on software renderers.
  const brushes=new Map();
  function brush(color,spread=0){
    const key=color+'/'+spread;
    if(brushes.has(key))return brushes.get(key);
    const side=spread?384:128,mid=side/2;
    const tile=Object.assign(document.createElement('canvas'),{width:side,height:side});
    const ctx=tile.getContext('2d');
    const start=spread?(1-spread)/(1+.5*spread):0;
    const g=ctx.createRadialGradient(mid,mid,start*mid,mid,mid,mid);
    if(spread){
      for(const [at,a] of [[0,'00'],[.41,'32'],[.57,'64'],[.66,'ff'],[.73,'55'],[1,'00']])g.addColorStop(at,color+a);
    }else{
      g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
    }
    ctx.fillStyle=g;ctx.fillRect(0,0,side,side);
    brushes.set(key,tile);
    return tile;
  }
  function glow(ctx,x,y,r,color){
    ctx.drawImage(brush(color),x-r,y-r,2*r,2*r);
  }
  // Classic mode also supplies the first frame while the shader compiles.
  function classicVeil(ctx,r,body,t,decline){
    ctx.scale(r,r);
    for(let i=0;i<42;i++){
      const a=i*2.4+.023*t,d=1.27+.54*roll(body,'cloud'+i);
      glow(ctx,d*Math.cos(a),d*Math.sin(a),.31+.46*roll(body,'puff'+i),'#cc511529');
    }
    ctx.globalAlpha*=smooth(0,.35,decline);
    for(let i=0;i<32;i++){
      const a=i*2.4-.061*t,d=1.24*roll(body,'veil'+i);
      const x=d*Math.cos(a)-1.94*(1-decline),y=d*Math.sin(a);
      glow(ctx,x,y,.36+.72*roll(body,'soot'+i),i%4?'#120c14fb':'#622913d6');
    }
  }

  function wave(ctx,d,spread,color,alpha){
    if(alpha<=0)return;
    const radius=d*(1+.5*spread);
    ctx.save();ctx.globalAlpha*=alpha;
    ctx.drawImage(brush(color,spread),-radius,-radius,2*radius,2*radius);
    ctx.restore();
  }
  // Three tilted dust sheets. Bake the torn edges once per colour so even
  // the canvas fallback has broken arcs, then expand them over fixed dust.
  const echoSheets=[[7,.28,'#96cfff',.66,-.13,.91,0],[5.35,.35,'#c7bfec',.44,.09,.83,2],[4.05,.29,'#ffc794',.34,-.06,.94,4]];
  function echoBrush(color,width,phase){
    const key='echo/'+color;
    if(brushes.has(key))return brushes.get(key);
    const tile=Object.assign(document.createElement('canvas'),{width:384,height:384});
    const ctx=tile.getContext('2d');
    ctx.translate(192,192);
    const patch=brush(color);
    for(let i=0;i<240;i++){
      const a=i*Math.PI/120;
      const cloud=Math.sin(3*a+phase)+.61*Math.cos(5*a-phase)+.33*Math.sin(13*a);
      const d=140+7*cloud+2*Math.cos(a*17+phase);
      ctx.save();
      ctx.rotate(a);
      ctx.translate(d,0);
      ctx.globalAlpha=.07+.30*smooth(-.86,.75,cloud);
      const w=width*(65+20*Math.sin(a*7));
      ctx.drawImage(patch,-w,-21,2*w,42);
      ctx.restore();
    }
    brushes.set(key,tile);
    return tile;
  }
  function illuminate(ctx,bipolar,echoes,p,burst,classic=false){
    const launch=smooth(0,.04,p);
    if(bipolar){
      ctx.save();
      if(classic)ctx.scale(1,.49);
      glow(ctx,0,0,2.6+burst*1.7,'#75cbff');
      // Echo fronts already light both lobes through the same dust map.
      // Adding the wind's circular pulse here would expose a second ring.
      if(!echoes)wave(ctx,.86+5.25*p,.36,'#7cdcff',.87*launch*(1-smooth(.58,.96,p)));
      ctx.restore();
    }
    if(echoes){
      for(const [speed,spread,color,alpha,offset,tilt,phase] of echoSheets){
        const d=1+speed*p;
        if(d>=5||!launch)continue;
        ctx.save();
        ctx.globalAlpha*=alpha*(bipolar?.70:1)*launch*(1-smooth(3.56,5,d));
        ctx.translate(offset*(d-1),.6*offset*(d-1));
        ctx.transform(1,-offset,0,tilt,0,0);
        const size=d*192/140;
        ctx.drawImage(echoBrush(color,spread,phase),-size,-size,size*2,size*2);
        ctx.restore();
      }
    }
  }

  function behind(ctx,x,y,r,body,t=0){
    if(!(r>0)||(body.type!==blue&&!body.lightEcho))return;
    const bipolar=body.type===blue,echoes=!!body.lightEcho;
    const p=phase(body,t),burst=activity(body,t);
    const reach=bipolar?6:5,span=2*reach,shown=span*r*SpaceModels.pixelScale(ctx);
    const width=Math.max(64,Math.min(bipolar&&echoes?640:960,Math.ceil(shown/72)*64));
    const base=bipolar?width/2:0,height=echoes?width:width/2;
    const entry=SpaceModels.ready&&SpaceModels.sprite('stellarEjecta',body.type+'/'+body.id+'/'+Number(echoes),width,height+base,0,1,
      {seed:roll(body,'dust')*24,reach,base,bipolar:Number(bipolar),echoes:Number(echoes)},undefined,store,12);
    ctx.save();ctx.translate(x,y);ctx.rotate(angle(body));ctx.scale(r,r);
    ctx.globalCompositeOperation='lighter';
    if(entry){
      const texture=entry.image;
      if(base)ctx.drawImage(texture,0,0,width,base,-reach,-reach/2,span,reach);
      const w=Math.min(448,width),h=w*height/width,half=reach*height/width;
      const layer=entry.light??=Object.assign(document.createElement('canvas'),{width:w,height:h}).getContext('2d');
      if(entry.litAt===undefined||t<entry.litAt||t-entry.litAt>=(w<192?.14:.064)){
        entry.litAt=t;
        layer.clearRect(0,0,w,h);
        layer.save();layer.translate(w/2,h/2);layer.scale(w/span,w/span);
        layer.globalCompositeOperation='lighter';
        illuminate(layer,bipolar,echoes,p,burst);
        layer.restore();
        layer.globalCompositeOperation='destination-in';
        layer.drawImage(texture,0,base,width,height,0,0,w,h);
      }
      ctx.drawImage(layer.canvas,-reach,-half,span,2*half);
    }else{
      if(bipolar)for(let i=0;i<76;i++){
        const a=i*2.4,d=.71+.40*roll(body,'dust'+i),side=i%2?1:-1;
        const x=2.56+2.10*d*Math.cos(a),y=(.47+.36*x)*d*Math.sin(a);
        glow(ctx,x*side,y,.39+.65*roll(body,'size'+i),i%3?'#e57c323e':'#4182d958');
      }
      ctx.save();ctx.globalAlpha*=.6;
      illuminate(ctx,bipolar,echoes,p,burst,true);
      ctx.restore();
    }
    if(bipolar){
      ctx.scale(1,.67);
      ctx.globalAlpha*=.35+.65*burst;
      glow(ctx,0,0,2.18+burst*1.52,'#428cfff9');
    }
    ctx.restore();
  }
  function front(ctx,x,y,r,body,t=0,showWreck=false){
    if(!(r>0))return;
    if(body.type===carbon){
      const decline=activity(body,t);
      ctx.save();ctx.translate(x,y);ctx.rotate(roll(body,'smoke')*Math.PI*2);
      if(!veil(ctx,r,body,t,decline))classicVeil(ctx,r,body,t,decline);
      ctx.restore();
    }else if(body.type===blue||body.lightEcho){
      const p=phase(body,t),flash=body.type===blue?activity(body,t):1-smooth(.02,.12,p)+smooth(.97,1,p);
      if(flash>0){
        ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha*=flash;
        glow(ctx,x,y,r*1.88,'#9bdbffa3');
        ctx.restore();
      }
      if(!showWreck||!body.lightEcho)return;
      const site=echo(body,t);
      if(!site.visible)return;
      const size=Math.max(.70*r,9/SpaceModels.pixelScale(ctx));
      ctx.save();ctx.translate(x+r*site.x,y+r*site.y);
      ctx.globalAlpha*=smooth(.30,.34,p)*(1-smooth(.58,.64,p));
      glow(ctx,0,0,size*.79,'#ffc47186');
      // Keep a silhouette on the reduced-motion still while the wreck loads.
      if(typeof ContactArt==='undefined'||!ContactArt.draw(ctx,{kind:'wreck'},0,0,size,t)){
        ctx.save();ctx.rotate(.37);ctx.scale(size,size);
        ctx.fillStyle='#132237';ctx.fillRect(-.33,-.073,.61,.16);ctx.fillRect(-.22,-.15,.18,.29);
        ctx.fillStyle='#dcc4a1';ctx.fillRect(-.27,-.078,.44,.038);ctx.fillRect(.31,.012,.07,.07);
        ctx.restore();
      }
      // Glints as successive fronts cross the hull.
      const glint=at=>Math.exp(-(((p-at)/.027)**2));
      ctx.translate(-size*.15,-size*.04);ctx.globalCompositeOperation='lighter';
      ctx.globalAlpha*=.25+.64*glint(.32)+.49*glint(.40)+.37*glint(.52);
      glow(ctx,0,0,size*.122,'#ffe7b0');
      ctx.scale(1,.048);glow(ctx,0,0,size*.84,'#ffb73bce');
      ctx.restore();
    }
  }
  return {behind,front,activity,echo};
})();
