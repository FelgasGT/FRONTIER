'use strict';

// Photographic models of magnetars, comets and wreckage. Magnetars are drawn on
// the 2D canvas. Comets and wrecks are ray traced in small shaders of their own,
// compiled on first use, and fall back to the classic art without WebGL 2.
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
    const strands=shown>26?13:shown>12?9:6,steps=shown>26?46:30;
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
  return texture(field,(floor(p)+f*f*(3.-2.*f)+.5)/64.).r*2.-1.;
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
  };
  let device=null,broken=false;
  const programs=new Map();
  function open(){
    if(device||broken)return device;
    try{
      const layer=document.createElement('canvas');
      layer.width=1280;layer.height=800;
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
      device={layer,gl,parallel:gl.getExtension('KHR_parallel_shader_compile'),pictures:new Map()};
    }catch(error){broken=true;console.warn('Using classic comet and wreck art',error);}
    return device;
  }
  // Compile in the background where the browser can, so nothing hitches the first
  // time a comet or wreck appears. Returns null until the program is usable.
  function program({gl,parallel},name,wait){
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
      if(!wait&&parallel&&!gl.getProgramParameter(entry.handle,parallel.COMPLETION_STATUS_KHR))return null;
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
  function render(name,target,values,wait=true){
    const tools=open();
    if(!tools)return false;
    const {gl,layer}=tools,{width,height}=target;
    try{
      const entry=program(tools,name,wait);
      if(!entry)return null;
      const {handle,uniforms}=entry;
      gl.useProgram(handle);
      if(values.atlas)bindPicture(tools,values.atlas);
      gl.viewport(0,0,width,height);
      for(const [key,value] of Object.entries({size:[width,height],...values})){
        const uniform=uniforms.get(key);
        if(!uniform||key==='atlas')continue;
        if(uniform.type===gl.FLOAT_MAT3)gl.uniformMatrix3fv(uniform.at,false,value);
        else if(uniform.type===gl.INT)gl.uniform1i(uniform.at,value);
        else if(uniform.type===gl.FLOAT)gl.uniform1f(uniform.at,value);
        else gl['uniform'+value.length+'fv'](uniform.at,value);
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES,0,3);
      if(gl.isContextLost())return false;
    }catch(error){broken=true;device=null;console.warn('Using classic comet and wreck art',error);return false;}
    const paint=target.getContext('2d');
    paint.globalCompositeOperation='copy';
    paint.drawImage(layer,0,layer.height-height,width,height,0,0,width,height);
    return true;
  }
  const ready=()=>StellarPlasma.enabled&&!broken;

  // ---- Comets -------------------------------------------------------------
  const sprites=new Map();
  // Redraw a cached picture only as often as this device can afford.
  // A still picture waits for its shader. A moving one can catch up a frame later.
  function sprite(name,key,width,height,time,minimum,values){
    const id=[name,key,width,height].join('/');
    let entry=sprites.get(id);
    if(!entry){
      const image=document.createElement('canvas');
      image.width=width;image.height=height;
      entry={image,last:-Infinity,interval:minimum};
    }
    remember(sprites,id,entry,18);
    const changed=entry.vigor===undefined||Math.abs(entry.vigor-(values.vigor??0))>.02||
      values.sun.some((value,i)=>Math.abs(value-entry.sun[i])>.03);
    if(changed||Math.abs(time-entry.last)>=entry.interval){
      const start=performance.now();
      const drawn=render(name,entry.image,{time,...values},!time);
      if(!drawn)return drawn;
      entry.interval=clamp((performance.now()-start)/1000*3,minimum,.5);
      entry.last=time;entry.vigor=values.vigor??0;entry.sun=values.sun;
    }
    return entry.image;
  }
  const cometLight=unit([-.86,.22,.46]);
  function cometNucleus(ctx,r,id,time,activity,expose){
    const roll=tag=>random(id+'/nucleus/'+tag);
    const shown=8*r*pixelScale(ctx);
    const pixels=clamp(Math.ceil(shown/64)*64,64,704);
    const image=sprite('nucleus',id,pixels,pixels,time,pixels<=128?.2:.04,{seed:roll('seed')*20,sun:cometLight,
      vigor:Math.sqrt(activity),expose,lobes:[.92+.2*roll('a'),.86+.3*roll('b'),roll('gap'),roll('bend')*2-1]});
    if(image)ctx.drawImage(image,-4*r,-4*r,8*r,8*r);
    return image;
  }
  function cometTails(ctx,unitSize,id,time,activity){
    const shown=16*unitSize*pixelScale(ctx);
    const width=clamp(Math.ceil(shown/128)*128,128,1024);
    const image=sprite('tail',id,width,width/2,time,width<=256?.16:.04,{seed:random(id+'/tails')*20,sun:cometLight,vigor:Math.sqrt(activity)});
    if(image)ctx.drawImage(image,-2.4*unitSize,-4*unitSize,16*unitSize,8*unitSize);
    return image;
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
    const image=sprite('wreck',key,width,height,time,width<=256?.4:.08,{seed:roll('seed')*24,sun,atlas:picture,
      set:[Math.cos(angle),Math.sin(angle),mirror],near:shown>420&&time?1:0});
    if(image===false)return false;
    if(image)ctx.drawImage(image,x-2.05*r,y-1.28125*r,4.1*r,2.5625*r);
    if(time&&shown>420){
      ctx.save();
      ctx.translate(x,y);
      wreckSlivers(ctx,r,key,time,angle,sun);
      ctx.restore();
    }
    return true;
  }

  return {magnetar,comet,wreck,render,shaders,get ready(){return ready();}};
})();
