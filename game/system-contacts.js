'use strict';
// A single local scan supplies the cockpit, scanner, body labels and ORBIT.
// Rows reference existing encounters. No parallel completion or reward state.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.SystemContacts=factory(Frontier);
})(function(F){
  function collect(s,star,extras={}){
    if(!star||star.id!==s.location||s.interstice||!F.surveys(s).includes(star.id))return [];
    const encounter=star.encounter;
    if(s.battle){
      const maw=s.battle.fauna==='maw';
      return [{id:maw?'maw':'patrol',kind:maw?'maw':'patrol',name:maw?'The World-Maw':s.battle.traffic?.title||s.battle.enemy||'Active engagement',
        site:maw?'System center':'Active engagement',encounter,area:'space',action:'Resume encounter'}];
    }
    const bodies=new Map(),rows=[];
    star.planets.forEach((world,i)=>{
      const parentKey='body-'+i;
      bodies.set(world.name,{bodyKey:parentKey,parentKey,area:F.fieldBody(world.type)?'field':'planet',bodyType:world.type});
      world.moons?.forEach((moon,j)=>bodies.set(moon.name,{bodyKey:'moon-'+i+'-'+j,parentKey,area:'moon',bodyType:moon.type}));
    });
    function add(row){
      const body=bodies.get(row.site);
      rows.push({area:'space',...row,...body});
    }
    const done=new Set(s.investigated),resolved=s.faintScans?.includes(star.id);
    let interference=false,orbitKey;
    for(const signal of F.systemSignals(s.seed,star)){
      if(done.has(signal.id)||(signal.viaEcho&&!s.echoTraces?.includes(signal.id)))continue;
      if(!resolved&&F.faintSignal(signal)){
        interference=true;
        // Hold the first free-space source's position while the band is masked.
        if(!bodies.has(signal.site))orbitKey??=signal.id;
        continue;
      }
      const pending=!!s.rescueOffers?.[signal.id];
      const host=bodies.get(signal.site);
      let name=signal.name;
      if(pending)name='Survivors awaiting rescue';
      else if(!host&&signal.kind==='wreck'&&!signal.viaEcho)name='Drifting wreck';
      else if(host?.area==='planet'&&F.giantBody(host.bodyType)){
        if(signal.kind==='wreck')name='Wreck in the clouds';
        if(signal.kind==='cache')name='Drifting cache';
      }
      add({...signal,source:'local',pending,name});
    }
    // Never reveal the identity, host or number of still-unresolved signals.
    if(interference)add({id:'faint',kind:'faint',orbitKey,name:'Faint interference',site:'Unresolved band',action:'Isolate signal'});
    for(const clue of extras.discoveries||[])add(clue);
    for(const operation of extras.front||[])add({...operation,action:'Open briefing'});
    if(extras.wreck){
      const wreck=extras.wreck;
      add({id:'derelict',kind:'derelict',hull:wreck.hull,name:wreck.name,site:'Derelict · '+(3-wreck.log.length)+' searches left',
        detail:wreck.signal,resume:wreck.log.length>0,action:wreck.log.length?'Resume boarding':'Approach derelict'});
    }
    if(extras.observer)add({id:'observer',kind:'cartographer',name:'Silent observer',site:'Home orbit',action:'Open signal log'});
    if(star.type==='Rogue system'&&!s.mawSlain?.includes(star.id))
      add({id:'maw',kind:'maw',name:'Odd biological reading',site:'System center',action:'Inspect reading'});
    if(encounter&&!s.victories?.includes(star.id))
      add({id:'patrol',kind:'patrol',encounter,tracked:s.patrolsTracked?.includes(star.id),name:encounter+' patrol',site:'Patrol route',action:'Inspect patrol'});
    return rows;
  }
  function forBody(rows,key){
    return rows.filter(r=>r.bodyKey===key||r.parentKey===key);
  }
  return {collect,forBody};
});
