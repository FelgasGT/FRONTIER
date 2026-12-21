'use strict';
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.Discoveries=factory(Frontier,FrontierPorts,FrontierComet);
})(function(F,ports,comet){
  const names={convoy:'The Silent Convoy',garden:'The First Garden',mirror:'Through the Mirror',passenger:'The Passenger',
    knock:'Three knocks',wake:'Trailing jump signature',flight:'Fleeing contact'};
  const whispers=['knock','wake','flight'];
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
  function observe(before,s,cmd,result,roll=Math.random){
    if(result.encounter==='mirror-flare')s.mirrorMission.previous??=before.location;
    if(s.interstice)return;
    const jumped=['jump','route','exit-interstice'].includes(cmd.type)&&before.location!==s.location;
    let id,body;
    if(result.scanned){
      const star=result.scanned;
      const ocean=star.planets.find(p=>p.type==='Ocean world'||p.type==='Earthlike world');
      if(ocean&&!entry(s,'garden')&&F.random(s.seed+'/garden/'+star.id)<.22){
        id='garden';body=ocean.name;
      }else if(!entry(s,'convoy')&&F.random(s.seed+'/convoy/'+star.id)<(star.planets.some(p=>p.type==='Debris field') ? .14 : .042))id='convoy';
      else if(!entry(s,'passenger')&&F.random(s.seed+'/lifeboat/'+star.id)<.04)id='passenger';
    }
    if(jumped){
      const passenger=entry(s,'passenger');
      if(passenger?.step===1&&!passenger.done&&s.cargo?.rescued){
        passenger.jumps++;
        if(passenger.jumps>=3){
          passenger.step++;
          passenger.notes.push('Cabin pressure log flagged seven distinct breathing patterns.');
          notify(s,'The Passenger · Life support discrepancy. Check the manifest.');
        }
      }
      if(!result.encounter&&roll()<.035){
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
    if(id==='convoy')return [
      at(q.origin,'A freight tug drifts with every airlock open. Fly to its recorder and hold position. Requires a Prospector and 1 t free.',{record:'Recover flight recorder'},'wreck'),
      at(q.target,'Seven hulls. All seven captains signed the same log in the same handwriting. Approach the highlighted hold with your Prospector.',{inspect:'Read cargo seals'},'fleet'),
      at(q.target,'The sealed hold is warm. Something knocks back exactly as you tap the glass.',{burn:'Scuttle the hold',sell:'Sell coordinates · 320 Mr',take:'Recover specimen · 3 t'}),
      at(q.source,'The beacon is inside the specimen. This is where it wants to be released.',{release:'Open the canister · 650 Mr',contain:'Transmit to quarantine · 420 Mr'})
    ][step];
    if(id==='garden')return [
      at(q.origin,'A green layer above '+q.body+' rises against the wind. Hold the sampler inside the moving cloud band. Reserve 1 t.',{sample:'Seal sample'},'cloud'),
      at(s.home?.system,'Land at your homebase with a laboratory. The sample has begun growing inside the glass.',{analyse:'Sequence the sample'}),
      at(q.target,'The cells contain comet dust. Tune to the strongest organic line in the passing comet.',{dust:'Compare ice core'},'tune'),
      at(q.source,'This system emitted the spores before its planets formed. Name the family for your discovery record.',{publish:'Publish findings · 550 Mr'},'name')
    ][step];
    if(id==='mirror')return [
      at(q.origin,'Complete spectrum tuning at the sighting. Isolate the signal behind the sweep.',{trace:'Recover inverted trace'},'tune'),
      at(q.target,'Survey another neutron star or pulsar. Tune the inverted carrier. The interference spells out your departure coordinates.',{compare:'Compare pulses'},'tune'),
      at(q.previous,'An extra planet appears on the return vector. Its landing code belongs to '+(s.home?.planet||'your ship')+'.',{call:'Hail the reflection'},'echo'),
      at(q.previous,'“You’re early. How did you get across?” The voice is yours. A transfer request appears with your signature.',{accept:'Take the prism · 3 t',refuse:'Cut the link'}),
      at(s.home?.system,'Return the prism to your homebase. The reflected base remains lit even with the lab power off.',{archive:'Archive prism · 600 Mr'})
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
      if(['record','inspect'].includes(action)&&!F.modules.stats(s).activeTags.includes('mining'))return fail('Fit a Prospector first.');
      if(['analyse','archive'].includes(action)&&!s.home?.docked)return fail('Land at your homebase first.');
      if(action==='analyse'&&!(s.home.v2?.levels?.lab??s.home.buildings?.lab))return fail('Build a laboratory at home.');
      if(action==='transfer'&&q.choice!=='home'&&!s.portDock)return fail('Dock at a port first.');
      if(action==='board'&&F.peopleAboard(s)+6>F.modules.stats(s).people)return fail('Six free passenger seats required.');
    }
    const hold=s.cargo;
    hold.evidence??={};
    if(q.load&&hold.evidence[id]!==q.load||id==='passenger'&&q.step>0&&!hold.rescued)return fail('Board the ship carrying this discovery.');
    const load={record:1,take:3,sample:1,accept:3}[action]||0;
    if(load&&!simulation&&ports.freightUsed(s)+load>ports.freightLimit(s))return fail('Free '+load+' t of freight space.');
    if(load)hold.evidence[id]=load;else delete hold.evidence[id];
    q.load=load;
    s.discoveries??={};s.discoveries[id]=q;
    let note='',pay=0;
    const end=(text,mr=0)=>{q.done=true;note=text;pay=mr;};
    switch(action){
      case 'record':q.target=nearby(s,q.origin,'fleet');note='Recorder recovered. Seven freighter transponders share a final position.';break;
      case 'inspect':note='All seven recorders contain the sound of one beating heart.';break;
      case 'burn':end('Seven thermal signatures gone. An eighth retreats into the dark.');break;
      case 'sell':end('Coordinates sold. The buyer signed with the captain’s name.',320);break;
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
    q.step++;q.notes.push(note);
    if(pay){s.credits=ports.wallet(s)+pay;q.reward=pay;}
    notify(s,names[id]+' · '+note);
    return {state:s,message:note};
  }
  return {names,whispers,entry,begin,describe,act,observe};
});
