'use strict';
// A crewmate keeps their history on the same record as their training.
// The server observes finished game actions, never client-supplied progress.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.FrontierLife=factory(Frontier,FrontierCrew);
})(function(F,C){
  const traits=[
    ['Methodical','scan','Keeps a second log by hand.','I redid the figures on paper. I can live with them now.','Please tell me you remembered to carry the one.'],
    ['Daring','fight','Volunteers for first watch in hostile space.','Five Morrows says I can thread that gap.','Ten says you can explain the scratches to the captain.'],
    ['Curious','salvage','Collects mementos from abandoned ships.','That little clock we salvaged is ticking again.','It stopped the day I took the battery out.'],
    ['Homesick','dock','Saves voice messages to send at port.','I owe my kid a picture of the view out there.','Come up to the bridge. I cleaned a window for you.'],
    ['Restless','jump','Sleeps best when the drive is charging.','Still awake? I keep hearing the next jump in my teeth.','You can have my watch. Try hearing it from up front.'],
    ['Protective','together','Takes extra watches for friends.','I left a hot meal in your locker. Don’t make a habit of it.','Too late. I washed the bowl for tomorrow.']
  ];
  const fears=[
    ['Hull failure','damage','I can still hear the metal tearing. Can you sit here a minute?'],
    ['Unidentified voices','anomaly','There was someone on my channel while I was talking. It was me.'],
    ['Dead ships','wreck','I know we got everyone back. I keep counting anyway.'],
    ['Losing a crewmate','injury','I’ve been watching that pulse monitor for an hour.']
  ];
  const jobs={
    engineer:['The quiet bearing','My old chief taught me to hear a bad bearing through the deck. Give me two burns and a quiet berth to prove it.','jump',2,'dock','The noise is gone. I wish he could hear how quiet she runs.'],
    gunner:['Names on the casing','I keep a tally for the crew I lost. One clean win, then I want to leave the last casing at a port.','fight',1,'dock','Left it under the rail. First time in years I’ve had an empty pocket.'],
    pilot:['By eye','My sister flew this reach without instruments. Let me try her bearings before we check them against the scanner.','jump',3,'scan','She was off by half a degree. I’m going to let her keep the record.'],
    explorer:['Negative space','Two stars are missing from my childhood atlas. Can we take fresh spectra and fly the line between them?','scan',2,'jump','The atlas was right. Something used to be out there.'],
    medic:['A pulse in the walls','There’s a medical tag repeating on the salvage band. Get me a reading from a wreck, then a link to a hospital.','salvage',1,'dock','The registry found a family. I stayed on the line until they hung up.'],
    quartermaster:['The last invoice','An old supplier never collected what we owed. Let me put a sale through the market, then carry the receipt outsystem.','trade',1,'jump','One ledger closed. That one had been open longer than I’ve been flying.'],
    tactician:['Second return','A second contact keeps hiding in the wake of our drive. I need a baseline before we pick another fight.','scan',1,'fight','The second return broke formation when we fired. That was no reflection.'],
    flight_chief:['A place on the board','I still have a flight number marked overdue. Find me a log aboard a wreck and take it through one more jump.','salvage',1,'jump','They’re marked home now. Nobody else needs to know.']
  };
  // Crewmates with the same specialty can ask for different favors.
  // Lock the version to the member when accepted, even if they later transfer.
  const variations={
    gunner:[
      ['Blind arc','I missed a ship in the glare once. Help me calibrate on two spectra, then try the correction under fire.','scan',2,'fight','I saw the whole formation this time. Even the one behind the star.'],
      ['Salute','My instructor served on a wreck like that. Let me search a compartment and carry a piece of it back to port.','salvage',1,'dock','The veterans put it above the door. They remembered her name.'],
      ['Hold fire','I need to know I can switch it off after a fight. One more engagement, then take me somewhere quiet.','fight',1,'jump','A whole watch without my finger on the trigger. That felt good.'],
      ['The range book','My father kept range tables on paper. Take me across two systems so I can check his work against a fresh scan.','jump',2,'scan','The last page is a drawing of me asleep under his console.'],
      ['The price of brass','I promised my old loader a share of the next shipment. Make a sale, then take us through a jump.','trade',1,'jump','Payment went through. He wrote back asking if I still have all my fingers.'],
      ['Four bells','We used to count four bells before a live test. Take me out for a calibration scan and a real engagement.','scan',1,'fight','I heard the fourth bell just as their shields broke.'],
      ['Carry the flag','There’s an old pennant I want to fly past a few stars before I give it back.','jump',3,'dock','Left it at the port office. Someone had already signed for it.']
    ],
    engineer:[
      ['Second hand','I want to hear the clock on a powerless ship. Put me on a boarding team and start our drive once I get back.','salvage',1,'jump','It ticked at the exact same rate as our drive. Before we started it.'],
      ['Thermal signature','I’ve been chasing a hot spot across two systems. I need fresh scans and a port diagnostic.','scan',2,'dock','It was a kettle wired into the antenna bus. I’m keeping the kettle.'],
      ['Under load','A bench test won’t show me the fault. Give me a fight and a jump while the coils are still warm.','fight',1,'jump','The trace is clean. For the first time I can remember.']
    ],
    flight_chief:[['Runway lights','I taught a kid at the academy how to land on instruments. Two jumps and a landing should get me enough telemetry for her next lesson.','jump',2,'dock','She sent a recording of her first solo. I played it three times.']]
  };
  const goals={jump:'Jump to another system',scan:'Complete a spectral survey or system scan',dock:'Dock at a port or land at home',fight:'Win a combat encounter',trade:'Make a market sale',salvage:'Search a derelict compartment together'};
  const pick=(m,list,salt)=>list[Math.floor(F.random(m.id+'/'+salt)*list.length)];
  const real=s=>C.crewAboard(s).filter(m=>!m.test&&jobs[m.role]);
  const fit=m=>!C.injured(m)?.serious;
  const loyalty=m=>m.life?.loyalty??50;
  function adjust(m,n){
    const life=m.life??={};
    life.loyalty=Math.max(0,Math.min(100,loyalty(m)+n));
  }
  function friend(m,team){
    return team.find(other=>other.id===m.life?.friend&&other.life?.friend===m.id);
  }
  function profile(m,team){
    const [trait,likes,habit]=pick(m,traits,'temper'),fear=pick(m,fears,'fear')[0];
    const mate=friend(m,team);
    return {trait,likes,habit,fear,loyalty:loyalty(m),mate,trust:mate?m.life.trust:0,shaken:m.life?.shaken||0};
  }
  function story(m,team=[]){
    const choices=[jobs[m.role],...(variations[m.role]||[])];
    const index=Math.max(0,team.filter(p=>p.role===m.role).findIndex(p=>p.id===m.id));
    const version=m.life?.version??index%choices.length;
    const [title,ask,first,count,second,ending]=choices[version];
    const done=m.life?.ending,active=m.life?.steps!==undefined,step=m.life?.steps||0;
    const goal=step<count?first:second;
    return {title,version,ask,ending,done,active,step,goal,ready:step===count+1,
      tasks:[[goals[first]+(first==='salvage'?' · Send '+m.nick+' on the team':''),count,Math.min(count,step)],[goals[second],1,step>count?1:0]]};
  }
  function act(state,cmd){
    const fail=error=>({error});
    if(state.battle||state.sortie||state.scoop)return fail('Wait for a quiet moment aboard.');
    const s=structuredClone(state),team=real(s);
    const m=team.find(p=>p.id===cmd.id);
    if(!m||!fit(m))return fail('Bring this crewmate back on duty first.');
    const q=story(m,team),life=m.life??={};
    if(q.done)return fail('This request has already been resolved.');
    let message;
    if(cmd.op==='accept'&&!q.active){
      life.version=q.version;
      life.steps=0;
      message=m.nick+' · '+q.title+' added to Crew missions.';
    }else if(q.ready&&['team','train'].includes(cmd.op)){
      life.ending=cmd.op;
      if(cmd.op==='team'){
        for(const p of team)adjust(p,p===m?25:5);
        message=m.nick+' shared the story. Loyalty +25 · Shipmates +5.';
      }else{
        adjust(m,25);
        m.xp=(m.xp||0)+150;
        m.level=C.levelOf(m.xp);
        message=m.nick+' · Loyalty +25 · Training +150 XP.';
      }
    }else return fail('That conversation is no longer available.');
    s.log=[{kind:'crew',text:message},...(s.log||[])].slice(0,60);
    return {state:s,message};
  }
  // Keep existing pairs together before matching unpaired crew. Each person
  // has at most one close friend, preventing an ever-growing history of IDs.
  function bond(team){
    const paired=new Set();
    function pair(a,b){
      const trust=friend(a,[b])?Math.min(5,a.life.trust+1):1;
      for(const [m,p] of [[a,b],[b,a]]){
        paired.add(m.id);
        Object.assign(m.life??={}, {friend:p.id,trust});
      }
    }
    for(const m of team){
      const other=friend(m,team);
      if(other&&!paired.has(m.id))pair(m,other);
    }
    const free=team.filter(m=>!paired.has(m.id));
    for(let i=1;i<free.length;i+=2)pair(free[i-1],free[i]);
  }
  function observe(before,s,cmd,result){
    if(before.activeShip!==s.activeShip||cmd.type==='crew-story'||result.derelict?.drill)return;
    const jump=['jump','route','exit-interstice'].includes(cmd.type)&&before.location!==s.location;
    const expedition=cmd.type==='derelict'&&cmd.op==='search'&&result.derelict;
    const fight=cmd.type==='combat-resolve'&&cmd.outcome==='victory'||
      cmd.type==='front-end'&&cmd.outcome==='win'&&s.credits>(before.credits??250);
    const dock=(!before.portDock&&s.portDock)||(!before.home?.docked&&s.home?.docked);
    const anomaly=result.encounter==='mirror-flare'||(!before.interstice&&s.interstice&&!s.interstice.site);
    const scan=['deep','scan'].includes(cmd.type);
    const trade=cmd.type==='port-trade'&&cmd.side==='sell';
    const damage=s.hullHP<before.hullHP&&['combat-resolve','front-end','ring-mine'].includes(cmd.type);
    if(!(jump||expedition||fight||dock||anomaly||scan||trade||damage))return;
    const team=real(s),ready=team.filter(fit);
    if(!team.length)return;
    const previous=C.crewAboard(before);
    const injury=team.some(m=>!m.injury?.drill&&C.injured(m)&&!C.injured(previous.find(o=>o.id===m.id)));
    if(jump||fight)bond(ready);
    const completed=[];
    for(const m of ready){
      const p=profile(m,ready),life=m.life??={};
      const events={jump,scan,trade,fight,dock,salvage:expedition&&expedition.team.includes(m.id),together:p.trust>=3&&jump};
      if(events[p.likes])adjust(m,2);
      if(jump&&p.trust>=3)adjust(m,1);
      const scare={damage,injury,anomaly,wreck:events.salvage}[pick(m,fears,'fear')[1]];
      if(scare||expedition?.frightened===m.id){
        life.shaken=p.trust>=3?1:2;
        adjust(m,p.trust>=3?-1:-4);
      }else if(life.shaken&&(jump||dock)){
        life.shaken=dock?0:life.shaken-1;
      }
      const q=story(m);
      if(q.active&&!q.ready&&!q.done&&events[q.goal]){
        life.steps++;
        if(story(m).ready)completed.push(m.nick);
      }
    }
    if(completed.length){
      const note=completed.join(', ')+' ready to talk · Missions → Crew';
      s.log=[{kind:'crew',text:note},...(s.log||[])].slice(0,60);
      result.message=[result.message,note].filter(Boolean).join(' · ');
    }
  }
  function exchange(team,roll){
    const pairs=team.filter(m=>!m.test&&friend(m,team));
    const a=pairs.find(m=>m.life.shaken)||pairs[Math.floor(roll()*pairs.length)];
    if(!a)return;
    const other=friend(a,team);
    if(!other)return;
    const pair=a.life.shaken?[pick(a,fears,'fear')[2],'I’m right here. Leave the channel open.']:
      a.life.trust>=3&&roll()<.35?['You still owe me that coffee, '+other.nick+'.','The good stuff is in my locker. You know the code.']:pick(a,traits,'temper').slice(3);
    return {a,other,line:pair[0],response:pair[1]};
  }
  return {real,profile,story,observe,act,exchange,fit};
});
