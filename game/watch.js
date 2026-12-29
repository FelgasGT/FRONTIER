'use strict';
// State that travels with one hull. The roster and its bonuses still belong to Crew.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.ShipWatch=factory(Frontier,FrontierCrew,DeckPlans);
})(function(F,C,D){
  const hull=s=>F.logistics.hulls[s.hull??0];
  const rooms=s=>D.plans(hull(s)).flatMap((deck,floor)=>deck.rooms.map(r=>({...r,floor})));
  const posts={
    pilot:/Bridge|Cockpit|Cab$|Pod$/,engineer:/Engineering|Reactor|Core|Furnace|Engine Room/,
    gunner:/Armory|Tactical|Bridge|Weapon bay/,quartermaster:/Cargo|Container|Hold|Vault|Silos|Loadmaster|Expansion Bays/,
    explorer:/Science|Sensor|Telemetry|EW Ops|Survey/,medic:/Hospital|Medbay|Triage|Crew|Bunk/,
    tactician:/Tactical|EW Ops|Sensor|Flight Control/,flight_chief:/Flight Control|Hangar|Launch|Drydock|Landing Pad|Crane Control/
  };
  const roles={
    pilot:['Checking the departure vector','Holding course'],
    engineer:['Running a pressure test','Balancing reactor loads'],
    medic:['Restocking trauma packs','Checking crew vitals'],
    gunner:['Servicing the turret feeds','Tracking contacts'],
    quartermaster:['Checking the shipping seals','Securing the freight'],
    tactician:['Updating threat charts','Comparing jump wakes'],
    explorer:['Labelling samples','Filtering background signals'],
    flight_chief:['Inspecting launch rails','Monitoring the flight deck']
  };
  const chatter={
    pilot:[
      'I’ve left the drive warm for the next leg.',
      'Trim’s holding. I could land her with two fingers today.',
      'There’s the horizon again. Took my stomach a second to catch up.',
      'Right on the mark. I’m keeping that one for my log.',
      'I always flinch a little when the stars come back.',
      'I’ll hold our heading till you pick the next leg.'
    ],
    engineer:[
      'I got that vibration out of the coolant line. Should be quieter back there.',
      'I shut down pump two. Listen. That was the rattle.',
      'Feel that little kick at the end? That’s the coils letting go.',
      'I’d love five minutes with whoever put the bleed valve behind that pipe.',
      'The drive’s still singing. You can hear it through the handrails.',
      'Give me a second. I need to fish my wrench out of the bilge again.',
      'There goes the kettle. I really thought that strap would hold.',
      'Pressure’s settled. I’ll put the covers back on.',
      'Best part of the jump is that second when every fan cuts out.'
    ],
    medic:[
      'Everyone’s awake. One of us needs to go to sleep.',
      'Next watch gets fresh sheets. I’ve hidden the good coffee in the infirmary.',
      'Anyone still seeing trails? Blink a few times. Call me if they stay.',
      'Nobody try standing up until the room agrees which way is down.',
      'Whoever left the ginger sweets by the jump seats, thank you.'
    ],
    gunner:[
      'Mounts are tracking cleanly. Keeping them cold.',
      'There’s a scratch on the sight glass that looks exactly like a contact.',
      'Safety’s on. Bringing the sights back up.',
      'I get the whole sky to myself out here for about half a second.',
      'I’ll watch our wake while you get your bearings.',
      'Nobody warned me how cold a turret gets between stars.',
      'Had my eyes shut for that one. Still saw the flash.'
    ],
    quartermaster:[
      'That’s the last of the loose gear strapped down.',
      'I found where the missing clamps went. Check your pockets.',
      'I can tell who packed the lockers by the sound they make on arrival.',
      'Everyone’s bags stayed put. I’ll count that as a win.',
      'I’ll check the hatch seals before I let anyone into the hold.'
    ],
    tactician:[
      'Tracking the wake till it fades. We’ve got a good view from here.',
      'Plot’s back up. Give me a moment to clear our own wake.',
      'I’ll take the blind side. Let me know if you change course.',
      'It takes the rear scope a couple of seconds to stop seeing double.',
      'Matching the clocks again. They always disagree after a jump.'
    ],
    explorer:[
      'I’ve saved a clean spectrum. We can use it to subtract the engine noise.',
      'Look aft when you get a second. I’ve never seen a sky like that.',
      'I’ve got a window full of stars and one good pencil.',
      'Hold that view. I want a picture before we turn.',
      'The detector’s still cooling. I can make out the bright stuff already.',
      'Remember how easy it was to pick out home from the last place? Try it now.'
    ],
    flight_chief:[
      'Deck lights are green. The approach lane is clear.',
      'Launch rails clear. I got the starboard latch to stop sticking.',
      'Bringing the deck lights back up. Mind your eyes.',
      'All hands accounted for on the flight deck.',
      'Someone left a glove on the gantry. If it’s yours, come get it.'
    ]
  };
  function stations(s){
    const deck=rooms(s);
    const pick=(pattern,fallback=deck[0])=>deck.find(r=>pattern.test(r.title))||fallback;
    const engineering=pick(/^Engineering$/);
    return {helm:deck[0],thrusters:engineering,bulkheads:engineering,
      scanner:pick(posts.explorer,engineering),
      reactor:pick(/^Main Reactor$/,engineering),shield:pick(/^Tactical Ops$/,pick(/^Armory$/,engineering)),
      bay:pick(/^Expansion Bays$/,engineering)};
  }
  const duties=[
    'Watching flight instruments','Preparing bunks for the next watch','Checking coolant pressure',
    'Testing the cargo restraints','Checking course changes','Counting meal packs',
    'Sterilizing the treatment bay','Locking down ammunition','Cataloguing samples',
    'Reviewing the watch log','Checking oxygen production','Checking the cabin seals',
    'Inspecting launch clamps','Monitoring ore temperatures','Inspecting the tool racks',
    'Testing the cell locks'
  ];
  // Guests use the passenger manifest. They never enter the paid crew roster,
  // take work posts, trigger crew bonuses or become mission cargo in debug.
  function guests(s){
    const trial=F.debugMode(s)&&s.shipWatch?.testGuests||{};
    const aboard=F.peopleAboard(s);
    let free=hull(s).sizeClass?Math.max(0,F.modules.stats(s).people-aboard):0;
    const detained=(s.passengerGroups||[]).filter(g=>g.kind==='prisoners').reduce((n,g)=>n+g.people,0);
    const actors=[],counts={};
    for(const [roleId,room,real] of [['passenger','Crew Quarters',aboard-1-detained],['prisoner','Brig',detained]]){
      const test=Math.min(free,trial[roleId]||0);
      free-=test;
      const total=real+test,visible=Math.min(4,total);
      counts[roleId]={real,test,total,visible,room};
      if(!hull(s).sizeClass)continue;
      for(let i=0;i<visible;i++){
        const role=roleId==='passenger'?'Passenger':'Prisoner';
        const nick=role+' '+(i+1);
        actors.push({id:'guest-'+roleId+'-'+i,guest:true,roleId,task:roleId,room,role,nick,name:nick,
          face:i+(roleId==='passenger'?0:2),test:i>=real,
          duty:(i>=real?'Test group · ':'')+(roleId==='passenger'?'Staying in quarters':'In secure custody')});
      }
    }
    return {...counts,actors,free,hasTests:!!(trial.passenger||trial.prisoner)};
  }
  // Old saves store a post by its former hull-specific title. Reuse an
  // equivalent room where one exists, otherwise resume the normal watch.
  function savedRoom(deck,title){
    if(!title)return;
    const exact=deck.find(r=>r.title===title);
    if(exact)return exact;
    const aliases=[
      [/Bridge|Cockpit|Armored Cab|Stealth Pod/,'Bridge'],
      [/Engineering|Engine Room|Heat-Sink Core|Silent Reactor/,'Engineering'],
      [/Crew |Stateroom|Habitation|Bunk & Tool/,'Crew Quarters'],
      [/Cargo Control|Manifest|Loadmaster/,'Cargo Control'],
      [/Hold|Spine|Silos|Vault|Cargo Bay/,'Expansion Bays'],
      [/Triage|Hospital/,'Medbay'],[/Dining/,'Mess Hall'],[/Security Brig/,'Brig'],
      [/Drydock|Workshop|Foundry|Smelter|Refinery|Crucible/,'Workshop'],
      [/EW Ops|Telemetry/,'Sensor Ops'],[/Science/,'Science Lab'],[/Gantry Crane/,'Flight Control']
    ];
    const pad=title.match(/^(?:Landing|Launch) Pad ([1-4])$/);
    const next=pad?'Hangar Bay '+pad[1]:aliases.find(([re])=>re.test(title))?.[1];
    return deck.find(r=>r.title===next);
  }
  function roster(s,now=Date.now()){
    const at=stations(s),deck=rooms(s),list=C.crewAboard(s);
    const docked=s.home?.docked||s.portDock||s.clanDocked;
    const hurt=list.some(m=>C.injured(m,now));
    const treatment=ward(s);
    const counts=new Map();
    const fitted=F.modules.layout(s);
    // Match relief hires to their berth's actual hardpoint, even with holes in
    // the loadout or another gunner assigned to a different room by hand.
    const guns=new Map(C.manifest(s).filter(b=>b.member&&b.gun).map(b=>[b.member.id,b.gun]));
    function gunPost(gun){
      if(gun.kind==='weapon')return deck.find(r=>r.turret===gun.point);
      // Forward guns are fixed to the hull, with no rotating bay beneath them.
      const consoles=['Tactical Ops','Armory'].map(t=>deck.find(r=>r.title===t)).filter(Boolean);
      return consoles[gun.point]||at.helm;
    }
    function autoPost(role){
      const n=counts.get(role)||0;
      counts.set(role,n+1);
      const prefer={
        gunner:[r=>r.title==='Armory',r=>r.title==='Tactical Ops'],
        engineer:[r=>r.title===at.reactor.title,r=>r.title===at.thrusters.title,r=>r.tile===14],
        medic:[r=>r.tile===6],quartermaster:[r=>r.cells>0],
        tactician:[r=>/Tactical|EW Ops|Sensor/.test(r.title)],
        flight_chief:[r=>/Flight Control|Crane Control/.test(r.title),r=>r.pad!==undefined],
        explorer:[r=>r.tile===8,r=>/Sensor|Telemetry|EW Ops/.test(r.title)]
      }[role]||[];
      const choices=[...new Set([...prefer.flatMap(fn=>deck.filter(fn)),...deck.filter(r=>posts[role]?.test(r.title))])];
      return choices[n%choices.length]||({quartermaster:at.bay,engineer:at.reactor,medic:deck.find(r=>r.tile===1)})[role]||at.helm;
    }
    const assigned=list.map(m=>{
      const injury=C.injured(m,now),custom=savedRoom(deck,s.shipWatch?.posts?.[m.id]);
      const gun=guns.get(m.id),station=gun&&gunPost(gun);
      const post=custom||station||autoPost(m.role);
      const mount=gun&&(gun.kind==='weapon'?'Turret ':'Forward mount ')+(gun.point+1)+' · '+gun.weapon.name;
      const room=injury?.serious||hurt&&m.role==='medic'&&!custom?treatment:post;
      // The room readout and the animation use the same duty and priority order.
      const [task,duty]=injury?.serious?['rest',C.injuryText(m,now)]:
        hurt&&m.role==='medic'?['treat','Treating injured crew']:
        active(s)&&room.title===incident(s).room?['scan',s.shipWatch.echo.step?'Decoding the return current':'Tracing the unlisted power draw']:
        room.title===at.bay.title&&s.cargo?.evidence?.skin?['scan','Checking the seals on the two recovered plates']:
        room.title===at.bay.title&&s.cargo?.evidence?.scar?['scan','Monitoring the transmitter in quarantine']:
        m.role==='engineer'&&breached(s)?['fault','Checking the emergency pressure seals']:
        m.role==='engineer'&&s.systemFault?['fault','Isolating the '+s.systemFault.part+' fault']:
        m.role==='engineer'&&s.scoop?['keys','Regulating intake heat']:
        m.role==='gunner'&&(s.battle||s.sortie)?['keys',mount?'Engaging hostiles · '+mount:'Engaging hostiles']:
        gun&&room===station?['post','Checking '+mount]:
        room.turret!==undefined?['post',fitted.weapons[room.turret]==null?'Inspecting the empty turret mount':'Checking the '+F.modules.specs.weapon[fitted.weapons[room.turret]].name+' feed']:
        room.tile===15?['post',guests(s).prisoner.total?'Monitoring detained passengers':'Checking the cell locks']:
        custom&&!posts[m.role]?.test(custom.title)?['post',duties[room.tile]||'Inspecting '+room.title]:
        m.role==='quartermaster'&&!F.logistics.used(s)?['empty','Checking the empty racks']:
        [m.role,roles[m.role]?.[docked?0:1]||'On watch'];
      return {id:m.id,name:C.displayName(m),nick:m.nick,test:m.test,face:m.face,portrait:C.portrait(m),roleId:m.role,task,
        ...(injury?.serious&&injury.transit?.ship===s.activeShip&&injury.transit.end>now?{evac:injury.transit}:{}),
        role:C.ROLES[m.role]?.name||'Crew',room:room.title,duty,
        manual:!!custom,off:!!injury?.serious,tending:m.role==='engineer'&&!injury?.serious&&(!custom||posts.engineer.test(custom.title))};
    });
    const alerts=emergencies(s,now);
    // Crew can leave a post to put out a fire without losing their assignment.
    const responders=assigned.filter(p=>!p.off&&p.task!=='treat'&&p.roleId!=='pilot');
    for(const alert of alerts){
      const score=p=>Number(p.roleId==='engineer')*2+Number(p.room===alert.room);
      responders.sort((a,b)=>score(b)-score(a));
      const p=responders.shift();
      if(!p)break;
      p.responding={...alert,from:p.room};
      p.room=alert.room;
      p.task='damage';
      p.duty=risks[alert.kind].work;
    }
    return [{name:'You',role:'Pilot',roleId:'pilot',task:'helm',room:at.helm.title,duty:docked?'Docked':s.scoop?'Collecting fuel':'At the helm',
      ...(alerts.length?{alerts}:{})},...assigned];
  }
  const risks={
    fire:{name:'Fire',work:'Smothering a cable fire',effect:'−25% capacitor recharge',seconds:75},
    breach:{name:'Hull breach',work:'Welding a pressure seal',effect:'−20% acceleration',seconds:100},
    bay:{name:'Weapon failure',work:'Bypassing a damaged feed',effect:'Mount offline on engagement',seconds:90}
  };
  function ward(s){
    const deck=rooms(s);
    return deck.find(r=>r.tile===6)||deck.find(r=>r.tile===1)||deck[0];
  }
  const emergencies=(s,now=Date.now())=>(s.shipWatch?.alerts||[]).filter(a=>a.end>now);
  function hazard(s,kind,now,roll=Math.random){
    const at=stations(s),deck=rooms(s),guns=C.gunMounts(s);
    const gun=guns[Math.min(guns.length-1,Math.floor(roll()*guns.length))];
    if(kind==='bay'&&!gun)kind='fire';
    const room=kind==='fire'?at.reactor:kind==='breach'?at.bay:
      deck.find(r=>gun.kind==='weapon'&&r.turret===gun.point)||at.shield;
    const staffed=C.crewAboard(s).some(m=>m.role==='engineer'&&!C.injured(m,now)?.serious);
    const end=now+risks[kind].seconds*(staffed?700:1000);
    const alert={kind,room:room.title,start:now,end};
    if(kind==='bay')Object.assign(alert,{post:gun.kind+':'+gun.point,weapon:gun.weapon.name});
    const list=emergencies(s,now).filter(a=>a.kind!==kind&&a.room!==room.title);
    (s.shipWatch??={}).alerts=[alert,...list];
    report(s,risks[kind].name+' · '+room.title+' · '+risks[kind].effect+'. Inspect Ship → Decks.');
    return alert;
  }
  // Timed damage to the sortie craft. Reversing the multiplier (instead
  // of resetting the stat) preserves any power changes made during a fight.
  function impair(c,alert,until){
    const {kind,post}=alert;
    const deadlines=c.impairment??={};
    if(!deadlines[kind]){
      if(kind==='fire')c.cap.regen*=.75;
      if(kind==='breach')c.accel*=.8;
    }
    deadlines[kind]=Math.max(deadlines[kind]||0,until);
    if(kind==='bay'){
      const gun=c.weapons.find(g=>g.post===post);
      if(gun)gun.offlineUntil=Math.max(gun.offlineUntil||0,until);
    }
  }
  function applyDamage(c,s,now=Date.now()){
    for(const alert of emergencies(s,now))impair(c,alert,Math.min((alert.end-now)/1000,alert.kind==='bay'?6:14));
  }
  function tickDamage(c,t){
    const due=c.impairment;
    if(!due)return;
    if(t>=due.fire){c.cap.regen/=.75;delete due.fire;}
    if(t>=due.breach){c.accel/=.8;delete due.breach;}
    if(t>=due.bay)delete due.bay;
  }
  function triage(before,s,now){
    const aboard=C.crewAboard(s).filter(m=>C.injured(m,now)&&!m.injury.admitted);
    if(!aboard.length)return;
    const care=ward(s),prior=roster(before,now);
    for(const m of aboard){
      const injury=m.injury;
      injury.admitted=now;
      if(care.tile===6)injury.until=now+Math.round(.75*(injury.until-now));
      if(!injury.serious)continue;
      const from=prior.find(p=>p.id===m.id)?.room;
      if(from&&from!==care.title)injury.transit={from,ship:s.activeShip,start:now,end:now+16000};
      report(s,'Medical emergency · '+m.nick+' to '+care.title+' · '+injury.what+'.','crew');
    }
  }
  function damageReport(before,s,cmd,result,roll,now){
    if(['base-repair','clan-base-repair'].includes(cmd.type)){
      if(s.shipWatch?.wear)delete s.shipWatch.wear.bulkheads;
      if(s.shipWatch?.patch)delete s.shipWatch.patch.bulkheads;
    }
    if(s.shipWatch?.alerts){
      const current=emergencies(s,now);
      if(cmd.type==='base-repair'||cmd.type==='clan-base-repair'||cmd.type==='port-maintenance'&&cmd.service==='repair'||!current.length)
        delete s.shipWatch.alerts;
      else s.shipWatch.alerts=current;
    }
    const combat=['combat-resolve','front-end','ring-mine'].includes(cmd.type);
    const lost=combat?Math.max(0,(before.hullHP-s.hullHP)/F.modules.stats(s).hull):0;
    const last=s.shipWatch?.last;
    if(lost>=.1&&roll()<Math.min(1,2*lost)){
      hazard(s,['breach','bay','fire'][Math.min(2,Math.floor(roll()*3))],now,roll);
      if(cmd.type!=='combat-resolve'&&lost>=.3)C.injure(s,{lost,now,roll});
    }
    if(combat||cmd.type==='derelict')triage(before,s,now);
    if(last!==s.shipWatch?.last&&s.shipWatch?.last)result.message=[result.message,s.shipWatch.last].filter(Boolean).join(' ');
  }
  function emergencyCommand(s,cmd,now){
    if(cmd.op==='priority'){
      const alert=emergencies(s,now).find(a=>a.room===cmd.room);
      if(!alert||alert.priority||alert.end-now<=12000)return {error:'This room no longer needs priority service.'};
      alert.priority=true;
      alert.end=now+12000;
      s.shipWatch.alerts=[alert,...emergencies(s,now).filter(a=>a!==alert)];
      report(s,'Priority response · '+cmd.room+' · 12 seconds to containment.');
    }else if(cmd.op==='stabilize'){
      const crew=C.crewAboard(s),m=crew.find(x=>x.id===cmd.member);
      const medic=crew.find(p=>p.role==='medic'&&!C.injured(p,now)?.serious);
      if(!medic||!C.injured(m,now)?.serious||m.injury.stabilized||cmd.room!==ward(s).title)
        return {error:'Select a serious casualty with a medic on duty.'};
      if(m.injury.transit?.end>now)return {error:'Wait for the stretcher to arrive.'};
      m.injury.stabilized=true;
      m.injury.until=now+Math.round(.8*(m.injury.until-now));
      report(s,medic.nick+' stabilized '+m.nick+' · 20% shorter recovery.','crew');
    }else{
      if(!F.debugMode(s))return {error:'Enable debug mode first.'};
      const kind=cmd.op.slice(6);
      if(kind==='stand-down'){
        if(s.shipWatch?.alerts)s.shipWatch.alerts=s.shipWatch.alerts.filter(alert=>!alert.drill);
        for(const m of C.roster(s).concat(s.shipWatch?.testHands||[]))if(m.injury?.drill)delete m.injury;
        report(s,'Emergency drill complete.');
      }else if(kind==='medevac'){
        const care=ward(s);
        const team=C.crewAboard(s).filter(m=>!C.injured(m,now));
        const candidate=roster(s,now).filter(p=>team.some(m=>m.id===p.id)).sort((a,b)=>
          Number(a.roleId==='medic')-Number(b.roleId==='medic')||Number(a.room===care.title)-Number(b.room===care.title))[0];
        if(!candidate)return {error:'No healthy crewmate available.'};
        const before=structuredClone(s);
        team.find(m=>m.id===candidate.id).injury={what:'training injury',serious:true,until:now+120000,drill:true};
        triage(before,s,now);
      }else if(kind==='bay'&&!C.gunMounts(s).length)return {error:'Fit a combat weapon first.'};
      else{
        if(emergencies(s,now).some(a=>!a.drill))return {error:'Resolve active damage before running a drill.'};
        hazard(s,kind,now).drill=true;
      }
    }
    return {state:s,message:s.shipWatch.last};
  }
  function report(s,text,kind='flight'){
    const w=s.shipWatch??={};
    w.last=text;
    s.log=[{kind,text},...(s.log||[])].slice(0,60);
  }
  function trigger(s){
    const w=s.shipWatch??={};
    const m=C.crewAboard(s).find(m=>m.role==='engineer'&&!C.injured(m)?.serious);
    const speaker=m?m.nick:'Power monitor';
    w.echo={active:true,step:0};
    delete w.countdown;
    report(s,speaker+' · Empty cargo circuit live in '+stations(s).bay.title+'. Inspect Ship → Decks.','discovery');
  }
  const active=s=>!!s.shipWatch?.echo?.active;
  function incident(s){
    if(!active(s))return null;
    const step=s.shipWatch.echo.step,at=stations(s);
    return [
      {room:at.bay.title,text:'An unused cargo socket is drawing 12% of capacitor recharge. The camera shows a hand unplugging the lead. Your hand. You are still on the bridge.',options:{trace:'Trace the current'}},
      {room:at.reactor.title,text:'The current is flowing out of the ship and back in, eleven seconds early. A voice on the return line asks for landing clearance at home.',options:{cut:'Cut the circuit',keep:'Record the voice and restore power'}}
    ][step];
  }
  function pushAssignment(s,cmd){
    const m=C.crewAboard(s).find(person=>person.id===cmd.member);
    if(!m||C.injured(m)?.serious)return {error:'Choose a crew member on duty aboard this ship.'};
    if(cmd.room!==''&&!rooms(s).some(r=>r.title===cmd.room))return {error:'That room is not on this hull.'};
    const w=s.shipWatch??={};
    const posts=w.posts??={};
    if(cmd.room)posts[m.id]=cmd.room;
    else delete posts[m.id];
    const destination=roster(s).find(v=>v.id===m.id).room;
    return {state:s,message:m.nick+' reporting to '+destination+'.'};
  }
  const breached=s=>F.modules.condition(s,'bulkheads').factor<1;
  function engineerOnDuty(s,now=Date.now()){
    const deck=rooms(s);
    return C.crewAboard(s).some(m=>{
      if(m.role!=='engineer'||C.injured(m,now)?.serious)return false;
      const custom=savedRoom(deck,s.shipWatch?.posts?.[m.id]);
      return !custom||posts.engineer.test(custom.title);
    });
  }
  function repairPlan(s,part){
    const status=F.modules.condition(s,part),special=part==='bulkheads'||part==='scanner';
    const staffed=special&&engineerOnDuty(s);
    const cost=status.fault?[3,1,0]:part==='bulkheads'?[staffed?2:3,0,0]:
      part==='scanner'?[staffed?0:1,1,0]:[1,part==='thrusters'?0:1,0];
    return {cost,jumps:staffed?5:3};
  }
  function maintain(s,cmd){
    const part=cmd.part;
    const workshop=rooms(s).some(r=>r.title===cmd.room&&/Workshop|Drydock/.test(r.title));
    if(!F.modules.serviceParts.includes(part)||(!workshop&&cmd.room!==stations(s)[part].title))return {error:'Inspect the affected room first.'};
    const status=F.modules.condition(s,part);
    const w=s.shipWatch??={};
    const stock=F.logistics.components(s.cargo);
    const {cost,jumps}=repairPlan(s,part);
    if(cmd.op==='bypass'){
      if(!status.fault||s.systemFault.bypass)return {error:'No fault to bypass.'};
      s.systemFault.bypass=true;
      report(s,'Emergency bypass · 90% output until the next jump.');
    }else if(cmd.op==='brace'){
      if(status.fault||status.patch||status.wear<=50)return {error:'No temporary repair needed.'};
      (w.patch??={})[part]=jumps;
      report(s,'Temporary repair · '+part+' secured for '+jumps+' jumps.');
    }else{
      if(!status.wear&&!status.fault)return {error:'Already serviced.'};
      if(cost.some((n,i)=>n>(stock[i]||0)))return {error:'Load the listed repair materials into this ship first.'};
      F.logistics.addCargo(s,cost.map(n=>-n));
      if(status.fault)delete s.systemFault;
      if(w.wear)delete w.wear[part];
      if(w.patch)delete w.patch[part];
      report(s,'Service complete · '+part+' restored.');
    }
    return {state:s,message:s.shipWatch.last};
  }
  function age(before,s,cmd,jump,now){
    const combat=['combat-resolve','front-end','ring-mine','squad-hull'].includes(cmd.type);
    const stress=['port-incident','scoop-finish','scoop-cancel'].includes(cmd.type)&&s.hullHP<before.hullHP;
    if(!jump&&!combat&&!stress)return;
    const w=s.shipWatch??={},wear=w.wear??={};
    // Resolve stress before decrementing the patch so a three-jump seal protects all three legs.
    if(jump&&breached(s)&&s.hullHP>1){
      s.hullHP--;
      if(s.battle?.hull>s.hullHP)s.battle.hull=s.hullHP;
      report(s,'Breach · jump stress cost 1 hull. Patch bulkheads in Ship → Decks.');
    }
    if(jump&&s.systemFault)delete s.systemFault.bypass;
    if(jump&&w.patch)for(const part of Object.keys(w.patch)){
      if(--w.patch[part]<=0){
        delete w.patch[part];
        report(s,'Temporary repair expired · '+part+'. Check Ship → Decks.');
      }
    }
    const loss=combat||stress?Math.max(0,(before.hullHP||0)-(s.hullHP||0)):0;
    const fit=F.modules.stats(s);
    const load=loss?Math.ceil(25*loss/fit.hull):0;
    const staffed=engineerOnDuty(s,now);
    const add=(part,n)=>{
      if(!n)return;
      const old=wear[part]||0;
      wear[part]=Math.min(100,old+(staffed?n*.75:n));
      if(old<=50&&wear[part]>50)report(s,'Service due · '+part+' in '+stations(s)[part].title+'.');
    };
    add('thrusters',jump?1:load);
    add('reactor',jump ? .5 : (cmd.type==='ring-mine'?3:1)+load);
    if(fit.shield&&combat)add('shield',2+load);
    // Containment alarms expire in seconds. Structural damage remains with this hull until repaired.
    const impact=loss/fit.hull;
    const hit=(part,threshold,label)=>{
      if(impact<threshold)return;
      const old=wear[part]||0;
      wear[part]=Math.min(100,Math.max(old,60)+Math.ceil((staffed?35:50)*impact));
      if(old<=50&&!w.patch?.[part])report(s,label+' · Ship → Decks → '+stations(s)[part].title+'.');
    };
    hit('scanner',.15,'Scanner damaged · interference slows signal lock');
    hit('thrusters',.25,'Drive damage · jump charge takes longer');
    hit('bulkheads',.35,'Hull breach · losing 1 hull per jump');
  }
  function act(state,cmd){
    if(state.battle||state.sortie||state.interstice||state.scoop)return {error:'Finish the current flight action first.'};
    if(cmd.ship!==state.activeShip)return {error:'Check the current ship.'};
    const s=structuredClone(state);
    if(['priority','stabilize','debug-fire','debug-breach','debug-bay','debug-medevac','debug-stand-down'].includes(cmd.op))
      return emergencyCommand(s,cmd,Date.now());
    if(['add-passenger','add-prisoner','clear-guests'].includes(cmd.op)){
      if(!F.debugMode(s))return {error:'Enable debug mode first.'};
      const w=s.shipWatch??={};
      if(cmd.op==='clear-guests'){
        delete w.testGuests;
        return {state:s,message:'Test passengers and prisoners cleared.'};
      }
      const list=guests(s);
      if(!list.free)return {error:'No free passenger seats on this ship.'};
      const key=cmd.op==='add-passenger'?'passenger':'prisoner';
      w.testGuests={passenger:list.passenger.test,prisoner:list.prisoner.test};
      w.testGuests[key]++;
      return {state:s,message:'Test '+key+' aboard · '+list[key].room+'.'};
    }
    if(cmd.op==='fill'||cmd.op==='clear-test'){
      if(!F.debugMode(s))return {error:'Enable debug mode first.'};
      const w=s.shipWatch??={};
      if(cmd.op==='fill'){
        w.testHands=C.testHands(s);
        if(!w.testHands.length)return {error:'No free crew berths.'};
        return {state:s,message:'Filled '+w.testHands.length+' empty berths with test crew.'};
      }
      for(const m of w.testHands||[])if(w.posts)delete w.posts[m.id];
      delete w.testHands;
      return {state:s,message:'Test crew dismissed. Hired crew retained.'};
    }
    if(['service','brace','bypass'].includes(cmd.op))return maintain(s,cmd);
    if(cmd.op==='post')return pushAssignment(s,cmd);
    const fault=incident(s);
    if(!fault||cmd.room!==fault.room||!Object.hasOwn(fault.options,cmd.op))return {error:'That reading has changed.'};
    const e=s.shipWatch.echo;
    if(cmd.op==='trace'){
      e.step=1;
      report(s,'Return current located. Inspect '+incident(s).room+'.','discovery');
    }else{
      e.active=false;e.choice=cmd.op;
      if(cmd.op==='keep'){
        s.discoveries??={};
        s.discoveries.berth??={origin:s.location,step:0,notes:['There are two versions of your request for landing clearance. You only sent one.']};
        report(s,'Power restored. The other recording is in Missions · The Vacant Berth.','discovery');
      }else report(s,'Power restored. Before the socket went dark, something knocked from inside the cable.','discovery');
    }
    return {state:s,message:s.shipWatch.last};
  }
  function countJump(before,s,cmd){
    // Radio memory follows the pilot across hulls. A temporary site keeps
    // the same catalogue location on both legs, but both are real jumps.
    const entered=!before.interstice&&s.interstice&&
      (['jump','route'].includes(cmd.type)||cmd.type==='receiver'&&cmd.op==='launch');
    const exited=before.interstice&&!s.interstice&&cmd.type==='exit-interstice';
    const jump=['jump','route','exit-interstice'].includes(cmd.type)&&before.location!==s.location;
    if(jump||entered||exited){
      const radio=s.crewRadio??={jump:0,heard:{}};
      radio.jump++;
      for(const line in radio.heard)if(radio.jump-radio.heard[line]>=20)delete radio.heard[line];
    }
    return jump;
  }
  function travelWear(before,s,cmd,now=Date.now()){
    const previous=s.crewRadio?.jump||0;
    const ordinary=countJump(before,s,cmd);
    if(before.activeShip===s.activeShip)age(before,s,cmd,ordinary||(s.crewRadio?.jump||0)>previous,now);
    return ordinary;
  }
  function observe(before,s,cmd,result,roll=Math.random,now=Date.now()){
    const last=s.shipWatch?.last;
    const jump=travelWear(before,s,cmd,now);
    if(s.interstice||before.activeShip!==s.activeShip)return;
    if(last!==s.shipWatch?.last&&s.shipWatch?.last)
      result.message=[result.message,s.shipWatch.last].filter(Boolean).join(' ');
    damageReport(before,s,cmd,result,roll,now);
    const loot=result.eventOutcome;
    const salvage=(['investigate','combat-resolve'].includes(cmd.type)&&['wreck','cache'].includes(loot?.kind)&&
      (loot.good||!loot.overflow&&loot.materials?.some(n=>n>0)))||
      (cmd.type==='receiver'&&cmd.op==='resolve'&&!cmd.pass&&before.radio?.track?.kind==='salvage')||
      (s.cargo?.evidence?.convoy&&!before.cargo?.evidence?.convoy);
    if(salvage&&!s.shipWatch?.echo&&!s.shipWatch?.countdown&&!s.discoveries?.berth&&roll()<.18){
      (s.shipWatch??={}).countdown=2;
    }
    if(!jump)return;
    if(s.shipWatch?.countdown&&--s.shipWatch.countdown===0){
      trigger(s);
      if(!result.encounter)result.message=s.shipWatch.last;
      return;
    }
    const radio=s.crewRadio;
    const fresh=(role,i)=>!radio.heard[role+i];
    const available=C.crewAboard(s).filter(m=>!C.injured(m,now)?.serious&&chatter[m.role]?.some((_,i)=>fresh(m.role,i)));
    if(!available.length||active(s)||result.encounter||s.log?.[0]?.kind==='discovery'||s.shipWatch?.last!==last||
       now-(s.shipWatch?.saidAt||0)<120000||roll()>.2)return;
    const m=available[Math.floor(roll()*available.length)];
    const w=s.shipWatch??={};
    const lines=chatter[m.role];
    const candidates=[...lines.keys()].filter(i=>fresh(m.role,i));
    const index=candidates[Math.floor(roll()*candidates.length)];
    const text='“'+lines[index]+'”';
    radio.heard[m.role+index]=radio.jump;
    w.saidAt=now;
    w.speech={id:m.id,text};
    report(s,m.nick+' · '+text);
  }
  return {rooms,stations,roster,guests,active,incident,act,observe,countJump,travelWear,repairPlan,breached,trigger,risks,emergencies,ward,applyDamage,impair,tickDamage};
});
