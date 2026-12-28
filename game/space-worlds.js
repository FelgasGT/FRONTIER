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
    // Gas giant: jet streams draw the clouds out into belts and zones, and storms roll between them.
    giant:globe+`
uniform vec4 belts[24];   // lower edge as a latitude, tone, roughness, warmth
uniform vec4 storms[12];  // centre on the globe and half height, below zero for a dark hollow
uniform vec4 veil[24];    // how much light the rings stop, sampled from their inner to their outer edge
uniform vec2 rim;         // inner and outer edge of the rings
uniform vec3 hot;         // hot spots on the edge of the equatorial zone: latitude, number and strength
uniform vec3 zone,belt,deep,warm,pole;
uniform float squash,blush,charge,plumes;
float height(vec3 q){return 0.;}
// Wind follows the contours of a stream function, which folds the clouds without tearing them.
vec3 stir(vec3 q,vec3 f,float k){
  vec3 s=q*f+seed;
  float o=n3(s);
  vec3 g=vec3(n3(s+vec3(.3,0.,0.)),n3(s+vec3(0.,.3,0.)),n3(s+vec3(0.,0.,.3)))-o;
  return normalize(q+k*cross(q,g*f));
}
// Rows of eddies roll between the jets. Whole numbers of them fit round each row, so there is no seam.
vec3 whirl(vec3 q,float cell,float power,float salt){
  float lat=asin(clamp(q.y,-1.,1.)),row=floor(lat/cell),at=(row+.5)*cell,start=hash(vec3(row,salt,1.));
  float n=max(3.,floor(6.2832*cos(at)/(cell*1.5)+.5));
  float lon=(atan(q.x,q.z)/6.2832+start)*n,col=floor(lon);
  vec3 h=hash3(vec3(mod(col,n),row,salt));
  float along=((col+.5+.40*(h.x-.5))/n-start)*6.2832,up=at+cell*.18*(h.y-.5);
  vec3 c=vec3(cos(up)*sin(along),sin(up),cos(up)*cos(along));
  float w=smoothstep(1.,0.,length(q-c)/(cell*(.20+.27*h.z)));
  // Stretches of quiet water lie between the crowded ones.
  float busy=smoothstep(-.25,.45,n3(c*2.6+salt));
  return axisTurn(c,power*busy*w*w*(.35+.85*h.x)*(hash(vec3(row,salt,4.))<.5?-1.:1.))*q;
}
vec3 jets(float y,float soft){
  vec3 c=belts[0].yzw;
  for(int i=1;i<24;i++)c=mix(c,belts[i].yzw,smoothstep(-soft,soft,y-belts[i].x));
  return c;
}
// From the dark depths through brown and tan to high white cloud.
vec3 cloud(float t){
  vec3 c=mix(deep,belt,smoothstep(-.12,.34,t));
  c=mix(c,mix(belt,zone,.58),smoothstep(.32,.62,t));
  c=mix(c,zone*.93,smoothstep(.54,.84,t));
  return mix(c,min(zone*1.12+.02,vec3(.94)),smoothstep(.80,1.15,t));
}
// Sunlight that gets through the rings on its way to the clouds.
float shaded(vec3 q){
  vec3 l=inward(sun);
  if(rim.y<.5||q.y*l.y>=0.)return 1.;
  vec3 at=q-l*(q.y/l.y);
  float u=(length(at.xz)-rim.x)/(rim.y-rim.x)*96.-.5;
  if(u<-1.||u>96.)return 1.;
  int i=int(max(0.,floor(u))),j=min(95,i+1);
  return 1.-.86*mix(veil[i/4][i%4],veil[j/4][j%4],fract(max(0.,u)))*smoothstep(-1.,0.,u)*smoothstep(96.,95.,u);
}
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*2.*reach;
  px=2.*reach/size.x;
  // Fast spin flattens the globe, so the ray meets an ellipsoid.
  vec3 axis=outward(vec3(0.,1.,0.));
  float b=1.-squash,k=1./(b*b)-1.,m=dot(p,axis.xy),a=1.+k*axis.z*axis.z,e=k*m*axis.z;
  float r=sqrt(dot(p,p)+k*m*m/a),z=(sqrt(max(0.,e*e-a*(dot(p,p)+k*m*m-1.)))-e)/a;
  vec3 v=vec3(p,z),n=normalize(v+axis*k*dot(v,axis)),own=inward(v),q=normalize(vec3(own.x,own.y/b,own.z));
  float mu=dot(n,sun);
  vec3 c=vec3(0.);
  if(r<1.+px*2.){
    // Storms part the wind, which closes again behind them in a churning wake.
    vec3 w=q;
    float wake=0.;
    for(int i=0;i<12;i++){
      vec4 s=storms[i];
      float R=abs(s.w);
      vec3 d=q-s.xyz;
      if(R<.001||dot(d,d)>R*R*90.)continue;
      vec3 east=normalize(vec3(s.z,0.,-s.x)),north=cross(s.xyz,east);
      vec2 o=vec2(dot(d,east)/1.65,dot(d,north))/R;
      float l=dot(o,o);
      w-=north*o.y*R*(l>1.?1./l:1.)*smoothstep(60.,12.,l);
      if(i==0)wake=smoothstep(-6.8,-2.6,o.x)*smoothstep(-.7,-1.7,o.x)*exp(-sq(o.y*.80+.15));
    }
    w=normalize(w);
    float slow=time*.0035,high0=smoothstep(.85,1.3,abs(asin(clamp(w.y,-1.,1.))));
    float rough_=clamp(jets(asin(clamp(w.y,-1.,1.)),.03).y+wake*.9+high0*.5,0.,1.3);
    // Broad waves in the jets, then eddies along their edges, then fine folds.
    w=stir(w+slow*.2,vec3(2.3,7.,2.3),.012+.018*rough_);
    w=whirl(w,.150,1.2+4.4*rough_,3.);
    w=stir(w,vec3(7.,21.,7.),.0056*(.40+rough_));
    w=whirl(w,.071,.9+4.0*rough_,7.);
    w=stir(w,vec3(17.,44.,17.),.00130*(.35+rough_));
    w=stir(w,vec3(37.,83.,37.),.00040*(.35+rough_));
    float lat=asin(clamp(w.y,-1.,1.)),around=atan(w.x,w.z)/6.2832;
    // Some edges are cut sharp by the jets, others trail off in veils.
    float drift=fb(w*vec3(2.1,11.,2.1)+seed*1.3,3);
    vec3 J=jets(lat+.012*drift,mix(.005,.050,smoothstep(-.10,.45,drift)));
    rough_=clamp(J.y+wake,0.,1.4);
    // Haze lines run all the way round. Streaks and curdled cloud follow the wind.
    float fine=smoothstep(.014,.005,px);
    float lines=.50*n3(vec3(seed,lat*23.,2.))+.50*n3(vec3(seed,lat*57.+.5*drift,5.))+.34*n3(vec3(seed,lat*127.,9.))*fine;
    float streak=fb(w*vec3(5.,66.,5.)+seed,5),curd=fb(w*vec3(19.,41.,19.)+seed*1.7+slow,5);
    float tone=J.x+.23*lines+(.24+.28*rough_)*streak+(.06+.30*rough_)*curd+.10*drift;
    // Dry holes along the edge of the equatorial zone, each trailing a blue-grey plume into it.
    float cell=around*hot.y+(hot.x-lat)*hot.y*.42*sign(hot.x),spot=floor(cell),f=cell-spot-.5,gap=(hot.x-lat)*sign(hot.x);
    float some=hash(vec3(mod(spot,max(1.,hot.y)),seed,3.)),dry=exp(-sq(f/.21)-sq((gap-.010)/.019));
    dry=max(dry,.62*exp(-sq(f/(.05+.9*max(0.,gap))))*smoothstep(-.005,.03,gap)*smoothstep(.19,.03,gap));
    dry*=hot.z*smoothstep(.22,.42,some)*(.80+.7*streak);
    tone-=.52*dry;
    vec3 col=cloud(tone);
    col=mix(col,warm*(.80+.5*tone),clamp(J.z*(.50+1.1*streak)+.16*lines,0.,1.)*.58);
    col=mix(col,pole*vec3(.50,.60,.78),clamp(dry*1.25,0.,1.)*.70);
    // Columns of fresh white cloud boil up where the belts are roughest.
    float boil=smoothstep(.14,.50,fb(w*vec3(12.,23.,12.)+seed*2.3,4)+.30*curd-.31+.36*wake+plumes*rough_*.20);
    col=mix(col,zone*1.06+.02,boil*clamp(rough_,0.,1.)*.74);
    // Towards the poles the bands give way to cooler, darker haze full of small cyclones.
    float high=smoothstep(.86,1.36,abs(lat)+.06*curd+.08*streak+.05*lines);
    col=mix(col,pole*(.94+.46*curd+.36*streak+.34*lines),high*.80);
    for(int i=0;i<12;i++){
      vec4 s=storms[i];
      float R=abs(s.w);
      vec3 d=q-s.xyz;
      if(R<.001||dot(d,d)>R*R*14.)continue;
      vec3 east=normalize(vec3(s.z,0.,-s.x)),north=cross(s.xyz,east);
      vec2 o=vec2(dot(d,east)/1.65,dot(d,north))/R;
      float l=length(o)*(1.+.16*curd+.10*drift);
      if(l>2.2)continue;
      // Cloud winds up towards the eye, faster the nearer it gets.
      vec2 u=rot((s.y<0.?-1.:1.)*(3.4*(1.-min(l,1.))+time*.05))*o/max(l,.05);
      float arms=fb(vec3(u*(.7+1.3*l),l*5.6+seed+float(i)*3.1),5)+.35*curd,inner=smoothstep(1.03,.86,l);
      if(s.w<0.)col=mix(col,deep*(.95+.5*arms),smoothstep(1.10,.35,l+.18*arms)*.62);
      else{
        vec3 tint=i==0?mix(zone*.94,warm,blush):mix(col,zone*1.05,.80);
        float depth=i==0?.20+.42*blush:.26;
        vec3 eye=tint*(1.+depth*arms)*mix(1.-.55*depth,1.05,smoothstep(.0,.95,l+.45*arms));
        float collar=exp(-sq((l-1.20)/.16))*(.75+.9*streak);
        col=mix(col,zone,clamp(collar,0.,1.)*(i==0?.60:.26));
        col=mix(col,mix(deep,belt,.4),exp(-sq((l-1.00)/.06))*(i==0?.30+.16*blush:.26));
        col=mix(col,eye,inner*.93);
      }
    }
    // Light falls off towards the edge, where the view passes through more haze.
    float day=.5*(mu+sqrt(mu*mu+.0030))-.0008,edge=max(0.,n.z);
    day=pow(max(0.,day),1.12);
    vec3 veiled=mix(col,mix(zone,pole,.45)*.85,.30*pow(1.-edge,2.4));
    c=veiled*day*(.46+.54*pow(edge,.50))*1.58*shaded(own)*mix(vec3(1.,.80,.63),vec3(1.),smoothstep(-.02,.30,mu))+col*.0036;
    // Lightning under the night clouds, and curtains of aurora round the magnetic pole.
    float night=smoothstep(.02,-.14,mu);
    if(night>0.){
      for(int i=0;i<3;i++){
        float g=float(i),beat=time*.55+g*.37+seed,turn_=floor(beat),h=hash(vec3(turn_,g,seed));
        float up=(hash(vec3(turn_,seed,g))-.5)*1.7,along=h*6.2832,age=fract(beat);
        vec3 at=vec3(cos(up)*sin(along),sin(up),cos(up)*cos(along));
        c+=vec3(.62,.74,1.)*night*exp(-dot(q-at,q-at)/.0016)*exp(-age*9.)*(.6+.4*sin(age*90.))*step(.35,h)*(.5+curd)*.9;
      }
      if(charge>0.){
        vec3 mag=normalize(vec3(.17*sin(seed),q.y<0.?-1.:1.,.17*cos(seed)));
        float off=acos(clamp(dot(q,mag),-1.,1.)),ray=n3(vec3(q.xz*19.,time*.18))*.5+.5;
        float oval=exp(-sq((off-.33-.030*curd)/.024))*(.35+1.1*ray*ray)+.16*exp(-sq((off-.27)/.05));
        c+=mix(vec3(.62,.24,.78),vec3(.30,.42,1.),ray)*oval*night*charge*.34;
      }
    }
  }
  // Only a hairline of haze shows past the edge.
  vec3 at=normalize(vec3(p,.0001));
  float lit=smoothstep(-.10,.55,dot(at,sun));
  // Seen from behind, the haze carries the sunlight further round.
  float behind=max(0.,-sun.z);
  vec4 glow=vec4(mix(zone,vec3(.62,.74,.95),.5),1.)*lit*(1.+2.6*behind)*(r<1.?.05*pow(1.-n.z,3.)+.10*behind*pow(1.-n.z,7.):.055*exp(-(r-1.)/.0032));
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
    // Two separate outbursts seen edge-on. Draw both sides in a single pass so
    // the outer arcs never meet along a visible seam across the wind shell.
    ejecta:`
