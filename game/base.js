'use strict';
// Homebase: an isometric colony plot with textured, animated facilities.

let baseView = 'factory';
const logistics = Frontier.logistics;
const yard = {
  selected: 'dock', menu: false, mode: null, camera: null, userCamera: false, hover: null, cursor: null,
  canvas: null, ctx: null, dpr: 1, running: false, last: 0, t: 0, particles: [], patterns: null, patternCtx: null,
  pointers: new Map(), drag: null, focusRing: false, picks: [], structureKey: '',
};
const equipmentPaint = {
  dock:'#e3b678',garage:'#c7b48c',factory:'#d39360',depot:'#a1ad93',shipyard:'#e5ba6f',
  power:'#d5a84a',scanner:'#9caed0',trade:'#ceaa77',refinery:'#b78364',lab:'#9bb4a4',beacon:'#ace0c9',
  wormhole:'#b4a3ff',solar:'#ffc180',turrets:'#c9786a',shield:'#8fb8e8',rig:'#d8a23a',drill:'#b08868',atmos:'#7fc4b0',
};
const facilityHeight = { dock:1.75, garage:1.25, factory:1.3, depot:1.35, shipyard:2.15, power:1.45, scanner:1.75, trade:.9,
  refinery:1.65, lab:1.2, beacon:2.9, turrets:1.1, shield:1.6, rig:1, drill:2.2, atmos:1.4 };
