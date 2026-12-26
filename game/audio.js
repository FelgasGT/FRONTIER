'use strict';

const FlightAudio = (() => {
  const preference = 'frontier.audio.enabled';
  const cabinPreference = 'frontier.audio.cabin';
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  let enabled = true, cabinEnabled = false;
  const buses={};
  let context, output, noiseBuffer, pulsarSource, cabin, cabinTrack;
  let blackHoleTrack, blackHolePlayback, skimTrack, skimPlayback;
  let nextTuningCue = 0;
  const spaceReturns=new WeakMap();
  try {
    enabled = localStorage.getItem(preference) !== 'false';
    cabinEnabled = localStorage.getItem(cabinPreference) === 'true';
  } catch {}

  function unlock() {
    if ((!enabled && !cabinEnabled) || !Audio) return;
    try {
      if (!context) {
        context = new Audio();
        for(const id of ['ui','world','engine']){
          const node=buses[id]=context.createGain();
          node.gain.value=enabled?.38:0;
          node.connect(FlightMix.channel(context,id));
        }
        output=buses.ui;
      }
      if (context.state === 'suspended') context.resume().catch(() => {});
      if (cabinEnabled && !document.hidden) startCabin();
    } catch {}
  }

  function toggle() {
    enabled = !enabled;
    try { localStorage.setItem(preference, String(enabled)); } catch {}
    if (enabled) unlock();
    for(const node of Object.values(buses))node.gain.setTargetAtTime(enabled ? .38 : 0, context.currentTime, .015);
    if (enabled) play('lock');
  }

  function startCabin() {
    if (cabin) return;
    const time = context.currentTime;
    const bus = context.createGain();
    bus.gain.setValueAtTime(0,time);
    bus.gain.linearRampToValueAtTime(.42,time+1.25);
    bus.connect(FlightMix.channel(context,'cabin'));

    const playback = {bus,sources:[]};
    cabin = playback;
    loadCabinTrack().then(buffer => {
      if (cabin !== playback) return;
      const source = context.createBufferSource();
      const level = context.createGain();
      level.gain.value = .35;
      source.buffer = buffer;
      source.loop = true;
      source.connect(level).connect(bus);
      source.start();
      playback.sources.push(source);
    }).catch(() => {
      if (cabin === playback) startSyntheticCabin(playback);
    });
  }

  function loadCabinTrack() {
    cabinTrack ??= fetch('./cabin-ambience.wav').then(response=>{
      if (!response.ok) throw Error('Cabin loop unavailable');
      return response.arrayBuffer();
    }).then(data=>context.decodeAudioData(data)).then(buffer=>{
      const overlap = Math.min(Math.round(buffer.sampleRate*.25),Math.floor(buffer.length/4));
      const length = buffer.length-overlap;
      const loop = context.createBuffer(buffer.numberOfChannels,length,buffer.sampleRate);
      for (let channel=0;channel<buffer.numberOfChannels;channel++) {
        const input = buffer.getChannelData(channel), output = loop.getChannelData(channel);
        output.set(input.subarray(0,length));
        for (let index=0;index<overlap;index++) {
          const weight = .5-.5*Math.cos(Math.PI*index/overlap);
          output[index] = input[length+index]*(1-weight)+input[index]*weight;
        }
      }
      return loop;
    }).catch(error=>{ cabinTrack=null; throw error; });
    return cabinTrack;
  }

  function startSyntheticCabin(playback) {
    const {bus,sources} = playback;
    const time = context.currentTime;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    const airLevel = context.createGain();
    airLevel.gain.value = .10;
    filter.connect(airLevel).connect(bus);
    const air = context.createBufferSource();
    air.buffer = context.createBuffer(1,context.sampleRate*5,context.sampleRate);
    const samples = air.buffer.getChannelData(0);
    for (let frame=0; frame<samples.length; frame++) samples[frame] = Math.random()*2-1;
    air.loop = true;
    air.connect(filter);

    const engine = context.createGain();
    engine.gain.value = .72;
    engine.connect(bus);
    const hum = [[47,.057,'sine'],[94,.018,'sine'],[138,.017,'triangle'],[187,.006,'sine']].map(([hz,level,wave]) => {
      const motor = context.createOscillator(), gain = context.createGain();
      motor.type = wave;
      motor.frequency.value = hz;
      gain.gain.value = level;
      motor.connect(gain).connect(engine);
      return motor;
    });
    const cycle = context.createOscillator(), vibration = context.createGain();
    cycle.frequency.value = 2.45;
    vibration.gain.value = .24;
    cycle.connect(vibration).connect(engine.gain);
    sources.push(air,...hum,cycle);
    for (const source of sources) source.start(time);
  }

  function stopCabin() {
    if (!cabin) return;
    const {bus,sources} = cabin;
    cabin = null;
    const time = context.currentTime;
    if (typeof bus.gain.cancelAndHoldAtTime === 'function') bus.gain.cancelAndHoldAtTime(time);
    else bus.gain.cancelScheduledValues(time);
    bus.gain.setTargetAtTime(0,time,.045);
    for (const source of sources) {
      source.onended=()=>source.disconnect();
      source.stop(time+.24);
    }
    if (sources.length) sources[0].addEventListener('ended',()=>bus.disconnect(),{once:true});
    else bus.disconnect();
  }

  function toggleCabin() {
    cabinEnabled = !cabinEnabled;
    try { localStorage.setItem(cabinPreference,String(cabinEnabled)); } catch {}
    if (cabinEnabled) unlock();
    else stopCabin();
  }

  document.addEventListener('visibilitychange',() => {
    if (document.hidden) stopCabin();
    else if (cabinEnabled && context) unlock();
  });

  function envelope(source, start, duration, level, attack, destination = output) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    source.connect(gain).connect(destination);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(start);
    source.stop(start + duration);
  }

  function tone(start, duration, from, to, level, wave = 'sine', attack = .018, destination=output) {
    const source = context.createOscillator();
    source.type = wave;
    source.frequency.setValueAtTime(from, start);
    source.frequency.exponentialRampToValueAtTime(to, start + duration);
    envelope(source, start, duration, level, attack, destination);
  }

  function makeNoise(){
    const buffer=context.createBuffer(1,context.sampleRate,context.sampleRate);
    const samples=buffer.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    return buffer;
  }

  function rumble(start, duration, cutoff, level) {
    if(!noiseBuffer)noiseBuffer=makeNoise();
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, start);
    filter.frequency.exponentialRampToValueAtTime(70, start + duration);
    filter.connect(output);
    envelope(source, start, duration, level, .09, filter);
    source.addEventListener('ended', () => filter.disconnect(), { once: true });
  }

  function mirrorWhisper(start){
    const length=context.sampleRate;
    const buffer=context.createBuffer(1,length,context.sampleRate);
    const samples=buffer.getChannelData(0);
    for(let i=0;i<length;i++)samples[i]=Math.random()*2-1;
    for(const [offset,duration,low,high,volume,position] of [
      [.10,.69,1300,740,.18,-.56],[.58,.81,820,1560,.14,.40],
      [1.27,.62,1910,840,.14,-.27],[1.75,1.12,1000,460,.12,.08]
    ]){
      const on=start+offset;
      const source=context.createBufferSource();
      source.buffer=buffer;source.loop=true;
      const formant=context.createBiquadFilter();
      formant.type='bandpass';formant.Q.value=1.35;
      formant.frequency.setValueAtTime(low,on);
      formant.frequency.exponentialRampToValueAtTime(high,on+duration);
      const pan=context.createStereoPanner?.();
      if(pan){
        pan.pan.setValueAtTime(position,on);
        pan.pan.linearRampToValueAtTime(position*.20,on+duration);
        formant.connect(pan).connect(output);
      }else formant.connect(output);
      envelope(source,on,duration,volume,.17,formant);
      source.addEventListener('ended',()=>{formant.disconnect();pan?.disconnect();},{once:true});
    }
  }

  // Multi-stage pitch and gain curves for the drive and the survey transducer.
  function voice(bus,start,duration,pitches,levels,pan=0,wave='sine'){
    const source=context.createOscillator(),gain=context.createGain();
    source.type=wave;
    source.frequency.setValueAtTime(pitches[0][1],start);
    for(const [at,hz] of pitches.slice(1))source.frequency.exponentialRampToValueAtTime(hz,start+duration*at);
    gain.gain.setValueAtTime(0,start);
    for(const [at,value] of levels.slice(1))gain.gain.linearRampToValueAtTime(value,start+duration*at);
    const stereo=context.createStereoPanner();
    stereo.pan.value=pan;
    source.connect(gain).connect(stereo).connect(bus);
    source.onended=()=>{source.disconnect();gain.disconnect();stereo.disconnect();};
    source.start(start);source.stop(start+duration);
  }

  function air(start,duration,from,to,level,crest,bus=output){
    if(!noiseBuffer)noiseBuffer=makeNoise();
    const src=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
    src.buffer=noiseBuffer;src.loop=true;
    filter.type='bandpass';filter.Q.value=.82;
    filter.frequency.setValueAtTime(from,start);
    filter.frequency.exponentialRampToValueAtTime(to,start+duration);
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(level,start+duration*crest);
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
    src.connect(filter).connect(gain).connect(bus);
    src.onended=()=>{src.disconnect();filter.disconnect();gain.disconnect();};
    src.start(start);src.stop(start+duration);
  }

  // A continuous pressure swell. Unequal playback rates keep the two sides of
  // the noise bed from repeating in step on long crossings.
  function driveWash(time,d,from,to,level,bus=output){
    if(!noiseBuffer)noiseBuffer=makeNoise();
    for(const side of [-1,1]){
      const src=context.createBufferSource(),filter=context.createBiquadFilter();
      const gain=context.createGain(),pan=context.createStereoPanner();
      src.buffer=noiseBuffer;src.loop=true;
      src.playbackRate.setValueAtTime(.8+side*.17,time);
      src.playbackRate.linearRampToValueAtTime(.94+side*.12,time+d);
      filter.type='lowpass';
      filter.frequency.setValueAtTime(from,time);
      filter.frequency.exponentialRampToValueAtTime(to,time+d);
      gain.gain.setValueAtTime(0,time);
      gain.gain.linearRampToValueAtTime(level,time+Math.min(.38,d*.28));
      gain.gain.linearRampToValueAtTime(level*.84,time+d*.8);
      gain.gain.linearRampToValueAtTime(0,time+d);
      pan.pan.value=side*.77;
      src.connect(filter).connect(gain).connect(pan).connect(bus);
      src.onended=()=>{src.disconnect();filter.disconnect();gain.disconnect();pan.disconnect();};
      src.start(time);src.stop(time+d);
    }
  }

  function chargeDrive(time,duration){
    const d=Math.max(.35,duration);
    voice(output,time,d,[[0,31],[.68,44],[1,60]],[[0,0],[.27,.14],[.9,.33],[1,0]]);
    for(const side of [-1,1]){
      voice(output,time,d,[[0,64+side*2],[.7,91+side],[1,120]],
        [[0,0],[.36,.038],[.92,.1],[1,0]],side*.66,'triangle');
    }
    driveWash(time,d,85,320,.94);
    air(time,d,110,560,.43,.89);
  }

  function warpPass(time,d){
    const bus=output;
    driveWash(time,d,340,145,1.12);
    voice(bus,time,d,[[0,48],[.38,44],[.82,46],[1,39]],
      [[0,0],[.16,.19],[.62,.16],[.88,.18],[1,0]]);
    for(const side of [-1,1]){
      voice(bus,time,d,[[0,96+side],[.5,87+side*1.6],[1,78+side]],
        [[0,0],[.17,.067],[.76,.062],[1,0]],side*.6,'triangle');
    }
    const arrival=time+d;
    air(arrival-.28,1.04,265,80,.72,.27);
    voice(bus,arrival,.92,[[0,68],[.2,49],[1,32]],[[0,0],[.045,.33],[.38,.13],[1,0]]);
  }

  function breakThrough(time){
    const bus=spaceBus();
    voice(bus,time,1.65,[[0,94],[.06,54],[.28,41],[1,32]],
      [[0,0],[.014,.64],[.18,.4],[.58,.12],[1,0]]);
    for(const side of [-1,1]){
      voice(bus,time,1.45,[[0,164],[.12,102+side*3],[1,68+side]],
        [[0,0],[.02,.16],[.32,.087],[1,0]],side*.73,'triangle');
    }
    air(time,.53,680,150,.7,.07);
    air(time,2,340,62,1.08,.085,bus);
    rumble(time,.97,280,.95);
  }

  function spaceBus(){
    // Each wet return follows its own mixer slider, regardless of cue order.
    if(!spaceReturns.has(output)){
      const surveyHonkBus=context.createGain();
      spaceReturns.set(output,surveyHonkBus);
      const dry=context.createGain(),wet=context.createGain(),reverb=context.createConvolver();
      const length=Math.round(context.sampleRate*4.8);
      const impulse=context.createBuffer(2,length,context.sampleRate);
      for(let channel=0;channel<impulse.numberOfChannels;channel++){
        const samples=impulse.getChannelData(channel);
        const first=Math.round(context.sampleRate*(.056+.017*channel));
        let low=0;
        for(let i=first;i<length;i++){
          low=.88*low+.12*(Math.random()*2-1);
          const elapsed=(i-first)/context.sampleRate;
          samples[i]=low*Math.min(1,elapsed/.12)*Math.exp(-elapsed*.97);
        }
        for(const [delay,gain] of [[.095,.34],[.17,.25],[.26,.19],[.41,.10]]){
          samples[Math.round(context.sampleRate*(delay+.01*channel))]+=gain;
        }
      }
      reverb.buffer=impulse;
      dry.gain.value=.78;
      wet.gain.value=.88;
      surveyHonkBus.connect(dry).connect(output);
      surveyHonkBus.connect(reverb).connect(wet).connect(output);
    }
    return spaceReturns.get(output);
  }

  function surveyHonk(time){
    const bus=spaceBus();
    // A resonant chord opens quickly, holds, then bends down into the stereo tail.
    for(const [ratio,level,pan,delay] of [[1,.42,0,0],[1.5,.20,-.26,.032],[2,.14,.32,.054],
      [2.007,.086,-.55,.069],[3,.066,.45,.085],[4.01,.04,-.35,.04],[6,.018,.23,.015]]){
      const f=55*ratio, d=3.26/Math.pow(ratio,.44);
      voice(bus,time+delay,d,[[0,f*1.24],[.085,f*1.02],[.26,f],[.65,f*.968],[1,f*.74]],
        [[0,0],[.052,level*.84],[.14,level],[.31,level*.69],[.63,level*.2],[1,0]],pan);
    }
    air(time,1.4,650,95,.29,.135,bus);
    tone(time+.095,1.9,662,652,.039,'sine',.065,bus);
    tone(time+.73,2.85,330,322,.039,'sine',.085,bus);
    rumble(time,.85,138,.44);
  }

  function play(cue, coherence = 0) {
    if (!enabled || context?.state !== 'running') return;
    const time = context.currentTime;
    // Nodes connect synchronously when scheduled. Restore the default for subsequent cues.
    const previous=output;
    output=['lift-power','lift-ready','landing-lock','jump-charge','jump-burst'].includes(cue)?buses.engine:
      ['cloud-thunder','distant-cloud-thunder','mirror-whisper'].includes(cue)?buses.world:buses.ui;
    try{switch (cue) {
      case 'landing-lock':
        air(time+.12,.83,2900,390,.18,.13);
        tone(time+.23,.5,82,35,.28,'triangle',.012);
        rumble(time,.76,185,.46);
        tone(time,.46,116,34,.34);
        for(const t of [time+.07,time+.24]){
          rumble(t,.13,1350,.23);
          tone(t,.13,320,75,.12,'triangle',.003);
        }
        tone(time+.34,.24,490,490,.07);
        tone(time+.46,.48,735,735,.06);
        break;
      case 'lift-power':
        air(time+.08,.55,350,1950,.11,.08);
        tone(time+.18,.22,249,105,.17,'triangle');
        rumble(time,3,200,.29);
        tone(time,3.2,32,115,.26,'sine',1.8);
        tone(time,3,90,620,.07,'triangle',2.2);
        for(let i=0;i<3;i++)tone(time+i,.18,380+i*70,380+i*70,.08);
        break;
      case 'lift-ready':
        tone(time,.52,760,820,.09);
        rumble(time,.85,360,.32);
        break;
      case 'mirror-whisper':
        mirrorWhisper(time);
        break;
      case 'jump-charge':
        chargeDrive(time,coherence);
        break;
      case 'jump-burst':
        breakThrough(time);
        if(coherence>0)warpPass(time,coherence);
        break;
      case 'tune':
        if (time < nextTuningCue) return;
        nextTuningCue = time + .1;
        tone(time, .09, 160 + coherence * 5, 120 + coherence * 5, .067);
        break;
      case 'distant-cloud-thunder':
        rumble(time,.88,255,.075);
        break;
      case 'cloud-thunder':
        rumble(time,1.12,630,.42);
        rumble(time,.20,2480,.17);
        tone(time+.035,.84,62,25,.19,'triangle',.015);
        break;
      case 'survey-honk':
        surveyHonk(time);
        break;
      case 'lock':
        tone(time, .15, 450, 480, .16, 'triangle');
        tone(time + .09, .27, 680, 720, .13);
        break;
      case 'contact':
        tone(time, .23, 330, 390, .14, 'triangle');
        tone(time + .13, .33, 490, 530, .13);
        tone(time + .25, .39, 730, 780, .105);
        break;
      case 'salvage':
        rumble(time, .26, 370, .22);
        tone(time + .065, .24, 275, 123, .16, 'triangle');
        break;
      case 'nav-monitor-up':
      case 'nav-monitor-down': {
        const rising=cue==='nav-monitor-up';
        air(time,.37,rising?680:1470,rising?1600:430,.09,.08);
        tone(time+.32,.1,330,95,.09,'triangle',.004);
        tone(time,.37,rising?110:170,rising?172:95,.048,'triangle',.04);
        rumble(time,.24,310,.052);
        tone(time+.31,.075,124,80,.035,'triangle');
        break;
      }
      case 'service':
        tone(time, .24, 145, 210, .16, 'triangle');
        tone(time + .09, .24, 315, 350, .10);
        break;
      case 'miss':
        tone(time, .17, 205, 124, .10, 'triangle');
        break;
    }}finally{output=previous}
  }

  function stopSkim() {
    const playback=skimPlayback;
    skimPlayback=null;
    if(!playback?.source)return;
    const {source,gain}=playback;
    const now=context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0,now,.14);
    source.stop(now+.58);
  }

  function listenSkim() {
    if(!enabled||document.hidden||skimPlayback)return;
    unlock();
    if(!context||!output)return;
    const playback={source:null};
    skimPlayback=playback;
    skimTrack??=fetch('./skim-wind-loop-v2.wav').then(response=>{
      if(!response.ok)throw Error('Skimming audio unavailable');
      return response.arrayBuffer();
    }).then(data=>context.decodeAudioData(data)).catch(error=>{
      skimTrack=null;
      throw error;
    });
    skimTrack.then(buffer=>{
      if(skimPlayback!==playback||!enabled)return;
      const source=context.createBufferSource(),gain=context.createGain();
      const now=context.currentTime;
      gain.gain.setValueAtTime(0,now);
      gain.gain.linearRampToValueAtTime(.72,now+.68);
      source.buffer=buffer;
      source.loop=true;
      source.connect(gain).connect(buses.world);
      source.onended=()=>{source.disconnect();gain.disconnect();};
      playback.source=source;
      playback.gain=gain;
      source.start();
    }).catch(()=>{
      if(skimPlayback===playback)skimPlayback=null;
    });
  }

  function makeBlackHoleLoop(recording) {
    // The supplied recording fades almost to silence after 30 seconds.
    const end=Math.min(recording.length,Math.round(recording.sampleRate*30.18));
    const overlap=Math.min(Math.round(recording.sampleRate*1.6),Math.floor(end/3));
    const length=end-overlap;
    const loop=context.createBuffer(recording.numberOfChannels,length,recording.sampleRate);
    for(let channel=0;channel<recording.numberOfChannels;channel++){
      const input=recording.getChannelData(channel),output=loop.getChannelData(channel);
      output.set(input.subarray(overlap,length));
      for(let i=0;i<overlap;i++){
        const angle=i/(overlap-1)*Math.PI/2;
        output[length-overlap+i]=input[length+i]*Math.cos(angle)+input[i]*Math.sin(angle);
      }
    }
    return loop;
  }

  function stopBlackHole() {
    const playback=blackHolePlayback;
    blackHolePlayback=null;
    if(!playback?.source)return;
    const now=context.currentTime;
    playback.gain.gain.cancelScheduledValues(now);
    playback.gain.gain.setTargetAtTime(0,now,.035);
    playback.source.stop(now+.18);
  }

  function listenBlackHole() {
    if(!enabled)return false;
    unlock();
    if(!context||!output)return false;
    stopBlackHole();
    const playback={source:null};
    blackHolePlayback=playback;
    blackHoleTrack??=fetch('./black-hole.wav').then(response=>{
      if(!response.ok)throw Error('Black hole audio unavailable');
      return response.arrayBuffer();
    }).then(data=>context.decodeAudioData(data)).then(makeBlackHoleLoop).catch(error=>{
      blackHoleTrack=null;
      throw error;
    });
    blackHoleTrack.then(buffer=>{
      if(blackHolePlayback!==playback||!enabled)return;
      const source=context.createBufferSource(),gain=context.createGain();
      const now=context.currentTime;
      gain.gain.setValueAtTime(0,now);
      gain.gain.linearRampToValueAtTime(.35,now+.20);
      source.buffer=buffer;
      source.loop=true;
      source.connect(gain).connect(buses.world);
      source.onended=()=>{source.disconnect();gain.disconnect();};
      playback.source=source;
      playback.gain=gain;
      source.start(now,1.2);
    }).catch(()=>{
      if(blackHolePlayback===playback)blackHolePlayback=null;
    });
    return true;
  }

  function stopPulsar() {
    if (!pulsarSource) return;
    const source = pulsarSource;
    pulsarSource = null;
    source.stop();
    source.disconnect();
  }

  function listenPulsar(periodMs, elapsed, volume = 1) {
    if (!enabled || !Number.isFinite(periodMs) || periodMs <= 0) return false;
    unlock();
    if (!context || !output) return false;
    stopPulsar();
    const period = periodMs / 1000;
    const frames = Math.max(2,Math.round(period * context.sampleRate));
    const buffer = context.createBuffer(1,frames,context.sampleRate);
    const data = buffer.getChannelData(0);
    const pulseLength = Math.min(.28,period*.81);
    const strike = Math.min(.004,pulseLength*.14);
    for (let frame=0; frame<frames; frame++) {
      const t = frame*period/frames;
      if (t >= pulseLength) break;
      const progress = t/pulseLength;
      const attack = Math.min(1,t/strike);
      const tail = Math.pow(1-progress,1.3);
      const body = Math.sin(2*Math.PI*62*t)*.69*Math.exp(-progress*3.2);
      const ring = Math.sin(2*Math.PI*157*t)*.26*Math.exp(-progress*5.2);
      const bite = (Math.random()*2-1)*.23*Math.exp(-t/(strike*1.1));
      data[frame] = (body+ring+bite)*attack*tail*.42*volume;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = buffer.duration/period;
    source.connect(buses.world);
    const phase = ((elapsed%period)+period)%period;
    source.start(0,phase*buffer.duration/period);
    pulsarSource = source;
    return true;
  }

  // Six recorded five-second channels share one lazily decoded World bus asset.
  let radioBuffer,radioLoad,radioSource,radioGain,radioClip=-1;
  function receiver(clip=-1,level=0){
    if(!enabled||document.hidden||!context)clip=-1;
    if(radioClip!==clip&&radioSource){
      radioGain.gain.setTargetAtTime(0,context.currentTime,.025);
      radioSource.stop(context.currentTime+.14);
      radioSource=null;
    }
    radioClip=clip;
    if(clip<0)return;
    if(!radioBuffer){
      radioLoad??=fetch('receiver-bank.wav').then(r=>r.arrayBuffer()).then(b=>context.decodeAudioData(b))
        .then(b=>{radioBuffer=b;}).catch(()=>{radioLoad=null;radioClip=-1;});
      return;
    }
    if(!radioSource){
      const a=radioSource=context.createBufferSource();
      radioGain=context.createGain();
      radioGain.gain.value=0;
      a.buffer=radioBuffer;
      a.loop=true;
      a.loopStart=clip*5+.05;
      a.loopEnd=a.loopStart+4.9;
      a.connect(radioGain).connect(buses.world);
      a.start(0,a.loopStart);
    }
    radioGain.gain.setTargetAtTime(Math.min(1,level)*[.9,.26,.75,.9,.95,.8][clip],context.currentTime,.055);
  }
  return { receiver, unlock, toggle, play, listenSkim, stopSkim, listenPulsar, stopPulsar, listenBlackHole, stopBlackHole, toggleCabin, get cabinEnabled() { return cabinEnabled; }, get enabled() { return enabled; }, supported: Boolean(Audio) };
})();
