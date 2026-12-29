'use strict';
// A single ephemeris for the chart, jump, component view and catalogue.
// Units here are display units. Physical AU and days stay on the system record.
(function(root,factory){
  if(typeof module==='object')module.exports=factory;
  else root.BinaryOrbits=factory(root.Frontier);
})(globalThis,function(F){
  const turn=2*Math.PI;
  const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
  // Nominal separation in primary radii, projected thickness, minimum cinematic period.
  const scales={
    wr_o_binary:[5,.71,29],be_neutron_binary:[4.6,.45,23],double_white_dwarf:[4.25,.63,13],
    blue_black_hole:[4.15,.67,25],red_neutron_binary:[3.7,.68,30],
    wide_binary:[7,.66,620],circumbinary:[4.5,.62,30],hierarchical_triple:[4.5,.62,30]
  };
  function orbit(key,axis,eccentricity,flat,seconds,ma,mb){
    const e=clamp(eccentricity||0,0,.92),b=axis*Math.sqrt(1-e*e);
    const shares=[-mb/(ma+mb),ma/(ma+mb)],start=F.random(key+'/phase')*turn;
    const depth=Math.sqrt(1-flat*flat);
    function at(t){
      const mean=(start+t*turn/seconds)%turn;
      let E=e>.75?Math.PI:mean;
      for(let i=0;i<6;i++)E-=(E-e*Math.sin(E)-mean)/(1-e*Math.cos(E));
      const x=axis*(Math.cos(E)-e),y=b*Math.sin(E);
      const points=shares.map(k=>({x:k*x,y:k*y*flat,z:k*y*depth}));
      points.phase=Math.atan2(y,x);
      points.activity=Math.exp((Math.cos(points.phase)-1)*5);
      return points;
    }
    function guides(ctx,center,relative=false){
      for(const k of relative?[1]:shares){
        const x=center.x-k*axis*e,rx=Math.abs(k)*axis;
        ctx.moveTo(x+rx,center.y);
        ctx.ellipse(x,center.y,rx,b*Math.abs(k)*flat,0,0,turn);
      }
    }
    // Bounds viewed in the planetary plane. A more face-on stellar orbit
    // can otherwise cross a planet's path in projection at quadrature.
    const boundsInPlane=pitch=>shares.map(k=>Math.abs(k)*(axis*e+Math.max(axis,b*flat/pitch)));
    return {at,guides,boundsInPlane,periastron:seconds*(1-start/turn),bounds:shares.map(k=>Math.abs(k)*axis*(1+e)),seconds};
  }
  function layout(star,angle,focus=false,pitch=.31){
    const kind=star.systemKind;
    if(!Object.hasOwn(scales,kind)||!star.companions?.length)return null;
    const [separation,flatten,period]=scales[kind];
    const wide=kind==='wide_binary',triple=kind==='hierarchical_triple';
    const [B,C]=star.companions;
    const a=star.primaryMass,b=B.mass;
    const ratio=body=>clamp(((body.diameterKm||1)/(star.diameterKm||1))**.45,.29,1.55);
    const R=18;
    const secondary={wr_o_binary:clamp(ratio(B),1.15,1.55),be_neutron_binary:.1,
      blue_black_hole:.235,red_neutron_binary:.09,double_white_dwarf:clamp(ratio(B),.8,1.14)};
    const radii=[R,R*(secondary[kind]??ratio(B))];
    if(triple)radii.push(R*ratio(C));
    const e=star.binaryEccentricity||0;
    // Leave room for both photospheres through conjunction, even for high e.
    const clearance=(R+radii[1])*1.15;
    const axis=Math.max(R*separation,clearance/(1-e),clearance/(flatten*(1-e*e)));
    const compressed=(days,base)=>base*(.92+.072*Math.log10(1+days));
    const innerPeriod=compressed(star.binaryPeriodDays,period);
    const makeInner=distance=>orbit(star.id+'/binary',distance,e,flatten,innerPeriod,a,b);
    let inner=makeInner(axis);
    const centralExtent=Math.max(...inner.bounds.map((v,i)=>v+radii[i]));
    const floors=wide?radii.map(r=>(r+3)/pitch):
      [Math.max(...inner.boundsInPlane(pitch).map((v,i)=>v+(radii[i]+3)/pitch))];
    const paths=[],limits=wide?[...radii]:[centralExtent+10];
    // Order by physical radius around each parent without reordering saved body IDs.
    const planets=focus?[]:star.planets??[];
    const indices=planets.map((_,i)=>i).sort((i,j)=>planets[i].orbitAu-planets[j].orbitAu);
    for(const i of indices){
      const host=wide?planets[i].hostIndex:0;
      const orbit=Math.max(limits[host],floors[host])+19;
      paths[i]={orbit,host:wide?host:-1};
      limits[host]=orbit;
    }
    // Unattached signals belong to the primary in wide pairs, or to the
    // inner pair in shared systems. Keep the framing independent of visits.
    const contacts={anchor:wide?0:'center',inner:floors[0],outer:Math.max(floors[0]+22,limits[0]+6),pitch};
    if(!focus)limits[0]=contacts.outer;
    let outer=null;
    if(wide){
      const extent=limits[0]+Math.max(limits[1]+24,focus?0:floors[1]);
      inner=makeInner(Math.max(axis,extent/(1-e),extent*.58/(flatten*(1-e*e))));
    }
    if(triple){
      const e2=star.outerEccentricity||0;
      const extent=limits[0]+Math.max(radii[2]+30,focus?0:(radii[2]+3)/pitch);
      const distance=Math.max(axis*2.35,extent/(1-e2),extent*.65/(.72*(1-e2*e2)));
      outer=orbit(star.id+'/tertiary',distance,e2,.72,compressed(star.outerPeriodDays,620),a+b,C.mass);
    }
    const zero={x:0,y:0,z:0};
    function at(t=0){
      const points=inner.at(t);
      points.center=zero;
      if(outer){
        const [center,third]=outer.at(t);
        for(const point of points){point.x+=center.x;point.y+=center.y;point.z+=center.z;}
        points.push(third);
        points.center=center;
      }
      points.angle=angle;
      points.flatten=flatten;
      return points;
    }
    function guides(ctx,points){
      // Draw the wide companion's path relative to the moving host. Its
      // barycentric trace by itself would sweep across that host's planets.
      outer?.guides(ctx,points.center,true);
      inner.guides(ctx,wide?points[0]:points.center,wide);
    }
    function screen(points,x,y,scale){
      const c=Math.cos(angle)*scale,s=Math.sin(angle)*scale;
      const projected=points.map(p=>({x:x+c*p.x-s*p.y,y:y+s*p.x+c*p.y,z:p.z*scale}));
      for(const key of ['phase','activity','angle','flatten'])projected[key]=points[key];
      return projected;
    }
    // Fit a full cycle rather than resizing the camera as the components pass.
    const height=(distance,flat)=>distance*Math.hypot(Math.sin(angle),flat*Math.cos(angle));
    const pathHeight=r=>height(r,pitch)+9;
    let halfWidth,halfHeight;
    if(wide){
      halfWidth=Math.max(...inner.bounds.map((r,i)=>r+limits[i]+8));
      halfHeight=Math.max(...inner.bounds.map((r,i)=>height(r,flatten)+Math.max(pathHeight(limits[i]),radii[i]*1.35)));
    }else{
      const stars=Math.max(...inner.bounds.map((r,i)=>height(r,flatten)+radii[i]*1.3));
      halfWidth=limits[0];
      halfHeight=Math.max(stars,pathHeight(limits[0]));
      if(outer){
        halfWidth=Math.max(outer.bounds[0]+halfWidth,outer.bounds[1]+radii[2]*1.45);
        halfHeight=Math.max(height(outer.bounds[0],.72)+halfHeight,height(outer.bounds[1],.72)+radii[2]*1.45);
      }
    }
    return {radii,paths,contacts,at,screen,guides,halfWidth,halfHeight,period:innerPeriod,
      outerPeriod:outer?.seconds,periastron:inner.periastron};
  }
  function duration(days){
    const years=days/365.25;
    const [n,unit]=days<1?[days*24,'h']:days<365.25?[days,'d']:[years,'yr'];
    return n.toLocaleString('en-US',{maximumSignificantDigits:3})+' '+unit;
  }
  function elements(star,outer=false){
    const axis=outer?star.outerSeparationAu:star.binarySeparationAu;
    const e=outer?star.outerEccentricity:star.binaryEccentricity;
    const days=outer?star.outerPeriodDays:star.binaryPeriodDays;
    return axis.toLocaleString('en-US',{maximumSignificantDigits:4})+' AU · '+duration(days)+' · e '+e.toFixed(2);
  }
  const hostName=body=>body.hostIndex===-1?'A + B':body.hostIndex===0?'A':body.hostIndex===1?'B':'';
  return {layout,elements,hostName,duration};
});