const worldLooks = {
  Rocky: { ground:['#4f4840','#7a6f61','#a8977d'], sky:['#1a1d26','#4a4037'], rock:'#6e655a', kind:'rock' },
  'Ice world': { ground:['#6f8ea3','#a9c4ce','#e4f2f5'], sky:['#122033','#56738c'], rock:'#8fa9b8', kind:'ice' },
  Desert: { ground:['#7a5434','#b0804d','#e0b47c'], sky:['#2b1c18','#8a5a3a'], rock:'#8d6a4b', kind:'sand' },
  'Ocean world': { ground:['#1c4855','#2f7380','#79b6ad'], sky:['#0e1c2a','#2d5866'], rock:'#4d5a5c', kind:'water' },
  'Barren / Airless': { ground:['#3f3f42','#68676a','#9a989a'], sky:['#07080c','#1d1f26'], rock:'#5d5c60', kind:'dust' },
  'Volcanic / Magma': { ground:['#1d1716','#3b2f2b','#5d4b43'], sky:['#1a0c0a','#5a2414'], rock:'#3a302c', kind:'lava' },
  'Toxic / Greenhouse': { ground:['#4d4a22','#7e7a36','#b8b05a'], sky:['#262410','#6d6a2a'], rock:'#5e5a33', kind:'toxic' },
  'Anomalous / Ruin': { ground:['#3b3348','#5f5470','#8f80a3'], sky:['#120e1c','#3c2d52'], rock:'#5a4f6a', kind:'rock' },
  'Iron world': { ground:['#4a2e22','#7a4a33','#a86f4d'], sky:['#1d1210','#5a3424'], rock:'#6b4231', kind:'rock' },
  'Ammonia ocean world': { ground:['#1f4a4d','#3f7d78','#8cc4b5'], sky:['#0f2224','#3a6660'], rock:'#4f6461', kind:'water' },
  'Ammonia terrestrial world': { ground:['#3f5a55','#6a8a7e','#a5c2b0'], sky:['#122422','#456c62'], rock:'#5c7068', kind:'ice' },
  'Earthlike world': { ground:['#2e4a26','#4f7a3a','#8fae62'], sky:['#122238','#4f7fa8'], rock:'#6c6a5d', kind:'grass' },
};
const TW = 64, TH = 32, ZS = 36, TEX = 32;
const VX = [TW / 2, TH / 2], VY = [-TW / 2, TH / 2];
const P = (x, y, z = 0) => [(x - y) * TW / 2, (x + y) * TH / 2 - z * ZS];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = v => Math.max(0, Math.min(1, v));
const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgbStr = (c, a = 1) => 'rgba(' + c.map(v => Math.round(Math.max(0, Math.min(255, v)))).join(',') + ',' + a + ')';
const mixRgb = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Procedural textures ----------
function seeded(key) {
  let h = 1779033703 ^ key.length;
  for (let i = 0; i < key.length; i++) { h = Math.imul(h ^ key.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  return () => { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
function noiseField(size, rand, octaves) {
  const out = new Float32Array(size * size);
  let total = 0;
  for (const [cells, weight] of octaves) {
    const grid = Float32Array.from({ length: cells * cells }, rand);
    total += weight;
    for (let y = 0; y < size; y++) {
      const gy = y / size * cells, iy = Math.floor(gy), fy = gy - iy, sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < size; x++) {
        const gx = x / size * cells, ix = Math.floor(gx), fx = gx - ix, sx = fx * fx * (3 - 2 * fx);
        const a = grid[iy % cells * cells + ix % cells], b = grid[iy % cells * cells + (ix + 1) % cells];
        const c = grid[(iy + 1) % cells * cells + ix % cells], d = grid[(iy + 1) % cells * cells + (ix + 1) % cells];
        out[y * size + x] += lerp(lerp(a, b, sx), lerp(c, d, sx), sy) * weight;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}
function surface(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}
const wrapped = (size, fn) => { for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) fn(ox, oy); };
const textureCache = new Map();
function cachedTexture(key, make) {
  if (!textureCache.has(key)) textureCache.set(key, make());
  return textureCache.get(key);
}
function terrainTexture(look, key) {
  return cachedTexture('terrain:' + key, () => {
    const size = 256, [c, ctx] = surface(size), rand = seeded(key);
    const n = noiseField(size, rand, [[4, .45], [8, .3], [16, .15], [48, .1]]);
    const [dark, base, light] = look.ground.map(hexRgb);
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < n.length; i++) {
      const x = i % size, y = Math.floor(i / size);
      let t = n[i];
      if (look.kind === 'sand') t = t * .75 + (.5 + .5 * Math.sin((y + x * .35 + n[i] * 60) * .3)) * .25;
      if (look.kind === 'ice') t = t * .85 + .15 * (.5 + .5 * Math.sin((x - y * .2 + n[i] * 30) * .09));
      const color = t < .5 ? mixRgb(dark, base, t * 2) : mixRgb(base, light, (t - .5) * 2);
      const grain = (rand() - .5) * (look.kind === 'ice' ? 6 : 16);
      img.data.set([color[0] + grain, color[1] + grain, color[2] + grain, 255], i * 4);
    }
    ctx.putImageData(img, 0, 0);
    const r = seeded(key + '/features');
    if (look.kind === 'rock' || look.kind === 'lava' || look.kind === 'dust') {
      for (let i = 0; i < (look.kind === 'dust' ? 5 : 14); i++) {
        const x = r() * size, y = r() * size, len = 20 + r() * 50;
        wrapped(size, (ox, oy) => {
          ctx.strokeStyle = look.kind === 'lava' ? 'rgba(255,110,40,.75)' : 'rgba(0,0,0,.28)';
          ctx.lineWidth = look.kind === 'lava' ? 1.6 : 1;
          ctx.beginPath(); ctx.moveTo(x + ox, y + oy);
          let px = x, py = y, a = r() * Math.PI * 2;
          for (let k = 0; k < 6; k++) { a += (r() - .5) * 1.2; px += Math.cos(a) * len / 6; py += Math.sin(a) * len / 6; ctx.lineTo(px + ox, py + oy); }
          ctx.stroke();
        });
      }
    }
    if (look.kind === 'dust') {
      for (let i = 0; i < 9; i++) {
        const x = r() * size, y = r() * size, rad = 5 + r() * 16;
        wrapped(size, (ox, oy) => {
          ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(x + ox, y + oy, rad, rad * .8, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.ellipse(x + ox, y + oy + 1, rad, rad * .8, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        });
      }
    }
    if (look.kind === 'grass' || look.kind === 'toxic') {
      for (let i = 0; i < 600; i++) {
        const x = r() * size, y = r() * size;
        ctx.strokeStyle = look.kind === 'grass' ? 'rgba(170,210,110,.35)' : 'rgba(210,220,90,.3)';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - .5) * 3, y - 2 - r() * 3); ctx.stroke();
      }
    }
    if (look.kind === 'toxic') {
      for (let i = 0; i < 6; i++) {
        const x = r() * size, y = r() * size, rad = 8 + r() * 14;
        wrapped(size, (ox, oy) => { ctx.fillStyle = 'rgba(60,70,20,.45)'; ctx.beginPath(); ctx.ellipse(x + ox, y + oy, rad, rad * .6, 0, 0, Math.PI * 2); ctx.fill(); });
      }
    }
    for (let i = 0; i < 260; i++) {
      const x = r() * size, y = r() * size;
      ctx.fillStyle = r() < .5 ? 'rgba(0,0,0,.25)' : 'rgba(255,255,255,.12)';
      ctx.fillRect(x, y, 1 + r() * 1.5, 1 + r() * 1.5);
    }
    return c;
  });
}
function metalTexture() {
  return cachedTexture('metal', () => {
    const size = 128, [c, ctx] = surface(size), rand = seeded('metal-plates');
    const n = noiseField(size, rand, [[8, .6], [32, .4]]);
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < n.length; i++) { const v = 150 + (n[i] - .5) * 40 + (rand() - .5) * 10; img.data.set([v, v, v, 255], i * 4); }
    ctx.putImageData(img, 0, 0);
    for (let row = 0; row < 4; row++) {
      const y = row * 32, offset = row % 2 ? 32 : 0;
      const grime = ctx.createLinearGradient(0, y, 0, y + 32);
      grime.addColorStop(0, 'rgba(255,255,255,.06)'); grime.addColorStop(1, 'rgba(0,0,0,.14)');
      ctx.fillStyle = grime; ctx.fillRect(0, y, size, 32);
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, y, size, 1);
      ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(0, y + 1, size, 1);
      for (let x = offset; x < size + 64; x += 64) {
        ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(x % size, y, 1, 32);
        ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect((x + 1) % size, y, 1, 32);
        for (let k = 4; k < 32; k += 9) {
          ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect((x + 4) % size, y + k, 2, 2);
          ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect((x + 4) % size, y + k, 1, 1);
        }
      }
    }
    for (let i = 0; i < 18; i++) {
      ctx.strokeStyle = 'rgba(255,255,255,' + (.05 + rand() * .08) + ')';
      const x = rand() * size, y = rand() * size;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - .5) * 30, y + (rand() - .5) * 8); ctx.stroke();
    }
    return c;
  });
}
function corrugatedTexture() {
  return cachedTexture('corrugated', () => {
    const size = 64, [c, ctx] = surface(size), rand = seeded('corrugated');
    for (let x = 0; x < size; x++) {
      const v = 135 + Math.sin(x / 8 * Math.PI * 2) * 32;
      ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; ctx.fillRect(x, 0, 1, size);
    }
    for (let i = 0; i < 300; i++) { ctx.fillStyle = 'rgba(0,0,0,' + rand() * .12 + ')'; ctx.fillRect(rand() * size, rand() * size, 2, 2); }
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(0, 31, size, 1); ctx.fillRect(0, 63, size, 1);
    return c;
  });
}
function concreteTexture() {
  return cachedTexture('concrete', () => {
    const size = 128, [c, ctx] = surface(size), rand = seeded('concrete');
    const n = noiseField(size, rand, [[6, .5], [24, .3], [64, .2]]);
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < n.length; i++) { const v = 128 + (n[i] - .5) * 46 + (rand() - .5) * 14; img.data.set([v, v * .99, v * .96, 255], i * 4); }
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(0, 0, size, 1); ctx.fillRect(0, 0, 1, size); ctx.fillRect(0, 64, size, 1); ctx.fillRect(64, 0, 1, size);
    for (let i = 0; i < 7; i++) {
      const x = rand() * size, y = rand() * size, r = 6 + rand() * 14;
      wrapped(size, (ox, oy) => {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, 'rgba(30,25,20,.18)'); g.addColorStop(1, 'rgba(30,25,20,0)');
        ctx.fillStyle = g; ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      });
    }
    return c;
  });
}
function hazardTexture() {
  return cachedTexture('hazard', () => {
    const [c, ctx] = surface(32);
    ctx.fillStyle = '#20201c'; ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#e6b43c';
    for (const o of [-32, 0, 32]) { ctx.beginPath(); ctx.moveTo(o, 32); ctx.lineTo(o + 16, 32); ctx.lineTo(o + 48, 0); ctx.lineTo(o + 32, 0); ctx.closePath(); ctx.fill(); }
    return c;
  });
}
function glassTexture() {
  return cachedTexture('glass', () => {
    const [c, ctx] = surface(64);
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, '#2b4a5e'); g.addColorStop(1, '#0d1a24');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = 'rgba(190,230,255,.18)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-10, 50); ctx.lineTo(40, -6); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, 64, 2); ctx.fillRect(0, 0, 2, 64); ctx.fillRect(31, 0, 2, 64);
    return c;
  });
}
function deckTexture() {
  return cachedTexture('deck', () => {
    const [c, ctx] = surface(64);
    ctx.fillStyle = '#5a6168'; ctx.fillRect(0, 0, 64, 64);
    for (let y = 2; y < 64; y += 8) for (let x = 2; x < 64; x += 8) { ctx.fillStyle = '#2a2f35'; ctx.fillRect(x, y, 5, 5); ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(x, y + 5, 5, 1); }
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(0, 0, 64, 1); ctx.fillRect(0, 0, 1, 64);
    return c;
  });
}
function waterTexture(look) {
  return cachedTexture('water:' + look.ground[1], () => {
    const size = 128, [c, ctx] = surface(size), rand = seeded('water' + look.ground[1]);
    const n = noiseField(size, rand, [[4, .5], [16, .5]]);
    const [dark, base, light] = look.ground.map(hexRgb);
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < n.length; i++) {
      const y = Math.floor(i / size), x = i % size;
      const wave = .5 + .5 * Math.sin((x + y * 2 + n[i] * 50) * .2);
      const color = mixRgb(mixRgb(dark, base, n[i]), light, wave * wave * .35);
      img.data.set([...color, 255], i * 4);
    }
    ctx.putImageData(img, 0, 0);
    return c;
  });
}
// Tinted copies of greyscale textures for each paint colour.
function tinted(source, color, key) {
  return cachedTexture('tint:' + key + ':' + color, () => {
    const [c, ctx] = surface(source.width);
    ctx.drawImage(source, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = color; ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = 'rgba(40,40,40,.35)'; ctx.fillRect(0, 0, c.width, c.height);
    return c;
  });
}
function pattern(name, color) {
  if (yard.patternCtx !== yard.ctx) { yard.patterns = new Map(); yard.patternCtx = yard.ctx; }
  const key = name + ':' + (color || '');
  if (!yard.patterns.has(key)) {
    const source = name === 'metal' ? tinted(metalTexture(), color || '#9aa1aa', 'metal') :
      name === 'roof' ? tinted(corrugatedTexture(), color || '#8d949c', 'roof') :
      name === 'concrete' ? concreteTexture() : name === 'hazard' ? hazardTexture() : name === 'glass' ? glassTexture() :
      name === 'deck' ? deckTexture() : null;
    yard.patterns.set(key, yard.ctx.createPattern(source, 'repeat'));
  }
  return yard.patterns.get(key);
}

// ---------- Drawing primitives (scene coordinates) ----------
function quadTex(o, ex, ey, u, v, fill, shade, decorate) {
  const ctx = yard.ctx;
  ctx.save();
  ctx.transform(ex[0] / TEX, ex[1] / TEX, ey[0] / TEX, ey[1] / TEX, o[0], o[1]);
  ctx.fillStyle = fill; ctx.fillRect(0, 0, u * TEX, v * TEX);
  if (shade) { ctx.fillStyle = shade; ctx.fillRect(0, 0, u * TEX, v * TEX); }
  decorate?.(ctx, u * TEX, v * TEX);
  ctx.restore();
}
function polygon(points, fill, stroke, width = .7) {
  const ctx = yard.ctx;
  ctx.beginPath();
  points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}
function windowsDecor(seedKey, color, rows) {
  return (ctx, w, h) => {
    const r = seeded(seedKey);
    for (const row of rows) for (let x = 5; x < w - 8; x += 13) {
      if (r() < .22) continue;
      const flicker = r() < .08 && Math.sin(yard.t * 7 + x) > .6 ? .35 : 1;
      ctx.fillStyle = color; ctx.globalAlpha = flicker;
      ctx.fillRect(x, row * h, 7, 5);
      ctx.globalAlpha = 1;
    }
  };
}
function box(x, y, z, w, d, h, mat = {}) {
  const fill = mat.fill || pattern(mat.tex || 'metal', mat.tint);
  const topFill = mat.top ? pattern(mat.top, mat.topTint || mat.tint) : fill;
  quadTex(P(x, y + d, z + h), VX, [0, ZS], w, h, fill, 'rgba(0,0,0,' + (mat.dim ?? .16) + ')', mat.left);
  quadTex(P(x + w, y, z + h), VY, [0, ZS], d, h, fill, 'rgba(0,0,0,' + ((mat.dim ?? .16) + .22) + ')', mat.right);
  quadTex(P(x, y, z + h), VX, VY, w, d, topFill, mat.topShade || null, mat.topDecor);
  const line = 'rgba(10,12,16,.55)';
  polygon([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], null, 'rgba(255,255,255,.16)', .6);
  polygon([P(x + w, y, z + h), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z), P(x, y + d, z + h)], null, line, .6);
  const ctx = yard.ctx;
  ctx.strokeStyle = line; ctx.beginPath(); ctx.moveTo(...P(x + w, y + d, z + h)); ctx.lineTo(...P(x + w, y + d, z)); ctx.stroke();
}
function ellipseAt(x, y, z, r) { const c = P(x, y, z); return [c[0], c[1], r * Math.SQRT2 * TW / 2, r * Math.SQRT2 * TH / 2]; }
function frustum(x, y, z0, z1, r0, r1, color, opts = {}) {
  const ctx = yard.ctx;
  const [bx, by, brx, bry] = ellipseAt(x, y, z0, r0), [tx, ty, trx, try_] = ellipseAt(x, y, z1, r1);
  const c = hexRgb(color);
  const g = ctx.createLinearGradient(Math.min(bx - brx, tx - trx), 0, Math.max(bx + brx, tx + trx), 0);
  g.addColorStop(0, rgbStr(mixRgb(c, [0, 0, 0], .55))); g.addColorStop(.32, rgbStr(mixRgb(c, [255, 255, 255], .18)));
  g.addColorStop(.62, rgbStr(c)); g.addColorStop(1, rgbStr(mixRgb(c, [0, 0, 0], .62)));
  ctx.beginPath();
  ctx.moveTo(tx - trx, ty); ctx.lineTo(bx - brx, by);
  ctx.ellipse(bx, by, brx, bry, 0, Math.PI, 0, true);
  ctx.lineTo(tx + trx, ty);
  ctx.ellipse(tx, ty, trx, try_, 0, 0, Math.PI, true);
  ctx.closePath(); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(10,12,16,.5)'; ctx.lineWidth = .6; ctx.stroke();
  for (const ring of opts.rings || []) {
    const [rx, ry, rrx, rry] = ellipseAt(x, y, lerp(z0, z1, ring), lerp(r0, r1, ring));
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(rx, ry, rrx, rry, 0, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.ellipse(rx, ry + 1, rrx, rry, 0, .2, Math.PI - .2); ctx.stroke();
  }
  if (opts.open) {
    ctx.fillStyle = rgbStr(mixRgb(c, [0, 0, 0], .2)); ctx.beginPath(); ctx.ellipse(tx, ty, trx, try_, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(10,10,12,.85)'; ctx.beginPath(); ctx.ellipse(tx, ty + 1, trx * .82, try_ * .78, 0, 0, Math.PI * 2); ctx.fill();
  } else if (!opts.noCap) {
    ctx.fillStyle = rgbStr(mixRgb(c, [255, 255, 255], .12)); ctx.beginPath(); ctx.ellipse(tx, ty, trx, try_, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(10,12,16,.5)'; ctx.stroke();
  }
}
const cylinder = (x, y, z, r, h, color, opts) => frustum(x, y, z, z + h, r, r, color, opts);
function dome(x, y, z, r, color, alpha = 1, glowColor) {
  const ctx = yard.ctx;
  const [cx, cy, rx, ry] = ellipseAt(x, y, z, r);
  const height = r * ZS * 1.15;
  ctx.save(); ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(cx - rx * .35, cy - height * .6, 2, cx, cy - height * .3, rx * 1.2);
  g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(.25, color); g.addColorStop(1, rgbStr(mixRgb(hexRgb(color), [0, 0, 0], .55)));
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI); ctx.ellipse(cx, cy, rx, height, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = g; ctx.fill();
  ctx.restore();
  if (glowColor) light(x, y, z + r * .5, glowColor, r * 1.4, .35 + .15 * Math.sin(yard.t * 2));
  ctx.strokeStyle = 'rgba(200,240,255,.35)'; ctx.lineWidth = .7;
  for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.ellipse(cx, cy, rx * k / 4, height, 0, Math.PI, Math.PI * 2); ctx.stroke(); }
  ctx.beginPath(); ctx.ellipse(cx, cy - height * .45, rx * .88, ry * .7, 0, 0, Math.PI * 2); ctx.stroke();
}
function light(x, y, z, color, size = .25, alpha = 1) {
  if (alpha <= 0) return;
  const ctx = yard.ctx, [cx, cy] = P(x, y, z), r = size * TW;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  const c = hexRgb(color);
  g.addColorStop(0, rgbStr(c, alpha)); g.addColorStop(.25, rgbStr(c, alpha * .45)); g.addColorStop(1, rgbStr(c, 0));
  ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
}
const blink = (period, offset = 0, duty = .18) => ((yard.t + offset) % period) / period < duty ? 1 : .08;
function line3(points, color, width = 1) {
  const ctx = yard.ctx;
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
  points.forEach((p, i) => { const s = P(...p); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); });
  ctx.stroke();
}
function emit(x, y, z, kind, rate) {
  if (reducedMotion()) return;
  if (Math.random() > rate * yard.dt) return;
  const steam = kind === 'steam';
  yard.particles.push({ x: x + (Math.random() - .5) * .1, y: y + (Math.random() - .5) * .1, z, vx: .08 + Math.random() * .05, vy: -.03,
    vz: steam ? .55 : .4, age: 0, life: steam ? 3.6 : 2.8, size: steam ? .22 : .15, kind });
}
function hazardBand(x, y, z, w, d) {
  quadTex(P(x, y, z), VX, VY, w, d, pattern('hazard'));
}

// ---------- Facilities ----------
function shipModel(cx, cy, z, hullIndex, alpha = 1) {
  const ctx = yard.ctx;
  ctx.save(); ctx.globalAlpha *= alpha;
  const [sx, sy] = P(cx, cy, 0);
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(sx, sy + 2, 52, 20, 0, 0, Math.PI * 2); ctx.fill();
  const big = hullIndex >= 2, slim = hullIndex === 1;
  const len = big ? 1.6 : 1.35, wid = slim ? .26 : big ? .46 : .34, ht = big ? .36 : .27;
  const body = '#c4c8cd', accent = hullIndex === 3 ? '#b85a48' : hullIndex === 2 ? '#d09a4a' : '#5a8cc0';
  const wing = (side) => {
    const y0 = cy + side * wid / 2, y1 = cy + side * (wid / 2 + (big ? .45 : .62));
    const pts = [P(cx - len * .35, y0, z + .22), P(cx + len * .15, y0, z + .22), P(cx - len * .18, y1, z + .2), P(cx - len * .5, y1, z + .2)];
    polygon(pts, pattern('metal', '#9aa3ad'), 'rgba(10,12,16,.6)');
    polygon([pts[2], pts[3], P(cx - len * .5, y1 - side * .08, z + .2), P(cx - len * .2, y1 - side * .08, z + .2)], accent);
  };
  wing(-1);
  box(cx - len * .62, cy - .22, z + .1, .24, .14, .14, { tint: '#6b727c' });
  box(cx - len / 2, cy - wid / 2, z + .1, len * .82, wid, ht, { tint: body, left: (c, w, h) => { c.fillStyle = accent; c.fillRect(0, h * .55, w, 3); } });
  box(cx + len * .32, cy - wid * .36, z + .12, len * .2, wid * .72, ht * .78, { tint: body });
  box(cx + len * .14, cy - wid * .3, z + .1 + ht, len * .2, wid * .6, .07, { fill: pattern('glass') });
  if (big) for (let k = 0; k < 3; k++) box(cx - len * .4 + k * .3, cy - wid / 2 + .04, z + .1 + ht, .24, wid - .08, .14, { tint: ['#c8743a', '#3f8f8a', '#8b8f9a'][k] });
  if (hullIndex === 3) { cylinder(cx, cy, z + .1 + ht, .1, .08, '#5b5f66'); line3([[cx, cy, z + .22 + ht], [cx + .35, cy, z + .24 + ht]], '#2a2d33', 2); }
  box(cx - len * .62, cy + .08, z + .1, .24, .14, .14, { tint: '#6b727c' });
  wing(1);
  light(cx - len * .64, cy - .15, z + .17, '#7fc8ff', .2, .55);
  light(cx - len * .64, cy + .15, z + .17, '#7fc8ff', .2, .55);
  light(cx + len * .5, cy, z + .2, '#ffffff', .1, blink(1.6, cx));
  ctx.restore();
}
// The real ship, rendered from its hull assembly with an orthographic camera matching the plot.
const SHIP_YAW = Math.PI * .75;
function padShip(cx, cy, z) {
  const ctx = yard.ctx, assembly = F.modules.assemblyOf(state), L = ShipMesh.layoutOf(assembly);
  const [sx, sy] = P(cx, cy, z);
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(sx, sy + 3, 48, 20, 0, 0, Math.PI * 2); ctx.fill();
  ShipMesh.drawIso(ctx, assembly, F.modules.paintOf(state), sx, sy, 95 / L.length, { t: yard.t, yaw: SHIP_YAW, static: reducedMotion(),
    weapons: F.modules.layout(state).weapons.map(tier => tier === null || tier === undefined ? null : F.weapons[tier].type) });
}
function slipwayShip(cx, cy, z, hullIndex, progress) {
  const assembly = F.modules.presetAssembly(hullIndex), L = ShipMesh.layoutOf(assembly);
  const [sx, sy] = P(cx, cy, z);
  ShipMesh.drawIso(yard.ctx, assembly, { ...F.modules.defaultPaint, primary: '#9aa3ad', secondary: '#7d848d', trim: '#5b5f66', registry: '' }, sx, sy, 120 / L.length,
    { progress, yaw: SHIP_YAW, plume: 0, t: yard.t, static: true });
}
const designs = {
  dock(b) {
    const { level } = b;
    box(.45, .45, 0, 2.45, 2.45, .14, { tex: 'concrete', top: 'concrete', topShade: 'rgba(20,22,26,.55)',
      topDecor: (c, w, h) => {
        c.strokeStyle = '#e6b43c'; c.lineWidth = 3; c.beginPath(); c.arc(w / 2, h / 2, w * .32, 0, Math.PI * 2); c.stroke();
        c.lineWidth = 4; c.beginPath(); c.moveTo(w * .38, h * .36); c.lineTo(w * .38, h * .64); c.moveTo(w * .62, h * .36); c.lineTo(w * .62, h * .64);
        c.moveTo(w * .38, h * .5); c.lineTo(w * .62, h * .5); c.stroke();
        c.fillStyle = pattern('hazard'); c.fillRect(0, 0, w, 4); c.fillRect(0, h - 4, w, 4); c.fillRect(0, 0, 4, h); c.fillRect(w - 4, 0, 4, h);
      } });
    for (const [x, y] of [[.55, .55], [2.8, .55], [.55, 2.8], [2.8, 2.8]]) light(x, y, .16, '#7dff9b', .16, blink(2, x + y * 2, .35));
    cylinder(1.25, .22, 0, .17, .55, '#b9b4a8', { rings: [.3, .7] });
    cylinder(1.75, .22, 0, .17, .55, '#b9b4a8', { rings: [.3, .7] });
    box(.08, 1.35, 0, .3, .9, .45, { tint: equipmentPaint.dock, left: windowsDecor('dock-hut', '#ffd89a', [.35]) });
    box(.08, .08, 0, .55, .55, 1.25, { tint: '#8b8f96', left: windowsDecor('dock-tower', '#ffd89a', [.3, .6]), right: windowsDecor('dock-tower2', '#ffd89a', [.3, .6]) });
    box(.02, .02, 1.25, .67, .67, .3, { fill: pattern('glass'), top: 'metal', topTint: '#6d727a' });
    line3([[.35, .35, 1.55], [.35, .35, 1.95]], '#3a3e45', 1.2);
    light(.35, .35, 1.97, '#ff4a3a', .2, blink(1.4));
    if (level > 1) { box(.7, .1, .14, 1.6, .25, .32, { tint: equipmentPaint.dock }); line3([[1.5, .35, .46], [1.6, 1, .5]], '#4a4f57', 2); }
    if (b.docked) padShip(1.67, 1.67, .14);
  },
  garage(b) {
    const w = b.w, d = b.h, tint = '#8d8679';
    box(.1, .1, 0, w - .2, d - .2, .55, { tint, left: windowsDecor('garage', '#ffd89a', [.35]) });
    const segments = 10, base = .55, rise = .62;
    const arc = k => [lerp(.1, d - .1, (1 - Math.cos(Math.PI * k / segments)) / 2), base + Math.sin(Math.PI * k / segments) * rise];
    for (let k = 0; k < segments; k++) {
      const [v0, z0] = arc(k), [v1, z1] = arc(k + 1);
      const slope = Math.atan2(z1 - z0, v1 - v0);
      const shade = .05 + .35 * clamp01((slope + .4) / 1.6);
      quadTex(P(.1, v0, z0), VX, [P(.1, v1, z1)[0] - P(.1, v0, z0)[0], P(.1, v1, z1)[1] - P(.1, v0, z0)[1]], w - .2, 1, pattern('roof', equipmentPaint.garage), 'rgba(0,0,0,' + shade + ')');
    }
    const end = [P(w - .1, .1, 0), P(w - .1, .1, base), ...Array.from({ length: segments + 1 }, (_, k) => { const [v, z] = arc(k); return P(w - .1, v, z); }), P(w - .1, d - .1, 0)];
    const ctx = yard.ctx;
    ctx.save(); polygon(end); ctx.clip();
    quadTex(P(w - .1, .1, base + rise), VY, [0, ZS], d - .2, base + rise, pattern('metal', tint), 'rgba(0,0,0,.32)');
    ctx.restore();
    polygon(end, null, 'rgba(10,12,16,.6)');
    const door = [P(w - .1, .5, 0), P(w - .1, .5, .78), P(w - .1, d - .5, .78), P(w - .1, d - .5, 0)];
    polygon(door, '#2b2f35', '#e6b43c', 1.4);
    for (let z = .1; z < .78; z += .1) line3([[w - .1, .52, z], [w - .1, d - .52, z]], 'rgba(255,255,255,.08)');
    light(w - .1, d / 2, .85, '#ffcc66', .25, .6);
    if (b.level > 0 && state.home?.ships?.length > 1) light(w - .1, d / 2, .3, '#9fd0ff', .35, .25);
  },
  factory(b) {
    const w = b.w, d = b.h, wall = .75, peak = 1.18, running = b.job;
    box(.1, .1, 0, w - .2, d - .2, wall, { tint: '#8f8a82', left: windowsDecor('factory', running ? '#ffcf7a' : '#7d6d55', [.3, .62]),
      right: (c, ww, hh) => { c.fillStyle = '#2a2d31'; c.fillRect(ww * .3, hh * .35, ww * .4, hh * .65); c.fillStyle = pattern('hazard'); c.fillRect(ww * .3 - 3, hh * .33, ww * .4 + 6, 3); } });
    const sheds = 3;
    for (let i = 0; i < sheds; i++) {
      const u0 = .1 + i * (w - .2) / sheds, u1 = .1 + (i + 1) * (w - .2) / sheds;
      const a = P(u0, .1, wall), bb = P(u1, .1, peak);
      quadTex(a, [(bb[0] - a[0]) / (u1 - u0), (bb[1] - a[1]) / (u1 - u0)], VY, u1 - u0, d - .2, pattern('roof', equipmentPaint.factory), 'rgba(0,0,0,.08)');
      quadTex(P(u1, .1, peak), VY, [0, ZS], d - .2, peak - wall, pattern('glass'), null, (c, ww, hh) => {
        c.fillStyle = running ? 'rgba(255,200,120,' + (.45 + .2 * Math.sin(yard.t * 3 + i)) + ')' : 'rgba(120,160,190,.25)'; c.fillRect(0, 0, ww, hh);
      });
      polygon([P(u0, d - .1, wall), P(u1, d - .1, wall), P(u1, d - .1, peak)], rgbStr(hexRgb('#6f6a62')), 'rgba(10,12,16,.6)');
    }
    for (let k = 0; k < Math.min(3, b.level); k++) {
      const y = .35 + k * .5;
      cylinder(.35, y, wall, .11, .75, '#7c736a', { rings: [.5], open: true });
      emit(.35, y, wall + .8, 'smoke', running ? 3 : .6);
    }
    if (running) light(w * .6, d - .1, .3, '#ffb060', .5, .25 + .1 * Math.sin(yard.t * 9));
  },
  depot(b) {
    const w = b.w, d = b.h, stock = b.stock;
    const colors = ['#c8743a', '#3f8f8a', '#b9b2a3', '#6f7d9c', '#a34a3c', '#5d8a4a'];
    const crane = yard.t * .25 % 2, trolley = .2 + (crane < 1 ? crane : 2 - crane) * 1.3;
    for (const [x, y] of [[.12, .12], [w - .27, .12]]) box(x, y, 0, .15, .15, 1.25, { tint: equipmentPaint.depot });
    const count = Math.max(2, Math.min(9, 2 + stock));
    const slots = [[.35, .35, 0], [.35, .9, 0], [.35, 1.45, 0], [1.15, .35, 0], [1.15, .9, 0], [1.15, 1.45, 0], [.35, .35, .38], [1.15, .9, .38], [.35, 1.45, .38]];
    slots.slice(0, count).sort((a, c) => a[2] - c[2] || (a[0] + a[1]) - (c[0] + c[1])).forEach(([x, y, z], i) =>
      box(x, y, z, .62, .42, .36, { tex: 'roof', tint: colors[(i * 7 + Math.round(x * 3)) % colors.length], top: 'roof' }));
    for (const [x, y] of [[.12, d - .27], [w - .27, d - .27]]) box(x, y, 0, .15, .15, 1.25, { tint: equipmentPaint.depot });
    box(.12, .12, 1.25, .15, d - .24, .1, { tint: '#d6a84a' });
    box(w - .27, .12, 1.25, .15, d - .24, .1, { tint: '#d6a84a' });
    box(.12, trolley, 1.18, w - .24, .18, .1, { tint: '#e0b354' });
    line3([[w / 2, trolley + .09, 1.18], [w / 2, trolley + .09, .55]], '#2a2d33', 1);
    light(w - .2, d - .2, 1.4, '#ff4a3a', .15, blink(1.8, 1));
  },
  shipyard(b) {
    const w = b.w, d = b.h, job = b.job, progress = b.progress;
    box(.15, .15, 0, w - .3, d - .3, .06, { tex: 'concrete', top: 'concrete', topShade: 'rgba(0,0,0,.2)' });
    for (const v of [1.05, 1.95]) box(.3, v, .06, w - .6, .07, .05, { tint: '#3b3f46' });
    const posts = [[.12, .12], [w - .3, .12], [.12, d - .3], [w - .3, d - .3]];
    for (const [x, y] of posts.slice(0, 2)) box(x, y, 0, .18, .18, 1.95, { tint: equipmentPaint.shipyard });
    box(.12, .12, 1.95, .18, d - .24, .14, { tint: '#d8a84d' });
    if (job) {
      const ribs = Math.max(1, Math.ceil(progress * 8));
      slipwayShip(1.5, 1.5, .12, state.home.jobs.shipyard?.index ?? 0, Math.max(.08, progress));
      const spark = Math.floor(yard.t * 6) % ribs;
      light(.55 + spark * .24, 1.5 - .3, .55, '#bfe6ff', .25, Math.random() < .6 ? .9 : .2);
    } else {
      for (const u of [.9, 1.5, 2.1]) box(u, 1.25, .06, .16, .5, .12, { tint: '#5b5f66' });
    }
    const travel = yard.t * .18 % 2, u = .3 + (travel < 1 ? travel : 2 - travel) * (w - .9);
    for (const [x, y] of posts.slice(2)) box(x, y, 0, .18, .18, 1.95, { tint: equipmentPaint.shipyard });
    box(w - .3, .12, 1.95, .18, d - .24, .14, { tint: '#d8a84d' });
    box(u, .12, 2.05, .2, d - .24, .12, { tint: '#e5ba6f' });
    line3([[u + .1, d / 2, 2.05], [u + .1, d / 2, 1.0]], '#2a2d33', 1);
    for (const [x, y] of posts) light(x + .09, y + .09, 2.12, '#ffcf6a', .14, blink(2.4, x * 3 + y));
  },
  power(b) {
    const w = b.w, d = b.h;
    frustum(.72, .72, 0, .7, .62, .44, '#a8a39a', { noCap: true });
    frustum(.72, .72, .7, 1.35, .44, .5, '#b1aca3', { open: true, rings: [.15] });
    emit(.72, .72, 1.4, 'steam', 2.2);
    if (b.level > 1) { frustum(.55, 1.55, 0, .5, .34, .25, '#a8a39a', { noCap: true }); frustum(.55, 1.55, .5, .9, .25, .29, '#b1aca3', { open: true }); emit(.55, 1.55, .95, 'steam', 1.2); }
    box(1.3, .15, 0, .58, 1.7, .5, { tint: equipmentPaint.power, left: windowsDecor('power', '#ffe39a', [.35]), right: windowsDecor('power-r', '#ffe39a', [.35]) });
    if (b.level > 2) dome(1.6, 1.0, .5, .25, '#c8c2b2');
    for (const y of [.4, 1.0, 1.6]) { line3([[1.95, y, 0], [1.95, y, .75]], '#4b4f56', 1.4); light(1.95, y, .78, '#9fd6ff', .1, .5 + .4 * Math.sin(yard.t * 4 + y)); }
  },
  scanner(b) {
    const w = b.w, d = b.h;
    box(.12, .12, 0, .75, .75, .42, { tint: equipmentPaint.scanner, left: windowsDecor('scanner', '#bfe1ff', [.4]) });
    box(1.02, 1.02, 0, .22, .22, .95, { tint: '#7a808a' });
    const angle = yard.t * .45, n = [Math.cos(angle), Math.sin(angle), .45], c = [1.13, 1.13, 1.18], r = .58;
    const len = Math.hypot(...n), nn = n.map(v => v / len);
    const e1 = [-nn[1], nn[0], 0].map(v => v / Math.hypot(nn[0], nn[1])), e2 = [nn[1] * e1[2] - nn[2] * e1[1], nn[2] * e1[0] - nn[0] * e1[2], nn[0] * e1[1] - nn[1] * e1[0]];
    const rim = Array.from({ length: 20 }, (_, i) => { const a = i / 20 * Math.PI * 2; return P(c[0] + r * (Math.cos(a) * e1[0] + Math.sin(a) * e2[0]), c[1] + r * (Math.cos(a) * e1[1] + Math.sin(a) * e2[1]), c[2] + r * (Math.cos(a) * e1[2] + Math.sin(a) * e2[2])); });
    const facing = nn[0] + nn[1] > 0;
    polygon(rim, facing ? '#d7dde4' : '#8b939d', 'rgba(10,12,16,.6)');
    if (facing) { const center = P(...c); const g = yard.ctx.createRadialGradient(center[0], center[1], 0, center[0], center[1], 26); g.addColorStop(0, 'rgba(0,0,0,.25)'); g.addColorStop(1, 'rgba(0,0,0,0)'); yard.ctx.fillStyle = g; polygon(rim, g); }
    line3([c, [c[0] + nn[0] * .45, c[1] + nn[1] * .45, c[2] + nn[2] * .45]], '#3a3e45', 1.4);
    light(c[0] + nn[0] * .45, c[1] + nn[1] * .45, c[2] + nn[2] * .45, '#9cd8ff', .12, blink(1.2));
    if (b.job) light(c[0], c[1], c[2], '#9cd8ff', .7, .2 + .15 * Math.sin(yard.t * 5));
  },
  trade(b) {
    const berths = Math.min(4, Math.max(1, b.level)), routes = state.home?.routes?.length || 0;
    const spots = [[.12, .12], [1.02, .12], [.12, 1.02], [1.02, 1.02]];
    spots.slice(0, berths).forEach(([x, y], i) => {
      box(x, y, 0, .86, .86, .08, { tex: 'concrete', top: 'concrete', topShade: 'rgba(0,0,0,.3)', topDecor: (c, w, h) => { c.fillStyle = pattern('hazard'); c.fillRect(0, 0, w, 3); c.fillRect(0, h - 3, w, 3); } });
      if (i < routes) { box(x + .2, y + .2, .08, .46, .3, .3, { tex: 'roof', tint: ['#c8743a', '#3f8f8a', '#6f7d9c', '#a34a3c'][i] }); light(x + .43, y + .43, .5, '#ffcf6a', .12, blink(2, i)); }
      else light(x + .43, y + .43, .1, '#7dff9b', .14, blink(2.2, i));
    });
    if (b.level > 4) box(1.65, 1.65, 0, .25, .25, .5, { tint: equipmentPaint.trade });
  },
  refinery(b) {
    const running = b.job;
    cylinder(.45, .45, 0, .32, .78, '#c7c1b4', { rings: [.25, .75] });
    box(.78, .38, .3, .5, .1, .1, { tint: '#8a7a6a' });
    cylinder(1.42, .55, 0, .17, 1.45, '#b9b2a4', { rings: [.2, .4, .6, .8] });
    cylinder(.45, 1.3, 0, .32, .78, '#c7c1b4', { rings: [.25, .75] });
    box(.6, .85, .5, .1, .5, .1, { tint: '#8a7a6a' });
    box(1.05, 1.1, 0, .5, .45, .38, { tint: equipmentPaint.refinery, left: windowsDecor('refinery', '#ffd89a', [.4]) });
    cylinder(1.72, 1.72, 0, .06, 1.35, '#8f8a80');
    const flame = .7 + .3 * Math.sin(yard.t * 13) * Math.sin(yard.t * 7);
    light(1.72, 1.72, 1.45, '#ff9b40', running ? .45 * flame + .1 : .2, running ? .95 : .55);
    if (!reducedMotion()) emit(1.72, 1.72, 1.5, 'smoke', running ? 2 : .6);
  },
  lab(b) {
    box(.12, .12, 0, 1.76, 1.76, .3, { tint: '#c9cdd0', left: windowsDecor('lab', '#bff3e0', [.4]), right: windowsDecor('lab-r', '#bff3e0', [.4]) });
    box(.15, 1.35, .3, .45, .45, .28, { tint: equipmentPaint.lab });
    dome(1.05, .95, .3, .7, '#6fb5a6', .82, b.job ? '#7affd2' : '#3fd0a8');
    line3([[.38, 1.58, .58], [.38, 1.58, 1.05]], '#3a3e45', 1);
    light(.38, 1.58, 1.07, '#7affd2', .12, blink(1.6, .5));
  },
  beacon(b) {
    box(.15, .15, 0, .7, .55, .42, { tint: equipmentPaint.beacon, left: windowsDecor('beacon', '#bff3e0', [.4]) });
    const c = [1.2, 1.2], top = 2.75, legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const at = (z, [sx, sy]) => { const s = lerp(.32, .07, z / top); return [c[0] + sx * s, c[1] + sy * s, z]; };
    for (const leg of legs) line3([at(0, leg), at(top, leg)], '#8d959e', 1.3);
    for (let z = .25; z < top; z += .35) {
      line3([at(z, legs[3]), at(z + .35, legs[2]), at(z + .35, legs[1])], 'rgba(150,160,170,.7)', .8);
      line3([at(z, legs[0]), at(z, legs[1]), at(z, legs[2]), at(z, legs[3]), at(z, legs[0])], 'rgba(150,160,170,.55)', .7);
    }
    light(c[0], c[1], top + .05, '#ff4a3a', .3, blink(1.5));
    const ctx = yard.ctx;
    for (let k = 0; k < b.level; k++) {
      const phase = (yard.t * .45 + k / b.level) % 1;
      const [ex, ey, rx, ry] = ellipseAt(c[0], c[1], top - .3, .2 + phase * 1.6);
      ctx.strokeStyle = 'rgba(172,224,201,' + (1 - phase) * .55 + ')'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    }
  },
  turrets(b) {
    box(.15, .15, 0, 1.7, 1.7, .22, { tex: 'concrete', top: 'concrete', topShade: 'rgba(0,0,0,.25)' });
    const raid = !!state.home?.raid;
    [[.6, .6], [1.4, 1.4], [1.4, .6]].slice(0, Math.max(1, b.level)).forEach(([x, y], i) => {
      cylinder(x, y, .22, .26, .3, '#7d848c', { rings: [.5] });
      const a = raid ? yard.t * 2.4 + i : yard.t * .5 + i * 2, dx = Math.cos(a) * .42, dy = Math.sin(a) * .42;
      box(x - .14, y - .14, .52, .28, .28, .16, { tint: equipmentPaint.turrets });
      line3([[x, y, .62], [x + dx, y + dy, .7]], '#3a3e45', 2.2);
      light(x + dx, y + dy, .7, raid ? '#ff6a3a' : '#ffcf6a', .1, raid ? blink(.4, i) : .3);
    });
  },
  rig(b) {
    box(.12, .12, 0, 1.76, 1.76, .12, { tex: 'concrete', top: 'concrete', topShade: 'rgba(60,40,20,.3)' });
    box(.25, .25, .12, .8, .6, .45, { tint: equipmentPaint.rig, left: windowsDecor('rig', '#ffd89a', [.4]) });
    box(1.1, .3, .12, .65, .25, .1, { tint: '#5d6168' });
    cylinder(1.3, 1.3, .12, .2, .25, '#7a7f87');
    const a = yard.t * 1.6;
    line3([[1.3, 1.3, .37], [1.3 + Math.cos(a) * .4, 1.3 + Math.sin(a) * .4, .8]], '#d8a23a', 3);
    if (!reducedMotion()) emit(1.3, 1.3, .35, 'smoke', .5 * b.level);
    light(.65, .55, .62, '#ffcf6a', .12, blink(1.8));
  },
  drill(b) {
    box(.15, .15, 0, 1.7, 1.7, .12, { tex: 'concrete', top: 'concrete' });
    const top = 1.6 + .25 * b.level, c = [1, 1];
    const at = (z, [sx, sy]) => { const s = lerp(.55, .12, z / top); return [c[0] + sx * s, c[1] + sy * s, z]; };
    for (const leg of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) line3([at(.12, leg), at(top, leg)], '#9a8f80', 1.4);
    cylinder(1, 1, .3 + .15 * Math.sin(yard.t * 3), .08, top - .3, '#c9c2b4');
    box(.25, 1.35, .12, .45, .4, .3, { tint: equipmentPaint.drill });
    light(1, 1, top + .05, '#ff4a3a', .14, blink(1.3));
  },
  atmos(b) {
    box(.12, .12, 0, 1.76, 1.76, .25, { tint: '#b7c2c9', left: windowsDecor('atmos', '#bff3e0', [.4]) });
    cylinder(.65, .65, .25, .3, .9, equipmentPaint.atmos, { rings: [.3, .7] });
    cylinder(1.35, 1.35, .25, .3, .7 + .2 * b.level, equipmentPaint.atmos, { rings: [.4] });
    if (!reducedMotion()) { emit(.65, .65, 1.2, 'steam', 1.5); emit(1.35, 1.35, 1 + .2 * b.level, 'steam', 1.2); }
    light(1.35, .6, .5, '#7affd2', .14, blink(2.2));
  },
  shield(b) {
    box(.25, .25, 0, 1.5, 1.5, .35, { tint: equipmentPaint.shield, left: windowsDecor('shield', '#bfe1ff', [.4]) });
    cylinder(1, 1, .35, .18, .6, '#9aa3ad', { rings: [.3, .6] });
    const pulse = .5 + .5 * Math.sin(yard.t * 2);
    dome(1, 1, .95, .35 + .1 * b.level, '#8fb8e8', .35 + .2 * pulse, '#bfe6ff');
    light(1, 1, 1.2, '#bfe6ff', .25, .4 + .4 * pulse);
  },
};
function drawSite(area) {  const p = area.progress ?? 0, w = area.w, d = area.h, ctx = yard.ctx;
  box(.08, .08, 0, w - .16, d - .16, .05, { tex: 'concrete', top: 'concrete', topShade: 'rgba(60,40,20,.35)' });
  const height = .35 + p * .9;
  if (p > .15) box(.25, .25, .05, w - .5, d - .5, (height - .2) * p, { tint: '#8f8a82', dim: .3 });
  const posts = [[.15, .15], [w - .15, .15], [.15, d - .15], [w - .15, d - .15]];
  for (const [x, y] of posts) line3([[x, y, 0], [x, y, height]], '#d6a84a', 1.4);
  for (let z = .3; z <= height; z += .3) line3([[.15, .15, z], [w - .15, .15, z], [w - .15, d - .15, z], [.15, d - .15, z], [.15, .15, z]], 'rgba(214,168,74,.85)', 1);
  const mast = [w - .3, .3];
  line3([[mast[0], mast[1], 0], [mast[0], mast[1], height + .8]], '#e0b354', 2);
  const jib = yard.t * .3;
  line3([[mast[0], mast[1], height + .8], [mast[0] + Math.cos(jib) * 1.1, mast[1] + Math.sin(jib) * 1.1, height + .8]], '#e0b354', 1.6);
  light(mast[0], mast[1], height + .85, '#ff4a3a', .14, blink(1.2));
  light(w / 2, d / 2, height * .6, '#bfe6ff', .3, Math.random() < .4 ? .8 : .15);
  const [cx, cy] = P(w / 2, d / 2, height + .5);
  ctx.fillStyle = 'rgba(8,12,20,.75)'; ctx.fillRect(cx - 26, cy - 4, 52, 8);
  ctx.fillStyle = '#e6b43c'; ctx.fillRect(cx - 25, cy - 3, 50 * p, 6);
}
function drawRock(x, y, key, look) {
  const r = seeded(key), cx = x + .5, cy = y + .5, n = 7;
  const base = Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; const rad = .32 + r() * .14; return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, 0, a]; });
  const h = .3 + r() * .3;
  const top = base.map(([px, py, , a]) => [cx + (px - cx) * .55, cy + (py - cy) * .55, h * (.75 + r() * .3), a]);
  const color = hexRgb(look.rock);
  const order = base.map((_, i) => i).sort((a, b) => Math.cos(base[a][3] - Math.PI / 4) - Math.cos(base[b][3] - Math.PI / 4));
  for (const i of order) {
    const j = (i + 1) % n, facing = Math.cos((base[i][3] + base[j][3]) / 2 - Math.PI / 4);
    if (facing < -.3) continue;
    polygon([P(...base[i].slice(0, 3)), P(...base[j].slice(0, 3)), P(...top[j].slice(0, 3)), P(...top[i].slice(0, 3))],
      rgbStr(mixRgb(color, [0, 0, 0], .2 + (1 - facing) * .25)), 'rgba(0,0,0,.35)', .5);
  }
  polygon(top.map(p => P(...p.slice(0, 3))), rgbStr(mixRgb(color, [255, 255, 255], .12)), 'rgba(0,0,0,.3)', .5);
}

