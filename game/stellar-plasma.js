'use strict';

// One shared context. Stars are composited between the rear and front orbital layers.
// Each survey class has two stable cloud decks, ordered L, T, Y.
function brownDwarfStyle(id){
  const spectral=Frontier.stellarClass({id,type:'Brown dwarf'})[0];
  return 'LTY'.indexOf(spectral)*2+Number(Frontier.random(id+'/cloud-deck')>=.5);
}
// Shared by the plasma and classic views. The equator and its gas lie in one plane.
function beStarPlane(id){
  const roll=Frontier.random(id+'/be-plane');
  return {angle:(roll<.5?-1:1)*(.13+.32*Math.abs(roll*2-1)),flatten:.18+.16*Frontier.random(id+'/be-inclination')};
}
const StellarPlasma=(()=>{
  // One period for the surface, corona, survey instrument and cockpit readout.
  const cepheidPeriod=24;
  const cepheidOmega=2*Math.PI/cepheidPeriod;
  const textureSeed=id=>Frontier.random(id+'/texture')*26;
  function cepheidPulse(id,seconds){
    const p=seconds*cepheidOmega+textureSeed(id);
    return .82*Math.sin(p)-.22*Math.sin(2*p+.8);
  }
  // GLSL kind values follow this order. The first eleven are ordinary stellar surfaces.
  const types=['Yellow dwarf','Blue supergiant','Red supergiant','Red dwarf','Orange giant',
    'Blue giant','White dwarf','Wolf–Rayet','Protostar','Brown dwarf','Thorne–Żytkow object',
    'Light-Eater','Black hole','Accreting black hole','Supermassive black hole','Quasar',
    'Binary black hole','Disk dust','Compact core','Mirror-Flare Pulsar',
    'Jet: hole','Jet: pulsar','Jet: neutron','Jet: protostar','Jet: giant','Jet: mirror',
    'World','Sky','Red giant','White star',
    'Red clump','Asymptotic giant','Post-AGB star','Subgiant','Mira variable',
    'Blue straggler','Helium star','Cepheid variable','Hypergiant','Born-again giant',
    'Orange dwarf','Yellow-white dwarf','Blue-white dwarf','Blue main-sequence star',
    'White giant','White supergiant','Be star'];
  const surfaceAliases=new Map([['Luminous blue variable','Blue supergiant'],['R Coronae Borealis','Hypergiant']]);
  const surfaces=new Set([...types.slice(0,11),...types.slice(28),...surfaceAliases.keys()]);
  const layeredTypes=new Set(['Protostar','Thorne–Żytkow object','Wolf–Rayet','Red giant','Asymptotic giant',
    'Mira variable','Hypergiant','Born-again giant','Luminous blue variable','R Coronae Borealis',
    'Binary black hole','Disk dust']);
  const outerWinds=new Set(['Wolf–Rayet','Red giant','Asymptotic giant','Mira variable','Hypergiant','Born-again giant']);
  // The scene clock runs at 30 Hz, with short ticks on 50/75 Hz displays.
  const refreshInterval=1/64;
  const preference='frontier.star-renderer';
  let enabled=true,device=null,failed=false;
  try {enabled=localStorage.getItem(preference)!=='classic';} catch {}
  const sprites=new Map(), worlds=new Map(), closeups=new Map();
  // A contact binary shares one canvas and one frame deadline. Use the
  // preceding tick's draw count so the first member also leaves time for
  // its siblings. Count only new renders, not repeated draws of a sprite.
  const scenes=new WeakMap();
  function sceneLayers(ctx,t,sprite){
    let scene=scenes.get(ctx);
    if(!scene){
      scene={time:t,count:0,previous:1,cost:0,parity:0,stagger:false,fast:0};
      scenes.set(ctx,scene);
    }else if(scene.time!==t){
      const continuous=t>scene.time&&t-scene.time<.5;
      scene.previous=continuous?scene.count:1;
      // When the combined shaders can't meet a frame, alternate texture
      // updates. Orbits, eclipses, jet rotation and lighting still move every tick.
      if(!continuous||scene.count<2)scene.stagger=false;
      else if(scene.cost>33)scene.stagger=true;
      scene.fast=scene.stagger&&scene.cost<10?scene.fast+1:0;
      if(scene.fast>=20)scene.stagger=false;
      scene.parity^=1;
      scene.cost=scene.count=0;
      scene.time=t;
    }
    const slot=scene.count++;
    const age=t-sprite.last;
    if(scene.stagger&&(slot&1)===scene.parity&&age>0&&age<.09)return 0;
    return Math.max(scene.count,scene.previous);
  }
  function select(mode){
    enabled=mode==='plasma';
    if(!enabled){
      for(const cache of [sprites,worlds,closeups]){
        for(const sprite of cache.values())sprite.release?.();
        cache.clear();
      }
    }
    try {localStorage.setItem(preference,enabled?'plasma':'classic');} catch {}
  }
  // A constant kind lets the driver discard all the other surfaces, jets,
  // worlds and sky passes before compiling this particular shader.
  const fragment=kind=>`#version 300 es
precision highp float;
precision highp sampler3D;
const int kind=${kind};
uniform sampler3D field;
uniform float time, seed, side;
uniform vec2 cameraOffset;
uniform int dwarfStyle;
uniform bool shedding;
uniform vec3 tintRGB;
uniform float orientation;
uniform vec2 binaryAxis;
out vec4 frag;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float noise3(vec3 p){
  vec3 f=fract(p);
  return texture(field,(floor(p)+f*f*(3.-2.*f)+.5)/128.).r*2.-1.;
}
const mat3 turn=mat3(.00,.8,.60,-.80,.36,-.48,-.60,-.48,.64);
float fb(vec3 p){
  float n=0., a=.68;
  // The finest layers of the turbulence fall below a pixel on the stellar sprites.
  for(int j=0;j<${kind===26?6:4};j++){n+=a*noise3(p);p=turn*p*2.08+13.15;a*=.56;}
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
// Convective cells are sampled in rotating 3D coordinates. Cooler atmospheres
// advect along latitude, with the storm also displacing the surrounding bands.
vec3 cloudDeck(vec3 n,float t){
  float limb=n.z;
  n.xy=rot(orientation)*n.xy;
  n.xz=rot(.028*t)*n.xz;
  float lat=n.y+.035*sin(4.*n.x+seed)+.014*sin(seed+n.z*6.);
  vec2 spot=(n.xy-vec2(.34,-.24))*vec2(4.6,10.);
  float d=length(spot),storm=(1.-smoothstep(.15,2.,d))*smoothstep(.0,.4,n.z);
  lat-=.095*spot.y*storm;
  vec3 p=vec3(n.x*3.,lat*17.,n.z*3.)+seed;
  float curls=fb(p+vec3(t*.035,0.,0.));
  float bands=lat*19.+curls*.69;
  float eddy=fb(vec3(rot(storm*3.+t*.026)*spot,seed));
  float f=.46+.22*sin(bands)+.12*sin(bands*2.7)+.21*curls+.11*fb(p*3.);
  f=mix(f,.35+.23*sin(12.*d+2.7*eddy)+.16*eddy,storm);
  bool hot=dwarfStyle<2, cool=dwarfStyle>=4;
  float grain=fb(n*8.+seed+vec3(t*.02,0.,0.))+.38*fb(n*29.+seed);
  vec3 low=hot?vec3(.20,.013,.012):cool?vec3(.066,.054,.14):vec3(.144,.018,.116);
  vec3 mid=hot?vec3(.70,.088,.048):cool?vec3(.33,.30,.48):vec3(.51,.092,.29);
  vec3 high=hot?vec3(1.,.51,.255):cool?vec3(.86,.85,.97):vec3(1.,.38,.50);
  if(hot)f=.55+.27*grain+.29*(f-.5)+.11*curls;
  else if(cool)f=.46+.20*sin(bands*.72)+.07*sin(2.4*bands)+.10*curls+.052*grain+.22*storm;
  else f=.46+.68*(f-.46)+.115*grain;
  if(dwarfStyle%2==0){
    f=mix(f,.47+.17*curls+.135*grain,storm);
    f+=cool?.10:-.105;
    low*=.66;
    mid*=cool?vec3(1.19,1.18,1.03):vec3(.79,.77,.94);
  } else f+=(seed/26.-.5)*.24;
  vec3 deck=mix(low,mid,smoothstep(.04,.64,f));
  deck=mix(deck,high,smoothstep(.57,1.02,f));
  return deck*(.36+.70*pow(limb,.55))+.105*tintRGB*pow(1.-limb,3.);
}
vec4 voidStar(vec2 p,float t){
  float r=length(p);
  vec2 ray=p/max(r,.001);
  vec2 swirl=rot(3.2*r+.28*t)*ray;
  float n=fb(vec3(swirl*3.,r*2.+t*.16));
  float thread=fb(vec3(swirl*10.,r*4.+t*.43)+n*.73);
  float edge=r-1.+.069*n+.039*thread;
  float tear=exp(-abs(edge)*28.)*max(0.,.45+n+thread);
  float holes=pow(max(0.,n*.72+thread*.52),2.);
  vec3 c=vec3(.26,.044,.078)*max(0.,.28+n+thread*.47)*smoothstep(.03,.91,r);
  c+=vec3(1.,.081,.04)*(tear+.66*holes)+vec3(1.,.44,.32)*tear*tear;
  float fade=1.-smoothstep(1.02,1.60,r);
  return vec4(c*fade,fade*max(1.-smoothstep(-.02,.16,edge),clamp(c.r+.22+n*.44,0.,1.)));
}
float dustDensity(vec2 p,float r,float phase){
  vec2 axis=rot(phase+1.6*log(r))*p/r;
  float billows=fb(vec3(axis*5.,r*19.+seed));
  float lanes=fb(vec3(axis*12.,r*69.+seed)+billows*.78);
  return .56+.62*billows+.31*lanes+.12*sin(144.*r+billows*3.);
}
vec4 gasDisk(vec2 p,float t){
  float r=length(p);
  if(r>1.||r<orientation-.04)return vec4(0.);
  // Add up to 50% to the shared rotation. Blend between staggered
  // flows so the spiral never winds into fine threads on long flights.
  float rate=.005*(1.-smoothstep(orientation,.93,r));
  float age=mod(t,120.);
  float v=dustDensity(p,r,age*rate);
  if(age>80.) v=mix(v,dustDensity(p,r,(age-120.)*rate),smoothstep(80.,120.,age));
  float haze=smoothstep(orientation-.024,orientation+.04,r)*(1.-smoothstep(.68,1.,r));
  vec3 c=mix(vec3(.13,.047,.046),vec3(.83,.372,.16),smoothstep(.14,1.19,v));
  c+=vec3(.43,.285,.12)*smoothstep(.55,1.22,v)*(1.-r);
  float opacity=haze*clamp((shedding?.73:.42)+v*.31,0.,.96);
  return vec4(c*opacity,opacity);
}
// Circular crown with a smooth tangent into the outer disk.
float crown(float dx,float radius,float height){
  float u=dx/radius;
  float roundTop=sqrt(.18*log(1.+exp((1.-u*u)/.18)));
  return max(0.,radius*roundTop+height*exp(-.38*u*u));
}
vec4 lens(vec2 p,float t){
  bool pair=kind==16;
  bool dormant=kind==12;
  bool quasar=kind==15;
  float r=length(p);
  float x=p.x,y=p.y;
  float horizon=dormant?.16:.22;
  float a=length(p+binaryAxis)-.155;
  float b=length(p-binaryAxis)-.117;
  float d=pair?min(a,b):r-horizon;
  float pixel=2.24/side;
  float shade=1.-smoothstep(-pixel,pixel,d);
  // Keep the nearer photon ring visible across the more distant shadow.
  float rimDistance=pair?(binaryAxis.y<0.?b:a):d;
  float photon=exp(-abs(d-.005)/max(.0022,pixel*.67));
  if(pair)photon=max(photon,exp(-abs(rimDistance-.005)/max(.0022,pixel*.67)));
  if(dormant){
    float ripple=fb(vec3(normalize(p+1e-6)*4.,r*17.+seed+t*.06));
    float echo=exp(-abs(d-.15-.026*ripple)*46.)*max(0.,.15+ripple)*.21;
    vec3 shine=vec3(.56,.71,.99)*(echo+.15*photon);
    return vec4(shine,max(shade,shine.b));
  }
  float depth=quasar?.30:pair?.12:kind==14?.145:.094;
  float separation=abs(binaryAxis.x)/.24;
  float offset=pair?-.019*binaryAxis.x/.24:0.;
  float inner=pair?.376:horizon;
  // Tidal displacement follows each centre and fades into the outer disk.
  float bend=pair?.06*binaryAxis.y*(exp(-sq((x-binaryAxis.x)/.18))-exp(-sq((x+binaryAxis.x)/.19))):0.;
  float mid=y-bend;
  float rho=length(vec2(x,mid/depth));
  float front=smoothstep(0.,max(.004,pixel),-mid);
  float sideY=y>0.?1.:-1.;
  float wrap=crown(x,y>0.?.285:.222,0.);
  if(pair){
    float ca=crown(x+binaryAxis.x,y>0.?.196:.16,-binaryAxis.y*sideY);
    float cb=crown(x-binaryAxis.x,y>0.?.154:.122,binaryAxis.y*sideY);
    wrap=max(ca,cb)+.014*sq(max(0.,1.-abs(ca-cb)/.056));
  }
  float arc=(abs(y)-wrap)/(.012+.23*wrap);
  float belt=exp(-abs(arc)*1.62)*(y>0.?1.:.48);
  float lensed=abs(arc)*.12+.05*abs(x);
  float shroud=1.-smoothstep(.36,.98,abs(x));
  float farSide=belt*shroud*(1.-shade);
  float edge=pair?length(vec2(x-offset,mid*inner/.038)):rho;
  float rim=max(fwidth(edge)*.5,.004);
  float opening=smoothstep(inner-rim,inner+rim,edge);
  float band=opening*(1.-smoothstep(.44,1.03,rho));
  band*=mix((1.-shade)*.65,orientation,front);
  if(pair)band+=.26*exp(-sq(mid/.022))*exp(-sq(x/.17))*orientation*(1.-shade)*separation;
  if(farSide+band<.001&&d>.05)return vec4(0.);
  float rad=mix(rho,lensed,step(band,farSide));
  float spin=t*.34+seed+log(.17+rad)*2.1;
  vec2 flow=rot(spin)*normalize(vec2(x,y/depth)+1e-5);
  float streak=fb(vec3(flow*3.,rad*32.+seed));
  float flame=fb(vec3(flow*12.,rad*98.)+streak*.56);
  float matter=clamp(.65+.57*streak+.44*flame+.18*sin(rad*147.+streak*2.3),.10,1.6);
  float fall=exp(-2.2*max(0.,rho-.28));
  float emission=(farSide*.91+band*fall)*(.98-.44*x);
  float fire=emission*matter*1.6;
  vec3 blaze=mix(tintRGB*tintRGB,tintRGB,smoothstep(.12,.76,fire));
  blaze=mix(blaze,vec3(1.,.97,.91),smoothstep(.84,1.82,fire));
  vec3 c=blaze*(1.-exp(-fire*2.5))+.55*photon*mix(tintRGB,vec3(1.),.4);
  c+=tintRGB*.16*exp(-abs(d)*22.);
  if(quasar)c+=vec3(.49,.65,1.)*exp(-sq(d/.09))*(1.-shade);
  return vec4(c,clamp(max(shade,max(max(c.r,c.g),c.b)),0.,1.));
}
// A narrow texture in jet coordinates. Plasma advects away from the pole,
 // with separate flow speeds for the spine, the sheath and its shock fronts.
vec4 jet(vec2 uv,float t){
  bool hole=kind==20, pulse=kind==21, proto=kind==23, giant=kind==24, mirror=kind==25;
  float u=uv.x;
  float speed=hole?.21:pulse?.52:proto?.115:giant?.14:.29;
  float travel=u-t*speed;
  float width=hole?.19+.44*(1.-exp(-u*6.)):
    proto?.44+.18*u:giant?.23+.49*(1.-exp(-u*5.)):.08+.86*sqrt(u)*smoothstep(-.07,.6,u);
  float phase=travel*26.+seed;
  float sway=(.105*sin(phase*.42)+.061*sin(phase*.86+seed))*smoothstep(.0,.24,u);
  float y=(uv.y*2.-1.)/width-sway;
  if(abs(y)>2.7)return vec4(0.);
  vec3 p=vec3(y*3.,travel*17.,seed+t*.16);
  float fog=fb(p);
  float twist=phase+fog*.82;
  float grain=fb(vec3(y*13.+fog*1.6,(u-t*speed*.74)*43.,seed+.23*t));
  float mist=max(.0,.56+fog*.72+grain*.42);
  float stream=exp(-abs(y+.12*fog)*4.);
  float halo=exp(-sq(y*1.35));
  float corkscrew=exp(-abs(y-.40*sin(twist))*15.)*(.54+.43*cos(twist));
  float strand=exp(-abs(y+.33*sin(twist+grain*.63))*19.);
  float knots=pow(.5+.5*cos(phase*(pulse?2.45:1.55)+y*y*2.+fog*.8),5.);
  float sheath=exp(-sq(y*.88))*mist*mist;
  float spine=stream*(.64+.26*fog+.4*grain)+halo*(.32+.25*fog);
  float light=spine+sheath*(proto||giant?.89:.46)+(.63*corkscrew+.27*strand)*mist;
  light+=knots*halo*(pulse?1.:.44);
  float fade=hole?1.-.4*u:1.-smoothstep(.16,1.,u);
  float strength=fade*(.91+.51*exp(-u*9.))*(mirror?.5:1.);
  if(kind==21||kind==22){
    // A narrow polar spine inside a slower turbulent sheath. Break up the
    // regular train of pulses so the shocks dissolve into the outflow.
    float beam=exp(-abs(y+.036*grain)*17.);
    float shock=exp(-sq((abs(y)-.38+.10*grain)*9.));
    float clots=max(0.,.29+.68*fog+.42*grain);
    float pulseFront=exp(-sq((.5-fract(phase*.21+.21*y*y+.11*fog))*8.));
    light=.72*spine+.29*sheath+.57*beam+.27*strand*mist
      +.41*shock*clots+.21*corkscrew*mist;
    if(pulse)light+=pulseFront*halo*(.48+.85*clots);
    else light+=.28*knots*clots*halo;
  }
  if(hole)strength*=smoothstep(0.,.05,u);
  vec3 c=tintRGB*light+vec3(.69,.78,1.)*pow(max(0.,light-.85),1.6)*.57;
  if(proto||giant)c+=vec3(.54,.18,.035)*sheath;
  c*=strength*(1.-smoothstep(.82,1.,abs(uv.y*2.-1.)));
  return vec4(c,max(c.r,max(c.g,c.b)));
}

// Evolutionary stages. The periods here are compressed to seconds of flight time.
const int CLUMP=30, AGB=31, POST_AGB=32, SUBGIANT=33, MIRA=34;
const int STRAGGLER=35, HELIUM=36, CEPHEID=37, HYPER=38, REBORN=39;
const int K_V=40, F_V=41, B_V=42, O_V=43, A_III=44, A_I=45, BE=46;
float breath(float t){
  if(kind==MIRA)return sin(t*.523598776);
  if(kind==CEPHEID){
    float p=t*${cepheidOmega.toFixed(10)}+seed;
    return .82*sin(p)-.22*sin(2.*p+.8);
  }
  float a=t*.66+seed;
  return .85*sin(a)+.15*sin(a*2.-.8);
}
// Convection on the helium burning giant. Disperse tiny hot cells between larger granules.
vec3 clumpLight(vec3 n,float t,float z){
  vec3 p=n*8.6+seed;
  float haze=fb(p*.47);
  vec3 q=p+drift(p*.77+.015*t)*.46;
  q+=.14*drift(q*2.15-.021*t);
  float patches=fb(q+.031*t);
  vec3 fine=q*3.1+.36*drift(q*3.5-.034*t);
  float grain=fb(fine-.05*t);
  float lane=exp(-abs(fb(fine*1.07+.053*t)+.21*grain)*6.7);
  float f=.52+.26*z+.24*haze+.23*patches+.26*grain-.23*lane+.10*noise3(p*19.+.05*t);
  vec3 mid=mix(vec3(.71,.225,.043),vec3(1.,.616,.203),smoothstep(.06,.61,f));
  vec3 lit=mix(mid,vec3(1.,.965,.74),smoothstep(.48,1.10,f));
  return lit*(.69+.34*pow(z,.66))+.085*vec3(1.,.62,.26)*pow(z,3.);
}
// A few continent-sized hot upwellings. Cooler, dark filaments thread between them.
vec3 agbLight(vec3 n,float t,float z){
  vec3 p=n*2.25+seed;
  float b=breath(t);
  vec3 q=p+.52*drift(p*.83-.058*t);
  q+=.21*drift(q*1.9+.045*t);
  vec3 v=q*3.5+.54*drift(q*3.8-.032*t);
  float fine=fb(v*2.9+.041*t);
  float churn=fb(v+.015*t);
  float billows=fb(q-.046*t+.13*churn);
  float seams=exp(-abs(billows+.24*churn+.10*fine)*5.5);
  float boil=.5+.24*z+.44*fb(p*.76+.027*t)+.31*billows+.27*churn+.16*fine-.31*seams;
  float f=boil+.075*b-.25*(1.-z);
  vec3 ash=vec3(.21,.006,.014),brick=vec3(.85,.082,.026);
  vec3 red=mix(ash,brick,smoothstep(-.35,.49,f));
  vec3 gold=mix(vec3(1.,.32,.065),vec3(1.,.785,.435),smoothstep(.69,1.28,f));
  return mix(red,gold,smoothstep(.35,.91,f))*(.75+.27*sqrt(z));
}
vec3 plasma(vec3 n,float t){
  if(kind==9)return cloudDeck(n,t);
  float z=n.z;
  float spin=kind==29?.128:kind==BE?.32:kind==B_V?.095:kind==O_V?.063:kind==F_V?.043:.016;
  n.xz=rot(spin*t)*n.xz;
  if(kind==CLUMP)return clumpLight(n,t,z);
  if(kind==AGB||kind==MIRA||kind==REBORN){
    vec3 surface=agbLight(n,t,z);
    if(kind==AGB)return surface;
    if(kind==MIRA){
      float pulse=breath(t);
      float shadow=fb(n*4.+seed+t*.063);
      float absorption=.45+.46*smoothstep(-.37,.46,shadow+.58*pulse);
      return surface*vec3(1.11,.61+.35*pulse,.75+.17*pulse)*absorption+vec3(.105,.001,.02);
    }
    // Carbon-rich ejecta obscure much of the swollen core.
    float soot=fb(n*3.+seed+.1*t+drift(n*6.-t*.083)*.62);
    return surface*vec3(1.,.72,.44)*(.30+.83*smoothstep(-.45,.26,soot));
  }
  if(kind==18||kind==19){
    vec3 crust=n*2.35+seed;
    float seam=fb(crust+.35*drift(crust+t*.08));
    float crack=exp(-abs(seam)*13.);
    float limb=pow(z,.58);
    if(kind==19)return vec3(.064,.046,.09)+tintRGB*(.105*limb+.34*crack);
    // A largely incandescent surface with two hot polar caps and faint
    // crustal structure. Save the dark fractures for the mirror apparition.
    float pole=abs(dot(n,normalize(vec3(.33,.86,.35))));
    return tintRGB*(.44+.48*limb+.12*seam)+vec3(.86,.95,1.)*(.39*limb+.13*crack+.82*smoothstep(.86,1.,pole));
  }
  vec3 p=n+seed;
  float cells=kind==28?1.75:kind==29?12.:kind==2?4.1:kind==1?6.7:kind==4||kind==10?2.8:kind==3?8.:kind==8?5.1:10.5;
  if(kind==SUBGIANT)cells=6.7;
  if(kind==CEPHEID)cells=4.2;
  if(kind==HYPER)cells=2.1;
  if(kind==K_V)cells=9.6;
  if(kind==F_V)cells=14.1;
  if(kind==A_III)cells=5.8;
  if(kind==A_I)cells=3.1;
  if(kind==B_V||kind==BE)cells=12.4;
  if(kind==O_V)cells=8.2;
  if(kind==STRAGGLER||kind==HELIUM){
    n.xz=rot((kind==STRAGGLER?.24:.08)*t)*n.xz;
    p=n+seed;
    cells=kind==STRAGGLER?8.:5.;
  }
  vec3 q=p*cells;
  float broad=fb(q*.63);
  q+=.78*drift(q*.82+.035*t)+.26*drift(q*2.1-.08*t);
  q+=.115*drift(q*5.+.14*t);
  float storm=fb(q+.035*t);
  float grain=fb(q*4.9-.062*t); if(kind==2) grain+=.84*fb(p*34.+drift(p*15.)*1.6-.046*t);
  float lace=fb(q*1.83+drift(q*1.4)*.68+.03*t);
  float filament=exp(-abs(lace+.18*grain)*8.);
  float heat=.43*broad+.56*storm+.31*grain+.39*filament;

  if(kind==K_V){
    // Paired magnetic spots with bright, ragged margins and smaller companions.
    vec2 g=rot(seed)*vec2(.36,.23);
    vec2 h=rot(seed*.69)*vec2(-.61,.14);
    float spot=umbra(n,g,.106,grain)+umbra(n,g+vec2(.112,.076),.049,grain)
              +umbra(n,g+vec2(.067,-.05),.023,grain)+umbra(n,h,.068,grain)+umbra(n,h-vec2(.12,.03),.029,grain);
    float plage=exp(-sq((spot-.13)*13.))*(.32+.31*grain);
    float f=.29+.35*z+.49*heat+.17*grain+.09*noise3(p*141.)+plage-.84*spot;
    vec3 orange=mix(vec3(.48,.044,.014),vec3(1.,.34,.039),smoothstep(-.06,.57,f));
    return mix(orange,vec3(1.,.84,.42),smoothstep(.48,1.2,f))*(1.-.72*min(1.,spot));
  }
  if(kind==F_V){
    float lanes=exp(-abs(lace+.21*grain)*6.);
    float f=.37+.41*z+.29*heat+.22*grain-.23*lanes+.12*noise3(p*167.);
    vec3 straw=mix(vec3(.86,.43,.11),vec3(1.,.876,.55),smoothstep(-.12,.54,f));
    return mix(straw,vec3(1.,1.,.985),smoothstep(.40,1.04,f));
  }
  if(kind==B_V||kind==BE){
    // Gravity darkening is strongest on the fast equator of an emission-line star.
    float polar=pow(abs(n.y),1.85);
    float f=(kind==BE?.08+.27*z+.87*polar:.20+.49*z+.33*polar)+.28*heat+.13*filament;
    vec3 blue=mix(vec3(.11,.18,.63),vec3(.445,.71,1.),smoothstep(.03,.54,f));
    return mix(blue,vec3(.98,1.,1.),smoothstep(.43,1.03,f));
  }
  if(kind==O_V){
    float f=.21+.39*z*z+.39*heat+.18*filament+.12*grain;
    vec3 blue=mix(vec3(.065,.057,.54),vec3(.083,.44,1.),smoothstep(-.15,.48,f));
    return mix(blue,vec3(.80,.98,1.),smoothstep(.32,1.05,f));
  }
  if(kind==A_III||kind==A_I){
    float f=.25+.42*z+.34*heat+.12*grain;
    if(kind==A_I)f+=.21*broad+.11*storm+.06*sin(.44*t+seed);
    vec3 pearl=mix(vec3(.26,.39,.68),vec3(.79,.86,1.),smoothstep(-.16,.60,f));
    vec3 white=kind==A_I?vec3(1.,.98,.88):vec3(1.);
    return mix(pearl,white,smoothstep(.42,.99,f))+.10*filament;
  }
  if(kind==SUBGIANT){
    vec2 g=rot(seed)*vec2(.36,.1);
    float spots=umbra(n,g,.085,grain)+umbra(n,g+vec2(.12,-.07),.038,grain)+umbra(n,-g*1.6,.057,grain);
    float f=.31+.36*z+.45*heat+.17*grain;
    vec3 color=mix(vec3(.71,.20,.03),vec3(1.,.68,.30),smoothstep(.0,.63,f));
    return mix(color,vec3(1.,.99,.89),smoothstep(.46,1.10,f))*(1.-.84*spots);
  }
  if(kind==POST_AGB)return mix(vec3(.41,.70,1.),vec3(.97,.98,1.),.43+.32*z+.17*heat);
  if(kind==STRAGGLER){
    float poles=pow(abs(n.y),1.6);
    float f=.21+.28*z+.46*poles+.26*heat+.11*filament;
    return mix(mix(vec3(.045,.15,.65),vec3(.15,.55,1.),smoothstep(.13,.56,f)),vec3(.93,1.,1.),smoothstep(.49,1.01,f));
  }
  if(kind==HELIUM){
    float f=.17+.54*z+.46*heat+.16*filament;
    return mix(mix(vec3(.38,.17,.87),vec3(.61,.70,1.),smoothstep(.1,.55,f)),vec3(1.,.99,1.),smoothstep(.42,.95,f));
  }
  if(kind==CEPHEID){
    float phase=breath(t);
    float f=.29+.35*z+.34*heat+.09*grain+.18*phase;
    vec3 gold=mix(vec3(.81,.33,.06),vec3(1.,.74,.32),smoothstep(-.1,.56,f));
    return mix(gold,vec3(1.,1.,.96),smoothstep(.35,1.,f))*(.91+.12*phase);
  }
  if(kind==HYPER){
    float cell=.42+.31*z+.34*heat+.32*broad-.17*filament+.12*grain;
    vec3 amber=mix(vec3(.68,.16,.031),vec3(1.,.68,.24),smoothstep(-.1,.53,cell));
    return mix(amber,vec3(1.,1.,.91),smoothstep(.37,1.00,cell));
  }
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
  if(kind==28){
    // Only a handful of cells cover an old giant. Gas wells up bright in their middles and sinks
    // in dark lanes between them. The carbon stars are redder still.
    bool carbon=dwarfStyle==1;
    float lanes=exp(-abs(lace+.20*grain)*4.6);
    float f=.40+.17*z+.46*broad+.40*storm+.20*grain-.40*lanes;
    vec3 low=carbon?vec3(.135,.006,.008):vec3(.30,.026,.010);
    vec3 mid=carbon?vec3(.66,.052,.018):vec3(.88,.190,.034);
    vec3 high=carbon?vec3(.98,.30,.085):vec3(1.,.62,.225);
    vec3 c=mix(mix(low,mid,smoothstep(-.12,.50,f)),high,smoothstep(.46,1.10,f));
    return c*(.50+.58*pow(z,.55));
  }
  if(kind==29){
    // Gravity darkening follows the rotation axis of the oblate surface.
    float polar=pow(abs(n.y),1.55);
    float shimmer=.23*heat+.085*grain+.09*filament;
    float f=.18+.32*z+.61*polar+shimmer;
    vec3 ivory=mix(vec3(.32,.43,.70),vec3(.85,.89,.97),smoothstep(.06,.68,f));
    return mix(ivory,vec3(1.,1.,1.),smoothstep(.64,1.10,f));
  }
  if(kind==1){
    float f=.19+.53*pow(z,3.)+.61*heat+.16*filament;
    return mix(mix(vec3(.07,.18,.65),vec3(.31,.60,1.),smoothstep(-.26,.46,f)),
        vec3(.99,1.,1.),smoothstep(.34,1.,f));
  }
  if(kind==3){
    float f=.31+.093*z+.66*heat+.32*filament;
    return mix(mix(vec3(.24,.006,.014),vec3(.84,.076,.027),smoothstep(.0,.79,f)),
      vec3(1.,.51,.19),smoothstep(.72,1.34,f));
  }
  if(kind==4){
    float f=.33+.24*z+.44*heat+.24*broad;
    return mix(mix(vec3(.62,.096,.008),vec3(1.,.368,.02),smoothstep(.04,.63,f)),
      vec3(1.,.89,.38),smoothstep(.49,1.19,f));
  }
  if(kind==5||kind==6||kind==7){
    bool dwarf=kind==6;
    float f=.22+.47*z*z+.51*heat+.10*filament;
    vec3 base=kind==7?vec3(.32,.23,.95):vec3(.073,.25,.82);
    vec3 c=mix(base,vec3(.50,.75,1.),smoothstep(-.2,.53,f));
    c=mix(c,vec3(1.),smoothstep(.43,1.16,f));
    return dwarf?mix(c,vec3(.94,.99,1.),.61):c;
  }
  if(kind==8){
    float f=.34+.32*z+.42*heat+.23*filament;
    return mix(vec3(.84,.20,.045),vec3(1.,.966,.74),smoothstep(.05,1.,f));
  }
  if(kind==10){
    float f=.39+.46*heat+.22*broad;
    vec3 giant=mix(vec3(.37,.038,.019),vec3(1.,.51,.14),smoothstep(.01,.9,f));
    return giant;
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
  if(exposure<=0.||abs(rad-extent)>.59)return 0.;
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
// Sample the original seeded geography, then add illumination, weather and
// terrain detail in sphere coordinates. The albedo is uploaded only on a cache miss.
uniform sampler2D geography;
uniform float coverage;
uniform vec3 globeAngles;
uniform vec3 sunlight;
vec3 localNormal(vec3 v){
  v.xy=rot(globeAngles.y)*v.xy;
  v.yz=rot(-globeAngles.z)*v.yz;
  v.xz=rot(-globeAngles.x)*v.xz;
  return v;
}
vec3 craterCell(vec3 p){
  vec3 cell=floor(p);
  vec3 center=.50+.24*drift(cell*7.);
  vec3 d=fract(p)-center;
  float radius=.28+.09*noise3(cell*3.);
  return d/radius;
}
float impact(vec3 p,vec3 sun,float warp){
  vec3 d=craterCell(p);
  float q=length(d)+warp*.11;
  return (.47*exp(-sq((q-.87)*7.))-.30*exp(-sq((q-.57)*4.)))*dot(sun,d)
    -.09*(1.-smoothstep(.42,.89,q))+.05*exp(-sq((q-.92)*12.));
}
vec4 world(vec2 p,float t){
  float r=length(p);
  if(r>1.085)return vec4(0.);
  int k=int(orientation);
  bool gas=k==0||k==1, ice=k==2, dry=k==3, lava=k==4, toxic=k==5;
  bool sea=k==6||k==7, earth=k==7, bare=k>=8&&k<=10, alien=k==11;
  // Airless worlds have no outer glow. Keep a two-pixel margin for derivatives.
  if(bare&&r>1.+4.4/side)return vec4(0.);
  float z=sqrt(max(0.,1.-r*r));
  vec3 n=vec3(p,z);
  vec3 local=localNormal(n);
  // Zero means there is no orbital source (rogue worlds and previews).
  bool hasSun=dot(sunlight,sunlight)>.5;
  vec3 sun=hasSun?sunlight:normalize(vec3(-.72,.57,.60));
  float mu=dot(n,sun);
  vec3 pos=local+seed;
  vec3 flow=drift(pos*2.7+((gas||toxic||sea)?.036*t:0.));
  vec3 q=pos*5.+flow*.83;
  float field1=fb(q+.42*drift(q*2.4));
  float field2=fb(3.2*q+1.5*field1+flow);
  float grain=fb(pos*83.+field2);
  // Longitude wraps at the back meridian of the full surface atlas.
  vec2 uv=vec2(.5+atan(local.x,local.z+1.e-7)*.159154943,.5-asin(clamp(local.y,-1.,1.))*.318309886);
  float weather=gas?.010:toxic?.020:sea?.005:.0015;
  uv+=weather*(flow.xy+.43*vec2(field1,field2)+grain*.12);
  vec3 col=texture(geography,uv).rgb;
  vec3 air=tintRGB,emit=vec3(0.);
  float relief=0.,sky=bare?0.:lava?.31:dry?.6:1.;
  float shine=pow(max(0.,dot(n,normalize(sun+vec3(0,0,1)))),48.);
  if(k==0){
    vec2 b=local.xy;
    float lat=b.y+.028*sin(3.*b.x+seed)+.015*sin(6.*local.z+seed);
    vec2 offset=vec2(.84*(fract(seed*.77)-.5),.36*sin(seed*2.3));
    vec2 v=(b-offset)*vec2(1.,1.95);
    float eyeSize=.095+.14*pow(fract(seed*.43),2.);
    // Stretch the eyewall with the jet stream and shear it into an asymmetric wake.
    vec2 e=v/eyeSize;
    float shear=sin(seed*3.1);
    e.y+=.17*sin(e.x*2.35+seed)+.16*shear*e.x;
    e.x*=1.+.13*sin(e.y*2.+seed)+.055*field1;
    float d=length(e)+.086*field1+.06*field2;
    float major=smoothstep(.15,.43,fract(seed*.27))*smoothstep(.0,.32,local.z);float swirl=major*exp(-d*d*.59);
    vec2 curl=rot((3.9+.22*sin(t*.4))*swirl)*v;
    lat+=.49*(curl.y-v.y)+.018*field1+.008*field2;
    vec3 airfield=vec3(b.x*5.+.14*t,lat*23.,local.z*4.)+seed;
    float belt=sin(lat*(24.+7.*sin(seed))+.76*sin(10.*lat+seed)+.46*field1);
    airfield.x+=1.3*belt;
    float spindrift=fb(airfield+drift(airfield*1.4)*.79);
    float clouds=.25*field1+.15*field2+.08*grain+.53*spindrift;
    col=texture(geography,uv+vec2(.016*spindrift,.085*(curl.y-v.y)+.009*spindrift)).rgb;
    col*=.84+.16*belt+.42*clouds+.042*sin(193.*lat+2.*spindrift);
    col=mix(col,vec3(1.,.96,.89),smoothstep(.26,.97,clouds)*.51);
    float w=d+3.*(1.-major)+.103*field2+.10*spindrift;
    float streak=fb(vec3(curl/eyeSize*4.,seed)+field1);
    vec3 vortex=mix(col*.46,vec3(1.,.92,.81),.42+.32*streak+.082*sin(16.*w+streak*2.));
    if(fract(seed*.23)<.31)vortex*=vec3(1.35,.59,.36);
    col=mix(col,vortex,1.-smoothstep(.68,1.24,w));
    col+=vec3(.31,.28,.22)*exp(-sq((w-1.12)*6.))*(.8+.38*field1);
    if(fract(seed*.23)<.31){
      float polar=abs(b.y)-.883-.035*field1-.013*sin(23.*b.x+seed+t*.3);
      emit+=vec3(.16,.95,.81)*(.54+.42*field2)*exp(-abs(polar)*41.)*(1.-smoothstep(.06,.68,mu));
    }
    air=mix(air,vec3(.56,.78,1.),.29);
    sky=1.55;
  }else if(gas){
    float swirls=fb(vec3(pos.x*8.,local.y*50.,pos.z*6.)+vec3(field2,field1,flow.z)*1.6);
    float clouds=.46*field1+.22*field2+.14*grain+.39*swirls;
    col*=.88+clouds*(k==0?.46:.28);
    col=mix(col,vec3(.95,.97,1.),smoothstep(.32,.89,clouds)*.46);
  }else if(sea){
    float seaMask=1.-smoothstep(.29,.64,max(col.r,col.g));
    float foam=fb(pos*9.+flow*2.6+field2+.18*grain);
    float vapor=clamp(.42+foam*.47+field1*.26+field2*.12,0.,1.);
    float clouds=smoothstep(.87-.67*coverage,1.12-.67*coverage,vapor)*min(1.,coverage*7.);
    col*=.89+.15*field1+.11*field2+.063*grain;
    col+=air*(.11+.77*shine)*seaMask;
    col=mix(col,vec3(.97,.982,1.)*(.92+.19*foam+.09*grain),clouds*.88);
    if(earth)col+=vec3(.07,.09,.015)*grain*(1.-seaMask);
  }else if(toxic){
    float eddy=fb(q*1.35+flow*3.+field2*.84+t*.041);
    col*=.95+.42*eddy+.17*field1+.13*grain;
    col+=air*smoothstep(.24,.96,eddy)*.39;
  }else if(lava){
    float molten=.69*col.r+.29*field1+.19*field2+.055*grain;
    float seams=exp(-abs(field1+.15*field2+.06*grain)*43.);
    float hot=smoothstep(.32,.68,molten)+seams*smoothstep(.0,.47,molten)*.48;
    col*=.43+.16*grain;
    emit=(air*hot*1.22+vec3(1.,.75,.2)*hot*hot*.72+col*.57)*(.94+.06*sin(t*1.65+field2*5.));
    emit*=1.-.56*smoothstep(.06,.68,fb(pos*4.+flow+vec3(t*.035)));
  }else if(ice){
    float frost=fb(q*.7+flow*1.7+.29*field2);
    col*=.94+.14*frost+.07*grain;
    col+=vec3(.68,.92,1.)*(.20*shine+.16*smoothstep(.05,.70,frost));
  }else if(dry){
    float sand=fb(vec3(pos.x*10.,pos.y*42.,pos.z*17.)+field1*1.7+flow);
    col*=1.+.14*field1+.055*grain+.085*sand;
    col=mix(col,vec3(1.,.82,.58),.38*smoothstep(.12,.87,field2+.42*field1));
  }else if(bare){
    float h=.56*field1+.30*field2+.21*grain;
    vec3 tangent=sun-n*mu;
    relief=.54*clamp((dFdx(h)*tangent.x+dFdy(h)*tangent.y)*side*.003,-.44,.44);
    if(mu>-.18){
      tangent=localNormal(tangent);
      relief+=impact(pos*3.4,tangent,field2)+.7*impact(pos*9.,tangent,grain)+.5*impact(pos*23.,tangent,field2);
    }
    col*=.92+.46*h;
    if(k==10)col+=vec3(.57,.74,.96)*shine*(.36+.44*grain);
  }else if(alien){
    col*=.84+.22*field1+.12*grain;
    emit=air*.23*pow(max(0.,field2+.28),3.);
  }
  float day=smoothstep(-.18,.43,mu);
  float rim=pow(1.-z,3.);
  float lighting=.109+(.36+.62*sqrt(max(.0,mu)))*day;
  if(hasSun)lighting+=.095*(1.-day);
  col=col*(lighting+day*relief)+emit+vec3(.009,.013,.028)*(1.-day);
  col+=air*sky*(rim*.67+.095*pow(1.-z,1.35))*(.12+.88*day);
  float mask=1.-smoothstep(1.-1.1/side,1.+1.1/side,r);
  float glow=sky*exp(-max(0.,r-1.)*56.)*(.10+.42*day)*(1.-smoothstep(1.04,1.08,r));
  return vec4(mix(air*glow,col,mask),mix(glow,1.,mask));
}
float mist(vec3 p,bool detail){
 float h=p.y;
 float base=noise3(p*.69+seed);
 float stack=smoothstep(.22,.91,abs(p.x)*.34+.52*base+.18);
 float shape=max(-h-.58+base*.45,h-1.42+base*.5);
 shape=max(shape,stack*1.17-.53-abs(h+.06));
 p.y*=1.24;
 float mass=shape+.42*noise3(p*2.13)+.23*noise3(p*4.84);
 if(!detail||mass<-.21)return mass;
 return mass+.105*noise3(p*10.4)+.065*noise3(p*22.)+.033*noise3(p*48.);
}
vec3 skyPass(vec2 uv,float t){
 vec3 ray=normalize(vec3(uv,1.));
 vec3 eye=vec3(.12*sin(t*.71),.075*sin(t*1.7),t*(.82+orientation*.73)+seed*4.);
 vec3 sun=normalize(vec3(-.6,.38,.9));
 vec3 light=mix(tintRGB,vec3(1.),.38);
 vec3 shadow=.034+vec3(.008,.015,.057)+.10*tintRGB;
 float spec=pow(max(0.,dot(ray,sun)),6.);
 vec3 sky=mix(.055*tintRGB+.02,light*.87,exp(-abs(ray.y)*3.2))+.4*spec*light;
 float visibility=1., travel=.09;
 vec3 result=vec3(0.);
 float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 float spark=coverage*exp(-length((uv-binaryAxis)*vec2(4.,2.)));
 for(int i=0;i<30;i++){
   float stepLen=.072+travel*.092;
   vec3 p=eye+ray*(travel+stepLen*(.32+.36*jitter));
   float mass=mist(p,true)+.16*(orientation-.5);
   if(mass>0.){
     float lit=clamp(.49+(mass-mist(p+sun*.24,false))*1.65-.68*mass,0.,1.);
     vec3 tone=mix(shadow,tintRGB*.67+.11,lit*lit);
     tone+=light*(spec+.27)*pow(lit,4.);
     tone+=vec3(.68,.81,1.)*spark*1.35;
     tone=mix(tone,sky,1.-exp(-travel*.125));
     float alpha=1.-exp(-mass*stepLen*6.4);
     result+=visibility*alpha*tone;
     visibility*=1.-alpha;
     if(visibility<.026)break;
   }
   travel+=stepLen;
 }
 return result+visibility*sky;
}


// An equatorial decretion disk. In the compressed plane the near half crosses
// the photosphere, while the far half disappears behind the spinning star.
vec3 emissionDisk(vec3 color,vec2 p,float t,float cover){
  vec2 q=vec2(p.x,p.y/orientation);
  float radius=length(q);
  float nearSide=1.-smoothstep(-.03,.03,p.y);
  float open=1.-cover*(1.-nearSide);
  float tip=abs(p.x)-1.;
  float beam=exp(-abs(p.y)*39.)*exp(-abs(tip)*2.1);
  float halo=exp(-sq(p.y*3.1)-sq(tip*1.35));
  color+=vec3(.39,.55,1.)*(.92*beam+.27*halo)*smoothstep(-.39,.0,tip);
  if(radius<.90||radius>3.78||open<=0.)return color;
  vec2 dir=q/radius;
  // At the near edge q.y is negative, opposite the visible surface's positive
  // z. Reverse the sampling angle so both move right across the foreground.
  vec2 outer=rot(seed-.21*t)*dir,inner=rot(seed-.64*t)*dir;
  float bend=.07*noise3(vec3(outer*2.,radius*2.)+seed);
  float d=radius+bend;
  float curl=fb(vec3(outer*2.9,d*6.)+seed);
  float sheet=fb(vec3(inner*2.2,(d+.025*curl)*19.)+seed);
  float striae=fb(vec3(outer*5.,(d+.018*sheet)*47.)+seed);
  float spiral=.5+.5*dot(outer,vec2(cos(4.5*d),sin(4.5*d)));
  float cloud=max(0.,.61+.62*curl+.41*sheet+.23*striae+.22*spiral);
  float edge=smoothstep(.90,1.08,radius)*(1.-smoothstep(2.26,3.76,d));
  float depth=edge*exp(-.71*(radius-1.))*(.36+.94*cloud);
  float lines=exp(-abs(sheet+.15*striae)*6.)*(.25+.75*spiral);
  vec3 gas=mix(vec3(.58,.78,1.),vec3(.97,.24,.46),smoothstep(.97,2.1,radius));
  gas+=mix(vec3(.74,.81,1.),vec3(1.,.51,.44),smoothstep(1.3,2.6,d))*lines;
  // Cooler foreground gas absorbs some of the continuum and glows in hydrogen.
  color*=1.-cover*nearSide*min(.72,depth*.62);
  return color+gas*open*depth*(.72-.26*cover);
}
void main(){
  if(kind==27){frag=vec4(skyPass(gl_FragCoord.xy/side*2.-vec2(1.,.5625),time),1.);return;}
  if(kind==26){frag=world((gl_FragCoord.xy/side-.5)*2.18,time);return;}
  if(kind>=20&&kind<26){frag=jet(gl_FragCoord.xy/vec2(side,side*.25),time);return;}
  vec2 p=((gl_FragCoord.xy+cameraOffset)/side-.5)*3.54;
  float initialRadius=length(p), r=initialRadius, t=time;
  if(kind==11){frag=voidStar(p,t);return;}
  if(kind>=12&&kind<=16){frag=lens(p*(1.12/1.77),t);return;}
  if(kind==17){frag=gasDisk(p/1.77,t);return;}
  bool disk=kind==BE&&orientation>0.;
  // Outside the final radial fade even an expanding giant is transparent.
  if(!disk&&initialRadius>=1.77){frag=vec4(0.);return;}
  vec2 plane=vec2(0.);
  if(disk){
    plane=(gl_FragCoord.xy/side-vec2(.5,.25))*7.6;
    p=plane*vec2(1.,1.21);
    r=length(p);
  }
  vec2 dir=p/max(.0001,r);
  bool lateGiant=kind==AGB||kind==MIRA||kind==REBORN||kind==HYPER;
  if(kind==STRAGGLER||kind==29){
    p=rot(kind==29?.32+.41*sin(seed):.29*sin(seed))*p;
    p.y*=kind==29?1.062+.023*cos(seed*1.7):1.13;
    r=length(p);
    dir=p/max(.0001,r);
  }
  if(kind==CEPHEID){
    float radius=1.-.048*breath(t);
    p/=radius;
    r/=radius;
  }
  float plume=0.;
  if(lateGiant){
    plume=fb(vec3(dir*2.3,.04*t)+seed);
    float pulsation=kind==MIRA?.115:kind==HYPER?.016:.041;
    float rad=1.+pulsation*breath(t)+.071*plume+.022*fb(vec3(dir*9.,seed+t*.09));
    p/=rad;
    r/=rad;
  }
  float z=sqrt(max(0.,1.-r*r));
  vec3 tint=kind==0?vec3(1.,.54,.105):kind==1?vec3(.23,.52,1.):vec3(1.,.21,.06);
  if(kind==3)tint=vec3(1.,.079,.012);
  if(kind==4||kind==8||kind==10)tint=vec3(1.,.391,.079);
  if(kind==5||kind==6)tint=vec3(.33,.56,1.);
  if(kind==7)tint=vec3(.56,.46,1.);
  if(kind==18||kind==19)tint=tintRGB;
  if(kind==28)tint=dwarfStyle==1?vec3(.86,.085,.030):vec3(1.,.225,.060);
  if(kind==29)tint=vec3(.56,.70,1.);
  if(kind==CLUMP||kind==SUBGIANT)tint=vec3(1.,.54,.18);
  if(lateGiant)tint=vec3(1.,.155,.044);
  if(kind==HYPER||kind==CEPHEID)tint=vec3(1.,.57,.14);
  if(kind==STRAGGLER||kind==POST_AGB)tint=vec3(.18,.56,1.);
  if(kind==HELIUM)tint=vec3(.52,.36,1.);
  if(kind==K_V)tint=vec3(1.,.29,.043);
  if(kind==F_V)tint=vec3(1.,.75,.39);
  if(kind==B_V||kind==BE)tint=vec3(.35,.61,1.);
  if(kind==O_V)tint=vec3(.11,.39,1.);
  if(kind==A_III||kind==A_I)tint=vec3(.66,.79,1.);
  float edge=r-1.;
  vec3 aura=vec3(0.);
  if(r>=1.77&&!disk){frag=vec4(0.);return;}
  if(edge>-.1&&r<1.77){
    vec3 pt=vec3(dir*9.,edge*5.-.30*t)+seed;
    float billow=fb(pt*.66);
    pt.xy+=.32*drift(vec3(dir*13.,edge*14.-t*.31)).xy; float strokes=fb(pt*vec3(6.,6.,1.4)+billow*1.2);
    float wisps=fb(pt*vec3(18.,18.,2.8)+strokes*.7);
    float ray=clamp(.5+.58*billow+.34*strokes+.17*wisps,.03,1.);
    float d=max(0.,edge);
    float falloff=kind==0?13.:kind==1?7.:(kind==28||lateGiant||kind==HELIUM)?5.:10.;
    if(kind==K_V||kind==F_V||kind==B_V)falloff=14.;
    if(kind==O_V||kind==A_I)falloff=5.1;
    float haze=.19*exp(-d*4.6)+.28*exp(-d*falloff);
    float corona=exp(-d*falloff*1.65/(ray+.09))*(.18+.77*ray);
    aura=tint*(haze+corona);
    if(kind==CLUMP)aura=tint*(haze*.76+corona*.70);
    if(lateGiant)aura=tint*(.85*haze+corona*.6);
    if(kind==6)aura=tint*(haze+.5*corona);
    if(kind==29)aura=tint*(.8*haze+.33*corona)*(.76+.57*dir.y*dir.y);
    if(kind==BE)aura=tint*(haze+.48*corona)*(.75+.41*dir.y*dir.y);
    if(kind==F_V||kind==A_III)aura=tint*(.76*haze+.68*corona);
    if(kind==O_V||kind==A_I||kind==7){
      // Separate angular sectors launch different amounts of material.
      // Dense plumes stay long and ragged, with dark lanes between them.
      bool wr=kind==7;
      vec2 u=rot(d*(wr?.53:.29)-t*(wr?.086:.046))*dir;
      float plume=fb(vec3(u*3.1,d*1.6-.13*t)+seed);
      float filament=fb(vec3(u*29.,d*6.-t*.63)+.69*plume+seed);
      float flow=smoothstep(-.40,.64,plume+.4*billow);
      float gaps=max(.0,.37+.94*plume+.64*filament+.32*wisps);
      float wind=gaps*exp(-d*mix(10.,wr?2.45:3.3,flow));
      float streak=max(0.,.34+.95*strokes+.45*wisps)*exp(-d*(wr?4.7:6.5));
      vec3 hot=wr?vec3(.57,.74,1.):kind==O_V?vec3(.31,.67,1.):vec3(.98,.85,.67);
      aura*=.32+.54*flow;
      aura+=mix(tint,hot,.68)*(wind*(wr?1.27:.88)+.42*streak);
      aura+=hot*.12*exp(-abs(edge)*8.);
    }
    if(kind==9)aura=tintRGB*(dwarfStyle<2?.34:.145)*exp(-d*15.);
    aura+=(kind==28?vec3(.9,.30,.12)*.4:kind==29?vec3(.8,.9,1.):vec3(1.,.82,.57))*.22*exp(-abs(edge)*104.);
  }
  float pixel=(disk?7.6:3.54)/side;
  float profile=1.-smoothstep(-pixel,pixel,edge),clump=0.;
  if((kind==28&&shedding)||((kind==28||lateGiant)&&abs(edge)<.11+pixel))
    clump=fb(vec3(dir*3.,t*.05)+seed);
  // The thin outer layers of a red giant have no sharp edge.
  if(kind==28||lateGiant)profile=1.-smoothstep(-.050-3.54/side,.022+3.54/side,edge+.030*clump);
  if(kind==7)profile=1.-smoothstep(-.044-pixel,.018+pixel,edge);
  vec3 light=vec3(0.);
  if(profile>0.){
    light=plasma(vec3(p,z),t);
    if(kind==10){
      light=mix(light,vec3(.35,.68,1.),.69*exp(-sq(r/.145)));
      light+=vec3(.70,.81,1.)*exp(-sq(r/.039));
    }
    if(kind!=9&&kind!=28&&!lateGiant)light+=tint*.38*exp(-abs(edge)*31.);
    if(kind!=28&&!lateGiant)light+=mix(tint,vec3(1.),.55)*.32*exp(-abs(edge)*129.);
  }
  vec3 col=mix(aura,light,profile);
  if(kind==9)col=mix(aura*.44,light,profile);
  if(kind==7&&r>.42){
    // Scatter light through the last opaque layers of the escaping wind.
    float shroud=fb(vec3(dir*6.,r*3.-.43*t)+seed);
    float hot=exp(-sq((edge+.13+.085*shroud)*5.));
    col+=vec3(.47,.52,1.)*hot*max(.0,.56+shroud)*.65;
  }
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
  if(kind==HELIUM){
    // Fast, curved streams from the stripped core.
    float turnAngle=.15*t+seed;
    float systemWind=stream(p,turnAngle,.76,1.23,t,z)+stream(p,turnAngle+1.53,.81,1.39,t+7.,z);
    float d=abs(edge);
    vec2 spiral=rot(-turnAngle+d*1.35)*dir;
    float plume=fb(vec3(spiral*9.,d*3.-t*.71)+seed);
    col+=vec3(.42,.31,.92)*(.83*systemWind+.63*max(.0,.37+plume)*exp(-d*3.8));
  }
  if(kind==CEPHEID)col+=tint*.19*(1.+breath(t))*exp(-abs(edge)*7.);
  if(lateGiant&&r>.42){
    // Broken patches of incandescent gas diffuse into the dust. Wind advects in radius.
    float fall=max(edge,0.);
    vec3 u=vec3(dir*3.7,edge*3.4-.17*t)+seed;
    float wind=fb(u+drift(u)*.6);
    float fil=fb(vec3(dir*14.,edge*7.-t*.35)+wind*.88+seed);
    float knot=fb(u*10.+fil*1.1);
    float filaments=max(0.,.40+.80*wind+.50*fil+.34*knot+.4*plume);
    float mist=filaments*exp(-fall*4.25)*smoothstep(.62,1.045,r);
    vec3 gas=mix(vec3(.73,.059,.030),vec3(1.,.49,.18),smoothstep(.5,1.8,filaments));
    if(kind==HYPER)gas=mix(vec3(.94,.40,.09),vec3(1.,.98,.65),clamp(filaments,0.,1.));
    col+=gas*mist*(kind==MIRA?.46:kind==HYPER?1.18:.70);
    float veil=smoothstep(.25,1.25,wind+.48*fil+.32*knot)*smoothstep(.42,.93,r);
    col*=1.-.53*veil;
  }
  if(lateGiant)col*=.94+(kind==MIRA?.24:.08)*breath(t);
  if(kind==28&&shedding){
    // Soot condenses in puffs above the surface. It dims the face of the star and glows dull red beside it.
    float ang=atan(p.y,p.x),fine=fb(vec3(dir*11.,r*7.-t*.07)+seed);
    for(int i=0;i<3;i++){
      float f=float(i),age=fract(t/70.+f*.333+seed);
      float at=.78+age*.98;
      float shell=exp(-sq((r-at-.09*clump)/(.050+.060*age)))*sin(age*3.14159);
      float side_=smoothstep(-.15,.55,cos(ang-f*2.3-seed*3.)+.45*clump);
      float soot=shell*side_*max(0.,.62+.9*clump+.55*fine);
      col*=1.-.74*clamp(soot,0.,1.)*(1.-.55*smoothstep(.96,1.05,r));
      col+=vec3(.42,.105,.034)*soot*smoothstep(.97,1.10,r)*.62;
    }
  }
  if((kind==2||kind==4||kind==5) && shedding){
    vec2 v=rot(.42+.24*sin(seed))*p;
    vec2 e=v-vec2(1.02+.1*sin(t*.17),.01);
    float fall=length(e*vec2(1.04,.84));
    vec3 pt=vec3(e*5.,t*.032)+seed;
    float fuzz=fb(pt*1.3+drift(pt*1.5)*.52);
    float dust=fb(pt*2.4+fuzz*.94-.09*t);
    float cloud=exp(-sq((fall-.37+fuzz*.19)*6.))*max(.0,.6+.75*dust+.5*fuzz);
    col+=(kind==5?vec3(.1,.31,.64):vec3(.57,.19,.10))*cloud*smoothstep(.71,1.09,r);
    col*=1.-.56*exp(-sq(fall*3.1))*clamp(.8+dust,0.,1.);
  }
  col*=1.-smoothstep(1.61,1.77,max(r,initialRadius));
  if(disk)col=emissionDisk(col,plane,t,profile);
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
    const programs=new Map();
    function compile(kind,text){
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,text);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      return shader;
    }
    const vertex=compile(gl.VERTEX_SHADER,`#version 300 es
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`);
    function shaderFor(kind){
      if(programs.has(kind))return programs.get(kind);
      const program=gl.createProgram();
      const shader=compile(gl.FRAGMENT_SHADER,fragment(kind));
      gl.attachShader(program,vertex);
      gl.attachShader(program,shader);
      gl.linkProgram(program);
      gl.deleteShader(shader);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      const uniform=name=>gl.getUniformLocation(program,name);
      gl.uniform1i(uniform('geography'),1);
      const pass={program,dwarfStyle:uniform('dwarfStyle'),side:uniform('side'),clock:uniform('time'),
        seed:uniform('seed'),shedding:uniform('shedding'),axis:uniform('binaryAxis'),offset:uniform('cameraOffset'),
        tint:uniform('tintRGB'),orientation:uniform('orientation'),clouds:uniform('coverage'),
        angles:uniform('globeAngles'),worldLight:uniform('sunlight')};
      programs.set(kind,pass);
      return pass;
    }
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
    const albedo=gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,albedo);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    // Each rotating world keeps its atlas resident for the lifetime of its
    // cached sprite. A restored WebGL context needs fresh texture handles.
    function bindGlobe(sprite){
      if(sprite.owner!==gl){
        const map=gl.createTexture();
        sprite.owner=gl;
        sprite.map=map;
        sprite.release=()=>{
          gl.deleteTexture(map);
          sprite.owner=sprite.map=sprite.release=null;
        };
        gl.bindTexture(gl.TEXTURE_2D,map);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sprite.base);
      }else gl.bindTexture(gl.TEXTURE_2D,sprite.map);
    }
    // A small viewport avoids reallocation when rendering multiple stars at different scales.
    function render(sprite,t,layers=1){
      const {program,dwarfStyle,side,clock,seed,shedding,axis,offset,tint,orientation,clouds,angles,worldLight}=shaderFor(sprite.kind);
      if(sprite.nextSize){
        const ratio=sprite.image.height/sprite.image.width;
        sprite.image.width=sprite.nextSize;
        sprite.image.height=sprite.nextSize*ratio;
        sprite.ctx.globalCompositeOperation='copy';
        sprite.nextSize=0;
      }
      const start=performance.now();
      const size=sprite.image.width,height=sprite.image.height;
      gl.useProgram(program);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.viewport(0,0,size,height);
      if(sprite.kind===9||sprite.kind===28)gl.uniform1i(dwarfStyle,sprite.style);
      const view=sprite.view;
      gl.uniform1f(side,view?view.side*size:size);
      gl.uniform2f(offset,view?view.left*size:0,view?view.bottom*size:0);
      gl.uniform1f(seed,sprite.seed);
      gl.uniform1i(shedding,sprite.shedding?1:0);
      gl.uniform1f(clock,t);
      if(sprite.kind===27){
        gl.uniform1f(clouds,sprite.flash);
        gl.uniform2f(axis,sprite.x,sprite.y);
      }
      if(sprite.kind===16){
        const orbit=binaryHoleOrbit(t);
        gl.uniform2f(axis,orbit.x,-orbit.y); // shader y points up
      }
      gl.uniform3fv(tint,sprite.rgb);
      gl.uniform1f(orientation,sprite.orientation);
      if(sprite.base){
        const pose=sprite.pose;
        gl.uniform3f(angles,pose.angle,pose.tilt,pose.pitch);
        const sun=pose.sun;
        if(sun)gl.uniform3f(worldLight,sun.x,-sun.y,sun.z);
        else gl.uniform3f(worldLight,0,0,0);
        bindGlobe(sprite);
        gl.uniform1f(clouds,sprite.coverage);
      }
      gl.drawArrays(gl.TRIANGLES,0,3);
      if(sprite.base)gl.bindTexture(gl.TEXTURE_2D,albedo);
      if(gl.isContextLost())return;
      sprite.ctx.drawImage(layer,0,limit-height,size,height,0,0,size,height);
      // Some drivers finish compiling at the first draw. Never turn that
      // one-off cost into a long pause followed by gradually shorter pauses.
      if(sprite.last===-Infinity||!sprite.fullSize)return;
      const floor=layers===1?sprite.floor:Math.max(96,Math.floor(sprite.floor/Math.sqrt(layers)/32)*32);
      if(sprite.fullSize<=floor&&size===sprite.fullSize)return;
      const budget=Math.min(sprite.budget,19/layers);
      const cost=performance.now()-start;
      // Keep layers on the same clock. Scale pixel count to the measured cost,
      // with room for compositing, then restore detail after sustained headroom.
      sprite.slow=cost>budget*1.25?sprite.slow+1:0;
      sprite.fast=cost<budget*.5?sprite.fast+1:0;
      if((sprite.slow>=2||cost>60)&&size>floor){
        sprite.nextSize=Math.max(floor,Math.floor(size*Math.max(.5,Math.sqrt(budget/cost))/32)*32);
        sprite.slow=0;
      }
      if(sprite.fast>=45&&size<sprite.fullSize){
        sprite.nextSize=Math.min(sprite.fullSize,size+64);
        sprite.fast=0;
      }
    }
    return {shaderFor,render};
  }
  function ready(kind){
    try {
      if(!device)device=createDevice();
      device.shaderFor(kind);
      return true;
    }catch(error){failed=true;console.warn('Using classic stellar art',error);return false;}
  }
  function prepare(radius,type,id,shedding=false,hex='#ffffff',orientation=0,scale=1,world=null,flight=false){
    let style;
    if(type==='Brown dwarf'){
      orientation=typeof brownDwarfBandAngle==='function'?brownDwarfBandAngle(id):0;
      style=brownDwarfStyle(id);
      hex=['#ff2832','#ff5332','#d9298d','#d9428d','#972aff','#978fff'][style];
    }
    if(type==='Red giant')style=Number(Frontier.carbonStar({id,type}));
    const surface=surfaceAliases.get(type)??type;
    const kind=world?26:types.indexOf(surface);
    if(kind<0||!enabled||failed||radius*scale<1||!ready(kind))return null;
    // The Be star and its disk share a wide sprite. A corona tap samples only the surface.
    const disk=type==='Be star'&&!flight?beStarPlane(id):null;
    if(disk)orientation=disk.flatten;
    const size=Math.min(768,Math.max(64,Math.ceil(radius*scale*(world?2.8:disk?9.12:4.25)/64)*64));
    const cache=world?(size>192?closeups:worlds):sprites;
    const key=[kind,id,size,shedding,hex,flight,world?.tilt].join(':');
    let sprite=cache.get(key);
    if(!sprite){
      const image=document.createElement('canvas');
      const jet=type.startsWith('Jet:');
      image.width=size;
      image.height=jet?size/4:disk?size/2:size;
      const ctx=image.getContext('2d');
      ctx.globalCompositeOperation='copy';
      // Jets, dust and stars with separate wind layers share a frame with
      // other expensive draws. Keep the wide Be disk and thin lens rims sharp.
      const layered=layeredTypes.has(type);
      const wind=outerWinds.has(type);
      const budget=jet?4:wind?9:layered?12:18;
      const floor=jet?192:disk?480:kind>=12&&kind<=16?384:wind?224:world||layered?288:320;
      // The disk rotates every frame in canvas coordinates. Its residual
      // differential flow advances only a fraction of a texel per refresh.
      // Stagger those redraws when several disks occupy the same nursery.
      const interval=kind===17?(size<=320?.42:.18)*(1+.36*Frontier.random(id+'/refresh')):
        kind===16?0:refreshInterval;
      const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
      // A second draw of the same plume reuses the first pole.
      sprite={image,ctx,style,base:world?.paint(size),coverage:world?.coverage,tilt:world?.tilt,kind,shedding,rgb,orientation,
        seed:textureSeed(id),last:-Infinity,interval,fullSize:size,floor,budget,slow:0,fast:0};
    }
    if(sprite.orientation!==orientation){
      sprite.orientation=orientation;
      sprite.last=-Infinity;
    }
    cache.delete(key);
    cache.set(key,sprite);
    if(cache.size>(cache===worlds?56:9)){
      const oldest=cache.keys().next().value;
      cache.get(oldest).release?.();
      cache.delete(oldest);
    }
    // Sample just the visible patch during a close pass. Keep the patch anchored
    // to the body between GPU updates so the flight camera can move every frame.
    if(flight)return (ctx,x,y,time,r,width,height)=>{
      const span=3.54*r;
      const patch=sprite.view;
      const outside=patch&&patch.size<1&&(
        x+span*patch.x>Math.max(0,x-span/2)+1||y+span*patch.y>Math.max(0,y-span/2)+1||
        x+span*(patch.x+patch.size)<Math.min(width,x+span/2)-1||
        y+span*(patch.y+patch.size)<Math.min(height,y+span/2)-1);
      if(!patch||outside||Math.abs(time-sprite.last)>=sprite.interval){
        const extent=Math.min(span,Math.max(width,height)*1.24);
        const left=Math.max(0,Math.min(span-extent,(width-extent)/2-x+span/2));
        const top=Math.max(0,Math.min(span-extent,(height-extent)/2-y+span/2));
        // Store fractions of the patch so a resolution change keeps the same view.
        sprite.view={side:span/extent,left:left/extent,bottom:(span-top-extent)/extent,
          x:left/span-.5,y:top/span-.5,size:extent/span};
        device.render(sprite,time);
        sprite.last=time;
      }
      const view=sprite.view;
      ctx.drawImage(sprite.image,x+span*view.x,y+span*view.y,span*view.size,span*view.size);
    };
    return (ctx,x,y,time,displayRadius=radius,pose)=>{
      const t=time??0;
      const reoriented=world&&pose&&(pose.tilt!==sprite.pose?.tilt||pose.pitch!==sprite.pose?.pitch||!!pose.sun!==!!sprite.pose?.sun);
      const interval=world&&displayRadius<8?1/16:sprite.interval;
      // A repeated pole or a second clipped pass must reuse this tick's result.
      const due=device&&(reoriented||Math.abs(t-sprite.last)>=interval);
      const shared=!world&&kind!==17&&kind!==16;
      const layers=!due?0:!shared?1:sprite.attempt===t&&sprite.last!==-Infinity?0:sceneLayers(ctx,t,sprite);
      if(due&&shared)sprite.attempt=t;
      if(layers){
        if(world)sprite.pose=pose??WorldMotion.frame(world.motion,t);
        let frame=t;
        if(!world&&surfaces.has(surface)&&surface!=='Cepheid variable'&&surface!=='Mira variable'){
          // A slow first frame can put the orbital clock well ahead of the
          // visible star. Ease back into sync without jumping several degrees.
          const elapsed=t-sprite.last;
          if(elapsed>0&&elapsed<.5){
            const step=Math.min(.06,elapsed*1.1);
            frame=Math.max(t-.4,Math.min(t,sprite.frame+step));
          }
          sprite.frame=frame;
        }
        const start=performance.now();
        device.render(sprite,frame,layers);
        if(shared&&sprite.last!==-Infinity)scenes.get(ctx).cost+=performance.now()-start;
        sprite.last=t;
      }
      const span=(world?2.18:disk?7.6:3.54)*displayRadius;
      if(disk){
        ctx.save();
        ctx.translate(x,y);
        ctx.rotate(disk.angle);
        ctx.drawImage(sprite.image,-span/2,-span/4,span,span/2);
        ctx.restore();
      }else ctx.drawImage(sprite.image,x-span/2,y-span/2,span,span);
      return sprite.pose;
    };
  }
  // Draw one reusable plume along local +x. Projection and spin remain on
  // the orbital clock even when the GPU updates the gas at a lower rate.
  function plume(style,phase,color){
    const paint=prepare(145,'Jet: '+style,phase,false,color);
    if(!paint)return null;
    return (ctx,time,length,halfWidth)=>{
      ctx.save();
      ctx.scale(length,halfWidth*2);
      paint(ctx,.5,0,time,1/3.54);
      ctx.restore();
    };
  }
  // Reuse the stellar context and noise volume. Only the clouds are rate limited.
  function cloudDeck(name,tint){
    if(!enabled||failed||!device||!ready(27))return null;
    const image=document.createElement('canvas');
    const sprite={image,kind:27,ctx:image.getContext('2d'),seed:Frontier.random(name+'/sky')*26,
      orientation:Frontier.random(name+'/strength'),rgb:[1,3,5].map(i=>parseInt(tint.slice(i,i+2),16)/255)};
    const sizes=[192,288,416,512,640];
    let level=2,last=-Infinity,slow=0,fast=0;
    return (t,x,y,flash)=>{
      if(!device||failed||!enabled)return null;
      if(t>=last&&t-last<refreshInterval&&!!flash===!!sprite.flash)return image;
      const size=sizes[level];
      if(image.width!==size){image.width=size;image.height=size*9/16;}
      sprite.flash=flash;sprite.x=x;sprite.y=y;
      const start=performance.now();
      device.render(sprite,t);
      const cost=performance.now()-start;
      // Use sustained render cost, ignoring one-off spikes from compilation.
      slow=cost>16?slow+1:0;
      fast=cost<6?fast+1:0;
      if(slow>=3&&level>0){level--;slow=0;}
      if(fast>=45&&level<sizes.length-1){level++;fast=0;}
      last=t;
      return image;
    };
  }
  return {cepheidPeriod,cepheidPulse,cloudDeck,prepare,plume,select,supports:type=>enabled&&!failed&&surfaces.has(type),get enabled(){return enabled;},get failed(){return failed;}};
})();
