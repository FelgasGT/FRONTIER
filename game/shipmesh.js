'use strict';
// Procedural 3D ship models built from hull assemblies, plus a hangar viewer, isometric and thumbnail renderers.
// Ship space: x is starboard, y is up, z is forward (the bow points to +z).
const ShipMesh = (() => {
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
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const rgba = (c, k = 1, a = 1) => 'rgba(' + Math.round(clamp(c[0] * k, 0, 255)) + ',' + Math.round(clamp(c[1] * k, 0, 255)) + ',' +
    Math.round(clamp(c[2] * k, 0, 255)) + ',' + a + ')';
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PROFILE = {
    rect: [[-1, 1], [1, 1], [1, -1], [-1, -1]],
    oct: [[-.55, 1], [.55, 1], [1, .45], [1, -.45], [.55, -1], [-.55, -1], [-1, -.45], [-1, .45]],
    hex: [[-.5, 1], [.5, 1], [1, 0], [.5, -1], [-.5, -1], [-1, 0]],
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
  function hashNoise(x, y, z) {
    const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    return s - Math.floor(s);
  }

  // ---------- Mesh builder ----------
  function mesh() { return { verts: [], faces: [] }; }
  function face(m, pts, props, ref) {
    let n = newell(pts);
    if (len(n) < 1e-7) return;
    if (ref && dot(n, sub(centroid(pts), ref)) < 0) { pts = pts.slice().reverse(); n = mul(n, -1); }
    m.faces.push({ pts, n: norm(n), c: centroid(pts), role: props.role || 'primary', section: props.section, glow: props.glow || null, tint: props.tint || null });
  }
  function loft(m, rings, prof, props, caps = true) {
    const pick = k => typeof props === 'function' ? props(k) : props;
    const ringPts = rings.map(r => prof.map(([a, b]) => [(r.x || 0) + a * r.w, (r.y || 0) + b * r.h, r.z]));
    const center = r => [r.x || 0, r.y || 0, r.z];
    for (let k = 0; k < rings.length - 1; k++) {
      const ref = mul(add(center(rings[k]), center(rings[k + 1])), .5);
      for (let i = 0; i < prof.length; i++) {
        const j = (i + 1) % prof.length;
        face(m, [ringPts[k][i], ringPts[k][j], ringPts[k + 1][j], ringPts[k + 1][i]], pick(k), ref);
      }
    }
    if (caps) {
      face(m, ringPts[0].slice(), pick(0), center(rings[1]));
      face(m, ringPts.at(-1).slice(), pick(rings.length - 2), center(rings.at(-2)));
    }
  }
  const box = (m, c, s, props) => loft(m, [{ z: c[2] - s[2], w: s[0], h: s[1], x: c[0], y: c[1] },
    { z: c[2] + s[2], w: s[0], h: s[1], x: c[0], y: c[1] }], PROFILE.rect, props);
  // A lofted tube along z, subdivided so paint patterns have enough resolution.
  function tube(m, z0, z1, w, h, x, y, prof, props, steps = 3, taper = null) {
    const rings = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, k = taper ? taper(t) : 1;
      rings.push({ z: lerp(z0, z1, t), w: w * k, h: h * k, x, y });
    }
    loft(m, rings, prof, props);
  }

  // ---------- Parts ----------
  const SEG = 14, BOW = 16, ENGINE = 10;
  function layoutOf(assembly) {
    const n = assembly.spine.length;
    const engineZ = -(n * SEG) / 2 - ENGINE / 2 - 1;
    const segZ = i => -(n * SEG) / 2 + SEG * (n - 1 - i) + SEG / 2;
    const bowZ = (n * SEG) / 2;
    return { n, engineZ, segZ, bowZ, length: n * SEG + BOW + ENGINE };
  }
  function buildBow(m, id, z0, sec) {
    const P = { section: sec };
    if (id === 'armored-prow') {
      tube(m, z0, z0 + BOW * .75, 8.5, 6, 0, 0, PROFILE.oct, { ...P, role: 'primary' }, 3, t => 1 - t * .45);
      loft(m, [{ z: z0 + BOW * .75, w: 4.7, h: 3.3 }, { z: z0 + BOW, w: 1.2, h: 1 }], PROFILE.oct, { ...P, role: 'trim' });
      for (const s of [-1, 1]) box(m, [s * 7.2, 0, z0 + 5], [1.1, 4.4, 5], { ...P, role: 'secondary' });
      box(m, [0, 6.2, z0 + 3], [3, 1.4, 3.5], { ...P, role: 'metal' });
      box(m, [0, 7, z0 + 5.8], [2.4, .6, .5], { ...P, role: 'glass', glow: '#9fe3ff' });
    } else if (id === 'sensor-bow') {
      tube(m, z0, z0 + BOW * .8, 6.5, 4.6, 0, 0, PROFILE.oct, { ...P, role: 'primary' }, 3, t => 1 - t * .7);
      box(m, [0, 0, z0 + BOW + 2], [.35, .35, 5], { ...P, role: 'metal' });
      loft(m, [{ z: z0 + 7, w: 4.5, h: 4.5, y: 0 }, { z: z0 + 7.6, w: 5.4, h: 5.4, y: 0 }], circle(12), { ...P, role: 'trim' });
      box(m, [0, 4.2, z0 + 4], [2.2, 1, 3], { ...P, role: 'glass', glow: '#9fe3ff' });
    } else if (id === 'freight-bow') {
      tube(m, z0, z0 + BOW * .7, 8, 6, 0, 0, PROFILE.rect, { ...P, role: 'primary' }, 3, t => 1 - t * .25);
      loft(m, [{ z: z0 + BOW * .7, w: 6, h: 4.5 }, { z: z0 + BOW, w: 3.5, h: 2.2, y: -1 }], PROFILE.rect, { ...P, role: 'secondary' });
      box(m, [0, 0, z0 + BOW * .7], [8.15, .25, .3], { ...P, role: 'trim' });
      box(m, [0, 5.4, z0 + 4], [3, 1.2, 3], { ...P, role: 'glass', glow: '#9fe3ff' });
    } else {
      tube(m, z0, z0 + BOW, 6.5, 4.8, 0, 0, PROFILE.oct, k => ({ ...P, role: k === 2 ? 'secondary' : 'primary' }), 4, t => Math.max(.08, 1 - t * t * .92));
      loft(m, [{ z: z0 + 1, w: 2.8, h: 1.2, y: 4.2 }, { z: z0 + 7, w: 2.2, h: 1, y: 3.6 }, { z: z0 + 10, w: .6, h: .3, y: 2.4 }],
        PROFILE.hex, { ...P, role: 'glass', glow: '#9fe3ff' });
    }
  }
  function buildSpine(m, id, z, sec) {
    const P = { section: sec };
    const z0 = z - SEG / 2, z1 = z + SEG / 2;
    if (id === 'armored') {
      tube(m, z0, z1, 8.5, 6, 0, 0, PROFILE.oct, k => ({ ...P, role: k === 1 ? 'secondary' : 'primary' }), 3);
      for (const s of [-1, 1]) for (const dz of [-4, 4]) box(m, [s * 8.7, 0, z + dz], [.5, 4, 2.8], { ...P, role: 'trim' });
      box(m, [0, 6.3, z], [3.5, .5, SEG / 2 - 1], { ...P, role: 'metal' });
    } else if (id === 'freight') {
      tube(m, z0, z1, 8, 6, 0, 0, PROFILE.rect, k => ({ ...P, role: k === 1 ? 'secondary' : 'primary' }), 3);
      for (const dz of [-4.5, 0, 4.5]) box(m, [0, 0, z + dz], [8.2, 6.2, .3], { ...P, role: 'trim' });
    } else if (id === 'light') {
      tube(m, z0, z1, 6, 4.4, 0, 0, PROFILE.oct, k => ({ ...P, role: k === 1 ? 'secondary' : 'primary' }), 3);
    } else {
      tube(m, z0, z1, 6.5, 4.8, 0, 0, PROFILE.oct, k => ({ ...P, role: k === 1 ? 'secondary' : 'primary' }), 3);
      for (const dz of [-SEG / 2 + .6, SEG / 2 - .6]) loft(m, [{ z: z + dz - .5, w: 7, h: 5.3 }, { z: z + dz + .5, w: 7, h: 5.3 }], PROFILE.oct, { ...P, role: 'trim' });
    }
  }
  function buildRadial(m, id, z, sec, wide) {
    const P = { section: sec };
    const half = wide;
    for (const s of [-1, 1]) {
      if (id === 'stub-wings') {
        loft(m, [{ z: z - 5, w: .5, h: .5, x: s * (half + 1), y: -1 }, { z: z - 4, w: 4.5, h: .6, x: s * (half + 5), y: -1.4 }, { z: z + 1, w: 2.5, h: .5, x: s * (half + 9), y: -1.8 }],
          PROFILE.rect, k => ({ ...P, role: k ? 'secondary' : 'primary' }));
        box(m, [s * (half + 9.8), -1.8, z - 1], [.3, .9, 2.2], { ...P, role: 'trim', tint: 'lights' });
      } else if (id === 'cargo-pods') {
        box(m, [s * (half + 1.2), 0, z], [1.4, 1.2, 2], { ...P, role: 'metal' });
        tube(m, z - 6, z + 6, 3.2, 3.2, s * (half + 5), 0, circle(10), k => ({ ...P, role: k === 1 ? 'secondary' : 'primary' }), 3);
      } else if (id === 'drop-tanks') {
        box(m, [s * (half + .8), -2, z], [1, .6, 1.5], { ...P, role: 'metal' });
        tube(m, z - 5.5, z + 5.5, 2, 2, s * (half + 3.4), -3, circle(10), { ...P, role: 'trim' }, 3, t => .6 + .4 * Math.sin(t * Math.PI));
      } else if (id === 'sponsons') {
        tube(m, z - 6, z + 6, 2.6, 3.6, s * (half + 2.4), 0, PROFILE.hex, k => ({ ...P, role: k === 1 ? 'trim' : 'secondary' }), 3);
      }
    }
  }
  function buildHardpoint(m, id, z, sec, top, dorsalWeapon) {
    const P = { section: sec };
    if (id === 'turret') {
      loft(m, [{ z: z - 2.5, w: 2.8, h: .9, y: top + .9 }, { z: z + 2.5, w: 2.8, h: .9, y: top + .9 }], PROFILE.oct, { ...P, role: 'metal' });
      if(dorsalWeapon){
        box(m,[0,top+2.6,z],[2,.9,2],{...P,role:'trim'});
        for(const x of [-.8,.8])box(m,[x,top+2.7,z+4],[.35,.35,3],{...P,role:'metal'});
        box(m,[0,top+2.7,z+7.2],[1.3,.4,.25],{...P,role:'glass',glow:dorsalWeapon});
      }else box(m, [0, top + 2.0, z], [2, .35, 2], { ...P, role: 'trim' });
    } else if (id === 'mast') {
      box(m, [0, top + 4, z - 3], [.3, 4, .3], { ...P, role: 'metal' });
      box(m, [0, top + 6.5, z - 3], [1.6, .2, .2], { ...P, role: 'metal' });
      box(m, [0, top + 8.2, z - 3], [.4, .4, .4], { ...P, role: 'glass', glow: 'lights' });
    } else if (id === 'dish') {
      box(m, [0, top + 1.4, z], [.5, 1.4, .5], { ...P, role: 'metal' });
      loft(m, [{ z: z - .4, w: .5, h: .5, y: top + 3.6 }, { z: z + .8, w: 3.6, h: 3.6, y: top + 3.6 }], circle(12), { ...P, role: 'trim' }, false);
    } else if (id === 'emitter') {
      box(m, [0, top + .9, z], [1.6, .9, 1.6], { ...P, role: 'metal' });
      const rings = [];
      for (let i = 0; i <= 4; i++) { const phi = i / 4 * Math.PI; rings.push({ z: z - 1.8 * Math.cos(phi), w: 1.8 * Math.sin(phi), h: 1.8 * Math.sin(phi), y: top + 3.2 }); }
      loft(m, rings, circle(8), { ...P, role: 'glass', glow: '#7affd2' }, false);
    }
  }
  function buildWeapon(m,type,x,y,z,section) {
    const metal={section,role:'metal'}, dark={section,role:'trim'};
    tube(m,z-1.6,z+1.6,1.7,.65,x,y-.45,PROFILE.oct,metal,1);
    if(type==='Kinetic'){
      box(m,[x,y+.42,z+.3],[1.35,.72,1.8],dark);
      for(const rail of [-.62,.62]){
        box(m,[x+rail,y+.4,z+3.4],[.29,.35,3.8],metal);
        box(m,[x+rail,y+.78,z+3.4],[.1,.08,3.25],{section,role:'metal',tint:'#a47847'});
      }
      for(const brace of [1.8,5.4])box(m,[x,y+.21,z+brace],[1,.2,.3],dark);
    }else if(type==='Missile'){
      box(m,[x,y+.6,z+.85],[1.56,1,1.95],dark);
      for(const row of [.25,1.02])for(const offset of [-.9,0,.9]){
        tube(m,z+1.6,z+3.1,.33,.32,x+offset,y+row,PROFILE.hex,metal,1);
        tube(m,z+3.07,z+3.22,.23,.22,x+offset,y+row,PROFILE.hex,{section,role:'glass',glow:'#ffac55'},1);
      }
    }else if(type==='Disruption'){
      tube(m,z-.6,z+2,1.63,1.18,x,y+.55,PROFILE.oct,dark,2,t=>.7+.3*t);
      tube(m,z+1.85,z+2.2,1.04,.78,x,y+.55,circle(10),{section,role:'glass',glow:'#ba8dff'},1);
      for(const side of [-1,1])box(m,[x+side*1.35,y+.5,z+2.4],[.25,.25,1.45],metal);
      box(m,[x,y+1.57,z+2.25],[.22,.19,1.55],metal);
    }else{
      box(m,[x,y+.4,z+.1],[1.46,.75,1.5],dark);
      for(const rail of [-.93,0,.93]){
        const reach=rail===0?2.45:1.75;
        box(m,[x+rail,y+.55,z+reach/2],[.35,.4,reach/2],metal);
        box(m,[x+rail,y+.55,z+reach],[.23,.25,.13],{section,role:'glass',glow:type.startsWith('#')?type:'#64dfff'});
      }
    }
  }
  function buildEngine(m, id, z, sec) {
    const P = { section: sec };
    const z0 = z - ENGINE / 2, z1 = z + ENGINE / 2;
    const nozzle = (x, y, r, l) => {
      loft(m, [{ z: z1 - 1, w: r * .8, h: r * .8, x, y }, { z: z0 + 1, w: r, h: r, x, y }, { z: z0 - l, w: r * 1.25, h: r * 1.25, x, y }], circle(10),
        k => ({ ...P, role: k ? 'metal' : 'trim' }), false);
      loft(m, [{ z: z0 - l + .3, w: r * 1.05, h: r * 1.05, x, y }, { z: z0 - l + .2, w: .1, h: .1, x, y }], circle(10), { ...P, role: 'glass', glow: 'engine' }, false);
      return [x, y, z0 - l];
    };
    const nozzles = [];
    tube(m, z0 + 1, z1, 7, 5, 0, 0, PROFILE.oct, { ...P, role: 'primary' }, 2, t => .82 + .18 * t);
    if (id === 'racer') {
      for (const [x, y] of [[-3.4, 1.6], [3.4, 1.6], [-3.4, -1.8], [3.4, -1.8]]) nozzles.push(nozzle(x, y, 1.5, 3));
      for (const s of [-1, 1]) loft(m, [{ z: z0, w: .3, h: 4, x: s * 7, y: 2 }, { z: z1, w: .3, h: 1, x: s * 7, y: 4 }], PROFILE.rect, { ...P, role: 'secondary' });
    } else if (id === 'heavy') {
      nozzles.push(nozzle(0, 0, 3.4, 4));
      for (const s of [-1, 1]) { box(m, [s * 7, 0, z], [2.2, 2.2, ENGINE / 2], { ...P, role: 'secondary' }); nozzles.push(nozzle(s * 7, 0, 1.8, 2.5)); }
    } else {
      for (const s of [-1, 1]) nozzles.push(nozzle(s * 3.2, 0, 2.3, 3));
    }
    return nozzles;
  }

  // Build a full ship. `opts.progress` (0–1) builds the hull aft to fore, as on a slipway.
  function build(assembly, opts = {}) {
    const m = mesh();
    const L = layoutOf(assembly);
    const sockets = [];
    const sections = [];
    const progress = opts.progress ?? 1;
    const explode = opts.explode || 0;
    const shown = (index, count) => progress >= 1 || index / count < progress;
    const count = assembly.spine.length * 3 + 2;
    let order = 0;
    const before = m.faces.length;
    const offset = (from, dz, dx = 0) => { for (let i = from; i < m.faces.length; i++) { const f = m.faces[i]; f.pts = f.pts.map(p => [p[0] + Math.sign(p[0]) * dx, p[1], p[2] + dz]); f.c = centroid(f.pts); } };
    let mark = m.faces.length;
    const engineDz = -explode * 14;
    let nozzles = [];
    if (shown(order++, count)) { nozzles = buildEngine(m, assembly.engine, L.engineZ, 'engine'); offset(mark, engineDz); nozzles = nozzles.map(p => [p[0], p[1], p[2] + engineDz]); }
    sections.push({ id: 'engine', kind: 'engine', part: assembly.engine, z: L.engineZ + engineDz });
    assembly.spine.forEach((segment, i) => {
      const z = L.segZ(i), dz = explode * (assembly.spine.length / 2 - i - .5) * 12;
      const wide = segment.part === 'light' ? 6 : segment.part === 'frame' ? 6.5 : segment.part === 'armored' ? 8.5 : 8;
      const top = segment.part === 'light' ? 4.4 : segment.part === 'frame' ? 4.8 : 6;
      mark = m.faces.length;
      if (shown(order++, count)) { buildSpine(m, segment.part, z, 'spine:' + i); offset(mark, dz); }
      sections.push({ id: 'spine:' + i, kind: 'spine', part: segment.part, z: z + dz, index: i });
      mark = m.faces.length;
      if (shown(order++, count)) { buildRadial(m, segment.radial, z, 'radial:' + i, wide); offset(mark, dz, explode * 9); }
      sections.push({ id: 'radial:' + i, kind: 'radial', part: segment.radial, z: z + dz, index: i });
      sockets.push({ id: 'radial:' + i, kind: 'radial', index: i, empty: segment.radial === 'none', pos: [wide + 4 + explode * 9, -1, z + dz], mirror: [-(wide + 4 + explode * 9), -1, z + dz] });
      mark = m.faces.length;
      if (shown(order++, count)) { buildHardpoint(m, segment.hardpoint, z, 'hardpoint:' + i, top, opts.dorsalWeapons?.[i % 2]); offset(mark, dz); for (let k = mark; k < m.faces.length; k++) { const f = m.faces[k]; f.pts = f.pts.map(p => [p[0], p[1] + explode * 8, p[2]]); f.c = centroid(f.pts); } }
      sections.push({ id: 'hardpoint:' + i, kind: 'hardpoint', part: segment.hardpoint, z: z + dz, index: i });
      sockets.push({ id: 'hardpoint:' + i, kind: 'hardpoint', index: i, empty: segment.hardpoint === 'none', pos: [0, top + 2 + explode * 8, z + dz] });
    });
    mark = m.faces.length;
    const bowDz = explode * 14;
    if (shown(order++, count)) {
      buildBow(m, assembly.bow, L.bowZ, 'bow');
      offset(mark, bowDz);
      const shoulder=assembly.bow==='armored-prow'?6:4.7;
      for(let index=0;index<2;index++){
        const weapon=opts.weapons?.[index];
        if(weapon)buildWeapon(m,weapon,(index===0?-1:1)*shoulder,4.7,L.bowZ+bowDz+2,'weapon:'+index);
      }
    }
    sections.push({ id: 'bow', kind: 'bow', part: assembly.bow, z: L.bowZ + BOW / 2 + bowDz });
    sockets.push({ id: 'spine:add', kind: 'spine-add', pos: [0, -6, L.engineZ + ENGINE / 2 + engineDz + 1] });
    const bounds = m.faces.reduce((b, f) => { for (const p of f.pts) for (let i = 0; i < 3; i++) { b.min[i] = Math.min(b.min[i], p[i]); b.max[i] = Math.max(b.max[i], p[i]); } return b; },
      { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
    if (!m.faces.length) { bounds.min = [-10, -6, -20]; bounds.max = [10, 6, 20]; }
    return { faces: m.faces.slice(before), sockets, sections, nozzles, bounds, layout: L, registryAt: [L.segZ(0)] };
  }

  // ---------- Paint ----------
  const FIXED = { metal: '#7d848d', glass: '#1b2c3a' };
  function faceColor(f, paint, damage) {
    let c;
    const role = f.role;
    if (role === 'glass') c = hex(FIXED.glass);
    else if (role === 'metal') c = hex(FIXED.metal);
    else {
      const primary = hex(paint.primary), secondary = hex(paint.secondary), trim = hex(paint.trim);
      const [x, y, z] = f.c;
      if (role === 'trim') c = trim;
      else if (role === 'secondary') c = secondary;
      else {
        c = primary;
        const p = paint.pattern;
        if (p === 'split' && y < -.5) c = secondary;
        else if (p === 'stripe' && Math.abs(x) < 2.2 && y > 0) c = secondary;
        else if (p === 'hazard' && Math.floor((z + 100) / 3.5) % 2 === 0 && Math.abs(x) > 3) c = mix(hex('#e6b43c'), trim, 0);
        else if (p === 'camo') { const n = hashNoise(Math.round(x / 3), Math.round(y / 3), Math.round(z / 4)); c = n < .33 ? primary : n < .66 ? secondary : mix(primary, trim, .6); }
        else if (p === 'chevron' && ((z + Math.abs(x) * 1.3) % 9 + 9) % 9 < 3) c = secondary;
        else if (p === 'aurora') c = mix(primary, secondary, clamp((z + 30) / 60, 0, 1));
      }
    }
    if (f.tint === 'lights') c = hex(paint.lights);
    if (paint.wear && role !== 'glass') {
      const n = hashNoise(f.c[0] * .7, f.c[1] * .7, f.c[2] * .7);
      if (n < paint.wear * .12) c = mix(c, [40, 36, 32], .45);
      else c = mix(c, [70, 64, 58], paint.wear * .06);
    }
    if (damage) c = mix(c, [255, 70, 50], clamp(damage, 0, 1) * .75);
    return c;
  }
  const glowColor = (f, paint) => f.glow === 'engine' ? paint.glow : f.glow === 'lights' ? paint.lights : f.glow;

  // ---------- Rendering ----------
  // camera: { pos, r, u, f, focal | ortho, cx, cy }
  function projector(cam) {
    return p => {
      const d = sub(p, cam.pos), x = dot(d, cam.r), y = dot(d, cam.u), z = dot(d, cam.f);
      if (cam.ortho) return [cam.cx + x * cam.ortho, cam.cy - y * cam.ortho, z];
      if (z < 1) return null;
      return [cam.cx + x * cam.focal / z, cam.cy - y * cam.focal / z, z];
    };
  }
  function render(ctx, model, cam, paint, opts = {}) {
    const proj = projector(cam);
    const items = [];
    const sun = opts.sun || norm([-.45, .7, .55]);
    const rim = norm([.6, .2, -.8]);
    for (const f of model.faces) {
      const view = cam.ortho ? cam.f : norm(sub(f.c, cam.pos));
      if (dot(f.n, view) >= 0) continue;
      const pts = [];
      let ok = true;
      for (const p of f.pts) { const s = proj(p); if (!s) { ok = false; break; } pts.push(s); }
      if (!ok) continue;
      items.push({ f, pts, z: dot(sub(f.c, cam.pos), cam.f) });
    }
    items.sort((a, b) => b.z - a.z);
    const hits = [];
    const t = opts.t || 0;
    for (const it of items) {
      const f = it.f;
      const damage = opts.damage?.[f.section] || 0;
      const base = faceColor(f, paint, damage);
      const glow = glowColor(f, paint);
      let k = .3 + .7 * Math.max(0, dot(f.n, sun)) + .25 * Math.max(0, dot(f.n, rim));
      if (glow) k = Math.max(k, f.glow === 'engine' ? .9 + .1 * Math.sin(t * 9) : 1);
      const highlight = opts.highlight && f.section === opts.highlight;
      ctx.beginPath();
      it.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      ctx.closePath();
      ctx.fillStyle = glow ? rgba(mix(base, hex(glow), .75), k) : rgba(base, k);
      ctx.fill();
      ctx.strokeStyle = highlight ? 'rgba(255,198,140,.95)' : rgba(base, k * .62, .9);
      ctx.lineWidth = highlight ? 1.3 : .55;
      ctx.stroke();
      if (highlight) { ctx.fillStyle = 'rgba(255,198,140,.16)'; ctx.fill(); }
      hits.push(it);
    }
    // Engine plumes and light halos, additive.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const scale = cam.ortho || (cam.focal / Math.max(20, len(sub(cam.pos, [0, 0, 0]))));
    for (const n of model.nozzles) {
      const s = proj(n);
      if (!s) continue;
      const c = hex(paint.glow), r = (opts.plume ?? 1) * scale * (3.5 + .6 * Math.sin(t * 11 + n[0]));
      const g = ctx.createRadialGradient(s[0], s[1], 0, s[0], s[1], r * 2.4);
      g.addColorStop(0, rgba([255, 255, 255], 1, .9)); g.addColorStop(.25, rgba(c, 1, .6)); g.addColorStop(1, rgba(c, 1, 0));
      ctx.fillStyle = g; ctx.fillRect(s[0] - r * 2.4, s[1] - r * 2.4, r * 4.8, r * 4.8);
    }
    for (const f of model.faces) if (f.tint === 'lights' || f.glow === 'lights') {
      const s = proj(f.c);
      if (!s) continue;
      const on = opts.static || Math.sin(t * 3 + f.c[2]) > .2;
      if (!on) continue;
      const r = scale * 1.4;
      const g = ctx.createRadialGradient(s[0], s[1], 0, s[0], s[1], r);
      g.addColorStop(0, rgba(hex(paint.lights), 1, .85)); g.addColorStop(1, rgba(hex(paint.lights), 1, 0));
      ctx.fillStyle = g; ctx.fillRect(s[0] - r, s[1] - r, r * 2, r * 2);
    }
    ctx.restore();
    if (opts.decals !== false) drawDecals(ctx, model, cam, paint, proj, scale);
    return hits;
  }
  function drawDecals(ctx, model, cam, paint, proj, scale) {
    const L = model.layout;
    if (!L || !model.sections.some(s => s.id === 'spine:0')) return;
    const z = model.sections.find(s => s.id === 'spine:0').z;
    const spine0 = model.sections.find(s => s.id === 'spine:0').part;
    const wide = spine0 === 'light' ? 6 : spine0 === 'frame' ? 6.5 : spine0 === 'armored' ? 8.5 : 8;
    for (const side of [-1, 1]) {
      const normal = [side, 0, 0];
      const view = cam.ortho ? cam.f : norm(sub([side * wide, 0, z], cam.pos));
      if (dot(normal, view) >= -.15) continue;
      let a = proj([side * wide * 1.02, 1.2, z + 4]), b = proj([side * wide * 1.02, 1.2, z - 4]);
      if (!a || !b) continue;
      if (b[0] < a[0]) [a, b] = [b, a];
      const size = Math.max(5, scale * 2.2);
      if (paint.registry) {
        ctx.save();
        ctx.translate(a[0], a[1]);
        ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
        ctx.font = '700 ' + size + 'px system-ui, sans-serif';
        ctx.fillStyle = rgba(hex(paint.trim), 1, .9);
        ctx.fillText(paint.registry, 0, size * .35);
        ctx.restore();
      }
      if (paint.emblem && paint.emblem !== 'none') {
        const e = proj([side * wide * 1.02, -1.6, z + 5 * side]);
        if (e) drawEmblem(ctx, paint.emblem, e[0], e[1], size * .9, rgba(hex(paint.trim), 1, .9));
      }
    }
  }
  function drawEmblem(ctx, emblem, x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, r * .18);
    ctx.beginPath();
    if (emblem === 'star') {
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r * .42 : r; ctx.lineTo(Math.cos(a) * k, Math.sin(a) * k); }
      ctx.closePath(); ctx.fill();
    } else if (emblem === 'wing') {
      ctx.moveTo(-r, r * .3); ctx.quadraticCurveTo(0, -r, r, -r * .2); ctx.quadraticCurveTo(0, -r * .2, -r, r * .3); ctx.fill();
    } else if (emblem === 'ring') {
      ctx.arc(0, 0, r * .8, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, r * .25, 0, TAU); ctx.fill();
    } else if (emblem === 'fang') {
      ctx.moveTo(-r * .7, -r * .6); ctx.lineTo(-r * .2, r); ctx.lineTo(0, -r * .4); ctx.lineTo(r * .2, r); ctx.lineTo(r * .7, -r * .6); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  function orbitCamera(yaw, pitch, distance, target, w, h, fov = 38) {
    const pos = add(target, [distance * Math.cos(pitch) * Math.sin(yaw), distance * Math.sin(pitch), distance * Math.cos(pitch) * Math.cos(yaw)]);
    const f = norm(sub(target, pos)), r = norm(cross([0, 1, 0], f)), u = cross(f, r);
    return { pos, f, r: mul(r, -1), u, focal: (h / 2) / Math.tan(fov * Math.PI / 360), cx: w / 2, cy: h / 2 };
  }
  const isoCamera = (scale, cx, cy, yaw = Math.PI * .75) => {
    const pitch = Math.asin(.5);
    const cam = orbitCamera(yaw, pitch, 400, [0, 0, 0], 1, 1);
    return { ...cam, ortho: scale, cx, cy };
  };

  // ---------- Hangar viewer ----------
  function viewer(canvas, opts = {}) {
    const ctx = canvas.getContext('2d');
    const v = { canvas, ctx, yaw: -2.3, pitch: .32, zoom: 1, explode: 0, explodeTarget: 0, assembly: null, paint: null, model: null, hover: null,
      selected: null, editing: false, damage: null, weapons: null, t: 0, last: performance.now(), idle: 0, running: false, pointers: new Map(), drag: null,
      onPick: opts.onPick || (() => {}), hits: [], socketHits: [], destroyed: false };
    const rebuild = () => { v.model = build(v.assembly, { explode: v.explode, weapons: v.weapons }); v.modelExplode = v.explode; };
    v.set = (assembly, paint, extra = {}) => {
      v.assembly = assembly; v.paint = paint; v.weapons = extra.weapons || v.weapons; v.damage = extra.damage || null; v.labels = extra.labels || v.labels;
      rebuild(); v.draw();
    };
    v.setExplode = on => { v.explodeTarget = on ? 1 : 0; v.start(); };
    v.draw = () => {
      if (!v.model || !canvas.isConnected) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(2, devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Hangar backdrop: lit floor, wall panels.
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0b1019'); bg.addColorStop(.62, '#151c28'); bg.addColorStop(1, '#0a0e15');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(159,186,255,.06)'; ctx.lineWidth = 1;
      for (let x = (v.yaw * 60) % 48; x < w; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h * .62); ctx.stroke(); }
      const length = v.model.layout.length;
      const diag = len(sub(v.model.bounds.max, v.model.bounds.min));
      const distance = (diag / 2) / Math.tan(19 * Math.PI / 180) * 1.12 / v.zoom * Math.max(1, .8 * h / w);
      const b = v.model.bounds;
      const target = [0, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
      const cam = orbitCamera(v.yaw, v.pitch, distance, target, w, h);
      // Floor ellipse and grid under the ship.
      const proj = projector(cam);
      const floorY = b.min[1] - 4;
      const ring = Array.from({ length: 48 }, (_, i) => proj([Math.cos(i / 48 * TAU) * length * .7, floorY, target[2] + Math.sin(i / 48 * TAU) * length * .7]));
      if (ring.every(Boolean)) {
        ctx.beginPath(); ring.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
        const c = proj([0, floorY, target[2]]);
        const g = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], w * .45);
        g.addColorStop(0, 'rgba(120,150,190,.28)'); g.addColorStop(1, 'rgba(40,50,70,.05)');
        ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = 'rgba(230,180,60,.5)'; ctx.setLineDash([8, 6]); ctx.lineWidth = 1.4; ctx.stroke(); ctx.setLineDash([]);
        // Ship shadow.
        const shadow = [[b.min[0], b.min[2]], [b.max[0], b.min[2]], [b.max[0], b.max[2]], [b.min[0], b.max[2]]].map(([x, z]) => proj([x * .7, floorY, z * .9]));
        if (shadow.every(Boolean)) { ctx.beginPath(); shadow.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill(); }
      }
      v.hits = render(ctx, v.model, cam, v.paint, { t: v.t, damage: v.damage, highlight: v.hover || v.selected, static: reducedMotion() });
      v.socketHits = [];
      if (v.editing) {
        for (const s of v.model.sockets) {
          const p = proj(s.pos);
          if (!p) continue;
          const active = v.hover === s.id || v.selected === s.id;
          const pulse = reducedMotion() ? 1 : .75 + .25 * Math.sin(v.t * 4);
          const r = (s.kind === 'spine-add' ? 9 : 7) * pulse;
          ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU);
          ctx.fillStyle = active ? 'rgba(255,198,140,.9)' : s.empty || s.kind === 'spine-add' ? 'rgba(125,255,168,.55)' : 'rgba(159,186,255,.55)';
          ctx.fill(); ctx.strokeStyle = '#0b1019'; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.fillStyle = '#0b1019'; ctx.font = '700 ' + (r * 1.4) + 'px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(s.kind === 'spine-add' ? '+' : s.empty ? '+' : '•', p[0], p[1] + .5);
          if (s.mirror) { const q = proj(s.mirror); if (q) { ctx.beginPath(); ctx.arc(q[0], q[1], r * .7, 0, TAU); ctx.fillStyle = 'rgba(159,186,255,.35)'; ctx.fill(); } }
          v.socketHits.push({ id: s.id, x: p[0], y: p[1], r: r + 4 });
        }
      }
      if (v.labels && v.explode > .5) {
        ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (const s of v.model.sections) {
          const text = v.labels[s.id];
          const p = text && proj([0, b.min[1] - 2, s.z]);
          if (!p) continue;
          const width = ctx.measureText(text).width + 12;
          ctx.fillStyle = 'rgba(10,15,26,.85)'; ctx.fillRect(p[0] - width / 2, p[1] - 10, width, 20);
          ctx.strokeStyle = 'rgba(255,198,140,.6)'; ctx.strokeRect(p[0] - width / 2, p[1] - 10, width, 20);
          ctx.fillStyle = '#f2f2fa'; ctx.fillText(text, p[0], p[1] + 1);
        }
      }
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    };
    const pick = (x, y) => {
      for (const s of v.socketHits) if (Math.hypot(x - s.x, y - s.y) <= s.r) return s.id;
      for (let i = v.hits.length - 1; i >= 0; i--) {
        const pts = v.hits[i].pts;
        let inside = false;
        for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
          if ((pts[a][1] > y) !== (pts[b][1] > y) && x < (pts[b][0] - pts[a][0]) * (y - pts[a][1]) / (pts[b][1] - pts[a][1]) + pts[a][0]) inside = !inside;
        }
        if (inside) return v.hits[i].f.section;
      }
      return null;
    };
    const loop = now => {
      if (v.destroyed || !canvas.isConnected) { v.running = false; return; }
      const dt = Math.min(.1, (now - v.last) / 1000); v.last = now;
      if (!reducedMotion()) v.t += dt;
      v.idle += dt;
      if (v.idle > 4 && !v.drag && !reducedMotion()) v.yaw += dt * .18;
      if (Math.abs(v.explode - v.explodeTarget) > .001) {
        v.explode += (v.explodeTarget - v.explode) * Math.min(1, dt * (reducedMotion() ? 60 : 6));
        if (Math.abs(v.explode - v.explodeTarget) < .01) v.explode = v.explodeTarget;
        rebuild();
      }
      v.draw();
      requestAnimationFrame(loop);
    };
    v.start = () => { if (!v.running && !v.destroyed) { v.running = true; v.last = performance.now(); requestAnimationFrame(loop); } };
    const point = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture?.(e.pointerId);
      v.pointers.set(e.pointerId, point(e));
      v.drag = { start: point(e), yaw: v.yaw, pitch: v.pitch, zoom: v.zoom, moved: false, dist: null };
      v.idle = 0;
    });
    canvas.addEventListener('pointermove', e => {
      const p = point(e);
      if (v.pointers.has(e.pointerId)) v.pointers.set(e.pointerId, p);
      if (v.drag && v.pointers.size === 2) {
        const [a, b] = [...v.pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        v.drag.dist ??= d; v.zoom = clamp(v.drag.zoom * d / v.drag.dist, .5, 3); v.drag.moved = true; v.idle = 0; return;
      }
      if (v.drag) {
        const dx = p[0] - v.drag.start[0], dy = p[1] - v.drag.start[1];
        if (Math.hypot(dx, dy) > 5) v.drag.moved = true;
        if (v.drag.moved) { v.yaw = v.drag.yaw - dx * .01; v.pitch = clamp(v.drag.pitch + dy * .008, -.2, 1.2); v.idle = 0; }
      }
      const over = pick(p[0], p[1]);
      if (over !== v.hover) { v.hover = over; canvas.style.cursor = over ? 'pointer' : 'grab'; if (!v.running) v.draw(); }
    });
    const end = e => {
      const drag = v.drag;
      v.pointers.delete(e.pointerId);
      if (!v.pointers.size) v.drag = null;
      if (drag && !drag.moved && e.type === 'pointerup') { const id = pick(...point(e)); v.selected = id; v.onPick(id); v.draw(); }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', () => { v.hover = null; });
    canvas.addEventListener('wheel', e => { e.preventDefault(); v.zoom = clamp(v.zoom * Math.exp(-e.deltaY * .0012), .5, 3); v.idle = 0; if (!v.running) v.draw(); }, { passive: false });
    canvas.addEventListener('keydown', e => {
      const turn = { ArrowLeft: [.15, 0], ArrowRight: [-.15, 0], ArrowUp: [0, .08], ArrowDown: [0, -.08] }[e.key];
      if (turn) { e.preventDefault(); v.yaw += turn[0]; v.pitch = clamp(v.pitch + turn[1], -.2, 1.2); v.idle = 0; }
      else if (e.key === '+' || e.key === '=') v.zoom = clamp(v.zoom * 1.15, .5, 3);
      else if (e.key === '-') v.zoom = clamp(v.zoom / 1.15, .5, 3);
      else return;
      if (!v.running) v.draw();
    });
    v.destroy = () => { v.destroyed = true; };
    return v;
  }

  // ---------- Isometric and thumbnail renders ----------
  // Draws a ship centred at screen point (cx, cy) with an orthographic camera matching the colony plot.
  function drawIso(ctx, assembly, paint, cx, cy, scale, opts = {}) {
    const model = build(assembly, { progress: opts.progress ?? 1, weapons: opts.weapons });
    const cam = isoCamera(scale, cx, cy, opts.yaw ?? Math.PI * .75);
    const shift = projector({ ...cam, cx: 0, cy: 0 })([0, model.bounds.min[1], (model.bounds.min[2] + model.bounds.max[2]) / 2]);
    const placed = { ...cam, cx: cx - shift[0], cy: cy - shift[1] };
    render(ctx, model, placed, paint, { t: opts.t || 0, plume: opts.plume ?? .35, decals: scale > .9, static: opts.static });
    return model;
  }
  const thumbs = new Map();
  function thumbnail(assembly, paint, w = 160, h = 90) {
    const key = JSON.stringify([assembly.bow, assembly.engine, assembly.spine, paint, w, h]);
    if (thumbs.has(key)) return thumbs.get(key);
    const c = document.createElement('canvas');
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = w * dpr; c.height = h * dpr;
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    const model = build(assembly);
    const diag = len(sub(model.bounds.max, model.bounds.min));
    const cam = orbitCamera(-.75, .42, diag * .5 / Math.tan(20 * Math.PI / 180) * .62, [0, (model.bounds.min[1] + model.bounds.max[1]) / 2, (model.bounds.min[2] + model.bounds.max[2]) / 2], w, h, 40);
    render(ctx, model, cam, paint, { static: true, plume: .7, decals: false });
    const url = c.toDataURL('image/png');
    if (thumbs.size > 40) thumbs.clear();
    thumbs.set(key, url);
    return url;
  }
  // Top-down schematic used by the cockpit HUD; returns screen boxes per section.
  function schematic(ctx, assembly, paint, x, y, w, h, damage) {
    const model = build(assembly);
    const b = model.bounds;
    const scale = Math.min(w / (b.max[0] - b.min[0] + 4), h / (b.max[2] - b.min[2] + 4));
    const cam = { pos: [0, 200, (b.min[2] + b.max[2]) / 2], f: [0, -1, 0], r: [1, 0, 0], u: [0, 0, 1], ortho: scale, cx: x + w / 2, cy: y + h / 2 };
    render(ctx, model, cam, paint, { damage, static: true, plume: .4, decals: false });
  }
  return { build, render, viewer, drawIso, thumbnail, schematic, orbitCamera, isoCamera, layoutOf, faceColor };
})();
globalThis.ShipMesh = ShipMesh;