// ---------- Scene ----------
function lookFor(home) { return worldLooks[home.world] || worldLooks.Rocky; }
function jobProgress(lane, now = Date.now()) {
  const home = state.home, job = home?.jobs?.[lane];
  if (!job) return null;
  let duration;
  if (lane === 'construction') duration = logistics.constructionTime(state, job.id);
  else if (job.recipe === 'hull') duration = logistics.jobDuration(state, 'shipyard', logistics.hulls[job.index].time);
  else duration = logistics.jobDuration(state, lane, logistics.recipes[job.recipe].time);
  return { job, progress: clamp01(1 - (job.endsAt - now) / duration), remaining: Math.max(0, job.endsAt - now) };
}
function sceneItems() {
  const home = state.home, look = lookFor(home), placed = logistics.layout(state), items = [];
  const stockCount = Object.values(home.stock || {}).reduce((a, b) => a + b, 0) + Object.values(home.factoryStock || {}).reduce((a, b) => a + b, 0);
  logistics.rocks(state).forEach(([x, y], i) => items.push({ key: x + y + 1, kind: 'rock', draw: () => drawRock(x, y, home.planet + '/rock/' + i, look) }));
  const moving = yard.mode?.kind === 'move' ? yard.mode.id : null;
  for (const area of placed) {
    const level = logistics.level(state, area.id);
    const info = { ...area, level, job: !!home.jobs[area.id], progress: jobProgress(area.id)?.progress ?? 0, stock: stockCount, docked: logistics.docked(state) };
    if (area.site) info.progress = jobProgress('construction')?.progress ?? 0;
    items.push({ key: area.x + area.y + (area.w + area.h) / 2, kind: 'facility', area: info, alpha: area.id === moving ? .3 : 1,
      draw: () => area.site ? drawSite(info) : designs[area.id](info) });
  }
  // Links between touching facilities appear as conveyors or power conduits.
  const seen = new Set();
  for (const a of placed) {
    if (a.site) continue;
    for (const other of logistics.links(state, a.id)) {
      const pair = [a.id, other].sort().join('/');
      if (seen.has(pair)) continue;
      seen.add(pair);
      const b = placed.find(item => item.id === other);
      let x, y, axis;
      if (a.x + a.w === b.x || b.x + b.w === a.x) { x = a.x + a.w === b.x ? b.x : a.x; y = (Math.max(a.y, b.y) + Math.min(a.y + a.h, b.y + b.h)) / 2; axis = 'x'; }
      else { y = a.y + a.h === b.y ? b.y : a.y; x = (Math.max(a.x, b.x) + Math.min(a.x + a.w, b.x + b.w)) / 2; axis = 'y'; }
      const power = a.id === 'power' || other === 'power';
      items.push({ key: Math.max(a.x + a.y + (a.w + a.h) / 2, b.x + b.y + (b.w + b.h) / 2) + .01, kind: 'link', draw: () => drawLink(x, y, axis, power) });
    }
  }
  if (yard.mode && yard.cursor) {
    const { id } = yard.mode, [w, h] = logistics.footprints[id];
    const x = yard.cursor.x - Math.floor((w - 1) / 2), y = yard.cursor.y - Math.floor((h - 1) / 2);
    const reason = logistics.canPlace(state, id, x, y);
    yard.mode.x = x; yard.mode.y = y; yard.mode.reason = reason;
    items.push({ key: x + y + (w + h) / 2 + .02, kind: 'ghost', draw: () => drawGhost(id, x, y, w, h, reason) });
  }
  return items.sort((a, b) => a.key - b.key);
}
function drawLink(x, y, axis, power) {
  const ctx = yard.ctx;
  if (power) {
    const a = axis === 'x' ? [x - .25, y, .12] : [x, y - .25, .12], b = axis === 'x' ? [x + .25, y, .12] : [x, y + .25, .12];
    line3([a, b], '#3a2c1e', 4); line3([a, b], '#e0a040', 1.5);
    const k = (yard.t * 1.5) % 1;
    light(lerp(a[0], b[0], k), lerp(a[1], b[1], k), .14, '#ffcf6a', .12, .9);
    return;
  }
  const len = .5, wid = .22;
  const bx = axis === 'x' ? x - len / 2 : x - wid / 2, by = axis === 'x' ? y - wid / 2 : y - len / 2;
  box(bx, by, 0, axis === 'x' ? len : wid, axis === 'x' ? wid : len, .14, { tint: '#4a4f57', topDecor: (c, w, h) => {
    c.fillStyle = '#23262b'; c.fillRect(0, 0, w, h);
    const offset = (yard.t * 18) % 8;
    c.fillStyle = '#e6b43c';
    if (axis === 'x') for (let u = -8 + offset; u < w; u += 8) c.fillRect(u, h * .3, 3, h * .4);
    else for (let v = -8 + offset; v < h; v += 8) c.fillRect(w * .3, v, w * .4, 3);
  } });
  ctx.globalAlpha = 1;
}
function drawGhost(id, x, y, w, h, reason) {
  const ctx = yard.ctx;
  polygon([P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)], reason ? 'rgba(255,80,60,.32)' : 'rgba(110,255,160,.28)', reason ? '#ff6a50' : '#7dffa8', 1.6);
  ctx.save(); ctx.globalAlpha = .62;
  const [ox, oy] = P(x, y); ctx.translate(ox, oy);
  designs[id]({ id, x, y, w, h, level: 1, job: false, progress: 0, stock: 0, docked: false });
  ctx.restore();
}
function drawGround(look, home) {
  const ctx = yard.ctx, { cols, rows } = logistics.plotOf(state), E = 18;
  const water = look.kind === 'water';
  const ground = water ? ctx.createPattern(waterTexture(look), 'repeat') : ctx.createPattern(terrainTexture(look, home.planet + '/' + home.world), 'repeat');
  const drift = water && !reducedMotion() ? (yard.t * 3) % 128 : 0;
  quadTex(P(-E, -E), VX, VY, cols + E * 2, rows + E * 2, ground, null);
  if (drift) quadTex(P(-E + drift / TEX, -E), VX, VY, cols + E * 2, rows + E * 2, ground, 'rgba(255,255,255,.03)');
  if (water) {
    box(-.2, -.2, -.45, cols + .4, rows + .4, .45, { fill: pattern('metal', '#6c747c'), top: 'deck' });
  } else {
    quadTex(P(0, 0), VX, VY, cols, rows, 'rgba(255,255,255,.035)', null, (c, w, h) => {
      c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 1;
      for (let i = 0; i <= cols; i++) { c.beginPath(); c.moveTo(i * TEX, 0); c.lineTo(i * TEX, h); c.stroke(); }
      for (let j = 0; j <= rows; j++) { c.beginPath(); c.moveTo(0, j * TEX); c.lineTo(w, j * TEX); c.stroke(); }
    });
    for (const [x, y, w, d] of [[-.15, -.15, cols + .3, .15], [-.15, rows, cols + .3, .15], [-.15, 0, .15, rows], [cols, 0, .15, rows]])
      box(x, y, 0, w, d, .08, { tex: 'concrete', top: 'concrete' });
  }
  // Foundations under every placed facility.
  for (const area of logistics.layout(state)) box(area.x + .04, area.y + .04, 0, area.w - .08, area.h - .08, .04, { tex: 'concrete', top: 'concrete', topShade: 'rgba(0,0,0,.12)' });
  for (const [x, y] of [[0, 0], [cols, 0], [0, rows], [cols, rows], [cols / 2, 0], [cols / 2, rows], [0, rows / 2], [cols, rows / 2]]) {
    line3([[x, y, 0], [x, y, .5]], '#3c4048', 1.4);
    light(x, y, .52, '#ffd27a', .18, .55 + .25 * Math.sin(yard.t * 1.3 + x + y));
  }
}
function drawBackdrop(look, w, h) {
  const ctx = yard.ctx;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, look.sky[0]); sky.addColorStop(1, look.sky[1]);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  const r = seeded('stars');
  ctx.fillStyle = 'rgba(255,255,255,.6)';
  for (let i = 0; i < 90; i++) ctx.fillRect(r() * w, r() * h * .45, r() < .1 ? 2 : 1, r() < .1 ? 2 : 1);
  const ridge = seeded('ridge/' + look.ground[1]);
  ctx.fillStyle = rgbStr(mixRgb(hexRgb(look.sky[1]), [0, 0, 0], .45));
  ctx.beginPath(); ctx.moveTo(0, h);
  let y = h * .3;
  for (let x = 0; x <= w + 20; x += 20) { y = Math.max(h * .16, Math.min(h * .42, y + (ridge() - .5) * 26)); ctx.lineTo(x, y); }
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
}
function drawParticles(dt) {
  const ctx = yard.ctx;
  for (const p of yard.particles) {
    p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz *= .995;
    const k = p.age / p.life, [sx, sy] = P(p.x, p.y, p.z), r = (p.size + k * .5) * TW * .5;
    const steam = p.kind === 'steam';
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
    g.addColorStop(0, steam ? 'rgba(235,240,245,' + (1 - k) * .4 + ')' : 'rgba(70,66,62,' + (1 - k) * .45 + ')');
    g.addColorStop(1, 'rgba(70,66,62,0)');
    ctx.fillStyle = g; ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
  }
  yard.particles = yard.particles.filter(p => p.age < p.life).slice(-260);
}
function drawHighlights() {
  const ctx = yard.ctx;
  const outline = (area, color, dash) => {
    ctx.save(); ctx.setLineDash(dash ? [6, 4] : []); ctx.lineDashOffset = -yard.t * 18;
    polygon([P(area.x, area.y, .05), P(area.x + area.w, area.y, .05), P(area.x + area.w, area.y + area.h, .05), P(area.x, area.y + area.h, .05)], null, color, 1.8);
    ctx.restore();
  };
  const placed = logistics.layout(state);
  if (yard.hover && !yard.mode) { const area = placed.find(a => a.id === yard.hover); if (area) outline(area, 'rgba(255,255,255,.45)'); }
  if (!yard.mode) { const area = placed.find(a => a.id === yard.selected); if (area) outline(area, '#ffc68c', true); }
  if (yard.focusRing && yard.cursor && !yard.mode) polygon([P(yard.cursor.x, yard.cursor.y, .06), P(yard.cursor.x + 1, yard.cursor.y, .06), P(yard.cursor.x + 1, yard.cursor.y + 1, .06), P(yard.cursor.x, yard.cursor.y + 1, .06)], 'rgba(159,186,255,.25)', '#9fbaff', 1.4);
}
function drawLabels() {
  const ctx = yard.ctx, placed = logistics.layout(state), zoom = yard.camera.zoom;
  for (const id of new Set([yard.hover, yard.selected].filter(Boolean))) {
    const area = placed.find(a => a.id === id);
    if (!area || yard.mode) continue;
    const name = area.site ? logistics.buildings[id].name + ' · building' : logistics.buildings[id].name;
    const [x, y] = P(area.x + area.w / 2, area.y + area.h / 2, (facilityHeight[id] || 1) + .35);
    ctx.font = '600 ' + 12 / zoom + 'px system-ui, sans-serif'; ctx.textAlign = 'center';
    const width = ctx.measureText(name).width + 14 / zoom;
    ctx.fillStyle = 'rgba(10,15,26,.82)'; ctx.fillRect(x - width / 2, y - 11 / zoom, width, 18 / zoom);
    ctx.strokeStyle = id === yard.selected ? '#ffc68c' : 'rgba(255,255,255,.35)'; ctx.lineWidth = 1 / zoom; ctx.strokeRect(x - width / 2, y - 11 / zoom, width, 18 / zoom);
    ctx.fillStyle = '#f2f2fa'; ctx.fillText(name, x, y + 2 / zoom);
  }
}
function fitCamera() {
  const { cols, rows } = logistics.plotOf(state), w = yard.canvas.clientWidth, h = yard.canvas.clientHeight;
  const corners = [P(0, 0, 2.6), P(cols, 0), P(0, rows), P(cols, rows)];
  const minX = Math.min(...corners.map(c => c[0])), maxX = Math.max(...corners.map(c => c[0]));
  const minY = Math.min(...corners.map(c => c[1])) - 30, maxY = Math.max(...corners.map(c => c[1])) + 20;
  const zoom = Math.min(w / (maxX - minX), h / (maxY - minY)) * .94;
  yard.camera = { zoom, x: w / 2 - (minX + maxX) / 2 * zoom, y: h / 2 - (minY + maxY) / 2 * zoom };
}
function drawYard(now) {
  const canvas = yard.canvas;
  if (!canvas || !state.home) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    if (!yard.userCamera) yard.camera = null;
  }
  yard.dpr = dpr;
  if (!yard.camera) fitCamera();
  const dt = Math.min(.1, (now - (yard.last || now)) / 1000);
  yard.last = now; yard.dt = dt;
  if (!reducedMotion()) yard.t += dt;
  const ctx = yard.ctx, look = lookFor(state.home), cam = yard.camera;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBackdrop(look, w, h);
  ctx.setTransform(dpr * cam.zoom, 0, 0, dpr * cam.zoom, dpr * cam.x, dpr * cam.y);
  drawGround(look, state.home);
  const items = sceneItems();
  yard.picks = [];
  for (const item of items) {
    ctx.save();
    if (item.kind === 'facility' || item.kind === 'rock') {
      const area = item.area;
      if (area) { const [ox, oy] = P(area.x, area.y); ctx.translate(ox, oy); ctx.globalAlpha = item.alpha; yard.picks.push(area); }
    }
    item.draw();
    ctx.restore();
  }
  drawParticles(dt);
  drawHighlights();
  drawLabels();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .35, w / 2, h / 2, Math.max(w, h) * .75);
  vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(0,0,0,.45)');
  ctx.fillStyle = vignette; ctx.fillRect(0, 0, w, h);
}
function yardLoop(now) {
  if (!yard.canvas?.isConnected || view !== 'homebase' || !['factory', 'clan'].includes(baseView) || document.hidden) { yard.running = false; return; }
  withYardState(() => {
    drawYard(now);
    if (now - (yard.lastMeters || 0) > 500) { yard.lastMeters = now; updateYardMeters(); }
  });
  requestAnimationFrame(yardLoop);
}
function startYard() {
  if (yard.running) return;
  yard.running = true; yard.last = performance.now();
  requestAnimationFrame(yardLoop);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'homebase') startYard(); });

