'use strict';

// Both the instrument and the sky use seconds from the orbital animation clock.
const StellarGroups=(()=>{
  const TAU=Math.PI*2;
  const name=star=>star.systemKind==='eclipsing_binary'?'Eclipsing binary':
    star.systemKind==='stellar_nursery'?'Stellar nursery':'';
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
    const sprite=StellarPlasma.prepare(r,body.type,id,false);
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
  return {name,eclipse,pair,nursery};
})();
