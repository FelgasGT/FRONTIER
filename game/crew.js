'use strict';
// Crew and mercenaries, wanted pirate captains, and the rules for pirates who hail before they attack.
// Crew sign on at ports for a weekly wage in Morrows. Each has a role with its own bonus that grows as they level up
// alongside the pilot's career. Every hull has its own berths: some it needs to run properly, the rest optional, and
// the player always takes the pilot's seat. A mercenary flies their own ship as a wingman (one at a time). Crew who have served a
// while can be signed to the pilot's clan, which halves their wage. Shared by the client and the server: hiring,
// wages and pirate demands are decided on the server with the same functions the client uses to show them.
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
      info:'Runs the turrets. Weapons on auto hit harder and reach further.',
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
  function wage(m){
    const base=m.kind==='merc'?120+60*m.level:30+20*m.level+(m.role==='gunner'||m.role==='engineer'?6:ROLES[m.role]?.wage||0);
    return Math.round(base*(m.clan?.5:1));
  }
  const fee=m=>wage(m);
  function roster(state){return state?.crew?.members??[];}
  const crewAll=state=>roster(state).filter(m=>m.kind!=='merc');
  // Berths on the hull being flown, less the pilot's own seat. Anyone past them waits ashore: paid, but no help.
  const seats=state=>F.logistics?.hulls?.[state?.hull??0]?.crew||{required:1,max:3};
  const berths=state=>Math.max(0,seats(state).max-1);
  // Test crew belong to one hull and never join the hired roster, draw wages
  // or displace a real recruit. Disabling debug immediately removes their effects.
  function crewAboard(state){
    const hired=crewAll(state),trial=state?.shipWatch?.testHands;
    return (trial&&F.debugMode(state)?hired.concat(trial):hired).slice(0,berths(state));
  }
  function testHands(state){
    const hull=F.logistics.hulls[state.hull??0];
    const jobs=[hull.stations.required,hull.stations.optional].flatMap(stations=>
      Object.entries(stations).flatMap(([role,n])=>Array(n).fill(role)));
    const real=crewAll(state).slice(0,berths(state));
    const taken=new Set(real.map(m=>m.nick));
    for(const m of real){
      const index=jobs.indexOf(m.role);
      if(index!==-1)jobs.splice(index,1);
    }
    return Array.from({length:berths(state)-real.length},(_,i)=>{
      const id='test-'+hull.id+'-'+i,m=rollMember(id,'crew');
      if(taken.has(m.nick))m.nick=NICKS.find(name=>!taken.has(name))||m.nick+' '+i;
      taken.add(m.nick);
      return {...m,id,role:jobs[i]||'engineer',test:true};
    });
  }
  function crewAshore(state){return crewAll(state).slice(berths(state));}
  // How well the ship is crewed. Anyone fit for duty can hold a required seat, whatever their role.
  function manning(state,now=Date.now()){
    const required=Math.max(0,seats(state).required-1),fit=crewAboard(state).filter(m=>!injured(m,now)?.serious).length;
    const missing=Math.max(0,required-fit);
    return {required,berths:berths(state),aboard:crewAboard(state).length,missing,penalty:Math.min(SHORT_CAP,missing*SHORT_SEAT)};
  }
  function merc(state,now=Date.now()){return roster(state).find(m=>m.kind==='merc'&&!(m.downUntil>now))||null;}
  function mercAny(state){return roster(state).find(m=>m.kind==='merc')||null;}
  // Summed role bonuses for everyone aboard. Mercenaries fly their own ship and add none.
  function bonuses(state){
    const out={autoDamage:0,autoRange:0,capRegen:0,shieldRegen:0,patch:0,thrust:0,turn:0,spool:0,ore:0,scan:0,bounty:0,tribute:0,
      injuryResist:0,healRate:0,seriousMitigation:0,radarRange:0,stealthDetect:0,ewEvade:0,hangarTurnaround:0,wingmanRepair:0,tractorSpeed:0};
    const now=Date.now();
    for(const m of crewAboard(state)){
      const hurt=injured(m,now);
      if(hurt?.serious)continue;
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
    const h=Math.max(1,Math.ceil((i.until-now)/HOUR));
    return 'Injured · '+i.what+' · '+h+' h to heal · '+(i.serious?'off duty':'bonus halved');
  }
  function healCost(m,now=Date.now()){
    const i=injured(m,now);
    if(!i)return 0;
    return Math.max(20,Math.ceil((i.until-now)/HOUR*(i.serious?14:7)));
  }
  function displayName(m){return m.first+' “'+m.nick+'” '+m.last;}

  // ---------- Hiring boards ----------
  // Each port posts a few crew and sometimes a mercenary. The board changes once a day.
  const dayOf=now=>Math.floor(now/DAY);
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
    const count=(site.category==='space_station'?3:2)+(berths(state)>=3?2:0);
    for(let i=0;i<count;i++){
      const m=rollMember(key+'/'+i,'crew',bubble?0:1);
      list.push({...m,id:key+'/'+i,wage:wage(m)});
    }
    if(F.random(key+'/merc')<(site.category==='space_station'?.7:.45)){
      const m=rollMember(key+'/m','merc',bubble?0:1);
      list.push({...m,id:key+'/m',wage:wage(m)});
    }
    const taken=new Set(state.crew?.taken??[]);
    return list.filter(o=>!taken.has(o.id));
  }
  function hireQuote(state,offer){
    if(!offer)return 'That contract is gone.';
    const list=roster(state);
    if(offer.kind==='merc'&&list.filter(m=>m.kind==='merc').length>=MAX_MERCS)return 'You already have a mercenary wingman.';
    if(offer.kind!=='merc'&&crewAll(state).length>=berths(state))return berths(state)?'No free crew berths on this ship ('+berths(state)+' beside the pilot).':'This ship only seats its pilot.';
    if(wallet(state)<fee(offer))return 'Requires '+fee(offer)+' Mr for the first week.';
    return '';
  }

  // ---------- Commands (server) ----------
  // `site` and `star` are validated by the caller for port commands.
  function act(state,command,ctx={}){
    const now=ctx.now??Date.now(),fail=error=>({error});
    const next=structuredClone(state);
    next.crew??={members:[],taken:[]};
    next.crew.members??=[];next.crew.taken??=[];
    const find=id=>next.crew.members.find(m=>m.id===id);
    const log=text=>{next.log=[{text,kind:'crew'},...(next.log||[])].slice(0,60);};
    let message;
    if(command.type==='crew-hire'){
      if(!ctx.site)return fail('Contact a surveyed local port.');
      if(next.portDock!==ctx.site.id)return fail('Dock at the port to sign crew.');
      const offer=offers(next,ctx.star,ctx.site,now).find(o=>o.id===command.offer);
      const reason=hireQuote(next,offer);
      if(reason)return fail(reason);
      next.credits=wallet(next)-fee(offer);
      const member={...offer,id:'crew-'+now.toString(36)+'-'+Math.floor(F.random(offer.id+'/id')*1e6).toString(36),hiredAt:now,paidUntil:now+WEEK,from:ctx.site.name};
      delete member.wage;
      next.crew.members.push(member);
      // A new medic sees to anyone already hurt.
      if(member.role==='medic')for(const m of next.crew.members)if(injured(m,now))m.injury.until=now+Math.round((m.injury.until-now)/(1+ROLES.medic.bonus(member.level).healRate));
      next.crew.taken=[...next.crew.taken,offer.id].slice(-40);
      message=(offer.kind==='merc'?'Contracted mercenary ':'Signed on ')+displayName(member)+(offer.kind==='merc'?' and the '+member.ship.name:' as '+ROLES[member.role].name.toLowerCase())+
        ' · '+fee(offer)+' Mr for the first week.';
    }else if(command.type==='crew-dismiss'){
      const m=find(command.id);
      if(!m)return fail('No such crew member.');
      next.crew.members=next.crew.members.filter(x=>x!==m);
      message=displayName(m)+(m.kind==='merc'?' takes the '+m.ship.name+' and leaves.':' packs a bag and leaves the ship.');
    }else if(command.type==='crew-board'){
      const m=find(command.id);
      if(!m||m.kind==='merc')return fail('No such crew member.');
      if(!berths(next))return fail('This ship only seats its pilot.');
      if(crewAboard(next).includes(m))return fail(displayName(m)+' is already aboard.');
      const out=crewAboard(next).at(-1);
      next.crew.members=[m,...next.crew.members.filter(x=>x!==m)];
      message=displayName(m)+' came aboard. '+displayName(out)+' waits ashore.';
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
      message=displayName(m)+' joined '+ctx.clan.name+'. Their wage halves to '+wage(m)+' Mr a week.';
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
  // Weekly wages, taken whenever the save is loaded. Anyone the wallet can't cover walks off.
  function settle(state,now=Date.now()){
    const list=roster(state);
    if(!list.length)return false;
    let changed=false;
    for(const m of [...list]){
      m.paidUntil??=now+WEEK;
      for(let i=0;i<8&&now>=m.paidUntil;i++){
        const cost=wage(m);
        if(wallet(state)>=cost){
          state.credits=wallet(state)-cost;m.paidUntil+=WEEK;
          state.log=[{text:'Paid '+displayName(m)+' '+cost+' Mr for the week.',kind:'crew'},...(state.log||[])].slice(0,60);
        }else{
          state.crew.members=state.crew.members.filter(x=>x!==m);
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
  // Crew learn alongside the pilot: a share of the career XP earned on their role's paths, a little from the rest.
  function award(before,after){
    const list=after?.crew?.members;
    if(!list?.length)return [];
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
      m.xp=Math.round((m.xp||0)+xp);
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
    if(!b||b.enemy!=='Pirate'||b.raid||b.ambush)return false;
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
    return zones.map((haunt,i)=>{
      const cls=CAPTAIN_SHIP[haunt],[lo,hi]=CAPTAIN_BOUNTY[cls];
      return {id:'cap-'+week+'-'+i,week,haunt,cls,kind:'merc',first:pick(TITLES,r(i+'/title')),nick:pick(NICKS,r(i+'/nick')),last:pick(LAST,r(i+'/last')),
        face:Math.floor(r(i+'/face')*1e9),bounty:Math.round((lo+(hi-lo)*r(i+'/bounty'))/10)*10,crime:CRIMES[(Math.floor(r('crime')*CRIMES.length)+i*3)%CRIMES.length]};
    });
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
    if(!b||b.enemy!=='Pirate'||b.raid||b.ambush)return null;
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
  // A stand-in portrait drawn from the member's face seed until proper art exists.
  function portrait(m,size=96){
    let s=(m.face>>>0)||1;
    const r=()=>((s=Math.imul(s^(s>>>15),2246822507)^Math.imul(s^(s>>>13),3266489909))>>>0)/4294967296;
    const skin=['#f1c7a5','#e0ac85','#c68a62','#9c6644','#6e4a32','#4a3326','#d9b59a','#b98a6a'][Math.floor(r()*8)];
    const hairC=['#1c1612','#3b2a1e','#6a4a2a','#b38a4a','#d8c48a','#9a3a24','#c9ccd2','#2a3a6a','#7a2a6a','#2f6a4a'][Math.floor(r()*10)];
    const role=m.kind==='merc'?{color:'#d6a24a'}:ROLES[m.role]||{color:'#8fb4ff'};
    const bg=['#18222f','#221a2a','#1a2620','#2a1e18','#141c28'][Math.floor(r()*5)];
    const hair=Math.floor(r()*6),eye=Math.floor(r()*4),scar=r()<.3,brow=r()*3,jaw=38+r()*8,headW=24+r()*6;
    const hairPath=[
      '',
      '<path d="M'+(48-headW)+' 40 Q48 '+(14-r()*4)+' '+(48+headW)+' 40 L'+(48+headW)+' 34 Q48 10 '+(48-headW)+' 34Z" fill="'+hairC+'"/>',
      '<path d="M'+(48-headW-2)+' 62 Q'+(48-headW-6)+' 20 48 16 Q'+(48+headW+6)+' 20 '+(48+headW+2)+' 62 L'+(48+headW-4)+' 38 Q48 26 '+(48-headW+4)+' 38Z" fill="'+hairC+'"/>',
      '<rect x="44" y="8" width="8" height="26" rx="3" fill="'+hairC+'"/>',
      '<circle cx="48" cy="14" r="9" fill="'+hairC+'"/><path d="M'+(48-headW)+' 38 Q48 16 '+(48+headW)+' 38Z" fill="'+hairC+'"/>',
      '<path d="M'+(48-headW)+' 36 Q48 22 '+(48+headW)+' 36" stroke="'+hairC+'" stroke-width="5" fill="none"/>',
    ][hair];
    const eyes=eye===0?'<rect x="34" y="42" width="28" height="7" rx="3" fill="#6ef0ff" opacity=".85"/>'+
      '<rect x="34" y="42" width="28" height="2" fill="#e8ffff" opacity=".7"/>':
      '<circle cx="40" cy="46" r="2.6" fill="#1a1a1a"/><circle cx="56" cy="46" r="2.6" fill="#1a1a1a"/>'+
      (eye===2?'<circle cx="56" cy="46" r="4.6" fill="none" stroke="#ff5a3a" stroke-width="1.6"/><circle cx="56" cy="46" r="1.6" fill="#ff5a3a"/>':'')+
      (eye===3?'<path d="M50 41 L63 41 L62 51 L51 50Z" fill="#141414"/><path d="M36 40 L66 38" stroke="#141414" stroke-width="1.4"/>':'')+
      '<path d="M35 '+(40-brow)+' L45 '+(41-brow*.4)+'" stroke="'+hairC+'" stroke-width="2"/><path d="M51 '+(41-brow*.4)+' L61 '+(40-brow)+'" stroke="'+hairC+'" stroke-width="2"/>';
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="'+size+'" height="'+size+'">'+
      '<defs><radialGradient id="g" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="'+role.color+'" stop-opacity=".35"/><stop offset="1" stop-color="'+bg+'"/></radialGradient></defs>'+
      '<rect width="96" height="96" fill="url(#g)"/>'+
      '<path d="M14 96 Q16 72 48 70 Q80 72 82 96Z" fill="#2a3240"/><path d="M30 96 L36 74 L48 80 L60 74 L66 96Z" fill="'+role.color+'" opacity=".75"/>'+
      '<rect x="42" y="60" width="12" height="14" fill="'+skin+'"/>'+
      '<ellipse cx="48" cy="44" rx="'+headW+'" ry="'+(jaw/1.5)+'" fill="'+skin+'"/>'+hairPath+eyes+
      '<path d="M42 58 Q48 '+(60+r()*3)+' 54 58" stroke="#5a2a22" stroke-width="1.8" fill="none"/>'+
      (scar?'<path d="M'+(36+r()*20)+' 34 l6 14" stroke="#b05a4a" stroke-width="1.6"/>':'')+
      '<rect x="0" y="0" width="96" height="96" fill="none" stroke="'+role.color+'" stroke-opacity=".5" stroke-width="3"/></svg>';
    return 'data:image/svg+xml;utf8,'+encodeURIComponent(svg);
  }

  return {DAY,WEEK,MAX_MERCS,SHORT_SEAT,SHORT_CAP,berths,manning,crewAll,crewAshore,MAX_LEVEL,CLAN_DAYS,ROLES,MERC_SHIPS,levelOf,xpFor,wage,fee,roster,crewAboard,testHands,merc,mercAny,bonuses,displayName,
    offers,hireQuote,act,clanQuote,settle,award,hails,demand,haggleWorks,bluffWorks,bluffOdds,ignoreWorks,payTribute,demandText,threat,portrait,
    injured,injure,injuryChance,injuryText,healCost,wanted,weekOf,captainName,captainBounty,claimed,grudgeOf,zoneOf,captainFor,captainCheck,claimCaptain,grudge};
});