// ---------- Interaction ----------
function sceneFromScreen(sx, sy) { const c = yard.camera; return [(sx - c.x) / c.zoom, (sy - c.y) / c.zoom]; }
function tileAt(sx, sy) {
  const [X, Y] = sceneFromScreen(sx, sy), a = X / (TW / 2), b = Y / (TH / 2);
  return { x: Math.floor((a + b) / 2), y: Math.floor((b - a) / 2) };
}
function hull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
  for (const p of pts.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
function inside(poly, x, y) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
function facilityAt(sx, sy) {
  const [X, Y] = sceneFromScreen(sx, sy);
  for (const area of yard.picks.slice().reverse()) {
    const h = facilityHeight[area.id] || 1;
    const corners = [];
    for (const [x, y] of [[area.x, area.y], [area.x + area.w, area.y], [area.x, area.y + area.h], [area.x + area.w, area.y + area.h]])
      for (const z of [0, h]) corners.push(P(x, y, z));
    if (inside(hull(corners), X, Y)) return area.id;
  }
  return null;
}
function activateTile(tile, facility) {
  if (yard.mode) {
    const { kind, id } = yard.mode;
    yard.cursor = tile;
    sceneItems();
    if (yard.mode.reason) { setYardNote(yard.mode.reason); return; }
    const prefix = yardOwner ? 'clan-' : '';
    const command = kind === 'build' ? { type: prefix + 'base-build', target: id, x: yard.mode.x, y: yard.mode.y } : { type: prefix + 'base-place', target: id, x: yard.mode.x, y: yard.mode.y };
    queueMicrotask(() => change(command));
    return;
  }
  yard.selected = facility || yard.selected;
  yard.menu = !facility && tile.x >= 0 && tile.y >= 0 && tile.x < logistics.plotOf(state).cols && tile.y < logistics.plotOf(state).rows && !logistics.layout(state).some(a => tile.x >= a.x && tile.x < a.x + a.w && tile.y >= a.y && tile.y < a.y + a.h) ? true : false;
  if (facility) yard.menu = false;
  renderYardPanels();
}
function setYardNote(text) { const note = $('yard-note'); if (note) note.textContent = text; }
function bindYard(canvas) {
  yard.canvas = canvas; yard.ctx = canvas.getContext('2d');
  const point = event => { const r = canvas.getBoundingClientRect(); return [event.clientX - r.left, event.clientY - r.top]; };
  canvas.addEventListener('pointerdown', event => {
    canvas.setPointerCapture?.(event.pointerId);
    yard.pointers.set(event.pointerId, point(event));
    yard.drag = { start: point(event), moved: false, camera: { ...yard.camera }, pinch: yard.pointers.size === 2 ? pinchState() : null };
  });
  const pinchState = () => { const [a, b] = [...yard.pointers.values()]; return { dist: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], camera: { ...yard.camera } }; };
  canvas.addEventListener('pointermove', event => {
    const p = point(event);
    if (yard.pointers.has(event.pointerId)) yard.pointers.set(event.pointerId, p);
    if (yard.drag) {
      if (yard.pointers.size === 2) {
        const now = pinchState(), start = yard.drag.pinch || (yard.drag.pinch = now);
        zoomAt(start.mid, now.dist / start.dist, start.camera);
        yard.drag.moved = true; return;
      }
      const dx = p[0] - yard.drag.start[0], dy = p[1] - yard.drag.start[1];
      if (Math.hypot(dx, dy) > 6) yard.drag.moved = true;
      if (yard.drag.moved && !yard.mode) { yard.camera = { ...yard.drag.camera, x: yard.drag.camera.x + dx, y: yard.drag.camera.y + dy }; yard.userCamera = true; }
    }
    const tile = tileAt(...p);
    if (yard.mode) yard.cursor = tile;
    const hover = facilityAt(...p);
    if (hover !== yard.hover) { yard.hover = hover; canvas.style.cursor = hover || yard.mode ? 'pointer' : 'grab'; }
  });
  const end = event => {
    const p = point(event);
    const drag = yard.drag;
    yard.pointers.delete(event.pointerId);
    if (yard.pointers.size === 0) yard.drag = null;
    if (drag && !drag.moved && event.type === 'pointerup') withYardState(() => activateTile(tileAt(...p), facilityAt(...p)));
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { yard.hover = null; });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    zoomAt(point(event), Math.exp(-event.deltaY * .0015), yard.camera);
  }, { passive: false });
  canvas.addEventListener('focus', () => { yard.focusRing = true; yard.cursor ??= { x: 5, y: 4 }; });
  canvas.addEventListener('blur', () => { yard.focusRing = false; });
  canvas.addEventListener('keydown', event => withYardState(() => {
    const move ={ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    yard.cursor ??= { x: 5, y: 4 };
    if (move) {
      event.preventDefault();
      yard.cursor = { x: Math.max(0, Math.min(logistics.plotOf(state).cols - 1, yard.cursor.x + move[0])), y: Math.max(0, Math.min(logistics.plotOf(state).rows - 1, yard.cursor.y + move[1])) };
      const over = logistics.layout(state).find(a => yard.cursor.x >= a.x && yard.cursor.x < a.x + a.w && yard.cursor.y >= a.y && yard.cursor.y < a.y + a.h);
      yard.hover = over?.id || null;
      setYardNote(over ? logistics.buildings[over.id].name : 'Open ground · row ' + (yard.cursor.y + 1) + ', column ' + (yard.cursor.x + 1));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const over = logistics.layout(state).find(a => yard.cursor.x >= a.x && yard.cursor.x < a.x + a.w && yard.cursor.y >= a.y && yard.cursor.y < a.y + a.h);
      activateTile(yard.cursor, yard.mode ? null : over?.id || null);
    } else if (event.key === 'Escape' && yard.mode) { event.preventDefault(); yardAction('yard-cancel'); }
    else if (event.key === '+' || event.key === '=') zoomAt([canvas.clientWidth / 2, canvas.clientHeight / 2], 1.2, yard.camera);
    else if (event.key === '-') zoomAt([canvas.clientWidth / 2, canvas.clientHeight / 2], 1 / 1.2, yard.camera);
  }));
}
function zoomAt([sx, sy], factor, from) {
  const zoom = Math.max(.35, Math.min(3, from.zoom * factor)), k = zoom / from.zoom;
  yard.camera = { zoom, x: sx - (sx - from.x) * k, y: sy - (sy - from.y) * k };
  yard.userCamera = true;
}

