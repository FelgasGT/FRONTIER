'use strict';
// Homebase: top-down planetary colony map rendered directly over the chosen planet surface texture,
// paired with an interactive orbital landing site picker.

let baseView = 'factory';
const logistics = Frontier.logistics;
const TILE = 72;

const yard = {
  selected: 'dock', menu: false, mode: null, camera: null, userCamera: false, hover: null, cursor: null,
  canvas: null, ctx: null, dpr: 1, running: false, last: 0, t: 0, particles: [],
  pointers: new Map(), drag: null, focusRing: false, structureKey: '',
  shipImg: null, shipSrc: '',
};

const equipmentPaint = {
  dock:'#e3b678', garage:'#c7b48c', factory:'#d39360', depot:'#a1ad93', shipyard:'#e5ba6f',
  power:'#d5a84a', scanner:'#9caed0', trade:'#ceaa77', refinery:'#b78364', lab:'#9bb4a4', beacon:'#ace0c9',
  wormhole:'#b4a3ff', solar:'#ffc180', turrets:'#c9786a', shield:'#8fb8e8', rig:'#d8a23a', drill:'#b08868', atmos:'#7fc4b0',
};

const worldLooks = {
  Rocky: { ground:['#4f4840','#7a6f61','#a8977d'], rock:'#6e655a', kind:'rock' },
  'Ice world': { ground:['#6f8ea3','#a9c4ce','#e4f2f5'], rock:'#8fa9b8', kind:'ice' },
  Desert: { ground:['#7a5434','#b0804d','#e0b47c'], rock:'#8d6a4b', kind:'sand' },
  'Ocean world': { ground:['#1c4855','#2f7380','#79b6ad'], rock:'#4d5a5c', kind:'water' },
  'Barren / Airless': { ground:['#3f3f42','#68676a','#9a989a'], rock:'#5d5c60', kind:'dust' },
  'Volcanic / Magma': { ground:['#1d1716','#3b2f2b','#5d4b43'], rock:'#3a302c', kind:'lava' },
  'Toxic / Greenhouse': { ground:['#4d4a22','#7e7a36','#b8b05a'], rock:'#5e5a33', kind:'toxic' },
  'Anomalous / Ruin': { ground:['#3b3348','#5f5470','#8f80a3'], rock:'#5a4f6a', kind:'ruin' },
  'Iron world': { ground:['#4a2e22','#7a4a33','#a86f4d'], rock:'#6b4231', kind:'rock' },
  'Ammonia ocean world': { ground:['#1f4a4d','#3f7d78','#8cc4b5'], rock:'#4f6461', kind:'water' },
  'Ammonia terrestrial world': { ground:['#3f5a55','#6a8a7e','#a5c2b0'], rock:'#5c7068', kind:'ammonia' },
  'Earthlike world': { ground:['#2e4a26','#4f7a3a','#8fae62'], rock:'#6c6a5d', kind:'grass' },
};

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = v => clamp(v, 0, 1);
const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgbStr = (c, a = 1) => 'rgba(' + c.map(v => Math.round(clamp(v, 0, 255))).join(',') + ',' + a + ')';
const mixRgb = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function seeded(key) {
  let h = 1779033703 ^ key.length;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 3432918353);
    h = h << 13 | h >>> 19;
  }
  return () => {
    h = Math.imul(h ^ h >>> 16, 2246822507);
    h = Math.imul(h ^ h >>> 13, 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

function surface(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

// ---------- Facility top-down WebP sprites ----------
const facilitySprites = new Map();
const SPRITE_IDS = [
  'dock', 'garage', 'factory', 'depot', 'shipyard', 'power', 'scanner', 'trade',
  'refinery', 'lab', 'beacon', 'wormhole', 'solar', 'turrets', 'shield', 'rig', 'drill', 'atmos',
];

function getFacilitySprite(id) {
  if (!SPRITE_IDS.includes(id)) return null;
  let entry = facilitySprites.get(id);
  if (!entry) {
    const img = new Image();
    entry = { img, loaded: false, failed: false };
    img.onload = () => {
      entry.loaded = true;
      if (yard.canvas?.isConnected) withYardState(() => drawYard(performance.now()));
    };
    img.onerror = () => { entry.failed = true; };
    img.src = 'outpost/facility-' + id + '.webp';
    facilitySprites.set(id, entry);
  }
  return entry.loaded ? entry.img : null;
}

function preloadFacilitySprites() {
  for (const id of SPRITE_IDS) getFacilitySprite(id);
}

// ---------- Planet texture extraction & landing site sampling ----------
const planetSurfaceCache = new Map();
const landingPatchCache = new Map();
const MAX_SITE_RADIUS = 0.78;

function resolveWorldType(worldType) {
  if (typeof moonSurface === 'function') return moonSurface(worldType);
  return worldType || 'Rocky';
}

function planetFlatSurface(worldType, planetKey) {
  const resolved = resolveWorldType(worldType);
  const cacheKey = resolved + '|' + (planetKey || 'world');
  if (planetSurfaceCache.has(cacheKey)) return planetSurfaceCache.get(cacheKey);
  if (planetSurfaceCache.size > 16) {
    const firstKey = planetSurfaceCache.keys().next().value;
    planetSurfaceCache.delete(firstKey);
  }
  const size = 512, r = size / 2;
  const [c, ctx] = surface(size);
  const tones = (typeof planetTones !== 'undefined' && planetTones[resolved])
    || (worldLooks[resolved]?.ground ? [worldLooks[resolved].ground[1], worldLooks[resolved].ground[0]] : ['#7a6f61', '#4f4840']);

  // Neutral flat surface base matching planetTones (no night-side black terminator so any site is legible)
  const bg = ctx.createRadialGradient(r * 0.85, r * 0.82, r * 0.08, r, r, r);
  bg.addColorStop(0, tones[0]);
  bg.addColorStop(1, tones[1] || tones[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.beginPath();
  ctx.arc(r, r, r, 0, Math.PI * 2);
  ctx.clip();
  if (typeof paintPlanetGeology === 'function') {
    paintPlanetGeology(ctx, r, r, r, resolved, planetKey || 'world', { noClouds: true });
  }
  ctx.restore();

  planetSurfaceCache.set(cacheKey, c);
  return c;
}

function clampSiteDisk(u, v) {
  let x = Number(u) || 0, y = Number(v) || 0;
  const d = Math.hypot(x, y);
  if (d > MAX_SITE_RADIUS) {
    x = (x / d) * MAX_SITE_RADIUS;
    y = (y / d) * MAX_SITE_RADIUS;
  }
  return [x, y];
}

function diskToLatLon(u, v) {
  const lat = (-Math.asin(clamp(v, -1, 1)) * 180) / Math.PI;
  const cosLat = Math.max(0.08, Math.sqrt(Math.max(0, 1 - v * v)));
  const lon = (Math.asin(clamp(u / cosLat, -1, 1)) * 180) / Math.PI;
  return {
    lat: Math.round(lat * 10) / 10,
    lon: Math.round(lon * 10) / 10,
  };
}

function formatSiteCoords(site) {
  if (!site || !Number.isFinite(site.lat) || !Number.isFinite(site.lon)) return '';
  const ns = site.lat >= 0 ? 'N' : 'S';
  const ew = site.lon >= 0 ? 'E' : 'W';
  return Math.abs(site.lat).toFixed(1) + '°' + ns + ' · ' + Math.abs(site.lon).toFixed(1) + '°' + ew;
}

function sampleLandingSite(worldType, planetKey, rawU, rawV) {
  const resolved = resolveWorldType(worldType);
  const [u, v] = clampSiteDisk(rawU, rawV);
  const { lat, lon } = diskToLatLon(u, v);
  const flat = planetFlatSurface(resolved, planetKey);
  const ctx = flat.getContext('2d', { willReadFrequently: true });
  const cx = Math.round(256 + u * 256);
  const cy = Math.round(256 + v * 256);
  const rad = 7;
  const sx = clamp(cx - rad, 0, 512 - rad * 2 - 1);
  const sy = clamp(cy - rad, 0, 512 - rad * 2 - 1);
  const img = ctx.getImageData(sx, sy, rad * 2 + 1, rad * 2 + 1).data;

  let rSum = 0, gSum = 0, bSum = 0, count = img.length / 4;
  let blueCount = 0, whiteCount = 0, hotCount = 0;
  for (let i = 0; i < img.length; i += 4) {
    const rr = img[i], gg = img[i + 1], bb = img[i + 2];
    rSum += rr; gSum += gg; bSum += bb;
    if (bb > rr * 1.16 && bb > gg * 1.04) blueCount++;
    if (rr > 188 && gg > 192 && bb > 196) whiteCount++;
    if (rr > 145 && rr > gg * 1.48 && rr > bb * 1.8) hotCount++;
  }
  const r = rSum / count, g = gSum / count, b = bSum / count;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const blueFrac = blueCount / count;
  const whiteFrac = whiteCount / count;
  const hotFrac = hotCount / count;

  let water = false;
  let terrain = 'Surface Flats';

  if (resolved === 'Ocean world') {
    water = true;
    terrain = Math.abs(lat) > 64 || whiteFrac > 0.35 ? 'Polar Sea Ice' : luma > 105 ? 'Atoll Shoal' : 'Deep Pelagic Sea';
  } else if (resolved === 'Ammonia ocean world') {
    water = true;
    terrain = Math.abs(lat) > 64 ? 'Frozen Ammonia Shelf' : luma > 105 ? 'Turquoise Shoal' : 'Ammonia Sea';
  } else if (resolved === 'Earthlike world') {
    if (whiteFrac > 0.42 || Math.abs(lat) > 67) {
      terrain = 'Polar Ice Shelf';
    } else if (blueFrac > 0.52) {
      water = true;
      terrain = blueFrac < 0.86 ? 'Coastal Waters' : 'Open Ocean';
    } else if (blueFrac > 0.14) {
      terrain = 'Coastal Plains';
    } else if (g >= r * 0.96 && g > b * 1.06) {
      terrain = luma < 105 ? 'Temperate Forest' : 'Verdant Plains';
    } else {
      terrain = luma > 145 ? 'Arid Highlands' : 'Continental Ridge';
    }
  } else if (resolved === 'Ammonia terrestrial world') {
    if (b > r * 1.15 && g > r * 1.08 && luma < 118) {
      water = true;
      terrain = 'Ammonia Basin Sea';
    } else if (Math.abs(lat) > 62 || luma > 155) {
      terrain = 'Cryo-Frost Cap';
    } else {
      terrain = 'Ammonia Tundra';
    }
  } else if (resolved === 'Ice world') {
    terrain = Math.abs(lat) > 60 ? 'Polar Glacier' : luma > 170 ? 'Bright Ice Sheet' : 'Fractured Cryo-Basin';
  } else if (resolved === 'Volcanic / Magma') {
    terrain = hotFrac > 0.14 ? 'Active Magma Rift' : luma < 65 ? 'Obsidian Crust' : 'Basalt Flats';
  } else if (resolved === 'Desert') {
    terrain = luma > 165 ? 'Salt & Dune Basin' : r > g * 1.25 ? 'Red Mesa Plateau' : 'Wind-Swept Erg';
  } else if (resolved === 'Iron world') {
    terrain = r > g * 1.35 ? 'Ferric Ore Ridge' : luma < 75 ? 'Iron Crater Floor' : 'Rust Regolith';
  } else if (resolved === 'Toxic / Greenhouse') {
    terrain = luma > 145 ? 'Sulfur Flats' : 'Acidic Basin';
  } else if (resolved === 'Anomalous / Ruin') {
    terrain = luma > 125 ? 'Monolith Terrace' : 'Anomalous Basin';
  } else if (resolved === 'Barren / Airless') {
    terrain = luma < 85 ? 'Impact Mare' : luma > 130 ? 'Crater Rim Uplands' : 'Regolith Plains';
  } else {
    terrain = luma < 85 ? 'Lowland Basin' : luma > 135 ? 'Highland Terrace' : 'Rocky Plateau';
  }

  return {
    u: Math.round(u * 10000) / 10000,
    v: Math.round(v * 10000) / 10000,
    lat,
    lon,
    water,
    terrain,
    rgb: [Math.round(r), Math.round(g), Math.round(b)],
  };
}

function defaultLandingSite(worldType, planetKey) {
  const resolved = resolveWorldType(worldType);
  const rand = seeded('site:' + resolved + ':' + (planetKey || 'world'));
  // Try a handful of well-centered candidates; prefer dry land on Earthlike / Ammonia terrestrial if available
  let fallback = null;
  for (let i = 0; i < 14; i++) {
    const angle = rand() * Math.PI * 2;
    const rad = 0.08 + rand() * 0.44;
    const candidate = sampleLandingSite(resolved, planetKey, Math.cos(angle) * rad, Math.sin(angle) * rad);
    if (!fallback) fallback = candidate;
    if (!candidate.water || resolved === 'Ocean world' || resolved === 'Ammonia ocean world') return candidate;
  }
  return fallback || sampleLandingSite(resolved, planetKey, 0.14, -0.12);
}

function activeLandingSite(home) {
  const worldType = resolveWorldType(home.world);
  if (home.site && Number.isFinite(home.site.u) && Number.isFinite(home.site.v)) {
    const sampled = sampleLandingSite(worldType, home.planet, home.site.u, home.site.v);
    return {
      ...sampled,
      ...home.site,
      terrain: home.site.terrain || sampled.terrain,
      water: typeof home.site.water === 'boolean' ? home.site.water : sampled.water,
      rgb: sampled.rgb,
    };
  }
  return defaultLandingSite(worldType, home.planet);
}

// Micro-relief overlay: adds crisp close-up surface texture (mineral grain, small craters,
// wind ripples, ice cracks, lava fissures, or gentle ocean swell) while letting the real
// zoomed planet texture dominate underneath.
function paintMicroRelief(ctx, size, worldType, seedKey, isWater) {
  const look = worldLooks[resolveWorldType(worldType)] || worldLooks.Rocky;
  const kind = isWater ? 'water' : look.kind;
  const rand = seeded('micro:' + seedKey);

  // Fine mineral / surface grain noise
  const grainSize = 256;
  const [gc, gctx] = surface(grainSize);
  const gimg = gctx.createImageData(grainSize, grainSize);
  for (let i = 0; i < grainSize * grainSize; i++) {
    const n = rand();
    const v = kind === 'ice' ? 116 + n * 24 : kind === 'water' ? 118 + n * 20 : 96 + n * 64;
    gimg.data[i * 4] = v;
    gimg.data[i * 4 + 1] = v;
    gimg.data[i * 4 + 2] = v;
    gimg.data[i * 4 + 3] = kind === 'water' ? 28 : 44;
  }
  gctx.putImageData(gimg, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  const pat = ctx.createPattern(gc, 'repeat');
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();

  // Subtle world-specific macro/micro surface features
  ctx.save();
  if (kind === 'water') {
    // Gentle organic ocean wave glints and soft depth ripples
    for (let i = 0; i < 90; i++) {
      const x = rand() * size, y = rand() * size;
      const len = 14 + rand() * 34;
      ctx.strokeStyle = i % 2 ? 'rgba(185,235,255,0.08)' : 'rgba(6,20,34,0.09)';
      ctx.lineWidth = 1.1 + rand() * 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + len * 0.5, y - 3 + rand() * 6, x + len, y + (rand() - 0.5) * 3);
      ctx.stroke();
    }
  } else if (kind === 'sand') {
    for (let i = 0; i < 54; i++) {
      const x = rand() * size, y = rand() * size, len = 60 + rand() * 140;
      ctx.strokeStyle = i % 2 ? 'rgba(255,232,190,0.11)' : 'rgba(65,36,16,0.14)';
      ctx.lineWidth = 2 + rand() * 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + len * 0.3, y - 10, x + len * 0.7, y + 10, x + len, y - 2);
      ctx.stroke();
    }
  } else if (kind === 'ice' || kind === 'ammonia') {
    for (let i = 0; i < 24; i++) {
      let px = rand() * size, py = rand() * size, a = rand() * Math.PI * 2;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(235,250,255,0.22)' : 'rgba(24,52,72,0.22)';
      ctx.lineWidth = 0.9 + rand() * 1.2;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let k = 0; k < 6; k++) {
        a += (rand() - 0.5) * 0.85;
        px += Math.cos(a) * (18 + rand() * 26);
        py += Math.sin(a) * (18 + rand() * 26);
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (kind === 'lava') {
    for (let i = 0; i < 20; i++) {
      let px = rand() * size, py = rand() * size, a = rand() * Math.PI * 2;
      const glowing = i < 7;
      ctx.strokeStyle = glowing ? 'rgba(255,115,38,0.28)' : 'rgba(0,0,0,0.3)';
      ctx.lineWidth = glowing ? 2.2 : 1.3;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let k = 0; k < 6; k++) {
        a += (rand() - 0.5) * 1.05;
        px += Math.cos(a) * (18 + rand() * 28);
        py += Math.sin(a) * (18 + rand() * 28);
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (kind === 'grass') {
    // Subtle terrain contour mottling & rocky outcrops
    for (let i = 0; i < 42; i++) {
      const x = rand() * size, y = rand() * size, rx = 10 + rand() * 34;
      ctx.fillStyle = i % 2 ? 'rgba(20,45,18,0.09)' : 'rgba(180,210,120,0.07)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, rx * (0.55 + rand() * 0.45), rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'ruin') {
    // Subtle ancient weathered geometric masonry lines etched in the ground
    ctx.strokeStyle = 'rgba(180,165,220,0.12)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 16; i++) {
      const x = rand() * size, y = rand() * size, w = 24 + rand() * 72, h = 24 + rand() * 72;
      ctx.strokeRect(x, y, w, h);
    }
  }

  // Subtle surface craters & scattered boulders for solid rocky/dust/iron/lava/toxic worlds
  if (!isWater && kind !== 'grass') {
    const craters = kind === 'dust' ? 22 : kind === 'rock' ? 14 : 8;
    for (let i = 0; i < craters; i++) {
      const x = rand() * size, y = rand() * size, rad = 6 + rand() * 24;
      ctx.fillStyle = 'rgba(0,0,0,0.13)';
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x + 1, y + 1, rad, Math.PI * 0.9, Math.PI * 1.85);
      ctx.stroke();
    }
  }
  if (!isWater) {
    // Tiny scattered surface pebbles/outcrops for scale
    for (let i = 0; i < 140; i++) {
      const x = rand() * size, y = rand() * size, s = 1 + rand() * 2.4;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.16)';
      ctx.beginPath();
      ctx.arc(x, y, s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function buildLandingPatch(worldType, planetKey, site, size = 1024, cropHalf = 48) {
  const resolved = resolveWorldType(worldType);
  const [u, v] = clampSiteDisk(site.u, site.v);
  const cacheKey = resolved + '|' + (planetKey || 'world') + '|' + u.toFixed(3) + ',' + v.toFixed(3) + '|' + size + '|' + cropHalf + '|' + (site.water ? 1 : 0);
  if (landingPatchCache.has(cacheKey)) return landingPatchCache.get(cacheKey);
  if (landingPatchCache.size > 14) {
    const firstKey = landingPatchCache.keys().next().value;
    landingPatchCache.delete(firstKey);
  }

  const flat = planetFlatSurface(resolved, planetKey);
  const [c, ctx] = surface(size);
  const cx = 256 + u * 256;
  const cy = 256 + v * 256;

  // Keep source crop well inside the planet circle (radius 256)
  const maxOffset = Math.max(8, 250 - cropHalf);
  const dist = Math.hypot(cx - 256, cy - 256);
  let scx = cx, scy = cy;
  if (dist > maxOffset) {
    scx = 256 + ((cx - 256) / dist) * maxOffset;
    scy = 256 + ((cy - 256) / dist) * maxOffset;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(flat, scx - cropHalf, scy - cropHalf, cropHalf * 2, cropHalf * 2, 0, 0, size, size);

  paintMicroRelief(ctx, size, resolved, cacheKey, Boolean(site.water));

  // Very gentle edge vignette (only at outermost 8%) to keep colony focus natural
  const vig = ctx.createRadialGradient(size / 2, size / 2, size * 0.34, size / 2, size / 2, size * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);

  landingPatchCache.set(cacheKey, c);
  return c;
}

// ---------- Colony coordinate helpers (orthographic top-down) ----------
function plotMetrics() {
  const plot = logistics.plotOf(state);
  return { cols: plot.cols, rows: plot.rows, w: plot.cols * TILE, h: plot.rows * TILE };
}

function fitCamera(canvas) {
  const { w, h } = plotMetrics();
  const cw = canvas.clientWidth || 720, ch = canvas.clientHeight || 480;
  const pad = 44;
  const zoom = clamp(Math.min((cw - pad * 2) / w, (ch - pad * 2) / h), 0.42, 1.55);
  return { zoom, x: (cw - w * zoom) / 2, y: (ch - h * zoom) / 2 };
}

function sceneFromScreen(sx, sy) {
  const cam = yard.camera || fitCamera(yard.canvas);
  return [(sx - cam.x) / cam.zoom, (sy - cam.y) / cam.zoom];
}

function tileAt(sx, sy) {
  const [X, Y] = sceneFromScreen(sx, sy);
  return { x: Math.floor(X / TILE), y: Math.floor(Y / TILE) };
}

function facilityAt(sx, sy) {
  const [X, Y] = sceneFromScreen(sx, sy);
  const layout = logistics.layout(state);
  for (let i = layout.length - 1; i >= 0; i--) {
    const a = layout[i];
    if (X >= a.x * TILE && X <= (a.x + a.w) * TILE && Y >= a.y * TILE && Y <= (a.y + a.h) * TILE) {
      return a.id;
    }
  }
  return null;
}

function jobProgress(lane) {
  const job = state.home.jobs[lane];
  if (!job) return null;
  const now = Date.now(), span = Math.max(1, job.endsAt - job.startedAt);
  return { job, progress: clamp01((now - job.startedAt) / span), remaining: Math.max(0, job.endsAt - now) };
}

function facilityBusy(id) {
  if (state.home.jobs.construction?.id === id) return 'construction';
  if (state.home.jobs[id]) return id;
  return null;
}

function activeShipImage() {
  if (typeof shipOverheadArt !== 'function') return null;
  const src = shipOverheadArt(state);
  if (src && src !== yard.shipSrc) {
    yard.shipSrc = src;
    const img = new Image();
    img.onload = () => {
      yard.shipImg = img;
      if (yard.canvas?.isConnected) withYardState(() => drawYard(performance.now()));
    };
    img.src = src;
  }
  return yard.shipImg;
}

function placementState() {
  if (!yard.mode) return null;
  const { kind, id } = yard.mode;
  const [w, h] = logistics.footprints[id];
  const plot = logistics.plotOf(state);
  const cur = yard.cursor || { x: Math.floor(plot.cols / 2), y: Math.floor(plot.rows / 2) };
  const x = clamp(cur.x - Math.floor(w / 2), 0, plot.cols - w);
  const y = clamp(cur.y - Math.floor(h / 2), 0, plot.rows - h);
  const reason = logistics.canPlace(state, id, x, y) || (kind === 'build' ? logistics.buildingQuote(state, id) : '');
  yard.mode.x = x;
  yard.mode.y = y;
  yard.mode.reason = reason;
  return { id, kind, x, y, w, h, reason };
}

// ---------- Drawing helpers ----------
function roundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawPlotGround(ctx, cw, ch, cam, home, site) {
  const { cols, rows, w, h } = plotMetrics();
  // Wider planet texture patch covers the plot plus generous surrounding planet terrain
  const worldSpan = Math.max(w, h) * 2.25;
  const patch = buildLandingPatch(home.world, home.planet, site, 1024, 52);
  const backdrop = buildLandingPatch(home.world, home.planet, site, 512, 104);

  // Fill entire viewport with wide planet backdrop so panning/zooming never shows a black void
  ctx.save();
  const baseScale = Math.max(cw, ch) * 1.4;
  ctx.drawImage(backdrop, (cw - baseScale) / 2, (ch - baseScale) / 2, baseScale, baseScale);
  ctx.restore();

  // Draw zoomed, crisp planet surface texture in scene coordinates centered on the colony plot
  ctx.save();
  ctx.translate(cam.x, cam.y);
  ctx.scale(cam.zoom, cam.zoom);

  const px = (w - worldSpan) / 2;
  const py = (h - worldSpan) / 2;
  ctx.drawImage(patch, px, py, worldSpan, worldSpan);

  // Animated subtle water shimmer if landed on ocean/water
  if (site.water && !reducedMotion()) {
    ctx.save();
    ctx.globalAlpha = 0.09;
    ctx.strokeStyle = '#c8f0ff';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 16; i++) {
      const wy = ((i * 73 + yard.t * 9) % (h + 240)) - 120;
      const wx = ((i * 191) % (w + 220)) - 110 + Math.sin(yard.t * 0.7 + i) * 14;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 34, wy - 4, wx + 68, wy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Subtle surveyed colony perimeter & tile hairlines directly on the planet texture
  const showStrongGrid = Boolean(yard.mode || yard.menu);
  ctx.save();
  ctx.strokeStyle = showStrongGrid ? 'rgba(235,214,165,0.28)' : 'rgba(255,255,255,0.11)';
  ctx.lineWidth = showStrongGrid ? 1.15 : 0.85;
  for (let c = 0; c <= cols; c++) {
    ctx.beginPath();
    ctx.moveTo(c * TILE, 0);
    ctx.lineTo(c * TILE, h);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * TILE);
    ctx.lineTo(w, r * TILE);
    ctx.stroke();
  }

  // Survey perimeter frame with corner stakes
  ctx.strokeStyle = showStrongGrid ? 'rgba(244,185,90,0.72)' : 'rgba(235,220,185,0.34)';
  ctx.lineWidth = showStrongGrid ? 1.8 : 1.25;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(-3, -3, w + 6, h + 6);
  ctx.setLineDash([]);

  // Corner survey beacon posts
  const corners = [[0, 0], [w, 0], [w, h], [0, h]];
  const pulse = 0.55 + 0.45 * Math.sin(yard.t * 2.4);
  for (const [cx, cy] of corners) {
    ctx.fillStyle = 'rgba(12,16,24,0.72)';
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(246,192,98,' + (0.55 + 0.4 * pulse).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  return { cols, rows, w, h };
}

function drawSynergyLinks(ctx, layout, isWater) {
  const seen = new Set();
  const byId = new Map(layout.map(a => [a.id, a]));
  const pulsePhase = (yard.t * 0.75) % 1;

  for (const a of layout) {
    const partners = logistics.links(state, a.id) || [];
    for (const pid of partners) {
      const key = a.id < pid ? a.id + ':' + pid : pid + ':' + a.id;
      if (seen.has(key)) continue;
      seen.add(key);
      const b = byId.get(pid);
      if (!b) continue;

      const ax = (a.x + a.w / 2) * TILE, ay = (a.y + a.h / 2) * TILE;
      const bx = (b.x + b.w / 2) * TILE, by = (b.y + b.h / 2) * TILE;

      // Industrial conduit / marine catwalk bridge between touching partners
      ctx.save();
      ctx.strokeStyle = isWater ? 'rgba(34,46,56,0.92)' : 'rgba(24,28,36,0.76)';
      ctx.lineWidth = isWater ? 11 : 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(130,224,198,0.68)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      if (!reducedMotion()) {
        const px = lerp(ax, bx, pulsePhase), py = lerp(ay, by, pulsePhase);
        ctx.fillStyle = '#c8fff0';
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

// Architectural scale profiles relative to each facility's tile footprint so starship megastructures
// (Shipyard, Hangar, Personal Dock) tower over compact relays, sensors, and support buildings.
const facilityProfiles = {
  // Tier 1: Starship megastructures (3x3 / 3x2)
  shipyard: { wRatio: 1.02, hRatio: 1.02, padMargin: 3, yShift: 0, fullPad: true },
  dock:     { wRatio: 0.94, hRatio: 0.94, padMargin: 4, yShift: 0, fullPad: true },
  garage:   { wRatio: 1.00, hRatio: 1.24, padMargin: 3, yShift: -12, tierBoost: 0.035, fullPad: true },
  // Tier 2: Heavy industrial (3x2 / 2x2)
  factory:  { wRatio: 0.88, hRatio: 1.06, padMargin: 4, yShift: -4, fullPad: true },
  trade:    { wRatio: 0.84, hRatio: 0.84, padMargin: 6, yShift: 0 },
  atmos:    { wRatio: 0.80, hRatio: 0.80, padMargin: 6, yShift: 0 },
  refinery: { wRatio: 0.78, hRatio: 0.78, padMargin: 6, yShift: 0 },
  rig:      { wRatio: 0.78, hRatio: 0.78, padMargin: 6, yShift: 0 },
  power:    { wRatio: 0.74, hRatio: 0.74, padMargin: 6, yShift: 0 },
  drill:    { wRatio: 0.74, hRatio: 0.74, padMargin: 6, yShift: 0 },
  // Tier 3: Mid-size science & logistics (2x2)
  lab:      { wRatio: 0.72, hRatio: 0.72, padMargin: 6, yShift: 0 },
  depot:    { wRatio: 0.70, hRatio: 0.70, padMargin: 6, yShift: 0 },
  // Tier 4: Compact sensors, shields, defenses & relays (2x2 footprint, compact pad)
  scanner:  { wRatio: 0.64, hRatio: 0.64, padMargin: 6, yShift: 0 },
  shield:   { wRatio: 0.62, hRatio: 0.62, padMargin: 6, yShift: 0 },
  turrets:  { wRatio: 0.60, hRatio: 0.60, padMargin: 6, yShift: 0 },
  beacon:   { wRatio: 0.54, hRatio: 0.54, padMargin: 6, yShift: 0 },
};

function facilityVisual(area, tier = 1) {
  const x = area.x * TILE, y = area.y * TILE, w = area.w * TILE, h = area.h * TILE;
  const cx = x + w / 2, cy = y + h / 2;
  const prof = facilityProfiles[area.id] || { wRatio: 0.76, hRatio: 0.76, padMargin: 6, yShift: 0 };
  const boost = 1 + Math.max(0, (tier || 1) - 1) * (prof.tierBoost || 0);
  const dw = w * prof.wRatio * boost;
  const dh = h * prof.hRatio * boost;
  const sx = cx - dw / 2;
  const sy = cy + (prof.yShift || 0) - dh / 2;

  let padX, padY, padW, padH;
  if (prof.fullPad) {
    const m = prof.padMargin ?? 4;
    padX = x + m;
    padY = y + m;
    padW = w - m * 2;
    padH = h - m * 2;
  } else {
    const m = prof.padMargin ?? 6;
    padW = Math.min(w - 6, dw + m * 2);
    padH = Math.min(h - 6, dh + m * 2);
    padX = cx - padW / 2;
    padY = cy - padH / 2;
  }
  return { x, y, w, h, cx, cy, dw, dh, sx, sy, padX, padY, padW, padH };
}

function drawFacilityFoundation(ctx, area, vis, isWater) {
  const { padX: x, padY: y, padW: w, padH: h } = vis;

  ctx.save();
  if (isWater) {
    // Offshore marine platform with dark water shadow & corner pilings
    ctx.fillStyle = 'rgba(4,14,22,0.48)';
    roundedRectPath(ctx, x + 5, y + 7, w, h, 9);
    ctx.fill();

    // Subtle concentric water wake around platform
    if (!reducedMotion()) {
      const wave = (yard.t * 0.45 + (area.x + area.y) * 0.17) % 1;
      ctx.strokeStyle = 'rgba(195,240,255,' + ((1 - wave) * 0.24).toFixed(3) + ')';
      ctx.lineWidth = 1.4;
      roundedRectPath(ctx, x - wave * 11, y - wave * 11, w + wave * 22, h + wave * 22, 11);
      ctx.stroke();
    }

    // Steel marine deck
    const deck = ctx.createLinearGradient(x, y, x + w, y + h);
    deck.addColorStop(0, '#36434e');
    deck.addColorStop(1, '#202a33');
    ctx.fillStyle = deck;
    roundedRectPath(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(165,205,220,0.4)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Corner buoyant pylons
    const pylons = [
      [x + 6, y + 6],
      [x + w - 6, y + 6],
      [x + 6, y + h - 6],
      [x + w - 6, y + h - 6],
    ];
    for (const [px, py] of pylons) {
      ctx.fillStyle = '#4e5f6d';
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2b857';
      ctx.beginPath();
      ctx.arc(px, py, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Graded concrete / compacted surface pad blending softly into planet terrain
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    roundedRectPath(ctx, x + 5, y + 7, w, h, 8);
    ctx.fill();

    ctx.fillStyle = 'rgba(26,30,36,0.44)';
    roundedRectPath(ctx, x, y, w, h, 7);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

function drawProceduralFallback(ctx, area, vis) {
  const x = vis.sx + 4, y = vis.sy + 4;
  const w = vis.dw - 8, h = vis.dh - 8;
  const accent = equipmentPaint[area.id] || '#c7b48c';
  ctx.save();
  ctx.fillStyle = '#252c36';
  roundedRectPath(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.25;
  ctx.fillRect(x + 8, y + 8, w - 16, h - 16);
  ctx.restore();
}

function drawFacility(ctx, area, isWater) {
  const tier = logistics.level(state, area.id);
  const vis = facilityVisual(area, tier);
  const { cx, cy, dw, dh, sx, sy, padX, padY, padW, padH } = vis;
  const busy = facilityBusy(area.id);
  const building = busy === 'construction';
  const selected = yard.selected === area.id && !yard.mode;
  const hovered = yard.hover === area.id && !yard.mode;

  drawFacilityFoundation(ctx, area, vis, isWater);

  // Subtle expanded apron bay markers for upgraded multi-bay Hangars (Lv 2-4)
  if (area.id === 'garage' && tier >= 2) {
    ctx.save();
    const bays = Math.min(4, tier);
    ctx.fillStyle = 'rgba(242,184,87,0.48)';
    for (let i = 0; i < bays; i++) {
      const oy = padY + padH - 12 - i * 11;
      ctx.fillRect(padX + 6, oy, 8, 3);
      ctx.fillRect(padX + padW - 14, oy, 8, 3);
    }
    ctx.restore();
  }

  // Draw crisp orthographic top-down facility sprite using architectural scale profile
  const sprite = getFacilitySprite(area.id);
  const movingThis = yard.mode?.kind === 'move' && yard.mode.id === area.id;
  ctx.save();
  if (movingThis) ctx.globalAlpha = 0.34;
  else if (building && !tier) ctx.globalAlpha = 0.56;
  if (sprite) {
    ctx.shadowColor = 'rgba(0,0,0,0.48)';
    ctx.shadowBlur = 11;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 6;
    ctx.drawImage(sprite, sx, sy, dw, dh);
    ctx.shadowColor = 'transparent';
  } else {
    drawProceduralFallback(ctx, area, vis);
  }
  ctx.restore();

  // Special live overlays per facility
  if (area.id === 'dock' && tier > 0) {
    // Approach beacon pulses aligned with the 4 octagonal pad corner lamps
    const blink = 0.45 + 0.55 * Math.sin(yard.t * 3.2);
    const insetB = 12;
    ctx.save();
    for (const [bx, by] of [
      [sx + insetB, sy + insetB], [sx + dw - insetB, sy + insetB],
      [sx + insetB, sy + dh - insetB], [sx + dw - insetB, sy + dh - insetB],
    ]) {
      ctx.fillStyle = 'rgba(255,198,96,' + blink.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(bx, by, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Draw the player's overhead ship inside the circular landing ring (preserving natural aspect ratio)
    const isDocked = yardOwner ? FrontierClan.landed(yardOwner, yardOwner.clan.base) : logistics.docked(state);
    if (isDocked) {
      const shipImg = activeShipImage();
      if (shipImg && shipImg.naturalWidth && shipImg.naturalHeight) {
        const sw = shipImg.naturalWidth, sh = shipImg.naturalHeight;
        const maxDim = Math.min(dw, dh) * 0.46;
        const scale = Math.min(maxDim / sw, maxDim / sh);
        const shipW = sw * scale, shipH = sh * scale;
        ctx.shadowColor = 'rgba(0,0,0,0.62)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetX = 4;
        ctx.shadowOffsetY = 6;
        ctx.drawImage(shipImg, cx - shipW / 2, cy + 5 - shipH / 2, shipW, shipH);
        ctx.shadowColor = 'transparent';
      }
    }
    ctx.restore();
  }

  if (area.id === 'scanner' && tier > 0 && !reducedMotion()) {
    // Rotating radar sweep sized to match the dish
    ctx.save();
    const rad = Math.min(dw, dh) * 0.34;
    const ang = yard.t * 1.45;
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(130,210,255,0.18)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, rad, ang, ang + 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,228,255,0.58)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(ang + 0.72) * rad, Math.sin(ang + 0.72) * rad);
    ctx.stroke();
    ctx.restore();
  }

  if (area.id === 'beacon' && tier > 0 && !reducedMotion()) {
    const wave = (yard.t * 0.55) % 1;
    ctx.save();
    ctx.strokeStyle = 'rgba(140,240,210,' + ((1 - wave) * 0.55).toFixed(3) + ')';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 8 + wave * Math.min(dw, dh) * 0.68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (area.id === 'shield' && tier > 0) {
    const glow = 0.16 + 0.08 * Math.sin(yard.t * 2.1);
    const rad = Math.min(dw, dh) * 0.56;
    ctx.save();
    const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, rad);
    grad.addColorStop(0, 'rgba(135,195,255,0.02)');
    grad.addColorStop(0.75, 'rgba(135,195,255,' + glow.toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(170,225,255,0.34)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Tight visual bounding box (hugs scaled pad & any overhanging roof)
  const bx0 = Math.min(padX, sx) - 3;
  const by0 = Math.min(padY, sy) - 3;
  const bx1 = Math.max(padX + padW, sx + dw) + 3;
  const by1 = Math.max(padY + padH, sy + dh) + 3;
  const bw = bx1 - bx0, bht = by1 - by0;

  // Construction scaffolding overlay
  if (building) {
    ctx.save();
    ctx.strokeStyle = '#f2b857';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    roundedRectPath(ctx, bx0 + 2, by0 + 2, bw - 4, bht - 4, 6);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Selection or hover tactical corner brackets
  if (selected || hovered) {
    const col = selected ? '#f4c063' : 'rgba(235,242,255,0.78)';
    const arm = 11;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = selected ? 2.5 : 1.8;
    ctx.beginPath();
    // TL
    ctx.moveTo(bx0, by0 + arm); ctx.lineTo(bx0, by0); ctx.lineTo(bx0 + arm, by0);
    // TR
    ctx.moveTo(bx1 - arm, by0); ctx.lineTo(bx1, by0); ctx.lineTo(bx1, by0 + arm);
    // BL
    ctx.moveTo(bx0, by1 - arm); ctx.lineTo(bx0, by1); ctx.lineTo(bx0 + arm, by1);
    // BR
    ctx.moveTo(bx1 - arm, by1); ctx.lineTo(bx1, by1); ctx.lineTo(bx1, by1 - arm);
    ctx.stroke();
    ctx.restore();
  }

  // Compact legible nameplate + active job meter anchored cleanly to the building's base
  const tag = buildingName(area.id) + (tier > 0 ? ' · ' + (area.id === 'trade' ? tier + 'B' : 'L' + tier) : ' · Building');
  const job = busy ? jobProgress(busy) : null;

  ctx.save();
  ctx.font = '600 11px system-ui, -apple-system, sans-serif';
  const tw = Math.ceil(ctx.measureText(tag).width) + 14;
  const bh = job ? 23 : 17;
  const tagX = cx - tw / 2;
  const tagY = Math.max(padY + padH, sy + dh) - bh + 4;

  ctx.fillStyle = selected ? 'rgba(18,24,34,0.92)' : 'rgba(10,14,22,0.82)';
  roundedRectPath(ctx, tagX, tagY, tw, bh, 4);
  ctx.fill();
  ctx.strokeStyle = selected ? 'rgba(244,192,99,0.85)' : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = selected ? '#ffe6b0' : '#eef3fa';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(tag, cx, tagY + 3);

  if (job) {
    const barW = tw - 12, barX = tagX + 6, barY = tagY + 16;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(barX, barY, barW, 3);
    ctx.fillStyle = building ? '#f2b857' : '#7ae2c5';
    ctx.fillRect(barX, barY, Math.max(2, barW * job.progress), 3);
  }
  ctx.restore();
}

function drawPlacementGhost(ctx, ghost, layout) {
  const vis = facilityVisual(ghost, logistics.level(state, ghost.id) || 1);
  const { x, y, w, h, cx, cy, sx, sy, dw, dh } = vis;
  const ok = !ghost.reason;

  ctx.save();
  ctx.fillStyle = ok ? 'rgba(92,222,175,0.22)' : 'rgba(255,104,92,0.26)';
  roundedRectPath(ctx, x + 2, y + 2, w - 4, h - 4, 8);
  ctx.fill();
  ctx.strokeStyle = ok ? '#72e8be' : '#ff7b6b';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  const sprite = getFacilitySprite(ghost.id);
  if (sprite) {
    ctx.globalAlpha = 0.68;
    ctx.drawImage(sprite, sx, sy, dw, dh);
    ctx.globalAlpha = 1;
  }

  // Preview potential touching-partner synergy links when spot is valid
  if (ok) {
    const partners = logistics.synergies[ghost.id] || [];
    for (const a of layout) {
      if (a.id === ghost.id || !partners.includes(a.id)) continue;
      const touchingX = (ghost.x + ghost.w === a.x || a.x + a.w === ghost.x) && ghost.y < a.y + a.h && a.y < ghost.y + ghost.h;
      const touchingY = (ghost.y + ghost.h === a.y || a.y + a.h === ghost.y) && ghost.x < a.x + a.w && a.x < ghost.x + ghost.w;
      if (touchingX || touchingY) {
        ctx.strokeStyle = '#7ef5cb';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo((a.x + a.w / 2) * TILE, (a.y + a.h / 2) * TILE);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
  ctx.restore();
}

function tickParticles(dt, layout) {
  if (reducedMotion()) { yard.particles.length = 0; return; }
  for (const a of layout) {
    const busy = facilityBusy(a.id);
    const emits = busy || ['power', 'refinery', 'atmos', 'drill'].includes(a.id);
    if (!emits || Math.random() > dt * (busy ? 3.5 : 1.4)) continue;
    const cx = (a.x + a.w * (0.35 + Math.random() * 0.3)) * TILE;
    const cy = (a.y + a.h * (0.35 + Math.random() * 0.3)) * TILE;
    yard.particles.push({
      x: cx, y: cy,
      vx: 6 + Math.random() * 10,
      vy: -8 - Math.random() * 10,
      age: 0,
      life: 1.6 + Math.random() * 1.2,
      r: busy === 'construction' ? 2.2 : 5 + Math.random() * 5,
      kind: busy === 'construction' ? 'spark' : 'steam',
    });
  }
  if (yard.particles.length > 75) yard.particles.splice(0, yard.particles.length - 75);
  for (let i = yard.particles.length - 1; i >= 0; i--) {
    const p = yard.particles[i];
    p.age += dt;
    if (p.age >= p.life) { yard.particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

function drawParticles(ctx) {
  ctx.save();
  for (const p of yard.particles) {
    const k = p.age / p.life;
    if (p.kind === 'spark') {
      ctx.fillStyle = 'rgba(255,210,120,' + (1 - k).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1 - k * 0.5), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(220,230,242,' + ((1 - k) * 0.24).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.7 + k * 1.3), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawYard(now) {
  const canvas = yard.canvas;
  if (!canvas?.isConnected || !state?.home) return;
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  if (!cw || !ch) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    yard.dpr = dpr;
    if (!yard.userCamera) yard.camera = fitCamera(canvas);
  }
  if (!yard.camera) yard.camera = fitCamera(canvas);

  const dt = Math.min(0.05, Math.max(0.001, (now - (yard.last || now)) / 1000));
  yard.last = now;
  yard.t += dt;

  const ctx = yard.ctx;
  const home = state.home;
  const site = activeLandingSite(home);
  const layout = logistics.layout(state);
  const cam = yard.camera;

  preloadFacilitySprites();
  tickParticles(dt, layout);

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1. Planet texture ground + survey boundary (leaves ctx translated/scaled in scene coords)
  drawPlotGround(ctx, cw, ch, cam, home, site);

  // 2. Touching-partner conduits & catwalks
  drawSynergyLinks(ctx, layout, site.water);

  // 3. Outpost facilities (top-down WebP sprites grounded on pads / offshore platforms, sorted top-to-bottom)
  const orderedLayout = [...layout].sort((a, b) => (a.y + a.h) - (b.y + b.h) || a.x - b.x);
  for (const area of orderedLayout) drawFacility(ctx, area, site.water);

  // 4. Particles (steam / construction sparks)
  drawParticles(ctx);

  // 5. Placement ghost preview
  const ghost = placementState();
  if (ghost) drawPlacementGhost(ctx, ghost, layout);

  // 6. Keyboard focus cursor
  if (yard.focusRing && yard.cursor && !yard.mode) {
    ctx.strokeStyle = '#8ec5ff';
    ctx.lineWidth = 2;
    ctx.strokeRect(yard.cursor.x * TILE + 2, yard.cursor.y * TILE + 2, TILE - 4, TILE - 4);
  }

  ctx.restore();

  // Subtle corner HUD telemetry overlay inside canvas (coordinates & terrain)
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const coordLabel = formatSiteCoords(site) + (site.terrain ? ' · ' + site.terrain : '');
  ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  const lw = Math.ceil(ctx.measureText(coordLabel).width) + 18;
  ctx.fillStyle = 'rgba(8,12,20,0.74)';
  roundedRectPath(ctx, 10, ch - 30, lw, 21, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(232,239,250,0.92)';
  ctx.textBaseline = 'middle';
  ctx.fillText(coordLabel, 19, ch - 19);
  ctx.restore();

  updateYardMeters();
}

function startYard() {
  if (yard.running) return;
  yard.running = true;
  yard.last = performance.now();
  const loop = now => {
    if (!yard.canvas?.isConnected || view !== 'homebase') {
      yard.running = false;
      return;
    }
    withYardState(() => drawYard(now));
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// ---------- Canvas interaction ----------
function activateTile(tile, facility) {
  if (yard.mode) {
    const { kind, id } = yard.mode;
    yard.cursor = tile;
    placementState();
    if (yard.mode.reason) { setYardNote(yard.mode.reason); return; }
    const prefix = yardOwner ? 'clan-' : '';
    const command = kind === 'build'
      ? { type: prefix + 'base-build', target: id, x: yard.mode.x, y: yard.mode.y }
      : { type: prefix + 'base-place', target: id, x: yard.mode.x, y: yard.mode.y };
    queueMicrotask(() => change(command));
    return;
  }
  const plot = logistics.plotOf(state);
  yard.selected = facility || yard.selected;
  yard.menu = !facility && tile.x >= 0 && tile.y >= 0 && tile.x < plot.cols && tile.y < plot.rows &&
    !logistics.layout(state).some(a => tile.x >= a.x && tile.x < a.x + a.w && tile.y >= a.y && tile.y < a.y + a.h);
  if (facility) yard.menu = false;
  renderYardPanels();
}

function setYardNote(text) {
  const note = $('yard-note');
  if (note) note.textContent = text;
}

function bindYard(canvas) {
  yard.canvas = canvas;
  yard.ctx = canvas.getContext('2d');
  const point = event => { const r = canvas.getBoundingClientRect(); return [event.clientX - r.left, event.clientY - r.top]; };
  const pinchState = () => {
    const [a, b] = [...yard.pointers.values()];
    return { dist: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], camera: { ...yard.camera } };
  };

  canvas.addEventListener('pointerdown', event => {
    canvas.setPointerCapture?.(event.pointerId);
    yard.pointers.set(event.pointerId, point(event));
    yard.drag = { start: point(event), moved: false, camera: { ...(yard.camera || fitCamera(canvas)) }, pinch: yard.pointers.size === 2 ? pinchState() : null };
  });

  canvas.addEventListener('pointermove', event => withYardState(() => {
    const p = point(event);
    if (yard.pointers.has(event.pointerId)) yard.pointers.set(event.pointerId, p);
    if (yard.drag) {
      if (yard.pointers.size === 2) {
        const now = pinchState(), start = yard.drag.pinch || (yard.drag.pinch = now);
        zoomAt(start.mid, now.dist / Math.max(1, start.dist), start.camera);
        yard.drag.moved = true;
        return;
      }
      const dx = p[0] - yard.drag.start[0], dy = p[1] - yard.drag.start[1];
      if (Math.hypot(dx, dy) > 6) yard.drag.moved = true;
      if (yard.drag.moved && !yard.mode) {
        yard.camera = { ...yard.drag.camera, x: yard.drag.camera.x + dx, y: yard.drag.camera.y + dy };
        yard.userCamera = true;
      }
    }
    const tile = tileAt(...p);
    if (yard.mode) yard.cursor = tile;
    const hover = facilityAt(...p);
    if (hover !== yard.hover) {
      yard.hover = hover;
      canvas.style.cursor = hover || yard.mode ? 'pointer' : 'grab';
    }
  }));

  const end = event => {
    const p = point(event);
    const drag = yard.drag;
    yard.pointers.delete(event.pointerId);
    if (yard.pointers.size === 0) yard.drag = null;
    if (drag && !drag.moved && event.type === 'pointerup') {
      withYardState(() => activateTile(tileAt(...p), facilityAt(...p)));
    }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { yard.hover = null; });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    zoomAt(point(event), Math.exp(-event.deltaY * 0.0015), yard.camera || fitCamera(canvas));
  }, { passive: false });

  canvas.addEventListener('focus', () => { yard.focusRing = true; yard.cursor ??= { x: 5, y: 4 }; });
  canvas.addEventListener('blur', () => { yard.focusRing = false; });
  canvas.addEventListener('keydown', event => withYardState(() => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    yard.cursor ??= { x: 5, y: 4 };
    if (move) {
      event.preventDefault();
      const plot = logistics.plotOf(state);
      yard.cursor = { x: clamp(yard.cursor.x + move[0], 0, plot.cols - 1), y: clamp(yard.cursor.y + move[1], 0, plot.rows - 1) };
      const over = logistics.layout(state).find(a => yard.cursor.x >= a.x && yard.cursor.x < a.x + a.w && yard.cursor.y >= a.y && yard.cursor.y < a.y + a.h);
      yard.hover = over?.id || null;
      setYardNote(over ? buildingName(over.id) : 'Open ground · row ' + (yard.cursor.y + 1) + ', column ' + (yard.cursor.x + 1));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const over = logistics.layout(state).find(a => yard.cursor.x >= a.x && yard.cursor.x < a.x + a.w && yard.cursor.y >= a.y && yard.cursor.y < a.y + a.h);
      activateTile(yard.cursor, yard.mode ? null : over?.id || null);
    } else if (event.key === 'Escape' && yard.mode) {
      event.preventDefault();
      yardAction('yard-cancel');
    } else if (event.key === '+' || event.key === '=') {
      zoomAt([canvas.clientWidth / 2, canvas.clientHeight / 2], 1.2, yard.camera || fitCamera(canvas));
    } else if (event.key === '-') {
      zoomAt([canvas.clientWidth / 2, canvas.clientHeight / 2], 1 / 1.2, yard.camera || fitCamera(canvas));
    }
  }));
}

function zoomAt([sx, sy], factor, from) {
  const base = from || fitCamera(yard.canvas);
  const zoom = clamp(base.zoom * factor, 0.35, 2.8);
  const k = zoom / base.zoom;
  yard.camera = { zoom, x: sx - (sx - base.x) * k, y: sy - (sy - base.y) * k };
  yard.userCamera = true;
}

// ---------- Interactive Planetary Landing Site Picker ----------
const sitePicker = {
  open: false,
  mode: 'base-found', // 'base-found' | 'clan-base-found' | 'base-site'
  planetName: '',
  worldType: 'Rocky',
  site: null,
  globeCache: null,
  globeCacheKey: '',
  dragging: false,
  bound: false,
};

function ensureGlobeCache(worldType, planetName) {
  const resolved = resolveWorldType(worldType);
  const key = resolved + '|' + planetName;
  if (sitePicker.globeCache && sitePicker.globeCacheKey === key) return sitePicker.globeCache;
  const size = 512;
  const [c, ctx] = surface(size);
  // Subtle starfield behind the planet
  const rand = seeded('picker-stars:' + key);
  ctx.fillStyle = '#050810';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 65; i++) {
    const sx = rand() * size, sy = rand() * size, sr = 0.6 + rand() * 1.1;
    ctx.fillStyle = 'rgba(220,232,255,' + (0.18 + rand() * 0.48).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  const r = 204;
  if (typeof paintBody === 'function') {
    paintBody(ctx, size / 2, size / 2, r, resolved, planetName, null, true);
  } else {
    const flat = planetFlatSurface(resolved, planetName);
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(flat, size / 2 - r, size / 2 - r, r * 2, r * 2);
    ctx.restore();
  }
  sitePicker.globeCache = c;
  sitePicker.globeCacheKey = key;
  return c;
}

function drawSitePickerGlobe() {
  const canvas = $('landing-site-globe');
  if (!canvas || !sitePicker.site) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = canvas.clientWidth || 340;
  if (canvas.width !== Math.round(size * dpr) || canvas.height !== Math.round(size * dpr)) {
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const globe = ensureGlobeCache(sitePicker.worldType, sitePicker.planetName);
  ctx.drawImage(globe, 0, 0, size, size);

  const cx = size / 2, cy = size / 2, r = size * (204 / 512);

  // Spherical latitude/longitude graticule clipped to the planet disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(220,236,255,0.14)';
  ctx.lineWidth = 1;
  // Parallels (latitudes)
  for (const deg of [-60, -30, 0, 30, 60]) {
    const py = cy - Math.sin((deg * Math.PI) / 180) * r;
    ctx.beginPath();
    ctx.moveTo(cx - r, py);
    ctx.lineTo(cx + r, py);
    ctx.stroke();
  }
  // Meridians (longitudes)
  for (const deg of [-60, -30, 0, 30, 60]) {
    const rx = Math.abs(Math.sin((deg * Math.PI) / 180)) * r;
    ctx.beginPath();
    if (rx < 1) {
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx, cy + r);
    } else {
      ctx.ellipse(cx, cy, rx, r, 0, deg < 0 ? Math.PI / 2 : -Math.PI / 2, deg < 0 ? Math.PI * 1.5 : Math.PI / 2);
    }
    ctx.stroke();
  }
  // Safe landing boundary ring (radius = MAX_SITE_RADIUS * r)
  ctx.strokeStyle = 'rgba(244,192,99,0.22)';
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.arc(cx, cy, r * MAX_SITE_RADIUS, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Target landing reticle at (site.u, site.v)
  const tx = cx + sitePicker.site.u * r;
  const ty = cy + sitePicker.site.v * r;

  ctx.save();
  // Crosshair hairlines
  ctx.strokeStyle = 'rgba(255,212,126,0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(tx - 24, ty); ctx.lineTo(tx - 10, ty);
  ctx.moveTo(tx + 10, ty); ctx.lineTo(tx + 24, ty);
  ctx.moveTo(tx, ty - 24); ctx.lineTo(tx, ty - 10);
  ctx.moveTo(tx, ty + 10); ctx.lineTo(tx, ty + 24);
  ctx.stroke();

  // Outer lock box
  ctx.strokeStyle = '#ffd076';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(tx, ty, 11, 0, Math.PI * 2);
  ctx.stroke();

  // Center pinpoint
  ctx.fillStyle = '#fff5dc';
  ctx.beginPath();
  ctx.arc(tx, ty, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawSitePickerPreview() {
  const canvas = $('landing-site-preview');
  if (!canvas || !sitePicker.site) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 260, h = canvas.clientHeight || 180;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const patch = buildLandingPatch(sitePicker.worldType, sitePicker.planetName, sitePicker.site, 512, 48);
  const side = Math.max(w, h);
  ctx.drawImage(patch, (w - side) / 2, (h - side) / 2, side, side);

  // Subtle colony plot footprint & landing pad indicator in center
  const pw = w * 0.56, ph = pw * (9 / 12);
  const px = (w - pw) / 2, py = (h - ph) / 2;
  ctx.strokeStyle = 'rgba(255,216,135,0.75)';
  ctx.lineWidth = 1.3;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(px, py, pw, ph);
  ctx.setLineDash([]);

  // Center landing pad preview box
  const dockW = pw * (3 / 12), dockH = ph * (3 / 9);
  ctx.fillStyle = sitePicker.site.water ? 'rgba(38,54,66,0.85)' : 'rgba(22,28,36,0.72)';
  ctx.fillRect(w / 2 - dockW / 2, h / 2 - dockH / 2, dockW, dockH);
  ctx.strokeStyle = '#ffd27d';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(w / 2 - dockW / 2, h / 2 - dockH / 2, dockW, dockH);
  ctx.fillStyle = '#ffe5ad';
  ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PAD', w / 2, h / 2 + 0.5);

  ctx.restore();
}

function updateSitePickerTelemetry() {
  const s = sitePicker.site;
  if (!s) return;
  const coords = $('landing-site-coords');
  const terrain = $('landing-site-terrain');
  const foundation = $('landing-site-foundation');
  const worldEl = $('landing-site-world');
  if (coords) coords.textContent = formatSiteCoords(s);
  if (terrain) terrain.textContent = s.terrain || 'Surface Flats';
  if (foundation) foundation.textContent = s.water ? 'Offshore Marine Deck' : 'Graded Surface Pad';
  if (worldEl) worldEl.textContent = sitePicker.worldType;
}

function setSitePickerUV(rawU, rawV) {
  sitePicker.site = sampleLandingSite(sitePicker.worldType, sitePicker.planetName, rawU, rawV);
  drawSitePickerGlobe();
  drawSitePickerPreview();
  updateSitePickerTelemetry();
}

function bindSitePickerOnce() {
  if (sitePicker.bound) return;
  sitePicker.bound = true;
  const dialog = $('landing-site-dialog');
  const globe = $('landing-site-globe');
  if (!dialog || !globe) return;

  const uvFromEvent = event => {
    const rect = globe.getBoundingClientRect();
    const cx = rect.width / 2, cy = rect.height / 2;
    const r = rect.width * (204 / 512);
    return [(event.clientX - rect.left - cx) / r, (event.clientY - rect.top - cy) / r];
  };

  globe.addEventListener('pointerdown', event => {
    globe.setPointerCapture?.(event.pointerId);
    sitePicker.dragging = true;
    const [u, v] = uvFromEvent(event);
    setSitePickerUV(u, v);
  });
  globe.addEventListener('pointermove', event => {
    if (!sitePicker.dragging) return;
    const [u, v] = uvFromEvent(event);
    setSitePickerUV(u, v);
  });
  const stopDrag = () => { sitePicker.dragging = false; };
  globe.addEventListener('pointerup', stopDrag);
  globe.addEventListener('pointercancel', stopDrag);

  globe.addEventListener('keydown', event => {
    const step = event.shiftKey ? 0.12 : 0.04;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!delta || !sitePicker.site) return;
    event.preventDefault();
    setSitePickerUV(sitePicker.site.u + delta[0], sitePicker.site.v + delta[1]);
  });

  $('landing-site-random')?.addEventListener('click', () => {
    const a = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * (MAX_SITE_RADIUS * 0.92);
    setSitePickerUV(Math.cos(a) * rad, Math.sin(a) * rad);
  });

  $('landing-site-cancel')?.addEventListener('click', () => dialog.close());
  $('landing-site-close')?.addEventListener('click', () => dialog.close());

  $('landing-site-confirm')?.addEventListener('click', async () => {
    if (!sitePicker.site) return;
    const { u, v, lat, lon, water, terrain } = sitePicker.site;
    const sitePayload = { u, v, lat, lon, water, terrain };
    const mode = sitePicker.mode;
    const target = sitePicker.planetName;
    dialog.close();
    if (mode === 'base-site') {
      await change({ type: 'base-site', site: sitePayload });
      if (yard.canvas?.isConnected) withYardState(() => drawYard(performance.now()));
    } else {
      if(mode==='base-found')homeFlight({type:mode,target,site:sitePayload});
      else await change({ type: mode, target, site: sitePayload });
    }
  });
}

function openLandingSitePicker({ mode = 'base-found', planetName, worldType, currentSite = null }) {
  const dialog = $('landing-site-dialog');
  if (!dialog) {
    if(mode==='base-found')homeFlight({type:mode,target:planetName});
    else change({ type: mode, target: planetName });
    return;
  }
  bindSitePickerOnce();
  sitePicker.mode = mode;
  sitePicker.planetName = planetName;
  sitePicker.worldType = resolveWorldType(worldType || 'Rocky');
  sitePicker.open = true;

  const title = $('landing-site-title');
  const subtitle = $('landing-site-subtitle');
  const confirmBtn = $('landing-site-confirm');
  if (title) {
    title.textContent = mode === 'base-site'
      ? 'Select Landing Site · ' + planetName
      : mode === 'clan-base-found'
        ? 'Charter Clan Base · ' + planetName
        : 'Found Homebase · ' + planetName;
  }
  if (subtitle) {
    subtitle.textContent = mode === 'base-site'
      ? 'Click or drag anywhere on the planet to relocate your colony surface coordinates.'
      : 'Click or drag on the planet globe to choose where your landing pad touches down. Colony kit: ' + materials(logistics.colonyKit) + '.';
  }
  if (confirmBtn) {
    confirmBtn.textContent = mode === 'base-site'
      ? 'Update Landing Site'
      : mode === 'clan-base-found'
        ? 'Land & Charter Clan Base'
        : 'Land & Found Homebase';
  }

  const start = currentSite && Number.isFinite(currentSite.u) && Number.isFinite(currentSite.v)
    ? sampleLandingSite(sitePicker.worldType, planetName, currentSite.u, currentSite.v)
    : defaultLandingSite(sitePicker.worldType, planetName);
  sitePicker.site = start;

  if (!dialog.open) dialog.showModal();
  requestAnimationFrame(() => {
    drawSitePickerGlobe();
    drawSitePickerPreview();
    updateSitePickerTelemetry();
  });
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

const HANGAR_MAX_LEVEL = 4;
const hangarCapacity = (s = state) => {
  const tier = logistics.level(s, 'garage');
  return tier ? 4 + tier * 4 : 1;
};
const buildingName = id => id === 'garage' ? 'Hangar' : (logistics.buildings[id]?.name || id);
const buildingMax = id => id === 'garage' ? HANGAR_MAX_LEVEL : (logistics.buildings[id]?.max || 1);
const buildingInfo = id => id === 'garage'
  ? 'Stores personal and trade ships. Level 1 holds 8 ships; each upgrade adds +4 hangar bays (up to 20 ships).'
  : (logistics.buildings[id]?.info || '');

function facilityBuildQuote(id) {
  if (id === 'garage' && logistics.level(state, 'garage') >= 1) {
    const err = logistics.remoteError(state);
    if (err) return err;
    if (state.home.jobs.construction) return 'Construction queue is busy.';
    if (logistics.level(state, 'garage') >= HANGAR_MAX_LEVEL) return 'Already at maximum level.';
    if (F.debugMode(state)) return '';
    const cost = logistics.buildCost(state, 'garage');
    if (cost.some((v, i) => (state.resources[i] || 0) < v)) return 'Gather the listed materials.';
    return '';
  }
  return logistics.buildingQuote(state, id);
}

function shipyardHullQuote(index) {
  const hull = logistics.hulls[index];
  const err = logistics.remoteError(state);
  if (!hull) return 'Select a hull.';
  if (err) return err;
  if (!logistics.level(state, 'garage') || !logistics.level(state, 'shipyard')) return 'Build a hangar and shipyard.';
  if (!F.debugMode(state) && logistics.level(state, 'shipyard') < hull.shipyardLevelReq) return 'Requires shipyard level ' + hull.shipyardLevelReq + '.';
  if (state.home.jobs.shipyard) return 'The shipyard is busy.';
  if (state.home.ships.length >= hangarCapacity(state)) {
    return logistics.level(state, 'garage') < HANGAR_MAX_LEVEL
      ? 'The hangar is full. Upgrade the Hangar for more bays.'
      : 'The hangar is full.';
  }
  if (!F.debugMode(state)) {
    if (!hull.cost.every((v, i) => (state.resources[i] || 0) >= v) || logistics.availableItem(state, 'parts') < hull.parts) {
      return 'Gather the materials and components.';
    }
    const fees = typeof FrontierPorts !== 'undefined' ? FrontierPorts.shipyardFees(state, index) : { total: 0 };
    if (fees.total > 0 && FrontierPorts.wallet(state) < fees.total) {
      return 'Shipyard fee requires ' + fees.total + ' Mr.';
    }
  }
  return '';
}

function shipyardOrderRows() {
  return logistics.hulls.map((hull, index) => {
    if (!hull || hull.debugOnly) return '';
    const reason = shipyardHullQuote(index);
    const fees = typeof FrontierPorts !== 'undefined' ? FrontierPorts.shipyardFees(state, index) : { total: 0, license: 0, labor: 0 };
    const costText = F.debugMode(state)
      ? 'No materials'
      : materials(hull.cost) + ' · ' + hull.parts + ' ship ' + (hull.parts === 1 ? 'component' : 'components') +
        (fees.total ? ' · ' + fees.total + ' Mr.' + (fees.license ? ' (incl. license)' : '') : '');
    return '<div class="base-row"><div><strong>' + hull.name + '</strong><p>' +
      hull.role + ' · Shipyard L' + hull.shipyardLevelReq + ' · ' + hull.hull + ' hull · ' + hull.cells + ' cells · ' + hull.slots + ' ' + (hull.slots === 1 ? 'slot' : 'slots') +
      '</p><p>' + costText + ' · ' + durationText(logistics.jobDuration(state, 'shipyard', hull.time)) + '</p>' +
      reasonText(reason) + '</div>' +
      button('Build', 'base-hull', String(index), reason, 'data-tier="' + index + '"') + '</div>';
  }).filter(Boolean).join('');
}

function jobLabel(lane) {
  const job = state.home.jobs[lane];
  if (!job) return '';
  if (lane === 'construction') return buildingName(job.id) + (job.level > 1 ? ' → level ' + job.level : '');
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
    partners.map(other => '<li class="' + (linked.includes(other) ? 'linked' : '') + '">' + (linked.includes(other) ? '● ' : '○ ') + buildingName(other) +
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
    return '<div class="base-row"><div><strong>' + spec.name + '</strong><p>' + (F.debugMode(state) ? 'No materials' : materials(spec.cost) || 'No materials') + ' · ' +
      durationText(logistics.jobDuration(state, spec.lane, spec.time)) + (spec.reward ? ' · yields ' + materials(spec.reward) : '') + '</p>' + reasonText(reason) + '</div>' +
      button('Queue', 'base-produce', id, reason) + '</div>';
  }).join('');
}

const buildingTiming = id => F.debugMode(state) ? 'Instant' : durationText(logistics.constructionTime(state, id));

function facilityPanel(id) {
  const spec = logistics.buildings[id], tier = logistics.level(state, id), home = state.home;
  const maxTier = buildingMax(id);
  const construction = home.jobs.construction;
  const building = construction?.id === id;
  const issue = facilityBuildQuote(id);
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
    body = (progressBar('shipyard', jobLabel('shipyard')) || '<p class="subtle">Slipway clear.</p>') +
      (yardOwner
        ? '<p class="subtle">Clan shipyard · members with the Refit permission refit hulls here when landed, paid from the treasury.</p>'
        : '<h4>Build hulls</h4>' + shipyardOrderRows() + '<div class="actions">' + button('Open hangar & shipyard', 'base-tab', 'fleet') + '</div>');
  } else if (id === 'garage') {
    body = '<p>' + home.ships.length + ' / ' + hangarCapacity(state) + ' ships in the hangar.</p>' + (yardOwner ? '' : '<div class="actions">' + button('Open hangar', 'base-tab', 'fleet') + '</div>');
  } else if (id === 'trade') {
    body = '<p>' + home.routes.length + ' / ' + tier + ' berths in use.</p>' + (yardOwner ? '' : '<div class="actions">' + button('Manage routes', 'base-tab', 'routes') + '</div>');
  } else if (id === 'beacon') {
    body = '<p class="trade-rate">' + logistics.beaconRange(state) + ' ly trading range</p>' + (yardOwner ? '' : '<div class="actions">' + button('Open beacon market', 'base-tab', 'market') + '</div>');
  } else if (id === 'power') {
    const grid = logistics.grid(state);
    body = '<p class="trade-rate">' + grid.draw + ' / ' + grid.supply + ' grid power in use</p>';
  }
  const upgrade = tier < maxTier && !building ? '<div class="yard-upgrade"><p class="detail-note">' + (tier ? (id === 'trade' ? 'Add berth' : id === 'garage' ? 'Upgrade to level ' + (tier + 1) + ' (+4 ship bays)' : 'Upgrade to level ' + (tier + 1)) : 'Build') + ' · ' +
    materials(logistics.buildCost(state, id)) + ' · ' + buildingTiming(id) + '</p><div class="actions">' +
    button(id === 'trade' ? 'Build berth' : 'Upgrade', 'base-build', id, issue) + '</div>' + reasonText(issue) + '</div>' : '';
  return '<header class="yard-title"><img class="yard-thumb" src="outpost/facility-' + id + '.webp" alt="" onerror="this.style.display=\'none\'"><div><h3>' + buildingName(id) + '</h3><p class="subtle">' +
    (building && !tier ? 'Under construction' : id === 'trade' ? tier + ' berth' + (tier === 1 ? '' : 's') : 'Level ' + tier + ' of ' + maxTier) + ' · ' + fw + '×' + fh + ' plot' +
    (spec.power ? ' · ' + spec.power + ' power per level' : '') + '</p></div></header><p>' + buildingInfo(id) + '</p>' +
    (building ? progressBar('construction', jobLabel('construction')) : '') + body + linksSummary(id) + upgrade +
    (tier && !building ? '<div class="actions">' + button('Move facility', 'yard-move', id, logistics.remoteError(state)) + '</div>' : '');
}

function blueprintPanel() {
  const options = Object.entries(logistics.buildings).filter(([id, spec]) => (!spec.clan || state.home.clanId) && !logistics.level(state, id) && state.home.jobs.construction?.id !== id);
  return '<header class="yard-title"><div><h3>Blueprints</h3><p class="subtle">Choose a facility, then place it on open ground.</p></div></header>' +
    (options.length ? '<div class="yard-blueprints">' + options.map(([id, spec]) => {
      const reason = facilityBuildQuote(id);
      const [w, h] = logistics.footprints[id];
      return '<button type="button" class="yard-blueprint" data-action="yard-blueprint" data-value="' + id + '"' + (reason ? ' aria-describedby="why-' + id + '"' : '') + '>' +
        '<img class="yard-thumb yard-thumb-sm" src="outpost/facility-' + id + '.webp" alt="" onerror="this.style.display=\'none\'"><span><b>' + buildingName(id) + '</b><small>' + w + '×' + h + ' · ' + materials(logistics.buildCost(state, id)) +
        ' · ' + buildingTiming(id) + (spec.power ? ' · ' + spec.power + ' power' : '') + '</small>' +
        (reason ? '<small class="yard-why" id="why-' + id + '">' + reason + '</small>' : '') + '</span></button>';
    }).join('') + '</div>' : '<p class="subtle">Every facility is built.</p>') +
    '<div class="actions">' + button('Close blueprints', 'yard-close', '') + '</div>';
}

function placementPanel() {
  const { kind, id } = yard.mode, [w, h] = logistics.footprints[id];
  return '<header class="yard-title"><img class="yard-thumb" src="outpost/facility-' + id + '.webp" alt="" onerror="this.style.display=\'none\'"><div><h3>' + (kind === 'build' ? 'Place ' : 'Move ') + buildingName(id) +
    '</h3><p class="subtle">' + w + '×' + h + ' footprint' + (kind === 'build' ? ' · ' + materials(logistics.buildCost(state, id)) + ' · ' + buildingTiming(id) : '') +
    '</p></div></header><p>Click open ground on the plot. Green means the spot is clear. Touching partners link up: ' +
    (logistics.synergies[id] || []).map(other => buildingName(other)).join(', ') + '.</p>' +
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
    const name = lane === 'construction' ? 'Construction' : buildingName(lane);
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
  const site = activeLandingSite(home);
  return '<div><div class="eyebrow">' + (docked ? 'Landed at homebase' : local ? 'In orbit over homebase · remote command' : 'Homebase · remote command') + '</div><h2>' + home.planet + '</h2><p class="subtle">' +
    systemName(F.recordAt(state.seed, home.system)) + ' · ' + home.world + ' · ' + formatSiteCoords(site) + (site.terrain ? ' (' + site.terrain + ')' : '') + '</p></div>' +
    '<div class="yard-stats">' + F.resources.map((name, i) => '<div class="cargo-card"><span>' + name + '</span><strong data-base-stock="' + i + '">' + state.resources[i] + '</strong></div>').join('') +
    '<div class="cargo-card yard-power"><span>Grid</span><strong>' + grid.draw + ' / ' + grid.supply + '</strong><meter min="0" max="' + grid.supply + '" value="' + grid.draw + '"></meter></div></div>' +
    '<div class="actions">' + homeSystemNameButton(home.system) +
    (local && !docked ? button('Land at homebase', 'base-dock', '', homeFlightBlock(), 'class="primary"') : '') +
    (docked ? button('Take off','base-launch','',homeFlightBlock(),'class="primary"') + button('Unload ship', 'base-unload', '', logistics.hasCargo(state) ? '' : 'Cargo hold is empty.', 'class="primary"') +
      (repair > 0 ? button('Repair hull · ' + repair + ' alloy', 'base-repair', '', state.resources[0] < repair ? 'Not enough alloy.' : '') : '') +
      (logistics.rearmCost(state) > 0 ? button('Restock ammo · ' + logistics.rearmCost(state) + ' alloy', 'base-rearm', '', state.resources[0] < logistics.rearmCost(state) ? 'Not enough alloy.' : '') : '') +
      button('Refuel', 'refuel', '', state.fuel === F.capacity(state) ? 'Tank full.' : '') +
      button('Load probe crystal', 'base-probe-supply', '', state.resources[1] ? logistics.cargoError(state, [0, 1, 0]) : 'No crystal in storage.') : '') + '</div>';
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
    (!yardOwner ? button('Landing site', 'yard-site', '', yard.mode ? 'Finish placing first.' : '') : '') +
    button('+', 'yard-zoom', 'in', '', 'aria-label="Zoom in"') + button('−', 'yard-zoom', 'out', '', 'aria-label="Zoom out"') + button('Recenter', 'yard-zoom', 'fit') +
    '<span id="yard-note" class="subtle" role="status" aria-live="polite">' + (state.home.jobs.construction ? 'Construction in progress: ' + jobLabel('construction') + '.' : reason || 'Drag to pan · scroll to zoom · click a facility.') + '</span>';
}

function yardAction(action, value) {
  if (!yardOwner && baseView === 'clan') return withYardState(() => yardAction(action, value));
  if (action === 'yard-select') { yard.selected = value; yard.menu = false; yard.mode = null; }
  if (action === 'yard-build') { yard.menu = true; yard.mode = null; }
  if (action === 'yard-close') yard.menu = false;
  if (action === 'yard-site' && !yardOwner && state.home) {
    openLandingSitePicker({
      mode: 'base-site',
      planetName: state.home.planet,
      worldType: state.home.world,
      currentSite: activeLandingSite(state.home),
    });
    return;
  }
  if (action === 'yard-blueprint') {
    const reason = facilityBuildQuote(value);
    if (reason) { renderYardPanels(); setYardNote(buildingName(value) + ': ' + reason); return; }
    yard.mode = { kind: 'build', id: value }; yard.menu = false; yard.cursor ??= { x: 5, y: 4 };
  }
  if (action === 'yard-move') { yard.mode = { kind: 'move', id: value }; yard.cursor = { x: 5, y: 4 }; }
  if (action === 'yard-cancel') yard.mode = null;
  if (action === 'yard-zoom') {
    const c = yard.canvas;
    if (value === 'fit') { yard.camera = null; yard.userCamera = false; }
    else if (c) zoomAt([c.clientWidth / 2, c.clientHeight / 2], value === 'in' ? 1.25 : 0.8, yard.camera);
  }
  renderYardPanels();
  if (['yard-blueprint', 'yard-move'].includes(action)) yard.canvas?.focus({ preventScroll: true });
}

function baseAfterCommand(command) {
  if (/^(clan-)?base-(build|place)$/.test(command.type)) {
    yard.mode = null; yard.menu = false;
    if (command.target) yard.selected = command.target;
  }
}

function baseArt() {
  if (yard.canvas?.isConnected) {
    if (!yard.userCamera) yard.camera = null;
    withYardState(() => drawYard(performance.now()));
  }
}

function baseFleet() {
  const { ships, routes } = state.home;
  const rows = logistics.fleet(state).map(info => {
    if (info.status === 'building') return '<div class="fleet-row"><strong>' + info.name + '</strong><p>Under construction · <span data-base-clock="' + info.buildFinishTimestamp + '">' + baseTime(info.buildFinishTimestamp - Date.now()) + '</span></p></div>';
    const ship = ships.find(s => s.id === info.id);
    const active = info.status === 'active';
    const route = routes.find(route => route.ships.includes(ship.id));
    const config = active ? state : ship;
    return '<div class="fleet-row"><div class="base-row"><img class="fleet-thumb fleet-thumb-overhead" alt="" src="' +
      shipOverheadArt(config) + '"><div><strong>' + (active ? shipDisplayName() : ship.name) + '</strong><p>' +
      (active ? 'Piloted' : route ? 'On route to ' + route.planet + (route.paused ? ' (paused)' : '') : 'Docked') + ' · ' + info.stats.range + ' ly · ' + info.stats.draw + '/' + info.stats.supply + ' power · ' + logistics.spaces(state, config) + ' slots · ' +
      F.drives[F.modules.stats(config).drive].name + (!active && ship.cargo && logistics.hasCargo(state, ship.cargo) ? ' · Cargo aboard' : '') + '</p></div>' +
      (!active && !route ? button('Board ship', 'base-select', ship.id, logistics.dockError(state)) : '') + '</div></div>';
  }).join('');
  const hangarTier = logistics.level(state, 'garage');
  const shipyardTier = logistics.level(state, 'shipyard');
  const shipyardCard = card(
    'Shipyard orders',
    shipyardTier
      ? 'Shipyard level ' + shipyardTier + ' · ' + (logistics.availableItem(state, 'parts') || 0) + ' ship components available · Build new personal and freight hulls.'
      : 'Build a Hangar and Shipyard on the Colony plot to construct additional ships.',
    (progressBar('shipyard', jobLabel('shipyard')) || '') + shipyardOrderRows()
  );
  return '<div class="base-split">' +
    card('Hangar', ships.length + ' / ' + hangarCapacity(state) + ' ships in roster' + (hangarTier ? ' · Hangar level ' + hangarTier + ' of ' + HANGAR_MAX_LEVEL : '') + ' · Refit your ship from the Ship tab.', rows) +
    shipyardCard + '</div>';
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
    ['2–5 h · First trade route', 'Build a Hangar, Shipyard and Trade dock. Put the Trade dock against the landing pad for +10% throughput, then deploy a packed depot and assign a second ship.'],
    ['5–12 h · Build a fleet', 'Upgrade the Shipyard, build Bulk Haulers and add berths. Reach Vesper with the Slipstream Drive.'],
    ['12 h onward · Deep-field economy', 'Link the Research lab and Deep scanner, then run rare-signature searches to build the exotic reserve.'],
  ];
  return '<div class="base-split">' + card('Progression plan', 'Target playtimes for a steady early grind, including production waits.',
    '<ol class="milestones">' + milestones.map(([title, text]) => '<li><strong>' + title + '</strong><p>' + text + '</p></li>').join('') + '</ol>') +
    card('Late-game plans', 'Planned systems. No resources are spent on these yet.',
      '<div class="project-card"><strong>Wormhole aperture</strong><p>Deep-space jumping from home. Planned cost 1,200 alloy, 750 crystal, and 220 exotics.</p></div>' +
      '<div class="project-card"><strong>Stellar collector</strong><p>Collect power from a star to supply orbital industry. Planned cost 800 alloy, 450 crystal, and 120 exotics.</p></div>') + '</div>';
}

function renderHomebase() {
  if (baseView === 'clan' && !state.clan || !['factory', 'fleet', 'routes', 'market', 'progression', 'clan'].includes(baseView)) baseView = 'factory';
  if (baseView === 'clan') return renderClanBase();
  const home = state.home;
  if (!home) {
    yard.canvas = null;
    $('homebase').innerHTML = card('Homebase', 'Survey a system, then found your base on a landable planet from its planet list.',
      '<p class="detail-note">Founding opens an orbital landing site selector so you can choose where on the planet to build. The colony kit provides a landing pad and ' + materials(logistics.colonyKit) + ' to raise your first Factory and Parts depot.</p>' +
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
  yard.structureKey = key;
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
let yardOwner = null;
function withYardState(fn) {
  if (yardOwner || baseView !== 'clan' || !state.clan?.base) return fn();
  yardOwner = state;
  state = FrontierClan.proxy(yardOwner, yardOwner.clan.base);
  try { return fn(); } finally { state = yardOwner; yardOwner = null; }
}
const clanCan = key => !!(yardOwner || state).clan?.perms?.includes(key);
function clanCommandFor(command) {
  if (view === 'homebase' && baseView === 'clan' && /^base-(build|place|produce|store|load)$/.test(command.type)) return { ...command, type: 'clan-' + command.type };
  return command;
}
function baseNav() {
  const tabs = { factory: 'Colony', fleet: 'Hangar', routes: 'Trade routes', market: 'Beacon market', progression: 'Progression' };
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
function renderClanBase() {
  const clan = state.clan, base = clan.base, nav = state.home ? baseNav() : '';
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
