'use strict';

// Both the instrument and the sky use seconds from the orbital animation clock.
const StellarGroups=(()=>{
  const TAU=Math.PI*2;
  const name=star=>star.systemKind==='eclipsing_binary'?'Eclipsing binary':
    star.systemKind==='stellar_nursery'?'Stellar nursery':Frontier.binaryKinds[star.systemKind]??'';
  function eclipse(star){
    // Remote survey uses a compact chart record before opening the full system.
    if(!star.diameterKm||!star.companions[0].diameterKm)star=Frontier.withStellarDiameters(star);
    const companion=star.companions[0];
    const raw=companion.diameterKm/star.diameterKm;
    const ratio=Math.max(.31,Math.min(2,raw));
    const a=1/Math.max(1,ratio),b=a*ratio;
    const fraction=(companion.mass??b)/((star.primaryMass??a)+(companion.mass??b));
    // Compress distance for clarity, keeping the pair detached even at quadrature.
    const gap=star.binarySeparationAu*149597870.7*2/(star.diameterKm+companion.diameterKm);
    const separation=(a+b)*Math.min(2.55,Math.max(1.48,1+.49*Math.sqrt(gap)));
    const span=Math.max(a+fraction*separation,b+(1-fraction)*separation);
    const start=Frontier.random(star.id+'/eclipse-angle')*TAU;
    const omega=TAU/Frontier.eclipsePeriod(star);
    const offset=(.08+.34*Frontier.random(star.id+'/eclipse-impact'))*Math.min(a,b);
    const tempA=Frontier.stellarTemperatureValue(star),tempB=Frontier.stellarTemperatureValue({...companion,id:star.id+'/companion/0'});
    const brightness=Math.pow(tempB/tempA,4);
    // Fraction of combined flux hidden by the foreground star, from the overlap
    // of two circles. The two eclipses generally have different depths.
    function occultation(dx,dy){
      const d=Math.hypot(dx,dy);
      if(d>=a+b)return 0;
      const lens=(radius,at)=>radius*radius*Math.acos(Math.max(-1,Math.min(1,at/radius)))-at*Math.sqrt(Math.max(0,radius*radius-at*at));
      const chord=(a*a-b*b+d*d)/(2*d);
      const area=d<=Math.abs(a-b)?Math.PI*Math.min(a,b)**2:lens(a,chord)+lens(b,d-chord);
      return area*(dy>0?1:brightness)/(Math.PI*(a*a+brightness*b*b));
    }
    function at(seconds){
      const phase=start+seconds*omega;
      const x=separation*Math.cos(phase),y=offset*Math.sin(phase);
      return {x,y,loss:occultation(x,y),front:y>0?1:0};
    }
    return {a,b,fraction,span,at};
  }
  function photosphere(star,index,r){
    const body=index?star.companions[index-1]:star;
    const id=index?star.id+'/companion/'+(index-1):star.id;
    const key=index?'companion-'+(index-1):'primary',color=Frontier.classes[body.type];
    const sprite=StellarPlasma.prepare(r,body.type,id,sheddingGiant(body.type,id));
    const surface=!sprite&&r>=8?stellarSurface(id,body.type):null;
    const flares=r>=6?solarFlares(state.seed,{type:body.type,id}):[];
    let still;
    return (ctx,x,y,t,mark)=>{
      if(flares.length)paintSolarFlares(ctx,x,y,r,flares,t,color);
      if(sprite)sprite(ctx,x,y,t);
      else{
        // In the fallback renderer only the flares and position change.
        const span=8*r;
        if(!still){
          const size=Math.max(16,Math.min(1536,Math.ceil(span*SpaceModels.pixelScale(ctx))));
          still=Object.assign(document.createElement('canvas'),{width:size,height:size});
          const base=still.getContext('2d');
          base.scale(size/span,size/span);
          paintStellarCorona(base,span/2,span/2,r,body.type);
          paintBody(base,span/2,span/2,r,body.type,id);
          if(surface)paintStellarSurface(base,span/2,span/2,r,surface);
        }
        ctx.drawImage(still,x-span/2,y-span/2,span,span);
      }
      mark?.(key,x,y,r);
    };
  }
  function pair(star,x,y,extent,angle,mark){
    const orbit=eclipse(star),unit=extent/orbit.span;
    const stars=[photosphere(star,0,orbit.a*unit),photosphere(star,1,orbit.b*unit)];
    const cos=Math.cos(angle),sin=Math.sin(angle);
    return (ctx,t)=>{
      const p=orbit.at(t);
      const dx=unit*(cos*p.x-sin*p.y),dy=unit*(sin*p.x+cos*p.y);
      const member=i=>stars[i](ctx,x+dx*(i-orbit.fraction),y+dy*(i-orbit.fraction),t,mark);
      member(1-p.front);member(p.front);
      return p.loss;
    };
  }
  // The host stays at the orbital origin. Its siblings sit outside the planet
  // orbits, with individual inclinations and different amounts of remaining dust.
  function nursery(star,x,y,r,spread,rise,mark){
    const count=star.companions.length+1;
    const offsets=[[0,0],[.96,-.73],[-1,-.38],[.49,1]];
    const members=offsets.slice(0,count).map(([dx,dy],i)=>{
      const id=i?star.id+'/companion/'+(i-1):star.id;
      const radius=r*[1,.61,.80,.46][i];
      const px=x+dx*spread,py=y+dy*rise;
      const angle=(Frontier.random(id+'/cloud-tilt')-.5)*.84;
      const surface=photosphere(star,i,radius);
      return (ctx,t)=>{
        const jet=i===1;
        glow(ctx,px,py,radius*4.8,i===2?'#f572366b':'#f6ae773a');
        if(jet)paintProtostarJets(ctx,px,py,radius*.78,angle,t);
        surface(ctx,px,py,t,mark);
        if(i===1||i===2)paintProtoplanetaryDisk(ctx,px,py,radius*(jet?5.9:4.7),angle,id,radius,true,t,true,72);
      };
    });
    return (ctx,t)=>{for(const draw of members)draw(ctx,t);};
  }
  // Paint these textures in the co-rotating frame. Their projected motion is
  // continuous even when a slower GPU has to stagger the gas simulations.
  SpaceModels.shaders.binaryDust=`
void main(){
  vec2 p=(gl_FragCoord.xy/size-.5)*vec2(3.6,-3.6);
  float r=length(p);
  if(r>1.8){frag=vec4(0.);return;}
  // Two bright limbs of one expanding shock cone. Each radial step is made of
  // older dust that left the wind collision earlier in the orbit.
  float age=r*r/(r+.16)*6.8;
  float azimuth=atan(p.y,p.x+.00001)+age;
  float aperture=mix(.96,.43,smoothstep(0.,1.4,r));
  vec3 pos=vec3(p*5.,seed);
  float cloud=fb(pos,4);
  float curl=fb(pos*3.1+cloud,4);
  float fine=fb(pos*10.+2.*curl,3);
  float wrinkle=.19*cloud+.13*curl+.047*fine;
  float edge=abs(atan(sin(azimuth),cos(azimuth)))-aperture+wrinkle;
  float width=.11+.06*cloud+.11*r;
  float ridge=exp(-abs(edge)/max(width,.055));
  float mist=exp(-abs(edge)*1.6)+.18*exp(-abs(edge+.4)*2.);
  float clumps=max(.065,.65+.94*cloud+.79*curl+.49*fine);
  float falloff=(1.-smoothstep(.97,1.8,r))*exp(-.90*r);
  float density=(ridge*1.14+mist*.33)*falloff*clumps;
  vec3 tone=mix(vec3(1.,.34,.12),vec3(1.,.75,.48),ridge);
  tone=mix(tone,vec3(.69,.85,1.),exp(-r*4.4));
  vec3 c=tone*density+vec3(.39,.55,1.)*exp(-r*9.)*(1.+cloud);
  frag=vec4(c,max(c.r,max(c.g,c.b)));
}`;
  SpaceModels.shaders.binaryTransfer=`
uniform float wind;
void main(){
  // A broad spray of cool red-giant wind or a hotter, tighter gas stream.
  // The flow follows these filaments in the rotating frame.
  vec2 p=gl_FragCoord.xy/size;
  float u=p.x;
  float bend=.92*u*u*(1.-u);
  float width=mix(.053,.133,wind)*(.24+1.6*pow(1.-u,2.))+.012;
  float d=((p.y-.5)*.8-bend)/width;
  float flow=3.*u;
  float coarse=fb(vec3(flow,.86*d,seed),4);
  float strands=fb(vec3(flow*1.84,d*4.+.72*coarse,seed+7.),4);
  float eddy=d+.39*coarse+.17*strands;
  float veil=exp(-sq(eddy)*1.2);
  float knots=max(.12,.72+.81*coarse+.75*strands);
  float wisps=exp(-abs(eddy+.22*strands)*5.);
  float extent=smoothstep(.04,.31,u)*(1.-smoothstep(.96,1.,u));
  float brightness=mix(.69,.31,wind)+.55*u;
  vec3 cool=mix(vec3(.32,.54,1.),vec3(1.,.23,.085),wind);
  vec3 hot=mix(vec3(1.,.74,.44),vec3(.49,.73,1.),wind);
  vec3 gas=mix(cool,hot,smoothstep(.35,.91,u));
  vec3 c=(gas*(.67*veil+.6*wisps)+vec3(1.)*.27*wisps)*knots*extent*brightness;
  frag=vec4(c,max(c.r,max(c.g,c.b)));
}`;
  function interaction(ctx,points,r,kind,id,t,seed){
    const dust=kind==='wr_o_binary',wind=kind==='red_neutron_binary';
    const [a,b]=points;
    const dx=b.x-a.x,dy=b.y-a.y;
    const d=Math.hypot(dx,dy,b.z-a.z);
    const size=Math.max(96,Math.min(dust?704:512,64*Math.ceil((dust?15:5)*r*SpaceModels.pixelScale(ctx)/64)));
    const sprite=SpaceModels.ready&&SpaceModels.sprite(dust?'binaryDust':'binaryTransfer',kind+'/'+id,
      size,dust?size:size*.8,0,1,{seed,wind:Number(wind)});
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    ctx.translate(a.x,a.y);
    ctx.rotate(points.angle);
    ctx.scale(1,points.flatten);
    ctx.rotate(points.phase);
    ctx.scale(d,d);
    if(dust)ctx.translate(.53,0);
    if(sprite){
      if(dust)ctx.drawImage(sprite.image,-1.8,-1.8,3.6,3.6);
      else ctx.drawImage(sprite.image,0,-.4,1,.8);
    }else{
      // Classic renderer. Retain the same shock origin and stream curvature.
      ctx.strokeStyle=dust?'#ffa261':wind?'#ff8b67':'#93ccff';
      for(let i=-5;i<=5;i++){
        ctx.lineWidth=.014+.01*Math.abs(i);
        ctx.globalAlpha=.22/(1+Math.abs(i));
        ctx.beginPath();
        if(dust){
          for(let j=0;j<=96;j++){
            const u=j/66,angle=.61+i*.035-6.8*u*u/(u+.16);
            ctx.lineTo(u*Math.cos(angle),u*Math.sin(angle));
          }
        }else{
          ctx.moveTo(.12,i*.016);
          ctx.bezierCurveTo(.44,i*.012,.70,-.31,1,0);
        }
        ctx.stroke();
      }
    }
    if(dust)glow(ctx,0,0,.24,'#c4ddff91');
    else for(let j=0;j<7;j++){
      // Trace bright knots along the precomputed stream rather than
      // re-rendering a full texture every time the gas advances.
      const u=(seed+j*.618+t*(.24+j*.027))%1;
      const bend=-.92*u*u*(1-u);
      ctx.globalAlpha=.54*Math.sin(Math.PI*u)**2;
      glow(ctx,u,bend+(1-u)*Math.sin(j*3.71)*.05,.011+.005*(j%3),'#d0edff');
    }
    ctx.restore();
  }
  function compactMember(ctx,body,r,p,points,t,seed,crossing){
    const disk=body.type==='Accreting black hole';
    ctx.save();
    ctx.translate(p.x,p.y);
    // Keep the horizon at r, independent of the disk renderer's size cap.
    const scale=r/(disk?16:4.55);
    ctx.scale(scale,scale);
    if(!disk){
      // A Be companion skims the equatorial gas at periastron. A giant's
      // slower, gusty wind produces shorter sporadic feeding pulses instead.
      const flash=crossing?points.activity**3:
        (.48+.52*points.activity)*Math.pow(.5+.5*Math.cos(t*1.77+seed+.97*Math.sin(t*.72)),10);
      if(flash>.005){
        ctx.save();
        ctx.globalCompositeOperation='lighter';
        ctx.globalAlpha*=flash;
        glow(ctx,0,0,62,'#5686ffcd');
        glow(ctx,0,0,18,'#e1faffff');
        ctx.rotate(points.angle);
        ctx.scale(1,.16);
        glow(ctx,0,0,78,'#b3d4ffde');
        ctx.scale(1,.28);
        glow(ctx,0,0,88,'#fffaff');
        ctx.restore();
      }
    }
    paintCompactMotion(ctx,0,0,body.type,body.id,t,disk?80:54,true,points.angle,undefined,false,body.polarVariant);
    ctx.restore();
  }
  function drawBinary(star,radii,mark){
    const kind=star.systemKind;
    const seed=Frontier.random(star.id+'/binary-gas')*28;
    const members=radii.map((r,i)=>{
      const key=i?'companion-'+(i-1):'primary';
      const body=i?{...star.companions[i-1],id:star.id+'/companion/'+(i-1)}:star;
      const compact=body.type==='Accreting black hole'||body.type==='Neutron star';
      const surface=compact?null:photosphere(star,i,r);
      const wind=body.type==='Wolf–Rayet'?stellarSurface(body.id,body.type):null;
      const plane=body.type==='Be star'?beStarPlane(body.id):null;
      let shellTime=-Infinity;
      return (ctx,t,points)=>{
        const p=points[i],{x,y}=p;
        mark?.(key,x,y,r);
        if(compact)return compactMember(ctx,body,r,p,points,t,seed,kind==='be_neutron_binary');
        StellarWeather.behind(ctx,x,y,r,body,t);
        // The slow outer shells barely advance a pixel during a jet sweep.
        if(kind!=='red_neutron_binary'||t<shellTime||t-shellTime>.24)shellTime=t;
        SpaceWorlds.shells(ctx,x,y,r,body.id,shellTime,body.type);
        if(wind)paintWolfRayetLayers(ctx,x,y,r,wind,t);
        if(plane&&kind==='be_neutron_binary'){
          // Align the orbital nodes with the Be equator. The companion
          // appears above and below the same disk as the single-star view.
          ctx.save();ctx.translate(x,y);ctx.rotate(points.angle-plane.angle);
          surface(ctx,0,0,t);
          ctx.restore();
        }else surface(ctx,x,y,t);
        StellarWeather.front(ctx,x,y,r,body,t);
      };
    });
    const interacting=['wr_o_binary','blue_black_hole','red_neutron_binary'].includes(kind);
    const order=members.map((_,i)=>i);
    // The lens and the blue star use different shader devices, so neither
    // sees the other's cost. Stagger expensive texture updates if their
    // combined cost exceeds a frame, never the positions or the gas motion.
    const textureTimes=[-Infinity,-Infinity],cost=[0,0];
    let frame=0,cadence=1;
    return (ctx,t,points)=>{
      if(interacting)interaction(ctx,points,radii[0],kind,star.id,t,seed);
      order.sort((i,j)=>points[i].z-points[j].z);
      if(kind!=='blue_black_hole'){
        for(const i of order)members[i](ctx,t,points);
        return;
      }
      for(const i of order){
        const age=t-textureTimes[i];
        const update=cadence===1||age<0||age>.25||frame%cadence===i;
        const start=performance.now();
        if(update)textureTimes[i]=t;
        members[i](ctx,textureTimes[i],points);
        if(update)cost[i]+=.22*(Math.min(80,performance.now()-start)-cost[i]);
      }
      frame++;
      const total=cost[0]+cost[1];
      if(cadence<4&&total>cadence*26)cadence++;
      if(cadence>1&&total<(cadence-1)*19)cadence--;
    };
  }
  return {name,eclipse,pair,nursery,drawBinary};
})();
