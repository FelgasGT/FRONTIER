'use strict';

// Contact tracks live in orbital-plane coordinates. Both the guide and the
// moving target use the same projected ellipse, with the primary at one focus.
(function(root,factory){
  if(typeof module==='object')module.exports=factory;
  else root.ContactView=factory(root.Frontier);
})(globalThis,function(F){
  const turn=2*Math.PI;
  function track(system,row,extent,speed,band){
    const roll=key=>F.random(system+'/'+(row.orbitKey??row.id)+'/flight/'+key);
    const formation=row.kind==='patrol'||row.kind==='front';
    const eccentricity=formation ? .035+roll('e')*.04 : .065+roll('e')*.12;
    const bearing=/relief|alien/i.test(row.encounter||row.name) ? .42 : -.45;
    const angle=band?0:(roll('plane')-.5)*.24;
    const flat=band?.pitch??(.285+.145*roll('pitch'));
    const placement=roll('orbit'),fraction=(formation ? .61 : .75)+placement*.235;
    const a=band?band.inner+(band.outer-band.inner)*(.2+.6*placement):
      extent(angle,flat)*fraction/(1+eccentricity);
    // Both apsides must fit inside the assigned binary's planetary zone.
    const e=band?Math.min(eccentricity,Math.min(a-band.inner,band.outer-a)/a):eccentricity;
    const b=a*flat*Math.sqrt(1-e*e);
    const rotation=Math.cos(angle),sine=Math.sin(angle);
    const cx=-a*e*rotation,cy=-a*e*sine;
    const phase=turn*roll('phase');
    // Drift at the pace of other outer-system contacts. Limit the speed
    // spread so a compact track doesn't lap its neighbours during a scan.
    const rate=turn*speed/(280+70*placement);
    function at(t){
      const mean=(phase+t*rate)%turn;
      let E=mean;
      for(let i=0;i<3;i++)E-=(E-e*Math.sin(E)-mean)/(1-e*Math.cos(E));
      const u=Math.cos(E),v=Math.sin(E);
      return {x:cx+a*u*rotation-b*v*sine,y:cy+a*u*sine+b*v*rotation,near:v>=0,
        heading:formation?angle+Math.atan2(b*u,-a*v)+Math.PI/2+bearing:0};
    }
    function arc(path,near){
      const sign=near?1:-1;
      path.moveTo(cx+sign*a*rotation,cy+sign*a*sine);
      path.ellipse(cx,cy,a,b,angle,near?0:Math.PI,near?Math.PI:turn);
    }
    return {at,arc,rate};
  }

  function orbits(art,rows,scene){
    const {ctx,width,height}=art;
    const {id,plane,framing,scale,zoom,x,y,photo,lines,speed,band,centralRadius}=scene;
    const cos=Math.cos(plane),sin=Math.sin(plane);
    const extent=(angle,flat)=>Math.min(width*.43,height*.272/Math.hypot(Math.sin(angle+plane),flat*Math.cos(angle+plane)))/framing;
    const markers=new Map(Array.from(ctx.canvas.parentElement.querySelectorAll('.space-contact'),b=>[b.dataset.orbitalContact,b]));
    const targets=rows.filter(r=>r.area==='space').map(row=>{
      const marker=markers.get(row.id);
      const path=row.id==='maw'?null:track(id,row,extent,speed,band);
      const size=(row.id==='maw'?30:['derelict','front'].includes(row.id)?24:18)*Math.min(2.5,Math.pow(zoom,.65));
      if(marker)marker.style.setProperty('--extent',Math.max(32,size+8)+'px');
      return {row,path,size,marker};
    });
    function guide(near){
      if(!lines||photo||!targets.some(t=>t.path))return null;
      const arcs=new Path2D();
      for(const {path} of targets)path?.arc(arcs,near);
      return arcs;
    }
    const front=guide(true),back=guide(false);
    function guides(near,components){
      const line=near?front:back;
      if(!line)return;
      ctx.save();
      const origin=components?.[band?.anchor];
      if(origin)ctx.translate(origin.x,origin.y);
      ctx.strokeStyle='#e6c69061';
      ctx.lineWidth=.9/scale;
      ctx.setLineDash([4/scale,5/scale]);
      ctx.stroke(line);
      ctx.restore();
    }
    function draw(near,time,components){
      const origin=components?.[band?.anchor];
      for(const {row,path,size,marker} of targets){
        const p=path?path.at(time):{x:centralRadius?-centralRadius-9-size/scale:0,y:0,near:true,heading:0};
        if(p.near!==near)continue;
        if(origin){p.x+=origin.x;p.y+=origin.y;}
        const left=x+scale*(p.x*cos-p.y*sin),top=y+scale*(p.x*sin+p.y*cos);
        const outside=left<-size||left>width+size||top<-size||top>height+size;
        if(marker){
          if(marker.hidden!==outside)marker.hidden=outside;
          if(!outside)marker.style.transform='translate3d('+left+'px,'+top+'px,0) translate(-50%,-50%)';
        }
        if(outside)continue;
        ctx.save();
        ctx.translate(p.x,p.y);
        ctx.rotate(p.heading);
        ContactArt.draw(ctx,row,0,0,size/scale,time);
        ctx.restore();
      }
    }
    return {guides,draw};
  }

  // Floating targets use the same reticle as contacts in open space.
  function field(art,rows,x,y,r){
    const panel=art.ctx.canvas.parentElement;
    const controls=Array.from(panel.querySelectorAll('.field-target'));
    const targets=rows.map((row,i)=>{
      const target=controls.find(b=>b.dataset.orbitalContact===row.id);
      const px=x+r*((i%2 ? .14 : -.32)+F.random(row.id+'/drift')*.22);
      const py=y+r*((i%2 ? .29 : -.34)+(i>1 ? .26 : 0));
      if(target){
        target.style.left=px+'px';target.style.top=py+'px';
        target.style.setProperty('--extent',Math.max(32,Math.min(74,r*.32)+8)+'px');
      }
      return {row,px,py};
    });
    return time=>{
      for(const {row,px,py} of targets)ContactArt.draw(art.ctx,row,px,py,Math.min(74,r*.32),time);
    };
  }

  function detail(art,focus,photo,animate,still){
    const {ctx,width,height}=art,row=focus.contact;
    const panel=ctx.canvas.parentElement;
    const top=photo?0:panel.querySelector('.claude-rail')?.offsetHeight||height*.06;
    const bottom=photo?height:height-(panel.querySelector('.claude-dash')?.offsetHeight||height*.26);
    const info=panel.querySelector('.orbital-signal-card')?.offsetWidth||0;
    const consoleHeight=panel.querySelector('.orbital-faint-tuning .scan-console')?.offsetHeight||0;
    const available=bottom-top-consoleHeight;
    const x=(width-info*.60)/2,y=top+available/2;
    const size=Math.max(1,Math.min(available*.78,(width-info)*.64));
    const origin=!photo&&!still&&focus.arrival;
    // Keep the foreground readable and render the defocused field only once.
    const dust=row.area==='field';
    if(dust){
      ctx.save();
      ctx.globalAlpha=.52;
      ctx.filter='blur(3px)';
      paintOrbitalFragments(ctx,x+size*.23,y-size*.19,size*.94,row.bodyType,row.site,0);
      ctx.restore();
    }
    const veil=ctx.createRadialGradient(x,y,0,x,y,size*.92);
    veil.addColorStop(0,'#00030bc2');veil.addColorStop(.64,'#050a1466');veil.addColorStop(1,'#080d1700');
    ctx.fillStyle=veil;ctx.fillRect(0,0,width,height);
    const flecks=dust?Array.from({length:86},(_,i)=>{
      const roll=k=>F.random(row.id+'/mote/'+i+'/'+k);
      return {x:roll('x'),y:roll('y'),d:.25+.75*roll('depth')};
    }):[];
    const draw=time=>{
      const progress=origin?Math.min(1,(performance.now()-origin.start)/560):1;
      const f=1-(1-progress)**3;
      const sx=x+(origin?origin.x*width-x:0)*(1-f);
      const sy=y+(origin?origin.y*height-y:0)*(1-f);
      const span=size*(.055+.945*f);
      if(dust){
        ctx.save();
        ctx.fillStyle='#ffddb7';
        for(const m of flecks){
          const px=((m.x+time*.009*m.d)%1)*width;
          const py=(m.y-.5)*size*1.26+y+Math.sin(m.x*turn+time*.07)*12;
          ctx.globalAlpha=.12+.27*m.d;
          ctx.fillRect(px,py,2*m.d,1.3*m.d);
        }
        ctx.restore();
      }
      if(origin?.frame){
        if(progress===1)origin.frame=null;
        else{
          const zoom=1+3*f*f;
          ctx.save();
          ctx.globalAlpha=(1-f)**.86;
          ctx.drawImage(origin.frame,sx-origin.x*width*zoom,sy-origin.y*height*zoom,width*zoom,height*zoom);
          ctx.restore();
        }
      }
      ContactArt.drawClose(ctx,row,sx,sy,span,time);
    };
    if(still)draw(0);
    else animate(art,draw);
  }
  return {track,orbits,field,detail};
});
