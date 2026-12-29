'use strict';
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.Discoveries=factory(Frontier,FrontierPorts,FrontierComet);
})(function(F,ports,comet){
  const names={postmark:'Dead Letter',escort:'Unlisted Escort',convoy:'The Silent Convoy',garden:'The First Garden',mirror:'Through the Mirror',passenger:'The Passenger',
    lighthouse:'The Lighthouse',hunger:'The Hunger Between Stars',
    berth:'The Vacant Berth',chorus:'The Relief Keeper',skin:'Recall Notice',scar:'A Seam in the Sky',
    knock:'Three knocks',wake:'Trailing jump signature',flight:'Fleeing contact'};
  const whispers=['knock','wake','flight'];
  // Normalized against the half-width and half-height of the chart. The atlas draws these same paths.
  const scarPaths=[
    [[-.42,-.19],[-.31,-.27],[-.24,-.29],[-.14,-.38],[-.09,-.39],[.01,-.48],[.055,-.49],[.15,-.60]],
    [[-.31,-.27],[-.37,-.31],[-.40,-.36],[-.45,-.38]],
    [[-.24,-.29],[-.19,-.25],[-.16,-.21],[-.13,-.20]],
    [[-.14,-.38],[-.15,-.43],[-.12,-.49],[-.13,-.53]],
    [[.01,-.48],[.075,-.45],[.105,-.40],[.15,-.38]],
    [[.055,-.49],[.056,-.55],[.03,-.59]]
  ];
  function inScar(point){
    if(!point)return false;
    const {width,height}=F.primaryGalaxy;
    return scarPaths.some((path,i)=>path.slice(1).some(([x,y],j)=>{
      const [a,b]=path[j];
      const u=(x-a)*width/2,v=(y-b)*height/2,dx=point.x-a*width/2,dy=point.y-b*height/2;
      const t=Math.max(0,Math.min(1,(dx*u+dy*v)/(u*u+v*v)));
      return Math.hypot(dx-t*u,dy-t*v)<(i?420:1100);
    }));
  }
  const neutron=r=>['Neutron star','Pulsar'].includes(r.type);
  function nearby(s,source,kind){
    const origin=F.worldPoint(F.recordAt(s.seed,source));
    const distance=r=>F.distance(origin,F.worldPoint(r));
    const goal={fleet:160,comet:65,cloud:100,mirror:90,source:45}[kind];
    const records=F.visibleCatalog(s,origin,200,[],F.catalog,0,()=>true)
      .filter(r=>r.id!==source).sort((a,b)=>Math.abs(distance(a)-goal)-Math.abs(distance(b)-goal));
    const match=records.find(r=>kind==='cloud'?F.localNebula(s.seed,s.galaxy,s.sector,r):
      kind==='mirror'?neutron(r):kind==='comet'?comet(F,s.seed,r):true);
    return match?.id||({comet:'0:0:29988002:6',mirror:'0:0:297224:4'}[kind])||records[0]?.id||source;
  }
  function entry(s,id){
    if(id==='mirror'&&s.mirrorMission&&!s.discoveries?.mirror){
      const m=s.mirrorMission;
      return {step:m.stage,origin:m.system,previous:m.previous||m.system,notes:['Inverted trace recorded at the Mirror-Flare.']};
    }
    return s.discoveries?.[id];
  }
  function begin(s,id,body){
    s.discoveries??={};
    s.discoveries[id]={origin:s.location,body,step:0,notes:[]};
  }
  // Story destinations are actual chartable systems within a local search radius.
  // Never send the pilot into a hidden rogue system or an ephemeral signal site.
  function findStop(s,surface,exclude=[]){
    const from=F.worldPoint(F.recordAt(s.seed,s.location));
    const dist=r=>F.distance(from,F.worldPoint(r));
    for(const radius of [65,170,350]){
      const list=F.visibleCatalog(s,from,radius,[],F.catalog,0,()=>true)
        .filter(r=>r.id!==s.location&&!exclude.includes(r.id)&&r.type!=='Rogue system')
        .sort((a,b)=>Math.abs(dist(a)-34)-Math.abs(dist(b)-34));
      for(const row of list.slice(0,40)){
        if(!surface)return {id:row.id};
        const star=F.generateSystem(s.seed,row);
        const i=star.planets.findIndex(p=>F.bodyTypes.includes(p.type)&&F.landableBody(p.type));
        if(i!==-1&&!(s.surfaceSurveys?.[row.id+'/body-'+i]&8))return {id:row.id,key:'body-'+i,planet:star.planets[i].name};
      }
    }
  }
  function blockDock(s){
    const q=entry(s,'escort');
    return !!(q&&!q.done&&q.step>=2);
  }
  const hail='Negative, Commander. We’re reading two vessels on approach. Please identify your escort.';
  const trail={
    2:'Engineering · Our capacitors are charging 18% slower. The missing power leaves through the hull.',
    3:'Scanner · A second transponder is holding station astern. It has our registration.',
    4:'Cargo bay · Someone just knocked on the outer hatch. We’re in vacuum.'
  };
  function challenge(s,q){
    q.step=5;
    q.notes.push(hail);
    notify(s,names.escort+' · '+hail);
  }
  function findLetter(s,q){
    const site=findStop(s,true);
    if(!site)return false;
    q.target=site.id;q.key=site.key;q.planet=site.planet;
    s.surfaceLead={system:site.id,body:site.key,kind:'outpost'};
    return true;
  }
  function surfaceFound(s,q){
    delete s.surfaceLead;
    const site=findStop(s,false,[q.origin]);
    q.source=site?.id||q.origin;
    q.step=2;
    const text='The school’s evacuation tape is intact. A child gives coordinates, then asks why the stars have stopped. Locate the transmitter.';
    q.notes.push(text);
    notify(s,names.postmark+' · '+text);
    return text;
  }
  function story(before,s,cmd,result,jumped){
    const q=entry(s,'escort'),letter=entry(s,'postmark');
    if(letter?.step===1&&s.location===letter.target&&result.surface?.key===letter.key&&
      result.surface.sites.some(site=>site.lead&&site.kind==='outpost')){
      result.message+=' '+surfaceFound(s,letter);
    }
    if(!letter){
      const tape=result.derelict&&!result.derelict.drill&&s.fieldReports?.length>(before.fieldReports?.length||0);
      if(tape||result.scanned&&F.random(s.seed+'/postmark/'+s.location)<.04){
        begin(s,'postmark');
        const pending=entry(s,'postmark');
        if(tape&&findLetter(s,pending)){
          pending.step=1;
          const note='The recorder names a school on '+F.orbitalNameAt(s,pending.target,pending.planet)+'. The last resident signed for a letter 73 years after the colony went dark.';
          pending.notes.push(note);
          result.derelict.report+=' '+note;
          notify(s,'Dead Letter · '+note+' See Missions → Exploration.');
        }else notify(s,'Dead Letter · A wreck’s recorder is still transmitting. Open Scanner → Local contacts.');
      }
    }
    if(!q){
      const remote=result.scanned&&F.distance(F.worldPoint(F.recordAt(s.seed,s.location)),F.mainBubble)-F.mainBubble.radius;
      const returning=before.interstice?.site;
      const outside=remote>0&&F.random(s.seed+'/escort/'+s.location)<(remote>=4000 ? .12 : .025);
      if(outside||(returning?.kind==='ancient'&&returning.outcome&&cmd.type==='exit-interstice')){
        begin(s,'escort');
        notify(s,'Unlisted Escort · Unidentified object at the edge of sensor range. Check local contacts.');
      }
      return;
    }
    if(q.done||q.step===0)return;
    if(ports.shipLost(cmd)){
      q.done=true;q.ending='lost';q.notes.push('Rescue crews found two identical wrecks. Only one had a cockpit.');
      return;
    }
    if(jumped&&q.step<5){
      q.jumps=(q.jumps||0)+1;
      if(q.jumps>=2&&q.jumps<=4){
        q.step=q.jumps;
        q.notes.push(trail[q.step]);
        notify(s,trail[q.step]);
      }
    }
    if(blockDock(s)&&q.step<5&&(s.home?.docked&&!before.home?.docked||s.clanDocked&&!before.clanDocked))challenge(s,q);
  }
  function observe(before,s,cmd,result,roll=Math.random){
    if(result.encounter==='mirror-flare')s.mirrorMission.previous??=before.location;
    if(s.interstice)return;
    const jumped=['jump','route','exit-interstice'].includes(cmd.type)&&before.location!==s.location;
    story(before,s,cmd,result,jumped);
    let id,body;
    const landed=s.home?.system?s.home.docked&&!before.home?.docked:s.portDock&&!before.portDock;
    if(landed){
      const returns=[
        ['berth',0,'Ground control has already cleared you to leave. Your voice is still asking to land.'],
        ['skin',1,'Two knocks come from the sealed freight. The hangar answers.'],
        ['scar',2,'The transmitter stopped counting down when your landing gear touched the pad. Now it is counting up.']
      ];
      for(const [key,step,line] of returns){
        const q=entry(s,key);
        if(!q||q.done||q.arrived||q.step!==step||q.load&&s.cargo?.evidence?.[key]!==q.load)continue;
        q.arrived=true;q.notes.push(line);
        notify(s,names[key]+' · '+line+' Open Missions.');
      }
    }
    if(!entry(s,'scar')&&(jumped||cmd.type==='debug-teleport'||result.scanned?.id===s.location)){
      const addr=F.address(s.location);
      if(F.isMorrow(addr.galaxy,addr.sector)&&inScar(F.worldPoint(F.recordAt(s.seed,s.location)))){
        begin(s,'scar');notify(s,'Rift Scar · The same star has risen on both sides of the ship. Open ORBIT.');
      }
    }
    if(result.scanned){
      const star=result.scanned;
      const ocean=star.planets.find(p=>p.type==='Ocean world'||p.type==='Earthlike world');
      if(ocean&&!entry(s,'garden')&&F.random(s.seed+'/garden/'+star.id)<.22){
        id='garden';body=ocean.name;
      }else if(!entry(s,'convoy')&&F.random(s.seed+'/convoy/'+star.id)<(star.planets.some(p=>p.type==='Debris field') ? .14 : .042))id='convoy';
      else if(!entry(s,'passenger')&&F.random(s.seed+'/lifeboat/'+star.id)<.04)id='passenger';
    }
    if(result.scanned&&!id){
      const remote=F.regionName(F.worldPoint(result.scanned))!=='Main Bubble';
      if(!entry(s,'lighthouse')&&(neutron(result.scanned)||remote&&F.random(s.seed+'/lamp/'+s.location)<.04))id='lighthouse';
      else if(!entry(s,'hunger')&&remote&&F.random(s.seed+'/void/'+s.location)<.045)id='hunger';
    }
    if(jumped){
      for(const [prior,follow] of [['lighthouse','chorus'],['hunger','skin']]){
        const last=entry(s,prior);
        if(!last?.done||entry(s,follow)||(prior==='hunger'&&!last.fed))continue;
        last.since=(last.since||0)+1;
        if(last.since>=2){
          begin(s,follow);
          notify(s,names[follow]+' · New recording in Missions.');
        }
      }
      if(!entry(s,'hunger')&&entry(s,'convoy')?.done)id='hunger';
      const passenger=entry(s,'passenger');
      if(passenger?.step===1&&!passenger.done&&s.cargo?.rescued){
        passenger.jumps++;
        if(passenger.jumps>=3){
          passenger.step++;
          passenger.notes.push('Cabin pressure log flagged seven distinct breathing patterns.');
          notify(s,'The Passenger · Life support discrepancy. Check the manifest.');
        }
      }
      if(!id&&!result.encounter&&roll()<.035){
        const available=whispers.filter(k=>!entry(s,k));
        id=available[Math.floor(roll()*available.length)];
      }
    }
    if(id){begin(s,id,body);notify(s,'New contact · '+names[id]+' · ORBIT');}
  }
  function notify(s,text){s.log=[{kind:'discovery',text},...(s.log||[])].slice(0,60);}
  function describe(s,id){
    const q=entry(s,id);
    if(!q||q.done)return null;
    const here=s.location;
    const at=(target,text,choices,game='',extra={})=>({target,text,choices,game,...extra});
    const step=q.step;
    const landing=s.home?.system||null;
    const landingName=landing?'your homebase':'any port';
    const atDock=(text,choices,game)=>at(landing,text,choices,game,{needsDock:!(landing?s.home.docked:s.portDock)});
    if(id==='postmark'){
      if(step===0)return at(q.origin,'A courier is drifting with its radiators folded. The flight recorder is playing a school attendance roll. Recover its last delivery address.',{recorder:'Recover the recorder'},'wreck');
      if(step===1)return at(q.target,'Locate '+F.orbitalNameAt(s,q.target,q.planet)+'. Survey the system, open the planet and fly to the Silent settlement on its surface. Scan the site and return to orbit.',{},'',{surface:q.key});
      if(step===2)return at(q.source,'A transmitter repeats the roll call. Every name is followed by a date of death, except the last. Tune the return channel.',{rollcall:'Isolate the last name'},'tune');
      return at(q.source,'It reads your name. Something turns on the lights in every empty classroom at once. The receiver is waiting for you to answer.',{present:'Answer “present” · 460 Mr at port',cut:'Cut the transmitter · 320 Mr at port'});
    }
    if(id==='escort'){
      if(step===0)return at(q.origin,'Something dark is drifting behind a spent jump beacon. The only light comes from a pair of windows at exactly the height of your bridge.',{ping:'Send an identification pulse'},'tune');
      if(step===5)return at(null,'The station sends a feed from the approach lights. Both ships turn as you move the stick. The second cockpit is dark.',{split:'Launch a decoy · 230 Mr at port',invite:'Send it to an empty berth · 395 Mr at port'},'wake');
      return at(null,step===1?'The object has vanished. Keep flying.':'A second load is draining the capacitors. Request docking at any port or land at a base for an external scan.',{},step>=3?'wake':'');
    }
    if(id==='berth')return [
      atDock('Land at '+landingName+' and compare both requests. The second version gives the right landing pad and a crew count one higher than yours.',{intercom:'Patch into the empty berth'},'tune'),
      atDock('The airlock camera shows your ship departing. The pad is still holding your weight. Someone on the other side asks you to leave the door open.',{seal:'Seal the inner door',admit:'Grant the second ship clearance'})
    ][step];
    if(id==='chorus')return [
      at(q.origin,entry(s,'lighthouse')?.lit?'The keeper has sent you a night shift. Every voice in the log belongs to someone on your ship.':'The beacon you silenced is still taking calls. They are all from the same empty bunk.',{splice:'Separate the voices'},'tune'),
      at(q.target,'A relief boat hangs motionless. Its only cargo is a cradle of radios. Each is tuned to the last breath of a different pilot.',{unplug:'Unplug the array',relay:'Relay a rescue pattern'})
    ][step];
    if(id==='skin')return [
      at(q.origin,'Two hull plates match the serials you fed to the dark. They are pressed against your hull from the outside. The welds are on the inside.',{peel:'Cut them free · 2 t',discard:'Cast them off'}),
      atDock('Land at '+landingName+'. The plates have grown a door handle where the serial numbers used to be.',{melt:'Smelt the plates',listenIn:'Listen at the door'})
    ][step];
    if(id==='scar')return [
      at(q.origin,'Rift Scar. A strip of sky is eleven seconds behind your clock. The stars inside it go dark in the order you scanned them.',{phase:'Compare both skies'},'tune'),
      at(q.target,'An emergency transmitter is bolted to a wreck with your registry. Its distress call begins with the next system you intend to visit.',{erase:'Destroy the transmitter',lift:'Bring it aboard · 1 t'},'wreck'),
      atDock('Land at '+landingName+'. The transmitter has been guiding something to your pad. A second landing light is moving under the concrete.',{disconnect:'Ground the antenna',transmit:'Send the call back'})
    ][step];
    if(id==='lighthouse')return [
      at(q.origin,'A navigation beacon blinks in the empty sky. Its identifier belongs to a station that has never been built. Isolate the transmission.',{beacon:'Decode repeating pulse'},'tune'),
      at(q.target,'A second beacon blinks between the pulses of a neutron star. Its keeper reads your jump log backwards, then adds a destination.',{keeper:'Record the next coordinates'},'tune'),
      at(q.source,'Find the keeper’s ship. The windows are lit. Your own face watches from the bridge.',{visit:'Read the black box'},'wreck'),
      at(q.origin,'The black box contains your approach, twelve years from now. The beacon is asking you to take over.',{light:'Relight the beacon · 380 Mr at port',quiet:'Erase your route · 220 Mr at port'}),
      at(q.origin,q.lit?'The first distress call is your own. Choose who receives it.':'Your first distress call arrives. It is the recording you just erased. Choose who receives it.',{answer:'Send it back',mute:'Let the call end'})
    ][step];
    if(id==='hunger')return [
      at(q.origin,'A dark strip is moving across the star field. The missing stars pulse at the frequency of a human heartbeat.',{silence:'Map the missing light'},'tune'),
      at(q.target,'Three ships entered the gap. Seven came out. Match the damaged transponder.',{ghost:'Inspect the returning fleet'},'fleet'),
      at(q.target,'Inside the empty hold a voice counts every planet you have visited. It stops one short.',{feed:'Offer 2 t of hull plates',deny:'Refuse the signal'}),
      at(q.source,q.fed?'The hull plates return as a perfect model of your ship. Something is moving inside.':'The ship has started counting on its own. Find the empty patch in the carrier.',{pulse:'Find the last system'},'tune'),
      at(q.origin,'All the missing stars have come back. In every spectrum there is the same open mouth.',{warn:'Broadcast a warning · 410 Mr at port',bury:'Seal the record · 240 Mr at port'})
    ][step];
    if(id==='convoy')return [
      at(q.origin,'A freight tug drifts with every airlock open. Fly to its recorder and hold position. Requires a Prospector and 1 t free.',{record:'Launch recorder recovery'},'wreck'),
      at(q.target,'Seven hulls. All seven captains signed the same log in the same handwriting. Approach the highlighted hold with your Prospector.',{inspect:'Fly to the convoy'},'fleet'),
      at(q.target,'The sealed hold is warm. Something knocks back exactly as you tap the glass.',{burn:'Scuttle the hold',sell:'Save coordinates · 320 Mr at port',take:'Recover specimen · 3 t'}),
      at(q.source,'The beacon is inside the specimen. This is where it wants to be released.',{release:'Open the canister · 650 Mr at port',contain:'Transmit to quarantine · 420 Mr at port'})
    ][step];
    if(id==='garden')return [
      at(q.origin,'A green layer above '+q.body+' rises against the wind. Hold the sampler inside the moving cloud band. Reserve 1 t.',{sample:'Seal sample'},'cloud'),
      at(s.home?.system,'Land at your homebase with a laboratory. The sample has begun growing inside the glass.',{analyse:'Sequence the sample'}),
      at(q.target,'The cells contain comet dust. Tune to the strongest organic line in the passing comet.',{dust:'Compare ice core'},'tune'),
      at(q.source,'This system emitted the spores before its planets formed. Name the family for your discovery record.',{publish:'Publish findings · 550 Mr at port'},'name')
    ][step];
    if(id==='mirror')return [
      at(q.origin,'Complete spectrum tuning at the sighting. Isolate the signal behind the sweep.',{trace:'Recover inverted trace'},'tune'),
      at(q.target,'Survey another neutron star or pulsar. Tune the inverted carrier. The interference spells out your departure coordinates.',{compare:'Compare pulses'},'tune'),
      at(q.previous,'An extra planet appears on the return vector. Its landing code belongs to '+(s.home?.planet||'your ship')+'.',{call:'Hail the reflection'},'echo'),
      at(q.previous,'“You’re early. How did you get across?” The voice is yours. A transfer request appears with your signature.',{accept:'Take the prism · 3 t',refuse:'Cut the link'}),
      at(s.home?.system,'Return the prism to your homebase. The reflected base remains lit even with the lab power off.',{archive:'Archive prism · 600 Mr at port'})
    ][step];
    if(id==='passenger')return [
      at(q.origin,'A lifeboat answers on a dead channel. Six survivors ask to come aboard. Six free seats required.',{board:'Open the airlock'}),
      at(null,'Six survivors aboard. Keep flying. Jumps remaining · '+(3-q.jumps),{}),
      at(here,'Seven pulses. Six seats occupied. The manifest has gained an unsigned line.',{log:'Check airlock log',talk:'Interview survivors',air:'Audit life support'}),
      at(here,'“I would like to go home.” There is no sound on the recording. The seventh name is still on the roster.',{home:'Follow the coordinates',isolate:'Quarantine at a port',research:'Deliver to a port for research',keep:'Let it stay'}),
      at(q.target,q.choice==='home'?'A violet signal opens in the dust. Release the lifeboat here.':'Dock at a station or settlement to transfer the passengers.',{transfer:'Transfer passengers'})
    ][step];
    return at(q.origin,{
      knock:'Three knocks from the outside of the hull. The outer microphone was disconnected at launch.',
      wake:'Two jump wakes overlap. Both carry your registration. The second departed eleven seconds earlier.',
      flight:'A vessel breaks away at full thrust. Its final transmission reads “Don’t let it see you turn.”'
    }[id],{listen:'Replay telemetry'},id);
  }

  function act(state,cmd,simulation=false){
    const fail=error=>({error});
    const {id,action}=cmd;
    if(typeof id!=='string'||typeof action!=='string'||!Object.hasOwn(names,id))return fail('Unknown signal.');
    const s=structuredClone(state);
    const q=entry(s,id), task=describe(s,id);
    if(!task||cmd.step!==q.step||!Object.hasOwn(task.choices,action))return fail('This reading has changed.');
    if(!simulation){
      if(['wreck','fleet','cloud','tune'].includes(task.game)&&cmd.lock!==true)return fail('Acquire a signal lock first.');
      if(s.battle||s.interstice||s.scoop)return fail('Finish your current flight action first.');
      if(id==='mirror'&&q.step===1){
        if(!neutron(F.recordAt(s.seed,s.location))||s.location===q.origin)return fail('Find another neutron star or pulsar.');
      }else if(task.target&&task.target!==s.location)return fail('Travel to the marked system first.');
      if(id==='mirror'&&q.step<2&&!F.surveys(s).includes(s.location))return fail('Finish spectrum tuning first.');
      if(['record','inspect'].includes(action)&&!F.modules.layout(s).grid.some(m=>m.kind==='survey'&&F.modules.specs.survey[m.tier]?.id==='prospector'))return fail('Fit a Prospector first.');
      if(['analyse','archive'].includes(action)&&!s.home?.docked)return fail('Land at your homebase first.');
      if(task.needsDock)return fail('Land at '+(s.home?.system?'your homebase':'a port')+' first.');
      if(action==='analyse'&&!(s.home.v2?.levels?.lab??s.home.buildings?.lab))return fail('Build a laboratory at home.');
      if(action==='transfer'&&q.choice!=='home'&&!s.portDock)return fail('Dock at a port first.');
      if(action==='board'&&F.peopleAboard(s)+6>F.modules.stats(s).people)return fail('Six free passenger seats required.');
    }
    const hold=s.cargo;
    hold.evidence??={};
    if(q.load&&hold.evidence[id]!==q.load||id==='passenger'&&q.step>0&&!hold.rescued)return fail('Board the ship carrying this discovery.');
    const load={peel:2,lift:1,record:1,take:3,sample:1,accept:3}[action]||0;
    if(load&&!simulation&&load>F.logistics.roomFor(s,'e'+id))return fail('Free one inventory slot for the sealed cargo.');
    if(load)hold.evidence[id]=load;else delete hold.evidence[id];
    q.load=load;
    s.discoveries??={};s.discoveries[id]=q;
    let note='',pay=0;
    const end=(text,mr=0)=>{q.done=true;note=text;pay=mr;};
    switch(action){
      case 'recorder':{
        if(!findLetter(s,q))return fail('No surface fix in range.');
        note='Delivery refused. The last resident signed for this letter 73 years after the colony went dark.';break;
      }
      case 'rollcall':note='All 31 children answer from the same microphone. A chair scrapes across the floor.';break;
      case 'present':end('“Everyone’s here.” The transmitter goes cold. Your recorder is now playing the walk home from school.',460);break;
      case 'cut':end('The lamps go out. For twelve seconds the children keep speaking through the unpowered receiver.',320);break;
      case 'ping':q.jumps=0;note='No reply. The windows are gone.';break;
      case 'split':end('The contact follows the decoy into the dark. Your capacitor readings recover. Traffic control clears one ship.',230);break;
      case 'invite':end('Both ships are cleared. The extra load drops to zero. A second landing crew has clocked in, all with your name.',395);break;
      case 'intercom':note='Both arrival logs end with a different pilot saying “I’m home.”';break;
      case 'seal':end('The other ship leaves. The same voice now answers from orbit.',180);break;
      case 'admit':end('Clearance accepted. A spare key sits on the console. It is warm.',240);break;
      case 'splice':q.target=nearby(s,q.origin,'source');note='A final transmission gives the relief boat’s last position.';break;
      case 'unplug':end('The keeper can finally hear the sea. None of the recorded worlds had oceans.',300);break;
      case 'relay':end('A dozen distress calls close together. The keeper gives you the morning shift.',450);break;
      case 'peel':note='Two plates sealed in the hold. A handle turns on the workshop feed.';break;
      case 'discard':end('Both plates stop moving as soon as you look away.');break;
      case 'melt':end('The furnace reports two tonnes of metal and a pulse. Only the metal survives.',320);break;
      case 'listenIn':end('You hear your crew on the far side discussing when to let you back in.',460);break;
      case 'phase':q.target=nearby(s,q.origin,'source');note='The delay points to a wreck just off the seam.';break;
      case 'erase':end('Your registry goes silent. One patch of sky never catches up.',380);break;
      case 'lift':note='One transmitter sealed. The carrier is counting down the distance to your landing pad.';break;
      case 'disconnect':end('The light stops just below your feet. Ground control leaves the pad closed.',680);break;
      case 'transmit':end('The distress call starts again, eleven seconds earlier. This time you hear yourself rescue the pilot.',850);break;
      case 'beacon':q.target=nearby(s,q.origin,'mirror');note='A second carrier rises in the gap.';break;
      case 'keeper':q.source=nearby(s,q.target,'source');note='The keeper gave a course to a drifting ship.';break;
      case 'visit':note='Recovered a recording dated twelve years ahead.';break;
      case 'light':case 'quiet':q.lit=action==='light';note=q.lit?'The beacon locks onto your heart rate.':'The beacon goes dark.';break;
      case 'answer':case 'mute':end(action==='answer'?'A younger voice thanks you. It knows your name.':'The call ends. One light remains on the horizon.',q.lit?380:220);break;
      case 'silence':q.target=nearby(s,q.origin,'fleet');note='Three outgoing wakes. Seven returning.';break;
      case 'ghost':note='Every ship is empty. The pressure gauges read full.';break;
      case 'feed':case 'deny':
        q.fed=action==='feed';
        if(q.fed&&!simulation){
          if(F.logistics.components(hold)[0]<2)return fail('Carry 2 hull plates to offer it.');
          F.logistics.adjustGood(hold,0,-2);
        }
        q.source=nearby(s,q.target,'source');
        note=q.fed?'The hull plates vanish. There is a sound like swallowing.':'The counting begins again.';break;
      case 'pulse':note='The last coordinate is where you began.';break;
      case 'warn':end('Every receiver reports one extra listener.',410);break;
      case 'bury':end('The archive now weighs two tonnes more than it should.',240);break;
      case 'record':q.target=nearby(s,q.origin,'fleet');note='Recorder recovered. Seven freighter transponders share a final position.';break;
      case 'inspect':note='All seven recorders contain the sound of one beating heart.';break;
      case 'burn':end('Seven thermal signatures gone. An eighth retreats into the dark.');break;
      case 'sell':end('Coordinates copied. The buyer’s signature matches your captain’s.',320);break;
      case 'take':q.source=nearby(s,q.target,'source');note='Specimen secured. A homing signal is coming from inside.';break;
      case 'release':end('The canister opened before the signal arrived. The convoy falls silent.',650);break;
      case 'contain':end('Specimen sealed for quarantine. No movement detected.',420);break;
      case 'sample':note='A living sample. Every cell turned to face the sampler.';break;
      case 'analyse':q.target=nearby(s,q.origin,'comet');note='Isotope match found in a comet. The cells are older than their ocean.';break;
      case 'dust':q.source=nearby(s,q.target,'source');note='The oldest layers of ice contain a stellar map.';break;
      case 'publish':{
        const family=String(cmd.family||'').trim();
        if(!/^[\p{L}\p{N}][\p{L}\p{N} .’-]{1,31}$/u.test(family))return fail('Use 2–32 letters or numbers for the family name.');
        q.family=family;end('First recorded family · '+family+' · '+q.body,550);break;
      }
      case 'trace':q.target=nearby(s,q.origin,'mirror');note='The inverted pulse contains another carrier.';break;
      case 'compare':q.previous??=q.origin;note='The echo points back to the last system before the flare.';break;
      case 'call':note='Incoming call from your own transponder.';break;
      case 'refuse':end('The other world fades. Your reflection stays for a moment.');break;
      case 'accept':note='A prism appears in the hold. Your double stops moving.';break;
      case 'archive':end('Prism archived. A light comes on in the empty room opposite.',600);break;
      case 'board':hold.rescued=6;q.jumps=0;note='Six seats occupied. Six names logged.';break;
      case 'air':case 'log':case 'talk':
        q.checked??=[];
        if(q.checked.includes(action))return fail('Already checked.');
        q.checked.push(action);
        note={air:'Oxygen consumption is exactly seven times one adult’s.',log:'Six people entered. One left. Seven remain.',talk:'Each survivor points to the same empty chair.'}[action];
        if(q.checked.length<3)q.step--;break;
      case 'keep':end('Six survivors disembark in their escape pod. Your manifest still lists a seventh.');delete hold.rescued;break;
      case 'home':case 'isolate':case 'research':
        q.choice=action;q.target=action==='home'?nearby(s,q.origin,'cloud'):null;
        note=action==='home'?'A course appears on the console.':'Transfer authorized. Dock at a port.';break;
      case 'transfer':delete hold.rescued;
        end({home:'The seventh signal dissolves into the dust. Six people return safely in the pod.',isolate:'Six survivors clear quarantine. An empty suit is still breathing.',research:'The researchers acknowledge receipt of seven passengers.'}[q.choice],q.choice==='research'?480:300);break;
      case 'listen':end({knock:'The third knock came from inside.',wake:'The other wake ends here. Yours continues.',flight:'Contact lost. Its pursuer never appeared on radar.'}[id]);break;
    }
    if(id==='mirror'&&q.step<2)s.mirrorMission={...s.mirrorMission,stage:q.step+1,...(action==='compare'?{comparison:s.location}:{})};
    if(q.done)q.ending=action;
    if(pay){
      if(action==='transfer'||action==='melt'){
        s.credits=ports.wallet(s)+pay;
        q.reward=pay;
      }else{
        ports.fileReport(s,names[id],pay);
        note+=' Report saved · '+pay+' Mr at port.';
      }
    }
    q.step++;q.notes.push(note);
    notify(s,names[id]+' · '+note);
    return {state:s,message:note};
  }
  // Both the demo and the live port use the same arrival message and endings.
  function intercept(state,cmd){
    const s=structuredClone(state);
    if(!blockDock(s)||s.interstice||s.battle||s.scoop||s.portDock||s.discoveries.escort.step===5)return {error:'No unidentified arrival.'};
    const here=F.generateSystem(s.seed,F.originFor(s));
    if(!F.surveys(s).includes(s.location)||!ports.sites(s.seed,here,s.warFront).some(p=>p.id===cmd.site))return {error:'No local traffic control.'};
    challenge(s,s.discoveries.escort);
    return {state:s,message:hail};
  }
  function seed(state,cmd){
    if(!F.debugMode(state)||!['escort','postmark'].includes(cmd.id)||state.interstice)return {error:'Discovery test unavailable.'};
    const s=structuredClone(state);
    if(cmd.id==='postmark')delete s.surfaceLead;
    begin(s,cmd.id);
    notify(s,names[cmd.id]+' · Test contact ready.');
    return {state:s,message:s.log[0].text};
  }
  return {names,whispers,entry,begin,describe,act,observe,scarPaths,inScar,blockDock,hail,challenge,surfaceFound,intercept,seed};
});
