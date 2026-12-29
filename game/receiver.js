'use strict';
// Each triangulated source is a one-use destination outside the stellar catalogue.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.Radio=factory(Frontier,FrontierPorts);
})(function(F,ports){
  const arrays=[
    ['Basic receiver',25,50,0,50],['Signal array I',15,150,180,80],['Signal array II',8,350,480,110],
    ['Signal array III',4,700,1100,150],['Experimental array',2,1500,2400,200]
  ].map(([name,error,range,cost,infrared])=>({name,error,range,cost,infrared}));
  const kinds={
    civilian:['Civilian traffic','Packet relay',0,'“…holding at marker six. Tell the night shift we still have their coffee.”'],
    distress:['Distress beacon','Drifting lifeboat',1,'“Our glass is frosting over. We can see your running lights.”'],
    military:['Military burst','Concealed listening post',2,'“Patrol actual. We have an unidentified return inside the exclusion zone.”'],
    salvage:['Salvage beacon','Split freight carrier',3,'Cargo latches report green. The ship is in two pieces.'],
    mining:['Mining telemetry','Unattended ore tug',3,'“Hopper limit reached. Crew override requested.” The crew rotation ended 38 years ago.'],
    science:['Research telemetry','Dark matter observatory',2,'A century of gravitational measurements repeats in eleven seconds.'],
    ancient:['Ancient sequence','The empty orrery',5,'The orbits are correct. Every star is missing.'],
    returning:['The Returning Signal','Broken survey vessel',5,'“If you can hear us, stop listening. It learns the distance.”'],
    cartographer:['The Cartographer','Ancient navigation probe',2,'An open socket. A map with one bright point and thousands of unlit ones.'],
    organism:['The Organism','Biological lattice',4,'Something the size of a city contracts when your ranging pulse hits it.']
  };
  const anomalies=['returning','cartographer','organism'];
  const tau=Math.PI*2;
  const point=s=>s.interstice??F.worldPoint(F.originFor(s));
  const array=s=>arrays[s.radio?.tier??0];
  const zone=s=>s.galaxy+'/'+s.sector;
  const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
  const bearing=a=>((a*180/Math.PI+450)%360);
  const sameChart=(s,t)=>t?.zone===zone(s);
  const systems=(s,p,d)=>F.visibleCatalog(s,p,d,[],F.catalog,0,()=>true);
  // An ordinary jump already records both observing positions, including on old saves.
  // The infrared comparison is independent of the receiver's tracked radio frequency.
  function previous(s){
    const leg=s.recentJumps?.at(-1);
    if(s.interstice||typeof leg?.from!=='string'||leg.to!==s.location||leg.from===leg.to)return null;
    const origin=F.address(leg.from);
    return origin.galaxy===s.galaxy&&origin.sector===s.sector?leg.from:null;
  }
  const parallaxRange=s=>array(s)?.infrared??arrays[0].infrared;
  const sweepKinds={
    lens:{name:'Gravitational lens',hint:'Distorted star field',pay:95},
    closing:{name:'The Approaching Signal',hint:'Unstable distance',pay:160}
  };
  // A lens is a local sightline, not a new star to navigate to. Revisiting from
  // another direction changes the exposure but never rerolls the sightline.
  function sweepEffect(s,field,from){
    if(field.effect===undefined){
      const key=s.seed+'/parallax-effects/'+s.location,roll=F.random(key);
      if(roll>=.032){field.effect=null;return null;}
      const effect=roll<.006?'closing':'lens',id=effect+'/'+s.location,seed=key+'/'+from;
      field.effect=Object.freeze({id,effect,name:sweepKinds[effect].name,seed,
        ly:12+F.random(key+'/range')*34,baseline:field.baseline,from:field.from,
        source:Math.floor(F.random(seed+'/point')*7)});
    }
    const fix=field.effect;
    if(!fix||(fix.effect==='closing'?s.radio?.stories?.closing:s.radio?.lenses?.includes(s.location)))return null;
    return fix;
  }
  // Cache only geometry. Two pilots at the same position can have different discoveries.
  const fields=new Map();
  function parallax(s,filter=''){
    const from=previous(s);
    if(!from||!F.isMorrow(s.galaxy,s.sector))return null;
    const radius=parallaxRange(s),key=[s.seed,from,s.location,radius].join('|');
    let field=fields.get(key);
    if(!field){
      const a=F.recordAt(s.seed,from),b=F.originFor(s);
      if(!a||!b)return null;
      const baseline=F.navigationDistance(a,b);
      if(!baseline)return null;
      const candidates=F.nearbyRogues(s,F.worldPoint(b),radius)
        .map(star=>({star,ly:F.navigationDistance(b,star)}))
        .sort((a,b)=>a.ly-b.ly);
      field={baseline,from:a.name,candidates};
      if(fields.size>=32)fields.delete(fields.keys().next().value);
      fields.set(key,field);
    }
    if(filter==='effect')return sweepEffect(s,field,from);
    const pick=field.candidates.find(({star})=>!F.chartable(s,star));
    if(!pick)return filter==='rogue'?null:sweepEffect(s,field,from);
    if(!pick.fix){
      const {star,ly}=pick,planets=F.generateSystem(s.seed,star).planets;
      const seed=[s.seed,'parallax',from,s.location,star.id].join('/');
      pick.fix=Object.freeze({id:star.id,name:star.name,ly,seed,baseline:field.baseline,from:field.from,
        source:Math.floor(F.random(seed+'/point')*7),type:planets[0].type,bodies:planets.length,
        rogueKind:star.rogueKind??null,moons:planets[0].moons?.length??0});
    }
    return pick.fix;
  }
  const isLocked=t=>!!t?.locked;
  const serial=t=>Math.round(t.freq*10).toString().padStart(4,'0');
  const label=t=>anomalies.includes(t.kind)&&!isLocked(t)?'Unidentified carrier':kinds[t.kind][0];
  function classify(key,bubble){
    const roll=F.random(key+'/kind');
    if(roll<(bubble?.01:.08))return anomalies[Math.floor(F.random(key+'/story')*3)];
    if(roll<(bubble?.05:.28))return 'ancient';
    if(roll<(bubble?.10:.52))return 'science';
    if(roll<(bubble?.16:.64))return 'mining';
    if(roll<(bubble?.25:.86))return 'salvage';
    if(roll<(bubble?.35:.91))return 'military';
    if(roll<(bubble?.55:1))return 'distress';
    return 'civilian';
  }
  function source(s,host,kind){
    const p=F.worldPoint(host),key=s.seed+'/rx/'+host.id;
    const a=F.random(key+'/axis')*tau,d=3+5*F.random(key+'/gap');
    const bubble=!F.isMorrow(s.galaxy,s.sector)||F.distance(p,F.mainBubble)<=F.mainBubble.radius;
    return {id:host.id,zone:zone(s),kind:kind||classify(key,bubble),
      freq:Math.round((4+92*F.random(key+'/freq'))*10)/10,
      x:p.x+d*Math.cos(a),y:p.y+d*Math.sin(a),readings:[]};
  }
  // A quiet sky stays quiet across reloads and return trips. On a hit, keep
  // only the source id so array upgrades cannot move an existing contact.
  function detect(s){
    const r=s.radio,key=s.seed+'/radio/'+s.location;
    if(r?.track||r?.detections?.[s.location]||F.random(key)>=.20)return;
    const origin=point(s),tier=r?.tier??0;
    // Sample one reachable patch rather than enumerating a 1,500 ly disk.
    // The host gives the temporary site a real star within 8 ly for transit.
    const band=Math.floor(F.random(key+'/band')*(tier+1));
    const lo=arrays[band-1]?.range??0,hi=arrays[band].range;
    const a=F.random(key+'/axis')*tau,d=band?(lo+hi)*.5:0;
    const center={x:origin.x+d*Math.cos(a),y:origin.y+d*Math.sin(a)};
    const pool=systems(s,center,band?38:58).filter(v=>v.type!=='Rogue system')
      .map(v=>source(s,v)).filter(t=>F.distance(origin,t)<=hi);
    const t=pool[Math.floor(F.random(key+'/source')*pool.length)];
    if(!t||r?.resolved?.includes(t.id)||r?.stories?.[t.kind]||Object.values(r?.detections||{}).includes(t.id))return;
    ((s.radio??={}).detections??={})[s.location]=t.id;
    log(s,'Transmission detected at '+F.originFor(s).name+' · Open Scanner → Long range.');
  }
  function detection(s){
    const r=s.radio,id=r?.detections?.[s.location];
    if(!id||s.interstice||r.track||r.resolved?.includes(id))return null;
    const host=F.recordAt(s.seed,id);
    if(!host)return null;
    const t=source(s,host);
    return r.stories?.[t.kind]||F.distance(point(s),t)>array(s).range?null:t;
  }
  const hasDetection=s=>!!detection(s);
  function contacts(s){
    if(s.interstice)return [];
    const t=s.radio?.track||detection(s);
    return t?[t]:[];
  }
  // Bearing only, never velocity. Check the baseline and crossing angle before accepting a fix.
  function reason(s,t,p=point(s)){
    if(!sameChart(s,t))return 'Return to the chart where you recorded the signal.';
    if(isLocked(t))return 'Source localized.';
    if(F.distance(p,t)>array(s).range)return 'Outside receiver range. Return toward your last fix.';
    if(t.readings.some(r=>F.distance(p,r)<2))return 'Move at least 2 ly from your previous readings.';
    if(t.readings.length===2){
      const [a,b]=t.readings;
      const base=F.distance(a,b);
      const offset=Math.abs((p.x-a.x)*(b.y-a.y)-(p.y-a.y)*(b.x-a.x))/base;
      if(offset<1)return 'Choose a system off the line between your readings.';
    }
    if(t.readings.length&&!t.readings.some(r=>Math.abs(Math.sin(angle(p,t)-r.angle))>.034))
      return 'Bearing barely changed. Travel across the cone.';
    return '';
  }
  function measure(s,t){
    const origin=point(s),gear=array(s),a=angle(origin,t);
    t.readings.push({...origin,system:s.location,angle:a,error:gear.error});
    const [r,b]=t.readings;
    if(!b)return;
    const crossing=Math.abs(Math.sin(b.angle-r.angle));
    if(t.readings.length<3&&(Math.max(b.error,r.error)>4||crossing<.5))return;
    // Least squares intersection of perpendicular normals to the sampled rays.
    let xx=0,xy=0,yy=0,x=0,y=0;
    for(const v of t.readings){
      const u=-Math.sin(v.angle),w=Math.cos(v.angle),k=u*v.x+w*v.y;
      xx+=u*u;xy+=u*w;yy+=w*w;x+=u*k;y+=w*k;
    }
    const det=xx*yy-xy*xy;
    t.locked={x:(x*yy-y*xy)/det,y:(y*xx-x*xy)/det};
  }
  function approach(s,t){
    if(!t?.locked||s.interstice||s.radio?.resolved?.includes(t.id))return {error:'No confirmed location.'};
    const ly=F.distance(point(s),t.locked),fuel=F.jumpFuel(s,ly);
    const error=!sameChart(s,t)?'Return to the source chart.':
      ly>F.range(s)?'Move closer to the source.':
      s.portDock||s.clanDocked||F.logistics.docked(s)?'Take off before jumping.':
      s.fuel<2*fuel?'Refuel first. Keep '+fuel+' fuel for the return jump.':'';
    return {ly,fuel,error};
  }
  function suggestions(s,t){
    if(!t?.readings.length||!sameChart(s,t))return [];
    const p=point(s),range=F.range(s),ref=t.readings.at(-1),d=F.distance(p,t);
    const nearby=systems(s,p,Math.min(F.revealRange,Math.max(range,30)));
    const choices=nearby.filter(r=>r.id!==s.location).map(r=>{
      const pos=F.worldPoint(r),ly=F.distance(p,pos),left=F.distance(pos,t);
      const score=t.locked?d-left:Math.abs(Math.sin(angle(pos,t)-ref.angle))*100+(d-left)*.8;
      const ok=t.locked?left<d:!reason(s,t,pos);
      return {id:r.id,name:r.name,ly,pos,ok,score,left};
    });
    const direct=choices.filter(r=>r.ok).sort((a,b)=>Number(b.ly<=range)-Number(a.ly<=range)||b.score-a.score);
    // A long-range contact may need transit jumps before its angle changes enough.
    if(!direct.some(r=>r.ly<=range)){
      const transit=choices.filter(r=>!r.ok&&r.ly<=range&&r.left<d).sort((a,b)=>a.left-b.left);
      if(transit.length)direct.unshift({...transit[0],transit:true});
    }
    return direct.slice(0,3);
  }
  const duration=5600;
  function log(s,text){
    s.log=[{text,kind:'discovery'},...(s.log||[])].slice(0,60);
    return {state:s,message:text};
  }
  const fail=error=>({error});
  const atHome=s=>s.home?.system===s.location&&F.logistics.docked(s);
  function reward(s,n){
    s.credits=ports.wallet(s)+n;
  }
  function freight(s,id,n){
    if(F.logistics.roomFor(s,'g'+id)<n)return false;
    F.logistics.adjustGood(s.cargo,id,n);
    return true;
  }

  const jobs={
    civilian:['Copy the packet',45,'The relay releases its last packet for delivery.'],
    distress:['Tow the lifeboat to safety',160,'Six chilled survivors are picked up by a rescue tug.'],
    military:['Extract the patrol cipher',205,'The cylinder contains the next six patrol routes.'],
    salvage:['Recover 4 machine parts',0,'Four usable machine parts recovered.',20,4],
    mining:['Transfer 8 t of iron–nickel',0,'The hopper releases eight tons of iron–nickel ore.',9,8],
    science:['Synchronize the atomic clock',240,'The observatory transmits the missing years of its record.'],
    ancient:['Extract a fold relic',0,'One fold relic secured in the hold.',26,1],
    returning:['Take the recorder',0,'The recorder has no battery. It is still recording. Keep flying and check the log.'],
    cartographer:['Connect the probe',0,'The probe draws a line between two stars. One is here. The other lies toward home.'],
    organism:['Take a living sample',0,'The sample is sealed in the hold. Mass 1 t. Something taps twice on the glass.']
  };
  function jobLabel(kind){
    const [label,pay]=jobs[kind],{value}=ports.contactProfile({kind});
    return label+(value?' · '+value+' Mr at port':pay?' · +'+pay+' Mr':'');
  }
  const timeFor=s=>Math.ceil((duration-(s.radio?.cultivated?1000:0))/F.modules.condition(s,'scanner').factor);
  const dist=['184','93','31','4.2','0'];
  const notes={
    returning:['A second carrier repeats your last transmission.','It answers before you finish the call.','Engineering hears a voice in an empty conduit.','The recorder is whispering your approach clearance.','The call is coming from aboard this ship. Land at home to trace it.'],
    cartographer:['A second waypoint appears on the probe.','A third waypoint. Navigation recognizes the route.','The probe has drawn your home system. Go home and look for the observer.'],
    organism:['Cargo watch reports the sound of rain inside the sample case.','The seals are intact. The case is heavier.','Life support reports a second living signature. Land at home to quarantine it.']
  };
  function entry(s,id,q,text){
    q.notes.unshift(text);
    s.log=[{text:(sweepKinds[id]?.name||kinds[id][0])+' · '+text,kind:'discovery'},...(s.log||[])].slice(0,60);
  }
  function recordEffect(s,fix){
    const r=s.radio,range=fix.ly.toFixed(1)+' ly';
    if(fix.effect==='lens'){
      const pay=sweepKinds.lens.pay;
      (r.lenses??=[]).push(s.location);
      ports.fileReport(s,ports.contactProfile({kind:'lens'}).reward,pay);
      const message='Two images of one star. No light from the mass between us. Lens at '+range+' · '+pay+' Mr at port.';
      r.journal=[{kind:'lens',from:F.originFor(s).name,message},...(r.journal||[])].slice(0,24);
      return log(s,message);
    }
    const q=(r.stories??={}).closing={stage:'approach',jumps:0,ly:fix.ly,notes:[]};
    entry(s,'closing',q,'Range '+range+' from '+F.originFor(s).name+'. The second exposure caught our running lights from behind. Keep flying and watch the range.');
    return {state:s,message:q.notes[0]};
  }
  function advanceApproach(s,q){
    if(q.stage!=='approach'||q.done)return;
    q.jumps++;
    if(q.jumps===3){
      q.stage='alongside';q.ly=0;
      entry(s,'closing',q,'Range 17 m. A voice on the airlock intercom says, “You left me at the last star.” Open the signal log.');
    }else{
      q.ly*=q.jumps===1?.22:.04;
      entry(s,'closing',q,'Range '+q.ly.toFixed(2)+' ly at '+F.originFor(s).name+'. '+
        (q.jumps===1?'It followed our jump. The image shows the scorch marks on our hull.':
          'Our airlock is open in the reflection. The ship reports it sealed.'));
    }
  }
  function home(s){return s.home?.system||'0:0:0';}
  function storage(s){return atHome(s)||(!s.home&&s.location===home(s)&&s.portDock);}
  function waypoint(s,q){
    const target=F.recordAt(s.seed,home(s));
    if(!target)return;
    const goal=F.worldPoint(target),last=q.map.at(-1),d=F.distance(last,goal);
    const frac=1/(4-q.jumps);
    const x=last.x+(goal.x-last.x)*frac,y=last.y+(goal.y-last.y)*frac;
    const next=q.jumps===3||d<5?target:systems(s,{x,y},30)
      .filter(v=>!q.map.some(w=>w.id===v.id)&&v.id!==target.id)
      .sort((a,b)=>F.distance(F.worldPoint(a),{x,y})-F.distance(F.worldPoint(b),{x,y}))[0]||target;
    q.map.push({...F.worldPoint(next),id:next.id,name:next.name});
  }
  function observe(before,s,cmd){
    const moved=(before.location!==s.location||!!before.interstice?.site)&&!s.interstice;
    const fix=moved&&!before.interstice?.site&&parallax(s);
    if(fix)log(s,(sweepKinds[fix.effect]?.hint||'Unresolved cold source')+' · Open Scanner → Parallax sweep.');
    if(moved&&before.location!==s.location&&['jump','route','exit-interstice'].includes(cmd.type))detect(s);
    const r=s.radio;
    if(!r)return;
    if(moved||s.interstice)delete r.start;
    if(moved&&r.stories?.closing)advanceApproach(s,r.stories.closing);
    for(const [id,q] of Object.entries(r.stories||{})){
      if(q.done||!anomalies.includes(id))continue;
      if(moved&&q.jumps<notes[id].length&&q.stage==='flight'){
        if(id==='organism'&&!s.cargo?.evidence?.organism)continue;
        let message=notes[id][q.jumps++];
        if(id==='returning')message='Range '+dist[q.jumps-1]+' ly. '+message;
        if(id==='cartographer'){
          waypoint(s,q);
          message+='  /  '+q.map.at(-1).name;
        }
        if(id==='organism'){
          if(F.logistics.roomFor(s,'eorganism')>0)s.cargo.evidence.organism++;
          message+='  /  '+s.cargo.evidence.organism+' t';
        }
        entry(s,id,q,message);
        if(q.jumps===notes[id].length)q.stage='homebound';
      }
      if(q.stage!=='homebound'||s.location!==home(s)||s.interstice)continue;
      if(id==='cartographer'){
        q.stage='watching';
        entry(s,id,q,'There is an unlit ship above the planet. It turns when you turn. Open Signals to observe it.');
      }else if(storage(s)){
        if(id==='organism'){
          if(!s.cargo?.evidence?.organism)continue;
          q.mass=s.cargo.evidence.organism;
          delete s.cargo.evidence.organism;
          q.stage='quarantine';
          entry(s,id,q,'The specimen is in isolation. Two shapes are visible behind the glass.');
        }else{
          q.stage='echo';
          entry(s,id,q,'Storage bay 04 is calling the ship. The recorder is still in your hand.');
        }
      }
    }
  }
  function choices(s,id,q){
    if(q.done)return {};
    if(id==='closing'&&q.stage==='alongside')return {
      listen:['Record the reply · '+sweepKinds.closing.pay+' Mr at port','Two copies of your voice. One is still outside the ship. Recording saved for sale at port.'],
      silence:['Cut the intercom','The knocking moves from the outer hatch to the inner one. After the third knock, the image vanishes.']};
    if(id==='organism'){
      if(q.stage==='quarantine')return storage(s)?{
        contain:['Keep in containment','A permanent quarantine vault hums quietly under the hangar.'],
        culture:['Cultivate a receiver membrane','Biological filter installed. All future readings take one second less.'],
        burn:['Sterilize the vault','Both heartbeats stopped at the same instant.']}: {};
      if(s.cargo?.evidence?.organism)return {vent:['Destroy the sample','The sample has been incinerated. Cargo mass has returned to normal.']};
    }
    if(q.stage==='watching'&&s.location===home(s))return {
      watch:['Observe in silence','Its running lights come on. They match yours. The probe goes dark.'],
      warn:['Broadcast a warning','The entire local traffic network repeats the warning in your voice. The ship is gone.']};
    if(q.stage==='echo'&&storage(s))return {
      answer:['Answer the call','“Thank you. We know the way now.” The storage receiver melts.'],
      sever:['Cut power to the bay','In the dark you hear your own footsteps walk away. The channel closes.']};
    return {};
  }
  function act(state,cmd,now=Date.now()){
    if(state.battle||state.sortie||state.scoop||(state.interstice&&!(state.interstice.site&&cmd.op==='resolve')))
      return fail('Finish your current flight activity first.');
    const s=structuredClone(state),r=s.radio??={},op=cmd.op,t=r.track;
    if(op==='parallax'){
      const fix=parallax(state,cmd.effect?'effect':'rogue');
      if(!fix||cmd.from!==previous(state)||cmd.target!==fix.id||cmd.effect!==fix.effect)
        return fail('Exposures changed. Start another parallax sweep.');
      if(cmd.source!==fix.source)return fail('Fixed background source. Compare the exposures again.');
      if(fix.effect)return recordEffect(s,fix);
      (s.deepScans??={})[fix.id]='Rogue system';
      return log(s,'Parallax fix · '+fix.name+' charted at '+fix.ly.toFixed(1)+' ly.');
    }
    if(op==='upgrade'){
      const tier=(r.tier||0)+1,a=arrays[tier];
      if(!a||cmd.tier!==tier)return fail('Check the next available array.');
      if(!s.portDock&&!atHome(s))return fail('Dock at a port or land at home to install an array.');
      if(ports.wallet(s)<a.cost)return fail('Insufficient Morrows.');
      reward(s,-a.cost);r.tier=tier;
      return log(s,a.name+' installed.');
    }
    if(op==='decide'){
      const id=cmd.kind,q=r.stories?.[id];
      if((!anomalies.includes(id)&&id!=='closing')||!q)return fail('No such investigation.');
      const options=choices(s,id,q);
      if(!Object.hasOwn(options,cmd.action))return fail('Check the current investigation objective.');
      if(cmd.action==='vent')delete s.cargo.evidence.organism;
      if(cmd.action==='culture')r.cultivated=true;
      if(id==='closing'&&cmd.action==='listen')ports.fileReport(s,ports.contactProfile({kind:id}).reward,sweepKinds.closing.pay);
      q.done=true;q.stage='closed';
      entry(s,id,q,options[cmd.action][1]);
      return {state:s,message:q.notes[0]};
    }
    if(op==='begin'||op==='record'){
      if(t&&t.id!==cmd.id)return fail('Release the current signal before switching.');
      const a=t||contacts(s).find(v=>v.id===cmd.id);
      if(!a||!Number.isFinite(cmd.freq)||Math.abs(cmd.freq-a.freq)>.85)return fail('Tune closer to the carrier.');
      const why=reason(s,a);
      if(why)return fail(why);
      if(op==='begin'){
        r.track=structuredClone(a);
        r.start={time:now,location:s.location};
        return {state:s,message:'Listening for a bearing…'};
      }
      if(!t||r.start?.location!==s.location||now-r.start.time<timeFor(s))return fail('Hold the carrier for a complete reading.');
      measure(s,t);
      delete r.start;
      return log(s,t.locked?'Source localized · '+kinds[t.kind][1]:'Signal '+serial(t)+' · bearing '+Math.round(bearing(t.readings.at(-1).angle))%360+'° recorded.');
    }
    if(op==='resolve')return recover(s,cmd);
    if(!t||t.id!==cmd.id)return fail('Track a carrier first.');
    if(op==='drop'){
      delete r.track;delete r.start;
      return {state:s,message:'Signal released.'};
    }
    if(op!=='launch')return fail('No confirmed location.');
    const trip=approach(s,t);
    if(trip.error)return fail(trip.error);
    // The carrier id identifies its seed host, never a jumpable catalogue address.
    // Consume it on arrival, so abandoning the site also removes it from future sweeps.
    const site={id:t.id,kind:t.kind,freq:t.freq,returnFuel:trip.fuel};
    s.heading=F.jumpHeading(point(s),t.locked,s.heading);
    s.interstice={x:t.locked.x,y:t.locked.y,target:s.location,site};
    s.fuel-=trip.fuel;
    (r.resolved??=[]).push(t.id);
    delete r.track;delete r.start;
    r.journal=[{kind:t.kind,freq:t.freq,from:F.originFor(s).name,message:'Reached the source. Coordinates expire on departure.'},
      ...(r.journal||[])].slice(0,24);
    return log(s,'Arrived at '+kinds[t.kind][1]+'. The fix will be lost on departure.');
  }
  function recover(s,cmd){
    const site=s.interstice?.site,r=s.radio;
    if(!site||site.id!==cmd.id||site.outcome||cmd.pass)return fail('No active signal at this position.');
    const id=site.kind,[,pay,summary,good,n]=jobs[id];
    if(n&&!freight(s,good,n))return fail('Not enough cargo space. You can still jump out.');
    if(anomalies.includes(id)){
      r.stories??={};
      if(r.stories[id])return fail('Already investigated.');
      if(id==='organism'){
        if(!F.logistics.roomFor(s,'eorganism'))return fail('The hold is full. You can still jump out.');
        (s.cargo.evidence??={}).organism=1;
      }
      const q=r.stories[id]={stage:'flight',jumps:0,notes:[summary]};
      if(id==='cartographer')q.map=[{x:s.interstice.x,y:s.interstice.y,name:kinds[id][1]}];
    }
    const profile=ports.contactProfile(site);
    if(profile.value)ports.fileReport(s,profile.reward,profile.value);
    else if(pay)reward(s,pay);
    site.outcome=summary+(profile.value?' Data aboard · '+profile.value+' Mr at port.':pay?'  +'+pay+' Mr':'');
    r.journal[0].message=site.outcome;
    return log(s,site.outcome);
  }
  // An isolated sandbox with real star coordinates. Never passed to the live command handler.
  function parallaxLab(tier=0,effect=''){
    const s=F.create();
    const [from,to]=effect==='lens'?['0:0:9002551:4','0:0:9002551:0']:
      effect==='closing'?['0:0:9003261:1','0:0:9003261:0']:['0:0:9008300:5','0:0:9002300:3'];
    F.logistics.init(s);F.modules.sync(s);
    Object.assign(s,{cell:F.address(to).cell,location:to,visited:[from,to],recentJumps:[{from,to}],radio:{tier}});
    s.home={system:to,docked:false,buildings:{},stock:{}};
    return s;
  }
  function lab(kind,tier=0){
    const s=F.create();
    F.logistics.init(s);F.modules.sync(s);
    s.home={system:s.location,docked:false,buildings:{},stock:{},routes:[],jobs:{}};
    const index=Object.keys(kinds).indexOf(kind);
    // Give each test its own heading and channel while keeping Haven within range.
    const host=F.recordAt(s.seed,'0:0:'+(index%4+1));
    s.radio={tier,track:source(s,host,kind)};
    s.radio.track.freq=+(8.3+index*9.3).toFixed(1);
    s.credits=5000;
    return s;
  }
  function travel(s,id,dock=false){
    const dest=F.recordAt(s.seed,id);
    if(!dest)return s;
    const next=structuredClone(s),{galaxy,sector,cell}=F.address(id);
    Object.assign(next,{location:id,galaxy,sector,cell,fuel:42});
    next.home.docked=dock;
    observe(s,next,{type:'jump'});
    return next;
  }
  return {act,observe,lab,travel,arrays,array,kinds,anomalies,label,jobs,jobLabel,serial,contacts,hasDetection,reason,approach,
    previous,parallaxRange,parallax,parallaxLab,sweepKinds,
    suggestions,timeFor,choices,bearing,angle,point,home,sameChart};
});
