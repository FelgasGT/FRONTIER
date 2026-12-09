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

  // How each damage type treats shields, armor plating and bare hull.
  const TYPES = {
    Energy: { shield: 1, armor: .8, hull: 1 },
    Kinetic: { shield: .6, armor: 1.4, hull: 1 },
    Disruption: { shield: 1.8, armor: .45, hull: .6 },
    Missile: { shield: .5, armor: 1.25, hull: 1.4 },
    // Alien bile eats through plating far faster than it hurts shields or the hull beneath.
    Acid: { shield: .7, armor: 1.7, hull: .9 },
  };
  // Heavier plating takes less damage per hit and holds more.
  const PLATING = { light: { mult: 1, scale: 3.2 }, standard: { mult: .85, scale: 3.4 }, heavy: { mult: .68, scale: 3.6 } };
  const GUNS = {
    Energy: { rate: 4.2, speed: 950, range: 900, spread: .025, damage: p => p * .3, charge: 3.2, color: '#78f4ff', width: 2.2, length: 16 },
    Kinetic: { rate: .95, speed: 1700, range: 1250, spread: .006, damage: p => p * 1.35, color: '#ffd38a', width: 2.8, length: 34 },
    Disruption: { rate: 1.4, speed: 780, range: 760, spread: .13, pellets: 3, damage: p => p * .36, charge: 7, color: '#bb94ff', width: 3.4, length: 10 },
    Missile: { rate: .55, speed: 260, range: 1500, damage: p => p * 1.6, color: '#ffb36b', missile: true },
  };

  const MINING_LASER={rate:2.5,speed:870,range:340,spread:.012,damage:p=>p*.42,charge:4.5,color:'#ffdb78',width:2.6,length:24};
  const LARGE_GUNS=[
    {rate:.32,speed:2100,range:1580,spread:.004,damage:p=>p*1.55,color:'#ffdb9d',width:4.7,length:64},
    // Concentrated Laser: a continuous beam. Damage is per second while it fires; it drains the capacitor per second.
    {beam:true,drain:24,rate:1,speed:2800,range:1080,spread:0,damage:p=>p*.95,color:'#86f8ff',width:3.4,length:0},
    {rate:.68,speed:860,range:34,spread:0,damage:p=>p*1.75,color:'#ffb75d',width:12,length:12,ram:true},
    {rate:.65,speed:820,range:385,spread:.26,pellets:8,damage:p=>p*.23,color:'#ffbc79',width:2.8,length:16},
    {rate:.55,speed:690,range:27,spread:0,damage:p=>p*.75,color:'#ffdc73',width:8,length:11,ram:true},
  ];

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
      { id: 'corsair', name: 'Corsair interceptor', src: 'enemy-pirate-corsair-interceptor.webp', L: 104, nominal: 92, mass: 22, thrust: 13, hp: 2.2,
        armor: { front: 'standard', right: 'light', left: 'light', rear: 'light' }, shield: 0, cap: [48, 9.8], range: 380, odds: [5, 3, 2, 1],
        turrets: [[0, [.25, .63]], [0, [.75, .63]]], fixed: [], ammo: {}, nozzles: [[.37, .95], [.63, .95]], flame: '#ff9a5a',
        intro: 'Corsair interceptor inbound. Light plating, fast and twitchy.' },
      { id: 'raider', name: 'Vanguard raider', src: 'enemy-pirate-vanguard-raider.webp', L: 200, nominal: 115, mass: 44, thrust: 16, hp: 3,
        armor: { front: 'heavy', right: 'standard', left: 'standard', rear: 'light' }, shield: 0, cap: [56, 11], range: 470, odds: [4, 4, 3, 2],
        turrets: [[1, [.31, .335]], [0, [.69, .335]]], fixed: [], ammo: { Kinetic: 24 }, nozzles: [[.31, .965], [.69, .965]], flame: '#ffb257',
        intro: 'Vanguard raider contact. Its shield is up.' },
      { id: 'hammerhead', name: 'Hammerhead corvette', src: 'enemy-pirate-hammerhead-corvette.webp', L: 250, nominal: 140, mass: 78, thrust: 21, hp: 4.5,
        armor: { front: 'heavy', right: 'heavy', left: 'heavy', rear: 'standard' }, shield: 2, cap: [64, 12], range: 820, odds: [1, 3, 4, 4],
        turrets: [[2, [.28, .41]], [3, [.72, .41]]], fixed: [[0, [.5, .06]]], ammo: { Kinetic: 24, Missile: 6 }, nozzles: [[.38, .955], [.62, .955], [.27, .92], [.73, .92]], flame: '#ffa64a',
        intro: 'Hammerhead corvette. Directional shield and a forward rail gun.' },
      { id: 'marauder', name: 'Bastion marauder', src: 'enemy-pirate-bastion-marauder.webp', L: 300, nominal: 169, mass: 150, thrust: 30, hp: 8,
        armor: { front: 'heavy', right: 'heavy', left: 'heavy', rear: 'heavy' }, shield: 1, shieldBonus: 10, cap: [112, 20], range: 640, odds: [0, 1, 2, 4],
        turrets: [[0, [.31, .29]], [3, [.69, .29]], [2, [.31, .56]], [0, [.69, .56]]], fixed: [[1, [.5, .13]]], ammo: { Missile: 6 },
        nozzles: [[.31, .935], [.5, .935], [.69, .935]], flame: '#ff8a4a',
        intro: 'Bastion marauder. A pirate battleship. Strip a side before you commit.' },
    ],
    Alien: [
      { id: 'predator', name: 'Predator bioship', src: 'enemy-alien-bioship-predator.webp', L: 160, nominal: 110, mass: 34, thrust: 17, hp: 2.8,
        armor: { front: 'standard', right: 'standard', left: 'standard', rear: 'light' }, regrow: 1.6, cap: [40, 8], range: 420, odds: [5, 4, 2, 1],
        turrets: [['bile', [.31, .66]], ['bile', [.69, .66]], ['swarm', [.5, .45]]], fixed: [], nozzles: [[.31, .93], [.69, .93]], flame: '#ff5a5a',
        intro: 'Predator bioship. It hunts close and spits acid that eats plating.' },
      { id: 'thresher', name: 'Thresher bioship', L: 180, W: 113, nominal: 134, mass: 70, thrust: 19, hp: 3.4,
        armor: { front: 'heavy', right: 'standard', left: 'standard', rear: 'light' }, regrow: 2.2, cap: [40, 8], range: 380, odds: [3, 4, 4, 2],
        turrets: [['bile', [.3, .3]], ['bile', [.7, .3]], ['spore', [.5, .55]]], fixed: [], flame: '#b6ff7a',
        intro: 'Thresher bioship. Its spore mortar collapses shields.' },
      { id: 'leviathan', name: 'Leviathan bioship', src: 'enemy-alien-bioship-leviathan.webp', L: 340, nominal: 175, mass: 190, thrust: 34, hp: 9,
        armor: { front: 'heavy', right: 'heavy', left: 'heavy', rear: 'standard' }, regrow: 3.4, cap: [80, 14], range: 360, odds: [0, 1, 2, 4],
        turrets: [['bile', [.12, .49]], ['bile', [.88, .49]], ['spore', [.25, .63]], ['spore', [.75, .63]], ['swarm', [.5, .62]]],
        fixed: [['leech', [.5, .07]]], nozzles: [], flame: '#c58cff',
        intro: 'Leviathan bioship. Its tendril feeds on your hull to heal itself.' },
    ],
  };
  // Hostile crews fire the same weapons at a fraction of a player crew's output, so a fair fight against a
  // matching hull is winnable. Tuned in the simulator against a passive Pathfinder.
  const HOSTILE_POWER = .35, HOSTILE_PACE = 1.4;
  // Magazines are switched off for now: kinetic slugs and missiles never run out, for players or hostiles.
  const UNLIMITED_AMMO = true;
  // A seeded pick, so the same patrol is always the same ship.
  function pickClass(kind, state, practice) {
    const list = ENEMY_CLASSES[kind] || ENEMY_CLASSES.Pirate;
    const mass = globalThis.Frontier?.modules.stats(state).mass || 40, band = mass < 35 ? 0 : mass < 55 ? 1 : mass < 85 ? 2 : 3;
    let h = 2166136261;
    for (const ch of practice ? String(Math.random()) : JSON.stringify([state.location, state.sector, state.galaxy, kind])) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const total = list.reduce((sum, c) => sum + c.odds[band], 0);
    let roll = ((h >>> 0) / 4294967296) * total;
    return list.find(c => (roll -= c.odds[band]) < 0) || list[0];
  }

  // ---------- Sound ----------
  const Sound = (() => {
    let ctx = null, out = null;
    const allowed = () => { try { return localStorage.getItem('frontier.audio.enabled') !== 'false'; } catch { return true; } };
    function init() {
      if (ctx || !allowed()) return;
      const A = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!A) return;
      ctx = new A(); out = ctx.createGain(); out.gain.value = .35; out.connect(ctx.destination);
    }
    function tone(f0, f1, dur, type = 'square', vol = .12) {
      if (!ctx) return;
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .02);
    }
    function noise(dur, freq, vol = .2) {
      if (!ctx) return;
      const t = ctx.currentTime, n = Math.ceil(ctx.sampleRate * dur), buffer = ctx.createBuffer(1, n, ctx.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buffer; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(out); src.start(t);
    }
    function stop() { if (ctx) { ctx.close().catch(() => {}); ctx = null; } }
    return { init, tone, noise, stop };
  })();

  // ---------- Art ----------
  const images = {};
  function image(src) {
    if (!images[src]) { const img = new Image(); img.src = src; images[src] = img; }
    return images[src];
  }
  const ready = img => img && img.complete && img.naturalWidth > 0;
  const HULL_ART = {
    ion: { src: 'fitting-pathfinder-relief.webp', nozzles: [[.22, .975], [.78, .975]], flame: '#ffb257' },
    racer: { src: 'fitting-pathfinder-racer.webp', nozzles: [[.26, .955], [.74, .955]], flame: '#6fb6ff' },
    heavy: { src: 'fitting-pathfinder-heavy.webp', nozzles: [[.25, .945], [.74, .945]], flame: '#ffa64a' },
  };
  // Weapon mounts on the Pathfinder art, as fractions of the image (matches the ship bay's exterior view).
  const MOUNTS = [[.325, .19], [.675, .19]];
  // Turrets are the same physical size on every hull (sized on the Pathfinder), so the hull art is drawn at a
  // common scale: escorts and capital ships come out far longer than the Pathfinder. Handling still uses the
  // fitting's nominal length, so this changes looks and hit area, not turn rate.
  const TURRET_SIZE = 28;
  // Shield colours by type: a full 360° bubble is violet, a directional arc is red.
  const shieldRGB = s => s.arc >= 360 ? '178,132,255' : '255,86,86';
  const shieldHex = s => s.arc >= 360 ? '#b484ff' : '#ff5a5a';
  const COMBAT_LENGTH = { vanguard: 200, 'bulk-hauler': 300, bastion: 300 };

  // ---------- Player settings: key bindings, weapon fire modes and the simulator loadout ----------
  const SETTINGS_KEY = 'frontier-combat-settings';
  const ACTIONS = [['thrust', 'Thrust', 'w'], ['reverse', 'Reverse', 's'], ['left', 'Turn left', 'a'], ['right', 'Turn right', 'd'],
    ['strafeLeft', 'Strafe left', 'q'], ['strafeRight', 'Strafe right', 'e'], ['shield', 'Raise or lower shields', 'f'],
    ['autofire', 'Autofire all weapons', 'v'], ['missile', 'Launch missile', ' '], ['jump', 'Spool jump drive', 'j']];
  const DEFAULT_KEYS = Object.fromEntries(ACTIONS.map(([id, , key]) => [id, key]));
  function settings() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch {}
    const loadout = saved.loadout || null;
    if(loadout?.hull===1)loadout.hull=0;
    return { keys: { ...DEFAULT_KEYS, ...(saved.keys || {}) }, fire: saved.fire || {}, loadout };
  }
  function saveSettings(next) {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch {}
  }
  const keyLabel = key => key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1);
  const weaponKey = (state, kind, point) => (globalThis.Frontier.logistics.hulls[state.hull ?? 0]?.id || 'ship') + '/' + kind + '/' + point;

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
  function playerCraft(state, practice) {
    const F = globalThis.Frontier;
    const fit = F.modules.stats(state), assembly = F.modules.assemblyOf(state);
    const art = fittingHullArt(state) || HULL_ART[assembly.engine] || HULL_ART.ion;
    const hull = practice ? fit.hull : (state.battle?.hull ?? state.hullHP ?? fit.hull);
    const prefs = settings();
    const weapons = F.modules.mountedWeapons(state).filter(({weapon})=>!weapon.fittingOnly).map(({kind,tier,point,weapon:w}) => {
      const fixed=kind==='largeWeapon';
      const gun=fixed?{...LARGE_GUNS[tier],charge:w.charge,rounds:w.rounds}:w.miningYield?MINING_LASER:GUNS[w.type];
      const mount=fixed?art.underslung[point]:(art.shoulders||MOUNTS)[point];
      return { tier,fixed,mining:Boolean(w.miningYield),name:w.name,type:w.type,gun,power:w.power*(F.career?.has(state,'weapons-tuning')?1.1:1),
        mount,angle:0,cooldown:rand(0,.2),flash:0,key:weaponKey(state,kind,point),auto:prefs.fire[weaponKey(state,kind,point)]==='auto' };
    });
    return {
      side: 'player', name: logisticsName(state), L: COMBAT_LENGTH[art.id] || art.length || 104, art, img: image(art.src),
      x: 0, y: 260, vx: 0, vy: 0, a: -Math.PI / 2, va: 0,
      ...drive(fit.mass || 40, fit.thrust || 10, art.length || 104), mass: fit.mass || 40, thrust: fit.thrust || 10,
      hullMax: fit.hull, hull: clamp(hull, 1, fit.hull),
      armor: plating(F.modules.shipParts.armor, F.modules.armorOf(assembly)),
      shield: fit.shield ? { max: fit.shield * 4, hp: fit.shield * 4, regen: fit.recharge * 2.2, arc: fit.shieldArc || 360, up: true, dir: 0, overload: 0, flash: 0, lastHit: -9 } : null,
      counters: fit.countermeasures || {}, weapons, missileCooldown: 0,
      // Kinetic slugs and missiles come from the ship's magazines; practice runs start full and save nothing.
      ammo: practice ? F.modules.magazines(state) : F.modules.ammoOf(state), ammoMax: F.modules.magazines(state),
      // Energy weapons and disruptors draw on the capacitor bank, which the power cells recharge.
      cap: { max: Math.max(24, (fit.supply || 6) * 8), hp: Math.max(24, (fit.supply || 6) * 8), regen: 2 + (fit.supply || 6) * 1.3, flash: 0 },
      input: { thrust: 0, strafe: 0, turn: 0 },
    };
  }
  // Mass is the ship's inertia. Thrust over mass sets acceleration and top speed. Turning also pays for length:
  // a long hull's moment of inertia grows with mass × length², so a loaded battleship swings round slowly and
  // drifts far once it stops thrusting.
  function drive(mass, thrust, length = 104) {
    const ratio = clamp(thrust / mass, .03, 1.2), spin = thrust / (mass * (length / 104) ** 2);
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
    const base = { side: 'enemy', kind, x: rand(-160, 160), y: -520, vx: 0, vy: 0, a: Math.PI / 2, va: 0, input: { thrust: 0, strafe: 0, turn: 0 },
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
      img: def.src ? image(def.src) : null, sprite: def.src ? null : bioshipSprite(), art: { nozzles: def.nozzles || [], flame: def.flame },
      ...drive(def.mass, def.thrust, def.nominal), mass: def.mass, thrust: def.thrust,
      hullMax: Math.round(stats.hp * def.hp), hull: Math.round(stats.hp * def.hp), regrow: def.regrow, range: def.range,
      armor: plating(parts, def.armor, .7 + def.hp / 10),
      shield: shieldSpec ? { max: shieldMax, hp: shieldMax, regen: shieldSpec.recharge * 2.2, arc: shieldSpec.arc || 360, up: true, dir: 0, overload: 0, flash: 0, lastHit: -9 } : null,
      weapons: [...def.turrets.map(t => weapon(t, false)), ...def.fixed.map(t => weapon(t, true))],
      cap: { max: def.cap[0], hp: def.cap[0], regen: def.cap[1], flash: 0 },
      ammo: { ...(def.ammo || {}) }, ammoMax: { ...(def.ammo || {}) } };
  }
  const widthOf = c => c.W || (c.img && ready(c.img) ? c.L * c.img.naturalWidth / c.img.naturalHeight : c.L * .61);
  // A point in the craft's frame: forward is +f, starboard is +s.
  function local(c, x, y) {
    const dx = x - c.x, dy = y - c.y, ca = Math.cos(c.a), sa = Math.sin(c.a);
    return { f: dx * ca + dy * sa, s: -dx * sa + dy * ca };
  }
  function world(c, f, s) {
    const ca = Math.cos(c.a), sa = Math.sin(c.a);
    return { x: c.x + f * ca - s * sa, y: c.y + f * sa + s * ca };
  }
  // Art fractions (u across, v down the image) to world space.
  const artPoint = (c, u, v) => world(c, (.5 - v) * c.L, (u - .5) * widthOf(c));
  function facingOf(c, x, y) {
    const p = local(c, x, y), a = Math.atan2(p.s / (widthOf(c) / 2), p.f / (c.L / 2));
    if (Math.abs(a) <= Math.PI / 4) return 'front';
    if (Math.abs(a) >= Math.PI * 3 / 4) return 'rear';
    return a > 0 ? 'right' : 'left';
  }
  function insideHull(c, x, y) {
    const p = local(c, x, y), w = widthOf(c);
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

  function open(options) {
    if (g || !globalThis.Frontier) return;
    const kind = options.practice === 'dummy' ? 'Dummy' : options.enemy === 'Alien' ? 'Alien' : 'Pirate';
    const cls = kind === 'Dummy' ? null : ENEMY_CLASSES[kind].find(c => c.id === options.enemyClass) || pickClass(kind, options.state, options.practice);
    g = {
      options, practice: Boolean(options.practice), t: 0, last: performance.now(), frame: 0, paused: false, ended: null, ending: 0,
      player: playerCraft(options.state, options.practice), enemy: enemyCraft(kind, cls),
      shots: [], missiles: [], particles: [], texts: [], keys: new Set(), pointer: { x: 0, y: 0, sx: 0, sy: 0, down: false },
      zoom: 1, shake: 0, absorbed: 0, autofire: false, spool: 0, spooling: false, hintUntil: 14, respawn: 0, binds: settings().keys,
      dummyLog: [],
    };
    mount();
    Sound.init();
    say(kind === 'Dummy' ? 'Target dummy deployed. Each side carries different plating.' : g.enemy.intro);
    g.frame = requestAnimationFrame(loop);
  }

  function mount() {
    const root = document.createElement('div');
    root.className = 'ship-combat';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Engagement with ' + g.enemy.name);
    root.innerHTML = '<canvas class="sc-view" tabindex="0" aria-label="Top-down combat view. Default keys: W and S thrust, A and D turn, Q and E strafe. Aim with the pointer and hold to fire."></canvas>' +
      '<div class="sc-controls"><button type="button" data-sc="autofire" aria-pressed="false">Autofire <kbd>V</kbd></button>' +
      (g.practice ? '' : '<button type="button" data-sc="disengage" aria-pressed="false">Disengage <kbd>J</kbd></button>') +
      '<button type="button" data-sc="pause">' + (g.practice ? 'Menu' : 'Pause') + ' <kbd>Esc</kbd></button></div>' +
      '<p class="sc-status" role="status" aria-live="polite"></p><div class="sc-panel" hidden></div>';
    document.body.append(root);
    const canvas = root.querySelector('canvas');
    g.dom = { root, canvas, ctx: canvas.getContext('2d', { alpha: false }), status: root.querySelector('.sc-status'), panel: root.querySelector('.sc-panel') };
    resize();
    setBackground();
    g.onResize = () => { resize(); setBackground(); };
    addEventListener('resize', g.onResize);
    const pointer = event => {
      const r = canvas.getBoundingClientRect();
      g.pointer.sx = event.clientX - r.left; g.pointer.sy = event.clientY - r.top;
    };
    canvas.addEventListener('pointermove', pointer);
    canvas.addEventListener('pointerdown', event => {
      Sound.init(); pointer(event); canvas.focus({ preventScroll: true });
      if (g.paused || g.ended) return;
      if (event.button === 2) { toggleShield(); return; }
      g.pointer.down = true;
      try { canvas.setPointerCapture(event.pointerId); } catch {}
    });
    const release = () => { if (g) g.pointer.down = false; };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('wheel', event => { event.preventDefault(); g.zoom = clamp(g.zoom * (event.deltaY > 0 ? .9 : 1.1), .55, 1.8); }, { passive: false });
    root.addEventListener('click', event => {
      const button = event.target.closest('button[data-sc]');
      if (!button) return;
      Sound.init();
      const action = button.dataset.sc;
      if (action === 'autofire') toggleAutofire();
      if (action === 'disengage') toggleSpool();
      if (action === 'pause') togglePause();
      if (action === 'resume') togglePause(false);
      if (action === 'retreat-now') endGame('retreat');
      if (action === 'finish') finish();
      canvas.focus({ preventScroll: true });
    });
    g.onKey = event => {
      if (!g) return;
      const key = event.key.toLowerCase();
      if (event.type === 'keyup') { g.keys.delete(key); return; }
      const action = Object.keys(g.binds).find(id => g.binds[id] === key);
      if (action || key === 'tab' || /^[1-9]$/.test(key)) event.preventDefault();
      if (g.ended && g.ending >= 1.6 && (key === 'enter' || key === 'escape')) { event.preventDefault(); finish(); return; }
      if (key === 'escape') { event.preventDefault(); togglePause(); return; }
      if (g.paused || g.ended) return;
      g.keys.add(key);
      if (event.repeat) return;
      if (action === 'shield') toggleShield();
      else if (action === 'autofire') toggleAutofire();
      else if (action === 'missile') fireMissile(g.player, g.enemy);
      else if (action === 'jump' && !g.practice) toggleSpool();
      else if (!action && /^[1-9]$/.test(key)) toggleWeaponMode(Number(key) - 1);
    };
    addEventListener('keydown', g.onKey);
    addEventListener('keyup', g.onKey);
    g.onBlur = () => g && g.keys.clear();
    addEventListener('blur', g.onBlur);
    g.onVisibility = () => { if (document.hidden && g && !g.ended) togglePause(true); };
    document.addEventListener('visibilitychange', g.onVisibility);
    canvas.focus({ preventScroll: true });
  }
  function resize() {
    const c = g.dom.canvas, dpr = Math.min(2, devicePixelRatio || 1);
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
      if (type && type !== 'Rogue system') {
        if (typeof compactMotionType === 'function' && compactMotionType(type)) {
          paintCompactMotion(ctx, x, y, type, scene.id, 0, r * 2.2, scene.active ?? true);
        } else {
          paintStellarCorona(ctx, x, y, r, type);
          paintBody(ctx, x, y, r, type, scene.id);
          const surface = typeof stellarSurface === 'function' ? stellarSurface(scene.id, type) : null;
          if (surface) paintStellarSurface(ctx, x, y, r, surface);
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

  function say(text) {
    if (!g) return;
    g.message = { text, t: g.t };
    if (g.dom?.status) g.dom.status.textContent = text;
  }
  function syncButtons() {
    const set = (name, on) => g.dom.root.querySelector('[data-sc="' + name + '"]')?.setAttribute('aria-pressed', String(on));
    set('autofire', g.autofire); set('disengage', g.spooling);
  }
  function toggleShield() {
    const s = g.player.shield;
    if (!s) { say('No shield generator fitted.'); return; }
    if (s.overload > 0) { say('Shield emitters overloaded.'); return; }
    s.up = !s.up;
    Sound.tone(s.up ? 300 : 500, s.up ? 700 : 200, .15, 'sine', .08);
  }
  function toggleAutofire() {
    g.autofire = !g.autofire;
    say(g.autofire ? 'Autofire on: turrets track the target.' : 'Autofire off: turrets follow your aim.');
    syncButtons();
  }
  // Number keys switch one weapon between manual (fires while you hold the mouse) and auto (fires on its own at the
  // target whenever it is in range). The choice is remembered per hull and mount.
  function toggleWeaponMode(index) {
    const w = g.player.weapons[index];
    if (!w) return;
    w.auto = !w.auto;
    const prefs = settings();
    if (w.auto) prefs.fire[w.key] = 'auto'; else delete prefs.fire[w.key];
    saveSettings(prefs);
    say(w.name + ' set to ' + (w.auto ? 'auto: fires at the target on its own.' : 'manual: fires while you hold the mouse.'));
  }
  function toggleSpool() {
    if (g.ended) return;
    g.spooling = !g.spooling;
    if (!g.spooling) g.spool = 0;
    say(g.spooling ? 'Spooling the jump drive. Hold on for five seconds.' : 'Jump spool cancelled.');
    syncButtons();
  }
  function togglePause(force) {
    if (!g || g.ended) return;
    g.paused = force ?? !g.paused;
    g.keys.clear(); g.pointer.down = false;
    const panel = g.dom.panel;
    if (g.paused) {
      panel.innerHTML = '<h2>' + (g.practice ? 'Combat simulator' : 'Paused') + '</h2>' + controlsHelp() + '<div class="actions">' +
        '<button type="button" data-sc="resume" class="primary">Resume</button>' +
        '<button type="button" data-sc="retreat-now">' + (g.practice ? 'End practice' : 'Emergency jump out') + '</button></div>';
      panel.hidden = false;
      panel.querySelector('button').focus();
    } else { panel.hidden = true; g.last = performance.now(); g.dom.canvas.focus({ preventScroll: true }); }
  }
  function controlsRows(binds, opts = {}) {
    const k = id => keyLabel(binds[id]);
    return [[k('thrust') + ' / ' + k('reverse'), 'Thrust / reverse'], [k('left') + ' / ' + k('right'), 'Turn'], [k('strafeLeft') + ' / ' + k('strafeRight'), 'Strafe'],
      ['Mouse', 'Aim turrets · hold to fire manual weapons'], ['Right click · ' + k('shield'), 'Raise or lower shields'],
      ...(opts.fixed ? [['Fixed weapons', 'Aim with the bow']] : []), ...(opts.missile !== false ? [[k('missile'), 'Launch missile']] : []),
      ['1–9', 'Switch a weapon between manual and auto'], [k('autofire'), 'Autofire all weapons'], ['Wheel', 'Zoom'],
      ...(opts.jump !== false ? [[k('jump'), 'Spool jump drive to disengage']] : [])];
  }
  function controlsHelp() {
    return '<dl class="sc-keys">' + controlsRows(g.binds, { fixed: g.player.weapons.some(w => w.fixed), missile: g.player.weapons.some(w => w.type === 'Missile'), jump: !g.practice })
      .map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
  }

  // ---------- Simulation ----------
  function loop(now) {
    if (!g) return;
    const dt = Math.min(.05, (now - g.last) / 1000);
    g.last = now;
    if (!g.paused) { g.t += dt; step(dt); }
    draw();
    g.frame = requestAnimationFrame(loop);
  }
  function step(dt) {
    const p = g.player, e = g.enemy;
    if (!g.ended) {
      const k = g.keys, b = g.binds;
      p.input.thrust = (k.has(b.thrust) ? 1 : 0) - (k.has(b.reverse) ? 1 : 0);
      p.input.turn = (k.has(b.right) ? 1 : 0) - (k.has(b.left) ? 1 : 0);
      p.input.strafe = (k.has(b.strafeRight) ? 1 : 0) - (k.has(b.strafeLeft) ? 1 : 0);
    } else p.input = { thrust: 0, strafe: 0, turn: 0 };
    g.aim = screenToWorld(g.pointer.sx, g.pointer.sy);
    if (e.hull > 0) think(e, p, dt);
    for (const c of [p, e]) if (c.hull > 0) fly(c, dt);
    if (p.hull > 0 && e.hull > 0 && !(e.kind === 'Dummy' && g.respawn > 0)) collide(p, e);
    if (p.hull > 0 && !g.ended) fireWeapons(p, e.hull > 0 && g.respawn <= 0 ? e : null, dt);
    if (e.hull > 0 && !g.ended && p.hull > 0) fireWeapons(e, p, dt);
    for (const c of [p, e]) shields(c, dt);
    for (const c of [p, e]) c.cap.hp = Math.min(c.cap.max, c.cap.hp + c.cap.regen * dt);
    if (e.regrow && e.hull > 0) for (const f of FACINGS) e.armor[f].hp = Math.min(e.armor[f].max, e.armor[f].hp + e.regrow * dt);
    moveShots(dt);
    moveMissiles(dt);
    for (const c of [p, e]) for (const f of FACINGS) c.armor[f].flash = Math.max(0, c.armor[f].flash - dt * 2);
    g.particles = g.particles.filter(q => (q.life -= dt) > 0);
    for (const q of g.particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - dt * (q.drag ?? 1.5); q.vy *= 1 - dt * (q.drag ?? 1.5); }
    g.texts = g.texts.filter(t => (t.life -= dt) > 0);
    for (const t of g.texts) t.y -= 26 * dt;
    g.shake = Math.max(0, g.shake - dt * 3);
    if (g.spooling && !g.ended) {
      g.spool += dt / 5;
      if (g.spool >= 1) endGame('retreat');
    }
    if (!g.ended) {
      if (p.hull <= 0) endGame(g.practice ? 'defeat' : 'defeat');
      else if (e.hull <= 0) {
        if (e.kind !== 'Dummy') endGame('victory');
        else if (!(g.respawn > 0)) dummyDown();
      }
    }
    if (g.respawn > 0 && (g.respawn -= dt) <= 0) {
      Object.assign(e, enemyCraft('Dummy'), { x: e.x, y: e.y, a: e.a });
      say('Target dummy rebuilt.');
    }
    if (g.ended) {
      g.ending += dt;
      if (g.ending >= 1.6 && g.dom.panel.hidden) showResult();
    }
  }
  function fly(c, dt) {
    const { thrust, strafe, turn } = c.input;
    const fx = Math.cos(c.a), fy = Math.sin(c.a);
    const forward = thrust > 0 ? c.accel : thrust < 0 ? -c.accel * .6 : 0;
    const side = strafe * c.accel * .65;
    c.vx += (fx * forward - fy * side) * dt;
    c.vy += (fy * forward + fx * side) * dt;
    if (!thrust && !strafe) { const sp = Math.hypot(c.vx, c.vy), drop = Math.min(sp, c.accel * .35 * dt); if (sp) { c.vx -= c.vx / sp * drop; c.vy -= c.vy / sp * drop; } }
    const speed = Math.hypot(c.vx, c.vy), top = c.top * (c.shield?.up && c.side === 'player' ? .9 : 1);
    if (speed > top) { c.vx *= top / speed; c.vy *= top / speed; }
    c.va = turn ? clamp(c.va + turn * c.turnAccel * dt, -c.turn, c.turn) : toward(c.va, 0, c.turnAccel * 1.4 * dt);
    c.a = wrap(c.a + c.va * dt);
    c.x += c.vx * dt; c.y += c.vy * dt;
    // Soft walls keep the fight together.
    const d = Math.hypot(c.x, c.y), limit = 2600;
    if (d > limit) { c.vx -= c.x / d * 160 * dt; c.vy -= c.y / d * 160 * dt; }
    if (thrust > 0 && Math.random() < .5) exhaust(c);
  }
  // Hulls bump off each other; a hard ram scrapes the plating on the side that hit.
  function collide(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const reach = (Math.min(a.L, widthOf(a)) + Math.min(b.L, widthOf(b))) * .5;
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
      if (hurt > 4) Sound.noise(Math.min(.6, .15 + hurt / 60), 260, .3);
    }
  }
  function exhaust(c) {
    if (!c.art?.nozzles?.length) return;
    for (const [u, v] of c.art.nozzles) {
      const n = artPoint(c, u, v + .02);
      g.particles.push({ x: n.x, y: n.y, vx: c.vx - Math.cos(c.a) * rand(60, 120) + rand(-10, 10), vy: c.vy - Math.sin(c.a) * rand(60, 120) + rand(-10, 10),
        life: rand(.2, .45), max: .45, r: rand(1.5, 3), color: c.art.flame, glow: true });
    }
  }
  function shields(c, dt) {
    const s = c.shield;
    if (!s) return;
    s.flash = Math.max(0, s.flash - dt * 3);
    if (s.overload > 0) { s.overload -= dt; if (s.overload <= 0) { s.hp = s.max * .25; if (c.side === 'player') say('Shield emitters back online.'); } return; }
    const idle = g.t - s.lastHit > 2;
    s.hp = Math.min(s.max, s.hp + s.regen * dt * (!s.up ? 1.6 : idle ? .7 : .15));
    if (c.side === 'player') s.dir = toward(s.dir, Math.atan2(g.aim.y - c.y, g.aim.x - c.x), 6 * dt);
    else s.dir = Math.atan2(g.player.y - c.y, g.player.x - c.x);
  }

  function lead(from, target, speed) {
    const dx = target.x - from.x, dy = target.y - from.y, t = Math.hypot(dx, dy) / speed;
    return { x: target.x + (target.vx - (from.vx || 0)) * t, y: target.y + (target.vy - (from.vy || 0)) * t };
  }
  // Every ship fires through the same rules. The player's weapons are manual or auto; a hostile ship's are all auto,
  // with a gunner's wobble so it does not hit with perfect lead every time.
  function fireWeapons(c, target, dt) {
    const player = c.side === 'player', quiet = player ? 1 : .55;
    for (const w of c.weapons) {
      const base = artPoint(c, w.mount[0], w.mount[1]);
      const gun = w.gun;
      const auto = !player || g.autofire || w.auto;
      w.cooldown -= dt; w.flash = Math.max(0, w.flash - dt * 6);
      if (!player && !target) { w.beam = null; continue; }
      // Shots carry the firing ship's velocity, so the lead is worked out relative to the ship, not the turret's spot.
      let aim = auto && target ? lead({ x: base.x, y: base.y, vx: gun.missile ? 0 : c.vx, vy: gun.missile ? 0 : c.vy }, target, gun.speed * (gun.missile ? 1.6 : 1)) : gun.ram && target ? target : g.aim;
      if (!player) {
        w.wobble = toward(w.wobble || 0, w.wobbleTo ?? 0, .6 * dt);
        if (Math.abs((w.wobbleTo ?? 0) - w.wobble) < .005) w.wobbleTo = rand(-.07, .07);
      }
      const want = Math.atan2(aim.y - base.y, aim.x - base.x) - c.a + (w.wobble || 0);
      if (!w.fixed) w.angle = toward(w.angle, wrap(want), 5 * dt);
      const reach = Math.hypot(target ? target.x - base.x : 0, target ? target.y - base.y : 0);
      const inRange = target && reach < gun.range + (gun.ram ? target.L * .5 : 0);
      const trigger = auto ? inRange : g.pointer.down && (!gun.ram || inRange);
      if (gun.beam) { beamWeapon(c, w, target, auto, dt); continue; }
      const requiresAlignment = !w.fixed || auto || gun.ram;
      if (!trigger || w.cooldown > 0 || requiresAlignment && Math.abs(wrap(want - w.angle)) > (gun.ram ? .26 : .14)) continue;
      if (!feed(c, w)) continue;
      const dir = c.a + w.angle;
      w.cooldown = 1 / gun.rate * (player ? 1 : rand(.9, 1.15) * HOSTILE_PACE);
      if (gun.missile) {
        for (let i = 0; i < (gun.volley || 1); i++) launch(c, target, base, dir + (gun.volley ? (i - (gun.volley - 1) / 2) * .28 : 0), gun.damage(w.power), gun);
        if (!player) say(gun.volley ? 'Barb swarm inbound.' : 'Missile inbound.');
        continue;
      }
      w.flash = 1;
      const muzzle = { x: base.x + Math.cos(dir) * 13, y: base.y + Math.sin(dir) * 13 };
      // The Chain Bumper hits with the ship behind it: heavier hulls ram harder and shove the target further.
      const heft = gun.ram ? clamp(Math.sqrt(c.mass / 50), .75, 2) : 1;
      const damage = gun.damage(w.power) * heft, knock = (KNOCK[w.type] || 0) * (gun.ram ? 3.5 * heft : 1);
      // A spore pod bursts where the target will be, or on contact.
      const life = gun.burst ? clamp(reach / gun.speed, .25, gun.range / gun.speed) : gun.range / gun.speed;
      for (let i = 0; i < (gun.pellets || 1); i++) {
        const a = dir + rand(-gun.spread, gun.spread);
        g.shots.push({ owner: c.side, x: muzzle.x, y: muzzle.y, vx: Math.cos(a) * gun.speed + c.vx, vy: Math.sin(a) * gun.speed + c.vy,
          life, damage, knock, type: w.type, color: gun.color, width: gun.width, length: gun.length, glob: gun.glob, burst: gun.burst });
      }
      // Fixed kinetic guns kick back through the hull; a light frame feels every rail slug.
      if (w.fixed && w.type === 'Kinetic' && !gun.ram) shove(c, damage * (gun.pellets || 1) * KNOCK.Kinetic * .35, -Math.cos(dir), -Math.sin(dir));
      if (gun.ram) { Sound.noise(.29, 430, .24 * quiet); Sound.tone(120, 38, .22, 'sawtooth', .09 * quiet); }
      else if (gun.burst) Sound.tone(140, 60, .3, 'sine', .07 * quiet);
      else if (w.type === 'Acid') Sound.noise(.1, 600, .05 * quiet);
      else if (w.type === 'Kinetic') { Sound.noise(w.fixed ? .28 : .18, w.fixed ? 850 : 1400, .16 * quiet); Sound.tone(220, 60, .14, 'sawtooth', .05 * quiet); }
      else if (w.type === 'Disruption') Sound.tone(900, 300, .12, 'sine', .05 * quiet);
      else Sound.tone(1300, 700, .05, 'square', .025 * quiet);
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
  function beamWeapon(p, w, target, auto, dt) {
    const gun = w.gun, tip = artPoint(p, w.mount[0], w.mount[1] - .055), dir = p.a + w.angle, dx = Math.cos(dir), dy = Math.sin(dir);
    const player = p.side === 'player';
    const hit = rayHit(tip.x, tip.y, dx, dy, gun.range, target);
    const firing = auto ? Boolean(hit) : g.pointer.down;
    // A hostile beam that ran its bank dry waits for a third of it before it lights again.
    if (!player && p.cap.resting && p.cap.hp > p.cap.max * .33) p.cap.resting = false;
    if (!firing || p.cap.hp < gun.drain * dt || p.cap.resting) {
      if (firing && !p.cap.warned && player) { p.cap.warned = true; say('Capacitor bank drained.'); }
      if (firing && !player && p.cap.hp < gun.drain * dt) p.cap.resting = true;
      w.starved = firing; w.beam = null; w.beamAcc = 0;
      return;
    }
    p.cap.hp -= gun.drain * dt; p.cap.warned = false; w.starved = false;
    const end = hit || { x: tip.x + dx * gun.range, y: tip.y + dy * gun.range };
    w.beam = { x0: tip.x, y0: tip.y, x1: end.x, y1: end.y, hit: Boolean(hit) };
    w.beamTick = (w.beamTick ?? 0) - dt;
    if (hit) w.beamAcc = (w.beamAcc || 0) + gun.damage(w.power) * dt;
    if (w.beamTick <= 0) {
      w.beamTick = .12;
      if (hit && w.beamAcc > 0) {
        strike(target, w.beamAcc, 'Energy', hit.x, hit.y, dx, dy);
        // The Leech Tendril knits its own hull back with part of what it burns.
        if (gun.leech) { p.hull = Math.min(p.hullMax, p.hull + w.beamAcc * gun.leech); float(p.x, p.y - p.L * .3, w.beamAcc * gun.leech, '#8fe3a2'); }
        w.beamAcc = 0;
      }
      Sound.tone(gun.leech ? 90 : 150, gun.leech ? 70 : 165, .13, 'sawtooth', player ? .018 : .012);
    }
  }
  // Takes what one shot costs: a slug or missile from the magazine, or charge from the capacitor bank.
  function feed(p, w) {
    const gun = w.gun;
    const player = p.side === 'player';
    if (gun.charge) {
      if (p.cap.hp < gun.charge) { w.starved = true; if (!p.cap.warned && player) { p.cap.warned = true; say('Capacitor bank drained.'); } return false; }
      p.cap.hp -= gun.charge; w.starved = false; p.cap.warned = false;
      return true;
    }
    if (!UNLIMITED_AMMO && w.type in p.ammoMax && !w.organic) {
      const rounds=gun.rounds??1;
      if ((p.ammo[w.type] ?? 0) < rounds) { if (!w.dry) { w.dry = true; say(player ? w.name + ' is out of ammunition.' : p.name + ' has run its ' + w.name + ' dry.'); } return false; }
      p.ammo[w.type]-=rounds;
    }
    return true;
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
    g.missiles.push({ owner: from.side, x: base.x, y: base.y, vx: from.vx + Math.cos(dir) * (barb ? 200 : 120), vy: from.vy + Math.sin(dir) * (barb ? 200 : 120), a: dir,
      target: target && target.hull > 0 ? target : null, life: barb ? 3.4 : 7, damage, speed: barb ? 200 : 120,
      type: barb ? gun.type : 'Missile', turn: barb ? 4.2 : 2.6, top: barb ? gun.speed + 220 : 540, barb, color: gun.color });
    if (barb) Sound.noise(.12, 2400, .05); else Sound.noise(.35, 700, .12);
  }

  // ---------- Enemy behaviour ----------
  function think(e, p, dt) {
    if (e.kind === 'Dummy') { e.input = { thrust: 0, strafe: 0, turn: .5 }; e.vx *= 1 - dt; e.vy *= 1 - dt; return; }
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
    const want = e.brain === 'evade' ? e.range * 1.8 : e.range;
    e.input.thrust = dist > want + 90 ? 1 : dist < want - 90 ? -1 : 0;
    e.input.strafe = e.orbit;
    if (p.hull <= 0 || g.ended) e.input = { thrust: 0, strafe: 0, turn: 0 };
  }

  // ---------- Projectiles and damage ----------
  function moveShots(dt) {
    const out = [];
    for (const s of g.shots) {
      s.life -= dt;
      const steps = 2;
      let hit = false;
      const target = s.owner === 'player' ? g.enemy : g.player, live = target.hull > 0 && !(target.kind === 'Dummy' && g.respawn > 0);
      for (let i = 0; i < steps && !hit; i++) {
        s.x += s.vx * dt / steps; s.y += s.vy * dt / steps;
        if (s.burst) { hit = live && (shieldCovers(target, s.x, s.y) || insideHull(target, s.x, s.y)); continue; }
        if (live) hit = strike(target, s.damage, s.type, s.x, s.y, s.vx, s.vy);
        if (hit) shove(target, s.damage * (s.knock || 0), s.vx, s.vy);
      }
      if (s.burst && (hit || s.life <= 0)) { burst(s, live ? target : null); continue; }
      if (!hit && s.life > 0) out.push(s);
    }
    g.shots = out;
  }
  function moveMissiles(dt) {
    const out = [];
    for (const m of g.missiles) {
      m.life -= dt;
      const enemy = m.owner === 'player' ? g.enemy : g.player;
      if (m.target && m.target.hull > 0) {
        const want = Math.atan2(m.target.y - m.y, m.target.x - m.x);
        m.a = toward(m.a, want, (m.turn || 2.6) * dt);
      }
      m.speed = Math.min(m.top || 540, m.speed + 420 * dt);
      m.vx = m.vx * (1 - dt * 3) + Math.cos(m.a) * m.speed * dt * 3;
      m.vy = m.vy * (1 - dt * 3) + Math.sin(m.a) * m.speed * dt * 3;
      m.x += m.vx * dt; m.y += m.vy * dt;
      if (m.barb) { if (Math.random() < .5) g.particles.push({ x: m.x, y: m.y, vx: rand(-6, 6), vy: rand(-6, 6), life: .3, max: .3, r: 1.2, color: m.color, glow: true }); }
      else if (Math.random() < .8) g.particles.push({ x: m.x, y: m.y, vx: rand(-8, 8), vy: rand(-8, 8), life: .7, max: .7, r: rand(1.5, 3), color: '#9a948c', smoke: true });
      const type = m.type || 'Missile';
      let hit = enemy.hull > 0 && strike(enemy, m.damage, type, m.x, m.y, m.vx, m.vy);
      if (hit) shove(enemy, m.damage * (KNOCK[type] || 0), m.vx, m.vy);
      if (hit) { if (m.barb) spark(m.x, m.y, m.color, 6, m.vx, m.vy); else boom(m.x, m.y, .7); continue; }
      if (m.life > 0) out.push(m); else if (!m.barb) boom(m.x, m.y, .35);
    }
    g.missiles = out;
  }
  // Applies a hit at (x,y) if it touches the craft. Shield first, then that side's plating, then the hull.
  function strike(c, amount, type, x, y, vx, vy) {
    const shielded = shieldCovers(c, x, y);
    if (!shielded && !insideHull(c, x, y)) return false;
    const T = TYPES[type] || TYPES.Energy;
    let raw = amount * (c.weak === type ? 1.4 : c.resist === type ? .75 : 1) * (1 - (c.counters[type] || 0));
    const player = c.side === 'player';
    if (shielded) {
      const s = c.shield, cost = raw * T.shield;
      s.flash = 1; s.lastHit = g.t;
      spark(x, y, shieldHex(c.shield), 4, vx, vy);
      if (s.hp >= cost) {
        s.hp -= cost; if (player) g.absorbed += raw;
        float(x, y, cost, shieldHex(c.shield));
        Sound.tone(player ? 180 : 260, 120, .08, 'sine', .04);
        return true;
      }
      raw *= 1 - s.hp / cost;
      if (player) g.absorbed += amount - raw;
      s.hp = 0; s.overload = 3.5; s.up = c.side !== 'player';
      say(player ? 'Shields overloaded!' : c.name + ' shield overloaded.');
      Sound.tone(600, 80, .4, 'sawtooth', .08);
      if (!insideHull(c, x, y)) return true;
    }
    const facing = facingOf(c, x, y), plate = c.armor[facing];
    plate.flash = 1;
    if (plate.hp > 0) {
      const cost = raw * T.armor * plate.mult;
      if (plate.hp >= cost) {
        plate.hp -= cost;
        float(x, y, cost, '#ffc46b');
        spark(x, y, '#ffd28a', 5, vx, vy);
        if (plate.hp <= 0.01 || plate.hp < plate.max * .02) plate.hp = 0;
        if (plate.hp === 0) say(FACING_NAMES[facing] + ' plating stripped on ' + (player ? 'your ship' : c.name) + '.');
        Sound.noise(.06, player ? 500 : 2200, .05);
        return true;
      }
      raw *= 1 - plate.hp / cost;
      plate.hp = 0;
      say(FACING_NAMES[facing] + ' plating stripped on ' + (player ? 'your ship' : c.name) + '.');
    }
    const loss = raw * T.hull;
    c.hull -= loss;
    float(x, y, loss, '#ff6a52');
    spark(x, y, '#ff8a4a', 8, vx, vy);
    if (player) g.shake = Math.min(1, g.shake + .35);
    Sound.noise(.12, player ? 350 : 1200, player ? .14 : .07);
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
    Sound.noise(.3, 300, .1);
    if (!target) return;
    const dx = target.x - s.x, dy = target.y - s.y, d = Math.hypot(dx, dy) || 1;
    const hit = rayHit(s.x, s.y, dx / d, dy / d, d, target);
    if (!hit || hit.d > s.burst) return;
    strike(target, s.damage * (1 - .5 * hit.d / s.burst), s.type, hit.x, hit.y, dx, dy);
  }
  function float(x, y, value, color) {
    if (value < .05) return;
    const t = g.texts.find(t => t.color === color && Math.hypot(t.x - x, t.y - y) < 40 && t.life > .55);
    if (t) { t.value += value; t.life = .9; return; }
    g.texts.push({ x: x + rand(-6, 6), y, value, color, life: .9 });
  }
  function spark(x, y, color, n, vx = 0, vy = 0) {
    const sp = Math.hypot(vx, vy) || 1;
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(-vy / sp, -vx / sp) + rand(-1.2, 1.2), v = rand(60, 260);
      g.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(.15, .4), max: .4, r: rand(.8, 2), color, glow: true, drag: 3 });
    }
  }
  function boom(x, y, size = 1) {
    for (let i = 0; i < 26 * size; i++) {
      const a = rand(0, TAU), v = rand(20, 240) * size;
      g.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(.3, 1.1), max: 1.1, r: rand(2, 6) * size, color: Math.random() < .5 ? '#ffb257' : '#fff0c8', glow: true, drag: 2 });
    }
    for (let i = 0; i < 14 * size; i++) {
      const a = rand(0, TAU), v = rand(10, 80) * size;
      g.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(.8, 2), max: 2, r: rand(5, 12) * size, color: '#4a4440', smoke: true, drag: 1 });
    }
    g.flash = Math.max(g.flash || 0, .4 * size);
    Sound.noise(.6 * size, 400, .25 * size);
  }
  function dummyDown() {
    const e = g.enemy;
    boom(e.x, e.y, 1.4);
    e.hull = 0;
    g.respawn = 3;
    g.kills = (g.kills || 0) + 1;
    say('Target dummy destroyed in ' + Math.round(g.t - (g.lastSpawn || 0)) + ' s. Rebuilding.');
    g.lastSpawn = g.t + 3;
  }

  // ---------- Endings ----------
  function endGame(outcome) {
    if (g.ended) return;
    g.ended = outcome; g.ending = 0; g.spooling = false; g.paused = false; g.pointer.down = false;
    g.dom.root.classList.add('sc-ended');
    g.dom.panel.hidden = true;
    const p = g.player, e = g.enemy;
    if (outcome === 'victory') {
      say('The ' + e.name.toLowerCase() + (e.kind === 'Alien' ? ' is coming apart.' : ' is breaking up.'));
      for (let i = 0; i < 5; i++) setTimeout(() => g && boom(e.x + rand(-30, 30), e.y + rand(-30, 30), 1 + i * .2), i * 260);
    }
    if (outcome === 'defeat') { say('Hull failure. Emergency jump.'); boom(p.x, p.y, .8); }
    if (outcome === 'retreat') { say(g.practice ? 'Practice ended.' : 'Jump drive engaged.'); Sound.tone(80, 900, .8, 'sawtooth', .1); }
  }
  function showResult() {
    const p = g.player, hull = Math.ceil(Math.max(1, p.hull)) + '/' + p.hullMax;
    const text = g.practice ? ['Practice over', g.kills ? 'Dummies destroyed: ' + g.kills + '.' : 'Nothing is saved from the simulator.'] : {
      victory: ['Patrol defeated', 'Salvage is loaded when you return to the console. Hull ' + hull + '.'],
      defeat: ['Emergency jump', 'The ship escaped with 1 hull. Land at homebase or a port for repairs.'],
      retreat: ['Disengaged', 'The patrol remains in the system. Hull ' + hull + '.'],
    }[g.ended];
    const panel = g.dom.panel;
    panel.innerHTML = '<h2>' + text[0] + '</h2><p>' + text[1] + '</p><div class="actions"><button type="button" data-sc="finish" class="primary">Return to console</button></div>';
    panel.hidden = false;
    panel.querySelector('button').focus();
  }
  function finish() {
    if (!g) return;
    const result = { outcome: g.ended || 'retreat', hull: Math.max(1, Math.ceil(g.player.hull)), absorbed: Math.round(g.absorbed), ammo: { ...g.player.ammo } };
    const callback = g.practice ? null : g.options.onEnd;
    close();
    callback?.(result);
  }
  function close() {
    if (!g) return;
    cancelAnimationFrame(g.frame);
    removeEventListener('resize', g.onResize);
    removeEventListener('keydown', g.onKey);
    removeEventListener('keyup', g.onKey);
    removeEventListener('blur', g.onBlur);
    document.removeEventListener('visibilitychange', g.onVisibility);
    g.dom.root.remove();
    Sound.stop();
    g = null;
  }

  // ---------- Drawing ----------
  function camera() {
    // Bigger hulls pull the camera back so a capital ship still leaves room to fight.
    const p = g.player, scale = Math.min(g.w, g.h) / 640 * g.zoom * clamp(Math.sqrt(104 / p.L), .5, 1);
    const px = (g.pointer.sx - g.w / 2) / scale, py = (g.pointer.sy - g.h / 2) / scale;
    const cx = p.x + clamp(px, -400, 400) * .25, cy = p.y + clamp(py, -400, 400) * .25;
    g.cam = g.cam ? { x: g.cam.x + (cx - g.cam.x) * .12, y: g.cam.y + (cy - g.cam.y) * .12, scale } : { x: cx, y: cy, scale };
    return g.cam;
  }
  function screenToWorld(sx, sy) {
    const c = g.cam || { x: 0, y: 0, scale: 1 };
    return { x: c.x + (sx - g.w / 2) / c.scale, y: c.y + (sy - g.h / 2) / c.scale };
  }
  function draw() {
    const { ctx, canvas } = g.dom, w = g.w, h = g.h;
    ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
    const cam = camera();
    // Background: the encounter's object, with a slow parallax drift.
    // The backdrop is stored at device resolution: draw it untransformed at a whole-pixel offset.
    const bg = g.background, k = g.dpr, mx = (bg.width / k - w) / 2, my = (bg.height / k - h) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, Math.round((-mx - clamp(cam.x * .02, -mx, mx)) * k), Math.round((-my - clamp(cam.y * .02, -my, my)) * k));
    ctx.setTransform(k, 0, 0, k, 0, 0);
    dust(ctx, cam, .12, 70, 1.1, '#b9c6dd55');
    dust(ctx, cam, .35, 50, 1.4, '#c8d4ee77');
    ctx.save();
    const shake = reducedMotion() ? 0 : g.shake * 6;
    ctx.translate(w / 2 + rand(-shake, shake), h / 2 + rand(-shake, shake));
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-cam.x, -cam.y);
    boundary(ctx);
    for (const q of g.particles) if (q.smoke) { ctx.globalAlpha = .35 * q.life / q.max; disc(ctx, q.x, q.y, q.r * (2 - q.life / q.max), q.color); }
    ctx.globalAlpha = 1;
    const e = g.enemy, p = g.player;
    if (e.hull > 0 && !(e.kind === 'Dummy' && g.respawn > 0)) drawCraft(ctx, e);
    if (p.hull > 0 || g.ended !== 'defeat') drawCraft(ctx, p);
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
      ctx.globalAlpha = .35; ctx.lineWidth = s.width * 2.6;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - ux * s.length, s.y - uy * s.length); ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineWidth = s.width * .8; ctx.strokeStyle = '#fff8ea';
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - ux * s.length * .7, s.y - uy * s.length * .7); ctx.stroke();
    }
    for (const q of g.particles) if (!q.smoke) { ctx.globalAlpha = q.life / q.max; disc(ctx, q.x, q.y, q.r, q.color); }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    for (const m of g.missiles) drawMissile(ctx, m);
    ctx.font = '600 13px ui-monospace,monospace'; ctx.textAlign = 'center';
    for (const t of g.texts) {
      ctx.globalAlpha = clamp(t.life / .5, 0, 1);
      ctx.fillStyle = '#000a'; ctx.fillText(Math.max(1, Math.round(t.value)), t.x + 1, t.y + 1);
      ctx.fillStyle = t.color; ctx.fillText(Math.max(1, Math.round(t.value)), t.x, t.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (g.flash > 0) { ctx.fillStyle = 'rgba(255,220,170,' + g.flash * .25 + ')'; ctx.fillRect(0, 0, w, h); g.flash = Math.max(0, g.flash - .03); }
    hud(ctx, w, h);
  }
  function disc(ctx, x, y, r, color) { ctx.beginPath(); ctx.arc(x, y, Math.max(.1, r), 0, TAU); ctx.fillStyle = color; ctx.fill(); }
  function dust(ctx, cam, depth, cell, size, color) {
    const scale = cam.scale * (.5 + depth), ox = cam.x * depth, oy = cam.y * depth;
    const span = cell * 4;
    ctx.fillStyle = color;
    const x0 = Math.floor((ox - g.w / 2 / scale) / span) - 1, x1 = Math.ceil((ox + g.w / 2 / scale) / span) + 1;
    const y0 = Math.floor((oy - g.h / 2 / scale) / span) - 1, y1 = Math.ceil((oy + g.h / 2 / scale) / span) + 1;
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      let s = (i * 73856093 ^ j * 19349663 ^ Math.round(depth * 1000)) >>> 0;
      for (let k = 0; k < 3; k++) {
        s = (s * 1103515245 + 12345) >>> 0; const fx = (s % 1000) / 1000;
        s = (s * 1103515245 + 12345) >>> 0; const fy = (s % 1000) / 1000;
        const sx = g.w / 2 + ((i + fx) * span - ox) * scale, sy = g.h / 2 + ((j + fy) * span - oy) * scale;
        ctx.fillRect(sx, sy, size, size);
      }
    }
  }
  function boundary(ctx) {
    const p = g.player, d = Math.hypot(p.x, p.y);
    if (d < 2000) return;
    ctx.strokeStyle = 'rgba(255,170,90,' + clamp((d - 2000) / 600, 0, .5) + ')';
    ctx.setLineDash([24, 18]); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 2600, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  }
  function drawCraft(ctx, c) {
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
        const atlas=image(weapon.mining?'fitting-mining.webp':'fitting-large-weapons.webp');
        if(!ready(atlas))continue;
        const cw=atlas.naturalWidth/2,ch=atlas.naturalHeight/(weapon.mining?1:2),size=w*.19;
        const x=(weapon.mount[0]-.5)*w,y=(weapon.mount[1]-.5)*c.L;
        const col=weapon.mining?1:weapon.tier%2,row=weapon.mining?0:Math.floor(weapon.tier/2);
        ctx.drawImage(atlas,col*cw,row*ch,cw,ch,x-size/2,y-size*.66,size,size);
      }
      if (ready(c.img)) ctx.drawImage(c.img, -w / 2, -c.L / 2, w, c.L);
      else { ctx.fillStyle = '#3a3633'; ctx.beginPath(); ctx.ellipse(0, 0, w * .5, c.L * .5, 0, 0, TAU); ctx.fill(); }
    } else {
      if (c.input.thrust > 0) { ctx.globalCompositeOperation = 'lighter'; disc(ctx, 0, c.L * .5, w * .16 * rand(.8, 1.1), c.kind === 'Alien' ? '#b6ff7a88' : '#ffb36b88'); ctx.globalCompositeOperation = 'source-over'; }
      ctx.drawImage(c.sprite, -w / 2, -c.L / 2, w, c.L);
    }
    // Plating flashes where a side takes a hit and a stripped side glows hot. The glow is the hull's own silhouette,
    // clipped to that side, so it follows the art instead of showing as a box.
    const art = ready(c.img) ? c.img : c.sprite;
    for (const f of FACINGS) {
      const plate = c.armor[f], stripped = plate.hp <= 0;
      if ((!plate.flash && !stripped) || !art) continue;
      const glow = silhouette(art, stripped ? '#ff5a2a' : '#ffd08a');
      const r = { front: [-w, -c.L * .5, w * 2, c.L * .3], rear: [-w, c.L * .28, w * 2, c.L * .3],
        left: [-w, -c.L * .22, w * .82, c.L * .52], right: [w * .18, -c.L * .22, w * .82, c.L * .52] }[f];
      ctx.save();
      ctx.beginPath(); ctx.rect(...r); ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = stripped ? .22 + .12 * Math.sin(g.t * 6) : plate.flash * .5;
      ctx.drawImage(glow, -w / 2, -c.L / 2, w, c.L);
      ctx.restore();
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
    const e = g.enemy, live = e.hull > 0 && !(e.kind === 'Dummy' && g.respawn > 0);
    let length = reach, onTarget = false;
    if (live) {
      // Where the target's centre sits along and across the beam.
      const rx = e.x - tip.x, ry = e.y - tip.y, along = rx * dx + ry * dy, across = Math.abs(-rx * dy + ry * dx);
      // A raised shield catches the shot first, so the beam stops at the bubble.
      const shielded = e.shield && e.shield.up && e.shield.overload <= 0 && e.shield.hp > 0 && e.shield.arc >= 360;
      const half = shielded ? shieldRadius(e) : Math.min(e.L, widthOf(e)) * .5;
      if (along > 0 && across < half && along - half < reach) {
        onTarget = true;
        length = clamp(along - Math.sqrt(Math.max(0, half * half - across * across)), 0, reach);
      }
    }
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
    const flicker = .85 + .15 * Math.sin(g.t * 60);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    ctx.globalAlpha = .22 * flicker; ctx.lineWidth = weapon.gun.width * 3.2;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.globalAlpha = .7 * flicker; ctx.lineWidth = weapon.gun.width;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.globalAlpha = 1; ctx.strokeStyle = '#f2ffff'; ctx.lineWidth = weapon.gun.width * .35;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    disc(ctx, x0, y0, weapon.gun.width * 1.4 * flicker, color);
    if (b.hit) {
      ctx.globalAlpha = .9; disc(ctx, x1, y1, weapon.gun.width * (1.8 + Math.sin(g.t * 40)), '#f2ffff');
      ctx.globalAlpha = .35; disc(ctx, x1, y1, weapon.gun.width * 5, color);
      if (Math.random() < .5) spark(b.x1, b.y1, color, 1, -(b.x1 - b.x0), -(b.y1 - b.y0));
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
    const size = TURRET_SIZE;
    ctx.save();
    ctx.translate(base.x - c.x, base.y - c.y);
    ctx.rotate(c.a + weapon.angle + Math.PI / 2);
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
  // A flat-colour copy of a hull's art, for hit glows. Made once per art and colour, at a modest resolution.
  const silhouettes = new WeakMap();
  function silhouette(art, color) {
    if (!silhouettes.has(art)) silhouettes.set(art, {});
    const cache = silhouettes.get(art);
    let out = cache[color];
    if (out) return out;
    const aw = art.naturalWidth || art.width, ah = art.naturalHeight || art.height, k = Math.min(1, 320 / Math.max(aw, ah));
    out = document.createElement('canvas'); out.width = Math.round(aw * k); out.height = Math.round(ah * k);
    const x = out.getContext('2d');
    x.drawImage(art, 0, 0, out.width, out.height);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, out.width, out.height);
    cache[color] = out;
    return out;
  }
  // Alien weapons are living organs: a pulsing node that swells as it readies and flares when it fires.
  function organ(ctx, c, weapon) {
    const p = artPoint(c, weapon.mount[0], weapon.mount[1]), x = p.x - c.x, y = p.y - c.y, color = weapon.gun.color;
    const ready = 1 - clamp(weapon.cooldown * weapon.gun.rate, 0, 1), r = TURRET_SIZE * (.08 + .05 * ready) * (1 + .1 * Math.sin(g.t * 5 + weapon.mount[0] * 9));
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
  function hud(ctx, w, h) {
    const p = g.player, e = g.enemy, small = w < 640;
    ctx.font = '600 12px system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    // Player panel
    const pw = small ? 230 : 280, px = 14, py = h - 104 - 18 * Math.max(1, p.weapons.length);
    ctx.fillStyle = '#0a1019d9'; ctx.fillRect(px - 8, py - 22, pw + 16, h - py + 14);
    ctx.fillStyle = '#ffd59a'; ctx.fillText(p.name, px, py - 6);
    plateDiagram(ctx, p, px + 34, py + 44, 64);
    const bx = px + 78, bw = pw - 80;
    ctx.fillStyle = '#c9d4e4'; ctx.fillText('Hull ' + Math.max(0, Math.ceil(p.hull)) + '/' + p.hullMax, bx, py + 8);
    bar(ctx, bx, py + 12, bw, 6, p.hull / p.hullMax, '#ff6a52');
    if (p.shield) {
      const s = p.shield;
      ctx.fillStyle = s.overload > 0 ? '#ff8a6a' : '#c9d4e4';
      ctx.fillText(s.overload > 0 ? 'Shield overloaded' : 'Shield ' + (s.up ? 'up' : 'down') + (s.arc < 360 ? ' · ' + s.arc + '° arc' : ''), bx, py + 32);
      bar(ctx, bx, py + 36, bw, 6, s.hp / s.max, s.up ? shieldHex(s) : '#4a4a62');
    } else { ctx.fillStyle = '#7c8799'; ctx.fillText('No shield', bx, py + 32); }
    const cap = p.cap;
    ctx.fillStyle = cap.hp < cap.max * .15 ? '#ff8a6a' : '#c9d4e4';
    ctx.fillText('Capacitor ' + Math.floor(cap.hp) + '/' + cap.max, bx, py + 56);
    bar(ctx, bx, py + 60, bw, 6, cap.hp / cap.max, '#e8d36a');
    let wy = py + 82;
    for (const [index, weapon] of p.weapons.entries()) {
      const stocked = !UNLIMITED_AMMO && !weapon.gun.charge && weapon.type in p.ammoMax;
      const empty = stocked ? p.ammo[weapon.type]<(weapon.gun.rounds??1) : weapon.starved;
      ctx.fillStyle = empty ? '#ff8a6a' : '#c9d4e4';
      // Number, then an AUTO tag, then the name, trimmed so it never runs into the reload bar.
      const color = ctx.fillStyle, lead = index < 9 ? index + 1 + ' ' : '';
      let tx = bx;
      ctx.fillText(lead, tx, wy); tx += ctx.measureText(lead).width;
      if (weapon.auto || g.autofire) { ctx.fillStyle = '#8fe3a2'; ctx.fillText('AUTO', tx, wy); tx += ctx.measureText('AUTO ').width; ctx.fillStyle = color; }
      let label = weapon.name + (stocked ? ' · ' + p.ammo[weapon.type] + '/' + p.ammoMax[weapon.type] : weapon.gun.beam ? ' · ' + weapon.gun.drain + ' charge/s' : weapon.gun.charge ? ' · ' + weapon.gun.charge + ' charge' : '');
      const room = bx + bw - 46 - tx;
      while (label.length > 4 && ctx.measureText(label).width > room) label = label.slice(0, -2).trimEnd() + '…';
      ctx.fillText(label, tx, wy);
      bar(ctx, bx + bw - 40, wy - 8, 40, 5, 1 - clamp(weapon.cooldown * weapon.gun.rate, 0, 1), '#9ad0a0');
      wy += 18;
    }
    if (!p.weapons.length) { ctx.fillStyle = '#7c8799'; ctx.fillText('No weapons fitted', bx, wy); wy += 18; }
    ctx.fillStyle = '#7c8799'; ctx.fillText(weightClass(p.mass) + ' · ' + Math.round(p.mass) + ' t · thrust ' + p.thrust + (g.autofire ? ' · autofire' : ''), bx, wy);
    const speed = Math.round(Math.hypot(p.vx, p.vy));
    ctx.fillStyle = '#7c8799'; ctx.fillText(speed + ' m/s', px, h - 12);
    // Enemy panel
    if (e.hull > 0 || e.kind !== 'Dummy') {
      const ew = small ? 220 : 300, ex = w / 2 - ew / 2, ey = 14;
      ctx.fillStyle = '#0a1019d9'; ctx.fillRect(ex - 8, ey - 6, ew + 16, 70);
      ctx.fillStyle = '#ffb08a'; ctx.fillText(e.name + (e.weak ? '  ·  weak to ' + e.weak : ''), ex + 50, ey + 10);
      plateDiagram(ctx, e, ex + 20, ey + 32, 40);
      bar(ctx, ex + 50, ey + 18, ew - 50, 6, e.hull / e.hullMax, '#ff6a52');
      if (e.shield) bar(ctx, ex + 50, ey + 30, ew - 50, 6, e.shield.overload > 0 ? 0 : e.shield.hp / e.shield.max, shieldHex(e.shield));
      ctx.fillStyle = '#7c8799';
      ctx.fillText(FACINGS.map(f => FACING_NAMES[f][0] + ' ' + Math.ceil(e.armor[f].hp)).join('  '), ex + 50, ey + 54);
    }
    // Off-screen pointer to the enemy.
    if (e.hull > 0) {
      const c = g.cam, sx = w / 2 + (e.x - c.x) * c.scale, sy = h / 2 + (e.y - c.y) * c.scale;
      if (sx < 0 || sy < 0 || sx > w || sy > h) {
        const a = Math.atan2(sy - h / 2, sx - w / 2), r = Math.min(w, h) / 2 - 30;
        const ax = w / 2 + Math.cos(a) * r, ay = h / 2 + Math.sin(a) * r;
        ctx.save(); ctx.translate(ax, ay); ctx.rotate(a);
        ctx.fillStyle = '#ff8a6a'; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-6, -8); ctx.lineTo(-6, 8); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    // Reticle
    if (!g.ended && !g.paused) {
      const { sx, sy } = g.pointer;
      ctx.strokeStyle = g.pointer.down ? '#ffd59a' : '#cfe0ff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy, 10, 0, TAU); ctx.moveTo(sx - 16, sy); ctx.lineTo(sx - 6, sy); ctx.moveTo(sx + 6, sy); ctx.lineTo(sx + 16, sy);
      ctx.moveTo(sx, sy - 16); ctx.lineTo(sx, sy - 6); ctx.moveTo(sx, sy + 6); ctx.lineTo(sx, sy + 16); ctx.stroke();
    }
    // Scene and messages
    const scene = g.options.scene;
    ctx.textAlign = 'right'; ctx.fillStyle = '#9aa8bd';
    if (scene?.name) ctx.fillText(scene.name + (scene.type ? ' · ' + scene.type : ''), w - 14, h - 12);
    ctx.textAlign = 'center';
    if (g.message && g.t - g.message.t < 4) {
      ctx.globalAlpha = clamp(4 - (g.t - g.message.t), 0, 1);
      ctx.font = '600 14px system-ui,sans-serif'; ctx.fillStyle = '#ffe2b0';
      ctx.fillText(g.message.text, w / 2, 112); ctx.globalAlpha = 1;
    }
    if (g.spooling) {
      ctx.fillStyle = '#c9d4e4'; ctx.font = '600 12px system-ui,sans-serif';
      ctx.fillText('Jump drive spooling', w / 2, h - 46);
      bar(ctx, w / 2 - 90, h - 40, 180, 6, g.spool, '#b9a6ff');
    }
    if (g.t < g.hintUntil && !g.ended) {
      ctx.globalAlpha = clamp(g.hintUntil - g.t, 0, 1) * .9;
      ctx.font = '12px system-ui,sans-serif'; ctx.fillStyle = '#c9d4e4';
      const k = id => keyLabel(g.binds[id]), align = ctx.textAlign;
      ctx.textAlign = 'right';
      ctx.fillText(k('thrust') + '/' + k('reverse') + ' thrust · ' + k('left') + '/' + k('right') + ' turn · ' + k('strafeLeft') + '/' + k('strafeRight') + ' strafe · ' +
        k('shield') + ' shields', w - 14, h - 52);
      ctx.fillText('Hold the mouse to fire manual weapons · 1–9 switch a weapon to auto' +
        (p.weapons.some(x => x.type === 'Missile') ? ' · ' + k('missile') + ' missile' : '') + ' · ' + k('autofire') + ' autofire all', w - 14, h - 34);
      ctx.textAlign = align;
      ctx.globalAlpha = 1;
    }
  }

  // ---------- Simulator view ----------
  // The simulator can fly any hull with any weapons, armor and ballast. That loadout lives only in this browser and
  // never touches the real ship. Fire modes and key bindings set here also apply to real fights.
  const sim = { args: null, binding: null, onBind: null };
  function loadoutFrom(state) {
    const F = globalThis.Frontier, assembly = F.modules.assemblyOf(state), fit = F.modules.layout(state);
    return { hull: state.hull ?? 0, engine: assembly.engine, armor: { ...F.modules.armorOf(assembly) },
      weapons: [...fit.weapons], large: [...F.modules.largeWeaponSlots(state, fit)], ballast: 0,
      shield: fit.grid?.find(item => item.kind === 'shield')?.tier ?? null };
  }
  function simSubject(state, loadout) {
    if (!loadout) return state;
    const F = globalThis.Frontier, s = structuredClone(state);
    if (loadout.hull !== (s.hull ?? 0) || !F.logistics.hulls[s.hull ?? 0]) {
      s.hull = loadout.hull; s.assembly = F.modules.presetAssembly(loadout.hull); s.layout = null;
    }
    s.assembly = { ...structuredClone(F.modules.assemblyOf(s)), engine: loadout.engine };
    s.assembly.armor = { ...F.modules.armorOf(s.assembly), ...loadout.armor };
    F.modules.sync(s);
    const fit = structuredClone(F.modules.layout(s)), large = F.logistics.hulls[s.hull].largeHardpoints || 0;
    fit.weapons = fit.weapons.map((_, i) => loadout.weapons[i] ?? null);
    fit.largeWeapons = Array.from({ length: large }, (_, i) => loadout.large[i] ?? null);
    // The practice shield replaces whatever generator the frame came with. Older saved loadouts have no pick.
    if ('shield' in loadout && fit.grid) {
      const bay = F.modules.equipmentBays(s).find(entry => entry.kind === 'shield');
      fit.grid = fit.grid.filter(item => item.kind !== 'shield');
      if (loadout.shield != null && bay) fit.grid.push({ kind: 'shield', tier: loadout.shield, at: bay.start, debugCompact: bay.width < F.modules.specs.shield[loadout.shield].size || undefined });
    }
    s.layout = fit;
    s.cargo = { materials: [loadout.ballast || 0, 0, 0], items: {} };
    delete s.ammo;
    F.modules.sync(s);
    return s;
  }
  function renderPractice(root, state, scene) {
    sim.args = { root, state, scene };
    const F = globalThis.Frontier, prefs = settings(), loadout = prefs.loadout;
    const subject = simSubject(state, loadout);
    const fit = F.modules.stats(subject), armor = F.modules.armorOf(F.modules.assemblyOf(subject)), parts = F.modules.shipParts.armor;
    const mounted = F.modules.mountedWeapons(subject).filter(({weapon})=>!weapon.fittingOnly);
    const hullLength = (globalThis.fittingHullArt?.(subject) || {}).length || 104, handling = drive(fit.mass || 40, fit.thrust || 10, hullLength);
    const L = loadout || loadoutFrom(state), hulls = F.logistics.hulls, specs = F.modules.specs;
    const select = (field, value, options, label) => '<label><span>' + label + '</span><select data-load="' + field + '">' +
      options.map(([v, text]) => '<option value="' + v + '"' + (String(v) === String(value) ? ' selected' : '') + '>' + text + '</option>').join('') + '</select></label>';
    const weaponOptions = list => [['', 'Empty'], ...list.flatMap((w,i)=>w.fittingOnly?[]:[[i,w.name]])];
    const shoulders = F.modules.layout(subject).weapons.length, large = hulls[L.hull].largeHardpoints || 0;
    const editor = '<div class="sim-loadout">' +
      select('hull', L.hull, hulls.map((h, i) => [i, h.name + ' · ' + h.role]), 'Hull') +
      select('engine', L.engine, Object.entries(F.modules.shipParts.engine).map(([id, part]) => [id, part.name]), 'Engine') +
      select('shield', ('shield' in L ? L.shield : loadoutFrom(subject).shield) ?? '', [['', 'None'], ...specs.shield.map((s, i) => [i, s.name + (s.arc ? ' · ' + s.arc + '°' : ' · bubble')])], 'Shield') +
      Array.from({ length: shoulders }, (_, i) => select('weapons.' + i, L.weapons[i] ?? '', weaponOptions(specs.weapon), (i ? 'Starboard' : 'Port') + ' turret')).join('') +
      Array.from({ length: large }, (_, i) => select('large.' + i, L.large[i] ?? '', weaponOptions(specs.largeWeapon), 'Forward mount ' + (i + 1))).join('') +
      FACINGS.map(f => select('armor.' + f, armor[f], Object.entries(parts).map(([id, part]) => [id, part.name]), FACING_NAMES[f] + ' plating')).join('') +
      '<label><span>Cargo ballast · <b>' + (L.ballast || 0) + ' t</b></span><input type="range" min="0" max="200" step="10" value="' + (L.ballast || 0) + '" data-load="ballast"></label>' +
      '</div><div class="actions">' + (loadout ? '<button type="button" data-sim-reset="loadout">Back to my ship</button>' : '<span class="subtle">Showing your current ship. Change anything to try another loadout.</span>') + '</div>';
    const fireRows = mounted.length ? mounted.map(({ kind, point, weapon }, i) => {
      const key = weaponKey(subject, kind, point), auto = prefs.fire[key] === 'auto';
      return '<li><span><kbd>' + (i + 1) + '</kbd> ' + weapon.name + '</span><span class="sim-mode" role="group" aria-label="' + weapon.name + ' fire mode">' +
        '<button type="button" data-fire="' + key + '" data-mode="manual" aria-pressed="' + !auto + '">Manual</button>' +
        '<button type="button" data-fire="' + key + '" data-mode="auto" aria-pressed="' + auto + '">Auto</button></span></li>';
    }).join('') : '<li class="subtle">No weapons fitted.</li>';
    const keyRows = ACTIONS.map(([id, label]) => '<li><span>' + label + '</span><button type="button" class="sim-key" data-bind="' + id + '" aria-pressed="' + (sim.binding === id) + '">' +
      (sim.binding === id ? 'Press a key…' : keyLabel(prefs.keys[id])) + '</button></li>').join('');
    root.innerHTML = '<header class="sim-header"><div><h2>Combat simulator</h2><p>Fly any hull and loadout in real time. Nothing you do here changes your ship.</p></div></header>' +
      '<div class="sim-grid"><section><h3>Exercises</h3><div class="sim-launch">' +
      '<button type="button" class="primary" data-sim="dummy">Target dummy</button></div>' +
      ['Pirate', 'Alien'].map(kind => '<p class="subtle">Spar against ' + (kind === 'Pirate' ? 'pirates' : 'aliens') + '</p><div class="sim-launch">' +
        ENEMY_CLASSES[kind].map(c => '<button type="button" data-sim="' + kind + '" data-class="' + c.id + '" title="' +
          [...c.turrets, ...c.fixed].map(([id], i) => kind === 'Alien' ? ALIEN_GUNS[id].name : (i < c.turrets.length ? specs.weapon[id] : specs.largeWeapon[id]).name).join(', ') + '">' +
          c.name + '</button>').join('') + '</div>').join('') +
      '<p class="subtle">The dummy has heavy plating at the front, standard on the starboard side and light plating on the port side and rear. ' +
      'Kinetic rounds tear through plating, disruptors strip shields, and missiles hit bare hull hardest. Alien bile is acid: it eats plating fastest of all.</p>' +
      '<h3>Loadout <small>practice only</small></h3>' + editor + '</section>' +
      '<section><h3>' + (loadout ? 'Practice loadout' : 'Your loadout') + '</h3><dl class="sim-fit">' +
      '<div><dt>Frame</dt><dd>' + hulls[subject.hull].name + '</dd></div>' +
      '<div><dt>Hull</dt><dd>' + fit.hull + '</dd></div>' +
      '<div><dt>Shield</dt><dd>' + (fit.shield ? fit.shield * 4 + (fit.shieldArc < 360 ? ' · ' + fit.shieldArc + '° arc' : ' · bubble') : 'None') + '</dd></div>' +
      '<div><dt>Weapons</dt><dd>' + (mounted.map(m => m.weapon.name).join(', ') || 'None') + '</dd></div>' +
      Object.entries(F.modules.magazines(subject)).map(([type, max]) => '<div><dt>' + (type === 'Missile' ? 'Missiles' : 'Rail slugs') + '</dt><dd>' + max + ' (full in practice)</dd></div>').join('') +
      '<div><dt>Capacitor</dt><dd>' + Math.max(24, (fit.supply || 6) * 8) + ' · recharges ' + (2 + (fit.supply || 6) * 1.3).toFixed(1) + '/s</dd></div>' +
      '<div><dt>Mass · thrust</dt><dd>' + Math.round(fit.mass) + ' t · ' + fit.thrust + ' (' + Math.round(handling.accel) + ' m/s²)</dd></div>' +
      '<div><dt>Weight class</dt><dd>' + weightClass(fit.mass || 40) + ' · ' + (fit.thrust / (fit.mass || 40)).toFixed(2) + ' thrust/t</dd></div>' +
      '<div><dt>Top speed · turn</dt><dd>' + Math.round(handling.top) + ' m/s · ' + Math.round(handling.turn * 57.3) + '°/s</dd></div></dl>' +
      '<p class="subtle">Mass is everything: cargo, armor and large guns slow acceleration, top speed and turning. Long hulls turn slower still. Heavy ships hit harder when they ram and shrug off kinetic hits that knock light ships around.</p>' +
      '<h3>Fire modes</h3><p class="subtle">Manual weapons fire while you hold the mouse. Auto weapons pick off the target on their own whenever it is in range. Number keys switch them mid-fight.</p>' +
      '<ul class="sim-list">' + fireRows + '</ul></section>' +
      '<section><h3>Key bindings</h3><p class="subtle">Click an action, then press its new key. Esc cancels. These apply to real fights too.</p>' +
      '<ul class="sim-list">' + keyRows + '</ul><div class="actions"><button type="button" data-sim-reset="keys">Reset keys</button></div>' +
      '<dl class="sc-keys"><div><dt>Mouse</dt><dd>Aim · hold to fire manual weapons</dd></div><div><dt>Right click</dt><dd>Shields</dd></div>' +
      '<div><dt>1–9</dt><dd>Switch a weapon between manual and auto</dd></div><div><dt>Wheel</dt><dd>Zoom</dd></div><div><dt>Esc</dt><dd>Pause</dd></div></dl></section></div>';
    const rerender = () => renderPractice(root, state, scene);
    const store = mutate => { const next = settings(); next.loadout = mutate(structuredClone(next.loadout || loadoutFrom(state))); saveSettings(next); rerender(); };
    root.querySelectorAll('[data-sim]').forEach(button => button.onclick = () => {
      const kind = button.dataset.sim;
      open({ state: simSubject(state, settings().loadout), scene, practice: kind === 'dummy' ? 'dummy' : 'spar', enemy: kind === 'dummy' ? null : kind, enemyClass: button.dataset.class });
    });
    root.querySelectorAll('[data-load]').forEach(input => input.onchange = () => store(next => {
      const [field, sub] = input.dataset.load.split('.'), raw = input.value;
      if (field === 'hull') {
        // A new frame starts from its own preset armor; turret picks carry over, forward mounts fill as far as they fit.
        const hull = Number(raw), fresh = simSubject(state, { ...next, hull, armor: {} });
        return { ...loadoutFrom(fresh), ballast: next.ballast };
      }
      if (field === 'engine') next.engine = raw;
      if (field === 'shield') next.shield = raw === '' ? null : Number(raw);
      if (field === 'ballast') next.ballast = Number(raw);
      if (field === 'armor') next.armor[sub] = raw;
      if (field === 'weapons' || field === 'large') next[field][Number(sub)] = raw === '' ? null : Number(raw);
      return next;
    }));
    root.querySelectorAll('[data-fire]').forEach(button => button.onclick = () => {
      const next = settings();
      if (button.dataset.mode === 'auto') next.fire[button.dataset.fire] = 'auto'; else delete next.fire[button.dataset.fire];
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

  return { open, close, renderPractice, get active() { return Boolean(g); }, get session() { return g; } };
})();