// ---------- Panels ----------
const baseTime = ms => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
};
const durationText = ms => Math.round(ms / 60000 * 10) / 10 + ' min';
const card = (title, text, contents) => '<article class="panel base-card"><h3>' + title + '</h3><p class="subtle">' + text + '</p>' + contents + '</article>';
const reasonText = reason => reason ? '<p class="detail-note">' + reason + '</p>' : '';
const progressBar = (lane, label) => {
  const info = jobProgress(lane);
  if (!info) return '';
  return '<div class="yard-progress" data-yard-lane="' + lane + '"><span>' + label + '</span><progress max="1" value="' + info.progress.toFixed(3) + '"></progress>' +
    '<strong data-base-clock="' + info.job.endsAt + '">' + baseTime(info.remaining) + '</strong></div>';
};
function updateYardMeters() {
  for (const row of document.querySelectorAll('[data-yard-lane]')) {
    const info = jobProgress(row.dataset.yardLane);
    const bar = row.querySelector('progress');
    if (info && bar) bar.value = info.progress;
  }
}
function jobLabel(lane) {
  const job = state.home.jobs[lane];
  if (!job) return '';
  if (lane === 'construction') return logistics.buildings[job.id].name + (job.level > 1 ? ' → level ' + job.level : '');
  if (job.recipe === 'hull') return logistics.hulls[job.index].name + ' hull';
  return logistics.recipes[job.recipe].name;
}
function linksSummary(id) {
  const partners = logistics.synergies[id] || [];
  if (!partners.length) return '';
  const linked = logistics.links(state, id);
  const lane = Object.values(logistics.recipes).some(r => r.lane === id) || id === 'shipyard';
  const bonus = Math.round(logistics.linkBonus * Math.min(logistics.maxLinks, linked.length) * 100);
  return '<div class="yard-links"><h4>Links</h4><p class="subtle">' + (lane ? 'Each touching partner cuts job time by ' + Math.round(logistics.linkBonus * 100) +
    '% (up to ' + logistics.maxLinks + ').' : id === 'trade' ? 'Touching the dock raises route throughput by 10%.' : 'Place partners edge to edge to connect them.') + '</p><ul>' +
    partners.map(other => '<li class="' + (linked.includes(other) ? 'linked' : '') + '">' + (linked.includes(other) ? '● ' : '○ ') + logistics.buildings[other].name +
      (logistics.level(state, other) ? '' : ' <small>not built</small>') + '</li>').join('') + '</ul>' +
    (lane && bonus ? '<p class="trade-rate">−' + bonus + '% job time</p>' : '') + '</div>';
}
function itemRows(filter) {
  const output = state.home.factoryStock || {}, stock = state.home.stock;
  return Object.entries(logistics.items).filter(([id]) => id !== 'parcel' && (id !== 'drone' || state.home.clanId)).filter(([id]) => filter(id, output[id] || 0, stock[id] || 0)).map(([id, name]) =>
    '<div class="base-row"><div><strong>' + name + '</strong><p>' + (output[id] || 0) + ' at factory · ' + (stock[id] || 0) + ' in depot · ' + logistics.itemSpace[id] +
    ' cargo ' + (logistics.itemSpace[id] === 1 ? 'slot' : 'slots') + '</p></div><div class="actions">' +
    button('Load aboard', 'base-load', id, logistics.dockError(state) || (!logistics.availableItem(state, id) ? 'None available.' :
      logistics.occupied(state) + logistics.itemSpace[id] > logistics.spaces(state) ? 'Insufficient cargo space.' : '')) +
    (output[id] ? button('Store in depot', 'base-store', id, logistics.remoteError(state) || (!logistics.level(state, 'depot') ? 'Build the Parts depot first.' : '')) : '') +
    '</div></div>').join('');
}
function recipeRows(lane) {
  return Object.entries(logistics.recipes).filter(([, r]) => r.lane === lane && (!r.clan || state.home.clanId)).map(([id, spec]) => {
    const reason = logistics.productionQuote(state, id);
    return '<div class="base-row"><div><strong>' + spec.name + '</strong><p>' + (F.debugMode(state)?'No materials':materials(spec.cost) || 'No materials') + ' · ' +
      durationText(logistics.jobDuration(state, spec.lane, spec.time)) + (spec.reward ? ' · yields ' + materials(spec.reward) : '') + '</p>' + reasonText(reason) + '</div>' +
      button('Queue', 'base-produce', id, reason) + '</div>';
  }).join('');
}
const buildingTiming = id => F.debugMode(state)?'Instant':durationText(logistics.constructionTime(state,id));
function facilityPanel(id) {
  const spec = logistics.buildings[id], tier = logistics.level(state, id), home = state.home;
  const construction = home.jobs.construction;
  const building = construction?.id === id;
  const issue = logistics.buildingQuote(state, id);
  const [fw, fh] = logistics.footprints[id];
  let body = '';
  if (!tier) body = '<p class="subtle">Crews are raising the structure. It opens when construction finishes.</p>';
  else if (id === 'dock') {
    body = '<p>' + (logistics.docked(state) ? 'The ship is on the pad.' : yardOwner ? 'Land at the clan base to refuel for free, repair and unload into the treasury. Members with permission build and produce from anywhere.' : 'Land at the homebase to refuel, refit, repair and move cargo. Construction and production can be queued from anywhere.') + '</p>';
  } else if (id === 'factory') {
    body = '<h4>Production</h4>' + (progressBar('factory', jobLabel('factory')) || '<p class="subtle">Line idle.</p>') + recipeRows('factory') +
      '<h4>Output · ' + logistics.factoryUsed(state) + '/' + (logistics.factoryCapacity?.(state) ?? logistics.factorySlots) + ' slots</h4>' + (itemRows((item, out) => out > 0) || '<p class="subtle">No finished items waiting.</p>');
  } else if (id === 'depot') {
    body = '<h4>Stored parts</h4>' + (itemRows((item, out, stock) => stock > 0) || '<p class="subtle">The depot is empty.</p>');
  } else if (['refinery', 'lab', 'scanner'].includes(id)) {
    body = '<h4>Production</h4>' + (progressBar(id, jobLabel(id)) || '<p class="subtle">Line idle.</p>') + recipeRows(id) +
      (id === 'scanner' && home.research.length ? '<h4>Discoveries</h4><ul class="log">' + home.research.slice(-5).map(t => '<li>' + t + '</li>').join('') + '</ul>' : '');
  } else if (id === 'shipyard') {
    body = (progressBar('shipyard', jobLabel('shipyard')) || '<p class="subtle">Slipway clear.</p>') + (yardOwner ? '<p class="subtle">Clan shipyard · members with the Refit permission refit hulls here when landed, paid from the treasury.</p>' : '<div class="actions">' + button('Open shipyard orders', 'base-tab', 'fleet') + '</div>');
  } else if (id === 'garage') {
    body = '<p>' + home.ships.length + ' / ' + (tier ? 8 : 1) + ' ships in the roster.</p>' + (yardOwner ? '' : '<div class="actions">' + button('Open garage', 'base-tab', 'fleet') + '</div>');
  } else if (id === 'trade') {
    body = '<p>' + home.routes.length + ' / ' + tier + ' berths in use.</p>' + (yardOwner ? '' : '<div class="actions">' + button('Manage routes', 'base-tab', 'routes') + '</div>');
  } else if (id === 'beacon') {
    body = '<p class="trade-rate">' + logistics.beaconRange(state) + ' ly trading range</p>' + (yardOwner ? '' : '<div class="actions">' + button('Open beacon market', 'base-tab', 'market') + '</div>');
  } else if (id === 'power') {
    const grid = logistics.grid(state);
    body = '<p class="trade-rate">' + grid.draw + ' / ' + grid.supply + ' grid power in use</p>';
  }
  const upgrade = tier < spec.max && !building ? '<div class="yard-upgrade"><p class="detail-note">' + (tier ? (id === 'trade' ? 'Add berth' : 'Upgrade to level ' + (tier + 1)) : 'Build') + ' · ' +
    materials(logistics.buildCost(state, id)) + ' · ' + buildingTiming(id) + '</p><div class="actions">' +
    button(id === 'trade' ? 'Build berth' : 'Upgrade', 'base-build', id, issue) + '</div>' + reasonText(issue) + '</div>' : '';
  return '<header class="yard-title"><span class="yard-swatch" style="background:' + equipmentPaint[id] + '"></span><div><h3>' + spec.name + '</h3><p class="subtle">' +
    (building && !tier ? 'Under construction' : id === 'trade' ? tier + ' berth' + (tier === 1 ? '' : 's') : 'Level ' + tier + ' of ' + spec.max) + ' · ' + fw + '×' + fh + ' plot' +
    (spec.power ? ' · ' + spec.power + ' power per level' : '') + '</p></div></header><p>' + spec.info + '</p>' +
    (building ? progressBar('construction', jobLabel('construction')) : '') + body + linksSummary(id) + upgrade +
    (tier && !building ? '<div class="actions">' + button('Move facility', 'yard-move', id, logistics.remoteError(state)) + '</div>' : '');
}
function blueprintPanel() {
  const options = Object.entries(logistics.buildings).filter(([id, spec]) => (!spec.clan || state.home.clanId) && !logistics.level(state, id) && state.home.jobs.construction?.id !== id);
  return '<header class="yard-title"><div><h3>Blueprints</h3><p class="subtle">Choose a facility, then place it on open ground.</p></div></header>' +
    (options.length ? '<div class="yard-blueprints">' + options.map(([id, spec]) => {
      const reason = logistics.buildingQuote(state, id);
      const [w, h] = logistics.footprints[id];
      return '<button type="button" class="yard-blueprint" data-action="yard-blueprint" data-value="' + id + '"' + (reason ? ' aria-describedby="why-' + id + '"' : '') + '>' +
        '<span class="yard-swatch" style="background:' + equipmentPaint[id] + '"></span><span><b>' + spec.name + '</b><small>' + w + '×' + h + ' · ' + materials(logistics.buildCost(state, id)) +
        ' · ' + buildingTiming(id) + (spec.power ? ' · ' + spec.power + ' power' : '') + '</small>' +
        (reason ? '<small class="yard-why" id="why-' + id + '">' + reason + '</small>' : '') + '</span></button>';
    }).join('') + '</div>' : '<p class="subtle">Every facility is built.</p>') +
    '<div class="actions">' + button('Close blueprints', 'yard-close', '') + '</div>';
}
function placementPanel() {
  const { kind, id } = yard.mode, spec = logistics.buildings[id], [w, h] = logistics.footprints[id];
  return '<header class="yard-title"><span class="yard-swatch" style="background:' + equipmentPaint[id] + '"></span><div><h3>' + (kind === 'build' ? 'Place ' : 'Move ') + spec.name +
    '</h3><p class="subtle">' + w + '×' + h + ' footprint' + (kind === 'build' ? ' · ' + materials(logistics.buildCost(state, id)) + ' · ' + buildingTiming(id) : '') +
    '</p></div></header><p>Click open ground on the plot. Green means the spot is clear. Touching partners link up: ' +
    (logistics.synergies[id] || []).map(other => logistics.buildings[other].name).join(', ') + '.</p>' +
    '<p class="yard-keys subtle">Keyboard: focus the plot, use the arrow keys, then press Enter. Esc cancels.</p>' +
    '<div class="actions">' + button('Cancel', 'yard-cancel', '') + '</div>';
}
function yardPanel() {
  if (yard.mode) return placementPanel();
  if (yard.menu) return blueprintPanel();
  const placed = logistics.layout(state);
  if (!placed.some(a => a.id === yard.selected)) yard.selected = 'dock';
  return facilityPanel(yard.selected);
}
function yardStrip() {
  const home = state.home;
  const lanes = ['construction', 'factory', 'refinery', 'lab', 'scanner', 'shipyard'].filter(lane => lane === 'construction' || logistics.level(state, lane));
  const tiles = lanes.map(lane => {
    const info = jobProgress(lane);
    const name = lane === 'construction' ? 'Construction' : logistics.buildings[lane].name;
    const target = lane === 'construction' ? home.jobs.construction?.id || 'dock' : lane;
    return '<button type="button" class="yard-lane' + (info ? ' busy' : '') + '" data-action="yard-select" data-value="' + target + '"><b>' + name + '</b>' +
      (info ? '<span>' + jobLabel(lane) + '</span><span class="yard-progress" data-yard-lane="' + lane + '"><progress max="1" value="' + info.progress.toFixed(3) + '"></progress><strong data-base-clock="' +
        info.job.endsAt + '">' + baseTime(info.remaining) + '</strong></span>' : '<span class="subtle">Idle</span>') + '</button>';
  }).join('');
  const items = Object.entries(logistics.items).filter(([id]) => id !== 'parcel').map(([id, name]) => [name, logistics.availableItem(state, id)]).filter(([, n]) => n);
  return '<div class="yard-lanes">' + tiles + '</div><p class="subtle yard-items">' + (items.length ? 'Parts on hand · ' + items.map(([n, c]) => c + ' ' + n.toLowerCase()).join(' · ') : 'No finished parts on hand.') + '</p>';
}
function yardHead() {
  const home = state.home, docked = logistics.docked(state), local = state.location === home.system, grid = logistics.grid(state);
  const repair = Math.ceil((F.modules.stats(state).hull - state.hullHP) / 4);
  return '<div><div class="eyebrow">' + (docked ? 'Landed at homebase' : local ? 'In orbit over homebase · remote command' : 'Homebase · remote command') + '</div><h2>' + home.planet + '</h2><p class="subtle">' +
    systemName(F.recordAt(state.seed, home.system)) + ' · ' + home.world + '</p></div>' +
    '<div class="yard-stats">' + F.resources.map((name, i) => '<div class="cargo-card"><span>' + name + '</span><strong data-base-stock="' + i + '">' + state.resources[i] + '</strong></div>').join('') +
    '<div class="cargo-card yard-power"><span>Grid</span><strong>' + grid.draw + ' / ' + grid.supply + '</strong><meter min="0" max="' + grid.supply + '" value="' + grid.draw + '"></meter></div></div>' +
    '<div class="actions">' + homeSystemNameButton(home.system) +
    (local && !docked ? button('Land at homebase', 'base-dock', '', state.scoop ? 'Finish fuel collection first.' : '', 'class="primary"') : '') +
    (docked ? button('Unload ship', 'base-unload', '', logistics.hasCargo(state) ? '' : 'Cargo hold is empty.', 'class="primary"') +
      (repair > 0 ? button('Repair hull · ' + repair + ' alloy', 'base-repair', '', state.resources[0] < repair ? 'Not enough alloy.' : '') : '') +
      (logistics.rearmCost(state) > 0 ? button('Restock ammo · ' + logistics.rearmCost(state) + ' alloy', 'base-rearm', '', state.resources[0] < logistics.rearmCost(state) ? 'Not enough alloy.' : '') : '') +
      button('Refuel', 'refuel', '', state.fuel === F.capacity(state) ? 'Tank full.' : '') +
      button('Load probe crystal', 'base-probe-supply', '', state.resources[1] ? logistics.cargoError(state, [0, 1, 0]) : 'No crystal in storage.') +
      button('Open ship fitting', 'fitting', '') : '') + '</div>';
}
function renderYardPanels() {
  if (!yardOwner && baseView === 'clan') return withYardState(renderYardPanels);
  const head = $('yard-head'), panel = $('yard-inspector'), strip = $('yard-strip'), tools = $('yard-tools');
  if (!head || !panel) return false;
  head.innerHTML = yardOwner ? clanHead() : yardHead();
  if (yardOwner) {
    const ledger = $('clan-ledger'); if (ledger) ledger.innerHTML = clanLedger();
    const guard = $('clan-defense'); if (guard) guard.innerHTML = clanDefense();
    const growth = $('clan-planet'); if (growth) growth.innerHTML = clanDevelopment();
  }
  panel.innerHTML = yardPanel();
  strip.innerHTML = yardStrip();
  tools.innerHTML = yardTools();
  return true;
}
function yardTools() {
  const reason = logistics.remoteError(state) || (yardOwner && !clanCan('build') ? 'Your clan role cannot build facilities.' : '') ||
    (state.home.jobs.construction ? 'Construction queue is busy.' : '');
  return button(yard.menu ? 'Hide blueprints' : 'Build facility', yard.menu ? 'yard-close' : 'yard-build', '', yard.mode ? 'Finish placing first.' : '', 'class="primary"' + (reason ? ' title="' + reason + '"' : '')) +
    button('+', 'yard-zoom', 'in', '', 'aria-label="Zoom in"') + button('−', 'yard-zoom', 'out', '', 'aria-label="Zoom out"') + button('Recenter', 'yard-zoom', 'fit') +
    '<span id="yard-note" class="subtle" role="status" aria-live="polite">' + (state.home.jobs.construction ? 'Construction in progress: ' + jobLabel('construction') + '.' : reason || 'Drag to pan · scroll to zoom · click a facility.') + '</span>';
}
function yardAction(action, value) {
  if (!yardOwner && baseView === 'clan') return withYardState(() => yardAction(action, value));
  if (action === 'yard-select') { yard.selected = value; yard.menu = false; yard.mode = null; }
  if (action === 'yard-build') { yard.menu = true; yard.mode = null; }
  if (action === 'yard-close') yard.menu = false;
  if (action === 'yard-blueprint') {
    const reason = logistics.buildingQuote(state, value);
    if (reason) { renderYardPanels(); setYardNote(logistics.buildings[value].name + ': ' + reason); return; }
    yard.mode = { kind: 'build', id: value }; yard.menu = false; yard.cursor ??= { x: 5, y: 4 };
  }
  if (action === 'yard-move') { yard.mode = { kind: 'move', id: value }; yard.cursor = { x: 5, y: 4 }; }
  if (action === 'yard-cancel') yard.mode = null;
  if (action === 'yard-zoom') {
    const c = yard.canvas;
    if (value === 'fit') { yard.camera = null; yard.userCamera = false; }
    else if (c) zoomAt([c.clientWidth / 2, c.clientHeight / 2], value === 'in' ? 1.25 : .8, yard.camera);
  }
  renderYardPanels();
  if (['yard-blueprint', 'yard-move'].includes(action)) yard.canvas?.focus({ preventScroll: true });
}
function baseAfterCommand(command) {
  if (command.type === 'base-build' || command.type === 'base-place') {
    yard.mode = null; yard.menu = false;
    if (command.target) yard.selected = command.target;
  }
  if (['base-refit', 'base-paint', 'base-select'].includes(command.type)) { hangar.key = ''; if (command.type !== 'base-paint') hangar.selected = null; }
}
function baseArt() { if (yard.canvas?.isConnected) { if (!yard.userCamera) yard.camera = null; withYardState(() => drawYard(performance.now())); } }

