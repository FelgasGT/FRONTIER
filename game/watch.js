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
    pilot:['Checking the departure vector','Holding course','“No traffic on our vector. I’ve left the drive warm.”'],
    engineer:['Running a pressure test','Balancing reactor loads','“I got that vibration out of the coolant line. Should be quieter back there.”'],
    medic:['Restocking trauma packs','Checking crew vitals','“Everyone’s awake. One of us needs to go to sleep.”'],
    gunner:['Servicing the turret feeds','Tracking contacts','“Mounts are tracking cleanly. Keeping them cold.”'],
    quartermaster:['Checking the shipping seals','Securing the freight','“That’s the last of the loose cargo strapped down.”'],
    tactician:['Updating threat charts','Comparing jump wakes','“Two wakes crossed ours. Neither turned to follow.”'],
    explorer:['Labelling samples','Filtering background signals','“I’ve saved a clean spectrum. We can use it to subtract the engine noise.”'],
    flight_chief:['Inspecting launch rails','Monitoring the flight deck','“Deck lights are green. The approach lane is clear.”']
  };
  const chatter={
    pilot:'“Trim’s holding. I could land her with two fingers today.”',
    engineer:'“I shut down pump two. Listen. That was the rattle.”',
    medic:'“Next watch gets fresh sheets. I’ve hidden the good coffee in the infirmary.”',
    gunner:'“There’s a scratch on the sight glass that looks exactly like a contact.”',
    quartermaster:'“I found where the missing clamps went. Check your pockets.”',
    tactician:'“Nearest ship changed course when we did. Keeping an eye on it.”',
    explorer:'“Look aft when you get a second. I’ve never seen a sky like that.”',
    flight_chief:'“Launch rails clear. I got the starboard latch to stop sticking.”'
  };
  function stations(s){
    const deck=rooms(s);
    const pick=(pattern,fallback=deck[0])=>deck.find(r=>pattern.test(r.title))||fallback;
    const engineering=pick(/^Engineering$/);
    return {helm:deck[0],thrusters:engineering,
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
      const room=injury?.serious?deck.find(r=>r.tile===6)||deck.find(r=>r.tile===1)||post:post;
      // The room readout and the animation use the same duty and priority order.
      const [task,duty]=injury?.serious?['rest','Off duty · '+C.injuryText(m,now)]:
        hurt&&m.role==='medic'?['treat','Treating injured crew']:
        active(s)&&room.title===incident(s).room?['scan',s.shipWatch.echo.step?'Decoding the return current':'Tracing the unlisted power draw']:
        room.title===at.bay.title&&s.cargo?.evidence?.skin?['scan','Checking the seals on the two recovered plates']:
        room.title===at.bay.title&&s.cargo?.evidence?.scar?['scan','Monitoring the transmitter in quarantine']:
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
        role:C.ROLES[m.role]?.name||'Crew',room:room.title,duty,
        manual:!!custom,off:!!injury?.serious,tending:m.role==='engineer'&&!injury?.serious&&(!custom||posts.engineer.test(custom.title))};
    });
    return [{name:'You',role:'Pilot',roleId:'pilot',task:'helm',room:at.helm.title,duty:docked?'Docked':s.scoop?'Collecting fuel':'At the helm'},...assigned];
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
  function maintain(s,cmd){
    const part=cmd.part;
    const workshop=rooms(s).some(r=>r.title===cmd.room&&/Workshop|Drydock/.test(r.title));
    if(!F.modules.serviceParts.includes(part)||(!workshop&&cmd.room!==stations(s)[part].title))return {error:'Inspect the affected room first.'};
    const status=F.modules.condition(s,part);
    const w=s.shipWatch??={};
    const stock=F.logistics.components(s.cargo);
    if(cmd.op==='bypass'){
      if(!status.fault||s.systemFault.bypass)return {error:'No fault to bypass.'};
      s.systemFault.bypass=true;
      report(s,'Emergency bypass · 90% output until the next jump.');
    }else if(cmd.op==='brace'){
      if(status.fault||status.patch||status.wear<=50)return {error:'No temporary repair needed.'};
      (w.patch??={})[part]=3;
      report(s,'Temporary repair · full output for three jumps. Wear will continue.');
    }else{
      if(!status.wear&&!status.fault)return {error:'Already serviced.'};
      const cost=status.fault?[3,1,0]:[1,part==='thrusters'?0:1,0];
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
    const combat=['combat-resolve','front-end','ring-mine'].includes(cmd.type);
    if(!jump&&!combat)return;
    const w=s.shipWatch??={},wear=w.wear??={};
    if(jump&&w.patch)for(const part of Object.keys(w.patch)){
      if(--w.patch[part]<=0){
        delete w.patch[part];
        report(s,'Temporary repair expired · '+part+'. Check Ship → Decks.');
      }
    }
    const loss=combat?Math.max(0,(before.hullHP||0)-(s.hullHP||0)):0;
    const fit=F.modules.stats(s);
    const load=loss?Math.ceil(25*loss/fit.hull):0;
    const deck=rooms(s);
    const staffed=C.crewAboard(s).some(m=>{
      if(m.role!=='engineer'||C.injured(m,now)?.serious)return false;
      const custom=savedRoom(deck,w.posts?.[m.id]);
      return !custom||posts.engineer.test(custom.title);
    });
    const add=(part,n)=>{
      if(!n)return;
      const old=wear[part]||0;
      wear[part]=Math.min(100,old+(staffed?n*.75:n));
      if(old<=50&&wear[part]>50)report(s,'Service due · '+part+' in '+stations(s)[part].title+'.');
    };
    add('thrusters',jump?1:load);
    add('reactor',jump ? .5 : (cmd.type==='ring-mine'?3:1)+load);
    if(fit.shield&&combat)add('shield',2+load);
  }
  function act(state,cmd){
    if(state.battle||state.sortie||state.interstice||state.scoop)return {error:'Finish the current flight action first.'};
    if(cmd.ship!==state.activeShip)return {error:'Check the current ship.'};
    const s=structuredClone(state);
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
  function observe(before,s,cmd,result,roll=Math.random,now=Date.now()){
    if(s.interstice||before.activeShip!==s.activeShip)return;
    const jump=['jump','route','exit-interstice'].includes(cmd.type)&&before.location!==s.location;
    const last=s.shipWatch?.last;
    age(before,s,cmd,jump,now);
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
    const available=C.crewAboard(s).filter(m=>!C.injured(m,now)?.serious&&roles[m.role]);
    if(!available.length||active(s)||result.encounter||s.log?.[0]?.kind==='discovery'||s.shipWatch?.last!==last||
       now-(s.shipWatch?.saidAt||0)<120000||roll()>.2)return;
    const m=available[Math.floor(roll()*available.length)];
    const w=s.shipWatch??={};
    const lines=[roles[m.role][2],chatter[m.role]];
    const previous=w.lines?.[m.role];
    const index=previous===undefined?Math.floor(roll()*lines.length):1-previous;
    (w.lines??={})[m.role]=index;
    w.saidAt=now;
    w.speech={id:m.id,text:lines[index]};
    report(s,m.nick+' · '+lines[index]);
  }
  return {rooms,stations,roster,guests,active,incident,act,observe,trigger};
});
