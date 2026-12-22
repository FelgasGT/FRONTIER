'use strict';
// Pilot career: XP on five paths, awarded by the server after each command.
// Lifetime counters (systems visited, victories, buildings...) are tracked as high-water marks, so progress counts
// wherever it happened. Per-command events (credits earned, materials mined, fuel skimmed) come from a before/after diff.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.FrontierCareer=factory(Frontier);
})(function(F){
  const paths={
    exploration:{name:'Exploration',icon:'✦',color:'#7ee0a6',info:'Visit and survey systems, classify stars from afar, read signals and sample comets.',
      titles:['Cadet','Surveyor','Pathfinder','Cartographer','Deep Ranger','Star Charter','Frontier Legend']},
    mining:{name:'Mining',icon:'⛏',color:'#ffc35c',info:'Extract ring minerals, skim fuel, salvage materials and haul them home.',
      titles:['Rock Hound','Prospector','Driller','Ring Cutter','Core Miner','Star Skimmer','Mother Lode']},
    trade:{name:'Trade & transport',icon:'⇄',color:'#8fb4ff',info:'Sell goods at ports, run freight, finish contracts and carry survivors to safety.',
      titles:['Peddler','Trader','Merchant','Freight Captain','Broker','Magnate','Tycoon']},
    combat:{name:'Combat',icon:'⚔',color:'#ff7a5c',info:'Defeat patrols, defend your clan base from raids and soak damage with your shields.',
      titles:['Recruit','Gunner','Defender','Veteran','Ace','Warden','Warlord']},
    industry:{name:'Industry',icon:'⚙',color:'#c89bff',info:'Found bases, raise buildings, complete production steps and fabricate equipment.',
      titles:['Tinkerer','Builder','Engineer','Foreman','Architect','Industrialist','Forge Master']},
  };
  const maxLevel=30;
  // Total XP needed to reach a level: 100, 280, 540, 880 ... 4,600 at 10, 17,200 at 20.
  const xpFor=level=>level<=0?0:40*level*level+60*level;
  const levelOf=xp=>{let level=0;while(level<maxLevel&&xp>=xpFor(level+1))level++;return level;};
  const titleOf=(path,level)=>paths[path].titles[Math.min(paths[path].titles.length-1,Math.floor(level/5))];
  const reward=level=>[6+2*level,3+level,Math.floor(level/4)];
  const count=value=>Array.isArray(value)?value.length:value&&typeof value==='object'?Object.keys(value).length:Number(value)||0;
  const buildingLevels=s=>Object.values(s.home?.buildings||{}).reduce((sum,value)=>sum+(Number(value?.level??value)||0),0);
  // Lifetime counters: [path, xp per unit, reader].
  const counters={
    visited:['exploration',10,s=>count(s.visited)],
    surveyed:['exploration',25,s=>count(s.surveyed)],
    deepScans:['exploration',15,s=>count(s.deepScans)],
    signals:['exploration',30,s=>count(s.investigated)],
    faint:['exploration',15,s=>count(s.faintScans)],
    comets:['exploration',40,s=>count(s.cometSamples)],
    ringScans:['exploration',8,s=>count(s.ringScans)],
    galaxies:['exploration',200,s=>new Set((s.visited||[]).map(id=>String(id).split(':')[0])).size-1],
    delivered:['mining',3,s=>Number(s.home?.delivered)||0],
    contracts:['trade',60,s=>Number(s.completedContracts)||0],
    victories:['combat',80,s=>count(s.victories)],
    absorbed:['combat',2,s=>Number(s.shieldAbsorbed)||0],
    buildings:['industry',40,buildingLevels],
    drives:['industry',60,s=>count(s.fabricatedDrives)-1],
    weapons:['industry',60,s=>count(s.fabricatedWeapons)-1],
    homebase:['industry',100,s=>s.home?1:0],
  };
  const empty=()=>Object.fromEntries(Object.keys(paths).map(path=>[path,0]));
  // A career for a pilot who has none yet: everything already achieved counts, no level rewards paid out.
  function seed(s){
    const career={xp:empty(),marks:{},paid:empty()};
    for(const [key,[path,each,read]] of Object.entries(counters)){
      const value=Math.max(0,read(s));
      career.marks[key]=value;
      career.xp[path]+=value*each;
    }
    for(const path of Object.keys(paths))career.paid[path]=levelOf(career.xp[path]);
    return career;
  }
  const view=s=>s.career?.xp?s.career:seed(s);
  function summary(s){
    const career=view(s);
    const list=Object.entries(paths).map(([id,path])=>{
      const xp=Math.floor(career.xp[id]||0),level=levelOf(xp);
      const floor=xpFor(level),ceiling=xpFor(Math.min(maxLevel,level+1));
      return {id,...path,xp,level,title:titleOf(id,level),floor,next:level>=maxLevel?null:ceiling,perks:perksOf(id,level),
        progress:level>=maxLevel?1:(xp-floor)/(ceiling-floor)};
    });
    const rank=list.reduce((sum,path)=>sum+path.level,0);
    const best=[...list].sort((a,b)=>b.xp-a.xp)[0];
    return {paths:list,rank,title:best.level?best.title:'Cadet',best};
  }
  // Adds XP to a path, pays level-up rewards into the resource hold and logs them. Mutates the state.
  function grant(s,path,amount,reason){
    if(!paths[path]||!(amount>0))return [];
    s.career=view(s);
    s.career.xp[path]=Math.round((s.career.xp[path]||0)+amount);
    const level=levelOf(s.career.xp[path]),ups=[];
    while((s.career.paid[path]||0)<level){
      const reached=(s.career.paid[path]||0)+1;
      s.career.paid[path]=reached;
      const pay=reward(reached);
      if(Array.isArray(s.resources))s.resources=s.resources.map((value,i)=>Math.min(1e8,value+pay[i]));
      ups.push(reached);
      s.log=[{kind:'career',text:paths[path].name+' level '+reached+' · '+titleOf(path,reached)+'. Reward: '+
        pay[0]+' hull plates, '+pay[1]+' optical glass'+(pay[2]?', '+pay[2]+' flux coils':'')+'.'},...(s.log||[])].slice(0,60);
    }
    return ups;
  }
  const sum=list=>(list||[]).reduce((a,b)=>a+(Number(b)||0),0);
  const goods=cargo=>Object.entries(cargo?.goods||{}).filter(([id])=>Number(id)>=3).map(([,n])=>n).reduce((a,b)=>a+(Number(b)||0),0);
  const people=s=>(s.passengerGroups||[]).reduce((a,group)=>a+(group.people||0),0);
  const mining=new Set(['mine','ring-mine','sample-comet','scoop-finish','scoop-cancel','base-tool','base-drop']);
  // Called once per accepted command with the state before and after it. Mutates and returns `after`.
  function award(before,after,command,wallet){
    const type=String(command?.type||'');
    if(!after)return after;
    after.career=after.career?.xp?after.career:structuredClone(view(before));
    // Debug commands (teleports, free fuel) move the marks forward without paying XP.
    const debug=type.startsWith('debug-');
    const gains=empty(),marks=after.career.marks;
    for(const [key,[path,each,read]] of Object.entries(counters)){
      const value=Math.max(0,read(after)),mark=marks[key]??value;
      if(value>mark&&!debug)gains[path]+=(value-mark)*each;
      marks[key]=Math.max(mark,value);
    }
    if(debug)return after;
    if(mining.has(type)){
      gains.mining+=2*Math.max(0,sum(F.logistics.components(after.cargo))-sum(F.logistics.components(before.cargo)));
      gains.mining+=3*Math.max(0,goods(after.cargo)-goods(before.cargo));
      if(type.startsWith('scoop-'))gains.mining+=Math.max(0,Math.floor((after.fuel||0)-(before.fuel||0)));
    }
    if(wallet&&type.startsWith('port-'))gains.trade+=Math.floor(Math.max(0,wallet(after)-wallet(before))/10);
    if(type==='port-freight-dispatch')gains.trade+=10;
    if(type==='passenger-drop')gains.trade+=15*Math.max(0,people(before)-people(after));
    if(type==='combat-resolve'&&command.outcome==='victory'&&before.battle?.raid)gains.combat+=60;
    if(type==='clan-base-found')gains.industry+=150;
    for(const [path,amount] of Object.entries(gains))grant(after,path,amount);
    return after;
  }
  // ---------- Perks ----------
  // Passive bonuses unlocked by path level. `live:false` perks are announced but wait for an engine update.
  const perks={
    exploration:[
      {level:5,id:'steady-hands',name:'Steady hands',info:'Spectrum tuning locks faster and the signal drifts less.',live:true},
      {level:10,id:'long-eyes',name:'Long eyes',info:'Deep Scan range +15%.',live:true},
      {level:15,id:'efficient-burns',name:'Efficient burns',info:'Jumps cost 10% less fuel.',live:true},
      {level:20,id:'signal-sense',name:'Signal sense',info:'Faint interference shows from orbit.',live:true},
      {level:25,id:'range-extension',name:'Range extension',info:'Jump range +10%.',live:true},
      {level:30,id:'frontier-legend',name:'Frontier Legend',info:'Gold first-discovery badge and twice the anomaly sightings.',live:true}],
    mining:[
      {level:5,id:'quick-scoop',name:'Quick scoop',info:'Fuel collection 15% faster.',live:true},
      {level:10,id:'clean-cuts',name:'Clean cuts',info:'Gain one extra unit for each mineral type collected per ring run.',live:true},
      {level:15,id:'heat-discipline',name:'Heat discipline',info:'Heat builds 20% slower while harvesting.',live:true},
      {level:20,id:'deep-hold',name:'Deep hold',info:'Hold capacity +20%.',live:true},
      {level:25,id:'rich-veins',name:'Rich veins',info:'Signal salvage and ring extraction +15%.',live:true},
      {level:30,id:'mother-lode',name:'Mother Lode',info:'Stellar harvesting has a 15% chance of 2 bonus flux coils.',live:true}],
    trade:[
      {level:5,id:'haggler',name:'Haggler',info:'Port buy prices 3% lower, sell prices 3% higher.',live:true},
      {level:10,id:'bigger-manifests',name:'Bigger manifests',info:'Freight space +25%.',live:true},
      {level:15,id:'good-name',name:'Good name',info:'Port standing gains +50%.',live:true},
      {level:20,id:'contract-broker',name:'Contract broker',info:'Contract payouts +20%.',live:true},
      {level:25,id:'express-freight',name:'Express freight',info:'Freight runs return 25% sooner.',live:true},
      {level:30,id:'tycoon',name:'Tycoon',info:'Trade-route income +15%.',live:true}],
    combat:[
      {level:5,id:'field-patch',name:'Field patch',info:'Each jump repairs 5% of hull.',live:true},
      {level:10,id:'shield-tuning',name:'Shield tuning',info:'Shield capacity +10%.',live:true},
      {level:15,id:'patrol-tracker',name:'Patrol tracker',info:'Patrol tracking starts with the first bearing locked.',live:true},
      {level:20,id:'raid-veteran',name:'Raid veteran',info:'Your raid sortie kills count +3 base defense.',live:true},
      {level:25,id:'weapons-tuning',name:'Weapons tuning',info:'Weapon damage +10%.',live:true},
      {level:30,id:'warlord',name:'Warlord',info:'One extra raid sortie and 50% more patrol salvage.',live:true}],
    industry:[
      {level:5,id:'site-foreman',name:'Site foreman',info:'Construction 10% faster.',live:true},
      {level:10,id:'scrap-saver',name:'Scrap saver',info:'Building costs 10% lower.',live:true},
      {level:15,id:'workshop',name:'Workshop',info:'Drive and weapon fabrication 15% cheaper.',live:true},
      {level:20,id:'double-shift',name:'Double shift',info:'One extra factory job slot.',live:true},
      {level:25,id:'clan-engineer',name:'Clan engineer',info:'Your donations to the clan treasury count +20%.',live:true},
      {level:30,id:'forge-master',name:'Forge Master',info:'Ship power supply +3.',live:true}],
  };
  const perkIndex=new Map(Object.entries(perks).flatMap(([path,list])=>list.map(perk=>[perk.id,{...perk,path}])));
  // True when the pilot's path level unlocks a live perk. Reads the stored career only (no seeding) so it is cheap.
  function has(s,id){
    const perk=perkIndex.get(id);
    return !!perk?.live&&levelOf(Number(s?.career?.xp?.[perk.path])||0)>=perk.level;
  }
  const perksOf=(path,level)=>(perks[path]||[]).map(perk=>({...perk,live:!!perk.live,unlocked:level>=perk.level}));
  // ---------- Clan level ----------
  // A clan grows with its pilots: a fifth of every member's career XP, plus base buildings and repelled raids.
  const clanMax=10;
  const clanXpFor=level=>level<=0?0:500*level*(level+1);
  const clanLevelOf=xp=>{let level=0;while(level<clanMax&&xp>=clanXpFor(level+1))level++;return level;};
  const clanPerks=[
    {level:2,id:'clan-berths',name:'Fleet berths',info:'Hull repairs at the clan base cost 25% less.',live:true},
    {level:4,id:'clan-grid',name:'Reinforced grid',info:'Clan base defense +10%.',live:true},
    {level:6,id:'clan-wing',name:'Veteran wing',info:'One extra raid sortie per member.',live:true},
    {level:8,id:'clan-extraction',name:'Deep extraction',info:'Planet-layer extraction +15%.',live:true},
    {level:10,id:'clan-banner',name:'Clan banner',info:'Repelled raids leave 50% more salvage.',live:true},
  ];
  function clanXp(memberXp,base){
    const pilots=(memberXp||[]).reduce((total,xp)=>total+Object.values(xp||{}).reduce((a,b)=>a+(Number(b)||0),0),0);
    const buildings=Object.values(base?.buildings||{}).reduce((a,b)=>a+(Number(b)||0),0);
    const held=(base?.raidsHeld??(base?.raidLog||[]).filter(r=>r.held).length)||0;
    return Math.floor(pilots/5)+buildings*150+held*300;
  }
  function clanSummary(memberXp,base){
    const xp=clanXp(memberXp,base),level=clanLevelOf(xp),floor=clanXpFor(level),next=level>=clanMax?null:clanXpFor(level+1);
    return {xp,level,floor,next,progress:next?(xp-floor)/(next-floor):1,perks:clanPerks.map(perk=>({...perk,unlocked:level>=perk.level}))};
  }
  const clanHas=(base,id)=>(Number(base?.clanLevel)||0)>=(clanPerks.find(perk=>perk.id===id)?.level??Infinity);
  const api={paths,maxLevel,xpFor,levelOf,titleOf,reward,seed,summary,grant,award,perks,has,perksOf,clanMax,clanXpFor,clanLevelOf,clanPerks,clanXp,clanSummary,clanHas};
  // Other shared modules (ports, clan bases) ask F.career for perks at call time.
  F.career=api;
  return api;
});