uniform vec4 bands;
uniform float flatten, reach;
void main(){
  vec2 p=(gl_FragCoord.xy-.5*size)*(2.*reach/size.x);
  vec2 plane=vec2(p.x,p.y/flatten);
  float r=length(plane);
  if(r<1.38||r>=reach){frag=vec4(0.);return;}
  vec2 dir=plane/r;
  float drift=.018*time;
  float turnAngle=drift+.4*r;
  dir=mat2(cos(turnAngle),sin(turnAngle),-sin(turnAngle),cos(turnAngle))*dir;
  float knots=fb(vec3(dir*3.7,seed+1.7*r),5);
  float dust=fb(vec3(dir*13.,seed+10.*r)+knots*.71,4);
  float w=r+.053*knots+.018*dust;
  vec2 offset=(w-bands.xz)/bands.yw;
  vec2 ribbons=exp(-offset*offset*5.);
  float thread=fb(vec3(dir*20.,seed+49.*w)+dust*.45,3);
  float light=clamp(.65+.53*knots+.36*dust+.29*thread,.035,1.);
  float density=dot(ribbons,vec2(.88,.52))+.16*exp(-sq((w-2.36)*2.1));
  float cover=density*light*smoothstep(1.38,1.79,r)*(1.-smoothstep(3.,reach,r));
  // The star hides the far side. Near-side dust dims the photosphere.
  if(p.y>0.)cover*=smoothstep(.97,1.13,length(p));
  vec3 c=mix(vec3(.33,.125,.076),vec3(1.,.67,.33),light*(1.-.41*ribbons.y));
  if(p.y<0.)c*=.59+.41*smoothstep(.86,1.23,length(p));
  frag=vec4(c*cover,cover);
}`,
    agbWind:`
