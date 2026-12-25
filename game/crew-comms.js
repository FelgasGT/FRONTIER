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

  const chances={jump:1,critical:1,hot:1,shieldDown:.85,damage:.78,combat:.4,mining:.4,scan:.45,survey:.45,rockScan:.45};
  const impact={port:'Hit on the port side.',starboard:'Starboard hit.',bow:'Hit on the bow.',stern:'Hit astern.'};
  const duration=5800;
  function channel(roll=Math.random){
    let quietUntil=0,lastAt=-Infinity,lastSpeaker;
    const next=new Map(),recent=[];
    return function pick(s,event,data={},now=performance.now()){
      const key=event==='damage'&&data.critical?'critical':event;
      const urgent=['critical','shieldDown','hot','damage'].includes(key);
      if(now<next.get(key)||now-lastAt<(key==='critical'?2800:duration)||(!urgent&&now<quietUntil))return;
      // Roll once per opportunity, never once per particle, frame or round.
      const linesByRole=key==='rockScan'&&data.material?calls.find:calls[key];
      next.set(key,now+9000);
      if(roll()>=(chances[key]??.65))return;
      const team=C.crewAboard(s).filter(m=>m.id&&!C.injured(m)?.serious&&C.ROLES[m.role]&&
        (key==='jump'?m.id===data.id&&data.text:linesByRole?.[m.role]));
      if(!team.length)return;
      const choose=a=>a[Math.floor(roll()*a.length)];
      const others=team.filter(m=>m.id!==lastSpeaker);
      const speaker=choose(others.length?others:team);
      const lines=key==='jump'?[data.text]:linesByRole[speaker.role];
      const fresh=lines.filter(line=>!recent.includes(line));
      const line=choose(fresh.length?fresh:lines);
      const text=line.replace('{hit}',impact[data.side]||'Hull hit.').replace('{ore}',()=>data.material||'Ore');
      recent.unshift(line);recent.length=Math.min(8,recent.length);
      lastSpeaker=speaker.id;lastAt=now;
      next.set(key,now+(urgent?30000:60000));
      quietUntil=now+(['combat','mining'].includes(key)?10000:22000+roll()*12000);
      return {id:speaker.id,name:speaker.nick||speaker.first,role:C.ROLES[speaker.role].name,portrait:C.portrait(speaker),text,urgent};
    };
  }

  if(!doc)return {channel};
  const toggle=doc.getElementById('crew-voice-toggle');
  const chart=doc.querySelector('#chart .system-column');
  let pick=channel(),preference,enabled=true,active,timeout,sortie;

  function dismiss(){
    clearTimeout(timeout);
    active?.remove();active=null;
  }
  function show(root,msg){
    if(!msg)return;
    dismiss();
    const card=doc.createElement('aside');
    card.className='crew-call'+(msg.urgent?' urgent':'');
    card.setAttribute('role','status');
    card.innerHTML='<img alt="" width="68" height="68"><div><header><strong></strong><small></small>'+
      '<i aria-hidden="true"><b></b><b></b><b></b><b></b><b></b><b></b><b></b></i></header><p></p></div>';
    card.querySelector('img').src=msg.portrait;
    card.querySelector('strong').textContent=msg.name;
    card.querySelector('small').textContent=msg.role;
    card.querySelector('p').textContent=msg.text;
    // Account for wrapping on narrower decks and for the simulator spawn panel.
    const above=root.querySelector(root===chart?'.claude-rail':'.sc-spawn');
    if(above){
      const offset=above.getBoundingClientRect().bottom-root.getBoundingClientRect().top+12;
      card.style.top=Math.max(root===chart?0:128,offset)+'px';
    }
    root.append(card);
    active=card;
    timeout=setTimeout(dismiss,duration);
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
    try{enabled=localStorage.getItem(key)!=='0';}catch{}
    updateToggle();
  }
  toggle.addEventListener('click',()=>{
    enabled=!enabled;
    try{localStorage.setItem(preference,enabled?'1':'0');}catch{}
    updateToggle();
  });
  function say(s,event,data){
    if(!enabled||doc.hidden||sortie||s.interstice||s.portDock||s.home?.docked||s.clanDocked||
       doc.getElementById('chart').hidden||doc.querySelector('dialog[open],.orbital-photo'))return;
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
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)dismiss();});
  return {pilot,say,enter,hideChart};
});