function baseFleet() {
  const { ships, routes } = state.home;
  const rows = logistics.fleet(state).map(info => {
    if (info.status === 'building') return '<div class="fleet-row"><strong>' + info.name + '</strong><p>Under construction · <span data-base-clock="' + info.buildFinishTimestamp + '">' + baseTime(info.buildFinishTimestamp - Date.now()) + '</span></p></div>';
    const ship = ships.find(s => s.id === info.id);
    const active = info.status === 'active';
    const route = routes.find(route => route.ships.includes(ship.id));
    const config = active ? state : ship;
    return '<div class="fleet-row"><div class="base-row"><img class="fleet-thumb" alt="" width="160" height="90" src="' +
      ShipMesh.thumbnail(F.modules.assemblyOf(config), F.modules.paintOf(config), 160, 90) + '"><div><strong>' + ship.name + '</strong><p>' +
      (active ? 'Piloted' : route ? 'On route to ' + route.planet + (route.paused ? ' (paused)' : '') : 'Docked') + ' · ' + info.stats.range + ' ly · ' + info.stats.draw + '/' + info.stats.supply + ' power · ' + logistics.spaces(state, config) + ' slots · ' +
      F.drives[F.modules.stats(config).drive].name + (!active && ship.cargo && logistics.hasCargo(state, ship.cargo) ? ' · Cargo aboard' : '') + '</p></div>' +
      (!active && !route ? button('Board ship', 'base-select', ship.id, logistics.dockError(state)) : '') + '</div></div>';
  }).join('');
  const contracts = logistics.hulls.map((hull, index) => {
    const fees=FrontierPorts.shipyardFees(state,index);
    const reason=logistics.hullQuote(state,index)||(FrontierPorts.wallet(state)<fees.total?'Requires '+formatMorrows(fees.total)+' for shipyard fees.':'');
    return '<div class="base-row"><img class="fleet-thumb" alt="" width="160" height="90" src="' + ShipMesh.thumbnail(F.modules.presetAssembly(index), F.modules.defaultPaint, 160, 90) +
      '"><div><strong>' + hull.name + '</strong><p>' + hull.role + ' · ' + hull.cells + ' grid cells · ' + hull.hull +
      ' hull · ' + hull.slots + ' starting item slots</p><p>' + (F.debugMode(state)?'No materials or components':materials(hull.cost) + ' · ' + hull.parts + ' components') + ' · ' + durationText(logistics.jobDuration(state, 'shipyard', hull.time)) +
      '</p><p>'+formatMorrows(fees.labor)+' labor'+(fees.license?' · '+formatMorrows(fees.license)+' blueprint license':'')+
      '</p>' + reasonText(reason) + '</div>' + button('Build hull', 'base-hull', index, reason) + '</div>';
  }).join('');
  return '<div class="base-split">' + card('Garage', ships.length + ' / ' + (logistics.level(state, 'garage') ? 8 : 1) + ' ships in roster', rows) +
    card('Shipyard', 'Build a hull for personal exploration or a trade route.', contracts) + '</div>';
}
function baseRoutes() {
  const home = state.home;
  return card('Trade routes', home.routes.length + ' / ' + logistics.level(state, 'trade') + ' berths used. Build a berth, load a packed depot, and deploy it on a landable world.' +
    (logistics.links(state, 'trade').includes('dock') ? ' Dock link active: +10% throughput.' : ''),
  home.routes.length ? '<div class="route-grid">' + home.routes.map(route => {
    const [alloy, crystal] = logistics.rates(state, route);
    return '<article class="trade-card"><h3>' + route.planet + '</h3><p class="subtle">' + route.world + ' · ' + route.ly.toFixed(1) +
      ' ly · ' + route.ships.length + ' assigned ' + (route.ships.length === 1 ? 'ship' : 'ships') + '</p>' +
      '<p class="trade-rate">' + alloy.toFixed(2) + ' alloy/min · ' + crystal.toFixed(2) + ' crystal/min</p><div class="actions">' +
      button(route.paused ? 'Resume' : 'Pause', 'base-route-pause', route.id) +
      ['balanced', 'alloy', 'crystal'].map(mix => button(mix[0].toUpperCase() + mix.slice(1), 'base-route-mix', route.id + '/' + mix, '',
        'aria-pressed="' + (route.mix === mix) + '"')).join('') + '</div><div class="trade-fleet">' + home.ships.filter(ship => ship.id !== state.activeShip).map(ship => {
        const assigned = route.ships.includes(ship.id);
        const fit = F.modules.calculateShipStats(ship);
        const reason = assigned ? '' : logistics.routeEligibility(state, route, ship);
        return '<div class="base-row"><div><strong>' + ship.name + '</strong><p>' + logistics.spaces(state, ship) + ' slots · ' +
          F.drives[fit.drive].name + '</p>' + reasonText(reason) + '</div>' + button(assigned ? 'Recall' : 'Assign', 'base-route-ship', route.id + '/' + ship.id, reason) + '</div>';
      }).join('') + '</div></article>';
  }).join('') + '</div>' : '<p class="detail-note">No depots deployed.</p>');
}
function baseMarket() {
  const range = logistics.beaconRange(state);
  const body = logistics.beaconOffers.map(offer => {
    const inRange = offer.ly <= range;
    const issue = logistics.barterQuote(state, offer);
    const restock = state.home.beaconTrades?.[offer.id] || 0;
    return '<div class="trade-card barter-card"><h3>' + offer.relay + '</h3><p class="subtle">' + offer.ly + ' ly · ' +
      (inRange ? 'In range' : 'Out of range') + '</p><p class="trade-rate">' + (offer.item ? '1 ' + logistics.items[offer.item].toLowerCase() : materials(offer.reward)) +
      '</p><p>Give ' + materials(offer.cost) + '</p><div class="actions">' + button('Exchange', 'base-barter', offer.id, issue) + '</div>' +
      (inRange && restock > Date.now() ? '<p class="detail-note" data-barter-reopens="' + restock + '">Restock in ' + baseTime(restock - Date.now()) + '</p>' :
        inRange ? reasonText(issue) : '') + '</div>';
  }).join('');
  return card('Trade Beacon', range ? range + ' ly range · Exchanges use and deliver to home stock.' :
    'Build the Trade Beacon to open local barter, then upgrade it to reach more suppliers.', '<div class="route-grid">' + body + '</div>');
}
function baseProgression() {
  const milestones = [
    ['0–45 min · Break ground', 'Found a base on a surveyed, landable world. The colony kit adds ' + materials(logistics.colonyKit) + '. Place a Factory and a Parts depot edge to edge so they link, then fit the Veil Drive.'],
    ['45 min–2 h · Tool up', 'Add a Power plant beside the Factory and a Refinery to turn spare crystal into alloy. Queue components and module chassis while you explore.'],
    ['2–5 h · First trade route', 'Build a Garage, Shipyard and Trade dock. Put the Trade dock against the landing pad for +10% throughput, then deploy a packed depot and assign a second ship.'],
    ['5–12 h · Build a fleet', 'Upgrade the Shipyard, build Couriers or Bulk Haulers and add berths. Reach Vesper with the Slipstream Drive.'],
    ['12 h onward · Deep-field economy', 'Link the Research lab and Deep scanner, then run rare-signature searches to build the exotic reserve.'],
  ];
  return '<div class="base-split">' + card('Progression plan', 'Target playtimes for a steady early grind, including production waits.',
    '<ol class="milestones">' + milestones.map(([title, text]) => '<li><strong>' + title + '</strong><p>' + text + '</p></li>').join('') + '</ol>') +
    card('Late-game plans', 'Planned systems. No resources are spent on these yet.',
      '<div class="project-card"><strong>Wormhole aperture</strong><p>Deep-space jumping from home. Planned cost 1,200 alloy, 750 crystal, and 220 exotics.</p></div>' +
      '<div class="project-card"><strong>Stellar collector</strong><p>Collect power from a star to supply orbital industry. Planned cost 800 alloy, 450 crystal, and 120 exotics.</p></div>') + '</div>';
}
function renderHomebase() {
  if (baseView === 'clan' && !state.clan) baseView = 'factory';
  if (baseView === 'clan') return renderClanBase();
  const home = state.home;
  if (!home) {
    yard.canvas = null;
    $('homebase').innerHTML = card('Homebase', 'Survey a system, then found your base on a landable planet from its planet list.',
      '<p class="detail-note">Founding provides a landing pad and a colony kit of ' + materials(logistics.colonyKit) + ' to raise your first Factory and Parts depot.</p>' +
      (state.clan ? '<div class="actions">' + button('Open the ' + state.clan.name + ' clan base', 'base-tab', 'clan', '', 'class="primary"') + '</div>' : ''));
    return;
  }
  const nav = baseNav();
  const key = baseView + '/' + home.planet;
  if (yard.structureKey !== key) { yard.userCamera = false; yard.camera = null; }
  if (baseView === 'factory' && yard.canvas?.isConnected && yard.structureKey === key) {
    renderYardPanels();
    for (const b of document.querySelectorAll('#homebase .base-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.value === baseView));
    startYard();
    return;
  }
  if (baseView === 'hangar' && $('hangar-canvas')?.isConnected && yard.structureKey === key) {
    $('yard-head').innerHTML = yardHead();
    const shipKey = state.activeShip + '/' + JSON.stringify(state.assembly || null);
    if (hangar.key !== shipKey && hangar.viewer) { hangarReset(); hangar.viewer.selected = hangar.selected; hangar.viewer.set(hangar.draft, hangar.paint, { weapons: hangarWeapons() }); }
    for (const b of document.querySelectorAll('#homebase .base-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.value === baseView));
    renderHangarPanels();
    hangar.viewer?.start();
    return;
  }
  yard.structureKey = key;
  if (baseView === 'hangar') {
    yard.canvas = null;
    $('homebase').innerHTML = '<div class="panel base-head yard-head" id="yard-head"></div>' + nav + renderHangar();
    $('yard-head').innerHTML = yardHead();
    mountHangar();
    return;
  }
  if (baseView !== 'factory') {
    yard.canvas = null;
    $('homebase').innerHTML = '<div class="panel base-head yard-head" id="yard-head"></div>' + nav +
      (baseView === 'fleet' ? baseFleet() : baseView === 'routes' ? baseRoutes() : baseView === 'market' ? baseMarket() : baseProgression());
    $('yard-head').innerHTML = yardHead();
    return;
  }
  $('homebase').innerHTML = '<div class="panel base-head yard-head" id="yard-head"></div>' + nav +
    '<div class="yard-layout"><section class="panel yard-stage" aria-label="Colony plot"><div class="yard-tools" id="yard-tools"></div>' +
    '<canvas id="yard-canvas" tabindex="0" aria-label="Colony plot. Drag to pan, scroll to zoom, click a facility to inspect it. With keyboard focus, use the arrow keys and Enter."></canvas>' +
    '<div id="yard-strip" class="yard-strip"></div></section><aside class="panel yard-inspector" id="yard-inspector" tabindex="-1"></aside></div>';
  bindYard($('yard-canvas'));
  yard.camera = yard.userCamera ? yard.camera : null;
  renderYardPanels();
  startYard();
}

// ---------- Clan base ----------
// The colony view renders the clan base by standing a clan "state" in for the pilot while it draws and handles input.
let yardOwner = null;
function withYardState(fn) {
  if (yardOwner || baseView !== 'clan' || !state.clan?.base) return fn();
  yardOwner = state;
  state = FrontierClan.proxy(yardOwner, yardOwner.clan.base);
  try { return fn(); } finally { state = yardOwner; yardOwner = null; }
}
const clanCan = key => !!(yardOwner || state).clan?.perms?.includes(key);
// Colony buttons are shared; on the clan base they send the clan version of the command.
function clanCommandFor(command) {
  if (view === 'homebase' && baseView === 'clan' && /^base-(build|place|produce|store|load)$/.test(command.type)) return { ...command, type: 'clan-' + command.type };
  return command;
}
function baseNav() {
  const tabs = { factory: 'Colony', hangar: 'Hangar', fleet: 'Garage and shipyard', routes: 'Trade routes', market: 'Beacon market', progression: 'Progression' };
  if (state.clan) tabs.clan = 'Clan base';
  return '<nav class="tabs base-tabs" aria-label="Homebase views">' + Object.entries(tabs).map(([id, name]) => button(name, 'base-tab', id, '', 'aria-pressed="' + (baseView === id) + '"')).join('') + '</nav>';
}
const ledgerVerbs = { expand: 'funded the Planet layer expansion with', terraform: 'funded a terraforming stage with', 'raid-repelled': 'repelled a raid and recovered', 'raid-lost': 'lost a raid:', charter: 'chartered the base with', unload: 'unloaded', donate: 'donated', load: 'took from stores', build: 'started construction for', place: 'moved a facility', produce: 'queued production for', store: 'stored', refit: 'refitted for', paint: 'repainted' };
function ledgerDelta(delta) {
  const parts = (delta?.resources || []).map((n, i) => n ? (n > 0 ? '+' : '') + n + ' ' + F.resources[i].toLowerCase() : '').filter(Boolean)
    .concat(Object.entries(delta?.items || {}).map(([id, n]) => (n > 0 ? '+' : '') + n + ' ' + (logistics.items[id] || id).toLowerCase()));
  return parts.join(' · ');
}
function clanLedger() {
  const rows = (yardOwner || state).clan?.ledger || [];
  if (!rows.length) return '<p class="subtle">No contributions yet.</p>';
  return '<ol class="clan-ledger">' + rows.map(row => '<li><span><b>' + (row.pilot || (row.action.startsWith('raid') ? 'Clan defense' : 'Former member')) + '</b> ' + (ledgerVerbs[row.action] || row.action) + '</span><span class="clan-delta">' +
    ledgerDelta(row.delta) + '</span><small>' + new Date(row.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) + '</small></li>').join('') + '</ol>';
}
function clanHead() {
  const real = yardOwner, clan = real.clan, base = clan.base, here = FrontierClan.landed(real, base), local = real.location === base.system, grid = logistics.grid(state);
  const repair = Math.ceil((F.modules.stats(real).hull - real.hullHP) / 4);
  const roleText = clan.leader ? 'Leader' : FrontierClan.roles[clan.role]?.name || 'Member';
  const flying = real.scoop ? 'Finish fuel collection first.' : real.battle ? 'Finish the engagement first.' : '';
  const loads = here ? Object.entries(logistics.items).filter(([id]) => id !== 'parcel' && logistics.availableItem(state, id)).map(([id, name]) =>
    button('Load ' + name.toLowerCase(), 'clan-base-load', id, !clanCan('stores') ? 'Your clan role cannot use clan stores.' :
      logistics.occupied(real) + logistics.itemSpace[id] > logistics.spaces(real) ? 'No free cargo space.' : '')).join('') : '';
  const donate = F.resources.map((name, i) => [10, 50].map(n => button('Give ' + n + ' ' + name.toLowerCase(), 'clan-base-donate', i + ':' + n,
    !clanCan('donate') ? 'Your clan role cannot donate.' : real.resources[i] < n ? 'Not enough ' + name.toLowerCase() + ' in your homebase stock.' : '')).join('')).join('');
  return '<div><div class="eyebrow">' + (here ? 'Landed at the clan base' : local ? 'In orbit over the clan base' : 'Clan base · remote command') + ' · ' + roleText + '</div><h2>' + clan.name +
    '</h2><p class="subtle">' + base.planet + ' · ' + systemName(F.recordAt(real.seed, base.system)) + ' · ' + base.world + ' · ' + clan.members + ' member' + (clan.members === 1 ? '' : 's') +
    ' · ' + base.plot.cols + '×' + base.plot.rows + ' plot · clan territory</p></div>' +
    '<div class="yard-stats">' + F.resources.map((name, i) => '<div class="cargo-card"><span>Treasury ' + name.toLowerCase() + '</span><strong>' + base.resources[i] + '</strong></div>').join('') +
    '<div class="cargo-card yard-power"><span>Grid</span><strong>' + grid.draw + ' / ' + grid.supply + '</strong><meter min="0" max="' + grid.supply + '" value="' + grid.draw + '"></meter></div></div>' +
    '<div class="actions">' +
    (local && !here ? button('Land at clan base', 'clan-base-land', '', !clanCan('land') ? 'Your clan role cannot land here.' : flying, 'class="primary"') : '') +
    (here ? button('Refuel · free', 'clan-base-refuel', '', real.fuel >= F.capacity(real) ? 'Tank full.' : '', 'class="primary"') +
      button('Unload to treasury', 'clan-base-unload', '', !clanCan('donate') ? 'Your clan role cannot unload here.' : logistics.hasCargo(real) ? '' : 'Cargo hold is empty.') +
      (repair > 0 ? button('Repair hull · ' + repair + ' alloy', 'clan-base-repair', '', real.resources[0] < repair ? 'Not enough alloy in your homebase stock.' : '') : '') +
      loads + button('Lift off', 'clan-base-launch', '') : '') +
    (!local ? '<p class="subtle">Fly to ' + systemName(F.recordAt(real.seed, base.system)) + ' to land. Fuel is free for members.</p>' : '') + '</div>' +
    '<details class="clan-donate"><summary>Donate from your homebase stock</summary><div class="actions">' + donate + '</div></details>';
}
const raidTime = ms => { const m = Math.max(0, Math.ceil(ms / 60000)); return m >= 60 ? Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min' : m + ' min'; };
function clanDevelopment() {
  const real = yardOwner, base = real.clan.base, C = FrontierClan, layer = C.layerOf(base), now = Date.now(), job = base.project;
  const spend = clanCan('spend') ? '' : 'Officers spend the treasury on development.';
  const progress = job ? '<div class="yard-progress"><span>' + (job.kind === 'expand' ? 'Expanding to the Planet layer' : 'Terraforming stage ' + job.stage) + '</span><progress max="1" value="' +
    Math.min(1, (now - job.startedAt) / (job.endsAt - job.startedAt)).toFixed(3) + '"></progress><strong>' + raidTime(job.endsAt - now) + '</strong></div>' : '';
  let body;
  if (layer === 'outpost') {
    const plan = C.expansion.planet, reason = spend || C.expandQuote(base);
    body = '<p>Expand across the whole planet. The plot grows to 24×18, a planetary grid adds 10 power, and three extraction sites open in the blueprints: the Mining rig, Deep drill and Atmosphere processor. They feed the treasury every hour.</p>' +
      '<p class="detail-note">' + materials(plan.cost) + ' from the treasury · ' + plan.time / 3600000 + ' h · needs a Defense grid, because a bigger base draws bigger raids.</p>' +
      '<div class="actions">' + button('Expand to Planet layer', 'clan-base-expand', 'planet', reason, 'class="primary"') + '</div>' + (job ? '' : reasonText(reason));
  } else {
    const rate = C.planetYield(real, base), T = C.terraforming, stage = base.terraform || 0, reason = spend || C.terraformQuote(base);
    const perHour = rate.some(Boolean) ? rate.map((n, i) => n ? '+' + Math.round(n * 10) / 10 + ' ' + F.resources[i].toLowerCase() : '').filter(Boolean).join(' · ') + ' per hour' : 'No extraction sites yet. Build them from the blueprints.';
    body = '<p class="trade-rate">' + perHour + '</p><p class="subtle">' + base.world + (base.originalWorld ? ' (formerly ' + base.originalWorld + ')' : '') +
      ' · touching partners add 10% each' + (base.extracted ? ' · ' + materials(base.extracted) + ' extracted so far' : '') + '</p>' +
      '<h4>Terraforming · stage ' + stage + ' of ' + T.stages + '</h4><p>' + (stage >= T.stages ? 'Complete. The world is now Earthlike and every site runs at +' + T.bonus * T.stages * 100 + '%.' :
        'Each stage adds +' + T.bonus * 100 + '% to every extraction site. The last stage turns the world Earthlike.') + '</p>' +
      (stage < T.stages ? '<p class="detail-note">Next stage · ' + materials(T.cost) + ' · ' + T.time / 3600000 + ' h</p><div class="actions">' +
        button('Start stage ' + (stage + 1), 'clan-base-terraform', '', reason) + '</div>' + (job ? '' : reasonText(reason)) : '');
  }
  return '<h3>Development · ' + C.layers[layer].name + ' layer</h3>' + progress + body;
}
function clanDefense() {
  const real = yardOwner, clan = real.clan, base = clan.base, d = FrontierClan.defense(base), raid = base.raid, now = Date.now();
  const postures = Object.entries(FrontierClan.postures).map(([id, info]) => button(info.name, 'clan-base-posture', id,
    clanCan('command') ? (d.posture === id ? 'Current posture.' : '') : 'Officers set the defense posture.', 'aria-pressed="' + (d.posture === id) + '"')).join('');
  const sortieReason = !clanCan('defend') ? 'Your clan role cannot fly defense.' : real.location !== base.system ? 'Fly to the clan base system to defend it.' :
    real.weapon === null ? 'Install a weapon first.' : real.battle || real.scoop ? 'Finish the current flight action first.' : '';
  const stats = [['Defense grid', d.grid], ['Shields', d.shield], ['Drones', d.posture === 'intercept' ? d.droneValue + ' · ' + d.drones + ' launching' : FrontierClan.droneCount(base) + ' in store'],
    ...(raid ? [['Sortie kills', d.killValue + ' · ' + d.kills + ' down']] : []), ...(d.veteranValue ? [['Raid veterans', d.veteranValue]] : []),
    ...(d.gridBonus ? [['Reinforced grid', '+' + d.gridBonus]] : []), ['Total defense', '<b>' + d.total + '</b>']];
  let status;
  if (raid) {
    const ready = d.total >= raid.strength;
    status = '<div class="clan-raid ' + (ready ? 'held' : 'alert') + '" role="status"><b>Iron Reaver raid incoming</b><span>Arrives in <strong>' + raidTime(raid.arrivesAt - now) + '</strong> · strength ' + raid.strength + ' against defense ' + d.total + ' · ' + (ready ? 'defenses should hold' : 'defenses will not hold') + '</span></div>' +
      '<div class="actions">' + button('Fly defense sortie', 'clan-base-sortie', '', sortieReason, 'class="primary"') + '</div>';
  } else {
    status = '<p class="subtle">No raid detected. The next raid window opens in about ' + Math.max(1, Math.round((base.nextRaidAt - now) / 3600000)) + ' h, and raids are announced ' +
      FrontierClan.raidTiming.warning / 3600000 + ' hours before they arrive. Facilities are never destroyed; a raid that breaks through takes a share of stores and can delay jobs.</p>';
  }
  const recent = (base.raidLog || []).slice(0, 3).map(r => '<li><span><b>' + (r.held ? 'Repelled' : 'Broke through') + '</b> · strength ' + r.strength + ' against ' + r.defense +
    (r.kills ? ' · ' + r.kills + ' shot down' : '') + (r.dronesLost ? ' · ' + r.dronesLost + ' drones lost' : '') +
    (r.held ? ' · salvage recovered' : ' · lost ' + r.share + '% of stores' + (r.delay ? ' · jobs delayed ' + Math.round(r.delay) + ' min' : '')) + '</span><small>' +
    new Date(r.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) + '</small></li>').join('');
  const test = clan.leader && F.debugMode(real) && !raid ? '<div class="actions">' + button('Test raid · arrives in 3 min', 'clan-base-raid-test', '') + '</div>' : '';
  return '<h3>Defense</h3>' + status + '<dl class="clan-defense-stats">' + stats.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>' +
    '<h4>Posture</h4><div class="actions clan-postures">' + postures + '</div><p class="subtle">' + FrontierClan.postures[d.posture].info + '</p>' +
    (recent ? '<h4>Recent raids</h4><ol class="clan-raids">' + recent + '</ol>' : '') + test;
}
function renderClanBase() {  const clan = state.clan, base = clan.base, nav = state.home ? baseNav() : '';
  if (!base) {
    yard.canvas = null; yard.structureKey = 'clan/none';
    const charter = FrontierClan.charter;
    $('homebase').innerHTML = nav + card(clan.name + ' · clan base', clan.members + ' member' + (clan.members === 1 ? '' : 's') + ' · no clan base yet.',
      '<p>A clan base is a shared colony every member can land at. Refuelling there is free, unloading fills the clan treasury, and members build and produce on it from anywhere according to their role.</p>' +
      '<p class="detail-note">' + (clan.leader ? 'Fly to a surveyed system that nobody owns, or one you founded yourself, open its planet list and choose “Found clan base”.' :
        'Only the clan leader can found the clan base.') + ' Charter: ' + materials(charter.cost) + ' from the leader’s homebase stock and at least ' + charter.members +
      ' members. It starts with a ' + charter.plot.cols + '×' + charter.plot.rows + ' plot, a dock, power plant and parts depot, and ' + materials(charter.treasury) +
      ' in the treasury. The system becomes clan territory: one founder per system.</p>');
    return;
  }
  const key = 'clan/' + base.planet;
  if (yard.canvas?.isConnected && yard.structureKey === key) {
    renderYardPanels();
    for (const b of document.querySelectorAll('#homebase .base-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.value === baseView));
    startYard();
    return;
  }
  if (yard.structureKey !== key) { yard.userCamera = false; yard.camera = null; yard.mode = null; yard.menu = false; }
  yard.structureKey = key;
  $('homebase').innerHTML = '<div class="panel base-head yard-head clan-head" id="yard-head"></div>' + nav +
    '<div class="yard-layout"><section class="panel yard-stage" aria-label="Clan base plot"><div class="yard-tools" id="yard-tools"></div>' +
    '<canvas id="yard-canvas" tabindex="0" aria-label="Clan base plot. Drag to pan, scroll to zoom, click a facility to inspect it. With keyboard focus, use the arrow keys and Enter."></canvas>' +
    '<div id="yard-strip" class="yard-strip"></div></section><aside class="panel yard-inspector" id="yard-inspector" tabindex="-1"></aside></div>' +
    '<section class="panel clan-planet" id="clan-planet"></section>' +
    '<section class="panel clan-defense" id="clan-defense" aria-live="polite"></section>' +
    '<section class="panel clan-ledger-panel"><h3>Treasury ledger</h3><p class="subtle">Every charter, donation, withdrawal and build is recorded with the pilot who made it.</p><div id="clan-ledger"></div></section>';
  bindYard($('yard-canvas'));
  renderYardPanels();
  startYard();
}
