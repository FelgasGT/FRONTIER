'use strict';
const TrafficView=(()=>{
  const P=FrontierPorts,T=P.traffic,images=new Map(),tau=Math.PI*2;
  const shipURL=id=>id.includes('/')?id.slice(1)+'.webp':'ship-sprites/'+id+'.webp';
  const sprite=id=>{
    if(!images.has(id))images.set(id,Object.assign(new Image(),{src:shipURL(id)}));
    return images.get(id);
  };
  const clamp=x=>Math.max(0,Math.min(1,x));
  const ease=x=>clamp(x)**2*(3-2*clamp(x));
  const band=p=>p.type==='Asteroid / Proto-belt';
  const time=at=>new Date(at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const patrolSprite=owner=>owner==='vane_krupp'?'/faction-vane-krupp-tollkeeper':
    owner==='iron_reavers'?'/faction-iron-reavers-scrapfang':'charter-ion';
  const raider='/enemy-pirate-corsair-interceptor';

  function notice(rows){
    const item=rows.filter(g=>g.target&&g.stock<Math.ceil(.6*g.target))
      .sort((a,b)=>a.stock/a.target-b.stock/b.target)[0];
    if(!item)return '';
    const eta=item.convoy?.next;
    return '<div class="civilian-shortage"><strong>Shortage · '+portEscape(item.name)+'</strong> · '+item.stock+
      ' / '+item.target+' in stock · '+item.sell+' Mr per unit'+(eta?'<br>Shipment from '+portEscape(item.convoy.origin)+
      ' due at '+time(eta):'')+'</div>';
  }
  function board(star,sites,now=Date.now()){
    if(!sites.length||star.id!==state.location)return '';
    const lanes=T.lanes(state.seed,star);
    if(!lanes)return '';
    const row=(image,title,detail,sub)=>'<li class="civilian-run"><img alt="" src="'+shipURL(image)+'"><span><strong>'+
      portEscape(title)+'</strong><small>'+portEscape(detail)+'</small><small>'+portEscape(sub)+'</small></span></li>';
    const inbound=T.journey(lanes.inbound,now,state.warFront);
    let rows='';
    for(const job of [inbound,T.journey(lanes.outbound,now,state.warFront)]){
      const {lane,cargo,status,arrival,aid}=job;
      const nextStop=(job===inbound?'From '+systemName(lane.from.record):'To '+systemName(lane.to.record));
      rows+=row(lane.sprite,lane.code+' · '+status,nextStop+' · '+(aid?'Relief':'Freight'),
        cargo.name+(arrival>now?' · '+time(arrival):''));
    }
    const trouble=inbound.status==='Patrol intercept';
    const owner=sites[0].systemOwner;
    rows+=row(patrolSprite(owner),trouble?'Intercepting raider':'Patrol on station',
      F.factionNames[owner]??'Local militia',trouble?'Escorting '+inbound.lane.code:'Approach corridor');
    if(star.disk==='asteroid-belt'||star.planets.some(band))rows+=row('mule','Mining shift','Belt extraction','Survey cutters');
    return '<li class="orbit-menu-heading">Local traffic</li>'+rows;
  }
  function vessel(ctx,id,x,y,heading,len,ink,alpha=1,throttle=1){
    const image=sprite(id);
    if(!image.naturalWidth||alpha<=0)return;
    ctx.save();ctx.translate(x,y);ctx.rotate(heading+Math.PI/2);ctx.globalAlpha*=alpha;
    const w=len*image.naturalWidth/image.naturalHeight;
    if(throttle>.05){
      const fade=ctx.createLinearGradient(0,len*.4,0,len*(.5+throttle));
      fade.addColorStop(0,ink+'ec');fade.addColorStop(.38,ink+'51');fade.addColorStop(1,ink+'00');
      ctx.fillStyle=fade;ctx.beginPath();
      ctx.moveTo(-w*.27,len*.38);ctx.lineTo(w*.27,len*.38);ctx.lineTo(0,len*(.5+throttle));ctx.fill();
    }
    ctx.drawImage(image,-w*.5,-len*.5,w,len);
    ctx.fillStyle=ink;ctx.fillRect(-w*.15,len*.4,.3*w,Math.max(1,len*.07));ctx.restore();
  }
  function bolt(ctx,x,y,toX,toY,t,ink){
    const dx=toX-x,dy=toY-y;
    ctx.strokeStyle=ink;ctx.lineWidth=1.2;
    ctx.beginPath();ctx.moveTo(x+t*dx,y+t*dy);ctx.lineTo(x+(t+.16)*dx,y+(t+.16)*dy);ctx.stroke();
  }
  function prepare(star,{bodies,stations,x,y,planeAngle,scale,zoom,diskRadius,outerOrbit,photo,still}){
    if(!/^0:0:(?:\d+:)?\d+$/.test(star.id)||F.regionName(F.worldPoint(star))!=='Main Bubble')return null;
    const fields=bodies.filter(b=>band(b.planet)).slice(0,2);
    const belt=star.disk==='asteroid-belt'&&diskRadius;
    const sites=P.sites(state.seed,star,state.warFront);
    if(!sites.length&&!belt&&!fields.length)return null;
    const lanes=sites.length?T.lanes(state.seed,star):null;
    const base=lanes?.inbound.to.site;
    const dock=stations.find(s=>s.site.id===base?.id)??stations[0];
    const colony=bodies.find(b=>b.planet.name===base?.body||b.planet.moons?.some(m=>m.name===base?.body));
    const patrol=patrolSprite(sites[0]?.systemOwner);
    const start=Date.now(),size=Math.min(3,zoom**.7),seed=F.random(star.id+'/work');
    const extent=Math.max(140,outerOrbit*scale*1.16);
    let last=-1,manifest,boardHTML;
    if(lanes)for(const id of [patrol,raider,lanes.inbound.sprite,lanes.outbound.sprite])sprite(id);
    if(fields.length||belt)sprite('mule');
    return ctx=>{
      const now=still?start:Date.now(),t=now/1000;
      ctx.save();ctx.translate(x,y);ctx.rotate(planeAngle);
      if(lanes){
        if(Math.floor(t)!==last){
          last=Math.floor(t);
          manifest=[T.journey(lanes.inbound,now,state.warFront),T.journey(lanes.outbound,now,state.warFront)];
          if(!photo){
            const panel=document.querySelector('#orbital-menu-ports:not([hidden]) [data-civilian-board]');
            if(panel){
              const next=board(star,sites,now);
              if(next!==boardHTML){boardHTML=next;panel.innerHTML=next;}
            }
          }
        }
        const px=(dock?.flightX??colony?.px??0)*scale,py=(dock?.flightY??colony?.py??0)*scale;
        const patrolAngle=t*.064+seed*tau,r=Math.max(41*size,extent*.26);
        let ax=px+r*Math.cos(patrolAngle),ay=py+r*.58*Math.sin(patrolAngle);
        let heading=Math.atan2(.58*Math.cos(patrolAngle),-Math.sin(patrolAngle));
        for(const job of manifest){
          const inbound=job===manifest[0],{lane,arrival}=job;
          const phase=.6+(now-arrival)/lane.period;
          const peer=(inbound?lane.from:lane.to).record;
          const direction=Math.atan2(peer.y-star.y,peer.x-star.x)-planeAngle;
          const c=Math.cos(direction),s=Math.sin(direction);
          const p=inbound?phase-.32:(phase>.8?phase-1:phase);
          if(inbound?(p<0||p>.46):(p<-.12||p>.22))continue;
          const leaving=inbound?p>.30:p>0;
          const progress=clamp(inbound?leaving?(p-.30)/.16:1-p/.28:leaving?p/.22:-p/.12);
          const distance=ease(progress)*extent+12*size+(job.diverted&&inbound?ease((phase-.48)/.12)*.38*extent:0);
          const turn=12*size+Math.sin(progress*Math.PI)*extent*.17;
          const sx=px+c*distance-s*turn,sy=py+s*distance+c*turn*.62;
          const angle=direction+Math.PI*(1-ease((p-(inbound?.28:-.016))/.032));
          vessel(ctx,lane.sprite,sx,sy,angle,15*size,job.aid?'#66ffd2':'#9bdcff',ease((1-progress)/.11),Math.min(1,progress*3));
          if(!inbound||!job.raided)continue;
          const intercept=ease((phase-.32)/.10)*(1-ease((phase-.54)/.13));
          const angleIn=direction+(.45-phase)*9;
          const d=(1-intercept)*extent+size*25;
          const rx=sx+Math.cos(angleIn)*d,ry=sy+Math.sin(angleIn)*d*.55;
          ax+=(sx-ax-Math.sin(angleIn)*size*25)*intercept;
          ay+=(sy-ay+Math.cos(angleIn)*size*25)*intercept;
          if(intercept>.55)heading=Math.atan2(ry-ay,rx-ax);
          vessel(ctx,raider,rx,ry,angleIn+Math.PI*ease((.55-phase)/.03),11*size,'#ff815b',intercept,.88);
          if(intercept>.94){
            if(t%1.3<.45)bolt(ctx,ax,ay,rx,ry,(t%1.3)/.45,'#9bfcff');
            if(t%1.9<.3)bolt(ctx,rx,ry,ax,ay,(t%1.9)/.3,'#ff9158');
          }
        }
        vessel(ctx,patrol,ax,ay,heading,13*size,'#7cfcff',.96,.6);
      }
      const cutter=(bx,by,i)=>{
        const a=t*.107+seed*tau+i*2.7;
        const sx=bx+Math.cos(a)*size*19,sy=by+Math.sin(a)*size*14;
        const active=Math.sin(t*.8+i*2.3);
        if(active>0){
          ctx.globalAlpha=.35+active*.35;ctx.strokeStyle='#ffcb6e';ctx.lineWidth=.85;
          ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(bx,by);ctx.stroke();
          ctx.fillStyle='#ffdc8a';ctx.fillRect(bx-1,by-1,2,2);
          ctx.globalAlpha=1;
        }
        vessel(ctx,'mule',sx,sy,Math.atan2(by-sy,bx-sx),10*size,'#ffce87',.96,.22);
      };
      fields.forEach(({px,py},i)=>cutter(px*scale,py*scale,i));
      if(belt)for(let i=0;i<2;i++){
        const angle=t*.011+i*3.1+seed*tau;
        cutter(Math.cos(angle)*belt*.88*scale,Math.sin(angle)*belt*.88*.23*scale,i+2);
      }
      ctx.restore();
    };
  }
  return {notice,board,prepare};
})();
