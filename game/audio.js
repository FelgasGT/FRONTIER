'use strict';

const FlightAudio = (() => {
  const preference = 'frontier.audio.enabled';
  const cabinPreference = 'frontier.audio.cabin';
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  let enabled = true, cabinEnabled = false;
  let context, output, noiseBuffer, pulsarSource, cabin, cabinTrack;
  let blackHoleTrack, blackHolePlayback, skimTrack, skimPlayback;
  let nextTuningCue = 0, surveyHonkBus;
  try {
    enabled = localStorage.getItem(preference) !== 'false';
    cabinEnabled = localStorage.getItem(cabinPreference) === 'true';
  } catch {}

  function unlock() {
    if ((!enabled && !cabinEnabled) || !Audio) return;
    try {
      if (!context) {
        context = new Audio();
        output = context.createGain();
        output.gain.value = enabled ? .38 : 0;
        output.connect(context.destination);
      }
      if (context.state === 'suspended') context.resume().catch(() => {});
      if (cabinEnabled && !document.hidden) startCabin();
    } catch {}
  }

  function toggle() {
    enabled = !enabled;
    try { localStorage.setItem(preference, String(enabled)); } catch {}
    if (enabled) unlock();
    if (output) output.gain.setTargetAtTime(enabled ? .38 : 0, context.currentTime, .015);
    if (enabled) play('lock');
  }

  function startCabin() {
    if (cabin) return;
    const time = context.currentTime;
    const bus = context.createGain();
    bus.gain.setValueAtTime(0,time);
    bus.gain.linearRampToValueAtTime(.42,time+1.25);
    bus.connect(context.destination);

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

  function rumble(start, duration, cutoff, level) {
    if (!noiseBuffer) {
      noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const samples = noiseBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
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

  function surveyHonk(time){
    if(!surveyHonkBus){
      surveyHonkBus=context.createGain();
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
    tone(time,2.7,51,25,.53,'sine',.17,surveyHonkBus);
    tone(time+.045,2.42,94,37,.34,'triangle',.20,surveyHonkBus);
    tone(time+.10,2.15,128,49,.16,'triangle',.26,surveyHonkBus);
    tone(time+.36,2.6,46,24,.24,'sine',.30,surveyHonkBus);
    rumble(time,.92,133,.18);
  }

  function play(cue, coherence = 0) {
    if (!enabled || context?.state !== 'running') return;
    const time = context.currentTime;
    switch (cue) {
      case 'mirror-whisper':
        mirrorWhisper(time);
        break;
      case 'jump-charge': {
        const duration = coherence;
        tone(time, duration, 45, 220, .36, 'triangle', duration * .7);
        tone(time + duration * .16, duration * .84, 74, 390, .22, 'sawtooth', duration * .58);
        break;
      }
      case 'jump-burst':
        rumble(time, .74, 1100, .52);
        tone(time, .32, 63, 31, .23, 'sine', .014);
        tone(time, .48, 170, 36, .51, 'triangle', .025);
        tone(time + .13, .52, 94, 37, .31, 'sine', .032);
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
    }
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
      source.connect(gain).connect(output);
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
      source.connect(gain).connect(output);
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
    source.connect(output);
    const phase = ((elapsed%period)+period)%period;
    source.start(0,phase*buffer.duration/period);
    pulsarSource = source;
    return true;
  }

  return { unlock, toggle, play, listenSkim, stopSkim, listenPulsar, stopPulsar, listenBlackHole, stopBlackHole, toggleCabin, get cabinEnabled() { return cabinEnabled; }, get enabled() { return enabled; }, supported: Boolean(Audio) };
})();
