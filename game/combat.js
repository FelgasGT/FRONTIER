'use strict';
// First-person, on-rails cockpit combat. The Pathfinder flies a fixed orbit around the
// patrol; the pilot aims, routes power and manages weapon heat. The result is sent to
// the server as one `combat-resolve` command when the engagement ends.
const CockpitCombat = (() => {
  const TAU = Math.PI * 2;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  function mat3(a, b) {
    const r = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    return r;
  }
  function rot(yaw, pitch, roll) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    return mat3(mat3([cy, 0, sy, 0, 1, 0, -sy, 0, cy], [1, 0, 0, 0, cp, -sp, 0, sp, cp]), [cr, -sr, 0, sr, cr, 0, 0, 0, 1]);
  }
  const apply = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  const applyT = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const rgba = (c, k = 1, a = 1) => 'rgba(' + Math.round(clamp(c[0] * k, 0, 255)) + ',' + Math.round(clamp(c[1] * k, 0, 255)) + ',' +
    Math.round(clamp(c[2] * k, 0, 255)) + ',' + a + ')';

  // ---------- Mesh construction ----------
  const PROFILE = {
    rect: [[-1, 1], [1, 1], [1, -1], [-1, -1]],
    oct: [[-.55, 1], [.55, 1], [1, .45], [1, -.45], [.55, -1], [-.55, -1], [-1, -.45], [-1, .45]],
  };
  const circle = n => Array.from({ length: n }, (_, i) => [Math.cos(i / n * TAU), Math.sin(i / n * TAU)]);
  function newell(pts) {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]);
    }
    return [x, y, z];
  }
  const centroid = pts => mul(pts.reduce(add, [0, 0, 0]), 1 / pts.length);
  function part(opts = {}) { return { verts: [], faces: [], pivot: opts.pivot || [0, 0, 0], anim: opts.anim || null }; }
  function vert(p, v) { p.verts.push(v); return p.verts.length - 1; }
  function face(p, idx, props, ref) {
    const pts = idx.map(i => p.verts[i]);
    let n = newell(pts);
    if (len(n) < 1e-7) return;
    if (ref && dot(n, sub(centroid(pts), ref)) < 0) { idx = idx.slice().reverse(); n = mul(n, -1); }
    p.faces.push({ idx, n: norm(n), color: hex(props.color), section: props.section, glow: props.glow || null });
  }
  function loft(p, rings, prof, props, caps = true) {
    const pick = k => typeof props === 'function' ? props(k) : props;
    const ids = rings.map(r => prof.map(([a, b]) => vert(p, [(r.x || 0) + a * r.w, (r.y || 0) + b * r.h, r.z])));
    const center = r => [r.x || 0, r.y || 0, r.z];
    for (let k = 0; k < rings.length - 1; k++) {
      const ref = mul(add(center(rings[k]), center(rings[k + 1])), .5);
      for (let i = 0; i < prof.length; i++) {
        const j = (i + 1) % prof.length;
        face(p, [ids[k][i], ids[k][j], ids[k + 1][j], ids[k + 1][i]], pick(k), ref);
      }
    }
    if (caps) {
      face(p, ids[0].slice(), pick(0), center(rings[1]));
      face(p, ids.at(-1).slice(), pick(rings.length - 2), center(rings.at(-2)));
    }
  }
  const box = (p, c, s, props) => loft(p, [{ z: c[2] - s[2], w: s[0], h: s[1], x: c[0], y: c[1] },
    { z: c[2] + s[2], w: s[0], h: s[1], x: c[0], y: c[1] }], PROFILE.rect, props);
  function sphere(p, c, r, props, lat = 5, lon = 8) {
    const rings = [];
    for (let i = 0; i <= lat; i++) {
      const phi = i / lat * Math.PI;
      rings.push({ z: c[2] - r * Math.cos(phi), w: r * Math.sin(phi), h: r * Math.sin(phi), x: c[0], y: c[1] });
    }
    loft(p, rings, circle(lon), props, false);
  }
  function icosphere() {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
    const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const cache = new Map();
    const mid = (a, b) => {
      const k = a < b ? a + '_' + b : b + '_' + a;
      if (!cache.has(k)) { v.push(norm(mul(add(v[a], v[b]), .5))); cache.set(k, v.length - 1); }
      return cache.get(k);
    };
    const faces = [];
    for (const [a, b, c] of f) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    return { verts: v, faces };
  }

  // Iron Reaver raider: armored industrial hull, outrigger engines, two turrets, shield bubble.
  function buildRaider() {
    const hull = part();
    const plate = ['#857565', '#6e6760'];
    loft(hull, [{ z: 70, w: 3, h: 2, y: -2 }, { z: 52, w: 12, h: 7, y: -1 }, { z: 30, w: 20, h: 11 }, { z: 5, w: 24, h: 13 },
      { z: -25, w: 26, h: 14 }, { z: -45, w: 22, h: 12 }, { z: -52, w: 16, h: 9 }], PROFILE.oct,
      k => ({ color: k < 2 ? (k ? '#7d6a58' : '#8f7c68') : plate[k % 2], section: k < 2 ? 'prow' : 'core' }));
    box(hull, [0, 14, -10], [5, 2.5, 30], { color: '#4e5058', section: 'core' });
    for (const side of [-1, 1]) {
      box(hull, [side * 24.5, 0, -8], [1.6, 8, 16], { color: '#9a5a36', section: 'core' });
      box(hull, [side * 16, -5, 44], [1.2, 3, 8], { color: '#9a5a36', section: 'prow' });
      box(hull, [side * 32, -2, -20], [9, 1.6, 12], { color: '#3f434b', section: 'core' });
      const engine = side < 0 ? 'engineL' : 'engineR';
      loft(hull, [{ z: 18, w: 4, h: 4, x: side * 42, y: -2 }, { z: 13, w: 7.5, h: 7.5, x: side * 42, y: -2 }, { z: -38, w: 8, h: 8, x: side * 42, y: -2 },
        { z: -49, w: 6.5, h: 6.5, x: side * 42, y: -2 }, { z: -53, w: 5, h: 5, x: side * 42, y: -2 }], circle(10),
        k => ({ color: k === 1 ? '#5c5f68' : '#767068', section: engine }));
      box(hull, [side * 42, 6.5, -12], [1.2, 2, 14], { color: '#9a5a36', section: engine });
    }
    // Bridge tower
    box(hull, [0, 15.5, -24], [5, 3, 9], { color: '#4e5058', section: 'bridge' });
    loft(hull, [{ z: -6, w: 5, h: 2.5, y: 20 }, { z: -14, w: 9, h: 4.5, y: 20 }, { z: -32, w: 10, h: 5, y: 20 }, { z: -40, w: 7, h: 3.5, y: 19 }],
      PROFILE.oct, k => ({ color: k ? '#8a7b6b' : '#7a6c5e', section: 'bridge' }));
    box(hull, [0, 21.3, -12.6], [6.5, 1.3, 1.1], { color: '#9fe3ff', section: 'bridge', glow: '#8fdcff' });
    box(hull, [0, 27, -34], [.6, 4, 2.5], { color: '#4e5058', section: 'bridge' });
    // Turrets
    box(hull, [0, 15.5, 24], [5, 2.5, 5], { color: '#3a3f48', section: 'turretD' });
    for (const x of [-1.8, 1.8]) box(hull, [x, 16.8, 32], [.8, .8, 8], { color: '#2d3139', section: 'turretD' });
    box(hull, [0, -15.5, 0], [5, 2.5, 5], { color: '#3a3f48', section: 'turretV' });
    for (const x of [-1.8, 1.8]) box(hull, [x, -16.6, 8], [.8, .8, 8], { color: '#2d3139', section: 'turretV' });
    return {
      parts: [hull],
      shield: { center: [0, 3, 8], radii: [60, 36, 82] },
      muzzles: { turretD: [0, 16.8, 40], turretV: [0, -16.6, 16] },
      nozzles: { engineL: [-42, -2, -55], engineR: [42, -2, -55] },
    };
  }

  // Pirate raiders assembled from the same part library as player ships (modules.shipParts / ShipMesh).
  const RAIDER_CLASSES = [
    { name: 'Iron Reaver cutter', armor: [0, 0], assembly: { bow: 'scout-nose', engine: 'racer', spine: [
      { part: 'frame', radial: 'stub-wings', hardpoint: 'turret' }, { part: 'frame', radial: 'drop-tanks', hardpoint: 'mast' }] } },
    { name: 'Iron Reaver gunship', armor: [12, 10], assembly: { bow: 'armored-prow', engine: 'heavy', spine: [
      { part: 'armored', radial: 'sponsons', hardpoint: 'turret' }, { part: 'frame', radial: 'stub-wings', hardpoint: 'dish' },
      { part: 'armored', radial: 'none', hardpoint: 'mast' }] } },
    { name: 'Iron Reaver hauler', armor: [4, 18], assembly: { bow: 'freight-bow', engine: 'heavy', spine: [
      { part: 'freight', radial: 'cargo-pods', hardpoint: 'turret' }, { part: 'armored', radial: 'sponsons', hardpoint: 'mast' },
      { part: 'freight', radial: 'cargo-pods', hardpoint: 'none' }] } },
  ];
  const RAIDER_PAINTS = [
    { primary: '#6e5f50', secondary: '#9a5a36', trim: '#2d3139', pattern: 'hazard', wear: 4 },
    { primary: '#4a4f45', secondary: '#7a3b2c', trim: '#24272c', pattern: 'camo', wear: 3 },
    { primary: '#857565', secondary: '#3f434b', trim: '#9a5a36', pattern: 'split', wear: 4 },
  ].map(p => ({ emblem: 'fang', glow: '#ff8a3a', lights: '#ff3a2a', registry: '', ...p }));
  function buildRaiderFromParts(cls, paint) {
    const SCALE = 1.8;
    const src = ShipMesh.build(cls.assembly, { dorsalWeapons: ['#ff6a3a', '#ff6a3a'] });
    const midZ = (src.bounds.min[2] + src.bounds.max[2]) / 2;
    const at = v => [v[0] * SCALE, v[1] * SCALE, (v[2] - midZ) * SCALE];
    const turretAt = cls.assembly.spine.findIndex(s => s.hardpoint === 'turret');
    const hull = part();
    const glowOf = f => f.glow === 'engine' ? paint.glow : f.glow === 'lights' ? paint.lights : f.glow;
    const sectionOf = f => {
      const s = f.section;
      if (s === 'bow') return f.role === 'glass' || f.role === 'metal' ? 'bridge' : 'prow';
      if (s === 'engine') return f.c[0] < -.5 ? 'engineL' : f.c[0] > .5 ? 'engineR' : 'core';
      if (s === 'hardpoint:' + turretAt) return 'turretD';
      return 'core';
    };
    const put = (pts, n, color, section, glow) => {
      const idx = pts.map(p => vert(hull, p));
      hull.faces.push({ idx, n, color, section, glow: glow || null });
    };
    const turret = [];
    for (const f of src.faces) {
      const section = sectionOf(f);
      const color = ShipMesh.faceColor(f, paint);
      put(f.pts.map(at), f.n, color, section, glowOf(f));
      if (section === 'turretD') turret.push({ f, color });
    }
    // Ventral turret: mirror the dorsal one under the keel.
    for (const { f, color } of turret) put(f.pts.map(p => at([p[0], -p[1], p[2]])).reverse(), [f.n[0], -f.n[1], f.n[2]], color, 'turretV', glowOf(f));
    const tip = turret.reduce((best, { f }) => f.c[2] > best[2] ? f.c : best, [0, 0, -Infinity]);
    const side = sign => {
      const list = src.nozzles.filter(p => Math.sign(p[0]) === sign);
      return list.length ? at(list.reduce((a, b) => [a[0] + b[0] / list.length, a[1] + b[1] / list.length, a[2] + b[2] / list.length], [0, 0, 0])) : at([sign * 4, 0, src.bounds.min[2]]);
    };
    const b = src.bounds;
    const half = [0, 1, 2].map(i => (b.max[i] - b.min[i]) / 2 * SCALE);
    return {
      parts: [hull],
      shield: { center: [0, (b.max[1] + b.min[1]) / 2 * SCALE, 0], radii: [half[0] * 1.35 + 10, half[1] * 1.6 + 12, half[2] * 1.18 + 8] },
      muzzles: { turretD: at([0, tip[1], tip[2] + .5]), turretV: at([0, -tip[1], tip[2] + .5]) },
      nozzles: { engineL: side(-1), engineR: side(1) },
    };
  }

  // Thresher bioship: chitin carapace, eyes, gills and a heart behind opening jaws.
  function buildBioship(creature) {
    const body = part();
    const chitin = ['#5a8580', '#456770', '#6d5d90'];
    loft(body, [{ z: -95, w: 2, h: 2, y: 4 }, { z: -78, w: 6, h: 6, y: 3 }, { z: -55, w: 14, h: 13, y: 1 }, { z: -30, w: 22, h: 20 },
      { z: -5, w: 26, h: 23 }, { z: 18, w: 24, h: 21 }, { z: 34, w: 17, h: 15, y: 1 }], circle(10),
      k => ({ color: chitin[k % 3], section: 'carapace' }), false);
    face(body, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => 60 + i), { color: '#160b14', section: 'carapace' }, [0, 1, 20]);
    for (const [z, r] of [[-62, 11], [-38, 19], [-12, 23], [12, 22]]) {
      loft(body, [{ z: z + 7, w: 3, h: 1, y: r }, { z: z - 5, w: .3, h: .3, y: r + 10 }], PROFILE.rect, { color: '#5d4a72', section: 'carapace' });
    }
    for (const side of [-1, 1]) {
      const gill = side < 0 ? 'gillL' : 'gillR';
      for (const y of [6, 0, -6]) box(body, [side * 26.2, y, -4], [1.3, 1.4, 9], { color: '#ff6f93', section: gill, glow: '#ff5f87' });
    }
    sphere(body, [0, 0, 38], 7.5, { color: '#ff4fd8', section: 'heart', glow: '#ff4fd8' });
    const jawU = part({ pivot: [0, 5, 34], anim: g => ({ R: rot(0, -.62 * g.enemy.jaw, 0) }) });
    loft(jawU, [{ z: 34, w: 15, h: 5, y: 5 }, { z: 54, w: 9, h: 3.5, y: 4 }, { z: 66, w: 2, h: 1.5, y: 1.5 }], PROFILE.oct,
      { color: '#6a8c8a', section: 'carapace' });
    const jawL = part({ pivot: [0, -5, 34], anim: g => ({ R: rot(0, .5 * g.enemy.jaw, 0) }) });
    loft(jawL, [{ z: 34, w: 14, h: 5, y: -5 }, { z: 52, w: 8, h: 3.5, y: -4 }, { z: 61, w: 2, h: 1.4, y: -1.5 }], PROFILE.oct,
      { color: '#58787a', section: 'carapace' });
    const eyes = ['eyeL', 'eyeR'].map((id, i) => {
      const center = [(i ? 1 : -1) * 16, 11, 27];
      const eye = part({ pivot: center, anim: g => ({ S: [1, clamp(g.enemy.eyes[id].lid, .12, 1), 1] }) });
      sphere(eye, center, 5, { color: '#ffd166', section: id, glow: '#ffd166' }, 4, 8);
      return eye;
    });
    const fins = [-1, 1].map(side => {
      const fin = part({ pivot: [side * 22, 0, -15], anim: g => ({ R: rot(0, 0, side * .35 * Math.sin(g.t * 2.1)) }) });
      loft(fin, [{ z: 2, w: 12, h: .9, x: side * 33 }, { z: -28, w: 20, h: .7, x: side * 44 }, { z: -46, w: 6, h: .4, x: side * 54 }],
        PROFILE.rect, { color: '#5d4f85', section: 'carapace' });
      return fin;
    });
    const tails = [-1, 1].map((side, i) => {
      const tail = part({ pivot: [side * 2, 4, -92], anim: g => ({ R: rot(.45 * Math.sin(g.t * 1.6 + i * 1.7), 0, 0) }) });
      loft(tail, [{ z: -92, w: 1.8, h: 1.8, x: side * 2, y: 4 }, { z: -116, w: 1, h: 1, x: side * 6, y: 5 }, { z: -138, w: .3, h: .3, x: side * 3, y: 7 }],
        circle(6), { color: '#3f5b5b', section: 'carapace' });
      return tail;
    });
    return {
      parts: [body, jawU, jawL, ...eyes, ...fins, ...tails],
      shield: null,
      muzzles: { mouth: [0, 0, 60] },
      nozzles: {},
      creature,
    };
  }

  // ---------- Combat rules ----------
  const WEAPONS = {
    Energy: { kind: 'beam', label: 'Pulse laser', dps: 28, heat: 30, cool: 30, shield: 1, armor: .8, struct: 1, carapace: .45, weak: 1.3 },
    Kinetic: { kind: 'rail', label: 'Railgun', damage: 34, charge: .85, heat: 32, cool: 20, shield: .6, armor: 1.6, struct: 1.2, carapace: .25, weak: 1.5 },
    Disruption: { kind: 'ion', label: 'Ion burst', pellets: 6, damage: 5, spread: .045, interval: .55, heat: 20, cool: 26, shield: 3, armor: .15, struct: .15, carapace: .1, weak: .4 },
  };
  const MISSILE = { kind: 'missile', label: 'Torpedo', damage: 52, shield: .5, armor: 1.2, struct: 1.2, carapace: .6, weak: 1.4 };
  WEAPONS.Missile={...MISSILE,label:'Guided missile',heat:12,cool:24};
  const POWER = {
    balanced: { label: 'Balanced', damage: 1, cool: 1, heatGain: 1, recharge: .5, evade: .15, fov: 62, rail: 1, incoming: 1 },
    weapons: { label: 'Weapons', damage: 1.22, cool: 1.35, heatGain: .9, recharge: 0, evade: .06, fov: 58, rail: .9, incoming: 1 },
    shields: { label: 'Shields', damage: .9, cool: .9, heatGain: 1.25, recharge: 1.5, evade: .08, fov: 60, rail: .85, incoming: .8 },
    engines: { label: 'Engines', damage: .9, cool: 1, heatGain: 1, recharge: .3, evade: .4, fov: 80, rail: 1.7, incoming: 1 },
  };
  const SECTION_NAMES = { prow: 'prow', core: 'main hull', bridge: 'bridge', engineL: 'port engine', engineR: 'starboard engine',
    turretD: 'dorsal turret', turretV: 'ventral turret' };
  const SHIELD_MAX = 32, BREACH = 6, SHIELD_SIGMA = .42;
  const LOCK_TIME = .9;

  function opponentStats(kind) {
    const fallback = kind === 'Alien' ? { damage: 9, weak: 'Kinetic', resist: 'Disruption' } : { damage: 8, weak: 'Disruption', resist: 'Energy' };
    return globalThis.Frontier?.opponents?.[kind] || fallback;
  }
  function makeEnemy(kind) {
    const stats = opponentStats(kind);
    const base = { kind, stats, timer: 5.5, volley: 0, telegraph: 0, heavy: false, yawOffset: Math.PI / 2, lastHit: -10 };
    if (kind === 'Alien') {
      return { ...base, name: 'Thresher bioship', model: buildBioship(true), integrity: 160, maxIntegrity: 160, jaw: 0, gillsOpen: 0,
        gillTimer: 0, eyes: { eyeL: { hp: 22, lid: 1, closedUntil: 0, blinkAt: 3 }, eyeR: { hp: 22, lid: 1, closedUntil: 0, blinkAt: 4.5 } },
        gills: { gillL: { hp: 30 }, gillR: { hp: 30 } }, interval: 6.8, telegraphTime: 1.6 };
    }
    let model, name = 'Iron Reaver raider', bonus = [0, 0];
    try {
      if (!globalThis.ShipMesh?.faceColor) throw new Error('no part library');
      const cls = RAIDER_CLASSES[Math.floor(Math.random() * RAIDER_CLASSES.length)];
      model = buildRaiderFromParts(cls, RAIDER_PAINTS[Math.floor(Math.random() * RAIDER_PAINTS.length)]);
      name = cls.name; bonus = cls.armor;
    } catch { model = buildRaider(); }
    const ico = icosphere();
    const sections = {};
    for (const [id, armor, struct] of [['prow', 50 + bonus[0], 60], ['core', 70 + bonus[1], 110], ['bridge', 55, 40], ['engineL', 22, 30], ['engineR', 22, 30],
      ['turretD', 16, 24], ['turretV', 16, 24]]) sections[id] = { armor, maxArmor: armor, struct, maxStruct: struct, chips: 0 };
    return { ...base, name, model, sections, ico, shieldStrength: ico.verts.map(() => SHIELD_MAX), shieldHits: [],
      interval: 6.5, telegraphTime: 1.1 };
  }
  function sectionCenters(model) {
    const sums = {};
    for (const p of model.parts) for (const f of p.faces) {
      const c = centroid(f.idx.map(i => p.verts[i]));
      const s = sums[f.section] ??= { c: [0, 0, 0], n: 0 };
      s.c = add(s.c, c); s.n++;
    }
    return Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, mul(v.c, 1 / v.n)]));
  }

  // ---------- Sound ----------
  const Sound = (() => {
    let ctx, out, beam, beamGain, hum, humGain;
    const allowed = () => { try { return localStorage.getItem('frontier.audio.enabled') !== 'false'; } catch { return true; } };
    function init() {
      if (!allowed()) return;
      const A = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!A) return;
      try {
        if (!ctx) {
          ctx = new A(); out = ctx.createGain(); out.gain.value = .3; out.connect(ctx.destination);
          hum = ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 55;
          const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
          humGain = ctx.createGain(); humGain.gain.value = .05; hum.connect(lp).connect(humGain).connect(out); hum.start();
          beam = ctx.createOscillator(); beam.type = 'sawtooth'; beam.frequency.value = 180;
          const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 2;
          beamGain = ctx.createGain(); beamGain.gain.value = 0; beam.connect(bp).connect(beamGain).connect(out); beam.start();
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      } catch { ctx = null; }
    }
    function tone(f0, f1, dur, type = 'sine', vol = .25) {
      if (!ctx) return;
      const t = ctx.currentTime, o = ctx.createOscillator(), gn = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(.001, t + dur);
      o.connect(gn).connect(out); o.start(t); o.stop(t + dur + .02);
    }
    function noise(dur, freq, vol = .3, q = 1) {
      if (!ctx) return;
      const t = ctx.currentTime, n = Math.ceil(ctx.sampleRate * dur), buffer = ctx.createBuffer(1, n, ctx.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), gn = ctx.createGain();
      src.buffer = buffer; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; gn.gain.value = vol;
      src.connect(f).connect(gn).connect(out); src.start(t);
    }
    function levels(humLevel, beamLevel, beamPitch) {
      if (!ctx) return;
      const t = ctx.currentTime;
      humGain.gain.setTargetAtTime(humLevel, t, .08);
      beamGain.gain.setTargetAtTime(beamLevel, t, .03);
      beam.frequency.setTargetAtTime(beamPitch, t, .05);
    }
    function stop() { if (ctx) { ctx.close().catch(() => {}); ctx = null; } }
    return { init, tone, noise, levels, stop };
  })();

  // ---------- Game ----------
  let g = null;
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function loadout(options) {
    const F = globalThis.Frontier;
    const state = options.state;
    let hardpoints = [], hullMax = 40, shieldMax = 0, shieldArc = 0, recharge = 0, hull = 40, missiles = 2, countermeasures = {};
    if (F && state) {
      const fit = F.modules.stats(state);
      hullMax = fit.hull; shieldMax = fit.shield || 0; recharge = fit.recharge || 0;
      shieldArc = fit.shieldArc;
      missiles += fit.missiles;
      countermeasures = fit.countermeasures;
      hull = options.practice ? hullMax : (state.battle?.hull ?? state.hullHP ?? hullMax);
      hardpoints = F.modules.layout(state).weapons.map((tier, slot) => tier === null || tier === undefined ? null :
        { slot, name: F.weapons[tier].name, type: F.weapons[tier].type });
    }
    hardpoints = hardpoints.filter(Boolean);
    if (!hardpoints.length) hardpoints = [{ slot: 0, name: 'Pulse Array', type: 'Energy' }];
    // Hull sections from the modular assembly: hits land on sections, and a breached section has an effect.
    let sections = null, model = null, paint = null, agility = .46;
    if (F?.modules?.assemblyOf && state && globalThis.ShipMesh) {
      const assembly = F.modules.assemblyOf(state), parts = F.modules.shipParts;
      paint = F.modules.paintOf(state);
      agility = F.modules.stats(state).agility ?? .46;
      const list = [['bow', 'bow', assembly.bow, 'Bow'], ['engine', 'engine', assembly.engine, 'Engine block']];
      assembly.spine.forEach((s, i) => {
        list.push(['spine:' + i, 'spine', s.part, 'Spine segment ' + (i + 1)]);
        if (s.radial !== 'none') list.push(['radial:' + i, 'radial', s.radial, parts.radial[s.radial].name]);
        if (s.hardpoint !== 'none') list.push(['hardpoint:' + i, 'hardpoint', s.hardpoint, parts.hardpoint[s.hardpoint].name]);
      });
      const weights = list.map(([, kind, id]) => Math.max(3, parts[kind][id].hull || parts[kind][id].mass || 3));
      const total = weights.reduce((a, b) => a + b, 0);
      sections = list.map(([id, kind, part, name], i) => ({ id, kind, part, name, weight: weights[i], max: Math.max(4, hullMax * weights[i] / total), dmg: 0, broken: false }));
      model = ShipMesh.build(assembly, { weapons: Object.fromEntries(hardpoints.map(h => [h.slot,h.type])) });
    }
    return {
      sections, model, paint, agility, evadeMul: 1, damageMul: globalThis.FrontierCareer?.has(state, 'weapons-tuning') ? 1.1 : 1,
      hullMax, hull: clamp(hull, 1, hullMax), shieldMax, shield: shieldMax, shieldArc, recharge, missiles, countermeasures,
      weapons: hardpoints.map(h => ({ ...h, spec: WEAPONS[h.type] || WEAPONS.Energy, heat: 0, overheated: false, charge: 0, cooldown: 0, flash: 0 })),
    };
  }

  function open(options) {
    if (g) return;
    const enemyKind = options.enemy === 'Alien' ? 'Alien' : 'Pirate';
    const ship = loadout(options);
    const enemy = makeEnemy(enemyKind);
    enemy.centers = sectionCenters(enemy.model);
    g = {
      options, enemy, player: ship, t: 0, dt: 0, theta: rand(0, TAU), power: 'balanced', fov: 62, active: 0,
      missiles: ship.missiles, lock: 0, lockPoint: null, aim: null, firing: false, paused: false, ended: null, spool: 0, spooling: false,
      particles: [], bolts: [], torpedoes: [], tracers: [], debris: [], cracks: [], flash: 0, glitch: 0, shake: 0, lastPlayerHit: -10,
      absorbed: 0, messages: [], stars: [], nebulae: [], fade: 0, ending: 0, hintUntil: 6,
      sun: norm([-.55, .5, .35]), cam: null, frame: null, last: performance.now(),
    };
    for (let i = 0; i < 520; i++) g.stars.push({ d: norm([rand(-1, 1), rand(-1, 1), rand(-1, 1)]), m: Math.random() ** 3 });
    const tints = enemyKind === 'Alien' ? ['#5b2a66', '#173f55', '#3a1f4d'] : ['#5a3324', '#1c3350', '#40283a'];
    for (let i = 0; i < 5; i++) g.nebulae.push({ d: norm([rand(-1, 1), rand(-.5, .7), rand(-1, 1)]), r: rand(.5, 1.1), c: hex(tints[i % 3]) });
    mount();
    Sound.init();
    say((enemyKind === 'Alien' ? 'Bioship contact. Watch for the jaws opening.' : 'Raider contact. Shields up on the target.'));
    g.frame = requestAnimationFrame(loop);
  }

  function say(text) {
    if (!g) return;
    g.messages.unshift({ text, t: g.t });
    g.messages = g.messages.slice(0, 3);
    if (g.dom?.status) g.dom.status.textContent = text;
  }

  // ---------- DOM ----------
  function mount() {
    const root = document.createElement('div');
    root.className = 'cockpit-combat';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Cockpit engagement with ' + g.enemy.name);
    root.innerHTML = '<canvas class="cc-view" aria-label="Cockpit view. Aim with the pointer and hold to fire."></canvas>' +
      '<div class="cc-controls">' +
      '<div class="cc-power" role="group" aria-label="Power routing">' +
      ['weapons', 'shields', 'engines'].map((mode, i) => '<button type="button" data-cc="power" data-mode="' + mode + '" aria-pressed="false">' +
        POWER[mode].label + ' <kbd>' + (i + 1) + '</kbd></button>').join('') + '</div>' +
      (g.player.weapons.length > 1 ? '<button type="button" data-cc="swap">Swap weapon <kbd>Q</kbd></button>' : '') +
      '<button type="button" data-cc="missile">Torpedo <kbd>Space</kbd></button>' +
      '<button type="button" data-cc="disengage">Disengage <kbd>R</kbd></button>' +
      '<button type="button" data-cc="pause">Pause <kbd>Esc</kbd></button></div>' +
      '<p class="cc-status" role="status" aria-live="polite"></p>' +
      '<div class="cc-panel" hidden></div>';
    document.body.append(root);
    const canvas = root.querySelector('canvas');
    g.dom = { root, canvas, ctx: canvas.getContext('2d'), status: root.querySelector('.cc-status'), panel: root.querySelector('.cc-panel') };
    resize();
    g.onResize = () => resize();
    addEventListener('resize', g.onResize);
    canvas.addEventListener('pointermove', pointer);
    canvas.addEventListener('pointerdown', event => {
      Sound.init();
      if (event.button === 2) { launchTorpedo(); return; }
      canvas.setPointerCapture?.(event.pointerId);
      pointer(event);
      if (!g.paused && !g.ended) g.firing = true;
    });
    const release = () => { if (g) g.firing = false; };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    root.addEventListener('click', event => {
      const button = event.target.closest('button[data-cc]');
      if (!button) return;
      Sound.init();
      const action = button.dataset.cc;
      if (action === 'power') setPower(button.dataset.mode);
      if (action === 'swap') swapWeapon();
      if (action === 'missile') launchTorpedo();
      if (action === 'disengage') toggleSpool();
      if (action === 'pause') togglePause();
      if (action === 'resume') togglePause(false);
      if (action === 'retreat-now') endGame('retreat');
      if (action === 'finish') finish();
    });
    g.onKey = event => {
      if (!g || event.repeat && event.key !== ' ') return;
      const key = event.key.toLowerCase();
      if (g.ended && g.ending >= 1 && (key === 'enter' || key === 'escape')) { event.preventDefault(); finish(); return; }
      if (key === 'escape') { event.preventDefault(); togglePause(); return; }
      if (g.paused || g.ended) return;
      if (key === '1') setPower('weapons');
      else if (key === '2') setPower('shields');
      else if (key === '3') setPower('engines');
      else if (key === 'q' || key === 'tab') { event.preventDefault(); swapWeapon(); }
      else if (key === ' ' || key === 'f') { event.preventDefault(); launchTorpedo(); }
      else if (key === 'r') toggleSpool();
      else return;
    };
    addEventListener('keydown', g.onKey);
    g.onVisibility = () => { if (document.hidden && g && !g.ended) togglePause(true); };
    document.addEventListener('visibilitychange', g.onVisibility);
    canvas.focus?.();
    syncControls();
  }
  function resize() {
    const { canvas, ctx } = g.dom;
    const dpr = Math.min(2, devicePixelRatio || 1);
    g.w = canvas.clientWidth || innerWidth; g.h = canvas.clientHeight || innerHeight;
    canvas.width = Math.round(g.w * dpr); canvas.height = Math.round(g.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!g.aim) g.aim = [g.w / 2, g.h * .44];
  }
  function pointer(event) {
    const r = g.dom.canvas.getBoundingClientRect();
    g.aim = [clamp(event.clientX - r.left, 0, g.w), clamp(event.clientY - r.top, 0, g.h)];
  }
  function syncControls() {
    for (const b of g.dom.root.querySelectorAll('[data-cc=power]')) b.setAttribute('aria-pressed', String(b.dataset.mode === g.power));
    const torpedo = g.dom.root.querySelector('[data-cc=missile]');
    if (torpedo) torpedo.disabled = !g.missiles;
    const disengage = g.dom.root.querySelector('[data-cc=disengage]');
    if (disengage) disengage.textContent = g.spooling ? 'Cancel jump spool' : 'Disengage';
  }
  function setPower(mode) {
    if (g.ended) return;
    g.power = g.power === mode ? 'balanced' : mode;
    say('Power routed · ' + POWER[g.power].label.toLowerCase() + '.');
    Sound.tone(g.power === 'balanced' ? 300 : 520, g.power === 'balanced' ? 220 : 760, .16, 'triangle', .12);
    syncControls();
  }
  function swapWeapon() {
    if (g.player.weapons.length < 2) return;
    g.firing = false;
    g.player.weapons[g.active].charge = 0;
    g.active = (g.active + 1) % g.player.weapons.length;
    say('Hardpoint ' + (g.active + 1) + ' · ' + g.player.weapons[g.active].spec.label + '.');
    Sound.tone(420, 380, .08, 'square', .08);
  }
  function toggleSpool() {
    if (g.ended) return;
    g.spooling = !g.spooling;
    if (!g.spooling) g.spool = 0;
    say(g.spooling ? 'Jump drive spooling. Hold the line until it is ready.' : 'Jump spool cancelled.');
    Sound.tone(g.spooling ? 120 : 300, g.spooling ? 480 : 90, .4, 'sawtooth', .08);
    syncControls();
  }
  function togglePause(force) {
    if (!g || g.ended) return;
    g.paused = force ?? !g.paused;
    g.firing = false;
    const panel = g.dom.panel;
    if (g.paused) {
      panel.innerHTML = '<h2>Engagement paused</h2><p>The patrol is holding position.</p><div class="actions">' +
        '<button type="button" data-cc="resume" class="primary">Resume</button><button type="button" data-cc="retreat-now">Disengage now</button></div>';
      panel.hidden = false;
      panel.querySelector('button').focus();
    } else { panel.hidden = true; g.last = performance.now(); }
  }

  // ---------- Camera & projection ----------
  function camera() {
    const e = g.enemy;
    const weave = e.kind === 'Pirate' ? ((e.sections.engineL.struct > 0) + (e.sections.engineR.struct > 0)) / 2 : 1;
    const t = g.t;
    const anchor = [0, 0, 0];
    const radius = 190 + 25 * Math.sin(t * .23);
    const height = 12 + 32 * Math.sin(t * .17);
    const pos = add(anchor, [radius * Math.sin(g.theta), height, radius * Math.cos(g.theta)]);
    const enemyPos = [26 * Math.sin(t * .41) * (.25 + .75 * weave), 13 * Math.sin(t * .57) * (.25 + .75 * weave), 20 * Math.sin(t * .31) * weave];
    let f = norm(sub(enemyPos, pos));
    let r = norm(cross([0, 1, 0], f));
    let u = cross(f, r);
    // Let the view lean a little toward the crosshair.
    const ax = (g.aim[0] / g.w - .5) * 2, ay = (g.aim[1] / g.h - .44) * 2;
    f = norm(add(f, add(mul(r, ax * .07), mul(u, -ay * .05))));
    r = norm(cross([0, 1, 0], f)); u = cross(f, r);
    const bank = .1 * Math.sin(t * .3) + (g.power === 'engines' ? .06 * Math.sin(t * 1.3) : 0);
    const cb = Math.cos(bank), sb = Math.sin(bank);
    const r2 = add(mul(r, cb), mul(u, sb)), u2 = add(mul(u, cb), mul(r, -sb));
    const focal = (g.h / 2) / Math.tan(g.fov * Math.PI / 360);
    return { pos, f, r: r2, u: u2, focal, enemyPos };
  }
  function toCam(p) { const c = g.cam, d = sub(p, c.pos); return [dot(d, c.r), dot(d, c.u), dot(d, c.f)]; }
  function project(cp) { if (cp[2] < 2) return null; const c = g.cam; return [g.w / 2 + cp[0] * c.focal / cp[2], g.h / 2 - cp[1] * c.focal / cp[2]]; }
  function screenRay(sx, sy) { const c = g.cam; return norm(add(mul(c.f, c.focal), add(mul(c.r, sx - g.w / 2), mul(c.u, g.h / 2 - sy)))); }

  // Per-frame ship pose and animated vertices.
  function poseShip() {
    const e = g.enemy;
    const toCamera = sub(g.cam.pos, g.cam.enemyPos);
    const facing = Math.atan2(toCamera[0], toCamera[2]);
    const sweep = Math.PI / 2 + 1.15 * Math.sin(g.t * .13 + 1);
    const want = e.kind === 'Alien' && e.telegraph > 0 ? .15 * Math.sin(g.t) : sweep;
    e.yawOffset = lerp(e.yawOffset, want, clamp(g.dt * 1.4, 0, 1));
    e.R = rot(facing + e.yawOffset, .14 * Math.sin(g.t * .27), .22 * Math.sin(g.t * .21));
    e.P = g.cam.enemyPos;
    for (const p of e.model.parts) {
      if (!p.anim) { p.cur = p.verts; p.Rp = null; continue; }
      const a = p.anim(g);
      p.Rp = a.R || null;
      p.cur = p.verts.map(v => {
        let d = sub(v, p.pivot);
        if (a.S) d = [d[0] * a.S[0], d[1] * a.S[1], d[2] * a.S[2]];
        if (a.R) d = apply(a.R, d);
        return add(p.pivot, d);
      });
    }
  }
  const localToWorld = p => add(g.enemy.P, apply(g.enemy.R, p));

  // ---------- Hit testing ----------
  function triHit(o, d, a, b, c) {
    const e1 = sub(b, a), e2 = sub(c, a), p = cross(d, e2), det = dot(e1, p);
    if (Math.abs(det) < 1e-9) return -1;
    const inv = 1 / det, s = sub(o, a), u = dot(s, p) * inv;
    if (u < 0 || u > 1) return -1;
    const q = cross(s, e1), v = dot(d, q) * inv;
    if (v < 0 || u + v > 1) return -1;
    const t = dot(e2, q) * inv;
    return t > 1e-3 ? t : -1;
  }
  function hidden(section) {
    const e = g.enemy;
    return e.kind === 'Pirate' && section?.startsWith('turret') && e.sections[section].struct <= 0;
  }
  function hullHit(o, d) {
    let best = null;
    for (const p of g.enemy.model.parts) for (const f of p.faces) {
      if (hidden(f.section)) continue;
      const v = f.idx.map(i => p.cur[i]);
      for (let k = 1; k < v.length - 1; k++) {
        const t = triHit(o, d, v[0], v[k], v[k + 1]);
        if (t > 0 && (!best || t < best.t)) best = { t, section: f.section, point: add(o, mul(d, t)) };
      }
    }
    return best;
  }
  function shieldHit(o, d) {
    const s = g.enemy.model.shield;
    if (!s) return null;
    const oo = [(o[0] - s.center[0]) / s.radii[0], (o[1] - s.center[1]) / s.radii[1], (o[2] - s.center[2]) / s.radii[2]];
    const dd = [d[0] / s.radii[0], d[1] / s.radii[1], d[2] / s.radii[2]];
    const a = dot(dd, dd), b = 2 * dot(oo, dd), c = dot(oo, oo) - 1, disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t <= 0) return null;
    const unit = add(oo, mul(dd, t));
    return { t, dir: norm(unit), point: add(o, mul(d, t)) };
  }
  function shieldStrengthAt(dir) {
    const e = g.enemy;
    let sum = 0, weight = 0;
    e.ico.verts.forEach((u, i) => { const w = Math.exp((dot(u, dir) - 1) / .03); sum += w * e.shieldStrength[i]; weight += w; });
    return weight ? sum / weight : 0;
  }
  function cast(origin, dirWorld) {
    const e = g.enemy;
    const o = applyT(e.R, sub(origin, e.P)), d = applyT(e.R, dirWorld);
    const hull = hullHit(o, d);
    const shield = shieldActive() ? shieldHit(o, d) : null;
    return { hull, shield: shield && (!hull || shield.t < hull.t) ? shield : null };
  }
  function shieldActive() { return g.enemy.kind === 'Pirate' && g.enemy.shieldStrength.some(s => s > BREACH); }

  // ---------- Damage ----------
  function typeMultiplier(type) {
    const s = g.enemy.stats;
    return type === s.weak ? 1.65 : type === s.resist ? .7 : 1;
  }
  function strike(origin, dirWorld, spec, amount, type) {
    if (g.ended) return 'miss';
    const e = g.enemy, hit = cast(origin, dirWorld);
    const scale = amount * typeMultiplier(type) * (spec.kind === 'missile' ? 1 : POWER[g.power].damage) * (g.player.damageMul || 1);
    if (hit.shield && shieldStrengthAt(hit.shield.dir) > BREACH) {
      damageShield(hit.shield.dir, scale * spec.shield);
      spark(localToWorld(hit.shield.point), [120, 220, 255], spec.kind === 'beam' ? 1 : 5);
      e.lastHit = g.t;
      return 'shield';
    }
    if (!hit.hull) return 'miss';
    e.lastHit = g.t;
    const world = localToWorld(hit.hull.point);
    if (e.kind === 'Pirate') hitRaider(hit.hull.section, scale, spec, world);
    else hitBioship(hit.hull.section, scale, spec, world);
    return 'hull';
  }
  function damageShield(dir, amount) {
    const e = g.enemy;
    e.ico.verts.forEach((u, i) => {
      const c = dot(u, dir);
      if (c < .3) return;
      const th = Math.acos(clamp(c, -1, 1));
      e.shieldStrength[i] = Math.max(0, e.shieldStrength[i] - amount * Math.exp(-th * th / (2 * SHIELD_SIGMA * SHIELD_SIGMA)));
    });
    e.shieldHits.push({ dir, t: g.t });
    if (e.shieldHits.length > 24) e.shieldHits.shift();
    if (shieldStrengthAt(dir) <= BREACH && !e.breachSaid) { e.breachSaid = g.t; say('Shield breached. Fire through the gap.'); Sound.tone(900, 300, .25, 'square', .08); }
    if (!shieldActive()) say('Target shield collapsed.');
  }
  function hitRaider(id, amount, spec, world) {
    const e = g.enemy;
    let s = e.sections[id];
    if (s.struct <= 0) { id = 'core'; s = e.sections.core; amount *= .5; }
    if (s.armor > 0) {
      const before = s.armor;
      s.armor = Math.max(0, s.armor - amount * spec.armor);
      const quarter = q => Math.ceil(q / s.maxArmor * 4);
      if (quarter(s.armor) < quarter(before)) chips(world, 4);
      spark(world, [255, 190, 120], spec.kind === 'beam' ? 1 : 6);
      if (s.armor <= 0) { say('Plating stripped · ' + SECTION_NAMES[id] + ' exposed.'); chips(world, 10); Sound.noise(.35, 600, .25); }
    } else {
      s.struct = Math.max(0, s.struct - amount * spec.struct * 1.5);
      spark(world, [255, 140, 60], spec.kind === 'beam' ? 2 : 10);
      if (s.struct <= 0) {
        explode(world, 1.3);
        const outcome = { bridge: 'Bridge destroyed.', core: 'Main hull breached.', engineL: 'Port engine destroyed · the raider is losing speed.',
          engineR: 'Starboard engine destroyed · the raider is losing speed.', turretD: 'Dorsal turret destroyed.', turretV: 'Ventral turret destroyed.',
          prow: 'Prow torn open.' }[id];
        say(outcome);
      }
    }
    if (e.sections.core.struct <= 0 || e.sections.bridge.struct <= 0) endGame('victory');
  }
  function hitBioship(id, amount, spec, world) {
    const e = g.enemy;
    let kind = 'carapace';
    if ((id === 'eyeL' || id === 'eyeR') && e.eyes[id].hp > 0 && e.eyes[id].lid > .5) kind = 'eye';
    else if ((id === 'gillL' || id === 'gillR') && e.gills[id].hp > 0 && e.gillsOpen > .5) kind = 'gill';
    else if (id === 'heart' && e.jaw > .55) kind = 'heart';
    if (kind === 'carapace') {
      e.integrity -= amount * spec.carapace;
      spark(world, [150, 200, 190], spec.kind === 'beam' ? 1 : 3);
      if (spec.kind !== 'beam' && g.t - (e.deflectSaid || -9) > 6) { e.deflectSaid = g.t; say('Carapace deflects most of it. Wait for a weak point.'); }
    } else {
      const d = amount * spec.weak;
      spark(world, kind === 'heart' ? [255, 90, 220] : [255, 210, 120], spec.kind === 'beam' ? 2 : 12);
      if (kind === 'heart') {
        e.integrity -= d * 1.5;
        if (spec.kind !== 'beam' || g.t - (e.heartSaid || -9) > 4) { e.heartSaid = g.t; say('Direct hit on the heart.'); }
        Sound.tone(200, 60, .3, 'sine', .25);
      } else {
        const organ = kind === 'eye' ? e.eyes[id] : e.gills[id];
        organ.hp = Math.max(0, organ.hp - d);
        e.integrity -= d * .6;
        if (kind === 'eye' && organ.hp > 0) organ.closedUntil = g.t + 1.6;
        if (organ.hp <= 0) {
          explode(world, .6);
          say(kind === 'eye' ? 'Eye destroyed · its aim is failing.' : 'Gill ruptured · the bioship is bleeding.');
        }
      }
    }
    if (e.integrity <= 0) endGame('victory');
  }

  // ---------- Effects ----------
  function spark(world, color, count) {
    for (let i = 0; i < count; i++) g.particles.push({ p: world, v: mul(norm([rand(-1, 1), rand(-1, 1), rand(-1, 1)]), rand(10, 50)),
      life: rand(.25, .6), age: 0, color, size: rand(1, 2.4) });
  }
  function chips(world, count) {
    for (let i = 0; i < count; i++) g.debris.push({ p: world, v: mul(norm([rand(-1, 1), rand(-1, 1), rand(-1, 1)]), rand(12, 38)),
      life: rand(1.2, 2.4), age: 0, spin: rand(-8, 8), size: rand(1.6, 3.6) });
  }
  function explode(world, scale) {
    for (let i = 0; i < 40 * scale; i++) g.particles.push({ p: world, v: mul(norm([rand(-1, 1), rand(-1, 1), rand(-1, 1)]), rand(10, 80) * scale),
      life: rand(.5, 1.3), age: 0, color: Math.random() < .5 ? [255, 160, 70] : [255, 230, 170], size: rand(2, 5) * scale });
    chips(world, 8 * scale);
    g.shake = Math.max(g.shake, 4 * scale);
    Sound.noise(.8 * scale, 180, .45);
  }

  // ---------- Player weapons ----------
  function muzzle(slot) { return [g.w * (slot ? .8 : .2), g.h * .97]; }
  function fireWeapons(dt) {
    const p = g.player, power = POWER[g.power];
    p.weapons.forEach((w, i) => {
      const firingThis = i === g.active && g.firing && !g.paused && !g.ended;
      const spec = w.spec;
      w.cooldown = Math.max(0, w.cooldown - dt);
      w.flash = Math.max(0, w.flash - dt * 4);
      let heating = false;
      if (w.overheated && w.heat <= 35) { w.overheated = false; if (i === g.active) say(spec.label + ' cooled. Weapons free.'); }
      if (spec.kind === 'beam' && firingThis && !w.overheated) {
        heating = true;
        w.heat += spec.heat * power.heatGain * dt;
        w.flash = 1;
        const result = strike(g.cam.pos, screenRay(...g.aim), spec, spec.dps * dt, w.type);
        g.beam = { from: muzzle(w.slot), to: g.aim, result };
      }
      if (spec.kind === 'rail') {
        if (firingThis && !w.overheated && w.cooldown <= 0) { w.charge = Math.min(1, w.charge + dt / (spec.charge * (g.power === 'weapons' ? .75 : 1))); heating = true; }
        else if (!firingThis && w.charge >= 1 && !w.overheated) {
          const result = strike(g.cam.pos, screenRay(...g.aim), spec, spec.damage, w.type);
          g.tracers.push({ from: muzzle(w.slot), to: g.aim.slice(), age: 0, life: .22, color: [170, 220, 255], width: 4, result });
          w.heat += spec.heat * power.heatGain; w.cooldown = .25; w.charge = 0; w.flash = 1; g.shake = Math.max(g.shake, 2.2);
          Sound.noise(.25, 2400, .35, .7); Sound.tone(160, 50, .3, 'square', .18);
        } else if (!firingThis) w.charge = 0;
      }
      if (spec.kind === 'ion' && firingThis && !w.overheated && w.cooldown <= 0) {
        const spread = spec.spread * g.h;
        for (let k = 0; k < spec.pellets; k++) {
          const target = [g.aim[0] + rand(-1, 1) * spread, g.aim[1] + rand(-1, 1) * spread];
          const result = strike(g.cam.pos, screenRay(...target), spec, spec.damage, w.type);
          g.tracers.push({ from: muzzle(w.slot), to: target, age: 0, life: .14, color: [150, 255, 210], width: 2, result });
        }
        w.heat += spec.heat * power.heatGain;
        w.cooldown = spec.interval * (g.power === 'weapons' ? .75 : 1);
        w.flash = 1;
        Sound.noise(.12, 3200, .2, 2); Sound.tone(1400, 500, .1, 'square', .05);
      }
      if(spec.kind==='missile'&&firingThis&&!w.overheated&&w.cooldown<=0&&g.lock>=LOCK_TIME&&g.missiles){
        launchTorpedo(w.slot);
        w.heat+=spec.heat*power.heatGain;
        w.cooldown=1.5;
        w.flash=1;
      }
      if (!heating) w.heat = Math.max(0, w.heat - spec.cool * power.cool * dt);
      if (w.heat >= 100 && !w.overheated) {
        w.heat = 100; w.overheated = true; w.charge = 0;
        if (i === g.active) { say(spec.label + ' overheated.'); Sound.tone(700, 200, .4, 'sawtooth', .1); }
      }
    });
  }
  function updateLock(dt) {
    const hit = cast(g.cam.pos, screenRay(...g.aim));
    const target = hit.hull || hit.shield;
    if (target && g.missiles && !g.ended) {
      const before = g.lock;
      g.lock = Math.min(LOCK_TIME, g.lock + dt);
      g.lockPoint = target.point;
      if (before < LOCK_TIME && g.lock >= LOCK_TIME) Sound.tone(1200, 1500, .12, 'sine', .1);
    } else g.lock = Math.max(0, g.lock - dt * 2);
  }
  function launchTorpedo(slot) {
    if (!g || g.paused || g.ended) return;
    if (!g.missiles) { say('Torpedo bay empty.'); return; }
    if (g.lock < LOCK_TIME || !g.lockPoint) { say('No lock. Hold the crosshair on the target.'); Sound.tone(300, 260, .12, 'square', .06); return; }
    g.missiles--;
    const side=slot===undefined?(g.missiles%2?1:-1):(slot===0?-1:1);
    const start = add(g.cam.pos, add(mul(g.cam.u, -14), mul(g.cam.r, side * 10)));
    g.torpedoes.push({ p: start, start, local: g.lockPoint, age: 0, dur: 1.25, side });
    g.lock = 0;
    say('Torpedo away.');
    Sound.noise(.6, 500, .3, .5);
    syncControls();
  }
  function updateTorpedoes(dt) {
    for (const m of g.torpedoes) {
      m.age += dt;
      const k = Math.min(1, m.age / m.dur);
      const target = localToWorld(m.local);
      const arc = add(mul(g.cam.r, m.side * 30 * Math.sin(k * Math.PI)), mul(g.cam.u, 18 * Math.sin(k * Math.PI)));
      const prev = m.p;
      m.p = add(add(mul(m.start, 1 - k), mul(target, k)), arc);
      g.particles.push({ p: prev, v: [0, 0, 0], life: .5, age: 0, color: [255, 200, 140], size: 1.6 });
      if (k >= 1) {
        m.done = true;
        const dir = norm(sub(target, g.cam.pos));
        const result = strike(g.cam.pos, dir, MISSILE, MISSILE.damage, 'Explosive');
        explode(target, result === 'shield' ? .5 : .9);
      }
    }
    g.torpedoes = g.torpedoes.filter(m => !m.done);
  }

  // ---------- Enemy behaviour ----------
  function updateEnemy(dt) {
    const e = g.enemy;
    if (e.kind === 'Pirate') {
      const regen = g.t - e.lastHit > 2.2;
      if (regen) e.shieldStrength = e.shieldStrength.map(s => Math.min(SHIELD_MAX, s + 5 * dt));
      if (regen && shieldActive()) e.breachSaid = 0;
      e.shieldHits = e.shieldHits.filter(h => g.t - h.t < .6);
    } else {
      for (const [id, eye] of Object.entries(e.eyes)) {
        const open = eye.hp > 0 && g.t > eye.closedUntil && !(g.t > eye.blinkAt && g.t < eye.blinkAt + .22);
        if (g.t > eye.blinkAt + .22) eye.blinkAt = g.t + rand(2.5, 6);
        eye.lid = lerp(eye.lid, open ? 1 : 0, clamp(dt * 14, 0, 1));
        if (eye.hp <= 0) eye.lid = .35;
      }
      e.gillTimer = Math.max(0, e.gillTimer - dt);
      e.gillsOpen = lerp(e.gillsOpen, e.gillTimer > 0 ? 1 : 0, clamp(dt * 6, 0, 1));
      const bleeding = Object.values(e.gills).filter(x => x.hp <= 0).length;
      if (bleeding && !g.ended) { e.integrity -= bleeding * 1.5 * dt; if (e.integrity <= 0) endGame('victory'); }
      const jawTarget = e.telegraph > 0 || e.afterFire > 0 ? 1 : 0;
      e.afterFire = Math.max(0, (e.afterFire || 0) - dt);
      e.jaw = lerp(e.jaw, jawTarget, clamp(dt * (jawTarget ? 2.4 : 4), 0, 1));
    }
    if (g.ended) return;
    e.timer -= dt;
    if (e.timer <= e.telegraphTime && !e.telegraph) {
      e.volley++;
      e.heavy = e.volley % 3 === 0;
      e.telegraph = 1;
      Sound.tone(e.heavy ? 180 : 260, e.heavy ? 420 : 380, e.telegraphTime, 'sawtooth', e.heavy ? .07 : .04);
      if (e.heavy) say(e.kind === 'Alien' ? 'Heavy strike · the jaws are opening wide.' : 'Heavy strike charging.');
    }
    if (e.timer <= 0) {
      e.telegraph = 0;
      e.timer = e.interval;
      enemyFire();
    }
  }
  function enemyFire() {
    const e = g.enemy;
    const damage = e.stats.damage + (e.heavy ? 6 : 0);
    let sources = [];
    if (e.kind === 'Pirate') sources = ['turretD', 'turretV'].filter(id => e.sections[id].struct > 0).map(id => e.model.muzzles[id]);
    else { sources = [e.model.muzzles.mouth]; e.afterFire = .6; e.gillTimer = 2.8; }
    if (!sources.length) return;
    const each = e.kind === 'Pirate' ? damage / 2 : damage;
    const blind = e.kind === 'Alien' ? Object.values(e.eyes).filter(x => x.hp <= 0).length * .18 : 0;
    const p = g.player;
    const weaponType=e.kind==='Pirate'?(e.heavy?'Missile':'Kinetic'):(e.heavy?'Energy':'Disruption');
    const evade = clamp(POWER[g.power].evade * p.evadeMul + (p.agility - .46) * .3 + blind, 0, .85);
    sources.forEach((local, i) => {
      const from = localToWorld(local);
      const evaded = Math.random() < evade;
      g.bolts.push({ from, age: -i * .12, dur: 1.05, dmg: each, heavy: e.heavy, evaded, weaponType,
        miss: evaded ? [rand(-1, 1) > 0 ? 1 : -1, rand(-.6, .6)] : [rand(-.08, .08), rand(-.08, .08)],
        color: e.kind === 'Alien' ? [255, 90, 220] : [255, 120, 60] });
    });
    Sound.noise(.3, e.kind === 'Alien' ? 300 : 900, .2, 1.2);
  }
  function updateBolts(dt) {
    for (const b of g.bolts) {
      b.age += dt;
      if (b.age < 0) continue;
      const k = b.age / b.dur;
      const target = add(g.cam.pos, add(mul(g.cam.r, b.miss[0] * 26), add(mul(g.cam.u, b.miss[1] * 20 - 4), mul(g.cam.f, 6))));
      b.p = add(mul(b.from, 1 - k), mul(target, k));
      if (k >= 1) {
        b.done = true;
        if (b.evaded) { Sound.noise(.25, 700, .15, 3); if (g.power === 'engines') say('Evaded.'); }
        else playerHit(b.dmg, b.heavy, b.from, b.weaponType);
      }
    }
    g.bolts = g.bolts.filter(b => !b.done);
  }
  function playerHit(amount, heavy, from, weaponType) {
    if (g.ended) return;
    const p = g.player;
    amount *= POWER[g.power].incoming;
    const reduction=p.countermeasures[weaponType]??0;
    amount *= 1-reduction;
    if(reduction)say(weaponType+' hit weakened by countermeasures.');
    const bow = add(mul(g.cam.f, Math.cos(g.shieldTurn)), mul(g.cam.r, Math.sin(g.shieldTurn)));
    const alignment = dot(norm(sub(from, g.cam.pos)), bow);
    const covered = globalThis.Frontier?.modules.shieldCovers(p.shieldArc, alignment);
    const absorbed = covered ? Math.min(p.shield, amount) : 0;
    if (!covered && p.shield > 0) say('Hit outside the forward shield.');
    p.shield -= absorbed;
    g.absorbed += absorbed;
    const through = amount - absorbed;
    p.hull = Math.max(0, p.hull - through);
    g.lastPlayerHit = g.t;
    if (through > 0 && p.sections) sectionHit(through);
    g.flash = Math.min(1, .35 + through / 12);
    g.shake = Math.max(g.shake, reducedMotion() ? 1 : heavy ? 9 : 5);
    if (g.power === 'weapons') g.glitch = .7;
    if (through > 0 && p.hull / p.hullMax < .6 && g.cracks.length < 3) {
      const x = rand(.15, .85) * g.w, y = rand(.1, .55) * g.h, lines = [];
      for (let i = 0; i < 4; i++) { let a = rand(0, TAU), px = x, py = y; const seg = [[px, py]]; for (let j = 0; j < 3; j++) { a += rand(-.5, .5); px += Math.cos(a) * rand(10, 26); py += Math.sin(a) * rand(10, 26); seg.push([px, py]); } lines.push(seg); }
      g.cracks.push(lines);
    }
    if (absorbed && !through) Sound.noise(.3, 1500, .25, 1.5); else Sound.noise(.45, 140, .5, .8);
    if (p.hull <= 0) endGame('defeat');
  }

  function sectionHit(amount) {
    const p = g.player, live = p.sections.filter(s => !s.broken);
    if (!live.length) return;
    let roll = Math.random() * live.reduce((sum, s) => sum + s.weight, 0), s = live[0];
    for (const item of live) { roll -= item.weight; if (roll <= 0) { s = item; break; } }
    s.dmg += amount;
    s.flash = g.t;
    if (s.dmg < s.max) return;
    s.broken = true;
    if (s.kind === 'engine') { p.evadeMul *= .5; say('Engine block breached. Evasion halved.'); }
    else if (s.kind === 'radial' && s.part === 'sponsons') { p.shieldMax = Math.max(0, p.shieldMax - 2); p.shield = Math.min(p.shield, p.shieldMax); say('Armor sponsons lost. Shield capacity down.'); }
    else if (s.kind === 'radial') { p.evadeMul *= .85; say(s.name + ' shot away. Agility down.'); }
    else if (s.kind === 'hardpoint' && s.part === 'emitter') { p.shieldMax = Math.max(0, p.shieldMax - 4); p.shield = Math.min(p.shield, p.shieldMax); say('Shield emitter destroyed.'); }
    else if (s.kind === 'bow') { g.glitch = 1; say('Bow breached. Sensors flickering.'); }
    else say(s.name + ' breached.');
  }
  // Top-down schematic of your own hull on the dashboard, tinted by section damage.
  function drawSchematic(ctx, x, y, w, h) {
    const p = g.player;
    if (!p.model) return;
    const b = p.model.bounds;
    const scale = Math.min(w / (b.max[2] - b.min[2] + 4), h / (b.max[0] - b.min[0] + 4));
    const cam = { pos: [0, 300, (b.min[2] + b.max[2]) / 2], f: [0, -1, 0], r: [0, 0, 1], u: [-1, 0, 0], ortho: scale, cx: x + w / 2, cy: y + h / 2 };
    const damage = {};
    for (const s of p.sections) damage[s.id] = s.broken ? 1 : Math.min(.85, s.dmg / s.max) + (g.t - (s.flash ?? -9) < .25 ? .3 : 0);
    ShipMesh.render(ctx, p.model, cam, p.paint, { damage, static: true, decals: false, plume: .25, t: g.t });
    const broken = p.sections.filter(s => s.broken).length;
    ctx.font = '600 10px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = '#7d8899'; ctx.fillText('HULL SECTIONS', x, y - 4);
    if (broken) { ctx.fillStyle = '#ff8a70'; ctx.textAlign = 'right'; ctx.fillText(broken + ' BREACHED', x + w, y - 4); ctx.textAlign = 'left'; }
  }

  // ---------- Endings ----------
  function endGame(outcome) {
    if (g.ended) return;
    g.ended = outcome; g.ending = 0; g.firing = false; g.spooling = false; g.paused = false;
    g.dom.root.classList.add('cc-ended');
    g.dom.panel.hidden = true;
    if (outcome === 'victory') {
      const e = g.enemy;
      say(e.kind === 'Alien' ? 'The bioship is dying.' : 'The raider is breaking apart.');
      const centers = Object.values(e.centers);
      for (let i = 0; i < 6; i++) setTimeout(() => g && explode(localToWorld(centers[i % centers.length]), 1.1 + i * .15), i * 320);
    }
    if (outcome === 'defeat') { say('Hull failure. Emergency disengagement.'); Sound.tone(400, 80, 1.2, 'sawtooth', .2); }
    if (outcome === 'retreat') { say('Jump drive engaged.'); Sound.tone(80, 900, .8, 'sawtooth', .15); }
  }
  function showResult() {
    const p = g.player, practice = g.options.practice;
    const text = {
      victory: [practice ? 'Exercise won' : 'Patrol defeated', (practice ? 'Simulated kill.' : 'Salvage will be loaded when you return to the console.') +
        ' Hull ' + Math.ceil(p.hull) + '/' + p.hullMax + '.'],
      defeat: [practice ? 'Exercise lost' : 'Emergency disengagement', practice ? 'Your ship would have been disabled.' :
        'The Pathfinder escaped with 1 hull. Land at homebase for repairs.'],
      retreat: [practice ? 'Exercise ended' : 'Disengaged', 'The patrol remains in the system. Hull ' + Math.ceil(Math.max(1, p.hull)) + '/' + p.hullMax + '.'],
    }[g.ended];
    const breached = (p.sections || []).filter(s => s.broken).map(s => s.name.toLowerCase());
    if (breached.length) text[1] += ' Breached in the fight: ' + breached.join(', ') + '.';
    const panel = g.dom.panel;
    panel.innerHTML = '<h2>' + text[0] + '</h2><p>' + text[1] + '</p><div class="actions"><button type="button" data-cc="finish" class="primary">Return to console</button></div>';
    panel.hidden = false;
    panel.querySelector('button').focus();
  }
  function finish() {
    if (!g) return;
    const result = { outcome: g.ended || 'retreat', hull: Math.max(1, Math.ceil(g.player.hull)), absorbed: Math.round(g.absorbed) };
    const callback = g.options.onEnd;
    close();
    callback?.(result);
  }
  function close() {
    if (!g) return;
    cancelAnimationFrame(g.frame);
    removeEventListener('resize', g.onResize);
    removeEventListener('keydown', g.onKey);
    document.removeEventListener('visibilitychange', g.onVisibility);
    g.dom.root.remove();
    Sound.stop();
    g = null;
  }

  // ---------- Main loop ----------
  function loop(now) {
    if (!g) return;
    const dt = Math.min(.05, (now - g.last) / 1000);
    g.last = now;
    g.dt = g.paused ? 0 : dt;
    if (!g.paused) step(dt);
    draw();
    g.frame = requestAnimationFrame(loop);
  }
  function step(dt) {
    g.t += dt;
    const power = POWER[g.power];
    g.fov = lerp(g.fov, power.fov, clamp(dt * 3, 0, 1));
    g.theta += .085 * power.rail * dt;
    g.cam = camera();
    // The cockpit tracks the target while engine maneuvers and retreat turn the bow away.
    const bankAway = g.spooling ? Math.PI : g.power === 'engines' ? 78 * Math.PI / 180 : 0;
    g.shieldTurn = lerp(g.shieldTurn ?? 0, bankAway, Math.min(1, dt * 3));
    poseShip();
    updateEnemy(dt);
    fireWeapons(dt);
    if (!g.ended) updateLock(dt);
    updateTorpedoes(dt);
    updateBolts(dt);
    const p = g.player;
    if (p.shieldMax && g.t - g.lastPlayerHit > 1.5) p.shield = Math.min(p.shieldMax, p.shield + p.recharge * power.recharge * dt);
    if (g.spooling && !g.ended) {
      g.spool += dt / 3;
      if (g.spool >= 1) endGame('retreat');
    }
    for (const list of [g.particles, g.debris, g.tracers]) for (const q of list) { q.age += dt; if (q.v) q.p = add(q.p, mul(q.v, dt)); }
    g.particles = g.particles.filter(q => q.age < q.life);
    g.debris = g.debris.filter(q => q.age < q.life);
    g.tracers = g.tracers.filter(q => q.age < q.life);
    g.flash = Math.max(0, g.flash - dt * 2.2);
    g.glitch = Math.max(0, g.glitch - dt);
    g.shake = Math.max(0, g.shake - dt * 14);
    if (g.ended) {
      g.ending += dt / (g.ended === 'victory' ? 2.6 : 1.4);
      if (g.ended === 'victory') g.fade = clamp((g.ending - .45) * 2, 0, 1);
      if (g.ending >= 1 && g.dom.panel.hidden) showResult();
    }
    const w = g.player.weapons[g.active];
    Sound.levels(g.power === 'weapons' ? .11 : g.power === 'engines' ? .08 : .05,
      w.spec.kind === 'beam' && g.firing && !w.overheated && !g.ended ? (g.power === 'weapons' ? .2 : .13) : 0, 170 + w.heat * 1.4);
  }

  // ---------- Rendering ----------
  function draw() {
    const ctx = g.dom.ctx, w = g.w, h = g.h;
    if (!g.cam) { g.cam = camera(); poseShip(); }
    ctx.save();
    const shake = g.shake;
    if (shake) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    drawSpace(ctx, w, h);
    drawShip(ctx);
    drawEffects(ctx);
    ctx.restore();
    drawCockpit(ctx, w, h);
  }
  function dirToScreen(d) {
    const c = g.cam, z = dot(d, c.f);
    if (z <= .05) return null;
    return [g.w / 2 + dot(d, c.r) * c.focal / z, g.h / 2 - dot(d, c.u) * c.focal / z, z];
  }
  function drawSpace(ctx, w, h) {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#04060d'); sky.addColorStop(1, '#0b1322');
    ctx.fillStyle = sky; ctx.fillRect(-20, -20, w + 40, h + 40);
    ctx.globalCompositeOperation = 'lighter';
    for (const n of g.nebulae) {
      const s = dirToScreen(n.d);
      if (!s) continue;
      const r = n.r * g.cam.focal;
      const grad = ctx.createRadialGradient(s[0], s[1], 0, s[0], s[1], r);
      grad.addColorStop(0, rgba(n.c, 1, .32)); grad.addColorStop(1, rgba(n.c, 1, 0));
      ctx.fillStyle = grad; ctx.fillRect(s[0] - r, s[1] - r, r * 2, r * 2);
    }
    const sun = dirToScreen(g.sun);
    if (sun) {
      const grad = ctx.createRadialGradient(sun[0], sun[1], 0, sun[0], sun[1], g.cam.focal * .5);
      grad.addColorStop(0, 'rgba(255,240,215,.95)'); grad.addColorStop(.05, 'rgba(255,214,170,.5)'); grad.addColorStop(1, 'rgba(255,170,110,0)');
      ctx.fillStyle = grad; ctx.fillRect(sun[0] - g.cam.focal * .5, sun[1] - g.cam.focal * .5, g.cam.focal, g.cam.focal);
    }
    const streak = g.power === 'engines' && !reducedMotion() ? clamp((g.fov - 64) / 16, 0, 1) : 0;
    for (const s of g.stars) {
      const p = dirToScreen(s.d);
      if (!p || p[0] < -5 || p[1] < -5 || p[0] > w + 5 || p[1] > h + 5) continue;
      const a = .35 + .65 * s.m;
      if (streak) {
        const dx = p[0] - w / 2, dy = p[1] - h / 2;
        ctx.strokeStyle = 'rgba(200,225,255,' + a * .8 + ')'; ctx.lineWidth = 1 + s.m;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + dx * .12 * streak, p[1] + dy * .12 * streak); ctx.stroke();
      } else { ctx.fillStyle = 'rgba(210,228,255,' + a + ')'; const z = .8 + s.m * 1.8; ctx.fillRect(p[0], p[1], z, z); }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function faceStyle(f) {
    const e = g.enemy;
    const pulse = .5 + .5 * Math.sin(g.t * 6);
    if (e.kind === 'Pirate') {
      const s = e.sections[f.section];
      if (f.glow) return s.struct > 0 ? { color: hex(f.glow), emissive: .7 + .3 * pulse } : { color: [30, 24, 24] };
      if (s.struct <= 0) return { color: mix([40, 33, 30], [255, 110, 40], .25 * pulse), edge: 'rgba(255,120,50,.5)' };
      if (s.armor <= 0) return { color: mix(f.color, [255, 120, 40], .35 + .25 * pulse), emissive: .3, edge: 'rgba(255,150,70,.85)' };
      return { color: mix(f.color, [50, 42, 38], (1 - s.armor / s.maxArmor) * .55) };
    }
    if (f.section === 'eyeL' || f.section === 'eyeR') {
      const eye = e.eyes[f.section];
      if (eye.hp <= 0) return { color: [70, 18, 18] };
      return eye.lid > .5 ? { color: hex('#ffd166'), emissive: .75 + .25 * pulse } : { color: [42, 58, 60] };
    }
    if (f.section === 'gillL' || f.section === 'gillR') {
      if (e.gills[f.section].hp <= 0) return { color: [90, 20, 30], emissive: .2 };
      return e.gillsOpen > .5 ? { color: hex('#ff5f87'), emissive: .6 + .4 * pulse } : { color: [36, 52, 58] };
    }
    if (f.section === 'heart') return { color: hex('#ff4fd8'), emissive: .35 + .65 * e.jaw };
    const hurt = 1 - clamp(e.integrity / e.maxIntegrity, 0, 1);
    return { color: mix(f.color, [80, 30, 40], hurt * .4) };
  }
  function drawShip(ctx) {
    const e = g.enemy, cam = g.cam;
    const items = [];
    for (const p of e.model.parts) {
      const world = p.cur.map(v => localToWorld(v));
      const camPts = world.map(toCam);
      for (const f of p.faces) {
        if (hidden(f.section)) continue;
        const n = apply(e.R, p.Rp ? apply(p.Rp, f.n) : f.n);
        const center = centroid(f.idx.map(i => world[i]));
        if (dot(n, sub(center, cam.pos)) >= 0) continue;
        const pts = [];
        let ok = true;
        for (const i of f.idx) { const s = project(camPts[i]); if (!s) { ok = false; break; } pts.push(s); }
        if (!ok) continue;
        items.push({ z: dot(sub(center, cam.pos), cam.f), pts, n, f });
      }
    }
    // Shield back faces render behind the hull.
    const shieldFront = [];
    if (e.kind === 'Pirate' && !g.fade) {
      const s = e.model.shield;
      const world = e.ico.verts.map(u => localToWorld([s.center[0] + u[0] * s.radii[0], s.center[1] + u[1] * s.radii[1], s.center[2] + u[2] * s.radii[2]]));
      for (const tri of e.ico.faces) {
        const dirLocal = norm(add(add(e.ico.verts[tri[0]], e.ico.verts[tri[1]]), e.ico.verts[tri[2]]));
        const strength = (e.shieldStrength[tri[0]] + e.shieldStrength[tri[1]] + e.shieldStrength[tri[2]]) / 3;
        const center = centroid(tri.map(i => world[i]));
        const n = apply(e.R, dirLocal);
        const pts = tri.map(i => project(toCam(world[i])));
        if (pts.some(x => !x)) continue;
        let ripple = 0;
        for (const hit of e.shieldHits) {
          const c = dot(hit.dir, dirLocal);
          if (c > .55) ripple += (1 - (g.t - hit.t) / .6) * (c - .55) / .45;
        }
        const entry = { z: dot(sub(center, cam.pos), cam.f), pts, strength, ripple, shield: true };
        if (dot(n, sub(center, cam.pos)) < 0) shieldFront.push(entry); else items.push(entry);
      }
    }
    items.sort((a, b) => b.z - a.z);
    ctx.globalAlpha = 1 - g.fade;
    for (const it of items) {
      if (it.shield) { drawShieldFace(ctx, it, .45); continue; }
      const style = faceStyle(it.f);
      const light = .2 + .75 * Math.max(0, dot(it.n, g.sun)) + .15 * Math.max(0, -dot(it.n, cam.f));
      const k = style.emissive ? Math.max(light, style.emissive * 1.15) : light;
      ctx.beginPath();
      it.pts.forEach((pt, i) => i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1]));
      ctx.closePath();
      ctx.fillStyle = rgba(style.color, k);
      ctx.fill();
      ctx.strokeStyle = style.edge || rgba(style.color, k * .7, .9);
      ctx.lineWidth = style.edge ? 1.4 : .6;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    drawGlows(ctx);
    for (const it of shieldFront.sort((a, b) => b.z - a.z)) drawShieldFace(ctx, it, 1);
  }
  function drawShieldFace(ctx, it, scale) {
    const ratio = it.strength / SHIELD_MAX;
    ctx.beginPath();
    it.pts.forEach((pt, i) => i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1]));
    ctx.closePath();
    if (ratio * SHIELD_MAX <= BREACH) {
      ctx.strokeStyle = 'rgba(255,170,90,' + (.35 * scale + it.ripple * .4) + ')'; ctx.lineWidth = 1.2; ctx.stroke();
      return;
    }
    const shimmer = .03 + .025 * Math.sin(g.t * 3 + it.pts[0][0] * .05);
    ctx.fillStyle = 'rgba(' + Math.round(lerp(255, 110, ratio)) + ',' + Math.round(lerp(170, 210, ratio)) + ',255,' +
      clamp((shimmer + .09 * ratio + it.ripple * .45) * scale, 0, .8) + ')';
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,220,255,' + clamp((.05 + .12 * ratio + it.ripple * .5) * scale, 0, .9) + ')';
    ctx.lineWidth = .6; ctx.stroke();
  }
  function glowAt(ctx, world, radius, color, alpha) {
    const c = toCam(world), s = project(c);
    if (!s) return;
    const r = radius * g.cam.focal / c[2];
    const grad = ctx.createRadialGradient(s[0], s[1], 0, s[0], s[1], r);
    grad.addColorStop(0, rgba(color, 1, alpha)); grad.addColorStop(.35, rgba(color, 1, alpha * .45)); grad.addColorStop(1, rgba(color, 1, 0));
    ctx.fillStyle = grad; ctx.fillRect(s[0] - r, s[1] - r, r * 2, r * 2);
  }
  function drawGlows(ctx) {
    const e = g.enemy;
    if (g.fade >= 1) return;
    ctx.globalCompositeOperation = 'lighter';
    const fade = 1 - g.fade;
    if (e.kind === 'Pirate') {
      const exhaust = apply(e.R, [0, 0, -1]);
      for (const [id, n] of Object.entries(e.model.nozzles)) {
        if (e.sections[id].struct <= 0) continue;
        const world = localToWorld(n), facing = dot(exhaust, norm(sub(g.cam.pos, world)));
        if (facing > -.15) glowAt(ctx, world, (10 + 6 * Math.max(0, facing)) + 2 * Math.sin(g.t * 20), [255, 150, 80], .85 * fade * clamp(facing + .15, 0, 1));
      }
      if (e.telegraph) {
        const k = 1 - Math.max(0, e.timer) / e.telegraphTime;
        for (const id of ['turretD', 'turretV']) if (e.sections[id].struct > 0) glowAt(ctx, localToWorld(e.model.muzzles[id]), (e.heavy ? 14 : 8) * k + 2, e.heavy ? [255, 60, 40] : [255, 160, 60], .9 * fade);
      }
    } else {
      if (e.jaw > .05) glowAt(ctx, localToWorld([0, 0, 40]), 26 * e.jaw, [255, 80, 220], .7 * e.jaw * fade);
      for (const [id, eye] of Object.entries(e.eyes)) if (eye.hp > 0 && eye.lid > .5) glowAt(ctx, localToWorld([(id === 'eyeL' ? -1 : 1) * 16, 11, 29]), 9, [255, 210, 100], .45 * fade);
      if (e.gillsOpen > .3) for (const side of [-1, 1]) glowAt(ctx, localToWorld([side * 27, 0, -4]), 16, [255, 90, 130], .35 * e.gillsOpen * fade);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function drawEffects(ctx) {
    ctx.globalCompositeOperation = 'lighter';
    for (const q of g.particles) {
      const c = toCam(q.p), s = project(c);
      if (!s) continue;
      const a = 1 - q.age / q.life, r = Math.max(.8, q.size * 90 / c[2] * (1 + a));
      ctx.fillStyle = rgba(q.color, 1, a);
      ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const q of g.debris) {
      const c = toCam(q.p), s = project(c);
      if (!s) continue;
      const r = q.size * 120 / c[2], a = q.age * q.spin;
      ctx.fillStyle = 'rgba(120,104,90,' + (1 - q.age / q.life) + ')';
      ctx.beginPath();
      for (let i = 0; i < 3; i++) ctx.lineTo(s[0] + Math.cos(a + i * 2.2) * r, s[1] + Math.sin(a + i * 2.2) * r * .6);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const b of g.bolts) {
      if (b.age < 0 || !b.p) continue;
      const c = toCam(b.p), s = project(c);
      if (!s) continue;
      const tail = project(toCam(add(b.p, mul(norm(sub(b.from, b.p)), 18))));
      const r = clamp((b.heavy ? 7 : 4.5) * 120 / c[2], 2, 140);
      if (tail) { ctx.strokeStyle = rgba(b.color, 1, .5); ctx.lineWidth = r * .8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(tail[0], tail[1]); ctx.lineTo(s[0], s[1]); ctx.stroke(); }
      const grad = ctx.createRadialGradient(s[0], s[1], 0, s[0], s[1], r * 2);
      grad.addColorStop(0, 'rgba(255,255,240,1)'); grad.addColorStop(.3, rgba(b.color, 1, .9)); grad.addColorStop(1, rgba(b.color, 1, 0));
      ctx.fillStyle = grad; ctx.fillRect(s[0] - r * 2, s[1] - r * 2, r * 4, r * 4);
    }
    for (const m of g.torpedoes) {
      const c = toCam(m.p), s = project(c);
      if (!s) continue;
      const r = clamp(300 / c[2], 2, 20);
      const grad = ctx.createRadialGradient(s[0], s[1], 0, s[0], s[1], r * 2);
      grad.addColorStop(0, 'rgba(255,255,230,1)'); grad.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = grad; ctx.fillRect(s[0] - r * 2, s[1] - r * 2, r * 4, r * 4);
    }
    for (const t of g.tracers) {
      const a = 1 - t.age / t.life;
      ctx.strokeStyle = rgba(t.color, 1, a); ctx.lineWidth = t.width * a + .5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(...t.from); ctx.lineTo(...t.to); ctx.stroke();
    }
    if (g.beam) {
      const { from, to, result } = g.beam;
      const jitter = rand(-1.5, 1.5);
      for (const [width, color] of [[9, 'rgba(255,80,60,.25)'], [4, 'rgba(255,140,110,.7)'], [1.6, 'rgba(255,240,230,.95)']]) {
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(to[0] + jitter, to[1] + jitter); ctx.stroke();
      }
      if (result !== 'miss') {
        const grad = ctx.createRadialGradient(to[0], to[1], 0, to[0], to[1], 18);
        grad.addColorStop(0, result === 'shield' ? 'rgba(160,220,255,.9)' : 'rgba(255,200,140,.9)'); grad.addColorStop(1, 'rgba(255,120,60,0)');
        ctx.fillStyle = grad; ctx.fillRect(to[0] - 18, to[1] - 18, 36, 36);
      }
      g.beam = null;
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawCockpit(ctx, w, h) {
    const p = g.player, wpn = p.weapons[g.active];
    // Glass effects first so the frame sits on top.
    if (g.flash) { ctx.fillStyle = 'rgba(255,90,60,' + g.flash * .35 + ')'; ctx.fillRect(0, 0, w, h); }
    if (g.glitch) {
      for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(160,220,255,' + g.glitch * rand(.05, .2) + ')'; ctx.fillRect(0, rand(0, h), w, rand(2, 14)); }
    }
    if (g.ended === 'retreat') { ctx.fillStyle = 'rgba(220,235,255,' + clamp(g.ending, 0, 1) + ')'; ctx.fillRect(0, 0, w, h); }
    if (g.ended === 'defeat') { ctx.fillStyle = 'rgba(40,0,0,' + clamp(g.ending * .7, 0, .7) + ')'; ctx.fillRect(0, 0, w, h); }
    ctx.strokeStyle = 'rgba(220,235,255,.38)'; ctx.lineWidth = 1;
    for (const crack of g.cracks) for (const seg of crack) { ctx.beginPath(); seg.forEach((pt, i) => i ? ctx.lineTo(...pt) : ctx.moveTo(...pt)); ctx.stroke(); }
    // Canopy frame.
    const frame = '#0c0f15', edge = '#2a313d';
    ctx.fillStyle = frame; ctx.strokeStyle = edge; ctx.lineWidth = 2;
    const poly = pts => { ctx.beginPath(); pts.forEach((pt, i) => i ? ctx.lineTo(...pt) : ctx.moveTo(...pt)); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    poly([[0, 0], [w, 0], [w, h * .045], [w * .62, h * .07], [w * .38, h * .07], [0, h * .045]]);
    poly([[0, 0], [w * .06, 0], [w * .17, h * .78], [w * .11, h * .82], [0, h * .82]]);
    poly([[w, 0], [w * .94, 0], [w * .83, h * .78], [w * .89, h * .82], [w, h * .82]]);
    // Gun barrels.
    for (const weapon of p.weapons) {
      const [mx, my] = muzzle(weapon.slot), side = weapon.slot ? 1 : -1;
      const heat = weapon.heat / 100;
      ctx.fillStyle = rgba(mix([42, 46, 56], [255, 110, 40], heat * .8), 1);
      ctx.strokeStyle = '#4a5260';
      poly([[mx - 22 * side, h], [mx - 8 * side, my - h * .06], [mx + 10 * side, my - h * .06], [mx + 34 * side, h]]);
      if (weapon.flash) { ctx.globalCompositeOperation = 'lighter'; glow2d(ctx, mx, my - h * .06, 30 * weapon.flash, weapon.spec.kind === 'ion' ? [150, 255, 210] : weapon.spec.kind === 'rail' ? [170, 220, 255] : [255, 120, 90]); ctx.globalCompositeOperation = 'source-over'; }
    }
    // Dashboard.
    const top = h * .8;
    const dash = ctx.createLinearGradient(0, top, 0, h);
    dash.addColorStop(0, '#1a1f29'); dash.addColorStop(1, '#090b10');
    ctx.fillStyle = dash;
    ctx.beginPath(); ctx.moveTo(0, h * .84); ctx.lineTo(w * .2, top); ctx.lineTo(w * .8, top); ctx.lineTo(w, h * .84); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#38414f'; ctx.stroke();
    const flicker = g.glitch ? (Math.random() < .5 ? .4 : 1) : 1;
    ctx.globalAlpha = flicker;
    const gx = w * .23, gw = w * .18, gy = top + h * .035;
    segments(ctx, gx, gy, gw, 10, p.hull / p.hullMax, p.hull / p.hullMax < .35 ? [255, 90, 70] : [255, 190, 110], 'HULL');
    if (p.shieldMax) {
      const exposed = p.shieldArc < 360 && (g.shieldTurn ?? 0) > p.shieldArc * Math.PI / 360;
      segments(ctx, gx, gy + h * .05, gw, 10, p.shield / p.shieldMax, exposed?[238,178,106]:[110,210,255],
        exposed?'FORE SHIELD · EXPOSED':p.shieldArc<360?'FORE SHIELD':'FULL SHIELD');
    }
    // Power routing triangle.
    const cx = w / 2, cy = top + h * .085, r = Math.min(h * .055, 40);
    const corners = { weapons: [cx, cy - r], shields: [cx - r * .9, cy + r * .55], engines: [cx + r * .9, cy + r * .55] };
    ctx.strokeStyle = '#4a5566'; ctx.lineWidth = 1.5;
    ctx.beginPath(); Object.values(corners).forEach((pt, i) => i ? ctx.lineTo(...pt) : ctx.moveTo(...pt)); ctx.closePath(); ctx.stroke();
    ctx.font = '600 10px system-ui, sans-serif'; ctx.textAlign = 'center';
    for (const [mode, pt] of Object.entries(corners)) {
      const on = g.power === mode;
      ctx.fillStyle = on ? '#ffd27a' : '#3b4452';
      ctx.beginPath(); ctx.arc(pt[0], pt[1], on ? 6 : 4, 0, TAU); ctx.fill();
      ctx.fillStyle = on ? '#ffe2a8' : '#7d8899';
      ctx.fillText(mode[0].toUpperCase(), pt[0], pt[1] + (mode === 'weapons' ? -10 : 18));
    }
    const dotPos = corners[g.power] || [cx, cy + r * .12];
    ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(dotPos[0], dotPos[1], 2.5, 0, TAU); ctx.fill();
    // Weapons panel.
    const wx = w * .6, wy = top + h * .045;
    ctx.textAlign = 'left'; ctx.font = '600 12px system-ui, sans-serif';
    p.weapons.forEach((weapon, i) => {
      ctx.fillStyle = i === g.active ? (weapon.overheated ? '#ff7a5c' : '#ffe2a8') : '#6f7a8a';
      ctx.fillText((i === g.active ? '▶ ' : '  ') + weapon.spec.label, wx, wy + i * 16);
    });
    ctx.fillStyle = '#9aa6b8';
    ctx.fillText('TORPEDO ' + '◆'.repeat(g.missiles) + '◇'.repeat(Math.max(0, p.missiles - g.missiles)), wx, wy + p.weapons.length * 16 + 4);
    if (g.spooling) segments(ctx, wx, wy + p.weapons.length * 16 + 18, w * .16, 8, g.spool, [180, 210, 255], 'JUMP');
    if (g.enemy.telegraph && !g.ended && Math.sin(g.t * 18) > 0) {
      ctx.fillStyle = g.enemy.heavy ? '#ff5a4a' : '#ffae5c';
      ctx.beginPath(); ctx.arc(w * .2 + 14, top + h * .155, 5, 0, TAU); ctx.fill();
      ctx.fillText(g.enemy.heavy ? 'HEAVY STRIKE' : 'INCOMING', w * .2 + 26, top + h * .16);
    }
    if (w > 560) drawSchematic(ctx, w * .79, top + h * .045, w * .15, h * .12);
    ctx.globalAlpha = 1;
    drawCrosshair(ctx, wpn);
    // Messages and hints.
    ctx.textAlign = 'center'; ctx.font = '600 14px system-ui, sans-serif';
    g.messages.forEach((m, i) => {
      const age = g.t - m.t;
      if (age > 4) return;
      ctx.fillStyle = 'rgba(230,238,250,' + clamp(1 - (age - 3), 0, 1) * (1 - i * .3) + ')';
      ctx.fillText(m.text, w / 2, h * .12 + i * 20);
    });
    if (g.t < g.hintUntil) {
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(200,215,235,' + clamp(g.hintUntil - g.t, 0, 1) + ')';
      ctx.fillText('Aim with the pointer · hold to fire' + (wpn.spec.kind === 'rail' ? ' (release to shoot)' : '') +
        ' · 1 2 3 route power · Space torpedo · R disengage', w / 2, h * .74);
    }
  }
  function glow2d(ctx, x, y, r, color) {
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, rgba(color, 1, .9)); grad.addColorStop(1, rgba(color, 1, 0));
    ctx.fillStyle = grad; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function segments(ctx, x, y, width, count, value, color, label) {
    ctx.font = '600 10px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = '#7d8899'; ctx.fillText(label, x, y - 4);
    const gap = 3, seg = (width - gap * (count - 1)) / count;
    for (let i = 0; i < count; i++) {
      const fill = clamp(value * count - i, 0, 1);
      ctx.fillStyle = fill > 0 ? rgba(color, .45 + .55 * fill) : '#232a35';
      ctx.fillRect(x + i * (seg + gap), y, seg, 9);
    }
  }
  function drawCrosshair(ctx, wpn) {
    if (g.ended) return;
    const [x, y] = g.aim, r = 18;
    const heat = wpn.heat / 100;
    const heatColor = wpn.overheated ? (Math.sin(g.t * 20) > 0 ? '#ff4a3a' : '#7a2018') : rgba(mix([120, 220, 255], [255, 90, 50], heat), 1);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(200,230,255,.35)';
    ctx.beginPath(); ctx.arc(x, y, r, Math.PI * .75, Math.PI * 2.25); ctx.stroke();
    ctx.strokeStyle = heatColor; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r, Math.PI * .75, Math.PI * (.75 + 1.5 * heat)); ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = wpn.overheated ? '#ff6a50' : 'rgba(230,245,255,.9)';
    const gap = wpn.overheated ? 9 : 5;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.beginPath(); ctx.moveTo(x + dx * gap, y + dy * gap); ctx.lineTo(x + dx * (gap + 7), y + dy * (gap + 7)); ctx.stroke();
    }
    if (wpn.spec.kind === 'rail' && wpn.charge > 0) {
      ctx.strokeStyle = wpn.charge >= 1 ? '#ffffff' : '#a8d8ff'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, r - 6, -Math.PI / 2, -Math.PI / 2 + TAU * wpn.charge); ctx.stroke();
    }
    if (wpn.spec.kind === 'ion') {
      ctx.strokeStyle = 'rgba(150,255,210,.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, wpn.spec.spread * g.h * 1.2, 0, TAU); ctx.stroke();
    }
    if (g.lock > 0 && g.missiles) {
      const k = g.lock / LOCK_TIME, s = 40 - 16 * k;
      ctx.strokeStyle = k >= 1 ? '#ffd27a' : 'rgba(255,210,122,' + (.3 + .5 * k) + ')'; ctx.lineWidth = k >= 1 ? 2.5 : 1.5;
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath(); ctx.moveTo(x + dx * s, y + dy * (s - 8)); ctx.lineTo(x + dx * s, y + dy * s); ctx.lineTo(x + dx * (s - 8), y + dy * s); ctx.stroke();
      }
      if (k >= 1) { ctx.font = '700 10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd27a'; ctx.fillText('LOCK', x, y + s + 14); }
    }
  }

  return { open, close, get active() { return Boolean(g); } };
})();
