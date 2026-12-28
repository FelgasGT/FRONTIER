'use strict';

// Photographic models of magnetars, comets, wreckage, belts and black holes.
// Magnetars are drawn on the 2D canvas. The rest are ray traced in small shaders of
// their own, compiled on first use, and fall back to the classic art without WebGL 2.
const SpaceModels=(()=>{
  const TAU=Math.PI*2;
  const random=tag=>Frontier.random(tag);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=v=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const pixelScale=ctx=>{const m=ctx.getTransform();return Math.hypot(m.a,m.b)||1;};
  function remember(cache,key,value,limit){
    cache.delete(key);
    cache.set(key,value);
    if(cache.size>limit)cache.delete(cache.keys().next().value);
    return value;
  }

  // ---- Magnetars ----------------------------------------------------------
  // Each coronal ring is a twisted bundle of plasma threads with both feet on
  // the crust. Shear winds it up until it snaps, flares and starts again.
  const magnetars=new Map();
  const ringHeights=[6.6,5.3,4.4,3.5,2.8,2.2,1.75,1.4,1.1,.9,.72,.58,.48,.40];
  function magnetarField(id){
    const known=magnetars.get(id);
    if(known)return known;
    const roll=tag=>random(id+'/corona/'+tag);
    const rings=ringHeights.map((height,i)=>{
      const large=i<5;
      const lon=i*2.39996+roll(i+'/longitude')*.8;
      const lat=large?(roll(i+'/latitude')-.5)*.62:(i%2?1:-1)*(.22+roll(i+'/latitude')*.72);
      const mid=[Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon)];
      const east=unit([-mid[2],0,mid[0]]),north=cross(mid,east);
      // Tall arches follow the star's dipole. Low ones lie across it at any angle.
      const lean=large?Math.PI/2+(roll(i+'/lean')-.5)*.85:roll(i+'/lean')*Math.PI;
      const along=[0,1,2].map(k=>east[k]*Math.cos(lean)+north[k]*Math.sin(lean));
      return {height:height*(.9+roll(i+'/height')*.18),mid,along,side:cross(mid,along),
        half:Math.atan(height*.95)*.9,width:.05+.05*height**.8,
        period:15+roll(i+'/period')*23,phase:roll(i+'/phase'),handed:roll(i+'/handed')<.5?-1:1};
    });
    const patches=Array.from({length:22},(_,i)=>{
      const y=1-2*(i+.5)/22,c=Math.sqrt(1-y*y),lon=i*2.39996+roll('patch'+i)*1.4;
      return {p:[c*Math.cos(lon),y,c*Math.sin(lon)],size:.13+.34*roll('patch-size'+i)**1.6,depth:.16+.42*roll('patch-depth'+i)};
    });
    return remember(magnetars,id,{rings,patches,spin:TAU/(2+8*roll('spin')),lean:.16+roll('axis')*.26,
      roll:(roll('roll')-.5)*.7},24);
  }
  function magnetar(ctx,span,time,phase,palette,id){
    const field=magnetarField(id);
    const R=span*.112,px=1/pixelScale(ctx),shown=R/px;
    const strands=shown>26?10:shown>12?7:5,steps=shown>26?36:24;
    const a=phase+time*field.spin,ca=Math.cos(a),sa=Math.sin(a);
    const cl=Math.cos(field.lean),sl=Math.sin(field.lean),cr=Math.cos(field.roll),sr=Math.sin(field.roll);
    // Spin about the star's own axis, then lean it towards the viewer.
    const place=v=>{
      const x=v[0]*ca+v[2]*sa,z=v[2]*ca-v[0]*sa;
      const y=v[1]*cl-z*sl,d=v[1]*sl+z*cl;
      return [x*cr-y*sr,x*sr+y*cr,d];
    };
    let flash=0;
    const feet=[];
    const bundles=field.rings.map((ring,index)=>{
      const cycle=(time/ring.period+ring.phase)%1,snap=.84;
      const since=(cycle-snap)*ring.period;
      const strain=cycle<snap?cycle/snap:Math.exp(-since*2.2);
      const flare=cycle<snap?0:Math.min(1,since*9)*Math.exp(-since*1.15);
      flash=Math.max(flash,flare*(.35+.65*Math.min(1,ring.height/4)));
      const mid=place(ring.mid),along=place(ring.along),side=place(ring.side);
      const height=ring.height*(1+.16*strain+.2*flare);
      const twist=(.2+1.5*strain)*ring.handed,shear=.34*strain*ring.handed*height;
      const paths={back:[new Path2D(),new Path2D(),new Path2D()],front:[new Path2D(),new Path2D(),new Path2D()]};
      for(let k=0;k<strands;k++){
        // An arcade: neighbouring threads differ in height and stand side by side.
        const turn=k*2.39996,reach=Math.sqrt((k+.5)/strands);
        const group=k%3,tall=height*(.80+.40*((k*.618+index*.37)%1));
        const fan=(((k*.382+index*.21)%1)-.5)*ring.width*4.2;
        const half=ring.half*(.90+.20*((k*.724)%1));
        let pen=null;
        for(let j=0;j<=steps;j++){
          // Bunch samples towards the feet, where the arch bends fastest.
          const s=j/steps*2-1,u=s*(1.35-.35*s*s);
          const rise=Math.max(0,1-u*u);
          const angle=half*u,c=Math.cos(angle),d=Math.sin(angle);
          const r=1+tall*rise**.92;
          const tube=ring.width*reach*(.16+.85*rise)*(1+.5*flare);
          const wind=turn+twist*u*Math.PI*.5+.16*Math.sin(u*7+k*1.7+time*.6);
          const lift=r+tube*Math.sin(wind);
          const slip=tube*Math.cos(wind)+fan*(.42+.75*rise)+shear*Math.sin(Math.PI*u)*.5;
          const x=lift*(c*mid[0]+d*along[0])+slip*side[0];
          const y=lift*(c*mid[1]+d*along[1])+slip*side[1];
          const z=lift*(c*mid[2]+d*along[2])+slip*side[2];
          if(z<0&&x*x+y*y<.985){pen=null;continue;}
          const next=z<0?'back':'front',path=paths[next][group];
          if(pen&&pen.layer!==next)path.moveTo(pen.x*R,pen.y*R);
          if(!pen)path.moveTo(x*R,y*R);else path.lineTo(x*R,y*R);
          pen={layer:next,x,y};
        }
      }
      for(const end of [-1,1]){
        const c=Math.cos(ring.half),d=end*Math.sin(ring.half);
        feet.push({p:[0,1,2].map(k=>c*mid[k]+d*along[k]),size:.13+.045*Math.min(3,ring.height),flare});
      }
      return {ring,index,paths,flare,strain};
    });
    const {core,jet,tail}=palette;
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    const aura=ctx.createRadialGradient(0,0,R*.8,0,0,R*(4.6+flash*2));
    aura.addColorStop(0,jet+'70');aura.addColorStop(.16,jet+'38');aura.addColorStop(.45,tail+'14');aura.addColorStop(1,tail+'00');
    ctx.globalAlpha=.8+.2*flash;
    disc(ctx,0,0,R*(4.6+flash*2),aura);
    // Threads are brightest at the feet and thin out towards the top of the arch.
    const light=ctx.createRadialGradient(0,0,R*.96,0,0,R*8.6);
    light.addColorStop(0,'#ffffff');light.addColorStop(.035,core+'d8');light.addColorStop(.12,jet+'c4');
    light.addColorStop(.34,jet+'a8');light.addColorStop(.66,jet+'88');light.addColorStop(1,tail+'70');
    const thread=Math.max(.42*px,R*.017);
    const strokeLayer=(layer,depth)=>{
      ctx.strokeStyle=light;
      ctx.lineCap='round';
      ctx.lineJoin='round';
      for(const {ring,index,paths,flare} of bundles){
        const [one,two,three]=paths[layer];
        const lit=depth*(.62+.38*Math.sin(index*2.1+time*.37)**2)*(1+1.9*flare);
        // Diffuse plasma between the threads.
        ctx.lineWidth=Math.max(1.6*px,R*ring.width*.8);
        ctx.globalAlpha=Math.min(1,.045*lit);
        ctx.stroke(one);ctx.stroke(two);
        ctx.lineWidth=thread*2.3;ctx.globalAlpha=Math.min(1,.12*lit);
        ctx.stroke(three);ctx.stroke(one);
        ctx.lineWidth=thread;ctx.globalAlpha=Math.min(1,.52*lit);
        ctx.stroke(one);ctx.stroke(two);ctx.stroke(three);
        // Knots of gas run along the threads from foot to foot.
        const gap=R*(.75+ring.height*.55);
        ctx.setLineDash([R*.10,gap,R*.34,gap*1.6]);
        ctx.lineDashOffset=-(time*R*(1.5+ring.height*.55)+index*7.3*R)*ring.handed;
        ctx.lineWidth=thread*2.1;ctx.globalAlpha=Math.min(1,.42*lit);
        ctx.stroke(two);
        ctx.lineDashOffset-=gap*.9;
        ctx.lineWidth=thread*1.4;ctx.globalAlpha=Math.min(1,.55*lit);
        ctx.stroke(three);
        ctx.setLineDash([]);
      }
    };
    strokeLayer('back',.62);
    ctx.globalCompositeOperation='source-over';
    ctx.globalAlpha=1;
    const mixed='#'+[1,3,5].map(i=>Math.round((parseInt(core.slice(i,i+2),16)+parseInt(jet.slice(i,i+2),16))/2).toString(16).padStart(2,'0')).join('');
    const crust=ctx.createRadialGradient(0,0,0,0,0,R);
    crust.addColorStop(0,'#ffffff');crust.addColorStop(.14,'#ffffff');crust.addColorStop(.52,core);crust.addColorStop(.82,mixed);crust.addColorStop(1,jet);
    disc(ctx,0,0,R,crust);
    ctx.save();
    ctx.beginPath();ctx.arc(0,0,R,0,TAU);ctx.clip();
    // Slightly cooler crust between the fields shows the star turning.
    if(shown>12){
      ctx.globalCompositeOperation='multiply';
      for(const patch of field.patches){
        const p=place(patch.p);
        if(p[2]<=.05)continue;
        ctx.save();
        ctx.translate(p[0]*R,p[1]*R);
        ctx.rotate(Math.atan2(p[1],p[0]));
        ctx.scale(Math.max(.1,p[2]),1);
        const spread=R*patch.size,shade=ctx.createRadialGradient(0,0,0,0,0,spread);
        shade.addColorStop(0,jet);shade.addColorStop(.5,jet+'90');shade.addColorStop(1,jet+'00');
        ctx.globalAlpha=patch.depth*Math.min(1,p[2]*2.2);
        disc(ctx,0,0,spread,shade);
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation='lighter';
    for(const {p,size,flare} of feet){
      if(p[2]<=.03)continue;
      ctx.save();
      ctx.translate(p[0]*R,p[1]*R);
      ctx.rotate(Math.atan2(p[1],p[0]));
      ctx.scale(Math.max(.12,p[2]),1);
      const spread=R*(size+.4*flare);
      const spot=ctx.createRadialGradient(0,0,0,0,0,spread);
      spot.addColorStop(0,'#ffffff');spot.addColorStop(.28,'#ffffffa0');spot.addColorStop(1,core+'00');
      ctx.globalAlpha=Math.min(1,.6+flare);
      disc(ctx,0,0,spread,spot);
      ctx.restore();
    }
    if(flash>.01){ctx.globalAlpha=flash*.45;disc(ctx,0,0,R,'#ffffff');}
    ctx.restore();
    ctx.globalCompositeOperation='lighter';
    // Overexposed limb, as a camera would record it.
    const bloom=ctx.createRadialGradient(0,0,R*.7,0,0,R*(1.55+.7*flash));
    bloom.addColorStop(0,'#ffffff00');bloom.addColorStop(.33,core+'70');bloom.addColorStop(.52,jet+'3c');bloom.addColorStop(1,jet+'00');
    ctx.globalAlpha=.8;
    disc(ctx,0,0,R*(1.55+.7*flash),bloom);
    strokeLayer('front',1);
    ctx.restore();
  }

  // ---- Shared shader device -----------------------------------------------
  const head=`#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D field;
uniform vec2 size;
uniform float time,seed;
uniform vec3 sun;
out vec4 frag;
float sq(float x){return x*x;}
float n3(vec3 p){
  vec3 f=fract(p);
  return textureLod(field,(floor(p)+f*f*(3.-2.*f)+.5)/64.,0.).r*2.-1.;
}
const mat3 turn=mat3(.00,.8,.60,-.80,.36,-.48,-.60,-.48,.64);
float fb(vec3 p,int octaves){
  float n=0.,a=.6;
  for(int j=0;j<octaves;j++){n+=a*n3(p);p=turn*p*2.07+11.3;a*=.53;}
  return n;
}
float hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
vec3 hash3(vec3 p){return vec3(hash(p),hash(p+17.3),hash(p+41.9));}
mat3 axisTurn(vec3 a,float t){
  float c=cos(t),s=sin(t),o=1.-c;
  return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.z*a.x-a.y*s,o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s,
    o*a.z*a.x+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c);
}
float grain(){return (hash(vec3(gl_FragCoord.xy,7.))-.5)/160.;}
`;
  // Plain noise: broader and softer than fb.
  const soft=`
float raw(vec3 p){return textureLod(field,p/64.,0.).r*2.-1.;}
float layers(vec3 p,int o){float a=.5,s=0.;for(int i=0;i<o;i++){s+=a*raw(p);p=p*2.03+vec3(7.1,3.7,5.3);a*=.5;}return s;}
`;
  const gasDisk=soft+`
uniform vec3 mid,edge;       // main glow, and the cooler gas outside
uniform vec4 look;           // tilt, half width of the view, inner and outer edge of the disk
uniform float flares,expose,front,bloom;
const float TAU=6.2831853;
// Dull red, then the main glow, then white as the gas gets hotter.
vec3 heat(float t){
  vec3 red=edge*vec3(.55,.42,.40);
  vec3 c=mix(red*.35,red,smoothstep(.0,.22,t));
  c=mix(c,mid,smoothstep(.16,.52,t));
  c=mix(c,vec3(1.,.97,.93),smoothstep(.50,.95,t));
  return mix(c,vec3(.80,.90,1.10),smoothstep(1.0,1.7,t)*.75);
}
// Gas sheared by its orbit. Two copies cross-fade so the pattern never winds up.
float clumps(float r,float a,float w,float s,int o){
  float sum=0.;
  for(int k=0;k<2;k++){
    float life=14.,ph=fract(time/life+float(k)*.5+s*.13),age=(ph-.5)*life;
    float turn=a-w*age+2.2*log(r);
    vec2 d=vec2(cos(turn),sin(turn));
    float l=log(r)*5.2+s+float(k)*9.7;
    sum+=(1.-abs(ph*2.-1.))*(layers(vec3(d*2.1,l*1.1),o)*.95+layers(vec3(d*6.5+3.,l*4.6),o)*.62
      +layers(vec3(d*11.+8.,l*13.),3)*.40);
  }
  return sum;
}
// The disk where a path crosses it: light, and how much it hides.
vec4 gas(vec3 p,vec3 v,float rs,float inner,float outer,float s,int o){
  float r=length(p.xz)/rs;
  if(r<inner*.72||r>outer*1.25)return vec4(0.);
  float a=atan(p.z,p.x),w=1.35*pow(inner/r,1.5);
  float g=clumps(r,a,w,s,o);
  float body=smoothstep(inner*.80,inner*1.10,r+.10*g)*smoothstep(outer*1.12,outer*.42,r-outer*.20*g);
  if(body<.003)return vec4(0.);
  // Approaching gas is brighter and bluer, receding gas dimmer and redder.
  float beta=min(.62,sqrt(.5/max(.6,r-1.)));
  vec3 flow=normalize(vec3(-p.z,0.,p.x));
  float shift=sqrt(1.-beta*beta)/(1.+beta*dot(flow,normalize(v)))*sqrt(max(.05,1.-1./r));
  float t=pow(inner/r,.75)*pow(max(0.,1.-.72*sqrt(inner*.80/r)),.25)*1.42;
  float clump=clamp(.52+1.35*g,.03,2.6);
  // Flares orbit with the gas and are drawn out into arcs.
  float spots=0.;
  for(float i=0.;i<flares;i++){
    vec3 key=vec3(i,s,5.);
    float hr=inner*(1.15+1.9*sq(hash(key))),hw=1.35*pow(inner/hr,1.5);
    float da=mod(a-hash(key+3.)*TAU-hw*time+3.14159,TAU)-3.14159;
    float beat=.55+.45*sin(time*(.35+.4*hash(key+7.))+hash(key+11.)*TAU);
    spots+=beat*exp(-sq((r-hr-.04*da*hr)/(.085*hr)))*(da>0.?exp(-sq(da/.09)):exp(da*1.55));
  }
  float warmth=t*mix(1.,shift,.95)*(.90+.18*g);
  float power=pow(max(.02,t),2.7)*pow(shift,3.0)*(.18+clump*1.05+spots*2.6);
  vec3 c=heat(warmth*.95+.10*spots)*power*9.;
  float cover=clamp(body*(.42+.85*clump)*mix(1.,.55,smoothstep(outer*.35,outer,r)),0.,.985);
  return vec4(c*body,cover);
}
// Film-like brightness: only the very hottest gas goes white.
void show(vec3 light,float cover){
  light*=expose;
  float l=max(light.r,max(light.g,light.b)),m=pow(l/(l+1.15),.92);
  vec3 c=pow(mix(light*(m/max(l,1e-4)),vec3(m)*vec3(.97,.98,1.),.82*smoothstep(1.8,26.,l)),vec3(.86));
  if(bloom>.5){c=max(vec3(0.),1.28*c-.3);cover=0.;}
  vec2 rim=abs(gl_FragCoord.xy/size*2.-1.);
  float fade=smoothstep(1.,.72,rim.y)*smoothstep(1.,.93,rim.x);
  c=clamp(c+grain()*step(.004,l),0.,1.);
  frag=vec4(c,clamp(max(cover,max(c.r,max(c.g,c.b))),0.,1.))*fade;
}
`;
  const shaders={
    // Coma and both tails. The Sun lies towards -x, the head at the origin.
    tail:`
uniform float vigor;
void main(){
  vec2 p=(gl_FragCoord.xy/size)*vec2(16.,8.)-vec2(2.4,4.);
  float x=p.x/mix(.42,1.,vigor),y=p.y;
  float rho=length(vec2(p.x>0.?p.x*.60:p.x*1.22,y));
  float swirl=fb(vec3(p*1.1-vec2(time*.10,0.),seed),4);
  // Gas thins out as one over the distance, then ends in a soft edge.
  float gas=.20/(rho+.10)*exp(-rho*.92)*(1.+.34*swirl);
  float dustCore=.095/(rho*rho*2.2+.05)*exp(-rho*1.7);
  vec3 c=gas*mix(vec3(.55,1.,.74),vec3(.17,.76,.62),smoothstep(.15,1.7,rho))*1.35;
  c+=dustCore*vec3(1.,.93,.78);
  float down=max(0.,x);
  // Ion tail: thin, straight and blue, combed into rays with drifting knots.
  float kink=.055*down*n3(vec3(x*.42-time*.16,2.7,seed));
  float w=.20+.052*down;
  float v=(y+kink)/w;
  float comb=fb(vec3(v*2.4,x*.17-time*.10,seed+5.),4);
  float rays=pow(clamp(1.-abs(comb)*1.9,0.,1.),3.);
  float fine=pow(clamp(1.-abs(n3(vec3(v*7.5+comb*2.,x*.25-time*.16,seed+9.))),0.,1.),5.);
  float knots=.62+.75*fb(vec3(x*.95-time*.42,v*.7,seed+13.),3);
  float ion=exp(-sq(v)*.62)*(.22+.95*rays+.42*fine)*max(.12,knots);
  ion*=smoothstep(-.15,1.0,x)*exp(-down*.115)*(1.-smoothstep(5.5,13.,x));
  c+=vec3(.27,.54,1.)*ion*1.05;
  // Dust tail: a broad fan that falls behind the orbit, sharper on its leading edge.
  float bend=.031*pow(down,1.72);
  float fan=.30+.235*down;
  float d=(y-bend)/fan;
  float body=d>0.?exp(-sq(d)*.95):exp(-sq(d)*2.6);
  float slope=(y-.012*down*down)/(down+1.3);
  float striae=fb(vec3(slope*15.,x*.13,seed+21.),4);
  float mist=fb(vec3(p*.55-vec2(time*.035,0.),seed+27.),4);
  float dust=body*(.72+.34*striae+.32*mist)*smoothstep(-.35,1.25,x)*exp(-down*.185)*(1.-smoothstep(4.5,12.8,x));
  c+=mix(vec3(1.,.90,.70),vec3(.95,.70,.46),smoothstep(0.,9.,x))*max(0.,dust)*.86;
  c*=vigor*(1.-smoothstep(3.1,3.95,abs(y)))*smoothstep(-2.4,-1.5,p.x);
  c=1.-exp(-c*1.5);
  c=max(vec3(0.),c+grain()*step(.004,c.g+c.b));
  frag=vec4(c,max(c.r,max(c.g,c.b)));
}`,
    // The nucleus: a dark contact binary with vents that fire on the day side.
    nucleus:`
uniform float vigor,expose;
uniform vec4 lobes;
mat3 body;
float ball(vec3 p,vec3 r){float k=length(p/r);return k*(k-1.)/length(p/(r*r));}
float shape(vec3 q){
  float a=ball(q-vec3(-.42,-.02,.0),vec3(.60,.52,.55)*lobes.x);
  float b=ball(q-vec3(.40+.14*lobes.z,.10*lobes.w,.03),vec3(.47,.43,.41)*lobes.y);
  float k=.13,h=clamp(.5+.5*(b-a)/k,0.,1.);
  return mix(b,a,h)-k*h*(1.-h);
}
float map(vec3 q){
  float d=shape(q);
  if(d>.35)return d-.16;
  vec3 s=q+seed;
  d+=.115*n3(s*2.1)+.062*n3(s*4.3+3.);
  // Flat-floored pits and collapsed cliffs.
  for(int i=0;i<6;i++){
    vec3 c=normalize(hash3(vec3(float(i)*3.1+seed,2.,5.))*2.-1.)*vec3(.86,.55,.56);
    float r=.13+.13*hash(vec3(float(i),seed,9.));
    float hole=r-length(q-c),k=.05,h=clamp(.5+.5*(hole-d)/k,0.,1.);
    d=mix(d,hole,h)+k*h*(1.-h);
  }
  d+=.026*n3(s*10.)+.013*n3(s*23.)+.007*n3(s*49.);
  return d;
}
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*8.;
  vec3 axis=normalize(vec3(.35+.3*sin(seed),.9,.25*cos(seed*2.)));
  body=axisTurn(axis,-time*.16-seed);
  mat3 back=transpose(body);
  vec3 c=vec3(0.);
  float solid=0.,cover=0.;
  float reach=length(p);
  if(reach<1.5){
    vec3 o=vec3(p,1.5),q;
    float t=0.,d=1.;
    for(int i=0;i<72;i++){
      q=body*vec3(o.xy,o.z-t);
      d=map(q);
      if(d<.0025||t>3.)break;
      t+=d*.72;
    }
    if(d<.02&&t<3.){
      vec2 e=vec2(.0065,-.0065);
      vec3 n=normalize(e.xyy*map(q+e.xyy)+e.yyx*map(q+e.yyx)+e.yxy*map(q+e.yxy)+e.xxx*map(q+e.xxx));
      vec3 l=body*sun;
      float day=max(0.,dot(n,l)),shadow=1.;
      if(day>0.){
        float s=.03;
        for(int i=0;i<26;i++){
          float g=map(q+n*.012+l*s);
          shadow=min(shadow,g*26./s*.12+.02);
          s+=clamp(g*.8,.018,.11);
          if(shadow<.01||s>1.6)break;
        }
        shadow=clamp(shadow,0.,1.);
      }
      float hollow=clamp(.35+6.*map(q+n*.10),0.,1.)*clamp(.4+3.5*map(q+n*.22),0.,1.);
      vec3 s=q+seed;
      float tone=fb(s*3.4,4);
      vec3 rock=mix(vec3(.070,.066,.063),vec3(.150,.141,.131),clamp(.5+tone,0.,1.));
      // Fine dust settles in the neck. A little fresh ice shows in broken ground.
      rock=mix(rock,vec3(.180,.169,.156),.6*smoothstep(.25,.0,abs(q.x-.05))*smoothstep(.2,.8,hollow));
      float ice=smoothstep(.52,.70,fb(s*8.5,4)+.15*n3(s*31.));
      rock=mix(rock,vec3(.44,.50,.55),ice*.6);
      float view=max(.05,dot(n,body[2]));
      float lunar=day/(day+view)*1.75*smoothstep(0.,.10,day);
      vec3 lit=rock*(lunar*shadow*vec3(2.5,2.42,2.28)+hollow*(.055+.16*vigor*vec3(.55,1.,.82)));
      float rim=smoothstep(.02,.0025,d);
      c=lit*expose;solid=rim;
    }
  }
  c*=solid;
  // Narrow jets of gas and dust, leaning away from the Sun as they rise.
  vec3 spray=vec3(0.);
  for(int i=0;i<7;i++){
    float f=float(i);
    vec3 v=normalize(hash3(vec3(f*7.7+seed,3.,1.))*2.-1.);
    vec3 dir=back*v,from=back*(v*vec3(.80,.50,.52));
    float lit=smoothstep(-.05,.55,dot(dir,sun));
    if(lit<=0.)continue;
    float flat2=length(dir.xy);
    vec2 u=dir.xy/max(.05,flat2),rel=p-from.xy;
    float run=dot(rel,u);
    rel.x-=.055*max(0.,run)*run;
    run=dot(rel,u);
    float off=dot(rel,vec2(-u.y,u.x));
    float wide=.045+.135*max(0.,run);
    float wisp=.62+.75*fb(vec3(off/wide*1.4,run*1.9-time*.75,f*9.+seed),3);
    float jet=exp(-sq(off/wide))*smoothstep(.0,.16,run)*exp(-run*.92)*max(.05,wisp)*lit*(.35+.65*flat2);
    if(dir.z<0.)jet*=1.-solid;
    spray+=jet*mix(vec3(1.,.95,.84),vec3(.62,1.,.86),smoothstep(.3,2.4,run))*(.5+.5*hash(vec3(f,seed,2.)));
  }
  // The coma in front of the rock.
  float veil=(.34*exp(-reach*.80)+.26*exp(-sq(reach*.95)))*(1.+.42*fb(vec3(p*1.3-vec2(time*.12,0.),seed+3.),3));
  vec3 fog=spray*1.25+veil*mix(vec3(1.,1.,.90),vec3(.52,1.,.76),smoothstep(.2,1.9,reach));
  fog*=vigor*(1.-smoothstep(2.6,3.9,reach));
  // Let the bright coma behind glow through, so the rock sinks into it.
  float ghost=solid*(1.-.46*vigor);
  c=c*(1.-.34*vigor)+(1.-exp(-fog*1.35));
  float a=max(ghost,max(c.r,max(c.g,c.b)));
  frag=vec4(c,clamp(a,0.,1.));
}`,
    // Wreckage is ray traced offline. Its colour, surface direction and depth are
    // baked into one picture, and lit here from wherever the star stands.
    wreck:`
uniform sampler2D atlas;
uniform vec3 set;   // cosine and sine of the field's angle, and its mirroring
uniform float near;
vec2 level(vec2 p){return vec2((set.x*p.x+set.y*p.y)*set.z,set.x*p.y-set.y*p.x);}
vec4 sheet(vec2 q,vec2 corner){
  vec2 at=vec2(.5+q.x/4.1,.5-q.y/2.5625);
  if(at.x<.002||at.y<.002||at.x>.998||at.y>.998)return vec4(0.);
  return texture(atlas,(at+corner)*.5);
}
float deep(vec2 q){return sheet(q,vec2(1.)).r*1.6-.8;}
vec3 shade(vec3 n,vec3 paint,float gloss,float shadow){
  float day=max(0.,dot(n,sun));
  float spec=pow(max(0.,dot(n,normalize(sun+vec3(0.,0.,1.)))),46.)*gloss*step(.0001,day);
  float edge=pow(1.-n.z,2.2)*max(0.,-sun.z)*(.55+1.6*max(0.,dot(n.xy,normalize(sun.xy+vec2(1e-4)))));
  return (paint*(day*3.1+edge)+spec)*shadow*vec3(1.,.965,.91)+paint*vec3(.105,.122,.155);
}
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*vec2(4.1,2.5625),q=level(p);
  vec4 map=sheet(q,vec2(0.));
  vec3 c=vec3(0.);
  float a=map.a,z=-.8;
  if(a>.004){
    vec3 paint=map.rgb/a;paint*=paint;
    vec2 face=vec2(sheet(q,vec2(1.,0.)).r,sheet(q,vec2(0.,1.)).r)*2.-1.;
    face.x*=set.z;
    vec3 n=vec3(set.x*face.x-set.y*face.y,set.y*face.x+set.x*face.y,0.);
    n.z=sqrt(max(.0015,1.-dot(n.xy,n.xy)));
    n=normalize(n);
    z=deep(q);
    float dark=0.;
    if(dot(n,sun)>0.){
      vec2 ray=level(sun.xy);
      // The depth picture has 256 steps, so ignore anything finer than a few of them.
      float t=.016,step1=.0085;
      for(int i=0;i<34;i++){
        float other=deep(q+ray*t),here=z+sun.z*t+.018+.05*t;
        dark=max(dark,smoothstep(0.,.030,other-here)*step(other,here+.30+t*.5));
        t+=step1;step1*=1.07;
      }
    }
    float metal=smoothstep(.10,.32,paint.r-paint.b);
    c=shade(n,paint,.30+1.3*metal,1.-dark);
  }
  // Frozen vapour and dust, brightest when the star stands behind it.
  float wisps=fb(vec3(q*vec2(1.5,3.1)+vec2(time*.006,0.),seed+4.),5);
  float fog=exp(-sq(q.x/1.08)-sq(q.y/.40))*clamp(.40+1.05*wisps,0.,1.5);
  float scatter=.40+2.6*pow(max(0.,-sun.z),1.4)+.30*pow(max(0.,sun.z),2.);
  vec3 haze=mix(vec3(.40,.50,.66),vec3(.88,.79,.66),clamp(.5+.8*wisps,0.,1.))*fog*scatter*max(.25,1.+.7*dot(p,sun.xy))*.10;
  c=c*a+haze*mix(1.,mix(.9,.15,smoothstep(-.8,.5,z)),a);
  a=max(a,max(haze.r,max(haze.g,haze.b)));
  // Pieces that drift past the camera are out of focus.
  if(near>0.)for(int i=0;i<3;i++){
    vec3 key=vec3(float(i),seed,61.),h=hash3(key);
    float run=fract(h.x+time*(.0045+.004*h.y)*(h.z<.5?-1.:1.));
    vec2 at=vec2(run*4.6-2.3,(i==1?-1.:1.)*(.36+.38*h.y));
    at=vec2(set.x*at.x-set.y*at.y,set.y*at.x+set.x*at.y);
    mat3 M=axisTurn(normalize(hash3(key+9.)*2.-1.),hash(key+3.)*6.283+time*(.10+.12*h.x));
    vec3 N=M[2].z>0.?M[2]:-M[2],rel=vec3(p-at,0.);
    rel.z=-dot(N.xy,rel.xy)/max(.22,N.z);
    vec2 u=vec2(dot(rel,M[0]),dot(rel,M[1]))/(.060+.060*hash(key+6.));
    float m=max(abs(u.x)+.35*n3(vec3(u*1.1,3.+h.x*9.)),abs(u.y)*(1.4+1.5*h.x)+.3*n3(vec3(u*1.3,h.y*9.)));
    float soft=smoothstep(1.7,.25,m)*.62*near;
    c=mix(c,shade(N,vec3(.13,.135,.14),.10,1.),soft);a=max(a,soft);
  }
  c=pow(1.-exp(-c*1.25),vec3(.90))+grain()*step(.004,a);
  frag=vec4(clamp(c,0.,1.),clamp(max(a,max(c.r,max(c.g,c.b))),0.,1.));
}`,
    // Black holes. Lengths are in hole radii and the disk lies in the plane y=0.
    hole:gasDisk+`
uniform sampler2D paths;   // inverse distance and its slope along each light path
uniform float brink;       // paths that aim closer than this fall in
const float PI=3.14159265;
vec2 path(float rho,float turn){
  float d=rho-brink;
  float row=d<0.?.25-.25*pow(-d/brink,1./3.):.25+.75*pow(d/(30.-brink),1./3.);
  return textureLod(paths,(vec2(turn/(3.*PI),row)*vec2(255.,383.)+.5)/vec2(256.,384.),0.).rg;
}
void main(){
  vec2 at=(gl_FragCoord.xy/size-.5)*2.*look.y*vec2(1.,size.y/size.x);
  float rho=max(length(at),.02),pix=2.*look.y/size.x,d=rho-brink;
  float ce=cos(look.x),se=sin(look.x);
  vec3 toUs=vec3(0.,se,ce),aim=vec3(at.x,ce*at.y,-se*at.y)/rho;
  float first=atan(-se,aim.y)+PI,clear=1.;
  vec3 light=vec3(0.);
  // A path can meet the disk several times: in front, behind, and again after circling the hole.
  for(int k=0;k<3;k++){
    float turn=first+float(k)*PI;
    vec2 u=path(rho,turn);
    if(u.x>.95||u.x<.02)break;
    vec3 out1=cos(turn)*toUs+sin(turn)*aim,round=cos(turn)*aim-sin(turn)*toUs;
    vec3 p=out1/u.x,v=normalize(round-out1*(u.y/u.x));
    // On a flight into the disk its near side opens up ahead of the ship.
    float seen=k==0?mix(1.,front,smoothstep(0.,.5,out1.z)):1.;
    vec4 g=gas(p,v,1.,look.z,look.w,seed,k==0?5:4)*seen;
    // Thin hot gas glows just above and below the disk.
    float r=1./u.x,tall=(.055*r+.05)*1.77/max(.10,abs(v.y));
    vec3 mist=heat(.75*pow(look.z/r,.75))*smoothstep(look.y*1.1,look.z,r)*smoothstep(look.z*.55,look.z*1.2,r)
      *tall*.030*pow(look.z/max(r,look.z),1.4)*seen;
    light+=clear*(g.rgb+mist*(1.-.5*g.a));
    clear*=1.-g.a;
    if(clear<.01)break;
  }
  float open=smoothstep(-.5*pix,.5*pix,d);
  // Light that circled the hole: a thin, uneven ring.
  float thin=max(.012,.9*pix);
  float ring=.75*.012/thin*exp(-sq((d-.008)/thin))+.28*exp(-sq((sqrt(max(d,0.)/1.15)-.16)/.20));
  float turn=atan(at.y,at.x);
  float uneven=.35+1.25*sq(.5+.5*cos(turn))+.35*raw(vec3(cos(turn)*3.,sin(turn)*3.,time*.25+seed));
  light+=clear*open*heat(.92)*ring*max(.06,uneven)*1.5;
  show(light,1.-clear*open);
}`,
    // Two holes bend light together, so every path has to be followed step by step.
    pair:gasDisk+`
uniform vec4 pair;   // where the first hole is, and the sizes of both
vec3 bend(vec3 q,vec3 v,float rs){vec3 w=cross(q,v);float r2=dot(q,q);return -1.5*rs*dot(w,w)*q/(r2*r2*sqrt(r2));}
void main(){
  vec2 at=(gl_FragCoord.xy/size-.5)*2.*look.y*vec2(1.,size.y/size.x);
  float ce=cos(look.x),se=sin(look.x);
  vec3 back=vec3(0.,se,ce),aim=vec3(at.x,ce*at.y,-se*at.y);
  vec3 p=aim*.836+back*26.,v=normalize(aim/147.-back);
  vec3 A=vec3(pair.x,0.,pair.y),B=-A;
  float ra=pair.z,rb=pair.w,apart=length(A),clear=1.,dark=0.,close=9.;
  vec3 light=vec3(0.);
  int order=5;
  // Outer rays miss both photon rings. Take longer steps there on small
  // targets, retaining the short integration steps close to either horizon.
  bool coarse=size.x<=288.;
  for(int i=0;i<120;i++){
    vec3 qa=p-A,qb=p-B;
    float da=length(qa),db=length(qb);
    // Whatever passes inside one and a half radii can only fall in.
    close=min(close,min(da/ra,db/rb));
    if(close<1.5){dark=1.;break;}
    float nearest=min(da,db);
    float h=clamp((close<2.2?.07:.12)*nearest,.05,2.6);
    if(coarse&&nearest>4.)h=mix(h,min(5.,nearest*.26),smoothstep(4.,10.,nearest));
    vec3 nv=v+(bend(qa,v,ra)+bend(qb,v,rb))*h,np=p+nv*h;
    if(p.y*np.y<0.){
      vec3 c=mix(p,np,p.y/(p.y-np.y));
      vec4 g=gas(c-A,nv,ra,2.1,4.7,seed,order),g2=gas(c-B,nv,rb,2.1,4.7,seed+7.,order);
      g+=g2*(1.-g.a);
      // The outer ring they share, and the streams that feed both holes.
      float R=length(c.xz),around=atan(c.z,c.x),lead=atan(A.z,A.x),ring=apart*2.12;
      vec4 g3=gas(c,nv,1.,ring,ring*2.02,seed+3.,order);
      g3.rgb*=mix(vec3(1.),mid,.75)*.20;
      if(R>apart*.95&&R<ring*1.2){
        float arm=mod(around-lead+1.9*log(R/apart)+.25*layers(vec3(c.xz*.9,seed),3),3.14159);
        arm=min(arm,3.14159-arm);
        float feed=exp(-sq(arm/.13))*smoothstep(ring*1.2,ring*.8,R)*smoothstep(apart*.95,apart*1.35,R);
        feed*=.55+.9*max(0.,layers(vec3(arm*9.,R*3.-time*1.4,seed),4)+.4);
        g3.rgb+=heat(.50)*feed*.9*(1.-g3.a);
        g3.a=max(g3.a,feed*.5);
      }
      g+=g3*(1.-g.a);
      if(order<5)g*=smoothstep(1.55,2.05,close);
      light+=clear*g.rgb;
      clear*=1.-g.a;
      // Images from further turns around a hole are too thin to draw cleanly.
      if(clear<.01||order==2)break;
      order=order==5?4:order-1;
    }
    p=np;v=nv;
    if(dot(p,back)<-look.y&&min(da,db)>8.)break;
  }
  show(light,1.-clear*(1.-dark));
}`,
    // A stretch of a proto-planetary belt: a few big rocks, gravel and sunlit dust.
    belt:soft+`
uniform highp sampler3D pits;
uniform vec2 set;       // cosine and sine of the belt's angle
uniform float shots;
uniform vec4 rocks[9];  // where the large bodies are, and their size
uniform vec2 marks[9];  // what makes each one different, and its material
const vec3 warm=vec3(1.,.90,.76);
struct Hit{float z;vec3 n;vec3 paint;float gloss;};
vec2 along(vec2 p){return vec2(set.x*p.x+set.y*p.y,set.x*p.y-set.y*p.x);}
vec2 across(vec2 b){return vec2(set.x*b.x-set.y*b.y,set.y*b.x+set.x*b.y);}
float crowd(vec2 b){return exp(-sq((b.y-.06*sin(b.x*1.7+seed))/(.30+.05*b.x)))*(.75+.55*raw(vec3(b*1.6,seed)));}
// Mostly dark grey-brown stone, with a few pale ice blocks and metal lumps.
void matter(float pick,float tone,out vec3 paint,out float gloss){
  paint=mix(vec3(.082,.074,.067),vec3(.205,.182,.160),tone);gloss=.02;
  if(pick>.945){paint=mix(vec3(.44,.49,.54),vec3(.62,.67,.70),tone);gloss=.35;}
  else if(pick>.905){paint=mix(vec3(.24,.21,.19),vec3(.36,.30,.25),tone);gloss=1.;}
}
float craters(vec3 q,float s){
  float d=0.,f=1.7;
  for(int k=0;k<4;k++){d+=textureLod(pits,(q*f+s*3.1+float(k)*2.6)/8.,0.).r/f;f*=1.9;}
  return d;
}
float smoothed;
float shape(vec3 q,float s,int o){
  float r=length(q);
  vec3 u=q/max(r,1e-3);
  float bulk=.80+.26*raw(u*1.15+s)+.15*raw(u*2.3+s*2.)+.10*(1.-abs(raw(u*3.1+s*1.7))*2.);
  smoothed=bulk;
  if(o>1)bulk+=.040*layers(q*6.+s,4)+craters(q*.95,s)*.85;
  if(o>2)bulk+=.012*layers(q*24.+s,4);
  return r-bulk;
}
void rock(vec2 p,vec4 at,float s,float pick,inout Hit o){
  vec2 rel=(p-at.xy)/at.w;
  if(dot(rel,rel)>1.9)return;
  mat3 M=axisTurn(normalize(hash3(vec3(s,2.,3.))*2.-1.),
    hash(vec3(s,5.,1.))*6.283+time*(.02+.06*hash(vec3(s,1.,1.)))*(hash(vec3(s,4.,9.))<.5?-1.:1.));
  vec3 squash=vec3(1.,.70+.28*hash(vec3(s,6.,6.)),.72+.24*hash(vec3(s,7.,6.))),q;
  float t=0.,d=1.;
  // The outline is found on the smooth body first; craters only matter close to it.
  int detail=1;
  for(int i=0;i<48;i++){
    q=(vec3(rel,1.45-t)*M)/squash;
    d=shape(q,s,detail);
    if(detail==1&&d<.16){detail=2;continue;}
    d=(detail==1?d-.08:d)*.62;
    if(d<.0025||t>2.9)break;
    t+=d;
  }
  if(d>.012||t>2.9)return;
  float z=at.z+(1.45-t)*at.w;
  if(z<o.z)return;
  float hollow=length(q)*1.02-smoothed;
  vec3 n=vec3(0.);
  for(int i=0;i<4;i++){vec3 e=.5773*(2.*vec3(float(((i+3)>>1)&1),float((i>>1)&1),float(i&1))-1.);n+=e*shape(q+e*.006,s,3);}
  n=normalize(M*(n/squash));
  if(n.z<.02)n=normalize(vec3(n.xy,.02));
  matter(pick,clamp(.45+.75*layers(q*2.6+s,4)+.25*raw(q*14.),0.,1.),o.paint,o.gloss);
  o.paint*=.78+.35*smoothstep(-.12,.10,.02-hollow);
  o.z=z;o.n=n;
}
// Five sizes of gravel in one loop: a compiler would copy this out for every separate call.
void gravel(vec2 b0,inout Hit o){
  for(int k=0;k<17;k++){
    int size=k<4?0:k<8?1:k<12?2:k<15?3:4;
    float cell=size==0?.019:size==1?.036:size==2?.070:size==3?.135:.260,deep=1.1-.1*float(size);
    float fill=size==0?.80:size==1?.72:size==2?.55:size==3?.42:.30,tag=1.7+1.6*float(size);
    float f=float(size<3?k-4*size:size==3?k-12:k-15),count=size<3?4.:size==3?3.:2.;
    float zc=mix(-deep,deep,(f+.5)/count),drift=time*.0035*(1.+.6*zc);
    vec2 b=b0-vec2(drift,0.),shiftBy=vec2(f*.37+tag,f*.61);
    vec2 id=floor(b/cell+shiftBy);
    vec3 key=vec3(id,f+tag*7.+seed),h=hash3(key);
    vec2 mid=(id+.5+(h.xy-.5)*.30-shiftBy)*cell;
    if(h.z>fill*crowd(mid+vec2(drift,0.)))continue;
    float big=cell*(.055+.30*pow(hash(key+5.),3.4)),turn=hash(key+2.)*6.283,cc=cos(turn),ss=sin(turn);
    vec2 q=(b-mid)/big;
    q=vec2(cc*q.x+ss*q.y,cc*q.y-ss*q.x);q.y*=1.+.75*hash(key+8.);
    float far=length(q);
    if(far>1.32)continue;
    vec2 way=q/max(far,1e-3);
    float rim=.80+.20*raw(vec3(way*1.4,h.x*37.))+.12*raw(vec3(way*3.6,h.y*37.)),r=far/rim;
    if(r>1.)continue;
    float rise=sqrt(1.-r*r),z=zc+rise*big;
    if(z<=o.z)continue;
    vec3 n=vec3(q/rim*.92,rise);
    n.xy+=.62*vec2(raw(vec3(q*1.9,h.x*51.)),raw(vec3(q*1.9,h.y*51.)))+.30*vec2(raw(vec3(q*5.,h.y*31.)),raw(vec3(q*5.,h.x*31.)));
    n.xy=across(vec2(cc*n.x-ss*n.y,cc*n.y+ss*n.x));
    n=normalize(n);
    if(n.z<.02)n=normalize(vec3(n.xy,.02));
    matter(hash(key+4.),clamp(.5+.6*raw(vec3(q*2.4,h.z*40.)),0.,1.),o.paint,o.gloss);
    o.z=z;o.n=n;
  }
}
// How much of the star reaches a point: large bodies cast long shafts of shade.
float shade(vec3 at,float self){
  float lit=1.;
  for(int i=0;i<9;i++){
    vec3 rel=at-rocks[i].xyz;
    float r=rocks[i].w,t=-dot(rel,sun);
    if(t<=0.||dot(rel,rel)<r*r*self)continue;
    lit*=1.-.93*smoothstep(r*.98,r*.66,length(rel+sun*t))*exp(-t*.42);
  }
  return lit;
}
vec4 scene(vec2 p,float start){
  Hit o=Hit(-9.,vec3(0.,0.,1.),vec3(0.),0.);
  vec2 b=along(p),to=normalize(sun.xy+vec2(1e-4));
  if(abs(b.y)<.85)gravel(b,o);
  for(int i=0;i<9;i++)rock(p,rocks[i],marks[i].x,marks[i].y,o);
  float a=o.z>-8.?1.:0.;
  vec3 c=vec3(0.);
  if(a>.5){
    float day=max(0.,dot(o.n,sun))*shade(vec3(p,o.z)+o.n*.004,.98);
    float spec=pow(max(0.,dot(o.n,normalize(sun+vec3(0.,0.,1.001)))),30.)*o.gloss;
    float rim=pow(1.-o.n.z,2.4)*max(0.,-sun.z)*1.3*max(0.,dot(o.n.xy,to));
    // Sunlit dust behind the rocks lights them softly when the star is beyond the belt.
    vec3 dusk=warm*max(0.,-sun.z)*(.30+.55*pow(1.-o.n.z,1.5));
    c=o.paint*(warm*(day*4.3+rim*2.6)+dusk+vec3(.050,.056,.070))+warm*spec*day*.9;
  }
  // Dust between us and the rocks, brightest towards the star and scored by shadows.
  vec3 fog=vec3(0.);
  float clear=1.,toward=.5+.5*clamp(dot(p,to)/1.6,-1.,1.)*length(sun.xy);
  float forward=.30+1.55*pow(toward,2.4)*(1.+1.4*max(0.,-sun.z));
  vec2 w=b*vec2(1.1,4.2)+.35*vec2(raw(vec3(b*2.1,seed+9.)),raw(vec3(b*2.1,seed+3.)))-vec2(time*.004,0.);
  if(abs(b.y)<.85)for(int i=0;i<10;i++){
    float z=1.-(float(i)+start)*.2;
    if(z<o.z)break;
    float sheet=exp(-sq((b.y-.05*sin(b.x*1.7+seed)+z*.10)/(.20+.05*abs(b.x))));
    if(sheet<.01)continue;
    float wisps=.30+1.9*layers(vec3(w,z*1.3+seed),5)+.5*layers(vec3(w*vec2(3.,5.),z*2.+seed),4);
    float dens=sheet*pow(max(0.,wisps),1.35)*.189;
    if(dens<.0015)continue;
    fog+=clear*dens*forward*mix(vec3(.60,.56,.55),vec3(1.,.86,.68)*warm,toward)*(.12+.88*shade(vec3(p,z),0.));
    clear*=1.-dens*.55;
  }
  c=(c*clear+fog)*(mix(.45,1.,smoothstep(-1.1,.1,o.z))*a+1.-a);
  float l=max(c.r,max(c.g,c.b));
  c=pow(c*((1.-exp(-l*1.15))/max(l,1e-4)),vec3(.86));
  return vec4(c,clamp(max(a,1.-clear+max(fog.r,max(fog.g,fog.b))),0.,1.));
}
void main(){
  vec4 sum=vec4(0.);
  for(float i=0.;i<shots;i++)for(float j=0.;j<shots;j++){
    vec2 p=((gl_FragCoord.xy-.5+(vec2(i,j)+.5)/shots)/size-.5)*vec2(4.1,2.5625);
    sum+=scene(p,hash(vec3(gl_FragCoord.xy,i*3.+j)))*smoothstep(2.05,.95,abs(p.x)+.10*raw(vec3(p*2.2,seed)))
      *smoothstep(1.28,1.05,abs(p.y));
  }
  frag=sum/(shots*shots);
}`,
    // The belt around a star, seen from far away. Every narrow lane keeps its own speed.
    ring:soft+`
uniform vec4 look;   // flattening, half width of the view, inner and outer edge
const vec3 warm=vec3(1.,.90,.76);
void main(){
  vec2 at=(gl_FragCoord.xy/size-.5)*2.*look.y*vec2(1.,size.y/size.x);
  float pix=look.y*2./size.x,hide=0.;
  vec3 c=vec3(0.);
  // Several sheets give the belt thickness.
  for(int k=0;k<5;k++){
    vec2 p=vec2(at.x,(at.y-(float(k)-2.)*.0065)/look.x);
    float r=length(p),a=atan(p.y,p.x),x=(r-look.z)/(look.w-look.z);
    if(r<look.z*.86||r>look.w*1.14)continue;
    float gaps=1.-.92*exp(-sq((x-.36)/.030))-.70*exp(-sq((x-.58)/.020))-.82*exp(-sq((x-.80)/.026));
    float wave=.05*raw(vec3(cos(a)*1.2,sin(a)*1.2,seed));
    float band=smoothstep(-.10,.12,x+wave)*smoothstep(1.10,.72,x+wave)*max(.03,gaps);
    // Large clumps turn as one so the pattern never winds up.
    float turned=a-.034*time;
    vec2 d=vec2(cos(turned),sin(turned));
    float clump=.55+.95*layers(vec3(d*1.9,r*3.4+seed),4)+.35*layers(vec3(d*7.,r*13.+seed),3);
    float dust=band*max(0.,clump),lit0=pow(look.z/r,1.3);
    // Dust scatters light forward, so the near side is brighter.
    c+=(1.-hide)*warm*vec3(.62,.50,.39)*dust*lit0*(p.y<0.?1.35:.80)*.115;
    hide=min(.8,hide+dust*.050);
    float cell=.0052;
    for(int m=0;m<4;m++){
      float lane=floor(r/cell),lr=(lane+.5)*cell,count=floor(6.2831853*lr/cell);
      float slot=(a-.055*pow(look.z/lr,1.5)*time+hash(vec3(lane,float(m),seed))*6.2831853)/6.2831853*count,id=floor(slot);
      vec3 key=vec3(mod(id,count),lane,float(m)*13.+float(k)*5.+seed),h=hash3(key);
      if(h.z<=band*clamp(clump*1.1,0.,1.6)*(m==0?.55:m==1?.34:m==2?.15:.055)){
        vec2 off=vec2((fract(slot)-.5-(h.x-.5)*.6)*cell,(r-lr)-(h.y-.5)*.6*cell),dir=vec2(cos(a),sin(a));
        vec2 e=dir*off.y+vec2(-dir.y,dir.x)*off.x;
        e.y*=look.x;
        float rad=cell*(.05+.22*pow(hash(key+4.),3.));
        float spot=smoothstep(rad+pix*.55,max(0.,rad-pix*.55),length(e))*min(1.,rad/pix*1.6);
        vec3 n=normalize(vec3(e/max(rad,1e-4),.75));
        float lit=.40+.75*max(0.,dot(n,normalize(vec3(-p.x,-p.y*look.x,.25*r))));
        vec3 stone=mix(vec3(.46,.38,.31),vec3(.86,.74,.62),hash(key+6.));
        if(hash(key+9.)>.955)stone=vec3(.95,1.04,1.15);
        c=mix(c,warm*stone*lit*lit0*(m==0?.75:1.05),spot);
        hide=max(hide,spot);
      }
      cell*=1.75;
    }
  }
  c*=1.5;
  float l=max(c.r,max(c.g,c.b));
  c=pow(c*((1.-exp(-l*1.15))/max(l,1e-4)),vec3(.86));
  frag=vec4(c,clamp(max(hide,max(c.r,max(c.g,c.b))),0.,1.));
}`,
    // Wind-blown WR envelope. The emission ridge folds back on itself in
    // projection, with colder fragments sheared into streaks behind the shock.
    wrWind:`
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*2.;
  float r=length(p);
  if(r>1.||r<.18){frag=vec4(0.);return;}
  vec2 dir=p/r;
  vec3 q=vec3(p*3.1,seed);
  float large=fb(q,4);
  float warp=fb(q*2.7+.76*large,4);
  float tatters=fb(q*8.6+1.24*warp+.61*large,5);
  float fine=fb(q*26.+1.4*tatters+.6*warp,3);
  float w=r+.16*large+.07*warp+.031*tatters+.009*fine;
  float front=w-.64+.062*dir.x;
  float ridge=exp(-abs(front)*68.)+.45*exp(-abs(front+.043)*84.);
  float wall=exp(-sq(front*9.));
  float rays=fb(vec3(dir*16.,r*3.+seed)+.62*tatters,4);
  float gas=max(0.,.42+.75*warp+.71*tatters+.45*fine);
  float breaks=smoothstep(-.45,.50,large+.47*warp+.2*tatters+.21*dir.y);
  vec3 red=vec3(1.,.28,.27),blue=vec3(.17,.57,1.);
  vec3 shell=mix(red,blue,smoothstep(-.40,.45,large-.4*warp+.33*dir.x));
  vec3 c=shell*gas*(.31*wall+.15*exp(-abs(front-.075)*10.));
  c+=mix(shell,vec3(1.),.38)*ridge*(.18+.47*gas);
  c+=vec3(.39,.33,.79)*max(.0,.28+.64*rays+.45*tatters)*exp(-sq((w-.40)*8.))*.44;
  c*=(.24+1.24*breaks)*(1.-smoothstep(.77,1.,r))*smoothstep(.18,.31,r);
  frag=vec4(c,max(c.r,max(c.g,c.b)));
}`,
    // A compact, optically thin equatorial shock. One seeded image is
    // projected and advected in the neutron star's spin plane.
    polarWind:`
uniform vec3 tint;
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*2.;
  float r=length(p);
  if(r>1.||r<.1){frag=vec4(0.);return;}
  vec3 q=vec3(p*4.,seed);
  float wash=fb(q,4),fine=fb(q*5.+wash*.65,3);
  float d=r+.052*wash+.016*fine;
  float band=exp(-sq((d-.48)*13.))+.72*exp(-sq((d-.63)*26.))+.28*exp(-sq((d-.74)*18.));
  float streak=.65*exp(-abs(d-.43)*114.)+.35*exp(-abs(d-.61)*99.);
  float amount=max(.0,.52+.78*wash+.52*fine);
  vec3 c=tint*(.48*band+.31*exp(-sq((d-.57)*4.2)))*amount;
  c+=mix(tint,vec3(1.),.45)*streak*amount;
  c*=smoothstep(.1,.34,r)*(1.-smoothstep(.70,1.,r));
  frag=vec4(c,max(c.r,max(c.g,c.b)));
}`,
  };
  let device=null,broken=false;
  const programs=new Map();
  function open(){
    if(device||broken)return device;
    try{
      const layer=document.createElement('canvas');
      layer.width=1440;layer.height=1000;
      const gl=layer.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false});
      if(!gl)throw Error('WebGL 2 unavailable');
      layer.addEventListener('webglcontextlost',event=>{event.preventDefault();device=null;broken=true;programs.clear();});
      layer.addEventListener('webglcontextrestored',()=>{broken=false;});
      gl.bindTexture(gl.TEXTURE_3D,gl.createTexture());
      let k=90412;
      const samples=new Uint8Array(64**3);
      for(let i=0;i<samples.length;i++){k^=k<<13;k^=k>>>17;k^=k<<5;samples[i]=k&255;}
      gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
      gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,64,64,64,0,gl.RED,gl.UNSIGNED_BYTE,samples);
      for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_3D,p,gl.LINEAR);
      gl.enable(gl.SCISSOR_TEST);
      device={layer,gl,parallel:gl.getExtension('KHR_parallel_shader_compile'),pictures:new Map()};
    }catch(error){broken=true;console.warn('Using classic space art',error);}
    return device;
  }
  // Compile in the background where the browser can, so nothing hitches the first
  // time a comet or wreck appears. Returns null until the program is usable, and
  // announces it then, so still pictures can be drawn again.
  function program({gl,parallel},name){
    let entry=programs.get(name);
    if(!entry){
      const handle=gl.createProgram(),parts=[];
      for(const [kind,text] of [[gl.VERTEX_SHADER,`#version 300 es
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`],[gl.FRAGMENT_SHADER,head+shaders[name]]]){
        const shader=gl.createShader(kind);
        gl.shaderSource(shader,text);
        gl.compileShader(shader);
        gl.attachShader(handle,shader);
        parts.push(shader);
      }
      gl.linkProgram(handle);
      entry={handle,parts,uniforms:null};
      programs.set(name,entry);
    }
    if(!entry.uniforms){
      const pending=()=>parallel&&!gl.isContextLost()&&!gl.getProgramParameter(entry.handle,parallel.COMPLETION_STATUS_KHR);
      if(pending()){
        const watch=()=>{if(pending())setTimeout(watch,150);else dispatchEvent(new Event('space-models-ready'));};
        if(!entry.watched)setTimeout(watch,150);
        entry.watched=true;
        return null;
      }
      if(!gl.getProgramParameter(entry.handle,gl.LINK_STATUS))
        throw Error(name+': '+(entry.parts.map(part=>gl.getShaderInfoLog(part)).join(' ')||gl.getProgramInfoLog(entry.handle)));
      for(const part of entry.parts)gl.deleteShader(part);
      entry.uniforms=new Map();
      for(let i=0;i<gl.getProgramParameter(entry.handle,gl.ACTIVE_UNIFORMS);i++){
        const info=gl.getActiveUniform(entry.handle,i);
        entry.uniforms.set(info.name.replace('[0]',''),{at:gl.getUniformLocation(entry.handle,info.name),type:info.type});
      }
      gl.useProgram(entry.handle);
      const atlas=entry.uniforms.get('atlas');
      if(atlas)gl.uniform1i(atlas.at,1);
      const paths=entry.uniforms.get('paths');
      if(paths)gl.uniform1i(paths.at,2);
      const pits=entry.uniforms.get('pits');
      if(pits)gl.uniform1i(pits.at,3);
    }
    return entry;
  }
  function bindPicture({gl,pictures},picture){
    let texture=pictures.get(picture);
    gl.activeTexture(gl.TEXTURE1);
    if(!texture){
      texture=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,picture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
      pictures.set(picture,texture);
    }else gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.activeTexture(gl.TEXTURE0);
  }
  // Render one shader into a canvas of its own. Returns null while it is still
  // compiling, and false when WebGL is out.
  function render(name,target,values,from=0,to=target.height){
    const tools=open();
    if(!tools)return false;
    const {gl,layer}=tools,{width,height}=target;
    try{
      const entry=program(tools,name);
      if(!entry)return null;
      const {handle,uniforms}=entry;
      gl.useProgram(handle);
      if(values.atlas)bindPicture(tools,values.atlas);
      if(uniforms.has('paths'))values={...values,brink:bindPaths(tools)};
      if(uniforms.has('pits'))bindPits(tools);
      gl.viewport(0,0,width,height);
      gl.scissor(0,from,width,to-from);
      for(const [key,value] of Object.entries({size:[width,height],...values})){
        const uniform=uniforms.get(key);
        if(!uniform||key==='atlas')continue;
        if(uniform.type===gl.FLOAT_MAT3)gl.uniformMatrix3fv(uniform.at,false,value);
        else if(uniform.type===gl.INT)gl.uniform1i(uniform.at,value);
        else if(uniform.type===gl.FLOAT)gl.uniform1f(uniform.at,value);
        else gl['uniform'+(uniform.type-gl.FLOAT_VEC2+2)+'fv'](uniform.at,value);
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES,0,3);
      if(gl.isContextLost())return false;
    }catch(error){broken=true;device=null;console.warn('Using classic space art',error);return false;}
    const paint=target.getContext('2d');
    paint.globalCompositeOperation='source-over';
    paint.clearRect(0,height-to,width,to-from);
    paint.drawImage(layer,0,layer.height-to,width,to-from,0,height-to,width,to-from);
    return true;
  }
  const ready=()=>StellarPlasma.enabled&&!broken;

  // ---- Shared moving textures --------------------------------------------
  const sprites=new Map();
  const blank=(width,height)=>Object.assign(document.createElement('canvas'),{width,height});
  // Measure the actual image copy. Explicit GPU readbacks or throwaway test
  // draws here stall the very first frame and count shader compilation as motion.
  function sprite(name,key,width,height,time,minimum,values,finish,store=sprites,limit=18){
    width=Math.round(width);height=Math.round(height);
    const id=[name,key,width,height].join('/');
    const entry=remember(store,id,store.get(id)??{image:null,spare:null,last:-Infinity,next:-Infinity,scale:1,slow:0,fast:0},limit);
    const watch=[values.vigor??0,values.front??1,...values.sun??[],...values.pose??[]];
    const changed=!entry.watch||watch.some((value,i)=>Math.abs(value-entry.watch[i])>.025);
    if(!changed&&time>=entry.last&&time+.001<entry.next)return entry;
    const animated=!!time,first=!entry.image;
    // Bound the first animated frame on large canvases. Increase resolution
    // promptly if this device has headroom, with a longer delay after a slow frame.
    if(first&&animated)entry.scale=Math.min(1,(name==='pair'?288:name==='hole'?512:640)/width);
    const scale=animated?entry.scale:1;
    const w=Math.round(width*scale),h=Math.max(1,Math.round(height*scale));
    // When even the minimum texture is too expensive, share that work
    // over a few ticks. Only swap complete images, all sampled at one time.
    if(!animated||time<entry.job?.values.time||time-entry.job?.values.time>1.5)entry.job=null;
    const job=entry.job??={
      target:entry.spare?.width===w&&entry.spare.height===h?entry.spare:blank(w,h),
      row:0,cost:0,values:{time,...values},watch
    };
    const {target}=job;
    const end=animated?Math.min(h,job.row+Math.ceil(h/(entry.parts||1))):h;
    const start=performance.now();
    const drawn=render(name,target,job.values,job.row,end);
    if(!drawn){
      entry.job=null;
      entry.spare=target;
      return drawn===false||!animated?false:entry.image?entry:null;
    }
    job.row=end;
    if(end<h){
      job.cost+=performance.now()-start;
      return entry;
    }
    finish?.(target,job.values,scale<1);
    entry.job=null;
    [entry.image,entry.spare]=[target,entry.image];
    entry.watch=job.watch;
    const cost=job.cost+performance.now()-start;
    if(animated&&!first&&width>192){
      const budget=minimum>=.08?9:minimum>=.05?13:19;
      const floor=Math.min(1,(name==='pair'?176:name==='hole'?256:minimum>=.08?160:name==='world-rubble'?192:224)/width);
      // Avoid reacting to a single slow composite and never multiply the
      // number of passes in response to the cost of the copies themselves.
      if(scale<=floor&&cost>54&&entry.slow>=2&&!(entry.parts>1)){
        entry.parts=cost>100?3:2;
      }else if(cost<34)entry.parts=1;
      entry.slow=cost>budget*1.22?entry.slow+1:0;
      entry.fast=cost<budget*.48?entry.fast+1:0;
      if((entry.slow>=2||cost>55)&&scale>floor){
        entry.scale=Math.max(floor,Math.floor(w*Math.max(.45,Math.sqrt(budget/cost))/16)*16/width);
        entry.slow=0;
        entry.reduced=true;
      }else if(entry.fast>=(entry.reduced?45:6)&&scale<1){
        entry.scale=Math.min(1,scale+(entry.reduced?32:128)/width);
        entry.fast=0;
      }
    }
    // Carry fractional deadlines through the 30 Hz scene clock. Discard
    // missed ticks on a pause, a still preview or a backwards seek.
    entry.next=!animated||time<entry.last||time-entry.next>minimum||changed?time+minimum:entry.next+minimum;
    entry.last=job.values.time;
    return entry;
  }
  const cometLight=unit([-.86,.22,.46]);
  function cometNucleus(ctx,r,id,time,activity,expose){
    const roll=tag=>random(id+'/nucleus/'+tag);
    const shown=8*r*pixelScale(ctx);
    const pixels=clamp(Math.ceil(shown/64)*64,64,704);
    const entry=sprite('nucleus',id,pixels,pixels,time,pixels<=128?.2:.04,{seed:roll('seed')*20,sun:cometLight,
      vigor:Math.sqrt(activity),expose,lobes:[.92+.2*roll('a'),.86+.3*roll('b'),roll('gap'),roll('bend')*2-1]});
    if(entry)ctx.drawImage(entry.image,-4*r,-4*r,8*r,8*r);
    return entry;
  }
  function cometTails(ctx,unitSize,id,time,activity){
    const shown=16*unitSize*pixelScale(ctx);
    const width=clamp(Math.ceil(shown/128)*128,128,1024);
    const entry=sprite('tail',id,width,width/2,time,width<=256?.16:.04,{seed:random(id+'/tails')*20,sun:cometLight,vigor:Math.sqrt(activity)});
    if(entry)ctx.drawImage(entry.image,-2.4*unitSize,-4*unitSize,16*unitSize,8*unitSize);
    return entry;
  }
  // The caller supplies the direction away from the Sun as the angle.
  function comet(ctx,x,y,r,id,angle,time,activity,distant=false){
    if(!ready()||!open())return false;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    let tails=true;
    if(activity>0)tails=cometTails(ctx,r*(distant?2+3.6*activity:1.9),id,time??0,activity);
    const rock=tails===false?false:cometNucleus(ctx,r,id,time??0,activity,distant?2.1:1);
    if(tails===null||rock===null)glow(ctx,0,0,r*(1.5+2.5*activity),'#a9d8c480');
    ctx.restore();
    return tails!==false&&rock!==false;
  }

  // ---- Wreckage -----------------------------------------------------------
  const wreckArt=[1,2,3].map(n=>({src:'wreck-'+n+'.webp?v=1',image:null,loaded:false}));
  function wreckPicture(art){
    if(!art.image){
      art.image=new Image();
      art.image.onload=()=>{art.loaded=true;art.failed=false;dispatchEvent(new Event('space-models-ready'));};
      art.image.onerror=()=>{art.failed=true;setTimeout(()=>{art.image=null;},15000);};
      art.image.src=art.src;
    }
    return art.loaded?art.image:null;
  }
  // Slivers and foil that tumble in real time, and flash as they face the star.
  function wreckSlivers(ctx,r,key,time,angle,sun){
    const c=Math.cos(angle),s=Math.sin(angle);
    const half=unit([sun[0],sun[1],sun[2]+1]);
    ctx.lineJoin='round';
    for(let i=0;i<26;i++){
      const roll=tag=>random(key+'/sliver/'+i+'/'+tag);
      const u=(roll('x')+roll('x2')-1)*1.75+.03*Math.sin(time*.05+i),v=(roll('y')+roll('y2')-1)*.62+.02*Math.cos(time*.043+i*2);
      const x=(c*u-s*v)*r,y=-(s*u+c*v)*r;
      const a=time*(.22+roll('rate')*.95)*(roll('way')<.5?-1:1)+roll('phase')*TAU,b=roll('lean')*TAU+time*.07;
      const ax=[Math.cos(b),Math.sin(b),0],ay=[-Math.sin(b)*Math.cos(a),Math.cos(b)*Math.cos(a),Math.sin(a)];
      let n=cross(ax,ay);
      if(n[2]<0)n=n.map(value=>-value);
      const size=r*(.008+.026*roll('size')**2.2),slim=.16+.5*roll('slim')**2;
      const gold=roll('metal')<.22,day=Math.max(0,n[0]*sun[0]+n[1]*sun[1]+n[2]*sun[2]);
      const flash=day>0?Math.max(0,n[0]*half[0]+n[1]*half[1]+n[2]*half[2])**90:0;
      const tone=gold?[205,150,70]:[150,154,160],lit=.07+.80*day;
      ctx.fillStyle='rgb('+tone.map(value=>Math.min(255,Math.round(value*lit+255*flash))).join()+')';
      ctx.beginPath();
      for(const [j,[px,py]] of [[-1,-.7],[.35,-1],[1,-.15],[.5,.9],[-.45,.55]].entries()){
        const w=px*size,h=py*size*slim*(1+.4*roll('cut'+j));
        const qx=x+ax[0]*w+ay[0]*h,qy=y-(ax[1]*w+ay[1]*h);
        if(j)ctx.lineTo(qx,qy);else ctx.moveTo(qx,qy);
      }
      ctx.closePath();
      ctx.fill();
      if(flash>.25)glow(ctx,x,y,size*(1.2+3.2*flash),gold?'#ffd99ab0':'#eef5ffb0');
    }
  }
  function wreck(ctx,x,y,r,key,time=0,pose=null){
    if(!ready()||!open())return false;
    const roll=tag=>random(key+'/wreck/'+tag);
    const art=wreckArt[Math.floor(roll('model')*wreckArt.length)],picture=wreckPicture(art);
    const angle=(roll('angle')-.5)*1.05,mirror=roll('mirror')<.5?-1:1;
    const sun=pose?.sun?unit([pose.sun.x,-pose.sun.y,pose.sun.z]):unit([-.62,.52,.58]);
    if(!picture){
      // Still pictures, and devices that cannot fetch the art, keep the classic look.
      if(!time||art.failed)return false;
      glow(ctx,x,y,r*.9,'#7f93ad1c');
      return true;
    }
    const shown=4.1*r*pixelScale(ctx),width=clamp(Math.ceil(shown/64)*64,64,1280),height=Math.round(width*.625);
    const entry=sprite('wreck',key,width,height,time,width<=256?.16:.05,{seed:roll('seed')*24,sun,atlas:picture,
      set:[Math.cos(angle),Math.sin(angle),mirror],near:shown>420&&time?1:0});
    if(entry===false)return false;
    if(entry)ctx.drawImage(entry.image,x-2.05*r,y-1.28125*r,4.1*r,2.5625*r);
    if(time&&shown>420){
      ctx.save();
      ctx.translate(x,y);
      wreckSlivers(ctx,r,key,time,angle,sun);
      ctx.restore();
    }
    return true;
  }

  // ---- Black holes --------------------------------------------------------
  // Tilt, half width of the picture, and the disk's inner and outer edge in hole radii.
  const holeViews={
    core:[.15,17,2.5,15.5],'Supermassive black hole':[.28,13,2.5,11.5],
    Quasar:[.24,15,2.4,13],'Binary black hole':[Math.asin(1/3),21,2,20],
  };
  const gasColors={
    orange:[[1,.54,.17],[.84,.20,.055]],white:[[1,.90,.80],[.62,.50,.44]],
    iceBlue:[[.50,.74,1],[.20,.34,.78]],palePurple:[[.78,.58,1],[.42,.24,.76]],
  };
  // Returns the picture and the moment it shows, so jets can stay on their holes.
  function hole(ctx,span,type,id,time,palette,front=1){
    if(!ready()||!open())return false;
    const pair=type==='Binary black hole';
    const view=holeViews[id==='0:0:520:0'?'core':type]??[.17,15,2.6,13];
    const [mid,edge]=gasColors[palette]??gasColors.orange;
    const half=span*view[1]/view[3],shown=2*half*pixelScale(ctx);
    const width=clamp(Math.ceil(shown/72)*72,72,pair?1008:1440),height=width/36*25;
    const values={seed:random(id+'/gas')*40,look:view,mid,edge,front,bloom:0,
      flares:type==='Supermassive black hole'?6:3,expose:pair?.55:.72};
    if(pair){
      const {x,y}=binaryHoleOrbit(time);
      values.pair=[-x*view[3],-y*view[3]/Math.sin(view[0]),1.25,.95];
    }
    const name=pair?'pair':'hole';
    const entry=sprite(name,type+'/'+id+palette,width,height,time,width<=216?.08:.020,values,(image,shown,reduced)=>bloom(name,image,shown,reduced));
    if(entry===false)return false;
    return {time:entry?.last??time,draw(){
      if(entry)ctx.drawImage(entry.image,-half,-half*25/36,half*2,half*50/36);
      else{
        const {x,y}=binaryHoleOrbit(time),color='rgba('+mid.map(value=>Math.round(value*255)).join()+',.5)';
        for(const [side,size] of pair?[[-1,.1625],[1,.1235]]:[[0,2.6/view[3]]]){
          glow(ctx,side*x*span,side*y*span,span*size*3,color);
          disc(ctx,side*x*span,side*y*span,span*size,'#020309');
        }
      }
    }};
  }
  // Camera glow around the brightest gas: a small picture of it, spread by enlarging it.
  let glare=null;
  function bloom(name,image,values,reduced){
    glare??=[6,24].map(shrink=>({shrink,canvas:document.createElement('canvas')}));
    const g=image.getContext('2d');
    // On slow devices build the glow from the rendered light instead of
    // tracing both gravity wells a second time for a tiny bloom texture.
    let source=reduced?image:null;
    for(const {shrink,canvas} of glare){
      const w=Math.max(12,Math.round(image.width/shrink)),h=Math.max(8,Math.round(image.height/shrink));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      canvas.getContext('2d').clearRect(0,0,w,h);
      if(source)canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
      else if(!render(name,canvas,{...values,bloom:1}))return;
      source=canvas;
      g.globalCompositeOperation='lighter';
      g.globalAlpha=(shrink===6?.24:.34)*(reduced?.65:1);
      g.imageSmoothingQuality='high';
      g.drawImage(canvas,0,0,image.width,image.height);
      g.globalAlpha=1;
    }
  }
  // Around a single hole every light path stays in one plane, so a table of distance
  // against angle, for each aim, replaces following the light pixel by pixel.
  const pathTable=(()=>{
    const cols=256,rows=384,far=36,turn=3*Math.PI/(cols-1);
    const pull=u=>u*(1.5*u-1);
    const advance=([u,v],h)=>{
      const a=pull(u),b=pull(u+h/2*v),c=pull(u+h/2*(v+h/2*a)),d=pull(u+h*(v+h/2*b));
      return [u+h*(v+h/6*(a+b+c)),v+h/6*(a+2*b+2*c+d)];
    };
    const aimed=rho=>{
      const angle=Math.atan2(.7*rho,far),r=Math.hypot(.7*rho,far),spread=rho/(3.2*far);
      const out=spread*Math.sin(angle)-Math.cos(angle),round=Math.sin(angle)+spread*Math.cos(angle);
      return {angle,state:[1/r,-out/(round*r)]};
    };
    const falls=rho=>{
      let {state}=aimed(rho);
      for(let i=0;i<4000;i++){state=advance(state,.01);if(state[0]>1)return true;if(state[0]<0)return false;}
      return true;
    };
    return ()=>{
      let low=2,high=3.2;
      for(let i=0;i<30;i++){const middle=(low+high)/2;if(falls(middle))low=middle;else high=middle;}
      const brink=(low+high)/2,data=new Float32Array(cols*rows*2);
      for(let row=0;row<rows;row++){
        const t=row/(rows-1);
        const rho=Math.max(.02,brink+(t<.25?-brink*(1-t/.25)**3:(30-brink)*((t-.25)/.75)**3));
        const {angle,state}=aimed(rho),first=Math.ceil(angle/turn);
        for(const way of [1,-1]){
          let now=state,col=way>0?first:first-1,ended=null;
          now=advance(now,col*turn-angle);
          for(;col>=0&&col<cols;col+=way){
            if(!ended&&(now[0]>1.2||now[0]<-.1))ended=now[0]>0?[1.5,0]:[-.1,0];
            data.set(ended??now,(row*cols+col)*2);
            if(!ended)for(let i=0;i<2;i++)now=advance(now,way*turn/2);
          }
        }
      }
      return {cols,rows,data,brink};
    };
  })();
  function bindPaths(tools){
    const {gl}=tools;
    gl.activeTexture(gl.TEXTURE2);
    if(!tools.paths){
      const {cols,rows,data,brink}=pathTable();
      tools.paths={texture:gl.createTexture(),brink};
      gl.bindTexture(gl.TEXTURE_2D,tools.paths.texture);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RG16F,cols,rows,0,gl.RG,gl.FLOAT,data);
      for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);
      for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
    }else gl.bindTexture(gl.TEXTURE_2D,tools.paths.texture);
    gl.activeTexture(gl.TEXTURE0);
    return tools.paths.brink;
  }

  // ---- Belts --------------------------------------------------------------
  // Overlapping craters of every size in a cube that repeats, eight cells to a side.
  function bindPits(tools){
    const {gl}=tools;
    gl.activeTexture(gl.TEXTURE3);
    if(!tools.pits){
      const cells=8,side=128,scale=side/cells,data=new Float32Array(side**3);
      for(let cell=0;cell<cells**3;cell++){
        const roll=tag=>random('pit/'+cell+'/'+tag);
        if(roll('here')>.42)continue;
        const radius=(.24+.34*roll('size'))*scale,reach=1.45*radius;
        const [x,y,z]=[cell%cells,(cell/cells|0)%cells,cell/cells**2|0].map((at,i)=>(at+.25+.5*roll(i))*scale);
        for(let k=Math.ceil(z-reach);k<z+reach;k++)for(let j=Math.ceil(y-reach);j<y+reach;j++)for(let i=Math.ceil(x-reach);i<x+reach;i++){
          const e=Math.hypot(i-x,j-y,k-z)/radius;
          if(e>1.45)continue;
          const bowl=clamp((1-e)/.65,0,1),at=((k&127)*side+(j&127))*side+(i&127);
          data[at]+=(.10*Math.exp(-(((e-1.02)/.16)**2))-.30*bowl*bowl*(3-2*bowl))*radius/scale;
        }
      }
      tools.pits=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D,tools.pits);
      gl.texImage3D(gl.TEXTURE_3D,0,gl.R16F,side,side,side,0,gl.RED,gl.FLOAT,data);
      for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_3D,p,gl.LINEAR);
    }else gl.bindTexture(gl.TEXTURE_3D,tools.pits);
    gl.activeTexture(gl.TEXTURE0);
  }
  // Few large bodies: each is about three quarters the size of the one before it.
  const beltPlans=new Map();
  function beltPlan(key){
    const roll=tag=>random(key+'/belt/'+tag),angle=(roll('angle')-.5)*.9,mirror=roll('mirror')<.5?-1:1;
    const c=Math.cos(angle),s=Math.sin(angle),rocks=[],marks=[];
    for(let i=0;i<9;i++){
      const u=mirror*(i===0?-.52+.2*roll('x0'):i===1?.62+.2*roll('x1'):(roll('x'+i)*2-1)*1.5);
      const v=i===0?.02:(roll('y'+i)*2-1)*(.16+.10*i);
      rocks.push(c*u-s*v,s*u+c*v,i===0?-.05:roll('z'+i)-.5,i===0?.33:.235*.74**(i-1)*(.85+.3*roll('size'+i)));
      marks.push(roll('mark'+i)*60,i===4?.97:i===6?.93:.2);
    }
    return remember(beltPlans,key,{seed:roll('seed')*24,set:[c,s],rocks,marks},40);
  }
  function belt(ctx,x,y,r,key,time=0,pose=null){
    if(!ready()||!open())return false;
    const shown=4.1*r*pixelScale(ctx),width=clamp(Math.ceil(shown/64)*64,64,1280);
    const entry=sprite('belt',key,width,width*.625,time,width<=256?.16:.05,{...beltPlans.get(key)??beltPlan(key),shots:width<=256?2:1,
      sun:pose?.sun?unit([pose.sun.x,-pose.sun.y,pose.sun.z]):unit([-.80,.42,-.18])});
    if(!entry)return false;
    ctx.drawImage(entry.image,x-2.05*r,y-1.28125*r,4.1*r,2.5625*r);
    return true;
  }
  // Drawn around the origin, already turned to the plane of the system.
  function starBelt(ctx,r,id,time=0){
    if(!ready()||!open())return false;
    const shown=2.24*r*pixelScale(ctx),width=clamp(Math.ceil(shown/90)*90,90,1440);
    const entry=sprite('ring',id,width,Math.round(width*.3125),time,width<=270?.2:.05,{seed:random(id+'/stellar-belt')*24,look:[.23,1.12,.72,1]});
    if(!entry)return false;
    ctx.drawImage(entry.image,-1.12*r,-.35*r,2.24*r,.7*r);
    return true;
  }

  return {magnetar,comet,wreck,hole,belt,starBelt,render,sprite,shaders,pixelScale,get ready(){return ready();}};
})();
