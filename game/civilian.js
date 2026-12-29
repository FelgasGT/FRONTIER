'use strict';
// Civilian schedules are reconstructed from UTC. Visiting or reloading a system
// neither advances a shipment twice nor leaves an unvisited port frozen in time.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.FrontierTraffic=factory;
})(function(F,{sites,profile,focuses,situation,goods}){
  const cells=new Map(),minute=60000,watch=12*60*minute;
  const pick=(list,key)=>list[Math.floor(F.random(key)*list.length)];

  // Keep the work bounded to the twelve records in one chart. A port gets one
  // regular inbound run and sends another boat on to the next inhabited system.
  function lanes(seed,star){
    if(!star||!seed||!F.isMorrow||!/^0:0:(?:\d+:)?\d+$/.test(star.id)||
      F.regionName(F.worldPoint(star))!=='Main Bubble')return null;
    const {cell}=F.address(star.id),key=seed+'/'+cell;
    if(!cells.has(key)){
      const stops=[];
      for(const row of F.catalog(seed,0,0,cell)){
        if(row.type==='Rogue system'||F.regionName(F.worldPoint(row))!=='Main Bubble')continue;
        const system=F.generateSystem(seed,row),ports=sites(seed,system);
        const site=ports.find(port=>port.services.includes('market'))||ports[0];
        if(!site)continue;
        const {focus,population}=profile(system,site);
        stops.push({record:row,site,focus,population});
      }
      const network=new Map();
      if(stops.length>1){
        const cx=stops.reduce((s,p)=>s+p.record.x,0)/stops.length;
        const cy=stops.reduce((s,p)=>s+p.record.y,0)/stops.length;
        const angle=p=>Math.atan2(p.record.y-cy,p.record.x-cx);
        stops.sort((a,b)=>angle(a)-angle(b));
        for(let i=0;i<stops.length;i++){
          const to=stops[i],from=stops[(i+stops.length-1)%stops.length];
          const id=key+'/lane/'+to.record.id;
          const imports=focuses[to.focus][1].filter(n=>n<25);
          const matched=focuses[from.focus][0].filter(n=>imports.includes(n));
          // A regional distributor can transship goods it doesn't make locally.
          const regular=pick(matched.length?matched:imports,id+'/manifest');
          const period=(to.population>=1e7?2:to.population>=1e5?3:6)*minute;
          const code='FT-'+String(Math.floor(100+900*F.random(id+'/code')));
          const sprite=pick(['argosy-ion','bulk-hauler','kiln-ion'],id+'/hull');
          const lane={id,to,from,period,regular,code,sprite,offset:Math.floor(F.random(id+'/offset')*period)};
          network.set(to.record.id,{...network.get(to.record.id),inbound:lane});
          network.set(from.record.id,{...network.get(from.record.id),outbound:lane});
        }
      }
      if(cells.size>=128)cells.delete(cells.keys().next().value);
      cells.set(key,network);
    }
    return cells.get(key).get(star.id)??null;
  }

  // During a shortage one ship every half hour is requisitioned for relief.
  // Convoys that turn back under fire do not reduce prices or replenish stock.
  const slot=30*minute;
  function risk(lane,arrival,alert){
    const key=lane.id+'/'+arrival;
    const raided=F.random(key+'/raid')<(alert?.54:.17);
    return {raided,diverted:raided&&F.random(key+'/escape')<(alert?.45:.22)};
  }
  function consignments(lane,now,front){
    const {record,site}=lane.to;
    const info=situation(record,site,now,front);
    const alert=!!info.cargo;
    const offset=lane.offset+lane.period*Math.floor((slot/lane.period)*F.random(lane.id+'/relief'));
    const arrival=offset+Math.floor((now-offset)/slot)*slot;
    const next=arrival+slot;
    return {info,alert,arrival,next};
  }
  function relief(state,star,now,since,commodity){
    const lane=lanes(state.seed,star)?.inbound;
    if(!lane)return null;
    const {arrival,next,alert,info}=consignments(lane,now,state.warFront);
    if((info.cargo??String(lane.regular))!==commodity)return null;
    let deliveries=0;
    // Outside disruptions one of the regular runs releases reserve cargo for
    // public sale. Keep last watch's deliveries when the clock rolls over.
    const start=alert?info.epoch*watch:0;
    for(let t=arrival;t>since&&t>=start&&deliveries<32;t-=slot){
      if(!risk(lane,t,alert).diverted)deliveries++;
    }
    return {deliveries,next:next<info.until?next:null,code:lane.code,origin:lane.from.record.name,aid:alert};
  }
  function journey(lane,now,front){
    const {period,offset}=lane;
    // Drop happens at 60% of the flight. The last leg ferries the empty hull home.
    const arrival=offset+Math.floor((now-offset)/period+.4)*period;
    const phase=.6+(now-arrival)/period;
    const {info,alert,arrival:reserved}=consignments(lane,arrival,front);
    const aid=alert&&reserved===arrival;
    const cargo=goods[aid?info.cargo:lane.regular];
    const {raided,diverted}=risk(lane,arrival,alert);
    const place=phase<.22||phase>=.88?'from':phase>=.32&&phase<.78?'to':'transit';
    const status=phase<.22?'Outbound':phase<.32?'In transit':phase<.6?'Inbound':phase<.68?'Unloading':'Returning';
    return {lane,phase,place,aid,cargo,raided,diverted,arrival,
      status:raided&&phase>=.39&&phase<.54?'Patrol intercept':diverted&&phase>=.54?'Turned back':status};
  }
  return {lanes,relief,journey};
});
