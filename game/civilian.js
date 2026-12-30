'use strict';
// Civilian schedules are reconstructed from UTC. Visiting or reloading a system
// neither advances a shipment twice nor leaves an unvisited port frozen in time.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.FrontierTraffic=factory;
})(function(F,{sites,profile,focuses,situation,goods,wallet,wanted,shiftStanding}){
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
      const flight=state.trafficLedger?.[lane.id+'@'+t];
      if(!flight?.destroyed&&(flight?.rescued||!risk(lane,t,alert).diverted))deliveries++;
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
  // A run has the same transponder at either end of its route. Cutters and
  // patrols change crews on a ten minute watch. No random rolls on a hail.
  const callSign=(prefix,key)=>prefix+'-'+(100+Math.floor(F.random(key+'/ident')*900));
  const patrolSprite=owner=>owner==='vane_krupp'?'/faction-vane-krupp-tollkeeper':
    owner==='iron_reavers'?'/faction-iron-reavers-scrapfang':'charter-ion';
  function contacts(s,star,now=Date.now()){
    if(!star||s.location!==star.id||s.interstice||!/^0:0:(?:\d+:)?\d+$/.test(star.id)||
      F.regionName(F.worldPoint(star))!=='Main Bubble'||!F.surveys(s).includes(star.id))return [];
    const traffic=[],network=lanes(s.seed,star),ledger=s.trafficLedger??{};
    const port=sites(s.seed,star,s.warFront)[0];
    const owner=port?.systemOwner??'independent';
    const authority={system:star.id,systemOwner:owner,ownerFaction:owner};
    const add=v=>{
      const record=ledger[v.token];
      if(record?.destroyed)return;
      traffic.push({...v,authority,hostile:!!record?.attacked});
    };
    const shift=(id,kind,title,sprite,prefix,status,items)=>{
      const key=star.id+'/'+id,until=(Math.floor(now/600000)+1)*600000;
      const token=key+'@'+until,code=callSign(prefix,key);
      add({id,kind,name:title+' '+code,code,sprite,status,token,until,cargo:pick(items,token),peer:star.name});
    };
    if(network&&port){
      for(const id of ['inbound','outbound']){
        const lane=network[id],job=journey(lane,now,s.warFront),inbound=id==='inbound';
        if(job.place!==(inbound?'to':'from'))continue;
        // The hull is back at its source just before the next cycle begins.
        const arrival=job.arrival+(job.phase>=.88?lane.period:0);
        const token=lane.id+'@'+arrival,record=ledger[token];
        if(record?.rescued){
          job.raided=job.diverted=false;
          job.status=job.phase<.6?'Escorted':job.phase<.68?'Unloading':'Returning';
        }
        const threatened=inbound&&!record?.attacked&&job.raided&&job.phase<.59;
        const until=arrival+lane.period*(inbound ? .18 : -.38);
        const peer=(inbound?lane.from:lane.to).record.name;
        const {cargo,aid}=job.phase>=.88?journey(lane,arrival,s.warFront):job;
        add({id,name:'Freighter '+lane.code,kind:'freighter',code:lane.code,sprite:lane.sprite,token,job,
          status:threatened?'Under attack':job.status,threatened,cargo,peer,arrival,until,aid,
          bounty:aid?220:140});
      }
      shift('patrol','patrol','Patrol',patrolSprite(owner),'PT','On station',[goods[15],goods[16]]);
      const target=traffic.find(v=>v.threatened);
      if(target){
        const escort=traffic.find(v=>v.id==='patrol');
        if(escort){escort.status='Defending '+target.code;escort.threatened=true;}
        add({id:'pirate',kind:'pirate',code:'Unregistered',name:'Pirate Corsair',sprite:'/enemy-pirate-corsair-interceptor',
          status:'Attacking '+target.code,threatened:true,token:'raider/'+target.token,until:target.arrival-target.job.lane.period*.01});
      }
    }
    const cutters=id=>shift(id,'miner','Survey cutter','mule','MC','Extracting ore',goods.slice(6,15));
    star.planets.filter(b=>b.type==='Asteroid / Proto-belt').slice(0,2).forEach((_,i)=>cutters('field-'+i));
    if(star.disk==='asteroid-belt'){cutters('belt-0');cutters('belt-1');}
    return traffic;
  }

  const attackCost=12,alertMinutes=10;
  const blocked=s=>s.portDock||s.clanDocked||s.home?.docked?'Depart before manoeuvring alongside.':
    s.battle||s.scoop||s.interstice||s.sortie?'Finish your current flight action first.':'';
  function embargo(s,v,now){
    return v.hostile?'Your weapons signature is on their hull. Channel closed.':
      v.threatened?'No transfers under fire.':wanted(s,v.authority,now)?'Patrol alert active. Transfers suspended.':'';
  }
  function offers(s,v,prices=s.marketPrices??{}){
    if(!v.cargo)return [];
    const record=s.trafficLedger?.[v.token];
    const stock=v.cargo;
    const demand=pick((v.kind==='miner'?[15,16,20]:v.kind==='patrol'?[19,20,22]:[15,16,17,18,19,20,21,22])
      .map(i=>goods[i]).filter(g=>g!==stock),v.token+'/needs');
    return [stock,demand].map((item,i)=>{
      const op=i?'sell':'buy',base=prices[item.id]??item.base;
      const price=Math.max(1,Math.round(base*(i?1.14:.94)));
      const held=F.logistics.counts(s.cargo)['g'+item.id]??0;
      const units=i?6:v.kind==='freighter'?12:v.kind==='miner'?8:4;
      const left=Math.max(0,units-(record?.[op]??0));
      const limit=Math.min(left,i?held:Math.min(Math.floor(wallet(s)/price),F.logistics.roomFor(s,'g'+item.id)));
      return {op,item,price,held,left,limit};
    });
  }
  const done=(state,message,kind='trade')=>{
    state.log=[{text:message,kind},...(state.log??[])].slice(0,60);
    return {state,message};
  };
  function book(s,v,now){
    // Retain a previous watch for the market's convoy recovery calculation.
    s.trafficLedger=Object.fromEntries(Object.entries(s.trafficLedger??{}).filter(([,r])=>r.expires>now));
    return s.trafficLedger[v.token]??={expires:Math.max(now,v.arrival||v.until)+(v.kind==='freighter'?2*watch:minute)};
  }
  function act(state,star,cmd,now=Date.now(),prices={}){
    const reason=blocked(state);
    if(reason)return {error:reason};
    const nearby=contacts(state,star,now);
    const v=nearby.find(row=>row.id===cmd.id&&row.token===cmd.token);
    if(!v)return {error:'Contact has left the sector. Hail another ship.'};
    const s=structuredClone(state);
    F.logistics.init(s);
    F.logistics.advance(s,now);
    F.modules.sync(s);
    F.logistics.migrateHold(s.cargo);
    if(['buy','sell'].includes(cmd.op)){
      const hold=embargo(s,v,now);
      if(hold)return {error:hold};
      const offer=offers(s,v,prices).find(o=>o.op===cmd.op&&o.item.id===cmd.goods);
      const n=cmd.quantity;
      if(!offer||!Number.isSafeInteger(n)||n<1||n>offer.limit||cmd.price!==offer.price)
        return {error:'Transfer unavailable. Check price, stock, hold and balance.'};
      const buy=cmd.op==='buy',total=n*offer.price,record=book(s,v,now);
      record[cmd.op]=(record[cmd.op]??0)+n;
      F.logistics.adjustGood(s.cargo,offer.item.id,buy?n:-n);
      s.credits=wallet(s)+(buy?-total:total);
      return done(s,v.code+' · '+(buy?'Bought ':'Sold ')+n+' × '+offer.item.name+' for '+total+' Mr.');
    }
    const assist=cmd.op==='assist';
    if(!assist&&cmd.op!=='attack')return {error:'Unknown traffic order.'};
    if(assist&&(!v.threatened||v.hostile))return {error:'No active distress call on this channel.'};
    const target=assist?nearby.find(row=>row.id==='inbound'&&row.threatened):v;
    if(!target||target.kind==='pirate')return {error:'Intercept the raider to defend the convoy.'};
    if(!assist){
      const record=book(s,target,now);
      if(!record.attacked)shiftStanding(s,target.authority,-attackCost);
      record.attacked=true;
      s.portWanted={system:star.id,faction:target.authority.ownerFaction,until:now+alertMinutes*minute};
    }
    const {name,code,kind,sprite,token,until,arrival,bounty,authority,cargo}=target;
    const traffic={mode:cmd.op,name,code,kind,sprite,token,until,arrival,bounty,authority,cargo,
      title:assist?'Defend '+code:'Intercept '+code};
    s.battle={traffic,enemy:'Pirate',hp:F.opponents.Pirate.hp,hull:s.hullHP,shield:F.modules.stats(s).shield,turn:1,focused:false};
    return done(s,assist?'Defend '+code+' against the raider.':'Weapons hot on '+code+'. Local patrol alerted.','combat');
  }

  function finish(s,v,cmd,extra,now=Date.now()){
    const record=book(s,v,now),assist=v.mode==='assist';
    let message;
    if(assist&&cmd.trafficLost===true){
      record.destroyed=true;
      message=v.code+' was lost to the raider. No escort payment.';
    }else if(cmd.outcome!=='victory'){
      message=cmd.outcome==='defeat'?'Emergency recovery. Hull critical.':'Disengaged from '+v.code+'.';
    }else if(assist&&!record.rescued&&!record.destroyed){
      record.rescued=true;
      s.credits=wallet(s)+v.bounty;
      shiftStanding(s,v.authority,4);
      message=v.code+' is safe. +'+v.bounty+' Mr. Local standing improved.';
    }else if(!assist&&!record.destroyed){
      const salvage=v.kind==='patrol'?0:Math.min(3,offers(s,v)[0].left,F.logistics.roomFor(s,'g'+v.cargo.id));
      record.destroyed=true;
      if(salvage)F.logistics.adjustGood(s.cargo,v.cargo.id,salvage);
      message=v.code+' destroyed. '+(salvage?'Recovered '+salvage+' × '+v.cargo.name+'.':'No cargo recovered.');
    }else message='Engagement concluded.';
    return done(s,message+extra,'combat');
  }
  return {lanes,relief,journey,contacts,blocked,embargo,offers,act,finish,attackCost,alertMinutes};
});
