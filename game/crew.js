'use strict';
// Crew and mercenaries, wanted pirate captains, and the rules for pirates who hail before they attack.
// Each ship includes its essential crew. Hired specialists cost a one-time fee and
// can serve on any owned ship. Only an independent wingman draws weekly pay.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.FrontierCrew=factory(Frontier);
})(function(F){
  const DAY=86400000,WEEK=7*DAY;
  const MAX_MERCS=1,MAX_LEVEL=10;
  // Each required seat left empty costs this much thrust, capacitor recharge and auto-turret fire, up to the cap.
  const SHORT_SEAT=.12,SHORT_CAP=.5;
  // Career paths each role learns from: a member takes a share of the XP the pilot earns on those paths.
  const ROLES={
    gunner:{name:'Gunner',icon:'✛',color:'#ff7a5c',paths:['combat'],
      info:'Operates one fitted gun. Automatic fire from that gun hits harder and reaches further.',
      bonus:l=>({autoDamage:.05*l,autoRange:.04*l}),line:l=>'+'+Math.round(5*l)+'% auto damage · +'+Math.round(4*l)+'% auto range'},
    engineer:{name:'Engineer',icon:'⚙',color:'#ffc35c',paths:['industry','mining'],
      info:'Keeps the reactor and shield generator tuned, and patches the hull after a fight.',
      bonus:l=>({capRegen:.06*l,shieldRegen:.05*l,patch:2*l}),line:l=>'+'+Math.round(6*l)+'% capacitor · +'+Math.round(5*l)+'% shield regen · patches '+2*l+' hull after a fight'},
    pilot:{name:'Pilot',icon:'➤',color:'#8fb4ff',paths:['exploration','trade'],
      info:'Flies the ship hard. More thrust, quicker turns and a faster jump spool.',
      bonus:l=>({thrust:.04*l,turn:.05*l,spool:.05*l}),line:l=>'+'+Math.round(4*l)+'% thrust · +'+Math.round(5*l)+'% turn · '+Math.round(5*l)+'% faster jump spool'},
    explorer:{name:'Explorer',icon:'✦',color:'#7ee0a6',paths:['exploration','mining'],
      info:'Reads rock and signals. Mining runs yield more ore and rock scans lock faster.',
      bonus:l=>({ore:.05*l,scan:.08*l}),line:l=>'+'+Math.round(5*l)+'% ore · '+Math.round(8*l)+'% faster rock scans'},
    quartermaster:{name:'Quartermaster',icon:'⚖',color:'#c89bff',paths:['trade'],
      info:'Haggles everything. Bigger bounties, and pirates settle for less.',
      bonus:l=>({bounty:.06*l,tribute:.05*l}),line:l=>'+'+Math.round(6*l)+'% bounties · pirates ask '+Math.round(5*l)+'% less'},
    medic:{name:'Medic',icon:'✚',color:'#ff7eb6',paths:['exploration','combat'],wage:6,
      info:'Runs triage and the medbay. Fewer crew get hurt, and the hurt recover faster in flight without port fees.',
      bonus:l=>({injuryResist:.07*l,healRate:.1*l,seriousMitigation:.05*l}),line:l=>'−'+Math.round(7*l)+'% injury risk · +'+Math.round(10*l)+'% in-flight recovery speed'},
    tactician:{name:'Tactician',icon:'◈',color:'#5eead4',paths:['combat','exploration'],wage:8,
      info:'Runs the sensors and electronic warfare. Longer radar, better odds of spotting trouble early, and jammed enemy aim.',
      bonus:l=>({radarRange:.07*l,stealthDetect:.08*l,ewEvade:.03*l}),line:l=>'+'+Math.round(7*l)+'% radar range · +'+Math.round(8*l)+'% stealth detection · +'+Math.round(3*l)+'% jamming'},
    flight_chief:{name:'Flight Chief',icon:'❖',color:'#fb923c',paths:['industry','combat'],wage:6,
      info:'Commands the launch bays and deck cranes. Hangar craft launch and re-arm faster, wingmen are repaired sooner, and the tractor beam pulls harder.',
      bonus:l=>({hangarTurnaround:.08*l,wingmanRepair:.06*l,tractorSpeed:.07*l}),line:l=>'+'+Math.round(8*l)+'% hangar launch and re-arm · +'+Math.round(6*l)+'% wingman repairs · +'+Math.round(7*l)+'% tractor speed'},
  };
  // Any number of specialists stack in full, up to the point where a bonus would break what it touches.
  const BONUS_CAP={thrust:1,turn:1,spool:.5,ore:1.5,scan:2.4,tribute:.5,injuryResist:.8,seriousMitigation:.9,ewEvade:.5,radarRange:1.5,stealthDetect:.8,hangarTurnaround:2,wingmanRepair:.75,tractorSpeed:1.5};
  // Mercenary hulls: the same frames pirates fly, bought second-hand and repainted.
  const MERC_SHIPS={
    corsair:{name:'Corsair interceptor',minLevel:1},
    raider:{name:'Vanguard raider',minLevel:3},
    hammerhead:{name:'Hammerhead corvette',minLevel:6},
  };
  const FIRST=['Ada','Bram','Cass','Dario','Esme','Fen','Gus','Hale','Ines','Jory','Kai','Lena','Milo','Nadia','Orin','Pia','Quill','Rook','Sable','Tamsin',
    'Ugo','Vera','Wren','Xan','Yara','Zeke','Ilse','Mags','Tobin','Odile','Reza','Suki','Bo','Ines','Kofi','Lark','Nell','Piet','Rhea','Sol'];
  const LAST=['Varga','Okafor','Lindqvist','Moreau','Tanaka','Reyes','Kowal','Abara','Strand','Petrov','Halloran','Ibsen','Dube','Castellan','Nakamura',
    'Vance','Oyelaran','Brask','Mertens','Quist','Rourke','Sato','Teague','Ulloa','Wexler','Yilmaz','Zane','Fairweather','Gallo','Hesse'];
  const NICKS=['Ashfall','Two-Bolts','Halo','Rust','Moth','Kestrel','Gravel','Static','Juniper','Vex','Cinder','Patch','Lucky','Torque','Sparrow','Grit',
    'Nails','Dutch','Ghost','Ironside','Bishop','Rivet','Comet','Whisper','Hex','Brick','Flint','Nova','Socket','Mako','Sixgun','Tinker','Wisp','Doc',
    'Slipstream','Pepper','Crowbar','Lantern','Fuse','Sunday'];
  const pick=(list,r)=>list[Math.floor(r*list.length)%list.length];
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const wallet=state=>Number.isSafeInteger(state.credits)&&state.credits>=0?state.credits:250;

  // ---------- Levels and wages ----------
  // XP to reach a level: 0, 100, 400, 900 ... (100 × (level-1)²).
  const levelOf=xp=>clamp(1+Math.floor(Math.sqrt(Math.max(0,xp)/100)),1,MAX_LEVEL);
  const xpFor=level=>100*(level-1)**2;
  const wage=m=>m.kind==='merc'?Math.round((120+60*m.level)*(m.clan?.5:1)):0;
  const fee=m=>m.kind==='merc'?wage(m):60*m.level**2;
  const hires=state=>state?.crew?.members??[];
  const crewAll=state=>hires(state).filter(m=>m.kind!=='merc');
  // A gun brings its own station. Hull data still defines non-gunnery jobs
  // and the number of discretionary berths, independent of the current fit.
  const mountKey=gun=>gun.kind+':'+gun.point;
  function gunMounts(s){
    // Avoid reprocessing the cargo and equipment grid on every HUD update.
    const fit=s.layout?.weapons?.length===F.logistics.hulls[s.hull??0].hardpoints?s.layout:undefined;
    return F.modules.mountedWeapons(s,fit).filter(({weapon})=>
      !weapon.miningYield&&!weapon.miningHardware&&!weapon.ram);
  }
  function staffing(s){
    const hull=F.logistics.hulls[s.hull??0];
    const guns=gunMounts(s);
    const roles={...hull.stations.required};
    delete roles.gunner;
    if(guns.length)roles.gunner=guns.length;
    const required=1+Object.values(roles).reduce((a,b)=>a+b,0);
    return {roles,guns,required,max:required+hull.crew.max-hull.crew.required};
  }
  const stock=new Map();
  function stockStaffing(tier){
    if(!stock.has(tier))stock.set(tier,staffing(F.logistics.newShip('preview',tier)));
    return stock.get(tier);
  }
  const berths=s=>staffing(s).max-1;
  const complement=s=>s.shipWatch?.complement;
  const roster=s=>[...hires(s),...(complement(s)?.included||[])];

  // ShipWatch travels with the actual ship. Keep the ship's people here so
  // levels, injuries, portraits and assigned rooms survive a change of hull.
  // Paid specialists belong to the pilot. Only their IDs go in the ship manifest.
  function commission(s,now=Date.now()){
    const hull=F.logistics.hulls[s.hull??0];
    if(!hull)return false;
    const {roles,guns,max}=staffing(s),keys=guns.map(mountKey);
    const prior=complement(s)?.model===hull.id?complement(s):null;
    if(max===1&&!prior)return false;
    const jobs=Object.entries(roles).flatMap(([role,n])=>Array(n).fill(role));
    if(prior?.gunKeys?.length===keys.length&&keys.every((key,i)=>prior.gunKeys[i]===key)&&
        prior.slots.length===max-1&&prior.included.length===jobs.length&&
        jobs.every((role,i)=>prior.included[i].role===role))return false;

    const pool=crewAll(s).sort((a,b)=>b.level-a.level);
    const names=new Set([...pool,...(prior?.included||[]),...Object.values(prior?.standby||{})].map(m=>m.nick));
    const slots=Array(max-1).fill(null),standby={...prior?.standby};
    const oldCrew=prior?.included||[];
    // Keep the seat holders on unchanged mounts even if a lower numbered
    // slot is cleared. Old fixed rosters map to occupied guns in order.
    const unusedMounts=Array.from({length:hull.hardpoints},(_,i)=>'weapon:'+i).filter(key=>!keys.includes(key));
    let gunIndex=0;
    const previous=oldCrew.map((m,i)=>{
      if(m.role!=='gunner')return {m,i};
      const index=gunIndex++;
      const key=prior.gunKeys?.[index]??keys[index]??unusedMounts[index-keys.length];
      standby[key]=m;
      return {m,i,key};
    });
    const firstGun=jobs.length-keys.length;
    const included=jobs.map((role,i)=>{
      const key=keys[i-firstGun];
      const index=previous.findIndex(p=>p.m.role===role&&p.key===key);
      if(index>=0){
        const old=previous.splice(index,1)[0];
        slots[i]=prior.slots[old.i];
        if(key)delete standby[key];
        return old.m;
      }
      if(key&&standby[key]){
        const saved=standby[key];
        delete standby[key];
        return saved;
      }
      const id='staff-'+(s.activeShip||hull.id)+'-'+role+'-'+(key||i);
      const m=rollMember(s.seed+'/'+hull.id+'/'+id+'/'+now,'crew');
      distinctNick(m,names);
      return {...m,id,role,level:1,xp:0,hiredAt:now,included:true};
    });
    assignPortraits(included.filter(m=>!m.portraitIndex),pool.concat(included.filter(m=>m.portraitIndex)));
    if(prior){
      // Preserve optional hires and deliberate reserve choices on refits.
      // An old optional gunner can relieve an included gunner, or wait ashore.
      prior.slots.slice(oldCrew.length).forEach((id,i)=>{
        const hire=pool.find(m=>m.id===id);
        if(!hire)return;
        if(hire.role!=='gunner')slots[included.length+i]=id;
        else{
          const vacant=included.findIndex((m,j)=>m.role==='gunner'&&!slots[j]);
          if(vacant>=0)slots[vacant]=id;
        }
      });
    }else{
      // First boarding, including legacy saves without a complement.
      for(let i=0;i<slots.length;i++){
        const index=pool.findIndex(m=>included[i]?m.role===included[i].role&&!injured(m,now)?.serious:m.role!=='gunner');
        if(index>=0)slots[i]=pool.splice(index,1)[0].id;
      }
    }
    const watch=s.shipWatch??={};
    watch.complement={model:hull.id,included,slots,gunKeys:keys,standby};
    return true;
  }
  function manifest(s){
    const paid=crewAll(s),watch=complement(s),{max,guns}=staffing(s);
    // Simulator fixtures can supply a plain roster without owning a ship.
    let gunIndex=0;
    return Array.from({length:max-1},(_,index)=>{
      const base=watch?.included[index];
      const member=watch?paid.find(m=>m.id===watch.slots[index]&&(!base||base.role===m.role))||base:paid[index];
      const gun=member?.role==='gunner'?guns[gunIndex++]:undefined;
      return {index,base,member,gun};
    });
  }
  function crewAboard(state){
    const slots=manifest(state),hired=slots.map(slot=>slot.member).filter(Boolean);
    const trial=state?.shipWatch?.testHands?.filter(m=>m.role!=='gunner');
    return (trial&&F.debugMode(state)?hired.concat(trial):hired).slice(0,slots.length);
  }
  function crewAshore(s){
    const aboard=new Set(crewAboard(s));
    return crewAll(s).filter(m=>!aboard.has(m));
  }
  const compatible=(slot,m)=>slot.base?slot.base.role===m.role:m.role!=='gunner';
  function assignable(s,m){
    return manifest(s).filter(slot=>compatible(slot,m));
  }
  // Prefer a genuine upgrade, then a free optional slot. Replacing another
  // paid specialist always needs an explicit choice on the hiring board.
  function suggested(s,m){
    const choices=assignable(s,m);
    return choices.filter(x=>x.member?.included&&x.member.level<m.level)
      .sort((a,b)=>a.member.level-b.member.level)[0]||choices.find(x=>!x.member);
  }
  function testHands(state){
    const hull=F.logistics.hulls[state.hull??0];
    const jobs=[staffing(state).roles,hull.stations.optional].flatMap(stations=>
      Object.entries(stations).flatMap(([role,n])=>role==='gunner'?[]:Array(n).fill(role)));
    const real=manifest(state).map(slot=>slot.member).filter(Boolean);
    const taken=new Set(real.map(m=>m.nick));
    for(const m of real){
      const index=jobs.indexOf(m.role);
      if(index!==-1)jobs.splice(index,1);
    }
    return assignPortraits(Array.from({length:berths(state)-real.length},(_,i)=>{
      const id='test-'+hull.id+'-'+i,m=rollMember(id,'crew');
      distinctNick(m,taken);
      return {...m,id,role:jobs[i]||'engineer',test:true};
    }),real);
  }
  function manning(state,now=Date.now()){
    const required=staffing(state).required-1,team=crewAboard(state);
    const fit=complement(state)?manifest(state).filter(({base,member})=>base&&!injured(member,now)?.serious).length:
      team.filter(m=>!injured(m,now)?.serious).length;
    const missing=Math.max(0,required-fit);
    return {required,berths:berths(state),aboard:team.length,missing,penalty:Math.min(SHORT_CAP,missing*SHORT_SEAT)};
  }
  function merc(state,now=Date.now()){return roster(state).find(m=>m.kind==='merc'&&!(m.downUntil>now))||null;}
  function mercAny(state){return roster(state).find(m=>m.kind==='merc')||null;}
  // A gunner's bonus belongs to that mount, never to the whole battery.
  function gunBonuses(s,now=Date.now()){
    const out={};
    for(const {member,gun} of manifest(s)){
      if(!gun)continue;
      const hurt=injured(member,now);
      if(!hurt?.serious)out[mountKey(gun)]=ROLES.gunner.bonus(member.level*(hurt?.5:1));
    }
    return out;
  }
  // Ship-wide bonuses. Mercenaries fly their own ship and add none.
  function bonuses(state){
    const out={capRegen:0,shieldRegen:0,patch:0,thrust:0,turn:0,spool:0,ore:0,scan:0,bounty:0,tribute:0,
      injuryResist:0,healRate:0,seriousMitigation:0,radarRange:0,stealthDetect:0,ewEvade:0,hangarTurnaround:0,wingmanRepair:0,tractorSpeed:0};
    const now=Date.now();
    for(const m of crewAboard(state)){
      const hurt=injured(m,now);
      if(hurt?.serious||m.role==='gunner')continue;
      const b=ROLES[m.role]?.bonus(m.level)||{};
      for(const [k,v] of Object.entries(b))out[k]=(out[k]||0)+v*(hurt?.5:1);
    }
    for(const [k,cap] of Object.entries(BONUS_CAP))out[k]=Math.min(cap,out[k]);
    return out;
  }
  // ---------- Injuries ----------
  // A ship that takes a beating can hurt the people aboard: the worse the damage, the likelier and the longer. A light
  // injury halves a member's bonus; a serious one takes them off duty. Both heal with time, faster with a fit engineer or medic
  // aboard, or at once in a port's infirmary for a fee.
  const INJURIES=['shrapnel wounds','plasma burns','a concussion','a broken arm','cracked ribs','flash blindness','a dislocated shoulder','smoke inhalation'];
  const HOUR=3600000;
  function injured(m,now=Date.now()){return m?.injury&&m.injury.until>now?m.injury:null;}
  function injuryChance(lost,defeat){return defeat?.5:lost<.35?0:Math.min(.5,(lost-.25)*.9);}
  function injure(next,{lost=0,defeat=false,now=Date.now(),roll=Math.random}={}){
    const aboard=crewAboard(next),care=bonuses(next),chance=injuryChance(lost,defeat)*(1-care.injuryResist);
    if(!aboard.length||!chance)return [];
    const engineer=aboard.some(m=>m.role==='engineer'&&!injured(m,now));
    const out=[];
    for(const m of aboard){
      if(injured(m,now)||roll()>=chance)continue;
      const serious=(defeat?roll()<.6:lost>.7&&roll()<.5)&&!(care.seriousMitigation&&roll()<care.seriousMitigation);
      let hours=serious?16+roll()*8:5+roll()*5;
      if(engineer&&m.role!=='engineer')hours*=.7;
      hours/=1+care.healRate;
      m.injury={until:now+Math.round(hours*HOUR),serious,what:INJURIES[Math.floor(roll()*INJURIES.length)%INJURIES.length]};
      out.push(m);
    }
    return out;
  }
  function injuryText(m,now=Date.now()){
    const i=injured(m,now);
    if(!i)return '';
    const minutes=Math.max(1,Math.ceil((i.until-now)/60000));
    const remaining=minutes<60?minutes+' min':Math.ceil(minutes/60)+' h';
    return 'Injured · '+i.what+' · '+remaining+' to heal · '+(i.serious?'off duty':'bonus halved');
  }
  function healCost(m,now=Date.now()){
    const i=injured(m,now);
    if(!i||i.drill)return 0;
    return Math.max(20,Math.ceil((i.until-now)/HOUR*(i.serious?14:7)));
  }
  function displayName(m){return m.first+' “'+m.nick+'” '+m.last;}

  // ---------- Hiring boards ----------
  // Each port posts a few crew and sometimes a mercenary. The board changes once a day.
  const dayOf=now=>Math.floor(now/DAY);
  function distinctNick(m,used){
    if(used.has(m.nick))m.nick=NICKS.find(n=>!used.has(n))||m.nick+' '+(used.size+1);
    used.add(m.nick);
  }
  function rollMember(seedKey,kind,levelBias=0){
    const r=k=>F.random(seedKey+'/'+k);
    const role=kind==='merc'?null:pick(Object.keys(ROLES),r('role'));
    const lv=clamp(1+Math.floor(r('level')**1.8*5)+levelBias,1,kind==='merc'?8:6);
    const m={kind,role,level:lv,xp:xpFor(lv),first:pick(FIRST,r('first')),last:pick(LAST,r('last')),nick:pick(NICKS,r('nick')),face:Math.floor(r('face')*1e9)};
    if(kind==='merc'){
      const ships=Object.entries(MERC_SHIPS).filter(([,s])=>s.minLevel<=lv);
      const [cls]=ships[Math.floor(r('ship')*ships.length)%ships.length];
      m.ship={cls,name:pick(['Last Orders','Tin Halo','Bad Penny','Hollow Moon','Quiet Riot','Saint Ruin','Long Shot','Cold Coffee','Iron Psalm','Rough Draft'],r('shipname'))};
    }
    return m;
  }
  function offers(state,star,site,now=Date.now()){
    if(!site)return [];
    const day=dayOf(now),key=site.id+'/crew-board/'+day,bubble=F.regionName?.(F.worldPoint(star))==='Main Bubble';
    const list=[];
    // Bigger ships need more hands, so their captains hear of more people looking for work.
    const {roles,max}=staffing(state);
    const count=(site.category==='space_station'?3:2)+(max>=4?2:0);
    for(let i=0;i<count;i++){
      const m=rollMember(key+'/'+i,'crew',bubble?0:1);
      list.push({...m,id:key+'/'+i,wage:wage(m)});
    }
    // Include a specialist for each required role on the daily board.
    for(const role of Object.keys(roles)){
      if(list.some(o=>o.role===role&&o.level>1))continue;
      const id=key+'/specialist/'+role;
      list.push({...rollMember(id,'crew',1),id,role});
    }
    if(F.random(key+'/merc')<(site.category==='space_station'?.7:.45)){
      const m=rollMember(key+'/m','merc',bubble?0:1);
      list.push({...m,id:key+'/m',wage:wage(m)});
    }
    const taken=new Set(state.crew?.taken??[]);
    const hasGun=!!roles.gunner;
    const available=list.filter(o=>!taken.has(o.id)&&(hasGun||o.role!=='gunner')),existing=roster(state);
    const names=new Set(existing.map(m=>m.nick));
    for(const m of available)distinctNick(m,names);
    return assignPortraits(available,existing);
  }
  function hireQuote(state,offer,berth){
    if(!offer)return 'That contract is gone.';
    if(offer.kind==='merc'){
      if(mercAny(state))return 'You already have a mercenary wingman.';
    }else{
      if(!berths(state))return 'This ship only seats its pilot.';
      const choices=assignable(state,offer);
      if(!choices.length)return 'No compatible crew position on this ship.';
      if(berth===undefined){
        if(!suggested(state,offer))return 'No free crew berths. Choose who to relieve.';
      }else if(!choices.some(slot=>slot.index===berth))return 'Choose a compatible berth.';
    }
    if(wallet(state)<fee(offer))return 'Requires '+fee(offer)+' Mr'+(offer.kind==='merc'?' for the first week.':'.');
    return '';
  }

  // ---------- Commands (server) ----------
  // `site` and `star` are validated by the caller for port commands.
  function act(state,command,ctx={}){
    const now=ctx.now??Date.now(),fail=error=>({error});
    const next=structuredClone(state);
    next.crew??={members:[],taken:[]};
    next.crew.members??=[];next.crew.taken??=[];
    commission(next,now);
    const find=id=>roster(next).find(m=>m.id===id);
    const leaveSeat=m=>{
      const slots=complement(next)?.slots;
      const index=slots?.indexOf(m.id)??-1;
      if(index!==-1)slots[index]=null;
    };
    const log=text=>{next.log=[{text,kind:'crew'},...(next.log||[])].slice(0,60);};
    let message;
    if(command.type==='crew-hire'){
      if(!ctx.site)return fail('Contact a surveyed local port.');
      if(next.portDock!==ctx.site.id)return fail('Dock at the port to sign crew.');
      const offer=offers(next,ctx.star,ctx.site,now).find(o=>o.id===command.offer);
      const reason=hireQuote(next,offer,command.berth);
      if(reason)return fail(reason);
      next.credits=wallet(next)-fee(offer);
      const member={...offer,id:'crew-'+now.toString(36)+'-'+Math.floor(F.random(offer.id+'/id')*1e6).toString(36),hiredAt:now,from:ctx.site.name};
      delete member.wage;
      if(member.kind==='merc')member.paidUntil=now+WEEK;
      else complement(next).slots[command.berth??suggested(next,offer).index]=member.id;
      next.crew.members.push(member);
      // A new medic sees to anyone already hurt.
      if(member.role==='medic')for(const m of crewAboard(next))if(injured(m,now))m.injury.until=now+Math.round((m.injury.until-now)/(1+ROLES.medic.bonus(member.level).healRate));
      next.crew.taken=[...next.crew.taken,offer.id].slice(-40);
      message=(offer.kind==='merc'?'Contracted mercenary ':'Signed on ')+displayName(member)+(offer.kind==='merc'?' and the '+member.ship.name:' as '+ROLES[member.role].name.toLowerCase())+
        ' · '+fee(offer)+(member.kind==='merc'?' Mr for the first week.':' Mr paid in full.');
    }else if(command.type==='crew-dismiss'){
      const m=find(command.id);
      if(!m)return fail('No such crew member.');
      if(m.included)return fail('This post comes with the ship. Assign another specialist to relieve them.');
      leaveSeat(m);
      if(next.shipWatch?.posts)delete next.shipWatch.posts[m.id];
      next.crew.members=next.crew.members.filter(x=>x!==m);
      message=displayName(m)+(m.kind==='merc'?' takes the '+m.ship.name+' and leaves.':' packs a bag and leaves the ship.');
    }else if(command.type==='crew-reserve'||command.type==='crew-board'){
      const m=find(command.id);
      if(!m||m.kind==='merc'||m.included)return fail('Choose a hired crew member.');
      if(!berths(next))return fail('This ship only seats its pilot.');
      const current=complement(next).slots.indexOf(m.id);
      if(command.type==='crew-reserve'){
        if(current<0)return fail('Already in reserve.');
        leaveSeat(m);
        message=m.nick+' returned to reserve.';
      }else{
        const slot=command.berth===undefined?suggested(next,m):assignable(next,m).find(slot=>slot.index===command.berth);
        if(!slot||slot.index===current)return fail('Choose another compatible berth.');
        leaveSeat(m);
        complement(next).slots[slot.index]=m.id;
        message=m.nick+' reporting for duty.'+(slot.member?' '+slot.member.nick+' relieved.':'');
      }
    }else if(command.type==='crew-rename'){
      const m=find(command.id);
      if(!m)return fail('No such crew member.');
      const nick=String(command.nick??'').trim().replace(/\s+/g,' ');
      if(!/^[\p{L}\p{N} .'\-]{1,18}$/u.test(nick))return fail('Nicknames use 1–18 letters, digits, spaces, dots, dashes or apostrophes.');
      m.nick=nick;
      message='They answer to “'+nick+'” now.';
    }else if(command.type==='crew-clan'){
      const m=find(command.id);
      if(!m)return fail('No such crew member.');
      if(!ctx.clan)return fail('Join a clan first.');
      if(m.clan)return fail(displayName(m)+' is already a clan member.');
      const reason=clanQuote(next,m,now,ctx.debug);
      if(reason)return fail(reason);
      m.clan=ctx.clan.id;m.clanName=ctx.clan.name;
      message=displayName(m)+' joined '+ctx.clan.name+'.'+(m.kind==='merc'?' Their wage halves to '+wage(m)+' Mr a week.':'');
    }else if(command.type==='crew-heal'){
      const m=find(command.id);
      if(!m)return fail('No such crew member.');
      if(!injured(m,now))return fail(displayName(m)+' is fit for duty.');
      if(!ctx.site||next.portDock!==ctx.site.id)return fail('Dock at a port to use its infirmary.');
      const cost=healCost(m,now);
      if(wallet(next)<cost)return fail('The infirmary wants '+cost+' Mr.');
      next.credits=wallet(next)-cost;
      delete m.injury;
      message=displayName(m)+' was patched up in the infirmary at '+ctx.site.name+' for '+cost+' Mr.';
    }else return fail('Unknown crew command.');
    log(message);
    return {state:next,message};
  }
  // Time aboard before they'll take the clan's colours.
  const CLAN_DAYS=5;
  function clanQuote(state,m,now=Date.now(),debug=false){
    if(debug)return '';
    const days=(now-(m.hiredAt||now))/DAY;
    if(days<CLAN_DAYS)return 'They want '+Math.ceil(CLAN_DAYS-days)+' more day'+(Math.ceil(CLAN_DAYS-days)===1?'':'s')+' aboard before joining your clan.';
    if(m.level<2)return 'They want to reach level 2 first.';
    return '';
  }
  // Regular crew (including legacy hires) no longer draw weekly wages.
  function settle(state,now=Date.now()){
    let changed=commission(state,now);
    for(const m of roster(state)){
      if(m.kind==='merc')m.paidUntil??=now+WEEK;
      else if(m.paidUntil!==undefined){delete m.paidUntil;changed=true;}
      for(let i=0;m.kind==='merc'&&i<8&&now>=m.paidUntil;i++){
        const cost=wage(m);
        if(wallet(state)>=cost){
          state.credits=wallet(state)-cost;m.paidUntil+=WEEK;
          state.log=[{text:'Paid '+displayName(m)+' '+cost+' Mr for the week.',kind:'crew'},...(state.log||[])].slice(0,60);
        }else{
          state.crew.members=state.crew.members.filter(x=>x!==m);changed=true;
          state.log=[{text:displayName(m)+' left: you could not cover their '+cost+' Mr wage.',kind:'crew'},...(state.log||[])].slice(0,60);
          break;
        }
        changed=true;
      }
      if(m.downUntil&&now>=m.downUntil){delete m.downUntil;changed=true;}
      if(m.injury&&now>=m.injury.until){
        delete m.injury;changed=true;
        state.log=[{text:displayName(m)+' is back on duty.',kind:'crew'},...(state.log||[])].slice(0,60);
      }
    }
    return changed;
  }
  function trainingRate(m){
    if(m.life?.shaken)return .75;
    return m.life?.loyalty>=75?1.25:1;
  }
  // Crew learn alongside the pilot: a share of the career XP earned on their role's paths, a little from the rest.
  function award(before,after){
    const list=roster(after);
    if(!list.length)return [];
    const was=before?.career?.xp||{},now=after.career?.xp||{},ups=[];
    const gained={};
    for(const path of Object.keys(now))gained[path]=Math.max(0,(now[path]||0)-(was[path]||0));
    if(!Object.values(gained).some(Boolean))return ups;
    const working=new Set(crewAboard(after));
    for(const m of list){
      if(m.kind!=='merc'&&!working.has(m))continue;
      const paths=m.kind==='merc'?['combat']:ROLES[m.role]?.paths||[];
      const hurt=injured(m);
      if(hurt?.serious)continue;
      let xp=0;
      for(const [path,n] of Object.entries(gained))xp+=n*(paths.includes(path)?.6:.1)*(hurt?.5:1);
      if(!(xp>0))continue;
      const old=m.level;
      m.xp=Math.round((m.xp||0)+xp*trainingRate(m));
      m.level=levelOf(m.xp);
      if(m.level>old){
        const text=displayName(m)+' reached level '+m.level+(m.kind==='merc'?'.':' · '+ROLES[m.role].line(m.level)+'.');
        after.log=[{text,kind:'crew'},...(after.log||[])].slice(0,60);
        ups.push(text);
      }
    }
    return ups;
  }

  // ---------- Pirate hails ----------
  // Some pirate patrols open a channel before they attack and demand a cut of the money and cargo aboard. Every roll
  // is seeded on the system and the pilot's victory count, so the client shows exactly what the server will accept.
  function hailKey(state){return state.seed+'/'+state.location+'/'+(state.victories?.length||0)+'/hail';}
  function hails(state){
    const b=state.battle;
    if(!b||b.enemy!=='Pirate'||b.raid||b.ambush||b.traffic)return false;
    const d=demand(state);
    if(!d.credits&&!d.materials.some(Boolean))return false;
    return F.random(hailKey(state))<.55;
  }
  function demand(state,haggled=false){
    const key=hailKey(state),qm=bonuses(state).tribute;
    let pct=(.14+.16*F.random(key+'/pct'))*(1-Math.min(.5,qm));
    if(haggled)pct/=2;
    const mats=F.logistics.components(state.cargo);
    return {pct,credits:Math.floor(wallet(state)*pct),materials:mats.map(n=>Math.floor((n||0)*pct))};
  }
  function haggleWorks(state){return F.random(hailKey(state)+'/haggle')<.45+Math.min(.3,bonuses(state).tribute);}
  // A threat lands when the ship looks dangerous: more hull, shield and guns than a patrol wants to tangle with.
  function threat(state){
    const s=F.modules.stats(state),guns=F.modules.mountedWeapons?F.modules.mountedWeapons(state).reduce((n,{weapon})=>n+(weapon.power||0),0):0;
    const wing=merc(state)?120:0;
    return (s.hull||40)+(s.shield||0)*4+guns*2+wing;
  }
  const bluffOdds=state=>clamp((threat(state)-110)/420,.08,.8);
  function bluffWorks(state){return F.random(hailKey(state)+'/bluff')<bluffOdds(state);}
  function ignoreWorks(state){return F.random(hailKey(state)+'/ignore')<.2+bluffOdds(state)*.3;}
  // Applies a paid demand. Materials come out of the cargo hold.
  function payTribute(next,haggled){
    const d=demand(next,haggled);
    next.credits=wallet(next)-d.credits;
    if(next.cargo)F.logistics.addCargo(next,d.materials.map(n=>-n));
    return d;
  }
  const demandText=d=>[d.credits?d.credits+' Mr':'',...d.materials.map((n,i)=>n?n+' '+F.resources[i].toLowerCase():'')].filter(Boolean).join(', ')||'nothing';

  // ---------- Wanted captains ----------
  // Three named pirate captains are wanted each week, each haunting one part of the galaxy. A pirate patrol met in a
  // captain's haunt may be theirs: a tougher flagship with an escort. Kill the captain and the bounty and their hold
  // are yours. Let them go (pay them off, or let them run) and they hold a grudge: the bounty on them rises, and
  // they come looking for you more often. Rolls are seeded, so the client shows exactly who the server will pay for.
  const HAUNTS=['Main Bubble','Core & Inner Reach','Fringes','Deep Dark'];
  const CAPTAIN_SHIP={'Main Bubble':'raider','Core & Inner Reach':'raider','Fringes':'hammerhead','Deep Dark':'marauder'};
  const CAPTAIN_BOUNTY={raider:[600,900],hammerhead:[1000,1500],marauder:[1800,2600]};
  const CAPTAIN_LOOT={raider:[[10,16],[5,9],[1,2]],hammerhead:[[14,22],[8,13],[2,4]],marauder:[[20,30],[12,18],[4,7]]};
  const TITLES=['Captain','Commodore','Mad','Red','Old','Black','Iron'];
  const CRIMES=['Gutted a Vane-Krupp ore convoy.','Spaced the crew of the freighter Halcyon.','Ransomed a colony water hauler.','Raided a medical relay.',
    'Sold refugees to the Iron Reavers.','Burned a survey outpost to the regolith.','Hijacked a passenger liner and its passengers.','Shot up a customs cutter for sport.'];
  const weekOf=now=>Math.floor(now/WEEK);
  function wanted(now=Date.now(),week=weekOf(now)){
    const r=k=>F.random('wanted/'+week+'/'+k);
    const zones=[...HAUNTS].sort((a,b)=>r('zone/'+a)-r('zone/'+b)).slice(0,3);
    return assignPortraits(zones.map((haunt,i)=>{
      const cls=CAPTAIN_SHIP[haunt],[lo,hi]=CAPTAIN_BOUNTY[cls];
      return {id:'cap-'+week+'-'+i,week,haunt,cls,kind:'merc',first:pick(TITLES,r(i+'/title')),nick:pick(NICKS,r(i+'/nick')),last:pick(LAST,r(i+'/last')),
        face:Math.floor(r(i+'/face')*1e9),bounty:Math.round((lo+(hi-lo)*r(i+'/bounty'))/10)*10,crime:CRIMES[(Math.floor(r('crime')*CRIMES.length)+i*3)%CRIMES.length]};
    }));
  }
  const captainName=c=>c.first+' “'+c.nick+'” '+c.last;
  const grudgeOf=(state,cap)=>state?.bounties?.grudge?.[cap.id]||0;
  function captainBounty(state,cap){return Math.round(cap.bounty*(1+.25*grudgeOf(state,cap))/10)*10;}
  function claimed(state,cap){return (state?.bounties?.claimed||[]).includes(cap.id);}
  // Where the pilot is: the region of the Morrow sector, or the fringes of anywhere else.
  function zoneOf(state){
    const star=F.recordAt?.(state.seed,state.location);
    if(!star)return null;
    const {galaxy,sector}=F.address(star.id);
    return F.isMorrow(galaxy,sector)?F.regionName(F.worldPoint(star)):'Fringes';
  }
  function captainFor(state,now=Date.now(),week=weekOf(now)){
    const b=state?.battle;
    if(!b||b.enemy!=='Pirate'||b.raid||b.ambush||b.traffic)return null;
    const zone=zoneOf(state);
    if(!zone)return null;
    for(const cap of wanted(now,week)){
      if(cap.haunt!==zone||claimed(state,cap))continue;
      const grudge=grudgeOf(state,cap);
      if(F.random(hailKey(state)+'/'+cap.id)<.3+.2*Math.min(3,grudge))return {...cap,reward:captainBounty(state,cap),grudge};
    }
    return null;
  }
  // The server checks the captain the client fought: this week's, or last week's for a fight that ran over midnight.
  function captainCheck(state,id,now=Date.now()){
    if(typeof id!=='string'||!id)return null;
    for(const at of [now,now-WEEK]){const cap=captainFor(state,at);if(cap?.id===id)return cap;}
    return null;
  }
  function claimCaptain(next,cap,bonus=0){
    next.bounties??={claimed:[],grudge:{}};
    const pay=Math.round(captainBounty(next,cap)*(1+bonus));
    const loot=CAPTAIN_LOOT[cap.cls].map(([a,b],i)=>a+Math.floor(F.random(cap.id+'/loot/'+i+'/'+next.seed)*(b-a+1)));
    next.bounties.claimed=[...(next.bounties.claimed||[]),cap.id].slice(-30);
    next.bounties.kills=(next.bounties.kills||0)+1;
    next.bounties.earned=(next.bounties.earned||0)+pay;
    next.credits=wallet(next)+pay;
    return {pay,loot};
  }
  // A captain who got away: the bounty on them grows and they come looking for you.
  function grudge(next,cap){
    next.bounties??={claimed:[],grudge:{}};
    const keep=Object.entries(next.bounties.grudge||{}).filter(([id])=>Number(id.split('-')[1])>=cap.week-1);
    next.bounties.grudge={...Object.fromEntries(keep),[cap.id]:Math.min(4,grudgeOf(next,cap)+1)};
    return captainBounty(next,cap);
  }

  // ---------- Portraits ----------
  // Keep the original face seed for deck sprites and pre-portrait saves. IDs
  // change on hire and nicknames are editable, so neither selects the artwork.
  const crewFaces=Array.from({length:18},(_,i)=>i+1),mercFaces=crewFaces.slice(0,9);
  const casts=[
    {names:['Ada','Cass','Esme','Ines','Lena','Nadia','Pia','Tamsin','Vera','Yara','Ilse','Mags','Odile','Suki','Nell','Rhea'],
      crew:crewFaces.slice(9),merc:[2,5,8]},
    {names:['Bram','Dario','Gus','Hale','Jory','Milo','Orin','Ugo','Zeke','Tobin','Reza','Kofi','Piet'],
      crew:crewFaces.slice(0,9),merc:[1,3,4,6,7,9]}
  ];
  function facePool(m){
    const group=casts.find(c=>c.names.includes(m.first));
    return m.kind==='merc'?(group?.merc||mercFaces):(group?.crew||crewFaces);
  }
  function portrait(m){
    const pool=facePool(m);
    const index=pool.includes(m.portraitIndex)?m.portraitIndex:pool[(m.face>>>0)%pool.length];
    return 'portraits/'+(m.kind==='merc'?'merc':'crew')+'-'+index+'.webp';
  }

  // Reserve the smaller pools first without changing the order on the board.
  // Keep the chosen portrait on the offer so it follows the person on hire.
  function assignPortraits(list,existing=[]){
    const hired=new Set(existing.map(portrait)),shown=new Set();
    for(const m of [...list].sort((a,b)=>facePool(a).length-facePool(b).length)){
      const pool=facePool(m),start=(m.face>>>0)%pool.length;
      let fallback;
      for(let i=0;i<pool.length;i++){
        m.portraitIndex=pool[(start+i)%pool.length];
        const src=portrait(m);
        if(shown.has(src))continue;
        fallback??=m.portraitIndex;
        if(!hired.has(src)){fallback=m.portraitIndex;break;}
      }
      m.portraitIndex=fallback??pool[start];
      // A full test carrier can exhaust one cast. Use a matching name from
      // the other cast before repeating a portrait already on the deck.
      if(m.test&&hired.has(portrait(m))){
        const free=crewFaces.find(i=>{
          const src='portraits/crew-'+i+'.webp';
          return !hired.has(src)&&!shown.has(src);
        });
        if(free){
          m.portraitIndex=free;
          m.first=pick(casts.find(c=>c.crew.includes(free)).names,F.random(m.id+'/first'));
        }
      }
      shown.add(portrait(m));
    }
    return list;
  }
  return {DAY,WEEK,MAX_MERCS,SHORT_SEAT,SHORT_CAP,berths,manning,crewAll,crewAshore,MAX_LEVEL,CLAN_DAYS,ROLES,MERC_SHIPS,levelOf,xpFor,wage,fee,roster,crewAboard,testHands,merc,mercAny,bonuses,displayName,
    trainingRate,staffing,stockStaffing,gunMounts,gunBonuses,commission,manifest,compatible,assignable,suggested,offers,hireQuote,act,clanQuote,settle,award,hails,demand,haggleWorks,bluffWorks,bluffOdds,ignoreWorks,payTribute,demandText,threat,portrait,
    injured,injure,injuryChance,injuryText,healCost,wanted,weekOf,captainName,captainBounty,claimed,grudgeOf,zoneOf,captainFor,captainCheck,claimCaptain,grudge};
});