uniform float reach;
uniform int windType;
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*2.*reach;
  float r=length(p);
  vec2 dir=p/max(.0001,r);
  vec3 c=vec3(0.);
  if(r>.85&&r<reach){
    float age=r-1.;
    float wave=age-(windType==1?.076:.041)*time;
    vec3 stream=vec3(dir*2.35,wave*1.35+seed);
    float haze=fb(stream,5);
    float structure=fb(stream*2.7+.61*haze+.04*time,5);
    float swirl=fb(vec3(dir*16.,wave*6.+seed)+structure*.92+.53*haze,4);
    float wind=fb(vec3(dir*49.,wave*14.+seed)+structure*1.15+haze+swirl,3);
    float density=max(.02,.56+.52*haze+.57*structure+.56*swirl+.29*wind);
    float light=exp(-age*1.91)*density;
    if(windType==1){
      light*=.82+.38*cos(wave*6.);
    }
    float lace=exp(-abs(structure+.16*wind+.41*swirl)*6.);
    c+=vec3(.39,.064,.017)*light*(.34+.3*lace+.38*density);
    for(int i=0;i<4;i++){
      float f=float(i),a=fract(time/52.+f*.25+seed*.37);
      float at=1.+a*2.2;
      float warp=fb(vec3(dir*1.6,seed+7.61*f),4);
      float d=r-at-.175*warp-.056*haze-.023*swirl;
      float region=smoothstep(-.4,.51,fb(vec3(dir*.95,f*3.1+seed*2.),3)+.2*swirl);
      float line=exp(-abs(d)/(d>0.?.024+.022*a:.10+.14*a));
      float fold=exp(-abs(d+.118+.05*structure)/.034);
      c+=mix(vec3(.64,.145,.05),vec3(.29,.145,.117),a)*(line+.55*fold)*region*density*sin(3.14159*a)*exp(-a*2.);
    }

    if(windType==1)c*=vec3(1.,.51,.85);
    if(windType==2){
      // A yellow hypergiant ejects slow, ragged dust shells separated by a darker cavity.
      float a=length(p*vec2(.93,1.08))-.095*haze-.077*structure-.036*swirl-.012*wind;
      float farRim=a-2.27-.015*sin(.42*time);
      float nearRim=a-1.42-.036*sin(.54*time);
      float wall=.74*exp(-abs(farRim)*8.)+.31*exp(-abs(nearRim)*10.);
      c*=vec3(1.,1.61,1.84)*.60;
      c+=vec3(.69,.31,.069)*wall*density*(.28+lace+.36*density);
    }
  }
  c*=(1.-smoothstep(2.,reach,r))*smoothstep(.85,1.08,r);
  c=pow(max(c,0.)/(1.+.55*c),vec3(1./1.73));
  frag=vec4(c,clamp(max(c.r,max(c.g,c.b)),0.,1.));
}`,
    reflectedWind:`
// A dusty waist around a contracting star, illuminated through the poles.
// The outflow is a pair of fluted cavities in a much older, arc-rich wind.
void main(){
  vec2 uv=gl_FragCoord.xy/size-.5;
  vec2 xy=uv*vec2(2.,2.*size.y/size.x);
  float angle=.21+.085*sin(seed);
  float ca=cos(angle),sa=sin(angle);
  vec2 p=mat2(ca,-sa,sa,ca)*xy;
  // The reflecting wind tapers around its own axis. Leave clear margins
  // even when the poles tilt towards a corner of the rectangular texture.
  float envelope=length(p/vec2(.93,.405));
  if(envelope>=1.){frag=vec4(0.);return;}
  float r=max(length(p),.0001);
  vec2 dir=p/r;
  float a=abs(p.x),b=abs(p.y);
  vec3 q=vec3(p*5.,seed);
  vec3 jitter=vec3(fb(q,5),fb(q+11.7,4),fb(q+21.4,4));
  float cloud=fb(q*2.7+jitter*1.1,6);
  float tex=fb(q*10.+2.35*jitter+.87*cloud,5);
  float grain=fb(q*26.+jitter+tex,4);
  float billows=.46*cloud+.29*tex+.14*grain+.36*jitter.x;
  vec3 c=vec3(0.);
  // Older expanding wind, more visible when crossed by the light cones.
  float radius=length(p*vec2(.81,1.))+.019*jitter.y+.006*cloud+.002*tex;
  float shells=0.;
  float phi=radius*49.+.5*tex+.15*grain+1.6*fb(vec3(radius*6.,seed,1.),3);
  shells=exp(-abs(sin(phi)) * 6.)+.56*exp(-abs(sin(phi*1.17+.77)) * 9.);
  float cloth=.34+.32*cloud+.18*tex+.20*grain+.42*jitter.y;
  float cone=p.y/(a+.017)+.029*cloud;
  float boundary=abs(cone)-.247;
  float rays=exp(-sq(boundary/.045))*.65+exp(-sq((boundary+.14)/.034))*.21;
  float plume=max(.0,.48+fb(vec3(dir*22.,seed+a),5));
  float search=(.14+rays+plume*.42)*exp(-sq(cone/.38));
  c+=mix(vec3(.39,.19,.09),vec3(.39,.59,.78),smoothstep(.2,.72,abs(dir.x)))*(.085+shells*(.23+.14*tex+.12*jitter.y))*max(.06,cloth+.3)*exp(-sq(radius/.57))*(.14+1.7*search);
  // Reflecting surfaces of the lobes curl towards their tips.
  float axis=p.y+.021*sin(a*12.)*sign(p.x)+.026*jitter.y+.012*cloud+.004*tex;
  float wid=.027+.52*a+.023*cloud;
  float wall=length(vec2((a-.278)*3.3,axis/wid));
  float edge=wall+.15*billows;
  float flare=exp(-abs(edge-1.)*7.)+.39*exp(-abs(edge-.81)*9.);
  float material=max(.025,.61+billows+.27*tex+.17*grain);
  float path=exp(-sq(a/.62))*smoothstep(.016,.09,a);
  vec3 icy=mix(vec3(.11,.38,.54),vec3(.57,.74,.98),smoothstep(-.30,.58,billows+.4*flare));
  vec3 pearl=mix(vec3(.82,.35,.12),vec3(1.,.88,.62),smoothstep(-.25,.84,billows+flare*.45));
  vec3 dust=mix(pearl,icy,smoothstep(.04,.40,a+.07*tex+.11*jitter.x));
  float gas=(.33+flare)*(1.-smoothstep(.65,1.32,edge));
  gas+=.53*flare;
  c+=dust*path*gas*material*(.62+search);
  c+=mix(vec3(.77,.54,.32),vec3(.42,.64,.98),smoothstep(.08,.33,a))*search*exp(-sq(a/.58))*max(.025,.6+billows+.25*shells+grain*.14)*.82;
  // Dense equatorial dust lane and warm rim.
  float lane=abs(p.x+.029*cloud+.012*tex+.042*jitter.x);
  float obsc=exp(-sq(lane/.049)-sq(b/.206));
  c*=1.-.94*obsc;
  c+=vec3(.68,.27,.078)*exp(-sq(lane/.114)-sq(b/.24))*max(.0,.39+billows+.1*grain)*(1.-.93*obsc);
  c+=vec3(1.,.48,.21)*exp(-r*22.)*.73;
  float fade=1.-smoothstep(.64,1.,envelope+max(0.,.079*billows+.06*jitter.z));
  c=pow(max(c,0.)/(1.+.41*max(c,0.)),vec3(.68));
  frag=vec4(c,clamp(max(c.r,max(c.g,c.b))+.52*obsc,0.,1.))*fade;
}`,
    secondWind:`
