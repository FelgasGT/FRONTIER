'use strict';
// Private, local flight chatter. The jump log chooses its own speaker on the
// server. Live calls never become commands, party chat or log notifications.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.CrewComms=factory(FrontierCrew,document);
})(function(C,doc){
  const calls={
    survey:{
      explorer:[
        'I’ll filter out our drive noise. Watch the trace.',
        'Give me a clean pass and I can separate those peaks.',
        'See that little wobble? That’s us. I can take it out.',
        'Let’s see what’s burning out there.',
        'Give the dim end a look too. Easy to miss a cool one.'
      ],
      tactician:['Listening on the return band. Take it slow.','I’ll keep an eye on the sidebands.','Got the bearing. Let’s see what the light tells us.'],
      pilot:['I’ll keep us steady while you take the reading.','Coasting. Take as long as you need.','I’ll leave the thrusters alone till you’ve got a fix.'],
      engineer:['I’ve got the array on clean power.','That click on the trace is the heater. I’ll switch it off.','I’ll keep the antenna cold for this one.'],
      gunner:['Holding the mounts still for your reading.','I’ve got the same patch of sky in my sights.']
    },
    scan:{
      explorer:[
        'There’s a lot hiding in that light. Let’s see what we can pull out.',
        'I’ve got the spectrum up. Take the peaks one at a time.',
        'I’m listening to the sweep on headphones. It’s almost musical.',
        'I’ll keep the first pass. Sometimes you spot more on the replay.',
        'You tune. I’ll mark anything that moves against the background.'
      ],
      tactician:['I’ll check the weak returns. You work the main band.','I’ve blanked our own beacon on the scope.','I’ll take the far side of the sweep.'],
      engineer:['I’ll keep the pumps quiet for your scan.','Signal’s coming through clean down here.','Running the sensors off the spare bus. That should cut the hum.','I can hear the array turning through the ceiling.'],
      pilot:['Holding this angle for the sweep.','I’ll ease off till the readings settle.'],
      gunner:['I’ve got the other side covered. Take your time.','Keeping the rangefinder off your frequency.']
    },
    mapped:{
      explorer:[
        'Got it. I’m filing the raw spectrum with the chart.',
        'That’s the last return. I’ll mark the chart.',
        'There we go. I can work with that.',
        'Saved the whole sweep. I’ll go over it again on my break.',
        'That’s one more entry in the atlas.',
        'I wish you could see the colours on my screen from up there.'
      ],
      tactician:['Sweep complete. I’ll check it against our approach.','Reading’s good. Switching back to watch.','Logged the fix against the ship clock.'],
      pilot:['Scan’s in. Where to next?','Putting that one on my plot.','Good read. I can take us off hold.','I’ll keep the chart up front.'],
      engineer:['That’s a clean pass. Bringing the fans back up.','I’ve got a copy down here. Every bit came through.','Putting the array back on normal power.','That did it. We can make noise again.'],
      gunner:['I can bring the sights back up now.','Got the update on my screen too.'],
      quartermaster:['Putting a date on that reading. Old charts cost us enough last time.','I’ll file it with the rest of the run.']
    },
    faint:{
      explorer:['There. Just under the noise. Can you isolate it?','I’m recording this one. Let’s see if it repeats.','I almost wrote that off as static.','Hold on. I want to hear the quiet bit again.'],
      tactician:['Keep us passive. I want to hear it before it hears us.','Keep the channel open. I’ll listen for a reply.','There’s a rhythm under that hiss.'],
      engineer:['That noise isn’t coming from my end.','Turning down the gain. Try it now.','Let’s see if that’s still there with the fans off.'],
      gunner:['I’ll keep a lookout while you pin it down.','Nothing by eye yet. I’m listening.']
    },
    isolated:{
      explorer:['There it is. Sending the source to your scanner.','You got it. I’ve kept the original signal for comparison.','That little ripple was real. Take a look at the local contacts.'],
      engineer:['That came from outside. I owe the receiver an apology.','I can hear it clearly now, even down here.'],
      pilot:['Got a local fix. I’ll hold here while you check it out.','There’s our bearing. Your call.'],
      tactician:['Contact marked. Let’s get a good look before we move in.','Got it on the local plot.'],
      gunner:['I’ve got the bearing too. Holding fire.','I’ll keep an eye on it from here.']
    },
    investigated:{
      explorer:['I’ll put our notes in order while it’s fresh.','I kept the recording. Someone’s going to ask about this one.'],
      pilot:['Ready to move on when you are.','I’ll take us off station.'],
      engineer:['All our kit’s accounted for.','I’ll run a check on the sensors before we leave.'],
      gunner:['I’ll keep watch until we’re clear.','Mind if I keep an eye on that spot a little longer?'],
      tactician:['Logging the time and bearing.','I’ve saved the approach track.']
    },
    data:{
      explorer:['I’ve got the data. A station or settlement can pay us for it.','Filed the readings. Let’s find a buyer at the next port.'],
      quartermaster:['I’ll add the data to our list for the next stop.','Remember to sell those records when we dock.'],
      engineer:['The only copy is aboard. If we lose the ship, it goes too.','Records are safe on the ship. We can cash them in at port.'],
      pilot:['Worth putting in somewhere to sell that data.','I’d get those readings to a settlement while we still have them.'],
      gunner:['One more reason to get this ship home in one piece.']
    },
    dock:{
      pilot:['Nice and easy. I’ll run the shutdown.','That’s us down. Anyone need a hand getting off?','I’ll leave the departure checklist up.'],
      explorer:['I’m going to see who keeps the local charts.','If you need me, I’ll be catching up on the survey bulletins.'],
      engineer:['Engines quiet. I’m going to find out what was rattling.','Letting the drive cool. I’ll be by the intake.','If you see a parts counter, I’ve got a short list.'],
      quartermaster:['I’m going to see what’s going cheap.','I’ll have the manifest ready if anyone asks.'],
      gunner:['Weapons safe. Someone save me a seat.','I’m locking up the mounts. See you at the hatch.'],
      medic:['I’ll check what we’re short of before you head out.','If they’ve got fresh fruit here, buy some. Please.']
    },
    undock:{
      pilot:['We’re clear. Where are we headed?','Taking us back to cruise.','That’s the last of the departure checks.'],
      engineer:['Drive’s warm. You’ve got full control.','Good to hear the engines again.','Back on ship power. All steady here.'],
      gunner:['Mounts unlocked. I’ve got the rear watch.','I’ll take first watch.'],
      quartermaster:['Hatches sealed. Nothing left behind.','I’ll finish the count while we’re underway.'],
      explorer:['I’ve been waiting to get the scopes back out.','Putting the array back on watch.']
    },
    ring:{
      explorer:['{ore}. I’ve marked the peak for another pass.','That’s {ore}. I’ll save the reading.'],
      quartermaster:['{ore}, you say? I’ll check the going rate.']
    },
    mining:{
      pilot:['Easy on the thrust. These rocks drift closer than they look.'],
      explorer:['Let’s sample a few before we pick one.'],
      quartermaster:['I’ve put the good bins by the hatch. Make it worth my while.'],
      engineer:['I’ll watch the tool loads. You pick the rock.']
    },
    rockScan:{
      explorer:['I’ve got the assay. Sending it up now.','That’s a clean reading. I’ll tag the rock.'],
      tactician:['Scan’s in. Keeping an eye on the drift.']
    },
    find:{
      explorer:['{ore}. That’s the peak I was looking for.','I’m reading {ore} in the rock.'],
      quartermaster:['I can see {ore} on that assay. I’ll check the manifest.']
    },
    breach:{
      engineer:['There she goes. Mind the fragments.','Felt that crack right through the deck.'],
      pilot:['Give those pieces some room to separate.'],
      gunner:['Clean split. Watch the fragments.'],
      explorer:['Fresh faces on that rock. Take a look inside.']
    },
    ore:{
      quartermaster:['{ore} aboard. I’ll log it.','Got the {ore}. I’ll lash it down.'],
      explorer:['Save me a chip of that {ore} for the lab.'],
      engineer:['Heard that one come through the intake.','Intake’s clear. Send the next load.'],
      flight_chief:['Load’s through. Keep the approach clear.']
    },
    combat:{
      tactician:['Hostile contact. Watching for anyone coming in behind us.','I’ll track the contacts. Keep your eyes on the lead ship.'],
      gunner:['I’ve got eyes on them. Give me a clean angle.','Here we go. Keep them in my sights.'],
      pilot:['Call the break and I’ll take us around.'],
      medic:['Strap in back there. I’m clearing a bunk.']
    },
    shieldDown:{
      engineer:['Shields are down. Next one hits metal.','We’ve lost the field. Give me some distance.'],
      tactician:['Shields gone. Break their line of fire.'],
      pilot:['No shields. Let’s get out of their sights.']
    },
    damage:{
      engineer:['{hit} I’m checking the pressure seals.','{hit} I’ll get a patch on it.'],
      medic:['Felt that one. Anyone hurt, sound off.','Check your suit seals. Call me if you see red.'],
      pilot:['{hit} Let’s show them a different angle.'],
      quartermaster:['I heard something shift in the hold. Checking the straps.'],
      gunner:['{hit} I’m still on the sights.']
    },
    critical:{
      engineer:['Hull’s critical. I can’t keep patching this under fire.','We’re running out of hull. Get us clear!'],
      pilot:['We won’t take much more. Give me an exit vector.'],
      tactician:['Hull critical. Recommend we break off.'],
      medic:['Emergency suits on. Now.'],
      flight_chief:['Hull’s going. Everybody clear the flight deck.']
    },
    kill:{
      gunner:['That one’s gone. Who’s next?','Good hit. Saw it split from here.'],
      tactician:['One less on the scope. Checking the debris.'],
      pilot:['Nice shot. Mind the wreckage.']
    },
    launch:{
      flight_chief:['They’re away. Keep the launch lane open.','Bird’s clear. I’ll prep for recovery.'],
      tactician:['Fighter away. I’ve got them on the plot.']
    },
    escape:{
      pilot:['I’ve got our heading. Hold it there.'],
      engineer:['Drive’s winding up. Give it a moment.'],
      flight_chief:['All hands clear the deck. We’re jumping.']
    },
    skim:{
      pilot:['Stay with the current. Fighting it shakes the fillings out.','Here comes the rough air. Keep a light hand on her.'],
      engineer:['I’ll listen for strain in the intake mounts.'],
      quartermaster:['Last time we did this I was picking bolts out of my lunch.'],
      medic:['Bags are under the seats. You’re welcome.']
    },
    tap:{
      engineer:['Intakes open. I’ll keep an eye on the strain gauges.'],
      pilot:['I can feel the pull through the controls. Easy on the trim.'],
      explorer:['Look at that distortion. I’m keeping the raw readings.']
    },
    siphon:{
      engineer:['Intakes open. I’ll watch the heat exchangers.','Keep an eye on the heat. I’m watching the feed.'],
      pilot:['Hold that line. Nice and shallow on the controls.'],
      explorer:['I’m saving a sample of the intake stream.']
    },
    hot:{
      engineer:['Heat’s climbing fast. Ease off before the cutoff.','We’re cooking down here. Watch that temperature.'],
      medic:['It’s getting hot in the suits. Can we back off?'],
      pilot:['Heat’s high. Be ready to pull us clear.']
    }
  };

  // Each pair starts with a specialist (or any hand for an open line).
  // Their crewmate gets the second line only if both are still on watch.
  const conversations={
    mirror:[
      ['pilot','That’s our bridge in the beam. I can see the back of my head.','I saw you turn around in there. You never moved in here.'],
      ['engineer','I pulled the breaker. The screen’s still showing it. How the hell is it still on?','Leave it out. I’m not going back in there to plug it in.'],
      ['medic','Captain, look at me. Your heart stopped on my monitor. Look at me!','You were answering somebody. Who were you talking to?'],
      ['gunner','There’s a face in my sight. Oh God. It’s pressed right up against the glass.','You can come off the gun now. Give me your hand.'],
      ['explorer','Those marks in the beam… that’s my handwriting.','You wrote the same thing on the console. Look down.'],
      ['quartermaster','I can see the hold in that light. There are people in there. I locked it empty.','Don’t go down there alone. Wait for me.'],
      ['tactician','I’ve got a second ship. Same transponder. Same crew. Which one are we?','I watched the other one disappear. I think they saw us too.'],
      ['flight_chief','There’s someone on the launch rail waving at me. They haven’t got a suit on.','Shut the hangar cameras off. Please.'],
      [null,'{other}, close your eyes. Can you still see it?','Yes. I can still see it.'],
      [null,'There’s a hand on the other side of the glass. It’s wearing my ring.','Step back. Don’t touch it.'],
      [null,'I just heard my mother on the intercom. She’s been dead for years.','Whatever it asks you, don’t answer.'],
      [null,'Captain? Please say something. You’re scaring me.','Your lips were moving the whole time. We couldn’t hear a word.']
    ],
    between:[
      ['pilot','I’m watching our destination get smaller. We’re still pointed right at it.','Turn us around. I don’t care where. Just get us out.'],
      ['engineer','The drive cut out. So what’s making the deck shake?','That’s coming from outside. I can feel it through my teeth.'],
      ['medic','Everybody take a breath. On three. One… God, I can’t do it.','Stay on the line. Breathe with me. Just listen.'],
      ['gunner','I can’t get a range. It says that thing starts inside the ship.','Back away from the glass. Slowly.'],
      ['explorer','Watch the stars at the edge. They’re going in. Oh God, they’re going in.','Stop counting them. We’ve got to get out of here.'],
      ['quartermaster','Something just knocked on the outer cargo hatch. Three times.','I heard it too. Don’t knock back.'],
      ['tactician','Our distress call just came back. That’s my voice. I haven’t sent it yet.','Kill the transmitter. I don’t want to hear how it ends.'],
      ['flight_chief','The bay doors are shut. I can see that thing through the doors.','Get off the flight deck. Run.'],
      [null,'There was a star there a second ago. Where did it go?','Captain, please. Pick a star while we still have one.'],
      [null,'My shadow’s pointing right at it. All the lights are off.','Come away from the window.'],
      [null,'The clock stopped when we came in. How long have we been here?','Mine’s still going. It’s going the wrong way.'],
      [null,'{other}, tell me that black spot isn’t getting bigger.','I’m trying to look away. I can’t.']
    ],
    casual:[
      ['pilot','Who moved my seat forward again?','I had to reach the pedals. You fly like you’re in a hammock.'],
      ['engineer','I need my little ratchet back. The one with the blue tape.','Check the galley. We’ve been using it to open the jam.'],
      ['medic','{other}, how much sleep did you get last watch?','Do you want the answer that lets me keep this coffee?'],
      ['gunner','Anyone else keeping score on the range?','You drew a little crown over your name. We noticed.'],
      ['explorer','I found a moon shaped exactly like a potato.','Send me the coordinates. I’ve got a name for it.'],
      ['quartermaster','We left port with twelve spoons. I’ve just counted thirteen.','Write it up as a successful trading run.'],
      ['tactician','{other}, I’ve been thinking about that last chess game.','You can’t requisition another bishop. We’ve been over this.'],
      ['flight_chief','Somebody painted a little sunset on the inside of the bay doors.','Leave it. It’s the only sunrise I get on this shift.'],
      [null,'You still awake over there, {other}?','I was getting a good eight minutes in until you called.'],
      [null,'When we put in next, I’m finding a place with real rain.','Wake me up for that. I miss the smell.'],
      [null,'Half my pay says the galley’s doing noodles again.','Keep your money. I can smell them from here.'],
      [null,'{other}, did you get that recording from home?','Yeah. My kid lost a tooth. Made me watch it three times.'],
      [null,'I’ve got a window seat and a spare cup of tea.','Give me two minutes. Don’t let it float off.'],
      [null,'There’s a sock drifting past my station. Anyone missing one?','What colour? Actually, forget it. Let it go.'],
      [null,'You ever wonder what we look like from down there?','A little light moving across somebody’s sky, I hope.'],
      [null,'Who taught the galley timer to make that noise?','That’s me whistling, {other}.'],
      [null,'{other}, is the coffee meant to taste like this?','You’re supposed to take the filter out first.'],
      [null,'You still owe me five Morrows from last night.','I’m disputing the last hand. You dealt yourself six cards.'],
      [null,'{other}, are we doing birthdays on ship time or local time?','Whichever gets us cake twice.']
    ]
  };
  const anomalies={
    escort2:['Our capacitors are charging something outside the ship. I just disconnected the feed. It’s still drawing power.'],
    escort3:['Check the aft scope. See that? It turns when we turn. It’s transmitting our own callsign.'],
    escort4:['The cargo bay is empty. I’ve checked it twice. Can someone please come down here with me?'],
    ruins:['Those angles are wrong. I’ve traced the same corner six times and I’m still going down.','That pattern runs all the way around the planet. Who could build that?'],
    scar:['Same star out both windows. Please tell me someone else sees it.','Port and starboard are showing the same sky. I need a minute.'],
    dust:['That dust just changed direction with us. Don’t bring any of it inside.','It’s in the shape of the ship. Look at the dust.'],
    echo:['That echo came back before we sent the pulse. I checked twice.','I’ve heard that return before. In my sleep.'],
    lattice:['That grid’s reflecting stars that aren’t there anymore. How old is this thing?'],
    parallax:['Don’t move. Every time I lean forward, those stars get further away.']
  };

  const chances={jump:1,critical:1,hot:1,shieldDown:.85,damage:.78,combat:.4,mining:.4,scan:.45,survey:.45,rockScan:.45};
  const impact={port:'Hit on the port side.',starboard:'Starboard hit.',bow:'Hit on the bow.',stern:'Hit astern.'};
  const duration=5800;
  const onWatch=s=>C.crewAboard(s).filter(m=>m.id&&!C.injured(m)?.serious&&C.ROLES[m.role]);
  const name=m=>m.nick||m.first;
  function message(m,text){
    return {id:m.id,name:name(m),role:C.ROLES[m.role].name,portrait:C.portrait(m),text};
  }
  function reply(s,first){
    if(!first?.reply)return;
    const team=onWatch(s);
    const other=team.find(m=>m.id===first.reply.id);
    if(!other||!team.some(m=>m.id===first.id))return;
    return {...message(other,first.reply.text),event:first.event,uncanny:first.uncanny};
  }
  function channel(roll=Math.random,storageKey){
    let quietUntil=0,lastAt=-Infinity,lastSpeaker;
    const next=new Map(),previewed=new Set();
    const choose=a=>a[Math.floor(roll()*a.length)];
    // Remember templates, not the values substituted into them. Only the
    // pilot's jump counter comes from the server. No calls during combat
    // need a network request. A blocked storage API leaves session memory.
    let heard=new Map();
    if(storageKey)try{heard=new Map(JSON.parse(localStorage.getItem(storageKey)));}catch{}
    function remember(jump,...lines){
      for(const line of lines)if(line)heard.set(line,jump);
      if(storageKey)try{localStorage.setItem(storageKey,JSON.stringify([...heard]));}catch{}
    }
    function conversation(team,key,preview,jump){
      if(!team.length||key==='casual'&&team.length<2&&!preview)return;
      if(!preview&&key==='casual'&&globalThis.FrontierLife&&roll()<.45){
        const chat=FrontierLife.exchange(team,roll);
        if(chat&&!heard.has(chat.line)&&!heard.has(chat.response)){
          remember(jump,chat.line,chat.response);
          const msg=message(chat.a,chat.line);
          msg.reply={id:chat.other.id,text:chat.response};
          return msg;
        }
      }
      const scripts=conversations[key].filter(([role,line])=>
        (!role||team.some(m=>m.role===role))&&(team.length>1||!line.includes('{other}')));
      const history=preview?previewed:heard;
      let pool=scripts.filter(([,line,response])=>!history.has(line)&&!history.has(response));
      if(!pool.length&&preview){
        const last=[...previewed].at(-1);
        previewed.clear();
        pool=scripts.filter(([,line])=>line!==last);
      }
      if(!pool.length)return;
      const [role,line,response]=choose(pool);
      const lead=choose(role?team.filter(m=>m.role===role):team);
      const other=team.length>1?choose(team.filter(m=>m.id!==lead.id)):null;
      if(preview)previewed.add(line);
      else remember(jump,line,other&&response);
      const msg=message(lead,line.replace('{other}',()=>name(other)));
      if(other)msg.reply={id:other.id,text:response.replace('{other}',()=>name(lead))};
      return msg;
    }
    return function pick(s,event,data={},now=performance.now()){
      const key=event==='damage'&&data.critical?'critical':event;
      const urgent=['critical','shieldDown','hot','damage'].includes(key);
      const uncanny=key==='mirror'||key==='between'||!!anomalies[key];
      // The scripted sightings run once at the reveal, even if a routine call
      // just played. Casual exchanges never delay a real flight report.
      if(key!=='mirror'&&key!=='between'&&now<next.get(key))return;
      // A manual preview can play after a recent call, including with one
      // crewmate addressing the pilot. Leave live radio cooldowns intact.
      const preview=key==='casual'&&data.preview;
      if(!uncanny&&!preview){
        if(now-lastAt<(key==='critical'?2800:duration)||(!urgent&&now<quietUntil))return;
        if(key!=='casual'){
          next.set(key,now+9000);
          if(roll()>=(chances[key]??.65))return;
        }
      }
      const team=onWatch(s);
      const jump=s.crewRadio?.jump??0;
      for(const [line,at] of heard)if(!Number.isSafeInteger(at)||jump-at>=20||at>jump)heard.delete(line);
      let msg;
      if(conversations[key]){
        msg=conversation(team,key,preview,jump);
        if(!msg)return;
      }else{
        const linesByRole=key==='rockScan'&&data.material?calls.find:calls[key];
        function fresh(m){
          if(key==='jump')return m.id===data.id&&data.text&&!heard.has(data.text)?[data.text]:[];
          return (anomalies[key]||linesByRole?.[m.role]||[]).filter(line=>!heard.has(line));
        }
        const available=team.filter(m=>fresh(m).length);
        if(!available.length)return;
        const others=available.filter(m=>m.id!==lastSpeaker);
        const speaker=choose(others.length?others:available);
        const line=choose(fresh(speaker));
        remember(jump,line);
        const text=line.replace('{hit}',impact[data.side]||'Hull hit.').replace('{ore}',()=>data.material||'Ore');
        msg=message(speaker,text);
      }
      if(!preview)lastSpeaker=msg.id;
      if(key!=='casual'){
        lastAt=now;
        next.set(key,now+(urgent?30000:60000));
        quietUntil=now+(['combat','mining'].includes(key)?10000:22000+roll()*12000);
      }
      return {...msg,event:key,urgent,uncanny};
    };
  }

  if(!doc)return {channel,reply};
  const toggle=doc.getElementById('crew-voice-toggle');
  const chart=doc.querySelector('#chart .system-column');
  let pick=channel(),preference,enabled=true,active,timeout,sortie;

  let current,freeFlight,pending,quietTicks,afterDialog;
  function clearCard(){
    clearTimeout(timeout);
    active?.remove();active=null;
  }
  function dismiss(){
    clearTimeout(pending);pending=null;
    afterDialog=null;
    clearCard();
  }
  function show(root,msg){
    if(!msg)return;
    dismiss();
    if(msg.event!=='casual')quietTicks=Math.max(quietTicks,msg.uncanny?25:9);
    const card=doc.createElement('aside');
    card.className='crew-call'+(msg.uncanny?' uncanny':msg.urgent?' urgent':'');
    card.dataset.call=msg.event;
    card.setAttribute('role','status');
    card.innerHTML='<img alt="" width="68" height="68"><div><header><strong></strong><small></small>'+
      '<i aria-hidden="true"><b></b><b></b><b></b><b></b><b></b><b></b><b></b></i></header><p></p></div>';
    card.querySelector('img').src=msg.portrait;
    card.querySelector('strong').textContent=msg.name;
    card.querySelector('small').textContent=msg.role;
    card.querySelector('p').textContent=msg.text;
    // Account for wrapping on narrower decks and for the simulator spawn panel.
    const above=root.querySelector(sortie?'.sc-spawn':'.claude-rail');
    if(above){
      const offset=above.getBoundingClientRect().bottom-root.getBoundingClientRect().top+12;
      card.style.top=Math.max(sortie?128:0,offset)+'px';
    }
    root.append(card);
    active=card;
    timeout=setTimeout(clearCard,duration);
  }
  function updateToggle(){
    toggle.setAttribute('aria-pressed',String(enabled));
    toggle.querySelector('span').textContent=enabled?'On':'Off';
    if(!enabled)dismiss();
  }
  function pilot(name){
    const key='frontier.crew-calls.'+name;
    if(preference===key)return;
    preference=key;
    dismiss();pick=channel(Math.random,key+'.history');enabled=true;
    quietTicks=10+Math.floor(Math.random()*10);
    try{enabled=localStorage.getItem(key)!=='0';}catch{}
    updateToggle();
  }
  toggle.addEventListener('click',()=>{
    enabled=!enabled;
    try{localStorage.setItem(preference,enabled?'1':'0');}catch{}
    updateToggle();
  });
  function blocked(root){
    return !enabled||doc.hidden||sortie||doc.getElementById('chart').hidden||
      (root===chart?doc.querySelector('dialog[open]'):!root.open);
  }
  function quiet(s,preview=false){
    return !blocked(chart)&&freeFlight()&&!s.interstice&&!s.battle&&!s.sortie&&!s.scoop&&
      (preview||!s.portDock&&!s.home?.docked&&!s.clanDocked&&!doc.querySelector(':popover-open'));
  }
  function exchange(root,s,event,delay,preview=false){
    const first=pick(s,event,{preview});
    if(!first)return;
    show(root,first);
    if(!first.reply)return;
    pending=setTimeout(()=>{
      pending=null;
      const live=current();
      if(blocked(root)||s.location!==live.location||s.activeShip!==live.activeShip)return;
      if(event==='casual'&&!quiet(live,preview))return;
      show(root,reply(live,first));
    },delay);
  }
  // Start at the actual reveal, independent of drive duration and frame rate.
  // Leave the second voice until the mirror's private clue has faded.
  function encounter(event,root=chart,replyAfter=duration+450){
    if(blocked(root))return;
    dismiss();
    const s=current();
    pending=setTimeout(()=>{
      pending=null;
      const live=current();
      if(blocked(root)||s.location!==live.location||s.activeShip!==live.activeShip)return;
      exchange(root,live,event,replyAfter);
    },event==='between'?1650:650);
  }
  function preview(){
    const s=current();
    if(!enabled)return 'Turn on Crew callouts to test chatter.';
    if(!quiet(s,true))return 'Wait for a quiet moment on the star chart.';
    if(!onWatch(s).length)return 'No crew on duty. Assign a crewmate first.';
    exchange(chart,s,'casual',duration+300,true);
    quietTicks=Math.max(quietTicks,10);
  }
  function listen(readState,isFreeFlight){
    current=readState;
    freeFlight=isFreeFlight;
    // Count only quiet time in the cockpit, never time in a menu or another tab.
    setInterval(()=>{
      const s=current();
      if(active||pending||!quiet(s)||onWatch(s).length<2)return;
      if(--quietTicks>0)return;
      exchange(chart,s,'casual',duration+300);
      quietTicks=28+Math.floor(Math.random()*22);
    },5000);
  }
  function say(s,event,data){
    if(s.interstice||event!=='dock'&&(s.portDock||s.home?.docked||s.clanDocked))return;
    // Docking and local scanner actions can finish under a modal. Listen
    // for the last dialog to close instead of spending a line behind it.
    if(enabled&&!doc.hidden&&!sortie&&['dock','undock','isolated','investigated','data'].includes(event)&&doc.querySelector('dialog[open]')){
      afterDialog={event,data,location:s.location,ship:s.activeShip,until:performance.now()+60000};
      return;
    }
    if(blocked(chart))return;
    show(chart,pick(s,event,data));
  }
  doc.addEventListener('close',()=>{
    if(!afterDialog||doc.querySelector('dialog[open]'))return;
    const saved=afterDialog,live=current();
    afterDialog=null;
    if(saved.ship!==live.activeShip||saved.location!==live.location||saved.until<performance.now())return;
    if(saved.event==='dock'&&!live.portDock&&!live.home?.docked&&!live.clanDocked)return;
    say(live,saved.event,saved.data);
  },true);
  function enter(root,run){
    dismiss();
    const s=run.options.state;
    const sortiePick=run.practice?channel():pick;
    const session={
      say(event,data){
        if(!enabled||doc.hidden||sortie!==session||!s||run.paused||run.mining?.showcase||
           !run.dom.panel.hidden||run.player.hull<=0||run.hail&&run.hail.stage!=='done')return;
        show(root,sortiePick(s,event,data));
      },
      close(){
        if(sortie===session){dismiss();sortie=null;}
      }
    };
    sortie=session;
    return session;
  }
  function hideChart(){if(!sortie)dismiss();}
  function interruptCasual(){
    if(!sortie&&active?.dataset.call==='casual')dismiss();
  }
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)dismiss();});
  return {pilot,say,enter,hideChart,encounter,listen,interruptCasual,preview};
});
