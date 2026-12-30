'use strict';
// Real-time combat seen from above. W/S thrust, A/D turn, Q/E strafe by default (rebindable); weapons are turrets that track the pointer
// through 360°. Each side of a hull carries its own armor, so hits strip that side before they reach the hull.
// A real engagement sends one `combat-resolve` command when it ends; practice runs send nothing.
const ShipCombat = (() => {
  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  const wrap = a => { a = (a + Math.PI) % TAU; return a < 0 ? a + TAU - Math.PI : a - Math.PI; };
  const toward = (a, b, step) => { const d = wrap(b - a); return Math.abs(d) <= step ? b : a + Math.sign(d) * step; };
  const FACINGS = ['front', 'right', 'rear', 'left'];
  const FACING_NAMES = { front: 'Front', right: 'Starboard', rear: 'Rear', left: 'Port' };
  const HULL_SIDES = { front: 'bow', right: 'starboard', rear: 'stern', left: 'port' };

  // How each damage type treats shields, armor plating and bare hull.
  const TYPES = {
    Energy: { shield: 1, armor: .8, hull: 1 },
    Kinetic: { shield: .6, armor: 1.4, hull: 1 },
    Disruption: { shield: 1.8, armor: .45, hull: .6 },
    Missile: { shield: .5, armor: 1.25, hull: 1.4 },
    // Alien bile eats through plating far faster than it hurts shields or the hull beneath.
    Acid: { shield: .7, armor: 1.7, hull: .9 },
    // The World-Maw's jaws: crushing, and shields only soften them.
    Bite: { shield: .8, armor: 1.2, hull: 1.1 },
  };
  // Heavier plating takes less damage per hit and holds more.
  const PLATING = { light: { mult: 1, scale: 3.2 }, standard: { mult: .85, scale: 3.4 }, heavy: { mult: .68, scale: 3.6 } };
  const GUNS = {
    // Fewer, heavier hits: every bolt should land with a thump you can feel.
    Energy: { rate: 2.6, speed: 980, range: 900, spread: .022, damage: p => p * .62, charge: 5, color: '#78f4ff', width: 3.4, length: 26 },
    Kinetic: { rate: .95, speed: 1750, range: 1250, spread: .006, damage: p => p * 1.6, color: '#ffd38a', width: 3.8, length: 46 },
    Disruption: { rate: 1.4, speed: 780, range: 760, spread: .13, pellets: 3, damage: p => p * .45, charge: 7, color: '#bb94ff', width: 4.2, length: 14 },
    Missile: { rate: .55, speed: 260, range: 1500, damage: p => p * 2, color: '#ffb36b', missile: true },
  };

  const MINING_LASER={rate:2.5,speed:870,range:340,spread:.012,damage:p=>p*.42,charge:4.5,color:'#ffdb78',width:2.6,length:24};
  const LARGE_GUNS=[
    {rate:.32,speed:2100,range:1580,spread:.004,damage:p=>p*1.55,color:'#ffdb9d',width:4.7,length:64},
    // Concentrated Laser: a continuous beam. Damage is per second while it fires; it drains the capacitor per second.
    {beam:true,drain:24,rate:1,speed:2800,range:1080,spread:0,damage:p=>p*.95,color:'#86f8ff',width:3.4,length:0},
    {rate:.68,speed:860,range:34,spread:0,damage:p=>p*1.75,color:'#ffb75d',width:12,length:12,ram:true},
    {rate:.65,speed:820,range:385,spread:.26,pellets:8,damage:p=>p*.23,color:'#ffbc79',width:2.8,length:16},
    // Large Mining Drill: a heavy cutting beam. It runs off its own feed, so it burns for as long as you hold it.
    {beam:true,drill:true,drain:0,rate:1,speed:2800,range:330,spread:0,damage:p=>p*1.1,color:'#ffc45a',width:6,length:0},
    // Seismic Charge: a lobbed charge that sticks where it lands and goes off a moment later. Mining only for now.
    {rate:.45,speed:420,range:560,spread:0,damage:()=>34,color:'#ff9a3a',width:6,length:0,glob:true,seismic:true},
  ];

  // ---------- Space fauna ----------
  // Melee only. Lengths follow the fauna pack's scale chart.
  const FAUNA = {
    // Ferrite Gnawers swarm, latch on to bare hull and chew through the plating under them. A raised shield throws
    // them off; then they gnaw at the shield from outside.
    gnawer: { name: 'Ferrite Gnawer', src: 'fauna-ferrite-gnawer.webp', L: 44, hp: 9, chitin: 3, mass: 5, accel: 520, top: 370, turn: 5, turnAccel: 14,
      bite: 1, rate: 1.5, weak: 'Energy', resist: 'Acid' },
    // The World-Maw: a living planetoid. Its gullet drags nearby ships in, its jaws crush whatever reaches them and its
    // tail lashes anything that hangs off its flanks. The magma-cracked rear plating is thinnest.
    maw: { name: 'The World-Maw', src: 'fauna-world-maw.webp', L: 960, hitW: 300, hp: 1100, mass: 5200, accel: 46, top: 135, turn: .32, turnAccel: .35,
      bite: 82, rate: .36, pull: 1150, weak: 'Kinetic', resist: 'Energy' },
  };
  // Vespera drifters: passive nebula fauna, one morph per kind of cloud. They glide through fights and mining runs
  // inside a nebula and never attack; they shy away from ships and scatter from gunfire.
  const DRIFTER = {
    Emission: { src: 'fauna-drifter-emission.webp', glow: '#f786ab' },
    Reflection: { src: 'fauna-drifter-reflection.webp', glow: '#8eb8ff' },
    Dark: { src: 'fauna-drifter-dark.webp', glow: '#9a8fbf' },
    Planetary: { src: 'fauna-drifter-planetary.webp', glow: '#94ffe3' },
    'Supernova remnant': { src: 'fauna-drifter-supernova.webp', glow: '#ffb379' },
    'Molecular cloud': { src: 'fauna-drifter-molecular.webp', glow: '#bca8e9' },
    // cut: how far down the picture the wings end and the trailing tendrils begin.
    'Wolf–Rayet wind bubble': { src: 'fauna-drifter-wolfrayet.webp', glow: '#4eeaff', cut: .5 },
    'Herbig–Haro jet nursery': { src: 'fauna-drifter-herbig-haro.webp', glow: '#ffb959', cut: .5 },
    'Pulsar wind plerion': { src: 'fauna-drifter-plerion.webp', glow: '#c69cff', cut: .5 },
  };
  const DRIFTER_L = 165;
  // Fauna exercises in the simulator: a small pack, a full swarm (the pack's 6–24 range) and the apex.
  const FAUNA_SPARS = [['gnawer', 'Gnawer pack', 8], ['swarm', 'Gnawer swarm', 20], ['maw', 'The World-Maw', 1]];

  // ---------- Mining ----------
  // What each ring rock is made of. Hardness divides how deep each bite goes, so metal takes far longer than ice.
  // Rocky rocks take their hardness from the mineral that dominates them; a barren rock is plain basalt.
  const ROCK = {
    Icy: { size: 1.15, density: .9, barren: 1.0, colors: ['#e4f5ff', '#9cc8ea', '#5f86a8'], minerals: { 'Water ice': .6, 'Ammonia ice': .5, 'Methane ice': .45 } },
    Rocky: { size: 1, density: 1, barren: 1.3, colors: ['#c9ab8c', '#8a6c55', '#4a3a30'], minerals: { Olivine: 1.6, Pyroxene: 1.2, Plagioclase: 1.35 } },
    Metallic: { size: .72, density: 1.6, barren: 2.2, colors: ['#d4dae6', '#8d93a6', '#4a4d5c'], minerals: { 'Iron–nickel alloy': 2.2, 'Cobalt-bearing metal': 2.6, 'Platinum-group metals': 3 } },
    Dusty: { size: .8, density: .55, barren: .35, colors: ['#d8b48e', '#9c7c62', '#5c4838'], minerals: { 'Silicate grains': .35, 'Carbonaceous grains': .4, 'Iron sulfide': .5 } },
  };
  // A rock's colour shifts towards its main mineral.
  const MINERAL_TINT = { Olivine: '#8fae5a', Pyroxene: '#5a4a40', Plagioclase: '#d8d2c4', 'Water ice': '#eaf8ff', 'Ammonia ice': '#d6ecff', 'Methane ice': '#c8e6f0',
    'Iron–nickel alloy': '#b8b8c0', 'Cobalt-bearing metal': '#7d9ad8', 'Platinum-group metals': '#eceff6', 'Silicate grains': '#d9c3a2', 'Carbonaceous grains': '#4a4038', 'Iron sulfide': '#c8a84a' };
  // Rings are thick or thin with rock. Broad rings are dense with big boulders; faint rings and debris rings are sparse
  // and fine.
  const RING_KINDS = { narrow: { name: 'Narrow ring', rocks: 48, size: [18, 110] }, broad: { name: 'Broad ring', rocks: 72, size: [20, 170] },
    faint: { name: 'Faint ring', rocks: 22, size: [10, 62] }, debris: { name: 'Debris ring', rocks: 56, size: [10, 72] } };
  // The ring field is laid out in square cells this many metres across, this many cells out from the ship.
  const FIELD_CELL = 900, FIELD_REACH = 3;
  // Half the band's width and how thickly it is packed, by ring type.
  const FIELD = { narrow: { half: 1500, density: 1 }, broad: { half: 2900, density: 1.15 }, faint: { half: 1100, density: 1.7 }, debris: { half: 1500, density: 1.05 } };
  const Extraction=globalThis.FrontierExtraction;

  // ---------- Hostile ships ----------
  // Alien weapons are grown, not built. Each is a living organ on the hull.
  const ALIEN_GUNS = {
    // Bile Spitter: lobs globs of corrosive bile that strip plating fast.
    bile: { name: 'Bile Spitter', type: 'Acid', power: 16, rate: 1.5, speed: 640, range: 720, spread: .05, damage: p => p * .42,
      color: '#b6ff7a', width: 5, length: 0, glob: true },
    // Spore Mortar: a slow pod that bursts where the target is heading, scattering ions that collapse shields.
    spore: { name: 'Spore Mortar', type: 'Disruption', power: 22, rate: .32, speed: 400, range: 920, spread: .03, damage: p => p * .75,
      burst: 80, color: '#e78cff', width: 9, length: 0, glob: true },
    // Barb Swarm: a volley of six homing barbs. Chaff blunts them; point defense does not.
    swarm: { name: 'Barb Swarm', type: 'Kinetic', power: 16, rate: .16, speed: 380, range: 1100, damage: p => p * .24, missile: true, volley: 6,
      color: '#d9ff6a' },
    // Leech Tendril: a short living beam that feeds on what it burns and knits the bioship back together.
    leech: { name: 'Leech Tendril', type: 'Energy', power: 18, beam: true, drain: 14, rate: 1, speed: 2800, range: 440, spread: 0, damage: p => p * .7,
      leech: .5, color: '#c58cff', width: 5, length: 0 },
  };
  // Pirates fly the same weapons, shields and plating as players. Turrets name a Weaponry tier, forward mounts a
  // Large weapons tier and shields a Shield Generator tier. Mount points, nozzles and lengths are fractions of the art.
  // `odds` weights how often each class shows up against a light, medium, heavy and super-heavy player ship.
  const ENEMY_CLASSES = {
    Pirate: [
      { id: 'corsair', name: 'Corsair interceptor', src: 'enemy-pirate-corsair-interceptor.webp', L: 92, mass: 22, thrust: 13, hp: 2.2,
        armor: { front: 'standard', right: 'light', left: 'light', rear: 'light' }, shield: 0, cap: [48, 9.8], range: 380, odds: [5, 3, 2, 1],
        turrets: [[0, [.25, .63]], [0, [.75, .63]]], fixed: [], ammo: {}, nozzles: [[.37, .95], [.63, .95]], flame: '#ff9a5a',
        intro: 'Corsair interceptor inbound. Light plating, fast and twitchy.' },
      { id: 'raider', name: 'Vanguard raider', src: 'enemy-pirate-vanguard-raider.webp', L: 115, mass: 44, thrust: 16, hp: 3,
        armor: { front: 'heavy', right: 'standard', left: 'standard', rear: 'light' }, shield: 0, cap: [56, 11], range: 470, odds: [4, 4, 3, 2],
        turrets: [[1, [.31, .335]], [0, [.69, .335]]], fixed: [], ammo: { Kinetic: 24 }, nozzles: [[.31, .965], [.69, .965]], flame: '#ffb257',
        intro: 'Vanguard raider contact. Its shield is up.' },
      { id: 'hammerhead', name: 'Hammerhead corvette', src: 'enemy-pirate-hammerhead-corvette.webp', L: 140, mass: 78, thrust: 21, hp: 4.5,
        armor: { front: 'heavy', right: 'heavy', left: 'heavy', rear: 'standard' }, shield: 2, cap: [64, 12], range: 820, odds: [1, 3, 4, 4],
        turrets: [[2, [.28, .41]], [3, [.72, .41]]], fixed: [[0, [.5, .06]]], ammo: { Kinetic: 24, Missile: 6 }, nozzles: [[.38, .955], [.62, .955], [.27, .92], [.73, .92]], flame: '#ffa64a',
        intro: 'Hammerhead corvette. Directional shield and a forward rail gun.' },
      { id: 'marauder', name: 'Bastion marauder', src: 'enemy-pirate-bastion-marauder.webp', L: 169, mass: 150, thrust: 30, hp: 8,
        armor: { front: 'heavy', right: 'heavy', left: 'heavy', rear: 'heavy' }, shield: 1, shieldBonus: 10, cap: [112, 20], range: 640, odds: [0, 1, 2, 4],
        turrets: [[0, [.31, .29]], [3, [.69, .29]], [2, [.31, .56]], [0, [.69, .56]]], fixed: [[1, [.5, .13]]], ammo: { Missile: 6 },
        nozzles: [[.31, .935], [.5, .935], [.69, .935]], flame: '#ff8a4a',
        intro: 'Bastion marauder. A pirate battleship. Strip a side before you commit.' },
    ],
    Alien: [
      { id: 'mite', name: 'Spore mite', src: 'ship-sprites/bio-mite.webp', L: 42, mass: 9, thrust: 8.5, hp: .8, pack: 4,
        armor: { front: 'light', right: 'light', left: 'light', rear: 'light' }, regrow: .5, cap: [20, 5], range: 300, odds: [2, 1, .5, .4, .4],
        turrets: [['bile', [.5, .15]]], fixed: [], nozzles: [[.4, .92], [.6, .92]], flame: '#b6ff7a',
        intro: 'Spore mites. Small, quick and never alone.' },
      { id: 'predator', name: 'Predator bioship', src: 'ship-sprites/bio-predator.webp', L: 98, mass: 34, thrust: 17, hp: 2.8,
        armor: { front: 'standard', right: 'standard', left: 'standard', rear: 'light' }, regrow: 1.6, cap: [40, 8], range: 420, odds: [5, 4, 2, 1],
        turrets: [['bile', [.42, .33]], ['bile', [.58, .33]], ['swarm', [.5, .5]]], fixed: [], nozzles: [[.42, .94], [.58, .94]], flame: '#ff5a5a',
        intro: 'Predator bioship. It hunts close and spits acid that eats plating.' },
      { id: 'stalker', name: 'Stalker bioship', src: 'ship-sprites/bio-stalker.webp', L: 142, mass: 72, thrust: 27, hp: 5,
        armor: { front: 'heavy', right: 'standard', left: 'standard', rear: 'standard' }, regrow: 2.4, cap: [56, 11], range: 480, odds: [1, 3, 4, 3, 1],
        turrets: [['bile', [.25, .53]], ['bile', [.75, .53]], ['swarm', [.5, .42]]], fixed: [['leech', [.5, .1]]], nozzles: [[.4, .95], [.6, .95]], flame: '#ff5a5a',
        intro: 'Stalker bioship. It runs its prey down and does not let go.' },
      { id: 'leviathan', name: 'Leviathan bioship', src: 'ship-sprites/bio-leviathan.webp', L: 192, mass: 190, thrust: 34, hp: 9,
        armor: { front: 'heavy', right: 'heavy', left: 'heavy', rear: 'standard' }, regrow: 3.4, cap: [80, 14], range: 360, odds: [0, 1, 2, 4, 3],
        turrets: [['bile', [.14, .5]], ['bile', [.86, .5]], ['spore', [.33, .3]], ['spore', [.67, .3]], ['swarm', [.5, .62]]],
        fixed: [['leech', [.5, .07]]], nozzles: [], flame: '#c58cff',
        intro: 'Leviathan bioship. Its tendril feeds on your hull to heal itself.' },
      // The two giants only hunt capital hulls and carriers; a Bastion meets a behemoth once in a long while.
      { id: 'behemoth', name: 'Behemoth bioship', src: 'ship-sprites/bio-behemoth.webp', L: 350, mass: 420, thrust: 46, hp: 15,
        armor: { front: 'heavy', right: 'heavy', left: 'heavy', rear: 'heavy' }, regrow: 5, cap: [140, 22], range: 480, odds: [0, 0, 0, .25, 4],
        turrets: [['bile', [.395, .66]], ['bile', [.605, .66]], ['spore', [.39, .76]], ['spore', [.62, .76]], ['swarm', [.45, .57]], ['swarm', [.55, .57]]],
        fixed: [['leech', [.5, .2]]], nozzles: [], flame: '#ff5a5a',
        intro: 'Behemoth bioship. A living dreadnought: strip one side and stay out of its jaws.' },
      { id: 'broodmother', name: 'Broodmother', src: 'ship-sprites/bio-broodmother.webp', L: 650, mass: 780, thrust: 40, hp: 20, brood: { x: .19, y: .55, every: 13, alive: 4, total: 12 },
        armor: { front: 'heavy', right: 'heavy', left: 'heavy', rear: 'heavy' }, regrow: 6, cap: [180, 28], range: 640, odds: [0, 0, 0, 0, 2],
        turrets: [['spore', [.46, .31]], ['spore', [.56, .31]], ['bile', [.41, .5]], ['bile', [.47, .65]], ['swarm', [.5, .42]], ['swarm', [.5, .75]]],
        fixed: [], nozzles: [], flame: '#c58cff',
        intro: 'Broodmother. She hatches spore mites as long as she lives.' },
    ],
  };
  // Hostile crews fire the same weapons at a fraction of a player crew's output, so a fair fight against a
  // matching hull is winnable. Tuned in the simulator against a passive Pathfinder.
  const HOSTILE_POWER = .35, HOSTILE_PACE = 1.4;
  // Hostile ships carry less hull, plating and shield than their class tables say, so fights end in seconds, not minutes.
  const HOSTILE_HULL = .72, HOSTILE_PLATE = .8, HOSTILE_SHIELD = .8;
  // Magazines are switched off for now: kinetic slugs and missiles never run out, for players or hostiles.
  const UNLIMITED_AMMO = true;
  // A seeded pick, so the same patrol is always the same ship.
  const weightBand = state => { const mass = globalThis.Frontier?.modules.stats(state).mass || 40; return globalThis.Frontier?.logistics.hulls[state?.hull ?? 0]?.sizeClass >= 4 ? 4 : mass < 35 ? 0 : mass < 55 ? 1 : mass < 85 ? 2 : 3; };
  const oddsOf = (c, band) => c.odds[band] ?? c.odds[c.odds.length - 1];
  function pickClass(kind, state, practice, salt = '', pool = null, shift = 0) {
    const list = pool || ENEMY_CLASSES[kind] || ENEMY_CLASSES.Pirate;
    const band = clamp(weightBand(state) + shift, 0, 4);
    let h = 2166136261;
    for (const ch of practice ? String(Math.random()) : JSON.stringify([state.location, state.sector, state.galaxy, kind, salt])) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const total = list.reduce((sum, c) => sum + oddsOf(c, band), 0);
    if (!total) return list[0];
    let roll = ((h >>> 0) / 4294967296) * total;
    return list.find(c => (roll -= oddsOf(c, band)) < 0) || list[0];
  }

  // ---------- Sound ----------
  // Every combat sound is built here from oscillators and noise and runs through one mix: a compressor keeps a big
  // fight from clipping, and a short dark tail gives the sounds some room. Sounds sit where they happen on screen:
  // panned left or right, and quieter the further they are from the middle of the view. Engines and beams are held
  // voices that follow their ship from frame to frame.
  const Sound = (() => {
    let ctx = null, out = null, verb = null, shaper = null, voices = 0, tick = 0, listening = false;
    const buf = {}, gate = new Map(), held = new Map(), ear = { x: 0, y: 0, scale: 1, half: 640 };
    // Sound lab tweaks. BAKED ships to every player; the lab's own edits live in this browser and win over it.
    // A tweak: vol, pitch (semitones), stretch (length), tone and noise levels, bass and treble (dB), drive (0-1), wet
    // (reverb), and per-layer {off, v, pitch} keyed by layer number.
    const BAKED = {};
    const TWEAK_KEY = 'frontier.sound.tweaks.1';
    let local = {}, mod = null;
    try { local = JSON.parse(localStorage.getItem(TWEAK_KEY) || '{}') || {}; } catch {}
    const tweakOf = name => local[name] || BAKED[name] || null;
    const semis = s => 2 ** ((s || 0) / 12);
    // While a recipe builds, each tone or noise call is a layer: consecutive calls of the same kind are one layer.
    function modFor(tw, t0, log) {
      const base = semis(tw.pitch), s = tw.stretch || 1;
      let n = -1, last = '';
      return { layer(cls, a1, a2, f0, f1, t, d, peak) {
        const sig = cls + '/' + a1 + '/' + a2;
        if (sig !== last) { n++; last = sig; }
        if (log) { const e = log[n]; if (e) e.count++; else log[n] = { cls, wave: a1, filter: a2, f0, f1, at: t - t0, d, peak, count: 1 }; }
        const L = tw.layers?.[n];
        if (L?.off) return null;
        return { p: base * semis(L?.pitch), s, v: (cls === 'tone' ? tw.tone ?? 1 : tw.noise ?? 1) * (L?.v ?? 1), t: t0 + (t - t0) * s };
      } };
    }
    // Bass, treble and drive over a whole sound.
    function colour(dest, tw) {
      let head = dest;
      for (const [type, f, gain] of [['highshelf', 3200, tw.treble], ['lowshelf', 220, tw.bass]]) {
        if (!gain) continue;
        const q = ctx.createBiquadFilter(); q.type = type; q.frequency.value = f; q.gain.value = gain; q.connect(head); head = q;
      }
      return tw.drive > 0 ? grit(head, 1 + tw.drive * 9) : head;
    }
    const allowed = () => { try { return localStorage.getItem('frontier.audio.enabled') !== 'false'; } catch { return true; } };
    const jitter = () => 1 + (Math.random() - .5) * .08;
    function init() {
      if(!allowed()){if(ctx)stop();return;}
      if (ctx) { if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {}); return; }
      const A = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!A) return;
      try { ctx = new A(); } catch { ctx = null; return; }
      out = {};
      for(const id of ['combat','mining','engine','radio','ui','world']){
        const gain=ctx.createGain();gain.gain.value=.42;gain.connect(FlightMix.channel(ctx,id));
        out[id]=gain;
      }
      for (const kind of ['white', 'pink', 'brown']) buf[kind] = noiseBuffer(kind, 2);
      shaper = new Float32Array(1024).map((_, i) => Math.tanh(2.5 * (i / 1023 * 2 - 1)) / Math.tanh(2.5));
      verb = {};
      for(const [id,length,level] of [['combat',1.25,.25],['mining',.62,.19]]){
        const roomNode=verb[id]=ctx.createConvolver();
        roomNode.buffer=room(length);
        const wet=ctx.createGain();wet.gain.value=level;
        roomNode.connect(wet).connect(out[id]);
      }
      // A tab out of sight goes quiet rather than droning on.
      if (!listening && typeof document !== 'undefined') {
        listening = true;
        document.addEventListener('visibilitychange', () => {
          if (!ctx || ctx.state === 'closed') return;
          if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
        });
      }
    }
    function noiseBuffer(kind, secs) {
      const n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, last = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'white') d[i] = w;
        else if (kind === 'pink') { b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * .1848) * .25; }
        else { last = (last + .02 * w) / 1.02; d[i] = last * 3.5; }
      }
      return b;
    }
    // The room: a stereo burst of noise that darkens as it dies away.
    function room(secs) {
      const n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < n; i++) { const t = i / n; lp += (Math.random() * 2 - 1 - lp) * (.55 - .5 * t); d[i] = lp * (1 - t) ** 3 * .5; }
      }
      return b;
    }
    // Where the camera is, so sounds can be placed against it.
    function listen(x, y, scale, half) { ear.x = x; ear.y = y; ear.scale = scale || 1; ear.half = half || 640; }
    // Full level near the middle of the view, falling away past the screen edge; panned with the side it is on.
    function place(x, y) {
      if (x == null || y == null) return { level: 1, pan: 0 };
      const dx = (x - ear.x) * ear.scale, dy = (y - ear.y) * ear.scale, d = Math.hypot(dx, dy) / ear.half;
      return { level: 1 / (1 + Math.max(0, d - .35) ** 2 * 1.6), pan: clamp(dx / ear.half, -1, 1) * .75 };
    }
    function env(p, t, a, d, peak) { p.setValueAtTime(.0001, t); p.exponentialRampToValueAtTime(Math.max(.0002, peak), t + a); p.exponentialRampToValueAtTime(.0001, t + Math.max(d, a + .005)); }
    // A pitched partial gliding f0→f1, rising over `a` seconds and dying away by `d`.
    function osc(dest, type, f0, f1, t, d, peak, a = .003) {
      if (mod) {
        const m = mod.layer('tone', type, '', f0, f1, t, d, peak);
        if (!m) return;
        f0 = Math.min(18000, f0 * m.p); f1 = Math.min(18000, f1 * m.p); t = m.t; d *= m.s; a *= m.s; peak *= m.v;
      }
      const o = ctx.createOscillator(), e = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + d);
      env(e.gain, t, a, d, peak);
      o.connect(e); e.connect(dest); o.start(t); o.stop(t + d + .05);
    }
    // Filtered noise (white, pink or brown), the filter sweeping f0→f1.
    function hiss(dest, kind, type, f0, f1, q, t, d, peak, a = .002) {
      if (mod) {
        const m = mod.layer('noise', kind, type, f0, f1, t, d, peak);
        if (!m) return;
        f0 = Math.min(19000, f0 * m.p); f1 = Math.min(19000, f1 * m.p); t = m.t; d *= m.s; a *= m.s; peak *= m.v;
      }
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), e = ctx.createGain();
      s.buffer = buf[kind]; s.loop = true;
      f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d);
      env(e.gain, t, a, d, peak);
      s.connect(f); f.connect(e); e.connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + d + .05);
    }
    // Soft clipping for weight: a node to feed, driven `drive` times into the curve.
    function grit(dest, drive = 2) {
      const pre = ctx.createGain(), w = ctx.createWaveShaper(), post = ctx.createGain();
      pre.gain.value = drive; w.curve = shaper; post.gain.value = .8 / Math.sqrt(drive);
      pre.connect(w); w.connect(post); post.connect(dest);
      return pre;
    }
    function lowpass(dest, f, q = .7) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = f; l.Q.value = q; l.connect(dest); return l; }
    // One sound's own level and pan, into the mix and the room. Null when it would be too faint to hear or the mix is
    // already crowded.
    function voice(o, dur, wet = .25) {
      const at = o.at || place(o.x, o.y), level = (o.v ?? 1) * at.level;
      // Leave space for the pilot's weapons, damage cues and safety alerts.
      const limit=o.priority?44:o.own?36:28;
      if (level < .015 || voices >= limit) return null;
      const g = ctx.createGain(); g.gain.value = level;
      let tail = g;
      if (ctx.createStereoPanner) { tail = ctx.createStereoPanner(); tail.pan.value = at.pan; g.connect(tail); }
      tail.connect(out[o.channel || 'combat']);
      const reverb=verb[o.channel||'combat'];
      if(wet&&reverb){
        const send = ctx.createGain(); send.gain.value = wet; tail.connect(send); send.connect(reverb);
      }
      const session=ctx;
      voices++; setTimeout(() => { if(ctx===session)voices = Math.max(0, voices - 1); }, (dur + .2) * 1000);
      return g;
    }

    // The sounds. `k` is a size or grade where one matters; `o.own` marks a sound on the listener's own ship.
    const miningCues=new Set(['mine','seismicLaunch','seismicBoom','rockHit','rockBreak','rockKnock','faultSplit','geodeCrack','orePickup','comboTier','scanLock','prospectorPing','chargePlant','chargeTick','chargeDisarm']);
    const RECIPES = {
      jumpRelease:{channel:'engine',gap:.5,dur:1.1,make(v,t){
        osc(v,'sine',154,39,t,.74,.72,.012);
        hiss(v,'pink','bandpass',380,2900,.8,t,.62,.56,.42);
        osc(v,'triangle',290,78,t+.44,.48,.18,.012);
        hiss(v,'white','bandpass',4100,130,.72,t+.52,.53,.58,.008);
      }},
      radio:{channel:'radio',gain:2.6,gap:.22,dur:.42,make(v,t){
        hiss(v,'white','bandpass',2100,840,3,t,.33,.14);
        osc(v,'sine',760,940,t,.12,.08);
        osc(v,'sine',1130,1130,t+.09,.15,.06);
      }},
      fault:{gap:2,dur:1.6,make(v,t){
        osc(v,'triangle',154,82,t,1.3,.19,.15);
        for(let i=0;i<6;i++)hiss(v,'white','bandpass',2700,430,2,t+Math.random()*.55,.08,.19);
        for(const d of [.65,.89])osc(v,'sine',420,310,t+d,.2,.13);
      }},
      // Pulse laser turret: crisp plasma snap, rich dual-harmonic chirp and tight capacitor punch scaled by grade.
      laser: { gain: 3.0, fire: true, gap: .03, dur: .24, make(v, t, k = 0) {
        const g = clamp(k, 0, 2), p = jitter() * (1 - .1 * g), bp = ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.frequency.value = 2350 * p; bp.Q.value = .95; bp.connect(v);
        const gr = grit(v, 1.8 + g * .35);
        hiss(v, 'white', 'highpass', 5400, 2600, .8, t, .024, .24);
        osc(bp, 'sawtooth', 2450 * p, 540 * p, t, .085, .36, .002);
        osc(bp, 'triangle', 1680 * p, 420 * p, t, .11, .34, .003);
        osc(v, 'sine', 3480 * p, 1180 * p, t, .055, .16, .002);
        osc(gr, 'sine', (215 - g * 24) * p, 74, t, .15 + g * .02, .26 + g * .05, .002);
        hiss(v, 'pink', 'bandpass', 4100 * p, 680, 1.5, t + .008, .12, .2, .004);
      } },
      // Autocannon turret: punchy propellant bark, chest thump, breech slam and crisp bolt rattle.
      cannon: { fire: true, gap: .03, dur: .42, make(v, t) {
        const p = jitter(), gr = grit(v, 3.4);
        osc(gr, 'sine', 182 * p, 42, t, .21, .95, .002);
        hiss(gr, 'brown', 'lowpass', 2700, 260, .8, t, .17, .95, .002);
        hiss(v, 'white', 'bandpass', 2200 * p, 680, 1.1, t, .065, .52, .002);
        osc(v, 'square', 2850 * p, 1950, t, .014, .14, .001);
        osc(v, 'triangle', 510 * p, 145, t + .046, .1, .28, .002);
        hiss(v, 'white', 'bandpass', 1650 * p, 720, 3.8, t + .078, .085, .34, .003);
        osc(v, 'sine', 1320 * p, 980, t + .082, .035, .11, .002);
        hiss(v, 'pink', 'bandpass', 920, 420, 1.8, t + .055, .28, .14, .018);
      } },
      // Rail cannon: magnetic cap charge-up, instantaneous supersonic whip-crack, massive hull shove and rail ring.
      rail: { fire: true, gap: .05, dur: 1.35, wet: .48, make(v, t) {
        const p = jitter(), gr = grit(v, 4.6);
        osc(v, 'triangle', 180, 1920, t, .058, .3, .042);
        hiss(v, 'white', 'bandpass', 1400, 5600, 4, t, .056, .2, .03);
        t += .056;
        osc(v, 'sawtooth', 5800 * p, 520, t, .068, .24, .001);
        hiss(v, 'white', 'highpass', 3600, 1600, .7, t, .085, .78, .001);
        osc(gr, 'sine', 136 * p, 26, t, .58, 1.05, .002);
        hiss(gr, 'brown', 'lowpass', 1900, 105, .8, t, .78, .95, .003);
        osc(v, 'sine', 412 * p, 382 * p, t + .006, 1.15, .14, .004);
        osc(v, 'sine', 1178 * p, 1152 * p, t + .01, .68, .065, .004);
        osc(v, 'sine', 1865 * p, 1835 * p, t + .01, .48, .045, .004);
      } },
      // Flak scattergun: heavy compressed breach boom with sharp staggered shrapnel bursts.
      scatter: { fire: true, gap: .05, dur: .65, make(v, t) {
        const p = jitter(), gr = grit(v, 3.5);
        osc(gr, 'sine', 156 * p, 36, t, .28, .96, .002);
        hiss(gr, 'brown', 'lowpass', 3300, 220, .8, t, .32, 1.0, .002);
        hiss(v, 'white', 'bandpass', 2500 * p, 720, .9, t, .11, .56, .002);
        osc(v, 'triangle', 340 * p, 110, t + .012, .12, .24, .003);
        for (let i = 0; i < 6; i++) {
          const dt = .018 + i * .026 + Math.random() * .018;
          hiss(v, 'white', 'highpass', 3400 + i * 240, 2600, .8, t + dt, .05, .28);
          if (i < 3) osc(v, 'sine', (2400 + i * 520) * p, 1150, t + dt, .042, .07, .002);
        }
      } },
      // Disruptor: warbling magnetic ion pulse with crisp electrostatic snap and phase sub-punch.
      disrupt: { gain: 2.1, fire: true, gap: .04, dur: .42, make(v, t) {
        const p = jitter(), o = ctx.createOscillator(), m = ctx.createOscillator(), depth = ctx.createGain(), e = ctx.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(920 * p, t); o.frequency.exponentialRampToValueAtTime(145, t + .3);
        m.type = 'sine'; m.frequency.value = 46; depth.gain.setValueAtTime(460, t); depth.gain.exponentialRampToValueAtTime(32, t + .3);
        m.connect(depth); depth.connect(o.frequency); env(e.gain, t, .004, .32, .48); o.connect(e); e.connect(v);
        o.start(t); m.start(t); o.stop(t + .36); m.stop(t + .36);
        osc(v, 'triangle', 255 * p, 78, t, .22, .28, .003);
        osc(v, 'sine', 1840 * p, 520 * p, t, .14, .12, .002);
        hiss(v, 'white', 'bandpass', 3100 * p, 860, 3.6, t, .2, .28, .003);
        for (let i = 0; i < 3; i++) hiss(v, 'white', 'highpass', 4200, 3200, .8, t + .02 + i * .045, .016, .18);
      } },
      // Bile spitter: pressurized wet organic squelch, double pop and corrosive sizzle.
      acid: { gain: 3.8, fire: true, gap: .04, dur: .34, make(v, t) {
        const p = jitter();
        hiss(v, 'pink', 'bandpass', 340 * p, 1850 * p, 5.2, t, .22, .85, .008);
        osc(v, 'sine', 260 * p, 105, t, .13, .32, .003);
        osc(v, 'sine', 540 * p, 980 * p, t + .045, .075, .14, .003);
        osc(v, 'sine', 780 * p, 420 * p, t + .11, .06, .09, .003);
        hiss(v, 'white', 'highpass', 4600, 2800, .9, t + .04, .18, .18, .006);
      } },
      // Spore mortar: hollow pneumatic biological thump and echoing sac pop.
      spore: { fire: true, gap: .05, dur: .55, make(v, t) {
        const p = jitter();
        osc(grit(v, 2.3), 'sine', 196 * p, 46, t, .38, .88, .004);
        hiss(v, 'brown', 'lowpass', 780, 180, 1.2, t, .34, .65, .005);
        osc(v, 'triangle', 460 * p, 240, t + .035, .2, .16, .006);
        hiss(v, 'pink', 'bandpass', 920 * p, 380, 3.5, t + .03, .22, .22, .01);
      } },
      // Chain Bumper: hydraulic slam, massive iron gong resonance and grinding recoil.
      ram: { fire: true, gap: .06, dur: 1.05, wet: .42, make(v, t) {
        const p = jitter(), gr = grit(v, 3.6);
        osc(gr, 'sine', 118 * p, 32, t, .34, 1.02, .002);
        hiss(gr, 'brown', 'lowpass', 2100, 180, 1, t, .28, .92, .002);
        for (const [f, d, a] of [[318, .95, .14], [497, .74, .1], [811, .56, .08], [1263, .42, .055], [1977, .26, .04]]) osc(v, 'sine', f * p, f * p * .985, t, d, a);
        hiss(v, 'white', 'bandpass', 3200, 1100, 2.2, t, .09, .38, .002);
        hiss(v, 'pink', 'bandpass', 480, 1280, 2, t + .26, .62, .45, .08);
        osc(v, 'triangle', 292, 84, t + .66, .22, .24, .005);
      } },
      // Mining laser: focused industrial thermal pulse with warm emitter hum and crisp ablation crack.
      mine: { gain: 3.4, fire: true, gap: .03, dur: .2, make(v, t) {
        const p = jitter(), bp = ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.frequency.value = 1480 * p; bp.Q.value = 1.2; bp.connect(v);
        osc(bp, 'triangle', 980 * p, 640 * p, t, .14, .24, .003);
        osc(v, 'sine', 1470 * p, 960 * p, t + .01, .14, .11, .004);
        osc(v, 'sine', 235 * p, 112, t, .13, .22, .002);
        hiss(v, 'white', 'bandpass', 4600 * p, 2100, 1.8, t, .08, .22, .002);
      } },
      // Seismic Charge launcher: heavy pneumatic canister thoomp, magnetic rail release and gyro spin-up.
      seismicLaunch: { gain: 1.5, fire: true, gap: .12, dur: .55, wet: .32, make(v, t) {
        const p = jitter(), gr = grit(v, 2.4);
        osc(gr, 'sine', 175 * p, 48, t, .26, .85, .003);
        hiss(gr, 'brown', 'lowpass', 1400, 220, 1.1, t, .22, .72, .003);
        osc(v, 'triangle', 360 * p, 165 * p, t + .015, .18, .28, .004);
        hiss(v, 'white', 'bandpass', 2400 * p, 900, 3.2, t, .06, .35, .002);
        osc(v, 'sine', 960 * p, 1480 * p, t + .06, .26, .09, .02);
      } },
      // Seismic Charge detonation: brief vacuum pressure pull, colossal sub-drop, iconic bending harmonic shockwave and rock avalanche.
      seismicBoom: { gap: .04, dur: 2.8, wet: .65, level: k => clamp(.82 + .22 * k, .75, 1.3), make(v, t, k = 1) {
        const s = clamp(k, .6, 1.6), p = jitter(), gr = grit(v, 4.4);
        // 1. Brief tense vacuum pressure pull before rupture
        hiss(v, 'pink', 'bandpass', 260, 1850, 2.6, t, .068, .36, .035);
        osc(v, 'sine', 64, 145, t, .065, .38, .035);
        const b = t + .072;
        // 2. Colossal tectonic sub-bass drop
        osc(gr, 'sine', 98 * p, 22, b, 1.35 * s, 1.15, .003);
        hiss(gr, 'brown', 'lowpass', 2600, 75, .75, b, 1.65 * s, 1.05, .003);
        // 3. Signature bending harmonic seismic shockwave ring
        const sw = lowpass(v, 1650, 2.2);
        osc(sw, 'sawtooth', 148 * p, 118 * p, b + .01, 1.15 * s, .42, .012);
        osc(sw, 'sawtooth', 222 * p, 177 * p, b + .01, 1.0 * s, .24, .014);
        osc(sw, 'triangle', 296 * p, 236 * p, b + .015, .85 * s, .18, .016);
        osc(v, 'sine', 592 * p, 472 * p, b + .02, .65 * s, .09, .02);
        // 4. Shattering rock crackle storm & deep asteroid avalanche tail
        hiss(v, 'white', 'bandpass', 3600 * p, 520, 1.1, b, .18, .65, .002);
        for (let i = 0; i < 10; i++) hiss(v, 'white', 'bandpass', 950 + Math.random() * 2600, 680, 3.6, b + .06 + Math.random() * .95, .035 + Math.random() * .055, .14 + Math.random() * .26);
        hiss(v, 'pink', 'lowpass', 560, 110, .7, b + .14, 1.8 * s, .4, .18);
      } },
      // Missile: rail release clack, pneumatic kick, then roaring motor lighting and accelerating away.
      missile: { gap: .06, dur: 1.08, wet: .36, make(v, t) {
        const p = jitter();
        osc(v, 'square', 2200 * p, 1400, t, .016, .12, .001);
        hiss(v, 'pink', 'bandpass', 1920, 560, 2.8, t, .14, .62, .002);
        osc(v, 'triangle', 325, 118, t, .11, .34, .003);
        t += .064;
        osc(grit(v, 2.3), 'sine', 96 * p, 38, t, .24, .85, .003);
        hiss(v, 'white', 'bandpass', 360, 2700, 1.1, t, .9, .6, .055);
        hiss(v, 'brown', 'lowpass', 980, 280, .75, t, .68, .55, .02);
      } },
      // Barb swarm: rapid ripple of chitinous darts whipping off.
      barbs: { gain: 2.5, gap: .08, dur: .52, make(v, t) {
        for (let i = 0; i < 5; i++) {
          const p = jitter(), at = t + i * .04;
          osc(v, 'sine', 2100 * p, 3650 * p, at, .065, .15, .002);
          osc(v, 'triangle', 920 * p, 1550 * p, at, .05, .08, .002);
          hiss(v, 'white', 'highpass', 4400, 3200, .8, at, .048, .12, .002);
        }
      } },
      // Beam ignition: k=0 concentrated laser, k=1 heavy mining drill, k=2 alien leech tendril.
      beamOn: { gain: 2.6, gap: .05, dur: .36, make(v, t, k = 0) {
        const kind = Math.round(k);
        if (kind === 1) {
          osc(grit(v, 2.2), 'sawtooth', 48, 128, t, .24, .34, .02);
          osc(v, 'triangle', 260, 620, t + .01, .2, .18, .015);
          hiss(v, 'brown', 'bandpass', 320, 1450, 2, t, .26, .42, .015);
          hiss(v, 'white', 'bandpass', 2400, 4800, 3, t + .03, .16, .22, .01);
        } else if (kind === 2) {
          osc(v, 'sine', 96, 185, t, .28, .28, .03);
          osc(v, 'sawtooth', 142, 232, t, .26, .16, .03);
          hiss(v, 'pink', 'bandpass', 420, 1750, 4.5, t, .28, .35, .02);
        } else {
          osc(v, 'sawtooth', 240, 1040, t, .18, .24, .008);
          osc(v, 'sine', 880, 1760, t + .01, .16, .14, .008);
          hiss(v, 'white', 'bandpass', 1400, 5200, 3.2, t, .2, .24, .008);
        }
      } },
      // --- Mining & Ring Soundscape ---
      // Material-aware rock impact: k=0 Rocky, k=1 Icy, k=2 Metallic, k=3 Dusty.
      rockHit: { gain: 1.55, gap: .042, dur: .19, wet: .22, make(v, t, k = 0) {
        const mat = clamp(Math.round(k), 0, 3), p = jitter();
        if (mat === 1) {
          // Icy: crystalline glass-ice snap and bright frost ping
          hiss(v, 'white', 'highpass', 3600 * p, 2200, 1.2, t, .09, .32, .002);
          osc(v, 'sine', 2480 * p, 1820 * p, t, .085, .13, .002);
          osc(v, 'triangle', 3720 * p, 2940 * p, t + .006, .065, .07, .002);
          osc(v, 'sine', 340 * p, 145, t, .07, .16, .002);
        } else if (mat === 2) {
          // Metallic: sharp iron clang, spark sizzle and resonant overtones
          hiss(v, 'white', 'bandpass', 3900 * p, 1900, 2.4, t, .08, .36, .002);
          osc(grit(v, 2), 'sine', 260 * p, 98, t, .09, .26, .002);
          for (const [f, d, a] of [[940, .14, .11], [1510, .11, .075], [2340, .08, .045]]) osc(v, 'sine', f * p, f * p * .985, t, d, a, .002);
        } else if (mat === 3) {
          // Dusty: soft porous thud and dry chalky puff
          hiss(v, 'brown', 'lowpass', 880 * p, 240, .8, t, .13, .42, .003);
          hiss(v, 'pink', 'bandpass', 1200 * p, 480, 1.4, t, .1, .18, .003);
          osc(v, 'sine', 165 * p, 64, t, .1, .22, .003);
        } else {
          // Rocky: stony chip crack, silicate grit and solid rock thud
          hiss(v, 'pink', 'bandpass', 2100 * p, 620, 1.4, t, .1, .38, .002);
          hiss(v, 'brown', 'lowpass', 1100, 260, .8, t, .11, .34, .002);
          osc(v, 'triangle', 260 * p, 92, t, .085, .24, .002);
          osc(v, 'sine', 1120 * p, 580, t, .035, .08, .002);
        }
      } },
      // Material-aware chunk fracture: k=0 Rocky, k=1 Icy, k=2 Metallic, k=3 Dusty.
      rockBreak: { gain: 1.5, gap: .05, dur: .55, wet: .38, make(v, t, k = 0) {
        const mat = clamp(Math.round(k), 0, 3), p = jitter(), gr = grit(v, 2.5);
        if (mat === 1) {
          // Icy: glacier shear crack + sparkling icicle cascade
          osc(gr, 'sine', 180 * p, 48, t, .26, .62, .003);
          hiss(v, 'white', 'highpass', 3200 * p, 1400, 1.1, t, .26, .48, .002);
          for (let i = 0; i < 4; i++) osc(v, 'sine', (1850 + i * 640) * p, (1480 + i * 520) * p, t + i * .036, .16, .09 - i * .012, .002);
          hiss(v, 'pink', 'bandpass', 2400, 900, 2.2, t + .03, .32, .26, .006);
        } else if (mat === 2) {
          // Metallic: heavy sheared plate snap + anvil ring
          osc(gr, 'sine', 165 * p, 44, t, .3, .75, .002);
          hiss(gr, 'brown', 'lowpass', 2200, 240, .9, t, .24, .65, .002);
          for (const [f, d, a] of [[680, .42, .12], [1120, .34, .09], [1840, .24, .06], [2890, .16, .035]]) osc(v, 'sine', f * p, f * p * .985, t, d, a, .002);
          hiss(v, 'white', 'bandpass', 3400, 1200, 2, t, .15, .36, .002);
        } else if (mat === 3) {
          // Dusty: muffled porous collapse and billowing cloud whoosh
          osc(gr, 'sine', 120 * p, 36, t, .32, .65, .004);
          hiss(v, 'brown', 'lowpass', 920, 150, .7, t, .44, .75, .005);
          hiss(v, 'pink', 'lowpass', 1400, 320, .8, t + .04, .38, .3, .012);
        } else {
          // Rocky: boulder shear crack + tumbling gravel cascade
          osc(gr, 'sine', 155 * p, 40, t, .28, .75, .003);
          hiss(gr, 'brown', 'lowpass', 1600, 180, .8, t, .3, .72, .003);
          hiss(v, 'pink', 'bandpass', 2200 * p, 540, 1.3, t, .2, .42, .002);
          for (let i = 0; i < 4; i++) hiss(v, 'white', 'bandpass', 1400 + Math.random() * 1400, 620, 3.2, t + .05 + i * .055, .05, .2);
        }
      } },
      // Tectonic fault line clean split: deep bedrock rupture + triumphant mineral cascade chord.
      faultSplit: { gain: 1.5, gap: .12, dur: 1.05, wet: .5, make(v, t) {
        const p = jitter(), gr = grit(v, 3.2);
        osc(gr, 'sine', 132 * p, 34, t, .45, .85, .003);
        hiss(gr, 'brown', 'lowpass', 1900, 140, .8, t, .42, .78, .003);
        hiss(v, 'white', 'bandpass', 3200, 780, 1.8, t, .18, .42, .002);
        [[587, .06], [880, .14], [1175, .22], [1760, .3]].forEach(([f, d], i) => {
          osc(v, 'triangle', f, f * 1.004, t + d, .45 - i * .04, .16, .005);
          osc(v, 'sine', f * 2, f * 2, t + d, .32, .06, .005);
        });
      } },
      // Cracking open a glowing geode: crystal-shell shatter + luminous chime arpeggio.
      geodeCrack: { gain: 1.55, gap: .15, dur: 1.15, wet: .55, make(v, t) {
        const p = jitter();
        hiss(v, 'white', 'highpass', 3800 * p, 1800, 1.2, t, .18, .38, .002);
        osc(v, 'sine', 220 * p, 68, t, .22, .45, .003);
        [[784, .03], [1175, .1], [1568, .17], [2349, .24]].forEach(([f, d], i) => {
          osc(v, 'sine', f, f * 1.005, t + d, .58 - i * .06, .16, .004);
          osc(v, 'triangle', f * .5, f * .5, t + d, .42, .07, .006);
        });
      } },
      // Ore collected by tractor beam: soft magnetic catch + musical crystalline chime climbing with combo k.
      orePickup: { channel: 'mining', gain: 1, gap: .115, dur: .28, wet: .32, make(v, t, k = 1) {
        const scale = [1, 1.122, 1.26, 1.498, 1.682, 2, 2.245, 2.52, 2.997];
        const step = clamp(Math.floor((Math.max(1, k) - 1) / 3), 0, scale.length - 1);
        const f = 392 * scale[step] * (1 + (Math.random() - .5) * .02);
        osc(v, 'triangle', 194, 73, t, .092, .19, .004);
        osc(v, 'sine', f, f * 1.015, t + .008, .2, .16, .004);
        osc(v, 'triangle', f * 2, f * 2.01, t + .01, .13, .055, .004);
      } },
      // Combo tier up / goal bonus / cargo lock popped: clean ascending harmonic fanfare.
      comboTier: { channel: 'ui', gain: 1.35, gap: .15, dur: .65, wet: .4, make(v, t, k = 0) {
        const notes = k >= 1 ? [[587, 0], [880, .09], [1175, .18]] : [[659, 0], [988, .08], [1319, .16]];
        notes.forEach(([f, d], i) => {
          osc(v, 'triangle', f, f, t + d, i === 2 ? .42 : .18, .17, .005);
          osc(v, 'sine', f * 2, f * 2, t + d, i === 2 ? .36 : .14, .06, .005);
        });
      } },
      // Scanner rock read complete: k=1 ore-bearing, k=0 barren, k=2 geode spotted.
      scanLock: { channel: 'ui', gain: 1.3, gap: .12, dur: .5, wet: .35, make(v, t, k = 1) {
        const kind = Math.round(k);
        if (kind === 0) {
          osc(v, 'sine', 520, 410, t, .18, .15, .006);
          osc(v, 'triangle', 260, 220, t + .04, .16, .08, .006);
        } else if (kind === 2) {
          [[988, 0], [1480, .08], [1976, .16]].forEach(([f, d]) => osc(v, 'sine', f, f * 1.01, t + d, .3, .13, .005));
        } else {
          osc(v, 'sine', 740, 740, t, .11, .16, .004);
          osc(v, 'sine', 1110, 1110, t + .08, .24, .18, .005);
          osc(v, 'triangle', 1480, 1480, t + .08, .18, .05, .005);
        }
      } },
      // Prospector sonar pulse radiating through the ring.
      prospectorPing: { channel: 'ui', gain: 1.15, gap: .8, dur: .95, wet: .55, make(v, t) {
        osc(v, 'sine', 540, 410, t, .68, .17, .018);
        osc(v, 'sine', 1080, 820, t + .02, .52, .065, .02);
        hiss(v, 'pink', 'bandpass', 1800, 620, 4.5, t, .48, .11, .03);
      } },
      // Seismic Charge anchoring onto an asteroid: mechanical clamp + dual confirmation arm tone.
      chargePlant: { gain: 1.5, gap: .08, dur: .36, wet: .25, make(v, t) {
        const p = jitter();
        osc(grit(v, 2.2), 'sine', 210 * p, 68, t, .14, .58, .002);
        hiss(v, 'white', 'bandpass', 2900, 1200, 3.2, t, .045, .36, .002);
        osc(v, 'sine', 1046, 1046, t + .055, .07, .16, .003);
        osc(v, 'sine', 1397, 1397, t + .135, .11, .18, .003);
      } },
      // Seismic Charge countdown pulse: k=0..1 urgency rises smoothly into the final second.
      chargeTick: { gain: 1.35, gap: .08, dur: .16, wet: .25, make(v, t, k = 0) {
        const u = clamp(k, 0, 1), f = 980 + u * 620;
        osc(v, 'sine', f, f * .98, t, .09, .22 + u * .08, .002);
        osc(v, 'triangle', f * 2, f * 1.96, t, .055, .07 + u * .05, .002);
      } },
      // Seismic Charge disarmed or missed rock.
      chargeDisarm: { channel: 'ui', gain: 1.2, gap: .15, dur: .3, wet: .2, make(v, t) {
        osc(v, 'triangle', 520, 310, t, .12, .15, .004);
        osc(v, 'sine', 340, 180, t + .09, .18, .14, .004);
      } },
      // Ferrite Gnawer nest awakening: deep alien rumble + echoing chitinous swarm chitter.
      nestWake: { gain: 1.45, gap: .3, dur: 1.15, wet: .45, make(v, t) {
        const gr = grit(v, 2.8);
        osc(gr, 'sawtooth', 124, 52, t, .75, .38, .04);
        osc(gr, 'sine', 82, 34, t, .85, .58, .03);
        hiss(v, 'brown', 'lowpass', 620, 140, 1.2, t, .7, .48, .04);
        for (let i = 0; i < 6; i++) {
          const at = t + .12 + i * .11 + Math.random() * .03;
          osc(v, 'triangle', 1450 + i * 180, 920 + i * 110, at, .055, .11, .002);
          hiss(v, 'white', 'bandpass', 3600, 1800, 4, at, .04, .16, .002);
        }
      } },
      // Asteroid-on-asteroid or meteor knock: k = impact force 0.2..1.5.
      rockKnock: { gain: 1.35, gap: .065, dur: .42, wet: .3, make(v, t, k = .6) {
        const s = clamp(k, .2, 1.5), p = jitter();
        osc(grit(v, 2.2), 'sine', (115 + s * 35) * p, 34, t, .18 + s * .14, .55 * Math.min(1.2, .5 + s * .6), .003);
        hiss(v, 'brown', 'lowpass', 650 + s * 700, 140, .8, t, .16 + s * .18, .55 * Math.min(1.2, .45 + s * .55), .003);
        if (s > .75) hiss(v, 'pink', 'bandpass', 1800 * p, 520, 1.6, t, .12, .25 * s, .002);
      } },
      // Energy shield taking a hit: a glassy ring across the bubble and a push felt through the emitters.
      shield: { gain: 2, gap: .035, dur: .5, wet: .4, level: (k, own) => own ? 1 : .8, make(v, t, k, o = {}) {
        const p = jitter() * (o.own ? .8 : 1);
        osc(v, 'sine', 640 * p, 420 * p, t, .32, .4, .004);
        osc(v, 'sine', 1290 * p, 860 * p, t, .22, .14, .004);
        osc(v, 'triangle', 2580 * p, 2100 * p, t, .12, .06);
        hiss(v, 'white', 'bandpass', 3400 * p, 2200 * p, 8, t, .25, .35, .004);
        osc(v, 'sine', 90, 60, t, .18, o.own ? .35 : .15);
      } },
      // Shield collapsing: the emitters arcing and dying.
      overload: { gap: .2, dur: 1.4, wet: .5, make(v, t, k, o = {}) {
        if(o.own){
          osc(v,'sine',710,76,t,1.15,.59,.042);
          osc(v,'triangle',360,40,t+.08,1.25,.4,.06);
        }
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.value = 3; bp.frequency.setValueAtTime(2400, t); bp.frequency.exponentialRampToValueAtTime(180, t + 1); bp.connect(v);
        osc(bp, 'sawtooth', 900, 50, t, 1.1, .7, .005);
        osc(bp, 'sawtooth', 912, 48, t, 1.1, .5, .005);
        for (let i = 0; i < 9; i++) hiss(v, 'white', 'highpass', 2500, 2500, .7, t + Math.random() * .8, .03, .3);
        osc(grit(v, 2), 'sine', 70, 26, t, .7, .7);
      } },
      shieldUp: { gap: .1, dur: .5, level: (k, own) => own ? 1 : .5, make(v, t) {
        osc(v, 'sine', 180, 620, t, .4, .3, .08);
        osc(v, 'triangle', 360, 1240, t, .35, .08, .08);
        hiss(v, 'white', 'bandpass', 900, 3600, 5, t, .4, .12, .1);
      } },
      shieldDown: { gain: 2, gap: .1, dur: .45, level: (k, own) => own ? 1 : .5, make(v, t) {
        osc(v, 'sine', 620, 160, t, .35, .3, .01);
        osc(v, 'triangle', 1240, 320, t, .3, .07, .01);
      } },
      // Armour plating hit: a metallic clank.
      armor: { gain: 2.5, gap: .03, dur: .4, level: (k, own) => own ? 1 : .75, make(v, t, k, o = {}) {
        const p = jitter() * (o.own ? .75 : 1);
        hiss(v, 'white', 'bandpass', 2600 * p, 1500 * p, 2.5, t, .07, .55);
        for (const [f, d, a] of [[1430, .25, .07], [2210, .18, .05], [3170, .12, .03]]) osc(v, 'sine', f * p, f * p * .99, t, d, a);
        osc(grit(v, 2), 'sine', 200 * p, 80, t, .1, o.own ? .6 : .35);
      } },
      // Bare hull hit: a tearing crunch; on your own ship the frame groans too.
      hull: { gap: .04, dur: .9, level: (k, own) => own ? 1 : .6, make(v, t, k, o = {}) {
        const p = jitter() * (o.own ? .8 : 1), gr = grit(v, 4);
        hiss(gr, 'brown', 'lowpass', 1400 * p, 160, .8, t, .35, 1);
        osc(gr, 'sine', 120 * p, 36, t, .35, .9);
        hiss(v, 'white', 'bandpass', 1800, 700, 1.5, t, .12, .35);
        if (o.own) osc(lowpass(v, 320), 'sawtooth', 62, 48, t + .06, .7, .25, .1);
      } },
      // A round skipping off plating or a shield: a bright ping that whines away.
      ricochet: { gain: 1.6, gap: .05, dur: .5, level: (k, own) => (own ? 1 : .7) * clamp(k, .4, 1.2), make(v, t) {
        const p = jitter() * (.9 + Math.random() * .25);
        osc(v, 'sine', 3400 * p, 1250 * p, t, .38, .14, .002);
        osc(v, 'triangle', 5200 * p, 2500 * p, t, .16, .05, .002);
        hiss(v, 'white', 'bandpass', 4200 * p, 2200, 6, t, .05, .4);
        for (const [f, d, a] of [[2870, .2, .05], [4130, .14, .03]]) osc(v, 'sine', f * p, f * p * .98, t, d, a);
      } },
      // An energy bolt on metal: a spit of white noise frying away.
      sizzle: { gain: 1.4, gap: .05, dur: .6, level: (k, own) => (own ? 1 : .65) * clamp(k, .4, 1.2), make(v, t) {
        hiss(v, 'white', 'highpass', 5200, 2600, .7, t, .45, .3, .004);
        for (let i = 0; i < 7; i++) hiss(v, 'white', 'bandpass', 2500 + Math.random() * 4000, 3000, 5, t + Math.random() * .4, .015, .25);
        osc(v, 'sine', 240, 120, t, .12, .12);
      } },
      // Disruption crackle: a burst of electric snaps over a buzzing hum.
      zap: { gain: 1.5, gap: .06, dur: .5, level: (k, own) => (own ? 1 : .7) * clamp(k, .4, 1.2), make(v, t) {
        osc(lowpass(v, 2400), 'sawtooth', 120, 95, t, .35, .12, .005);
        osc(lowpass(v, 2400), 'square', 180, 150, t, .3, .05, .005);
        for (let i = 0; i < 9; i++) hiss(v, 'white', 'highpass', 3000, 3000, .7, t + Math.random() * .35, .01 + Math.random() * .015, .3 + Math.random() * .2);
      } },
      // Two hulls ramming.
      crunch: { gap: .1, dur: .9, wet: .4, make(v, t) {
        const gr = grit(v, 4);
        hiss(gr, 'brown', 'lowpass', 900, 120, .7, t, .5, 1);
        osc(gr, 'sine', 70, 30, t, .5, .9);
        for (const [f, d, a] of [[211, .8, .04], [347, .6, .03], [563, .45, .025]]) osc(v, 'sawtooth', f, f * .92, t, d, a);
      } },
      // An explosion, `k` its size: a pressure thump, the fireball, crackling debris and a rumble after.
      boom: { gap: .02, dur: k => .6 + 1.6 * Math.min(2, k), wet: .55, level: k => clamp(.45 + .35 * k, .4, 1.1), make(v, t, k = 1) {
        const s = clamp(k, .2, 2.2), p = jitter() / Math.sqrt(s), d = .5 + .9 * s, gr = grit(v, 3);
        osc(gr, 'sine', 80 * p, 22, t, d * .9, 1, .004);
        hiss(gr, 'brown', 'lowpass', 2400 * p, 90, .7, t, d * 1.2, 1, .003);
        hiss(v, 'white', 'bandpass', 3000 * p, 600, .9, t, .12, .5);
        for (let i = 0; i < 6 + 6 * s; i++) hiss(v, 'white', 'bandpass', 900 + Math.random() * 2300, 800, 4, t + .05 + Math.random() * d * .7, .03 + Math.random() * .04, .1 + .25 * Math.random());
        hiss(v, 'pink', 'lowpass', 500, 140, .7, t + .1, d * 1.4, .3, .15);
      } },
      // Boost: the drive kicking in under a rising roar.
      boost: { gap: .15, dur: .9, wet: .35, level: (k, own) => own ? 1 : .6, make(v, t) {
        osc(grit(v, 2), 'sine', 46, 120, t, .45, .9, .02);
        hiss(v, 'white', 'bandpass', 300, 3800, 1.2, t, .7, .6, .05);
        hiss(v, 'brown', 'lowpass', 600, 1400, .7, t, .5, .5, .02);
      } },
      // Boost cutting out on an empty bank: the drive sputtering.
      boostOut: { gain: 2.5, gap: .3, dur: .6, make(v, t) {
        for (let i = 0; i < 4; i++) hiss(v, 'brown', 'lowpass', 900, 300, 1, t + i * .09 + Math.random() * .03, .07, .6);
        osc(v, 'sawtooth', 220, 70, t, .35, .06);
      } },
      // A heavy hit on your own hull: a deep thud through the frame, metal groaning and debris rattling off the plating.
      bigHit: { gap: .12, dur: 1.4, wet: .5, level: k => clamp(.7 + .3 * k, .7, 1.3), make(v, t, k = 1) {
        const gr = grit(v, 5), s = clamp(k, .5, 1.5);
        osc(gr, 'sine', 95, 28, t, .55 * s, 1, .002);
        hiss(gr, 'brown', 'lowpass', 1800, 120, .8, t, .45 * s, 1, .002);
        hiss(v, 'white', 'bandpass', 4200, 1200, 1.5, t, .06, .6);
        // The frame groaning: two detuned saws bending down.
        osc(lowpass(v, 900), 'sawtooth', 132, 88, t + .08, .9, .16, .12);
        osc(lowpass(v, 900), 'sawtooth', 139, 84, t + .1, .85, .12, .14);
        for (let i = 0; i < 9; i++) hiss(v, 'white', 'bandpass', 2400 + Math.random() * 4000, 1500, 6, t + .06 + Math.random() * .7, .025 + Math.random() * .03, .12 + .2 * Math.random());
      } },
      // Hull critical: a two-tone klaxon, harsh and a little detuned.
      siren: { channel: 'radio', gain: 1.2, gap: 1.8, dur: 2.1, make(v, t) {
        const h = lowpass(v, 2600);
        for (let i = 0; i < 2; i++) {
          const at = t + i * 1;
          osc(h, 'sawtooth', 620, 620, at, .48, .16, .03); osc(h, 'sawtooth', 626, 626, at, .48, .12, .03);
          osc(h, 'sawtooth', 465, 465, at + .5, .48, .16, .03); osc(h, 'sawtooth', 469, 469, at + .5, .48, .12, .03);
        }
      } },
      // Shields down: a quick rising double chirp.
      shieldAlarm: { channel: 'radio', gain: 1.1, gap: 1.2, dur: .5, make(v, t) {
        for (const d of [0, .17]) { osc(v, 'square', 880, 1320, t + d, .12, .08, .005); osc(v, 'sine', 1760, 2640, t + d, .1, .06); }
      } },
      // An enemy ship destroyed: a crunch, a low boom swelling under it and a bright confirmation sting on top.
      kill: { gap: .15, dur: 2.2, wet: .6, level: k => clamp(.6 + .3 * k, .6, 1.3), make(v, t, k = 1) {
        const gr = grit(v, 4);
        osc(gr, 'sine', 70, 24, t, 1.2, 1, .01);
        hiss(gr, 'brown', 'lowpass', 900, 70, .7, t, 1.6, .9, .02);
        hiss(v, 'white', 'highpass', 6000, 2000, .7, t, .18, .4);
        // The sting: a quick rising fifth.
        const h = lowpass(v, 5000);
        osc(h, 'triangle', 523, 523, t + .08, .16, .22, .005);
        osc(h, 'triangle', 784, 784, t + .2, .42, .24, .005);
        osc(h, 'sine', 1568, 1568, t + .2, .5, .08, .01);
      } },
      // The last hostile down: a rising three-note fanfare over a low swell.
      victory: { channel: 'radio', gain: 1.3, gap: 2, dur: 2.2, make(v, t) {
        const h = lowpass(v, 4200);
        [[392, 0], [523, .16], [659, .32], [784, .5]].forEach(([f, d], i) => { osc(h, 'triangle', f, f, t + d, i === 3 ? 1.2 : .22, .2, .006); osc(h, 'sine', f * 2, f * 2, t + d, i === 3 ? 1 : .18, .05); });
        osc(v, 'sine', 98, 98, t + .5, 1.4, .25, .2);
      } },
      // An incoming hail: a comms chirp and a crackle of static.
      hail: { channel: 'radio', gain: 1.6, gap: .6, dur: .9, make(v, t) {
        hiss(v, 'white', 'bandpass', 2600, 900, 2, t, .5, .12);
        for (const [f, d] of [[1200, 0], [1600, .12], [1200, .24]]) osc(v, 'sine', f, f, t + d, .09, .1, .004);
      } },
    };
    function play(name, o = {}) {
      if (!ctx || ctx.state === 'closed') return;
      const r = RECIPES[name];
      if (!r) return;
      // The same sound twice within a few milliseconds adds nothing but noise.
      const now = ctx.currentTime, key = name + (o.own ? '*' : '');
      if (now - (gate.get(key) ?? -9) < r.gap) return;

      const tw = o.raw ? null : tweakOf(name);
      const k = o.k ?? 1, dur = (typeof r.dur === 'function' ? r.dur(k) : r.dur) * (tw?.stretch || 1);
      const hit=o.own&&['shield','armor','hull','crunch'].includes(name);
      if(hit&&g?.player&&Number.isFinite(o.x)){
        const p=g.player,side=(o.y-p.y)*Math.cos(p.a)-(o.x-p.x)*Math.sin(p.a);
        o.at={level:1,pan:clamp(side/(p.L*.27),-.84,.84)};
      }
      if(r.channel)o.channel=r.channel;
      if(miningCues.has(name))o.channel='mining';
      o.priority=hit||['siren','shieldAlarm','overload','jumpRelease','victory','kill'].includes(name);
      if(name==='boost'||name==='boostOut')o.channel='engine';
      const v = voice({ ...o, v: (o.v ?? 1) * (r.gain || 1) * (r.level ? r.level(k, o.own) : 1) * (r.fire && !o.own ? .6 : 1) * (tw?.vol ?? 1) }, dur,
        tw ? (r.wet ?? .25) * (tw.wet ?? 1) : r.wet);
      if(!v)return;
      gate.set(key,now);
      const t=now+.004;
      let dest=v;
      if(!o.own&&o.x!=null&&o.y!=null){
        const distance=Math.hypot(o.x-ear.x,o.y-ear.y)*ear.scale/ear.half;
        dest=lowpass(v,Math.max(350,15000/(1+distance*distance*4)));
        if ((name === 'boom' || name === 'seismicBoom') && distance < (name === 'seismicBoom' ? .95 : .65) && k >= 1) {
          out.engine.gain.setTargetAtTime(name === 'seismicBoom' ? .12 : .17, now, .018);
          out.engine.gain.setTargetAtTime(.42, now + (name === 'seismicBoom' ? .42 : .19), .32);
        }
      }
      if(r.fire&&o.own){
        // Acoustic fatigue follows firing cadence, independent of simulation stats.
        const heat=Math.min(1,(r.heat||0)*Math.exp(-Math.max(0,now-(r.last??now))*2)+.13);
        r.last=now;r.heat=heat;
        dest=lowpass(v,15000-heat*10800);
        hiss(v,'pink','bandpass',3300,740,2,t+.035,.24,heat*.13);
      }
      if(hit){
        osc(v,'sine',name==='shield'?126:93,39,t,.45,.25,.012);
        if(name==='shield')osc(v,'sine',826,405,t+.02,.32,.094,.007);
        else {
          hiss(v,'brown','bandpass',295,88,1.3,t+.018,.38,.50);
          osc(v,'triangle',147,76,t+.058,.18,.16,.005);
        }
      }
      if(o.own&&['cannon','rail','scatter','missile'].includes(name)){
        const heavy=name==='rail'||name==='scatter';
        osc(v,'sine',heavy?113:142,heavy?38:61,t,.22,heavy ? .36 : .18);
        hiss(v,'pink','bandpass',1480,430,2.1,t+(heavy?.19:.084),.095,.34);
      }
      if (!tw) { r.make(dest, t, k, o); return; }
      mod = modFor(tw, t, null);
      try { r.make(colour(dest, tw), t, k, o); } finally { mod = null; }
    }
    // The layers a recipe builds, for the sound lab: a dry run into a throwaway offline context.
    function layers(name, k = 1, own = false) {
      const r = RECIPES[name], real = ctx, log = [];
      if (!r || typeof OfflineAudioContext === 'undefined') return log;
      try {
        ctx = new OfflineAudioContext(1, 4410, 44100);
        for (const kind of ['white', 'pink', 'brown']) if (!buf[kind]) buf[kind] = noiseBuffer(kind, .1);
        if (!shaper) shaper = new Float32Array(1024).map((_, i) => Math.tanh(2.5 * (i / 1023 * 2 - 1)) / Math.tanh(2.5));
        mod = modFor({}, 0, log);
        r.make(ctx.destination, 0, k, { own });
      } catch {} finally { mod = null; ctx = real; }
      return log;
    }
    const tweaks = {
      get: name => structuredClone(tweakOf(name) || {}),
      set(name, tw) { if (tw) local[name] = tw; else delete local[name]; try { localStorage.setItem(TWEAK_KEY, JSON.stringify(local)); } catch {} },
      clear() { local = {}; try { localStorage.removeItem(TWEAK_KEY); } catch {} },
      edited: name => Boolean(local[name]),
      all: () => structuredClone({ ...BAKED, ...local }),
      names: () => Object.keys(RECIPES),
    };

    // Held voices. `chain` is a held voice's own level and pan, eased from frame to frame.
    function chain(wet,channel='combat') {
      const inp = ctx.createGain(), g = ctx.createGain();
      g.gain.value = 0; inp.connect(g);
      let tail = g;
      if (ctx.createStereoPanner) { tail = ctx.createStereoPanner(); g.connect(tail); }
      tail.connect(out[channel]);
      if(wet&&verb[channel]){const send=ctx.createGain();send.gain.value=wet;tail.connect(send);send.connect(verb[channel]);}
      return {
        in: inp,
        level(v, pan) { const n = ctx.currentTime; g.gain.setTargetAtTime(v, n, .06); if (tail.pan) tail.pan.setTargetAtTime(pan, n, .06); },
        fade() { g.gain.setTargetAtTime(0, ctx.currentTime, .08); },
      };
    }
    function loopNoise(dest, kind, type, f, q) {
      const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), gn = ctx.createGain();
      s.buffer = buf[kind]; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; gn.gain.value = 0;
      s.connect(fl); fl.connect(gn); gn.connect(dest); s.start(ctx.currentTime, Math.random() * 1.5);
      return { src: s, f: fl.frequency, g: gn.gain };
    }
    // An engine: a low rumble and a hiss that open up with the throttle, and a roar and sub-bass under boost.
    // Drive signatures are independent of hull. Remote sources share the same profiles.
    const motors={
      ion:   {base:62,rise:57,lag:.16,air:.09,partials:[[2,.085],[4.02,.042],[6,.018]]},
      racer: {base:87,rise:123,lag:.07,air:.17,partials:[[1.5,.075],[3,.048],[5.01,.028]]},
      heavy: {base:37,rise:32,lag:.32,air:.065,partials:[[1.06,.14],[2,.11],[3.02,.066]]}
    };
    function engineVoice(engine,environment=false) {
      const spec=motors[engine]||motors.ion;
      const bus=chain(0,environment?'world':'engine'),srcs=[];
      const body=loopNoise(bus.in,'brown','lowpass',200,.8);
      const air=loopNoise(bus.in,'pink','bandpass',900,.8);
      const roar=loopNoise(bus.in,'white','bandpass',1500,.7);
      srcs.push(body.src,air.src,roar.src);
      const harmonics=[[1,.24],...spec.partials].map(([ratio,amount])=>{
        const o=ctx.createOscillator(),gain=ctx.createGain();
        o.frequency.value=spec.base*ratio;gain.gain.value=0;
        o.connect(gain).connect(bus.in);o.start();srcs.push(o);
        return {o,gain,ratio,amount};
      });
      const echo=ctx.createDelay(.3),walls=ctx.createGain();
      echo.delayTime.value=.095;walls.gain.value=0;
      bus.in.connect(echo).connect(walls).connect(out.engine);
      let lastJet=0,lastThrust=0;
      return {
        set(level,pan,thrust,boost,info={}){
          const n=ctx.currentTime,go=(p,v,t=.09)=>p.setTargetAtTime(v,n,t);
          const rpm=(spec.base+spec.rise*(thrust+.48*boost))*(info.shift||1)*(info.reverse?.79:1);
          bus.level(level,pan);
          for(const {o,gain,ratio,amount} of harmonics){
            go(o.frequency,rpm*ratio,spec.lag*(thrust<lastThrust?2:1));
            go(gain.gain,amount*(.10+.56*thrust+.36*boost),spec.lag);
          }
          go(walls.gain,info.inside?level*.32:0,.23);
          go(body.g,.1+.45*thrust+.26*boost);go(body.f,130+rpm*2+340*boost);
          go(air.g,spec.air*thrust+.19*boost);go(air.f,450+rpm*4);
          go(roar.g,.14*boost+.18*(info.wind||0));go(roar.f,info.wind?360+info.wind*690:1550);
          const jet=info.strafe||0;
          if(jet!==lastJet&&jet){
            const v=voice({channel:'engine',at:{level,pan:jet*.8}},.28);
            if(v)hiss(v,'pink','bandpass',2200,430,1,n,.27,.54,.009);
          }
          if(lastThrust>.65&&thrust<.2)osc(bus.in,'sine',rpm*2,rpm,n,.44,.12,.028);
          lastJet=jet;lastThrust=thrust;
        },
        stop(){bus.fade();walls.gain.setTargetAtTime(0,ctx.currentTime,.04);for(const s of srcs)s.stop(ctx.currentTime+.5)}
      };
    }
    function spoolVoice(){
      const bus=chain(0,'engine'),srcs=[];
      for(const ratio of [1,1.018,2.99]){
        const source=ctx.createOscillator(),gain=ctx.createGain();
        source.type=ratio>2?'sine':'triangle';source.frequency.value=47*ratio;
        gain.gain.value=ratio>2?.054:.16;
        source.connect(gain).connect(bus.in);source.start();srcs.push(source);
      }
      const rush=loopNoise(bus.in,'pink','bandpass',180,.9);
      return {
        set(level,pan,q){
          const n=ctx.currentTime;
          bus.level(level*(.28+q*.72),pan);
          srcs.forEach((s,i)=>s.frequency.setTargetAtTime((47+q*q*107)*[1,1.018,2.99][i],n,.04));
          rush.g.setTargetAtTime(.14+q*.39,n,.05);
          rush.f.setTargetAtTime(170+q*q*1760,n,.05);
        },
        stop(){bus.fade();for(const s of [...srcs,rush.src])s.stop(ctx.currentTime+.4);}
      };
    }
    // Held beam voices:
    // - drill: industrial rotary-thermal rock cutter with chattering stone-grinding rumble and molten slag sizzle
    // - beam: focused crystal photonic hum with harmonic singing resonance when cutting
    // - leech: undulating bio-organic siphon tendril with wet pulsing drone
    function beamVoice(kind) {
      const bus = chain(kind === 'leech' ? .4 : .20, kind==='drill'?'mining':'combat'), srcs = [];
      if (kind === 'drill') {
        const drive = grit(bus.in, 2.2), trem = ctx.createGain(), lp = lowpass(trem, 820, 1.8);
        trem.gain.value = .72; trem.connect(drive);
        for (const [type, f, a] of [['sawtooth', 52, .34], ['sawtooth', 52.8, .3], ['triangle', 104.5, .2], ['sine', 312, .08], ['sine', 625, .045]]) {
          const o = ctx.createOscillator(), og = ctx.createGain();
          o.type = type; o.frequency.value = f; og.gain.value = a; o.connect(og); og.connect(lp); o.start(); srcs.push(o);
        }
        const lfo = ctx.createOscillator(), lg = ctx.createGain();
        lfo.frequency.value = 11; lg.gain.value = .24; lfo.connect(lg); lg.connect(trem.gain); lfo.start(); srcs.push(lfo);
        // Contact grinding rumble (chewing stone) + hot slag sizzle
        const grind = loopNoise(bus.in, 'brown', 'bandpass', 310, 1.4);
        const sizzle = loopNoise(bus.in, 'white', 'bandpass', 2400, 1.6);
        srcs.push(grind.src, sizzle.src);
        return {
          set(level, pan, hit, unused, info) {
            const n = ctx.currentTime;
            const material=matIndex(info.material || 'Rocky');
            bus.level(level * (hit ? .39 : .21), pan);
            lfo.frequency.setTargetAtTime(hit ? [14,21,11,8][material] : 9, n, .09);
            lg.gain.setTargetAtTime(hit ? .34 : .18, n, .09);
            lp.frequency.setTargetAtTime(hit ? 1280 : 680, n, .08);
            grind.g.setTargetAtTime(hit ? .95 : .06, n, .045);
            grind.f.setTargetAtTime(hit ? [340,780,530,155][material] : 240, n, .08);
            sizzle.f.setTargetAtTime([1800,3800,2700,920][material],n,.08);
            sizzle.g.setTargetAtTime(hit ? [.5,.42,.58,.19][material] : .04, n, .045);
          },
          stop() { bus.fade(); for (const s of srcs) s.stop(ctx.currentTime + .5); },
        };
      }
      if (kind === 'leech') {
        const trem = ctx.createGain(), lp = lowpass(trem, 1500, 2.4);
        trem.gain.value = .68; trem.connect(bus.in);
        for (const [type, f, a] of [['sine', 68, .36], ['sawtooth', 96.2, .22], ['triangle', 144, .14], ['sine', 274, .09]]) {
          const o = ctx.createOscillator(), og = ctx.createGain();
          o.type = type; o.frequency.value = f; og.gain.value = a; o.connect(og); og.connect(lp); o.start(); srcs.push(o);
        }
        const lfo = ctx.createOscillator(), lg = ctx.createGain();
        lfo.frequency.value = 5.5; lg.gain.value = .28; lfo.connect(lg); lg.connect(trem.gain); lfo.start(); srcs.push(lfo);
        const wet = loopNoise(bus.in, 'pink', 'bandpass', 980, 3.2);
        srcs.push(wet.src);
        return {
          set(level, pan, hit) {
            const n = ctx.currentTime;
            bus.level(level * (hit ? .38 : .24), pan);
            lfo.frequency.setTargetAtTime(hit ? 8.5 : 4.5, n, .12);
            wet.g.setTargetAtTime(hit ? .82 : .12, n, .05);
            wet.f.setTargetAtTime(hit ? 1320 : 760, n, .1);
          },
          stop() { bus.fade(); for (const s of srcs) s.stop(ctx.currentTime + .5); },
        };
      }
      // Concentrated Laser beam
      const trem = ctx.createGain(), lp = lowpass(trem, 2600, 1.8);
      trem.gain.value = .74; trem.connect(bus.in);
      for (const [type, f, a] of [['sawtooth', 108, .24], ['sawtooth', 108.8, .22], ['triangle', 216.5, .15], ['sine', 434, .12], ['sine', 869, .06]]) {
        const o = ctx.createOscillator(), og = ctx.createGain();
        o.type = type; o.frequency.value = f; og.gain.value = a; o.connect(og); og.connect(lp); o.start(); srcs.push(o);
      }
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 18; lg.gain.value = .22; lfo.connect(lg); lg.connect(trem.gain); lfo.start(); srcs.push(lfo);
      const sizzle = loopNoise(bus.in, 'white', 'bandpass', 3600, 1.8);
      srcs.push(sizzle.src);
      return {
        set(level, pan, hit) {
          const n = ctx.currentTime;
          bus.level(level * (hit ? .38 : .24), pan);
          lfo.frequency.setTargetAtTime(hit ? 27 : 16, n, .1);
          lp.frequency.setTargetAtTime(hit ? 3400 : 2100, n, .08);
          sizzle.g.setTargetAtTime(hit ? .95 : .06, n, .04);
        },
        stop() { bus.fade(); for (const s of srcs) s.stop(ctx.currentTime + .5); },
      };
    }
    // Keeps a held voice going this frame; `sweep` stops the ones nothing kept.
    function hold(key, kind, at, a = 0, b = 0, info={}) {
      if (!ctx || ctx.state === 'closed') return;
      let h = held.get(key);
      if (!h) {
        if (held.size >= 12) return;
        h = kind === 'engine' ? engineVoice(info.engine,info.environment) : kind==='spool'?spoolVoice():beamVoice(kind);
        held.set(key, h);
        if (kind !== 'engine'&&kind!=='spool') play('beamOn', { at, channel:kind==='drill'?'mining':'combat', v: .75, k: kind === 'drill' ? 1 : kind === 'leech' ? 2 : 0 });
      }
      h.seen = tick;
      h.set(at.level, at.pan, a, b, info);
    }
    function sweep() {
      for (const [key, h] of held) if (h.seen !== tick) { h.stop(); held.delete(key); }
      tick++;
    }

    // Plain tones and noise bursts for the cockpit's own beeps and alarms.
    function tone(f0, f1, dur, type = 'square', vol = .12) {
      if (!ctx || ctx.state === 'closed') return;
      const v = voice({ v: vol * .8, channel:'ui' }, dur, .15);
      if (v) osc(v, type, f0, Math.max(20, f1), ctx.currentTime, dur, 1, .004);
    }
    function noise(dur, freq, vol = .2) {
      if (!ctx || ctx.state === 'closed') return;
      const v = voice({ v: vol * .8 }, dur, .2);
      if (v) hiss(v, 'white', 'lowpass', freq, freq, .7, ctx.currentTime, dur, 1, .002);
    }
    function stop() {
      if (!ctx) return;
      held.clear(); gate.clear(); voices = 0;
      for(const r of Object.values(RECIPES)){r.heat=0;r.last=0;}
      ctx.close().catch(() => {}); ctx = null;
    }
    return { init, play, hold, sweep, listen, place, tone, noise, stop, layers, tweaks };
  })();

  // ---------- Art ----------
  const images = {};
  function image(src) {
    if (!images[src]) { const img = new Image(); img.src = src; images[src] = img; }
    return images[src];
  }
  const ready = img => img && img.complete && img.naturalWidth > 0;
  // HUD panels painted on the canvas take the cockpit theme's panel colour (read once per flight).
  const HUD_TONES = { panel: ['--pan-panel-bg', '#0a1019'], heading: ['--pan-heading', '#ffd59a'], ink: ['--pan-ink', '#c9d4e4'], muted: ['--pan-label-ink', '#7c8799'] };
  function hudTone(name) {
    if (!g) return HUD_TONES[name][1];
    if (!g.hudTones) {
      const css = getComputedStyle(document.documentElement);
      g.hudTones = Object.fromEntries(Object.entries(HUD_TONES).map(([key, [prop, fallback]]) => {
        const value = css.getPropertyValue(prop).trim();
        return [key, /^#[0-9a-f]{6}$/i.test(value) ? value : fallback];
      }));
    }
    return g.hudTones[name];
  }
  function hudInk(alpha) { return hudTone('panel') + alpha; }
  // One scale for everything: every hull, player or hostile, is drawn at its listed length (one world unit per
  // metre), and a weapon is the same size whatever hull carries it. Turrets grow with their grade; forward
  // (large) mounts are bigger than any turret. Fauna follow their own scale chart.
  const TURRET_SIZE = [20, 23, 26], LAUNCHER_SIZE = 22, LARGE_WEAPON_SIZE = 28;
  // Hull-art ships carry their guns at the ship bay's exterior proportions: each hull lists how wide its turret pads and
  // forward mounts are drawn, so a carrier's guns are big and a corsair's small. Sprite ships keep fixed sizes, and
  // living organs only outgrow theirs on the giants.
  const turretSize = (c, weapon) => c.img && !weapon.organic ? widthOf(c) * (c.art?.turret || .11)
    : weapon.organic ? TURRET_SIZE[0] * Math.max(1, c.L / 200)
    : weapon.mining || weapon.type === 'Missile' ? LAUNCHER_SIZE : TURRET_SIZE[weapon.tier] ?? TURRET_SIZE[0];
  const largeSize = c => c.img ? widthOf(c) * (c.art?.gun || .17) : LARGE_WEAPON_SIZE;
  // Shield colours by type: a full 360° bubble is violet, a directional arc is red.
  const shieldRGB = s => s.arc >= 360 ? '178,132,255' : '255,86,86';
  const shieldHex = s => s.arc >= 360 ? '#b484ff' : '#ff5a5a';

  // ---------- Player settings: key bindings, weapon fire modes and the simulator loadout ----------
  const SETTINGS_KEY = 'frontier-combat-settings';
  const ACTIONS = [['thrust', 'Thrust', 'w'], ['reverse', 'Reverse', 's'], ['left', 'Turn left', 'a'], ['right', 'Turn right', 'd'],
    ['strafeLeft', 'Strafe left', 'q'], ['strafeRight', 'Strafe right', 'e'], ['shield', 'Raise or lower shields', 'f'], ['charge', 'Charge shields from the capacitor', 'c'],
    ['boost', 'Boost (drains capacitor)', 'shift'], ['brake', 'Brake', 'x'], ['autofire', 'Autofire all weapons', 'v'], ['mark', 'Mark or clear a target', 't'], ['missile', 'Launch missile / throw Seismic Charge', ' '], ['jump', 'Spool jump drive', 'j'], ['scan', 'Scan a rock (mining)', 'r'], ['automine', 'Auto mine (mining)', 'g']];
  const DEFAULT_KEYS = Object.fromEntries(ACTIONS.map(([id, , key]) => [id, key]));
  function settings() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch {}
    const loadout = saved.loadout || null;
    if(loadout?.hull===1)loadout.hull=0;
    return { keys: { ...DEFAULT_KEYS, ...(saved.keys || {}) }, fire: saved.fire || {}, orders: saved.orders || {}, loadout, mining: { material: 'Rocky', kind: 'narrow', nest: false, pirates: 'chance', ...(saved.mining || {}) } };
  }
  function saveSettings(next) {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch {}
  }
  const keyLabel = key => key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1);
  const weaponKey = (state, kind, point) => (globalThis.Frontier.logistics.hulls[state.hull ?? 0]?.id || 'ship') + '/' + kind + '/' + point;
  // A weapon fires on its own ('auto'), or by hand in group 1 (left mouse, the default) or group 2 (right mouse).
  const FIRE_MODES = [['1', 'Group 1', 'Fires while you hold the left mouse button'], ['2', 'Group 2', 'Fires while you hold the right mouse button'], ['auto', 'Auto', 'Fires at the target on its own']];
  const fireMode = saved => ({ auto: saved === 'auto', group: saved === '2' ? 2 : 1 });
  const fireModeOf = w => w.auto ? 'auto' : String(w.group);
  // Match fire groups' per-hull mount keys, including empty gaps. One control
  // lets a gunner take over immediately or hands the gun back to a mouse group.
  const ORDERS = {
    nearest: ['Auto · Nearest', 'AUTO'], fighters: ['Auto · Fighters', 'FTR'],
    capitals: ['Auto · Capitals', 'CAP'], missiles: ['Auto · Missiles', 'DEF'],
    marked: ['Auto · Marked target', 'MARK']
  };
  function orderSelect(key, mode, order, name) {
    const selected = mode === 'auto' ? order || 'nearest' : mode;
    const entries = [['1', ['Manual · Group 1']], ['2', ['Manual · Group 2']], ...Object.entries(ORDERS)];
    return '<select aria-label="Orders for ' + name + '" data-gun-order="' + key + '">' +
      entries.map(([id, [label]]) => '<option value="' + id + '"' + (selected === id ? ' selected' : '') + '>' + label + '</option>').join('') + '</select>';
  }
  function orderControl(s, mount) {
    const key = weaponKey(s,mount.kind,mount.point), prefs = settings();
    return '<label>Orders ' + orderSelect(key, prefs.fire[key] || '1', prefs.orders[key], mount.weapon.name) + '</label>';
  }
  document.addEventListener('change', event => {
    const field = event.target, key = field.dataset?.gunOrder;
    if (!key) return;
    const prefs = settings(), auto = Object.hasOwn(ORDERS, field.value);
    const mode = auto ? 'auto' : field.value;
    if (mode !== '1' && mode !== '2' && !auto) return;
    prefs.fire[key] = mode;
    if (auto) prefs.orders[key] = field.value;
    saveSettings(prefs);
    const gun = g?.player.weapons.find(w => w.key === key);
    if (gun) Object.assign(gun, fireMode(mode), { order: prefs.orders[key] });
    for (const other of document.querySelectorAll('select[data-gun-order]')) {
      if (other !== field && other.dataset.gunOrder === key) other.value = field.value;
    }
  });
  const crewedGun = w => w.key && !w.mining && !w.gun.ram && !w.gun.seismic;
  function showOrders() {
    togglePause(true);
    if (!g?.paused) return;
    const list = g.player.weapons.map((w, i) => !crewedGun(w) ? '' :
      '<div style="align-items:center"><dt>' + (i + 1) + ' · ' + w.name + '</dt><dd>' +
      orderSelect(w.key, fireModeOf(w), w.order, w.name) + '</dd></div>').join('');
    g.dom.panel.innerHTML = '<h2>Gunner orders</h2><dl class="sc-keys" style="max-height:43vh;overflow:auto">' + list + '</dl>' +
      '<p><kbd>' + keyLabel(g.binds.mark) + '</kbd> marks a ship under your cursor. If a priority is out of range, gunners resume normal targeting. Aim fixed guns with the bow.</p>' +
      (g.autofire ? '<p>Autofire overrides manual groups until you switch it off.</p>' : '') +
      (g.net ? '<p>Online combat continues while you give orders.</p>' : '') +
      '<div class="actions"><button type="button" class="primary" data-sc="resume">Resume</button></div>';
    g.dom.panel.querySelector('button').focus();
  }


  function grime(ctx, w, h, seed = 1, amount = .18) {
    let s = seed * 9301 + 49297;
    const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    ctx.save(); ctx.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < w * h / 18; i++) {
      ctx.globalAlpha = r() * amount;
      ctx.fillStyle = r() < .5 ? '#000' : r() < .5 ? '#6b3a1e' : '#c9b9a0';
      ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
    }
    ctx.restore();
  }
  function sprite(w, h, draw) {
    const c = document.createElement('canvas'), k = 2;
    c.width = w * k; c.height = h * k;
    const ctx = c.getContext('2d'); ctx.scale(k, k);
    draw(ctx, w, h);
    return c;
  }
  const poly = (ctx, pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); };
  // Sprites face up (-y), like the ship art.
  function bioshipSprite() {
    return sprite(84, 134, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#2c3f4a'); g.addColorStop(.5, '#4d6a6c'); g.addColorStop(1, '#2c3f4a');
      ctx.fillStyle = '#3a2b4c';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(42 + s * 26, 70, 16, 34, s * .35, 0, TAU); ctx.fill(); }
      ctx.beginPath(); ctx.moveTo(42, 2); ctx.bezierCurveTo(74, 20, 74, 90, 46, 126); ctx.lineTo(38, 126); ctx.bezierCurveTo(10, 90, 10, 20, 42, 2);
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#141c22'; ctx.lineWidth = 2; ctx.stroke();
      for (let i = 0; i < 7; i++) {
        const y = 22 + i * 13, rx = 20 - Math.abs(i - 2) * 2.2;
        ctx.beginPath(); ctx.ellipse(42, y, rx, 7, 0, Math.PI, TAU); ctx.fillStyle = i % 2 ? '#587a78' : '#4a6a6a'; ctx.fill();
        ctx.strokeStyle = '#1b2a2e'; ctx.lineWidth = 1.2; ctx.stroke();
      }
      ctx.strokeStyle = '#a7ff8f'; ctx.globalAlpha = .55; ctx.lineWidth = 1;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(42, 18); ctx.quadraticCurveTo(42 + s * 22, 60, 42 + s * 8, 112); ctx.stroke(); }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ff6fd8'; ctx.beginPath(); ctx.ellipse(42, 62, 6, 9, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#d9ff6a'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(42 + s * 9, 16, 3, 0, TAU); ctx.fill(); }
      ctx.strokeStyle = '#2c3f4a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(42 + s * 8, 10); ctx.quadraticCurveTo(42 + s * 18, -2, 42 + s * 6, -6); ctx.stroke(); }
      grime(ctx, w, h, 3, .2);
    });
  }
  function dummySprite() {
    return sprite(110, 110, (ctx, w, h) => {
      ctx.fillStyle = '#2d3135'; ctx.fillRect(8, 8, 94, 94);
      // Plating thickness shows the facing: heavy front, standard starboard, light port and rear.
      ctx.fillStyle = '#6d7277'; ctx.fillRect(4, 0, 102, 14);
      ctx.fillStyle = '#585c60'; ctx.fillRect(96, 10, 10, 90);
      ctx.fillStyle = '#44484c'; ctx.fillRect(4, 10, 6, 90); ctx.fillRect(4, 100, 102, 6);
      ctx.save(); ctx.beginPath(); ctx.rect(4, 0, 102, 14); ctx.clip();
      ctx.fillStyle = '#d6a22b'; for (let x = -10; x < 110; x += 14) { poly(ctx, [[x, 14], [x + 7, 14], [x + 21, 0], [x + 14, 0]]); ctx.fill(); }
      ctx.restore();
      for (const [r, c] of [[34, '#8a2b22'], [26, '#d9d2c4'], [18, '#8a2b22'], [10, '#d9d2c4'], [4, '#8a2b22']]) {
        ctx.beginPath(); ctx.arc(55, 56, r, 0, TAU); ctx.fillStyle = c; ctx.fill();
      }
      ctx.strokeStyle = '#1a1c1e'; ctx.lineWidth = 1;
      for (const v of [30, 80]) { ctx.beginPath(); ctx.moveTo(10, v); ctx.lineTo(96, v); ctx.moveTo(v, 14); ctx.lineTo(v, 100); ctx.stroke(); }
      ctx.fillStyle = '#ffcc55'; for (const [x, y] of [[12, 18], [92, 18], [12, 94], [92, 94]]) ctx.fillRect(x, y, 4, 4);
      grime(ctx, w, h, 11, .3);
    });
  }

  // ---------- Craft ----------
  function plating(parts, armor, scale = 1) {
    return Object.fromEntries(FACINGS.map(facing => {
      const id = armor[facing] || 'standard', part = parts?.[id] || { name: 'Plating', hull: 8 }, kind = PLATING[id] || PLATING.standard;
      const max = Math.round(part.hull * kind.scale * scale);
      return [facing, { id, name: part.name, max, hp: max, mult: kind.mult, flash: 0 }];
    }));
  }
  function playerCraft(state, practice, mining) {
    const F = globalThis.Frontier;
    const fit = F.modules.stats(state), assembly = F.modules.assemblyOf(state);
    const art = fittingHullArt(state) || fleetHullArt('pathfinder', assembly.engine);
    const hull = practice ? fit.hull : (state.battle?.hull ?? state.hullHP ?? fit.hull);
    const prefs = settings();
    // Mining hardware that only works on rock (the Seismic Charge) comes along on mining runs and stays home in a fight.
    const weapons = F.modules.mountedWeapons(state).filter(({weapon})=>!weapon.fittingOnly||mining&&weapon.miningHardware).map(({kind,tier,point,weapon:w}) => {
      const fixed=kind==='largeWeapon',key=weaponKey(state,kind,point);
      const gun=fixed?{...LARGE_GUNS[tier],charge:w.charge,rounds:w.rounds}:w.miningYield?MINING_LASER:GUNS[w.type];
      const mount=(fixed?art.underslung:art.shoulders)[point]||[.5,.1];
      return { tier,fixed,mining:Boolean(w.miningYield),miningYield:w.miningYield||0,name:w.name,type:w.type,gun,power:w.power*(F.career?.has(state,'weapons-tuning')?1.1:1),
        mount,post:kind+':'+point,angle:0,cooldown:rand(0,.2),flash:0,key,order:prefs.orders[key],...fireMode(prefs.fire[key]) };
    });
    // A Prospector survey bay scans every rock in a wide radius on its own.
    const prospector = (F.modules.layout(state).grid || []).some(item => item.kind === 'survey' && F.modules.specs.survey[item.tier]?.surveyLevel === 0);
    return {
      side: 'player', utilityFactor:fit.utilityFactor, engine: assembly.engine, name: logisticsName(state), L: art.length || 104, art, img: image(art.src),
      x: 0, y: 260, vx: 0, vy: 0, a: -Math.PI / 2, va: 0,
      ...drive(fit.driveMass || fit.mass || 40, fit.thrust || 10, art.length || 104), driveMass:fit.driveMass, miningFactor:fit.mining, mass: fit.mass || 40, thrust: fit.thrust || 10,
      hullMax: fit.hull, hull: clamp(hull, 1, fit.hull),
      armor: plating(F.modules.shipParts.armor, F.modules.armorOf(assembly)),
      shield: fit.shield ? { max: fit.shield * 4, hp: fit.shield * 4, regen: fit.recharge * 2.2, arc: fit.shieldArc || 360, up: true, dir: 0, overload: 0, flash: 0, lastHit: -9 } : null,
      counters: fit.countermeasures || {}, weapons, missileCooldown: 0,
      // Kinetic slugs and missiles come from the ship's magazines; practice runs start full and save nothing.
      ammo: practice ? F.modules.magazines(state) : F.modules.ammoOf(state), ammoMax: F.modules.magazines(state),
      // Energy weapons and disruptors draw on the capacitor bank, which the power cells recharge.
      cap: { max: Math.max(24, (fit.supply || 6) * 8), hp: Math.max(24, (fit.supply || 6) * 8), regen: fit.capRegen, flash: 0 },
      input: { thrust: 0, strafe: 0, turn: 0 }, prospector,
    };
  }
  // Crew aboard: the engineer tunes regen, the pilot the drive. Gunner bonuses apply as auto weapons fire. A hull flown
  // with required seats empty loses thrust, capacitor recharge and automatic turret fire (`short`).
  function crewBonus(state) {
    const C = globalThis.FrontierCrew;
    return C && state ? { ...C.bonuses(state), gunners: C.gunBonuses(state), short: C.manning(state).penalty } : {};
  }
  function applyCrew(c, b) {
    if (!b) return c;
    const manned = 1 - (b.short || 0);
    c.cap.regen *= (1 + (b.capRegen || 0)) * manned;
    if (c.shield) c.shield.regen *= 1 + (b.shieldRegen || 0);
    if (b.thrust || b.turn || b.short) {
      Object.assign(c, drive(c.driveMass || c.mass, c.thrust * (1 + (b.thrust || 0)) * manned, c.L));
      c.turn *= 1 + (b.turn || 0); c.turnAccel *= 1 + (b.turn || 0);
    }
    return c;
  }
  // A contracted mercenary flies one of the pirate frames as a wingman, its guns and hull growing with its level.
  function mercCraft(m) {
    const cls = ENEMY_CLASSES.Pirate.find(c => c.id === m.ship?.cls) || ENEMY_CLASSES.Pirate[0];
    const c = enemyCraft('Pirate', cls), lv = m.level || 1;
    for (const w of c.weapons) w.power = w.power / HOSTILE_POWER * (.42 + .05 * lv);
    const hull = Math.round(c.hullMax / HOSTILE_HULL * (.8 + .07 * lv));
    const C = globalThis.FrontierCrew;
    return Object.assign(c, { side: 'player', kind: 'Merc', npc: true, merc: m, name: '“' + m.nick + '” · ' + (m.ship?.name || cls.name), hullMax: hull, hull,
      x: -230, y: 300, a: -Math.PI / 2, weak: null, resist: null, brain: 'close', range: Math.min(cls.range, 520), tag: C ? C.displayName(m) : m.nick });
  }
  // Fauna are craft like any other, so they fly, take hits and show damage through the same code. Gnawers carry a
  // thin chitin shell on every side; the World-Maw's jaws are armoured and its magma-cracked rear is not.
  function faunaCraft(id, index = 0, count = 1) {
    const def = FAUNA[id], maw = id === 'maw';
    const shell = (hp, mult) => ({ max: hp, hp, mult, flash: 0, id: 'chitin', name: 'Chitin' });
    const ring = TAU * index / count + rand(-.3, .3), spread = maw ? 0 : rand(620, 900);
    return { side: 'enemy', kind: 'Fauna', fauna: id, name: def.name, L: def.L, hitW: def.hitW, img: image(def.src), art: { nozzles: [] },
      x: maw ? 0 : Math.cos(ring) * spread, y: maw ? -1500 : -260 + Math.sin(ring) * spread, vx: 0, vy: 0, a: maw ? Math.PI / 2 : ring + Math.PI, va: 0,
      input: { thrust: 0, strafe: 0, turn: 0 }, accel: def.accel, top: def.top * (maw ? 1 : rand(.9, 1.1)), turn: def.turn, turnAccel: def.turnAccel,
      mass: def.mass, thrust: 0, hullMax: def.hp, hull: def.hp, weak: def.weak, resist: def.resist, counters: {}, quiet: !maw,
      armor: maw ? { front: shell(260, .5), right: shell(180, .7), left: shell(180, .7), rear: shell(70, 1) }
        : Object.fromEntries(FACINGS.map(f => [f, shell(def.chitin, 1)])),
      shield: null, weapons: [], cap: { max: 1, hp: 1, regen: 0, flash: 0 }, ammo: {}, ammoMax: {},
      biteCd: rand(0, 1), swarmAngle: rand(-1, 1), latched: null, lashCd: 0, gulp: 0, mawPhase: rand(0, TAU), mawJaw: .42, mawBend: 0, intro: maw
        ? 'A rogue planetoid is moving. It is the World-Maw. Stay out of its gullet and burn hard if it pulls.'
        : count > 1 ? 'Ferrite Gnawers: ' + count + ' of them. They latch on and chew. Raise shields to throw them off.' : 'Ferrite Gnawer.' };
  }
  // Mass is the ship's inertia. Thrust over mass sets acceleration and top speed. Turning also pays for length:
  // a long hull's moment of inertia grows with mass × length², so a loaded battleship swings round slowly and
  // drifts far once it stops thrusting.
  function drive(mass, thrust, length = 104) {
    // Ease toward minimum acceleration so power changes still matter under heavy freight.
    const raw = thrust / mass, spin = raw / (length / 104) ** 2;
    const ratio = raw < .06 ? .03 + raw * raw / .12 : Math.min(raw, 1.2);
    return { accel: 760 * ratio, top: 50 + 410 * Math.sqrt(ratio), turn: .3 + 3 * Math.sqrt(clamp(spin, .01, 1)),
      turnAccel: clamp(27 * spin, .45, 16) };
  }
  // Weight class for the HUD and the simulator readout.
  function weightClass(mass) {
    return mass < 35 ? 'Light' : mass < 55 ? 'Medium' : mass < 85 ? 'Heavy' : 'Super-heavy';
  }
  // Impulse each damage type carries into the hull it hits, per point of damage. Divided by the target's mass,
  // so rail slugs shove a light hull around and barely nudge a battleship.
  const KNOCK = { Kinetic: 16, Energy: 2, Disruption: 5, Missile: 22, Acid: 3 };
  function shove(c, impulse, dx, dy) {
    if (!c.accel || !impulse) return;
    const d = Math.hypot(dx, dy) || 1, dv = impulse / c.mass;
    c.vx += dx / d * dv; c.vy += dy / d * dv;
  }
  function logisticsName(state) {
    try {
      const F = globalThis.Frontier, registry = F.modules.paintOf(state).registry;
      return F.logistics.hulls[state.hull ?? 0].name + (registry ? ' ' + registry : '');
    } catch { return 'Pathfinder'; }
  }
  function enemyCraft(kind, cls) {
    const F = globalThis.Frontier, stats = F?.opponents?.[kind] || { hp: 36, weak: 'Disruption', resist: 'Energy' };
    const parts = { light: { name: 'Light plating', hull: 5 }, standard: { name: 'Standard plating', hull: 8 }, heavy: { name: 'Heavy plating', hull: 16 } };
    const base = { side: 'enemy', kind, x: rand(-160, 160), y: -430 - Math.max(0, ((cls?.L || 0) - 200) * .8), vx: 0, vy: 0, a: Math.PI / 2, va: 0, input: { thrust: 0, strafe: 0, turn: 0 },
      weak: stats.weak, resist: stats.resist, counters: {}, missileCooldown: 6, orbit: Math.random() < .5 ? 1 : -1, orbitTimer: rand(4, 7), brain: 'close', brainTimer: 0 };
    if (kind === 'Dummy') return { ...base, name: 'Target dummy', L: 112, W: 112, sprite: dummySprite(), x: 0, y: -90, a: Math.PI / 2,
      accel: 0, top: 0, turn: .25, turnAccel: .5, mass: 220, thrust: 0, hullMax: 260, hull: 260, weak: null, resist: null,
      armor: plating(parts, { front: 'heavy', right: 'standard', left: 'light', rear: 'light' }, 1.6),
      shield: { max: 70, hp: 70, regen: 9, arc: 360, up: true, dir: 0, overload: 0, flash: 0, lastHit: -9 }, weapons: [],
      cap: { max: 1, hp: 1, regen: 0, flash: 0 }, ammo: {}, ammoMax: {} };
    // Hostile ships carry real loadouts: pirates the player's own weapons and shields, aliens their grown organs.
    const def = cls || ENEMY_CLASSES[kind === 'Alien' ? 'Alien' : 'Pirate'][1];
    const specs = F.modules.specs, alien = kind === 'Alien';
    const weapon = ([id, mount], fixed) => {
      const bio = alien ? ALIEN_GUNS[id] : null, spec = bio || (fixed ? specs.largeWeapon[id] : specs.weapon[id]);
      const gun = bio || (fixed ? { ...LARGE_GUNS[id], charge: spec.charge, rounds: spec.rounds } : GUNS[spec.type]);
      return { tier: bio ? 0 : id, fixed, organic: Boolean(bio), mining: false, name: spec.name, type: spec.type, gun, power: spec.power * HOSTILE_POWER,
        mount, angle: 0, cooldown: rand(.6, 1.6), flash: 0, auto: true };
    };
    const shieldSpec = alien || def.shield == null ? null : specs.shield[def.shield];
    const shieldMax = shieldSpec ? (shieldSpec.shield + (def.shieldBonus || 0)) * 4 : 0;
    return { ...base, cls: def.id, name: def.name, intro: def.intro, L: def.L, W: def.W,
      img: def.src ? image(def.src) : null, sprite: def.src ? null : bioshipSprite(), art: { nozzles: def.nozzles || [], flame: def.flame, turret: def.turret, gun: def.gun }, brood: def.brood ? { ...def.brood, next: 7, hatched: 0 } : null,
      ...drive(def.mass, def.thrust, def.L), mass: def.mass, thrust: def.thrust,
      hullMax: Math.round(stats.hp * def.hp * HOSTILE_HULL), hull: Math.round(stats.hp * def.hp * HOSTILE_HULL), regrow: def.regrow, range: def.range,
      armor: plating(parts, def.armor, (.7 + def.hp / 10) * HOSTILE_PLATE),
      shield: shieldSpec ? { max: shieldMax * HOSTILE_SHIELD, hp: shieldMax * HOSTILE_SHIELD, regen: shieldSpec.recharge * 2.2, arc: shieldSpec.arc || 360, up: true, dir: 0, overload: 0, flash: 0, lastHit: -9 } : null,
      weapons: [...def.turrets.map(t => weapon(t, false)), ...def.fixed.map(t => weapon(t, true))],
      cap: { max: def.cap[0], hp: def.cap[0], regen: def.cap[1], flash: 0 },
      ammo: { ...(def.ammo || {}) }, ammoMax: { ...(def.ammo || {}) } };
  }
  // The same hull and hardpoints seen in the traffic lane, with a defensive fit.
  // Port patrols also fly faction hulls that aren't in the player shipyard.
  function trafficCraft(t) {
    const patrol = t.kind === 'patrol', miner = t.kind === 'miner', rescue = t.mode === 'assist';
    const id = t.sprite.replace(/-ion$/, '');
    const frame = Frontier.logistics.hulls.find(h => h?.id === id);
    const art = fleetHullArt(id) || {
      src: t.sprite.slice(1) + '.webp', length: t.sprite.endsWith('tollkeeper') ? 310 : 240,
      shoulders: [[.31, .35], [.69, .35]], nozzles: [[.33, .95], [.67, .95]], flame: '#ffab64',
    };
    const pads = miner ? FIGHTERS.mule.turrets : art.shoulders.map((pad, i) => [patrol && !i ? 1 : 0, pad]);
    const spec = { ...ENEMY_CLASSES.Pirate[patrol ? 1 : 0], ...art, id, name: t.name, L: art.length,
      mass: frame?.mass || (patrol ? 100 : 115), thrust: frame?.thrust || 20,
      hp: patrol ? 4.5 : miner ? 1.4 : 2.8, range: patrol ? 460 : 610,
      turrets: rescue ? pads.slice(0, 1) : pads, fixed: [],
      intro: t.name + ' is returning fire.' };
    const ship = enemyCraft('Pirate', spec);
    ship.npc = true;
    if (rescue) {
      Object.assign(ship, { side: 'player', x: -250, y: -70, a: -.75 });
      for (const w of ship.weapons) w.power *= .6;
    }
    return ship;
  }
  // Some classes never fly alone: a spore mite arrives with its pack, spread out so they do not stack.
  function enemyGroup(kind, cls) {
    return Array.from({ length: cls?.pack || 1 }, (_, i) => {
      const c = enemyCraft(kind, cls);
      if (i) { c.x += (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 120; c.y -= 60 * i; }
      return c;
    });
  }
  const widthOf = c => c.W || (c.img && ready(c.img) ? c.L * c.img.naturalWidth / c.img.naturalHeight : c.L * .61);
  // The body that takes hits can be narrower than the art: the World-Maw's fins are not hull.
  const hitWidth = c => c.hitW || widthOf(c);
  // A point in the craft's frame: forward is +f, starboard is +s.
  function local(c, x, y) {
    const dx = x - c.x, dy = y - c.y, ca = Math.cos(c.a), sa = Math.sin(c.a);
    const f = dx * ca + dy * sa, s = -dx * sa + dy * ca;
    return { f, s, x: f, y: s };
  }
  function world(c, f, s) {
    const ca = Math.cos(c.a), sa = Math.sin(c.a);
    return { x: c.x + f * ca - s * sa, y: c.y + f * sa + s * ca };
  }
  // Art fractions (u across, v down the image) to world space.
  const artPoint = (c, u, v) => world(c, (.5 - v) * c.L, (u - .5) * widthOf(c));
  function facingOf(c, x, y) {
    const p = local(c, x, y), a = Math.atan2(p.s / (hitWidth(c) / 2), p.f / (c.L / 2));
    if (Math.abs(a) <= Math.PI / 4) return 'front';
    if (Math.abs(a) >= Math.PI * 3 / 4) return 'rear';
    return a > 0 ? 'right' : 'left';
  }
  function insideHull(c, x, y) {
    const p = local(c, x, y), w = hitWidth(c);
    return (p.f / (c.L / 2)) ** 2 + (p.s / (w / 2)) ** 2 <= 1;
  }
  // A directional shield projects further out than a bubble, so it stands clearly in front of the bow.
  const shieldRadius = c => Math.max(c.L, widthOf(c)) * .62 * (c.shield && c.shield.arc < 360 ? 1.45 : 1);
  function shieldCovers(c, x, y) {
    const s = c.shield;
    if (!s || !s.up || s.overload > 0 || s.hp <= 0) return false;
    if (Math.hypot(x - c.x, y - c.y) > shieldRadius(c)) return false;
    return s.arc >= 360 || Math.abs(wrap(Math.atan2(y - c.y, x - c.x) - s.dir)) <= s.arc * Math.PI / 360;
  }

  // ---------- Game ----------
  let g = null;
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Operations use the ordinary pilot, AI, weapons, cover and damage simulation.
  function startOperation(op) {
    const salvage=op.side==='convoy',escort=op.side==='escort';
    const team=salvage||escort?0:op.side;
    const m=g.operation={team,salvage,escort,arrivals:[],carriers:[],freighters:[],next:3,wave:0,scan:0,
      fleets:salvage||escort?null:op.sides,names:salvage||escort?['Relief wing','Raiders']:op.sides.map(id=>Frontier.factionNames[id])};
    g.player.team=team;
    m.ships=[g.player];
    g.zoom=salvage ? .55 : .44;
    if(salvage){
      const sites=[[0,-260],[-560,-540],[600,-550],[790,50],[-780,0],[460,655],[-460,700]];
      for(const [x,y] of sites.slice(0,op.action==='record'?1:7)){
        const prop=wreckProp(g.options.state);
        Object.assign(prop,{x,y});g.props.push(prop);
      }
      m.beacon=g.props[0];
      g.player.y=360;
      m.title=op.action==='record'?'Recover the flight recorder':'Read the convoy cargo seals';
      m.next=1.5;
    }else if(escort){
      m.title='Escort a relief freighter through the gate';
      for(const x of [-270,270])operationShip(0,'transport',x,320);
      operationShip(1,'scout',0,-740);
    }else{
      m.title=team===2?'Destroy both carriers':'Protect '+m.names[team]+' · destroy the opposing carrier';
      // West and east are fixed deployment lanes. A rogue enters from the south.
      m.battleRadius=5200;
      const flank=team===0?-1:team===1?1:0;
      Object.assign(g.player,{x:flank*1650,y:flank?0:1450,a:flank<0?0:flank>0?Math.PI:-Math.PI/2});
      for(const side of [0,1]){
        const scout=operationShip(side,'scout',side?850:-850,0);
        scout.a=side?Math.PI:0;
      }
    }
    g.enemy=focus();
  }
  // Each power in the war flies its own yards' hulls. Everyone else buys Frontier Ironworks frames.
  const FACTION_FLEET={
    vane_krupp:{scout:'rivet',frigate:'kiln',capital:'foundry',carrier:'gantry'},
    freehold:{scout:'celeste',frigate:'charter',capital:'sovereign',carrier:'ark'},
    meridian_drift:{scout:'wraith',frigate:'spectre',capital:'citadel',carrier:'supercarrier'},
  };
  const OTHER_FLEETS=[{scout:'pathfinder',frigate:'vanguard',capital:'citadel',carrier:'supercarrier'},{scout:'solstice',frigate:'vanguard',capital:'citadel',carrier:'supercarrier'}];
  function operationShip(team,role,x,y){
    const m=g.operation;
    const defs=ENEMY_CLASSES.Pirate;
    const carrier=role==='carrier',transport=role==='transport',capital=role==='capital';
    const spec={...defs[carrier||capital?3:role==='frigate'?1:0]};
    if(!m.escort&&!m.salvage||transport){
      const fleet=FACTION_FLEET[m.fleets?.[team]]||OTHER_FLEETS[team]||OTHER_FLEETS[0];
      const art=fleetHullArt(transport?'bulk-hauler':fleet[role]), pads=[...art.shoulders,...art.underslung];
      Object.assign(spec,{src:art.src,nozzles:art.nozzles,flame:art.flame,turret:art.turret,gun:art.gun});
      // The class's guns, moved on to this hull's own pads.
      if(carrier)Object.assign(spec,{L:art.length,mass:560,thrust:34,hp:18,range:850,cap:[200,35],fixed:[],ammo:{Kinetic:160},
        turrets:art.shoulders.map((pad,i)=>[i===2||i===3?1:0,pad])});
      else if(!transport)Object.assign(spec,{turrets:spec.turrets.slice(0,Math.max(2,art.shoulders.length)).map(([tier],i)=>[tier,pads[i%pads.length]]),
        fixed:art.underslung.length?spec.fixed.map(([tier],i)=>[tier,art.underslung[i%art.underslung.length]]):[]});
      if(capital)spec.L=art.length;
    }
    if(role==='frigate')spec.L=200;
    if(transport)Object.assign(spec,{L:300,hp:7,turrets:[],fixed:[],mass:115,thrust:24});
    const c=enemyCraft('Pirate',spec);
    // Eight turrets hit no harder than the six these carriers used to have.
    if(carrier)for(const w of c.weapons)w.power*=6/c.weapons.length;
    const friendly=team===m.team;
    Object.assign(c,{x,y,team,role,npc:true,side:friendly?'player':'enemy',
      name:transport?'Relief freighter':m.names[team]+' · '+role,a:transport?-Math.PI/2:Math.atan2(g.player.y-y,g.player.x-x)});
    (friendly?g.allies:g.hostiles).push(c);
    if(carrier)m.carriers.push(c);
    if(transport)m.freighters.push(c);
    return c;
  }
  function operationOpponents(c){
    return g.operation.ships.filter(t=>live(t)&&t.team!==c.team);
  }
  function operationThink(c,dt){
    if(c.bay?.homing){c.target=c.prey=null;homeThink(c);return;}
    if(c.role==='transport'){
      c.input={thrust:0,strafe:0,turn:0};
      c.vy+=(-85-c.vy)*Math.min(1,dt*2);
      c.vx*=1-dt;
      return;
    }
    let target=null,nearest=Infinity;
    for(const t of operationOpponents(c)){
      const range=Math.hypot(t.x-c.x,t.y-c.y)-t.L*.35;
      if(range<nearest){nearest=range;target=t;}
    }
    c.target=c.prey=target;
    if(target)think(c,target,dt);
    else c.input={turn:0,thrust:0,strafe:0};
    if(c.role==='carrier'){c.input.strafe=0;c.input.thrust*=.18;}
  }
  function operationStep(dt){
    const m=g.operation;
    if(g.ended)return;
    for(const a of m.arrivals){
      if(g.t<a.at)continue;
      const ship=operationShip(a.team,a.role,a.x,a.y);
      ship.a=wrap(a.a+Math.PI);
      ship.vx=Math.cos(ship.a)*ship.top*.65;
      ship.vy=Math.sin(ship.a)*ship.top*.65;
      sfx('jumpRelease',a.x,a.y,.6,null);
      spark(a.x,a.y,'#abeaff',18,0,0);
    }
    m.arrivals=m.arrivals.filter(a=>a.at>g.t);
    if(g.t<m.next)return;
    const wave=m.wave++;
    m.next=g.t+(m.salvage?12:m.escort?9:7);
    if(m.salvage&&wave>1||m.escort&&wave>3)return;
    for(const team of m.escort||m.salvage?[1]:[0,1]){
      const war=!m.escort&&!m.salvage;
      const role=war&&wave===1?'carrier':war&&wave%4===2?'capital':wave%3===0&&war?'frigate':'scout';
      if(role!=='carrier'&&[...g.allies,...g.hostiles].filter(c=>!c.bay&&c.team===team&&live(c)).length>=6)continue;
      // Centre reinforcements on the engagement, never on a pilot flanking the enemy.
      const anchor=m.escort?m.freighters.find(live):m.salvage?m.beacon:{x:0,y:0};
      if(!anchor)continue;
      const a=war?(team?0:Math.PI)+rand(-.5,.5):m.salvage?(wave?0:Math.PI)+rand(-.3,.3):rand(-2.8,-.35);
      const d=role==='carrier'?2150:war?rand(950,1250):rand(570,760);
      const x=anchor.x+Math.cos(a)*d;
      let y=anchor.y+Math.sin(a)*d;
      if(war){
        // Keep the emerging hull clear of ships already in its lane.
        const clearance=role==='carrier'?420:role==='capital'?215:130;
        const direction=y<0?-1:1;
        while(Math.abs(y)<3000 && m.ships.some(c=>live(c)&&Math.hypot(c.x-x,c.y-y)<clearance+c.L*.6))y+=direction*250;
      }
      m.arrivals.push({team,role,x,y,a,at:g.t+1.4+team*.35});
    }
  }
  function operationGoal(dt){
    const m=g.operation,p=g.player;
    if(m.salvage){
      const near=Math.hypot(p.x-m.beacon.x,p.y-m.beacon.y)<330+p.L*.35;
      m.scan=clamp(m.scan+dt*(near?1/5:-.08),0,1);
      if(m.scan>=1)endGame('victory');
    }else if(m.escort){
      if(m.freighters.every(c=>!live(c)))endGame('defeat');
      else if(m.freighters.some(c=>live(c)&&c.y<=-2300))endGame('victory');
    }else if(m.carriers.length===2){
      if(m.carriers.some(c=>c.team===m.team&&!live(c)))endGame('defeat');
      else if(m.carriers.every(c=>c.team===m.team||!live(c)))endGame('victory');
    }
  }
  function drawOperation(ctx,cam){
    const m=g.operation;
    ctx.save();
    if(m.escort){ctx.fillStyle='#73fdd957';ctx.fillRect(-6000,-2300,12000,7);}
    if(m.beacon){
      const b=m.beacon;
      ctx.strokeStyle='#ffcb73';ctx.lineWidth=2/cam.scale;
      ctx.beginPath();ctx.arc(b.x,b.y,330+g.player.L*.35,0,TAU);ctx.stroke();
      ctx.strokeStyle='#95ffdb';ctx.lineWidth=6/cam.scale;
      ctx.beginPath();ctx.arc(b.x,b.y,185,-Math.PI/2,TAU*m.scan-Math.PI/2);ctx.stroke();
    }
    ctx.globalCompositeOperation='lighter';
    for(const a of m.arrivals){
      const k=clamp(1-(a.at-g.t)/1.4,0,1);
      ctx.save();ctx.translate(a.x,a.y);ctx.rotate(a.a);
      const r=(a.role==='carrier'?310:125)*(.18+k);
      ctx.globalAlpha=k;
      ctx.drawImage(glowSprite('#78cfff'),-r,-r,r*2,r*2);
      ctx.fillStyle='#d9fbff';ctx.fillRect(-3,-r*.85,6,r*1.7);
      for(let j=0;j<20;j++){
        const dy=Math.sin(j*13)*r*.43;
        ctx.fillRect((1-k)*r*(3+j%5),dy*(1-k),r*k*.9,2);
      }
      if(k>.78){
        ctx.globalAlpha=(k-.78)*4;ctx.translate(r*(1-k)*9,0);
        ctx.scale(1+(1-k)*6,1);
        ctx.drawImage(glowSprite('#ecfcff'),-r*.5,-r*.18,r,r*.36);
      }
      ctx.restore();
    }
    ctx.restore();
  }
  function operationHud(ctx,w,h){
    const m=g.operation;
    const goal=m.beacon||m.freighters.find(live)||m.carriers.find(c=>live(c)&&c.team!==m.team);
    const detail=m.salvage?'Stay inside the amber ring · Scan '+Math.round(m.scan*100)+'%':m.escort?
      'Gate · '+Math.max(0,Math.ceil((goal?.y??0)+2300))+' m':m.carriers.length===2?
      m.carriers.map(c=>m.names[c.team]+' '+Math.max(0,Math.ceil(100*c.hull/c.hullMax))+'%').join('   /   '):'Carrier signatures inbound';
    ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle=hudInk('dd');ctx.fillRect(w/2-180,64,360,46);
    ctx.font='bold 13px system-ui';ctx.fillStyle=hudTone('heading');ctx.fillText(m.title,w/2,78,345);
    ctx.font='12px system-ui';ctx.fillStyle='#a5d9f6';ctx.fillText(detail,w/2,97,348);
    if(goal){
      const d=Math.atan2(goal.y-g.player.y,goal.x-g.player.x);
      ctx.translate(w/2,h/2);ctx.rotate(d);ctx.translate(Math.min(w,h)*.28,0);
      ctx.fillStyle='#ffd481';ctx.beginPath();ctx.moveTo(10,0);ctx.lineTo(-5,-6);ctx.lineTo(-5,6);ctx.fill();
    }
    ctx.restore();
  }

  function open(options) {
    if (g || !globalThis.Frontier) return;
    const fresh = { ...options, mining: options.mining && { ...options.mining } };
    const mining = options.mining || null, arena = options.practice === 'arena';
    const approach = options.approach;
    const kind = approach || mining || arena || options.operation ? null : options.practice === 'dummy' ? 'Dummy' : options.enemy === 'Alien' ? 'Alien' : options.enemy === 'Fauna' ? 'Fauna' : 'Pirate';
    const traffic = kind === 'Pirate' && !options.practice && !options.net ? options.state?.battle?.traffic : null;
    const contact = traffic && trafficCraft(traffic);
    let hostiles = [];
    if (contact) {
      if (traffic.mode === 'assist') {
        const raider = enemyCraft('Pirate', ENEMY_CLASSES.Pirate.find(c => c.id === 'corsair'));
        Object.assign(raider, { x: 110, y: -270, a: Math.atan2(contact.y - raider.y, contact.x - raider.x),
          intro: 'Protect ' + contact.name + '. Intercept the Corsair before it destroys the ship.' });
        hostiles.push(raider);
      } else hostiles.push(contact);
    } else if (kind === 'Fauna') {
      const [id, , count] = FAUNA_SPARS.find(([spar]) => spar === options.enemyClass) || FAUNA_SPARS[0];
      const species = id === 'maw' ? 'maw' : 'gnawer';
      hostiles = Array.from({ length: count }, (_, i) => faunaCraft(species, i, count));
    } else if (options.ambush && kind === 'Pirate') hostiles = ambushParty(options.state, options.ambush, options.practice);
    else if (kind) {
      const cls = kind === 'Dummy' ? null : ENEMY_CLASSES[kind].find(c => c.id === options.enemyClass) || pickClass(kind, options.state, options.practice);
      hostiles = enemyGroup(kind, cls);
    }
    // A squadron meets one more hostile for every ship past the first.
    const party = options.party || null;
    if (party?.extra > 0 && !party.guest && hostiles.length && kind && kind !== 'Dummy') {
      for (let i = 0; i < party.extra; i++) {
        const like = hostiles[i % hostiles.length], side = (i % 2 ? 1 : -1) * (Math.floor(i / 2) + 1) * 260;
        const h = like.fauna ? faunaCraft('gnawer', i, party.extra) : enemyCraft(like.kind, (ENEMY_CLASSES[like.kind] || []).find(c => c.id === like.cls));
        if (!like.fauna) { h.x = like.x + side; h.y = like.y - 120; }
        hostiles.push(h);
      }
    }
    const bonus = options.practice ? {} : crewBonus(options.state);
    g = {
      options, fresh, practice: Boolean(options.practice), t: 0, last: performance.now(), frame: 0, paused: false, ended: null, ending: 0,
      player: applyCrew(playerCraft(options.state, options.practice, Boolean(mining)), bonus), hostiles, enemy: hostiles[0] || null,
      bonus, allies: [], contact,
      shots: [], missiles: [], particles: [], wrecks: [], texts: [], keys: new Set(), pointer: { x: 0, y: 0, sx: 0, sy: 0, down: false },
      zoom: 1, shake: 0, absorbed: 0, autofire: false, spool: 0, spooling: false, hintUntil: 14, respawn: 0, binds: settings().keys,
      dummyLog: [], mining, arena: arena ? { auto: false, wave: 0, next: 3, deaths: 0, best: 0 } : null, crew: arena || options.net ? [] : null, party, gunners: party && !party.guest ? [] : null, pvp: false, nidSeq: 1, ambush: options.ambush || null, props: [], leviathans: [], rocks: [], frags: [], ore: [], haul: {}, pulses: [], charges: [], scan: null, lock: null,
    };
    // A capital hull starts further back with the camera pulled out, so its nose doesn't sit on the opponent.
    if (g.player.L > 400) { g.player.y += g.player.L / 2 - 52; g.zoom = .55; }
    else if (Math.max(g.player.L, ...hostiles.filter(h => !h.fauna).map(h => h.L)) > 250) g.zoom = .7;
    if (approach) {
      g.approach = EncounterFlight.create(approach.row, g.player, g.binds);
      g.zoom = 1;
    }
    if (options.operation) startOperation(options.operation);
    if (mining) setupMining(mining);
    if (!approach && DRIFTER[options.scene?.nebula] && !mining?.showcase) setupDrifters(options.scene.nebula);
    if (g.ambush) setupAmbush();
    const F0 = globalThis.Frontier, st = options.state || {}, C = globalThis.FrontierCrew, frame = F0.logistics.hulls[st.hull ?? 0];
    // The cloud outside works on everyone in it alike. Online rooms and the arena bring pilots together from
    // different systems, so fights there stay in clear space.
    const cloud = options.scene?.nebula;
    g.nebulaFx = cloud && !arena && (mining || !options.net) ? F0.nebulaEffects(cloud) : null;
    // A stealth hull makes less noise and is harder to hold in a gunsight; a tactician jams whatever is left.
    g.hush = frame?.stealth || 1;
    g.jam = Math.min(.6, (g.bonus.ewEvade || 0) + (frame?.stealth ? .12 : 0));
    const real = !options.practice && !options.net && !party && !arena;
    g.damageControl = real && !!options.state;
    if (g.damageControl) ShipWatch.applyDamage(g.player, options.state);
    // A patrol sometimes flies with a wingman, and more often when it sees a mercenary riding escort.
    const wingman = real && !mining ? C?.merc(st) : null;
    const patrol = real && !contact && kind === 'Pirate' && !options.ambush && !st.battle?.raid && hostiles.length === 1;
    const captain = patrol ? options.captain : null;
    if (captain) {
      const cls = ENEMY_CLASSES.Pirate.find(c => c.id === captain.cls), old = hostiles[0];
      const lead = cls ? enemyCraft('Pirate', cls) : old;
      lead.x = old.x; lead.y = old.y;
      const name = captain.first + ' “' + captain.nick + '” ' + captain.last;
      lead.hullMax = lead.hull = Math.round(lead.hullMax * 1.45);
      if (lead.shield) { lead.shield.max *= 1.3; lead.shield.hp = lead.shield.max; }
      for (const w of lead.weapons) w.power *= 1.15;
      Object.assign(lead, { captain, name: name + ' · ' + (cls?.name || lead.name), tag: name,
        intro: 'WANTED: ' + name + ', flying a ' + (cls?.name || 'flagship').toLowerCase() + '. ' + captain.crime + ' Bounty ' + captain.reward + ' Mr.' });
      hostiles[0] = lead; g.enemy = lead; g.captainId = captain.id;
    }
    if (patrol) {
      const roll = options.practice ? Math.random() : F0.random(st.seed + '/' + st.location + '/' + (st.victories?.length || 0) + '/wing');
      if (captain || roll < (wingman ? .55 : .28)) {
        const lead = hostiles[0], lighter = ENEMY_CLASSES.Pirate.filter(c => c.hp <= (ENEMY_CLASSES.Pirate.find(x => x.id === lead.cls)?.hp || 3));
        const extra = enemyCraft('Pirate', pickClass('Pirate', st, options.practice, 'wing', lighter.length ? lighter : null, -1));
        extra.x = lead.x + (Math.random() < .5 ? -1 : 1) * 280; extra.y = lead.y - 90;
        hostiles.push(extra);
      }
    }
    if (contact?.side === 'player') g.allies.push(contact);
    // The mercenary on contract flies in on the pilot's wing, in fights and on mining runs alike.
    const hired = real && !approach && !g.operation ? C?.merc(st) : null;
    if (hired) {
      const ally = mercCraft(hired);
      if (mining) { ally.x = g.player.x - 260; ally.y = g.player.y + 120; }
      g.allies.push(ally);
    }
    // Carriers bring their own fighters, in real fights and in the simulator's sparring matches.
    if (!approach && frame?.hangar && !options.net && !party && !arena && (!g.operation || g.operation.fleets) && !mining?.showcase && options.practice !== 'dummy') {
      const flight = openHangar(st);
      if (flight.bays.length) g.hangar = flight;
    }
    // A sharp-eyed tactician sees an ambush before it is ready.
    if (g.ambush && g.bonus.stealthDetect) for (const h of g.hostiles) for (const w of h.weapons) w.cooldown += 5 * g.bonus.stealthDetect;
    // Some pirates open a channel before they open fire.
    if (real && !contact && !mining && kind === 'Pirate' && options.hail) g.hail = { ...options.hail, stage: 'demand', haggled: false };
    if (arena || options.net?.host) Object.assign(g.player, { nid: 1, score: { kills: 0, deaths: 0 } });
    if (party && !party.guest) { g.player.nid = 1; for (const h of g.hostiles) h.nid = ++g.nidSeq; }
    if (options.net) netStart(options.net);
    mount();
    Sound.init();
    if (g.hail) { openHail(); g.frame = requestAnimationFrame(loop); return; }
    if (mining && !mining.showcase) g.comms?.say('mining');
    say((g.approach ? g.approach.title : g.operation ? g.operation.title : party ? partyIntro(kind) : mining ? (g.net ? (g.net.host ? 'Mining room ' + g.net.code + ' is open: give the code to the pilots you want to mine with. ' : 'Joined mining room ' + g.net.code + '. ') : '') + mining.intro : g.net ? (g.net.host ? 'Room ' + g.net.code + ' is open. Give the code to the pilots you want to fly with.' : 'Joined room ' + g.net.code + '.')
      : arena ? 'Arena open. Call in enemies from the bar, or start endless waves.' : g.ambush ? g.ambush.intro : kind === 'Dummy' ? 'Target dummy deployed. Each side carries different plating.' : g.enemy.intro) + cloudNote());
    g.frame = requestAnimationFrame(loop);
  }

  function mount() {
    const root = document.createElement('div');
    root.className = 'ship-combat';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', g.approach ? g.approach.title : g.mining ? 'Mining run in a ' + g.mining.material.toLowerCase() + ' ring' : g.arena ? 'Combat arena' : g.operation ? g.operation.title : 'Engagement with ' + g.enemy.name);
    root.innerHTML = '<canvas class="sc-view" tabindex="0" aria-label="Top-down combat view. Default keys: W and S thrust, A and D turn, Q and E strafe. Aim with the pointer and hold to fire."></canvas>' +
      '<div class="sc-controls"><button type="button" data-sc="boost" aria-pressed="false" title="Hold to boost. Drains the capacitor fast.">Boost <kbd>' + keyLabel(g.binds.boost) + '</kbd></button>' +
      (g.approach ? '' :
      (g.player.weapons.some(crewedGun) && !guest() ? '<button type="button" data-sc="orders">Orders</button>' : '') +
      '<button type="button" data-sc="autofire" aria-pressed="false">Autofire <kbd>V</kbd></button>' +
      (g.mining && !g.mining.showcase ? '<button type="button" data-sc="automine" aria-pressed="false" title="The ship picks rocks and mines them slowly on its own. Any flight key takes back control.">Auto mine <kbd>' + keyLabel(g.binds.automine) + '</kbd></button>' : '') +
      (g.player.shield ? '<button type="button" data-sc="charge" title="Pour the capacitor into the shield. Shields are down while it charges.">Charge shields <kbd>' + keyLabel(g.binds.charge) + '</kbd></button>' : '') +
      '<button type="button" data-sc="disengage" aria-pressed="false">Jump out <kbd>' + keyLabel(g.binds.jump) + '</kbd></button>') +
      '<button type="button" data-sc="decks" aria-controls="chart-decks" title="Show live ship decks">Decks</button>' +
      '<button type="button" data-sc="pause">' + (g.practice ? 'Menu' : 'Pause') + ' <kbd>Esc</kbd></button></div>' +
      '<p class="sc-status" role="status" aria-live="polite"></p><div class="sc-panel" hidden></div>' + (g.arena ? arenaBar() : '');
    document.body.append(root);
    g.overflow = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden';
    const canvas = root.querySelector('canvas');
    g.dom = { root, canvas, ctx: canvas.getContext('2d', { alpha: false }), status: root.querySelector('.sc-status'), panel: root.querySelector('.sc-panel'), tally: root.querySelector('.sc-tally') };
    if (g.approach) EncounterFlight.mount(g, keyLabel);
    arenaTally();
    g.onResize = () => { resize(); setBackground(); };
    // Standalone event practice has no ship-deck panel.
    if (typeof ChartDecks !== 'undefined') g.decks = ChartDecks.enter(root, g);
    else root.querySelector('[data-sc="decks"]').hidden = true;
    g.comms = globalThis.CrewComms?.enter(root, g);
    g.onResize();
    addEventListener('resize', g.onResize);
    const pointer = event => {
      const r = canvas.getBoundingClientRect();
      g.pointer.sx = event.clientX - r.left; g.pointer.sy = event.clientY - r.top;
    };
    // Left button holds fire group 1, right button group 2. A second button pressed while one is held arrives as a
    // pointermove with new `buttons`, so every pointer event re-reads them.
    const buttons = event => {
      if (!g || g.paused || g.ended) return;
      g.pointer.down = Boolean(event.buttons & 1); g.pointer.down2 = Boolean(event.buttons & 2);
    };
    canvas.addEventListener('pointermove', event => { pointer(event); buttons(event); });
    canvas.addEventListener('pointerdown', event => {
      Sound.init(); pointer(event); canvas.focus({ preventScroll: true });
      if (g.paused || g.ended) return;
      buttons(event);
      try { canvas.setPointerCapture(event.pointerId); } catch {}
    });
    const release = event => { if (g) { g.pointer.down = Boolean(event.buttons & 1); g.pointer.down2 = Boolean(event.buttons & 2); } };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', () => { if (g) g.pointer.down = g.pointer.down2 = false; });
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('wheel', event => { event.preventDefault(); g.zoom = clamp(g.zoom * (event.deltaY > 0 ? .9 : 1.1), g.operation ? .35 : .55, 1.8); }, { passive: false });
    root.addEventListener('click', event => {
      const button = event.target.closest('button[data-sc]');
      if (!button) return;
      Sound.init();
      const action = button.dataset.sc;
      if (action === 'hail') { hailAnswer(button.dataset.hail); if (!g) return; canvas.focus({ preventScroll: true }); return; }
      if (action === 'autofire') toggleAutofire();
      if (action === 'orders') { showOrders(); return; }
      if (action === 'automine') toggleAutoMine();
      if (action === 'charge') { if (guest()) guestSend({ t: 'act', a: 'charge' }); else chargeShield(); }
      if (action === 'disengage') toggleSpool();
      if (action === 'decks') g.decks?.toggle();
      if (action === 'pause') togglePause();
      if (action === 'resume') togglePause(false);
      if (action === 'abort-approach' && g.approach) { close(); return; }
      // Ending a practice run returns to the simulator at once; a real fight still jumps out with its debrief.
      if (action === 'retreat-now') { if (g.practice) { g.ended = 'retreat'; finish(); return; } endGame('retreat'); }
      // A real jump out from the menu still has to charge the drive.
      if (action === 'spool-now') { togglePause(false); if (!g.spooling) toggleSpool(); }
      if (action === 'finish') finish();
      if (action === 'mine-again') { finish(true); return; }
      if (action === 'spawn') { if (guest()) guestSend({ t: 'act', a: 'spawn', kind: button.dataset.kind, cls: button.dataset.cls }); else arenaSpawn(button.dataset.kind, button.dataset.cls); }
      if (action === 'waves') { if (guest()) guestSend({ t: 'act', a: 'waves' }); else setWaves(!g.arena.auto); }
      if (action === 'clear') { if (guest()) guestSend({ t: 'act', a: 'clear' }); else arenaClear(); }
      if (action === 'again') { if (guest()) guestSend({ t: 'act', a: 'again' }); else arenaAgain(g.player); }
      if (action === 'pvp') { g.pvp = !g.pvp; button.setAttribute('aria-pressed', g.pvp); say(g.pvp ? 'Friendly fire on: pilots can hit each other.' : 'Friendly fire off.'); arenaTally(); }
      if (action === 'leave') { g.ended = 'retreat'; finish(); return; }
      if (!g) return;
      canvas.focus({ preventScroll: true });
    });
    // The boost button is held, not clicked: it adds a pseudo key while a pointer presses it.
    const boostButton = root.querySelector('[data-sc="boost"]');
    const holdBoost = on => event => { if (!g) return; if (on) { event.preventDefault(); Sound.init(); g.keys.add('boost-button'); boostButton.setPointerCapture?.(event.pointerId); } else g.keys.delete('boost-button'); };
    boostButton.addEventListener('pointerdown', holdBoost(true));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) boostButton.addEventListener(type, holdBoost(false));
    boostButton.addEventListener('contextmenu', event => event.preventDefault());
    g.onKey = event => {
      if (!g) return;
      const key = event.key.toLowerCase();
      if (event.type === 'keyup') { g.keys.delete(key); return; }
      if (g.paused && event.target?.matches?.('select[data-gun-order]') && key !== 'escape') return;
      const action = Object.keys(g.binds).find(id => g.binds[id] === key);
      if (g.approach && (key === g.approach.grab || key === g.approach.match)) event.preventDefault();
      if (action || key === 'tab' || /^[1-9]$/.test(key)) event.preventDefault();
      if (g.ended && g.ending >= 1.6 && (key === 'enter' || key === 'escape')) { event.preventDefault(); finish(); return; }
      if (key === 'escape') { event.preventDefault(); togglePause(); return; }
      if (g.paused || g.ended) return;
      g.keys.add(key);
      if (g.approach || event.repeat) return;
      if (g.player.hull <= 0 && action !== 'jump') return;
      if (action === 'shield') { if (guest()) guestSend({ t: 'act', a: 'shield' }); else toggleShield(); }
      else if (action === 'charge') { if (guest()) guestSend({ t: 'act', a: 'charge' }); else chargeShield(); }
      else if (action === 'autofire') toggleAutofire();
      else if (action === 'mark' && !guest()) markTarget();
      else if (action === 'automine') toggleAutoMine();
      else if (action === 'missile') { if (guest()) guestSend({ t: 'act', a: 'missile' }); else spaceAction(g.player, playerTarget(), g); }
      else if (action === 'jump') toggleSpool();
      else if (!action && /^[1-9]$/.test(key)) {
        toggleWeaponMode(Number(key) - 1);
        const w = g.player.weapons[Number(key) - 1];
        if (w && guest()) guestSend({ t: 'act', a: 'mode', i: Number(key) - 1, mode: fireModeOf(w) });
      }
    };
    addEventListener('keydown', g.onKey);
    addEventListener('keyup', g.onKey);
    g.onBlur = () => { if (g) { g.keys.clear(); g.pointer.down = g.pointer.down2 = false; } };
    addEventListener('blur', g.onBlur);
    // Online the fight goes on without you, so a hidden tab does not pause it.
    g.onVisibility = () => { if (document.hidden && g && !g.ended && !g.net) togglePause(true); };
    document.addEventListener('visibilitychange', g.onVisibility);
    canvas.focus({ preventScroll: true });
  }
  function resize() {
    const c = g.dom.canvas, dpr = Math.min(g.lowFx ? 1.25 : 2, devicePixelRatio || 1);
    g.w = c.clientWidth || innerWidth; g.h = c.clientHeight || innerHeight; g.dpr = dpr;
    c.width = Math.round(g.w * dpr); c.height = Math.round(g.h * dpr);
  }
  // The scene behind the fight is the object where the encounter started: the system's star, or whatever stands in for it.
  function paintBackground() {
    const pad = 1.12, w = Math.ceil(g.w * pad), h = Math.ceil(g.h * pad), scene = g.options.scene || {};
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    try {
      if (typeof backdrop === 'function') backdrop(ctx, w, h, 160, scene.id || 'combat');
      else { ctx.fillStyle = '#060a14'; ctx.fillRect(0, 0, w, h); }
      const type = scene.type, x = w * .74, y = h * .3, r = Math.min(w, h) * .15;
      if (g.mining) ringInterior(ctx, w, h);
      else if (type && type !== 'Rogue system') {
        if (typeof compactMotionType === 'function' && compactMotionType(type)) {
          paintCompactMotion(ctx, x, y, type, scene.id, 0, r * 2.2, scene.active ?? true);
        } else {
          const model = typeof StellarPlasma !== 'undefined' && StellarPlasma.prepare(r, type, scene.id);
          if (model) model(ctx, x, y, 0);
          else {
            paintStellarCorona(ctx, x, y, r, type);
            paintBody(ctx, x, y, r, type, scene.id);
            const surface = typeof stellarSurface === 'function' ? stellarSurface(scene.id, type) : null;
            if (surface) paintStellarSurface(ctx, x, y, r, surface);
          }
        }
      }
    } catch (error) { console.warn('Combat backdrop', error); }
    const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .3, w / 2, h / 2, Math.max(w, h) * .75);
    v.addColorStop(0, '#0000'); v.addColorStop(1, '#000a');
    ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
    // The backdrop fills the whole screen every frame, so it is the most expensive thing drawn. Scale it to device
    // pixels once here, so each frame is a straight 1:1 copy at a whole-pixel offset rather than a smoothed stretch.
    // On a 4K screen without hardware acceleration that takes a frame from about 45 ms to about 12 ms.
    const k = g.dpr || 1;
    if (k === 1) return c;
    const scaled = document.createElement('canvas');
    scaled.width = Math.ceil(w * k); scaled.height = Math.ceil(h * k);
    scaled.getContext('2d').drawImage(c, 0, 0, scaled.width, scaled.height);
    return scaled;
  }
  // ---------- Vespera drifters ----------
  // A few glide through the field around the ship and a few more far off behind the dust. Each is a picture cut into
  // strips: the wings ripple in a wave that runs out to their tips, the tendrils sway behind, and the creature glows
  // softly in its cloud's colour. They are scenery: every pilot sees their own, and nothing can hit them.
  // What the cloud does to this flight, for the opening message.
  function cloudNote() {
    const fx = g.nebulaFx, name = g.options.scene?.nebula, notes = [];
    if (!fx) return '';
    if (g.mining && fx.miningMult > 1) notes.push('+' + Math.round((fx.miningMult - 1) * 100) + '% ore');
    if (fx.capRegenMult > 1) notes.push('+' + Math.round((fx.capRegenMult - 1) * 100) + '% capacitor recharge');
    if (fx.ecmShimmer) notes.push('missiles drift');
    return notes.length ? ' ' + name + (/cloud|remnant|bubble|nursery|plerion/.test(name) ? '' : ' nebula') + ': ' + notes.join(', ') + '.' : '';
  }
  function setupDrifters(nebula) {
    const def = DRIFTER[nebula], p = g.player, low = () => g.lowFx;
    const near = Array.from({ length: 3 + Math.floor(Math.random() * 3) }, () => spawnDrifter({}, p, rand(300, 1500), rand(0, TAU)));
    const far = Array.from({ length: 3 }, () => ({ lx: rand(-900, 900), ly: rand(-600, 600), a: rand(0, TAU), v: rand(10, 22), L: DRIFTER_L * rand(.45, .7), phase: rand(0, TAU), sway: rand(0, TAU), va: 0, turn: rand(-.15, .15) }));
    g.drifters = { def, img: image(def.src), art: null, near, far, low };
  }
  // A drifter turns up out of sight and glides across the field.
  function spawnDrifter(d, p, dist, at) {
    return Object.assign(d, { x: p.x + Math.cos(at) * dist, y: p.y + Math.sin(at) * dist, a: at + Math.PI + rand(-.9, .9), v: rand(22, 40),
      L: DRIFTER_L * rand(.8, 1.2), phase: rand(0, TAU), sway: rand(0, TAU), turn: rand(-.12, .12), scare: 0, flee: 0 });
  }
  function drifterStep(dt) {
    const D = g.drifters, p = g.player, ships = [p, ...(g.crew || []), ...(g.allies || []), ...g.hostiles].filter(c => c && c.hull > 0);
    for (const d of D.near) {
      // Ships and gunfire nearby set it fleeing; it settles back to a glide over a few seconds.
      let fx = 0, fy = 0;
      for (const c of ships) { const dx = d.x - c.x, dy = d.y - c.y, r = Math.hypot(dx, dy) || 1, reach = 260 + c.L * .8 + Math.hypot(c.vx, c.vy) * .6; if (r < reach) { fx += dx / r * (1 - r / reach); fy += dy / r * (1 - r / reach); } }
      for (const s of g.shots) { const dx = d.x - s.x, dy = d.y - s.y, r = Math.hypot(dx, dy); if (r < d.L * 1.4) { fx += dx / (r || 1) * 1.5; fy += dy / (r || 1) * 1.5; } }
      for (const m of g.missiles || []) { const dx = d.x - m.x, dy = d.y - m.y, r = Math.hypot(dx, dy); if (r < 300) { fx += dx / (r || 1); fy += dy / (r || 1); } }
      if (fx || fy) { d.scare = Math.min(1, d.scare + dt * 3 + Math.hypot(fx, fy) * dt * 2); d.flee = Math.atan2(fy, fx); }
      else d.scare = Math.max(0, d.scare - dt * .25);
      // A slow wander, or a hard bank away from the threat.
      if (d.scare > .05) d.a += clamp(wrap(d.flee - d.a), -1, 1) * dt * (.6 + d.scare * 1.6);
      else { d.turn += rand(-.08, .08) * dt; d.turn = clamp(d.turn, -.16, .16); d.a += d.turn * dt; }
      const v = d.v + d.scare * 130;
      d.x += Math.cos(d.a) * v * dt; d.y += Math.sin(d.a) * v * dt;
      // Wingbeats quicken with speed; the tendrils trail at their own pace.
      d.phase += dt * TAU * (.32 + v / 260); d.sway += dt * (1.2 + v / 90);
      // One that has drifted well clear comes back round from somewhere out of sight.
      if (Math.hypot(d.x - p.x, d.y - p.y) > 2600) spawnDrifter(d, p, rand(1500, 1900), Math.atan2(p.vy, p.vx) + rand(-1.4, 1.4));
    }
    for (const d of D.far) {
      d.turn += rand(-.05, .05) * dt; d.turn = clamp(d.turn, -.1, .1); d.a += d.turn * dt;
      d.lx += Math.cos(d.a) * d.v * dt; d.ly += Math.sin(d.a) * d.v * dt;
      d.phase += dt * TAU * (.22 + d.v / 300); d.sway += dt * 1.1;
    }
  }
  // The picture at a working size, made once the image has loaded.
  function drifterArt() {
    const D = g.drifters;
    if (D.art) return D.art;
    if (!ready(D.img)) return null;
    const c = document.createElement('canvas'); c.width = c.height = 384;
    c.getContext('2d').drawImage(D.img, 0, 0, 384, 384);
    return D.art = c;
  }
  // The creature in its own frame, head first along its heading. size: drawn length scale; alpha: overall fade.
  function drawDrifter(ctx, d, x, y, size, alpha) {
    const art = drifterArt();
    if (!art) return;
    const S = art.width, W = d.L * 1.1 * size, k = W / S, wing = S * (g.drifters.def.cut || .68), beat = Math.sin(d.phase);
    ctx.save();
    ctx.translate(x, y); ctx.rotate(d.a + Math.PI / 2);
    // A soft glow in the cloud's colour, breathing with the wingbeat.
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha * (.22 + .1 * beat);
    const gr = W * .62; ctx.drawImage(blob(g.drifters.def.glow, GLOW_STOPS), -gr, -gr * 1.05, gr * 2, gr * 2);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = alpha;
    // Wings: vertical strips, each pushed fore or aft by a wave that runs outward, and drawn in as the tips lift.
    const n = g.lowFx ? 14 : 26, sw = S / n;
    for (let i = 0; i < n; i++) {
      const u = ((i + .5) / n - .5) * 2, au = Math.abs(u), wave = Math.sin(d.phase - au * 1.7);
      const lift = au ** 1.5 * wave, squash = 1 - .07 * au * (1 + wave);
      const cx = u * squash * W / 2, w = sw * k * (1 - .1 * au * (1 + wave)) + .9, dy = -lift * W * .045;
      ctx.drawImage(art, i * sw, 0, sw, wing, cx - w / 2, -W / 2 + dy, w, wing * k * (1 + .025 * lift));
    }
    // Tendrils: rows below the body, swinging more the further they trail.
    const m = g.lowFx ? 8 : 16, rh = (S - wing) / m;
    for (let j = 0; j < m; j++) {
      const t = (j + .5) / m, off = Math.sin(d.sway - t * 3.2) * t ** 1.4 * W * .055;
      ctx.drawImage(art, 0, wing + j * rh, S, rh, -W / 2 + off, -W / 2 + (wing + j * rh) * k, W, rh * k + .8);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  // ---------- Solar Ring Leviathan ----------
  // An ancient, harmless serpent some 2400 long that grazes in sunlit rings. Four pictures (head, legged segment, plain
  // segment, tail) follow a chain of joints: it slithers, coils over its own body, rows its paddle legs in a wave and
  // nudges loose rocks and ships aside. Nothing can hit it and it hurts nobody. Online, the host flies it for everyone.
  const LEV_SCALE = .50, LEV_STEP = 56, LEV_BODY = 36, LEV_TAIL_JOINTS = 7;
  let levRig = null;
  function leviathanArt() {
    if (levRig?.ready) return levRig;
    levRig ||= {
      head: image('fauna-solar-leviathan-head.webp'),
      seg: image('fauna-solar-leviathan-seg.webp'),
      coil: image('fauna-solar-leviathan-coil.webp'),
      tail: image('fauna-solar-leviathan-tail.webp'),
      ready: false
    };
    if (!ready(levRig.head) || !ready(levRig.seg) || !ready(levRig.coil) || !ready(levRig.tail)) return null;
    // Split the legged segment once into armored torso core + hinged left/right feathery paddle-legs so every pair
    // of legs can row smoothly in a deep-sea metachronal wave while the armored spine stays crisp and solid.
    const W = 512, H = 320;
    const mk = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    // Each piece is trimmed to what shows, because drawing the empty rest some seventy times a frame costs more than the
    // creature does. front: rows left out where the next segment always lies on top. pad: room for a soft dark rim at
    // the back (and all round the head), painted in once; a live canvas shadow would have to be blurred every frame.
    const cut = (src, w, h, front = 0, pad = 0, side = 0) => {
      const d = src.getContext('2d').getImageData(0, 0, w, h).data;
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 4) {
        if (x < x0) x0 = x; if (x >= x1) x1 = x + 1;
        if (y < y0) y0 = y; if (y >= y1) y1 = y + 1;
      }
      x0 -= side; x1 += side; y0 += front; y1 += pad;
      const c = mk(x1 - x0, y1 - y0), x = c.getContext('2d');
      if (pad) { x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 22; }
      x.drawImage(src, -x0, -y0);
      return { img: c, x: x0 - w / 2, y: y0 - h / 2 };
    };
    const whole = (img, w, h, ...rest) => { const c = mk(w, h); c.getContext('2d').drawImage(img, 0, 0, w, h); return cut(c, w, h, ...rest); };
    const srcC = mk(), sctx = srcC.getContext('2d');
    sctx.drawImage(levRig.seg, 0, 0, W, H);
    const sd = sctx.getImageData(0, 0, W, H).data;
    const coreC = mk(), legLC = mk(), legRC = mk();
    const cId = coreC.getContext('2d').createImageData(W, H), lId = legLC.getContext('2d').createImageData(W, H), rId = legRC.getContext('2d').createImageData(W, H);
    const cd = cId.data, ld = lId.data, rd = rId.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, a = sd[i + 3];
      if (!a) continue;
      const r = sd[i], g0 = sd[i + 1], b = sd[i + 2], ax = Math.abs(x - 256);
      const mCore = 1 - smoothstep(66, 76, ax);
      if (mCore > .005) { cd[i] = r; cd[i + 1] = g0; cd[i + 2] = b; cd[i + 3] = Math.round(a * mCore); }
      const mL = 1 - smoothstep(192, 206, x);
      if (mL > .005) { ld[i] = r; ld[i + 1] = g0; ld[i + 2] = b; ld[i + 3] = Math.round(a * mL); }
      const mR = smoothstep(306, 320, x);
      if (mR > .005) { rd[i] = r; rd[i + 1] = g0; rd[i + 2] = b; rd[i + 3] = Math.round(a * mR); }
    }
    coreC.getContext('2d').putImageData(cId, 0, 0);
    legLC.getContext('2d').putImageData(lId, 0, 0);
    legRC.getContext('2d').putImageData(rId, 0, 0);
    return Object.assign(levRig, { core: cut(coreC, W, H, 56, 26), legL: cut(legLC, W, H), legR: cut(legRC, W, H), plain: whole(levRig.coil, W, H, 46, 26), face: whole(levRig.head, 512, 512, -28, 28, 28), ready: true });
  }
  // near: the ship it turns up beside. at: the host's one for a guest, with its head and which way every third joint runs.
  function spawnLeviathan(near, at) {
    leviathanArt();
    const side = rand(0, TAU), dist = 680, curveDir = Math.random() < .5 ? 1 : -1;
    const hx = at ? at.x : near.x + Math.cos(side) * dist, hy = at ? at.y : near.y + Math.sin(side) * dist;
    const ha = at ? at.a : wrap(side + Math.PI * .65);
    const total = 1 + LEV_BODY + LEV_TAIL_JOINTS;
    // Lay the initial spine along a sweeping serpentine arc so it arrives already coiled gracefully, or in the shape given.
    const shape = at?.shape || [], last = shape.length - 1;
    const spine = [{ x: hx, y: hy, a: ha }];
    let px = hx, py = hy, pa = ha;
    for (let i = 1; i < total; i++) {
      const j = Math.min(last, Math.floor(i / 3));
      pa = shape.length ? wrap(shape[j] + wrap(shape[Math.min(last, j + 1)] - shape[j]) * (i / 3 - j))
        : wrap(pa - curveDir * (.075 + .035 * Math.sin(i * .24)));
      px -= Math.cos(pa) * LEV_STEP;
      py -= Math.sin(pa) * LEV_STEP;
      spine.push({ x: px, y: py, a: pa });
    }
    const ta = rand(0, TAU), tr = rand(450, 1250);
    return {
      x: hx, y: hy, a: ha, speed: 78, phase: rand(0, TAU),
      tx: Math.cos(ta) * tr, ty: Math.sin(ta) * tr,
      coilTimer: rand(6, 11), coilDur: 0, coilDir: curveDir,
      spine, netSync: null
    };
  }
  function solveLeviathanSpine(L, dt, ripple) {
    const sp = L.spine;
    sp[0].x = L.x; sp[0].y = L.y; sp[0].a = L.a;
    for (let i = 1; i < sp.length; i++) {
      const prev = sp[i - 1], cur = sp[i];
      // Direction from prev backward to cur
      let backA = Math.atan2(cur.y - prev.y, cur.x - prev.x);
      const prevBack = wrap(prev.a + Math.PI);
      const diff = wrap(backA - prevBack);
      // Soft per-joint bend limit keeps even tight self-loops silky smooth with zero kinks.
      const maxBend = i <= LEV_BODY ? .27 : .32;
      if (Math.abs(diff) > maxBend) backA = wrap(prevBack + Math.sign(diff) * maxBend);
      const sway = ripple ? Math.sin(L.phase - i * .42) * 3.2 * dt : 0;
      const nx = Math.cos(backA), ny = Math.sin(backA);
      cur.x = prev.x + nx * LEV_STEP - ny * sway;
      cur.y = prev.y + ny * LEV_STEP + nx * sway;
      cur.a = wrap(Math.atan2(prev.y - cur.y, prev.x - cur.x));
    }
  }
  function leviathanStep(dt) {
    if (!g.leviathans?.length) return;
    const isGuest = guest();
    const ships = [g.player, ...(g.crew || []), ...(g.allies || [])].filter(c => c && c.hull > 0);
    for (const L of g.leviathans) {
      L.phase = (L.phase + dt * 2.1) % (TAU * 100);
      if (isGuest && L.netSync) {
        L.x += (L.netSync.x - L.x) * Math.min(1, dt * 6);
        L.y += (L.netSync.y - L.y) * Math.min(1, dt * 6);
        L.a = wrap(L.a + wrap(L.netSync.a - L.a) * Math.min(1, dt * 6));
      } else {
        // Periodically enters a wide lazy coil so you can watch it loop gracefully over its own body.
        let turnRate;
        const distCenter = Math.hypot(L.x, L.y);
        if (L.coilDur > 0 && distCenter < 1650) {
          L.coilDur -= dt;
          turnRate = L.coilDir * .26;
        } else {
          L.coilDur = 0;
          if ((L.coilTimer -= dt) <= 0 && distCenter < 1150) {
            L.coilDur = rand(14, 19);
            L.coilTimer = rand(12, 20);
            L.coilDir = Math.random() < .5 ? 1 : -1;
          }
          if (Math.hypot(L.tx - L.x, L.ty - L.y) < 360 || distCenter > 1750) {
            const ta = rand(0, TAU), tr = rand(250, 1250);
            L.tx = Math.cos(ta) * tr; L.ty = Math.sin(ta) * tr;
          }
          const want = Math.atan2(L.ty - L.y, L.tx - L.x);
          turnRate = clamp(wrap(want - L.a) * .65, -.30, .30) + Math.sin(L.phase * .52) * .14;
        }
        L.a = wrap(L.a + clamp(turnRate, -.34, .34) * dt);
        const spd = L.speed * (1 + .08 * Math.sin(L.phase * .7));
        L.x += Math.cos(L.a) * spd * dt;
        L.y += Math.sin(L.a) * spd * dt;
      }
      solveLeviathanSpine(L, dt, true);
      if (isGuest) continue;
      // Gently bumps loose ring rocks out of its path with heavy momentum and a faint puff of grit.
      if (g.rocks?.length) {
        const sp = L.spine;
        for (let i = 0; i <= LEV_BODY; i += 2) {
          const j = sp[i], segR = (i === 0 ? 44 : 36 * (1 - .25 * (i / LEV_BODY)));
          for (const r of g.rocks) {
            if (r.gone) continue;
            const dx = r.x - j.x, dy = r.y - j.y, reach = segR + r.r;
            if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) continue;
            const d = Math.hypot(dx, dy) || 1;
            if (d >= reach) continue;
            const nx = dx / d, ny = dy / d, ov = reach - d;
            r.x += nx * ov; r.y += ny * ov;
            const push = Math.max(24, L.speed * .55);
            if (r.vx * nx + r.vy * ny < push) {
              r.vx += nx * push * .6; r.vy += ny * push * .6;
              r.va = clamp((r.va || 0) + rand(-.35, .35), -1.2, 1.2);
              if (Math.random() < .25) g.particles.push({ x: j.x + nx * segR, y: j.y + ny * segR, vx: nx * 35 + rand(-18, 18), vy: ny * 35 + rand(-18, 18), life: .8, max: .8, r: rand(2, 4), color: '#d6c298', chip: true });
            }
          }
        }
      }
      // Completely harmless: ships brushing its massive scales are gently cushioned aside with zero damage.
      for (const c of ships) {
        const cr = Math.min(c.L, hitWidth(c)) * .45;
        for (let i = 0; i <= LEV_BODY; i += 2) {
          const j = L.spine[i], segR = (i === 0 ? 40 : 32 * (1 - .25 * (i / LEV_BODY))), reach = segR + cr;
          const dx = c.x - j.x, dy = c.y - j.y;
          if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) continue;
          const d = Math.hypot(dx, dy) || 1;
          if (d >= reach) continue;
          const nx = dx / d, ny = dy / d;
          c.x += nx * (reach - d) * .5; c.y += ny * (reach - d) * .5;
          const vn = c.vx * nx + c.vy * ny;
          if (vn < 20) { c.vx += nx * (20 - vn) * .35; c.vy += ny * (20 - vn) * .35; }
        }
      }
    }
  }
  function drawLeviathan(ctx, L, cam) {
    const art = leviathanArt();
    if (!art) return;
    const sp = L.spine, low = g.lowFx;
    const piece = (p, sc, x = 0, y = 0) => ctx.drawImage(p.img, x + p.x * sc, y + p.y * sc, p.img.width * sc, p.img.height * sc);
    // 1) Long slender whip-tail bent continuously along the trailing spine joints (zero strip gaps).
    const tStrips = low ? 16 : 32, tailScale = LEV_SCALE * .75;
    const tailX = 128, tailW = 256, tailH = 768, dwTail = tailW * tailScale; // the middle half: the rest is empty
    const jointSpan = (tailH * tailScale) / LEV_STEP, tStart = LEV_BODY + .25;
    const sampleSpine = pos => {
      const i1 = clamp(Math.floor(pos), 0, sp.length - 2), t = clamp(pos - i1, 0, 1);
      const p0 = sp[Math.max(0, i1 - 1)], p1 = sp[i1], p2 = sp[i1 + 1], p3 = sp[Math.min(sp.length - 1, i1 + 2)];
      const t2 = t * t, t3 = t2 * t;
      return {
        x: .5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: .5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
      };
    };
    const tPts = new Array(tStrips + 1);
    for (let k = 0; k <= tStrips; k++) tPts[k] = sampleSpine(tStart + (k / tStrips) * jointSpan);
    for (let s = tStrips - 1; s >= 0; s--) {
      const A = tPts[s], B = tPts[s + 1], dx = B.x - A.x, dy = B.y - A.y;
      if (!onScreen((A.x + B.x) * .5, (A.y + B.y) * .5, 220 * cam.scale)) continue;
      const segLen = Math.hypot(dx, dy) || 1;
      const sy0 = (s / tStrips) * tailH, sy1 = ((s + 1) / tStrips) * tailH;
      const srcTop = Math.max(0, sy0 - 1.5), srcBot = Math.min(tailH, sy1 + (low ? 14 : 6));
      const topPad = (sy0 - srcTop) * tailScale, botPad = (srcBot - sy1) * tailScale;
      ctx.save();
      ctx.translate(A.x, A.y); ctx.rotate(Math.atan2(dy, dx) - Math.PI / 2);
      ctx.drawImage(art.tail, tailX, srcTop, tailW, srcBot - srcTop, -dwTail / 2, -topPad, dwTail, segLen + topPad + botPad);
      ctx.restore();
    }
    // 2) Modular body segments drawn back-to-front so overlapping scale shingles and self-loop crossings read 3D.
    for (let i = LEV_BODY; i >= 1; i--) {
      const pt = sp[i];
      // The soft shadow it throws on whatever it passes over. Laid down a third of the body at a time, so that it also
      // falls on the older part of a coil.
      if (i % 12 === 0) {
        ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,.13)'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(pt.x, pt.y);
        for (let j = i - 1; j >= i - 12; j--) ctx.lineTo(sp[j].x, sp[j].y);
        for (const wide of [76, 82, 88, 95]) { ctx.lineWidth = wide * (1 - .25 * ((i - 6) / LEV_BODY) ** 1.3); ctx.stroke(); }
        ctx.restore();
      }
      if (!onScreen(pt.x, pt.y, 260 * cam.scale)) continue;
      const prev = sp[i - 1], next = sp[Math.min(sp.length - 1, i + 1)];
      const ang = Math.atan2(prev.y - next.y, prev.x - next.x);
      const u = i / LEV_BODY, taper = 1 - .25 * (u ** 1.3), sc = LEV_SCALE * taper;
      const legged = i >= 2 && i < LEV_BODY && i % 2 === 0;
      ctx.save();
      ctx.translate(pt.x, pt.y); ctx.rotate(ang + Math.PI / 2);
      if (legged) {
        // Hypnotic metachronal rowing stroke sweeping down all feathery paddle-legs.
        const row = Math.sin(L.phase * 1.25 - i * .56) * .26;
        const shX = 64 * sc, shY = -22 * sc;
        ctx.save(); ctx.translate(-shX, shY); ctx.rotate(-row);
        piece(art.legL, sc, shX, -shY);
        ctx.restore();
        ctx.save(); ctx.translate(shX, shY); ctx.rotate(row);
        piece(art.legR, sc, -shX, -shY);
        ctx.restore();
        piece(art.core, sc);
      } else {
        ctx.scale(((i >> 1) & 1) ? -1 : 1, 1);
        piece(art.plain, sc);
      }
      // Traveling golden solar-flare bioluminescence gliding slowly down the ancient scale seams.
      const pulse = Math.max(0, Math.sin(L.phase * .72 - i * .28)) ** 4;
      if (pulse > .08) {
        const gr = 54 * sc;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = .24 * pulse;
        ctx.drawImage(blob('#ffbe55', GLOW_STOPS), -gr, -gr, gr * 2, gr * 2);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    // 3) Ancient blind serpent head with curling whiskers and gently pulsing solar-flare collar gills.
    const hd = sp[0];
    if (onScreen(hd.x, hd.y, 280 * cam.scale)) {
      const sc = LEV_SCALE * 1.05;
      ctx.save();
      ctx.translate(hd.x, hd.y); ctx.rotate(hd.a + Math.PI / 2);
      piece(art.face, sc);
      const gill = .22 + .14 * Math.sin(L.phase * 1.1);
      const gr = 56 * sc;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = gill;
      ctx.drawImage(blob('#ffd06e', GLOW_STOPS), -44 * sc - gr, 4 * sc - gr, gr * 2, gr * 2);
      ctx.drawImage(blob('#ffd06e', GLOW_STOPS), 44 * sc - gr, 4 * sc - gr, gr * 2, gr * 2);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      ctx.restore();
    }
  }
  // Far drifters live in a slow parallax layer behind the dust, small and faded.
  function farDrifters(ctx, cam) {
    const D = g.drifters, depth = .3, scale = cam.scale * (.5 + depth), list = g.lowFx ? D.far.slice(0, 2) : D.far;
    for (const d of list) {
      let sx = g.w / 2 + (d.lx - cam.x * depth) * scale, sy = g.h / 2 + (d.ly - cam.y * depth) * scale;
      const margin = d.L * scale + 60;
      // Out of view on one side, it comes back in on the far side.
      if (sx < -margin * 3 || sx > g.w + margin * 3 || sy < -margin * 3 || sy > g.h + margin * 3) {
        const side = Math.random() < .5, from = Math.random() < .5 ? -1 : 1;
        d.lx = cam.x * depth + (side ? from * (g.w / 2 + margin * 2) : rand(-g.w / 2, g.w / 2)) / scale;
        d.ly = cam.y * depth + (side ? rand(-g.h / 2, g.h / 2) : from * (g.h / 2 + margin * 2)) / scale;
        d.a = Math.atan2(-(d.ly - cam.y * depth), -(d.lx - cam.x * depth)) + rand(-.6, .6);
        continue;
      }
      if (sx < -margin || sx > g.w + margin || sy < -margin || sy > g.h + margin) continue;
      drawDrifter(ctx, d, sx, sy, scale, .42);
    }
  }
  // Inside a ring the planet is far below the plane and out of view: sweeping backlit dust lanes, Cassini-like ringlets,
  // warm upper-left solar scattering, and thousands of sparkling ice/silicate grains aligned with the ring's drift plane.
  function ringInterior(ctx, w, h) {
    const m = g.mining, pal = (typeof ringMaterials !== 'undefined' && ringMaterials[m.material]) || ROCK[m.material].colors;
    const light = pal[0].slice(0, 7), mid = (pal[1] || ROCK[m.material].colors[1]).slice(0, 7), dark = (pal[2] || ROCK[m.material].colors[2] || mid).slice(0, 7);
    const thick = m.kind === 'faint' ? .45 : m.kind === 'broad' ? 1.2 : m.kind === 'debris' ? .85 : 1;
    const rnd = seeded(hash01('ring-sky/' + (m.ringId || m.material))), cx = w / 2, cy = h / 2, reach = Math.hypot(w, h) * .65;
    const tilt = Math.atan2(FAR_DRIFT[1], FAR_DRIFT[0]);
    const icy = m.material === 'Icy', metal = m.material === 'Metallic';

    ctx.save();
    // Subtle dark-space depth veil so foreground rocks and mineral glints pop with cinema contrast.
    const deep = ctx.createLinearGradient(0, 0, w, h);
    deep.addColorStop(0, icy ? 'rgba(10,20,34,.34)' : metal ? 'rgba(12,14,24,.36)' : 'rgba(14,11,10,.36)');
    deep.addColorStop(.55, 'rgba(4,6,12,.42)');
    deep.addColorStop(1, 'rgba(2,4,8,.62)');
    ctx.fillStyle = deep; ctx.fillRect(0, 0, w, h);

    // Warm/cool directional solar Mie-scattering glow from the upper-left light source (-2.2 rad).
    const sunX = w * .12, sunY = h * .10;
    const sunWash = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, reach * 1.15);
    sunWash.addColorStop(0, icy ? 'rgba(190,232,255,.15)' : metal ? 'rgba(205,220,248,.13)' : 'rgba(255,222,178,.14)');
    sunWash.addColorStop(.38, light + '14');
    sunWash.addColorStop(1, '#00000000');
    ctx.fillStyle = sunWash; ctx.fillRect(0, 0, w, h);

    // Sweeping diagonal ring-plane strata & wispy dust lanes aligned with the orbital drift angle.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    const bandCount = 11;
    for (let b = 0; b < bandCount; b++) {
      const f = (b / (bandCount - 1)) * 2 - 1; // -1..+1 across the ring plane
      const by = f * reach * .88 + (rnd() - .5) * reach * .12;
      const bh = reach * (.05 + rnd() * .11) * thick;
      const bw = reach * (1.35 + rnd() * .55);
      // Occasional crisp dark ringlet gap cuts contrast cleanly through the dust plane.
      const isGap = b === 3 || b === 7;
      const gBand = ctx.createLinearGradient(0, by - bh, 0, by + bh);
      if (isGap) {
        gBand.addColorStop(0, 'rgba(2,4,9,0)');
        gBand.addColorStop(.5, 'rgba(2,4,9,.36)');
        gBand.addColorStop(1, 'rgba(2,4,9,0)');
      } else {
        const col = rnd() < .52 ? light : rnd() < .75 ? mid : dark;
        const a0 = Math.round(clamp((.055 + rnd() * .075) * thick * (1 - Math.abs(f) * .35), .02, .16) * 255).toString(16).padStart(2, '0');
        const a1 = Math.round(clamp((.022 + rnd() * .035) * thick, .01, .08) * 255).toString(16).padStart(2, '0');
        gBand.addColorStop(0, col + '00');
        gBand.addColorStop(.35, col + a1);
        gBand.addColorStop(.5, col + a0);
        gBand.addColorStop(.68, col + a1);
        gBand.addColorStop(1, col + '00');
      }
      ctx.fillStyle = gBand;
      ctx.fillRect(-bw, by - bh, bw * 2, bh * 2);
    }

    // Elongated soft dust cloud wisps drifting along the ring plane (no circular polka-dots).
    for (let i = 0; i < 64; i++) {
      const wx = (rnd() * 2 - 1) * reach * 1.15;
      const wy = (rnd() * 2 - 1) * reach * .88;
      const rx = reach * (.14 + rnd() * .34);
      const ry = rx * (.14 + rnd() * .20);
      const col = rnd() < .55 ? light : mid;
      ctx.save();
      ctx.translate(wx, wy);
      ctx.scale(1, ry / rx);
      const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      gr.addColorStop(0, col + '1e');
      gr.addColorStop(.55, col + '0a');
      gr.addColorStop(1, col + '00');
      ctx.globalAlpha = Math.min(1, (.32 + rnd() * .58) * thick);
      ctx.fillStyle = gr;
      ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
      ctx.restore();
    }

    // Fine sunlit dust-stream micro-grains & distant sparkling ice/silicate motes concentrated in the ring plane.
    const grainN = Math.round(clamp(w * h / 480 * thick, 600, 3200));
    for (let i = 0; i < grainN; i++) {
      const gx = (rnd() * 2 - 1) * reach * 1.15;
      const gy = (rnd() - .5) * reach * (rnd() < .72 ? .92 : 1.75);
      const sparkle = rnd() < (icy ? .14 : metal ? .11 : .06);
      const sz = sparkle ? (.9 + rnd() * 1.4) : (.45 + rnd() * 1.15);
      ctx.globalAlpha = sparkle ? (.32 + rnd() * .48) : (.07 + rnd() * .24);
      ctx.fillStyle = sparkle ? '#ffffff' : (rnd() < .62 ? light : mid);
      ctx.fillRect(gx, gy, sz * (sparkle ? 1 : 1.4), sz);
    }
    ctx.restore();

    // Soft backlit horizon curve of the host planet far below the ring plane (gives true planetary scale!).
    const pR = Math.max(w, h) * 1.18, px = w * .72, py = h + pR * .84;
    const limb = ctx.createRadialGradient(px, py, pR * .92, px, py, pR * 1.07);
    limb.addColorStop(0, 'rgba(3,5,11,.78)');
    limb.addColorStop(.58, icy ? 'rgba(110,175,230,.12)' : metal ? 'rgba(130,152,198,.10)' : 'rgba(196,158,120,.10)');
    limb.addColorStop(.78, light + '0b');
    limb.addColorStop(1, '#00000000');
    ctx.fillStyle = limb; ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  // Distant rock of the ring drifts past at two depths, slowly tumbling in sunlit silhouette and atmospheric veil.
  const FAR_DRIFT = [.86, -.5];
  function farRockSprites(material, layer) {
    const key = 'far2/' + material + '/' + layer;
    if (TEX[key]) return TEX[key];
    const veil = material === 'Icy' ? '#07101c' : '#06080f';
    const fade = layer ? .30 : .56;
    const [light, mid, dark] = ROCK[material].colors.map(c => mix(c, veil, fade));
    const rimCol = mix('#ffffff', light, layer ? .45 : .72);
    const icy = material === 'Icy', metal = material === 'Metallic', S = 96, H = S / 2, list = [];
    const lx = Math.cos(-2.2), ly = Math.sin(-2.2);
    for (let n = 0; n < 14; n++) {
      const c = document.createElement('canvas'); c.width = c.height = S;
      const x = c.getContext('2d'), rnd = seeded(hash01('far-rock2/' + material + '/' + layer + '/' + n));
      const sides = 12 + Math.floor(rnd() * 6), stretch = .08 + rnd() * .34, phi = rnd() * TAU;
      const p1 = rnd() * TAU, p2 = rnd() * TAU, pts = [];
      for (let i = 0; i < sides; i++) {
        const a = (i + (rnd() - .5) * .28) / sides * TAU;
        const bump = 1 + .16 * Math.sin(2 * a + p1) + .10 * Math.cos(3 * a + p2) + (rnd() - .5) * .12;
        const r = (H - 7) * clamp(bump, .56, 1.04) * (1 + stretch * Math.cos(2 * (a - phi))) / (1 + stretch);
        pts.push([H + Math.cos(a) * r, H + Math.sin(a) * r]);
      }
      const trace = () => { x.beginPath(); pts.forEach(([px, py], i) => i ? x.lineTo(px, py) : x.moveTo(px, py)); x.closePath(); };

      // 3D spherical terminator lighting matching world sun (-2.2 rad).
      trace();
      const gr = x.createRadialGradient(H + lx * 14, H + ly * 14, 3, H - lx * 6, H - ly * 6, H * 1.08);
      gr.addColorStop(0, light);
      gr.addColorStop(.46, mid);
      gr.addColorStop(.86, dark);
      gr.addColorStop(1, mix(dark, '#020308', .55));
      x.fillStyle = gr; x.fill();

      x.save(); trace(); x.clip();
      // Faceted geological planes catching oblique sunlight.
      const cx = H + (rnd() - .5) * 14, cy = H + (rnd() - .5) * 14;
      for (let i = 0; i < pts.length; i++) {
        const pA = pts[i], pB = pts[(i + 1) % pts.length];
        const mx = (cx + pA[0] + pB[0]) / 3 - H, my = (cy + pA[1] + pB[1]) / 3 - H;
        const d = (mx * lx + my * ly) / H;
        x.fillStyle = d > .06 ? (icy ? 'rgba(225,246,255,' : metal ? 'rgba(235,244,255,' : 'rgba(255,242,222,') + (Math.min(.24, d * .36)).toFixed(3) + ')'
          : 'rgba(2,4,10,' + (Math.min(.36, Math.abs(d) * .45)).toFixed(3) + ')';
        x.beginPath(); x.moveTo(cx, cy); x.lineTo(pA[0], pA[1]); x.lineTo(pB[0], pB[1]); x.closePath(); x.fill();
      }
      // Subtle craters (Rocky/Dusty) or fracture glints (Icy/Metallic).
      if (icy || metal) {
        for (let i = 0; i < 5; i++) {
          const sx = 16 + rnd() * 64, sy = 16 + rnd() * 64, len = 10 + rnd() * 20, ang = rnd() * TAU;
          x.strokeStyle = icy ? 'rgba(225,248,255,.22)' : 'rgba(240,246,255,.18)';
          x.lineWidth = .9;
          x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len); x.stroke();
        }
      } else {
        for (let i = 0; i < 4; i++) {
          const crx = 20 + rnd() * 56, cry = 20 + rnd() * 56, crr = 3.5 + rnd() * 8;
          const cg = x.createRadialGradient(crx - lx * crr * .25, cry - ly * crr * .25, 0, crx, cry, crr);
          cg.addColorStop(0, 'rgba(4,5,10,.36)'); cg.addColorStop(.72, 'rgba(4,5,10,.14)'); cg.addColorStop(1, 'rgba(4,5,10,0)');
          x.fillStyle = cg; x.beginPath(); x.arc(crx, cry, crr, 0, TAU); x.fill();
          const rl = x.createRadialGradient(crx - lx * crr * .55, cry - ly * crr * .55, 0, crx - lx * crr * .55, cry - ly * crr * .55, crr * .6);
          rl.addColorStop(0, 'rgba(255,244,228,.18)'); rl.addColorStop(1, 'rgba(255,244,228,0)');
          x.fillStyle = rl; x.beginPath(); x.arc(crx - lx * crr * .55, cry - ly * crr * .55, crr * .6, 0, TAU); x.fill();
        }
      }
      // Crisp sunlit edge rim highlight on the sun-facing limb.
      const rimGrad = x.createLinearGradient(H + lx * H, H + ly * H, H - lx * H, H - ly * H);
      rimGrad.addColorStop(0, rimCol + '5c');
      rimGrad.addColorStop(.34, rimCol + '00');
      rimGrad.addColorStop(1, '#00000000');
      trace(); x.strokeStyle = rimGrad; x.lineWidth = 2.2; x.stroke();
      x.restore();
      list.push(c);
    }
    return TEX[key] = list;
  }
  function farRocks(ctx, cam, layer) {
    const depth = layer ? .24 : .10, span = layer ? 470 : 330, size = layer ? 44 : 26, alpha = layer ? .94 : .78;
    const sprites = farRockSprites(g.mining.material, layer), scale = cam.scale * (.5 + depth), t = reducedMotion() ? 0 : g.t;
    const v = layer ? 22 : 9, ox = cam.x * depth - t * v * FAR_DRIFT[0], oy = cam.y * depth - t * v * FAR_DRIFT[1];
    const x0 = Math.floor((ox - g.w / 2 / scale) / span) - 1, x1 = Math.ceil((ox + g.w / 2 / scale) / span) + 1;
    const y0 = Math.floor((oy - g.h / 2 / scale) / span) - 1, y1 = Math.ceil((oy + g.h / 2 / scale) / span) + 1;
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      let sd = (i * 73856093 ^ j * 19349663 ^ (layer ? 7919 : 104729)) >>> 0;
      const next = () => (sd = (sd * 1103515245 + 12345) >>> 0) % 1000 / 1000;
      if (next() > (layer ? .48 : .64)) continue;
      const fx = next(), fy = next(), fs = next(), r = Math.max(1.8, size * (.44 + fs * fs * 1.65) * scale);
      const sx = g.w / 2 + ((i + fx) * span - ox) * scale, sy = g.h / 2 + ((j + fy) * span - oy) * scale;
      if (sx < -r || sx > g.w + r || sy < -r || sy > g.h + r) continue;
      const al = alpha * (.68 + .32 * next());
      const sp = sprites[Math.floor(next() * sprites.length)];
      const rot = (next() - .5) * .6 + t * (next() - .5) * (layer ? .09 : .04);
      ctx.save();
      ctx.globalAlpha = al;
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      ctx.drawImage(sp, -r, -r, r * 2, r * 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  // The backdrop painters read pixels back, which can leave their canvas in CPU memory, and some browsers then
  // re-upload it to the GPU on every frame. An ImageBitmap is a fixed texture. The canvas is used for the first
  // frame or two while the bitmap is made.
  function setBackground() {
    const canvas = paintBackground();
    g.background = canvas;
    if (typeof createImageBitmap === 'function') createImageBitmap(canvas).then(bitmap => {
      if (g && g.background === canvas) g.background = bitmap; else bitmap.close?.();
    }).catch(() => {});
  }

  // A message for everyone, or for one pilot (`to`). Online, the host's general messages reach its guests too, and
  // one meant for a guest's ship goes only to that guest.
  function say(text, to) {
    if (!g) return;
    if (to && to !== g.player) { if (to.net && g.net?.host) hostSend(to.net.id, { t: 'say', text }); return; }
    g.message = { text, t: g.t };
    if (g.dom?.status) g.dom.status.textContent = text;
    if (!to && g.net?.host) hostSend(null, { t: 'say', text });
  }
  // ---------- Pirate hails ----------
  // A patrol that opens a channel first: pay what they ask, haggle, call their bluff, ignore them or open fire. What
  // each answer does was rolled on the server's terms before the fight opened (options.hail); the server checks it.
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const HAIL_OPENERS = [
    'Cut your drive and listen. This lane has a toll, and today it is you paying it.',
    'Well, look what drifted in. Nobody has to bleed today, friend. Not if you share.',
    'You are flying through our patch. We take a cut, you keep your hull. Fair, yes?',
    'Power down your guns. We want the cargo, not your corpse. Unless you insist.',
  ];
  function openHail() {
    const hl = g.hail, e = g.enemy, panel = g.dom.panel, C = globalThis.FrontierCrew;
    Sound.play('hail', { own: true });
    const face = hl.captain && C ? '<img class="sc-hail-face" alt="" src="' + C.portrait(hl.captain) + '">' : '';
    const who = (hl.captain ? '<b>' + esc(hl.captain.first + ' “' + hl.captain.nick + '” ' + hl.captain.last) + '</b>' + (hl.wanted ? ' <span class="sc-wanted">WANTED · ' + esc(hl.wanted) + ' Mr</span>' : '') + '<br>' : '') + '<small>' + esc(e?.name || 'Pirate patrol') +
      (g.hostiles.length > 1 ? ' and ' + (g.hostiles.length - 1) + ' more' : '') + '</small>';
    const ask = hl.stage === 'haggled' ? hl.low : hl.demand;
    const line = hl.stage === 'haggled' ? 'Fine. Half, and we never saw each other. Last offer.' : hl.line || HAIL_OPENERS[(hl.opener || 0) % HAIL_OPENERS.length];
    panel.className = 'sc-panel sc-hail';
    panel.innerHTML = '<div class="sc-hail-head">' + face + '<div><p class="sc-hail-tag">◉ INCOMING TRANSMISSION</p>' + who + '</div></div>' +
      '<p class="sc-hail-line">“' + esc(line) + '”</p>' +
      '<p class="sc-hail-ask">They want <b>' + esc(ask) + '</b>.</p><div class="actions sc-hail-actions">' +
      '<button type="button" data-sc="hail" data-hail="pay" class="primary">Pay ' + esc(ask) + '</button>' +
      (hl.stage === 'haggled' ? '' : '<button type="button" data-sc="hail" data-hail="haggle">Haggle</button>' +
        '<button type="button" data-sc="hail" data-hail="bluff">Threaten (' + Math.round(hl.bluffOdds * 100) + '%)</button>' +
        '<button type="button" data-sc="hail" data-hail="ignore">Ignore</button>') +
      '<button type="button" data-sc="hail" data-hail="fight" class="danger">Open fire</button></div>';
    panel.hidden = false;
  }
  function hailAnswer(answer) {
    const hl = g.hail, e = g.enemy;
    if (!hl || hl.stage === 'done') return;
    const panel = g.dom.panel;
    const talk = (outcome, title, text, line) => {
      const haggled = hl.stage === 'haggled';
      hl.stage = 'done'; panel.hidden = true; panel.className = 'sc-panel';
      g.talked = { outcome, haggled, title, text, line };
      for (const h of g.hostiles) h.fleeing = true;
      endGame('victory');
    };
    const fight = (line, edge) => {
      hl.stage = 'done'; panel.hidden = true; panel.className = 'sc-panel';
      say(line);
      Sound.play('radio', { own: true });
      // Opening fire on them while they talk catches their shields half-charged.
      if (edge) for (const h of g.hostiles) if (h.shield) h.shield.hp *= .5;
    };
    if (answer === 'pay') {
      const ask = hl.stage === 'haggled' ? hl.low : hl.demand;
      talk('tribute', 'Tribute paid', 'You handed over ' + ask + '. The pirates kept their word and moved on. It goes through when you return to the console.', '“Pleasure doing business.” The pirates peel away.');
    } else if (answer === 'haggle') {
      if (hl.haggle) { hl.stage = 'haggled'; Sound.play('hail', { own: true }); openHail(); }
      else fight((e?.name || 'Pirate') + ': "Haggle with this, then!"');
    } else if (answer === 'bluff') {
      if (hl.bluff) talk('bluff', 'They backed down', 'One look at your guns and the pirates decided you were not worth it. Hull ' + Math.ceil(g.player.hull) + '/' + g.player.hullMax + '.', '"...Right. Never mind. Burn away."');
      else fight((e?.name || 'Pirate') + ': "Big words. Let\'s see the guns, then!"');
    } else if (answer === 'ignore') {
      if (hl.ignore) talk('ignored', 'They lost interest', 'You let the channel hiss. The pirates went looking for easier prey.', 'The channel goes quiet. The pirates drift off.');
      else fight((e?.name || 'Pirate') + ': "Silent type, eh? Weapons free!"');
    } else if (answer === 'fight') fight('You opened fire first. Their shields are still cycling up!', true);
  }
  // A jolt to one pilot's view.
  function jolt(c, add, max = 1) {
    if (c === g.player) g.shake = Math.min(max, g.shake + add);
    else if (c.net && g.net?.host) g.net.ev.push(['j', Math.round(add * 100) / 100, c.nid]);
  }
  // A sound at a spot in the fight. The host passes its sounds on to the guests, who place them against their own view.
  // `who` is the ship it happens to, so a guest hears hits on its own hull as its own. A sound a guest already made for
  // itself carries that guest's ship id (`src`) and is not played back to it.
  function sfx(name, x, y, k = 1, who = null, src = g?.netSrc || 0) {
    if (!g) return;
    if (g.net?.host && listening()) {
      const key = name + '/' + (who?.nid || 0), gate = g.sfxGate || (g.sfxGate = new Map());
      if (g.t - (gate.get(key) ?? -9) < .03) return;
      gate.set(key, g.t);
      g.net.ev.push(['a', name, r1(x), r1(y), r3(k), who?.nid || 0, src]);
    }
    Sound.play(name, { x, y, k, own: Boolean(who) && who === g.player });
  }
  const fireSound = w => {
    const gun = w.gun;
    if (gun.seismic) return 'seismicLaunch';
    if (gun.ram) return 'ram';
    if (gun.burst) return 'spore';
    if (w.mining) return 'mine';
    if (w.type === 'Acid') return 'acid';
    if (w.type === 'Disruption') return 'disrupt';
    if (w.type === 'Kinetic') return !w.fixed ? 'cannon' : gun.pellets ? 'scatter' : 'rail';
    return 'laser';
  };
  function syncButtons() {
    const set = (name, on) => g.dom.root.querySelector('[data-sc="' + name + '"]')?.setAttribute('aria-pressed', String(on));
    set('autofire', g.autofire); set('disengage', g.spooling); set('automine', Boolean(g.autoMine));
  }
  function toggleShield(c = g.player) {
    const s = c.shield;
    if (!s) { say('No shield generator fitted.', c); return; }
    if (s.overload > 0) { say('Shield emitters overloaded.', c); return; }
    if (s.charging) { s.charging = false; s.up = true; say('Charge stopped. Shields up.', c); sfx('shieldUp', c.x, c.y, 1, c); return; }
    s.up = !s.up;
    sfx(s.up ? 'shieldUp' : 'shieldDown', c.x, c.y, 1, c);
  }
  // Charging pours the capacitor into the shield, one point for one point, far faster than the generator recharges.
  // The shield is down while it charges and comes back up when it is full or the capacitor runs dry.
  const CHARGE_TIME = 2.5;
  function chargeShield(c = g.player) {
    const s = c.shield;
    if (!s) { say('No shield generator fitted.', c); return; }
    if (s.overload > 0) { say('Shield emitters overloaded.', c); return; }
    if (s.charging) { toggleShield(c); return; }
    if (s.hp >= s.max - .5) { say('Shields are already full.', c); return; }
    if (c.cap.hp < 2) { say('Capacitor too low to charge shields.', c); return; }
    s.charging = true; s.up = false;
    say('Charging shields from the capacitor. Shields are down.', c);
    sfx('shieldDown', c.x, c.y, 1, c);
  }
  function toggleAutofire() {
    g.autofire = !g.autofire;
    say(g.autofire ? 'Autofire on. Gunners follow their orders.' : 'Autofire override off. Individual fire modes restored.', g.player);
    syncButtons();
  }
  // Number keys step one weapon through group 1 (left mouse), group 2 (right mouse) and auto (fires on its own at the
  // target whenever it is in range). The choice is remembered per hull and mount.
  function toggleWeaponMode(index) {
    const w = g.player.weapons[index];
    if (!w) return;
    const next = FIRE_MODES[(FIRE_MODES.findIndex(([id]) => id === fireModeOf(w)) + 1) % FIRE_MODES.length];
    Object.assign(w, fireMode(next[0]));
    const prefs = settings();
    if (next[0] === '1') delete prefs.fire[w.key]; else prefs.fire[w.key] = next[0];
    saveSettings(prefs);
    say(w.name + ' set to ' + next[1].toLowerCase() + ': ' + next[2].toLowerCase() + '.', g.player);
  }
  // Whether the mouse button for this weapon's group is held.
  const held = (w, k) => w.group === 2 ? k.down2 : k.down;
  // What a pilot's guns answer to: the local mouse and keys, or what a remote pilot last sent the host.
  const ctl = c => c.net || { aim: g.aim, down: g.pointer.down, down2: g.pointer.down2, autofire: g.autofire || Boolean(g.autoMine?.fire), throwCharge: g.throwCharge };
  function toggleSpool() {
    if (g.ended) return;
    // Online there is no jump to charge: the key opens the menu, where the pilot can leave.
    if (g.net && !g.party) { togglePause(true); return; }
    g.spooling = !g.spooling;
    g.spool = 0;
    const secs = spoolTime();
    say(g.spooling ? 'Charging the jump drive. Hold on for ' + (secs === 4 ? 'four' : 'five') + ' seconds.' : 'Jump cancelled.');
    if (g.spooling) g.comms?.say('escape');
    else Sound.tone(245, 76, .28, 'sine', .046);
    syncButtons();
  }
  // Mining craft keep the drive warm: a jump out of a ring charges a little faster than one out of a fight.
  const spoolTime = () => (g.mining ? 4 : 5) * (1 - Math.min(.5, g.bonus?.spool || 0));
  // Solo sorties can switch priorities while paused. Preserve the crew and hull
  // modifiers on the live craft, including its current charge and shield HP.
  function tacticalPower(){
    const M=globalThis.Frontier.modules;
    const select=document.createElement('select');
    select.setAttribute('aria-label','Power routing for this sortie');
    const routes={Saved:M.routingOf(g.options.state),...M.powerPresets};
    const labels={Saved:'Saved',Balanced:'Balanced',Flight:'Flight · thrust',Gunnery:'Gunnery · capacitor',Defence:'Defence · shields',Mining:'Mining · tools'};
    for(const [key,r] of Object.entries(routes)){
      const opt=new Option(labels[key]+'   '+r.join(' / '),key);
      opt.selected=key===(g.tacticalPower||'Saved');
      select.add(opt);
    }
    const label=document.createElement('label');
    label.className='sc-route';
    label.append('Power · this sortie',select);
    g.dom.panel.querySelector('h2').after(label);
    select.onchange=()=>{
      if(!g||g.net||!g.paused||!Object.hasOwn(routes,select.value))return;
      const p=g.player,old=routes[g.tacticalPower||'Saved'],next=routes[select.value];
      const factor=i=>M.powerScale(next[i])/M.powerScale(old[i]);
      const base=drive(p.driveMass||p.mass,p.thrust,p.L);
      p.thrust*=factor(0);
      const tuned=drive(p.driveMass||p.mass,p.thrust,p.L);
      for(const field of ['accel','top','turn','turnAccel'])p[field]*=tuned[field]/base[field];
      p.cap.regen*=factor(1);
      if(p.shield)p.shield.regen*=factor(2);
      p.utilityFactor=M.powerScale(next[3]);
      g.tacticalPower=select.value;
      select.blur();
    };
  }
  function togglePause(force) {
    if (!g || g.ended || g.panelUp === 'down' || (g.hail && g.hail.stage !== 'done')) return;
    g.paused = force ?? !g.paused;
    g.keys.clear(); g.pointer.down = g.pointer.down2 = false;
    const panel = g.dom.panel;
    // Online the menu does not stop the fight; it only takes the pilot's hands off the controls.
    if (g.paused && g.approach) {
      const a = g.approach;
      panel.innerHTML = '<h2>' + a.title + '</h2><p>Bring your bow within ' + a.range + ' m and match speed with ' +
        a.matchLabel + '. Hold ' + a.grabLabel + ' below ' + a.speedLimit + ' m/s to ' + a.action.toLowerCase() +
        '.</p><div class="actions"><button type="button" data-sc="resume" class="primary">Resume</button>' +
        '<button type="button" data-sc="abort-approach">Abort approach</button></div>';
      panel.hidden = false;
      panel.querySelector('button').focus();
    } else if (g.paused && g.net) {
      const out = !g.party ? '<button type="button" data-sc="leave">' + (g.net.host ? 'Close the room' : 'Leave arena') + '</button>'
        : g.gunner != null ? '<button type="button" data-sc="leave">Leave the turret</button>' : '<button type="button" data-sc="spool-now">Jump out</button>';
      panel.innerHTML = '<h2>' + (g.party ? (g.party.kind === 'crew' ? 'Crew fight' : 'Squadron fight') : 'Online arena · room ' + g.net.code) + '</h2><p>The fight goes on while this menu is open.</p>' + controlsHelp() + '<div class="actions">' +
        '<button type="button" data-sc="resume" class="primary">Resume</button>' + out + '</div>';
      panel.hidden = false;
      panel.querySelector('button').focus();
    } else if (g.paused) {
      panel.innerHTML = '<h2>' + (g.mining && g.practice ? 'Mining simulator' : g.practice ? 'Combat simulator' : 'Paused') + '</h2>' + controlsHelp() + '<div class="actions">' +
        '<button type="button" data-sc="resume" class="primary">Resume</button>' +
        (g.practice ? '<button type="button" data-sc="retreat-now">End practice</button>' : '<button type="button" data-sc="spool-now">Jump out</button>') + '</div>';
      tacticalPower();
      panel.hidden = false;
      panel.querySelector('button').focus();
    } else { panel.hidden = true; g.last = performance.now(); g.dom.canvas.focus({ preventScroll: true }); }
  }
  function controlsRows(binds, opts = {}) {
    const k = id => keyLabel(binds[id]);
    return [[k('thrust') + ' / ' + k('reverse'), 'Thrust / reverse'], [k('left') + ' / ' + k('right'), 'Turn'], [k('strafeLeft') + ' / ' + k('strafeRight'), 'Strafe'],
      ['Mouse', 'Aim turrets'], ['Left click', 'Hold to fire group 1'], ['Right click', 'Hold to fire group 2'], [k('shield'), 'Raise or lower shields'], [k('charge'), 'Charge shields from the capacitor (shields down meanwhile)'], [k('boost'), 'Hold to boost (drains the capacitor fast)'], [k('brake'), 'Hold to brake'],
      ...(opts.fixed ? [['Fixed weapons', 'Aim with the bow']] : []), ...(opts.missile !== false ? [[k('missile'), opts.charge ? 'Throw a Seismic Charge' : 'Launch missile']] : []),
      ['1–9', 'Set a weapon to group 1, group 2 or auto'], [k('autofire'), 'Autofire all weapons'], [k('mark'), 'Mark or clear a ship for gunners'], ['Wheel', 'Zoom'],
      ...(opts.scan ? [[k('scan'), 'Hold on a rock to scan it'], [k('automine'), 'Auto mine: the ship works rock slowly on its own']] : []), ...(opts.jump !== false ? [[k('jump'), 'Charge the jump drive and jump out']] : [])];
  }
  function controlsHelp() {
    return '<dl class="sc-keys">' + controlsRows(g.binds, { fixed: g.player.weapons.some(w => w.fixed), missile: g.player.weapons.some(w => w.type === 'Missile' || w.gun.seismic), charge: g.player.weapons.some(w => w.gun.seismic), jump: true, scan: Boolean(g.mining) })
      .map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
  }

  // ---------- Simulation ----------
  function loop(now) {
    if (!g) return;
    g.frame = requestAnimationFrame(loop);
    // A frame stamp can be older than the hidden-tab ticker's last step: time never runs backwards.
    const dt = clamp((now - g.last) / 1000, 0, .05);
    g.last = now;
    if (g.mining && !document.hidden) {
      const fps = g.fpsAvg = (g.fpsAvg ?? 60) * .97 + (dt > 0 ? Math.min(120, 1 / dt) : 60) * .03;
      // It also draws at a lower pixel density; after a second slump it stays low rather than flip-flopping.
      if (!g.lowFx && fps < 40 && g.t > 3) { g.lowFx = true; g.lowFxT = g.t; g.lowFxN = (g.lowFxN || 0) + 1; g.onResize?.(); }
      else if (g.lowFx && g.lowFxN < 2 && fps > 56 && g.t - g.lowFxT > 8) { g.lowFx = false; g.onResize?.(); }
    }
    try { frame(dt); } catch (error) { if (!g.loopError) console.error('Flight loop', error); g.loopError = error; }
  }
  function frame(dt) {
    // A heavy hit freezes the frame for an instant; the last kill plays out in slow motion.
    const real = dt;
    if (!g.net) {
      if (g.hitstop > 0) { g.hitstop -= real; dt *= .06; }
      else if (g.slowmo > 0) { g.slowmo -= real; dt *= .35; }
    }
    if (guest()) { g.t += dt; guestStep(dt); }
    else if (g.hail && g.hail.stage !== 'done') { fxStep(dt); }
    else if (!g.paused || g.net) { g.t += dt; step(dt); if (g.net) hostTick(dt); }
    if (g.drifters) drifterStep(real * (g.slowmo > 0 ? .35 : 1));
    if (g.leviathans.length && (!g.paused || g.net)) leviathanStep(dt);
    draw();
    soundFrame();
  }
  // Engines and beams are held sounds: each frame says which are going, how hard and where.
  function soundFrame() {
    const cam = g.cam;
    if (!cam) return;
    Sound.listen(cam.x, cam.y, cam.scale, Math.max(g.w, g.h) / 2);
    if (!g.paused && !(g.ended && g.ending > 1)) {
      const p = g.player, at = (x, y, v) => { const a = Sound.place(x, y); a.level *= v; return a; };
      if(g.spooling&&!g.ended)Sound.hold('drive','spool',{level:1,pan:0},g.spool);
      if (p.hull > 0 && p.input && !g.jumpExit) Sound.hold('engine', 'engine', {level:.45,pan:0}, Math.max(Math.max(0, p.input.thrust), Math.abs(p.input.thrust) * .5, Math.abs(p.input.strafe) * .6), p.boosting ? 1 : 0,{engine:p.engine,reverse:p.input.thrust<0,strafe:p.input.strafe});
      const nearby=[];
      for(const c of [...(g.crew||[]), ...g.hostiles]){
        if(c.hull<=0||c.fauna||!c.art?.nozzles?.length)continue;
        const dx=c.x-p.x,dy=c.y-p.y,d=Math.hypot(dx,dy)||1;
        if(d>2400)continue;
        const radial=((c.vx-p.vx)*dx+(c.vy-p.vy)*dy)/d;
        nearby.push({c,d,shift:clamp(1-radial/1400,.67,1.4)});
      }
      for(const {c,d,shift} of nearby.sort((a,b)=>a.d-b.d).slice(0,3)){
        Sound.hold(c,'engine',at(c.x,c.y,.32/(1+d/680)),Math.max(.15,Math.abs(c.input?.thrust||0)),c.boosting?1:0,{engine:c.engine,shift});
      }
      if(p.hull>0&&p.hull<p.hullMax*.25&&g.t>=(g.nextFault||0)){
        Sound.play('fault',{own:true});g.nextFault=g.t+3+Math.random()*5;
      }
      for (const c of [p, ...(g.crew || []), ...g.hostiles]) {
        if (c.hull <= 0) continue;
        for (const w of c.weapons || []) if (w.beam) Sound.hold(w, w.gun.drill ? 'drill' : w.gun.leech ? 'leech' : 'beam', at(w.beam.x0, w.beam.y0, c === p ? 1 : .7), w.beam.hit,0,{material:w.beam.material});
      }
    }
    Sound.sweep();
  }
  function step(dt) {
    const p = g.player, e = g.enemy;
    if (g.damageControl) DeckAction.tick(g);
    if (!g.ended) {
      p.input = pilotInput(g.keys,g.binds);
    } else p.input = { thrust: 0, strafe: 0, turn: 0 };
    g.aim = screenToWorld(g.pointer.sx, g.pointer.sy);
    if (g.approach) {
      const a = g.approach, wasReady = a.ready, latched = a.proof;
      if (!latched) {
        // Use the same thrusters, brake and boost as combat. Match in the contact's reference frame.
        const match = g.keys.has(a.match);
        if (match) { p.vx -= a.vx; p.vy -= a.vy; }
        fly(p, dt, false, match);
        if (match) { p.vx += a.vx; p.vy += a.vy; p.x += a.vx * dt; p.y += a.vy * dt; }
        if (!p.boosting) p.cap.hp = Math.min(p.cap.max, p.cap.hp + p.cap.regen * dt * (g.nebulaFx?.capRegenMult || 1));
      } else p.input = { thrust: 0, strafe: 0, turn: 0 };
      const done = EncounterFlight.step(a, p, dt, g.keys.has(a.grab));
      if (a.ready && !wasReady) Sound.play('radio', { own: true });
      if (a.proof && !latched) Sound.play('orePickup', { own: true, k: 1 });
      fxStep(dt);
      if (done) {
        const session = g;
        // Let this frame finish before handing control to boarding or a possible ambush.
        queueMicrotask(() => {
          if (g !== session) return;
          close();
          session.options.approach.onArrive(a.proof);
        });
      }
      return;
    }
    if (g.autoMine) autoMineStep(dt);
    if (g.crew) for (const c of g.crew) c.input = c.hull > 0 && c.net ? c.net.input : { thrust: 0, strafe: 0, turn: 0 };
    if (g.operation) operationStep(dt);
    if (g.hangar) hangarStep(dt);
    broodStep(dt);
    const crew = pilots(), allies = g.allies || [], all = [...crew, ...allies, ...g.hostiles];
    if (g.operation) {
      g.operation.ships = all;
      for (const c of [...allies, ...g.hostiles]) if (live(c)) operationThink(c, dt);
    } else {
      for (const a of allies) if (a.hull > 0) allyThink(a, dt);
      // Each hostile goes for the nearest pilot still flying; a gnawer stays on the hull it has latched on to.
      for (const h of g.hostiles) if (h.hull > 0) { h.prey = preyOf(h) || p; think(h, h.prey, dt); }
    }
    for (const c of all) if (c.hull > 0 && !c.latched) fly(c, dt);
    if (g.props.length) propStep(all, dt);
    for (const h of g.hostiles) {
      if (h.fauna) { if (h.hull > 0 && h.prey?.hull > 0 && !g.ended) melee(h, h.prey, dt); continue; }
      for (const c of [...crew, ...allies]) if (c.hull > 0 && live(h)) collide(c, h);
    }
    for (let i = 0; i < crew.length; i++) for (let j = i + 1; j < crew.length; j++) if (crew[i].hull > 0 && crew[j].hull > 0) collide(crew[i], crew[j]);
    if (g.operation?.team === 2) {
      for (const a of g.hostiles) if (live(a) && a.team === 0)
        for (const b of g.hostiles) if (live(b) && b.team === 1) collide(a,b);
    }
    if (g.mining) mineStep(dt);
    // Each refocus picks the nearest live hostile: the one the HUD shows and auto weapons shoot at.
    g.enemy = focus();
    if (p.hull > 0 && !g.ended) fireWeapons(p, playerTarget(), dt);
    g.throwCharge = false;
    if (g.crew) for (const c of g.crew) { if (c.hull > 0 && !g.ended) fireWeapons(c, targetFor(c), dt); if (c.net) c.net.throwCharge = false; }
    for (const a of allies) if (a.hull > 0 && !g.ended) fireWeapons(a, a.target || null, dt);
    for (const h of g.hostiles) if (h.hull > 0 && !g.ended && h.prey?.hull > 0) fireWeapons(h, h.prey, dt);
    for (const c of all) shields(c, dt);
    const recharge = dt * (g.nebulaFx?.capRegenMult || 1);
    for (const c of all) if (!c.boosting && !c.shield?.charging) c.cap.hp = Math.min(c.cap.max, c.cap.hp + c.cap.regen * recharge);
    for (const h of g.hostiles) if (h.regrow && h.hull > 0) for (const f of FACINGS) h.armor[f].hp = Math.min(h.armor[f].max, h.armor[f].hp + h.regrow * dt);
    moveShots(dt);
    moveMissiles(dt);
    for (const c of all) for (const f of FACINGS) c.armor[f].flash = Math.max(0, c.armor[f].flash - dt * 2);
    // One of several hostiles going down breaks up on the spot; the last one ends the fight below.
    for (const h of g.hostiles) if (h.hull <= 0 && !h.gone && h.kind !== 'Dummy') {
      h.gone = true; h.latched = null;
      if (h.fled) { g.lastOut = 'fled'; continue; }
      g.lastOut = 'kill';
      if (g.arena && h.lastBy?.score) h.lastBy.score.kills++;
      killFx(h);
      if (h.captain) { g.captainOut = 'killed'; label(h.x, h.y - h.L * .4 - 26, 'BOUNTY CLAIMED', '#7dffb0'); say(h.tag + ' is dead. The bounty is yours.'); }
      wreck(h, h.kind === 'Fauna' && g.hostiles.length > 3 ? .6 : 1);
      const left = g.hostiles.filter(x => x.hull > 0).length;
      if (left || g.mining || g.arena || g.operation) { boom(h.x, h.y, clamp(h.L / 220, .25, 1.6)); g.kills = (g.kills || 0) + 1; if (g.arena) arenaTally(); if (h.kind === 'Pirate' && g.mining) { g.raidKills = (g.raidKills || 0) + 1; say(left ? 'Raider down. One more out there.' : 'Raiders destroyed. The ring is quiet again.'); } if (h.fauna === 'gnawer') say(left ? left + (left === 1 ? ' gnawer' : ' gnawers') + ' left.' : 'Swarm cleared.'); }
    }
    // A pirate that got clear of every pilot has jumped away.
    for (const h of g.hostiles) if (h.fleeing && h.hull > 0 && !h.fled) {
      const near = nearestPilot(h.x, h.y);
      if (!near || Math.hypot(near.x - h.x, near.y - h.y) > 1500) { h.fled = true; h.hull = 0; g.lastOut = 'fled'; g.fled = (g.fled || 0) + 1; say(h.captain ? h.tag + ' escaped. The bounty on them will grow.' : h.name + ' jumped away.'); if (h.captain) g.captainOut = 'fled'; Sound.tone(300, 1400, .5, 'sawtooth', .05); }
    }
    for (const a of allies) if (a.hull <= 0 && !a.gone) {
      if (g.operation || a === g.contact) { a.gone=true; boom(a.x,a.y,1); wreck(a,1); continue; }
      if (a.bay) { a.gone = true; boom(a.x, a.y, .4); wreck(a, .6); continue; }
      a.gone = true; g.mercDown = true;
      boom(a.x, a.y, clamp(a.L / 200, .5, 1.4)); wreck(a, 1); g.shake = Math.max(g.shake, .6);
      say(a.merc.nick + ': "I\'m hit, I\'m hit! Punching out!"');
    }
    damageFx(dt);
    alarms();
    if (g.arena) {
      g.hostiles = g.hostiles.filter(h => !h.gone);
      const a = g.arena;
      if (g.hostiles.length) a.next = 3;
      else if (a.auto && !g.ended && (a.next -= dt) <= 0) { a.wave++; a.best = Math.max(a.best, a.wave - 1); arenaWave(a.wave); a.next = 3; }
    }
    fxStep(dt);
    // A lost rescue takes priority over a simultaneous Corsair kill or escape.
    if (!g.ended && g.contact?.side === 'player' && g.contact.hull <= 0) {
      g.trafficLost = true;
      endGame(p.hull <= 0 ? 'defeat' : 'retreat');
    }
    if (g.spooling && !g.ended) {
      g.spool += dt / spoolTime();

      if (g.spool >= 1) endGame('retreat');
    }
    if (!g.ended) {
      if (g.arena) { for (const c of pilots()) if (c.hull <= 0 && !c.downed) arenaDown(c); arenaPanel(); }
      else if (g.party) partyStep();
      else if (p.hull <= 0) endGame('defeat');
      else if (g.operation) operationGoal(dt);
      else if (g.mining && g.crew?.length) for (const c of g.crew) {
        if (c.hull > 0) continue;
        if (!c.downed) { c.downed = true; c.downAt = g.t; boom(c.x, c.y, 1.2); wreck(c, 1.3); say(c.name + "'s ship is down. A new one is on its way."); }
        else if (g.t - c.downAt > 4) rebuildPilot(c, p.x + rand(-300, 300), p.y + 320);
      }
      else if (e?.kind === 'Dummy') { if (e.hull <= 0 && !(g.respawn > 0)) dummyDown(); }
      else if (!g.mining && !g.arena && g.hostiles.length && g.hostiles.every(h => h.hull <= 0)) endGame('victory');
    }
    if (e && g.respawn > 0 && (g.respawn -= dt) <= 0) {
      Object.assign(e, enemyCraft('Dummy'), { x: e.x, y: e.y, a: e.a });
      say('Target dummy rebuilt.');
    }
    if (g.ended) {
      g.ending += dt;
      if (g.ending >= 1.6 && g.dom.panel.hidden) showResult();
    }
  }
  const live = c => c && c.hull > 0 && !(c.kind === 'Dummy' && g.respawn > 0);
  // Wrecks, sparks, smoke and damage numbers age the same way on the host and on a guest's screen.
  function fxStep(dt) {
    g.wrecks = g.wrecks.filter(wr => stepWreck(wr, dt));
    g.particles = g.particles.filter(q => (q.life -= dt) > 0);
    for (const q of g.particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - dt * (q.drag ?? 1.5); q.vy *= 1 - dt * (q.drag ?? 1.5); }
    g.texts = g.texts.filter(t => (t.life -= dt) > 0);
    for (const t of g.texts) t.y -= (t.label ? 18 : 34) * dt * (t.life > .8 ? 2 : 1);
    g.shake = Math.max(0, g.shake - dt * 3);
    g.hurt = Math.max(0, (g.hurt || 0) - dt * 1.6);
    for (const c of [g.player, ...(g.allies || []), ...g.hostiles]) if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt * 7);
    // Clears the spoken line once it has faded from the screen.
    if (g.message && g.t - g.message.t > 4.5 && g.dom?.status?.textContent) g.dom.status.textContent = '';
  }
  // ---------- Feel ----------
  // How much fight a craft has left: hull, shield, plating and guns.
  function strength(c) {
    return Math.max(0, c.hull) + (c.shield && c.shield.overload <= 0 ? c.shield.hp : 0) + FACINGS.reduce((n, f) => n + (c.armor[f]?.hp || 0), 0) * .6 +
      (c.weapons || []).reduce((n, w) => n + (w.power || 0), 0) * 3;
  }
  // A hostile ship destroyed: a freeze, a kick and a sting, before the wreck flies apart.
  function killFx(h) {
    const last = !g.hostiles.some(x => x !== h && x.hull > 0);
    g.hitstop = Math.max(g.hitstop || 0, last ? .14 : .09);
    if (last && !g.mining && !g.arena) g.slowmo = .9;
    g.shake = Math.max(g.shake, last ? 1 : .55);
    label(h.x, h.y - h.L * .4, h.kind === 'Fauna' ? 'KILLED' : 'DESTROYED', '#ffd27a');
    Sound.play('kill', { x: h.x, y: h.y, k: last ? 1.4 : 1 });
  }
  // Damaged ships smoke, and burn when they are close to breaking up.
  function damageFx(dt) {
    if (g.lowFx && Math.random() < .5) return;
    for (const c of [g.player, ...(g.crew || []), ...(g.allies || []), ...g.hostiles]) {
      if (!(c.hull > 0) || c.fauna || c.kind === 'Dummy' || c.gone) continue;
      const k = c.hull / c.hullMax, size = clamp(c.L / 104, .6, 3), w = widthOf(c);
      if (k >= .6) continue;
      if (!c.burns) c.burns = Array.from({ length: 2 + Math.floor(Math.random() * 2) }, () => [rand(-.32, .3), rand(-.28, .28)]);
      if (Math.random() < (.6 - k) * 40 * dt * size) {
        const [f, s] = c.burns[Math.floor(Math.random() * c.burns.length)], at = world(c, f * c.L, s * w);
        g.particles.push({ x: at.x, y: at.y, vx: c.vx * .6 + rand(-14, 14), vy: c.vy * .6 + rand(-14, 14), life: rand(1.2, 2.4), max: 2.4,
          r: rand(6, 12) * size, color: k < .3 ? '#1e1a19' : '#5d5853', smoke: true, drag: .6, thick: true });
      }
      if (k < .3) for (const [f, s] of c.burns) {
        if (Math.random() > 32 * dt) continue;
        const at = world(c, f * c.L, s * w), back = c.a + Math.PI;
        g.particles.push({ x: at.x, y: at.y, vx: c.vx * .8 + Math.cos(back) * rand(10, 40) + rand(-15, 15), vy: c.vy * .8 + Math.sin(back) * rand(10, 40) + rand(-15, 15),
          life: rand(.2, .5), max: .5, r: rand(3.5, 7) * size, color: Math.random() < .3 ? '#fff0c8' : Math.random() < .6 ? '#ffb257' : '#ff6a2a', glow: true, drag: 2 });
        if (Math.random() < .08) g.particles.push({ x: at.x, y: at.y, vx: c.vx + rand(-90, 90), vy: c.vy + rand(-90, 90), life: rand(.4, .9), max: .9, r: rand(.8, 1.6), color: '#ffcf7a', glow: true, drag: .5 });
      }
    }
  }
  // Sirens: a two-tone wail with the hull critical, a double chirp with the shields down.
  function alarms() {
    const p = g.player;
    if (!(p.hull > 0) || g.ended || g.paused) { g.warn = null; return; }
    const s = p.shield, shieldDown = Boolean(s && (s.overload > 0 || s.hp <= s.max * .04)), hull = p.hull < p.hullMax * .3;
    g.warn = { shield: shieldDown, hull };
    if (hull && g.t >= (g.nextSiren || 0)) { Sound.play('siren', { own: true }); g.nextSiren = g.t + 2.4; g.nextShieldAlarm = g.t + 1.2; }
    else if (shieldDown && g.t >= (g.nextShieldAlarm || 0)) { Sound.play('shieldAlarm', { own: true }); g.nextShieldAlarm = g.t + 1.7; }
  }
  // Big words over the fight: SHIELD DOWN, PLATING STRIPPED, DESTROYED.
  function label(x, y, text, color) { g.texts.push({ x, y, label: text, color, life: 1.4, max: 1.4, value: 0 }); }
  // A wingman or carrier fighter: picks the hostile nearest the pilot, closes to its gun range and circles it.
  function allyThink(a, dt) {
    const p = g.player;
    if (a.bay?.homing) { homeThink(a); return; }
    let best = null, near = Infinity;
    for (const h of g.hostiles) {
      if (!live(h) || h.fled) continue;
      const d = Math.hypot(h.x - p.x, h.y - p.y) + Math.hypot(h.x - a.x, h.y - a.y) * .5;
      if (d < near && (!g.mining || Math.hypot(h.x - p.x, h.y - p.y) < 1600)) { near = d; best = h; }
    }
    a.target = best;
    if (best) { a.brain = a.hull < a.hullMax * .3 ? 'evade' : a.brain; think(a, best, dt); return; }
    // Nothing to shoot: hold station off the pilot's flank.
    const side = p.a + Math.PI * (a.bay ? .55 + .3 * a.bay.index : .75), out = Math.max(230, p.L * .6), sx = p.x + Math.cos(side) * out, sy = p.y + Math.sin(side) * out;
    const dx = sx - a.x, dy = sy - a.y, dist = Math.hypot(dx, dy), face = dist > 60 ? Math.atan2(dy, dx) : p.a, err = wrap(face - a.a);
    a.input = { thrust: dist > 90 ? 1 : 0, strafe: 0, turn: Math.abs(err) < .05 ? 0 : Math.sign(err) * Math.min(1, Math.abs(err) * 2), boost: dist > 900 };
    if (dist < 160) { a.vx += (p.vx - a.vx) * dt * 2; a.vy += (p.vy - a.vy) * dt * 2; }
  }
  // ---------- Carrier hangars ----------
  // A carrier launches each fitted craft from its own numbered pad. A shot-up fighter flies home, is patched
  // and goes back out; a lost one is replaced from the spares. A flight chief speeds up every step.
  const FIGHTERS = {
    wasp: { hull: 'wasp', hp: .85, mass: 12, thrust: 9.5, power: .34, turrets: [[0, [.43, .03]], [0, [.575, .03]]] },
    lark: { hull: 'lark', hp: .75, mass: 10, thrust: 9.5, power: .4, turrets: [[1, [.5, .03]]] },
    mule: { hull: 'mule', hp: 1.25, mass: 16, thrust: 9, power: .36, turrets: [[0, [.36, .16]], [0, [.55, .16]]] },
    needle: { hull: 'needle', hp: .7, mass: 9, thrust: 9.5, power: .4, turrets: [[2, [.5, .1]]] },
  };
  const HANGAR = { first: 1.6, gap: 1.5, turnaround: 12, replace: 26, spares: 2, hurt: .35 };
  function openHangar(subject) {
    const { modules, logistics } = globalThis.Frontier, frame = logistics.hulls[subject.hull];
    const speed = (frame.flightCycle||1) * (1 + (g.bonus.hangarTurnaround || 0));
    const bays = [];
    modules.hangarSlots(subject).forEach((id, index) => {
      const type = FIGHTERS[id];
      if (!type) return;
      image(fleetHullArt(id).src);
      const name = logistics.hulls.find(h => h?.id === id).name;
      // Preserve physical pad indices while staggering only occupied launch slots.
      bays.push({ index, type, name, craft: null, at: (HANGAR.first + bays.length * HANGAR.gap) / speed, lost: 0 });
    });
    return { bays, speed, repair: 1 + (g.bonus.wingmanRepair || 0) };
  }
  const bayPoint = bay => { const p = g.player, spots = p.art.launch?.length ? p.art.launch : [[.5, .5]]; return artPoint(p, ...spots[bay.index % spots.length]); };
  function fighterCraft(bay) {
    const { type, name } = bay, art = fleetHullArt(type.hull), p = g.player, at = bayPoint(bay);
    const c = enemyCraft('Pirate', { id: type.hull, name, src: art.src, L: art.length, mass: type.mass, thrust: type.thrust, hp: type.hp, turret: art.gun, flame: art.flame,
      armor: { front: 'light', right: 'light', left: 'light', rear: 'light' }, cap: [30, 7], range: 300, turrets: type.turrets, fixed: [], ammo: { Kinetic: 40 }, nozzles: art.nozzles });
    for (const w of c.weapons) w.power = w.power / HOSTILE_POWER * type.power;
    const hull = Math.round(c.hullMax / HOSTILE_HULL);
    return Object.assign(c, { side: 'player', team: p.team, kind: 'Fighter', npc: true, bay, name: name + ' ' + (bay.index + 1), hullMax: hull, hull, weak: null, resist: null,
      x: at.x, y: at.y, a: p.a, vx: p.vx + Math.cos(p.a) * 140, vy: p.vy + Math.sin(p.a) * 140 });
  }
  function hangarStep(dt) {
    const H = g.hangar, p = g.player;
    g.allies = g.allies.filter(a => !a.bay || a.hull > 0 && !a.landed);
    const threat = g.hostiles.some(h => live(h) && !h.fled && (!g.mining || Math.hypot(h.x - p.x, h.y - p.y) < 2200));
    for (const bay of H.bays) {
      const c = bay.craft;
      if (c && c.hull <= 0) {
        bay.craft = null; bay.lost++; bay.homing = false;
        bay.at = bay.lost > HANGAR.spares ? Infinity : g.t + HANGAR.replace / H.speed;
        if (!g.ended) say(c.name + ' is gone. ' + (bay.lost > HANGAR.spares ? 'That bay is out of spares.' : 'The deck crew is readying another.'));
      } else if (c) {
        if (!bay.homing && (c.hull < c.hullMax * HANGAR.hurt || !threat)) bay.homing = true;
        const at = bayPoint(bay);
        if (bay.homing && Math.hypot(c.x - at.x, c.y - at.y) < 70) {
          const hurt = c.hull < c.hullMax * .8;
          c.landed = true; bay.craft = null; bay.homing = false;
          bay.at = g.t + (hurt ? HANGAR.turnaround / H.speed / H.repair : 3 / H.speed);
        }
      } else if (threat && !g.ended && p.hull > 0 && g.t >= bay.at) {
        bay.craft = fighterCraft(bay);
        g.allies.push(bay.craft);
        g.comms?.say('launch');
        if (!H.called) { H.called = true; say(bay.craft.name + ' away.'); }
        sfx('boost', bay.craft.x, bay.craft.y, 1, bay.craft);
      }
    }
    g.allies = g.allies.filter(a => !a.landed);
  }
  // Homing: straight for the bay, matching the carrier's own speed on the way in.
  function homeThink(a) {
    const p = g.player, at = bayPoint(a.bay), dx = at.x - a.x, dy = at.y - a.y, d = Math.hypot(dx, dy) || 1, err = wrap(Math.atan2(dy, dx) - a.a), pace = Math.min(a.top, 90 + d * .9);
    a.target = null;
    a.input = { thrust: Math.abs(err) < 1 ? 1 : 0, strafe: 0, turn: Math.abs(err) < .05 ? 0 : Math.sign(err) * Math.min(1, Math.abs(err) * 2) };
    a.vx += (p.vx + dx / d * pace - a.vx) * .06; a.vy += (p.vy + dy / d * pace - a.vy) * .06;
  }
  // A broodmother hatches mites from her egg sac for as long as she lives, a few at a time.
  function broodStep(dt) {
    for (const h of g.hostiles) {
      const b = h.brood;
      if (!b || h.hull <= 0 || g.ended || (b.next -= dt) > 0) continue;
      b.next = b.every;
      const mites = g.hostiles.filter(m => m.mother === h && m.hull > 0).length;
      if (mites >= b.alive || b.hatched >= b.total || g.arena && g.hostiles.length >= ARENA_MAX) continue;
      const cls = ENEMY_CLASSES.Alien.find(c => c.id === 'mite'), at = artPoint(h, b.x, b.y);
      for (let i = 0; i < 2 && mites + i < b.alive; i++) {
        const m = enemyCraft('Alien', cls);
        Object.assign(m, { mother: h, x: at.x + rand(-20, 20), y: at.y + rand(-20, 20), a: h.a - Math.PI / 2 + rand(-.5, .5), vx: h.vx, vy: h.vy });
        if (h.nid != null) m.nid = ++g.nidSeq;
        b.hatched++; g.hostiles.push(m);
      }
      spark(at.x, at.y, '#b6ff7a', 12, 0, 0);
      if (!b.told) { b.told = true; say('The Broodmother is hatching. Mites incoming.'); }
    }
  }
  // Pirates who have lost a ship weigh up the fight; a side that is clearly losing breaks off and runs for it.
  const RUN_LINES = ['Fall back! Fall back!', 'This one bites. Burn for the jump point!', 'Cut your losses, we\'re out!', 'Not worth it. Scatter!', 'Abort, abort! Break off!'];
  const CAPTAIN_RUN = ['You haven\'t seen the last of me!', 'Not today. Not like this!', 'Burn everything to the drive. We\'re leaving!', 'I\'ll remember your transponder, pilot.'];
  function fleeStep(e, p, dt) {
    if (!e.fleeing && e.captain && e.hull < e.hullMax * .3 && !g.arena && !g.party) {
      e.fleeing = true;
      say(e.tag + ': "' + CAPTAIN_RUN[Math.floor(Math.random() * CAPTAIN_RUN.length)] + '" The captain is running. Catch them before they jump!');
      Sound.play('radio', { own: true });
      label(e.x, e.y - e.L * .5, 'CAPTAIN RUNNING', '#ff7a5c');
    }
    if (!e.fleeing) {
      if (!(g.kills >= 1) || g.arena || g.party || e.kind !== 'Pirate') return false;
      if ((e.moraleT = (e.moraleT ?? 1.2) - dt) > 0) return false;
      e.moraleT = 2;
      const ours = g.hostiles.filter(h => h.hull > 0 && !h.fled).reduce((n, h) => n + strength(h), 0);
      const theirs = [...pilots(), ...(g.allies || [])].filter(c => c.hull > 0).reduce((n, c) => n + strength(c), 0);
      if (ours > theirs * .8 || Math.random() > .5) return false;
      for (const h of g.hostiles) if (h.hull > 0 && !h.fled) h.fleeing = true;
      say(e.name + ': "' + RUN_LINES[Math.floor(Math.random() * RUN_LINES.length)] + '"');
      Sound.play('radio', { own: true });
      label(e.x, e.y - e.L * .5, 'RUNNING', '#ffb08a');
    }
    const away = Math.atan2(e.y - p.y, e.x - p.x), err = wrap(away - e.a);
    e.input = { thrust: Math.abs(err) < 1.3 ? 1 : .25, strafe: 0, turn: Math.abs(err) < .05 ? 0 : Math.sign(err) * Math.min(1, Math.abs(err) * 2), boost: Math.abs(err) < .5 };
    return true;
  }
  function preyOf(h) {
    if (h.latched && h.latchedOn?.hull > 0) return h.latchedOn;
    if (h.latched) h.latched = null;
    // Raiders keep pursuing the shipment unless its defender gets in close.
    if (g.contact?.side === 'player' && live(g.contact) && Math.hypot(g.player.x - h.x, g.player.y - h.y) > 250) return g.contact;
    return nearestPilot(h.x, h.y);
  }
  // A remote pilot's auto weapons: the nearest hostile, or with friendly fire on, the nearest of anyone.
  function targetFor(c) {
    let best = null, near = Infinity;
    for (const t of g.pvp ? [...g.hostiles, ...pilots().filter(o => o !== c)] : g.hostiles) {
      if (!live(t)) continue;
      const d = Math.hypot(t.x - c.x, t.y - c.y) - t.L * .4;
      if (d < near) { near = d; best = t; }
    }
    return best;
  }
  function focus() {
    const p = g.player;
    let best = null, near = Infinity;
    for (const h of g.hostiles) {
      if (!live(h)) continue;
      const d = Math.hypot(h.x - p.x, h.y - p.y) - h.L * .4;
      if (d < near) { near = d; best = h; }
    }
    // The first live target may arrive well into a mining run or an arena session.
    if (!g.reportedContact && best && best.kind !== 'Dummy' && !g.ended && g.comms) {
      g.reportedContact = true;
      g.comms.say('combat');
    }
    return best || g.enemy || g.hostiles[0] || null;
  }
  // Auto weapons shoot the nearest hostile. On a mining run with nothing hostile close by, they work the rock
  // under the reticle instead.
  function playerTarget() {
    const e = g.enemy;
    if (g.pvp) return targetFor(g.player);
    if (live(e) && (!g.mining || Math.hypot(e.x - g.player.x, e.y - g.player.y) < reachOf(1300))) return e;
    return g.mining ? g.lock : null;
  }

  function markTarget() {
    const p = screenToWorld(g.pointer.sx,g.pointer.sy);
    let pick = null, nearest = Infinity;
    for (const c of g.hostiles) {
      if (!live(c)) continue;
      const d = Math.hypot(p.x-c.x,p.y-c.y);
      if (d < nearest && d < Math.max(c.L*.56,22/(g.cam?.scale||1))) { pick = c; nearest = d; }
    }
    const hadMark = Boolean(g.marked);
    g.marked = pick === g.marked ? null : pick;
    say(g.marked ? 'Target marked · ' + pick.name : hadMark ? 'Target mark cleared.' : 'Point at a hostile and press ' + keyLabel(g.binds.mark) + ' to mark it.', g.player);
  }
  function drawMark(ctx, cam) {
    const c = g.marked;
    if (!live(c) || !g.hostiles.includes(c)) { g.marked = null; return; }
    const r = Math.max(19,c.L*.6*cam.scale), corner = Math.min(20,r*.45);
    ctx.save(); ctx.translate(c.x,c.y); ctx.scale(1/cam.scale,1/cam.scale);
    ctx.strokeStyle = ctx.fillStyle = '#ffdb77'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (const x of [-1,1]) for (const y of [-1,1]) {
      ctx.moveTo(x*(r-corner),y*r); ctx.lineTo(x*r,y*r); ctx.lineTo(x*r,y*(r-corner));
    }
    ctx.stroke(); ctx.textAlign = 'center'; ctx.font = 'bold 11px monospace'; ctx.fillText('MARKED',0,r+14);
    ctx.restore();
  }
  // Choose per mount, leaving the ordinary auto target intact for every other
  // gun. A fixed gun cannot track a priority target behind the ship.
  function priorityTarget(w, base, range, fallback) {
    const order = w.order;
    if (!order || order === 'nearest' || !crewedGun(w) || guest()) return fallback;
    let best = null, score = Infinity;
    const intercept = order === 'missiles';
    for (const t of intercept ? g.missiles : g.hostiles) {
      if (intercept) {
        if (t.owner !== 'enemy' || t.life <= 0) continue;
      } else {
        if (!live(t)) continue;
        if (order === 'marked' && t !== g.marked) continue;
        if (order === 'fighters' && !(t.bay || t.role === 'scout' || (!t.role && t.L <= 120))) continue;
        if (order === 'capitals' && !(t.role === 'capital' || t.role === 'carrier' ||
            (!t.role && (t.L >= 300 || t.cls === 'marauder' || t.cls === 'leviathan')))) continue;
      }
      const dx = t.x-base.x, dy = t.y-base.y, distance = Math.hypot(dx,dy);
      if (distance >= range+(intercept ? 0 : Math.max(0,t.L/2-100)*.6)) continue;
      if (w.fixed && Math.abs(wrap(Math.atan2(dy,dx)-g.player.a)) > .2) continue;
      const rank = intercept && t.target === g.player ? distance*.45 : distance;
      if (rank < score) { best = t; score = rank; }
    }
    return best || fallback;
  }
  // Refine the lead for fast inbound ordnance. A flight time based only on
  // current separation can send a defensive shot behind the approaching round.
  function interceptAim(base, target, w, c) {
    const vx=target.vx-c.vx, vy=target.vy-c.vy;
    const dx=target.x-base.x, dy=target.y-base.y, speed=w.gun.speed;
    const a=speed*speed-vx*vx-vy*vy, b=dx*vx+dy*vy;
    const t=a>0?(b+Math.sqrt(b*b+a*(dx*dx+dy*dy)))/a:0;
    return {x:target.x+vx*t,y:target.y+vy*t};
  }

  // ---------- Fauna behaviour ----------
  function melee(e, p, dt) {
    e.biteCd -= dt;
    if (e.fauna === 'gnawer') return gnaw(e, p, dt);
    // The World-Maw. Its gullet sits at the head of the art.
    const mouth = world(e, e.L * .28, 0), dx = mouth.x - p.x, dy = mouth.y - p.y, d = Math.hypot(dx, dy) || 1;
    const ahead = Math.abs(wrap(Math.atan2(p.y - e.y, p.x - e.x) - e.a)) < .62;
    e.gulp = Math.max(0, e.gulp - dt);
    e.sucking = ahead && d < FAUNA.maw.pull && e.gulp <= 0;
    if (e.sucking) {
      // The pull gets close to full thrust near the jaws: you can still burn out, but not by drifting.
      const k = 1 - d / FAUNA.maw.pull, pull = p.accel * (.18 + .74 * k);
      p.vx += dx / d * pull * dt; p.vy += dy / d * pull * dt;
      if (Math.random() < .7) {
        const a = e.a + rand(-.6, .6), r = rand(200, FAUNA.maw.pull), from = world(e, e.L * .3 + Math.cos(a - e.a) * r, Math.sin(a - e.a) * r);
        g.particles.push({ x: from.x, y: from.y, vx: (mouth.x - from.x) * 1.3, vy: (mouth.y - from.y) * 1.3, life: .7, max: .7, r: rand(1, 2.4), color: '#c78cff', glow: true, drag: 0 });
      }
      if (!e.warned) { e.warned = true; say('The gullet is pulling you in. Burn away from it!', p); }
    } else e.warned = false;
    // Jaws: anything that reaches the mouth is crushed, then spat back out.
    if (d < e.L * .17 + p.L * .3 && e.biteCd <= 0) {
      e.biteCd = 1 / FAUNA.maw.rate; e.gulp = 1.6;
      strike(p, FAUNA.maw.bite, 'Bite', p.x + dx / d * p.L * .3, p.y + dy / d * p.L * .3, -dx, -dy);
      shove(p, p.mass * 520, -dx, -dy);
      jolt(p, 1.2, 1.2); boom(mouth.x - dx / d * 60, mouth.y - dy / d * 60, .6);
      say('The jaws closed on you!', p);
      sfx('crunch', p.x, p.y, 1.5, p);
    }
    // Its body is solid from the throat back; the open jaws are not.
    const l = local(e, p.x, p.y), body = FAUNA.maw.hitW / 2 + Math.min(p.L, hitWidth(p)) * .5;
    if (l.f > -e.L * .46 && l.f < e.L * .2 && Math.abs(l.s) < body) {
      const side = Math.sign(l.s) || 1, nx = -Math.sin(e.a) * side, ny = Math.cos(e.a) * side, depth = body - Math.abs(l.s);
      p.x += nx * depth; p.y += ny * depth;
      const vn = (p.vx - e.vx) * nx + (p.vy - e.vy) * ny;
      if (vn < 0) {
        p.vx -= nx * vn * 1.3; p.vy -= ny * vn * 1.3;
        if (-vn > 90) strike(p, (-vn - 90) * .08, 'Kinetic', p.x - nx * p.L * .2, p.y - ny * p.L * .2, -nx, -ny);
      }
    }
    // Tail lash: ships hanging off its rear half get swatted.
    if ((e.lashCd -= dt) <= 0 && l.f < -e.L * .1 && l.f > -e.L * .62 && Math.abs(l.s) < e.L * .3) {
      e.lashCd = 3.2;
      strike(p, 26, 'Kinetic', p.x - (p.x - e.x) * .02, p.y - (p.y - e.y) * .02, p.x - e.x, p.y - e.y);
      const side = Math.sign(l.s) || 1, push = world(e, 0, side);
      shove(p, p.mass * 380, push.x - e.x, push.y - e.y);
      say('Tail strike.', p); sfx('crunch', p.x, p.y, 1, p);
    }
  }
  // A gnawer bites shields from outside, latches on to bare hull and chews the plating under it. It rides along until
  // it is shot off, thrown by a hard turn or pushed off by a shield coming up.
  function gnaw(e, p, dt) {
    const T = FAUNA.gnawer;
    if (e.latched) {
      const at = world(p, e.latched.f, e.latched.s);
      e.x = at.x; e.y = at.y; e.vx = p.vx; e.vy = p.vy; e.a = p.a + e.latched.a;
      const shook = Math.abs(p.va) > p.turn * .8 && Math.random() < dt * 1.5;
      if (shieldCovers(p, e.x, e.y) || shook) {
        const out = Math.atan2(e.y - p.y, e.x - p.x);
        e.latched = null; e.vx = p.vx + Math.cos(out) * 260; e.vy = p.vy + Math.sin(out) * 260; e.biteCd = .8;
        return;
      }
      if (e.biteCd <= 0) {
        e.biteCd = 1 / T.rate;
        const bite = world(p, e.latched.f * .96, e.latched.s * .96);
        strike(p, T.bite, 'Acid', bite.x, bite.y, p.x - e.x, p.y - e.y);
      }
      return;
    }
    if (e.biteCd > 0) return;
    const l = local(p, e.x, e.y), hw = hitWidth(p) / 2, hl = p.L / 2, r = e.L * .4;
    if (shieldCovers(p, e.x, e.y)) {
      e.biteCd = 1 / T.rate;
      strike(p, T.bite, 'Acid', e.x, e.y, p.x - e.x, p.y - e.y);
      shove(e, e.mass * 60, e.x - p.x, e.y - p.y);
      return;
    }
    if ((l.f / (hl + r)) ** 2 + (l.s / (hw + r)) ** 2 <= 1) {
      // Settle on the hull's edge, facing in.
      const k = 1 / Math.sqrt((l.f / hl) ** 2 + (l.s / hw) ** 2 || 1) * .9;
      e.latched = { f: l.f * k, s: l.s * k, a: Math.atan2(-l.s, -l.f) }; e.latchedOn = p;
      e.biteCd = .3;
      if (!(p.latchWarned || (p === g.player && g.latchWarned))) { p.latchWarned = true; if (p === g.player) g.latchWarned = true; say('Gnawers on the hull! Shoot them off or raise shields.', p); }
      sfx('armor', e.x, e.y, 1, p);
    }
  }
  function faunaThink(e, p, dt) {
    if (e.latched || p.hull <= 0 || g.ended) { e.input = { thrust: 0, strafe: 0, turn: 0 }; return; }
    let want;
    if (e.fauna === 'gnawer') {
      // Each gnawer comes in on its own line, so the swarm wraps round the ship instead of queuing behind one another.
      const d = Math.hypot(p.x - e.x, p.y - e.y);
      want = Math.atan2(p.y - e.y, p.x - e.x) + e.swarmAngle * clamp((d - 120) / 500, 0, 1) * .9;
      // Keep a little room from swarm-mates.
      for (const o of g.hostiles) {
        if (o === e || o.hull <= 0 || o.latched) continue;
        const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy);
        if (od > 0 && od < 46) { e.vx += ox / od * 120 * dt; e.vy += oy / od * 120 * dt; }
      }
      e.input.thrust = e.biteCd > .4 ? -.3 : 1;
    } else {
      const d = Math.hypot(p.x - e.x, p.y - e.y);
      want = Math.atan2(p.y - e.y, p.x - e.x);
      e.input.thrust = e.gulp > 0 ? 0 : d > e.L * .5 ? 1 : 0;
    }
    // Creatures swing straight round to their mark at their own turn rate, with no spin to overshoot.
    e.a = toward(e.a, want, e.turn * dt); e.va = 0; e.input.turn = 0;
    e.input.strafe = 0;
  }

  function pilotInput(keys,binds) {
    return {
      thrust:Number(keys.has(binds.thrust))-Number(keys.has(binds.reverse)),
      turn:Number(keys.has(binds.right))-Number(keys.has(binds.left)),
      strafe:Number(keys.has(binds.strafeRight))-Number(keys.has(binds.strafeLeft)),
      boost:keys.has(binds.boost)||keys.has('boost-button'),
      brake:keys.has(binds.brake)
    };
  }
  // Boost: forward drive at BOOST_PUSH times the normal acceleration and up to BOOST_TOP times the top speed, burning
  // the capacitor (shared with the energy weapons) at BOOST_DRAIN of its size a second. Run dry, it waits for the bank
  // to refill to a quarter before it will light again. The extra top speed fades over a second after letting go.
  const BOOST_PUSH = 2.2, BOOST_TOP = 1.7, BOOST_DRAIN = .45;
  function boostStep(c, dt, want) {
    const cap = c.cap, burn = cap.max * BOOST_DRAIN * dt;
    if (cap.boostRest && cap.hp > cap.max * .25) cap.boostRest = false;
    const on = Boolean(want) && c.hull > 0 && !cap.boostRest && cap.hp >= burn;
    // A guest hears its own boost at once; the host passes it on to everyone else.
    if (want && !on && !cap.boostRest && c.side === 'player') { cap.boostRest = true; if (g) sfx('boostOut', c.x, c.y, 1, c, c.net ? c.nid : 0); }
    if (on) { cap.hp -= burn; if (!c.boosting && g) sfx('boost', c.x, c.y, 1, c, c.net ? c.nid : 0); }
    c.boosting = on;
    c.surge = on ? 1 : Math.max(0, (c.surge || 0) - dt);
    return on;
  }
  function fly(c, dt, landing = false, brake = false) {
    // Braking cuts the drive and bleeds speed off fast; turning still works.
    brake = brake || Boolean(c.input.brake);
    const turn = c.input.turn, strafe = brake ? 0 : c.input.strafe, boost = !landing && boostStep(c, dt, c.input.boost && !brake);
    const thrust = boost ? 1 : brake ? 0 : c.input.thrust;
    const fx = Math.cos(c.a), fy = Math.sin(c.a);
    const forward = thrust > 0 ? c.accel * (boost ? BOOST_PUSH : 1) : thrust < 0 ? -c.accel * .6 : 0;
    const side = strafe * c.accel * .65;
    c.vx += (fx * forward - fy * side) * dt;
    c.vy += (fy * forward + fx * side) * dt;
    if (brake || (!thrust && !strafe)) {
      const speed = Math.hypot(c.vx, c.vy);
      const drop = Math.min(speed, c.accel * (brake ? 1.2 : .35) * dt);
      if (speed) { c.vx -= c.vx / speed * drop; c.vy -= c.vy / speed * drop; }
    }
    const speed = Math.hypot(c.vx, c.vy), top = c.top * (c.shield?.up && c.side === 'player' ? .9 : 1) * (1 + (BOOST_TOP - 1) * (landing ? 0 : c.surge || 0));
    if (speed > top) { c.vx *= top / speed; c.vy *= top / speed; }
    c.va = turn ? clamp(c.va + turn * c.turnAccel * dt, -c.turn, c.turn) : toward(c.va, 0, c.turnAccel * 1.4 * dt);
    c.a = wrap(c.a + c.va * dt);
    c.x += c.vx * dt; c.y += c.vy * dt;
    if (landing) return;
    // Soft walls keep the fight together.
    const d = Math.hypot(c.x, c.y), limit = g?.operation?.battleRadius ?? 2600;
    if (d > limit && !g.mining && !c.fleeing) { c.vx -= c.x / d * 160 * dt; c.vy -= c.y / d * 160 * dt; }
    if (boost) exhaust(c, true);
    else if (thrust > 0 && Math.random() < .5) exhaust(c);
  }
  // Hulls bump off each other; a hard ram scrapes the plating on the side that hit.
  function collide(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const reach = (Math.min(a.L, hitWidth(a)) + Math.min(b.L, hitWidth(b))) * .5;
    if (d >= reach) return;
    // The lighter hull gets shoved further.
    const nx = dx / d, ny = dy / d, ma = a.accel ? 1 / a.mass : 0, mb = b.accel ? 1 / b.mass : 0, share = ma + mb || 1;
    a.x -= nx * (reach - d) * ma / share; a.y -= ny * (reach - d) * ma / share;
    b.x += nx * (reach - d) * mb / share; b.y += ny * (reach - d) * mb / share;
    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (closing <= 0) return;
    // Momentum exchange: the same impulse acts on both hulls, so the lighter one changes speed far more.
    const impulse = closing * 1.4;
    a.vx -= nx * impulse * ma / share; a.vy -= ny * impulse * ma / share;
    b.vx += nx * impulse * mb / share; b.vy += ny * impulse * mb / share;
    // An off-centre hit spins each hull, by less the heavier and longer it is.
    for (const [c, sign, m] of [[a, 1, ma], [b, -1, mb]]) {
      if (!m) continue;
      const side = -Math.sin(c.a) * nx * sign + Math.cos(c.a) * ny * sign;
      c.va = clamp(c.va + side * impulse * m / share * 2.4 / (c.L / 104), -c.turn * 2.5, c.turn * 2.5);
    }
    if (closing > 60) {
      // Crash energy uses the reduced mass of the two hulls.
      const massA = a.mass, massB = b.mass;
      const reduced = massA * massB / (massA + massB), energy = .5 * reduced * (closing - 60) ** 2;
      const x = a.x + nx * reach / 2, y = a.y + ny * reach / 2, hurt = energy * 4e-5;
      // The lighter hull takes the larger share: a battleship ramming a raider wrecks it.
      const shareA = a.accel ? 2 * massB / (massA + massB) : .3, shareB = b.accel ? 2 * massA / (massA + massB) : .3;
      strike(a, hurt * Math.min(shareA, 1.9), 'Kinetic', a.x + nx * widthOf(a) * .3, a.y + ny * widthOf(a) * .3, nx, ny);
      strike(b, hurt * Math.min(shareB, 1.9), 'Kinetic', b.x - nx * widthOf(b) * .3, b.y - ny * widthOf(b) * .3, -nx, -ny);
      spark(x, y, '#ffd28a', 10 + Math.min(20, hurt), nx, ny);
      g.shake = Math.max(g.shake, Math.min(1.2, hurt / 25));
      if (hurt > 4) sfx('crunch', x, y, hurt, a.side === 'player' ? a : b);
    }
  }
  function exhaust(c, boost = false) {
    if (!c.art?.nozzles?.length) return;
    const k = boost ? 1.9 : 1;
    for (const [u, v] of c.art.nozzles) for (let i = 0; i < (boost ? 2 : 1); i++) {
      const n = artPoint(c, u, v + .02);
      g.particles.push({ x: n.x, y: n.y, vx: c.vx - Math.cos(c.a) * rand(60, 120) * k + rand(-10, 10), vy: c.vy - Math.sin(c.a) * rand(60, 120) * k + rand(-10, 10),
        life: rand(.2, .45) * (boost ? 1.4 : 1), max: .45 * (boost ? 1.4 : 1), r: rand(1.5, 3) * (boost ? 1.35 : 1), color: boost && i ? '#fff3d6' : c.art.flame, glow: true });
    }
  }
  function shields(c, dt) {
    const s = c.shield;
    if (!s) return;
    s.flash = Math.max(0, s.flash - dt * 3);
    if (s.overload > 0) { s.overload -= dt; if (s.overload <= 0) { s.hp = s.max * .25; if (c.side === 'player' && !g.ended) say('Shield emitters back online.', c); } return; }
    if (s.charging) {
      const rate = Math.max(8, s.max / CHARGE_TIME), take = Math.min(c.cap.hp, rate * dt, s.max - s.hp);
      s.hp += take; c.cap.hp -= take; s.up = false;
      if (s.hp >= s.max - .01 || c.cap.hp < .5) {
        s.charging = false; s.up = true;
        if (c.side === 'player' && !g.ended) say(s.hp >= s.max - .01 ? 'Shields charged and up.' : 'Capacitor drained. Shields up at ' + Math.round(s.hp / s.max * 100) + '%.', c);
        sfx('shieldUp', c.x, c.y, 1, c);
      }
    } else {
      // The generator recharges slowly with the shield up and a little faster with it lowered.
      const idle = g.t - s.lastHit > 2;
      s.hp = Math.min(s.max, s.hp + s.regen * dt * (!s.up ? .55 : idle ? .35 : .1));
    }
    if (c.side === 'player') { const aim = ctl(c).aim; s.dir = toward(s.dir, Math.atan2(aim.y - c.y, aim.x - c.x), 6 * dt); }
    else { const t = c.prey || g.player; s.dir = Math.atan2(t.y - c.y, t.x - c.x); }
  }

  function lead(from, target, speed) {
    const dx = target.x - from.x, dy = target.y - from.y, t = Math.hypot(dx, dy) / speed;
    return { x: target.x + (target.vx - (from.vx || 0)) * t, y: target.y + (target.vy - (from.vy || 0)) * t };
  }
  // Every ship fires through the same rules. The player's weapons are manual or auto; a hostile ship's are all auto,
  // with a gunner's wobble so it does not hit with perfect lead every time.
  function fireWeapons(c, defaultTarget, dt) {
    // A mercenary wingman is on the pilot's side but its guns work like a hostile's: on their own, at its target.
    const player = c.side === 'player' && !c.npc, k = player ? ctl(c) : null;
    // On rock, weapons work the biggest piece still facing the ship rather than the centre, which may be bored out.
    if (defaultTarget?.rock) defaultTarget = rockAim(defaultTarget, c.x, c.y);
    for (const w of c.weapons) {
      if (w.offlineUntil > g.t) {
        w.beam = null; w.flash = 0;
        continue;
      }
      const gun = w.gun;
      // Online, a guest's guns fire on the guest's own screen (guestStep) and the host only shows them. Missiles stay
      // with the host.
      if (c.net && g.net?.host && !gun.missile) { remoteGun(c, w, dt); continue; }
      // A turret a crew member mans points and fires where they say; on their own screen it is the only gun they work.
      if (g.gunners?.length && c === g.player && !gun.missile) { const gn = g.gunners.find(x => x.wi === c.weapons.indexOf(w)); if (gn) { remoteGun(c, w, dt, gn.guns); continue; } }
      if (g.gunner != null && c === g.player && c.weapons.indexOf(w) !== g.gunner) continue;
      const base = artPoint(c, w.mount[0], w.mount[1]);
      const auto = !player || k.autofire || w.auto;
      // Use the physical mount, since empty slots are absent from this firing list.
      const crew = player && auto && c === g.player && !w.mining ? g.bonus : null;
      const gunner = crew?.gunners?.[w.post];
      const range = gun.range * (1 + (gunner?.autoRange || 0));
      const output = (1 + (gunner?.autoDamage || 0)) * (1 - (crew?.short || 0));
      const target = crew ? priorityTarget(w,base,range,defaultTarget) : defaultTarget;
      const intercept = target?.ordnance ? target : null;
      w.cooldown -= dt; w.flash = Math.max(0, w.flash - dt * 6); w.kick = Math.max(0, (w.kick || 0) - dt * 8);
      if (!player && !target) { w.beam = null; continue; }
      // Shots carry the firing ship's velocity, so the lead is worked out relative to the ship, not the turret's spot.
      let aim = intercept ? interceptAim(base,intercept,w,c) : auto && target ? lead({ x: base.x, y: base.y, vx: gun.missile ? 0 : c.vx, vy: gun.missile ? 0 : c.vy }, target, gun.speed * (gun.missile ? 1.6 : 1)) : gun.ram && target ? target : k ? k.aim : g.aim;
      // By hand on a mining run, the reticle picks the rock: a shot over a gap goes to the nearest chunk instead.
      if (player && !auto && g.mining && g.lock && !gun.seismic) aim = rockSpot(g.lock, g.aim);
      if (!player) {
        w.wobble = toward(w.wobble || 0, w.wobbleTo ?? 0, .6 * dt);
        if (Math.abs((w.wobbleTo ?? 0) - w.wobble) < .005) w.wobbleTo = rand(-.07, .07);
      }
      const want = Math.atan2(aim.y - base.y, aim.x - base.x) - c.a + (w.wobble || 0);
      if (!w.fixed) w.angle = toward(w.angle, wrap(want), 5 * dt);
      // The drill head swivels a little in its mount, so it keeps on the rock without lining up the whole ship.
      else if (gun.drill) w.angle = toward(w.angle, clamp(wrap(want), -.35, .35), 3 * dt);
      const reach = Math.hypot(target ? target.x - base.x : 0, target ? target.y - base.y : 0);
      const inRange = target && reach < range + (gun.ram ? target.L * .5 : target.rock ? target.r * .45 : Math.max(0, (target.L||0) / 2 - 100) * .6);
      // The Seismic Charge is thrown one at a time from its own key, never by holding the mouse or on auto.
      const trigger = gun.seismic ? player && k.throwCharge : auto ? inRange : (g.gunner != null && c === g.player ? k.down || k.down2 : held(w, k)) && (!gun.ram || inRange);
      if (gun.missile && guest()) continue;
      // Missiles are for ships: an auto rack holds fire on rock, and one fired by hand at rock flies straight.
      if (gun.missile && auto && target?.rock) continue;
      if (gun.beam) { beamWeapon(c, w, target, auto, dt, range, output); continue; }
      const requiresAlignment = (!w.fixed || auto || gun.ram) && !gun.seismic;
      if (!trigger || w.cooldown > 0 || requiresAlignment && Math.abs(wrap(want - w.angle)) > (gun.ram ? .26 : intercept ? .035 : .14)) continue;
      if (!feed(c, w)) continue;
      // Jammed: the shot goes wide, or the missile never gets its lock.
      const jammed = g.jam > 0 && c.side === 'enemy' && target === g.player && Math.random() < g.jam;
      const dir = c.a + w.angle + (jammed && !gun.missile ? (Math.random() < .5 ? -1 : 1) * rand(.16, .34) : 0);
      w.cooldown = 1 / gun.rate * (player ? 1 : rand(.9, 1.15) * HOSTILE_PACE);
      if (gun.missile) {
        if (player) noise(VIS.missile);
        for (let i = 0; i < (gun.volley || 1); i++) launch(c, jammed ? null : target, base, dir + (gun.volley ? (i - (gun.volley - 1) / 2) * .28 : 0), gun.damage(w.power) * output, gun);
        if (c.side !== 'player') say(gun.volley ? 'Barb swarm inbound.' : 'Missile inbound.', target);
        continue;
      }
      w.flash = 1; w.kick = 1;
      if (player) noise(VIS.fire / gun.rate);
      const muzzle = { x: base.x + Math.cos(dir) * 13, y: base.y + Math.sin(dir) * 13 };
      // The Chain Bumper hits with the ship behind it: heavier hulls ram harder and shove the target further.
      const heft = gun.ram ? clamp(Math.sqrt(c.mass / 50), .75, 2) : 1;
      const damage = gun.damage(w.power) * heft * output, knock = (KNOCK[w.type] || 0) * (gun.ram ? 3.5 * heft : 1);
      // A spore pod bursts where the target will be, or on contact.
      const life = gun.burst ? clamp(reach / gun.speed, .25, range / gun.speed) : range / gun.speed;
      // Muzzle flash: a short bright cone out of the barrel.
      if (!g.lowFx || player) for (let i = 0; i < (player ? 5 : 3); i++) {
        const a = dir + rand(-.35, .35), v = rand(120, 380);
        g.particles.push({ x: muzzle.x, y: muzzle.y, vx: c.vx + Math.cos(a) * v, vy: c.vy + Math.sin(a) * v, life: rand(.05, .12), max: .12, r: rand(1.5, 3.2) * (gun.width / 2.5), color: i ? gun.color : '#ffffff', glow: true, drag: 6 });
      }
      for (let i = 0; i < (gun.pellets || 1); i++) {
        const a = dir + rand(-gun.spread, gun.spread);
        g.shots.push({ owner: c.side, from: c, wi: c.weapons.indexOf(w), x: muzzle.x, y: muzzle.y, vx: Math.cos(a) * gun.speed + c.vx, vy: Math.sin(a) * gun.speed + c.vy,
          life, damage, knock, type: w.type, color: gun.color, width: gun.width, length: gun.length, glob: gun.glob, burst: gun.burst,
          intercept, mining: w.mining, yieldBonus: w.miningYield, seismic: gun.seismic, ram: gun.ram });
      }
      // Fixed kinetic guns kick back through the hull; a light frame feels every rail slug.
      if (w.fixed && w.type === 'Kinetic' && !gun.ram) shove(c, damage * (gun.pellets || 1) * KNOCK.Kinetic * .35, -Math.cos(dir), -Math.sin(dir));
      sfx(fireSound(w), muzzle.x, muzzle.y, w.tier || 0, c);
    }
  }
  // First point along a ray that meets the target's shield or hull, marching in short steps.
  function rayHit(x, y, dx, dy, range, target) {
    if (!target) return null;
    for (let d = 0; d <= range; d += 6) {
      const px = x + dx * d, py = y + dy * d;
      if (shieldCovers(target, px, py) || insideHull(target, px, py)) return { x: px, y: py, d };
    }
    return null;
  }
  // A beam fires while the mouse is held (manual) or while the target is in its line (auto). Damage builds up and
  // lands in short ticks so the hit numbers and sparks stay readable.
  function beamWeapon(p, w, target, auto, dt, range, output) {
    const gun = w.gun, tip = artPoint(p, w.mount[0], w.mount[1] - .055), dir = p.a + w.angle, dx = Math.cos(dir), dy = Math.sin(dir);
    const player = p.side === 'player';
    // A player beam burns whatever it meets first: any hostile, or rock on a mining run.
    let hit = player ? rayFirst(tip.x, tip.y, dx, dy, range, p) : rayHit(tip.x, tip.y, dx, dy, range, target);
    if (!player && g.props.length) { const cover = propRay(tip.x, tip.y, dx, dy, hit ? hit.d ?? range : range); if (cover) hit = cover; }
    if (target?.ordnance) {
      const along = (target.x-tip.x)*dx + (target.y-tip.y)*dy;
      const off = Math.abs((target.x-tip.x)*dy - (target.y-tip.y)*dx);
      if (along >= 0 && along <= (hit?.d ?? range) && off <= 15)
        hit = { x:tip.x+dx*along, y:tip.y+dy*along, missile:target };
    }
    const firing = auto ? Boolean(hit) : held(w, ctl(p));
    // A hostile beam that ran its bank dry waits for a third of it before it lights again.
    if (!player && p.cap.resting && p.cap.hp > p.cap.max * .33) p.cap.resting = false;
    if (!firing || p.cap.hp < gun.drain * dt || p.cap.resting) {
      if (firing && !p.cap.warned && player) { p.cap.warned = true; say('Capacitor bank drained.', p); }
      if (firing && !player && p.cap.hp < gun.drain * dt) p.cap.resting = true;
      w.starved = firing; w.beam = null; w.beamAcc = 0;
      return;
    }
    p.cap.hp -= gun.drain * dt; p.cap.warned = false; w.starved = false;
    if (player) noise(VIS.fire * dt);
    const end = hit || { x: tip.x + dx * range, y: tip.y + dy * range };
    w.beam = { x0: tip.x, y0: tip.y, x1: end.x, y1: end.y, hit: Boolean(hit), material:hit?.rock?.material };
    if (hit?.missile) { interceptMissile(hit.missile); w.beamAcc = 0; return; }
    w.beamTick = (w.beamTick ?? 0) - dt;
    if (hit) w.beamAcc = (w.beamAcc || 0) + gun.damage(w.power) * dt * output;
    if (w.beamTick <= 0) {
      w.beamTick = .12;
      if (hit && w.beamAcc > 0) {
        if (hit.cover) spark(hit.x, hit.y, '#ffd9a0', 3, -dx, -dy);
        else if (hit.rock && guest()) rockReport(hit.rock, p.weapons.indexOf(w), hit.x, hit.y, dx * 40, dy * 40, w.beamAcc / Math.max(.001, gun.damage(w.power)));
        else if (hit.rock) biteRock(hit.rock, hit.x, hit.y, w.beamAcc, { from:p, mining: w.mining, yieldBonus: w.miningYield, vx: dx * 40, vy: dy * 40 });
        else if (guest()) {
          // A guest's beam: the host applies the burn, counted in seconds of full power.
          const t = hit.target || target;
          hitReport(t, p.weapons.indexOf(w), hit.x, hit.y, dx, dy, w.beamAcc / Math.max(.001, gun.damage(w.power)));
          hitFx(t, hit.x, hit.y, dx, dy);
        }
        else strike(hit.target || target, w.beamAcc, 'Energy', hit.x, hit.y, dx, dy, p);
        // The Leech Tendril knits its own hull back with part of what it burns. Online, the host does that for a guest.
        if (gun.leech && !guest()) { p.hull = Math.min(p.hullMax, p.hull + w.beamAcc * gun.leech); float(p.x, p.y - p.L * .3, w.beamAcc * gun.leech, '#8fe3a2'); }
        w.beamAcc = 0;
      }
    }
  }
  // Takes what one shot costs: a slug or missile from the magazine, or charge from the capacitor bank.
  function feed(p, w) {
    const gun = w.gun;
    const player = p.side === 'player';
    if (gun.charge) {
      if (p.cap.hp < gun.charge) { w.starved = true; if (!p.cap.warned && player) { p.cap.warned = true; say('Capacitor bank drained.', p); } return false; }
      p.cap.hp -= gun.charge; w.starved = false; p.cap.warned = false;
      return true;
    }
    if (!UNLIMITED_AMMO && w.type in p.ammoMax && !w.organic) {
      const rounds=gun.rounds??1;
      if ((p.ammo[w.type] ?? 0) < rounds) { if (!w.dry) { w.dry = true; say(player ? w.name + ' is out of ammunition.' : p.name + ' has run its ' + w.name + ' dry.', player ? p : undefined); } return false; }
      p.ammo[w.type]-=rounds;
    }
    return true;
  }
  // Space throws a Seismic Charge on a mining run when one is fitted; otherwise it launches from the missile rack.
  function spaceAction(c, target, input) {
    if (g.mining && c.weapons.some(w => w.gun.seismic)) input.throwCharge = true;
    else fireMissile(c, target);
  }
  // Space launches straight from a fitted missile rack.
  function fireMissile(from, target) {
    const rack = from.weapons.find(w => w.type === 'Missile');
    if (!rack) return;
    if (from.missileCooldown > g.t || !feed(from, rack)) return;
    from.missileCooldown = g.t + .5;
    rack.cooldown = Math.max(rack.cooldown, .5);
    launch(from, target, artPoint(from, rack.mount[0], rack.mount[1]), from.a + rack.angle, rack.gun.damage(rack.power));
  }
  // Missiles, and the alien Barb Swarm: smaller, faster-turning barbs that do kinetic damage and burn out sooner.
  function launch(from, target, base, dir, damage, gun = {}) {
    const barb = Boolean(gun.volley);
    g.missiles.push({ owner: from.side, from, x: base.x, y: base.y, vx: from.vx + Math.cos(dir) * (barb ? 200 : 120), vy: from.vy + Math.sin(dir) * (barb ? 200 : 120), a: dir,
      ordnance:true, target: target && (target.ordnance || target.hull > 0 && !target.rock) ? target : null, life: barb ? 3.4 : 7, damage, speed: barb ? 200 : 120,
      type: barb ? gun.type : 'Missile', turn: barb ? 4.2 : 2.6, top: barb ? gun.speed + 220 : 540, barb, color: gun.color });
    sfx(barb ? 'barbs' : 'missile', base.x, base.y, 1, from);
  }

  // ---------- Enemy behaviour ----------
  function think(e, p, dt) {
    if (e.fauna) return faunaThink(e, p, dt);
    if (e.kind === 'Dummy') { e.input = { thrust: 0, strafe: 0, turn: .5 }; e.vx *= 1 - dt; e.vy *= 1 - dt; return; }
    if (!g.operation && e.side === 'enemy' && fleeStep(e, p, dt)) return;
    const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy);
    if ((e.orbitTimer -= dt) <= 0) { e.orbit *= -1; e.orbitTimer = rand(4, 8); }
    if ((e.brainTimer -= dt) <= 0) {
      const hurt = e.shield ? e.shield.hp < e.shield.max * .15 : e.hull < e.hullMax * .35;
      e.brain = hurt && Math.random() < .5 ? 'evade' : 'close';
      e.brainTimer = rand(2.5, 4.5);
    }
    const aim = lead(e, p, 900);
    const face = Math.atan2(aim.y - e.y, aim.x - e.x);
    const turnErr = wrap(face - e.a);
    e.input.turn = Math.abs(turnErr) < .05 ? 0 : Math.sign(turnErr) * Math.min(1, Math.abs(turnErr) * 2);
    // Ranges run centre to centre, so two very long hulls stand further off.
    const want = (e.brain === 'evade' ? e.range * 1.8 : e.range) + Math.max(0, (e.L + (p.L || 0)) / 2 - 180) * .7;
    e.input.thrust = dist > want + 90 ? 1 : dist < want - 90 ? -1 : 0;
    e.input.strafe = e.orbit;
    if (p.hull <= 0 || g.ended) e.input = { thrust: 0, strafe: 0, turn: 0 };
  }

  // ---------- Projectiles and damage ----------
  // Shots meet whichever live craft on the other side they touch first; on a mining run, rock stops them too.
  // With friendly fire on, a pilot's shots also hit every other pilot.
  const foes = (side, from) => g.operation && from ? operationOpponents(from) : side === 'player' ? (g.pvp ? [...g.hostiles, ...pilots().filter(c => c !== from)] : g.hostiles).filter(live) : [...pilots(), ...(g.allies || [])].filter(live);
  // Swept relative motion prevents fast rail slugs and closing missiles
  // tunnelling through each other between simulation ticks.
  function crossesMissile(round, missile, offset, dt) {
    if (missile.life <= 0) return false;
    const dx = missile.x + missile.vx*offset - round.x, dy = missile.y + missile.vy*offset - round.y;
    const vx = missile.vx-round.vx, vy = missile.vy-round.vy;
    const t = clamp(-(dx*vx+dy*vy)/(vx*vx+vy*vy || 1),0,dt);
    return (dx+vx*t)**2 + (dy+vy*t)**2 <= (missile.barb ? 12 : 17)**2;
  }
  function interceptMissile(missile) {
    missile.life = 0;
    spark(missile.x,missile.y,'#9bfff2',12);
    if (!(g.lastIntercept > g.t)) {
      label(missile.x,missile.y,'INTERCEPT','#9bfff2');
      g.lastIntercept = g.t+.6;
    }
  }
  function moveShots(dt) {
    const out = [];
    for (const s of g.shots) {
      s.life -= dt;
      // On rock, shots move in short steps so a fast one cannot slip past a thin chunk.
      const steps = g.rocks.length ? clamp(Math.ceil(Math.hypot(s.vx, s.vy) * dt / 5), 2, 12) : 2, targets = foes(s.owner, s.from);
      let hit = false, struck = null, rock = null;
      for (let i = 0; i < steps && !hit; i++) {
        if (s.intercept && crossesMissile(s,s.intercept,i*dt/steps,dt/steps)) { interceptMissile(s.intercept); hit = true; break; }
        s.x += s.vx * dt / steps; s.y += s.vy * dt / steps;
        for (const t of targets) {
          // A guest's shot shown on the host: the guest reports its own hits, so this one only stops where it lands.
          if (s.ghost) { if (shieldCovers(t, s.x, s.y) || insideHull(t, s.x, s.y)) { hit = true; struck = t; break; } continue; }
          if (s.burst || s.seismic) { if (shieldCovers(t, s.x, s.y) || insideHull(t, s.x, s.y)) { hit = true; struck = t; break; } continue; }
          if (strike(t, s.damage, s.type, s.x, s.y, s.vx, s.vy, s.from, s)) { hit = true; struck = t; shove(t, s.damage * (s.knock || 0), s.vx, s.vy); break; }
        }
        if (!hit && g.props.length && propAt(s.x, s.y)) { hit = true; if (!s.burst && !s.seismic) spark(s.x, s.y, '#ffd9a0', 4, -s.vx, -s.vy); break; }
        if (!hit && g.rocks.length && (rock = rockAt(s.x, s.y))) {
          hit = true;
          if (!s.burst && !s.seismic) biteRock(rock, s.x, s.y, s.damage, s);
        }
      }
      if (s.seismic) {
        if (rock) { plant(s, rock); continue; }
        if (hit) { detonate(s.x, s.y, null, s.from); continue; }
        if (s.life <= 0 || !onScreen(s.x, s.y, 30)) { if (s.from === g.player) chargeFizzled(); continue; }
        out.push(s); continue;
      }
      if (s.burst && (hit || s.life <= 0)) { burst(s, struck || targets[0] || null); continue; }
      if (!hit && s.life > 0) out.push(s);
    }
    g.shots = out;
  }
  function moveMissiles(dt) {
    const out = [];
    // Resolve counter-missiles together, before either projectile moves.
    for (const m of g.missiles) {
      if (m.target?.ordnance && m.life > 0 && crossesMissile(m,m.target,0,dt)) {
        interceptMissile(m.target); m.life = 0;
      }
    }
    for (const m of g.missiles) {
      if (m.life <= 0 || (m.target?.ordnance && m.target.life <= 0)) continue;
      m.life -= dt;
      const targets = foes(m.owner, m.from);
      if (m.target && (m.target.ordnance || m.target.hull > 0 && !m.target.gone)) {
        const want = Math.atan2(m.target.y - m.y, m.target.x - m.x);
        // Charged particles in a pulsar's cloud blur the seeker: it turns slower and wavers.
        const blur = g.nebulaFx?.ecmShimmer;
        m.a = toward(m.a, want, (m.turn || 2.6) * (blur ? .78 : 1) * dt) + (blur ? Math.sin(g.t * 9 + m.x * .02) * .35 * dt : 0);
      }
      m.speed = Math.min(m.top || 540, m.speed + 420 * dt);
      m.vx = m.vx * (1 - dt * 3) + Math.cos(m.a) * m.speed * dt * 3;
      m.vy = m.vy * (1 - dt * 3) + Math.sin(m.a) * m.speed * dt * 3;
      m.x += m.vx * dt; m.y += m.vy * dt;
      if (m.barb) { if (Math.random() < .5) g.particles.push({ x: m.x, y: m.y, vx: rand(-6, 6), vy: rand(-6, 6), life: .3, max: .3, r: 1.2, color: m.color, glow: true }); }
      else if (Math.random() < .8) g.particles.push({ x: m.x, y: m.y, vx: rand(-8, 8), vy: rand(-8, 8), life: .7, max: .7, r: rand(1.5, 3), color: '#9a948c', smoke: true });
      const type = m.type || 'Missile';
      let hit = false;
      for (const t of targets) if (strike(t, m.damage, type, m.x, m.y, m.vx, m.vy, m.from)) { hit = true; shove(t, m.damage * (KNOCK[type] || 0), m.vx, m.vy); break; }
      if (!hit && g.props.length && propAt(m.x, m.y)) hit = true;
      const rock = !hit && g.rocks.length ? rockAt(m.x, m.y) : null;
      if (rock) { hit = true; biteRock(rock, m.x, m.y, m.damage * 1.3, { blast: true }); }
      if (hit) { m.life = 0; if (m.barb) spark(m.x, m.y, m.color, 6, m.vx, m.vy); else boom(m.x, m.y, .7); continue; }
      if (m.life > 0) out.push(m); else if (!m.barb) boom(m.x, m.y, .35);
    }
    g.missiles = out;
  }
  function reportHullDamage(before, after, facing) {
    if (!g.comms || after <= 0 || after >= before) return;
    const max = g.player.hullMax;
    // Report heavy hits and sustained fire crossing a damage threshold.
    if (before - after > max * .06 || [.75, .5, .3].some(k => before >= max * k && after < max * k)) {
      g.comms.say('damage', { critical: after < max * .3, side: HULL_SIDES[facing] || '' });
    }
  }
  // Applies a hit at (x,y) if it touches the craft. Shield first, then that side's plating, then the hull.
  function strike(c, amount, type, x, y, vx, vy, by, shot = null) {
    const shielded = shieldCovers(c, x, y);
    if (!shielded && !insideHull(c, x, y)) return false;
    if (by && by !== c) c.lastBy = by;
    const T = TYPES[type] || TYPES.Energy;
    let raw = amount * (c.weak === type ? 1.4 : c.resist === type ? .75 : 1) * (1 - (c.counters[type] || 0));
    const player = c.side === 'player', mine = c === g.player;
    if (shielded) {
      const s = c.shield, cost = raw * T.shield;
      s.flash = 1; s.lastHit = g.t;
      impactFx(c, x, y, vx, vy, type, 'shield', cost / 14);
      if (mine && cost >= s.hp) g.comms?.say('shieldDown');
      if (s.hp >= cost) {
        s.hp -= cost; if (mine) g.absorbed += raw;
        float(x, y, cost, shieldHex(c.shield));
        sfx('shield', x, y, 1, c);
        return true;
      }
      raw *= 1 - s.hp / cost;
      if (mine) g.absorbed += amount - raw;
      s.hp = 0; s.overload = 3.5; s.up = c.side !== 'player'; s.charging = false;
      if (player) say('Shields overloaded!', c); else say(c.name + ' shield overloaded.');
      sfx('overload', x, y, 1, c);
      if (!g.net) { label(c.x, c.y - c.L * .5, mine ? 'SHIELDS DOWN' : 'SHIELD BROKEN', '#7ad8ff'); g.hitstop = Math.max(g.hitstop || 0, .06); g.shake = Math.max(g.shake, mine ? .5 : .3); }
      if (!insideHull(c, x, y)) return true;
    }
    const facing = facingOf(c, x, y), plate = c.armor[facing];
    plate.flash = 1;
    // Deck coordinates are fractions of hull length, with the bow at y = 0.
    if (mine && raw > 0 && g.decks?.visible) {
      const point = local(c, x, y);
      g.decks.hit(facing, 100 * point.s / c.L, 50 - 100 * point.f / c.L, raw * T.armor * plate.mult > plate.hp);
    }
    // Bioships regrow plating every frame, so a stripped side is only called out again once it has grown back properly.
    if (plate.hp > plate.max * .35) plate.stripped = false;
    if (plate.hp > 0) {
      // A kinetic round that meets plating at a shallow angle skips off it and keeps less than half its punch.
      const deflect = Boolean(shot) && type === 'Kinetic' && !shot.ram && glancing(c, x, y, vx, vy, plate.mult);
      if (deflect) raw *= RICOCHET;
      const cost = raw * T.armor * plate.mult;
      if (plate.hp >= cost) {
        plate.hp -= cost;
        float(x, y, cost, deflect ? '#d8c9a8' : '#ffc46b');
        impactFx(c, x, y, vx, vy, type, deflect ? 'deflect' : 'armor', cost / 14);
        if (plate.hp <= 0.01 || plate.hp < plate.max * .02) plate.hp = 0;
        if (plate.hp === 0 && !c.quiet && !plate.stripped) say(FACING_NAMES[facing] + ' plating stripped on ' + (player ? 'your ship' : c.name) + '.', player ? c : undefined);
        if (plate.hp === 0) plate.stripped = true;
        sfx('armor', x, y, 1, c);
        return true;
      }
      raw *= 1 - plate.hp / cost;
      plate.hp = 0;
      const fresh = !plate.stripped;
      plate.stripped = true;
      if (fresh && !c.quiet) say(FACING_NAMES[facing] + ' plating stripped on ' + (player ? 'your ship' : c.name) + '.', player ? c : undefined);
      if (fresh && !g.net && !c.quiet) { label(x, y - 14, 'PLATING STRIPPED', '#ffc46b'); g.hitstop = Math.max(g.hitstop || 0, .05); }
    }
    const loss = raw * T.hull, before = c.hull;
    if (mine && g.damageControl && loss > 0) {
      const incident = DeckAction.impact(g, facing);
      if (incident) say(incident, c);
    }
    c.hull -= loss;
    float(x, y, loss, '#ff6a52');
    impactFx(c, x, y, vx, vy, type, 'hull', loss / 10);
    c.hitFlash = 1;
    // How hard that was, against the size of the hull it hit.
    const heavy = loss / Math.max(1, c.hullMax);
    if (player) jolt(c, .35 + Math.min(.6, heavy * 4));
    if (mine) {
      reportHullDamage(before, c.hull, facing);
      g.hurt = Math.min(1, (g.hurt || 0) + .25 + heavy * 3);
      if (heavy > .06) { g.shake = Math.max(g.shake, .4 + heavy * 4); g.hitstop = Math.max(g.hitstop || 0, .05); Sound.play('bigHit', { own: true, k: Math.min(1.5, heavy * 10) }); }
    } else if (by === g.player && heavy > .08 && !g.net) { g.hitstop = Math.max(g.hitstop || 0, .03); g.shake = Math.max(g.shake, .2); }
    sfx('hull', x, y, 1, c);
    return true;
  }
  // A spore pod bursts in a cloud: anything within the radius takes the hit at the nearest point of its shield or
  // hull, weaker towards the edge.
  function burst(s, target) {
    for (let i = 0; i < 26; i++) {
      const a = rand(0, TAU), v = rand(30, 200);
      g.particles.push({ x: s.x, y: s.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(.3, .8), max: .8, r: rand(2, 5), color: s.color, glow: true, drag: 3 });
    }
    g.particles.push({ x: s.x, y: s.y, vx: 0, vy: 0, life: .5, max: .5, r: s.burst * .7, color: s.color + '55', smoke: true, drag: 1 });
    sfx('boom', s.x, s.y, .25, null, s.ghost ? s.from.nid : 0);
    if (!target || s.ghost) return;
    const dx = target.x - s.x, dy = target.y - s.y, d = Math.hypot(dx, dy) || 1;
    const hit = rayHit(s.x, s.y, dx / d, dy / d, d, target);
    if (!hit || hit.d > s.burst) return;
    strike(target, s.damage * (1 - .5 * hit.d / s.burst), s.type, hit.x, hit.y, dx, dy, s.from);
  }
  // ---------- Mining ----------
  // A rock is a cluster of chunks packed together. Every hit wears down the chunk it lands on; a chunk worn through
  // breaks off and tumbles away. Knock out the chunks that hold a rock together and it falls apart into pieces.
  // A tactician's radar work stretches both.
  const reachOf = metres => Math.round(metres * (1 + (g?.bonus?.radarRange || 0)));
  const PROSPECTOR_RANGE = 950, SCAN_RANGE = 900, SCAN_TIME = 1.1, BITE = 150;
  const hardWord = h => h < .5 ? 'crumbly' : h < .9 ? 'soft' : h < 1.45 ? 'firm' : h < 2 ? 'hard' : h < 2.7 ? 'very hard' : 'extremely hard';
  const mix = (a, b, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
  // Chunks sit in the rock's own turning frame: local() above gives rocks x/y as well as a ship's f/s.
  function worldOf(rock, ch) {
    const c = Math.cos(rock.a), s = Math.sin(rock.a);
    return { x: rock.x + ch.x * c - ch.y * s, y: rock.y + ch.x * s + ch.y * c };
  }
  // A worked chunk wears smaller before it breaks.
  const chunkR = ch => ch.r * (.6 + .4 * ch.hp / ch.hp0);
  function chunkAt(rock, x, y) {
    const dx = x - rock.x, dy = y - rock.y;
    if (dx * dx + dy * dy > rock.r * rock.r) return null;
    const q = local(rock, x, y);
    let best = null, bd = 1;
    for (const ch of rock.chunks) {
      const d = Math.hypot(q.x - ch.x, q.y - ch.y) / chunkR(ch);
      if (d < bd) { bd = d; best = ch; }
    }
    return best;
  }
  const insideRock = (rock, x, y) => Boolean(chunkAt(rock, x, y));
  // The nearest thing along a ray from the player's side: a live hostile's shield or hull, or rock.
  function rayFirst(x, y, dx, dy, range, from) {
    let best = null;
    for (const t of g.pvp && from ? [...g.hostiles, ...pilots().filter(c => c !== from)] : g.hostiles) {
      if (!live(t)) continue;
      const R = Math.max(t.L, widthOf(t)) * .6 + (t.shield ? shieldRadius(t) : 0);
      const along = (t.x - x) * dx + (t.y - y) * dy, off = Math.abs((t.x - x) * dy - (t.y - y) * dx);
      if (along < -R || along > (best ? best.d : range) + R || off > R) continue;
      const hit = rayHit(x, y, dx, dy, best ? best.d : range, t);
      if (hit && (!best || hit.d < best.d)) best = { ...hit, target: t };
    }
    if (g.props.length) { const cover = propRay(x, y, dx, dy, best ? best.d : range); if (cover) best = cover; }
    for (const rock of g.rocks) {
      const along = (rock.x - x) * dx + (rock.y - y) * dy, off = Math.abs((rock.x - x) * dy - (rock.y - y) * dx), limit = best ? best.d : range;
      if (along < -rock.r || along - rock.r > limit || off > rock.r) continue;
      for (let d = Math.max(0, along - rock.r); d <= Math.min(limit, along + rock.r); d += 3) {
        const px = x + dx * d, py = y + dy * d;
        if (insideRock(rock, px, py)) { best = { x: px, y: py, d, rock }; break; }
      }
    }
    return best;
  }
  // Weapons on a rock work the chunk nearest the ship, the one sticking out towards it.
  function rockAim(rock, fx, fy) {
    let best = null, bd = Infinity;
    for (const ch of rock.chunks) {
      const w = worldOf(rock, ch), d = Math.hypot(w.x - fx, w.y - fy) - chunkR(ch);
      if (d < bd) { bd = d; best = { ...w, r: chunkR(ch) }; }
    }
    if (!best) return rock;
    return { x: best.x, y: best.y, vx: rock.vx, vy: rock.vy, r: best.r, L: best.r * 2, hull: 1, rock };
  }
  // The point to shoot at on a rock: the reticle if it is on rock, else the chunk nearest to it.
  function rockSpot(rock, at) {
    if (insideRock(rock, at.x, at.y)) return at;
    let best = null, bd = Infinity;
    for (const ch of rock.chunks) { const w = worldOf(rock, ch), d = Math.hypot(w.x - at.x, w.y - at.y); if (d < bd) { bd = d; best = w; } }
    return best || at;
  }
  function rockAt(x, y) {
    for (const rock of g.rocks) if (insideRock(rock, x, y)) return rock;
    return null;
  }
  function measure(rock) {
    let area = 0, r = 0;
    for (const ch of rock.chunks) { area += ch.area * ch.hp / ch.hp0; r = Math.max(r, Math.hypot(ch.x, ch.y) + ch.r); }
    rock.area = area; rock.r = r; rock.L = r * 2; rock.mass = Math.max(2, area * rock.density * .01);
  }
  // Moves the rock's centre onto the middle of its chunks, so it turns about what is left of it.
  function recenter(rock) {
    let sx = 0, sy = 0, sum = 0;
    for (const ch of rock.chunks) { sx += ch.x * ch.area; sy += ch.y * ch.area; sum += ch.area; }
    if (!sum) return;
    const cx = sx / sum, cy = sy / sum, held = g.charges.filter(c => c.rock === rock).map(c => [c, c.x, c.y]);
    const w = worldOf(rock, { x: cx, y: cy });
    for (const ch of rock.chunks) { ch.x -= cx; ch.y -= cy; }
    rock.x = w.x; rock.y = w.y;
    for (const [c, x, y] of held) { c.a = Math.atan2(y - rock.y, x - rock.x) - rock.a; c.d = Math.hypot(x - rock.x, y - rock.y); }
    measure(rock);
  }
  // ---------- Rock textures ----------
  // Each material gets a small tiling texture, painted once: grain, pits and craters for rock, cracks and frost for ice,
  // brushed streaks and pits for metal, soft mottling for dust. It is laid over each chunk's own shading.
  const TEX = {}, TEX_SIZE = 384;
  function rockTexture(material) {
    if (TEX[material]) return TEX[material];
    const S = TEX_SIZE, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), rnd = seeded(hash01('rock-texture-v2/' + material)), R = (a, b) => a + rnd() * (b - a);
    const lx = Math.cos(-2.2), ly = Math.sin(-2.2);
    // Anything that crosses an edge is drawn again on the far side, so the tile repeats without seams.
    const wrap = (px, py, r, fn) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (px + ox > -r && px + ox < S + r && py + oy > -r && py + oy < S + r) fn(px + ox, py + oy); };
    const dot = (px, py, r, col, a) => wrap(px, py, r, (X, Y) => { x.globalAlpha = a; x.fillStyle = col; x.beginPath(); x.arc(X, Y, r, 0, TAU); x.fill(); });
    const blob = (px, py, r, rgb, a) => wrap(px, py, r, (X, Y) => { const gr = x.createRadialGradient(X, Y, 0, X, Y, r); gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + rgb + ',0)'); x.globalAlpha = 1; x.fillStyle = gr; x.beginPath(); x.arc(X, Y, r, 0, TAU); x.fill(); });
    const line = (pts, col, a, lw) => { const minx = Math.min(...pts.map(p => p[0])), miny = Math.min(...pts.map(p => p[1]));
      wrap(minx, miny, S, (X, Y) => { x.globalAlpha = a; x.strokeStyle = col; x.lineWidth = lw; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); pts.forEach(([px, py], i) => i ? x.lineTo(px - minx + X, py - miny + Y) : x.moveTo(px - minx + X, py - miny + Y)); x.stroke(); }); };
    const walk = (n, step, turn) => { let px = R(0, S), py = R(0, S), a = R(0, TAU); const pts = [[px, py]]; for (let i = 0; i < n; i++) { a += R(-turn, turn); px += Math.cos(a) * step; py += Math.sin(a) * step; pts.push([px, py]); } return pts; };
    const crater = (px, py, r, depth) => wrap(px, py, r * 1.6, (X, Y) => {
      // Soft radial impact bowl with inner shadow and gentle sunlit far rim (no harsh chalky outline).
      const bowl = x.createRadialGradient(X - lx * r * .22, Y - ly * r * .22, r * .08, X, Y, r);
      bowl.addColorStop(0, 'rgba(8,6,10,' + (.34 * depth).toFixed(3) + ')');
      bowl.addColorStop(.68, 'rgba(12,9,14,' + (.20 * depth).toFixed(3) + ')');
      bowl.addColorStop(.92, 'rgba(18,14,18,' + (.06 * depth).toFixed(3) + ')');
      bowl.addColorStop(1, 'rgba(0,0,0,0)');
      x.globalAlpha = 1; x.fillStyle = bowl; x.beginPath(); x.arc(X, Y, r, 0, TAU); x.fill();
      const rimX = X - lx * r * .52, rimY = Y - ly * r * .52;
      const rim = x.createRadialGradient(rimX, rimY, 0, rimX, rimY, r * .62);
      rim.addColorStop(0, 'rgba(255,244,226,' + (.22 * depth).toFixed(3) + ')');
      rim.addColorStop(.55, 'rgba(255,240,220,' + (.09 * depth).toFixed(3) + ')');
      rim.addColorStop(1, 'rgba(255,240,220,0)');
      x.fillStyle = rim; x.beginPath(); x.arc(rimX, rimY, r * .62, 0, TAU); x.fill();
    });
    if (material === 'Rocky') {
      // Layered basalt/silicate mineral mottling & broad strata streaks
      for (let i = 0; i < 110; i++) blob(R(0, S), R(0, S), R(18, 56), rnd() < .58 ? '12,8,6' : '255,234,205', R(.06, .14));
      for (let i = 0; i < 48; i++) { const pts = walk(7, R(9, 16), .42); line(pts, rnd() < .5 ? '#1c1410' : '#ffe8cc', R(.04, .09), R(3, 8)); }
      // Realistic multi-scale impact craters
      for (let i = 0; i < 28; i++) crater(R(0, S), R(0, S), R(4, 17), R(.55, 1.0));
      for (let i = 0; i < 110; i++) crater(R(0, S), R(0, S), R(1.4, 3.8), R(.45, .85));
      // Organic tectonic micro-fractures with faint sunlit bevel
      for (let i = 0; i < 11; i++) { const pts = walk(12, R(4, 7), .82); line(pts, '#140e0a', .24, 1.0); line(pts.map(([a, b]) => [a - lx * .9, b - ly * .9]), '#ffe8cc', .10, .6); }
      // Fine regolith mineral speckle
      for (let i = 0; i < 3600; i++) dot(R(0, S), R(0, S), R(.5, 1.5), rnd() < .56 ? '#0e0a08' : '#fff2dc', R(.05, .19));
    } else if (material === 'Icy') {
      // Translucent glacial refraction clouds & frost sheets
      for (let i = 0; i < 72; i++) blob(R(0, S), R(0, S), R(16, 52), rnd() < .52 ? '210,242,255' : '16,58,108', R(.08, .18));
      for (let i = 0; i < 16; i++) line(walk(14, R(6, 12), .48), '#e8f8ff', .14, R(5, 13));
      // Deep sapphire internal stress fractures paired with bright specular frost edges
      for (let i = 0; i < 28; i++) {
        const pts = walk(10, R(5, 9.5), .88);
        line(pts, '#144472', .30, 1.25);
        line(pts.map(([a, b]) => [a + .9, b + .9]), '#ffffff', .42, .75);
      }
      for (let i = 0; i < 18; i++) crater(R(0, S), R(0, S), R(3, 11), .42);
      // Crystalline ice sparkle motes
      for (let i = 0; i < 520; i++) dot(R(0, S), R(0, S), R(.35, 1.2), rnd() < .82 ? '#ffffff' : '#9ad8ff', R(.16, .62));
    } else if (material === 'Metallic') {
      // Hammered nickel-iron crystalline luster bands (Widmanstätten-style interlocking planes)
      for (let i = 0; i < 42; i++) blob(R(0, S), R(0, S), R(20, 56), rnd() < .55 ? '10,14,28' : '228,236,255', R(.08, .16));
      for (let i = 0; i < 260; i++) {
        const px = R(0, S), py = R(0, S), len = R(10, 34), a = (rnd() < .5 ? -.45 : .68) + R(-.10, .10);
        line([[px, py], [px + Math.cos(a) * len, py + Math.sin(a) * len]], rnd() < .48 ? '#edf4ff' : '#080b14', R(.06, .18), R(.7, 2.2));
      }
      // Oxidized iron-sulfide slag pockets & micrometeorite pits
      for (let i = 0; i < 18; i++) crater(R(0, S), R(0, S), R(3.5, 11), .72);
      for (let i = 0; i < 90; i++) { const px = R(0, S), py = R(0, S), r = R(.9, 2.8); dot(px, py, r, '#070912', .40); dot(px - lx * r * .38, py - ly * r * .38, r * .45, '#f0f6ff', .18); }
      for (let i = 0; i < 140; i++) dot(R(0, S), R(0, S), R(.4, 1.0), '#ffffff', R(.18, .44));
    } else {
      // Porous chondritic rubble, dark carbonaceous pockets & dusty craters
      for (let i = 0; i < 130; i++) blob(R(0, S), R(0, S), R(14, 48), rnd() < .52 ? '16,12,10' : '255,232,202', R(.07, .15));
      for (let i = 0; i < 24; i++) crater(R(0, S), R(0, S), R(3, 12), .55);
      for (let i = 0; i < 4400; i++) dot(R(0, S), R(0, S), R(.5, 1.4), rnd() < .52 ? '#120d0a' : '#fff0d6', R(.06, .21));
    }
    return TEX[material] = c;
  }
  function rockPattern(ctx, rock) {
    const key = rock.material + '-pat';
    const pats = TEX[key] ||= new WeakMap();
    let pat = pats.get(ctx);
    if (!pat) pats.set(ctx, pat = ctx.createPattern(rockTexture(rock.material), 'repeat'));
    const s = rock.material === 'Metallic' ? .6 : .72;
    // The grain moves with the rock's faces when it re-centres, so it does not slide across what is left.
    const ox = rock.facets?.ox || 0, oy = rock.facets?.oy || 0;
    pat.setTransform?.(new DOMMatrix([s, 0, 0, s, rock.seed * 400 + ox, rock.seed * 977 % 400 + oy]));
    return pat;
  }
  // Host stone varies even when barren. Ore has its own reflectance and seam colour.
  const stoneShades={
    Icy:['#3878a3','#bedce4','#638da1','#9195c3'],
    Metallic:['#535865','#b79473','#777f98','#434959'],
    Rocky:['#53494a','#c08658','#837865','#65413d'],
    Dusty:['#603f34','#e2bf8e','#915143','#716966']
  };
  const oreColours={
    'Water ice':'#dbffff','Ammonia ice':'#b6adff','Methane ice':'#47dace',
    'Iron–nickel alloy':'#dfaa80','Cobalt-bearing metal':'#599cff','Platinum-group metals':'#f6efff',
    Olivine:'#a6cb59',Pyroxene:'#394844',Plagioclase:'#ffe3c3',
    'Silicate grains':'#ffce99','Carbonaceous grains':'#362e3a','Iron sulfide':'#ffb444'
  };
  function paintRock(rock) {
    const base=ROCK[rock.material].colors, rand=seeded(rock.seed);
    const shade=stoneShades[rock.material][Math.floor(rand()*4)];
    const main=oreColours[rock.minerals[0]?.mineral];
    const mineral=main?(rock.scanned ? .31 : .09)*(.65+.35*rock.richness):0;
    rock.cols=base.map((tone,i)=>{
      const host=mix(tone,shade,[.46,.56,.20][i]);
      return main?mix(host,main,i===2?mineral*.26:mineral):host;
    });
  }

  // Connected, pinched ribbons in the original rock coordinates. Reuse the
  // same paths when the sprite relights, is scanned or loses a chunk.
  function oreSeams(rock){
    const rand=seeded(rock.seed), seams=[];
    const mat=matIndex(rock.material), jag=[.082,.049,.067,.11][mat];
    const angle=rand()*Math.PI;
    for(const {mineral,share} of rock.minerals){
      const color=oreColours[mineral];
      if(!color)continue;
      const path=new Path2D(),glints=new Path2D();
      const cut=(x,y,heading,length,width,branch)=>{
        const n=branch?11:35,points=[];
        const dx=Math.cos(heading),dy=Math.sin(heading);
        let drift=0,slope=0;
        for(let i=0;i<=n;i++){
          const t=i/n;
          slope=.54*slope+(rand()-.5)*jag*length*.51;
          drift=.83*drift+slope;
          const cx=x+dx*t*length-dy*drift,cy=y+dy*t*length+dx*drift;
          const r=width*(.23+rand()**2*1.35)*(branch?1-t:1);
          points.push({cx,cy,r});
          if(rand()<.45){
            const size=r*(.4+rand()),px=cx+dy*r,py=cy-dx*r;
            glints.moveTo(px,py);glints.lineTo(px+dx*size,py+dy*size);
            glints.lineTo(px-dy*size,py+dx*size);glints.closePath();
          }
        }
        if(!branch)for(const [i,p] of points.entries()){
          if(i>4&&i<n-4&&rand()<.22)
            cut(p.cx,p.cy,heading+(rand()<.5?1:-1)*(.35+rand()*.84),.2+rand()*.63,width*.64,true);
        }
        for(const [i,p] of points.entries()){
          const left=p.cx-p.r*dy,top=p.cy+p.r*dx;
          if(i)path.lineTo(left,top);else path.moveTo(left,top);

        }
        for(const p of points.reverse())path.lineTo(p.cx+p.r*dy,p.cy-p.r*dx);
        path.closePath();
      };
      const width=(.012+.036*rock.richness)*Math.sqrt(share??1)*[1,.74,.92,1.35][mat];
      const offset=(rand()-.5)*.8,dir=angle+seams.length*1.04;
      for(let i=0;i<(rock.richness>.55?3:2);i++){
        const d=offset+(i===0?0:i===1?.37:-.43);
        cut(-1.25*Math.cos(dir)-d*Math.sin(dir),-1.25*Math.sin(dir)+d*Math.cos(dir),dir,2.5,width/(1+i*.7),false);
      }
      seams.push({path,glints,color,edge:mix(color,'#18111d',.58),shine:mix(color,'#ffffff',.55)});
    }
    return seams;
  }
  function drawSeams(ctx,rock){
    if(!rock.minerals.length)return;
    const {R,ox=0,oy=0}=rock.facets;
    ctx.save();ctx.translate(ox,oy);ctx.scale(R,R);
    ctx.lineJoin='round';
    const strength=(rock.scanned ? .96 : .61)*(.72+.28*rock.richness);
    for(const {path,glints,color,edge,shine} of rock.seams??=oreSeams(rock)){
      ctx.strokeStyle=edge;ctx.lineWidth=.063;ctx.globalAlpha=strength*.19;ctx.stroke(path);
      ctx.lineWidth=.015;ctx.globalAlpha=strength*.46;ctx.stroke(path);
      ctx.globalAlpha=strength;ctx.fillStyle=color;ctx.fill(path);
      ctx.fillStyle=shine;ctx.fill(glints);
    }
    ctx.restore();
  }
  // A small piece on its own gets a jagged, stretched outline so it reads as a shard of rock rather than a ball.
  function shardVerts() {
    const n = 5 + Math.floor(Math.random() * 3), phi = rand(0, TAU), stretch = rand(.25, .5);
    return Array.from({ length: n }, (_, i) => rand(.55, 1.05) * (1 + stretch * Math.cos(2 * (i / n * TAU - phi))));
  }
  function shardUp(rock) {
    if (rock.chunks.length > 4) return;
    let changed = false;
    for (const ch of rock.chunks) if (!ch.shard) { ch.shard = true; ch.verts = shardVerts(); changed = true; }
    if (changed) rock.sprite = null;
  }
  // Each material breaks its own way: metal into blocky angular chunks, ice into splinters along one grain,
  // dust into soft crumbly lumps, rock into irregular stony pieces.
  function makeChunk(x, y, r, material, grain = 0) {
    const spin = rand(0, TAU), area = r * r * 2.3;
    const sides = material === 'Metallic' ? 5 + Math.floor(Math.random() * 2) : material === 'Icy' ? 6 : material === 'Dusty' ? 9 + Math.floor(Math.random() * 2) : 7 + Math.floor(Math.random() * 3);
    const verts = Array.from({ length: sides }, (_, i) => material === 'Metallic' ? rand(.8, 1.2) : material === 'Dusty' ? rand(.72, 1.08)
      : material === 'Icy' ? rand(.62, .9) * (1 + .55 * Math.max(0, Math.cos(2 * (spin + i / sides * TAU - grain))) ** 2) : rand(.62, 1.16));
    return { x, y, r, area, hp: area, hp0: area, flash: 0, spin, tone: rand(-.14, .14), glint: material === 'Metallic' && Math.random() < .12, verts };
  }
  // Each rock carries the minerals its ring's spectrum shows, so a rock scan agrees with the ring scanner. About a
  // quarter of them are barren. The rock is packed with chunks inside a lumpy outline.
  function makeRock(x, y, size, material, bands, inherit) {
    const def = ROCK[material];
    const lumpy = material === 'Dusty' ? .22 : material === 'Metallic' ? .1 : .14, ph = [rand(0, TAU), rand(0, TAU), rand(0, TAU)];
    const outline = a => size * (1 + lumpy * (Math.sin(2 * a + ph[0]) * .9 + Math.sin(3 * a + ph[1]) * .6 + Math.sin(5 * a + ph[2]) * .35) / 1.6);
    const cr = clamp(size * .3, 8, 24), step = cr * 1.45, chunks = [], reach = size * 1.4, grain = rand(0, TAU);
    for (let row = -Math.ceil(reach / (step * .866)); row <= Math.ceil(reach / (step * .866)); row++) {
      for (let col = -Math.ceil(reach / step) - 1; col <= Math.ceil(reach / step) + 1; col++) {
        const cx = (col + (row & 1) * .5) * step + rand(-.26, .26) * step, cy = row * step * .866 + rand(-.26, .26) * step;
        if (Math.hypot(cx, cy) > outline(Math.atan2(cy, cx)) - cr * .4) continue;
        chunks.push(makeChunk(cx, cy, cr * rand(.82, 1.25), material, grain));
      }
    }
    if (!chunks.length) chunks.push(makeChunk(0, 0, Math.max(6, size), material));
    if (chunks.length <= 4) for (const ch of chunks) { ch.shard = true; ch.verts = shardVerts(); }
    let minerals = [], richness = 0;
    if (inherit) ({ minerals, richness } = inherit);
    else if (bands.length && Math.random() > .1) {
      const total = bands.reduce((sum, band) => sum + band.concentration, 0);
      let roll = Math.random() * total;
      const main = bands.find(band => (roll -= band.concentration) < 0) || bands[0], others = bands.filter(band => band !== main);
      richness = clamp(main.concentration * rand(.7, 1.5), .1, 1);
      minerals = [{ mineral: main.mineral, share: 1 }];
      if (others.length && Math.random() < .6) { minerals[0].share = .75; minerals.push({ mineral: others[Math.floor(Math.random() * others.length)].mineral, share: .25 }); }
    }
    let geode = false;
    if (!inherit && minerals.length && Math.random() < GEODE_ODDS) {
      const best = bands.reduce((a, b) => mineralPrice(b.mineral) > mineralPrice(a.mineral) ? b : a);
      minerals = [{ mineral: best.mineral, share: 1 }]; richness = 1; geode = true;
    }
    const main = minerals[0]?.mineral;
    const rock = { rock: true, geode, x, y, vx: rand(-5, 5), vy: rand(-5, 5), a: rand(0, TAU), va: rand(-.07, .07), chunks, material, minerals, richness,
      hardness: inherit ? inherit.hardness : (main ? def.minerals[main] : def.barren) * rand(.9, 1.12), density: def.density,
      kind: geode ? main + ' geode' : main ? main + (material === 'Icy' ? ' chunk' : material === 'Dusty' ? ' clump' : ' rock') : { Icy: 'Dirty ice', Rocky: 'Basalt', Metallic: 'Slag iron', Dusty: 'Dust clump' }[material],
      scanned: Boolean(inherit?.scanned), flash: 0, hull: 1, seed: Math.random() };
    recenter(rock); rock.area0 = rock.area;
    paintRock(rock);
    return rock;
  }
  function setupMining(m) {
    const kind = RING_KINDS[m.kind] || RING_KINDS.narrow, def = ROCK[m.material] || ROCK.Rocky;
    const read = id => (globalThis.FrontierRings?.ringScanBands?.(id, m.material, g.options.state?.seed) || []).filter(band => band.concentration > 0);
    // A real ring can be barren, just as its spectrum shows. The simulator picks a practice ring that carries something.
    if (!m.ringId) for (let i = 0; i < 30 && !(i && read(m.ringId).length); i++) m.ringId = 'sim/' + Math.random().toString(36).slice(2);
    const bands = read(m.ringId);
    m.bands = bands;
    m.kindDef = kind; m.def = def;
    // The band's shape comes from the ring itself: where it wanders, how wide it is, and where ringlet gaps cut through it.
    const shape = seeded(hash01(m.ringId + '/' + (m.band ?? 0) + '/field-shape')), spec = FIELD[m.kind] || FIELD.narrow;
    m.field = { half: spec.half * (.85 + shape() * .3), density: spec.density, wave: [700 + shape() * 900, 7000 + shape() * 8000, shape() * TAU],
      gaps: Array.from({ length: 1 + Math.floor(shape() * 3) }, () => ({ at: (shape() * 1.6 - .8), w: 90 + shape() * 260 })) };
    // The ship drops in on the band's centreline, so it starts among the rock.
    m.cells = new Map(); m.cellAt = ''; m.unloadT = 0;
    const st = g.options.state;
    const bag=Frontier.logistics.counts(st.cargo);
    m.residue={};
    m.hold={bag,room:Frontier.logistics.spaces(st),used:Frontier.logistics.cells(bag),units:0,
      cleanCuts:Frontier.career?.has(st,'clean-cuts')?new Set():null,
      richVeins:Frontier.career?.has(st,'rich-veins')};
    m.tools=[...new Set(g.player.weapons.filter(w=>!w.gun.missile).map(w=>
      w.gun.seismic?'charge':w.gun.drill?'drill':w.mining?'laser':'gun'))];
    // Pirates come for miners who make themselves seen. The console passes how pirate-ridden this system is;
    // 'always' is the simulator's sure thing and ignores visibility.
    m.vis = 0; m.raiders = 0;
    // A guest in an online mining room gets its rock from the host; the showcase lays out its own.
    const remote = Boolean(g.options.net && !g.options.net.host);
    if (m.pirates === 'always' && !remote && !m.showcase) scheduleRaid(rand(20, 34));
    if (m.showcase) setupShowcase(m);
    else if (!remote) fillAround(0, 260);
    if (m.nest && m.material === 'Metallic' && g.rocks.length && !remote && !m.showcase) {
      const nest = g.rocks.reduce((a, b) => b.area > a.area ? b : a);
      nest.nest = 10 + Math.floor(Math.random() * 9); nest.kind = 'Gnawer-riddled rock';
    }
    // About one ring in seven has a leviathan grazing in it, always the same ones.
    const leviathan = !remote && !m.showcase && hash01(m.ringId + '/solar-leviathan') < .14;
    if (leviathan) g.leviathans.push(spawnLeviathan(g.player));
    const scanKey = keyLabel(g.binds.scan);
    m.intro = 'Inside a ' + kind.name.toLowerCase() + ' of ' + m.material.toLowerCase() + ' rock. ' + (leviathan ? 'A harmless Solar Ring Leviathan is gliding through the dust nearby. ' : '') +
      (g.player.prospector ? 'Your Prospector scans the rocks around you.' : 'Hold ' + scanKey + ' on a rock to scan it.') + ' '+(bands.length?'Scan before cutting. ':'No mineral signals in this band. ') + keyLabel(g.binds.jump) + ' charges the jump drive when you are done.';
  }
  // ---------- Rock showcase ----------
  // Every rock a ring can hold, laid out in rows by ring material: barren rock first, then one for each mineral, each in
  // a small and a large size, plus a gnawer nest. Nothing drifts, and a rock comes back a few seconds after it is gone.
  function setupShowcase(m) {
    m.slots = []; m.labels = [];
    const GAP = 300, ROW = 420;
    Object.keys(ROCK).forEach((material, row) => {
      const def = ROCK[material], kinds = [null, ...Object.keys(def.minerals)], y = -460 - row * ROW;
      const cols = kinds.length * 2 + (material === 'Metallic' ? 1 : 0), x0 = -(cols - 1) / 2 * GAP;
      m.labels.push({ x: 0, y: y - 175, text: material + ' ring · barren, then each mineral, small and large' + (material === 'Metallic' ? ' · gnawer nest last' : ''), row: true });
      kinds.forEach((mineral, i) => [42, 92].forEach((size, j) => m.slots.push({ x: x0 + (i * 2 + j) * GAP, y, size, material, mineral })));
      if (material === 'Metallic') m.slots.push({ x: x0 + (cols - 1) * GAP, y, size: 92, material, mineral: null, nest: true });
    });
    for (const s of m.slots) spawnSlot(s);
  }
  function spawnSlot(s) {
    const def = ROCK[s.material], main = s.mineral;
    const rock = makeRock(s.x, s.y, s.size, s.material, [], { minerals: main ? [{ mineral: main, share: 1 }] : [], richness: main ? .7 : 0, hardness: main ? def.minerals[main] : def.barren, scanned: true });
    rock.vx = rock.vy = rock.va = 0; rock.slot = s; s.rock = rock; s.down = null;
    if (s.nest) { rock.nest = 12; rock.kind = 'Gnawer-riddled rock'; }
    paintRock(rock);
    g.rocks.push(rock);
  }
  function showcaseStep() {
    const m = g.mining, here = new Set(g.rocks);
    for (const s of m.slots) {
      if (s.rock && here.has(s.rock) && !s.rock.gone) continue;
      s.down ??= g.t;
      if (g.t - s.down < 2.5) continue;
      // Clear the pieces left where it stood, then put it back.
      g.rocks = g.rocks.filter(r => r.slot || Math.hypot(r.x - s.x, r.y - s.y) > s.size * 2.4);
      g.ore = g.ore.filter(o => Math.hypot(o.x - s.x, o.y - s.y) > s.size * 2.4);
      spawnSlot(s);
    }
  }
  function showcaseLabels(ctx, cam) {
    const px = 1 / cam.scale;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const l of g.mining.labels) {
      ctx.font = (l.row ? '700 ' + 18 : '600 ' + 13) * px + 'px system-ui,sans-serif';
      ctx.fillStyle = l.row ? '#ffd59a' : '#c9d4e4'; ctx.globalAlpha = .9;
      ctx.fillText(l.text, l.x, l.y);
    }
    ctx.globalAlpha = 1;
  }
  // ---------- The ring field ----------
  // A ring is a long band of rock with no end in sight. It runs east–west through the ship's start, a few kilometres
  // across, and is laid out cell by cell around the ship as it flies. A seeded noise field sets the density, so the band
  // has dense clusters, thin patches and the odd boulder field; ringlet gaps cut clean lanes along it.
  function hash01(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }
  function seeded(seed) {
    let s = Math.floor(seed * 4294967296) >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function fieldNoise(id, x, y) {
    const octave = (sx, sy, tag) => {
      const gx = x / sx, gy = y / sy, ix = Math.floor(gx), iy = Math.floor(gy), s = t => t * t * (3 - 2 * t), fx = s(gx - ix), fy = s(gy - iy);
      const v = (a, b) => hash01(id + tag + a + ',' + b);
      const top = v(ix, iy) + (v(ix + 1, iy) - v(ix, iy)) * fx, bottom = v(ix, iy + 1) + (v(ix + 1, iy + 1) - v(ix, iy + 1)) * fx;
      return top + (bottom - top) * fy;
    };
    return octave(2600, 1300, '/n1/') * .65 + octave(760, 520, '/n2/') * .35;
  }
  // The band's centreline wanders gently; it passes through the ship's drop point.
  function bandCentre(x) {
    const [amp, len, ph] = g.mining.field.wave;
    return 260 + amp * (Math.sin(x / len + ph) - Math.sin(ph));
  }
  // How much rock sits at a point, 0 to about 2: thick in the band's middle, thinning to its edges, nothing in a gap.
  function fieldDensity(x, y) {
    const m = g.mining, f = m.field, dy = (y - bandCentre(x)) / f.half;
    let k = clamp((1 - Math.abs(dy)) * 2.4, 0, 1);
    for (const gap of f.gaps) k *= clamp((Math.abs(dy - gap.at) * f.half - gap.w * .5) / 120, 0, 1);
    const n = fieldNoise(m.ringId + '/' + (m.band ?? 0), x, y), cluster = clamp((n - .18) / .45, 0, 1.7) ** 1.3;
    // Past the band the rock thins to a sparse scatter that goes on forever, so there is always something out there.
    return Math.max(k * cluster * 1.4 * f.density, Math.abs(dy) < 1.8 ? .1 : .07 + .12 * cluster);
  }
  function fillCell(cx, cy) {
    const m = g.mining, key = cx + ',' + cy;
    if (m.cells.has(key)) return;
    const rnd = seeded(hash01(m.ringId + '/' + (m.band ?? 0) + '/cell/' + key)), made = [], kind = m.kindDef, def = m.def;
    m.cells.set(key, made);
    // The old fixed disc held kind.rocks in about 10 km²; each cell holds its share of that at full density.
    const perCell = kind.rocks / 1.02e7 * FIELD_CELL * FIELD_CELL * 1.3;
    for (let i = 0; i < 30; i++) {
      const x = (cx + rnd()) * FIELD_CELL, y = (cy + rnd()) * FIELD_CELL, dense = fieldDensity(x, y);
      if (rnd() > dense * perCell * 1.5 / 30) continue;
      // Mostly small rocks; the densest clusters grow boulders.
      const size = (kind.size[0] + (kind.size[1] - kind.size[0]) * rnd() ** (2.6 - Math.min(1, dense) * .9)) * def.size;
      if (Math.hypot(x, y - 260) < 260 + size) continue;
      if (g.rocks.some(o => Math.abs(o.x - x) < 400 && Math.hypot(o.x - x, o.y - y) < o.r + size * 1.15 + 30)) continue;
      const rock = makeRock(x, y, size, m.material, m.bands);
      rock.cell = key;
      g.rocks.push(rock); made.push(rock);
    }
  }
  // Lay out every cell within reach of the ship, and drop far cells nobody has touched (they come back the same).
  function fillAround(...points) {
    if (typeof points[0] === 'number') points = [{ x: points[0], y: points[1] }];
    const m = g.mining, at = points.map(q => [Math.floor(q.x / FIELD_CELL), Math.floor(q.y / FIELD_CELL)]), here = at.join(';');
    if (m.cellAt === here) return;
    m.cellAt = here;
    for (const [cx, cy] of at) for (let j = -FIELD_REACH; j <= FIELD_REACH; j++) for (let i = -FIELD_REACH; i <= FIELD_REACH; i++) fillCell(cx + i, cy + j);
    for (const [key, rocks] of m.cells) {
      const [kx, ky] = key.split(',').map(Number);
      if (at.some(([cx, cy]) => Math.max(Math.abs(kx - cx), Math.abs(ky - cy)) <= FIELD_REACH + 3)) continue;
      if (rocks.some(rock => rock.touched || rock.nest)) continue;
      const drop = new Set(rocks);
      g.rocks = g.rocks.filter(rock => !drop.has(rock));
      m.cells.delete(key);
    }
  }
  // Each point of damage wears a chunk down faster with a mining tool than with a gun, and hard rock gives way slowly.
  // The hit knocks a small rock about and throws grit back at the shooter.
  const matIndex = m => m === 'Icy' ? 1 : m === 'Metallic' ? 2 : m === 'Dusty' ? 3 : 0;
  function biteRock(rock, x, y, damage, src = {}) {
    if (rock.gone || damage <= 0 || !rock.chunks.length) return;
    const tool=src.mining?(src.yieldBonus>=4?'drill':'laser'):src.blast?'blast':'gun';
    const {cut,recovery}=Extraction.profile(rock,tool,src.from?.prospector,src.from?.miningFactor);
    let ch = chunkAt(rock, x, y);
    if (!ch) {
      const q = local(rock, x, y);
      let bd = Infinity;
      for (const c of rock.chunks) { const d = Math.hypot(q.x - c.x, q.y - c.y); if (d < bd) { bd = d; ch = c; } }
    }
    const amount = damage * cut * BITE, removed = Math.min(ch.hp, amount);
    ch.hp -= amount; ch.flash = 1; rock.flash = 1; rock.touched = true;
    g.lastBite = { x, y };
    const sp = Math.hypot(src.vx || 0, src.vy || 0);
    if (sp) {
      const kick = Math.min(6, damage * 12 / rock.mass);
      rock.vx += src.vx / sp * kick; rock.vy += src.vy / sp * kick; rock.va += rand(-.02, .02) * Math.min(1, damage / 3);
    }
    const out = sp ? Math.atan2(-src.vy, -src.vx) : Math.atan2(y - rock.y, x - rock.x);
    for (let i = 0, n = clamp(Math.round(removed / 50), 3, 12); i < n; i++) {
      const a = out + rand(-1, 1), v = rand(40, 170);
      g.particles.push({ x, y, vx: Math.cos(a) * v + rock.vx, vy: Math.sin(a) * v + rock.vy, life: rand(.4, 1), max: 1, r: rand(.9, 2.6), color: rock.cols[i % 2], chip: true, drag: 1.2 });
    }
    spark(x, y, rock.material === 'Icy' ? '#dff6ff' : '#ffd9a0', src.mining ? 4 : 2, src.vx || 0, src.vy || 0);
    cutFx(rock, x, y, out);
    ore(rock,removed,recovery,x,y);
    if (g.t - (g.biteTick || 0) > .048) {
      g.biteTick = g.t;
      Sound.play('rockHit', { x, y, k: matIndex(rock.material), v: src.mining ? 1 : .75 });
    }
    if (ch.hp <= 0) breakChunk(rock, ch, src);
    else measure(rock);
  }
  function ore(rock, area, keep, x, y) {
    if (!rock.minerals.length || !rock.richness) return;
    if (rock.geode && !rock.cracked) {
      rock.cracked = true; runStats().geodes++;
      say('Geode cracked: ' + rock.minerals[0].mineral + ' is pouring out!');
      Sound.play('geodeCrack', { x, y });
    }
    Extraction.separate(g.mining.residue,rock,area*(g.nebulaFx?.miningMult||1),keep,mineral=>{
      const a=rand(0,TAU),v=rand(20,70);
      g.ore.push({x:x+rand(-6,6),y:y+rand(-6,6),vx:rock.vx+Math.cos(a)*v,vy:rock.vy+Math.sin(a)*v,
        mineral,color:MINERAL_TINT[mineral]||'#ffd27a',t:0});
    });
  }
  function remove(rock) {
    rock.gone = true;
    g.rocks = g.rocks.filter(r => r !== rock);
    if (g.lock === rock) g.lock = null;
    if (rock.nest) wake(rock);
  }
  // A broken chunk tumbles away as a fragment and turns to grit.
  function fling(rock, ch, power = 1) {
    const w = worldOf(rock, ch), away = Math.atan2(w.y - rock.y, w.x - rock.x) + rand(-.5, .5), v = rand(30, 90) * power;
    g.frags.push({ x: w.x, y: w.y, vx: rock.vx + Math.cos(away) * v, vy: rock.vy + Math.sin(away) * v, a: rock.a + ch.spin, va: rand(-3, 3),
      r: Math.max(3, chunkR(ch) * .8), verts: shardVerts(), col: rock.cols[1], dark: rock.cols[2], rock: { material: rock.material, seed: rock.seed }, life: rand(.9, 1.4), max: 1.4 });
    for (let i = 0; i < 6; i++) {
      const a = rand(0, TAU), s = rand(20, 110) * power;
      g.particles.push({ x: w.x, y: w.y, vx: rock.vx + Math.cos(a) * s, vy: rock.vy + Math.sin(a) * s, life: rand(.5, 1.2), max: 1.2, r: rand(1, 2.8), color: rock.cols[i % 3], chip: true, drag: 1 });
    }
  }
  function breakChunk(rock, ch, src = {}) {
    const w = worldOf(rock, ch);
    rock.chunks = rock.chunks.filter(c => c !== ch);
    fling(rock, ch, src.blast ? 2 : 1);
    Sound.play('rockBreak', { x: w.x, y: w.y, k: matIndex(rock.material) });
    if (ch.seam != null) seamCheck(rock, ch);
    let separated = false;
    if (!rock.chunks.length) remove(rock);
    else separated = split(rock).length > 1;
    if (src.from === g.player && (separated || ch.seam != null && rock.seam?.done)) g.comms?.say('breach');
  }
  // Chunks that no longer touch the rest of the rock drift off as a rock of their own.
  function split(rock) {
    const cs = rock.chunks, n = cs.length, group = new Array(n).fill(-1), groups = [];
    for (let i = 0; i < n; i++) {
      if (group[i] >= 0) continue;
      const list = [i]; group[i] = groups.length;
      for (let k = 0; k < list.length; k++) {
        const a = cs[list[k]];
        for (let j = 0; j < n; j++) if (group[j] < 0 && Math.hypot(a.x - cs[j].x, a.y - cs[j].y) < (a.r + cs[j].r) * .85) { group[j] = groups.length; list.push(j); }
      }
      groups.push(list.map(k => cs[k]));
    }
    if (groups.length < 2) { measure(rock); shardUp(rock); return [rock]; }
    groups.sort((a, b) => b.reduce((s, c) => s + c.hp, 0) - a.reduce((s, c) => s + c.hp, 0));
    const made = [rock], cx = rock.x, cy = rock.y, kin = rock.kin && g.t < rock.kinT ? rock.kin : {};
    rock.chunks = groups[0]; rock.kin = kin; rock.kinT = Math.max(rock.kinT || 0, g.t + 2.5);
    for (const list of groups.slice(1)) {
      const piece = { ...rock, chunks: list, nest: 0, flash: 0, nid: 0, stuck: null, stuckWas: null, sprite: null };
      g.rocks.push(piece); made.push(piece);
      shardUp(piece);
    }
    for (const r of made) {
      recenter(r);
      shardUp(r);
      if (r !== rock) {
        const a = Math.atan2(r.y - cy, r.x - cx), v = rand(8, 22);
        r.vx += Math.cos(a) * v; r.vy += Math.sin(a) * v; r.va += rand(-.25, .25); r.area0 = r.area;
      }
    }
    return made;
  }
  // The last of a rock falls apart into ore and grit.
  function crumble(rock, keep) {
    if (rock.gone) return;
    ore(rock, rock.area, keep, rock.x, rock.y);
    for (const ch of rock.chunks) fling(rock, ch, 1.5);
    const seamed = rock.chunks.find(ch => ch.seam != null);
    remove(rock);
    if (seamed) seamCheck(rock, seamed);
  }
  // The Seismic Charge's fuse, and how far its blast reaches past the rock it is planted in.
  const CHARGE_FUSE = 3, BLAST = 280;
  // The shockwave ring runs well past the blast's reach so it reads at any zoom.
  const WAVE_TIME = 1.1, WAVE_REACH = BLAST * 1.9;
  // A Seismic Charge pulverises the chunks round it and blows the rest apart into pieces, the softer the rock the
  // more. Small rocks go in one blast.
  function shatter(rock, x, y, from) {
    const {recovery}=Extraction.profile(rock,'charge',from?.prospector,from?.miningFactor);
    if (rock.area < 3000 || rock.chunks.length < 4) { crumble(rock, recovery); return []; }
    const q = local(rock, x, y), core = 55 + 45 / rock.hardness;
    for (const ch of [...rock.chunks]) {
      if (Math.hypot(ch.x - q.x, ch.y - q.y) > core) continue;
      const w = worldOf(rock, ch);
      ore(rock, ch.hp, recovery, w.x, w.y); fling(rock, ch, 2.5);
      rock.chunks = rock.chunks.filter(c => c !== ch);
    }
    if (!rock.chunks.length) { remove(rock); return []; }
    const count = clamp(Math.round(rock.area / (2600 * rock.hardness)), 2, 6);
    // The broken pieces inherit one softer fracture. Repeated blasts do not stack the effect.
    if(Extraction.fracture(rock)&&from===g.player)say('Metal fractured. Follow up with a laser or drill.');
    const seeds = [...rock.chunks].sort(() => Math.random() - .5).slice(0, count);
    const parts = seeds.map(() => []);
    for (const ch of rock.chunks) {
      let k = 0, bd = Infinity;
      seeds.forEach((s, i) => { const d = Math.hypot(s.x - ch.x, s.y - ch.y); if (d < bd) { bd = d; k = i; } });
      parts[k].push(ch);
    }
    const made = [], kin = {};
    remove(rock);
    for (const list of parts.filter(l => l.length)) {
      const piece = { ...rock, chunks: list, gone: false, flash: 1, nest: 0, nid: 0, stuck: null, stuckWas: null, kin, kinT: g.t + 2.5, sprite: null };
      g.rocks.push(piece);
      recenter(piece);
      const a = Math.atan2(piece.y - y, piece.x - x), v = rand(60, 140);
      piece.vx = rock.vx + Math.cos(a) * v; piece.vy = rock.vy + Math.sin(a) * v; piece.va = rand(-.5, .5);
      for (const r of split(piece)) { r.area0 = r.area; made.push(r); }
    }
    return made;
  }
  // A charge goes inert once it is out of sight, so nothing blows up where the pilot cannot see it.
  function onScreen(x, y, pad = 0) {
    const c = g.cam;
    if (!c) return true;
    return Math.abs((x - c.x) * c.scale) <= g.w / 2 + pad && Math.abs((y - c.y) * c.scale) <= g.h / 2 + pad;
  }
  function chargeLost() {
    if (g.t - (g.chargeLostT ?? -9) > 2) say('Seismic Charge out of sight: disarmed.');
    g.chargeLostT = g.t;
    Sound.play('chargeDisarm', { own: true });
  }
  function chargeFizzled() {
    if (g.t - (g.fizzleT ?? -9) > 2) say('Seismic Charge missed: no rock in reach.');
    g.fizzleT = g.t;
    Sound.play('chargeDisarm', { own: true });
  }
  function plant(s, rock) {
    g.charges.push({ from: s.from, rock, a: Math.atan2(s.y - rock.y, s.x - rock.x) - rock.a, d: Math.hypot(s.x - rock.x, s.y - rock.y), fuse: CHARGE_FUSE, beep: CHARGE_FUSE, x: s.x, y: s.y });
    sfx('chargePlant', s.x, s.y, 1);
    say('Charge planted. ' + CHARGE_FUSE + ' seconds: back off.');
  }
  // A blast throws up a cloud of the ring's dust that spreads and thins out over several seconds.
  function dustCloud(x, y, size = 1) {
    const [light, mid] = ROCK[g.mining?.material || 'Rocky'].colors;
    // A struggling machine keeps the sky from filling with more dust than it can draw.
    if (g.lowFx && (g.clouds?.length || 0) > 100) size *= .4;
    for (let i = 0; i < 22 * size; i++) {
      const a = rand(0, TAU), v = rand(15, 110) * size, r = rand(25, 60) * size;
      (g.clouds ||= []).push({ x: x + Math.cos(a) * rand(0, 40), y: y + Math.sin(a) * rand(0, 40), vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        r, grow: rand(14, 30) * size, life: rand(5, 9), max: 9, color: Math.random() < .5 ? light : mid });
    }
  }
  function detonate(x, y, planted, from) {
    noise(VIS.blast);
    dustCloud(x, y, 1);
    if (g.net?.host) g.net.ev.push(['d', r1(x), r1(y)]);
    boom(x, y, 2.2, true); boom(x, y, 1.2, true);
    sfx('seismicBoom', x, y, 1.25);
    (g.waves ||= []).push({ x, y, t: 0 });
    g.shake = Math.max(g.shake, 1);
    const pieces = planted && !planted.gone ? shatter(planted, x, y, from) : [];
    let struck = planted ? 1 : 0;
    for (const rock of [...g.rocks]) {
      const d = Math.max(0, Math.hypot(rock.x - x, rock.y - y) - rock.r);
      if (rock !== planted && !pieces.includes(rock) && d < BLAST) {
        struck++;
        biteRock(rock, x, y, 70 * (1 - d / BLAST), { blast: true });
        // The blast shoves neighbouring rock away.
        const dx = rock.x - x, dy = rock.y - y, k = Math.hypot(dx, dy) || 1, push = 900 * (1 - d / BLAST) / Math.sqrt(rock.mass);
        rock.vx += dx / k * push; rock.vy += dy / k * push;
      }
    }
    if (from && from === g.player && g.mining) {
      if (pieces.length > 1) g.comms?.say('breach');
      const r = runStats();
      r.blast = Math.max(r.blast, struck);
      r.chain = g.t - r.chainT < 1.6 ? r.chain + 1 : 1; r.chainT = g.t; r.bestChain = Math.max(r.bestChain, r.chain);
      if (r.chain > 1) say('Chain ×' + r.chain + '!');
      else if (struck >= 3) say('One blast, ' + struck + ' rocks!');
      // A big blast feeds the combo too.
      if (struck >= 2) { r.combo += struck; r.comboT = g.t; r.best = Math.max(r.best, r.combo); }
    }
    // Other charges nearby are torn off their rock and thrown with the blast; their fuses keep running.
    for (const c of g.charges) {
      const dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy);
      if (d > BLAST) continue;
      const k = d || 1, push = 280 * (1 - d / BLAST) + 40;
      c.rock = null; c.loose = .35;
      c.vx = (c.vx || 0) + (d ? dx / k : Math.cos(rand(0, TAU))) * push; c.vy = (c.vy || 0) + (d ? dy / k : Math.sin(rand(0, TAU))) * push;
    }
    // Stand too close and the blast catches you as well.
    for (const c of [g.player, ...g.hostiles]) {
      if (!live(c)) continue;
      const dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy) || 1, hit = rayHit(x, y, dx / d, dy / d, Math.min(d, BLAST + 10), c);
      if (hit && hit.d < BLAST) { strike(c, 30 * (1 - hit.d / BLAST), 'Missile', hit.x, hit.y, dx, dy); shove(c, 3200 * (1 - hit.d / BLAST), dx, dy); }
    }
  }
  // A nest wakes when you dig near it or fly too close, and the swarm pours out of it.
  function wake(nest) {
    if (nest.woke) return;
    nest.woke = true;
    for (let i = 0; i < nest.nest; i++) {
      const c = faunaCraft('gnawer', i, nest.nest), a = TAU * i / nest.nest;
      Object.assign(c, { x: nest.x + Math.cos(a) * (nest.r + 26), y: nest.y + Math.sin(a) * (nest.r + 26), a, vx: Math.cos(a) * 140, vy: Math.sin(a) * 140, biteCd: 1.2 });
      g.hostiles.push(c);
    }
    say('The nest is awake: ' + nest.nest + ' Ferrite Gnawers!');
    sfx('nestWake', nest.x, nest.y, 1);
  }
  function describe(rock) {
    if (!rock.minerals.length) return rock.kind + ': barren, nothing worth mining.';
    return rock.kind + ': ' + rock.minerals.map(m => m.mineral + (m.share < .5 ? ' (trace)' : '')).join(' · ') + ' · ' + Math.round(rock.richness * 100) + '% ore · ' + hardWord(rock.hardness);
  }
  function reveal(rock, quiet) {
    rock.scanned = true; rock.touched = true; rock.revealT = g.t;
    paintRock(rock);
    if (!quiet) {
      say(describe(rock));
      Sound.play('scanLock', { own: true, k: rock.minerals.length ? 1 : 0 });
      g.comms?.say('rockScan', rock.minerals.length ? { material: rock.minerals[0].mineral } : undefined);
    }
    if (!guest() && !rock.seam && !rock.meteor && rock.minerals.length && rock.chunks.length >= 8 && Math.random() < .35) faultLine(rock);
  }
  // Ships bump off rock. A heavy rock barely moves; a fast hit scrapes the plating on the side that struck it.
  function bump(c, rock) {
    const body = Math.min(c.L, hitWidth(c)) * .5;
    if (Math.hypot(c.x - rock.x, c.y - rock.y) > rock.r + body) return;
    const q = local(rock, c.x, c.y);
    let depth = 0, lx = 0, ly = 0;
    for (const ch of rock.chunks) {
      const ex = q.x - ch.x, ey = q.y - ch.y, d = Math.hypot(ex, ey) || 1, over = chunkR(ch) * .92 + body - d;
      if (over > depth) { depth = over; lx = ex / d; ly = ey / d; }
    }
    if (depth <= 0) return;
    const cs = Math.cos(rock.a), sn = Math.sin(rock.a), nx = lx * cs - ly * sn, ny = lx * sn + ly * cs;
    // Showcase rock is bolted in place: the ship bounces off and the rock stays put.
    const mc = 1 / c.mass, mr = g.mining?.showcase ? 0 : 1 / rock.mass, share = mc + mr;
    c.x += nx * depth * mc / share; c.y += ny * depth * mc / share;
    rock.x -= nx * depth * mr / share; rock.y -= ny * depth * mr / share;
    const closing = (rock.vx - c.vx) * nx + (rock.vy - c.vy) * ny;
    if (closing <= 0) return;
    const impulse = closing * 1.3 / share;
    c.vx += nx * impulse * mc; c.vy += ny * impulse * mc;
    rock.vx -= nx * impulse * mr; rock.vy -= ny * impulse * mr;
    rock.va += rand(-.2, .2) * Math.min(1, closing / 200);
    if (closing > 90) {
      const hurt = (closing - 90) * .06 * Math.min(2, rock.mass / c.mass);
      strike(c, hurt, 'Kinetic', c.x - nx * body * .9, c.y - ny * body * .9, -nx, -ny);
      spark(c.x - nx * body, c.y - ny * body, '#ffd28a', 8, nx, ny);
      g.shake = Math.max(g.shake, Math.min(1, hurt / 20));
    }
  }
  function mineStep(dt) {
    const p = g.player, flying = pilots().filter(c => c.hull > 0 || c === p), still = g.mining.showcase;
    if (still) showcaseStep(); else fillAround(...flying);
    for (const rock of g.rocks) {
      // Rock far from every ship sleeps until one comes back into range.
      if (!flying.some(c => Math.abs(rock.x - c.x) < 3600 && Math.abs(rock.y - c.y) < 3600)) continue;
      if (!still) { rock.x += rock.vx * dt; rock.y += rock.vy * dt; rock.a += rock.va * dt; }
      rock.flash = Math.max(0, rock.flash - dt * 4);
      for (const ch of rock.chunks) if (ch.flash > 0) ch.flash = Math.max(0, ch.flash - dt * 5);
      // Ring rock is nearly still: anything knocked loose settles back to a slow drift.
      if (!rock.meteor && Math.hypot(rock.vx, rock.vy) > 8) { rock.vx *= 1 - dt * .25; rock.vy *= 1 - dt * .25; }
      if (Math.abs(rock.va) > .1) rock.va *= 1 - dt * .3;
      if (p.hull > 0) bump(p, rock);
      if (g.crew) for (const c of g.crew) if (c.hull > 0 && Math.abs(c.x - rock.x) < rock.r + 300) bump(c, rock);
      for (const h of g.hostiles) if (h.hull > 0 && !h.fauna && Math.abs(h.x - rock.x) < rock.r + 300) bump(h, rock);
    }
    for (const c of g.charges) {
      if (c.rock && !c.rock.gone) { const a = c.rock.a + c.a; c.x = c.rock.x + Math.cos(a) * c.d; c.y = c.rock.y + Math.sin(a) * c.d; }
      else {
        // Knocked loose, it tumbles with the blast and sticks to the next rock it meets.
        c.rock = null; c.x += (c.vx || 0) * dt; c.y += (c.vy || 0) * dt; c.vx = (c.vx || 0) * (1 - dt * 1.2); c.vy = (c.vy || 0) * (1 - dt * 1.2);
        const hit = (c.loose -= dt) <= 0 && rockAt(c.x, c.y);
        if (hit) { c.rock = hit; c.a = Math.atan2(c.y - hit.y, c.x - hit.x) - hit.a; c.d = Math.hypot(c.x - hit.x, c.y - hit.y); c.vx = c.vy = 0; }
      }
      if (!onScreen(c.x, c.y, 30)) { c.disarmed = true; continue; }
      c.fuse -= dt;
      if (c.fuse > 0 && c.fuse <= c.beep) {
        c.beep = c.fuse > 1 ? Math.ceil(c.fuse) - 1 : c.fuse - .25;
        Sound.play('chargeTick', { x: c.x, y: c.y, k: clamp(1 - c.fuse / CHARGE_FUSE, 0, 1) });
      }
    }
    if (g.charges.some(c => c.disarmed)) { g.charges = g.charges.filter(c => !c.disarmed); chargeLost(); }
    const due = g.charges.filter(c => c.fuse <= 0);
    g.charges = g.charges.filter(c => c.fuse > 0);
    for (const c of due) detonate(c.x, c.y, c.rock && !c.rock.gone ? c.rock : null, c.from);
    mineFx(dt);
    oreStep(dt);
    scanStep(dt);
    runStep();
    eventStep(dt);
    for (const rock of g.rocks) if (rock.meteor && (rock.meteor -= dt) <= 0 && !onScreen(rock.x, rock.y, 200)) remove(rock);
    rockCollisions(dt);
    for (const rock of g.rocks) if (rock.nest && !rock.woke) {
      const close = flying.some(c => c.hull > 0 && Math.hypot(c.x - rock.x, c.y - rock.y) < rock.r + 240) || g.lastBite && Math.hypot(g.lastBite.x - rock.x, g.lastBite.y - rock.y) < rock.r + 420;
      if (close) wake(rock);
    }
    g.lastBite = null;
    visibilityStep(dt);
    raidStep();
  }
  // What every pilot's screen runs on rock: blast waves, dust, broken-off chunks.
  function mineFx(dt) {
    if (g.waves) g.waves = g.waves.filter(w => (w.t += dt) < WAVE_TIME);
    if (g.clouds) { for (const c of g.clouds) { c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= 1 - dt * .9; c.vy *= 1 - dt * .9; c.r += c.grow * dt; c.grow *= 1 - dt * .25; c.life -= dt; } g.clouds = g.clouds.filter(c => c.life > 0); }
    for (const f of g.frags) { f.x += f.vx * dt; f.y += f.vy * dt; f.a += f.va * dt; f.vx *= 1 - dt * .8; f.vy *= 1 - dt * .8; f.life -= dt; }
    g.frags = g.frags.filter(f => f.life > 0);
  }
  // Loose ore drifts until a ship's tractor field pulls it into the hold: the nearest ship with room takes it. In an
  // online room a wingman's pickups are passed on to their own screen.
  function oreStep(dt) {
    const p = g.player, takers = pilots().filter(c => c.hull > 0);
    g.ore = g.ore.filter(o => {
      o.t += dt;
      // Ore an event scattered does not hang about for ever.
      if (o.life != null && (o.life -= dt) <= 0) return false;
      let c = null, d = Infinity;
      for (const q of takers) { const e = Math.hypot(q.x - o.x, q.y - o.y); if (e < d) { d = e; c = q; } }
      const reach = c ? c.L * .9 + 160 : 0, mouth = c ? Math.min(c.L, hitWidth(c)) * .5 + 8 : 0, takes = c && (c !== p || holdTakes(o.mineral));
      if (takes && d < reach && o.t > .35) {
        const dx = c.x - o.x, dy = c.y - o.y, k = d || 1, pull = (900 * (1 - d / reach) + 220) * (1 + (c === p && g.bonus?.tractorSpeed || 0));
        o.vx += dx / k * pull * dt; o.vy += dy / k * pull * dt; o.vx *= 1 - dt * 2; o.vy *= 1 - dt * 2;
      } else { o.vx *= 1 - dt * .6; o.vy *= 1 - dt * .6; }
      o.x += o.vx * dt; o.y += o.vy * dt;
      if (takes && d < mouth && o.t > .35) {
        if (c === p) creditOre(o.mineral, o.color);
        else { g.net?.ev.push(['o', c.nid, o.mineral]); float(c.x, c.y - c.L * .45, 1, o.color); }
        return false;
      }
      return true;
    });
  }
  function creditOre(mineral, color, bonus) {
    const p = g.player;
    if (!holdTakes(mineral)) return;
    g.haul[mineral] = (g.haul[mineral] || 0) + 1;
    const h=g.mining.hold,id=mineralKey(mineral);
    h.bag[id]=(h.bag[id]||0)+1;
    h.used=Frontier.logistics.cells(h.bag);h.units++;
    if(!h.told&&holdFull()){
      h.told=true;
      say('No stack space left for this band. Jump out to unload.');
    }
    float(p.x, p.y - p.L * .45, 1, color || MINERAL_TINT[mineral] || '#ffd27a');
    if (bonus) return;
    g.comms?.say('ore', { material: mineral });
    const earned=Extraction.pickupBonus(h,id);
    for(let i=0;i<earned&&holdTakes(mineral);i++){
      creditOre(mineral,color,true);
      h.skillBonus=(h.skillBonus||0)+1;
    }
    // An explorer aboard spots the richer seams: now and then a second unit comes with the first.
    if (g.bonus?.ore && Math.random() < g.bonus.ore) creditOre(mineral, color, true);
    if (g.autoMine) { if (g.t - (g.oreTick || 0) > .06) { g.oreTick = g.t; Sound.play('orePickup', { own: true, k: 1 }); } return; }
    const r = runStats(), k = r.combo = g.t - r.comboT < COMBO_WINDOW ? r.combo + 1 : 1, mult = comboMult(k);
    r.comboT = g.t; r.best = Math.max(r.best, k);
    if (mult > r.mult) { say('Combo ' + k + ': ×' + mult + ' ore!'); Sound.play('comboTier', { own: true, k: 0 }); }
    r.mult = mult;
    // The pickup chime climbs musically as the combo grows.
    if (g.t - (g.oreTick || 0) > .055) { g.oreTick = g.t; Sound.play('orePickup', { own: true, k }); }
    r.bonusAcc += mult - 1;
    while (r.bonusAcc >= 1-1e-10 && holdTakes(mineral)) { r.bonusAcc -= 1; r.bonus++; creditOre(mineral, color, true); }
  }
  // ---------- The run: combo, goals, geodes ----------
  // Ore pulled in within COMBO_WINDOW of the last keeps the combo going, and a long combo pays bonus ore. Each run
  // sets three small goals that pay a few units of the ring's main mineral. Now and then a glowing geode turns up.
  const COMBO_WINDOW = 2.5, COMBO_TIERS = [[50, 1.5], [25, 1.25], [10, 1.1]], GOAL_BONUS = 3, GEODE_ODDS = .01;
  const GLOW_STOPS = [[0, '66'], [.45, '30'], [1, '00']], BEST_KEY = 'frontier-mining-best';
  const comboMult = n => (COMBO_TIERS.find(([at]) => n >= at) || [0, 1])[1];
  const mineralPrice = mineral => globalThis.FrontierPorts?.goods.find(item => item.name === mineral)?.base || 0;
  const mainMineral = () => [...(g.mining.bands || [])].sort((a, b) => b.concentration - a.concentration)[0]?.mineral;
  function runStats() {
    if (g.run) return g.run;
    const r = g.run = { t0: g.t, combo: 0, comboT: -9, best: 0, mult: 1, bonus: 0, bonusAcc: 0, blast: 0, chain: 0, chainT: -9, bestChain: 0, geodes: 0, scans: 0 };
    const top = mainMineral(), seismic = !guest() && g.player.weapons.some(w => w.gun.seismic);
    r.goals = [...(top ? [{ text: 'Mine 20 ' + top, need: 20, of: () => g.haul[top] || 0 }] : []),
      { text: 'Reach combo 15', need: 15, of: () => r.best },
      seismic ? { text: 'Blast 3 rocks at once', need: 3, of: () => r.blast } : { text: 'Scan 4 and collect ore', need: 4, of: () => g.mining.hold.units ? r.scans : Math.min(3,r.scans) }];
    return r;
  }
  function runStep() {
    if (g.ended || g.mining.showcase) return;
    const r = runStats();
    if (r.combo && g.t - r.comboT >= COMBO_WINDOW) { r.combo = 0; r.mult = 1; }
    for (const goal of r.goals) {
      if (goal.done || goal.of() < goal.need) continue;
      goal.done = true;
      const top = mainMineral();
      goal.paid=0;
      while(top&&goal.paid<GOAL_BONUS&&holdTakes(top)){
        creditOre(top,null,true);
        goal.paid++;
      }
      say('Goal done: ' + goal.text + (goal.paid ? '. +' + goal.paid + ' ' + top + '.' : '.'));
      Sound.play('comboTier', { own: true, k: 1 });
    }
    for (const rock of g.rocks) if (rock.geode && !rock.seen && onScreen(rock.x, rock.y, -40)) {
      rock.seen = true;
      if (g.t - (g.geodeSaid ?? -9) > 8) { g.geodeSaid = g.t; say('A geode is glowing nearby: rich ' + rock.minerals[0].mineral + '!'); Sound.play('scanLock', { own: true, k: 2 }); }
    }
  }
  // ---------- Auto mining ----------
  // The ship picks the nearest rock worth working, scans it, stands off at gun range and fires in slow bursts. Loose
  // ore just out of the tractor's reach is fetched first. Any flight key, a mouse button, a full hold, an event or a
  // hostile hands the controls back.
  const AUTO_CRUISE = 90, AUTO_BURST = 1.4, AUTO_REST = 1.1;
  function toggleAutoMine(on = !g.autoMine, why) {
    if (on && (!g.mining || g.mining.showcase || g.ended || g.player.hull <= 0 || g.gunner != null)) return;
    if (on && !g.player.weapons.some(w => !w.gun.missile && !w.gun.seismic)) { say('Auto mining needs a mining tool or gun fitted.'); return; }
    if (on && holdFull()) { say('Freight hold full. Jump out to unload.'); return; }
    if (!on && !g.autoMine) return;
    g.autoMine = on ? { rock: null, t: 0, fire: false, scan: false } : null;
    say(on ? 'Auto mining: the ship works rock slowly on its own. Any flight key takes back control.' : why || 'Auto mining off.');
    syncButtons();
  }
  function autoMineStep(dt) {
    const a = g.autoMine, p = g.player, i = p.input;
    if (g.ended || p.hull <= 0) { g.autoMine = null; syncButtons(); return; }
    if (i.thrust || i.turn || i.strafe || i.brake || i.boost || g.pointer.down || g.pointer.down2) { toggleAutoMine(false, 'Auto mining off: you have the controls.'); return; }
    if (holdFull()) { toggleAutoMine(false, 'Hold full: auto mining off. Jump out to unload.'); return; }
    if (g.hostiles.some(h => live(h) && Math.hypot(h.x - p.x, h.y - p.y) < 1600)) { toggleAutoMine(false, 'Contact! Auto mining off.'); return; }
    const guns = p.weapons.filter(w => !w.gun.missile && !w.gun.seismic), range = clamp(Math.min(...guns.map(w => w.gun.range)), 60, 700);
    const reach = p.L * .9 + 160;
    let goal = null, stand = 0;
    // Loose ore the tractor cannot reach from here comes first.
    let near = null, nd = 700;
    for (const o of g.ore) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d > reach * .8 && d < nd && holdTakes(o.mineral)) { nd = d; near = o; } }
    const bad = r => !r || r.gone || r.meteor || (r.scanned && !r.minerals.some(m=>holdTakes(m.mineral))) || Math.hypot(r.vx, r.vy) > 60;
    if (bad(a.rock) || !g.rocks.includes(a.rock)) {
      a.rock = null; let best = Infinity;
      for (const r of g.rocks) {
        if (bad(r)) continue;
        const score = Math.hypot(r.x - p.x, r.y - p.y) - r.r - (r.scanned ? 200 + r.richness * 1200 : 0) - (r.geode ? 900 : 0);
        if (score < best && score < 3000) { best = score; a.rock = r; }
      }
    }
    const r = a.rock;
    if (near && !(r && Math.hypot(r.x - p.x, r.y - p.y) - r.r < range)) { goal = near; stand = 0; }
    else if (r) { goal = r; stand = r.r + range * .55; }
    a.fire = false; a.scan = false;
    if (!goal) { p.input = { thrust: 0, strafe: 0, turn: 0, boost: false, brake: Math.hypot(p.vx, p.vy) > 10 }; return; }
    const dx = goal.x - p.x, dy = goal.y - p.y, d = Math.hypot(dx, dy), off = wrap(Math.atan2(dy, dx) - p.a), sp = Math.hypot(p.vx, p.vy);
    const input = { thrust: 0, strafe: 0, turn: Math.abs(off) > .1 ? Math.sign(off) : 0, boost: false, brake: false };
    if (d > stand + 60 && Math.abs(off) < .5 && sp < AUTO_CRUISE) input.thrust = 1;
    else if (d < stand - 70 && sp < AUTO_CRUISE * .5) input.thrust = -1;
    else if (sp > (d > stand + 60 ? AUTO_CRUISE * 1.3 : 20)) input.brake = true;
    p.input = input;
    if (goal === r) {
      g.aim = { x: r.x, y: r.y };
      const gap = d - r.r;
      if (!r.scanned) a.scan = gap < reachOf(SCAN_RANGE);
      // Slow and steady: bursts with rests between them.
      else { a.t += dt; a.fire = gap < range + r.r * .4 && a.t % (AUTO_BURST + AUTO_REST) < AUTO_BURST; }
    }
  }
  // ---------- Ring events ----------
  // Now and then something passes through the field: a meteor shower to dodge or shoot, an ore comet shedding loose
  // ore, or a derelict with a cargo lock to cut open. They are rare: the first comes after a few minutes at the
  // earliest, and minutes pass between them.
  const EVENT_FIRST = [150, 300], EVENT_GAP = [240, 420], DERELICT_CUT = 3;
  function bandMineral() {
    const bands = g.mining.bands || [], total = bands.reduce((s, b) => s + b.concentration, 0);
    let roll = Math.random() * total;
    return (bands.find(b => (roll -= b.concentration) < 0) || bands[0])?.mineral;
  }
  function looseOre(x, y, vx, vy, mineral, life) {
    if (!mineral) return;
    g.ore.push({ x: x + rand(-8, 8), y: y + rand(-8, 8), vx, vy, mineral, color: MINERAL_TINT[mineral] || '#ffd27a', t: 0, life });
  }
  function eventStep(dt) {
    const m = g.mining, p = g.player;
    if (m.showcase || g.ended || !(m.bands || []).length) return;
    m.nextEvent ??= g.t + rand(...EVENT_FIRST);
    if (!g.event && g.t >= m.nextEvent) {
      if (g.hostiles.some(live)) m.nextEvent = g.t + 20;
      else startEvent();
    }
    const e = g.event;
    if (!e) return;
    e.t += dt;
    const done = () => { g.event = null; m.nextEvent = g.t + rand(...EVENT_GAP); };
    if (e.kind === 'meteors') {
      if (e.t > 3 && e.t < 15 && (e.spawn -= dt) <= 0) {
        e.spawn = rand(.25, .45);
        // Now and then two meteors on crossing courses, timed to meet near the pilot and bounce apart.
        if (Math.random() < .3) {
          const px0 = p.x + rand(-350, 350), py0 = p.y + rand(-250, 250), T = rand(3, 4.5), spread = rand(.3, .55);
          for (const s of [-1, 1]) {
            const a = e.dir + s * spread, v = rand(330, 430), size = rand(10, 18) * (m.def?.size || 1);
            const rock = makeRock(px0 - Math.cos(a) * v * T, py0 - Math.sin(a) * v * T, size, m.material, m.bands);
            Object.assign(rock, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, va: rand(-1.5, 1.5), meteor: 9 });
            g.rocks.push(rock);
          }
        }
        const a = e.dir + rand(-.3, .3), side = rand(-1000, 1000), v = rand(330, 470), size = rand(9, 20) * (m.def?.size || 1);
        const rock = makeRock(p.x - Math.cos(e.dir) * 1500 - Math.sin(e.dir) * side, p.y - Math.sin(e.dir) * 1500 + Math.cos(e.dir) * side, size, m.material, m.bands);
        Object.assign(rock, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, va: rand(-1.5, 1.5), meteor: 9 });
        g.rocks.push(rock);
      }
      if (e.t > 26) done();
    } else if (e.kind === 'comet') {
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (e.t < 26 && (e.shed -= dt) <= 0) { e.shed = .25; looseOre(e.x, e.y, e.vx * .15 + rand(-30, 30), e.vy * .15 + rand(-30, 30), bandMineral(), 45); }
      if (e.t > 30) done();
    } else if (e.kind === 'derelict') {
      const c = e.craft;
      c.x += c.vx * dt; c.y += c.vy * dt; c.a = wrap(c.a + c.va * dt);
      const close = Math.hypot(c.x - p.x, c.y - p.y) < c.L * .6 + 170;
      if (!e.looted) {
        if (close && g.keys.has(g.binds.scan)) {
          e.cut += dt;
          if ((e.tick -= dt) <= 0) { e.tick = .18; spark(c.x, c.y, '#ffcf7a', 3); Sound.play('sizzle', { x: c.x, y: c.y, k: .5 }); }
          if (e.cut >= DERELICT_CUT) {
            e.looted = true; e.lootT = e.t;
            const n = 16 + Math.floor(Math.random() * 9);
            for (let i = 0; i < n; i++) { const a = rand(0, TAU), v = rand(40, 130); looseOre(c.x, c.y, c.vx + Math.cos(a) * v, c.vy + Math.sin(a) * v, bandMineral(), 60); }
            dustCloud(c.x, c.y, .35); boom(c.x, c.y, .5);
            say('Cargo lock cut: the hold spills ' + n + ' units of ore!'); Sound.play('comboTier', { own: true, k: 1 });
          }
        } else e.cut = Math.max(0, e.cut - dt * .5);
      }
      if (Math.hypot(c.x - p.x, c.y - p.y) > 4200 || (e.looted && e.t - e.lootT > 40)) done();
    }
  }
  // Everything adrift collides: rock on rock, meteor on rock, meteor on meteor. Contact is chunk against chunk, so lumpy
  // rocks touch where their rock is, and they bounce apart by their masses. The host (or a solo pilot) runs it; guests
  // get the result with the rock updates.
  const ROCK_CELL = 400;
  function rockMass(r) { return Math.max(30, r.area || r.r * r.r) * (r.density || 1); }
  function rockContact(a, b) {
    const ca = Math.cos(a.a), sa = Math.sin(a.a), cb = Math.cos(b.a), sb = Math.sin(b.a);
    let best = null, sx = 0, sy = 0;
    for (const q of b.chunks) {
      const qr = chunkR(q), wx = b.x + q.x * cb - q.y * sb, wy = b.y + q.x * sb + q.y * cb, ex = wx - a.x, ey = wy - a.y;
      if (ex * ex + ey * ey > (a.r + qr) ** 2) continue;
      const lx = ex * ca + ey * sa, ly = -ex * sa + ey * ca;
      for (const p of a.chunks) {
        const dx = lx - p.x, dy = ly - p.y, rr = (chunkR(p) + qr) * .82, d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || .01, pen = rr - d;
        sx += dx / d * pen; sy += dy / d * pen;
        if (!best || pen > best.pen) best = { pen, ux: dx / d, uy: dy / d, px: p.x + dx / d * chunkR(p) * .82, py: p.y + dy / d * chunkR(p) * .82 };
      }
    }
    if (!best) return null;
    // One deep pair alone can point anywhere once lumpy rocks interlock, so push along the sum of every overlap. When
    // that cancels out or points back into the other rock, part them along the line between their centres.
    const s = Math.hypot(sx, sy);
    let nx = s ? (sx * ca - sy * sa) / s : 0, ny = s ? (sx * sa + sy * ca) / s : 0;
    const bx = b.x - a.x, by = b.y - a.y, bd = Math.hypot(bx, by);
    if (s < best.pen * .35 || nx * bx + ny * by < 0) { nx = bd ? bx / bd : 1; ny = bd ? by / bd : 0; }
    return { pen: best.pen, nx, ny, cx: a.x + best.px * ca - best.py * sa, cy: a.y + best.px * sa + best.py * ca };
  }
  function rockCollisions(dt) {
    if (guest()) return;
    const ships = pilots(), grid = new Map(), list = [];
    for (const r of g.rocks) {
      if (r.gone || r.slot || !r.chunks.length || !ships.some(c => Math.abs(r.x - c.x) < 2200 && Math.abs(r.y - c.y) < 2200)) continue;
      const k = Math.floor(r.x / ROCK_CELL) + ',' + Math.floor(r.y / ROCK_CELL);
      (grid.get(k) || grid.set(k, []).get(k)).push(r); r.cidx = list.length; list.push(r);
    }
    for (const r of list) { r.stuckWas = r.stuck; r.stuck = null; }
    for (const a of list) {
      const gx = Math.floor(a.x / ROCK_CELL), gy = Math.floor(a.y / ROCK_CELL);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (const b of grid.get((gx + ox) + ',' + (gy + oy)) || []) {
        if (b.cidx <= a.cidx || a.gone || b.gone) continue;
        // Pieces of one break start out interlocked: let them drift apart before they can collide.
        if (a.kin && a.kin === b.kin && g.t < a.kinT) continue;
        const dx = b.x - a.x, dy = b.y - a.y, reach = a.r + b.r;
        if (Math.abs(dx) > reach || Math.abs(dy) > reach || dx * dx + dy * dy > reach * reach) continue;
        const c = a.chunks.length <= b.chunks.length ? rockContact(b, a) : rockContact(a, b);
        if (!c) continue;
        // rockContact(x, y) points from x to y; make the normal point from a to b.
        if (a.chunks.length <= b.chunks.length) { c.nx = -c.nx; c.ny = -c.ny; }
        // Rocks still overlapping after a moment are wedged: part them along the line between their centres.
        c.stuck = (a.stuckWas?.get(b) || b.stuckWas?.get(a) || 0) + dt;
        (a.stuck ||= new Map()).set(b, c.stuck);
        if (c.stuck > .4) {
          const bx = b.x - a.x, by = b.y - a.y, bd = Math.hypot(bx, by);
          c.nx = bd ? bx / bd : 1; c.ny = bd ? by / bd : 0;
        }
        bounceRocks(a, b, c, dt);
      }
    }
  }
  function bounceRocks(a, b, c, dt) {
    const ia = 1 / rockMass(a), ib = 1 / rockMass(b), share = ia + ib, { nx, ny } = c;
    // Ease overlapping rock apart rather than snapping it; wedged rock is pushed harder and stops turning into the other.
    const wedged = c.stuck > .4, corr = Math.min(c.pen, (wedged ? 160 : 60) * dt + c.pen * (wedged ? .4 : .25));
    if (wedged) for (const r of [a, b]) r.va *= Math.max(0, 1 - dt * 4);
    a.x -= nx * corr * ia / share; a.y -= ny * corr * ia / share; b.x += nx * corr * ib / share; b.y += ny * corr * ib / share;
    const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vn >= 0) return;
    const meteor = a.meteor || b.meteor, e = a.meteor && b.meteor ? .85 : meteor ? .6 : .45, j = -(1 + e) * vn / share;
    a.vx -= j * nx * ia; a.vy -= j * ny * ia; b.vx += j * nx * ib; b.vy += j * ny * ib;
    // An off-centre knock sets them turning.
    const spin = (r, k, sign) => { if (wedged) return; const rx = c.cx - r.x, ry = c.cy - r.y; r.va = clamp(r.va + sign * (rx * ny - ry * nx) * j * k / (r.r * r.r * .5 + 1), -1.4, 1.4); };
    spin(a, ia, -1); spin(b, ib, 1);
    const hit = -vn;
    if (meteor && hit > 120) {
      const m = a.meteor ? a : b, o = m === a ? b : a;
      if (!o.meteor) biteRock(o, c.cx, c.cy, hit * .3, { vx: m.vx, vy: m.vy });
      m.meteor = Math.max(m.meteor, 5);
      if (!o.meteor && (m.knocks = (m.knocks || 0) + 1) >= 3) crumble(m, .35);
    }
    if (a.meteor && b.meteor) g.meteorBounces = (g.meteorBounces || 0) + 1;
    g.rockKnocks = (g.rockKnocks || 0) + 1;
    if (hit > 30 && onScreen(c.cx, c.cy, 120)) {
      if (hit > 60 && (g.clouds?.length || 0) < (g.lowFx ? 60 : 160)) dustCloud(c.cx, c.cy, clamp(hit / 600, .05, .25));
      if (hit > 140) spark(c.cx, c.cy, meteor ? '#ffe2b0' : '#e8dccb', meteor ? 10 : 5, (a.vx + b.vx) * .1, (a.vy + b.vy) * .1);
      if (g.t - (g.knockT || 0) > .07) { g.knockT = g.t; Sound.play('rockKnock', { x: c.cx, y: c.cy, k: clamp(hit / (meteor ? 220 : 320), .25, 1.5) }); if (hit > 200) g.shake = Math.max(g.shake, .15); }
    }
  }
  function startEvent() {
    const p = g.player, kinds = ['meteors', 'comet', ...(g.net ? [] : ['derelict'])].filter(k => k !== g.mining.lastEvent);
    const kind = kinds[Math.floor(Math.random() * kinds.length)], dir = rand(0, TAU), side = rand(-350, 350);
    g.mining.lastEvent = kind;
    if (g.autoMine) toggleAutoMine(false, 'Something is coming: auto mining off.');
    if (kind === 'meteors') { g.event = { kind, t: 0, dir, spawn: 0 }; say('Meteor shower incoming! Dodge them or shoot them for ore.'); Sound.tone(300, 900, .5, 'sawtooth', .05); }
    if (kind === 'comet') {
      g.event = { kind, t: 0, x: p.x - Math.cos(dir) * 1700 - Math.sin(dir) * side, y: p.y - Math.sin(dir) * 1700 + Math.cos(dir) * side, vx: Math.cos(dir) * 150, vy: Math.sin(dir) * 150, shed: 0 };
      say('An ore comet is crossing the ring: chase its tail!'); Sound.tone(700, 1400, .6, 'sine', .05);
    }
    if (kind === 'derelict') {
      const craft = enemyCraft('Pirate', pickClass('Pirate', g.options.state, true, 'derelict'));
      Object.assign(craft, { x: p.x + Math.cos(dir) * 1300, y: p.y + Math.sin(dir) * 1300, a: rand(0, TAU), va: rand(-.08, .08), vx: -Math.cos(dir + rand(-.4, .4)) * 30, vy: -Math.sin(dir + rand(-.4, .4)) * 30,
        input: { thrust: 0, strafe: 0, turn: 0 }, derelict: true, shield: null });
      g.event = { kind, t: 0, craft, cut: 0, tick: 0, looted: false };
      say('A derelict is drifting through. Fly up close and hold ' + keyLabel(g.binds.scan) + ' to cut open its cargo lock.'); Sound.tone(220, 330, .6, 'triangle', .05);
    }
  }
  // A fault reads as a deep jagged tectonic fissure with branching stress cracks and a subtle pulsing mineral core seam.
  function drawFissure(ctx, rock, px) {
    const on = rock.chunks.filter(c => c.seam != null);
    if (!on.length) return;
    const a = on[0].seam, dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
    const ts = on.map(c => c.x * dx + c.y * dy), off = on.reduce((s, c) => s + c.x * nx + c.y * ny, 0) / on.length;
    const R = on.reduce((s, c) => s + chunkR(c), 0) / on.length, t0 = Math.min(...ts) - R * .82, t1 = Math.max(...ts) + R * .82;
    const steps = Math.max(5, Math.round((t1 - t0) / (R * .34))), pts = [];
    for (let i = 0; i <= steps; i++) {
      const s = t0 + (t1 - t0) * i / steps, j = (i && i < steps ? Math.sin(i * 7.31 + a * 13.7) * .65 + Math.cos(i * 15.1 + a * 5.3) * .35 : 0) * R * .22;
      pts.push([dx * s + nx * (off + j), dy * s + ny * (off + j)]);
    }
    const path = (ox, oy) => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x + ox, y + oy) : ctx.moveTo(x + ox, y + oy)); };
    const seamCol = rock.material === 'Icy' ? '#7ce8ff' : '#ffbf5e';
    const pulse = .55 + .45 * Math.sin(g.t * 3.4 + rock.seed * 19);
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // Outer crushed rock collar
    ctx.globalAlpha = .34; ctx.strokeStyle = '#090604'; ctx.lineWidth = 5.2 * px; path(0, 0); ctx.stroke();
    // Deep abyssal split
    ctx.globalAlpha = .78; ctx.strokeStyle = '#120b06'; ctx.lineWidth = 2.6 * px; path(0, 0); ctx.stroke();
    // Branching micro-stress cracks radiating off the main fault
    ctx.globalAlpha = .42; ctx.strokeStyle = '#120b06'; ctx.lineWidth = 1.1 * px;
    for (let i = 1; i < pts.length - 1; i += 2) {
      const side = (i & 2) ? 1 : -1, [bx, by] = pts[i];
      const len = R * (.22 + .18 * Math.abs(Math.sin(i * 4.7 + a)));
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + (nx * side * .75 + dx * .35) * len, by + (ny * side * .75 + dy * .35) * len);
      ctx.stroke();
    }
    // Sunlit beveled rock lip along one side of the chasm
    ctx.globalAlpha = .24; ctx.strokeStyle = '#fff0d2'; ctx.lineWidth = 1.0 * px; path(nx * 1.5 * px, ny * 1.5 * px); ctx.stroke();
    // Subtle glowing mineral vein inside the fault line so players immediately spot weak fault seams
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .22 * pulse; ctx.strokeStyle = seamCol; ctx.lineWidth = 3.2 * px; path(0, 0); ctx.stroke();
    ctx.globalAlpha = .58 * pulse; ctx.strokeStyle = '#fff5dc'; ctx.lineWidth = .85 * px; path(0, 0); ctx.stroke();
    ctx.restore();
  }
  // ---------- Fault lines ----------
  // A scan can show a fault running through the rock. Its chunks are weak; cut all of them and the rock splits
  // clean along it and gives up a pocket of ore.
  function faultLine(rock) {
    const a = rand(0, TAU), nx = -Math.sin(a), ny = Math.cos(a), off = rand(-.25, .25) * rock.r;
    const cr = rock.chunks.reduce((s, c) => s + c.r, 0) / rock.chunks.length;
    const on = rock.chunks.filter(c => Math.abs(c.x * nx + c.y * ny - off) < cr * .6);
    if (on.length < 3 || on.length > rock.chunks.length * .5) return;
    rock.seam = { n: on.length, done: false };
    for (const c of on) { c.seam = a; c.hp *= .35; c.hp0 = c.hp; }
  }
  // The pieces of a rock share its fault: once none of them has a fault chunk left, it has split clean.
  function seamCheck(rock, ch) {
    const seam = rock.seam;
    if (!seam || seam.done || g.rocks.some(r => r.seam === seam && !r.gone && r.chunks.some(c => c.seam != null))) return;
    cleanSplit(rock, ch);
  }
  function cleanSplit(rock, ch) {
    rock.seam.done = true;
    const w = worldOf(rock, ch), n = Math.min(20, 4 + rock.seam.n * 2);
    for (let i = 0; i < n; i++) {
      let roll = Math.random();
      const m = rock.minerals.find(v => (roll -= v.share) < 0) || rock.minerals[0], a = rand(0, TAU), v = rand(30, 90);
      looseOre(w.x, w.y, rock.vx + Math.cos(a) * v, rock.vy + Math.sin(a) * v, m.mineral);
    }
    say('Clean split along the fault line! +' + n + ' ore.');
    Sound.play('faultSplit', { x: w.x, y: w.y });
    if (!g.autoMine) { const r = runStats(); r.combo += 5; r.comboT = g.t; r.best = Math.max(r.best, r.combo); }
  }
  function mineOrders() {
    const st = g.options.state, Ports = globalThis.FrontierPorts;
    let list = (st?.oreOrders || []).map(o => ({ ...o, have: (Ports?.oreHeld(st, o) || 0) + (g.haul[o.mineral] || 0) }));
    if (!list.length && g.practice && !g.mining.showcase) {
      const mineral = mainMineral() || 'Olivine', item = Ports?.goods.find(x => x.name === mineral);
      list = [{ mineral, units: 200, reward: Math.round(200 * (item?.base || 12) * 1.8), siteName: 'Sample station', have: g.haul[mineral] || 0, example: true }];
    }
    return list;
  }
  function runSummary() {
    const r = g.run, units = Object.values(g.haul).reduce((s, n) => s + n, 0), worth = Math.round(Object.entries(g.haul).reduce((s, [m, n]) => s + mineralPrice(m) * n, 0));
    const secs = Math.max(0, Math.round(g.t - r.t0)), time = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
    let best = {};
    try { best = JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch {}
    const record = (key, value) => { const beat = value > (best[key] || 0) && value > 0; if (beat) best[key] = value; return beat ? ' · <strong>new best</strong>' : ''; };
    const rows = [['Time', time], ['Ore', units + ' units' + (worth ? ' · about ' + worth + ' Mr' : '') + record('worth', worth)],
      ...(g.mining.hold.skillBonus ? [['Mining perks','+'+g.mining.hold.skillBonus+' t included']] : []),
      ['Best combo', r.best + (r.bonus ? ' · +' + r.bonus + ' bonus ore' : '') + record('combo', r.best)],
      ...(r.blast ? [['Biggest blast', r.blast + (r.blast === 1 ? ' rock' : ' rocks') + (r.bestChain > 1 ? ' · chain ×' + r.bestChain : '')]] : []),
      ...(r.geodes ? [['Geodes cracked', String(r.geodes)]] : []),
      ['Goals', r.goals.filter(x => x.done).length + '/' + r.goals.length]];
    try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch {}
    return '<dl class="sc-run" style="display:grid;grid-template-columns:auto 1fr;gap:4px 18px;margin:10px 0 16px;text-align:left">' +
      rows.map(([k, v]) => '<dt style="color:#9aa8bd">' + k + '</dt><dd style="margin:0">' + v + '</dd>').join('') + '</dl>';
  }
  // The reticle's rock, the scanner and the Prospector: each pilot's own.
  function scanStep(dt) {
    const p = g.player, b = g.binds;
    // The rock nearest the reticle is the one auto weapons work and the scanner reads.
    let lock = null, near = 70 / (g.cam?.scale || 1);
    for (const rock of g.rocks) {
      const d = Math.hypot(rock.x - g.aim.x, rock.y - g.aim.y) - rock.r;
      if (d < near) { near = d; lock = rock; }
    }
    g.lock = lock;
    if ((g.keys.has(b.scan) || g.autoMine?.scan) && !g.ended) {
      const rock = g.lock, d = rock ? Math.hypot(rock.x - p.x, rock.y - p.y) - rock.r : Infinity;
      if (!rock) { if (!g.scanHint) { g.scanHint = true; say('Point the reticle at a rock to scan it.'); } g.scan = null; }
      else if (rock.scanned) { if (g.scan?.rock !== rock) say(describe(rock)); g.scan = { rock, t: SCAN_TIME, done: true }; }
      else if (d > reachOf(SCAN_RANGE)) { if (g.scan?.rock !== rock || !g.scan.far) say('Too far to scan. Close to within ' + reachOf(SCAN_RANGE) + ' m.'); g.scan = { rock, t: 0, far: true }; }
      else {
        if (g.scan?.rock !== rock || g.scan.far || g.scan.done) g.scan = { rock, t: 0 };
        if ((g.scan.t += dt * (p.utilityFactor ?? 1) * (1 + (g.bonus?.scan || 0))) >= SCAN_TIME) { reveal(rock); g.scan.done = true; runStats().scans++; }
      }
    } else { g.scan = null; g.scanHint = false; }
    // The Prospector pings on its own and reads every rock the wave passes.
    if (p.prospector && p.hull > 0) {
      g.pulseCd = (g.pulseCd ?? .6) - dt * (p.utilityFactor ?? 1);
      if (g.pulseCd <= 0) { g.pulseCd = 6.5; g.pulses.push({ x: p.x, y: p.y, r: 0, found: 0, ore: 0 }); Sound.play('prospectorPing', { own: true }); }
    }
    for (const q of g.pulses) {
      q.r += 420 * dt;
      for (const rock of g.rocks) if (!rock.scanned && Math.hypot(rock.x - q.x, rock.y - q.y) - rock.r < q.r && q.r < reachOf(PROSPECTOR_RANGE)) {
        reveal(rock, true); q.found++; runStats().scans++;
        if (rock.minerals.length) { q.ore++; q.material ||= rock.minerals[0].mineral; }
      }
      if (q.r >= reachOf(PROSPECTOR_RANGE) && !q.told && q.found) {
        q.told = true;
        if (q.ore) say('Prospector: ' + q.found + (q.found === 1 ? ' rock' : ' rocks') + ' read, ' + q.ore + ' carrying ore.');
        g.comms?.say('rockScan', q.material ? { material: q.material } : undefined);
      }
    }
    g.pulses = g.pulses.filter(q => q.r < reachOf(PROSPECTOR_RANGE) + 200);
  }
  // A guest's rock: the host's copy moves it and wears it down; here it drifts on between updates and bumps our ship.
  function guestMine(dt) {
    const p = g.player;
    for (const rock of g.rocks) {
      rock.x += rock.vx * dt; rock.y += rock.vy * dt; rock.a += rock.va * dt;
      rock.flash = Math.max(0, rock.flash - dt * 4);
      for (const ch of rock.chunks) if (ch.flash > 0) ch.flash = Math.max(0, ch.flash - dt * 5);
      if (p.hull > 0 && Math.abs(p.x - rock.x) < rock.r + 300 && Math.abs(p.y - rock.y) < rock.r + 300) bump(p, rock);
    }
    for (const c of g.charges) c.fuse -= dt;
    mineFx(dt);
    for (const o of g.ore) { o.x += o.vx * dt; o.y += o.vy * dt; }
    if (g.comet) { g.comet.x += g.comet.vx * dt; g.comet.y += g.comet.vy * dt; }
    scanStep(dt);
    runStep();
  }
  const RAID_WARNING = 15, RAID_POWER = .65;
  // A tactician picks up the drive flares sooner.
  const raidWarning = () => RAID_WARNING * (1 + (g.bonus?.stealthDetect || 0));
  // ---------- Visibility ----------
  // Guns and blasts show on long-range scan. The meter climbs while the ship fires and with every charge that goes
  // off, and slowly drains in quiet. Past 80% each second carries a chance that pirates notice; at 100% they are
  // coming, within a few minutes. Below 80% nobody comes.
  const VIS = { fire: .015, missile: .02, blast: .12, drain: .008, alert: .8 };
  function noise(amount) {
    const m = g.mining;
    if (!m || g.ended || !m.pirates) return;
    m.vis = clamp(m.vis + amount * (g.hush || 1), 0, 1);
    m.loudT = g.t;
  }
  function scheduleRaid(at) {
    const m = g.mining;
    // A light miner draws one raider; a heavy ship sometimes draws a wingman too.
    const heavy = (globalThis.Frontier.modules.stats(g.options.state).mass || 40) >= 55, count = heavy && Math.random() < .3 ? 2 : 1;
    const classes = Array.from({ length: count }, (_, i) => i ? ENEMY_CLASSES.Pirate[0] : pickClass('Pirate', g.options.state, g.practice));
    // Load their art now, so they never arrive as blank shapes.
    for (const cls of classes) image(cls.src);
    m.raid = { at: Math.max(at, g.t + raidWarning() + 1), count, classes };
  }
  function visibilityStep(dt) {
    const m = g.mining;
    if (!m.pirates || g.ended) return;
    // Fire keeps the meter from draining for a moment, so steady work does not bleed it off between shots.
    if (g.t - (m.loudT ?? -9) > 1.5) m.vis = Math.max(0, m.vis - VIS.drain * dt);
    const raid = m.raid;
    // A raid that has come and gone clears the way for another, if the pilot keeps making noise.
    if (raid?.done && !g.hostiles.some(h => h.raider && h.hull > 0)) { m.raid = null; m.vis = Math.min(m.vis, .6); return; }
    if (raid && !raid.done) {
      // Hitting 100% with a raid already coming only brings it no later than a few minutes out.
      if (m.vis >= 1 && raid.at - g.t > 60 && !raid.warned) raid.at = g.t + rand(30, 60);
      return;
    }
    if (raid) return;
    if (m.vis >= 1) { scheduleRaid(g.t + rand(30, 60)); say('Visibility 100%: pirates have your position. Expect company within a minute.'); return; }
    if (m.vis < VIS.alert) return;
    // The system's pirate odds scale the risk: quiet home space is safer, pirate country much worse.
    const odds = m.pirates === 'always' ? 1 : Number(m.pirates) || 0, risk = clamp(odds / .15, .4, 2.5);
    const perSecond = risk * (.006 + .03 * (m.vis - VIS.alert) / (1 - VIS.alert));
    if (Math.random() < perSecond * dt) scheduleRaid(g.t + rand(25, 50));
  }
  // Pirates watch the rings for miners. A raid shows on long-range scan a few seconds out, then comes in from the dark.
  function raidStep() {
    const m = g.mining, raid = m.raid, p = g.player;
    if (!raid || raid.done || g.ended || p.hull <= 0) return;
    if (!raid.warned && g.t >= raid.at - raidWarning()) {
      raid.warned = true; raid.from = rand(0, TAU);
      say('Drive flare on long-range scan: ' + (raid.count > 1 ? 'pirates' : 'a pirate') + ' inbound. Jump out or get ready to fight.');
      for (let i = 0; i < 3; i++) setTimeout(() => g && !g.ended && Sound.tone(880, 620, .32, 'square', .07), i * 420);
    }
    // A klaxon blip every second while they close.
    if (raid.warned && g.t < raid.at && Math.floor(raid.at - g.t) !== raid.tick) { raid.tick = Math.floor(raid.at - g.t); Sound.tone(660, 660, .08, 'square', .035); }
    if (g.t < raid.at) return;
    raid.done = true; m.raiders = (m.raiders || 0) + raid.count;
    const state = g.options.state;
    raid.arrived = g.t;
    for (let i = 0; i < raid.count; i++) {
      const cls = raid.classes?.[i] || (i ? ENEMY_CLASSES.Pirate[0] : pickClass('Pirate', state, g.practice)), c = enemyCraft('Pirate', cls);
      // Raiders run light rigs built for picking off miners, not for a stand-up fight.
      for (const w of c.weapons) w.power *= RAID_POWER;
      c.raider = true;
      const a = raid.from + (i ? .35 : 0), d = 1500 + i * 220;
      Object.assign(c, { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, a: a + Math.PI, vx: -Math.cos(a) * 160, vy: -Math.sin(a) * 160 });
      g.hostiles.push(c);
    }
    say(g.hostiles.find(h => h.kind === 'Pirate')?.intro || 'Pirates inbound.');
  }

  const RUN_CAP=Extraction.runCap;
  const mineralKey=name=>'g'+(globalThis.FrontierPorts?.goods.find(item=>item.name===name)?.id??name);
  const mineralSpace=name=>Extraction.space(g.mining.hold,mineralKey(name),Frontier.logistics.stackSize);
  const holdTakes=name=>!g.mining?.hold||mineralSpace(name)>0;
  // A full grid can still have compatible stacks to top up.
  function holdFull(){
    const m=g.mining,h=m.hold;
    if(h.units>=RUN_CAP||h.used>h.room)return true;
    if(h.used<h.room)return false;
    return !m.bands.some(b=>holdTakes(b.mineral));
  }
  // ---------- Mineral icons ----------
  // A small glyph per mineral, shaped by its ring material and coloured like the ore: a six-sided crystal for ice,
  // a cut gem for rock, an ingot for metal and a cluster of grains for dust.
  // Icons that would look alike get colours of their own.
  const ICON_TINT = { 'Water ice': '#a9dcff', 'Ammonia ice': '#d4c4ff', 'Methane ice': '#bdf0d2', 'Iron–nickel alloy': '#8f949f', 'Platinum-group metals': '#f4f6ff' };
  const materialOf = mineral => Object.keys(ROCK).find(m => mineral in ROCK[m].minerals) || 'Rocky';
  function mineralIcon(ctx, x, y, s, mineral) {
    const col = ICON_TINT[mineral] || MINERAL_TINT[mineral] || '#ffd27a', dark = mix(col, '#000000', .55), lite = mix(col, '#ffffff', .55), mat = materialOf(mineral);
    ctx.save(); ctx.translate(x, y); ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(.8, s * .12); ctx.strokeStyle = dark;
    const poly = (pts, fill) => { ctx.beginPath(); pts.forEach(([a, b], i) => i ? ctx.lineTo(a * s, b * s) : ctx.moveTo(a * s, b * s)); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
    if (mat === 'Icy') {
      const hex = Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3 + Math.PI / 6) * .95, Math.sin(i * Math.PI / 3 + Math.PI / 6) * .95]);
      poly(hex, col); ctx.stroke();
      poly([[0, 0], hex[3], hex[4], hex[5]], lite);
      ctx.globalAlpha = .7; ctx.beginPath(); for (const [a, b] of hex) { ctx.moveTo(0, 0); ctx.lineTo(a * s, b * s); } ctx.stroke();
    } else if (mat === 'Metallic') {
      poly([[-1, .55], [1, .55], [.7, -.05], [-.7, -.05]], col); ctx.stroke();
      poly([[-.7, -.05], [.7, -.05], [.45, -.5], [-.45, -.5]], lite); ctx.stroke();
    } else if (mat === 'Dusty') {
      for (const [a, b, r] of [[-.45, .3, .5], [.45, .35, .45], [0, -.35, .5]]) { ctx.beginPath(); ctx.arc(a * s, b * s, r * s, 0, TAU); ctx.fillStyle = col; ctx.fill(); ctx.stroke(); ctx.globalAlpha = .6; disc(ctx, (a - .15) * s, (b - .15) * s, r * s * .35, lite); ctx.globalAlpha = 1; }
    } else {
      poly([[0, -1], [.85, -.25], [.55, .9], [-.55, .9], [-.85, -.25]], col); ctx.stroke();
      poly([[0, -1], [.85, -.25], [0, .05], [-.85, -.25]], lite);
      ctx.globalAlpha = .6; ctx.beginPath(); ctx.moveTo(0, .05 * s); ctx.lineTo(0, .9 * s); ctx.stroke();
    }
    ctx.restore();
  }
  // The same icon as an image, for the console.
  const iconURLs = {};
  function mineralIconURL(mineral, size = 16) {
    const key = mineral + '/' + size;
    if (!iconURLs[key]) { const c = document.createElement('canvas'), k = 2; c.width = c.height = size * k; const x = c.getContext('2d'); x.scale(k, k); mineralIcon(x, size / 2, size / 2, size * .42, mineral); iconURLs[key] = c.toDataURL(); }
    return iconURLs[key];
  }
  const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
  function float(x, y, value, color) {
    if (value < .05) return;
    if (g.net?.host) g.net.ev.push(['f', r1(x), r1(y), r1(value), color]);
    const t = g.texts.find(t => !t.label && t.color === color && Math.hypot(t.x - x, t.y - y) < 40 && t.life > .55);
    if (t) { t.value += value; t.life = 1; t.pop = 1; return; }
    g.texts.push({ x: x + rand(-6, 6), y, value, color, life: 1, pop: 1 });
  }
  function spark(x, y, color, n, vx = 0, vy = 0) {
    if (g?.net?.host) g.net.ev.push(['s', r1(x), r1(y), color, n, r1(vx), r1(vy), g.netSrc || 0]);
    const sp = Math.hypot(vx, vy) || 1;
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(-vy / sp, -vx / sp) + rand(-1.2, 1.2), v = rand(60, 260);
      g.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(.15, .4), max: .4, r: rand(.8, 2), color, glow: true, drag: 3 });
    }
  }
  // ---------- Impacts ----------
  // What a hit looks like depends on the gun and on what it lands on. Shields ripple, ring or crackle, and kinetic
  // rounds skip off them; plating sparks, scorches or turns a glancing round away; bare hull tears, melts or burns.
  const RICOCHET = .45;
  // The outward direction of the surface at a point: the bubble's radius, or the hull ellipse's normal.
  function surfaceNormal(c, x, y, shield) {
    if (shield) { const dx = x - c.x, dy = y - c.y, d = Math.hypot(dx, dy) || 1; return { x: dx / d, y: dy / d }; }
    const p = local(c, x, y), a = c.L / 2, b = hitWidth(c) / 2, nf = p.f / (a * a), ns = p.s / (b * b);
    const ca = Math.cos(c.a), sa = Math.sin(c.a), nx = nf * ca - ns * sa, ny = nf * sa + ns * ca, d = Math.hypot(nx, ny) || 1;
    return { x: nx / d, y: ny / d };
  }
  // Whether a round comes in too flat to bite: past 72° from square on light plating, 66° on standard, 60° on heavy.
  function glancing(c, x, y, vx, vy, mult = 1) {
    const sp = Math.hypot(vx, vy);
    if (!sp) return false;
    const n = surfaceNormal(c, x, y), into = -(vx * n.x + vy * n.y) / sp;
    return into < Math.cos((mult >= 1 ? 72 : mult > .8 ? 66 : 60) * Math.PI / 180);
  }
  // Electric arcs crawling over a ship (or its shield) for a moment.
  function zap(c, color, dur, shield = false) { c.zap = { until: g.t + dur, dur, color, shield }; }
  function impactFx(c, x, y, vx, vy, type, where, k = 1) {
    if (!g || !c) return;
    if (g.net?.host) g.net.ev.push(['i', c.nid || 0, r1(x), r1(y), r1(vx), r1(vy), type, where, r3(k), g.netSrc || 0]);
    // Beams and pellets land many times a second; the effects come at most every few frames per ship.
    if (where !== 'deflect' && g.t - (c.fxGate ?? -9) < .03) return;
    c.fxGate = g.t;
    if (g.lowFx && Math.random() < .4) return;
    const P = g.particles, sp = Math.hypot(vx, vy) || 1, dx = vx / sp, dy = vy / sp, s = clamp(k, .5, 2.2);
    const n = surfaceNormal(c, x, y, where === 'shield'), cvx = c.vx || 0, cvy = c.vy || 0;
    const fan = (count, ax, ay, spread, v0, v1, base) => {
      const at = Math.atan2(ay, ax);
      for (let i = 0; i < count; i++) {
        const a = at + rand(-spread, spread), v = rand(v0, v1), life = rand(base.life * .5, base.life);
        P.push({ ...base, x, y, vx: cvx + Math.cos(a) * v, vy: cvy + Math.sin(a) * v, life, max: base.life });
      }
    };
    const flash = (r, color = '#ffffff', life = .14) => P.push({ x, y, vx: cvx, vy: cvy, life, max: life, r, color, glow: true, drag: 0 });
    // The round's path mirrored about the surface: where a skipping round goes.
    const dot = dx * n.x + dy * n.y, rx = dx - 2 * dot * n.x, ry = dy - 2 * dot * n.y;
    if (where === 'shield') {
      const sh = c.shield;
      if (sh) { (sh.ripples ||= []).push({ a: Math.atan2(y - c.y, x - c.x), t: g.t, type, k: s }); if (sh.ripples.length > 6) sh.ripples.shift(); }
      const col = sh ? shieldHex(sh) : '#b484ff';
      if (type === 'Kinetic') {
        // The slug skips off the bubble and whines away.
        P.push({ x, y, vx: cvx + rx * 640, vy: cvy + ry * 640, life: .3, max: .3, r: 1.8, color: '#ffe7b0', glow: true, streak: 20, drag: .6 });
        fan(5, rx, ry, .4, 160, 380, { r: 1.1, color: '#fff3d6', glow: true, streak: 7, drag: 3, life: .25 });
        sfx('ricochet', x, y, .6, c);
      } else if (type === 'Disruption') {
        // Disruption tears at the field: arcs race over the whole bubble.
        zap(c, '#d2b8ff', .35, true);
        fan(6, n.x, n.y, 1.4, 40, 150, { r: 1.4, color: '#e6d6ff', glow: true, drag: 4, life: .35 });
        sfx('zap', x, y, .8, c);
      } else if (type === 'Missile') {
        P.push({ x, y, vx: cvx, vy: cvy, life: .45, max: .45, r: 6, ring: 70 * s, color: col, glow: true, drag: 0 });
      } else fan(7, n.x, n.y, 1.3, 30, 130, { r: 1.6, color: col, glow: true, drag: 3.5, life: .45 });
      flash(6 * s);
      return;
    }
    if (where === 'deflect') {
      // A glancing round: a bright ping and the slug tumbling off at the mirrored angle.
      P.push({ x, y, vx: cvx + rx * 760, vy: cvy + ry * 760, life: .32, max: .32, r: 2, color: '#ffe2a0', glow: true, streak: 24, drag: .6 });
      fan(8, rx, ry, .5, 180, 440, { r: 1.2, color: '#fff6dc', glow: true, streak: 7, drag: 3, life: .22 });
      flash(7);
      sfx('ricochet', x, y, 1, c);
      return;
    }
    const hull = where === 'hull';
    if (type === 'Energy') {
      // Molten metal: a white-hot splash, glowing drips and, through to the hull, a curl of smoke.
      fan(hull ? 9 : 6, n.x, n.y, 1.1, 40, 160, { r: 1.7, color: '#ffcf6e', glow: true, drag: 2.2, life: .9 });
      flash(hull ? 8 * s : 5 * s, '#fff2c0', .3);
      if (hull) P.push({ x, y, vx: cvx + n.x * 24, vy: cvy + n.y * 24, life: 1.3, max: 1.3, r: 5 * s, color: '#4c4642', smoke: true, drag: .8 });
      sfx('sizzle', x, y, hull ? 1 : .7, c);
    } else if (type === 'Disruption') {
      // Charge dumping into the frame: arcs over the hull and a spit of sparks.
      zap(c, '#c9a8ff', hull ? .6 : .4);
      fan(5, n.x, n.y, 1.5, 60, 200, { r: 1.2, color: '#eadcff', glow: true, streak: 5, drag: 3.5, life: .3 });
      flash(5 * s, '#e9ddff');
      sfx('zap', x, y, 1, c);
    } else if (type === 'Acid') {
      fan(6, n.x, n.y, 1.2, 15, 70, { r: 2, color: '#a6ff6a', glow: true, drag: 2, life: .8 });
      P.push({ x, y, vx: cvx + n.x * 12, vy: cvy + n.y * 12, life: 1.4, max: 1.4, r: 6, color: '#5d7a3a', smoke: true, drag: .8 });
      sfx('sizzle', x, y, .8, c);
    } else {
      // Kinetic, missiles and jaws: hot sparks spray off, and chips of plating or hull tumble away.
      fan(hull ? 12 : 8, n.x, n.y, .9, 140, 440, { r: 1.2, color: '#ffd28a', glow: true, streak: 6, drag: 3, life: .3 });
      fan(Math.round((hull ? 5 : 3) * s), n.x, n.y, 1.1, 40, 170, { r: rand(1.8, 3.4), color: hull ? '#6d6862' : '#9a958d', chip: true, drag: 1, life: 1.1 });
      flash(hull ? 7 * s : 5 * s, '#fff0c8');
      if (hull && s > 1.2) P.push({ x, y, vx: cvx + n.x * 30, vy: cvy + n.y * 30, life: 1.2, max: 1.2, r: 6 * s, color: '#4a4440', smoke: true, drag: .8 });
    }
  }
  function boom(x, y, size = 1, silent = false) {
    if (g?.net?.host) g.net.ev.push(['b', r1(x), r1(y), r3(size), silent ? 1 : 0]);
    for (let i = 0; i < 26 * size; i++) {
      const a = rand(0, TAU), v = rand(20, 240) * size;
      g.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(.3, 1.1), max: 1.1, r: rand(2, 6) * size, color: Math.random() < .5 ? '#ffb257' : '#fff0c8', glow: true, drag: 2 });
    }
    for (let i = 0; i < 14 * size; i++) {
      const a = rand(0, TAU), v = rand(10, 80) * size;
      g.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(.8, 2), max: 2, r: rand(5, 12) * size, color: '#4a4440', smoke: true, drag: 1 });
    }
    g.flash = Math.max(g.flash || 0, .4 * size);
    if (!silent) Sound.play('boom', { x, y, k: size });
  }
  // A ship coming apart: a flash, a shock ring, burning pieces cut from the hull's own art, sparks and a smoke pall.
  // It keeps its own particles, so the landing practice can use it too.
  function wreckage(c, scale = 1) {
    const w = widthOf(c), R = Math.max(c.L, w) * .5, k = scale * clamp(R / 70, .5, 2.4), n = 6 + Math.floor(rand(0, 3));
    const ghost = { ...c, input: { thrust: 0, strafe: 0, turn: 0 }, weapons: (c.weapons || []).map(x => ({ ...x, flash: 0, starved: false, dry: false })) };
    const base = rand(0, TAU), cut = Array.from({ length: n + 1 }, (_, i) => base + i / n * TAU + (i && i < n ? rand(-.22, .22) : 0));
    const pieces = [], puffs = [];
    for (let i = 0; i < n; i++) {
      const mid = (cut[i] + cut[i + 1]) / 2, v = rand(22, 90) * k;
      pieces.push({ a0: cut[i], a1: cut[i + 1], x: 0, y: 0, vx: Math.cos(mid) * v, vy: Math.sin(mid) * v, r: 0, vr: rand(-2.4, 2.4), burn: rand(.8, 1.8), emit: 0 });
    }
    const add = (count, kind, v0, v1, l0, l1, r0, r1) => {
      for (let i = 0; i < count; i++) {
        const a = rand(0, TAU), v = rand(v0, v1) * k, life = rand(l0, l1);
        puffs.push({ kind, x: c.x + rand(-.3, .3) * R, y: c.y + rand(-.3, .3) * R, vx: Math.cos(a) * v + c.vx * .4, vy: Math.sin(a) * v + c.vy * .4, life, max: life, r: rand(r0, r1) * k });
      }
    };
    add(34 * k, 'fire', 20, 200, .35, 1.1, 5, 12);
    add(36 * k, 'spark', 160, 520, .3, .8, 1, 2);
    add(24 * k, 'smoke', 8, 70, 1.4, 3.2, 9, 22);
    return { t: 0, x: c.x, y: c.y, vx: c.vx * .5, vy: c.vy * .5, R, k, ghost, pieces, puffs };
  }
  function stepWreck(wr, dt) {
    wr.t += dt; wr.x += wr.vx * dt; wr.y += wr.vy * dt;
    for (const p of wr.pieces) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; p.vx *= 1 - dt * .35; p.vy *= 1 - dt * .35;
      // Burning pieces trail fire, then smoke.
      if (wr.t < p.burn + 1.2 && (p.emit -= dt) <= 0) {
        p.emit = .045;
        const hot = wr.t < p.burn, life = hot ? rand(.25, .55) : rand(.8, 1.6), mid = (p.a0 + p.a1) / 2 + p.r, d = wr.R * .45;
        wr.puffs.push({ kind: hot ? 'fire' : 'smoke', x: wr.x + p.x + Math.cos(mid) * d, y: wr.y + p.y + Math.sin(mid) * d, vx: rand(-15, 15), vy: rand(-15, 15), life, max: life, r: rand(hot ? 3 : 6, hot ? 7 : 12) * wr.k });
      }
    }
    for (const q of wr.puffs) {
      const drag = q.kind === 'fire' ? 2.2 : q.kind === 'smoke' ? .8 : 1.2;
      q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - dt * drag; q.vy *= 1 - dt * drag; q.life -= dt;
    }
    wr.puffs = wr.puffs.filter(q => q.life > 0);
    return wr.t < 4.5 || wr.puffs.length;
  }
  // Soft round glows for fire and smoke, made once per colour.
  const glows = {};
  function glowSprite(color) {
    if (glows[color]) return glows[color];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), grad = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, color); grad.addColorStop(.45, color + '99'); grad.addColorStop(1, color + '00');
    x.fillStyle = grad; x.fillRect(0, 0, 64, 64);
    return glows[color] = c;
  }
  // The hull's picture, clean and scorched, for the pieces to be cut from.
  function wreckArt(wr) {
    const size = Math.ceil(wr.R * 2.6), make = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
    const clean = make(), x = clean.getContext('2d');
    x.translate(size / 2 - wr.ghost.x, size / 2 - wr.ghost.y); drawCraft(x, wr.ghost, true);
    const burnt = make(), y = burnt.getContext('2d');
    y.drawImage(clean, 0, 0); y.globalCompositeOperation = 'source-atop'; y.fillStyle = 'rgba(28,16,9,.72)'; y.fillRect(0, 0, size, size);
    return wr.art = { clean, burnt, size };
  }
  function drawWreck(ctx, wr) {
    const { t, R } = wr, art = wr.art || wreckArt(wr), half = art.size / 2;
    ctx.save();
    for (const q of wr.puffs) if (q.kind === 'smoke') {
      const r = q.r * (2.4 - q.life / q.max); ctx.globalAlpha = .45 * q.life / q.max; ctx.drawImage(glowSprite('#3a3532'), q.x - r, q.y - r, r * 2, r * 2);
    }
    // The hull in pieces, blackening as they burn and fading once they have drifted clear.
    const fade = clamp((4.5 - t) / 1.5, 0, 1), char = clamp(t / 1.6, 0, 1);
    for (const p of wr.pieces) {
      ctx.save();
      ctx.translate(wr.x + p.x, wr.y + p.y); ctx.rotate(p.r);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, half * 1.5, p.a0, p.a1); ctx.closePath(); ctx.clip();
      ctx.globalAlpha = fade; ctx.drawImage(art.clean, -half, -half);
      ctx.globalAlpha = fade * char; ctx.drawImage(art.burnt, -half, -half);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
    if (t < .35) {
      const f = 1 - t / .35, r = R * 3.4; ctx.globalAlpha = f; ctx.drawImage(glowSprite('#fff2d6'), wr.x - r, wr.y - r, r * 2, r * 2);
      ctx.globalAlpha = f * .7; ctx.drawImage(glowSprite('#ff9a40'), wr.x - r * 1.6, wr.y - r * 1.6, r * 3.2, r * 3.2);
    }
    if (t < .9) {
      ctx.globalAlpha = (1 - t / .9) * .55; ctx.strokeStyle = '#ffd9a8'; ctx.lineWidth = (1 - t / .9) * 7 * wr.k + 1;
      ctx.beginPath(); ctx.arc(wr.x, wr.y, R * (.6 + t * 4.5), 0, TAU); ctx.stroke();
    }
    for (const q of wr.puffs) {
      if (q.kind === 'smoke') continue;
      const a = q.life / q.max;
      if (q.kind === 'spark') {
        ctx.globalAlpha = a; ctx.strokeStyle = '#ffe2a8'; ctx.lineWidth = q.r;
        ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * .03, q.y - q.vy * .03); ctx.stroke();
      } else {
        const r = q.r * (2.2 - a); ctx.globalAlpha = a * .9;
        ctx.drawImage(glowSprite(a > .7 ? '#fff0c8' : a > .4 ? '#ffb257' : '#e0602a'), q.x - r, q.y - r, r * 2, r * 2);
      }
    }
    ctx.restore();
  }
  function wreck(c, scale = 1) {
    if (c.side === 'enemy' && c.kind !== 'Dummy') g.comms?.say('kill');
    if (g.net?.host && c.nid) g.net.ev.push(['w', c.nid, scale]);
    g.wrecks.push(wreckage(c, scale));
    g.shake = Math.max(g.shake, .6 * scale);
  }
  function dummyDown() {
    const e = g.enemy;
    boom(e.x, e.y, 1.4); wreck(e);
    e.hull = 0;
    g.respawn = 3;
    g.kills = (g.kills || 0) + 1;
    say('Target dummy destroyed in ' + Math.round(g.t - (g.lastSpawn || 0)) + ' s. Rebuilding.');
    g.lastSpawn = g.t + 3;
  }

  // ---------- Ambushes ----------
  // Pirates lie in wait at salvage sites. A crashed ship or a derelict relay sits in the middle of the field with the
  // crew on its far side; at a buried cache they were waiting in orbit and come in behind the ship as it lifts off.
  // The crew is seeded by the site, so the same signal always hides the same ships. Ambushers are opportunists in
  // numbers: the lead is picked as a patrol would be for a ship one weight class lighter, and its wingmen fly lighter
  // classes still.
  const AMBUSH = {
    wreck: { what: 'crashed ship', crew: 2, intro: n => 'Pirates were waiting at the crashed ship. ' + n + ' contacts beyond the wreck.' },
    relay: { what: 'relay', crew: 3, intro: n => 'The relay was bait. ' + n + ' pirate ships powering up on the far side of it.' },
    cache: { what: 'cache', crew: 2, intro: n => 'Drive flares behind you: ' + n + ' pirates were waiting for someone to dig up the cache.' },
  };
  function ambushParty(state, ambush, practice) {
    const site = AMBUSH[ambush.kind] || AMBUSH.wreck, key = ambush.signal || ambush.kind;
    const band = weightBand(state);
    // A light ship faces one ship fewer at the relay; never fewer than two.
    const count = clamp(Math.round(Number(ambush.crew) || site.crew) - (band === 0 && site.crew > 2 ? 1 : 0), 2, 4);
    const lead = pickClass('Pirate', state, practice, key, null, -1);
    const lighter = ENEMY_CLASSES.Pirate.filter(c => c.hp < lead.hp), wing = lighter.length ? lighter : [lead];
    return Array.from({ length: count }, (_, i) => enemyCraft('Pirate', i ? pickClass('Pirate', state, practice, key + '/' + i, wing, -1) : lead));
  }
  function setupAmbush() {
    const a = g.ambush, site = AMBUSH[a.kind] || AMBUSH.wreck, p = g.player, crew = g.hostiles;
    a.what = site.what; a.intro = site.intro(crew.length);
    const spread = i => (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 230;
    if (a.kind === 'cache') {
      // The crew comes up behind the ship, in a loose line.
      p.x = 0; p.y = 220; p.a = -Math.PI / 2;
      crew.forEach((h, i) => { h.x = spread(i) + rand(-30, 30); h.y = 1050 + rand(-40, 40) + Math.abs(spread(i)) * .3; h.a = -Math.PI / 2; h.vy = -120; });
    } else {
      g.props.push(a.kind === 'relay' ? relayProp() : wreckProp(g.options.propState || g.options.state));
      // The ship arrives on one side of the site; the crew waits on the other, spread across it.
      p.x = 0; p.y = 720; p.a = -Math.PI / 2;
      crew.forEach((h, i) => { h.x = spread(i) + rand(-30, 30); h.y = -680 - Math.abs(spread(i)) * .25 + rand(-30, 30); h.a = Math.PI / 2; });
    }
    g.enemy = crew[0];
  }
  // A prop is a picture plus solid circles (in its own frame) that ships bump off and fire stops on.
  function propWorld(prop, [u, v, r]) {
    const ca = Math.cos(prop.a), sa = Math.sin(prop.a);
    return { x: prop.x + u * ca - v * sa, y: prop.y + u * sa + v * ca, r };
  }
  function propAt(x, y) {
    for (const prop of g.props) for (const c of prop.solids) { const w = propWorld(prop, c); if (Math.hypot(x - w.x, y - w.y) < w.r) return prop; }
    return null;
  }
  function propRay(x, y, dx, dy, range) {
    let best = null;
    for (const prop of g.props) for (const c of prop.solids) {
      const w = propWorld(prop, c), along = (w.x - x) * dx + (w.y - y) * dy, off = (w.x - x) * dy - (w.y - y) * dx;
      if (Math.abs(off) >= w.r) continue;
      const d = along - Math.sqrt(w.r * w.r - off * off);
      if (d < 0 || d > (best ? best.d : range)) continue;
      best = { x: x + dx * d, y: y + dy * d, d, cover: prop };
    }
    return best;
  }
  function propStep(crafts, dt) {
    for (const prop of g.props) {
      for (const c of crafts) {
        if (c.hull <= 0 || c.latched) continue;
        const cr = Math.min(c.L, hitWidth(c)) * .5;
        for (const sc of prop.solids) {
          const w = propWorld(prop, sc), dx = c.x - w.x, dy = c.y - w.y, d = Math.hypot(dx, dy) || 1, reach = w.r + cr;
          if (d >= reach) continue;
          const nx = dx / d, ny = dy / d, into = c.vx * nx + c.vy * ny;
          c.x = w.x + nx * reach; c.y = w.y + ny * reach;
          if (into < 0) {
            c.vx -= nx * into * 1.4; c.vy -= ny * into * 1.4;
            // A hard landing on the hulk scrapes the plating, like a ram.
            if (into < -110) { strike(c, (-into - 110) * c.mass * 3e-4, 'Kinetic', c.x - nx * cr, c.y - ny * cr, -nx, -ny); spark(c.x - nx * cr, c.y - ny * cr, '#ffd28a', 8, nx, ny); }
          }
        }
      }
      // The wreck still smoulders; the relay throws the odd spark from a torn panel.
      if (prop.vents.length && (prop.emit -= dt) <= 0) {
        prop.emit = prop.kind === 'wreck' ? .09 : .5;
        const [u, v] = prop.vents[Math.floor(rand(0, prop.vents.length))], w = propWorld(prop, [u, v, 0]);
        if (prop.kind === 'wreck') g.particles.push({ x: w.x, y: w.y, vx: rand(-10, 10), vy: rand(-10, 10), life: rand(1.6, 3), max: 3, r: rand(6, 12), color: '#5b544d', smoke: true });
        if (Math.random() < (prop.kind === 'wreck' ? .12 : .6)) spark(w.x, w.y, '#ffcf8a', 4, rand(-1, 1), rand(-1, 1));
      }
    }
  }
  function drawProp(ctx, prop) {
    if (!prop.art && !prop.paint()) return;
    ctx.save();
    ctx.translate(prop.x, prop.y); ctx.rotate(prop.a);
    const { canvas, cx, cy } = prop.art;
    ctx.drawImage(canvas, -cx, -cy);
    if (prop.kind === 'relay') {
      // The dead beacon still pulses, faintly.
      const on = Math.max(0, Math.sin(g.t * 2.2)) ** 6;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .25 + on * .75;
      const r = 9 + on * 10; ctx.drawImage(glowSprite('#ff3a2a'), 232 - r, -r, r * 2, r * 2);
    } else {
      // Embers glow along the break.
      ctx.globalCompositeOperation = 'lighter';
      for (const [u, v] of prop.embers) { const f = .35 + .25 * Math.sin(g.t * 3 + u), r = 14 + 6 * f; ctx.globalAlpha = f; ctx.drawImage(glowSprite('#ff7a2a'), u - r, v - r, r * 2, r * 2); }
    }
    ctx.restore();
  }
  // A crashed Bulk Hauler, broken in two across its hold. Same art and length as the hauler a player can fly.
  function wreckProp(state) {
    let ghost;
    try { ghost = playerCraft(simSubject(state, { ...loadoutFrom(state), hull: 2, weapons: [], large: [], shield: null, survey: null }), true, false); }
    catch { ghost = playerCraft(state, true, false); }
    Object.assign(ghost, { x: 0, y: 0, a: 0, weapons: [], shield: null, input: { thrust: 0, strafe: 0, turn: 0 } });
    const L = ghost.L, cut = -L * .08, gap = { x: -26, y: 16, turn: .32 };
    const prop = { kind: 'wreck', x: 0, y: 0, a: rand(-.5, .5) + (Math.random() < .5 ? 0 : Math.PI), emit: 0, solids: [], vents: [], embers: [] };
    // The rear half is pushed back and twisted away from the break.
    const rear = (u, v) => { const ca = Math.cos(gap.turn), sa = Math.sin(gap.turn), du = u - cut, dv = v; return [cut + gap.x + du * ca - dv * sa, gap.y + du * sa + dv * ca]; };
    prop.paint = () => {
      if (!ready(ghost.img)) return false;
      const W = widthOf(ghost), size = Math.ceil(L * 1.7), c = document.createElement('canvas'); c.width = c.height = size;
      const hullArt = document.createElement('canvas'); hullArt.width = hullArt.height = size;
      const h = hullArt.getContext('2d'); h.translate(size / 2, size / 2); drawCraft(h, ghost, true);
      // Scorched and dulled: it has been lying here a while.
      h.setTransform(1, 0, 0, 1, 0, 0); h.globalCompositeOperation = 'source-atop';
      h.fillStyle = 'rgba(24,20,18,.5)'; h.fillRect(0, 0, size, size);
      for (let i = 0; i < 9; i++) { const r = rand(.08, .2) * W, x = size / 2 + rand(-.45, .45) * L, y = size / 2 + rand(-.3, .3) * W; h.globalAlpha = .7; h.drawImage(glowSprite('#140c08'), x - r, y - r, r * 2, r * 2); }
      const x = c.getContext('2d'), mid = size / 2, jag = i => (i % 2 ? 1 : -1) * L * .03;
      const half = front => {
        x.save();
        x.beginPath();
        x.moveTo(mid + cut + jag(0), 0);
        for (let i = 1; i <= 6; i++) x.lineTo(mid + cut + jag(i), size * i / 6);
        x.lineTo(front ? size : 0, size); x.lineTo(front ? size : 0, 0); x.closePath(); x.clip();
        x.drawImage(hullArt, 0, 0);
        x.restore();
      };
      half(true);
      x.save(); x.translate(mid + cut + gap.x, mid + gap.y); x.rotate(gap.turn); x.translate(-(mid + cut), -mid); half(false); x.restore();
      prop.art = { canvas: c, cx: mid, cy: mid };
      // Solid along both halves, a little inside the art.
      const r = W * .42, step = r * 1.3;
      for (let u = cut + r * .6; u < L * .48 - r * .4; u += step) prop.solids.push([u, 0, r]);
      for (let u = cut - r * .6; u > -L * .48 + r * .4; u -= step) prop.solids.push([...rear(u, 0), r]);
      prop.vents = [[cut + 6, -W * .2], [cut + 4, W * .25], rear(cut - 10, 0), [L * .2, W * .1], rear(-L * .3, -W * .15)];
      prop.embers = [[cut + 4, -W * .18], [cut + 2, W * .2], rear(cut - 6, W * .05)];
      return true;
    };
    // Rough solids until the art has loaded.
    prop.solids = [[L * .2, 0, L * .17], [-L * .25, 0, L * .17]];
    return prop;
  }
  // A long-dead comms relay: a truss with a hub, two pairs of solar wings (one torn), a dish and a beacon mast.
  function relayProp() {
    const prop = { kind: 'relay', x: 0, y: 0, a: rand(-.35, .35) + (Math.random() < .5 ? 0 : Math.PI), emit: 0,
      solids: [[0, 0, 46], [-182, 0, 34], [-120, -62, 30], [-120, 62, 30], [120, -62, 30], [120, 44, 22]],
      vents: [[120, 30], [128, 52], [0, 30], [-120, 20]], embers: [] };
    prop.paint = () => {
      const w = 520, h = 260, cx = 260, cy = 130, c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.translate(cx, cy);
      const metal = '#5d6672', dark = '#343a44', light = '#8b95a3';
      // Truss.
      x.fillStyle = dark; x.fillRect(-200, -7, 430, 14);
      x.strokeStyle = metal; x.lineWidth = 2;
      x.beginPath(); for (let u = -196; u < 226; u += 16) { x.moveTo(u, -6); x.lineTo(u + 16, 6); x.moveTo(u, 6); x.lineTo(u + 16, -6); } x.stroke();
      x.strokeRect(-200, -7, 430, 14);
      // Solar wings: struts out to panels with cell grids. The starboard pair at the beacon end is torn half off.
      const panel = (u, v0, v1, torn) => {
        x.fillStyle = dark; x.fillRect(u - 3, Math.min(0, v0), 6, Math.abs(v0));
        x.save();
        if (torn) { x.translate(u, v0); x.rotate(.35); x.translate(-u, -v0); }
        const top = Math.min(v0, v1), hgt = Math.abs(v1 - v0);
        x.fillStyle = '#1b2944'; x.fillRect(u - 26, top, 52, hgt);
        x.strokeStyle = '#3a5684'; x.lineWidth = 1;
        x.beginPath(); for (let i = 1; i < 4; i++) { x.moveTo(u - 26 + i * 13, top); x.lineTo(u - 26 + i * 13, top + hgt); }
        for (let j = 1; j < hgt / 13; j++) { x.moveTo(u - 26, top + j * 13); x.lineTo(u + 26, top + j * 13); } x.stroke();
        x.strokeStyle = light; x.lineWidth = 1.5; x.strokeRect(u - 26, top, 52, hgt);
        x.restore();
      };
      panel(-120, -22, -100); panel(-120, 22, 100); panel(120, -22, -100); panel(120, 22, 62, true);
      // Torn edge on the broken wing.
      x.strokeStyle = '#a07850'; x.lineWidth = 2; x.beginPath(); x.moveTo(96, 63); x.lineTo(104, 58); x.lineTo(112, 66); x.lineTo(124, 57); x.lineTo(134, 64); x.lineTo(146, 58); x.stroke();
      // Hub.
      x.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + TAU / 16; x.lineTo(Math.cos(a) * 44, Math.sin(a) * 44); } x.closePath();
      const grad = x.createRadialGradient(-12, -12, 4, 0, 0, 46); grad.addColorStop(0, light); grad.addColorStop(1, '#3f4651');
      x.fillStyle = grad; x.fill(); x.strokeStyle = '#272c34'; x.lineWidth = 2; x.stroke();
      x.fillStyle = dark; x.fillRect(-16, -16, 32, 32); x.strokeStyle = metal; x.strokeRect(-16, -16, 32, 32);
      x.fillStyle = '#1a1d22'; for (const [u, v] of [[-30, 0], [30, 0], [0, -30], [0, 30]]) { x.beginPath(); x.arc(u, v, 4, 0, TAU); x.fill(); }
      // Scorch where something hit the hub once.
      x.globalAlpha = .8; x.drawImage(glowSprite('#140c08'), 2, 6, 40, 40); x.globalAlpha = 1;
      // Dish at the far end, facing away.
      x.save(); x.translate(-190, 0);
      const dish = x.createLinearGradient(-30, 0, 20, 0); dish.addColorStop(0, '#c3cad3'); dish.addColorStop(1, '#6b7480');
      x.fillStyle = dish; x.beginPath(); x.ellipse(0, 0, 16, 38, 0, 0, TAU); x.fill();
      x.strokeStyle = '#3d434c'; x.lineWidth = 2; x.stroke();
      x.strokeStyle = light; x.beginPath(); x.moveTo(0, 0); x.lineTo(-30, 0); x.stroke();
      x.restore();
      // Beacon mast.
      x.strokeStyle = metal; x.lineWidth = 3; x.beginPath(); x.moveTo(226, 0); x.lineTo(232, 0); x.stroke();
      x.fillStyle = '#4a1612'; x.beginPath(); x.arc(232, 0, 5, 0, TAU); x.fill();
      prop.art = { canvas: c, cx, cy };
      return true;
    };
    return prop;
  }

  // ---------- Arena ----------
  // A practice ground with no end: pilots call in any hostile class, as many as they like, or let endless waves come
  // at them, each harder than the last. A ship that goes down is rebuilt where it fell; the hostiles stay.
  // Online, the host's browser runs the fight and up to three guests fly in it (see Online arena below).
  const ARENA_MAX = 14;
  const pilots = () => g.crew ? [g.player, ...g.crew] : [g.player];
  const guest = () => Boolean(g?.net && !g.net.host);
  // Whether anyone is on the other end: wingmen in their own ships, or crew on the turrets.
  const listening = () => Boolean(g.crew?.length || g.gunners?.length);
  function nearestPilot(x, y) {
    let best = null, near = Infinity;
    for (const c of [...pilots(), ...(g.allies || [])]) { if (c.hull <= 0) continue; const d = Math.hypot(c.x - x, c.y - y); if (d < near) { near = d; best = c; } }
    return best;
  }
  function arenaBar() {
    const btn = (kind, id, name, title = name) => '<button type="button" data-sc="spawn" data-kind="' + kind + '" data-cls="' + id + '" title="' + title + '">' + name + '</button>', label = c => c.id[0].toUpperCase() + c.id.slice(1);
    return '<div class="sc-spawn" role="group" aria-label="Arena spawns"><p class="sc-tally"></p>' +
      '<div><span>Pirates</span>' + ENEMY_CLASSES.Pirate.map(c => btn('Pirate', c.id, label(c), c.name)).join('') + '</div>' +
      '<div><span>Aliens</span>' + ENEMY_CLASSES.Alien.map(c => btn('Alien', c.id, label(c), c.name)).join('') + '</div>' +
      '<div><span>Fauna</span>' + btn('Fauna', 'gnawer', 'Gnawers') + btn('Fauna', 'maw', 'World-Maw') + btn('Fauna', 'solar-leviathan', 'Solar Leviathan', 'Harmless Solar Ring Leviathan') + '</div>' +
      '<div>' + btn('Random', '', 'Random') + '<button type="button" data-sc="waves" aria-pressed="false">Endless waves</button><button type="button" data-sc="clear">Clear</button>' +
      (g.net?.host ? '<button type="button" data-sc="pvp" aria-pressed="false" title="Pilots can hit each other">Friendly fire</button>' : '') + '</div></div>';
  }
  function arenaTally() {
    if (!g?.arena || !g.dom?.tally) return;
    const a = g.arena, here = g.hostiles.filter(h => h.hull > 0).length;
    let text = (g.net ? 'Room ' + g.net.code + (g.net.down ? ' (reconnecting…)' : '') + ' · ' : '') + 'Kills ' + (g.kills || 0) + ' · on the field ' + here + (a.auto || a.wave ? ' · wave ' + a.wave : '');
    if (g.net) text += (g.pvp ? ' · friendly fire' : '') + '\n' + pilots().map(c => c.name + ' ' + (c.score?.kills || 0) + '/' + (c.score?.deaths || 0)).join(' · ');
    else if (g.player.score?.deaths) text += ' · deaths ' + g.player.score.deaths;
    if (g.dom.tally.textContent !== text) g.dom.tally.textContent = text;
  }
  function arenaSummary() {
    const s = g.player.score || { kills: 0, deaths: 0 }, a = g.arena;
    return (g.net ? 'Your kills: ' + s.kills + '.' : 'Kills: ' + (g.kills || 0) + '.') + (a.best ? ' Waves cleared: ' + a.best + '.' : '') +
      (s.deaths ? ' Ships lost: ' + s.deaths + '.' : '') + ' Nothing is saved from the simulator.';
  }
  function arenaSpawn(kind, id, quiet, near = g.player) {
    if (!g?.arena || g.ended) return;
    if (kind === 'Random') {
      const pool = [...ENEMY_CLASSES.Pirate.map(c => ['Pirate', c.id]), ...ENEMY_CLASSES.Alien.map(c => ['Alien', c.id]), ['Fauna', 'gnawer']];
      [kind, id] = pool[Math.floor(rand(0, pool.length))];
    }
    if (!['Pirate', 'Alien', 'Fauna'].includes(kind)) return;
    if (kind === 'Fauna' && id === 'solar-leviathan') {
      if (g.leviathans.length) { say('A Solar Ring Leviathan is already drifting here.'); return; }
      g.leviathans.push(spawnLeviathan(near.hull > 0 ? near : nearestPilot(near.x, near.y) || near));
      if (!quiet) say('A Solar Ring Leviathan glides into the arena: ancient, blind and completely harmless.');
      return;
    }
    const here = g.hostiles.filter(h => h.hull > 0), maw = kind === 'Fauna' && id === 'maw';
    if (maw && here.some(h => h.fauna === 'maw')) { say('The World-Maw is already here.'); return; }
    const cls = kind === 'Fauna' ? null : ENEMY_CLASSES[kind].find(c => c.id === id) || ENEMY_CLASSES[kind][0];
    const count = kind === 'Fauna' && !maw ? 5 : cls?.pack || 1;
    if (here.length + count > ARENA_MAX) { say('The arena is full. Clear some hostiles first.'); return; }
    const p = near.hull > 0 ? near : nearestPilot(near.x, near.y) || near, ring = rand(0, TAU), d = maw ? 1500 : rand(800, 1050);
    const fresh = kind === 'Fauna' ? Array.from({ length: count }, (_, i) => faunaCraft(maw ? 'maw' : 'gnawer', i, count))
      : enemyGroup(kind, cls);
    fresh.forEach(h => {
      const spread = count > 1 ? 140 : 0;
      h.x = p.x + Math.cos(ring) * d + rand(-spread, spread); h.y = p.y + Math.sin(ring) * d + rand(-spread, spread);
      h.a = ring + Math.PI; h.vx = h.vy = 0; h.nid = ++g.nidSeq;
    });
    g.hostiles.push(...fresh);
    if (!quiet) say(kind === 'Fauna' && count > 1 ? count + ' Ferrite Gnawers incoming.' : fresh[0].intro || fresh[0].name + ' incoming.');
    arenaTally();
  }
  // Wave n: more hostiles and heavier classes as it climbs. Every fifth wave brings a gnawer pack along. Online, a
  // wave grows with the number of pilots.
  function arenaWave(n) {
    const pool = [...ENEMY_CLASSES.Pirate.map(c => ['Pirate', c]), ...ENEMY_CLASSES.Alien.map(c => ['Alien', c])]
      .sort((a, b) => a[1].hp - b[1].hp).slice(0, Math.min(7, 2 + Math.floor(n / 2)));
    const count = Math.min(ARENA_MAX - 5, Math.round((1 + Math.floor((n - 1) / 3)) * (1 + .5 * (pilots().length - 1))));
    for (let i = 0; i < count; i++) { const [kind, c] = pool[Math.floor(rand(0, pool.length))]; arenaSpawn(kind, c.id, true, pilots()[i % pilots().length]); }
    if (n % 5 === 0) arenaSpawn('Fauna', 'gnawer', true);
    say('Wave ' + n + '. ' + g.hostiles.filter(h => h.hull > 0).length + ' hostiles inbound.');
  }
  function setWaves(on) {
    g.arena.auto = on; g.arena.next = 1.5;
    g.dom.root.querySelector('[data-sc="waves"]')?.setAttribute('aria-pressed', String(on));
    say(on ? 'Endless waves on. Each cleared wave brings a harder one.' : 'Endless waves off.');
    arenaTally();
  }
  function arenaClear() {
    if (!g?.arena) return;
    for (const h of g.hostiles) if (h.hull > 0) { boom(h.x, h.y, clamp(h.L / 300, .25, 1)); h.hull = 0; h.gone = true; }
    g.hostiles = []; g.leviathans = []; g.missiles = g.missiles.filter(m => m.owner === 'player'); g.shots = g.shots.filter(s => s.owner === 'player');
    if (g.arena.auto) setWaves(false);
    say('Arena cleared.'); arenaTally();
  }
  // A pilot's ship going down: it breaks up and the score is kept. The fight goes on for everyone else, and the pilot
  // is offered a new ship a moment later.
  function arenaDown(c) {
    c.downed = true; c.downAt = g.t; c.latchWarned = false;
    c.score ||= { kills: 0, deaths: 0 }; c.score.deaths++;
    boom(c.x, c.y, 1.2); wreck(c, 1.3); jolt(c, 1.6, 1.6);
    for (let i = 1; i < 4; i++) setTimeout(() => g && boom(c.x + rand(-.4, .4) * c.L, c.y + rand(-.4, .4) * c.L, .5 + i * .15), i * 220);
    const by = c.lastBy;
    if (by && by !== c && by.side === 'player' && by.score) { by.score.kills++; say(by.name + ' destroyed ' + c.name + '.'); }
    else if (g.net) say(c.name + "'s ship is down.");
    say('Ship destroyed.', c);
    arenaTally();
  }
  // The pilot's own death panel, once the wreck has had a moment.
  function arenaPanel() {
    if (!g.arena) return;
    const p = g.player;
    if (!p.downed || g.t - p.downAt < 1.6 || g.panelUp === 'down') return;
    g.panelUp = 'down'; g.paused = false; g.keys.clear(); g.pointer.down = g.pointer.down2 = false;
    const panel = g.dom.panel;
    panel.innerHTML = '<h2>Ship destroyed</h2><p>' + arenaSummary() + '</p><div class="actions"><button type="button" data-sc="again" class="primary">Fly again</button>' +
      '<button type="button" data-sc="leave">' + (g.net?.host ? 'Close the room' : g.net ? 'Leave arena' : 'Return to console') + '</button></div>';
    panel.hidden = false;
    panel.querySelector('button').focus();
  }
  function panelDown() {
    if (g.panelUp !== 'down') return;
    g.panelUp = null; g.dom.panel.hidden = true; g.last = performance.now(); g.dom.canvas.focus({ preventScroll: true });
  }
  // A new copy of the pilot's ship where the old one fell. Hostiles close by are pushed back so it isn't destroyed
  // again the moment it appears.
  function arenaAgain(c) {
    if (!g?.arena || !c?.downed) return;
    rebuildPilot(c, c.x, c.y);
  }
  function rebuildPilot(c, x, y) {
    const fresh = c.net ? netShip(c.net) : playerCraft(g.options.state, g.practice, Boolean(g.mining));
    Object.assign(fresh, { x, y, a: c.a, nid: c.nid, score: c.score, name: c.name, lo: c.lo });
    if (c === g.player) g.player = fresh; else g.crew[g.crew.indexOf(c)] = fresh;
    for (const h of g.hostiles) {
      const dx = h.x - fresh.x, dy = h.y - fresh.y, d = Math.hypot(dx, dy) || 1;
      if (d < 700) { h.x = fresh.x + dx / d * 700; h.y = fresh.y + dy / d * 700; }
    }
    g.shots = g.shots.filter(s => s.owner === 'player' || Math.hypot(s.x - fresh.x, s.y - fresh.y) > 700);
    g.missiles = g.missiles.filter(m => m.owner === 'player' || Math.hypot(m.x - fresh.x, m.y - fresh.y) > 700);
    if (fresh === g.player) panelDown();
    say(g.arena ? 'Ship rebuilt. Back in the arena.' : 'Ship rebuilt.', fresh);
    arenaTally();
  }
  // Other pilots' names and hull over their ships.
  function nameTags(ctx, cam) {
    const px = 1 / cam.scale;
    ctx.font = '600 ' + 12 * px + 'px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    for (const c of [...pilots(), ...(g.allies || []), ...(g.operation ? g.hostiles : [])]) {
      if (c === g.player || c.hull <= 0) continue;
      const y = c.y - Math.max(c.L, widthOf(c)) * .62 - 10 * px, w = 56 * px;
      ctx.fillStyle = '#000a'; ctx.fillText(c.name, c.x + px, y + px);
      ctx.fillStyle = g.operation && c.side === 'enemy' ? (c.team ? '#ffa384' : '#ffd178') : g.pvp ? '#ffb38a' : '#9fd3ff'; ctx.fillText(c.name, c.x, y);
      ctx.fillStyle = hudInk('cc'); ctx.fillRect(c.x - w / 2, y + 4 * px, w, 4 * px);
      ctx.fillStyle = '#ff6a52'; ctx.fillRect(c.x - w / 2, y + 4 * px, w * clamp(c.hull / c.hullMax, 0, 1), 4 * px);
    }
    for (const c of g.hostiles) {
      if (!c.captain || !(c.hull > 0)) continue;
      const y = c.y - Math.max(c.L, widthOf(c)) * .62 - 10 * px, text = 'WANTED · ' + c.tag + ' · ' + c.captain.reward + ' Mr';
      ctx.fillStyle = '#000a'; ctx.fillText(text, c.x + px, y + px);
      ctx.fillStyle = c.fleeing ? '#ffb08a' : '#ff7a5c'; ctx.fillText(text, c.x, y);
    }
  }

  // ---------- Crew and squadron fights ----------
  // The pilot at the helm opens the fight as its host; the rest of the party joins: a squadron's wingmen in their own
  // ships, a crew on the helm ship's turrets. If the relay can't be reached, the helm fights alone.
  function partyFight(o) {
    if (g) return false;
    const status = text => o.status?.(text);
    const base = { state: o.state, enemy: o.enemy, enemyClass: o.enemyClass, ambush: o.ambush || null, scene: o.scene, onEnd: o.onEnd, propState: o.state };
    const ship = o.role === 'wing' ? o.ownState : o.state, lo = loadoutFrom(ship);
    let ws, done = false, room = null;
    const giveUp = text => {
      if (done) return;
      done = true; clearTimeout(timer);
      try { ws?.close(); } catch {}
      if (o.role === 'host') open(base); else status(text || 'Could not reach the party\'s fight.');
    };
    const timer = setTimeout(() => giveUp(), 6000);
    try { ws = new WebSocket(arenaURL(o.role === 'host' ? 'host=1' : 'room=' + encodeURIComponent(o.code))); } catch { giveUp(); return true; }
    const hello = o.role === 'gun' ? { gun: 1 } : {};
    ws.onmessage = event => {
      if (done) return;
      let m; try { m = JSON.parse(event.data); } catch { return; }
      if (m.t === 'error') { giveUp(m.text); return; }
      if (m.t === 'room') room = m;
      if (m.t === 'room' && m.host) {
        done = true; clearTimeout(timer);
        open({ ...base, party: { kind: o.kind, extra: o.extra || 0 }, net: { host: true, ws, code: m.code, you: m.you, lo } });
        o.onRoom?.(m.code);
        return;
      }
      if (m.t === 'room') {
        ws.send(JSON.stringify({ t: 'hello', lo, modes: playerCraft(ship, false, false).weapons.map(fireModeOf), ...hello, ...(o.role === 'wing' ? { hp: ship.hullHP, am: ship.ammo } : {}) }));
        status('Joining the fight…');
        return;
      }
      if (m.t === 'welcome' && room) {
        done = true; clearTimeout(timer);
        open({ ...base, state: ship, party: { kind: o.kind, guest: true, leader: o.leader }, net: { host: false, ws, code: room.code, you: room.you, nid: m.you, gun: m.gun, pvp: 0, lo, hello } });
        if (g && Array.isArray(m.pa)) g.props.forEach((p, i) => { if (Number.isFinite(m.pa[i])) p.a = m.pa[i]; });
        status('');
      }
    };
    ws.onclose = () => giveUp();
    return true;
  }
  function partyIntro(kind) {
    const p = g.party, host = !p.guest;
    if (host) return (g.ambush ? g.ambush.intro : g.enemy?.intro || '') + (p.kind === 'crew' ? ' Your crew is taking the turrets.' : ' Your wingmen are joining. ' + (p.extra ? p.extra + ' more hostile' + (p.extra === 1 ? '' : 's') + ' for the squadron.' : ''));
    if (g.gunner != null) return g.gunner >= 0 ? 'You are on turret ' + (g.gunner + 1) + '. Aim with the pointer; either button fires.' : 'Every turret is manned. You are watching from the bridge.';
    return 'Flying with the squadron. Your own ship, your own guns.';
  }
  // Ships that go down stay down; the fight is lost when every pilot's ship is out, won when every hostile is.
  function partyStep() {
    const crew = pilots();
    if (crew.every(c => c.hull <= 0)) { endGame('defeat'); return; }
    for (const c of crew) if (c.hull <= 0 && !c.downed) {
      c.downed = true; c.downAt = g.t;
      boom(c.x, c.y, 1.2); wreck(c, 1.3); jolt(c, 1.6, 1.6);
      say(c === g.player ? 'Your ship is down. The squadron fights on.' : c.name + '\'s ship is down.');
    }
    if (g.hostiles.length && g.hostiles.every(h => h.hull <= 0)) endGame('victory');
  }
  // The host ended the fight for everyone.
  function partyOver(outcome) {
    if (!g || g.ended || !['victory', 'defeat', 'retreat'].includes(outcome)) return;
    g.party.over = true;
    g.ended = outcome; g.ending = 0; g.spooling = false; g.paused = false; g.pointer.down = g.pointer.down2 = false;
    g.dom.root.classList.add('sc-ended'); g.dom.panel.hidden = true;
    say(outcome === 'victory' ? 'The last hostile is breaking up.' : outcome === 'defeat' ? 'The fight is lost.' : 'Jump drive engaged.');
  }
  function partyResult() {
    const p = g.player, crew = g.party.kind === 'crew', lead = g.party.leader || 'the leader';
    if (g.net?.gone && !g.party.over) return ['Fight over', g.net.gone];
    const down = !crew && p.hull <= 0, hull = Math.ceil(Math.max(1, p.hull)) + '/' + p.hullMax;
    const tail = crew ? '' : down ? ' Your ship was knocked out and limped clear with 1 hull.' : ' Your hull: ' + hull + '.';
    return {
      victory: ['Victory', (crew ? 'The ship won the fight. Salvage goes to ' + lead + '.' : 'The squadron won. The salvage is split between the ships when ' + lead + ' returns to the console.') + tail],
      defeat: ['Fight lost', (crew ? 'The ship escaped with 1 hull.' : 'Every ship in the squadron was knocked out.') + tail],
      retreat: [crew ? 'Off the turret' : 'Disengaged', (g.party.over ? (crew ? 'The ship jumped out.' : 'The squadron jumped out.') : crew ? 'You left the turret.' : 'You jumped out of the fight.') + tail],
    }[g.ended] || ['Fight over', tail];
  }

  // ---------- Online arena ----------
  // The host's browser runs the whole fight. Each guest flies its own ship locally for a quick feel, sends its controls
  // to the host 30 times a second, and draws the world from the host's snapshots, 20 a second. The server only relays
  // messages between the pilots in a room (backend/arena.cjs).
  const SNAP_RATE = 1 / 20, INPUT_RATE = 1 / 30;
  const arenaURL = query => (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/arena/ws?' + query;
  function netConnect(state, scene, code, status, mining = null) {
    if (g) return;
    const subject = simSubject(state, settings().loadout), lo = loadoutFrom(subject);
    const say = text => { if (status) status.textContent = text; };
    let ws;
    try { ws = new WebSocket(arenaURL(code ? 'room=' + encodeURIComponent(code) : 'host=1')); }
    catch { say('Could not reach the arena server.'); return; }
    say(code ? 'Joining room ' + code + '…' : 'Opening a room…');
    let room = null, started = false, refused = '';
    ws.onmessage = event => {
      if (started) return;
      let m; try { m = JSON.parse(event.data); } catch { return; }
      if (m.t === 'error') { refused = m.text; say(m.text); return; }
      if (m.t !== 'room' && m.t !== 'welcome') return;
      if (m.t === 'room') room = m;
      if (m.t === 'room' && m.host) {
        started = true;
        open({ state: subject, scene, practice: mining ? 'mining' : 'arena', ...(mining ? { mining } : {}), net: { host: true, ws, code: m.code, you: m.you, lo } });
        say('');
        return;
      }
      if (m.t === 'room') {
        // The host builds our ship from the loadout; our own fire-mode picks come along with it.
        const modes = playerCraft(subject, true, false).weapons.map(fireModeOf);
        ws.send(JSON.stringify({ t: 'hello', lo, modes }));
        say('Waiting for the host…');
        return;
      }
      started = true;
      // A mining room sends its ring: the guest flies the same field, with the rock coming from the host.
      const mi = m.mi && ROCK[m.mi.material] ? { material: m.mi.material, kind: RING_KINDS[m.mi.kind] ? m.mi.kind : 'narrow', ringId: String(m.mi.ringId || ''), band: Number(m.mi.band) || 0, nest: false, pirates: 0,
        planetType: m.mi.material === 'Icy' ? 'Ice giant' : 'Gas giant' } : null;
      open({ state: subject, scene, practice: mi ? 'mining' : 'arena', ...(mi ? { mining: mi } : {}), net: { host: false, ws, code: room.code, you: room.you, nid: m.you, pvp: m.pvp, lo } });
      say('');
    };
    ws.onclose = () => { if (!started) say(refused || (room ? 'The host closed the arena before you got in.' : 'Could not reach the arena server. Check that you are signed in.')); };
  }
  function netStart(info) {
    const net = g.net = { ...info, ev: [], shots: [], hits: [], rockHits: [], rockMap: new Map(), snapT: 0, sendT: 0, pingT: 0, lag: .08, crafts: new Map(), names: {} };
    g.pvp = Boolean(info.pvp);
    g.player.name = info.you.name;
    if (net.host) {
      g.player.lo = info.lo;
      // A hidden tab gets no animation frames, but the guests still need a running fight: a worker's timer keeps the
      // simulation stepping while the page is out of sight.
      try {
        net.ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' })));
        net.ticker.onmessage = () => {
          if (!g || g.net !== net || !document.hidden) return;
          const now = performance.now(), dt = clamp((now - g.last) / 1000, 0, .05);
          g.last = now;
          try { g.t += dt; step(dt); hostTick(dt); } catch (error) { if (!g.loopError) console.error('Flight loop', error); g.loopError = error; }
        };
      } catch {}
    } else { g.player.nid = info.nid; net.crafts.set(info.nid, g.player); if (info.gun != null) g.gunner = info.gun; }
    netBind(net.ws);
  }
  function netBind(ws) {
    const net = g.net;
    net.ws = ws;
    ws.onmessage = event => {
      if (!g || g.net !== net || net.ws !== ws) return;
      let m; try { m = JSON.parse(event.data); } catch { return; }
      if (net.host) hostMessage(m); else guestMessage(m);
    };
    ws.onclose = () => { if (g && g.net === net && net.ws === ws && !net.closing) netLost(); };
  }
  function hostSend(to, m) { const ws = g.net?.ws; if (ws && ws.readyState === 1 && listening()) ws.send(JSON.stringify({ to, m })); }
  function guestSend(m) { const ws = g.net?.ws; if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
  const REDIAL_TRIES = 30, REDIAL_WAIT = 2000;
  function netLost() {
    const net = g.net;
    if (net.gone) { netEnd(); return; }
    if (net.down) return;
    net.down = true; net.tries = 0;
    if (net.host) {
      for (const c of g.crew) if (c.hull > 0) boom(c.x, c.y, .8);
      for (const h of g.hostiles) if (h.latchedOn && h.latchedOn !== g.player) { h.latched = null; h.latchedOn = null; }
      g.crew = []; if (g.gunners) g.gunners = [];
      say('Lost the arena server. Reopening room ' + net.code + '…', g.player);
    } else say('Lost the connection. Rejoining room ' + net.code + '…');
    arenaTally();
    setTimeout(netRedial, 600);
  }
  function netEnd() {
    if (!g.ended) { g.ended = 'retreat'; g.ending = 0; g.dom.root.classList.add('sc-ended'); g.dom.panel.hidden = true; }
  }
  function netRedial() {
    const net = g?.net;
    if (!net || !net.down || net.closing || net.gone) return;
    if (++net.tries > REDIAL_TRIES) {
      net.down = false;
      if (net.host) { net.closing = true; say('Could not reopen the room. You are flying alone now.', g.player); arenaTally(); }
      else { net.gone = 'Lost the connection to the arena.'; netEnd(); }
      return;
    }
    let ws, back = false;
    const retry = () => { if (!back) setTimeout(() => { if (g?.net === net) netRedial(); }, REDIAL_WAIT); };
    try { ws = new WebSocket(arenaURL(net.host ? 'host=1&code=' + net.code : 'room=' + net.code)); } catch { retry(); return; }
    ws.onmessage = event => {
      if (!g || g.net !== net) { ws.close(); return; }
      let m; try { m = JSON.parse(event.data); } catch { return; }
      if (m.t === 'room' && net.host) {
        back = true; net.down = false;
        const same = m.code === net.code;
        net.code = m.code; net.you = m.you;
        netBind(ws);
        say(same ? 'Room ' + m.code + ' is open again.' : 'Room reopened with a new code: ' + m.code + '.', g.player);
        arenaTally();
      } else if (m.t === 'room') ws.send(JSON.stringify({ t: 'hello', lo: net.lo, modes: g.player.weapons.map(fireModeOf), ...(net.hello || {}), ...(g.party && g.gunner == null ? { hp: g.player.hull, am: g.player.ammo } : {}) }));
      else if (m.t === 'welcome') {
        back = true; net.down = false;
        g.player.nid = m.you; net.crafts = new Map([[m.you, g.player]]); if (m.gun != null) g.gunner = m.gun;
        g.crew = []; g.hostiles = []; g.shots = []; g.missiles = [];
        if (g.mining) { g.rocks = []; net.rockMap = new Map(); }
        netBind(ws);
        say('Back in room ' + net.code + '.');
        arenaTally();
      }
      // An error here is the room not being open yet while its host reconnects; the close below retries.
    };
    ws.onclose = retry;
  }

  // --- Host ---
  function hostTick(dt) {
    const net = g.net;
    if ((net.snapT -= dt) > 0) return;
    net.snapT = SNAP_RATE;
    if (!listening()) { net.ev = []; return; }
    const styles = [], styleKey = new Map();
    const shots = g.shots.map(s => {
      const key = s.color + '|' + s.width + '|' + s.length + '|' + (s.glob ? 1 : 0);
      let i = styleKey.get(key);
      if (i == null) { i = styles.length; styleKey.set(key, i); styles.push([s.color, s.width, s.length, s.glob ? 1 : 0]); }
      return [r1(s.x), r1(s.y), r1(s.vx), r1(s.vy), i, s.ghost ? s.from.nid : 0, s.gw ?? -1];
    });
    const missiles = g.missiles.map(m => [r1(m.x), r1(m.y), r3(m.a), r1(m.vx), r1(m.vy), m.barb ? 1 : 0, m.color || 0, m.owner === 'player' ? 1 : 0]);
    const a = g.arena;
    const snap = { t: 'snap', c: [...pilots(), ...g.hostiles.filter(h => !h.gone || h.hull > 0)].map(craftRecord), s: shots, st: styles, m: missiles, ev: net.ev,
      k: g.kills || 0, wave: a?.wave || 0, best: a?.best || 0, auto: a?.auto ? 1 : 0, pvp: g.pvp ? 1 : 0 };
    if (g.leviathans.length) snap.lev = g.leviathans.map(L => [r1(L.x), r1(L.y), r3(L.a), r1(L.phase), ...L.spine.filter((_, i) => i % 3 === 0).map(p => r3(p.a))]);
    if (g.mining) mineSnap(net, snap);
    hostSend(null, snap);
    net.ev = [];
  }
  // Rock for the guests. A rock is sent whole when a pilot first comes near it and again whenever it loses a chunk;
  // between those only its wear and, a few times a second, where it is and how it drifts. Gone rock is named.
  const ROCK_RATE = .2, ROCK_NEAR = 2600;
  function rockRecord(r) {
    return [r.nid, r1(r.x), r1(r.y), r3(r.a), r1(r.vx), r1(r.vy), r3(r.va), r.material, r.kind, r.minerals, r3(r.richness), r3(r.hardness), r3(r.seed), r.nest ? (r.woke ? -1 : r.nest) : 0,
      r.chunks.map(ch => [r1(ch.x), r1(ch.y), r1(ch.r), r1(ch.hp), r1(ch.hp0), r3(ch.spin), r3(ch.tone || 0), ch.glint ? 1 : 0, ch.verts.map(r3)]), r.geode ? 1 : 0, r.fractured ? 1 : 0];
  }
  function mineSnap(net, snap) {
    snap.or = g.ore.map(o => [r1(o.x), r1(o.y), o.mineral]);
    snap.cm = g.event?.kind === 'comet' ? [r1(g.event.x), r1(g.event.y), r1(g.event.vx), r1(g.event.vy)] : 0;
    snap.cg = g.charges.map(c => [r1(c.x), r1(c.y), r1(c.fuse)]);
    if ((net.rockT = (net.rockT ?? 0) - SNAP_RATE) > 0) return;
    net.rockT = ROCK_RATE;
    net.rocks ||= new Map();
    const ships = pilots(), here = new Set(g.rocks), full = [], wear = [], at = [], gone = [];
    // Whole rocks go nearest first and only so many chunks at a time, so one update stays well under the relay's limit.
    const near = [];
    for (const r of g.rocks) {
      let d = Infinity;
      for (const c of ships) if (Math.abs(r.x - c.x) < ROCK_NEAR && Math.abs(r.y - c.y) < ROCK_NEAR) d = Math.min(d, Math.hypot(r.x - c.x, r.y - c.y));
      if (d < Infinity) near.push([d, r]);
    }
    near.sort((a, b) => a[0] - b[0]);
    let budget = 700;
    for (const [, r] of near) {
      r.nid ||= ++g.nidSeq;
      const sent = net.rocks.get(r.nid);
      let hp = 0; for (const ch of r.chunks) hp += ch.hp;
      if (!sent || sent.n !== r.chunks.length || sent.woke !== Boolean(r.woke)) {
        if (budget <= 0) continue;
        budget -= r.chunks.length;
        full.push(rockRecord(r)); net.rocks.set(r.nid, { rock: r, n: r.chunks.length, hp, woke: Boolean(r.woke) }); continue;
      }
      if (Math.abs(hp - sent.hp) > .3) { wear.push([r.nid, r.chunks.map(ch => r1(ch.hp))]); sent.hp = hp; }
      // Guests drift each rock along its last sent velocity: resend only when the real rock has strayed from that.
      const since = g.t - (sent.t ?? g.t);
      if (sent.t === undefined || Math.abs(r.x - (sent.x + sent.vx * since)) > 1 || Math.abs(r.y - (sent.y + sent.vy * since)) > 1 || Math.abs(wrap(r.a - (sent.a + sent.va * since))) > .01) {
        at.push([r.nid, r1(r.x), r1(r.y), r3(r.a), r1(r.vx), r1(r.vy), r3(r.va)]);
        Object.assign(sent, { x: r1(r.x), y: r1(r.y), a: r3(r.a), vx: r1(r.vx), vy: r1(r.vy), va: r3(r.va), t: g.t });
      }
    }
    for (const [id, sent] of net.rocks) if (!here.has(sent.rock) || sent.rock.gone) { gone.push(id); net.rocks.delete(id); }
    Object.assign(snap, { rk: full, rh: wear, rp: at, rx: gone });
  }
  // A guest's hit on rock, in the rock's own frame, worked out with the guest's own gun.
  function netRockHit(c, hit) {
    const rock = g.rocks.find(r => r.nid === Number(hit[0])), w = c.weapons[hit[1] | 0], gun = w?.gun, [f, side, vx, vy, k] = hit.slice(2, 7).map(Number);
    if (!rock || rock.gone || !gun || gun.missile || gun.seismic || ![f, side, vx, vy, k].every(Number.isFinite)) return;
    if(hit[7]===1&&!rock.scanned)reveal(rock,true);
    const amount = gun.damage(w.power) * clamp(k, 0, gun.beam ? .5 : 1), spot = world(rock, f, side);
    if (amount > 0) biteRock(rock, spot.x, spot.y, amount, { from:c, mining: w.mining, yieldBonus: w.miningYield, vx, vy });
  }
  function craftRecord(c) {
    const rec = { n: c.nid, x: r1(c.x), y: r1(c.y), a: r3(c.a), vx: r1(c.vx), vy: r1(c.vy), va: r3(c.va), h: r1(c.hull),
      ar: FACINGS.map(f => r1(c.armor[f].hp)), i: [c.input.thrust, c.input.strafe, c.boosting ? 1 : 0],
      w: c.weapons.map(w => [r3(w.angle), r1(w.flash), w.beam ? [r1(w.beam.x0), r1(w.beam.y0), r1(w.beam.x1), r1(w.beam.y1), w.beam.hit ? 1 : 0] : 0, r1(Math.max(0, w.cooldown)), w.starved ? 1 : 0, w.dry ? 1 : 0]) };
    if (c.shield) rec.sh = [r1(c.shield.hp), c.shield.up ? 1 : 0, r3(c.shield.dir), r1(c.shield.flash), r1(c.shield.overload), c.shield.charging ? 1 : 0];
    if (c.side === 'player') Object.assign(rec, { p: 1, name: c.name, lo: c.lo, cap: r1(c.cap.hp), am: c.ammo, sc: [c.score?.kills || 0, c.score?.deaths || 0] });
    else Object.assign(rec, { k: c.kind, c: c.cls || c.fauna, lat: c.latched ? 1 : 0, su: c.sucking ? 1 : 0, ...(c.gulp > 0 ? { gu: r1(c.gulp) } : {}) });
    return rec;
  }
  function hostMessage(m) {
    const net = g.net;
    if (m.t === 'join') { net.names[m.id] = String(m.name || 'Pilot'); say(net.names[m.id] + (g.party ? ' is joining the fight.' : ' is joining the arena.')); return; }
    if (m.t === 'leave') {
      const gn = g.gunners?.find(x => x.id === m.id);
      if (gn) { g.gunners.splice(g.gunners.indexOf(gn), 1); say(gn.name + ' left the turret.'); return; }
      const c = g.crew.find(c => c.net.id === m.id);
      if (!c) return;
      g.crew.splice(g.crew.indexOf(c), 1);
      for (const h of g.hostiles) if (h.latchedOn === c) h.latched = null;
      if (c.hull > 0) boom(c.x, c.y, .8);
      say(c.name + (g.party ? ' jumped out of the fight.' : ' left the arena.')); arenaTally();
      return;
    }
    if (m.t !== 'from' || !m.m || typeof m.m !== 'object') return;
    const id = String(m.id), msg = m.m;
    let c = g.crew.find(c => c.net.id === id), gn = g.gunners?.find(x => x.id === id);
    // A crew member takes the first free turret on the helm's ship. With every turret manned they watch.
    if (msg.t === 'hello' && !c && !gn && g.party && msg.gun) {
      const taken = new Set(g.gunners.map(x => x.wi));
      const wi = g.player.weapons.findIndex((w, i) => !w.fixed && !w.gun.missile && !w.mining && !taken.has(i));
      gn = { id, name: net.names[id] || 'Pilot', wi, guns: null };
      g.gunners.push(gn);
      hostSend(id, { t: 'welcome', you: g.player.nid, gun: wi, pvp: 0, pa: g.props.map(p => r3(p.a)) });
      say(gn.name + (wi >= 0 ? ' is on turret ' + (wi + 1) + '.' : ' is aboard. Every turret is manned.'));
      return;
    }
    if (gn) {
      if (msg.t === 'in') {
        gn.guns = Array.isArray(msg.w) ? msg.w[gn.wi] : null;
        if (gn.wi >= 0 && g.player.hull > 0) {
          if (Array.isArray(msg.s)) for (const shot of msg.s.slice(0, 40)) if (Array.isArray(shot) && (shot[0] | 0) === gn.wi) ghostShot(g.player, shot, gn.wi);
          if (Array.isArray(msg.h)) for (const hit of msg.h.slice(0, 40)) if (Array.isArray(hit) && (hit[1] | 0) === gn.wi) netHit(g.player, hit);
        }
      } else if (msg.t === 'ping') hostSend(id, { t: 'pong', ts: msg.ts });
      return;
    }
    if (msg.t === 'hello' && !c) {
      if (g.crew.length >= 3) return;
      const lo = msg.lo && typeof msg.lo === 'object' ? msg.lo : null;
      c = netShip({ id, name: net.names[id] || 'Pilot', lo, modes: Array.isArray(msg.modes) ? msg.modes : [] });
      c.nid = ++g.nidSeq; c.score = { kills: 0, deaths: 0 };
      // A wingman brings their own ship as it is: its damage and what is left in its magazines.
      if (g.party) {
        const hp = Number(msg.hp);
        if (Number.isFinite(hp) && hp > 0) c.hull = clamp(hp, 1, c.hullMax);
        if (msg.am && typeof msg.am === 'object') for (const k of Object.keys(c.ammo)) { const v = Number(msg.am[k]); if (Number.isFinite(v)) c.ammo[k] = clamp(Math.floor(v), 0, c.ammoMax[k] ?? v); }
      }
      const p = g.player;
      Object.assign(c, { x: p.x + rand(-260, 260), y: p.y + 280, a: p.a });
      g.crew.push(c);
      if (g.mining) net.rocks = new Map();
      hostSend(id, { t: 'welcome', you: c.nid, pvp: g.pvp ? 1 : 0, pa: g.props.map(p => r3(p.a)), ...(g.mining ? { mi: { material: g.mining.material, kind: g.mining.kind, ringId: g.mining.ringId, band: g.mining.band ?? 0 } } : {}) });
      say(c.name + (g.party ? ' joined the fight.' : ' joined the arena.')); arenaTally();
      return;
    }
    if (!c) return;
    const n = c.net;
    if (msg.t === 'in') {
      const unit = v => clamp(Math.round(Number(v) || 0), -1, 1), ax = Number(msg.a?.[0]), ay = Number(msg.a?.[1]);
      n.input = { thrust: unit(msg.i?.[0]), strafe: unit(msg.i?.[1]), turn: unit(msg.i?.[2]), boost: Boolean(msg.i?.[3]), brake: Boolean(msg.i?.[4]) };
      if (Number.isFinite(ax) && Number.isFinite(ay)) n.aim = { x: ax, y: ay };
      n.down = Boolean(msg.d); n.down2 = Boolean(msg.d2); n.autofire = Boolean(msg.af);
      // The guest's own guns: where each one points and how far its beam reaches, its capacitor, the shots it fired
      // and what they hit.
      if (Array.isArray(msg.w)) n.guns = msg.w;
      const cap = Number(msg.c);
      if (msg.c != null && Number.isFinite(cap)) c.cap.hp = clamp(cap, 0, c.cap.max);
      if (c.hull > 0) {
        if (Array.isArray(msg.s)) for (const shot of msg.s.slice(0, 40)) if (Array.isArray(shot)) ghostShot(c, shot);
        if (Array.isArray(msg.h)) for (const hit of msg.h.slice(0, 40)) if (Array.isArray(hit)) netHit(c, hit);
        if (g.mining && Array.isArray(msg.rh)) for (const hit of msg.rh.slice(0, 40)) if (Array.isArray(hit)) netRockHit(c, hit);
      }
    } else if (msg.t === 'ping') hostSend(id, { t: 'pong', ts: msg.ts });
    else if (msg.t === 'act') {
      if (msg.a === 'shield' && c.hull > 0) toggleShield(c);
      else if (msg.a === 'charge' && c.hull > 0) chargeShield(c);
      else if (msg.a === 'missile' && c.hull > 0) spaceAction(c, targetFor(c), n);
      else if (msg.a === 'mode') { const w = c.weapons[Number(msg.i) | 0]; if (w && FIRE_MODES.some(([mode]) => mode === msg.mode)) Object.assign(w, fireMode(msg.mode)); }
      else if (msg.a === 'spawn') arenaSpawn(String(msg.kind), String(msg.cls || ''), false, c);
      else if (msg.a === 'waves') setWaves(!g.arena.auto);
      else if (msg.a === 'clear') arenaClear();
      else if (msg.a === 'again') arenaAgain(c);
    }
  }
  // A guest's ship as the host builds it: the guest's loadout on the host's own pilot record.
  function netShip(info) {
    let subject;
    try { subject = simSubject(g.options.state, info.lo); } catch { subject = g.options.state; }
    const c = playerCraft(subject, true, false);
    c.name = info.name; c.lo = info.lo;
    c.net = { id: info.id, name: info.name, lo: info.lo, modes: info.modes, input: { thrust: 0, strafe: 0, turn: 0 }, aim: { x: 0, y: 0 }, down: false, down2: false, autofire: false, throwCharge: false };
    (info.modes || []).forEach((mode, i) => { const w = c.weapons[i]; if (w && FIRE_MODES.some(([id]) => id === mode)) Object.assign(w, fireMode(mode)); });
    return c;
  }

  // A guest's gun as the host shows it: pointing where the guest says, its beam out to where the guest says it ends.
  function remoteGun(c, w, dt, r = c.net.guns?.[c.weapons.indexOf(w)]) {
    w.flash = Math.max(0, w.flash - dt * 6); w.cooldown = 0; w.beam = null;
    if (!Array.isArray(r)) return;
    const angle = Number(r[0]), len = Number(r[1]);
    if (Number.isFinite(angle)) w.angle = wrap(angle);
    w.starved = Boolean(r[3]);
    if (w.gun.beam && c.hull > 0 && len > 0) {
      const tip = artPoint(c, w.mount[0], w.mount[1] - .055), dir = c.a + w.angle, reach = Math.min(len, w.gun.range);
      w.beam = { x0: tip.x, y0: tip.y, x1: tip.x + Math.cos(dir) * reach, y1: tip.y + Math.sin(dir) * reach, hit: Boolean(r[2]) };
    }
  }
  // A shot a guest fired, placed against the host's copy of its ship, drawn here and passed on to the other guests.
  // It does no damage itself: the guest reports what it hits.
  function ghostShot(c, shot, gw) {
    const w = c.weapons[shot[0] | 0], gun = w?.gun, [ox, oy, vx, vy] = shot.slice(1, 5).map(Number);
    if (!gun || gun.beam || gun.missile || gun.seismic || ![ox, oy, vx, vy].every(Number.isFinite) || Math.hypot(ox, oy) > c.L * 2) return;
    const x = c.x + ox, y = c.y + oy;
    w.flash = 1;
    g.shots.push({ owner: 'player', from: c, ghost: true, gw, x, y, vx, vy, life: gun.range / gun.speed, damage: 0, type: w.type,
      color: gun.color, width: gun.width, length: gun.length, glob: gun.glob, burst: gun.burst });
    // Fixed kinetic guns kick back through the host's copy of the hull too.
    if (w.fixed && w.type === 'Kinetic' && !gun.ram) shove(c, gun.damage(w.power) * KNOCK.Kinetic * .35, c.vx - vx, c.vy - vy);
    sfx(fireSound(w), x, y, w.tier || 0, c, c.nid);
  }
  // A hit a guest reports from its own guns. The guest saw it land, so the host takes the spot it gives on the target
  // (in the target's own frame) and works out the damage from the guest's gun: favour the shooter.
  function netHit(c, hit) {
    const w = c.weapons[hit[1] | 0], gun = w?.gun, [f, side, vx, vy, k] = hit.slice(2, 7).map(Number), nid = Number(hit[0]);
    if (!gun || gun.missile || ![f, side, vx, vy, k].every(Number.isFinite)) return;
    const t = (g.pvp ? [...g.hostiles, ...pilots()] : g.hostiles).find(o => o.nid === nid);
    if (!t || t === c || !live(t)) return;
    const heft = gun.ram ? clamp(Math.sqrt(c.mass / 50), .75, 2) : 1, amount = gun.damage(w.power) * heft * clamp(k, 0, gun.beam ? .5 : 1);
    if (!(amount > 0)) return;
    const type = gun.beam ? 'Energy' : w.type;
    g.netSrc = c.nid;
    const round = gun.ram || gun.beam ? null : {};
    let spot = world(t, f, side), landed = strike(t, amount, type, spot.x, spot.y, vx, vy, c, round);
    // The target sits a little differently on the host: a hit at the very edge is moved in towards its middle.
    if (!landed) { spot = world(t, f * .5, side * .5); landed = strike(t, amount, type, spot.x, spot.y, vx, vy, c, round); }
    g.netSrc = 0;
    if (!landed) return;
    if (!gun.beam && !gun.burst) shove(t, amount * (KNOCK[w.type] || 0) * (gun.ram ? 3.5 * heft : 1), vx, vy);
    if (gun.leech) { c.hull = Math.min(c.hullMax, c.hull + amount * gun.leech); float(c.x, c.y - c.L * .3, amount * gun.leech, '#8fe3a2'); }
  }

  // --- Guest ---
  // A hit by our own guns, in the target's own frame, for the host to apply.
  function hitReport(t, wi, x, y, vx, vy, k) {
    if (!t?.nid || !g.net) return;
    const l = local(t, x, y);
    g.net.hits.push([t.nid, wi, r1(l.f), r1(l.s), r1(vx), r1(vy), r3(k)]);
  }
  function rockReport(rock, wi, x, y, vx, vy, k) {
    if (!rock?.nid || !g.net) return;
    const l = local(rock, x, y);
    g.net.rockHits.push([rock.nid, wi, r1(l.f), r1(l.s), r1(vx), r1(vy), r3(k), rock.scanned?1:0]);
    const ch = chunkAt(rock, x, y); if (ch) ch.flash = 1;
    rock.flash = 1;
    cutFx(rock, x, y, Math.atan2(-vy, -vx));
  }
  // What cutting looks like on each kind of rock: metal sprays molten slag streaks, ice vents glittering frost & vapor, rock/dust billow grit plumes.
  function cutFx(rock, x, y, out) {
    if (g.t - (rock.fxT || 0) < .065) return;
    rock.fxT = g.t;
    if (rock.material === 'Metallic') {
      for (let i = 0; i < 4; i++) {
        const a = out + rand(-.85, .85), v = rand(55, 190);
        g.particles.push({ x, y, vx: Math.cos(a) * v + rock.vx, vy: Math.sin(a) * v + rock.vy, life: rand(.45, 1.1), max: 1.1, r: rand(1.0, 2.0), color: i ? '#ffaa44' : '#fff6cc', glow: true, streak: rand(5, 11), drag: 2.2 });
      }
      g.particles.push({ x, y, vx: rock.vx, vy: rock.vy, life: .18, max: .18, r: rand(4, 7), color: '#ffd98a', glow: true, drag: 0 });
    } else if (rock.material === 'Icy') {
      const a = out + rand(-.5, .5), v = rand(18, 52);
      (g.clouds ||= []).push({ x, y, vx: Math.cos(a) * v + rock.vx, vy: Math.sin(a) * v + rock.vy, r: rand(9, 17), grow: rand(20, 38), life: rand(1.4, 2.6), max: 2.6, color: '#e4f7ff' });
      for (let i = 0; i < 3; i++) {
        const sa = out + rand(-.95, .95), sv = rand(45, 145);
        g.particles.push({ x, y, vx: Math.cos(sa) * sv + rock.vx, vy: Math.sin(sa) * sv + rock.vy, life: rand(.35, .8), max: .8, r: rand(.9, 1.9), color: i ? '#b2e8ff' : '#ffffff', glow: true, streak: 4, drag: 2.0 });
      }
    } else {
      const a = out + rand(-.55, .55), v = rand(14, 48);
      if (rock.material === 'Dusty' || Math.random() < .55) {
        (g.clouds ||= []).push({ x, y, vx: Math.cos(a) * v + rock.vx, vy: Math.sin(a) * v + rock.vy, r: rand(8, 15), grow: rand(16, 30), life: rand(1.2, 2.2), max: 2.2, color: rock.cols[0] });
      }
      for (let i = 0; i < 2; i++) {
        const sa = out + rand(-.8, .8), sv = rand(50, 150);
        g.particles.push({ x, y, vx: Math.cos(sa) * sv + rock.vx, vy: Math.sin(sa) * sv + rock.vy, life: rand(.28, .65), max: .65, r: rand(.9, 1.8), color: '#ffc978', glow: true, streak: 5, drag: 2.6 });
      }
    }
  }
  // What our own hit looks and sounds like straight away; the host's damage numbers follow.
  function hitFx(t, x, y, vx, vy, type = 'Energy') {
    if (shieldCovers(t, x, y)) { t.shield.flash = 1; impactFx(t, x, y, vx, vy, type, 'shield'); sfx('shield', x, y, 1, t); return; }
    const plate = t.armor?.[facingOf(t, x, y)];
    if (plate) plate.flash = 1;
    if (plate?.hp > 0) { impactFx(t, x, y, vx, vy, type, type === 'Kinetic' && glancing(t, x, y, vx, vy, plate.mult) ? 'deflect' : 'armor'); sfx('armor', x, y, 1, t); }
    else { impactFx(t, x, y, vx, vy, type, 'hull'); sfx('hull', x, y, 1, t); }
  }
  // Shots on a guest's screen: our own fly and hit here; everyone else's come from the host and only move on.
  function guestShots(dt) {
    const p = g.player, out = [];
    for (const s of g.shots) {
      if (s.from !== p) { s.x += s.vx * dt; s.y += s.vy * dt; out.push(s); continue; }
      s.life -= dt;
      const targets = foes('player', p), steps = g.rocks.length ? clamp(Math.ceil(Math.hypot(s.vx, s.vy) * dt / 5), 2, 12) : 2;
      let hit = null, cover = false, rock = null;
      for (let i = 0; i < steps && !hit && !cover && !rock; i++) {
        s.x += s.vx * dt / steps; s.y += s.vy * dt / steps;
        hit = targets.find(t => shieldCovers(t, s.x, s.y) || insideHull(t, s.x, s.y)) || null;
        if (!hit && g.props.length && propAt(s.x, s.y)) cover = true;
        if (!hit && !cover && g.rocks.length) rock = rockAt(s.x, s.y);
      }
      if (rock && !s.burst) { rockReport(rock, s.wi, s.x, s.y, s.vx, s.vy, 1); spark(s.x, s.y, '#ffd9a0', 3, -s.vx, -s.vy); continue; }
      if (s.burst && (hit || cover || s.life <= 0)) {
        burst(s, null);
        const t = hit || targets[0], d = t ? Math.hypot(t.x - s.x, t.y - s.y) || 1 : 0, at = t ? rayHit(s.x, s.y, (t.x - s.x) / d, (t.y - s.y) / d, d, t) : null;
        if (at && at.d <= s.burst) hitReport(t, s.wi, at.x, at.y, t.x - s.x, t.y - s.y, 1 - .5 * at.d / s.burst);
        continue;
      }
      if (cover) { spark(s.x, s.y, '#ffd9a0', 4, -s.vx, -s.vy); continue; }
      if (hit) { hitReport(hit, s.wi, s.x, s.y, s.vx, s.vy, 1); hitFx(hit, s.x, s.y, s.vx, s.vy, s.type); continue; }
      if (s.life > 0) out.push(s);
    }
    g.shots = out;
  }
  function guestStep(dt) {
    const p = g.player, net = g.net;
    // A gunner rides the helm's ship: it moves as the host says, and only the turret is theirs.
    const gunner = g.gunner != null;
    if (!gunner) p.input = p.hull > 0 && !g.paused && !g.ended ? pilotInput(g.keys, g.binds) : { thrust: 0, strafe: 0, turn: 0 };
    g.aim = screenToWorld(g.pointer.sx, g.pointer.sy);
    if (g.autoMine) autoMineStep(dt);
    // Our own ship is flown here at once and pulled towards the host's copy as snapshots arrive. Its guns fire here
    // too, so shots and beams leave the ship the moment you fire; what they hit goes to the host, which applies it.
    if (p.hull > 0) { if (!gunner) fly(p, dt); else { p.x += p.vx * dt; p.y += p.vy * dt; p.a = wrap(p.a + p.va * dt); } }
    g.enemy = focus();
    if (p.hull > 0 && !g.ended && !net.gone) fireWeapons(p, playerTarget(), dt);
    else for (const w of p.weapons) { w.beam = null; w.flash = Math.max(0, w.flash - dt * 6); }
    if (p.shield?.charging && !gunner) p.cap.hp = Math.max(0, p.cap.hp - Math.max(8, p.shield.max / CHARGE_TIME) * dt);
    else if (p.hull > 0 && !p.boosting && !gunner) p.cap.hp = Math.min(p.cap.max, p.cap.hp + p.cap.regen * dt * (g.nebulaFx?.capRegenMult || 1));
    for (const s of g.shots) if (s.from === p && !s.sent) { s.sent = true; net.shots.push([s.wi, r1(s.x - p.x), r1(s.y - p.y), r1(s.vx), r1(s.vy)]); }
    for (const c of [...g.crew, ...g.hostiles]) {
      if (c.hull <= 0) continue;
      c.x += c.vx * dt; c.y += c.vy * dt; c.a = wrap(c.a + c.va * dt);
      if (c.boosting) exhaust(c, true);
      else if (c.input?.thrust > 0 && Math.random() < .5) exhaust(c);
    }
    for (const c of [...g.crew, ...g.hostiles]) for (const w of c.weapons || []) w.flash = Math.max(0, w.flash - dt * 6);
    guestShots(dt);
    if (g.mining) guestMine(dt);
    for (const m of g.missiles) {
      m.x += m.vx * dt; m.y += m.vy * dt;
      if (m.barb) { if (Math.random() < .5) g.particles.push({ x: m.x, y: m.y, vx: rand(-6, 6), vy: rand(-6, 6), life: .3, max: .3, r: 1.2, color: m.color, glow: true }); }
      else if (Math.random() < .8) g.particles.push({ x: m.x, y: m.y, vx: rand(-8, 8), vy: rand(-8, 8), life: .7, max: .7, r: rand(1.5, 3), color: '#9a948c', smoke: true });
    }
    g.enemy = focus();
    fxStep(dt);
    // A wingman can charge their own drive and leave the squadron's fight.
    if (g.spooling && !g.ended && (g.spool += dt / spoolTime()) >= 1) endGame('retreat');
    if (net.gone) { if (!g.ended) netEnd(); }
    else {
      if ((net.sendT -= dt) <= 0) {
        net.sendT = INPUT_RATE;
        const k = !g.paused && p.hull > 0;
        guestSend({ t: 'in', i: [p.input.thrust, p.input.strafe, p.input.turn, p.input.boost ? 1 : 0, p.input.brake ? 1 : 0], a: [r1(g.aim.x), r1(g.aim.y)], d: k && g.pointer.down ? 1 : 0, d2: k && g.pointer.down2 ? 1 : 0, af: g.autofire ? 1 : 0,
          w: p.weapons.map(w => [r3(w.angle), w.beam ? r1(Math.hypot(w.beam.x1 - w.beam.x0, w.beam.y1 - w.beam.y0)) : 0, w.beam?.hit ? 1 : 0, w.starved ? 1 : 0]),
          c: r1(p.cap.hp), s: net.shots, h: net.hits, ...(net.rockHits.length ? { rh: net.rockHits } : {}) });
        net.shots = []; net.hits = []; net.rockHits = [];
      }
      if ((net.pingT -= dt) <= 0) { net.pingT = 2; guestSend({ t: 'ping', ts: performance.now() }); }
      if (!g.ended) arenaPanel();
    }
    if (g.ended) { g.ending += dt; if (g.ending >= 1.2 && g.dom.panel.hidden) showResult(); }
  }
  function guestMessage(m) {
    const net = g.net;
    if (m.t === 'snap') netApply(m);
    else if (m.t === 'say') say(m.text);
    else if (m.t === 'pong') net.lag = clamp((performance.now() - Number(m.ts)) / 2000 + .03, .03, .4);
    else if (m.t === 'join') say(m.name + ' is joining the arena.');
    else if (m.t === 'end') partyOver(m.o);
    else if (m.t === 'closed' || m.t === 'error') { net.gone = m.reason || m.text || 'The arena closed.'; netEnd(); }
  }
  function netApply(m) {
    const net = g.net, seen = new Set();
    // Ships first, so the effects below can find the ship they belong to.
    for (const rec of m.c || []) {
      let c = net.crafts.get(rec.n);
      if (!c) { c = netBuild(rec); if (!c) continue; net.crafts.set(rec.n, c); }
      seen.add(rec.n);
      netState(c, rec);
    }
    for (const e of m.ev || []) {
      if (e[0] === 'b') boom(e[1], e[2], e[3], Boolean(e[4]));
      else if (e[0] === 's') { if (!e[7] || e[7] !== g.player.nid) spark(e[1], e[2], e[3], e[4], e[5], e[6]); }
      else if (e[0] === 'a') { if (!e[6] || e[6] !== g.player.nid) Sound.play(e[1], { x: e[2], y: e[3], k: e[4], own: e[5] > 0 && e[5] === g.player.nid }); }
      else if (e[0] === 'f') float(e[1], e[2], e[3], e[4]);
      else if (e[0] === 'i') { if (!e[9] || e[9] !== g.player.nid) { const c = e[1] === g.player.nid ? g.player : net.crafts.get(e[1]); if (c) impactFx(c, e[2], e[3], e[4], e[5], e[6], e[7], e[8]); } }
      else if (e[0] === 'w') { const c = net.crafts.get(e[1]); if (c) wreck(c, e[2]); }
      else if (e[0] === 'j' && e[2] === g.player.nid) g.shake = Math.min(1.6, g.shake + e[1]);
      else if (e[0] === 'd' && g.mining) { dustCloud(e[1], e[2], 1); (g.waves ||= []).push({ x: e[1], y: e[2], t: 0 }); g.shake = Math.max(g.shake, .6); }
      else if (e[0] === 'o' && e[1] === g.player.nid && g.mining) creditOre(e[2]);
    }
    if (g.mining) mineApply(m);
    for (const [n, c] of net.crafts) if (!seen.has(n) && c !== g.player) net.crafts.delete(n);
    const all = [...net.crafts.values()];
    g.hostiles = all.filter(c => c.side !== 'player');
    g.crew = all.filter(c => c.side === 'player' && c !== g.player);
    const st = m.st || [];
    // Our own shots stay as they are; the host's copies of them are left out.
    const mine = g.shots.filter(s => s.from === g.player);
    g.shots = mine.concat((m.s || []).filter(r => !r[5] || r[5] !== g.player.nid || (g.gunner != null && r[6] !== g.gunner)).map(([x, y, vx, vy, i]) => { const [color, width, length, glob] = st[i] || ['#fff', 2, 10, 0]; return { x, y, vx, vy, color, width, length, glob: Boolean(glob) }; }));
    g.missiles = (m.m || []).map(([x, y, a, vx, vy, barb, color, mine]) => ({ x, y, a, vx, vy, barb: Boolean(barb), color: color || undefined, owner: mine ? 'player' : 'enemy' }));
    g.kills = m.k || 0;
    // Leviathans follow the host's. A new one is laid out as the host has it, so nobody is nudged by a body they don't see.
    const levs = (m.lev || []).filter(r => Array.isArray(r) && r.length >= 4 && r.length < 40 && r.every(Number.isFinite)).slice(0, 2);
    g.leviathans.length = Math.min(g.leviathans.length, levs.length);
    levs.forEach(([x, y, a, phase, ...shape], i) => { Object.assign(g.leviathans[i] ??= spawnLeviathan(null, { x, y, a, shape }), { netSync: { x, y, a }, phase }); });
    if (g.arena) { g.arena.wave = m.wave || 0; g.arena.best = m.best || 0; }
    if (g.arena && g.arena.auto !== Boolean(m.auto)) { g.arena.auto = Boolean(m.auto); g.dom.root.querySelector('[data-sc="waves"]')?.setAttribute('aria-pressed', String(g.arena.auto)); }
    g.pvp = Boolean(m.pvp);
    arenaTally();
  }
  function mineApply(m) {
    const net = g.net, map = net.rockMap;
    for (const [id, x, y, a, vx, vy, va, material, kind, minerals, richness, hardness, seed, nest, chunks, geode, fractured] of m.rk || []) {
      if (!ROCK[material] || !Array.isArray(chunks)) continue;
      const parts = chunks.map(([cx, cy, r, hp, hp0, spin, tone, glint, verts]) => ({ x: cx, y: cy, r, hp, hp0, area: hp0, flash: 0, spin, tone, glint: Boolean(glint), verts }));
      let rock = map.get(id);
      const state = { rock: true, nid: id, x, y, a, vx, vy, va, material, kind, minerals: minerals || [], richness, hardness, seed, density: ROCK[material].density,
        nest: nest > 0 ? nest : 0, woke: nest < 0, chunks: parts, geode: Boolean(geode), fractured:Boolean(fractured) };
      if (rock) {
        // A chunk broke off: what was there shows as grit here.
        if (parts.length < rock.chunks.length) spark(x, y, ROCK[material].colors[0], 6);
        Object.assign(rock, state); rock.sprite = null; rock.extN = -1;
      } else {
        rock = Object.assign(state, { flash: 0, hull: 1, scanned: false });
        map.set(id, rock); g.rocks.push(rock);
      }
      measure(rock); rock.area0 ??= rock.area; paintRock(rock);
    }
    for (const [id, hps] of m.rh || []) {
      const rock = map.get(id);
      if (!rock || !Array.isArray(hps)) continue;
      rock.chunks.forEach((ch, i) => { const hp = Number(hps[i]); if (!Number.isFinite(hp)) return; if (hp < ch.hp - .01) ch.flash = 1; ch.hp = hp; });
      measure(rock);
    }
    for (const [id, x, y, a, vx, vy, va] of m.rp || []) { const rock = map.get(id); if (rock) Object.assign(rock, { x, y, a, vx, vy, va }); }
    if (m.rx?.length) { for (const id of m.rx) { const rock = map.get(id); if (rock) { rock.gone = true; map.delete(id); } } g.rocks = g.rocks.filter(r => !r.gone); }
    if (m.cm !== undefined) g.comet = m.cm ? { x: m.cm[0], y: m.cm[1], vx: m.cm[2], vy: m.cm[3] } : null;
    if (m.or) g.ore = m.or.map(([x, y, mineral]) => ({ x, y, vx: 0, vy: 0, mineral, color: MINERAL_TINT[mineral] || '#ffd27a', t: 1 }));
    if (m.cg) g.charges = m.cg.map(([x, y, fuse]) => ({ x, y, fuse, beep: fuse, rock: null }));
  }
  function netBuild(rec) {
    try {
      if (rec.p) {
        let subject;
        try { subject = simSubject(g.options.state, rec.lo); } catch { subject = g.options.state; }
        return Object.assign(playerCraft(subject, true, false), { nid: rec.n, name: rec.name, score: { kills: 0, deaths: 0 } });
      }
      const c = rec.k === 'Fauna' ? faunaCraft(rec.c === 'maw' ? 'maw' : 'gnawer') : enemyCraft(rec.k, (ENEMY_CLASSES[rec.k] || []).find(x => x.id === rec.c));
      c.nid = rec.n;
      return c;
    } catch { return null; }
  }
  function netState(c, rec) {
    const own = c === g.player, net = g.net, gunner = own && g.gunner != null;
    if (own && !gunner && rec.h > 0 && c.hull > 0) {
      // Where the host has us, moved on by the delay, then a third of the way there each snapshot.
      const lag = net.lag, tx = rec.x + rec.vx * lag, ty = rec.y + rec.vy * lag, far = Math.hypot(tx - c.x, ty - c.y) > 160, k = far ? 1 : .3;
      c.x += (tx - c.x) * k; c.y += (ty - c.y) * k; c.vx += (rec.vx - c.vx) * k; c.vy += (rec.vy - c.vy) * k;
      c.a = wrap(c.a + wrap(rec.a + rec.va * lag - c.a) * k);
    } else {
      c.x = rec.x; c.y = rec.y; c.a = rec.a; c.vx = rec.vx; c.vy = rec.vy; c.va = rec.va;
      if (!own || gunner) { c.input = { thrust: rec.i[0], strafe: rec.i[1], turn: 0 }; c.boosting = Boolean(rec.i[2]); }
    }
    if (own && rec.h <= 0 && !c.downed) { c.downed = true; c.downAt = g.t; }
    if (own && rec.h > 0 && c.downed) { c.downed = false; panelDown(); }
    // Clients receive the host's armor values instead of running strike locally.
    if (own && g.decks?.visible && rec.h > 0 && c.hull > 0) {
      const side = FACINGS.find((f,i) => c.armor[f].hp - rec.ar[i] > .01);
      if (side || rec.h < c.hull) g.decks.hit(side, null, null, rec.h < c.hull);
    }
    if (own && g.comms && rec.h > 0 && rec.h < c.hull) {
      // Only name a side if the snapshot leaves exactly one exposed.
      const exposed = FACINGS.filter((f, i) => rec.ar[i] === 0);
      reportHullDamage(c.hull, rec.h, exposed.length === 1 ? exposed[0] : null);
    }
    if (own && c.shield?.hp > 0 && rec.sh?.[0] === 0) g.comms?.say('shieldDown');
    c.hull = rec.h;
    FACINGS.forEach((f, i) => { if (c.armor[f]) c.armor[f].hp = rec.ar[i]; });
    if (rec.sh && c.shield) { const [hp, up, dir, flash, overload, charging] = rec.sh; Object.assign(c.shield, { hp, up: Boolean(up), dir, flash, overload, charging: Boolean(charging) }); }
    (rec.w || []).forEach((wr, i) => {
      const w = c.weapons?.[i];
      if (!w) return;
      // Our own guns run here; only the host's word on ammunition counts.
      if (own && (!gunner || i === g.gunner)) { w.dry = Boolean(wr[5]); return; }
      w.angle = wr[0]; w.flash = Math.max(w.flash, wr[1]); w.cooldown = wr[3]; w.starved = Boolean(wr[4]); w.dry = Boolean(wr[5]);
      w.beam = wr[2] ? { x0: wr[2][0], y0: wr[2][1], x1: wr[2][2], y1: wr[2][3], hit: Boolean(wr[2][4]) } : null;
    });
    if (rec.p) { if (!own || gunner) c.cap.hp = rec.cap; if (rec.am) c.ammo = rec.am; c.score = { kills: rec.sc?.[0] || 0, deaths: rec.sc?.[1] || 0 }; c.name = rec.name || c.name; }
    else { c.latched = rec.lat ? c.latched || {} : null; c.sucking = Boolean(rec.su); c.gulp = rec.gu || 0; }
  }

  // ---------- Endings ----------
  function endGame(outcome) {
    if (g.ended) return;
    if (g.party && g.net?.host) hostSend(null, { t: 'end', o: outcome });
    g.ended = outcome; g.ending = 0; g.spooling = false; g.paused = false; g.pointer.down = g.pointer.down2 = false;
    g.dom.root.classList.add('sc-ended');
    g.dom.panel.hidden = true;
    const p = g.player, e = g.enemy;
    if (g.operation && outcome === 'victory') { say('Objective complete.'); Sound.play('victory', {own:true}); }
    else if (outcome === 'victory' && (g.talked || g.lastOut === 'fled')) {
      say(g.talked ? g.talked.line : 'The last of them jumped away. The system is yours.');
      Sound.play('kill', { own: true, k: .6 });
    } else if (outcome === 'victory') {
      const swarm = g.hostiles.length > 1;
      if (g.captainOut === 'killed') say(capShip().tag + ' is dead. The bounty is yours.'); else say(swarm ? (g.ambush ? 'The last pirate is breaking up. The ambush is broken.' : 'The swarm is broken.') : 'The ' + e.name.toLowerCase().replace(/^the /, '') + (e.kind === 'Alien' || e.kind === 'Fauna' ? ' is coming apart.' : ' is breaking up.'));
      Sound.play('victory', { own: true });
      for (let i = 0; i < (swarm ? 1 : 5); i++) setTimeout(() => g && boom(e.x + rand(-30, 30) * e.L / 200, e.y + rand(-30, 30) * e.L / 200, (1 + i * .2) * clamp(e.L / 220, .4, 2.2)), i * 260);
    }
    if (outcome === 'defeat' && (!g.operation || p.hull <= 0)) {
      say(g.arena ? 'Ship destroyed.' : 'Hull failure. Emergency jump.'); boom(p.x, p.y, 1.2); wreck(p, 1.3); g.shake = 1.6;
      for (let i = 1; i < 4; i++) setTimeout(() => g && boom(p.x + rand(-.4, .4) * p.L, p.y + rand(-.4, .4) * p.L, .5 + i * .15), i * 220);
    }
    // Capture the departure pose once. Never move the simulation or cargo to animate the exit.
    if (outcome === 'retreat' && g.spool >= 1) {
      g.jumpExit = { x:p.x, y:p.y, a:p.a };
    }
    if (g.trafficLost) say(g.contact.name + ' lost. Rescue failed.');
    else if (outcome === 'retreat') { say(g.spooling || g.spool >= 1 ? 'Jump drive engaged.' : g.mining && g.practice ? 'Mining run ended.' : g.practice ? 'Practice ended.' : 'Jump drive engaged.'); if(g.jumpExit)Sound.play('jumpRelease',{own:true}); }
  }
  const capShip = () => g.hostiles.find(h => h.captain) || { tag: 'The captain', captain: { reward: 0 } };
  const haulText = haul => Object.entries(haul).sort((a, b) => b[1] - a[1]).map(([mineral, n]) => n + ' × ' + mineral).join(', ');
  function showResult() {
    const p = g.player, hull = Math.ceil(Math.max(1, p.hull)) + '/' + p.hullMax, haul = haulText(g.haul);
    const text = g.operation ? [g.ended === 'victory' ? 'Objective complete' : g.ended === 'retreat' ? 'Disengaged' : 'Operation failed', g.operation.title+' · Hull '+hull] : g.party && guest() ? partyResult() : g.arena ? [g.net?.gone ? 'Arena closed' : 'Arena over', g.net?.gone ? g.net.gone + ' ' + arenaSummary() : arenaSummary()]
      : g.contact ? {
        victory: g.contact.side === 'player' ? ['Rescue successful', esc(g.contact.name) + ' is clear of the pirates. Hull ' + hull + '.']
          : ['Target destroyed', esc(g.contact.name) + ' has broken up. Hull ' + hull + '.'],
        defeat: ['Emergency jump', 'Hull failure. Your ship escaped with 1 hull.'],
        retreat: g.trafficLost ? ['Rescue failed', esc(g.contact.name) + ' was destroyed. No reward. Hull ' + hull + '.']
          : ['Disengaged', 'You broke off contact with ' + esc(g.contact.name) + '. Hull ' + hull + '.'],
      }[g.ended]
      : g.mining && g.practice ? ['Mining run over', (haul ? 'Hauled ' + haul + '. ' : 'Nothing hauled. ') + (g.kills ? 'Gnawers killed: ' + g.kills + '. ' : '') + 'Nothing is saved from the simulator.']
      : g.mining ? {
        retreat: ['Back in orbit', (haul ? 'Hauled ' + haul + '. It loads into the freight hold when you return to the console. ' : 'Nothing hauled. ') + (g.raidKills ? 'Raiders destroyed: ' + g.raidKills + '. ' : '') + 'Hull ' + hull + '.'],
        defeat: ['Emergency jump', 'Hull failure. The haul was lost and the ship escaped with 1 hull. Land at homebase or a port for repairs.'],
      }[g.ended] || ['Back in orbit', 'Hull ' + hull + '.']
      : g.ambush && !g.practice ? {
        victory: ['Ambush broken', 'The pirates are scattered and the ' + g.ambush.what + ' is yours to search. Its salvage and the pirates\' loot load when you return to the console. Hull ' + hull + '.'],
        defeat: ['Emergency jump', 'The ship escaped with 1 hull. The pirates still hold the ' + g.ambush.what + '. Land at homebase or a port for repairs.'],
        retreat: ['Disengaged', 'You broke off. The pirates still hold the ' + g.ambush.what + '. Hull ' + hull + '.'],
      }[g.ended]
      : g.practice ? ['Practice over', g.kills ? (g.enemy?.kind === 'Dummy' ? 'Dummies destroyed: ' : 'Kills: ') + g.kills + '.' : 'Nothing is saved from the simulator.']
      : g.talked ? [g.talked.title, g.talked.text + (g.captainId ? ' The captain got away, and the bounty on them will grow.' : '')]
      : g.captainOut && g.ended === 'victory' ? (g.captainOut === 'killed'
        ? ['Bounty claimed', capShip().tag + ' is dead. The bounty of ' + capShip().captain.reward + ' Mr and the contents of their hold are paid out when you return to the console. Hull ' + hull + '.']
        : ['Captain escaped', capShip().tag + ' got away; the patrol is broken but the bounty stays open and will grow. Salvage is loaded when you return to the console. Hull ' + hull + '.'])
      : g.options.state?.battle?.raid ? {
        victory: ['Raider destroyed', 'The kill counts towards the clan\'s defence of the base. Hull ' + hull + '.'],
        defeat: ['Emergency jump', 'The ship escaped with 1 hull. The raiders are still at the base.'],
        retreat: ['Disengaged', 'You broke off the sortie. Hull ' + hull + '.'],
      }[g.ended] : {
      victory: g.fled ? ['Pirates routed', (g.hostiles.some(h => h.hull <= 0 && !h.fled) ? 'You destroyed ' + g.hostiles.filter(h => h.hull <= 0 && !h.fled).length + ' and the rest ran. ' : 'They ran. ') + 'Salvage is loaded when you return to the console. Hull ' + hull + '.']
        : [g.hostiles.length > 1 ? 'Pirates destroyed' : (g.enemy?.kind === 'Alien' ? 'Alien destroyed' : 'Patrol defeated'), 'Salvage is loaded when you return to the console. Hull ' + hull + '.'],
      defeat: ['Emergency jump', 'The ship escaped with 1 hull. Land at homebase or a port for repairs.'],
      retreat: ['Disengaged', 'The patrol remains in the system. Hull ' + hull + '.'],
    }[g.ended];
    const panel = g.dom.panel;
    const again = g.mining && !g.mining.showcase && !g.net && g.ended === 'retreat' && (g.practice || g.options.again);
    const stats = g.mining && g.run && g.ended !== 'defeat' ? runSummary() : '';
    panel.innerHTML = '<h2>' + text[0] + '</h2><p>' + text[1] + '</p>' + stats + '<div class="actions">' +
      (again ? '<button type="button" data-sc="mine-again" class="primary">Go again</button>' : '') +
      '<button type="button" data-sc="finish"' + (again ? '' : ' class="primary"') + '>Return to console</button></div>';
    panel.hidden = false;
    panel.querySelector('button').focus();
  }
  function finish(again = false) {
    if (!g) return;
    const result = { outcome: g.ended || 'retreat', hull: Math.max(1, Math.ceil(g.player.hull)), absorbed: Math.round(g.absorbed), ammo: { ...g.player.ammo }, haul: { ...g.haul } };
    result.raidKills = g.raidKills || 0; result.raiders = g.mining?.raiders || 0; result.down = g.player.hull <= 0;
    // Talked out of a fight: tribute paid, a bluff that worked, or a hail ignored.
    if (g.talked) { result.outcome = g.talked.outcome; result.haggled = Boolean(g.talked.haggled); result.hull = g.player.hullStart ?? result.hull; }
    if (g.trafficLost) result.trafficLost = true;
    result.mercDown = Boolean(g.mercDown);
    if (g.captainId) { result.captainId = g.captainId; result.captain = g.captainOut || null; }
    result.again = again;
    const callback = g.practice && !g.operation ? null : g.options.onEnd, reopen = again && g.practice ? g.fresh : null;
    // A practice ring is picked at random: going again keeps the same one.
    if (reopen?.mining && !reopen.mining.ringId) reopen.mining.ringId = g.mining.ringId;
    close();
    callback?.(result);
    // A practice run starts over at once; a real one goes back in once the haul is unloaded (see app.js).
    if (reopen) open(reopen);
  }
  function close() {
    if (!g) return;
    if (g.net) { g.net.closing = true; g.net.ticker?.terminate(); try { g.net.ws.close(); } catch {} }
    cancelAnimationFrame(g.frame);
    removeEventListener('resize', g.onResize);
    removeEventListener('keydown', g.onKey);
    removeEventListener('keyup', g.onKey);
    removeEventListener('blur', g.onBlur);
    document.removeEventListener('visibilitychange', g.onVisibility);
    g.comms?.close();
    g.decks?.close();
    g.dom.root.remove();
    document.documentElement.style.overflow = g.overflow || '';
    Sound.stop();
    g = null;
  }

  // ---------- Drawing ----------
  function camera() {
    if (g.approach) return g.cam = EncounterFlight.camera(g);
    if (g.jumpExit && g.cam) return g.cam;
    // Bigger hulls pull the camera back so a capital ship still leaves room to fight.
    const p = g.player;
    let scale = Math.min(g.w, g.h) / 640 * g.zoom * clamp(Math.sqrt(104 / p.L), .5, 1);
    // In a straight fight the camera leans toward the target and pulls back (up to a point) to keep it on screen.
    const e = !g.operation && !g.mining && !g.arena && !g.party && g.enemy && live(g.enemy) && !g.enemy.fleeing ? g.enemy : null;
    let fx = 0, fy = 0;
    if (e) {
      const dx = e.x - p.x, dy = e.y - p.y, need = Math.max(Math.abs(dx) / (g.w * .42), Math.abs(dy) / (g.h * .38)) * scale;
      if (need > 1) scale /= Math.min(need, 1.5);
      const d = Math.hypot(dx, dy), pull = Math.min(.35, 900 / Math.max(1, d) * .35);
      if (d < 1600) { fx = dx * pull; fy = dy * pull; }
    }
    g.camScale = g.camScale ? g.camScale + (scale - g.camScale) * .05 : scale;
    scale = g.camScale;
    const px = (g.pointer.sx - g.w / 2) / scale, py = (g.pointer.sy - g.h / 2) / scale;
    const cx = p.x + fx + clamp(px, -400, 400) * .25, cy = p.y + fy + clamp(py, -400, 400) * .25;
    g.cam = g.cam ? { x: g.cam.x + (cx - g.cam.x) * .12, y: g.cam.y + (cy - g.cam.y) * .12, scale } : { x: cx, y: cy, scale };
    return g.cam;
  }
  function screenToWorld(sx, sy) {
    const c = g.cam || { x: 0, y: 0, scale: 1 };
    return { x: c.x + (sx - g.w / 2) / c.scale, y: c.y + (sy - g.h / 2) / c.scale };
  }
  function draw() {
    const lit = String(Boolean(g.player.boosting)), boostButton = g.dom.root.querySelector('[data-sc="boost"]');
    if (boostButton && boostButton.getAttribute('aria-pressed') !== lit) boostButton.setAttribute('aria-pressed', lit);
    const { ctx, canvas } = g.dom, w = g.w, h = g.h;
    ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
    const cam = camera();
    // Background: the encounter's object, with a slow parallax drift.
    // The backdrop is stored at device resolution: draw it untransformed at a whole-pixel offset.
    const bg = g.background, k = g.dpr, mx = (bg.width / k - w) / 2, my = (bg.height / k - h) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, Math.round((-mx - clamp(cam.x * .02, -mx, mx)) * k), Math.round((-my - clamp(cam.y * .02, -my, my)) * k));
    ctx.setTransform(k, 0, 0, k, 0, 0);
    if (g.mining && !g.mining.showcase) farRocks(ctx, cam, 0);
    if (g.drifters) farDrifters(ctx, cam);
    dust(ctx, cam, .12, 70, 1.1, '#b9c6dd55');
    if (g.mining && !g.mining.showcase && !g.lowFx) farRocks(ctx, cam, 1);
    dust(ctx, cam, .35, 50, 1.4, '#c8d4ee77');
    // Inside a ring, grit and pebbles stream past at every depth.
    if (g.mining) { const [light, mid] = ROCK[g.mining.material].colors; dust(ctx, cam, .55, 34, 1.5, light + '55'); if (!g.lowFx) dust(ctx, cam, .78, 46, 2.4, mid + '66'); }
    ctx.save();
    const shake = reducedMotion() ? 0 : g.shake * 6;
    ctx.translate(w / 2 + rand(-shake, shake), h / 2 + rand(-shake, shake));
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-cam.x, -cam.y);
    boundary(ctx);
    if (g.approach) EncounterFlight.draw(ctx, g.approach, cam.scale);
    for (const q of g.particles) if (q.smoke) { ctx.globalAlpha = (q.thick ? .55 : .35) * q.life / q.max; disc(ctx, q.x, q.y, q.r * (2 - q.life / q.max), q.color); }
    ctx.globalAlpha = 1;
    const p = g.player;
    if (g.mining) {
      if (!g.mining.showcase) ringHaze(ctx, cam);
      else showcaseLabels(ctx, cam);
      for (const r of g.rocks) if (r.geode && onScreen(r.x, r.y, r.r * 2 * cam.scale)) {
        const tint = MINERAL_TINT[r.minerals[0]?.mineral] || '#ffd27a', s = r.r * (1.7 + .05 * Math.sin(g.t * .6 + r.seed * 9));
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .32;
        ctx.drawImage(blob(tint, GLOW_STOPS), r.x - s, r.y - s, s * 2, s * 2);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      }
      for (const r of g.rocks) {
        const sp = Math.hypot(r.vx, r.vy);
        if (!r.meteor || sp < 150 || !onScreen(r.x, r.y, 300)) continue;
        // A burning streak behind a meteor: glow stamps that shrink and fade down the trail.
        const len = Math.min(300, sp * .5), ux = r.vx / sp, uy = r.vy / sp;
        ctx.globalCompositeOperation = 'lighter';
        const stamps = g.lowFx ? 5 : 9;
        for (let i = 0; i < stamps; i++) {
          const k = i / stamps, s = r.r * (2.4 - k * 1.7);
          ctx.globalAlpha = (1 - k) * .55;
          ctx.drawImage(blob(i < 3 ? '#fff0c8' : '#ff9a4a', GLOW_STOPS), r.x - ux * len * k - s, r.y - uy * len * k - s, s * 2, s * 2);
        }
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      }
      const comet = g.event?.kind === 'comet' ? g.event : g.comet;
      if (comet && onScreen(comet.x, comet.y, 600)) {
        const sp = Math.hypot(comet.vx, comet.vy) || 1, ux = comet.vx / sp, uy = comet.vy / sp;
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 9; i >= 0; i--) {
          const s = 70 - i * 5, wob = Math.sin(g.t * 3 + i) * 6 * i;
          ctx.globalAlpha = (1 - i / 10) * .8;
          ctx.drawImage(blob(i ? '#9fd8ff' : '#f2fbff', GLOW_STOPS), comet.x - ux * i * 46 - uy * wob - s, comet.y - uy * i * 46 + ux * wob - s, s * 2, s * 2);
        }
        ctx.globalAlpha = 1; disc(ctx, comet.x, comet.y, 9, '#ffffff');
        ctx.globalCompositeOperation = 'source-over';
      }

      g.rockBudget = g.lowFx ? 2 : 6; drawFrags(ctx); for (const rock of g.rocks) drawRock(ctx, rock, cam);
      if (g.event?.kind === 'derelict') {
        const c = g.event.craft;
        ctx.globalAlpha = .82; drawCraft(ctx, c); ctx.globalAlpha = 1;
        if (!g.event.looted && Math.sin(g.t * 4) > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(blob('#ff5a3a', GLOW_STOPS), c.x - 40, c.y - 40, 80, 80); ctx.globalCompositeOperation = 'source-over'; disc(ctx, c.x, c.y, 4, '#ffb0a0'); }
      }
      // Blast dust hangs over the rock and slowly thins out.
      if (g.clouds?.length) fogLayer('cloudFog', ctx, cam, f => { for (const c of g.clouds) {
        const k = Math.min(1, (c.max - c.life) / .35) * Math.min(1, c.life / 3);
        f.globalAlpha = .55 * k; f.drawImage(blob(c.color, DUST_STOPS), c.x - c.r, c.y - c.r, c.r * 2, c.r * 2);
      } });
      ctx.globalAlpha = 1;
      // Pictures of rock that has been out of sight a while are let go.
      if (g.t - (g.spriteSweep || 0) > 2) { g.spriteSweep = g.t; for (const r of g.rocks) if (r.sprite && g.t - (r.sprite.used ?? g.t) > 4) r.sprite = null; }
    }
    for (const q of g.particles) if (q.chip) { ctx.globalAlpha = Math.min(1, 1.5 * q.life / q.max); ctx.fillStyle = q.color; ctx.fillRect(q.x - q.r / 2, q.y - q.r / 2, q.r, q.r); }
    ctx.globalAlpha = 1;
    if (g.drifters) for (const d of g.drifters.near) if (onScreen(d.x, d.y, d.L * cam.scale)) drawDrifter(ctx, d, d.x, d.y, 1, .94);
    for (const L of g.leviathans) drawLeviathan(ctx, L, cam);
    // Latched gnawers ride on top of the hull they are chewing.
    for (const prop of g.props) drawProp(ctx, prop);
    for (const h of g.hostiles) if (live(h) && !h.latched) drawCraft(ctx, h);
    if (g.arena || g.party) for (const c of pilots()) if (c !== p && c.hull > 0) drawCraft(ctx, c);
    if (g.jumpExit) drawJumpExit(ctx, p);
    else if (p.hull > 0 || (!g.arena && !g.party && g.ended !== 'defeat')) {
      drawCraft(ctx, p);
      if (g.spooling) drawDriveCharge(ctx, p);
    }
    for (const a of g.allies || []) if (a.hull > 0) drawCraft(ctx, a);
    for (const h of g.hostiles) if (live(h) && h.latched) drawCraft(ctx, h);
    for (const wr of g.wrecks) drawWreck(ctx, wr);
    if (g.operation || g.crew?.length || g.allies?.length) nameTags(ctx, cam);
    if (g.operation) drawOperation(ctx,cam);
    if (g.marked) drawMark(ctx,cam);
    if (g.mining) miningOverlay(ctx, cam);
    ctx.globalCompositeOperation = 'lighter';
    for (const s of g.shots) {
      // Bile and spore pods are wobbling globs, not streaks.
      if (s.glob) {
        const r = s.width * (.8 + .15 * Math.sin(g.t * 30 + s.x));
        ctx.globalAlpha = .35; disc(ctx, s.x, s.y, r * 2.2, s.color);
        ctx.globalAlpha = 1; disc(ctx, s.x, s.y, r, s.color); disc(ctx, s.x - r * .25, s.y - r * .25, r * .4, '#f4ffe6');
        continue;
      }
      const sp = Math.hypot(s.vx, s.vy), ux = s.vx / sp, uy = s.vy / sp;
      ctx.strokeStyle = s.color; ctx.lineCap = 'round';
      ctx.globalAlpha = .22; ctx.lineWidth = s.width * 4.4;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - ux * s.length * .8, s.y - uy * s.length * .8); ctx.stroke();
      ctx.globalAlpha = .55; ctx.lineWidth = s.width * 2.2;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - ux * s.length, s.y - uy * s.length); ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineWidth = s.width * .9; ctx.strokeStyle = '#fff8ea';
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - ux * s.length * .7, s.y - uy * s.length * .7); ctx.stroke();
      if (!g.lowFx) { ctx.globalAlpha = .5; ctx.drawImage(blob(s.color, GLOW_STOPS), s.x - s.width * 4, s.y - s.width * 4, s.width * 8, s.width * 8); }
    }
    ctx.lineCap = 'round';
    for (const q of g.particles) {
      if (q.smoke || q.chip) continue;
      const a = q.life / q.max;
      ctx.globalAlpha = a;
      if (q.streak) {
        const sp = Math.hypot(q.vx, q.vy) || 1;
        ctx.strokeStyle = q.color; ctx.lineWidth = q.r;
        ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx / sp * q.streak, q.y - q.vy / sp * q.streak); ctx.stroke();
      } else if (q.ring) {
        ctx.strokeStyle = q.color; ctx.lineWidth = 3 * a + .6;
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r + q.ring * (1 - a), 0, TAU); ctx.stroke();
      } else disc(ctx, q.x, q.y, q.r, q.color);
    }
    drawZaps(ctx);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    for (const m of g.missiles) drawMissile(ctx, m);
    ctx.textAlign = 'center';
    // Damage numbers scale with the hit and pop when they land; labels call out the big moments.
    const inv = 1 / cam.scale;
    for (const t of g.texts) {
      ctx.globalAlpha = clamp(t.life / .5, 0, 1);
      if (t.pop > 0) t.pop = Math.max(0, t.pop - .08);
      const pop = 1 + (t.pop || 0) * .5;
      if (t.label) {
        const size = 15 * inv * clamp(1 + (t.max - t.life) * 3, 1, 1.25);
        ctx.font = '800 ' + size + 'px system-ui,sans-serif';
        ctx.fillStyle = '#000c'; ctx.fillText(t.label, t.x + 1.5 * inv, t.y + 1.5 * inv);
        ctx.fillStyle = t.color; ctx.fillText(t.label, t.x, t.y);
        continue;
      }
      const v = Math.max(1, Math.round(t.value)), size = clamp(13 + Math.sqrt(v) * 1.6, 13, 34) * pop * clamp(inv, .8, 1.6);
      ctx.font = '800 ' + size + 'px ui-monospace,monospace';
      ctx.fillStyle = '#000c'; ctx.fillText(v, t.x + 1.5, t.y + 1.5);
      ctx.fillStyle = t.pop > .5 ? '#ffffff' : t.color; ctx.fillText(v, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    // Taking hull damage reddens the edges of the screen; a critical hull keeps them pulsing.
    const crit = g.player.hull > 0 && g.player.hull < g.player.hullMax * .3 && !g.ended;
    const hurt = Math.max(g.hurt || 0, crit ? .35 + .25 * Math.sin(g.t * 6) : 0);
    if (hurt > .02) {
      const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .35, w / 2, h / 2, Math.max(w, h) * .75);
      grad.addColorStop(0, 'rgba(255,30,20,0)'); grad.addColorStop(1, 'rgba(255,30,20,' + Math.min(.6, hurt * .75) + ')');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    }
    if (g.flash > 0) { ctx.fillStyle = 'rgba(255,220,170,' + g.flash * .25 + ')'; ctx.fillRect(0, 0, w, h); g.flash = Math.max(0, g.flash - .03); }
    // Hide the native pointer only when this frame draws its replacement.
    // The full-screen canvas still receives hover outside the result panel.
    const showReticle = !g.approach && !g.jumpExit && !g.ended && !g.paused && g.dom.panel.hidden;
    const cursor = showReticle ? 'none' : 'default';
    if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    if (g.jumpExit) return;
    if (g.approach) {
      EncounterFlight.hud(ctx, g);
      EncounterFlight.update(g);
      return;
    }
    hud(ctx, w, h, showReticle);
    if (g.operation && !g.ended) operationHud(ctx,w,h);
    warnings(ctx, w, h);
  }
  // Flashing warning strips under the top of the screen while the shields are down or the hull is critical.
  function warnings(ctx, w, h) {
    const list = [];
    if (g.warn?.hull) list.push(['HULL CRITICAL', '#ff3b2f']);
    if (g.warn?.shield) list.push(['SHIELDS DOWN', '#3fb8ff']);
    if (!list.length || (g.hail && g.hail.stage !== 'done')) return;
    const on = Math.sin(g.t * 9) > -.3;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 15px system-ui,sans-serif';
    list.forEach(([text, color], i) => {
      const y = 150 + i * 34, bw = 230;
      ctx.globalAlpha = on ? .9 : .35;
      ctx.fillStyle = '#0b0608cc'; ctx.fillRect(w / 2 - bw / 2, y - 13, bw, 26);
      ctx.fillStyle = color; ctx.fillRect(w / 2 - bw / 2, y - 13, 6, 26); ctx.fillRect(w / 2 + bw / 2 - 6, y - 13, 6, 26);
      // Hazard stripes along the strip edges.
      ctx.globalAlpha *= .6;
      for (let x = -bw / 2 + 10; x < bw / 2 - 10; x += 14) { ctx.beginPath(); ctx.moveTo(w / 2 + x, y + 13); ctx.lineTo(w / 2 + x + 7, y + 13); ctx.lineTo(w / 2 + x + 12, y + 9); ctx.lineTo(w / 2 + x + 5, y + 9); ctx.closePath(); ctx.fill(); }
      ctx.globalAlpha = on ? 1 : .45;
      ctx.fillStyle = color; ctx.fillText('⚠ ' + text + ' ⚠', w / 2, y - 1);
    });
    ctx.restore();
  }
  // Rocks are lit from one side in world space, so the light stays put as they turn. Each chunk is drawn on its own,
  // so the seams show, worn chunks darken and crack, and a fresh hit flashes the chunk it struck.
  function solidPath(ctx, rock, k) {
    for (const ch of rock.chunks) chunkPath(ctx, ch, k);
    // Discs under the chunks close the gaps in a big rock; a shard keeps its own jagged outline.
    for (const ch of rock.chunks) { if (ch.shard) continue; const r = chunkR(ch) * 1.15; ctx.moveTo(ch.x * .78 + r, ch.y * .78); ctx.arc(ch.x * .78, ch.y * .78, r, 0, TAU); }
  }
  function chunkPath(ctx, ch, k) {
    const n = ch.verts.length, r = chunkR(ch) * k;
    for (let i = 0; i < n; i++) {
      const a = ch.spin + i / n * TAU, x = ch.x + Math.cos(a) * r * ch.verts[i], y = ch.y + Math.sin(a) * r * ch.verts[i];
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
  }
  // Where a chunk's ore flecks sit. The cached picture draws them; the live overlay makes them glitter.
  function fleckSpots(rock, ch, fn) {
    if ((ch.spin * 7.3 % 1) >= .12 + rock.richness * .3) return;
    const r = chunkR(ch);
    for (let i = 0; i < 4; i++) {
      const a = ch.spin * (5 + i * 3.1), d = r * (.12 + .55 * ((ch.spin * (i + 2) * 3.7) % 1));
      fn(ch.x + Math.cos(a) * d, ch.y + Math.sin(a) * d, Math.max(.7, r * (.035 + .025 * (i % 2))), i);
    }
  }
  // Each rock keeps a picture of itself at about screen resolution. It is painted again only when the rock loses
  // chunk health, gets scanned, turns far enough that its lighting would show, or the zoom changes a lot.
  function rockSprite(rock, k) {
    if (rock.extN !== rock.chunks.length) {
      let ext = 4;
      for (const ch of rock.chunks) ext = Math.max(ext, Math.hypot(ch.x, ch.y) + chunkR(ch) * (rock.material === 'Dusty' ? 1.35 : 1.25));
      rock.ext = ext + 3; rock.extN = rock.chunks.length;
    }
    // A huge rock up close (or on a dense phone screen) gets its picture at a capped resolution, scaled up, rather
    // than being painted from scratch every frame.
    let size = Math.ceil(rock.ext * 2 * k);
    if (size > 1024) { k *= 1024 / size; size = 1024; }
    let hp = 0; for (const ch of rock.chunks) hp += ch.hp;
    const shape = rock.chunks.length + '/' + (rock.scanned ? 1 : 0) + '/' + rock.cols[0], sig = shape + '/' + Math.round(hp);
    let sp = rock.sprite;
    const fresh = sp && sp.sig === sig;
    if (fresh && Math.abs(Math.log(sp.k / k)) < .25 && Math.abs(wrap(rock.a - sp.a)) < .3 + Math.min(1.1, Math.abs(rock.va) * .7)) return sp;
    // Zoom and turning can wait a frame or two; a broken chunk cannot. Wear alone on a big picture waits a moment:
    // a beam bites several times a second, and repainting a huge rock on every bite stalls the frame.
    if (fresh && g.rockBudget <= 0) return sp;
    if (sp && !fresh && sp.shape === shape && size >= 512 && g.t - sp.t < .25) return sp;
    g.rockBudget--;

    sp ||= rock.sprite = { c: document.createElement('canvas') };
    sp.c.width = sp.c.height = size;
    const x = sp.c.getContext('2d');
    x.setTransform(k, 0, 0, k, size / 2, size / 2);
    paintRockBody(x, rock, (g.dpr || 1) / k, -2.2 - rock.a);
    Object.assign(sp, { sig, shape, t: g.t, k, a: rock.a, ext: size / 2 / k });
    return sp;
  }
  // Soft layers (ring haze, blast dust) are painted at a quarter of the screen's resolution and scaled up: they are
  // blurry by nature, and it costs a sixteenth of the pixels.
  const FOG = 4;
  // A layer that barely changes (keep > 0, in seconds) is painted with a margin and reused while the camera pans
  // within it, so slow haze costs a repaint a few times a second rather than every frame.
  function fogLayer(name, ctx, cam, paint, keep = 0) {
    const m = keep ? 1.3 : 1, fw = Math.ceil(g.w * m / FOG) + 2, fh = Math.ceil(g.h * m / FOG) + 2, f = g[name] ||= document.createElement('canvas');
    if (f.width !== fw || f.height !== fh) { f.width = fw; f.height = fh; f.meta = null; }
    const c = f.getContext('2d'), s = cam.scale / FOG, meta = f.meta;
    const fresh = keep && meta && meta.s === s && g.t - meta.t < keep && g.t >= meta.t &&
      Math.abs(cam.x - meta.x) * s < (fw - g.w / FOG) / 2 - 1 && Math.abs(cam.y - meta.y) * s < (fh - g.h / FOG) / 2 - 1;
    if (!fresh) {
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, fw, fh);
      c.setTransform(s, 0, 0, s, fw / 2 - cam.x * s, fh / 2 - cam.y * s);
      paint(c);
      f.meta = { s, t: g.t, x: cam.x, y: cam.y };
    }
    ctx.drawImage(f, f.meta.x - fw / 2 / s, f.meta.y - fh / 2 / s, fw / s, fh / s);
  }
  // One soft round blob per colour and falloff, drawn once and stamped: far cheaper than a fresh gradient per blob.
  const blobs = new Map();
  function blob(color, stops) {
    const key = color + stops;
    let c = blobs.get(key);
    if (!c) {
      c = document.createElement('canvas'); c.width = c.height = 64;
      const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (const [at, alpha] of stops) gr.addColorStop(at, color + alpha);
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      blobs.set(key, c);
    }
    return c;
  }
  const HAZE_STOPS = [[0, '38'], [.52, '14'], [1, '00']], DUST_STOPS = [[0, '9c'], [.52, '46'], [1, '00']];
  // Ring dust: elongated wispy dust lanes drifting along the ring's orbital plane rather than round blobs.
  function ringHaze(ctx, cam) { fogLayer('hazeFog', ctx, cam, c => paintHaze(c, cam), g.lowFx ? .5 : .25); }
  function paintHaze(ctx, cam) {
    const m = g.mining, S = 520, half = Math.max(g.w, g.h) * .65 / cam.scale + S;
    const [light, mid] = ROCK[m.material].colors;
    const tilt = Math.atan2(FAR_DRIFT[1], FAR_DRIFT[0]);
    const x0 = Math.floor((cam.x - half) / S), x1 = Math.floor((cam.x + half) / S), y0 = Math.floor((cam.y - half) / S), y1 = Math.floor((cam.y + half) / S);
    let drawn = 0;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      if (drawn > 60) return;
      const key = i + ',' + j, cells = m.hazeCells ||= new Map();
      let cell = cells.get(key);
      if (!cell) {
        const r1 = hash01(m.ringId + '/haze/' + key), x = (i + r1) * S, y = (j + hash01(m.ringId + '/hazey/' + key)) * S;
        cells.set(key, cell = { r1, x, y, d: Math.min(1.4, fieldDensity(x, y)) });
        if (cells.size > 4000) cells.clear();
      }
      const { r1, x, y, d } = cell;
      if (d < .12) continue;
      drawn++;
      const drift = g.t * (6 + r1 * 8), px = x + Math.sin(drift * .05 + r1 * 9) * 44, py = y + Math.cos(drift * .04 + r1 * 7) * 32;
      const rx = S * (.85 + r1 * .85), ry = rx * (.34 + (r1 * 7 % 1) * .18);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(tilt + (r1 - .5) * .22);
      ctx.globalAlpha = Math.min(.85, .20 + d * .48);
      ctx.drawImage(blob(r1 < .5 ? light : mid, HAZE_STOPS), -rx, -ry, rx * 2, ry * 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  function drawRock(ctx, rock, cam) {
    const sx = (rock.x - cam.x) * cam.scale, sy = (rock.y - cam.y) * cam.scale, R = rock.r, pad = R * cam.scale + 24;
    if (Math.abs(sx) > g.w / 2 + pad || Math.abs(sy) > g.h / 2 + pad) return;
    const sp = rockSprite(rock, cam.scale * (g.dpr || 1)), px = 1 / cam.scale;
    ctx.save();
    ctx.translate(rock.x, rock.y);
    ctx.rotate(rock.a);
    if (sp) { sp.used = g.t; ctx.drawImage(sp.c, -sp.ext, -sp.ext, sp.ext * 2, sp.ext * 2); }
    else paintRockBody(ctx, rock, px, -2.2 - rock.a);
    // Live touches over the cached sprite: sparkling mineral crystal glints, molten/cryo hit ablation glow, and metallic star-glints.
    const tint = rock.scanned && rock.minerals[0] && MINERAL_TINT[rock.minerals[0].mineral];
    const icy = rock.material === 'Icy';
    for (const ch of rock.chunks) {
      if (tint) fleckSpots(rock, ch, (fx, fy, fr, i) => {
        const tw = Math.sin(g.t * 1.4 + ch.spin * 13 + i * 2.1);
        if (tw > .25) {
          const a = (tw - .25) * .48;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a;
          disc(ctx, fx, fy, fr * .9, tint);
          ctx.globalAlpha = a * 1.4;
          const arm = fr * 1.5;
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(.45, fr * .28);
          ctx.beginPath();
          ctx.moveTo(fx - arm, fy); ctx.lineTo(fx + arm, fy);
          ctx.moveTo(fx, fy - arm); ctx.lineTo(fx, fy + arm);
          ctx.stroke();
          ctx.restore();
        }
      });
      if (ch.flash > 0) {
        // Superheated orange-white ablation flash (or cryo-blue flash on ice) cooling rapidly after a beam/shot strikes.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = ch.flash * .32;
        ctx.fillStyle = icy ? '#9eeeff' : '#ff9838';
        ctx.beginPath(); chunkPath(ctx, ch, .96); ctx.fill();
        ctx.globalAlpha = ch.flash * .24;
        ctx.fillStyle = icy ? '#ffffff' : '#fff2c8';
        ctx.beginPath(); chunkPath(ctx, ch, .62); ctx.fill();
        ctx.restore();
      }
      if (ch.glint) {
        const gPow = Math.max(0, Math.sin(g.t * .9 + ch.spin * 9) - .25) * 1.33;
        if (gPow > .02) {
          const gx = ch.x + chunkR(ch) * .22, gy = ch.y - chunkR(ch) * .22, gs = Math.max(1.4, chunkR(ch) * .16);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = gPow * .42;
          ctx.strokeStyle = '#eef6ff'; ctx.lineWidth = Math.max(.6, gs * .3);
          ctx.beginPath();
          ctx.moveTo(gx - gs * 2, gy); ctx.lineTo(gx + gs * 2, gy);
          ctx.moveTo(gx, gy - gs * 2); ctx.lineTo(gx, gy + gs * 2);
          ctx.stroke();
          disc(ctx, gx, gy, gs * .55, '#ffffff');
          ctx.restore();
        }
      }
    }
    ctx.globalAlpha = 1;
    // Geode inner crystalline cavity pulsing softly from deep inside the rock.
    if (rock.geode) {
      const gTint = MINERAL_TINT[rock.minerals[0]?.mineral] || '#ffd27a';
      const pulse = .55 + .45 * Math.sin(g.t * 2.4 + rock.seed * 11);
      const cx = Math.cos(rock.seed * 5.1) * rock.r * .12, cy = Math.sin(rock.seed * 3.7) * rock.r * .12;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Warm subsurface crystal heart glow
      const glow = ctx.createRadialGradient(cx, cy, rock.r * .04, cx, cy, rock.r * .62);
      glow.addColorStop(0, gTint); glow.addColorStop(.42, gTint + '44'); glow.addColorStop(1, gTint + '00');
      ctx.globalAlpha = .34 * pulse;
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, rock.r * .62, 0, TAU); ctx.fill();
      // Irregular organic micro-fissures radiating asymmetrically from the crystal pocket
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const arms = [0, 1.18, 2.55, 4.1, 5.25];
      for (let i = 0; i < arms.length; i++) {
        const a = rock.seed * 7.3 + arms[i] + Math.sin(i * 3.7 + rock.seed) * .25;
        const len = rock.r * (.20 + .22 * ((i * 37 + Math.floor(rock.seed * 97)) % 10) / 10);
        const mx = cx + Math.cos(a + .08 * (i % 2 ? 1 : -1)) * len * .55;
        const my = cy + Math.sin(a + .08 * (i % 2 ? 1 : -1)) * len * .55;
        const ex = cx + Math.cos(a - .06 * (i % 2 ? 1 : -1)) * len;
        const ey = cy + Math.sin(a - .06 * (i % 2 ? 1 : -1)) * len;
        ctx.globalAlpha = .32 * pulse; ctx.strokeStyle = gTint; ctx.lineWidth = 2.6 * px;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.globalAlpha = .55 * pulse; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = .75 * px; ctx.stroke();
      }
      // Sparkling crystal facets nestled inside the cavity
      for (let i = 0; i < 6; i++) {
        const a = rock.seed * 13 + i * 1.07, d = rock.r * (.04 + (i % 3) * .065);
        const fx = cx + Math.cos(a) * d, fy = cy + Math.sin(a) * d, fr = Math.max(1.8 * px, rock.r * (.055 - (i % 2) * .018));
        ctx.save(); ctx.translate(fx, fy); ctx.rotate(a + .4);
        ctx.globalAlpha = (.55 + .35 * Math.sin(g.t * 3.1 + i * 1.9)) * pulse;
        ctx.fillStyle = i % 2 ? '#ffffff' : gTint;
        ctx.beginPath(); ctx.moveTo(0, -fr); ctx.lineTo(fr * .65, 0); ctx.lineTo(0, fr); ctx.lineTo(-fr * .65, 0); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    if (rock.seam && !rock.seam.done) drawFissure(ctx, rock, px);
    // A gnawer nest glows warmly through its gnawed bore holes with organic pulsing heat.
    if (rock.nest && !rock.woke) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      rock.chunks.forEach((ch, i) => {
        if (i % 3) return;
        const p = .35 + .35 * Math.sin(g.t * 3.2 + i * 1.7);
        ctx.globalAlpha = p * .45; disc(ctx, ch.x, ch.y, Math.max(3, ch.r * .34), '#ff7828');
        ctx.globalAlpha = p; disc(ctx, ch.x, ch.y, Math.max(1.6, ch.r * .14), '#ffe29a');
      });
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
  // The rock itself in its own frame: sculpted 3D terminator, ambient occlusion crevices, faceted lighting, crisp sunlit rim,
  // crystalline mineral veins, and multi-branching fracture damage.
  const FACET = { Rocky: [.62, .60, .54, '#fff4e2'], Metallic: [.88, .86, .48, '#eef6ff'], Icy: [.72, .66, .52, '#ffffff'], Dusty: [.38, .52, .62, '#fff1dc'] };
  // Where a rock's big faces sit and which way each one points: the rock's dome plus a tilt of its own.
  function facetSeeds(rock, R, slope, dome) {
    const f = rock.facets;
    if (f && f.n === rock.chunks.length) return f.list;
    if (f?.at) {
      let dx = 0, dy = 0, found = false;
      for (const ch of rock.chunks) { const p = f.at.get(ch.spin); if (p) { dx = ch.x - p[0]; dy = ch.y - p[1]; found = true; break; } }
      if (found) {
        const list = dx || dy ? f.list.map(sd => ({ ...sd, x: sd.x + dx, y: sd.y + dy })) : f.list;
        rock.facets = { n: rock.chunks.length, R: f.R, list, at: new Map(rock.chunks.map(ch => [ch.spin, [ch.x, ch.y]])), ox: (f.ox || 0) + dx, oy: (f.oy || 0) + dy };
        return list;
      }
    }
    const order = [...rock.chunks].sort((a, b) => a.spin - b.spin), count = clamp(Math.round(rock.chunks.length / 3), 3, 12), list = [];
    for (let i = 0; i < count && i < order.length; i++) {
      const ch = order[Math.floor(i * order.length / count)], tilt = slope * (.55 + .45 * Math.abs(Math.sin(ch.spin * 3.1)));
      const x = ch.x + Math.cos(ch.spin * 7) * ch.r * .4, y = ch.y + Math.sin(ch.spin * 7) * ch.r * .4;
      let dx = x / R, dy = y / R; const dl = Math.hypot(dx, dy); if (dl > 1) { dx /= dl; dy /= dl; }
      const nx = dx * dome + Math.cos(ch.spin * 11) * tilt, ny = dy * dome + Math.sin(ch.spin * 11) * tilt;
      list.push({ x, y, nx, ny, nl: Math.hypot(nx, ny, 1) });
    }
    rock.facets = { n: rock.chunks.length, R, list, at: new Map(rock.chunks.map(ch => [ch.spin, [ch.x, ch.y]])) };
    return list;
  }
  // One scratch canvas the size of whatever is being painted, for the facet shading.
  function facetLayer(ctx) {
    const c = TEX.facetLayer ||= document.createElement('canvas'), w = ctx.canvas.width, h = ctx.canvas.height;
    if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
    return c;
  }
  function paintRockBody(ctx, rock, px, la) {
    const [light, mid, dark] = rock.cols, R = rock.r, mat = rock.material;
    const icy = mat === 'Icy', metal = mat === 'Metallic', dusty = mat === 'Dusty';
    const hx = Math.cos(la), hy = Math.sin(la), [slope, gain, dome, lit] = FACET[mat] || FACET.Rocky;
    const ln = Math.hypot(hx, hy, .72), Lx = hx / ln, Ly = hy / ln, Lz = .72 / ln;
    if (dusty) { ctx.globalAlpha = .14; ctx.fillStyle = mid; ctx.beginPath(); for (const ch of rock.chunks) chunkPath(ctx, ch, 1.32); ctx.fill(); ctx.globalAlpha = 1; }
    // Deep extruded shadow silhouette on the far side gives 3D thickness against dark space.
    const sh = Math.max(1.8 * px, R * .055);
    ctx.save(); ctx.translate(-hx * sh, -hy * sh); ctx.globalAlpha = dusty ? .62 : .94; ctx.fillStyle = mix(dark, '#03040a', .55); ctx.beginPath(); solidPath(ctx, rock, 1.1); ctx.fill(); ctx.restore();
    // Crisp sunlit outer-silhouette rim bevel (shifted toward the sun, filled cleanly with zero interior chunk seams).
    const rimOff = Math.max(1.1 * px, R * .026);
    ctx.save(); ctx.translate(hx * rimOff, hy * rimOff); ctx.globalAlpha = icy ? .72 : metal ? .64 : dusty ? .32 : .48; ctx.fillStyle = mix(light, lit, icy ? .58 : metal ? .55 : .38); ctx.beginPath(); solidPath(ctx, rock, 1.1); ctx.fill(); ctx.restore();
    ctx.globalAlpha = 1;

    // 3D curved spherical body shading: bright sunlit shoulder rolling cleanly across a deep terminator.
    ctx.save();
    ctx.beginPath(); solidPath(ctx, rock, 1.1); ctx.clip();
    const fill = ctx.createRadialGradient(hx * R * .42, hy * R * .42, R * .06, -hx * R * .12, -hy * R * .12, R * 1.24);
    fill.addColorStop(0, mix(light, lit, icy ? .24 : metal ? .22 : .10));
    fill.addColorStop(.42, light);
    fill.addColorStop(.72, mid);
    fill.addColorStop(.93, dark);
    fill.addColorStop(1, mix(dark, '#04050c', .52));
    ctx.fillStyle = fill; ctx.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);

    // Grain and facet shadows also cover the mineral seams.
    facetSeeds(rock, R, slope, dome);
    drawSeams(ctx,rock);
    ctx.fillStyle = rockPattern(ctx, rock); ctx.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);

    // Big geological facets spanning the rock: crisp rocky planes catching directional sunlight.
    const seeds = facetSeeds(rock, R, slope, dome), layer = facetLayer(ctx), lc = layer.getContext('2d'), spec = [];
    const lw = ctx.canvas.width, lh = ctx.canvas.height;
    lc.setTransform(1, 0, 0, 1, 0, 0); lc.clearRect(0, 0, lw, lh); lc.setTransform(ctx.getTransform());
    for (const ch of rock.chunks) {
      const n = ch.verts.length, r = chunkR(ch) * 1.1, pk = ch.spin * 5.3, ax = ch.x + Math.cos(pk) * r * .2, ay = ch.y + Math.sin(pk) * r * .2;
      const vx = i => ch.x + Math.cos(ch.spin + i / n * TAU) * r * ch.verts[i % n], vy = i => ch.y + Math.sin(ch.spin + i / n * TAU) * r * ch.verts[i % n];
      for (let i = 0; i < n; i++) {
        const x1 = vx(i), y1 = vy(i), x2 = vx(i + 1), y2 = vy(i + 1), mx = (ax + x1 + x2) / 3, my = (ay + y1 + y2) / 3;
        let face = seeds[0], bd = Infinity;
        for (const sd of seeds) { const d = (sd.x - mx) ** 2 + (sd.y - my) ** 2; if (d < bd) { bd = d; face = sd; } }
        const b = ((face.nx * Lx + face.ny * Ly + Lz) / face.nl - Lz) * gain + Math.sin(ch.spin * 9 + i * 2.7) * .014;
        const v = clamp(Math.round(128 + b * 245), 52, 224);
        lc.fillStyle = lc.strokeStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; lc.lineWidth = px * 1.3; lc.lineJoin = 'round';
        lc.beginPath(); lc.moveTo(ax, ay); lc.lineTo(x1, y1); lc.lineTo(x2, y2); lc.closePath(); lc.fill(); lc.stroke();
        if ((icy || metal) && b > .14) spec.push([ax, ay, x1, y1, x2, y2, Math.min(.46, (b - .14) * 2.1)]);
      }
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = dusty ? .76 : .88;
    ctx.drawImage(layer, 0, 0, lw, lh, 0, 0, lw, lh); ctx.restore();

    // Glossy specular facets on ice and nickel-iron metal.
    ctx.fillStyle = lit;
    for (const [ax, ay, x1, y1, x2, y2, a] of spec) { ctx.globalAlpha = a; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath(); ctx.fill(); }
    ctx.globalAlpha = 1;

    // Material-specific subsurface scattering (Icy) or anisotropic specular sheen (Metallic).
    if (icy) {
      const sub = ctx.createRadialGradient(hx * R * .25, hy * R * .25, 0, 0, 0, R * 1.05);
      sub.addColorStop(0, 'rgba(215,244,255,.28)'); sub.addColorStop(.55, 'rgba(90,185,240,.10)'); sub.addColorStop(1, 'rgba(40,120,190,0)');
      ctx.fillStyle = sub; ctx.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);
    } else if (metal) {
      const sheen = ctx.createLinearGradient(hx * R * .9, hy * R * .9, -hx * R * .7, -hy * R * .7);
      sheen.addColorStop(0, 'rgba(235,245,255,.22)'); sheen.addColorStop(.26, 'rgba(220,235,255,.06)'); sheen.addColorStop(.55, 'rgba(0,0,0,0)'); sheen.addColorStop(1, 'rgba(5,8,18,.26)');
      ctx.fillStyle = sheen; ctx.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);
    }

    // Spherical edge vignette + subtle cool ambient ring-bounce rim on the dark side so dark asteroids stay legible against space.
    const rim = ctx.createRadialGradient(hx * R * .24, hy * R * .24, R * .42, 0, 0, R * 1.12);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(.82, metal ? 'rgba(0,4,14,.32)' : 'rgba(0,0,0,.28)');
    rim.addColorStop(1, metal ? 'rgba(0,6,18,.52)' : 'rgba(0,0,0,.44)');
    ctx.fillStyle = rim; ctx.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);

    // Surface inclusions pick up the scanner highlights.
    const tint = rock.minerals[0] && MINERAL_TINT[rock.minerals[0].mineral];
    const tintLight = tint ? mix(tint, '#ffffff', .45) : '#ffffff';
    for (const ch of rock.chunks) {
      if (tint) {
        // Faceted crystalline ore pockets
        fleckSpots(rock, ch, (fx, fy, fr, idx) => {
          const ang = ch.spin * 3 + idx * 1.4;
          ctx.save();
          ctx.translate(fx, fy); ctx.rotate(ang);
          ctx.globalAlpha = rock.scanned ? .92 : .38;
          ctx.fillStyle = tint;
          ctx.beginPath();
          ctx.moveTo(0, -fr * 1.7); ctx.lineTo(fr * 1.05, -fr * .3); ctx.lineTo(fr * .7, fr * 1.4); ctx.lineTo(-fr * .85, fr * .9); ctx.lineTo(-fr * 1.05, -fr * .5);
          ctx.closePath(); ctx.fill();
          ctx.globalAlpha = rock.scanned ? .68 : .22;
          ctx.fillStyle = tintLight;
          ctx.beginPath();
          ctx.moveTo(0, -fr * 1.7); ctx.lineTo(fr * 1.05, -fr * .3); ctx.lineTo(0, fr * .2); ctx.lineTo(-fr * 1.05, -fr * .5);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        });
      }
      const worn = 1 - ch.hp / ch.hp0;
      if (worn > .04) {
        // Scorched ablation bowl + organic multi-branching fracture cracks with beveled edges & hot inner fissures.
        const r = chunkR(ch), shade = ctx.createRadialGradient(ch.x, ch.y, 0, ch.x, ch.y, r * 1.05);
        shade.addColorStop(0, 'rgba(6,4,8,' + (worn * .42).toFixed(3) + ')'); shade.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 1; ctx.fillStyle = shade; ctx.beginPath(); ctx.arc(ch.x, ch.y, r * 1.05, 0, TAU); ctx.fill();
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        const branches = 2 + Math.round(worn * 3.5);
        const drawCracks = (ox, oy, col, al, lw) => {
          ctx.strokeStyle = col; ctx.globalAlpha = al; ctx.lineWidth = lw;
          ctx.beginPath();
          for (let i = 0; i < branches; i++) {
            const a = ch.spin * 3 + i * (TAU / branches) + Math.sin(i * 4.1) * .35;
            const len = r * (.42 + worn * .52);
            const x1 = ch.x + Math.cos(a) * len * .42 + ox, y1 = ch.y + Math.sin(a) * len * .42 + oy;
            const x2 = ch.x + Math.cos(a + .36) * len * .78 + ox, y2 = ch.y + Math.sin(a + .36) * len * .78 + oy;
            const x3 = ch.x + Math.cos(a + .14) * len + ox, y3 = ch.y + Math.sin(a + .14) * len + oy;
            ctx.moveTo(ch.x + ox, ch.y + oy); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3);
            if (worn > .35) {
              const fa = a - .52;
              ctx.moveTo(x1, y1); ctx.lineTo(x1 + Math.cos(fa) * len * .38, y1 + Math.sin(fa) * len * .38);
            }
          }
          ctx.stroke();
        };
        drawCracks(0, 0, '#0a0706', .38 + worn * .48, Math.max(.9 * px, r * .045 * (.6 + worn)));
        drawCracks(hx * .9 * px, hy * .9 * px, icy ? '#e4f8ff' : '#fff0d8', .14 + worn * .14, .75 * px);
        // Deep heat-reddened fissure glow inside heavily cut non-icy rock
        if (worn > .42 && !icy) {
          drawCracks(0, 0, '#ff8a34', (worn - .42) * .62, Math.max(.6 * px, r * .025));
        }
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  // Broken-off chunks tumbling away with true world-aligned sunlight shading & specular bevels.
  function drawFrags(ctx) {
    for (const f of g.frags) {
      const k = clamp(f.life / f.max, 0, 1), n = f.verts.length;
      const la = -2.2 - f.a, hx = Math.cos(la), hy = Math.sin(la);
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.a);
      ctx.globalAlpha = Math.min(1, k * 1.6);
      const R = f.r * (.55 + .45 * k);
      ctx.beginPath();
      for (let i = 0; i < n; i++) { const a = i / n * TAU, r = R * f.verts[i]; if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath();
      const grad = ctx.createRadialGradient(hx * R * .38, hy * R * .38, 0, -hx * R * .15, -hy * R * .15, R * 1.25);
      grad.addColorStop(0, mix(f.col, '#ffffff', .22));
      grad.addColorStop(.55, f.col);
      grad.addColorStop(1, f.dark);
      ctx.fillStyle = grad; ctx.fill();
      if (f.rock) { ctx.fillStyle = rockPattern(ctx, f.rock); ctx.fill(); }
      const rim = ctx.createLinearGradient(hx * R, hy * R, -hx * R, -hy * R);
      rim.addColorStop(0, 'rgba(255,246,230,.38)'); rim.addColorStop(.45, 'rgba(0,0,0,0)'); rim.addColorStop(1, 'rgba(0,0,0,.45)');
      ctx.strokeStyle = rim; ctx.lineWidth = 1.1; ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  // Scanner readouts, feathered Prospector wave, tactical target brackets, volumetric scan cone, seismic charge pods & faceted ore crystals.
  function miningOverlay(ctx, cam) {
    const p = g.player, px = 1 / cam.scale;
    ctx.save();
    // Feathered Prospector radar waves
    for (const q of g.pulses) {
      const far = reachOf(PROSPECTOR_RANGE), k = clamp(1 - q.r / far, 0, 1), r = Math.min(q.r, far);
      if (r > 6) {
        const band = Math.min(r * .35, 95);
        const rg = ctx.createRadialGradient(q.x, q.y, Math.max(0, r - band), q.x, q.y, r);
        rg.addColorStop(0, 'rgba(120,224,255,0)');
        rg.addColorStop(.78, 'rgba(130,228,255,' + (k * .08).toFixed(3) + ')');
        rg.addColorStop(1, 'rgba(190,246,255,' + (k * .24).toFixed(3) + ')');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = k * .26;
      ctx.strokeStyle = '#9eeeff'; ctx.lineWidth = 1.5 * px;
      ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Sleek rotating tactical corner bracket reticle around the targeted rock
    const rock = g.lock;
    if (rock && !g.ended) {
      const col = rock.scanned ? (rock.minerals.length ? '#8ef2a6' : '#96a6bc') : '#b8dcff';
      const br = rock.r + 12 * px, spin = g.t * .22;
      ctx.save();
      ctx.translate(rock.x, rock.y);
      ctx.rotate(spin);
      ctx.strokeStyle = col; ctx.lineWidth = 1.8 * px; ctx.globalAlpha = .72;
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        ctx.beginPath(); ctx.arc(0, 0, br, a - .24, a + .24); ctx.stroke();
        // Small outward tick marks at cardinal corners
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (br + 1 * px), Math.sin(a) * (br + 1 * px));
        ctx.lineTo(Math.cos(a) * (br + 6 * px), Math.sin(a) * (br + 6 * px));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Active volumetric scanner cone + sweeping holographic scan-line across the asteroid
    if (g.scan && !g.scan.done && !g.scan.far && !g.scan.rock.gone) {
      const r = g.scan.rock, k = clamp(g.scan.t / SCAN_TIME, 0, 1);
      const dx = r.x - p.x, dy = r.y - p.y, dist = Math.hypot(dx, dy) || 1, nx = -dy / dist, ny = dx / dist;
      const spread = r.r * .85;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const cone = ctx.createLinearGradient(p.x, p.y, r.x, r.y);
      cone.addColorStop(0, 'rgba(130,234,255,.32)');
      cone.addColorStop(.55, 'rgba(95,212,255,.14)');
      cone.addColorStop(1, 'rgba(140,240,255,.04)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(r.x + nx * spread, r.y + ny * spread);
      ctx.lineTo(r.x - nx * spread, r.y - ny * spread);
      ctx.closePath(); ctx.fill();
      // Sweeping holographic scan line moving across the rock face
      const sweep = Math.sin(g.t * 8.5) * r.r * .88;
      const halfChord = Math.sqrt(Math.max(0, r.r * r.r - sweep * sweep));
      const sx0 = r.x + dx / dist * sweep - nx * halfChord, sy0 = r.y + dy / dist * sweep - ny * halfChord;
      const sx1 = r.x + dx / dist * sweep + nx * halfChord, sy1 = r.y + dy / dist * sweep + ny * halfChord;
      ctx.strokeStyle = '#9ef2ff'; ctx.globalAlpha = .72; ctx.lineWidth = 2.2 * px;
      ctx.beginPath(); ctx.moveTo(sx0, sy0); ctx.lineTo(sx1, sy1); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = .95; ctx.lineWidth = .9 * px; ctx.stroke();
      // Clean circular progress gauge around the scanned rock
      ctx.globalAlpha = .25; ctx.strokeStyle = '#7edcff'; ctx.lineWidth = 2.4 * px;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r + 19 * px, 0, TAU); ctx.stroke();
      ctx.globalAlpha = .95; ctx.strokeStyle = '#b4f4ff'; ctx.lineWidth = 3 * px;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r + 19 * px, -Math.PI / 2, -Math.PI / 2 + k * TAU); ctx.stroke();
      ctx.restore();
    }

    // Seismic detonation shockwaves (layered pressure ring + hot core flash + shimmering secondary wavefront)
    ctx.globalCompositeOperation = 'lighter';
    for (const w of g.waves || []) {
      const k = clamp(w.t / WAVE_TIME, 0, 1), r = WAVE_REACH * (.08 + .92 * (1 - (1 - k) ** 2.2)), fade = (1 - k) ** 1.3;
      if (k < .28) {
        const glow = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, r);
        glow.addColorStop(0, 'rgba(255,248,225,' + (.62 * (1 - k / .28)) + ')');
        glow.addColorStop(.45, 'rgba(255,168,72,' + (.28 * (1 - k / .28)) + ')');
        glow.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.globalAlpha = 1; ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(w.x, w.y, r, 0, TAU); ctx.fill();
      }
      ctx.strokeStyle = '#ff9234'; ctx.globalAlpha = .38 * fade; ctx.lineWidth = (38 - 20 * k) * px + 4;
      ctx.beginPath(); ctx.arc(w.x, w.y, r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#ffe6b0'; ctx.globalAlpha = .96 * fade; ctx.lineWidth = (9.5 - 5.5 * k) * px + 2;
      ctx.beginPath(); ctx.arc(w.x, w.y, r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#9fe8ff'; ctx.globalAlpha = .36 * fade; ctx.lineWidth = 2.6 * px;
      ctx.beginPath(); ctx.arc(w.x, w.y, r * .84, 0, TAU); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';

    // Detailed anchored Seismic Charge pods with countdown ring & escalating beacon pulse
    for (const c of g.charges) {
      const urg = clamp(1 - c.fuse / CHARGE_FUSE, 0, 1);
      const flash = Math.sin(g.t * (9 + urg * 22)) > 0;
      const cr = 5.5 * px + 2.5;
      // Expanding warning pulse ring
      const pPhase = (g.t * (1.2 + urg * 2.4)) % 1;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - pPhase) * (.28 + urg * .28);
      ctx.strokeStyle = urg > .66 ? '#ff4a2a' : '#ff9c38';
      ctx.lineWidth = 1.6 * px;
      ctx.beginPath(); ctx.arc(c.x, c.y, cr + pPhase * (22 + urg * 18) * px, 0, TAU); ctx.stroke();
      ctx.restore();
      // Metallic canister housing
      disc(ctx, c.x, c.y, cr * 1.15, '#1d222c');
      ctx.strokeStyle = '#8b96a8'; ctx.lineWidth = 1.2 * px;
      ctx.beginPath(); ctx.arc(c.x, c.y, cr * 1.15, 0, TAU); ctx.stroke();
      // Countdown arc
      ctx.strokeStyle = urg > .66 ? '#ff462a' : '#ffb248'; ctx.lineWidth = 2.0 * px;
      ctx.beginPath(); ctx.arc(c.x, c.y, cr * 1.8, -Math.PI / 2, -Math.PI / 2 + (1 - urg) * TAU); ctx.stroke();
      // Strobe beacon core
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = flash ? 1 : .28;
      disc(ctx, c.x, c.y, cr * (flash ? 1.5 : .8), urg > .66 ? '#ff3a20' : '#ff8c34');
      disc(ctx, c.x, c.y, cr * .52, flash ? '#fff6dc' : '#ffae5a');
      ctx.restore();
    }

    // Faceted 3D ore crystals/nuggets + delicate tractor-beam filaments when being pulled into the ship's hold
    const tractorReach = p.L * .9 + 160;
    ctx.globalCompositeOperation = 'lighter';
    for (const o of g.ore) {
      const dist = Math.hypot(p.x - o.x, p.y - o.y);
      if (o.t > .35 && dist < tractorReach && p.hull > 0 && holdTakes(o.mineral)) {
        const pullK = clamp(1 - dist / tractorReach, 0, 1);
        ctx.strokeStyle = '#8fe8ff';
        ctx.globalAlpha = .10 + pullK * .24;
        ctx.lineWidth = (.8 + pullK * 1.1) * px;
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      const shimmer = .30 + .16 * Math.sin(g.t * 6.5 + o.x * .3);
      ctx.globalAlpha = shimmer;
      ctx.drawImage(blob(o.color, GLOW_STOPS), o.x - 11, o.y - 11, 22, 22);
      const a = g.t * 2.2 + o.y * .05, s = 4.4;
      ctx.save();
      ctx.translate(o.x, o.y); ctx.rotate(a);
      ctx.globalAlpha = .95; ctx.fillStyle = o.color;
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.25); ctx.lineTo(s * .85, -s * .35); ctx.lineTo(s * .65, s * 1.05); ctx.lineTo(-s * .2, s * 1.2); ctx.lineTo(-s * .9, s * .3); ctx.lineTo(-s * .6, -s * .75);
      ctx.closePath(); ctx.fill();
      // Bright sunlit top facet
      ctx.globalAlpha = .78; ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.25); ctx.lineTo(s * .85, -s * .35); ctx.lineTo(0, s * .1); ctx.lineTo(-s * .6, -s * .75);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
    // Scanned rocks carry a clean mineral readout tag.
    ctx.font = '600 ' + 11 * px + 'px system-ui,sans-serif'; ctx.textAlign = 'center';
    for (const r of g.rocks) {
      if (!r.scanned) continue;
      const sx = (r.x - cam.x) * cam.scale, sy = (r.y - cam.y) * cam.scale;
      if (Math.abs(sx) > g.w / 2 + 60 || Math.abs(sy) > g.h / 2 + 60) continue;
      const fresh = clamp((g.t - (r.revealT ?? -9)) * 2, 0, 1);
      ctx.globalAlpha = (r === rock ? 1 : .78) * fresh;
      const tag = r.minerals.length ? r.minerals[0].mineral + ' ' + Math.round(r.richness * 100) + '%' : 'Barren';
      const shift = r.minerals.length ? 8 * px : 0;
      ctx.fillStyle = '#000c'; ctx.fillText(tag, r.x + shift + px, r.y + r.r + 17 * px + px);
      ctx.fillStyle = r.minerals.length ? '#bff5c6' : '#9aa8bd'; ctx.fillText(tag, r.x + shift, r.y + r.r + 17 * px);
      if (r.minerals.length) mineralIcon(ctx, r.x + shift - ctx.measureText(tag).width / 2 - 8 * px, r.y + r.r + 13 * px, 5.5 * px, r.minerals[0].mineral);
    }
    ctx.restore();
  }
  // Electric arcs over a ship hit by disruption, drawn fresh each frame so they crackle.
  function drawZaps(ctx) {
    for (const c of new Set([g.player, ...(g.crew || []), ...(g.allies || []), ...g.hostiles])) {
      const z = c?.zap;
      if (!z || z.until <= g.t || !(c.hull > 0)) continue;
      const k = (z.until - g.t) / z.dur, w = widthOf(c), R = shieldRadius(c);
      const pick = () => {
        if (z.shield) { const a = rand(0, TAU); return { x: c.x + Math.cos(a) * R, y: c.y + Math.sin(a) * R }; }
        return world(c, rand(-.42, .42) * c.L, rand(-.36, .36) * w);
      };
      for (let i = 0; i < (z.shield ? 3 : 2); i++) {
        const a = pick(), b = pick(), steps = 6, nx = -(b.y - a.y), ny = b.x - a.x, len = Math.hypot(nx, ny) || 1;
        ctx.beginPath(); ctx.moveTo(a.x, a.y);
        for (let j = 1; j < steps; j++) { const t = j / steps, o = rand(-.12, .12) * len; ctx.lineTo(a.x + (b.x - a.x) * t + nx / len * o, a.y + (b.y - a.y) * t + ny / len * o); }
        ctx.lineTo(b.x, b.y);
        ctx.globalAlpha = .5 * k; ctx.strokeStyle = z.color; ctx.lineWidth = 3.2; ctx.stroke();
        ctx.globalAlpha = .95 * k; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.stroke();
      }
    }
  }
  function disc(ctx, x, y, r, color) { ctx.beginPath(); ctx.arc(x, y, Math.max(.1, r), 0, TAU); ctx.fillStyle = color; ctx.fill(); }
  function dust(ctx, cam, depth, cell, size, color) {
    const scale = cam.scale * (.5 + depth), ox = cam.x * depth, oy = cam.y * depth;
    const span = cell * 4;
    ctx.fillStyle = color;
    const x0 = Math.floor((ox - g.w / 2 / scale) / span) - 1, x1 = Math.ceil((ox + g.w / 2 / scale) / span) + 1;
    const y0 = Math.floor((oy - g.h / 2 / scale) / span) - 1, y1 = Math.ceil((oy + g.h / 2 / scale) / span) + 1;
    // Zoomed out, fewer motes per cell: the field reads the same and the frame stays cheap.
    const per = scale < .45 ? 1 : scale < .75 ? 2 : 3;
    ctx.beginPath();
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      let s = (i * 73856093 ^ j * 19349663 ^ Math.round(depth * 1000)) >>> 0;
      for (let k = 0; k < per; k++) {
        s = (s * 1103515245 + 12345) >>> 0; const fx = (s % 1000) / 1000;
        s = (s * 1103515245 + 12345) >>> 0; const fy = (s % 1000) / 1000;
        const sx = g.w / 2 + ((i + fx) * span - ox) * scale, sy = g.h / 2 + ((j + fy) * span - oy) * scale;
        ctx.rect(sx, sy, size, size);
      }
    }
    ctx.fill();
  }
  function boundary(ctx) {
    const p = g.player, d = Math.hypot(p.x, p.y);
    if (d < 2000 || g.mining) return;
    ctx.strokeStyle = 'rgba(255,170,90,' + clamp((d - 2000) / 600, 0, .5) + ')';
    ctx.setLineDash([24, 18]); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 2600, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  }
  // The World-Maw's sprite is split once into hinged left/right mandibles, an expandable furnace gullet, and an
  // armored body/tail so the creature can undulate smoothly through space and open or clamp its jaws cleanly.
  let mawRig = null;
  function smoothstep(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
  function mawArt(img) {
    if (mawRig && mawRig.src === img) return mawRig;
    const W = 512, H = 768;
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    const srcC = mk(), sctx = srcC.getContext('2d');
    sctx.drawImage(img, 0, 0, W, H);
    const sd = sctx.getImageData(0, 0, W, H).data;
    const gulC = mk(), jLC = mk(), jRC = mk(), bodC = mk();
    const gId = gulC.getContext('2d').createImageData(W, H), lId = jLC.getContext('2d').createImageData(W, H),
      rId = jRC.getContext('2d').createImageData(W, H), bId = bodC.getContext('2d').createImageData(W, H);
    const gd = gId.data, ld = lId.data, rd = rId.data, bd = bId.data;
    for (let y = 0; y < H; y++) {
      const yf = (y + .5) / H;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, a = sd[i + 3];
        if (!a) continue;
        const xf = (x + .5) / W;
        const r = sd[i], g0 = sd[i + 1], b = sd[i + 2];
        const yCollar = .246 + .028 * Math.exp(-(((xf - .5) / .115) ** 2));
        const gx = (xf - .5) / .098, gy = (yf - .224) / .070, gr = Math.hypot(gx, gy);
        const mGul = (1 - smoothstep(.78, 1.08, gr)) * smoothstep(.138, .162, yf) * (1 - smoothstep(.268, .292, yf));
        if (mGul > .005) { gd[i] = r; gd[i + 1] = g0; gd[i + 2] = b; gd[i + 3] = Math.round(a * mGul); }
        if (yf < .282) {
          const jgx = (xf - .5) / .088, jgy = (yf - .228) / .068, jgr = Math.hypot(jgx, jgy);
          const notGul = yf < .148 ? 1 : smoothstep(.84, 1.12, jgr);
          const botFade = 1 - smoothstep(.246, .276, yf);
          const mL = (1 - smoothstep(.494, .504, xf)) * notGul * botFade;
          const mR = smoothstep(.496, .506, xf) * notGul * botFade;
          if (mL > .005) { ld[i] = r; ld[i + 1] = g0; ld[i + 2] = b; ld[i + 3] = Math.round(a * mL); }
          if (mR > .005) { rd[i] = r; rd[i + 1] = g0; rd[i + 2] = b; rd[i + 3] = Math.round(a * mR); }
        }
        const mBod = smoothstep(yCollar - .008, yCollar + .008, yf);
        if (mBod > .005) { bd[i] = r; bd[i + 1] = g0; bd[i + 2] = b; bd[i + 3] = Math.round(a * mBod); }
      }
    }
    gulC.getContext('2d').putImageData(gId, 0, 0);
    jLC.getContext('2d').putImageData(lId, 0, 0);
    jRC.getContext('2d').putImageData(rId, 0, 0);
    bodC.getContext('2d').putImageData(bId, 0, 0);
    return mawRig = { src: img, w: W, h: H, gullet: gulC, jawL: jLC, jawR: jRC, body: bodC };
  }
  function stepMawAnim(c) {
    if (c.mawPhase == null) c.mawPhase = rand(0, TAU);
    if (c.mawJaw == null) c.mawJaw = .42;
    if (c.mawBend == null) c.mawBend = 0;
    const dt = c._mawT == null ? 0 : clamp(g.t - c._mawT, 0, .1);
    c._mawT = g.t;
    const da = c._mawA == null ? 0 : wrap(c.a - c._mawA);
    c._mawA = c.a;
    if (dt <= 0) return;
    const spd = Math.hypot(c.vx, c.vy) / (c.top || 135);
    c.mawPhase = (c.mawPhase + dt * (1.55 + spd * 1.35 + (c.sucking ? .55 : 0))) % (TAU * 100);
    const turnWant = clamp(-(da / dt) / (c.turn || .32), -1, 1);
    c.mawBend += (turnWant - c.mawBend) * (1 - Math.exp(-3.2 * dt));
    let wantJaw;
    if (c.gulp > 1.15) wantJaw = .02;
    else if (c.gulp > 0) wantJaw = .06 + (1 - c.gulp / 1.15) * .36;
    else if (c.sucking) wantJaw = .88 + .12 * Math.sin(g.t * 5.2);
    else wantJaw = .36 + .26 * Math.sin(c.mawPhase * .62) + .07 * Math.sin(c.mawPhase * 1.35);
    const rate = c.gulp > 1.15 ? 14 : c.sucking ? 4.5 : 2.6;
    c.mawJaw += (wantJaw - c.mawJaw) * (1 - Math.exp(-rate * dt));
  }
  function renderMawLayers(ctx, art, L, w, jaw, phase, bend, lowFx) {
    const W = art.w, H = art.h, sy0 = .238, bodySpan = 1 - sy0;
    const spineX = s => Math.sin(phase + .45 - s * 3.75) * w * (.016 + .115 * s * s) + bend * w * .20 * s * s;
    const hx0 = spineX(0);
    const headTilt = clamp(-(spineX(.06) - hx0) / (.06 * bodySpan * L), -.22, .22) * .85;
    const neckY = (sy0 - .5) * L;
    ctx.save();
    ctx.translate(hx0, neckY);
    ctx.rotate(headTilt);
    ctx.translate(0, -neckY);
    const gyC = (.226 - .5) * L, gsx = .84 + .24 * jaw, gsy = .95 + .08 * jaw;
    if (jaw > .28) {
      const thR = w * (.074 + .020 * jaw);
      const thG = ctx.createRadialGradient(0, gyC + L * .012, thR * .1, 0, gyC, thR * 1.15);
      thG.addColorStop(0, 'rgba(72,22,78,' + clamp((jaw - .25) * 1.1, 0, .92) + ')');
      thG.addColorStop(.65, 'rgba(30,10,36,' + clamp((jaw - .25) * .95, 0, .88) + ')');
      thG.addColorStop(1, 'rgba(18,8,22,0)');
      ctx.fillStyle = thG;
      ctx.beginPath();
      ctx.ellipse(0, gyC, thR * 1.12, L * (.058 + .014 * jaw), 0, 0, TAU);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(0, gyC);
    ctx.scale(gsx, gsy);
    ctx.drawImage(art.gullet, -w / 2, -L / 2 - gyC, w, L);
    ctx.restore();
    const jawAng = (jaw - .42) * .48, hxL = -.112 * w, hxR = .112 * w, hy = (.256 - .5) * L;
    ctx.save();
    ctx.translate(hxL, hy); ctx.rotate(-jawAng);
    ctx.drawImage(art.jawL, -w / 2 - hxL, -L / 2 - hy, w, L);
    ctx.restore();
    ctx.save();
    ctx.translate(hxR, hy); ctx.rotate(jawAng);
    ctx.drawImage(art.jawR, -w / 2 - hxR, -L / 2 - hy, w, L);
    ctx.restore();
    ctx.restore();
    const n = lowFx ? 18 : 32;
    for (let i = 0; i < n; i++) {
      const s0 = i / n, sm = (i + .5) / n;
      const ySrc = (sy0 + s0 * bodySpan) * H, hSrc = (bodySpan / n) * H;
      const yDst = (sy0 + s0 * bodySpan - .5) * L, hDst = (bodySpan / n) * L;
      const ox = spineX(sm);
      const slope = (spineX(Math.min(1, sm + .04)) - spineX(Math.max(0, sm - .04))) / (.08 * bodySpan * L);
      const ang = clamp(-slope, -.35, .35) * .52;
      const bw = w * (1 + .014 * Math.sin(phase * .65 - sm * 1.4) * (1 - sm * .6));
      ctx.save();
      ctx.translate(ox, yDst + hDst / 2);
      ctx.rotate(ang);
      ctx.drawImage(art.body, 0, ySrc, W, Math.min(H - ySrc, hSrc + 1.5), -bw / 2, -hDst / 2 - .9, bw, hDst + 2.2);
      ctx.restore();
    }
    return { hx0, headTilt, neckY };
  }
  function drawMaw(ctx, c, w) {
    stepMawAnim(c);
    const art = mawArt(c.img), jaw = clamp(c.mawJaw ?? .42, 0, 1), phase = c.mawPhase || 0, bend = c.mawBend || 0;
    const head = renderMawLayers(ctx, art, c.L, w, jaw, phase, bend, g.lowFx);
    if (c.hitFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = c.hitFlash * .55;
      renderMawLayers(ctx, art, c.L, w, jaw, phase, bend, g.lowFx);
      ctx.restore();
    }
    const k = (.14 + .52 * jaw + (c.sucking ? .24 : 0)) + .10 * Math.sin(g.t * (c.sucking ? 6.5 : 3.5));
    const r = c.L * (.08 + .065 * jaw);
    ctx.save();
    ctx.translate(head.hx0, head.neckY);
    ctx.rotate(head.headTilt);
    ctx.translate(0, -head.neckY);
    const glow = ctx.createRadialGradient(0, -c.L * .265, 0, 0, -c.L * .265, r);
    glow.addColorStop(0, 'rgba(255,175,120,' + clamp(k, 0, .95) + ')');
    glow.addColorStop(.5, 'rgba(200,110,255,' + clamp(k * .6, 0, .8) + ')');
    glow.addColorStop(1, 'rgba(120,60,200,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.fillRect(-r, -c.L * .265 - r, r * 2, r * 2);
    ctx.restore();
  }
  // Local +X is the bow. Gathering sparks stay attached while the pilot steers.
  function driveLight(ctx, color, x, rx, ry, alpha) {
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(blob(color, GLOW_STOPS), x-rx, -ry, rx*2, ry*2);
  }
  function drawDriveCharge(ctx, p) {
    const q = clamp(g.spool, 0, 1), still = reducedMotion();
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.a);
    ctx.scale(p.L, p.L);
    ctx.globalCompositeOperation = 'lighter';
    driveLight(ctx, '#605aff', -.38, .55+q*.5, .45+q*.38, q);
    driveLight(ctx, '#83dfff', -.46, .22+q*.4, .12+q*.29, 1.5*q);
    driveLight(ctx, '#ecffff', -.46, .12, .18+q*q*1.35, q*q);
    if (!still) {
      ctx.translate(-.38, 0);
      ctx.lineWidth = .009;
      for (let i=0; i<(g.lowFx ? 22 : 52); i++) {
        const f = (i*.618 + q*(2+q*4)*(1+.13*(i%4)))%1;
        const a = i*2.4 + q*1.7, r = .1+1.35*(1-f);
        ctx.strokeStyle = i%3 ? '#9cafff' : '#dcffff';
        ctx.globalAlpha = (.2+.8*q)*Math.sin(f*Math.PI);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a)*r, Math.sin(a)*r);
        ctx.lineTo(Math.cos(a-.045)*(r+.04+q*.14), Math.sin(a-.045)*(r+.04+q*.14));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawJumpExit(ctx, p) {
    const t = g.ending, pose = g.jumpExit, still = reducedMotion();
    if (t >= 1.1) return;
    const u = clamp((t-.10)/.52, 0, 1);
    const reach = still ? p.L*.32 : Math.min(g.w,g.h)*.48/g.cam.scale;
    const distance = reach*u*u*u;
    const fade = clamp((1.1-t)/.55,0,1);
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.a);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const bloom = p.L*(.8+Math.min(t,.35));
    driveLight(ctx, '#637aff', 0, bloom, bloom, (1-u)*.92);
    if (!still) {
      const wake = Math.max(.001, distance+p.L*.36);
      driveLight(ctx, '#634fff', distance*.5, wake, p.L*.55, fade);
      driveLight(ctx, '#87dfff', distance*.5, wake, p.L*.19*fade, fade);
      driveLight(ctx, '#ffffff', distance*.5, wake*.76, p.L*.055*fade, fade);
      ctx.strokeStyle = '#b2ecff';
      ctx.lineWidth = p.L*.012;
      ctx.globalAlpha = .68*(1-u)**2;
      ctx.beginPath();
      ctx.ellipse(0,0,p.L*(.16+.48*t),p.L*(.32+2.6*t),0,0,Math.PI*2);
      ctx.stroke();
    }
    ctx.restore();
    if (u < 1) {
      ctx.save();
      ctx.translate(distance, 0);
      ctx.scale((1-u**4)*(still ? 1 : 1+1.4*u*u),1-u**3);
      ctx.rotate(-pose.a);
      ctx.translate(-pose.x,-pose.y);
      drawCraft(ctx, {...p,...pose,input:{thrust:1,strafe:0}}, true);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
    const pulse = still ? 0 : Math.exp(-(((t-.59)/.105)**2));
    driveLight(ctx, '#8fcfff', distance, p.L*.72, p.L*.72, fade);
    driveLight(ctx, '#f1ffff', distance, p.L*.13, p.L*(.3+1.5*pulse), pulse);
    ctx.restore();
  }

  function drawCraft(ctx, c, landing = false) {
    const w = widthOf(c);
    ctx.save();
    ctx.translate(c.x, c.y);
    // The hull art, rotated so the image's top is the bow. No drop shadow: there is nothing for one to fall on.
    ctx.save();
    ctx.rotate(c.a + Math.PI / 2);
    if (c.img) {
      if ((c.input.thrust > 0 || c.input.strafe) && c.art?.nozzles?.length) flames(ctx, c, w);
      for(const weapon of c.weapons??[]){
        if(!weapon.fixed||weapon.organic)continue;
        if(weapon.gun.seismic){const art=image('fitting-seismic-charge.webp'),size=largeSize(c);if(ready(art))ctx.drawImage(art,(weapon.mount[0]-.5)*w-size/2,(weapon.mount[1]-.5)*c.L-size*.66,size,size);continue;}
        const atlas=image(weapon.mining?'fitting-mining.webp':'fitting-large-weapons.webp');
        if(!ready(atlas))continue;
        const cw=atlas.naturalWidth/2,ch=atlas.naturalHeight/(weapon.mining?1:2),size=largeSize(c);
        const x=(weapon.mount[0]-.5)*w,y=(weapon.mount[1]-.5)*c.L;
        const col=weapon.mining?1:weapon.tier%2,row=weapon.mining?0:Math.floor(weapon.tier/2);
        ctx.drawImage(atlas,col*cw,row*ch,cw,ch,x-size/2,y-size*.66,size,size);
      }
      if (c.fauna === 'maw' && ready(c.img)) {
        drawMaw(ctx, c, w);
      } else if (ready(c.img)) {
        ctx.drawImage(c.img, -w / 2, -c.L / 2, w, c.L);
        // A fresh hull hit flashes the whole ship white-hot for a moment.
        if (c.hitFlash > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = c.hitFlash * .55; ctx.drawImage(c.img, -w / 2, -c.L / 2, w, c.L); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
      }
      else { ctx.globalAlpha = .7; ctx.fillStyle = '#5a5f6b'; ctx.beginPath(); ctx.moveTo(0, -c.L * .5); ctx.lineTo(w * .3, c.L * .35); ctx.lineTo(0, c.L * .22); ctx.lineTo(-w * .3, c.L * .35); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; }
    } else {
      if (c.input.thrust > 0) { ctx.globalCompositeOperation = 'lighter'; disc(ctx, 0, c.L * .5, w * .16 * rand(.8, 1.1), c.kind === 'Alien' ? '#b6ff7a88' : '#ffb36b88'); ctx.globalCompositeOperation = 'source-over'; }
      ctx.drawImage(c.sprite, -w / 2, -c.L / 2, w, c.L);
    }
    if (landing) {
      if(c.prospector){
        const radar=image('fitting-prospector-radar.webp'),size=w*.28;
        if(ready(radar))ctx.drawImage(radar,-size/2,-c.L*.17-size/2,size,size);
      }
      ctx.restore();
      for(const weapon of c.weapons)if(!weapon.fixed)turret(ctx,c,weapon,w);
      ctx.restore();
      return;
    }
    ctx.restore();
    if (!g.ended) for (const weapon of c.weapons) {
      if (weapon.beam) drawBeam(ctx, c, weapon);
      else if (weapon.fixed && c.side === 'player') aimLaser(ctx, c, weapon);
    }
    for(const weapon of c.weapons){
      if(weapon.organic)organ(ctx,c,weapon);
      else if(!weapon.fixed)turret(ctx,c,weapon,w);
      else if(weapon.flash>0){
        const tip=artPoint(c,weapon.mount[0],weapon.mount[1]-.055);
        ctx.globalAlpha=weapon.flash;
        disc(ctx,tip.x-c.x,tip.y-c.y,3.8,weapon.gun.color);
        ctx.globalAlpha=1;
      }
    }
    // Shield: a bubble, or an arc that follows the aim.
    const s = c.shield;
    if (s && s.up && s.overload <= 0 && s.hp > 0) {
      const R = shieldRadius(c), k = s.hp / s.max;
      ctx.globalCompositeOperation = 'lighter';
      const color = shieldRGB(s);
      // A thin rim and a narrow inner glow; hits flash it brighter rather than thicker.
      const bubble = s.arc >= 360, half = bubble ? Math.PI : s.arc * Math.PI / 360;
      // The directional arc is a narrow band out front, a little brighter than the bubble so it reads at a glance.
      const inner = bubble ? .84 : .9, glow = bubble ? .06 : .14;
      ctx.lineWidth = (bubble ? 1 : 1.6) + s.flash * 1.2;
      ctx.strokeStyle = 'rgba(' + color + ',' + ((bubble ? .3 : .55) + .5 * s.flash + .2 * k) + ')';
      const fill = ctx.createRadialGradient(0, 0, R * inner, 0, 0, R);
      fill.addColorStop(0, 'rgba(' + color + ',0)'); fill.addColorStop(1, 'rgba(' + color + ',' + (glow + .18 * s.flash) + ')');
      ctx.fillStyle = fill;
      ctx.beginPath();
      if (bubble) ctx.arc(0, 0, R, 0, TAU);
      else { ctx.arc(0, 0, R, s.dir - half, s.dir + half); ctx.arc(0, 0, R * inner, s.dir + half, s.dir - half, true); ctx.closePath(); }
      ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, R, s.dir - half, s.dir + half); ctx.stroke();
      if (s.ripples?.length) {
        s.ripples = s.ripples.filter(r => g.t - r.t < (r.type === 'Missile' ? .6 : .45));
        for (const r of s.ripples) {
          const life = r.type === 'Missile' ? .6 : .45, age = (g.t - r.t) / life, fade = 1 - age;
          let span = (r.type === 'Missile' ? .35 : .1) + age * (r.type === 'Disruption' ? 1.5 : r.type === 'Kinetic' ? .5 : .9) * Math.min(1.4, r.k);
          let a0 = r.a - span, a1 = r.a + span;
          if (!bubble) { a0 = Math.max(a0, s.dir - half); a1 = Math.min(a1, s.dir + half); }
          if (a1 <= a0) continue;
          ctx.strokeStyle = 'rgba(' + color + ',' + (.95 * fade) + ')';
          ctx.lineWidth = (r.type === 'Kinetic' ? 1.6 : 2.6) * fade + .6;
          ctx.beginPath(); ctx.arc(0, 0, R, a0, a1); ctx.stroke();
          ctx.strokeStyle = 'rgba(' + color + ',' + (.45 * fade) + ')'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(0, 0, R * (1 - .1 * age), r.a - span * .6, r.a + span * .6); ctx.stroke();
          const hx = Math.cos(r.a) * R, hy = Math.sin(r.a) * R, hr = (r.type === 'Missile' ? 26 : 14) * fade * Math.min(1.6, r.k);
          ctx.globalAlpha = fade; ctx.drawImage(blob('#ffffff', GLOW_STOPS), hx - hr, hy - hr, hr * 2, hr * 2); ctx.globalAlpha = 1;
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  }
  // Fixed forward weapons show a sighting laser out to their range. It brightens and marks the hull it would hit
  // when the target sits in the line of fire, and dims while the weapon reloads or has nothing to shoot.
  function aimLaser(ctx, c, weapon) {
    const gun = weapon.gun, tip = artPoint(c, weapon.mount[0], weapon.mount[1] - .055);
    const dx = Math.cos(c.a), dy = Math.sin(c.a), x0 = tip.x - c.x, y0 = tip.y - c.y;
    const reach = gun.range + (gun.ram ? 14 : 0);
    // The sight stops on the first hostile shield or hull in line, or rock on a mining run.
    const hit = rayFirst(tip.x, tip.y, dx, dy, reach), onTarget = Boolean(hit), length = hit ? hit.d : reach;
    const ready = weapon.cooldown <= 0 && !weapon.starved && !weapon.dry;
    const alpha = (onTarget ? .8 : .38) * (ready ? 1 : .45);
    const x1 = x0 + dx * length, y1 = y0 + dy * length;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fade = ctx.createLinearGradient(x0, y0, x1, y1);
    fade.addColorStop(0, gun.color); fade.addColorStop(1, onTarget ? gun.color : gun.color + '00');
    ctx.strokeStyle = fade; ctx.lineCap = 'round';
    ctx.globalAlpha = alpha * .35; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.globalAlpha = alpha; ctx.lineWidth = 1.2;
    if (!onTarget) ctx.setLineDash([14, 8]);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.setLineDash([]);
    if (onTarget) { ctx.globalAlpha = alpha; disc(ctx, x1, y1, 3 + Math.sin(g.t * 14), gun.color); }
    ctx.restore();
  }
  function drawBeam(ctx, c, weapon) {
    const b = weapon.beam, color = weapon.gun.color, x0 = b.x0 - c.x, y0 = b.y0 - c.y, x1 = b.x1 - c.x, y1 = b.y1 - c.y;
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    const drill = Boolean(weapon.gun.drill), leech = Boolean(weapon.gun.leech);
    const flicker = .86 + .14 * Math.sin(g.t * (drill ? 48 : 65));
    const w = weapon.gun.width;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    // Outer volumetric bloom sheath
    ctx.strokeStyle = color;
    ctx.globalAlpha = (drill ? .26 : .22) * flicker; ctx.lineWidth = w * (drill ? 4.0 : 3.4);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    // Mid beam body
    ctx.globalAlpha = .75 * flicker; ctx.lineWidth = w * 1.1;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    // Helical plasma oscillation for the heavy Mining Drill or organic writhing filament for the Leech Tendril
    if (drill || leech) {
      const segs = clamp(Math.round(len / 14), 6, 26), amp = drill ? w * .52 : w * .95, freq = drill ? .14 : .09, spd = drill ? 26 : 14;
      ctx.strokeStyle = drill ? '#ffe9a8' : '#e4b8ff';
      ctx.globalAlpha = .68 * flicker; ctx.lineWidth = Math.max(1.1, w * .28);
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const f = i / segs, fade = Math.sin(f * Math.PI);
        const off = Math.sin(f * len * freq - g.t * spd) * amp * fade;
        const px = x0 + dx * f + nx * off, py = y0 + dy * f + ny * off;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.stroke();
    }
    // White-hot coherent inner core
    ctx.globalAlpha = .98; ctx.strokeStyle = drill ? '#fff9e6' : '#f4ffff'; ctx.lineWidth = w * .36;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    // Muzzle emitter flare + focusing ring
    ctx.globalAlpha = .45 * flicker;
    ctx.drawImage(blob(color, GLOW_STOPS), x0 - w * 3.8, y0 - w * 3.8, w * 7.6, w * 7.6);
    ctx.globalAlpha = .92; disc(ctx, x0, y0, w * 1.25 * flicker, '#fff8e8');
    if (drill && len > 24) {
      const rx = x0 + ux * 12, ry = y0 + uy * 12;
      ctx.strokeStyle = '#ffdf96'; ctx.globalAlpha = .55 * flicker; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(rx - nx * w * 1.4, ry - ny * w * 1.4); ctx.lineTo(rx + nx * w * 1.4, ry + ny * w * 1.4); ctx.stroke();
    }
    // High-energy molten impact pool + radial starburst ablation spikes when striking a target or asteroid
    if (b.hit) {
      const pulse = 1.6 + .65 * Math.sin(g.t * 44);
      ctx.globalAlpha = .52;
      ctx.drawImage(blob(color, GLOW_STOPS), x1 - w * 6.2, y1 - w * 6.2, w * 12.4, w * 12.4);
      ctx.globalAlpha = .96; disc(ctx, x1, y1, w * pulse, '#fffdf2');
      // Crisp 4-ray impact glare cross
      const flare = w * (drill ? 4.2 : 3.2) * flicker;
      ctx.strokeStyle = '#fff5dc'; ctx.globalAlpha = .62; ctx.lineWidth = Math.max(1, w * .22);
      ctx.beginPath();
      ctx.moveTo(x1 - nx * flare, y1 - ny * flare); ctx.lineTo(x1 + nx * flare, y1 + ny * flare);
      ctx.moveTo(x1 - ux * flare * .7, y1 - uy * flare * .7); ctx.lineTo(x1 + ux * flare * .5, y1 + uy * flare * .5);
      ctx.stroke();
      if (Math.random() < (drill ? .68 : .5)) spark(b.x1, b.y1, drill ? '#ffcf74' : color, drill ? 2 : 1, -(b.x1 - b.x0), -(b.y1 - b.y0));
    }
    ctx.restore();
  }
  function flames(ctx, c, w) {
    ctx.globalCompositeOperation = 'lighter';
    for (const [u, v] of c.art.nozzles) {
      const x = (u - .5) * w, y = (v - .5) * c.L, len = c.L * (c.input.thrust > 0 ? .22 : .1) * rand(.8, 1.15), r = w * .11;
      const grad = ctx.createLinearGradient(x, y, x, y + len);
      grad.addColorStop(0, '#fff6e0'); grad.addColorStop(.25, c.art.flame); grad.addColorStop(1, c.art.flame + '00');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(x - r, y); ctx.quadraticCurveTo(x, y + len * 1.2, x + r, y); ctx.closePath(); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function turret(ctx, c, weapon, w) {
    const base = artPoint(c, weapon.mount[0], weapon.mount[1]);
    const size = turretSize(c, weapon);
    ctx.save();
    ctx.translate(base.x - c.x, base.y - c.y);
    ctx.rotate(c.a + weapon.angle + Math.PI / 2);
    if (weapon.kick > 0) ctx.translate(0, weapon.kick * size * .14);
    const missile = weapon.type === 'Missile';
    const img=image(weapon.mining?'fitting-mining.webp':missile?'fitting-countermeasures.webp':'fitting-equipment.webp');
    if (ready(img)) {
      const cols = missile||weapon.mining ? 2 : 3, rows = weapon.mining?1:2, cw = img.naturalWidth / cols, ch = img.naturalHeight / rows;
      const col = missile||weapon.mining ? 0 : weapon.tier;
      ctx.drawImage(img, col * cw, 0, cw, ch, -size / 2, -size * .62, size, size);
    } else { ctx.fillStyle = '#888'; ctx.fillRect(-3, -size * .5, 6, size * .6); }
    if (weapon.flash > 0) {
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = weapon.flash;
      disc(ctx, 0, -size * .62, size * .22, weapon.gun.color);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    if (weapon.starved || weapon.dry) { ctx.globalAlpha = .5 + .3 * Math.sin(g.t * 12); disc(ctx, 0, 0, size * .2, '#ff5a2a'); ctx.globalAlpha = 1; }
    ctx.restore();
  }
  // Alien weapons are living organs: a pulsing node that swells as it readies and flares when it fires.
  function organ(ctx, c, weapon) {
    const p = artPoint(c, weapon.mount[0], weapon.mount[1]), x = p.x - c.x, y = p.y - c.y, color = weapon.gun.color;
    const ready = 1 - clamp(weapon.cooldown * weapon.gun.rate, 0, 1), r = turretSize(c, weapon) * (.16 + .1 * ready) * (1 + .1 * Math.sin(g.t * 5 + weapon.mount[0] * 9));
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .12 + .2 * ready + .5 * weapon.flash; disc(ctx, x, y, r * 1.9, color);
    ctx.globalAlpha = .55 + .35 * weapon.flash; disc(ctx, x, y, r, color);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  function drawMissile(ctx, m) {
    if (m.barb) {
      ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.a);
      ctx.fillStyle = m.color; ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -2.2); ctx.lineTo(-3, 0); ctx.lineTo(-5, 2.2); ctx.closePath(); ctx.fill();
      ctx.restore();
      return;
    }
    ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.a);
    ctx.fillStyle = m.owner === 'player' ? '#d7d2c4' : '#c96a4a';
    ctx.fillRect(-7, -2, 14, 4);
    ctx.globalCompositeOperation = 'lighter';
    disc(ctx, -9, 0, rand(2.5, 4), '#ffb36bcc');
    ctx.restore();
  }

  // ---------- HUD ----------
  function bar(ctx, x, y, w, h, k, color, back = '#1a2230') {
    ctx.fillStyle = back; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color; ctx.fillRect(x, y, w * clamp(k, 0, 1), h);
  }
  function plateDiagram(ctx, c, x, y, size) {
    // Four plates around a hull outline; the bow points up.
    const plates = { front: [x - size * .3, y - size * .62, size * .6, size * .1], rear: [x - size * .3, y + size * .52, size * .6, size * .1],
      left: [x - size * .48, y - size * .4, size * .1, size * .8], right: [x + size * .38, y - size * .4, size * .1, size * .8] };
    ctx.fillStyle = '#2b3546';
    ctx.beginPath(); ctx.moveTo(x, y - size * .5); ctx.lineTo(x + size * .28, y - size * .2); ctx.lineTo(x + size * .28, y + size * .45);
    ctx.lineTo(x - size * .28, y + size * .45); ctx.lineTo(x - size * .28, y - size * .2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff6a52';
    ctx.fillRect(x - size * .12, y + size * .4 - size * .7 * clamp(c.hull / c.hullMax, 0, 1), size * .24, size * .7 * clamp(c.hull / c.hullMax, 0, 1));
    for (const f of FACINGS) {
      const p = c.armor[f], k = p.hp / p.max, [px, py, pw, ph] = plates[f];
      ctx.fillStyle = '#121822'; ctx.fillRect(px, py, pw, ph);
      ctx.fillStyle = k <= 0 ? '#ff5a2a' : k < .35 ? '#e0a040' : '#c9c1a8';
      if (k > 0) ctx.fillRect(px, py, pw, ph);
      if (p.flash) { ctx.fillStyle = 'rgba(255,255,255,' + p.flash * .6 + ')'; ctx.fillRect(px, py, pw, ph); }
    }
  }
  // The raid warning gets its own banner and an arrow to the bearing they come from; the status line can carry on.
  function raidBanner(ctx, w, h) {
    const raid = g.mining?.raid;
    if (!raid?.warned || g.ended) return;
    const left = raid.at - g.t, after = raid.arrived != null ? g.t - raid.arrived : -1;
    if (after > 4) return;
    const fade = after < 0 ? 1 : clamp(1 - (after - 2.5) / 1.5, 0, 1), pulse = .5 + .5 * Math.sin(g.t * 7);
    const bw = Math.min(460, w - 40), bh = 62, bx = (w - bw) / 2, by = Math.max(70, h * .16);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.fillStyle = 'rgba(70,6,10,.82)'; ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = 'rgba(255,' + Math.round(70 + 60 * pulse) + ',70,1)'; ctx.lineWidth = 2 + pulse * 2; ctx.strokeRect(bx, by, bw, bh);
    // Hazard stripes down both ends.
    ctx.fillStyle = 'rgba(255,90,60,.55)';
    for (const sx of [bx + 6, bx + bw - 18]) for (let i = 0; i < 4; i++) ctx.fillRect(sx, by + 7 + i * 13, 12, 7);
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff1e8'; ctx.font = '800 22px system-ui,sans-serif';
    ctx.fillText(after < 0 ? (raid.count > 1 ? 'PIRATES INBOUND' : 'PIRATE INBOUND') : (raid.count > 1 ? 'PIRATES ENGAGING' : 'PIRATE ENGAGING'), w / 2, by + 27);
    ctx.font = '600 13px system-ui,sans-serif'; ctx.fillStyle = '#ffc2b0';
    ctx.fillText(after < 0 ? 'Contact in ' + Math.max(0, Math.ceil(left)) + ' s · jump out with ' + keyLabel(g.binds.jump) + ' or get ready to fight' : 'Weapons hot', w / 2, by + 49);
    // Bearing arrow at the screen edge while they close.
    if (after < 0 && raid.from != null) {
      const a = raid.from, cx = w / 2, cy = h / 2, rx = w / 2 - 40, ry = h / 2 - 40;
      const k = Math.min(rx / Math.abs(Math.cos(a) || 1e-6), ry / Math.abs(Math.sin(a) || 1e-6)), ax = cx + Math.cos(a) * k, ay = cy + Math.sin(a) * k;
      ctx.translate(ax, ay); ctx.rotate(a);
      ctx.globalAlpha = fade * (.55 + .45 * pulse); ctx.fillStyle = '#ff5a46';
      ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-12, -13); ctx.lineTo(-6, 0); ctx.lineTo(-12, 13); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  function offscreenPointer(ctx, w, h, ship, color, inset) {
    const c = g.cam, dx = (ship.x - c.x) * c.scale, dy = (ship.y - c.y) * c.scale;
    if (Math.abs(dx) <= w / 2 && Math.abs(dy) <= h / 2) return;
    const a = Math.atan2(dy, dx), r = Math.min(w, h) / 2 - inset;
    ctx.save(); ctx.translate(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); ctx.rotate(a);
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-6, -8); ctx.lineTo(-6, 8); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function hud(ctx, w, h, showReticle) {
    const p = g.player, e = g.enemy, small = w < 640;
    // An online mining room keeps its code and pilots in sight at the top.
    if (g.mining && g.net) {
      ctx.font = '600 13px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = hudInk('cc'); ctx.fillRect(w / 2 - 190, 8, 380, 24);
      ctx.fillStyle = hudTone('heading'); ctx.fillText('Mining room ' + g.net.code + (g.net.down ? ' (reconnecting…)' : '') + ' · ' + pilots().map(c => c.name).join(' · '), w / 2, 25, 370);
    }
    ctx.font = '600 12px system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    // Player panel
    const pw = small ? 230 : 280, px = 14, py = h - 104 - 18 * Math.max(1, p.weapons.length);
    ctx.fillStyle = hudInk('d9'); ctx.fillRect(px - 8, py - 22, pw + 16, h - py + 14);
    ctx.fillStyle = hudTone('heading'); ctx.fillText(p.name, px, py - 6);
    plateDiagram(ctx, p, px + 34, py + 44, 64);
    const bx = px + 78, bw = pw - 80;
    ctx.fillStyle = hudTone('ink'); ctx.fillText('Hull ' + Math.max(0, Math.ceil(p.hull)) + '/' + p.hullMax, bx, py + 8);
    bar(ctx, bx, py + 12, bw, 6, p.hull / p.hullMax, '#ff6a52');
    if (p.shield) {
      const s = p.shield;
      ctx.fillStyle = s.overload > 0 ? '#ff8a6a' : hudTone('ink');
      ctx.fillText(s.overload > 0 ? 'Shield overloaded' : s.charging ? 'Shield charging · down' : 'Shield ' + (s.up ? 'up' : 'down') + (s.arc < 360 ? ' · ' + s.arc + '° arc' : ''), bx, py + 32);
      bar(ctx, bx, py + 36, bw, 6, s.hp / s.max, s.charging ? '#e8d36a' : s.up ? shieldHex(s) : '#4a4a62');
    } else { ctx.fillStyle = hudTone('muted'); ctx.fillText('No shield', bx, py + 32); }
    const cap = p.cap;
    ctx.fillStyle = cap.hp < cap.max * .15 ? '#ff8a6a' : hudTone('ink');
    ctx.fillText('Capacitor ' + Math.floor(cap.hp) + '/' + cap.max + (p.boosting ? ' · boosting' : cap.boostRest ? ' · boost recharging' : ''), bx, py + 56);
    bar(ctx, bx, py + 60, bw, 6, cap.hp / cap.max, '#e8d36a');
    let wy = py + 82;
    for (const [index, weapon] of p.weapons.entries()) {
      const stocked = !UNLIMITED_AMMO && !weapon.gun.charge && weapon.type in p.ammoMax;
      const empty = stocked ? p.ammo[weapon.type]<(weapon.gun.rounds??1) : weapon.starved;
      ctx.fillStyle = empty ? '#ff8a6a' : hudTone('ink');
      // Number, then an AUTO tag, then the name, trimmed so it never runs into the reload bar.
      const color = ctx.fillStyle, lead = index < 9 ? index + 1 + ' ' : '';
      let tx = bx;
      ctx.fillText(lead, tx, wy); tx += ctx.measureText(lead).width;
      // Fire mode tag: AUTO, or G1 / G2 for the mouse button that fires it.
      if (weapon.auto || g.autofire) { ctx.fillStyle = '#8fe3a2'; const tag = crewedGun(weapon) && !guest() ? ORDERS[weapon.order]?.[1] || 'AUTO' : 'AUTO'; ctx.fillText(tag, tx, wy); tx += ctx.measureText(tag + ' ').width; ctx.fillStyle = color; }
      else { ctx.fillStyle = weapon.group === 2 ? '#f0b46a' : '#8fc3f0'; ctx.fillText('G' + weapon.group, tx, wy); tx += ctx.measureText('G' + weapon.group + ' ').width; ctx.fillStyle = color; }
      let label = weapon.name + (stocked ? ' · ' + p.ammo[weapon.type] + '/' + p.ammoMax[weapon.type] : weapon.gun.beam ? (weapon.gun.drain ? ' · ' + weapon.gun.drain + ' charge/s' : ' · continuous') : weapon.gun.charge ? ' · ' + weapon.gun.charge + ' charge' : '');
      const room = bx + bw - 46 - tx;
      while (label.length > 4 && ctx.measureText(label).width > room) label = label.slice(0, -2).trimEnd() + '…';
      ctx.fillText(label, tx, wy);
      bar(ctx, bx + bw - 40, wy - 8, 40, 5, 1 - clamp(weapon.cooldown * weapon.gun.rate, 0, 1), '#9ad0a0');
      wy += 18;
    }
    if (!p.weapons.length) { ctx.fillStyle = hudTone('muted'); ctx.fillText('No weapons fitted', bx, wy); wy += 18; }
    ctx.fillStyle = hudTone('muted'); ctx.fillText(weightClass(p.mass) + ' · ' + Math.round(p.mass) + ' t · thrust ' + p.thrust + (g.autofire ? ' · autofire' : ''), bx, wy);
    const speed = Math.round(Math.hypot(p.vx, p.vy));
    ctx.fillStyle = hudTone('muted'); ctx.fillText(speed + ' m/s', px, h - 12);
    // Enemy panel
    if (e && (g.mining || g.arena ? live(e) : e.hull > 0 || e.kind !== 'Dummy')) {
      const ew = small ? 220 : 300, ex = w / 2 - ew / 2, ey = 14;
      ctx.fillStyle = hudInk('d9'); ctx.fillRect(ex - 8, ey - 6, ew + 16, 70);
      const many = g.hostiles.length > 1 ? '  ·  ' + g.hostiles.filter(x => x.hull > 0).length + ' left' : '';
      ctx.fillStyle = '#ffb08a'; ctx.fillText(e.name + many + (e.weak ? '  ·  weak to ' + e.weak : ''), ex + 50, ey + 10, ew - 50);
      plateDiagram(ctx, e, ex + 20, ey + 32, 40);
      bar(ctx, ex + 50, ey + 18, ew - 50, 6, e.hull / e.hullMax, '#ff6a52');
      if (e.shield) bar(ctx, ex + 50, ey + 30, ew - 50, 6, e.shield.overload > 0 ? 0 : e.shield.hp / e.shield.max, shieldHex(e.shield));
      ctx.fillStyle = hudTone('muted');
      ctx.fillText(FACINGS.map(f => FACING_NAMES[f][0] + ' ' + Math.ceil(e.armor[f].hp)).join('  '), ex + 50, ey + 54);
      if (g.contact?.side === 'player' && !g.ended) {
        const ship = g.contact, integrity = ship.hull / ship.hullMax;
        const color = integrity < .35 ? '#ff8264' : '#81e4c4';
        ctx.fillStyle = hudInk('d9'); ctx.fillRect(ex - 8, ey + 66, ew + 16, 36);
        ctx.fillStyle = color; ctx.fillText('Protect ' + ship.name, ex, ey + 80, ew - 50);
        ctx.textAlign = 'right'; ctx.fillText(Math.ceil(integrity * 100) + '%', ex + ew, ey + 80);
        ctx.textAlign = 'left';
        bar(ctx, ex, ey + 85, ew, 4, integrity, color);
        bar(ctx, ex, ey + 92, ew, 3, ship.shield.hp / ship.shield.max, shieldHex(ship.shield));
      }
    }
    if (live(e)) offscreenPointer(ctx, w, h, e, '#ff8a6a', 30);
    if (g.contact?.side === 'player' && !g.ended) offscreenPointer(ctx, w, h, g.contact, '#81e4c4', 56);
    // Reticle
    if (showReticle) {
      const { sx, sy } = g.pointer;
      ctx.strokeStyle = g.pointer.down || g.pointer.down2 ? hudTone('heading') : '#cfe0ff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy, 10, 0, TAU); ctx.moveTo(sx - 16, sy); ctx.lineTo(sx - 6, sy); ctx.moveTo(sx + 6, sy); ctx.lineTo(sx + 16, sy);
      ctx.moveTo(sx, sy - 16); ctx.lineTo(sx, sy - 6); ctx.moveTo(sx, sy + 6); ctx.lineTo(sx, sy + 16); ctx.stroke();
    }
    if (g.mining) miningHud(ctx, w, h, small);
    // Scene and messages
    const scene = g.options.scene;
    ctx.textAlign = 'right'; ctx.fillStyle = '#9aa8bd';
    if (scene?.name) ctx.fillText(scene.name + (scene.type ? ' · ' + scene.type : ''), w - 14, h - 12);
    ctx.textAlign = 'center';
    if (g.message && g.t - g.message.t < 4) {
      ctx.globalAlpha = clamp(4 - (g.t - g.message.t), 0, 1);
      ctx.font = '600 14px system-ui,sans-serif'; ctx.fillStyle = '#ffe2b0';
      ctx.fillText(g.message.text, w / 2, g.contact?.side === 'player' && !g.ended ? 134 : 112); ctx.globalAlpha = 1;
    }
    if (g.spooling) {
      ctx.fillStyle = hudTone('ink'); ctx.font = '600 12px system-ui,sans-serif';
      ctx.fillText('Jump drive charging · ' + Math.max(0, Math.ceil((1 - g.spool) * spoolTime())) + ' s', w / 2, h - 46);
      bar(ctx, w / 2 - 90, h - 40, 180, 6, g.spool, '#b9a6ff');
    }
    raidBanner(ctx, w, h);
    if (g.t < g.hintUntil && !g.ended) {
      ctx.globalAlpha = clamp(g.hintUntil - g.t, 0, 1) * .9;
      ctx.font = '12px system-ui,sans-serif'; ctx.fillStyle = hudTone('ink');
      const k = id => keyLabel(g.binds[id]), align = ctx.textAlign;
      ctx.textAlign = 'right';
      ctx.fillText(k('thrust') + '/' + k('reverse') + ' thrust · ' + k('left') + '/' + k('right') + ' turn · ' + k('strafeLeft') + '/' + k('strafeRight') + ' strafe · ' +
        k('shield') + ' shields · ' + k('boost') + ' boost', w - 14, h - 52);
      ctx.fillText(g.mining ? 'Left / right click fire groups 1 and 2 to cut rock · hold ' + k('scan') + ' on a rock to scan it · mining tools cut fastest and waste least' + (p.weapons.some(x => x.gun.seismic) ? ' · ' + k('missile') + ' throws a Seismic Charge' : '') : 'Left click fires group 1 · right click group 2 · 1–9 set a weapon to group 1, 2 or auto' +
        (p.weapons.some(x => x.type === 'Missile') ? ' · ' + k('missile') + ' missile' : '') + ' · ' + k('autofire') + ' autofire all', w - 14, h - 34);
      ctx.textAlign = align;
      ctx.globalAlpha = 1;
    }
  }

  // The rock under the reticle at the top, the ore hold on the right.
  function assay(rock,p){
    if(!rock.scanned||!rock.minerals.length)return '';
    if(!rock.minerals.some(m=>holdTakes(m.mineral)))return 'No room for these minerals';
    const tools=g.mining.tools;
    if(!tools.length)return 'Fit a cutting tool to extract ore';
    let best=null,keep=0;
    for(const tool of tools){
      const {recovery}=Extraction.profile(rock,tool,p.prospector,p.miningFactor);
      if(recovery>keep){best=tool;keep=recovery;}
    }
    const label={laser:'Laser',drill:'Drill',gun:'Guns',charge:'Seismic'}[best];
    const ore=Extraction.recoverable(rock,rock.area*(g.nebulaFx?.miningMult||1),keep);
    return label+' '+Math.round(keep*100)+'% recovery · '+(ore<1?'<1':'~'+Math.floor(ore))+' t'+
      (rock.fractured?' · fractured':rock.hardness>=1.8&&best!=='charge'&&tools.includes('charge')?' · breach first':'');
  }
  function miningHud(ctx, w, h, small) {
    const rock = g.lock, p = g.player;
    const ey=g.net?44:14;
    if (rock && !live(g.enemy)) {
      const ew = small ? 230 : 320, ex = w / 2 - ew / 2;
      const reading=assay(rock,p);
      ctx.fillStyle = hudInk('d9'); ctx.fillRect(ex - 8, ey - 6, ew + 16, reading ? 80 : 62);
      ctx.textAlign = 'left';
      ctx.fillStyle = hudTone('heading');
      ctx.fillText((rock.scanned ? rock.kind : rock.material + ' rock · unscanned') + ' · ' + Math.round(rock.mass) + ' t', ex, ey + 10,ew);
      bar(ctx, ex, ey + 18, ew, 6, rock.area / rock.area0, rock.cols[0]);
      ctx.fillStyle = rock.scanned ? (rock.minerals.length ? '#bff5c6' : '#9aa8bd') : '#9aa8bd';
      let line = rock.scanned ? (rock.minerals.length ? rock.minerals.map(m => m.mineral + (m.share < .5 ? ' (trace)' : '')).join(' · ') + ' · ' + Math.round(rock.richness * 100) + '% ore' : 'Barren: no ore')
        : p.prospector ? 'Prospector · next ping in '+Math.ceil(Math.max(0,g.pulseCd??0)/(p.utilityFactor??1))+' s' : 'Hold ' + keyLabel(g.binds.scan) + ' to scan';
      if (rock.scanned) line += ' · ' + hardWord(rock.hardness);
      while (line.length > 8 && ctx.measureText(line).width > ew) line = line.slice(0, -2).trimEnd() + '…';
      ctx.fillText(line, ex, ey + 40);
      if(reading){
        ctx.fillStyle='#ffcf80';
        ctx.fillText(reading,ex,ey+60,ew);
      }
    }
    const run = g.run;
    if (run && run.combo >= 3 && !g.ended) {
      const left = clamp(1 - (g.t - run.comboT) / COMBO_WINDOW, 0, 1), cw = 170, cy = rock && !live(g.enemy) ? ey+96 : ey+12;
      ctx.textAlign = 'center'; ctx.fillStyle = run.mult > 1 ? '#ffd27a' : hudTone('ink');
      ctx.fillText('Combo ' + run.combo + (run.mult > 1 ? ' · ×' + run.mult + ' ore' : ''), w / 2, cy);
      ctx.fillStyle = '#ffffff1f'; ctx.fillRect(w / 2 - cw / 2, cy + 6, cw, 3);
      ctx.fillStyle = run.mult > 1 ? '#ffb257' : '#7fd88f'; ctx.fillRect(w / 2 - cw / 2, cy + 6, cw * left, 3);
      ctx.textAlign = 'left';
    }
    const ev = g.event;
    if (ev?.kind === 'derelict' && !ev.looted && !g.ended) {
      const c = ev.craft, close = Math.hypot(c.x - p.x, c.y - p.y) < c.L * .6 + 170;
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffcf9a';
      ctx.fillText(close ? (ev.cut > 0 ? 'Cutting the cargo lock · ' + Math.floor(ev.cut / DERELICT_CUT * 100) + '%' : 'Hold ' + keyLabel(g.binds.scan) + ' to cut the cargo lock') : 'Derelict: ' + Math.round(Math.hypot(c.x - p.x, c.y - p.y)) + ' m', w / 2, h - 150);
      if (ev.cut > 0) { ctx.fillStyle = '#ffffff1f'; ctx.fillRect(w / 2 - 90, h - 142, 180, 4); ctx.fillStyle = '#ffb257'; ctx.fillRect(w / 2 - 90, h - 142, 180 * ev.cut / DERELICT_CUT, 4); }
      ctx.textAlign = 'left';
    }
    if (g.autoMine && !g.ended) { ctx.textAlign = 'center'; ctx.fillStyle = '#9fd3ff'; ctx.fillText('Auto mining · any flight key takes over', w / 2, h - 120); ctx.textAlign = 'left'; }
    const rows = Object.entries(g.haul).sort((a, b) => b[1] - a[1]);
    const hw = 200, hx = w - hw - 16, hy0 = 64, total = rows.reduce((s, [, n]) => s + n, 0), hold = g.mining.hold;
    ctx.fillStyle = hudInk('c0'); ctx.fillRect(hx - 8, hy0 - 18, hw + 16, 57 + 16 * Math.max(1, rows.length));
    const room=hold.room, full=holdFull();
    const partial=!full&&hold.used===room;
    const fill=room?clamp(hold.used/room,0,1):1;
    ctx.textAlign = 'left'; ctx.fillStyle = hudTone('heading'); ctx.fillText('Ore hold', hx, hy0);
    ctx.textAlign = 'right'; ctx.fillStyle = full ? '#ff8a7a' : hudTone('ink'); ctx.fillText(hold.used+' / '+room+' slots', hx + hw, hy0); ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff1f'; ctx.fillRect(hx, hy0 + 6, hw, 6);
    ctx.fillStyle = full ? '#ff6a5a' : fill > .8 ? '#ffb257' : '#7fd88f'; ctx.fillRect(hx, hy0 + 6, hw * fill, 6);
    const hy = hy0 + 14;
    ctx.fillStyle = hudTone('ink');
    if (!rows.length) { ctx.fillStyle = hudTone('muted'); ctx.fillText('Empty', hx, hy + 18); }
    rows.forEach(([mineral, n], i) => {
      mineralIcon(ctx, hx + 5, hy + 13 + i * 16, 5.5, mineral);
      ctx.fillStyle = hudTone('ink'); ctx.fillText(mineral, hx + 14, hy + 18 + i * 16, hw-60);
      ctx.textAlign = 'right'; ctx.fillText(n+' t', hx + hw, hy + 18 + i * 16); ctx.textAlign = 'left';
    });
    ctx.fillStyle = hudTone('muted'); ctx.fillText(full?'Band hold full · '+total+' t':partial?'Partial stacks only · '+total+' t':total+' t · '+(p.prospector?'Prospector':'Manual scan'), hx, hy + 30 + 16 * Math.max(1, rows.length) - 10);
    // Visibility: how loud the ship is on pirate scanners.
    const m = g.mining;
    if (m.pirates) {
      const vy = hy0 - 18 + 57 + 16 * Math.max(1, rows.length) + 6, v = m.vis, hot = v >= VIS.alert;
      const pulse = hot ? .5 + .5 * Math.sin(g.t * (v >= 1 ? 9 : 5)) : 0;
      ctx.fillStyle = hudInk('c0'); ctx.fillRect(hx - 8, vy, hw + 16, 46);
      if (hot) { ctx.strokeStyle = 'rgba(255,90,70,' + (.35 + .45 * pulse) + ')'; ctx.lineWidth = 1.5; ctx.strokeRect(hx - 7.5, vy + .5, hw + 15, 45); }
      ctx.textAlign = 'left'; ctx.fillStyle = hot ? '#ff9a8a' : '#9fd3ff'; ctx.fillText('Visibility', hx, vy + 16);
      ctx.textAlign = 'right'; ctx.fillText(Math.floor(v * 100) + '%', hx + hw, vy + 16); ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff1f'; ctx.fillRect(hx, vy + 22, hw, 6);
      ctx.fillStyle = v >= VIS.alert ? (v >= 1 ? '#ff4a3a' : '#ff6a5a') : v > .5 ? '#ffb257' : '#6fb8ff'; ctx.fillRect(hx, vy + 22, hw * v, 6);
      // The line pirates start listening at.
      ctx.fillStyle = '#ffd0c8'; ctx.fillRect(hx + hw * VIS.alert - .5, vy + 19, 1.5, 12);
      ctx.fillStyle = hudTone('muted');
      const eta = m.raid && !m.raid.done ? Math.max(0, Math.ceil(m.raid.at - g.t)) : 0;
      ctx.fillText(m.raid && !m.raid.done ? (m.raid.warned ? 'Pirates inbound · ' + eta + ' s' : 'Pirates coming in about ' + Math.max(10, Math.round(eta / 10) * 10) + ' s') : v >= VIS.alert ? 'Pirates may notice you' : 'Firing and blasts raise it', hx, vy + 41);
    }
    let ny = hy0 - 18 + 57 + 16 * Math.max(1, rows.length) + 6 + (m.pirates ? 52 : 0);
    if (run?.goals.length && !g.ended) ny += 32 + 16 * run.goals.length;
    // Ore orders taken at ports: what each wants, and how much is aboard counting this run. The sim shows a sample.
    const orders = mineOrders();
    if (orders.length && !g.ended) {
      ctx.fillStyle = hudInk('c0'); ctx.fillRect(hx - 8, ny, hw + 16, 26 + 32 * orders.length);
      ctx.fillStyle = hudTone('heading'); ctx.fillText(orders[0].example ? 'Ore orders · example' : 'Ore orders', hx, ny + 16);
      orders.forEach((o, i) => {
        const y = ny + 34 + i * 32, have = Math.min(o.units, o.have), done = have >= o.units;
        let where = o.siteName + ' · ' + o.reward + ' Mr';
        while (where.length > 8 && ctx.measureText(where).width > hw) where = where.slice(0, -2).trimEnd() + '…';
        mineralIcon(ctx, hx + 5, y - 5, 5.5, o.mineral);
        ctx.fillStyle = done ? '#7fd88f' : hudTone('ink'); ctx.fillText(o.mineral, hx + 14, y);
        ctx.textAlign = 'right'; ctx.fillText(have + '/' + o.units, hx + hw, y); ctx.textAlign = 'left';
        ctx.fillStyle = hudTone('muted'); ctx.fillText(where, hx, y + 14);
      });
    }
    if (run?.goals.length && !g.ended) {
      const gy = hy0 - 18 + 57 + 16 * Math.max(1, rows.length) + 6 + (m.pirates ? 52 : 0);
      ctx.fillStyle = hudInk('c0'); ctx.fillRect(hx - 8, gy, hw + 16, 26 + 16 * run.goals.length);
      ctx.fillStyle = hudTone('heading'); ctx.fillText('Goals', hx, gy + 16);
      run.goals.forEach((goal, i) => {
        const y = gy + 34 + i * 16;
        let label = (goal.done ? '✓ ' : '') + goal.text;
        while (label.length > 8 && ctx.measureText(label).width > hw - 38) label = label.slice(0, -2).trimEnd() + '…';
        ctx.fillStyle = goal.done ? '#7fd88f' : hudTone('ink'); ctx.fillText(label, hx, y);
        ctx.textAlign = 'right'; ctx.fillText(goal.done ? (goal.paid ? '+'+goal.paid : '✓') : Math.min(goal.need, goal.of()) + '/' + goal.need, hx + hw, y); ctx.textAlign = 'left';
      });
    }
  }

  // ---------- Simulator view ----------
  // The simulator can fly any hull with any weapons, armor and ballast. That loadout lives only in this browser and
  // never touches the real ship. Fire modes and key bindings set here also apply to real fights.
  const sim = { args: null, binding: null, onBind: null };
  function loadoutFrom(state) {
    const F = globalThis.Frontier, assembly = F.modules.assemblyOf(state), fit = F.modules.layout(state);
    return { hull: state.hull ?? 0, engine: assembly.engine, armor: { ...F.modules.armorOf(assembly) },
      weapons: [...fit.weapons], large: [...F.modules.largeWeaponSlots(state, fit)], hangar: F.modules.hangarSlots(state, fit), ballast: 0,
      shield: fit.grid?.find(item => item.kind === 'shield')?.tier ?? null, survey: fit.grid?.find(item => item.kind === 'survey')?.tier ?? null };
  }
  function simSubject(state, loadout) {
    if (!loadout) return state;
    const F = globalThis.Frontier, s = structuredClone(state);
    // A ship built in the fitting screen comes back whole, every module and part, while the frame still matches.
    if(loadout.full||s.hull!==loadout.hull){delete s.shipWatch;delete s.systemFault;}
    if (loadout.full && loadout.full.hull === loadout.hull) { s.hull = loadout.full.hull; s.assembly = structuredClone(loadout.full.assembly); s.layout = structuredClone(loadout.full.layout); s.powerRouting = loadout.full.powerRouting || state.powerRouting; }
    if (loadout.hull !== (s.hull ?? 0) || !F.logistics.hulls[s.hull ?? 0]) {
      s.hull = loadout.hull; s.assembly = F.modules.presetAssembly(loadout.hull); s.layout = null;
    }
    s.assembly = { ...structuredClone(F.modules.assemblyOf(s)), engine: F.logistics.hulls[s.hull]?.fixedEngine || loadout.engine };
    s.assembly.armor = { ...F.modules.armorOf(s.assembly), ...loadout.armor };
    F.modules.sync(s);
    const fit = structuredClone(F.modules.layout(s)), large = F.logistics.hulls[s.hull].largeHardpoints || 0;
    fit.weapons = fit.weapons.map((_, i) => loadout.weapons[i] ?? null);
    fit.largeWeapons = Array.from({ length: large }, (_, i) => loadout.large[i] ?? null);
    if (Array.isArray(loadout.hangar)) fit.hangar = F.modules.hangarSlots(s, {hangar: loadout.hangar});
    // The practice shield replaces whatever generator the frame came with. Older saved loadouts have no pick.
    if ('shield' in loadout && fit.grid) {
      const bay = F.modules.equipmentBays(s).find(entry => entry.kind === 'shield');
      fit.grid = fit.grid.filter(item => item.kind !== 'shield');
      if (loadout.shield != null && bay) fit.grid.push({ kind: 'shield', tier: loadout.shield, at: bay.start, debugCompact: bay.width < F.modules.specs.shield[loadout.shield].size || undefined });
    }
    // Same for the survey bay, so a Prospector can be tried on a mining run.
    if ('survey' in loadout && fit.grid) {
      const bay = F.modules.equipmentBays(s).find(entry => entry.kind === 'survey');
      fit.grid = fit.grid.filter(item => item.kind !== 'survey');
      if (loadout.survey != null && bay) fit.grid.push({ kind: 'survey', tier: loadout.survey, at: bay.start });
    }
    s.layout = fit;
    s.cargo = { goods: loadout.ballast ? {0:loadout.ballast} : {}, items: {} };
    delete s.ammo;
    F.modules.sync(s);
    globalThis.FrontierCrew?.commission(s);
    return s;
  }
  // The practice ship refitted in the real fitting screen becomes the simulator loadout.
  function savePracticeFit(subject) {
    const F = globalThis.Frontier, next = settings();
    next.loadout = { ...loadoutFrom(subject), ballast: next.loadout?.ballast || 0,
      full: { hull: subject.hull ?? 0, powerRouting:subject.powerRouting, assembly: structuredClone(F.modules.assemblyOf(subject)), layout: structuredClone(F.modules.layout(subject)) } };
    saveSettings(next);
  }
  // Every ring material and ring type, with an optional gnawer nest in metal rings. The run uses the practice loadout,
  // so a Prospector, mining tools and the Seismic Charge can be tried before buying them.
  function miningPanel(subject, pick) {
    const F = globalThis.Frontier, mounted = F.modules.mountedWeapons(subject);
    const survey = (F.modules.layout(subject).grid || []).find(item => item.kind === 'survey');
    const tools = [...mounted.filter(({ weapon }) => weapon.miningYield || weapon.miningHardware).map(({ weapon }) => weapon.name),
      ...(survey && F.modules.specs.survey[survey.tier]?.surveyLevel === 0 ? ['Prospector'] : [])];
    const debris = pick.kind === 'debris', material = debris ? 'Dusty' : pick.material;
    const choose = (field, value, options, label, disabled) => '<label><span>' + label + '</span><select data-mine="' + field + '"' + (disabled ? ' disabled' : '') + '>' +
      options.map(([v, text]) => '<option value="' + v + '"' + (v === value ? ' selected' : '') + '>' + text + '</option>').join('') + '</select></label>';
    // One shrinkable column and short option names keep every select on the panel; the minerals are listed below instead.
    return '<div class="sim-loadout" style="grid-template-columns:minmax(0,1fr)">' +
      choose('material', material, Object.keys(ROCK).map(m => [m, m]), 'Ring material', debris) +
      choose('kind', pick.kind, Object.entries(RING_KINDS).map(([id, k]) => [id, k.name + (id === 'debris' ? ' · dust' : '')]), 'Ring type') +
      '<label><span>Gnawer nest</span><select data-mine="nest"' + (material !== 'Metallic' ? ' disabled' : '') + '>' +
      '<option value=""' + (!pick.nest ? ' selected' : '') + '>No nest</option><option value="1"' + (pick.nest ? ' selected' : '') + '>Nest</option></select></label>' +
      choose('pirates', pick.pirates || 'chance', [['none', 'No pirates'], ['chance', 'By visibility'], ['always', 'Pirates come']], 'Pirates') +
      '</div><p class="subtle">' + material + ' rock carries ' + Object.keys(ROCK[material].minerals).join(', ') + '.' + (material !== 'Metallic' ? ' Gnawer nests live in Metallic rings.' : '') + '</p>' +
      '<div class="actions"><button type="button" class="primary" data-mine-go>Start mining run</button><button type="button" data-mine-showcase title="Every rock from every ring material, side by side. Nothing drifts; a rock comes back a few seconds after it is destroyed.">Rock showcase</button></div>' +
      '<div class="sim-online"><span>Online mining · up to 4 pilots on the same field</span><button type="button" data-mine-net="host">Host a mining room</button>' +
      '<input type="text" maxlength="4" placeholder="Code" aria-label="Mining room code" data-mine-code autocomplete="off" spellcheck="false"><button type="button" data-mine-net="join">Join</button>' +
      '<small class="subtle" data-mine-status role="status"></small></div>' +
      '<p class="subtle">Mining kit in the practice loadout: ' + (tools.join(', ') || 'none, so only your guns will chip the rock') + '. ' +
      'Scan rocks to see what they carry, then bite them down. Ice and dust are soft, Rocky rocks vary with their mineral (olivine is hardest), metal is slowest. ' +
      'A laser preserves up to 95% of soft ore. For metal, bring a drill or fracture it with a Seismic Charge before cutting. A Prospector automatically maps nearby rocks and raises recovery. The utility power setting controls scan speed.' +
      (material === 'Metallic' ? ' A nest wakes when you dig near it.' : '') + '</p>';
  }
  function renderPractice(root, state, scene) {
    sim.args = { root, state, scene };
    const F = globalThis.Frontier, prefs = settings(), loadout = prefs.loadout;
    const subject = simSubject(state, loadout);
    root.dispatchEvent(new CustomEvent('practice-ship', {detail:subject}));
    const fit = F.modules.stats(subject), armor = F.modules.armorOf(F.modules.assemblyOf(subject)), parts = F.modules.shipParts.armor;
    const mounted = F.modules.mountedWeapons(subject).filter(({weapon})=>!weapon.fittingOnly);
    const hullLength = (globalThis.fittingHullArt?.(subject) || {}).length || 104, handling = drive(fit.driveMass || fit.mass || 40, fit.thrust || 10, hullLength);
    const L = loadout || loadoutFrom(state), hulls = F.logistics.hulls, specs = F.modules.specs;
    const select = (field, value, options, label) => '<label><span>' + label + '</span><select data-load="' + field + '">' +
      options.map(([v, text]) => '<option value="' + v + '"' + (String(v) === String(value) ? ' selected' : '') + '>' + text + '</option>').join('') + '</select></label>';
    const weaponOptions = list => [['', 'Empty'], ...list.flatMap((w,i)=>w.fittingOnly?(w.miningHardware?[[i,w.name+' · mining only']]:[]):[[i,w.name]])];
    const shoulders = F.modules.layout(subject).weapons.length, large = hulls[L.hull].largeHardpoints || 0;
    const editor = '<div class="sim-loadout">' +
      select('hull', L.hull, hulls.map((h, i) => [i, h.name + ' · ' + h.role]), 'Hull') +
      // A hull with its own engine cluster (the Fleet Carrier) has no engine to pick.
      (hulls[L.hull].fixedEngine ? '' : select('engine', L.engine, Object.entries(F.modules.shipParts.engine).map(([id, part]) => [id, part.name]), 'Engine')) +
      select('shield', ('shield' in L ? L.shield : loadoutFrom(subject).shield) ?? '', [['', 'None'], ...specs.shield.map((s, i) => [i, s.name + (s.arc ? ' · ' + s.arc + '°' : ' · bubble')])], 'Shield') +
      select('survey', ('survey' in L ? L.survey : loadoutFrom(subject).survey) ?? '', [['', 'None'], ...specs.survey.map((s, i) => [i, s.name + (s.surveyLevel === 0 ? ' · rock scanner' : '')])], 'Survey bay') +
      Array.from({ length: shoulders }, (_, i) => select('weapons.' + i, L.weapons[i] ?? '', weaponOptions(specs.weapon), shoulders > 2 ? 'Turret ' + (i + 1) : (i ? 'Starboard' : 'Port') + ' turret')).join('') +
      Array.from({ length: large }, (_, i) => select('large.' + i, L.large[i] ?? '', weaponOptions(specs.largeWeapon), 'Forward mount ' + (i + 1))).join('') +
      F.modules.hangarSlots(subject).map((id, i) => select('hangar.' + i, id ?? '', [['', 'Empty'], ...hulls.flatMap(h => h.sizeClass === 0 ? [[h.id, h.name]] : [])], 'Launch pad ' + (i + 1))).join('') +
      FACINGS.map(f => select('armor.' + f, armor[f], Object.entries(parts).map(([id, part]) => [id, part.name]), FACING_NAMES[f] + ' plating')).join('') +
      '<label><span>Cargo ballast · <b>' + (L.ballast || 0) + ' t</b></span><input type="range" min="0" max="200" step="10" value="' + (L.ballast || 0) + '" data-load="ballast"></label>' +
      '</div><div class="actions"><button type="button" class="primary" data-sim-fit title="Refit a practice copy in the full fitting screen: modules, cargo rows, parts. Your real ship is untouched.">Open fitting screen</button>' + (loadout?.full && loadout.full.hull === loadout.hull ? '<span class="subtle">Custom fit from the fitting screen.</span>' : '') + (loadout ? '<button type="button" data-sim-reset="loadout">Back to my ship</button>' : '<span class="subtle">Showing your current ship. Change anything to try another loadout.</span>') + '</div>';
    const fireRows = mounted.length ? mounted.map(({ kind, point, weapon }, i) => {
      const key = weaponKey(subject, kind, point), mode = fireModeOf(fireMode(prefs.fire[key]));
      return '<li style="flex-wrap:wrap;gap:.3rem"><span><kbd>' + (i + 1) + '</kbd> ' + weapon.name + '</span><span class="sim-mode" role="group" aria-label="' + weapon.name + ' fire mode">' +
        FIRE_MODES.map(([id, label, help]) => '<button type="button" data-fire="' + key + '" data-mode="' + id + '" title="' + help + '" aria-pressed="' + (mode === id) + '">' + label + '</button>').join('') + '</span></li>';
    }).join('') : '<li class="subtle">No weapons fitted.</li>';
    const keyRows = ACTIONS.map(([id, label]) => '<li><span>' + label + '</span><button type="button" class="sim-key" data-bind="' + id + '" aria-pressed="' + (sim.binding === id) + '">' +
      (sim.binding === id ? 'Press a key…' : keyLabel(prefs.keys[id])) + '</button></li>').join('');
    root.innerHTML = '<header class="sim-header"><div><h2>Combat simulator</h2><p>Fly any hull and loadout in real time. Nothing you do here changes your ship.</p></div></header>' +
      '<div class="sim-grid"><section><h3>Exercises</h3><div class="sim-launch">' +
      '<button type="button" class="primary" data-sim="arena" title="Call in any enemy, as many as you like, or fight endless waves">Arena</button>' +
      '<div class="sim-online"><span>Online arena · up to 4 pilots</span><button type="button" data-net="host">Host a room</button>' +
      '<input type="text" maxlength="4" placeholder="Code" aria-label="Room code" data-net-code autocomplete="off" spellcheck="false"><button type="button" data-net="join">Join</button>' +
      '<small class="subtle" data-net-status role="status"></small></div>' +
      '<button type="button" class="primary" data-sim="dummy">Target dummy</button></div>' +
      ['Pirate', 'Alien'].map(kind => '<p class="subtle">Spar against ' + (kind === 'Pirate' ? 'pirates' : 'aliens') + '</p><div class="sim-launch">' +
        ENEMY_CLASSES[kind].map(c => '<button type="button" data-sim="' + kind + '" data-class="' + c.id + '" title="' +
          [...c.turrets, ...c.fixed].map(([id], i) => kind === 'Alien' ? ALIEN_GUNS[id].name : (i < c.turrets.length ? specs.weapon[id] : specs.largeWeapon[id]).name).join(', ') + '">' +
          c.name + '</button>').join('') + '</div>').join('') +
      '<p class="subtle">Fauna · melee only</p><div class="sim-launch">' + FAUNA_SPARS.map(([id, name, count]) => '<button type="button" data-sim="Fauna" data-class="' + id + '" title="' +
        (id === 'maw' ? 'L 960. Its gullet pulls you in and its jaws crush; the rear plating is thinnest.' : count + ' Ferrite Gnawers. They latch on and chew plating; a raised shield throws them off.') + '">' + name + '</button>').join('') + '</div>' +
      '<p class="subtle">The dummy has heavy plating at the front, standard on the starboard side and light plating on the port side and rear. ' +
      'Kinetic rounds tear through plating, disruptors strip shields, and missiles hit bare hull hardest. Alien bile is acid: it eats plating fastest of all.</p>' +
      '<h3>Mining simulator</h3>' + miningPanel(subject, prefs.mining) +
      '<h3>Loadout <small>practice only</small></h3>' + editor + '</section>' +
      '<section><h3>' + (loadout ? 'Practice loadout' : 'Your loadout') + '</h3><dl class="sim-fit">' +
      '<div><dt>Frame</dt><dd>' + hulls[subject.hull].name + '</dd></div>' +
      '<div><dt>Hull</dt><dd>' + fit.hull + '</dd></div>' +
      '<div><dt>Shield</dt><dd>' + (fit.shield ? fit.shield * 4 + (fit.shieldArc < 360 ? ' · ' + fit.shieldArc + '° arc' : ' · bubble') : 'None') + '</dd></div>' +
      '<div><dt>Weapons</dt><dd>' + (mounted.map(m => m.weapon.name).join(', ') || 'None') + '</dd></div>' +
      Object.entries(F.modules.magazines(subject)).map(([type, max]) => '<div><dt>' + (type === 'Missile' ? 'Missiles' : 'Rail slugs') + '</dt><dd>' + max + ' (full in practice)</dd></div>').join('') +
      '<div><dt>Capacitor</dt><dd>' + Math.max(24, (fit.supply || 6) * 8) + ' · recharges ' + fit.capRegen.toFixed(1) + '/s</dd></div>' +
      '<div><dt>Mass · thrust</dt><dd>' + Math.round(fit.mass) + ' t · ' + fit.thrust + ' (' + Math.round(handling.accel) + ' m/s²)</dd></div>' +
      '<div><dt>Weight class</dt><dd>' + weightClass(fit.mass || 40) + ' · ' + (fit.thrust / (fit.mass || 40)).toFixed(2) + ' thrust/t</dd></div>' +
      '<div><dt>Top speed · turn</dt><dd>' + Math.round(handling.top) + ' m/s · ' + Math.round(handling.turn * 57.3) + '°/s</dd></div></dl>' +
      '<p class="subtle">Mass is everything: cargo, armor and large guns slow acceleration, top speed and turning. Long hulls turn slower still. Heavy ships hit harder when they ram and shrug off kinetic hits that knock light ships around.</p>' +
      '<h3>Fire modes</h3><p class="subtle">Group 1 weapons fire while you hold the left mouse button, group 2 while you hold the right. Auto weapons pick off the target on their own whenever it is in range. Number keys step a weapon through the three mid-fight; shields are on their own key.</p>' +
      '<ul class="sim-list">' + fireRows + '</ul></section>' +
      '<section><h3>Key bindings</h3><p class="subtle">Click an action, then press its new key. Esc cancels. These apply to real fights too.</p>' +
      '<ul class="sim-list">' + keyRows + '</ul><div class="actions"><button type="button" data-sim-reset="keys">Reset keys</button></div>' +
      '<dl class="sc-keys"><div><dt>Mouse</dt><dd>Aim turrets</dd></div><div><dt>Left click</dt><dd>Hold to fire group 1</dd></div><div><dt>Right click</dt><dd>Hold to fire group 2</dd></div>' +
      '<div><dt>1–9</dt><dd>Set a weapon to group 1, group 2 or auto</dd></div><div><dt>Wheel</dt><dd>Zoom</dd></div><div><dt>Esc</dt><dd>Pause</dd></div></dl></section></div>';
    const rerender = () => renderPractice(root, state, scene);
    const store = mutate => { const next = settings(); next.loadout = mutate(structuredClone(next.loadout || loadoutFrom(state))); saveSettings(next); rerender(); };
    root.querySelectorAll('[data-mine]').forEach(input => input.onchange = () => {
      const next = settings(), field = input.dataset.mine;
      next.mining[field] = field === 'nest' ? Boolean(input.value) : input.value;
      saveSettings(next); rerender();
    });
    root.querySelector('[data-mine-go]')?.addEventListener('click', () => {
      const pick = settings().mining, material = pick.kind === 'debris' ? 'Dusty' : pick.material;
      open({ state: simSubject(state, settings().loadout), scene, practice: 'mining',
        mining: { material, kind: pick.kind, nest: pick.nest && material === 'Metallic', planetType: material === 'Icy' ? 'Ice giant' : 'Gas giant',
          pirates: pick.pirates === 'always' ? 'always' : pick.pirates === 'none' ? 0 : .35 } });
    });
    const miningPick = () => { const pick = settings().mining, material = pick.kind === 'debris' ? 'Dusty' : pick.material;
      return { material, kind: pick.kind, nest: pick.nest && material === 'Metallic', planetType: material === 'Icy' ? 'Ice giant' : 'Gas giant',
        pirates: pick.pirates === 'always' ? 'always' : pick.pirates === 'none' ? 0 : .35 }; };
    root.querySelector('[data-mine-showcase]')?.addEventListener('click', () => {
      open({ state: simSubject(state, settings().loadout), scene, practice: 'mining', mining: { material: 'Rocky', kind: 'narrow', nest: false, pirates: 0, showcase: true, planetType: 'Gas giant' } });
    });
    root.querySelectorAll('[data-mine-net]').forEach(button => button.onclick = () => {
      const status = root.querySelector('[data-mine-status]'), code = root.querySelector('[data-mine-code]').value.trim().toUpperCase();
      if (button.dataset.mineNet === 'host') netConnect(state, scene, null, status, miningPick());
      else if (/^[A-Z]{4}$/.test(code)) netConnect(state, scene, code, status);
      else status.textContent = 'Enter the four-letter room code.';
    });
    root.querySelectorAll('[data-sim]').forEach(button => button.onclick = () => {
      const kind = button.dataset.sim;
      open({ state: simSubject(state, settings().loadout), scene, practice: kind === 'dummy' || kind === 'arena' ? kind : 'spar', enemy: kind === 'dummy' || kind === 'arena' ? null : kind, enemyClass: button.dataset.class });
    });
    root.querySelectorAll('[data-net]').forEach(button => button.onclick = () => {
      const status = root.querySelector('[data-net-status]'), code = root.querySelector('[data-net-code]').value.trim().toUpperCase();
      if (button.dataset.net === 'host') netConnect(state, scene, null, status);
      else if (/^[A-Z]{4}$/.test(code)) netConnect(state, scene, code, status);
      else status.textContent = 'Enter the four-letter room code.';
    });
    root.querySelectorAll('[data-load]').forEach(input => input.onchange = () => store(next => {
      const [field, sub] = input.dataset.load.split('.'), raw = input.value;
      if (field === 'hull') {
        // Use the actual yard fit, including the dedicated forward guns on turretless hulls.
        const fresh = F.logistics.newShip('practice',Number(raw));
        F.modules.sync(fresh);
        return { ...loadoutFrom(fresh), ballast: next.ballast, full:{
          hull:fresh.hull,assembly:F.modules.assemblyOf(fresh),layout:fresh.layout,powerRouting:[2,2,2,2]
        } };
      }
      if (field === 'engine') next.engine = raw;
      if (field === 'shield') next.shield = raw === '' ? null : Number(raw);
      if (field === 'survey') next.survey = raw === '' ? null : Number(raw);
      if (field === 'ballast') next.ballast = Number(raw);
      if (field === 'armor') next.armor[sub] = raw;
      if (field === 'hangar') {
        next.hangar = F.modules.hangarSlots(subject);
        next.hangar[Number(sub)] = raw || null;
      }
      if (field === 'weapons' || field === 'large') next[field][Number(sub)] = raw === '' ? null : Number(raw);
      return next;
    }));
    root.querySelector('[data-sim-fit]')?.addEventListener('click', () =>
      root.dispatchEvent(new CustomEvent('practice-fit', { bubbles: true, detail: simSubject(state, settings().loadout) })));
    root.querySelectorAll('[data-fire]').forEach(button => button.onclick = () => {
      const next = settings();
      if (button.dataset.mode === '1') delete next.fire[button.dataset.fire]; else next.fire[button.dataset.fire] = button.dataset.mode;
      saveSettings(next); rerender();
    });
    root.querySelectorAll('[data-sim-reset]').forEach(button => button.onclick = () => {
      const next = settings();
      if (button.dataset.simReset === 'keys') next.keys = { ...DEFAULT_KEYS }; else next.loadout = null;
      saveSettings(next); sim.binding = null; rerender();
    });
    root.querySelectorAll('[data-bind]').forEach(button => button.onclick = () => {
      sim.binding = sim.binding === button.dataset.bind ? null : button.dataset.bind;
      rerender();
      root.querySelector('[data-bind="' + sim.binding + '"]')?.focus();
    });
    if (sim.onBind) removeEventListener('keydown', sim.onBind, true);
    sim.onBind = null;
    if (sim.binding) {
      sim.onBind = event => {
        if (!sim.binding || g) return;
        event.preventDefault(); event.stopPropagation();
        const key = event.key.toLowerCase(), action = sim.binding;
        removeEventListener('keydown', sim.onBind, true); sim.onBind = null; sim.binding = null;
        if (key !== 'escape' && !/^[1-9]$/.test(key) && !['tab', 'enter'].includes(key)) {
          const next = settings(), clash = Object.keys(next.keys).find(id => id !== action && next.keys[id] === key);
          if (clash) next.keys[clash] = next.keys[action];   // swap, so no action is left unbound
          next.keys[action] = key;
          saveSettings(next);
        }
        rerender();
        root.querySelector('[data-bind="' + action + '"]')?.focus();
      };
      addEventListener('keydown', sim.onBind, true);
    }
  }

  const landingFlight={
    craft(state){
      const ship=playerCraft(state,true,true);
      ship.L=Math.min(132,ship.L*.8);
      ship.shield=null;
      return ship;
    },
    width:widthOf,
    controls(){
      const reserved=new Set(['arrowup','arrowdown','shift','escape',' ']);
      const saved=settings().keys;
      const names=['thrust','reverse','left','right','strafeLeft','strafeRight','brake'];
      const keys=names.map(name=>saved[name]);
      const useDefaults=keys.some(key=>reserved.has(key)||typeof key!=='string')||new Set(keys).size!==names.length;
      const bindings=useDefaults?DEFAULT_KEYS:saved;
      return Object.fromEntries(names.map(name=>[name,bindings[name]]));
    },
    step(ship,keys,bindings,dt,brake){
      ship.input=pilotInput(keys,bindings);
      if(brake)ship.input.thrust=ship.input.strafe=0;
      fly(ship,dt,true,brake);
    },
    paint:(ctx,ship)=>drawCraft(ctx,ship,true),
    wreck:(ship,scale=1)=>wreckage(ship,scale),
    stepWreck,
    drawWreck,
    boom:(size=1)=>{try{Sound.play('boom',{k:size});}catch{}},
    tone:(...args)=>{try{Sound.tone(...args);}catch{}},
    // The fight's own sound engine on the pad. `sound` runs every frame: the drive is a held voice that opens up with the
    // controls (power 0 lets it fade out), the same one a ship has in combat. `cue` plays a one-off combat sound.
    wake:()=>{try{Sound.init();}catch{}},
    sound(ship,{power=1,lift=0,inside=false,wind=0,traffic=[]}={}){
      try{
        if(!power){Sound.sweep();return;}
        Sound.listen(ship.x,ship.y,1,640);
        if(power>0){
          const i=ship.input||{},p=Math.min(1,power);
          const drive=Math.max(Math.max(0,i.thrust||0),Math.abs(i.thrust||0)*.5,Math.abs(i.strafe||0)*.6,Math.abs(i.turn||0)*.25,Math.abs(lift)*.7);
          Sound.hold('landing-engine','engine',{level:.45*p,pan:0},drive*p,lift>0?.3*p:0,{engine:ship.engine,inside,strafe:i.strafe,reverse:i.thrust<0});
          if(wind)Sound.hold('atmosphere','engine',{level:wind*.48,pan:0},0,0,{wind,environment:true});
          for(const craft of traffic){
            const dx=craft.x-ship.x,dy=craft.y-ship.y,d=Math.hypot(dx,dy)||1;
            const closing=((ship.vx-craft.vx)*dx+(ship.vy-craft.vy)*dy)/d;
            if(d<1450)Sound.hold(craft,'engine',{level:.36/(1+d/320),pan:clamp(dx/470,-1,1)},.7,0,{shift:clamp(1+closing/1200,.7,1.35)});
          }
        }
        Sound.sweep();
      }catch{}
    },
    cue:(name,v=1)=>{try{Sound.init();Sound.play(name,{v,own:true});}catch{}},
    // A combat sound out in the approach, placed relative to the pilot's ship.
    sfx:(name,x,y,k=1)=>{try{Sound.play(name,{x,y,k});}catch{}},
    // The pilot's fitted guns, as the fight would fire them. Mining tools stay off.
    // They are the ship's own weapons, so the turrets drawn on the hull swing with the aim and flash when they fire.
    guns:ship=>(ship.weapons||[]).filter(w=>!w.mining&&!w.gun?.seismic).map(w=>Object.assign(w,{sound:fireSound(w),cooldown:0,angle:0,flash:0,beam:null})),
    // Where a weapon sits on the hull, in the landing world; back moves the point toward the stern (a beam's emitter tip).
    mount:(ship,w,back=0)=>artPoint(ship,w.mount[0],w.mount[1]-back),
    quiet:()=>{try{Sound.sweep();}catch{}},
  };
  // ---------- Sound lab ----------
  // Every combat sound with live controls. Edits apply to this browser at once; Copy settings hands them over to be
  // baked into BAKED for every player.
  const LAB_GROUPS = [
    ['Weapons', [['laser', 'Pulse laser'], ['cannon', 'Autocannon'], ['rail', 'Rail cannon'], ['scatter', 'Flak scattergun'], ['disrupt', 'Disruptor'],
      ['missile', 'Missile launch'], ['ram', 'Chain Bumper'], ['beamOn', 'Beam ignition'], ['mine', 'Mining laser'], ['seismicLaunch', 'Seismic launcher']]],
    ['Mining', [['seismicBoom', 'Seismic detonation'], ['rockHit', 'Rock impact'], ['rockBreak', 'Chunk fracture'], ['faultSplit', 'Fault clean split'],
      ['geodeCrack', 'Geode cracked'], ['orePickup', 'Ore pickup'], ['comboTier', 'Combo / goal chime'], ['scanLock', 'Scanner lock'],
      ['prospectorPing', 'Prospector wave'], ['chargePlant', 'Charge anchor'], ['chargeTick', 'Charge countdown'], ['rockKnock', 'Rock collision'], ['nestWake', 'Gnawer nest']]],
    ['Alien weapons', [['acid', 'Bile spitter'], ['spore', 'Spore mortar'], ['barbs', 'Barb swarm']]],
    ['Hits', [['shield', 'Shield hit'], ['armor', 'Armor hit'], ['hull', 'Hull hit'], ['crunch', 'Ramming'], ['overload', 'Shield collapse'],
      ['shieldUp', 'Shields up'], ['shieldDown', 'Shields down']]],
    ['Explosions & drive', [['boom', 'Explosion'], ['boost', 'Boost'], ['boostOut', 'Boost sputter']]],
    ['Comms', [['radio', 'Radio blip'], ['fault', 'System fault']]],
  ];
  const LAB_SIZE = {
    laser: [0, 2, 1, 'Grade'], beamOn: [0, 2, 1, 'Kind'], boom: [.2, 2.2, .1, 'Size'], seismicBoom: [.6, 1.6, .1, 'Power'],
    rockHit: [0, 3, 1, 'Material'], rockBreak: [0, 3, 1, 'Material'], orePickup: [1, 30, 1, 'Combo'], scanLock: [0, 2, 1, 'Result'],
    chargeTick: [0, 1, .2, 'Urgency'], rockKnock: [.2, 1.5, .1, 'Force'],
  };
  const LAB_SLIDERS = [
    ['vol', 'Volume', 0, 3, .05, 1, v => Math.round(v * 100) + '%'],
    ['pitch', 'Pitch', -24, 24, .5, 0, v => (v > 0 ? '+' : '') + v + ' st'],
    ['stretch', 'Length', .25, 3, .05, 1, v => '×' + v.toFixed(2)],
    ['tone', 'Tone layers', 0, 3, .05, 1, v => Math.round(v * 100) + '%'],
    ['noise', 'Noise layers', 0, 3, .05, 1, v => Math.round(v * 100) + '%'],
    ['bass', 'Bass', -18, 18, .5, 0, v => (v > 0 ? '+' : '') + v + ' dB'],
    ['treble', 'Treble', -18, 18, .5, 0, v => (v > 0 ? '+' : '') + v + ' dB'],
    ['drive', 'Drive', 0, 1, .02, 0, v => Math.round(v * 100) + '%'],
    ['wet', 'Reverb', 0, 3, .05, 1, v => Math.round(v * 100) + '%'],
  ];
  const lab = { pick: 'laser', k: {}, own: true };
  // Only what differs from neutral, so the copied settings stay short.
  function labTrim(tw) {
    const out = {};
    for (const [key, , , , , neutral] of LAB_SLIDERS) if (tw[key] != null && Math.abs(tw[key] - neutral) > 1e-6) out[key] = tw[key];
    const layers = {};
    for (const [i, L] of Object.entries(tw.layers || {})) {
      const l = {};
      if (L.off) l.off = true;
      if (L.v != null && Math.abs(L.v - 1) > 1e-6) l.v = L.v;
      if (L.pitch) l.pitch = L.pitch;
      if (Object.keys(l).length) layers[i] = l;
    }
    if (Object.keys(layers).length) out.layers = layers;
    return Object.keys(out).length ? out : null;
  }
  const labHz = f => f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 0 : 1) + ' kHz' : Math.round(f) + ' Hz';
  function labLayerName(L) {
    const sweep = Math.abs(L.f0 - L.f1) / L.f0 < .03 ? labHz(L.f0) : labHz(L.f0) + ' → ' + labHz(L.f1);
    return (L.cls === 'tone' ? L.wave + ' tone' : L.wave + ' noise · ' + L.filter) + ' · ' + sweep +
      ' · ' + Math.round(L.d * 1000) + ' ms' + (L.at > .001 ? ' · at ' + Math.round(L.at * 1000) + ' ms' : '') + (L.count > 1 ? ' · ×' + L.count : '');
  }
  function renderSoundLab(root) {
    if (!root) return;
    if (!document.getElementById('sound-lab-style')) {
      const css = document.createElement('style'); css.id = 'sound-lab-style';
      css.textContent = '#sound-practice{border:1px solid var(--border,#3c4650);background:var(--pan-crt,#0b1218);border-radius:.5rem;padding:1.1rem}' +
        '.sound-lab{display:grid;grid-template-columns:minmax(150px,200px) minmax(0,1fr);gap:1.2rem}' +
        '.sound-lab nav h4{margin:.8rem 0 .3rem;font-size:.7rem;letter-spacing:.1em;text-transform:uppercase;opacity:.7}' +
        '.sound-lab nav button{display:block;width:100%;text-align:left;margin:0 0 3px;padding:.35rem .55rem}' +
        '.sound-lab nav button[aria-pressed=true]{border-color:var(--amber,#d1a96a);color:var(--amber,#d1a96a)}' +
        '.sound-lab nav button i{float:right;font-style:normal;color:var(--amber,#d1a96a)}' +
        '.sl-play{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:.6rem 0 1rem}' +
        '.sl-sliders{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:.35rem 1.2rem}' +
        '.sl-sliders label,.sl-layer{display:grid;grid-template-columns:7.5rem minmax(0,1fr) 4.2rem;gap:.5rem;align-items:center;font-size:.82rem}' +
        '.sl-sliders output,.sl-layer output{text-align:right;font-variant-numeric:tabular-nums;opacity:.85}' +
        '.sl-layers{display:grid;gap:.45rem;margin-top:.4rem}' +
        '.sl-layer{grid-template-columns:minmax(0,1fr) 7rem 3.4rem 7rem 3.6rem;padding:.35rem .5rem;border:1px solid #ffffff1a;border-radius:.35rem}' +
        '.sl-layer.off{opacity:.45}.sl-layer span{display:flex;gap:.45rem;align-items:center;min-width:0}' +
        '.sl-layer small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        '.sound-lab textarea{width:100%;min-height:7rem;font:12px/1.35 monospace;margin-top:.5rem}' +
        '@media (max-width:760px){.sound-lab{grid-template-columns:1fr}.sl-layer{grid-template-columns:1fr 1fr}}';
      document.head.append(css);
    }
    const name = lab.pick, label = LAB_GROUPS.flatMap(([, list]) => list).find(([id]) => id === name)?.[1] || name;
    const tw = Sound.tweaks.get(name), size = LAB_SIZE[name], k = lab.k[name] ?? 1;
    const layerList = Sound.layers(name, k, lab.own);
    const slider = (key, text, min, max, step, value, show, attrs = '') => '<input type="range" min="' + min + '" max="' + max + '" step="' + step +
      '" value="' + value + '" ' + attrs + ' aria-label="' + text + '"><output>' + show(Number(value)) + '</output>';
    const nav = LAB_GROUPS.map(([group, list]) => '<h4>' + group + '</h4>' + list.map(([id, text]) =>
      '<button type="button" data-sl-pick="' + id + '" aria-pressed="' + (id === name) + '">' + text + (Sound.tweaks.edited(id) ? '<i title="Edited">●</i>' : '') + '</button>').join('')).join('');
    const sliders = LAB_SLIDERS.map(([key, text, min, max, step, neutral, show]) =>
      '<label><span>' + text + '</span>' + slider(key, text, min, max, step, tw[key] ?? neutral, show, 'data-sl="' + key + '"') + '</label>').join('');
    const pct = v => Math.round(v * 100) + '%', st = v => (v > 0 ? '+' : '') + v + ' st';
    const layers = layerList.map((L, i) => {
      const t = tw.layers?.[i] || {};
      return '<div class="sl-layer' + (t.off ? ' off' : '') + '"><span><input type="checkbox" data-sl-on="' + i + '"' + (t.off ? '' : ' checked') +
        ' aria-label="Layer ' + (i + 1) + ' on"><small title="' + labLayerName(L) + '">' + (i + 1) + '. ' + labLayerName(L) + '</small></span>' +
        slider('v', 'Layer ' + (i + 1) + ' level', 0, 3, .05, t.v ?? 1, pct, 'data-sl-v="' + i + '"') +
        slider('p', 'Layer ' + (i + 1) + ' pitch', -24, 24, .5, t.pitch ?? 0, st, 'data-sl-p="' + i + '"') + '</div>';
    }).join('');
    root.innerHTML = '<div class="sound-lab"><nav aria-label="Combat sounds">' + nav + '</nav><section>' +
      '<h3 style="margin:0">' + label + '</h3><p class="subtle" style="margin:.25rem 0 0">Changes play back as you let go of a slider and apply to your own game right away. ' +
      'Use Copy settings and send them over to make them the sound for everyone.</p>' +
      '<div class="sl-play"><button type="button" class="primary" data-sl-play>▶ Play</button><button type="button" data-sl-play="raw">Original</button>' +
      '<button type="button" data-sl-play="burst">Rapid ×4</button>' +
      (size ? '<label style="display:flex;gap:.4rem;align-items:center">' + size[3] + ' ' + slider('k', size[3], size[0], size[1], size[2], k, v => String(v), 'data-sl-k') + '</label>' : '') +
      '<label style="display:flex;gap:.35rem;align-items:center"><input type="checkbox" data-sl-own' + (lab.own ? ' checked' : '') + '> On my ship</label></div>' +
      '<div class="sl-sliders">' + sliders + '</div>' +
      '<h4 style="margin:1.1rem 0 0">Layers</h4><p class="subtle" style="margin:.2rem 0 0">The parts this sound is built from, in the order they play. Untick one to mute it.</p>' +
      '<div class="sl-layers">' + (layers || '<p class="subtle">No layers.</p>') + '</div>' +
      '<div class="actions" style="margin-top:1rem"><button type="button" data-sl-reset>Reset this sound</button><button type="button" data-sl-reset="all">Reset all sounds</button>' +
      '<button type="button" data-sl-copy>Copy settings</button></div><textarea readonly hidden aria-label="Sound settings"></textarea></section></div>';
    const play = mode => {
      Sound.init();
      const one = () => Sound.play(name, { k: lab.k[name] ?? 1, own: lab.own, raw: mode === 'raw', at: { level: 1, pan: 0 } });
      if (mode === 'burst') for (let i = 0; i < 4; i++) setTimeout(one, i * 140); else one();
    };
    const edit = change => {
      const next = Sound.tweaks.get(name);
      change(next);
      Sound.tweaks.set(name, labTrim(next));
    };
    root.querySelectorAll('[data-sl-pick]').forEach(b => b.onclick = () => { lab.pick = b.dataset.slPick; renderSoundLab(root); play(); });
    root.querySelectorAll('[data-sl-play]').forEach(b => b.onclick = () => play(b.dataset.slPlay));
    root.querySelectorAll('input[type=range]').forEach(input => {
      const out = input.nextElementSibling, spec = LAB_SLIDERS.find(([key]) => key === input.dataset.sl);
      const show = spec ? spec[6] : input.dataset.slV ? pct : input.dataset.slP ? st : String;
      input.oninput = () => { out.textContent = show(Number(input.value)); };
      input.onchange = () => {
        const v = Number(input.value), d = input.dataset;
        if (d.slK !== undefined) lab.k[name] = v;
        else edit(tw => {
          if (d.sl) tw[d.sl] = v;
          const i = d.slV ?? d.slP;
          if (i !== undefined) { tw.layers = tw.layers || {}; tw.layers[i] = { ...(tw.layers[i] || {}), [d.slV !== undefined ? 'v' : 'pitch']: v }; }
        });
        if (d.slK !== undefined) renderSoundLab(root); else root.querySelector('[data-sl-pick="' + name + '"]').innerHTML = label + (Sound.tweaks.edited(name) ? '<i title="Edited">●</i>' : '');
        play();
      };
    });
    root.querySelectorAll('[data-sl-on]').forEach(box => box.onchange = () => {
      edit(tw => { tw.layers = tw.layers || {}; tw.layers[box.dataset.slOn] = { ...(tw.layers[box.dataset.slOn] || {}), off: !box.checked }; });
      renderSoundLab(root); play();
    });
    root.querySelector('[data-sl-own]').onchange = e => { lab.own = e.target.checked; renderSoundLab(root); play(); };
    root.querySelectorAll('[data-sl-reset]').forEach(b => b.onclick = () => {
      if (b.dataset.slReset === 'all') { if (!confirm('Reset every sound to the shipped version?')) return; Sound.tweaks.clear(); }
      else Sound.tweaks.set(name, null);
      renderSoundLab(root);
    });
    root.querySelector('[data-sl-copy]').onclick = () => {
      const all = Sound.tweaks.all(), text = JSON.stringify(Object.fromEntries(Object.entries(all).filter(([, v]) => v)), null, 1), area = root.querySelector('textarea');
      area.hidden = false; area.value = 'Sound lab settings:\n' + text; area.select();
      navigator.clipboard?.writeText(area.value).then(() => { root.querySelector('[data-sl-copy]').textContent = 'Copied'; }, () => {});
    };
  }

  return { open, close, partyFight, orderControl, renderPractice, savePracticeFit, renderSoundLab, landingFlight, mineralIconURL, get active() { return Boolean(g); }, get session() { return g; } };
})();