// A second, carbon-rich wind expanding inside the much older ionized shell.
uniform float reach;
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*2.*reach;
  vec2 v=mat2(.91,.414,-.414,.91)*p*vec2(.93,1.06);
  float r=length(v);
  vec2 dir=v/max(r,.001);
  vec3 q=vec3(v*1.6,seed+.009*time);
  float d=fb(q*.67,4);
  float dust=fb(q*1.9+d*.81,5);
  float lace=fb(q*6.+1.8*d+.66*dust,5);
  float fil=fb(q*18.+1.18*lace+.44*dust,4);
  float arc=fb(vec3(dir*2.7,seed),4);
  float wave=r-.28*arc-.18*d-.12*dust-.08*lace-.03*fil;
  float shell=wave-3.54;
  float knots=clamp(.65+.86*d+.52*lace+.43*fil,.0,1.6);
  float bright=exp(-abs(shell)*3.1)+.52*exp(-abs(shell-.36)*8.);
  float strand=exp(-abs(shell-.18*lace)*17.)+.36*exp(-abs(shell+.76+.37*d)*8.);
  vec3 ion=mix(vec3(.021,.34,.41),vec3(.22,.80,.61),smoothstep(-.4,.52,arc+lace));
  vec3 c=ion*(.31*bright+.26*strand)*knots;
  c+=vec3(.026,.041,.092)*exp(-sq((r-2.63)*.74))*max(.0,.68+dust+lace*.25);
  vec3 ejecta=vec3(dir*4.,r*.84-.068*time+seed);
  float clumps=fb(ejecta,5);
  float fingers=fb(ejecta*vec3(5.,5.,1.1)+.53*clumps,5);
  float flow=exp(-sq((wave-1.46-.31*clumps)/.5));
  c+=vec3(.78,.117,.037)*flow*max(0.,.49+.87*clumps+.61*fingers+.21*dust+.31*fil);
  c*=smoothstep(.72,1.05,r)*(1.-smoothstep(reach*.77,reach,length(p)));
  c=pow(max(c,0.)/(1.+.55*c),vec3(1./1.68));
  frag=vec4(c,clamp(max(c.r,max(c.g,c.b)),0.,1.));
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
    // Close nova donors overflow their lobes. In a wider symbiotic pair the dwarf catches the giant's wind.
    nova:`
uniform float spin,burst,launch,starR,wide,offset,orbit,cells,wind,stream;
uniform vec3 ember,flame,flare;
const float tilt=.36,deep=.933;
vec3 lift(vec2 o){return vec3(o.x,o.y*tilt,-o.y*deep);}
vec3 heart;
// The wind donor is detached, so its envelope stays round.
float drop(vec3 q){
  float l=length(q),c=dot(q,heart)/max(l,1e-4);
  return l-starR*(1.+(1.-wind)*(.035*c+.16*pow(max(0.,c),5.)+.30*pow(max(0.,c),26.)));
}
// Blue light from the hot dwarf picks out the inner faces of the dusty bipolar wind.
vec3 windLight(vec2 v){
  float height=abs(v.y);
  vec3 q=vec3(v.x*4.,height*3.-time*.065,seed+sign(v.y)*.65);
  float knots=fb(q,4),lace=fb(q*3.1+knots,4);
  // Anchor the throat to the dwarf's spin axis. Turbulence develops
  // farther out, after the flow has cleared both faces of the disk.
  float open=smoothstep(.06,.42,height);
  float body=v.x+open*(-.043*sin(v.y*7.+seed)+.06*knots+.023*lace);
  float edge=length(vec2(body/(.014+.52*height),(height-.38)*2.1))+.15*knots*open;
  float shell=exp(-abs(edge-1.)*7.)+.39*exp(-abs(edge-.79-.13*lace)*19.);
  float veil=(shell*.46+(1.-smoothstep(.18,1.13,edge))*.18)*smoothstep(.0,.088,height);
  vec3 tint=mix(vec3(.085,.61,.89),vec3(.95,.18,.18),smoothstep(.58,1.10,edge+.17*lace));
  return tint*veil*max(.0,.51+.74*knots+.53*lace)*smoothstep(1.1,.69,height);
}
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*2.7;
  if(dot(p,p)>=1.35*1.35){frag=vec4(0.);return;}
  float px=2.7/size.x;
  vec2 axis=vec2(cos(spin),sin(spin)),side=vec2(-axis.y,axis.x);
  vec3 dwarf=lift(-axis*offset),donor=lift(axis*orbit);
  heart=normalize(dwarf-donor);
  vec3 c=vec3(0.);
  float cover=0.,front=-9.;
  // The old ejecta surround the pair. Each fresh shell expands from the
  // dwarf's position at ignition and stays there as the binary turns.
  float d=distance(p,dwarf.xy);
  vec2 off=p-lift(-vec2(cos(launch),sin(launch))*offset).xy;
  float frontR=length(off);
  vec2 out_=off/max(frontR,1e-4);
  float old=length(p*vec2(1.09,.92));
  if(wind>.5){
    vec2 polar=p-dwarf.xy;
    if(abs(polar.y)<1.1&&abs(polar.x)<min(.70,.20+.70*abs(polar.y)))c+=windLight(polar);
  }else if(old>.56&&old<1.28){
    float web=fb(vec3(p*5.,seed),4);
    float wall=old+.16*web+.041*fb(vec3(p*28.,seed+7.),3);
    float filaments=exp(-abs(wall-.95)*22.)+.44*exp(-abs(wall-.83)*38.);
    vec3 dust=mix(vec3(.055,.32,.54),vec3(.80,.17,.055),smoothstep(.80,1.,wall));
    c+=dust*filaments*pow(max(0.,.39+web),1.65)*.32;
  }
  float flash=smoothstep(0.,.9,burst)*exp(-burst/5.),radius=.05+1.32*(1.-exp(-burst/10.));
  float blast=exp(-burst/9.)*smoothstep(0.,.5,burst);
  if(blast>.002&&frontR<radius*1.36){
    float knots=fb(vec3(out_*5.2,seed+3.),4);
    float fine=fb(vec3(6.*off/radius+out_*3.8,seed),4);
    float young=frontR/(radius*(.86+.25*out_.y*out_.y+.095*knots+.04*fine));
    float skin=(1.-smoothstep(.95,1.055,young))*(.085+.75*pow(min(young,1.),9.));
    float rims=exp(-abs(young-.95-.04*fine)*65.)+.48*exp(-abs(young-.78-.09*fine)*43.);
    vec3 ejecta=mix(vec3(.28,.61,1.),vec3(1.,.23,.12),smoothstep(.75,1.,young));
    c+=ejecta*(skin+.49*rims)*max(0.,.58+1.18*fine+.7*knots)*blast*1.64;
  }
  // Gas circling the dwarf.
  vec2 flat_=vec2(p.x,p.y/tilt),rel=flat_+axis*offset;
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
    if(wind>.5)tone=mix(vec3(.92,.98,1.),vec3(.17,.55,.98),smoothstep(.10,.99,x));
    float power=(.14/(x+.18)+.36)*(.52+.75*streak+.64*arms);
    power*=.83+.24*sin(81.*x+5.*streak+2.*ang);
    power*=smoothstep(.045,.29,x);
    // The stream strikes the rim here.
    vec2 mark=rel-wide*.93*(axis*cos(1.02)+side*sin(1.02));
    power+=2.3*exp(-dot(mark,mark)/.0016)+.9*exp(-sq((x-.93)/.10))*exp(-sq((ang-1.45)/.55));
    tone=mix(tone,vec3(1.,.90,.70),exp(-dot(mark,mark)/.0022));
    thick=smoothstep(1.03+.05*streak,.88+.05*streak,x)*(.90+.10*streak);
    gas=tone*max(.014,power)*(1.+.62*flash)*thick;
  }
  float level=-flat_.y*deep;
  // March to the donor's surface.
  vec2 near=p-donor.xy;
  float beyond=max(0.,length(near)-starR),reach=starR*mix(1.55,1.06,wind);
  vec2 dir=near/max(1e-4,length(near));
  float plume=fb(vec3(dir*7.,length(near)*5.-time*.05),3);
  c+=flame*(.30*exp(-beyond*5.7/starR)+.085*exp(-beyond*1.55/starR))*(1.+.5*plume);
  if(wind>.5){
    float dust=fb(vec3(dir*3.6+plume*.42,seed+beyond*3.-time*.17),4);
    float wave=beyond*23.-time*.77+2.6*dust+.8*plume;
    c+=flame*(.067+.23*exp(-abs(sin(wave))*5.))*max(.0,.44+dust+.5*plume)*exp(-beyond*3.2);
  }
  if(length(near)<reach){
    float z=reach,h=1.;
    vec3 q;
    for(int i=0;i<44;i++){q=vec3(near,z);h=drop(q);if(h<.0012||z< -reach)break;z-=max(.0015,h*.66);}
    if(h<.006){
      vec2 e=vec2(.004,-.004);
      vec3 n=normalize(e.xyy*drop(q+e.xyy)+e.yyx*drop(q+e.yyx)+e.yxy*drop(q+e.yxy)+e.xxx*drop(q+e.xxx));
      front=donor.z+z;
      float tip=pow(max(0.,dot(normalize(q),heart)),7.)*(1.-wind);
      // It always turns the same face to the dwarf.
      vec3 surface=vec3(dot(q,heart),q.y*deep+q.z*tilt,dot(q,lift(side)))/starR;
      vec3 own=surface*abs(cells)+seed;
      float boil=fb(own+vec3(0.,0.,time*.10),5),lanes=exp(-abs(fb(own*1.4+boil,4))*6.);
      float f=.52+.42*boil-.24*lanes;
      // Cloud belts on cool brown dwarfs, small dark spots on the hotter dwarfs.
      if(cells<0.)f=.42+.15*sin(24.*surface.y+2.6*boil)+.22*boil-.09*lanes;
      if(cells>2.1)f-=.35*smoothstep(.35,.64,fb(own*.85+3.,4)+.14*lanes);
      if(cells<1.6&&cells>0.)f+=.16*boil+.085*fb(own*7.+boil,4);
      vec3 star=mix(ember,flame,smoothstep(.0,.62,f));
      star=mix(star,flare,smoothstep(.62,1.02,f));
      star*=.86;
      star*=(.20+.98*pow(max(0.,n.z),.72))*(1.-.42*tip);
      star+=flame*.30*pow(1.-max(0.,n.z),5.);
      vec3 to=dwarf-(donor+q);
      float lit=max(0.,dot(n,normalize(to)));
      star+=vec3(1.,.80,.60)*lit*lit*(.42-.26*wind+3.*flash)*(.8+.5*boil);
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
  vec2 a0=axis*(orbit-starR*mix(1.46,.86,wind)),a2=-axis*offset+wide*.93*(axis*cos(1.02)+side*sin(1.02));
  vec2 a1=.5*(a0+a2)+side*mix(.048,.14,wind);
  float gap=9.,along=0.,across=0.;
  vec2 last=lift(a0).xy;
  // Only test the stream inside its projected control hull and plume radius.
  vec2 bend=lift(a1).xy,tip=lift(a2).xy;
  float margin=wind>.5?.36:.07;
  vec2 low=min(last,min(bend,tip))-margin,high=max(last,max(bend,tip))+margin;
  if(all(greaterThan(p,low))&&all(lessThan(p,high)))for(int i=1;i<=14;i++){
    float t=float(i)/14.;
    vec2 next=lift(mix(mix(a0,a1,t),mix(a1,a2,t),t)).xy,v=next-last;
    float h=clamp(dot(p-last,v)/max(dot(v,v),1e-8),0.,1.),m=length(p-last-v*h);
    if(m<gap){gap=m;along=t-(1.-h)/14.;across=dot(p-last,vec2(-v.y,v.x))/max(length(v),1e-5);}
    last=next;
  }
  float depth_=-mix(mix(a0,a1,along),mix(a1,a2,along),along).y*deep;
  if(wind>.5&&gap<.36&&depth_>front-.05){
    // The captured fan narrows and becomes ionized at the accretion disk.
    float w=.027+.143*(1.-along);
    float curl=fb(vec3(along*4.-time*.65,across*14.,seed),3);
    float strand=across/w+.23*curl;
    float wisps=fb(vec3(along*6.-time,4.*strand,seed+curl),4);
    float gasFlow=exp(-sq(gap/w))*(.36+.5*wisps+.3*curl+.45*exp(-abs(sin(strand*9.+wisps))*5.));
    vec3 ion=mix(flame,vec3(.29,.73,1.),smoothstep(.13,.96,along+.16*wisps));
    c+=ion*max(.0,gasFlow)*(.30+.89*along);
  }else if(wind<.5&&gap<.07&&depth_>front-.05){
    float lumps=(.73+.77*fb(vec3(along*11.-time*1.6,gap*40.,seed),3))*smoothstep(.07,.031,gap);
    float w=max(px*.52,stream*(.010+.007*along));
    vec3 tone=mix(mix(flare,vec3(1.,.42,.13),.44),vec3(1.,.84,.58),along);
    c+=tone*(exp(-sq(gap/w))*1.22+exp(-gap/.017)*.32)*lumps*(1.+.65*flash);
    c+=vec3(.76,.88,1.)*exp(-sq(gap/(.32*w)))*(.4+.56*sin(28.*along-time*5.));
  }
  // Keep the compact core distinct even at orbital-chart scale. Light
  // from the impact spot is hidden when the donor crosses in front.
  vec3 spot=lift(a2);
  if(front<spot.z)c+=vec3(1.,.51,.18)*exp(-distance(p,spot.xy)/.019)*(.64+.15*sin(time*4.));
  if(front<dwarf.z){
    float core=max(.016,px*.88);
    c*=1.-.84*exp(-sq(d/(core*1.95)));
    if(wind>.5&&d<.30){
      vec2 pole=p-dwarf.xy;
      float h=abs(pole.y);
      float shaft=exp(-sq(pole.x/(core*.56+.11*h)))*(1.-smoothstep(.03,.24,h));
      c+=vec3(.31,.67,1.)*.37*shaft;
    }
    c+=vec3(.55,.79,1.)*(3.25*exp(-sq(d/core))+.39*exp(-d/.040));
    c+=vec3(.43,.64,1.)*flash*(1.60*exp(-d/.040)+.25*exp(-d/.26));
    c+=vec3(.84,.92,1.)*flash*.64*exp(-d/.20)*exp(-abs(p.y-dwarf.y)*182.);
  }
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
    'Gas giant':['giant',1.05],'Eyeball world':['eyeball',1.09],'Carbon world':['carbon',1.09],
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
  // Cloud colours of a gas giant for each palette in art.js: zones, belts, the depths, warm storms and poles.
  const cloudTones={
    '#fff1c8':['#f1e6d3','#b98459','#74452f','#c9633c','#8f8c8b'],'#ffc9a9':['#f1d6bb','#b0603e','#642a22','#de8650','#876760'],
    '#e0e9fb':['#eff3f6','#93a8bf','#465d7d','#d9c9ae','#62758f'],'#f4e3b2':['#f4e8cb','#d2b17e','#94744f','#dfa765','#92a3a1'],
    '#ffdaed':['#f8e3e4','#cc8b99','#79445a','#ee9f94','#91707f'],'#eddaff':['#eee6f4','#a88bc0','#574072','#d7a4c4','#74678d'],
    '#e1f4bd':['#ebf1d3','#9bb283','#4a644b','#d6cb88','#6e8878'],'#f5c2df':['#f5dbe4','#8fafd2','#4f5488','#e49cbb','#69779f'],
    '#def6ae':['#e6f0c9','#9f8ab5','#4a4a6b','#b4c68b','#766f97'],'#ebfbff':['#f0fafc','#8bc3da','#3a719b','#d2ecf0','#5b91b0'],
    '#ecae94':['#eec7b0','#8da379','#68363f','#cb7a61','#79886f'],'#2588e7':['#7fb6ea','#2b63b2','#0d1a52','#aadcf6','#1f4388'],
    '#64ee22':['#b2e58b','#4f9746','#283826','#d6ee9f','#41694b'],'#7439cc':['#a786da','#5e369c','#25144a','#db99d6','#472d7a'],
  };
  const linear=hex=>[1,3,5].map(i=>(parseInt(hex.slice(i,i+2),16)/255)**2.2);
  // Belts and zones take turns from a broad bright equator towards the poles, each side in its own way.
  function giantPlan(key,roll,values){
    const old=random('Gas giant/'+key+'/texture')*26,part=v=>v-Math.floor(v);
    const mood=roll('mood'),calm=mood<.30,wild=mood>.80,vigour=calm?.40:wild?1.25:1;
    const clearness=calm?.62:1,bands=[];
    const add=(from,tone,rough,warmth)=>bands.push([from,.56+(tone-.56)*clearness,Math.min(1.1,rough*vigour),warmth]);
    const middle=.10+.075*roll('middle'),lift=(roll('lift')-.5)*.05;
    const side=(name,start)=>{
      const rows=[];
      let at=start,dark=true,i=0;
      while(at<1.12){
        const tag=name+i,main=!i,share=Math.max(.45,1-at*.55);
        // The two belts beside the equator are the broadest and darkest.
        const width=(main?.120+.085*roll(tag+'/w'):dark?.070+.095*roll(tag+'/w'):.070+.090*roll(tag+'/w'))*share;
        const tone=main?.04+.20*roll(tag+'/t'):dark?.12+.38*roll(tag+'/t'):.60+.34*roll(tag+'/t'),rough=dark?.40+.60*roll(tag+'/r'):.10+.30*roll(tag+'/r');
        const warmth=dark?roll(tag+'/h')**2*.95:roll(tag+'/h')**3*.55;
        if(dark&&width>.13&&roll(tag+'/split')<.6){
          // A thin bright lane divides the broadest belts.
          const cut=at+width*(.42+.2*roll(tag+'/cut'));
          rows.push([at,cut,tone,rough,warmth],[cut,cut+.018,.60,rough,.1],[cut+.018,at+width,tone+.12,rough,warmth*.6]);
        }else rows.push([at,at+width,tone,rough,warmth]);
        at+=width;dark=!dark;i++;
      }
      return rows;
    };
    const north=side('n',middle+lift),south=side('s',middle-lift);
    for(const [from,to,...rest] of [...south].reverse())add(-to,...rest);
    const equator=[.84+.14*roll('equator'),.16+.16*roll('calm-equator'),.35*roll('equator-warmth')**2];
    add(-(middle-lift),...equator);
    // A thin tan line often runs along the equator itself.
    if(roll('line-equator')<.55){
      const from=-.035+.05*roll('line-from'),wide=.014+.022*roll('line-wide');
      add(from,.50+.12*roll('line-tone'),.35,.25);add(from+wide,...equator);
    }
    for(const [from,,...rest] of north)add(from,...rest);
    while(bands.length>24)bands.splice(roll('drop'+bands.length)<.5?0:bands.length-1,1);
    while(bands.length<24)bands.push([9,0,0,0]);
    values.belts=bands.flat();
    // The great storm keeps the place, size and colour it had in the older picture of this world.
    const storms=[],on=(x,y)=>[x,y,Math.sqrt(Math.max(0,1-x*x-y*y))],at=(lat,lon)=>[Math.cos(lat)*Math.sin(lon),Math.sin(lat),Math.cos(lat)*Math.cos(lon)];
    const great=part(old*.27)>.24||random(key+'/cloud/eye')<.38;
    storms.push(great?[...on(.84*(part(old*.77)-.5),.36*Math.sin(old*2.3)),(.095+.14*part(old*.43)**2)*.62]:[0,0,1,0]);
    values.blush=part(old*.23)<.31?1:.10+.30*roll('blush');
    const small=calm?1:wild?5:3,line=(roll('line')<.5?-1:1)*(.55+.18*roll('line-lat')),first=roll('line-lon')*TAU;
    for(let i=0;i<small;i++)storms.push([...at((roll('oval'+i)-.5)*1.7,roll('oval-lon'+i)*TAU),(.022+.034*roll('oval-size'+i)**2)*(roll('oval-dark'+i)<.35?-.8:1)]);
    // Often a string of small white ovals follows one latitude.
    if(!calm&&roll('string')<.7)for(let i=0;i<6;i++)storms.push([...at(line+(roll('pearl'+i)-.5)*.025,first+i*(.30+.12*roll('gap'+i))),.018+.012*roll('pearl-size'+i)]);
    while(storms.length<12)storms.push([0,0,1,0]);
    values.storms=storms.flat();
    const palette=atmospherePalette('Gas giant',key);
    [values.zone,values.belt,values.deep,values.warm,values.pole]=(cloudTones[palette[0]]??[palette[0],palette[1],palette[2],palette[3],palette[2]]).map(linear);
    // Hot spots line one edge of the equatorial zone.
    const edge=roll('hot-side')<.6?middle+lift:-(middle-lift);
    values.hot=[edge,Math.round(9+7*roll('hot-count')),calm?.25:.55+.45*roll('hot')];
    values.rim=[0,0];values.veil=new Float32Array(96);
    values.squash=.032+.050*roll('spin');
    values.charge=part(old*.23)<.31?1:0;
    values.plumes=wild?1:calm?0:.5*roll('plumes');
  }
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
    if(look==='giant')giantPlan(key,roll,values);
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
  function globePicture(ctx,x,y,r,type,key,time,pose,rings){
    const look=looks[type];
    if(!look||!SpaceModels.ready)return false;
    const scale=SpaceModels.pixelScale(ctx);
    if(r*scale<2)return null;
    const [name,wide]=look,shown=2*wide*r*scale;
    // Below this size nothing past the limb would be visible.
    const small=shown<=72,reach=small&&name!=='rubble'?1.05:wide;
    const width=small?64:Math.max(64,Math.min(832,Math.ceil(shown/64)*64));
    const sun=pose.sun?[pose.sun.x,-pose.sun.y,pose.sun.z]:[-.66,.52,.54];
    const entry=SpaceModels.sprite('world-'+name,rings?key+'/ringed':key,width,width,time??0,width<=64?.12:width<=192?.05:.020,
      {...plan(name,key),...rings,pose:[pose.angle,pose.tilt,pose.pitch],sun:unit(sun),reach},undefined,store,48);
    if(!entry)return entry;
    ctx.drawImage(entry.image,x-reach*r,y-reach*r,2*reach*r,2*reach*r);
    return true;
  }
  // Radii here refer to the central star. Dust is a separate, slower layer so the
  // surface can keep moving without redrawing the entire wind every frame.
  const winds={
    'Red giant':         {shader:'shells',reach:3.3,frame:1},
    'Asymptotic giant':  {shader:'agbWind',reach:3.3,frame:.79,windType:0},
    'Mira variable':     {shader:'agbWind',reach:3.3,frame:.79,windType:1},
    'Hypergiant':        {shader:'agbWind',reach:3.3,frame:.61,windType:2},
    'Born-again giant':  {shader:'secondWind',reach:5.5,frame:.38},
    'Post-AGB star':     {shader:'reflectedWind',reach:16,frame:.16,aspect:.5},
  };
  // The Be disk is wide but shallow and can use the extra room on a landscape display.
  const starFraming=(type,aspect=1,echo=false)=>{
    if(type==='Be star')return Math.min(.81,.47*Math.max(1,aspect));
    if(type==='R Coronae Borealis')return .77;
    const frame=type==='Luminous blue variable'?Math.min(.40,.30*Math.max(1,aspect)):winds[type]?.frame??1;
    return echo?Math.min(frame,.40):frame;
  };
  function ejecta(ctx,x,y,r,angle,flatten,bands,id,time){
    if(!SpaceModels.ready)return false;
    const reach=3.35,span=2*reach*r;
    const width=Math.max(96,Math.min(960,Math.ceil(span*SpaceModels.pixelScale(ctx)/80)*80));
    const entry=SpaceModels.sprite('world-ejecta',id,width,width/2,time??0,.21,
      {seed:random(id+'/ejecta')*24,flatten,reach,bands:bands.flatMap(b=>[b.radius,b.width])},undefined,store,48);
    if(!entry)return false;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.drawImage(entry.image,-span/2,-span/4,span,span/2);
    ctx.restore();
    return true;
  }
  function shells(ctx,x,y,r,id,time,type='Red giant'){
    const wind=winds[type];
    if(!wind||!SpaceModels.ready)return false;
    const {shader,reach,aspect=1,windType=0}=wind;
    const span=2*reach*r,shown=span*SpaceModels.pixelScale(ctx);
    if(shown<24)return null;
    const reflected=shader==='reflectedWind';
    const width=Math.max(64,Math.min(reflected?1024:type==='Red giant'?512:896,Math.ceil(shown/(type==='Red giant'?112:80))*64));
    const key=shader==='shells'?id:type+'/'+id;
    // Post-AGB lobes persist for the whole observation. Bake their fine
    // structure only once and let the reflected light vary with the source.
    const seed=random(id+'/shells')*24;
    const entry=SpaceModels.sprite('world-'+shader,key,width,width*aspect,reflected?0:time??0,width<=192?.17:windType===2?.14:.09,
      {seed,reach,windType},undefined,store,48);
    if(!entry)return entry;
    const alpha=ctx.globalAlpha;
    if(reflected)ctx.globalAlpha*=.94+.06*Math.sin((time??0)*.39+seed);
    ctx.drawImage(entry.image,x-span/2,y-span*aspect/2,span,span*aspect);
    if(reflected)ctx.globalAlpha=alpha;
    return true;
  }

  // ---- Nova stars ----------------------------------------------------------
  // Compressed radii leave the Roche tip, stream and impact point readable on the chart.
  // The classic renderer uses these same three surface colors in display space.
  const donors={
    'Brown dwarf': {radius:.127,cells:-2.8,colors:['#391731','#a34037','#ef874b']},
    'Red dwarf':   {radius:.198,cells:3.3, colors:['#76141d','#f5532c','#ff9761']},
    'Orange dwarf':{radius:.238,cells:2.5, colors:['#a93d22','#ff984d','#ffc680']},
    Subgiant:      {radius:.266,cells:2.0, colors:['#b47134','#ffe59a','#fffce4']},
    'Red giant':   {radius:.303,windRadius:.355,cells:1.35,colors:['#791423','#ff6132','#ffce71']},
    'Orange giant':{windRadius:.292,cells:1.95,colors:['#913017','#ff993d','#fff0a1']},
    'Red clump':   {windRadius:.252,cells:2.35,colors:['#99381c','#ffc056','#fff4bd']},
    'Asymptotic giant':{windRadius:.412,cells:.92,colors:['#521123','#ee4719','#ffb04e']},
    'Mira variable':{windRadius:.396,cells:1.1,colors:['#5c0d29','#ef2840','#ff9c5e']},
  };
  for(const look of Object.values(donors)){
    const [ember,flame,flare]=look.colors.map(color=>[1,3,5].map(i=>(parseInt(color.slice(i,i+2),16)/255)**2));
    look.light={ember,flame,flare};
  }
  // One turn of the pair, and seconds since the latest eruption. A still picture shows a quiet moment.
  function novaClock(id,time,wind){
    const roll=tag=>random(id+'/nova/'+tag),period=48+44*roll('period');
    const rate=TAU/((wind?60:26)+12*roll('orbit')),spin=.55+roll('phase')*.5+time*rate;
    const burst=wind?0:(time+period*(.42+.3*roll('wait')))%period;
    return {spin,burst,launch:spin-burst*rate};
  }
  function nova(ctx,span,id,time=0,star={id,type:'Nova star'}){
    const source=Frontier.novaDonor(star),look=donors[source.type],wind=star.type==='Symbiotic binary';
    const clock=novaClock(id,time,wind);
    const pulse=source.type==='Mira variable'?Frontier.miraCycle(time):0;
    const starR=wind?look.windRadius*(1+.09*pulse):look.radius,stream=.48+starR*2.2;
    const wide=wind?.175:.318-.35*starR,offset=wind?.40:.21,orbit=wind?.47:.52;
    const light=pulse?{...look.light,flame:look.light.flame.map(c=>c*(1+.30*pulse))}:look.light;
    if(SpaceModels.ready){
      const shown=2.7*span*SpaceModels.pixelScale(ctx),width=Math.max(64,Math.min(1000,Math.ceil(shown/64)*64));
      const key=id+'/'+star.type+'/'+source.type;
      const entry=SpaceModels.sprite('world-nova',key,width,width,time,width<=192?.06:.020,
        {seed:random(id+'/gas')*24,...clock,...light,cells:look.cells,starR,stream,wide,offset,orbit,wind:Number(wind)});
      if(entry){
        ctx.drawImage(entry.image,-1.35*span,-1.35*span,2.7*span,2.7*span);
        return;
      }
    }
    // The classic picture: donor, disk, stream and dwarf, nearer parts last.
    const {spin,burst,launch}=clock,tilt=.36,cos=Math.cos(spin),sin=Math.sin(spin);
    const at=(a,s=0)=>[span*(a*cos-s*sin),-span*tilt*(a*sin+s*cos)];
    const [dx,dy]=at(-offset),[sx,sy]=at(orbit),[ember,flame,flare]=look.colors;
    const donor=()=>{
      const r=starR*span,angle=Math.atan2(dy-sy,dx-sx),reach=1.49*r*Math.hypot(dx-sx,dy-sy)/((orbit+offset)*span);
      glow(ctx,sx,sy,r*(wind?2.45:1.9),flame+'66');
      ctx.save();ctx.translate(sx,sy);ctx.rotate(angle);
      const body=ctx.createRadialGradient(r*.25,0,r*.05,0,0,r*1.25);
      body.addColorStop(0,flare);body.addColorStop(.5,flame);body.addColorStop(1,ember);
      if(wind)disc(ctx,0,0,r,body);
      else{
        ctx.fillStyle=body;ctx.beginPath();ctx.arc(0,0,r,.72,TAU-.72);
        ctx.quadraticCurveTo(r*1.05,-r*.32,Math.max(r,reach),0);ctx.quadraticCurveTo(r*1.05,r*.32,r*Math.cos(.72),r*Math.sin(.72));
        ctx.fill();
      }
      ctx.restore();
    };
    const disk=()=>{
      const rim=1.02,[hx,hy]=at(-offset+.93*wide*Math.cos(rim),.93*wide*Math.sin(rim));
      const [tx,ty]=at(orbit-starR*(wind?.86:1.46)),[cx,cy]=at(0,wind?.14:.048);
      const mx=(tx+hx)*.5+cx,my=(ty+hy)*.5+cy;
      if(wind){
        const flow=ctx.createLinearGradient(tx,ty,hx,hy);
        flow.addColorStop(0,flame+'20');flow.addColorStop(.7,'#dfa59360');flow.addColorStop(1,'#98e6ffcb');
        ctx.strokeStyle=flow;
        for(let i=-6;i<=6;i++){
          const spread=i*span*.021;
          ctx.lineWidth=Math.max(.7,span*.014);ctx.beginPath();
          ctx.moveTo(tx-spread*sin,ty-spread*cos);
          ctx.quadraticCurveTo(mx-spread*sin*.6,my-spread*cos*.6+.016*span*Math.sin(i+time*.6),hx,hy);ctx.stroke();
        }
      }else{
        const flow=ctx.createLinearGradient(tx,ty,hx,hy);
        flow.addColorStop(0,flare);flow.addColorStop(1,'#ffecce');
        ctx.strokeStyle=flow;ctx.lineWidth=Math.max(.7,span*.018*stream);ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(tx,ty);ctx.quadraticCurveTo(mx,my,hx,hy);ctx.stroke();
        const t=(time*.65)%1,k=1-t;
        glow(ctx,k*k*tx+2*k*t*mx+t*t*hx,k*k*ty+2*k*t*my+t*t*hy,span*.038,'#ffffffc0');
      }
      ctx.save();ctx.translate(dx,dy);ctx.scale(1,tilt);
      const gas=ctx.createRadialGradient(0,0,0,0,0,wide*span);
      gas.addColorStop(0,'#f4f9ff');gas.addColorStop(.22,wind?'#cfedff':'#ffe6bd');
      gas.addColorStop(.62,wind?'#5394ffe0':'#f08a45e0');gas.addColorStop(1,wind?'#2f6ade00':'#a83c1c00');
      disc(ctx,0,0,wide*span,gas);
      ctx.strokeStyle=wind?'#91cfff85':'#ffce9885';ctx.lineWidth=.006*span;
      for(let i=1;i<=5;i++){
        const start=i*5.7-time*(2.2-.26*i);
        ctx.beginPath();ctx.arc(0,0,wide*span*(.19+.15*i),start,start+4.4);ctx.stroke();
      }
      ctx.restore();
      glow(ctx,hx,hy,span*.07,'#ffdca8b0');
      glow(ctx,dx,dy,span*.13,'#dcecffc0');disc(ctx,dx,dy,Math.max(.8,span*.013),'#ffffff');
    };
    if(wind)for(const side of [-1,1]){
      ctx.save();ctx.translate(dx,dy+side*.36*span);ctx.scale(.56,1);
      glow(ctx,0,0,span*.44,'#4eafff61');ctx.restore();
    }
    if(sin>0){donor();disk();}else{disk();donor();}
    const flash=Math.min(1,burst/.9)*Math.exp(-burst/5);
    if(flash>.02){
      ctx.save();ctx.globalAlpha*=flash;
      glow(ctx,dx,dy,span*.9,'#eef2ffb0');ctx.restore();
    }
    const spread=span*(.05+1.32*(1-Math.exp(-burst/10))),fade=Math.exp(-burst/9)*Math.min(1,burst*2);
    if(fade>.02){
      ctx.save();ctx.globalAlpha*=fade*.7;ctx.strokeStyle='#ff9378';ctx.lineWidth=span*.03;
      ctx.beginPath();ctx.ellipse(-.21*span*Math.cos(launch),.21*span*tilt*Math.sin(launch),spread*.86,spread*1.11,0,0,TAU);ctx.stroke();ctx.restore();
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
    giant(q,f,values){
      const {belts,storms,zone,belt,deep,warm,pole,blush}=values,{asin,abs,hypot,min,max}=Math;
      // From the dark depths through brown and tan to high white cloud.
      const cloud=values.cloud??=Array.from({length:100},(_,i)=>{
        const t=-.4+i*.02;
        const c=mix(mix(mix(deep,belt,ramp(-.12,.34,t)),mix(belt,zone,.58),ramp(.32,.62,t)),zone.map(v=>v*.93),ramp(.54,.84,t));
        return mix(c,zone.map(v=>min(.94,v*1.12+.02)),ramp(.80,1.15,t));
      });
      let y=q[1],eye=null;
      for(let i=0;i<storms.length;i+=4){
        const [a,b,c,size]=storms.slice(i,i+4),R=abs(size),dx=q[0]-a,dy=q[1]-b,dz=q[2]-c;
        if(R<.001||dx*dx+dy*dy+dz*dz>R*R*60)continue;
        const flat=hypot(a,c),along=(dx*c-dz*a)/flat/1.65/R,up=(dy*flat-b*(dx*a+dz*c)/flat)/R,l=hypot(along,up);
        // The bands part round a storm and close again behind it.
        y-=up*R*(l>1?1/(l*l):1)*ramp(7.7,3.5,l);
        if(l<1.6)eye={i,size,l,turn:Math.atan2(up,along)};
      }
      const p=[q[0],y*5,q[2]],drift=f(p,1.7,3),streak=f([q[0],y*13,q[2]],4.5,4,3),curd=f([q[0],y*2.2,q[2]],15,3,6);
      const lat=asin(max(-1,min(1,y)))+.014*drift+.007*curd,soft=.006+.034*ramp(-.1,.45,drift);
      let [,tone,rough,heat]=belts;
      for(let i=4;i<belts.length&&belts[i]<lat+soft;i+=4){
        const k=ramp(belts[i]-soft,belts[i]+soft,lat);
        tone+=(belts[i+1]-tone)*k;rough+=(belts[i+2]-rough)*k;heat+=(belts[i+3]-heat)*k;
      }
      const lines=.6*f([3.1,lat*23,7.7],1,2)+.4*f([5.3,lat*61,1.9],1,1);
      tone+=.23*lines+(.24+.28*rough)*streak+(.06+.30*rough)*curd+.10*drift;
      const shade=t=>cloud[max(0,min(99,Math.round((t+.4)*50)))];
      let c=mix(shade(tone),warm.map(v=>v*(.8+.5*tone)),max(0,min(1,heat*(.5+1.1*streak)+.16*lines))*.58);
      c=mix(c,pole.map(v=>v*(.94+.46*curd+.36*streak)),ramp(.86,1.36,abs(lat)+.08*streak+.05*lines)*.8);
      if(eye){
        const {i,size,l,turn}=eye,arms=f([Math.cos(turn+3.4*(1-l))*(.7+l),Math.sin(turn+3.4*(1-l))*(.7+l),l*4+i],1.3,3,9);
        if(size<0)c=mix(c,deep,ramp(1.1,.35,l)*.62);
        else{
          const tint=i?mix(c,zone,.8):mix(zone.map(v=>v*.94),warm,blush),depth=i?.26:.2+.42*blush;
          c=mix(c,zone,Math.exp(-(((l-1.2)/.16)**2))*(i?.26:.6));
          c=mix(c,mix(deep,belt,.4),Math.exp(-(((l-1)/.08)**2))*.32);
          c=mix(c,tint.map(v=>v*(1+depth*arms)*(1-.55*depth*(1-l))),ramp(1.05,.84,l)*.93);
        }
      }
      return c.map(v=>255*min(1,max(0,v))**.4545);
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
    const {deep,pale}=plan('mist',key);
    return [hex(pale),hex(mix(deep,pale,.38)),hex(deep.map(v=>v*.6)),hex(mix(pale,[1,1,1],.35))];
  }
  // Fast spin flattens a gas giant by a few percent. The classic globe stays round.
  const squash=(type,key)=>type==='Gas giant'&&SpaceModels.ready?plan('giant',key).squash:0;
  const hex=c=>'#'+c.map(v=>Math.round(255*Math.min(1,Math.max(0,v))**.4545).toString(16).padStart(2,'0')).join('');
  // The clouds of a gas giant for other scenes: light, middle, dark and highlight.
  function clouds(key){
    const {zone,belt,deep,warm}=plan('giant',key);
    return [hex(zone),hex(belt),hex(deep),hex(mix(zone,warm,.35))];
  }
  // Most systems have a gas giant, so its shader is made ready before the first one comes into view.
  addEventListener('load',()=>setTimeout(()=>{
    if(SpaceModels.ready)SpaceModels.render('world-giant',Object.assign(document.createElement('canvas'),{width:1,height:1}),
      {...plan('giant','first'),time:0,pose:[0,0,0],sun:[0,0,1],reach:1});
  },1500),{once:true});
  return {picture:globePicture,squash,clouds,shells,ejecta,starFraming,nova,map,sky,has:type=>Object.hasOwn(looks,type)};
})();
