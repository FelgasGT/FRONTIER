'use strict';

// Moons and planets with a surface shader of their own. Each is lit by its star, turns with the
// shared WorldMotion pose, and compiles in the background on the SpaceModels device. Without
// WebGL 2, art.js paints the same worlds from the maps at the end of this file.
const SpaceWorlds=(()=>{
  const TAU=Math.PI*2;
  const random=tag=>Frontier.random(tag);
  const unit=v=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};
  const globe=`
uniform vec3 pose;
uniform float reach;
uniform highp sampler3D pits;
float px;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
// From the view to the turning body and back.
vec3 inward(vec3 v){v.xy=rot(pose.y)*v.xy;v.yz=rot(-pose.z)*v.yz;v.xz=rot(-pose.x)*v.xz;return v;}
vec3 outward(vec3 v){v.xz=rot(pose.x)*v.xz;v.yz=rot(pose.z)*v.yz;v.xy=rot(-pose.y)*v.xy;return v;}
float bowls(vec3 q,float f){return textureLod(pits,(q*f+seed*1.7)/8.,0.).r/f;}
float height(vec3 q);
vec3 rough(vec3 n,vec3 q,float k){
  vec3 a=normalize(cross(q,vec3(.31,.90,.27))),b=cross(q,a);
  float e=max(.0035,px*1.1),h=height(q);
  vec3 g=a*(height(normalize(q+a*e))-h)+b*(height(normalize(q+b*e))-h);
  vec3 slope=outward(g)*(k/e);
  return normalize(n-slope/max(1.,length(slope)*.8));
}
// Bare ground stays bright towards the limb. Under air the light falls off smoothly.
float bare(vec3 n,vec3 g){
  float mu=max(0.,dot(g,sun)),flat_=dot(n,sun);
  return 1.55*mu/(mu+max(.10,n.z)+.12)*smoothstep(-.03,.11,flat_);
}
float soft(vec3 n,vec3 g){return max(0.,dot(g,sun)*.86+.14)*smoothstep(-.16,.24,dot(n,sun));}
// Scattered light in an atmosphere, over the disc and just past its edge.
vec4 air(float r,vec3 n,vec3 tint,float thick,float tall){
  float d=dot(r<1.?n:normalize(vec3(n.xy,.0)),sun),day=smoothstep(-.32,.42,d);
  float inside=thick*(.030+pow(1.-n.z,2.6))*day;
  float outside=thick*.92*exp(-(r-1.)/tall)*day;
  return vec4(tint,1.)*(r<1.?inside:outside);
}
vec3 show(vec3 c){c=max(vec3(0.),c);c=c*(1.+c*.14)/(1.+c*.62);return pow(c,vec3(1./2.2));}
vec4 finish(vec3 c,vec4 glow,float r){
  float mask=1.-smoothstep(1.-px,1.+px*.6,r);
  glow*=smoothstep(reach,1.+(reach-1.)*.40,r);
  vec3 lit=show(c*mask+glow.rgb);
  float a=max(mask,clamp(max(lit.r,max(lit.g,lit.b)),0.,1.));
  return vec4(lit+mask*grain(),a);
}
#define SETUP vec2 p=(gl_FragCoord.xy/size-.5)*2.*reach;px=2.*reach/size.x;float r=length(p);vec3 n=normalize(vec3(p,sqrt(max(0.,1.-r*r))));vec3 q=inward(n),s=q+seed;float mu=dot(n,sun);
`;
  const shaders={
    // Io: sulphur plains, sulphur dioxide frost, dark lava lakes and tall plumes.
    volcanic:globe+`
uniform vec4 vents[26];
float height(vec3 q){vec3 s=q+seed;return .030*fb(s*3.3,5)+.010*fb(s*13.,3);}
// Gas and dust thrown up from a vent in a wide umbrella that falls back as frost.
float plume(vec2 p,float r,vec3 v,float tall,float k){
  float off=length(v.xy);
  if(off<.62||v.z<-.62)return 0.;
  vec2 up=v.xy/off,d=p-v.xy;
  // Height is measured from the curved ground, so the canopy settles onto it.
  float a=dot(d,vec2(-up.y,up.x))/tall,b=dot(d,up)/(tall*off)+.5*a*a*tall;
  if(b<-.02||b>1.3||abs(a)>1.5)return 0.;
  float dome=length(vec2(a/1.05,b)),ang=atan(a,b+.02);
  float strands=.62+.7*fb(vec3(ang*3.4,dome*2.2-time*.16,k*9.),4);
  float shell=exp(-sq((dome-.86)/.115))*.42+smoothstep(1.02,.2,dome)*.20;
  float column=exp(-sq(a/(.05+.20*b)))*exp(-b*1.7);
  float hidden=v.z<0.?smoothstep(1.,1.+px*2.,r):smoothstep(.62,.95,off);
  return (shell*strands*1.25+column*(.9+.6*strands))*smoothstep(1.18,.9,dome)*smoothstep(-.02,.05,b)*hidden;
}
void main(){
  SETUP
  vec3 c=vec3(0.);
  vec4 glow=vec4(0.);
  if(r<1.+px*2.){
    float broad=fb(s*1.6,4),mid=fb(s*4.7+broad*.8,5),fine=fb(s*17.+mid,4);
    vec3 col=mix(vec3(.50,.315,.050),vec3(.76,.62,.205),smoothstep(-.42,.32,broad+.45*mid));
    col=mix(col,vec3(.83,.79,.55),smoothstep(.10,.62,mid+.32*fine-.25*broad)*.85);
    col=mix(col,vec3(.47,.44,.155),smoothstep(.12,.55,fb(s*2.6+7.,4)+.2*fine)*.55);
    col=mix(col,vec3(.40,.145,.030),smoothstep(.16,.62,-mid-.30*fine)*.62);
    float pole=smoothstep(.52,.96,abs(q.y)+.15*broad+.06*mid);
    col=mix(col,vec3(.150,.066,.026)*(1.+.7*mid),pole*.80);
    vec3 fire=vec3(0.);
    float edge=.24*mid+.15*fine;
    for(int i=0;i<26;i++){
      vec4 v=vents[i];
      float d=length(q-v.xyz)/v.w,k=fract(v.w*617.);
      if(d>9.)continue;
      float e=d*(1.+edge*.95);
      // Rings of fallen sulphur, red round the strongest vents and pale round the rest.
      float ring=exp(-sq((e-4.6-2.*k)/1.35)),fan=smoothstep(5.8,1.1,e);
      if(k>.62)col=mix(col,vec3(.52,.085,.022),(.72*ring+.22*fan)*smoothstep(-.7,.35,mid+.4));
      else if(k>.30)col=mix(col,vec3(.90,.88,.75),.52*fan);
      float floor_=smoothstep(1.24,.92,e),flow=smoothstep(2.7,1.1,e+1.1*fb(s*11.+k*9.,3));
      col=mix(col,vec3(.060,.040,.030),max(floor_*.96,flow*.70));
      // A lava lake glows where its crust tears, brightest along the shore.
      float tear=smoothstep(.10,.55,abs(fine)*1.4+.26*mid),shore=exp(-sq((e-.96)/.12));
      fire+=vec3(1.,.235,.030)*floor_*step(.38,k)*(.10+1.5*shore*tear+.55*tear)*(.85+.15*sin(time*.9+k*40.));
    }
    vec3 g=rough(n,q,.42);
    c=col*(bare(n,g)+.014)+fire*mix(1.25,.42,smoothstep(-.1,.4,mu));
  }
  if(reach>1.05)for(int i=0;i<4;i++){
    vec3 v=outward(vents[i].xyz);
    float tall=.17+.13*fract(vents[i].w*913.);
    float f=plume(p,r,v,tall,float(i)+seed);
    float day=smoothstep(-.42,.18,dot(v,sun));
    glow.rgb+=f*mix(vec3(.20,.052,.012)*.5,vec3(.42,.52,.70),day)*(.09+.44*day);
  }
  frag=finish(c,glow,r);
}`,
    // Europa and Enceladus: a shell of cracked ice over a sea that escapes at the south pole.
    ocean:globe+`
uniform vec4 cracks[30];
float seams(vec3 q,float warp,float wide,out float stain){
  float cut=0.;stain=0.;
  for(int i=0;i<30;i++){
    vec4 k=cracks[i];
    float d=abs(dot(q,k.xyz)-k.w+warp*(.035+.03*fract(float(i)*.37)));
    float w=wide*(.45+1.1*fract(float(i)*.618));
    // Each crack runs over part of its circle only.
    float run=smoothstep(-.25,.30,sin(dot(cross(q,k.xyz),vec3(2.1,1.7,-1.9))*2.2+float(i)*2.4)+.35);
    float line=run*smoothstep(w*1.9+px,w*.5,d);
    cut=max(cut,line);
    stain=max(stain,run*exp(-d/(w*2.6+px)));
  }
  return cut;
}
float height(vec3 q){
  vec3 s=q+seed;float stain;
  float warp=fb(s*2.3,3);
  float ridge=seams(q,warp,.0065,stain);
  return .016*fb(s*5.,4)+.007*fb(s*22.,3)+.0045*stain-.0050*ridge;
}
void main(){
  SETUP
  vec3 c=vec3(0.);
  vec4 glow=vec4(0.);
  if(r<1.+px*2.){
    float broad=fb(s*1.5,4),mid=fb(s*5.2+broad,5),fine=fb(s*21.,4),stain;
    float cut=seams(q,fb(s*2.3,3),.0065,stain);
    vec3 ice=mix(vec3(.60,.67,.72),vec3(.87,.88,.86),smoothstep(-.40,.32,broad+.35*mid));
    // Broken country where the shell has foundered, stained by salts from below.
    float chaos=smoothstep(.10,.46,fb(s*2.1+4.,5)+.10*fine);
    ice=mix(ice,vec3(.46,.285,.175)*(1.+.65*fine),chaos*.66);
    ice=mix(ice,vec3(.38,.185,.098),clamp(stain*.62+cut*.38,0.,1.)*(.62+.6*mid));
    ice*=1.+.16*fine;
    // Four fresh blue rifts cross the south pole.
    float south=smoothstep(-.80,-.94,q.y+.05*mid);
    float rift=0.;
    for(int i=0;i<4;i++)rift=max(rift,smoothstep(.018+px,.004,abs(q.x*.8+q.z*.6+.07*broad+.03*mid-(float(i)-1.5)*.105)));
    ice=mix(ice,vec3(.90,.95,.97),smoothstep(-.62,-.90,q.y)*.75);
    ice=mix(ice,vec3(.10,.40,.56),rift*south*.92);
    vec3 g=rough(n,q,.58);
    float sheen=pow(max(0.,dot(g,normalize(sun+vec3(0.,0.,1.)))),26.);
    c=ice*(bare(n,g)*.98+.014)+vec3(.85,.94,1.)*sheen*.13*step(0.,mu);
  }
  // Curtains of vapour and ice grains, bright where sunlight comes through them.
  if(reach>1.05){
    float lit=.30+.70*smoothstep(-.5,.3,sun.y*-.6-sun.z*.5+.25);
    for(int i=0;i<9;i++){
      float f=float(i),k=hash(vec3(f,seed,3.));
      vec3 v=normalize(vec3((k-.5)*.62,-1.,(hash(vec3(f,seed,8.))-.5)*.62));
      vec3 at=outward(v),to=outward(normalize(v+vec3((hash(vec3(f,1.,seed))-.5)*1.3,0.,(hash(vec3(f,5.,seed))-.5)*1.3)));
      vec2 axis=normalize(to.xy+1e-5),d=p-at.xy*.985;
      float b=dot(d,axis),a=dot(d,vec2(-axis.y,axis.x));
      if(b<0.||b>.62)continue;
      float wide=.0085+.10*b,tall=.10+.16*k;
      float gust=.72+.55*fb(vec3(a*16.,b*9.-time*.33,f*3.),3);
      float hidden=at.z<.12?smoothstep(1.-px,1.+px*2.,r):1.;
      glow.rgb+=vec3(.70,.86,1.)*exp(-sq(a/wide))*exp(-b/tall)*smoothstep(.55,.30,b)*gust*hidden*lit*.66;
    }
    float veil=exp(-max(0.,r-1.)/.075)*smoothstep(-.74,-1.,p.y/r)*smoothstep(1.-px,1.+px*3.,r);
    glow.rgb+=vec3(.55,.74,.95)*veil*.15*lit;
  }
  frag=finish(c,glow,r);
}`,
    // Titan: orange smog over dunes and methane lakes, with a thin blue layer above it all.
    haze:globe+`
float height(vec3 q){return .02*fb((q+seed)*3.,3);}
void main(){
  SETUP
  vec3 c=vec3(0.);
  const float solid=1.;
  if(r<1.+px*2.){
    float swirl=fb(vec3(s.x*1.6,s.y*5.2,s.z*1.6)+time*.004,4),broad=fb(s*1.45,4);
    // The ground shows faintly through gaps in the smog, sharpest under the thinnest air.
    float path=1./max(.20,n.z),clear=exp(-.95*path)*2.05;
    float land=smoothstep(-.10,.16,fb(s*1.9+3.,5)+.10*fb(s*9.,3));
    vec3 ground=mix(vec3(.135,.062,.020),vec3(.60,.36,.135),land);
    float north=smoothstep(.50,.80,q.y+.10*broad);
    float shore=fb(s*5.2+11.,5)+.12*fb(s*19.,3);
    float lake=smoothstep(.02,.07,shore)*north;
    ground=mix(ground,vec3(.014,.012,.013),lake);
    vec3 smog=mix(vec3(.70,.355,.070),vec3(.84,.505,.140),smoothstep(-.55,.60,q.y*.75+.40*swirl+.16*broad));
    smog=mix(smog,vec3(.40,.170,.042),smoothstep(.70,.98,q.y+.05*swirl)*.55);
    smog*=1.+.07*swirl+.05*sin(q.y*21.+swirl*2.);
    // Bright methane clouds gather near the lakes.
    float cloud=smoothstep(.30,.66,fb(vec3(s.x*3.,s.y*7.,s.z*3.)+time*.006+5.,5)+.22*north);
    float glint=pow(max(0.,dot(n,normalize(sun+vec3(0.,0.,1.)))),160.)*lake;
    vec3 col=mix(smog,ground,clamp(clear,0.,.78));
    col=mix(col,vec3(.92,.76,.50),cloud*.40);
    float light=max(0.,mu*.82+.18)*smoothstep(-.30,.36,mu);
    c=col*(light*1.18+.010)+vec3(1.,.66,.30)*glint*1.6;
    // Sunset colours: blue light is taken out along the edge of night.
    c*=mix(vec3(1.,.56,.26),vec3(1.),smoothstep(-.12,.40,mu));
  }
  vec4 glow=air(r,n,vec3(.86,.43,.115),.62,.024);
  float d=dot(normalize(vec3(p,.001)),sun),high=exp(-sq((r-1.062)/.0125))+.34*exp(-max(0.,r-1.)/.032);
  glow.rgb+=vec3(.27,.34,.70)*high*smoothstep(1.-px,1.012,r)*(.025+.31*smoothstep(-.50,.5,d));
  frag=finish(c,glow,r);
}`,
    // Iapetus: one hemisphere swept black, the other bright ice, and a ridge along the equator.
    twoface:globe+`
float height(vec3 q){
  vec3 s=q+seed;
  float ridge=exp(-sq(q.y/.020))*smoothstep(-.35,.25,q.x)*(.7+.5*fb(s*7.,3));
  return .85*(bowls(q,2.1)+bowls(q.yzx+2.,4.4)+.9*bowls(q.zxy+5.,9.3)+.9*bowls(q.yxz+3.,19.))+.012*fb(s*6.,4)+.016*ridge;
}
void main(){
  SETUP
  vec3 c=vec3(0.);
  if(r<1.+px*2.){
    float broad=fb(s*2.1,5),fine=fb(s*15.,4),h=height(q);
    // Dark dust settles first on the leading side, in low ground and along the equator.
    float cover=q.x*1.32+.62*(.5-abs(q.y))-.24+.40*broad+.20*fine-h*7.;
    float dark=smoothstep(-.04,.17,cover);
    vec3 ice=mix(vec3(.62,.60,.555),vec3(.83,.825,.80),smoothstep(-.4,.4,broad))*(1.+.13*fine);
    ice=mix(ice,vec3(.60,.52,.42),smoothstep(-.42,.04,cover)*.45);
    vec3 soot=mix(vec3(.030,.021,.015),vec3(.082,.058,.041),smoothstep(-.4,.5,fine+broad));
    vec3 g=rough(n,q,1.15);
    c=mix(ice,soot,dark)*(bare(n,g)*mix(1.,1.5,dark)+.013);
  }
  frag=finish(c,vec4(0.),r);
}`,
    // A moon with seas, forests and weather in the light of its star and its giant.
    living:globe+`
float height(vec3 q){vec3 s=q+seed;float h=fb(s*1.75,6)+.03;return max(0.,h)*.075+.010*max(0.,fb(s*9.,4))*step(0.,h);}
float weather(vec3 q){
  vec3 s=q+seed*1.7;
  float lat=q.y;
  // Two or three cyclones wind the cloud decks round themselves.
  for(int i=0;i<3;i++){
    float f=float(i);
    vec3 e=normalize(vec3(sin(f*2.4+seed*3.),(f-1.)*.72+.12,cos(f*2.4+seed*3.)));
    float d=length(q-e),w=exp(-sq(d/.24))*3.8*(e.y<0.?-1.:1.);
    q=axisTurn(e,w)*q;
  }
  s=q*vec3(1.,1.75,1.)+seed*1.7+vec3(time*.0045,0.,0.);
  float low=fb(s*2.3+.55*vec3(fb(s*3.,3)),6);
  return smoothstep(.02,.52,low+.13*cos(lat*9.)-.10);
}
void main(){
  SETUP
  vec3 c=vec3(0.);
  if(r<1.+px*2.){
    float h=fb(s*1.75,6)+.03,wet=fb(s*2.6+9.,4),fine=fb(s*16.,4),lat=abs(q.y);
    float land=smoothstep(-.004,.014,h);
    vec3 sea=mix(vec3(.006,.030,.085),vec3(.018,.155,.200),smoothstep(-.17,-.004,h));
    vec3 col=mix(vec3(.058,.115,.026),vec3(.36,.25,.115),smoothstep(-.12,.34,-wet+.6*lat*lat+.35*h));
    col=mix(col,vec3(.024,.074,.020),smoothstep(.02,.34,wet)*(1.-smoothstep(.55,.8,lat))*.85);
    col=mix(col,vec3(.24,.205,.165),smoothstep(.22,.46,h+.12*fine));
    col*=1.+.32*fine;
    float cold=smoothstep(.79,.86,lat+.10*wet+.13*max(0.,h)+.03*fine);
    col=mix(col,vec3(.83,.87,.90),max(cold,smoothstep(.40,.52,h+.08*fine)));
    sea=mix(sea,vec3(.66,.76,.82),smoothstep(.86,.90,lat+.08*wet+.03*fine));
    float cloud=weather(q),shade=weather(normalize(q+inward(sun)*.020));
    vec3 g=mix(n,rough(n,q,1.5),land);
    float shine=pow(max(0.,dot(n,normalize(sun+vec3(0.,0.,1.)))),70.);
    vec3 lit=mix(sea,col,land)*soft(n,g)*1.55*(1.-.50*shade*(1.-cloud))+vec3(1.,.86,.62)*shine*(1.-land)*.85*smoothstep(0.,.1,mu);
    lit=mix(lit,vec3(.86,.88,.90)*(1.10*soft(n,n)*(1.-.24*fine*(1.-cloud))),cloud*.93);
    c=lit*mix(vec3(1.,.58,.34),vec3(1.),smoothstep(-.04,.26,mu))+vec3(.003,.005,.011);
    // Its giant's magnetic field lights rings of aurora on the night side.
    float ring=exp(-sq((lat-.80-.03*wet)/.022))*(.4+.8*max(0.,fb(vec3(s.xz*9.,time*.06),3)+.35));
    c+=vec3(.06,.62,.30)*ring*(1.-smoothstep(-.20,.10,mu))*.30;
  }
  vec4 glow=air(r,n,vec3(.26,.50,.98),.72,.016);
  frag=finish(c,glow,r);
}`,
    // Sub-Neptune: a deep hydrogen sky veiled by haze, with only a trace of weather.
    mist:globe+`
uniform vec3 deep,pale;
float height(vec3 q){return 0.;}
void main(){
  SETUP
  vec3 c=vec3(0.);
  if(r<1.+px*2.){
    vec3 flow=vec3(s.x*1.2,s.y*6.4,s.z*1.2)+vec3(time*.006,0.,0.);
    float drift=fb(flow,5),wave=q.y+.040*drift+.012*sin(q.x*5.+seed);
    float band=.5+.5*sin(wave*(9.+4.*sin(seed))+seed*4.)*cos(wave*4.3+seed);
    float streak=fb(vec3(s.x*2.4,wave*24.,s.z*2.4)+drift,5);
    vec3 col=mix(deep,pale,clamp(.40+.40*band+.27*drift+.13*streak,0.,1.));
    // Cooler, clearer air near one pole and a bright hood of haze over the other.
    col=mix(col,pale*1.10,smoothstep(.45,.98,q.y*sign(sin(seed*5.))+.09*drift)*.55);
    col=mix(col,deep*.80,smoothstep(.50,1.,-q.y*sign(sin(seed*5.))+.07*drift)*.45);
    // A few white clouds of ice ride above the haze, stretched along the wind.
    float cirrus=smoothstep(.36,.72,fb(vec3(s.x*2.8,wave*17.,s.z*2.8)+vec3(time*.010,3.,1.),5)+.10*band);
    col=mix(col,vec3(.90,.94,.97),cirrus*.34);
    vec2 e=(q.xy-vec2(.30*sin(seed*2.),.34*cos(seed*3.)))*vec2(1.,1.9);
    float storm=step(.62,fract(seed*3.7))*smoothstep(0.,.3,q.z);
    col*=1.-storm*.36*smoothstep(.17,.07,length(e)+.018*streak);
    float light=max(0.,mu*.86+.14)*smoothstep(-.26,.34,mu);
    c=col*(light*(.62+.52*sqrt(n.z))*1.28+.009);
    c*=mix(vec3(1.,.70,.48),vec3(1.),smoothstep(-.10,.32,mu));
  }
  vec4 glow=air(r,n,mix(pale,vec3(.45,.66,1.),.45),.56,.017);
  frag=finish(c,glow,r);
}`,
    // Eyeball world: the climate follows the height of a sun that never moves.
    eyeball:globe+`
float height(vec3 q){vec3 s=q+seed;return .045*fb(s*2.7,5)+.012*fb(s*13.,3)+.35*bowls(q,7.);}
void main(){
  SETUP
  vec3 c=vec3(0.);
  if(r<1.+px*2.){
    float h=fb(s*2.2,6),fine=fb(s*15.,4),mid=fb(s*5.+h,5);
    float heat=mu+.085*h+.045*mid;
    // Under the star: baked rock, dust and salt pans.
    vec3 hot=mix(vec3(.45,.205,.078),vec3(.74,.45,.205),smoothstep(-.4,.4,h+.4*mid));
    hot=mix(hot,vec3(.20,.082,.040),smoothstep(.05,.5,-mid-.25*fine)*.72);
    hot=mix(hot,vec3(.80,.70,.52),smoothstep(.30,.55,fb(s*3.4+6.,5))*.62);
    hot=mix(hot,vec3(.115,.055,.034),smoothstep(.80,.98,heat)*.72);
    hot*=1.+.26*fine;
    // The living ring in endless evening, broken up by seas and rivers of meltwater.
    vec3 green=mix(vec3(.030,.082,.020),vec3(.115,.150,.040),smoothstep(-.3,.4,mid+.4*fine));
    green=mix(green,vec3(.30,.235,.090),smoothstep(.34,.56,heat+.10*mid));
    float sea=smoothstep(.02,-.045,h+.10*fine)*smoothstep(.66,.46,heat)*smoothstep(-.16,-.04,heat);
    float river=smoothstep(.052,.012,abs(fb(s*4.1+2.,4)))*smoothstep(.62,.35,heat)*smoothstep(-.05,.06,heat);
    vec3 water=mix(vec3(.010,.050,.095),vec3(.028,.180,.200),smoothstep(-.20,.0,h));
    // The far side is locked under ice, cracked where it meets the sea.
    float crack=smoothstep(.045,.010,abs(fb(s*3.1+8.,5)));
    vec3 ice=mix(vec3(.56,.68,.78),vec3(.88,.91,.93),smoothstep(-.4,.35,h+.35*mid));
    ice=mix(ice,vec3(.14,.34,.46),crack*.55*smoothstep(-.75,-.05,heat));
    vec3 col=mix(green,hot,smoothstep(.40,.60,heat+.08*mid));
    col=mix(col,water,max(sea,river*.75));
    float frozen=smoothstep(.06,-.05,heat+.05*fine);
    col=mix(col,ice,frozen);
    vec3 g=mix(rough(n,q,1.35),n,sea*.9);
    float light=max(0.,dot(g,sun)*.88+.12)*smoothstep(-.18,.20,mu);
    // A wall of cloud stands around the ring, and a slow storm turns under the star.
    vec3 axis=inward(sun);
    float around=length(q-axis);
    vec3 w=axisTurn(axis,1.9*exp(-around*1.7)+time*.004)*q;
    float cloud=smoothstep(.10,.60,fb((w+seed)*vec3(3.1)+.5*fb((w+seed)*6.,3),6)+.40*exp(-sq((heat-.18)/.17))-.13);
    float eye=smoothstep(.62,.20,around)*smoothstep(-.06,.42,fb((axisTurn(axis,5.5*exp(-around*3.4))*q+seed)*5.2,5))*.62;
    cloud=max(cloud*smoothstep(-.55,.05,heat),eye);
    c=col*(light*1.42+.008)+vec3(1.,.72,.42)*sea*pow(max(0.,dot(n,normalize(sun+vec3(0.,0.,1.)))),60.)*.7;
    c=mix(c,vec3(.86,.85,.84)*(max(0.,mu*.86+.14)*smoothstep(-.20,.22,mu)*1.15+.006),cloud*.84);
    c*=mix(vec3(1.,.55,.32),vec3(1.),smoothstep(-.03,.34,mu));
    // Starlight picks out the ice, and curtains of aurora hang over it.
    c+=ice*frozen*(1.-smoothstep(-.10,.14,mu))*vec3(.010,.016,.027)*max(.2,1.+1.5*mid+.8*h);
    float band=abs(around-1.62+.07*h);
    c+=vec3(.05,.50,.26)*exp(-band*24.)*max(0.,.35+fb(vec3(w.xy*7.,time*.05),3))*(1.-smoothstep(-.3,.02,mu))*.28;
  }
  vec4 glow=air(r,n,vec3(.40,.60,.95),.50,.014);
  frag=finish(c,glow,r);
}`,
    // Carbon world: graphite plains, tar seas and ridges of diamond under a thin brown sky.
    carbon:globe+`
float veins(vec3 s){return 1.-abs(fb(s*2.3+4.,5)+.05)*6.5;}
float height(vec3 q){
  vec3 s=q+seed;
  float h=fb(s*1.9,5),shore=smoothstep(-.17,-.10,h);
  return shore*(.040*h+.022*max(0.,veins(s))+.005*fb(s*14.,3)+.60*bowls(q,4.)+.55*bowls(q.zxy+4.,11.));
}
void main(){
  SETUP
  vec3 c=vec3(0.);
  if(r<1.+px*2.){
    float h=fb(s*1.9,5),mid=fb(s*5.3+h,5),fine=fb(s*19.,4),land=smoothstep(-.17,-.13,h);
    vec3 half_=normalize(sun+vec3(0.,0.,1.));
    vec3 g=mix(n,rough(n,q,1.05),land);
    // Sheets of graphite shine like worn metal. Hydrocarbon frost browns the high ground.
    vec3 col=mix(vec3(.034,.035,.039),vec3(.115,.117,.124),smoothstep(-.42,.42,mid+.35*fine));
    col=mix(col,vec3(.150,.088,.045),smoothstep(.10,.50,fb(s*2.7+8.,4)+.15*fine)*.70);
    vec3 tar=mix(vec3(.0045,.0040,.0042),vec3(.024,.014,.008),smoothstep(-.40,-.13,h));
    float sheen=pow(max(0.,dot(g,half_)),13.)*.32*(.55+.9*max(0.,mid+.35));
    float gloss=pow(max(0.,dot(n,half_)),190.)*1.9+pow(max(0.,dot(n,half_)),24.)*.090;
    float ridge=smoothstep(.45,.90,veins(s)+.22*fine)*smoothstep(-.08,.06,h);
    vec3 crystal=mix(vec3(.46,.53,.60),vec3(.92,.96,1.),smoothstep(-.2,.5,fine));
    float light=bare(n,g);
    c=mix(tar,col,land)*(light*1.72+.016)+vec3(.72,.78,.88)*sheen*land*smoothstep(0.,.1,mu)+vec3(1.,.90,.76)*gloss*(1.-land)*smoothstep(0.,.08,mu);
    c=mix(c,crystal*(light*.92+.012),ridge*.86);
    // Facets catch the light one at a time as the world turns.
    vec3 cell=floor(q*size.x*.105/reach),face=normalize(hash3(cell+seed)*2.-1.);
    float spark=pow(max(0.,dot(face,normalize(inward(half_)))),44.)*step(.35,hash(cell+3.));
    c+=mix(vec3(.80,.92,1.),vec3(1.,.90,.72),hash(cell+9.))*spark*ridge*smoothstep(.02,.25,mu)*5.;
    // Slow fires of methane burn along the darkest shores.
    float ember=smoothstep(.030,.0,abs(h+.145))*smoothstep(.34,.60,fb(s*6.+2.,4)+.10*sin(time*.4+s.x*9.));
    c+=vec3(.85,.20,.035)*ember*(1.-smoothstep(-.15,.12,mu))*.42;
  }
  vec4 glow=air(r,n,vec3(.60,.34,.17),.34,.013);
  frag=finish(c,glow,r);
}`,
    // A captured asteroid: too small for gravity to make it round.
    rubble:`
uniform vec3 pose,axes,tone;
uniform float reach;
uniform highp sampler3D pits;
mat3 body;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
vec3 inward(vec3 v){v.xy=rot(pose.y)*v.xy;v.yz=rot(-pose.z)*v.yz;v.xz=rot(-pose.x)*v.xz;return v;}
float map(vec3 q){
  float k=length(q/axes),d=k*(k-1.)/length(q/(axes*axes));
  if(d>.34)return d-.17;
  vec3 s=q+seed;
  d+=.115*n3(s*1.5)+.060*n3(s*3.3+3.);
  // One blow nearly broke it apart, and grooves run away from that crater.
  vec3 hit=normalize(vec3(sin(seed*3.),.35*cos(seed*5.),cos(seed*3.)))*axes*1.20;
  float far=length(q-hit),hole=.47-far,w=.06,h=clamp(.5+.5*(hole-d)/w,0.,1.);
  d=mix(d,hole,h)+w*h*(1.-h);
  d+=.0042*sin(dot(q,normalize(cross(hit,vec3(.2,1.,.1))))*46.+3.*n3(s*2.))*smoothstep(.46,.62,far)*smoothstep(1.55,.8,far);
  float f=1.7,g=.85;
  for(int i=0;i<4;i++){d-=g*textureLod(pits,(q*f+seed*2.3+float(i)*2.6)/8.,0.).r/f;f*=2.15;g*=.84;}
  return d-.011*n3(s*11.)-.005*n3(s*27.);
}
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*2.*reach;
  float px=2.*reach/size.x;
  vec3 c=vec3(0.);
  float solid=0.;
  if(length(p)<1.34){
    vec3 dir=inward(vec3(0.,0.,-1.)),o=inward(vec3(p,1.4)),q=o,l=inward(sun);
    float t=0.,d=1.,near=1.;
    for(int i=0;i<96;i++){
      q=o+dir*t;
      d=map(q);near=min(near,d);
      if(d<.0025||t>2.8)break;
      t+=max(.003,d*.52);
    }
    if(d<.06&&t<2.8){
      vec2 e=vec2(max(.005,px*.8),0.);e.y=-e.x;
      vec3 n=normalize(e.xyy*map(q+e.xyy)+e.yyx*map(q+e.yyx)+e.yxy*map(q+e.yxy)+e.xxx*map(q+e.xxx));
      float day=max(0.,dot(n,l)),shadow=1.;
      if(day>0.){
        float s=.03;
        for(int i=0;i<20;i++){
          float g=map(q+n*.012+l*s);
          shadow=min(shadow,g/s*3.4+.03);
          s+=clamp(g*.85,.022,.13);
          if(shadow<.01||s>1.5)break;
        }
        shadow=clamp(shadow,0.,1.);
      }
      float hollow=clamp(.45+5.*map(q+n*.11),0.,1.);
      vec3 s=q+seed;
      float dust=fb(s*2.9,4),fine=fb(s*17.,3);
      vec3 rock=mix(tone*.62,tone*1.38,clamp(.5+dust+.25*fine,0.,1.));
      // Fresh rock on steep slopes is brighter and bluer than old dust.
      rock=mix(rock,vec3(dot(tone,vec3(.4)))*vec3(1.12,1.18,1.26),smoothstep(.80,.55,dot(n,normalize(q/(axes*axes))))*.62);
      float view=max(.06,-dot(n,dir));
      float lit=day/(day+view)*1.62*smoothstep(0.,.08,day)*shadow;
      c=rock*(lit*vec3(1.05,1.02,.97)+.030*hollow);
      solid=smoothstep(.06,.012,d);
    }
  }
  c=c*(1.+c*.14)/(1.+c*.62);
  frag=vec4(pow(max(vec3(0.),c),vec3(1./2.2))*solid+solid*grain(),solid);
}`,
    // Soot blown off a red giant in broken shells, each drifting outwards as it cools.
    shells:`
uniform float reach;
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*2.*reach;
  float r=length(p);
  vec2 dir=p/max(r,1e-4);
  vec3 c=vec3(0.);
  if(r>.86&&r<reach){
    float haze=fb(vec3(dir*2.2,r*.9+seed),4);
    c+=vec3(.105,.026,.010)*exp(-(r-1.)*1.45)*max(0.,.62+.9*haze);
    for(int i=0;i<6;i++){
      float f=float(i),age=fract(time/260.+f/6.+seed*.37);
      float at=1.12+age*(reach-1.45);
      float warp=fb(vec3(dir*1.5,f*5.3+seed),3);
      float d=r-at-.15*warp;
      // Sharp on the outside, trailing off towards the star.
      float shell=exp(-abs(d)/(d>0.?.012+.022*age:.045+.10*age));
      float arc=smoothstep(-.20,.42,fb(vec3(dir*.85,f*3.1+seed*2.),3)+.10);
      float clump=.52+.95*fb(vec3(dir*4.6,f*7.+seed+r*.5),4)+.50*fb(vec3(dir*17.,r*6.+f),3);
      c+=mix(vec3(.62,.165,.050),vec3(.34,.165,.095),age)*shell*arc*max(0.,clump)*sin(min(1.,age*1.08)*3.14159)*(.62/(.35+at*at*.42));
    }
  }
  c*=smoothstep(reach,reach*.66,r)*smoothstep(.86,1.,r);
  c=pow(max(c,0.)/(1.+.5*c),vec3(1./1.75));
  frag=vec4(c,clamp(max(c.r,max(c.g,c.b)),0.,1.));
}`,
    // A white dwarf stealing gas from a swollen neighbour. The gas circles in a disk, and now and then it all goes off.
    nova:`
uniform float spin,burst;
const float tilt=.36,deep=.933,wide=.235;
vec3 lift(vec2 o){return vec3(o.x,o.y*tilt,-o.y*deep);}
vec3 heart;
// The donor fills the space its own gravity can hold, drawn out to a point towards the dwarf.
float drop(vec3 q){
  float l=length(q),c=dot(q,heart)/max(l,1e-4);
  return l-.238*(1.+.035*c+.16*pow(max(0.,c),5.)+.30*pow(max(0.,c),26.));
}
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*2.7;
  float px=2.7/size.x;
  vec2 axis=vec2(cos(spin),sin(spin)),side=vec2(-axis.y,axis.x);
  vec3 dwarf=lift(-axis*.21),donor=lift(axis*.52);
  heart=normalize(dwarf-donor);
  vec3 c=vec3(0.);
  float cover=0.,front=-9.;
  // What is left of earlier eruptions, and the newest one racing outwards.
  vec2 off=p-dwarf.xy;
  float d=length(off);
  vec2 out_=off/max(d,1e-4);
  float knots=fb(vec3(out_*5.2,seed),4),fine=fb(vec3(off*8.5+out_*2.6,seed),4);
  float old=d/(1.+.08*knots),shell=smoothstep(1.05,.95,old)*smoothstep(.70,.99,old);
  c+=mix(vec3(.50,.115,.085),vec3(.16,.34,.36),smoothstep(.98,.80,old))*shell*pow(max(0.,.30+1.25*fine+.45*knots),1.6)*.135;
  float flash=smoothstep(0.,.9,burst)*exp(-burst/5.),radius=.05+1.32*(1.-exp(-burst/10.));
  float young=d/(radius*(1.+.10*knots)),blast=exp(-burst/9.)*smoothstep(0.,.5,burst);
  float skin=smoothstep(1.03,.95,young)*(.16+.84*pow(min(young,1.),7.));
  c+=mix(vec3(.60,.80,1.),vec3(1.,.36,.25),smoothstep(.55,1.,young))*skin*max(0.,.45+1.1*fine+.6*knots)*blast*1.5;
  // Gas circling the dwarf.
  vec2 flat_=vec2(p.x,p.y/tilt),rel=flat_+axis*.21;
  float rr=length(rel),x=rr/wide;
  vec3 gas=vec3(0.);
  float thick=0.;
  if(x<1.12){
    vec2 w=rel/max(rr,1e-4);
    float turn_=time*1.7+1.9*log(x+.05),s=sin(turn_),k=cos(turn_);
    vec2 flow=vec2(k*w.x+s*w.y,-s*w.x+k*w.y);
    float streak=fb(vec3(flow*2.4,rr*62.+seed),4),ang=atan(dot(w,side),dot(w,axis));
    float arms=.5+.5*cos(2.*ang+4.6*log(x+.08)+1.2);
    vec3 tone=mix(vec3(.70,.86,1.),vec3(1.,.83,.58),smoothstep(.05,.36,x));
    tone=mix(tone,vec3(1.,.40,.125),smoothstep(.34,1.,x));
    float power=(.46/(x+.10)+.52)*(.70+.62*streak+.38*arms*smoothstep(.2,.6,x));
    // The stream strikes the rim here.
    vec2 mark=rel-wide*.93*(axis*cos(1.02)+side*sin(1.02));
    power+=2.3*exp(-dot(mark,mark)/.0016)+.9*exp(-sq((x-.93)/.10))*exp(-sq((ang-1.45)/.55));
    tone=mix(tone,vec3(1.,.90,.70),exp(-dot(mark,mark)/.0022));
    thick=smoothstep(1.03+.05*streak,.88+.05*streak,x)*(.90+.10*streak);
    gas=tone*max(.05,power)*(1.+3.2*flash)*thick;
  }
  float level=-flat_.y*deep;
  // March to the donor's surface.
  vec2 near=p-donor.xy;
  float beyond=max(0.,length(near)-.238);
  c+=vec3(1.,.30,.075)*(.30*exp(-beyond*24.)+.085*exp(-beyond*6.5))*(1.+.5*fb(vec3(normalize(near+1e-4)*7.,length(near)*5.-time*.05),3));
  if(length(near)<.43){
    float z=.42,h=1.;
    vec3 q;
    for(int i=0;i<44;i++){q=vec3(near,z);h=drop(q);if(h<.0012||z<-.42)break;z-=max(.0015,h*.66);}
    if(h<.006){
      vec2 e=vec2(.004,-.004);
      vec3 n=normalize(e.xyy*drop(q+e.xyy)+e.yyx*drop(q+e.yyx)+e.yxy*drop(q+e.yxy)+e.xxx*drop(q+e.xxx));
      front=donor.z+z;
      float tip=pow(max(0.,dot(normalize(q),heart)),7.);
      // It always turns the same face to the dwarf.
      vec3 own=vec3(dot(q,heart),q.y*deep+q.z*tilt,dot(q,lift(side)))*8.5+seed;
      float boil=fb(own+vec3(0.,0.,time*.10),5),lanes=exp(-abs(fb(own*1.4+boil,4))*6.);
      float f=.52+.42*boil-.24*lanes;
      vec3 star=mix(vec3(.44,.058,.018),vec3(1.,.36,.090),smoothstep(.0,.62,f));
      star=mix(star,vec3(1.,.60,.25),smoothstep(.62,1.10,f));
      star*=.86;
      star*=(.20+.98*pow(max(0.,n.z),.72))*(1.-.42*tip);
      star+=vec3(1.,.34,.09)*.30*pow(1.-max(0.,n.z),5.);
      vec3 to=dwarf-(donor+q);
      float lit=max(0.,dot(n,normalize(to)));
      star+=vec3(1.,.80,.60)*lit*lit*(.42+3.*flash)*(.8+.5*boil);
      float solid=smoothstep(.006,.0012,h);
      vec3 back=c;
      if(level<front)back+=gas;
      c=mix(back,star,solid);
      cover=solid;
      if(level>=front){c=mix(c,gas,min(1.,thick));}
    }
  }
  if(front<-8.){c=mix(c,gas,min(1.,thick));cover=max(cover,thick);}
  // A thread of gas falls from the donor's tip, runs ahead of the orbit and joins the disk.
  vec2 a0=axis*.172,a1=axis*.055+side*.095,a2=-axis*.21+wide*.93*(axis*cos(1.02)+side*sin(1.02));
  float gap=9.,along=0.;
  vec2 last=lift(a0).xy;
  for(int i=1;i<=14;i++){
    float t=float(i)/14.;
    vec2 next=lift(mix(mix(a0,a1,t),mix(a1,a2,t),t)).xy,v=next-last;
    float h=clamp(dot(p-last,v)/max(dot(v,v),1e-8),0.,1.),m=length(p-last-v*h);
    if(m<gap){gap=m;along=t-(1.-h)/14.;}
    last=next;
  }
  float depth_=-mix(mix(a0,a1,along),mix(a1,a2,along),along).y*deep;
  if(gap<.07&&depth_>front-.05){
    float lumps=.75+.8*fb(vec3(along*9.-time*1.1,gap*40.,seed),3),w=.0105+.0085*along;
    vec3 tone=mix(vec3(1.,.42,.13),vec3(1.,.84,.58),along);
    c+=tone*(exp(-sq(gap/w))*1.15+exp(-gap/.016)*.22)*lumps*(1.+2.*flash);
  }
  // The dwarf itself: a point too bright to look at.
  if(front<dwarf.z){
    c+=vec3(.86,.94,1.)*(3.2*exp(-sq(d/max(.0115,px*.9)))+.85*exp(-d/.034)*(1.+5.*flash)+.10*exp(-d/.13));
  }
  c+=vec3(.95,.93,1.)*flash*(.95*exp(-d/.10)+.24*exp(-d/.27))*smoothstep(1.12,.15,d);
  c*=smoothstep(1.35,1.05,length(p));
  c=max(c,0.);c=c*(1.+c*.12)/(1.+c*.60);c=pow(c,vec3(1./2.));
  frag=vec4(c+cover*grain(),max(cover,clamp(max(c.r,max(c.g,c.b)),0.,1.)));
}`,
  };
  Object.assign(SpaceModels.shaders,Object.fromEntries(Object.entries(shaders).map(([name,text])=>['world-'+name,text])));

  // How far each picture extends in radii: plumes and jets need room past the limb.
  const looks={
    'Asteroid moon':['rubble',1.34],'Volcanic moon':['volcanic',1.40],'Ocean moon':['ocean',1.52],'Haze moon':['haze',1.14],
    'Two-faced moon':['twoface',1.03],'Living moon':['living',1.10],'Sub-Neptune':['mist',1.14],
    'Eyeball world':['eyeball',1.09],'Carbon world':['carbon',1.09],
  };
  const onSphere=(roll,tag,low=-1,high=1)=>{
    const y=low+(high-low)*roll(tag+'/y'),lon=roll(tag+'/lon')*TAU,c=Math.sqrt(1-y*y);
    return [c*Math.cos(lon),y,c*Math.sin(lon)];
  };
  const skies=[
    [[.045,.135,.205],[.42,.66,.72]],[[.070,.085,.190],[.50,.55,.78]],[[.155,.125,.110],[.76,.68,.57]],
    [[.030,.150,.150],[.40,.72,.66]],[[.115,.085,.150],[.66,.57,.74]],[[.085,.110,.135],[.60,.67,.72]],
  ];
  const rocks=[[.150,.119,.095],[.104,.099,.097],[.182,.128,.086],[.128,.123,.110]];
  const plans=new Map();
  function plan(look,key){
    const id=look+'/'+key,known=plans.get(id);
    if(known)return known;
    const roll=tag=>random(key+'/surface/'+tag),values={seed:roll('seed')*24};
    if(look==='volcanic'){
      // The first four feed plumes and sit well away from the poles.
      values.vents=Array.from({length:26},(_,i)=>[...onSphere(roll,'vent'+i,i<4?-.5:-.88,i<4?.5:.88),
        i<4?.050+.022*roll('size'+i):.016+.040*roll('size'+i)**1.7]).flat();
    }
    if(look==='ocean')values.cracks=Array.from({length:30},(_,i)=>[...onSphere(roll,'crack'+i),(roll('offset'+i)-.5)*1.1]).flat();
    if(look==='mist')[values.deep,values.pale]=skies[Math.floor(roll('sky')*skies.length)];
    if(look==='rubble'){
      values.axes=[1.02+.13*roll('long'),.70+.15*roll('mid'),.74+.16*roll('short')];
      values.tone=rocks[Math.floor(roll('tone')*rocks.length)];
    }
    if(plans.size>120)plans.delete(plans.keys().next().value);
    plans.set(id,values);
    return values;
  }
  const store=new Map();
  // True once drawn, null while the shader compiles, false without WebGL 2.
  function globePicture(ctx,x,y,r,type,key,time,pose){
    const look=looks[type];
    if(!look||!SpaceModels.ready)return false;
    const scale=SpaceModels.pixelScale(ctx);
    if(r*scale<2)return null;
    const [name,wide]=look,shown=2*wide*r*scale;
    // Below this size nothing past the limb would be visible.
    const small=shown<=72,reach=small&&name!=='rubble'?1.05:wide;
    const width=small?64:Math.max(64,Math.min(832,Math.ceil(shown/64)*64));
    const sun=pose.sun?[pose.sun.x,-pose.sun.y,pose.sun.z]:[-.66,.52,.54];
    const entry=SpaceModels.sprite('world-'+name,key,width,width,time??0,width<=64?.24:width<=192?.10:.045,
      {...plan(name,key),pose:[pose.angle,pose.tilt,pose.pitch],sun:unit(sun),reach},.35,undefined,store,48);
    if(!entry)return entry;
    ctx.drawImage(entry.image,x-reach*r,y-reach*r,2*reach*r,2*reach*r);
    return true;
  }
  // Broken shells of soot around a red giant, drawn before the star. The star's own radius is r.
  function shells(ctx,x,y,r,id,time){
    if(!SpaceModels.ready)return false;
    const reach=3.3,shown=2*reach*r*SpaceModels.pixelScale(ctx);
    if(shown<24)return null;
    const width=Math.max(64,Math.min(512,Math.ceil(shown/112)*64));
    const entry=SpaceModels.sprite('world-shells',id,width,width,time??0,width<=192?.4:.16,{seed:random(id+'/shells')*24,reach},.35,undefined,store,48);
    if(!entry)return entry;
    ctx.drawImage(entry.image,x-reach*r,y-reach*r,2*reach*r,2*reach*r);
    return true;
  }

  // ---- Nova stars ----------------------------------------------------------
  // One turn of the pair, and seconds since the latest eruption. A still picture shows a quiet moment.
  function novaClock(id,time){
    const roll=tag=>random(id+'/nova/'+tag),period=48+44*roll('period');
    return {spin:.55+roll('phase')*.5+time*TAU/(26+12*roll('orbit')),burst:(time+period*(.42+.3*roll('wait')))%period};
  }
  function nova(ctx,span,id,time=0){
    const clock=novaClock(id,time);
    if(SpaceModels.ready){
      const shown=2.7*span*SpaceModels.pixelScale(ctx),width=Math.max(64,Math.min(1088,Math.ceil(shown/64)*64));
      const entry=SpaceModels.sprite('world-nova',id,width,width,time,width<=192?.10:.033,{seed:random(id+'/gas')*24,...clock},.30);
      if(entry){
        ctx.drawImage(entry.image,-1.35*span,-1.35*span,2.7*span,2.7*span);
        return;
      }
    }
    // The classic picture: donor, disk, stream and dwarf, nearer parts last.
    const {spin,burst}=clock,tilt=.36,cos=Math.cos(spin),sin=Math.sin(spin);
    const at=(a,s=0)=>[span*(a*cos-s*sin),-span*tilt*(a*sin+s*cos)];
    const [dx,dy]=at(-.21),[sx,sy]=at(.52),wide=.235*span;
    const donor=()=>{
      const r=.24*span,angle=Math.atan2(dy-sy,dx-sx),reach=.355*span*Math.min(1,Math.hypot(dx-sx,dy-sy)/(.73*span));
      glow(ctx,sx,sy,r*1.9,'#ff7a3a66');
      ctx.save();ctx.translate(sx,sy);ctx.rotate(angle);
      const body=ctx.createRadialGradient(r*.25,0,r*.05,0,0,r*1.25);
      body.addColorStop(0,'#ffcf8c');body.addColorStop(.5,'#ee7438');body.addColorStop(1,'#7c2312');
      ctx.fillStyle=body;ctx.beginPath();ctx.arc(0,0,r,.72,TAU-.72);
      ctx.quadraticCurveTo(r*1.05,-r*.32,Math.max(r,reach),0);ctx.quadraticCurveTo(r*1.05,r*.32,r*Math.cos(.72),r*Math.sin(.72));
      ctx.fill();ctx.restore();
    };
    const disk=()=>{
      const rim=1.02,[hx,hy]=at(-.21+.93*.235*Math.cos(rim),.93*.235*Math.sin(rim)),[tx,ty]=at(.172),[mx,my]=at(.055,.095);
      ctx.strokeStyle='#ffb070';ctx.lineWidth=Math.max(.7,span*.018);ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(tx,ty);ctx.quadraticCurveTo(mx,my,hx,hy);ctx.stroke();
      ctx.save();ctx.translate(dx,dy);ctx.scale(1,tilt);
      const gas=ctx.createRadialGradient(0,0,0,0,0,wide);
      gas.addColorStop(0,'#f4f9ff');gas.addColorStop(.22,'#ffe6bd');gas.addColorStop(.62,'#f08a45e0');gas.addColorStop(1,'#a83c1c00');
      disc(ctx,0,0,wide,gas);ctx.restore();
      glow(ctx,hx,hy,span*.07,'#ffdca8b0');
      glow(ctx,dx,dy,span*.13,'#dcecffc0');disc(ctx,dx,dy,Math.max(.8,span*.013),'#ffffff');
    };
    if(sin>0){donor();disk();}else{disk();donor();}
    const flash=Math.min(1,burst/.9)*Math.exp(-burst/5);
    if(flash>.02){
      ctx.save();ctx.globalAlpha*=flash;
      glow(ctx,dx,dy,span*.9,'#eef2ffb0');ctx.restore();
    }
    const spread=span*(.05+1.32*(1-Math.exp(-burst/10))),fade=Math.exp(-burst/9)*Math.min(1,burst*2);
    if(fade>.02){
      ctx.save();ctx.globalAlpha*=fade*.7;ctx.strokeStyle='#ff9378';ctx.lineWidth=span*.03;
      ctx.beginPath();ctx.arc(dx,dy,spread,0,TAU);ctx.stroke();ctx.restore();
    }
  }

  // ---- Maps for the classic renderer --------------------------------------
  // Longitude and latitude pictures of the same worlds, sampled from noise on the sphere so they have no seam.
  function noise(seed){
    const cell=(x,y,z)=>{
      let h=Math.imul(seed^Math.imul(x,198491317)^Math.imul(y,6542989)^Math.imul(z,357239),1597334677);
      h=Math.imul(h^(h>>>16),73244475);
      return ((h^(h>>>15))>>>0)*4.656612875245797e-10-1;
    };
    const one=(x,y,z)=>{
      const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z);
      let a=x-X,b=y-Y,c=z-Z;
      a*=a*(3-2*a);b*=b*(3-2*b);c*=c*(3-2*c);
      const row=(j,k)=>{const l=cell(X,j,k);return l+(cell(X+1,j,k)-l)*a;};
      const near=row(Y,Z),near2=row(Y+1,Z),far=row(Y,Z+1),far2=row(Y+1,Z+1);
      const n=near+(near2-near)*b,f=far+(far2-far)*b;
      return n+(f-n)*c;
    };
    return (x,y,z,octaves)=>{
      let sum=0,gain=.6;
      for(let i=0;i<octaves;i++){sum+=gain*one(x,y,z);[x,y,z]=[z*2.07+11.3,x*2.07+4.1,y*2.07+7.7];gain*=.53;}
      return sum;
    };
  }
  const ramp=(from,to,v)=>{const t=Math.max(0,Math.min(1,(v-from)/(to-from)));return t*t*(3-2*t);};
  const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
  const painters={
    volcanic(q,f,{vents}){
      const broad=f(q,1.6,3),mid=f(q,4.7,4,3),fine=f(q,17,2);
      let c=mix([186,152,64],[224,204,126],ramp(-.4,.3,broad+.4*mid));
      c=mix(c,[235,231,198],ramp(.1,.6,mid+.3*fine-.2*broad)*.8);
      c=mix(c,[166,104,48],ramp(.16,.62,-mid-.3*fine)*.6);
      c=mix(c,[108,72,48],ramp(.55,.96,Math.abs(q[1])+.15*broad)*.75);
      for(let i=0;i<vents.length;i+=4){
        const size=vents[i+3],e=Math.hypot(q[0]-vents[i],q[1]-vents[i+1],q[2]-vents[i+2])/size*(1+.2*mid);
        if(e>8)continue;
        if(size*617%1>.62)c=mix(c,[190,84,46],.7*Math.exp(-(((e-5)/1.35)**2)));
        c=mix(c,[60,42,36],ramp(1.7,.9,e)*.95);
        c=mix(c,[255,142,52],ramp(.75,.2,e)*(size*617%1>.38?.8:0));
      }
      return c;
    },
    ocean(q,f,{cracks}){
      const broad=f(q,1.5,3),mid=f(q,5.2,4,2),fine=f(q,21,2),warp=f(q,2.3,3,5);
      let c=mix([198,212,222],[238,240,236],ramp(-.4,.3,broad+.35*mid));
      c=mix(c,[176,140,112],ramp(.1,.46,f(q,2.1,4,4))*.6);
      let stain=0;
      for(let i=0;i<cracks.length;i+=4)stain=Math.max(stain,Math.exp(-Math.abs(q[0]*cracks[i]+q[1]*cracks[i+1]+q[2]*cracks[i+2]-cracks[i+3]+warp*.05)/.012));
      c=mix(c,[158,108,80],stain*(.5+.7*mid));
      c=mix(c,[242,248,250],ramp(-.62,-.9,q[1])*.7);
      return c.map(v=>v*(1+.08*fine));
    },
    haze(q,f){
      const swirl=f([q[0],q[1]*3,q[2]],1.6,3),broad=f(q,1.5,3,2);
      let c=mix([214,150,70],[238,188,104],ramp(-.5,.6,q[1]*.75+.4*swirl));
      c=mix(c,[150,96,46],ramp(.04,-.10,f(q,1.9,4,3))*.38);
      return mix(c,[160,100,48],ramp(.68,.97,q[1]+.1*broad)*.5);
    },
    twoface(q,f){
      const broad=f(q,2.1,4),fine=f(q,15,3);
      const dark=ramp(-.04,.17,q[0]*1.32+.62*(.5-Math.abs(q[1]))-.24+.4*broad+.3*fine);
      return mix(mix([206,202,192],[236,234,228],ramp(-.4,.4,broad)),mix([46,38,32],[82,68,56],ramp(-.4,.5,fine+broad)),dark).map(v=>v*(1+.12*fine));
    },
    living(q,f){
      const h=f(q,1.75,5)+.03,wet=f(q,2.6,3,9),fine=f(q,16,2),lat=Math.abs(q[1]);
      let c=h<0?mix([14,44,88],[42,118,140],ramp(-.17,0,h)):mix(mix([74,104,48],[168,142,92],ramp(-.1,.34,-wet+.6*lat*lat)),[132,122,108],ramp(.22,.46,h+.12*fine));
      c=mix(c,[236,241,244],ramp(.79,.86,lat+.1*wet));
      return mix(c,[246,250,254],ramp(.06,.5,f([q[0],q[1]*1.7,q[2]],2.4,5,21))*.88);
    },
    mist(q,f,{deep,pale}){
      const drift=f([q[0],q[1]*5,q[2]],1.2,4),wave=q[1]+.04*drift;
      const c=mix(deep,pale,Math.max(0,Math.min(1,.55+.3*Math.sin(wave*11)*Math.cos(wave*4.3)+.3*drift))).map(v=>255*Math.sqrt(v));
      return mix(c,[236,243,248],ramp(.34,.7,f([q[0],q[1]*6,q[2]],2.8,4,3))*.35);
    },
    eyeball(q,f){
      const h=f(q,2.2,5),mid=f(q,5,4,3),fine=f(q,15,2),heat=-q[0]+.085*h+.05*mid;
      let c=mix([72,96,50],[122,122,62],ramp(-.3,.4,mid));
      if(h<-.02)c=[36,96,122];
      c=mix(c,mix([172,112,68],[222,178,118],ramp(-.4,.4,h+.4*mid)),ramp(.4,.6,heat));
      c=mix(c,[104,68,52],ramp(.8,.98,heat)*.7);
      c=mix(c,mix([188,210,224],[238,243,246],ramp(-.4,.35,h+.3*mid)),ramp(.06,-.05,heat));
      const cloud=ramp(.1,.6,f(q,3.1,5,7)+.4*Math.exp(-(((heat-.18)/.17)**2))-.12);
      return mix(c,[240,241,242],cloud*.8).map(v=>v*(1+.08*fine));
    },
    carbon(q,f){
      const h=f(q,1.9,4),mid=f(q,5.3,4,2),fine=f(q,19,2);
      if(h<-.15)return mix([18,16,17],[36,28,24],ramp(-.4,-.15,h));
      let c=mix([52,53,57],[100,101,106],ramp(-.42,.42,mid+.35*fine));
      c=mix(c,[112,88,68],ramp(.1,.5,f(q,2.7,3,8))*.6);
      return mix(c,[208,220,234],ramp(.45,.9,1-Math.abs(f(q,2.3,4,4)+.05)*6.5+.22*fine)*.8);
    },
    rubble(q,f,{tone}){
      const c=.75+.7*f(q,2.9,4)+.35*f(q,14,3);
      return tone.map(v=>255*Math.sqrt(v)*c);
    },
  };
  function map(type,key,height){
    const [name]=looks[type],values=plan(name,key),sample=noise(Math.floor(random(key+'/map')*0x7fffffff));
    const f=(q,scale,octaves,shift=0)=>sample(q[0]*scale+shift*3.7,q[1]*scale+shift*1.9,q[2]*scale-shift*2.3,octaves);
    const tile=document.createElement('canvas'),width=2*height;
    tile.width=width;tile.height=height;
    const g=tile.getContext('2d'),image=g.createImageData(width,height),out=image.data;
    for(let j=0;j<height;j++){
      const lat=((j+.5)/height-.5)*Math.PI,y=-Math.sin(lat),c=Math.cos(lat);
      for(let i=0;i<width;i++){
        const lon=((i+.5)/width-.5)*TAU,colour=painters[name]([c*Math.sin(lon),y,c*Math.cos(lon)],f,values),at=(j*width+i)*4;
        out[at]=colour[0];out[at+1]=colour[1];out[at+2]=colour[2];out[at+3]=255;
      }
    }
    g.putImageData(image,0,0);
    return tile;
  }
  // Sky colours of a sub-Neptune for the skimming flight: light, middle, dark and highlight.
  function sky(key){
    const {deep,pale}=plan('mist',key),hex=c=>'#'+c.map(v=>Math.round(255*Math.min(1,v)**.4545).toString(16).padStart(2,'0')).join('');
    return [hex(pale),hex(mix(deep,pale,.38)),hex(deep.map(v=>v*.6)),hex(mix(pale,[1,1,1],.35))];
  }
  return {picture:globePicture,shells,nova,map,sky,has:type=>Object.hasOwn(looks,type)};
})();
