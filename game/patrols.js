'use strict';

// Faction patrols around ports, flown in the landing and takeoff minigame.
// Each faction's ports keep a patrol of its own ships outside: Vane-Krupp Tollkeepers, Freehold Charters, Reaver
// Scrapfangs, pirate corsairs and raiders. Some independent ports hire a mixed pair, others have none. The rules:
// firing a weapon out here earns a warning, firing again makes the patrol attack, and hitting anyone makes it attack
// at once. A targeted ship is reported to the port, which then refuses it docking for a while. Inside the station, or
// down on a pad, weapons are locked and nobody shoots.
const FrontierPatrols = (() => {
  const TAU = Math.PI * 2, K = .54;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const W = 1120, H = 720;
  // L is nose-to-tail in chart units (the landing world draws hulls at K of that). Guns: damage per bolt, seconds
  // between shots, bolt speed and reach in landing units.
  const SHIPS = {
    tollkeeper: { name: 'VK-74 Tollkeeper', src: 'faction-vane-krupp-tollkeeper.webp', L: 310, hp: 140, speed: 120, chase: 190, accel: 150,
      glow: '#ffb257', gun: { sound: 'cannon', color: '#ffc46a', damage: 3.5, every: 1.3, speed: 620, range: 640, width: 3, length: 20 } },
    charter: { name: 'FC-19 Charter', src: 'faction-freehold-compact-charter.webp', L: 225, hp: 90, speed: 160, chase: 240, accel: 220,
      glow: '#7fd0ff', gun: { sound: 'laser', color: '#78f4ff', damage: 2, every: .7, speed: 560, range: 560, width: 2.2, length: 12 } },
    scrapfang: { name: 'IR-09 Scrapfang', src: 'faction-iron-reavers-scrapfang.webp', L: 240, hp: 110, speed: 150, chase: 230, accel: 200,
      glow: '#ff8a4a', gun: { sound: 'scatter', color: '#ff9a5a', damage: 3.2, every: .95, speed: 520, range: 520, width: 3, length: 9, pellets: 2 } },
    nullwake: { name: 'MD-00 Null-Wake', src: 'faction-meridian-drift-nullwake.webp', L: 185, hp: 70, speed: 210, chase: 290, accel: 280,
      glow: '#9fe8ff', gun: { sound: 'disrupt', color: '#bb94ff', damage: 3, every: .9, speed: 480, range: 520, width: 3.4, length: 8 } },
    refractor: { name: 'Fold Refractor', src: 'faction-the-fold-refractor.webp', L: 265, hp: 130, speed: 140, chase: 210, accel: 180,
      glow: '#6fffe0', gun: { sound: 'laser', color: '#7affe0', damage: 3.6, every: .8, speed: 600, range: 600, width: 2.6, length: 16 } },
    corsair: { name: 'Corsair interceptor', src: 'enemy-pirate-corsair-interceptor.webp', L: 150, hp: 60, speed: 190, chase: 280, accel: 260,
      glow: '#ff9a5a', gun: { sound: 'cannon', color: '#ffd38a', damage: 2.4, every: .75, speed: 600, range: 520, width: 2.6, length: 16 } },
    raider: { name: 'Vanguard raider', src: 'enemy-pirate-vanguard-raider.webp', L: 190, hp: 80, speed: 170, chase: 250, accel: 220,
      glow: '#ffb257', gun: { sound: 'cannon', color: '#ffd38a', damage: 3, every: .9, speed: 600, range: 560, width: 2.8, length: 18 } },
  };
  const FACTIONS = {
    vane_krupp: { call: 'VK Patrol', ships: ['tollkeeper', 'tollkeeper'], ink: '#ffb257' },
    freehold: { call: 'Freehold Patrol', ships: ['charter', 'charter'], ink: '#8fd6ff' },
    iron_reavers: { call: 'Reaver picket', ships: ['scrapfang', 'scrapfang'], ink: '#ff8a5a' },
    pirates: { call: 'Pirate picket', ships: ['corsair', 'raider'], ink: '#ffd38a' },
    fold: { call: 'Fold construct', ships: ['refractor'], ink: '#7affe0' },
    // Hired guns at some independent ports; the rest have no patrol at all.
    independent: { call: 'Port militia', ships: ['charter', 'tollkeeper'], ink: '#c9d4dc', hired: .55 },
  };
  const images = new Map();
  const image = src => { if (!images.has(src)) images.set(src, Object.assign(new Image(), { src })); return images.get(src); };
  const seeded = key => globalThis.Frontier?.random ? Frontier.random(key) : Math.random();

  function bounds(course) {
    const st = course.station;
    return st ? { x0: 0, y0: 0, x1: st.W, y1: st.H } : { x0: -W, y0: -H, x1: course.w, y1: course.h };
  }
  // Patrol each flank separately, leaving the full gate width and a hull margin clear.
  function beat(course, side) {
    const st = course.station;
    if (st) {
      const band = st.H - st.spineBottom;
      const lane = st.entry.x1 - st.CX + 200;
      const rx = (st.CX - 240 - lane - 120) / 2;
      return { cx: st.CX + side * (lane + 120 + rx), cy: st.spineBottom + band * .5,
        rx, ry: Math.max(90, band * .5 - 150), lane };
    }
    const b = bounds(course), pad = course.pad;
    return { cx: clamp(pad.x, b.x0 + 900, b.x1 - 900), cy: clamp(pad.y + 320, b.y0 + 700, b.y1 - 700), rx: 820, ry: 560 };
  }

  function start(run, { record, callsign, state }) {
    const course = run.course, faction = FACTIONS[course.owner];
    let ids = faction ? faction.ships : [];
    if (faction?.hired && !course.practice && seeded((course.site || '') + '/patrol-hired-v1') >= faction.hired) ids = [];
    const area = bounds(course);
    const ships = ids.map((id, i) => {
      const def = SHIPS[id], phase = TAU * i / ids.length + seeded((course.site || '') + '/patrol/' + i) * .8;
      const side = i % 2 ? 1 : -1, loop = beat(course, side);
      return { id, def, img: image(def.src), L: def.L * K, hp: def.hp, phase, side, loop,
        x: loop.cx + Math.cos(phase) * loop.rx, y: loop.cy + Math.sin(phase) * loop.ry, vx: 0, vy: 0, a: phase + Math.PI / 2,
        cd: 1 + i * .4, flash: 0, orbit: phase };
    });
    const ship = run.ship, max = ship.hullMax || ship.hull || 40;
    const hull = Math.max(1, Math.min(max, state?.hullHP ?? max) - record.damage);
    return { course, faction, call: faction?.call || '', ink: faction?.ink || '#c9d4dc', ships, area, record, callsign,
      guns: run.flight.guns?.(ship) || [], bolts: [], blasts: [], t: 0, hull, hullMax: max,
      hostile: record.hostile && ships.length > 0, warned: record.warned ? -99 : null, spotted: false, radio: null,
      trigger: false, trigger2: false, sx: W / 2, sy: H / 2 };
  }

  function say(p, text) { p.radio = { text, t: p.t }; p.course && p.lastRun?.flight.cue?.('radio'); }
  // Inside a station, on a pad, or still sitting on it before the engines start: no guns either way.
  function sheltered(run) {
    return run.inside || (!run.course.station && run.altitude <= 0) || (run.departing && !run.lifted) || !!run.wreck;
  }
  function hostile(p, run, why) {
    if (p.hostile || !p.ships.some(s => !s.dead)) return;
    p.hostile = p.record.hostile = true;
    say(p, p.call + ': weapons free on ' + p.callsign + '. ' + why + (run.departing ? '' : ' ' + p.course.name + ' is closed to you.'));
    if (p.record.report && !p.record.reported) { p.record.reported = true; p.record.report({ hostile: true }); }
  }
  function shotFired(p, run) {
    if (p.hostile || !p.ships.some(s => !s.dead)) return;
    if (p.warned == null) {
      p.warned = p.t; p.record.warned = true;
      say(p, p.call + ': ' + p.callsign + ', cease fire. Weapons are not permitted in ' + p.course.name + ' space. Fire again and we engage.');
    } else if (p.t - p.warned > 2) hostile(p, run, 'You fired after a warning.');
  }

  function pointer(p, event, canvas) {
    const r = canvas.getBoundingClientRect();
    p.sx = (event.clientX - r.left) * canvas.width / r.width;
    p.sy = (event.clientY - r.top) * canvas.height / r.height;
    if (event.type === 'pointerdown') { try { canvas.setPointerCapture(event.pointerId); } catch {} canvas.focus({ preventScroll: true }); }
    p.trigger = event.type === 'pointercancel' ? false : Boolean(event.buttons & 1);
    p.trigger2 = event.type === 'pointercancel' ? false : Boolean(event.buttons & 2);
  }

  const toward = (a, b, max) => a + clamp(wrap(b - a), -max, max);
  // The nearest live patrol ship, once the patrol is a fair target.
  function nearestFoe(p, x, y, range) {
    if (!p.hostile) return null;
    let best = null, bd = range;
    for (const s of p.ships) { if (s.dead) continue; const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  // The pilot's guns, by the fight's own rules: group 1 on the left button, group 2 on the right, auto weapons at a
  // hostile patrol ship in range. Turrets swing to the aim and must line up before they fire, every shot leaves its own
  // mount, energy guns draw on the capacitor, missile racks launch homing missiles and beams burn while held.
  function fire(p, run, dt) {
    const ship = run.ship, cam = run.cam, S = cam.scale || 1, cap = ship.cap;
    const cursor = { x: cam.x + p.sx / S, y: cam.y + p.sy / S };
    let shot = false;
    for (const w of p.guns) {
      const gun = w.gun || {}, base = run.flight.mount?.(ship, w) || { x: ship.x, y: ship.y };
      w.cooldown -= dt; w.flash = Math.max(0, (w.flash || 0) - dt * 6);
      const reach = (gun.range || 800) * K, auto = Boolean(w.auto), target = nearestFoe(p, base.x, base.y, reach * 1.6);
      const aim = auto && target ? target : cursor;
      const want = wrap(Math.atan2(aim.y - base.y, aim.x - base.x) - ship.a);
      if (!w.fixed) w.angle = toward(w.angle || 0, want, 5 * dt);
      const inRange = Boolean(target) && Math.hypot(target.x - base.x, target.y - base.y) < reach;
      const trigger = auto ? inRange : w.group === 2 ? p.trigger2 : p.trigger;
      const dir = ship.a + (w.angle || 0);
      if (gun.beam) { if (beam(p, run, w, trigger, dir, reach, dt)) shot = true; continue; }
      if (!trigger || w.cooldown > 0) continue;
      if ((!w.fixed || auto) && Math.abs(wrap(want - (w.angle || 0))) > .14) continue;
      if (gun.charge && cap) { if (cap.hp < gun.charge) { w.starved = true; continue; } cap.hp -= gun.charge; w.starved = false; }
      w.cooldown = 1 / (gun.rate || 1); w.flash = 1;
      const dmg = typeof gun.damage === 'function' ? gun.damage(w.power || 10) : 3;
      if (gun.missile) {
        const n = gun.volley || 1, barb = Boolean(gun.volley);
        for (let i = 0; i < n; i++) {
          const a = dir + (barb ? (i - (n - 1) / 2) * .28 : 0), v = (barb ? 200 : 120) * K;
          p.bolts.push({ x: base.x, y: base.y, vx: ship.vx + Math.cos(a) * v, vy: ship.vy + Math.sin(a) * v, a, speed: v, top: (barb ? gun.speed + 220 : 540) * K,
            turn: barb ? 4.2 : 2.6, target: target || nearestFoe(p, base.x, base.y, 9999), life: barb ? 3.4 : 7, dmg, missile: true, barb,
            color: gun.color || '#ffd38a', width: barb ? 2.4 : 3.4, length: barb ? 7 : 12, mine: true });
        }
        run.flight.cue?.(barb ? 'barbs' : 'missile', .85);
      } else {
        const speed = (gun.speed || 900) * K, n = gun.pellets || 1, mx = base.x + Math.cos(dir) * 13 * K, my = base.y + Math.sin(dir) * 13 * K;
        for (let i = 0; i < n; i++) {
          const a = dir + (Math.random() - .5) * 2 * (gun.spread || 0);
          p.bolts.push({ x: mx, y: my, vx: Math.cos(a) * speed + ship.vx, vy: Math.sin(a) * speed + ship.vy, life: reach / speed, dmg,
            color: gun.color || '#78f4ff', width: gun.width || 2.4, length: (gun.length || 14) * K + 6, mine: true });
        }
        run.flight.cue?.(w.sound || 'laser', .85);
      }
      shot = true;
    }
    if (shot) shotFired(p, run);
  }
  // A beam burns the first thing along its line while the trigger is held and the capacitor lasts.
  function beam(p, run, w, trigger, dir, reach, dt) {
    const gun = w.gun, ship = run.ship, cap = ship.cap, tip = run.flight.mount?.(ship, w, .055) || { x: ship.x, y: ship.y };
    if (!trigger || (cap && cap.hp < (gun.drain || 0) * dt)) { w.starved = trigger; w.beam = null; w.beamAcc = 0; return false; }
    if (cap) cap.hp -= (gun.drain || 0) * dt;
    if (!w.beam) run.flight.cue?.('beamOn', .8);
    const dx = Math.cos(dir), dy = Math.sin(dir), st = p.course.station;
    let end = reach, hit = null, craft = null, wall = false;
    for (let d = 0; d < reach; d += 6) {
      const x = tip.x + dx * d, y = tip.y + dy * d;
      if (st && st.solids.some(r => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1)) { end = d; wall = true; break; }
      hit = p.ships.find(s => !s.dead && inside(x, y, s.x, s.y, s.a, s.L, widthOf(s)));
      if (hit) { end = d; break; }
      craft = (run.ships || []).find(c => inside(x, y, c.x, c.y, c.heading ?? -Math.PI / 2, c.h || 80, c.w || 50));
      if (craft) { end = d; break; }
    }
    w.beam = { x0: tip.x, y0: tip.y, x1: tip.x + dx * end, y1: tip.y + dy * end, hit: Boolean(hit || craft || wall), color: gun.color || '#9ff3ff', width: gun.width || 3 };
    if (hit) {
      w.beamAcc = (w.beamAcc || 0) + (typeof gun.damage === 'function' ? gun.damage(w.power || 10) : 6) * dt;
      if ((w.beamTick = (w.beamTick ?? 0) - dt) <= 0) { w.beamTick = .12; damageShip(p, run, hit, w.beamAcc, w.beam.x1, w.beam.y1); w.beamAcc = 0; }
    } else if (craft) hostile(p, run, 'You fired on port traffic.');
    return true;
  }
  function damageShip(p, run, hit, dmg, x, y) {
    hit.hp -= dmg; hit.flash = 1;
    p.blasts.push({ x, y, t: 0, r: 12, spark: true });
    run.flight.sfx?.('armor', x, y, .7);
    hostile(p, run, 'You fired on a patrol ship.');
    if (hit.hp <= 0 && !hit.dead) {
      hit.dead = true;
      p.blasts.push({ x: hit.x, y: hit.y, t: 0, r: hit.L * .7 });
      run.flight.sfx?.('boom', hit.x, hit.y, .9);
      if (!p.ships.some(s => !s.dead)) say(p, 'The last ' + p.call.toLowerCase() + ' ship is down.');
    }
  }

  function fly(p, run, s, dt) {
    const { def } = s, ship = run.ship, st = p.course.station, safe = sheltered(run);
    let tx, ty, speed = def.speed;
    if (p.hostile && !safe) {
      // Circle the target at gun range, each ship on its own side.
      s.orbit += s.side * .45 * dt;
      const reach = def.gun.range * .55;
      tx = ship.x + Math.cos(s.orbit) * reach; ty = ship.y + Math.sin(s.orbit) * reach; speed = def.chase;
    } else if (p.hostile && st) {
      // Waiting outside the gate for the ship to come back out.
      tx = st.CX + s.side * (180 + s.L); ty = st.spineBottom + 200 + s.L * .5; speed = def.chase;
    } else {
      s.phase += def.speed / (Math.PI * (s.loop.rx + s.loop.ry)) * dt;
      const ahead = s.phase + .35;
      tx = s.loop.cx + Math.cos(ahead) * s.loop.rx; ty = s.loop.cy + Math.sin(ahead) * s.loop.ry;
    }
    if (st) tx = st.CX + s.side * Math.max(s.loop.lane + 80, (tx - st.CX) * s.side);
    const dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy) || 1;
    const want = Math.min(speed, d * 1.6), gx = dx / d * want - s.vx, gy = dy / d * want - s.vy, g = Math.hypot(gx, gy) || 1;
    const step = Math.min(g, def.accel * dt);
    s.vx += gx / g * step; s.vy += gy / g * step;
    s.x += s.vx * dt; s.y += s.vy * dt;
    // Patrols stay in open space: clear of the station south of its gate, and inside the approach zone.
    const a = p.area, m = s.L * .6, floor = st ? st.spineBottom + m + 30 : a.y0 + m;
    if (st && (s.x - st.CX) * s.side < s.loop.lane) {
      s.x = st.CX + s.side * s.loop.lane;
      s.vx = 0;
    }
    if (s.x < a.x0 + m || s.x > a.x1 - m) { s.x = clamp(s.x, a.x0 + m, a.x1 - m); s.vx = 0; }
    if (s.y < floor || s.y > a.y1 - m) { s.y = clamp(s.y, floor, a.y1 - m); s.vy = 0; }
    const v = Math.hypot(s.vx, s.vy);
    const face = p.hostile && !safe && Math.hypot(ship.x - s.x, ship.y - s.y) < def.gun.range ? Math.atan2(ship.y - s.y, ship.x - s.x) : v > 12 ? Math.atan2(s.vy, s.vx) : s.a;
    s.a += wrap(face - s.a) * (1 - Math.exp(-3 * dt));
    s.flash = Math.max(0, s.flash - dt * 4);
    // Fire at the target with a little lead.
    s.cd -= dt;
    if (!p.hostile || safe || s.cd > 0) return;
    const range = Math.hypot(ship.x - s.x, ship.y - s.y);
    if (range > def.gun.range) return;
    s.cd = def.gun.every * (.85 + Math.random() * .3);
    const t = range / def.gun.speed, lx = ship.x + ship.vx * t, ly = ship.y + ship.vy * t;
    const n = def.gun.pellets || 1;
    for (let i = 0; i < n; i++) {
      const aim = Math.atan2(ly - s.y, lx - s.x) + (Math.random() - .5) * .16;
      p.bolts.push({ x: s.x + Math.cos(aim) * s.L * .35, y: s.y + Math.sin(aim) * s.L * .35, vx: Math.cos(aim) * def.gun.speed + s.vx * .3,
        vy: Math.sin(aim) * def.gun.speed + s.vy * .3, life: def.gun.range / def.gun.speed * 1.15, dmg: def.gun.damage / n * (n > 1 ? 1.3 : 1),
        color: def.gun.color, width: def.gun.width, length: def.gun.length, mine: false });
    }
    run.flight.sfx?.(def.gun.sound, s.x, s.y, .9);
  }

  // A point against a hull lying along heading `a`, `len` long and `wid` wide.
  function inside(px, py, x, y, a, len, wid) {
    const dx = px - x, dy = py - y, c = Math.cos(a), sn = Math.sin(a);
    return Math.abs(dx * c + dy * sn) < len * .46 && Math.abs(-dx * sn + dy * c) < wid * .42;
  }
  const widthOf = s => s.L * (s.img.naturalWidth && s.img.naturalHeight ? s.img.naturalWidth / s.img.naturalHeight : .66);

  function bolts(p, run, dt) {
    const ship = run.ship, st = p.course.station, safe = sheltered(run), shipW = run.flight.width(ship);
    for (const b of p.bolts) {
      if (b.missile) {
        // A missile turns onto its target and speeds up, like the fight's.
        if (b.target && !b.target.dead) b.a = toward(b.a, Math.atan2(b.target.y - b.y, b.target.x - b.x), b.turn * dt);
        b.speed = Math.min(b.top, b.speed + 420 * K * dt);
        b.vx = b.vx * (1 - dt * 3) + Math.cos(b.a) * b.speed * dt * 3; b.vy = b.vy * (1 - dt * 3) + Math.sin(b.a) * b.speed * dt * 3;
      }
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0) { if (b.missile && !b.barb) p.blasts.push({ x: b.x, y: b.y, t: 0, r: 16 }); continue; }
      if (st && st.solids.some(r => b.x >= r.x0 && b.x <= r.x1 && b.y >= r.y0 && b.y <= r.y1)) { b.life = 0; p.blasts.push({ x: b.x, y: b.y, t: 0, r: 10, spark: true }); continue; }
      if (b.mine) {
        const hit = p.ships.find(s => !s.dead && inside(b.x, b.y, s.x, s.y, s.a, s.L, widthOf(s)));
        if (hit) {
          b.life = 0;
          if (b.missile && !b.barb) { p.blasts.push({ x: b.x, y: b.y, t: 0, r: 22 }); run.flight.sfx?.('boom', b.x, b.y, .5); }
          damageShip(p, run, hit, b.dmg, b.x, b.y);
          continue;
        }
        const craft = (run.ships || []).find(c => inside(b.x, b.y, c.x, c.y, c.heading ?? -Math.PI / 2, c.h || 80, c.w || 50));
        if (craft) {
          b.life = 0; p.blasts.push({ x: b.x, y: b.y, t: 0, r: 12, spark: true });
          run.flight.sfx?.('armor', b.x, b.y, .7);
          hostile(p, run, 'You fired on port traffic.');
        }
      } else if (!safe && inside(b.x, b.y, ship.x, ship.y, ship.a, ship.L, shipW)) {
        b.life = 0;
        const dmg = Math.min(p.hull, b.dmg);
        p.hull -= dmg; p.record.damage += dmg;
        p.blasts.push({ x: b.x, y: b.y, t: 0, r: 14, spark: true });
        run.shake = Math.max(run.shake || 0, .35);
        run.flight.cue?.('hull', .9);
      }
    }
    p.bolts = p.bolts.filter(b => b.life > 0);
    for (const e of p.blasts) e.t += dt;
    p.blasts = p.blasts.filter(e => e.t < (e.spark ? .35 : 1.1));
  }

  // One frame of the patrol. Returns an outcome for the run, or ''.
  function step(p, run, dt) {
    p.lastRun = run;
    if (!dt) return '';
    p.t += dt;
    const safe = sheltered(run);
    const cap = run.ship.cap;
    if (cap) cap.hp = Math.min(cap.max, cap.hp + (cap.regen || 0) * dt);
    if (!safe && !run.outcome && p.guns.length) fire(p, run, dt);
    else for (const w of p.guns) { w.beam = null; w.flash = Math.max(0, (w.flash || 0) - dt * 6); }
    for (const s of p.ships) if (!s.dead) fly(p, run, s, dt);
    bolts(p, run, dt);
    if (p.hostile && !safe && !p.spotted && p.ships.some(s => !s.dead)) {
      p.spotted = true;
      if (!p.radio || p.t - p.radio.t > 3) say(p, p.call + ': ' + p.callsign + ', you are targeted. ' + (run.departing ? 'Clear out.' : p.course.name + ' will not take you.'));
    }
    if (p.hull <= 0) return 'Hit by patrol fire: the ' + p.call + ' shot you down';
    if (p.hostile && !run.departing && run.inside) return 'Gate sealed: ' + p.course.name + ' refuses a ship its patrol has targeted';
    return '';
  }

  const crafts = p => p.ships.filter(s => !s.dead);

  function draw(ctx, p, run, hullScale = 1) {
    ctx.save();
    for (const e of p.blasts) {
      const k = e.t / (e.spark ? .35 : 1.1), r = e.r * (e.spark ? .6 + k : .4 + k * 1.4);
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = e.spark ? '#fff2c0' : '#ff9a4a';
      ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, TAU); ctx.fill();
      if (!e.spark) { ctx.strokeStyle = '#ffd38a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(e.x, e.y, r * 1.4, 0, TAU); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
    for (const s of p.ships) {
      if (s.dead || !s.img.complete || !s.img.naturalWidth) continue;
      const w = widthOf(s);
      ctx.save();
      ctx.translate(s.x, s.y); ctx.scale(hullScale, hullScale); ctx.rotate(s.a + Math.PI / 2);
      const glow = ctx.createRadialGradient(0, s.L * .46, 0, 0, s.L * .46, s.L * .22);
      glow.addColorStop(0, s.def.glow + 'cc'); glow.addColorStop(1, s.def.glow + '00');
      ctx.fillStyle = glow; ctx.fillRect(-s.L * .3, s.L * .2, s.L * .6, s.L * .5);
      ctx.drawImage(s.img, -w / 2, -s.L / 2, w, s.L);
      if (s.flash > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = s.flash * .45; ctx.drawImage(s.img, -w / 2, -s.L / 2, w, s.L); }
      ctx.restore();
      // Targeting brackets: red once the patrol is hostile.
      if (p.hostile) {
        const r = s.L * hullScale * .55;
        ctx.strokeStyle = '#ff5a4a'; ctx.lineWidth = 2;
        for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          ctx.beginPath(); ctx.moveTo(s.x + i * r, s.y + j * r * .6); ctx.lineTo(s.x + i * r, s.y + j * r); ctx.lineTo(s.x + i * r * .6, s.y + j * r); ctx.stroke();
        }
      }
    }
    ctx.lineCap = 'round';
    for (const w of p.guns) {
      const bm = w.beam;
      if (!bm) continue;
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = bm.color; ctx.shadowColor = bm.color; ctx.shadowBlur = 12;
      ctx.globalAlpha = .35; ctx.lineWidth = bm.width * 3; ctx.beginPath(); ctx.moveTo(bm.x0, bm.y0); ctx.lineTo(bm.x1, bm.y1); ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineWidth = bm.width; ctx.strokeStyle = '#f4ffff'; ctx.beginPath(); ctx.moveTo(bm.x0, bm.y0); ctx.lineTo(bm.x1, bm.y1); ctx.stroke();
      if (bm.hit) { ctx.fillStyle = bm.color; ctx.beginPath(); ctx.arc(bm.x1, bm.y1, bm.width * 2 + Math.random() * 3, 0, TAU); ctx.fill(); }
      ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0;
    }
    for (const b of p.bolts) {
      const v = Math.hypot(b.vx, b.vy) || 1;
      ctx.strokeStyle = b.color; ctx.lineWidth = b.width; ctx.shadowColor = b.color; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx / v * b.length, b.y - b.vy / v * b.length); ctx.stroke();
    }
    ctx.restore();
  }

  function wrapText(ctx, text, width) {
    const lines = [];
    let line = '';
    for (const word of text.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width > width && line) { lines.push(line); line = word; } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }
  // Bottom left: the patrol's last call, then weapons, patrol status and hull.
  function hud(ctx, p, run) {
    const safe = sheltered(run), alive = p.ships.filter(s => !s.dead).length;
    // 220 wide keeps it clear of the port comms box, which spans the middle 640 pixels.
    const x = 14, w = 220, h = 66, y = H - h - 14;
    ctx.save();
    ctx.fillStyle = '#07121cf0'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = p.hostile ? '#ff5a4acc' : '#587180'; ctx.lineWidth = 1.5; ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
    ctx.font = '700 11px monospace';
    ctx.fillStyle = safe ? '#8da1ad' : p.guns.length ? '#9bffe5' : '#8da1ad';
    ctx.fillText(!p.guns.length ? 'NO WEAPONS FITTED' : safe ? 'WEAPONS LOCKED' + (run.inside ? ' · INSIDE' : ' · ON PAD') : 'WEAPONS ARMED · L/R MOUSE', x + 10, y + 18, w - 20);
    ctx.fillStyle = p.hostile ? '#ff8a7a' : p.warned != null ? '#ffd38a' : p.ink;
    ctx.fillText(!p.ships.length ? 'NO PATROL' : !alive ? 'PATROL DOWN' : (p.call.toUpperCase() + ' ×' + alive + ' · ' +
      (p.hostile ? 'HOSTILE' : p.warned != null ? 'WARNED' : 'WATCHING')), x + 10, y + 36, w - 20);
    const k = clamp(p.hull / p.hullMax, 0, 1);
    ctx.fillStyle = '#1d2a33'; ctx.fillRect(x + 10, y + 46, w - 80, 8);
    ctx.fillStyle = k > .5 ? '#7fe0a0' : k > .25 ? '#ffd38a' : '#ff6a5a'; ctx.fillRect(x + 10, y + 46, (w - 80) * k, 8);
    ctx.fillStyle = '#c9d4dc'; ctx.fillText('HULL ' + Math.ceil(p.hull), x + w - 62, y + 54);
    const cap = run.ship.cap;
    if (cap) { ctx.fillStyle = '#1d2a33'; ctx.fillRect(x + 10, y + 57, w - 80, 4); ctx.fillStyle = '#e8d36a'; ctx.fillRect(x + 10, y + 57, (w - 80) * clamp(cap.hp / cap.max, 0, 1), 4); }
    const r = p.radio;
    if (r) {
      const age = p.t - r.t, fade = clamp((9 - age) / 1.2, 0, 1);
      if (fade > 0) {
        ctx.globalAlpha = fade;
        ctx.font = '600 13px system-ui,sans-serif';
        const lines = wrapText(ctx, r.text.slice(0, Math.floor(age * 70)), w - 20), rh = 14 + lines.length * 17;
        ctx.fillStyle = '#08111aeb'; ctx.fillRect(x, y - rh - 8, w, rh);
        ctx.strokeStyle = p.hostile ? '#ff5a4a99' : '#6fb8ff88'; ctx.strokeRect(x + .5, y - rh - 7.5, w - 1, rh - 1);
        ctx.fillStyle = '#e6eef4';
        lines.forEach((line, i) => ctx.fillText(line, x + 10, y - rh + 10 + i * 17));
      }
    }
    ctx.restore();
  }

  return { start, step, draw, hud, pointer, crafts, sheltered, SHIPS, FACTIONS };
})();
globalThis.FrontierPatrols = FrontierPatrols;
