'use strict';
// Private, local flight chatter. The jump log chooses its own speaker on the
// server. Live calls never become commands, party chat or log notifications.
(function(factory){
  if(typeof module==='object')module.exports=factory;
  else globalThis.CrewComms=factory(FrontierCrew,document);
})(function(C,doc){
  const calls={
    survey:{
      explorer:['I’ll filter out our drive noise. Watch the trace.','Give me a clean pass and I can separate those peaks.'],
      tactician:['Listening on the return band. Take it slow.'],
      pilot:['I’ll keep us steady while you take the reading.']
    },
    scan:{
      explorer:['There’s a lot hiding in that light. Let’s see what we can pull out.','I’ve got the spectrum up. Take the peaks one at a time.'],
      tactician:['I’ll check the weak returns. You work the main band.'],
      engineer:['I’ll keep the pumps quiet for your scan.']
    },
    mapped:{
      explorer:['Got it. I’m filing the raw spectrum with the chart.','That’s the last return. I’ll mark the chart.'],
      tactician:['Sweep complete. I’ll check it against our approach.'],
      pilot:['Scan’s in. Where to next?']
    },
    faint:{
      explorer:['There. Just under the noise. Can you isolate it?','I’m recording this one. Let’s see if it repeats.'],
      tactician:['Keep us passive. I want to hear it before it hears us.']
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
  function channel(roll=Math.random){
    let quietUntil=0,lastAt=-Infinity,lastSpeaker;
    const next=new Map(),recent=[],played=new Map();
    const choose=a=>a[Math.floor(roll()*a.length)];
    function fresh(lines){
      const unused=lines.filter(line=>!recent.includes(line));
      const line=choose(unused.length?unused:lines);
      recent.unshift(line);recent.length=Math.min(8,recent.length);
      return line;
    }
    function conversation(team,key,preview){
      if(!team.length||key==='casual'&&team.length<2&&!preview)return;
      if(key==='casual'&&globalThis.FrontierLife&&roll()<.45){
        const chat=FrontierLife.exchange(team,roll);
        if(chat&&!recent.includes(chat.line)){
          const msg=message(chat.a,fresh([chat.line]));
          msg.reply={id:chat.other.id,text:chat.response};
          return msg;
        }
      }
      const scripts=conversations[key].filter(([role,line])=>
        (!role||team.some(m=>m.role===role))&&(team.length>1||!line.includes('{other}')));
      // Cycle through eligible exchanges in each scene before repeating one.
      const history=played.get(key)||[];
      let pool=scripts.filter(item=>!history.includes(item));
      if(!pool.length){
        pool=scripts.length>1?scripts.filter(item=>item!==history.at(-1)):scripts;
        history.length=0;
      }
      const choice=choose(pool);
      history.push(choice);
      played.set(key,history);
      const [role,line,response]=choice;
      const lead=choose(role?team.filter(m=>m.role===role):team);
      const other=team.length>1?choose(team.filter(m=>m.id!==lead.id)):null;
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
      let msg;
      if(conversations[key]){
        msg=conversation(team,key,preview);
        if(!msg)return;
      }else{
        const linesByRole=key==='rockScan'&&data.material?calls.find:calls[key];
        const available=team.filter(m=>key==='jump'?m.id===data.id&&data.text:uncanny||linesByRole?.[m.role]);
        if(!available.length)return;
        const others=available.filter(m=>m.id!==lastSpeaker);
        const speaker=choose(others.length?others:available);
        const line=key==='jump'?data.text:fresh(anomalies[key]||linesByRole[speaker.role]);
        const text=line.replace('{hit}',impact[data.side]||'Hull hit.').replace('{ore}',()=>data.material||'Ore');
        msg=message(speaker,text);
      }
      lastSpeaker=msg.id;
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

  let current,freeFlight,pending,quietTicks;
  function clearCard(){
    clearTimeout(timeout);
    active?.remove();active=null;
  }
  function dismiss(){
    clearTimeout(pending);pending=null;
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
    dismiss();pick=channel();enabled=true;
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
    if(blocked(chart)||s.interstice||s.portDock||s.home?.docked||s.clanDocked)return;
    show(chart,pick(s,event,data));
  }
  function enter(root,run){
    dismiss();
    const s=run.options.state;
    const session={
      say(event,data){
        if(!enabled||doc.hidden||sortie!==session||!s||run.paused||run.mining?.showcase||
           !run.dom.panel.hidden||run.player.hull<=0||run.hail&&run.hail.stage!=='done')return;
        show(root,pick(s,event,data));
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
