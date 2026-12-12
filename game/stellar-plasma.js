'use strict';

// One shared context. Stars are composited between the rear and front orbital layers.
const StellarPlasma=(()=>{
  const types=['Yellow dwarf','Blue supergiant','Red supergiant'];
  const preference='frontier.star-renderer';
  let enabled=true,device=null,failed=false;
  try {enabled=localStorage.getItem(preference)!=='classic';} catch {}
  const sprites=new Map();
  function select(mode){
    enabled=mode==='plasma';
    if(!enabled)sprites.clear();
    try {localStorage.setItem(preference,enabled?'plasma':'classic');} catch {}
  }
  const fragment=`#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D field;
uniform float time, seed, side;
uniform int kind;
uniform bool shedding;
out vec4 frag;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float noise3(vec3 p){
  vec3 f=fract(p);
  return texture(field,(floor(p)+f*f*(3.-2.*f)+.5)/128.).r*2.-1.;
}
const mat3 turn=mat3(.00,.8,.60,-.80,.36,-.48,-.60,-.48,.64);
float fb(vec3 p){
  float n=0., a=.68;
  for(int j=0;j<6;j++){n+=a*noise3(p);p=turn*p*2.08+13.15;a*=.56;}
  return n;
}
vec3 drift(vec3 p){
  return vec3(noise3(p),noise3(p+13.8),noise3(p+29.7));
}
float sq(float x){return x*x;}
float umbra(vec3 n,vec2 c,float r,float detail){
  float d=distance(n,vec3(c,sqrt(1.-dot(c,c))))/r;
  d*=1.+detail*.25;
  return .54*exp(-sq(d))+.4*exp(-sq(d*2.2));
}
vec3 plasma(vec3 n,float t){
  float z=n.z; n.xz=rot(.016*t)*n.xz;
  vec3 p=n+seed;
  float cells=kind==2?4.1:kind==1?6.7:10.5;
  vec3 q=p*cells;
  float broad=fb(q*.63);
  q+=.78*drift(q*.82+.035*t)+.26*drift(q*2.1-.08*t);
  q+=.115*drift(q*5.+.14*t);
  float storm=fb(q+.035*t);
  float grain=fb(q*4.9-.062*t); if(kind==2) grain+=.84*fb(p*34.+drift(p*15.)*1.6-.046*t);
  float lace=fb(q*1.83+drift(q*1.4)*.68+.03*t);
  float filament=exp(-abs(lace+.18*grain)*8.);
  float heat=.43*broad+.56*storm+.31*grain+.39*filament;

  if(kind==0){
    float angle=sin(seed*21.5)*.49;
    vec2 group=rot(angle)*vec2(.34,.31);
    float spots=umbra(n,group,.074,grain)+umbra(n,group+vec2(.14,-.07),.044,grain)
                +umbra(n,group+vec2(.075,.036),.021,grain)+umbra(n,-group*.98,.029,grain);
    float f=.41+.28*z+.64*heat+.13*noise3(p*185.)-spots;
    vec3 surface=mix(vec3(.59,.21,.019),vec3(1.,.61,.062),smoothstep(.0,.63,f));
    surface=mix(surface,vec3(1.,.953,.66),smoothstep(.52,1.14,f));
    return surface*(1.-.65*spots);
  }
  if(kind==1){
    float f=.19+.53*pow(z,3.)+.61*heat+.16*filament;
    return mix(mix(vec3(.07,.18,.65),vec3(.31,.60,1.),smoothstep(-.26,.46,f)),
        vec3(.99,1.,1.),smoothstep(.34,1.,f));
  }
  float f=.16+.17*z+.71*heat+.085*noise3(p*110.)+.045*sin(t*.4);
  return mix(mix(vec3(.19,.012,.014),vec3(.96,.208,.032),smoothstep(-.09,.72,f)),
     vec3(1.,.77,.23),smoothstep(.58,1.23,f));
}
// Turbulent bands with different inclinations, only the front portions pass over the limb.
float stream(vec2 p,float a,float tilt,float extent,float t,float z){
  vec2 v=rot(a)*p;
  float h=v.y/tilt;
  float rad=length(vec2(v.x,h));
  float front=-h*sqrt(1.-tilt*tilt);
  float exposure=smoothstep(-.11,.1,front-z);
  if(length(p)>1.)exposure=1.;
  float phase=atan(h,v.x);
  float rho=rad-extent+.10*sin(3.*phase-t*.16+seed)+.06*sin(phase*5.+.23*t);
  if(abs(rho)>.43)return 0.;
  vec3 u=vec3(cos(phase-.08*t),sin(phase-.08*t),rho);
  float wind=fb(u*vec3(4.,4.,11.)+seed);
  rho+=wind*.063;
  float filament=fb(u*vec3(10.,10.,46.)+wind*.43);
  float cloud=.61+.46*wind+.50*filament;
  return max(0.,cloud)*exposure*(.25*exp(-sq(rho*6.))+.38*exp(-abs(rho)*47.)
      +.22*exp(-abs(rho-.047)*75.));
}
void main(){
  vec2 p=(gl_FragCoord.xy/side-.5)*3.54;
  float r=length(p), t=time;
  vec2 dir=p/max(.0001,r);
  float z=sqrt(max(0.,1.-r*r));
  vec3 tint=kind==0?vec3(1.,.54,.105):kind==1?vec3(.23,.52,1.):vec3(1.,.21,.06);
  float edge=r-1.;
  vec3 aura=vec3(0.);
  if(r>=1.77){frag=vec4(0.);return;}
  if(edge>-.1){
    vec3 pt=vec3(dir*9.,edge*5.-.30*t)+seed;
    float billow=fb(pt*.66);
    pt.xy+=.32*drift(vec3(dir*13.,edge*14.-t*.31)).xy; float strokes=fb(pt*vec3(6.,6.,1.4)+billow*1.2);
    float wisps=fb(pt*vec3(18.,18.,2.8)+strokes*.7);
    float ray=clamp(.5+.58*billow+.34*strokes+.17*wisps,.03,1.);
    float d=max(0.,edge);
    float falloff=kind==0?13.:kind==1?7.:10.;
    float haze=.19*exp(-d*4.6)+.28*exp(-d*falloff);
    float corona=exp(-d*falloff*1.65/(ray+.09))*(.18+.77*ray);
    aura=tint*(haze+corona);
    aura+=vec3(1.,.82,.57)*.22*exp(-abs(edge)*104.);
  }
  float profile=1.-smoothstep(-3.54/side,3.54/side,edge);
  vec3 light=vec3(0.);
  if(profile>0.){
    light=plasma(vec3(p,z),t);
    light+=tint*.38*exp(-abs(edge)*31.);
    light+=mix(tint,vec3(1.),.55)*.32*exp(-abs(edge)*129.);
  }
  vec3 col=mix(aura,light,profile);
  if(kind==1){
    float a=stream(p,-.77,.47,1.43,t,z)+stream(p,-.38,.66,1.32,t+1.,z)
           +.71*stream(p,-1.13,.37,1.21,t-2.,z);
    col+=vec3(.59,.89,1.3)*a;
    if(shedding){
      float phase=fract(t/32.+seed);
      float shell=stream(p,.56,.82,1.+phase*.65,t*.6,z);
      col+=vec3(.28,.48,.86)*shell*sin(phase*3.14159);
    }
  }
  if(kind==2 && shedding && p.x>-.6){
    vec2 v=rot(.42+.24*sin(seed))*p;
    vec2 e=v-vec2(1.02+.1*sin(t*.17),.01);
    float fall=length(e*vec2(1.04,.84));
    vec3 pt=vec3(e*5.,t*.032)+seed;
    float fuzz=fb(pt*1.3+drift(pt*1.5)*.52);
    float dust=fb(pt*2.4+fuzz*.94-.09*t);
    float cloud=exp(-sq((fall-.37+fuzz*.19)*6.))*max(.0,.6+.75*dust+.5*fuzz);
    col+=vec3(.57,.19,.10)*cloud*smoothstep(.71,1.09,r);
    col*=1.-.56*exp(-sq(fall*3.1))*clamp(.8+dust,0.,1.);
  }
  col*=1.-smoothstep(1.61,1.77,r);
  // Premultiplied luminosity outside the surface lets background stars shine through.
  frag=vec4(col,max(profile,max(col.r,max(col.g,col.b))));
}`;
  function createDevice(){
    const layer=document.createElement('canvas');
    const limit=768;
    layer.width=layer.height=limit;
    const gl=layer.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false});
    if(!gl)throw Error('WebGL 2 unavailable');
    layer.addEventListener('webglcontextlost',event=>{
      event.preventDefault();
      failed=true;
      device=null;
    });
    layer.addEventListener('webglcontextrestored',()=>{failed=false;});
    const program=gl.createProgram();
    function compile(kind,text){
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,text);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    compile(gl.VERTEX_SHADER,`#version 300 es
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`);
    compile(gl.FRAGMENT_SHADER,fragment);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const uniform=name=>gl.getUniformLocation(program,name);
    const kind=uniform('kind'), side=uniform('side'), clock=uniform('time');
    const seed=uniform('seed'), shedding=uniform('shedding');
    // Shared tileable 3D noise. Surface coordinates rotate with the star.
    const texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D,texture);
    let k=7618;
    const samples=new Uint8Array(128**3);
    for(let i=0;i<samples.length;i++){
      k^=k<<13;k^=k>>>17;k^=k<<5;samples[i]=k&255;
    }
    gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,128,128,128,0,gl.RED,gl.UNSIGNED_BYTE,samples);
    for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_3D,p,gl.LINEAR);
    if(gl.getError()!==gl.NO_ERROR)throw Error('Stellar texture unavailable');
    // A small viewport avoids reallocation when rendering multiple stars at different scales.
    // Keep fine detail even on slower devices by throttling the star independently of orbital motion.
    return (sprite,t)=>{
      const start=performance.now();
      const size=sprite.image.width;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.viewport(0,0,size,size);
      gl.uniform1i(kind,sprite.kind);
      gl.uniform1f(side,size);
      gl.uniform1f(seed,sprite.seed);
      gl.uniform1i(shedding,sprite.shedding?1:0);
      gl.uniform1f(clock,t);
      gl.drawArrays(gl.TRIANGLES,0,3);
      if(gl.isContextLost())return;
      sprite.ctx.drawImage(layer,0,limit-size,size,size,0,0,sprite.image.width,sprite.image.height);
      const cost=(performance.now()-start)/1000;
      sprite.interval=Math.min(.48,Math.max(sprite.minimum,cost*3,sprite.interval*.80));
    };
  }
  function prepare(radius,type,id,shedding=false){
    const kind=types.indexOf(type);
    if(kind<0||!enabled||failed||radius<2)return null;
    if(!device){
      try {device=createDevice();}
      catch(error){failed=true;console.warn('Using classic stellar art',error);return null;}
    }
    const size=Math.min(768,Math.max(64,Math.ceil(radius*4.25/64)*64));
    const key=[kind,id,size,shedding].join(':');
    let sprite=sprites.get(key);
    if(!sprite){
      const image=document.createElement('canvas');
      image.width=image.height=size;
      const ctx=image.getContext('2d');
      ctx.globalCompositeOperation='copy';
      const minimum=size<=128?.12:.05;
      sprite={image,ctx,kind,shedding,seed:Frontier.random(id+'/texture')*26,last:-Infinity,minimum,interval:minimum};
    }
    sprites.delete(key);
    sprites.set(key,sprite);
    if(sprites.size>6)sprites.delete(sprites.keys().next().value);
    return (ctx,x,y,time)=>{
      const t=time??0;
      if(device&&Math.abs(t-sprite.last)>=sprite.interval){
        device(sprite,t);
        sprite.last=t;
      }
      const span=3.54*radius;
      ctx.drawImage(sprite.image,x-span/2,y-span/2,span,span);
    };
  }
  return {prepare,select,supports:type=>enabled&&!failed&&types.includes(type),get enabled(){return enabled;},get failed(){return failed;}};
})();
