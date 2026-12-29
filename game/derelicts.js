'use strict';
// A single survey contact per system. Each crossing is a round trip, so a
// disconnect or a ship change cannot strand a crewmate on another vessel.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.FrontierDerelicts=factory(Frontier,FrontierCrew,DeckPlans,FrontierPorts);
})(function(F,C,D,ports){
  const limit=3,recorderValue=160;
  const wrecks=[
    [2,'Small Hours','A loaded freighter with a cut tow cable. The holds are still pressurized.'],
    [3,'Orison','Escort running lights, no reactor. Someone is opening the blast doors from inside.'],
    [4,'Iron Testament','The bow is fused shut. Something has polished every viewport from the inside.'],
    [10,'North Window','The survey log lists a star between each pair of stars on your chart.'],
    [13,'Last Evening','The liner is broadcasting a dinner invitation on the distress band.'],
    [19,'Mercy of Ash','A mining barge runs its pumps in vacuum. Their rhythm matches a resting pulse.'],
    [21,'House of Salt','A freighter drifting stern first. Its wake contains hundreds of empty pressure suits.'],
    [5,'Blue Choir','Every launch beacon is lit. The carrier is calling in a squadron lost decades ago.']
  ];
  const stories=[
    ['“There’s a pressure suit here with my name on it. It’s still warm.”',
      '“Found the other suits. One for each of us. One extra.”',
      'The recorder plays the return check. One extra voice answers from inside your airlock.'],
    ['“Just heard a child counting down the hatches. Tell me you heard that too.”',
      '“She’s stopped counting. She wants to know why we left her here.”',
      'The recorder is empty except for a lullaby. Your pilot code is tapped out between the notes.'],
    ['“Our footsteps keep coming through the radio a second early.”',
      '“The footsteps split at the lift. The other set is heading back to our ship.”',
      'The flight recorder contains tomorrow’s departure log. It lists this ship as towing yours.']
  ];
  function inspect(s,drill=false){
    if(!s?.location||s.interstice)return null;
    const saved=drill?s.derelicts?.drill:s.derelicts?.sites?.[s.location];
    if(drill&&(!F.debugMode(s)||saved?.location!==s.location))return null;
    const key=s.seed+'/board/'+s.location+(drill?'/drill/'+saved.round:'');
    if(!drill&&(!F.surveys(s).includes(s.location)||F.random(key)>=.08))return null;
    const [hull,name,signal]=wrecks[Math.floor(F.random(key+'/frame')*wrecks.length)];
    const log=saved?.log||[];
    return {id:key,hull,name,signal,log,drill,complete:log.length>=limit,
      story:stories[Math.floor(F.random(key+'/story')*stories.length)]};
  }
  function contact(s){
    const site=inspect(s);
    return site&&!site.complete?site:null;
  }
  function hands(s,now=Date.now()){
    return C.crewAboard(s).filter(m=>!m.test&&!C.injured(m,now)?.serious);
  }
  function rooms(site){
    return D.directory(F.logistics.hulls[site.hull]).map(({room,name,floor,slot})=>{
      const key=floor+'/'+slot,bridge=room.title==='Bridge';
      const kit=bridge?['explorer','Flight recorder',[0,0,3]]:
        /Armory|Weapon|Brig|Tactical/.test(room.title)?['gunner','Live ordnance',[5,0,1]]:
        /Engineering|Reactor|Workshop/.test(room.title)?['engineer','Hot power bus',[3,1,1]]:
        /Cargo|Expansion|Hangar/.test(room.title)?['quartermaster','Unsecured freight',[9,1,0]]:
        /Sensors?|Lab|Flight Control/.test(room.title)?['explorer','Static discharge',[0,3,1]]:
        ['medic','Compromised air',[1,3,0]];
      const [role,hazard,base]=kit,loot=[...base];
      if(!bridge)loot[loot[0]>loot[1]?0:1]+=Math.floor(4*F.random(site.id+'/'+key+'/qty'));
      return {...room,key,floor,slot,deck:name,role,hazard,loot,bridge,
        risk:bridge?31:14+Math.floor(24*F.random(site.id+'/'+key+'/risk')),
        searched:site.log.some(entry=>entry.key===key),locked:bridge&&site.log.length<limit-1};
    });
  }
  function preview(s,site,room,team,now=Date.now()){
    const effective=team.filter(m=>!C.injured(m,now));
    const specialist=effective.find(m=>m.role===room.role);
    const risk=Math.max(2,room.risk-(specialist?10+specialist.level:0)-
      (effective.length>1?5:0)-(effective.some(m=>m.role==='medic')?7:0));
    const error=site.complete?'The wreck has drifted away.':
      room.searched?'This compartment was already searched.':
      room.locked?'Search two other rooms to power the bridge.':
      !team.length?'Select at least one available crewmate.':
      !site.drill&&(s.portDock||s.home?.docked||s.clanDocked)?'Launch before boarding.':
      site.drill?'':F.logistics.cargoError(s,room.loot);
    return {risk,error};
  }
  const format=loot=>loot.map((n,i)=>n?n+' '+(n===1?['hull plate','optical glass','flux coil'][i]:F.resources[i].toLowerCase()):'').filter(Boolean).join(' · ');
  function act(state,cmd,now=Date.now()){
    if(state.battle||state.sortie||state.scoop||state.interstice)return {error:'Finish the current flight action first.'};
    if(cmd.op==='debug'){
      if(!F.debugMode(state))return {error:'Enable debug mode first.'};
      const next=structuredClone(state);
      const store=next.derelicts??={};
      store.drill={round:((store.drill?.round||0)+1)%1000000,location:state.location,log:[]};
      return {state:next,message:'Boarding drill ready.'};
    }
    const site=inspect(state,cmd.drill===true);
    if(cmd.op!=='search'||!site||cmd.id!==site.id||cmd.step!==site.log.length||site.complete)
      return {error:'Reopen the wreck for its current status.'};
    if(!Array.isArray(cmd.team)||!cmd.team.length||cmd.team.length>2||new Set(cmd.team).size!==cmd.team.length)
      return {error:'Send one or two different crewmates.'};
    const room=rooms(site).find(r=>r.key===cmd.room);
    if(!room)return {error:'Choose a compartment on this vessel.'};
    const next=structuredClone(state),available=hands(next,now);
    const team=cmd.team.map(id=>available.find(m=>m.id===id));
    if(team.some(m=>!m))return {error:'A team member is unavailable.'};
    const {risk,error}=preview(next,site,room,team,now);
    if(error)return {error};
    const roll=k=>F.random(site.id+'/'+room.key+'/'+k);
    const voice=team[0],victim=roll('injury')<risk/100?team[Math.floor(roll('victim')*team.length)]:null;
    const step=site.log.length,complete=step===limit-1;
    const fright=step===1||room.bridge;
    const report=room.bridge?site.story[2]:complete?'“The line is stretching. We have to cut loose. Leave the recorder.”':site.story[step];
    const entry={key:room.key,speaker:room.bridge?'Recorder':voice.nick,report,loot:room.loot,hurt:victim?.nick||null};
    const store=next.derelicts??={};
    if(site.drill)store.drill.log.push(entry);
    else{
      const sites=store.sites??={};
      (sites[state.location]??={log:[]}).log.push(entry);
      F.logistics.addCargo(next,room.loot);
      if(room.bridge){
        ports.fileReport(next,site.name+' · Flight recorder',recorderValue);
        entry.report+=' Recording saved · '+recorderValue+' Mr at port.';
      }
      if(victim)victim.injury={what:'suit puncture',serious:false,until:Math.max(victim.injury?.until||0,now+3600000)};
      next.log=[{kind:'discovery',text:site.name+' · '+room.title+' · '+format(room.loot)+' · '+entry.report},...(next.log||[])].slice(0,60);
    }
    return {state:next,message:(site.drill?'Drill · ':'Recovered ')+format(room.loot)+(victim?' · '+victim.nick+' hurt':''),
      derelict:{drill:site.drill,team:cmd.team,room:room.title,injured:victim?.id||null,frightened:fright?voice.id:null,
        complete,loot:room.loot,report:entry.report}};
  }
  return {limit,recorderValue,inspect,contact,hands,rooms,preview,format,act};
});
