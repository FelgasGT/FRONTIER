'use strict';
// Homebase: top-down planetary colony map rendered directly over the chosen planet surface texture,
// paired with an interactive orbital landing site picker.

let baseView = 'factory';
const logistics = Frontier.logistics;
const TILE = 72;

const yard = {
  selected: 'dock', menu: false, goals: false, mode: null, camera: null, userCamera: false, hover: null, cursor: null,
  canvas: null, ctx: null, dpr: 1, running: false, last: 0, t: 0, particles: [],
  pointers: new Map(), drag: null, focusRing: false, structureKey: '',
  shipImg: null, shipSrc: '',
  showLabels: false, roadSegments: [], rovers: [], previewLevel: null,
};

// ---------- Bespoke inline SVG material & telemetry icons ----------
const MATERIAL_ICONS = [
  // 0: Alloy — forged hexagonal titanium ingot plate
  '<svg class="mat-icon mat-alloy" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><polygon points="8,1.3 13.8,4.6 13.8,11.4 8,14.7 2.2,11.4 2.2,4.6" fill="rgba(227,182,120,0.20)" stroke="#e5bb7c" stroke-width="1.35" stroke-linejoin="round"/><path d="M2.6 4.9L8 8l5.4-3.1M8 8v6.2" stroke="#f6d8a2" stroke-width="1.15" stroke-linecap="round"/></svg>',
  // 1: Crystal — faceted cyan-ice mineral prism
  '<svg class="mat-icon mat-crystal" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><polygon points="8,1.1 13.4,6.4 8,14.9 2.6,6.4" fill="rgba(116,216,245,0.22)" stroke="#74d8f5" stroke-width="1.35" stroke-linejoin="round"/><path d="M2.8 6.4h10.4M8 1.5l-2.1 4.9L8 14.5l2.1-8.1Z" stroke="#c8f4ff" stroke-width="1" stroke-linejoin="round" fill="none"/></svg>',
  // 2: Exotics — orbital quantum core & tilted energy ring
  '<svg class="mat-icon mat-exotics" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><ellipse cx="8" cy="8" rx="6.4" ry="2.7" transform="rotate(-28 8 8)" fill="none" stroke="#c49cff" stroke-width="1.25"/><ellipse cx="8" cy="8" rx="6.4" ry="2.7" transform="rotate(28 8 8)" fill="none" stroke="rgba(196,156,255,0.6)" stroke-width="1.1"/><circle cx="8" cy="8" r="2.3" fill="#e9d8ff" stroke="#a874ff" stroke-width="1"/></svg>',
];
const STAT_ICONS = {
  parts: '<svg class="mat-icon mat-parts" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="4.6" fill="rgba(182,196,214,0.18)" stroke="#b8c8dc" stroke-width="1.35"/><circle cx="8" cy="8" r="1.7" fill="#dce6f4"/><path d="M8 1.4v2M8 12.6v2M1.4 8h2M12.6 8h2M3.3 3.3l1.4 1.4M11.3 11.3l1.4 1.4M12.7 3.3l-1.4 1.4M4.7 11.3l-1.4 1.4" stroke="#b8c8dc" stroke-width="1.25" stroke-linecap="round"/></svg>',
  grid: '<svg class="mat-icon mat-grid" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><polygon points="9.2,1.2 3.2,8.8 7.8,8.8 6.8,14.8 12.8,7.2 8.2,7.2" fill="rgba(245,204,108,0.24)" stroke="#f5cc6c" stroke-width="1.25" stroke-linejoin="round"/></svg>',
  defense: '<svg class="mat-icon mat-defense" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1.4L13.6 3.7v4.1c0 3.3-2.3 5.7-5.6 6.8-3.3-1.1-5.6-3.5-5.6-6.8V3.7Z" fill="rgba(136,222,194,0.18)" stroke="#88dec2" stroke-width="1.3" stroke-linejoin="round"/><path d="M8 4.4v7.1M5.2 7.4h5.6" stroke="#c8f7e6" stroke-width="1.15" stroke-linecap="round"/></svg>',
  dyson: '<svg class="mat-icon mat-dyson" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="2.6" fill="#ffd97a" stroke="#fff0be" stroke-width="0.9"/><circle cx="8" cy="8" r="5.6" fill="none" stroke="#f0bc68" stroke-width="1.2" stroke-dasharray="3.2 2"/><ellipse cx="8" cy="8" rx="6.8" ry="2.4" transform="rotate(-22 8 8)" fill="none" stroke="rgba(126,226,192,0.85)" stroke-width="1.1"/></svg>',
};
const materialIcon = i => MATERIAL_ICONS[i] || '';
const statIcon = kind => STAT_ICONS[kind] || '';

const equipmentPaint = {
  dock:'#e3b678', habitat:'#8fe2b8', garage:'#c7b48c', factory:'#d39360', depot:'#a1ad93', shipyard:'#e5ba6f',
  power:'#d5a84a', scanner:'#9caed0', trade:'#ceaa77', refinery:'#b78364', lab:'#9bb4a4', beacon:'#ace0c9',
  wormhole:'#b4a3ff', solar:'#ffc180', turrets:'#c9786a', shield:'#8fb8e8', rig:'#d8a23a', drill:'#b08868', atmos:'#7fc4b0',
  waterplant:'#6ad2f0', hydroponics:'#74db8a', arcology:'#f0d492',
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
  'dock', 'habitat', 'garage', 'factory', 'depot', 'shipyard', 'power', 'scanner', 'trade',
  'refinery', 'lab', 'beacon', 'wormhole', 'solar', 'turrets', 'shield', 'rig', 'drill', 'atmos',
  'waterplant', 'hydroponics', 'arcology',
];

function getFacilitySprite(id) {
  if (!SPRITE_IDS.includes(id)) return null;
  let entry = facilitySprites.get(id);
  if (!entry) {
    const img = new Image();
    entry = { img, loaded: false, failed: false };
    img.onload = () => {
      entry.loaded = true;
      if (yard.canvas?.isConnected) withYardState(() => { drawYard(performance.now()); renderLevelShowcase(); });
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

// ---------- Overhead satellite biome terrain textures ----------
// Rocky, icy and green ground have no picture yet and keep the plain planet surface.
const BIOME_TERRAIN_ART = new Set(['desert', 'volcanic', 'ocean', 'ammonia']);
const biomeTerrainSprites = new Map();
function biomeTerrainKey(worldType, isWater) {
  if (isWater) return 'ocean';
  const resolved = resolveWorldType(worldType);
  if (resolved === 'Desert') return 'desert';
  if (resolved === 'Volcanic / Magma') return 'volcanic';
  if (resolved === 'Ice world') return 'ice';
  if (resolved === 'Earthlike world') return 'lush';
  if (resolved === 'Ocean world' || resolved === 'Ammonia ocean world') return 'ocean';
  if (resolved === 'Ammonia terrestrial world') return 'ammonia';
  return 'rocky';
}
function getBiomeTerrainSprite(key) {
  if (!BIOME_TERRAIN_ART.has(key)) return null;
  let entry = biomeTerrainSprites.get(key);
  if (!entry) {
    const img = new Image();
    entry = { img, loaded: false, failed: false };
    img.onload = () => {
      entry.loaded = true;
      landingPatchCache.clear();
      if (yard.canvas?.isConnected) withYardState(() => drawYard(performance.now()));
      if ($('landing-site-dialog')?.open) drawSitePickerPreview();
    };
    img.onerror = () => { entry.failed = true; };
    img.src = 'outpost/terrain-' + key + '.webp';
    biomeTerrainSprites.set(key, entry);
  }
  return entry.loaded ? entry.img : null;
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

function buildLandingPatch(worldType, planetKey, site, size = 1024, cropHalf = 48, feathered = false) {
  const resolved = resolveWorldType(worldType);
  const [u, v] = clampSiteDisk(site.u, site.v);
  const cacheKey = resolved + '|' + (planetKey || 'world') + '|' + u.toFixed(3) + ',' + v.toFixed(3) + '|' + size + '|' + cropHalf + '|' + (site.water ? 1 : 0) + '|' + (feathered ? 'f' : 's');
  if (landingPatchCache.has(cacheKey)) return landingPatchCache.get(cacheKey);
  if (landingPatchCache.size > 20) {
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

  // Blend high-resolution overhead satellite biome geology over the zoomed planet sample
  const bioKey = biomeTerrainKey(resolved, Boolean(site.water));
  const bioImg = getBiomeTerrainSprite(bioKey);
  if (bioImg && bioImg.naturalWidth > 0) {
    const sw = bioImg.naturalWidth, sh = bioImg.naturalHeight;
    const sq = Math.min(sw, sh);
    const sx = Math.max(0, Math.round((sw - sq) * (0.5 + u * 0.45)));
    const sy = Math.max(0, Math.round((sh - sq) * (0.5 + v * 0.45)));
    ctx.save();
    ctx.globalAlpha = 0.56;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.drawImage(bioImg, sx, sy, sq, sq, 0, 0, size, size);
    ctx.globalAlpha = 0.38;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(bioImg, sx, sy, sq, sq, 0, 0, size, size);
    ctx.restore();
  }

  paintMicroRelief(ctx, size, resolved, cacheKey, Boolean(site.water));

  if (feathered) {
    // Smooth elliptical alpha feather so zoomed terrain blends seamlessly with surrounding planet ground (zero hard border seams)
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    const mask = ctx.createRadialGradient(size / 2, size / 2, size * 0.28, size / 2, size / 2, size * 0.495);
    mask.addColorStop(0, 'rgba(0,0,0,1)');
    mask.addColorStop(0.68, 'rgba(0,0,0,1)');
    mask.addColorStop(0.88, 'rgba(0,0,0,0.45)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, size, size);
    ctx.restore();
  }

  landingPatchCache.set(cacheKey, c);
  return c;
}

// ---------- Colony v2 helpers (unified for both Personal & Clan Bases) ----------
function isPersonalV2() {
  return Boolean(state?.home) && typeof FrontierColony !== 'undefined';
}
function colonyV2() {
  if (!isPersonalV2()) return null;
  const now = Date.now();
  if (yardOwner?.clan?.base && typeof FrontierClan !== 'undefined' && typeof FrontierClan.ensureClanV2 === 'function') {
    const v2 = FrontierClan.ensureClanV2(yardOwner, yardOwner.clan.base, now);
    FrontierColony.finishJobs(state, now);
    return v2 || state.home.v2;
  }
  FrontierColony.finishJobs(state, now);
  return FrontierColony.ensureV2(state, now);
}
function activePlot() {
  return isPersonalV2() ? colonyV2().plot : logistics.plotOf(state);
}
function activeLayout() {
  return isPersonalV2() ? FrontierColony.layoutOf(state) : logistics.layout(state);
}
function facilityLevel(id) {
  return isPersonalV2() ? FrontierColony.levelOf(state, id) : logistics.level(state, id);
}
function facilityFootprint(id) {
  return isPersonalV2() ? FrontierColony.footprintOf(id) : logistics.footprints[id];
}
function facilitySpec(id) {
  return isPersonalV2() ? FrontierColony.buildingSpec(id) : logistics.buildings[id];
}

// ---------- Colony coordinate helpers (orthographic top-down) ----------
function plotMetrics() {
  const plot = activePlot();
  return { cols: plot.cols, rows: plot.rows, w: plot.cols * TILE, h: plot.rows * TILE };
}

function colonyDomeRadius(w, h) {
  return Math.hypot(w / 2, h / 2) + 26;
}

function fitCamera(canvas) {
  const { w, h } = plotMetrics();
  const cw = canvas.clientWidth || 720, ch = canvas.clientHeight || 480;
  const v2 = isPersonalV2() ? colonyV2() : null;
  const hasRing = Boolean(v2 && (FrontierColony.needsPressureDomes(v2) || (v2.originalWorld || state.home?.world) !== 'Earthlike world'));
  if (hasRing) {
    const span = colonyDomeRadius(w, h) * 2 + 28;
    const pad = 26;
    const zoom = clamp(Math.min((cw - pad * 2) / span, (ch - pad * 2) / span), 0.34, 1.45);
    return { zoom, x: (cw - w * zoom) / 2, y: (ch - h * zoom) / 2 };
  }
  const pad = isPersonalV2() ? 64 : 44;
  const zoom = clamp(Math.min((cw - pad * 2) / w, (ch - pad * 2) / h), 0.38, 1.55);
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
  const layout = activeLayout();
  for (let i = layout.length - 1; i >= 0; i--) {
    const a = layout[i];
    if (X >= a.x * TILE && X <= (a.x + a.w) * TILE && Y >= a.y * TILE && Y <= (a.y + a.h) * TILE) {
      return a.id;
    }
  }
  return null;
}

function jobProgress(lane) {
  if (lane === 'shipyard' && yardOwner?.clan?.base?.drydock) {
    const dd = yardOwner.clan.base.drydock;
    if (dd.phase === 'building') {
      const now = Date.now(), span = Math.max(1, dd.endsAt - dd.startedAt);
      return { job: dd, progress: clamp01((now - dd.startedAt) / span), remaining: Math.max(0, dd.endsAt - now), drydock: true };
    }
    const prog = FrontierClan.drydockProgress(dd);
    return { job: dd, progress: prog.fundingPct, remaining: 0, drydock: true, funding: true };
  }
  if (lane === 'terraform' && isPersonalV2()) {
    const job = colonyV2()?.tfJob;
    if (!job) return null;
    const now = Date.now(), span = Math.max(1, job.endsAt - job.startedAt);
    return { job, progress: clamp01((now - job.startedAt) / span), remaining: Math.max(0, job.endsAt - now) };
  }
  const job = state.home.jobs[lane];
  if (!job) return null;
  const now = Date.now(), span = Math.max(1, job.endsAt - job.startedAt);
  return { job, progress: clamp01((now - job.startedAt) / span), remaining: Math.max(0, job.endsAt - now) };
}

function facilityBusy(id) {
  if (state.home.jobs.construction?.id === id) return 'construction';
  if (id === 'shipyard' && yardOwner?.clan?.base?.drydock) return 'shipyard';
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
  const [w, h] = facilityFootprint(id);
  const plot = activePlot();
  const cur = yard.cursor || { x: Math.floor(plot.cols / 2), y: Math.floor(plot.rows / 2) };
  const x = clamp(cur.x - Math.floor(w / 2), 0, plot.cols - w);
  const y = clamp(cur.y - Math.floor(h / 2), 0, plot.rows - h);
  const reason = isPersonalV2()
    ? FrontierColony.canPlace(state, id, x, y) || (kind === 'build' ? FrontierColony.buildQuote(state, id) : '')
    : logistics.canPlace(state, id, x, y) || (kind === 'build' ? logistics.buildingQuote(state, id) : '');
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
  const isClan = Boolean(yardOwner);
  const v2 = isPersonalV2() ? colonyV2() : null;
  const tfStage = v2 ? (v2.tfStage || 0) : 0;
  const rawWorld = v2 ? (v2.originalWorld || home.world) : home.world;
  const tfFrac = v2 ? clamp01(tfStage / 4) : 0;

  // Continuous base planet pigment across the entire viewport (shifts progressively green/temperate with terraforming)
  const rawRgb = site.rgb || [110, 96, 80];
  const lushRgb = [56, 94, 58];
  const baseRgb = v2 && rawWorld !== 'Earthlike world' && tfStage > 0
    ? mixRgb(rawRgb, lushRgb, tfFrac * 0.72)
    : rawRgb;
  ctx.save();
  ctx.fillStyle = rgbStr(baseRgb, 1);
  ctx.fillRect(0, 0, cw, ch);
  ctx.restore();

  // Wide feathered backdrop + crisp high-detail feathered colony patch, both in world coordinates for 100% seamless edges
  const outerSpan = Math.max(w, h) * 4.6;
  const worldSpan = Math.max(w, h) * 2.35;
  const backdrop = buildLandingPatch(rawWorld, home.planet, site, 512, 118, true);
  const patch = buildLandingPatch(rawWorld, home.planet, site, 1024, 52, true);

  // Enter scene coordinates (left active for subsequent layers)
  ctx.save();
  ctx.translate(cam.x, cam.y);
  ctx.scale(cam.zoom, cam.zoom);

  ctx.drawImage(backdrop, (w - outerSpan) / 2, (h - outerSpan) / 2, outerSpan, outerSpan);
  ctx.drawImage(patch, (w - worldSpan) / 2, (h - worldSpan) / 2, worldSpan, worldSpan);

  // Live terraforming surface transformation on Personal Homebase v2
  if (v2 && tfStage > 0) {
    const earthBackdrop = buildLandingPatch('Earthlike world', home.planet + ':tf', site, 512, 118, true);
    const earthPatch = buildLandingPatch('Earthlike world', home.planet + ':tf', site, 1024, 52, true);
    const blendAlpha = rawWorld === 'Earthlike world'
      ? tfFrac * 0.28
      : [0, 0.22, 0.48, 0.76, 0.94][Math.min(4, tfStage)];
    ctx.save();
    ctx.globalAlpha = blendAlpha;
    ctx.drawImage(earthBackdrop, (w - outerSpan) / 2, (h - outerSpan) / 2, outerSpan, outerSpan);
    ctx.drawImage(earthPatch, (w - worldSpan) / 2, (h - worldSpan) / 2, worldSpan, worldSpan);
    ctx.restore();

    // Organic terraforming markers (meltwater pools / oases / reclaimed land terraces / lush park groves)
    const rng = seeded('v2-tf-ground:' + home.planet);
    if (rawWorld === 'Ocean world' && tfStage >= 1) {
      // Reclaimed basalt & verdant land shelf rising beneath the colony perimeter
      const pad = 26 + tfStage * 22;
      ctx.save();
      ctx.fillStyle = tfStage >= 3 ? 'rgba(62,102,58,0.68)' : 'rgba(92,86,76,0.62)';
      roundedRectPath(ctx, -pad, -pad, w + pad * 2, h + pad * 2, 34);
      ctx.fill();
      ctx.strokeStyle = 'rgba(180,230,224,0.34)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
    // Emerging water pools & flora groves around the colony perimeter
    const poolCount = rawWorld === 'Ocean world' ? 0 : Math.min(7, tfStage * 2);
    const groveCount = Math.min(18, tfStage >= 2 ? tfStage * 4 : 0);
    ctx.save();
    for (let i = 0; i < poolCount; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = Math.max(w, h) * (0.58 + rng() * 0.34);
      const px = w / 2 + Math.cos(ang) * dist;
      const py = h / 2 + Math.sin(ang) * dist * 0.78;
      const rx = 28 + rng() * 44;
      const ry = 18 + rng() * 28;
      ctx.fillStyle = 'rgba(54,132,168,' + (0.28 + tfFrac * 0.34).toFixed(2) + ')';
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(146,214,232,0.28)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    for (let i = 0; i < groveCount; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = Math.max(w, h) * (0.54 + rng() * 0.42);
      const gx = w / 2 + Math.cos(ang) * dist;
      const gy = h / 2 + Math.sin(ang) * dist * 0.8;
      const gr = 12 + rng() * 22;
      ctx.fillStyle = 'rgba(62,126,64,' + (0.34 + tfFrac * 0.36).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Animated subtle water shimmer if landed on ocean/water (and not yet fully reclaimed on Ocean world)
  const effectiveWater = site.water && !(v2 && rawWorld === 'Ocean world' && tfStage >= 2);
  if (effectiveWater && !reducedMotion()) {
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

  // Visible locked outer expansion rings beyond the active Personal Homebase v2 plot
  if (v2 && typeof FrontierColony !== 'undefined') {
    const curTier = FrontierColony.tierForPop(Math.floor(v2.population || 0));
    const futureTiers = FrontierColony.TIERS.filter(t => t.tier > curTier.tier);
    if (futureTiers.length) {
      ctx.save();
      // Subtle raw-surface vignette outside active perimeter
      const outerT = futureTiers[futureTiers.length - 1];
      const maxOx = -Math.floor((outerT.cols - cols) / 2) * TILE;
      const maxOy = -Math.floor((outerT.rows - rows) / 2) * TILE;
      const maxOw = outerT.cols * TILE;
      const maxOh = outerT.rows * TILE;
      ctx.fillStyle = 'rgba(8,12,18,0.16)';
      ctx.beginPath();
      ctx.rect(maxOx, maxOy, maxOw, maxOh);
      ctx.rect(w, 0, -w, h); // even-odd cutout of unlocked active plot
      ctx.fill('evenodd');

      for (let idx = 0; idx < futureTiers.length; idx++) {
        const ft = futureTiers[idx];
        const ox = -Math.floor((ft.cols - cols) / 2) * TILE;
        const oy = -Math.floor((ft.rows - rows) / 2) * TILE;
        const ow = ft.cols * TILE;
        const oh = ft.rows * TILE;
        const isNext = idx === 0;
        ctx.strokeStyle = isNext ? 'rgba(244,196,112,0.32)' : 'rgba(255,255,255,0.10)';
        ctx.lineWidth = isNext ? 1.4 : 1;
        ctx.setLineDash(isNext ? [9, 7] : [5, 9]);
        ctx.strokeRect(ox, oy, ow, oh);
        ctx.setLineDash([]);
        if (isNext) {
          const ringLabel = 'Next ring · Tier ' + ft.tier + ' ' + ft.name + ' (' + ft.minPop.toLocaleString() + ' pop · ' + ft.cols + '×' + ft.rows + ')';
          ctx.font = '600 10.5px system-ui, -apple-system, sans-serif';
          const tw = Math.ceil(ctx.measureText(ringLabel).width) + 16;
          const lx = w / 2 - tw / 2;
          const ly = oy - 11;
          ctx.fillStyle = 'rgba(10,14,22,0.82)';
          roundedRectPath(ctx, lx, ly, tw, 20, 4);
          ctx.fill();
          ctx.strokeStyle = 'rgba(244,196,112,0.34)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = 'rgba(242,216,162,0.92)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ringLabel, w / 2, ly + 10);
        }
      }
      ctx.restore();
    }
  }

  // Subtle surveyed colony perimeter & tile hairlines directly on the planet texture
  const showStrongGrid = Boolean(yard.mode || yard.menu);
  ctx.save();
  ctx.strokeStyle = showStrongGrid ? 'rgba(235,214,165,0.28)' : 'rgba(255,255,255,0.09)';
  ctx.lineWidth = showStrongGrid ? 1.15 : 0.8;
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

  // Survey perimeter frame with reinforced corner survey beacons
  ctx.strokeStyle = showStrongGrid
    ? 'rgba(244,185,90,0.78)'
    : isClan ? 'rgba(242,196,120,0.42)' : 'rgba(235,220,185,0.38)';
  ctx.lineWidth = showStrongGrid ? 2.0 : isClan ? 1.6 : 1.4;
  ctx.setLineDash([10, 6]);
  ctx.strokeRect(-4, -4, w + 8, h + 8);
  ctx.setLineDash([]);

  // Corner survey beacon posts
  const corners = [[0, 0], [w, 0], [w, h], [0, h]];
  const pulse = 0.55 + 0.45 * Math.sin(yard.t * 2.4);
  for (const [cx, cy] of corners) {
    ctx.fillStyle = 'rgba(12,16,24,0.82)';
    ctx.beginPath();
    ctx.arc(cx, cy, isClan ? 6.5 : 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(246,192,98,0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(246,192,98,' + (0.55 + 0.4 * pulse).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(cx, cy, isClan ? 2.8 : 2.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  return { cols, rows, w, h };
}

// ---------- Industrial ground development (aprons, tarmac roads, utility conduits) ----------
function drawHazardBar(ctx, x, y, len, vertical = false) {
  ctx.save();
  ctx.beginPath();
  if (vertical) ctx.rect(x, y, 5, len);
  else ctx.rect(x, y, len, 5);
  ctx.clip();
  ctx.fillStyle = 'rgba(22,25,31,0.88)';
  ctx.fillRect(x, y, vertical ? 5 : len, vertical ? len : 5);
  ctx.fillStyle = 'rgba(235,176,68,0.74)';
  const step = 10;
  for (let i = -len; i < len + 16; i += step) {
    ctx.beginPath();
    if (vertical) {
      ctx.moveTo(x, y + i); ctx.lineTo(x + 5, y + i + 4);
      ctx.lineTo(x + 5, y + i + 8); ctx.lineTo(x, y + i + 4);
    } else {
      ctx.moveTo(x + i, y); ctx.lineTo(x + i + 5, y);
      ctx.lineTo(x + i + 1, y + 5); ctx.lineTo(x + i - 4, y + 5);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawIndustrialGround(ctx, layout, isWater) {
  if (!layout.length) return;
  const isClan = Boolean(yardOwner);
  const centers = layout.map(a => ({
    id: a.id,
    x: (a.x + a.w / 2) * TILE,
    y: (a.y + a.h / 2) * TILE,
    rx: a.x * TILE,
    ry: a.y * TILE,
    rw: a.w * TILE,
    rh: a.h * TILE,
  }));

  // Compute an orthogonal Minimum Spanning Tree road/causeway network connecting placed facilities
  const edges = [];
  if (centers.length > 1) {
    const inTree = new Set([0]);
    while (inTree.size < centers.length) {
      let bestA = -1, bestB = -1, bestD = Infinity;
      for (const i of inTree) {
        for (let j = 0; j < centers.length; j++) {
          if (inTree.has(j)) continue;
          const d = Math.abs(centers[i].x - centers[j].x) + Math.abs(centers[i].y - centers[j].y);
          if (d < bestD) { bestD = d; bestA = i; bestB = j; }
        }
      }
      if (bestB < 0) break;
      inTree.add(bestB);
      edges.push([centers[bestA], centers[bestB]]);
    }
  }

  // Record orthogonal road segments so automated colony rovers cruise real road paths
  const segs = [];
  for (const [a, b] of edges) {
    const horizFirst = Math.abs(a.x - b.x) >= Math.abs(a.y - b.y);
    const mx = horizFirst ? b.x : a.x;
    const my = horizFirst ? a.y : b.y;
    if (Math.hypot(mx - a.x, my - a.y) > 16) segs.push({ x0: a.x, y0: a.y, x1: mx, y1: my });
    if (Math.hypot(b.x - mx, b.y - my) > 16) segs.push({ x0: mx, y0: my, x1: b.x, y1: b.y });
  }
  yard.roadSegments = segs;

  ctx.save();
  if (isWater) {
    // Offshore reinforced steel causeways & buoy stanchions linking marine platforms
    for (const [a, b] of edges) {
      const mx = Math.abs(a.x - b.x) >= Math.abs(a.y - b.y) ? b.x : a.x;
      const my = Math.abs(a.x - b.x) >= Math.abs(a.y - b.y) ? a.y : b.y;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(4,12,20,0.45)';
      ctx.lineWidth = isClan ? 22 : 16;
      ctx.beginPath(); ctx.moveTo(a.x + 3, a.y + 4); ctx.lineTo(mx + 3, my + 4); ctx.lineTo(b.x + 3, b.y + 4); ctx.stroke();

      ctx.strokeStyle = '#2d3944';
      ctx.lineWidth = isClan ? 18 : 13;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mx, my); ctx.lineTo(b.x, b.y); ctx.stroke();

      ctx.strokeStyle = 'rgba(170,210,230,0.34)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 7]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mx, my); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    return;
  }

  // 1. Graded earthwork / compacted gravel sub-base around every facility so ground visibly industrializes
  const apronPad = isClan ? 18 : 13;
  for (const c of centers) {
    const ax = c.rx - apronPad, ay = c.ry - apronPad;
    const aw = c.rw + apronPad * 2, ah = c.rh + apronPad * 2;
    ctx.fillStyle = 'rgba(16,18,22,0.28)';
    roundedRectPath(ctx, ax - 5, ay - 5, aw + 10, ah + 10, 14);
    ctx.fill();
  }

  // 2. Inter-facility heavy tarmac service roads with shoulders, centerlines, and conduit runs
  const roadW = isClan ? 24 : 18;
  for (const [a, b] of edges) {
    const horizFirst = Math.abs(a.x - b.x) >= Math.abs(a.y - b.y);
    const mx = horizFirst ? b.x : a.x;
    const my = horizFirst ? a.y : b.y;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Compacted gravel shoulder
    ctx.strokeStyle = 'rgba(20,23,28,0.48)';
    ctx.lineWidth = roadW + 8;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mx, my); ctx.lineTo(b.x, b.y); ctx.stroke();

    // Dark ferro-tarmac roadbed
    ctx.strokeStyle = 'rgba(34,39,47,0.88)';
    ctx.lineWidth = roadW;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mx, my); ctx.lineTo(b.x, b.y); ctx.stroke();

    // Concrete lane curbing
    ctx.strokeStyle = 'rgba(130,142,156,0.24)';
    ctx.lineWidth = roadW - 3;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mx, my); ctx.lineTo(b.x, b.y); ctx.stroke();

    ctx.strokeStyle = 'rgba(30,35,43,0.94)';
    ctx.lineWidth = roadW - 5.5;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mx, my); ctx.lineTo(b.x, b.y); ctx.stroke();

    // Dashed industrial taxiway centerline
    ctx.strokeStyle = isClan ? 'rgba(236,186,92,0.44)' : 'rgba(218,200,152,0.34)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mx, my); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.setLineDash([]);
  }

  // 3. Poured ferro-concrete industrial aprons & slab expansion seams under every placed building
  const heavyIds = new Set(['dock', 'shipyard', 'garage', 'factory', 'depot', 'refinery', 'rig', 'drill', 'atmos', 'turrets', 'arcology']);
  for (const c of centers) {
    const ext = heavyIds.has(c.id) ? (isClan ? 14 : 10) : (isClan ? 10 : 7);
    const px = c.rx - ext, py = c.ry - ext, pw = c.rw + ext * 2, ph = c.rh + ext * 2;

    // Poured concrete deck
    const slabGrad = ctx.createLinearGradient(px, py, px + pw, py + ph);
    slabGrad.addColorStop(0, isClan ? 'rgba(46,52,61,0.88)' : 'rgba(44,49,57,0.78)');
    slabGrad.addColorStop(1, isClan ? 'rgba(30,35,43,0.90)' : 'rgba(31,35,42,0.82)');
    ctx.fillStyle = slabGrad;
    roundedRectPath(ctx, px, py, pw, ph, 8);
    ctx.fill();

    // Expansion-joint slab lines
    ctx.save();
    roundedRectPath(ctx, px, py, pw, ph, 8);
    ctx.clip();
    ctx.strokeStyle = 'rgba(10,13,18,0.36)';
    ctx.lineWidth = 1;
    const step = 28;
    for (let gx = Math.ceil(px / step) * step; gx < px + pw; gx += step) {
      ctx.beginPath(); ctx.moveTo(gx, py); ctx.lineTo(gx, py + ph); ctx.stroke();
    }
    for (let gy = Math.ceil(py / step) * step; gy < py + ph; gy += step) {
      ctx.beginPath(); ctx.moveTo(px, gy); ctx.lineTo(px + pw, gy); ctx.stroke();
    }
    // Subtle corner bolt plates & hazard strips on heavy industrial facilities
    if (heavyIds.has(c.id)) {
      drawHazardBar(ctx, px + 10, py + 2, Math.min(44, pw * 0.24), false);
      drawHazardBar(ctx, px + pw - Math.min(44, pw * 0.24) - 10, py + ph - 7, Math.min(44, pw * 0.24), false);
    }
    ctx.restore();

    // Concrete bevel border
    ctx.strokeStyle = isClan ? 'rgba(182,196,214,0.24)' : 'rgba(175,188,205,0.18)';
    ctx.lineWidth = 1.2;
    roundedRectPath(ctx, px, py, pw, ph, 8);
    ctx.stroke();

    // Corner floodlight stanchion rivets
    ctx.fillStyle = 'rgba(242,196,112,0.45)';
    for (const [bx, by] of [[px + 5, py + 5], [px + pw - 5, py + 5], [px + 5, py + ph - 5], [px + pw - 5, py + ph - 5]]) {
      ctx.beginPath(); ctx.arc(bx, by, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawSynergyLinks(ctx, layout, isWater) {
  const seen = new Set();
  const byId = new Map(layout.map(a => [a.id, a]));
  const pulsePhase = (yard.t * 0.75) % 1;
  const useV2 = isPersonalV2();

  for (const a of layout) {
    const partners = (useV2 ? FrontierColony.linksOf(state, a.id) : logistics.links(state, a.id)) || [];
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
      ctx.strokeStyle = isWater ? 'rgba(34,46,56,0.92)' : 'rgba(24,28,36,0.82)';
      ctx.lineWidth = isWater ? 11 : 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(130,224,198,0.72)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      if (!reducedMotion()) {
        const px = lerp(ax, bx, pulsePhase), py = lerp(ay, by, pulsePhase);
        ctx.fillStyle = '#c8fff0';
        ctx.beginPath();
        ctx.arc(px, py, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

// Architectural scale profiles relative to each facility's shortest tile span (Math.min(w, h))
// so every square 384×384 sprite renders at its true 1:1 aspect ratio without ever stretching on 3×2 pads.
const facilityProfiles = {
  // Tier 1: Starship megastructures & monumental spires (3×3 / 3×2)
  shipyard:    { scale: 1.02, padMargin: 3, yShift: 0, fullPad: true },
  arcology:    { scale: 0.96, padMargin: 3, yShift: 0, tierBoost: 0.025, fullPad: true },
  dock:        { scale: 0.94, padMargin: 4, yShift: 0, fullPad: true },
  garage:      { scale: 1.12, padMargin: 3, yShift: -6, tierBoost: 0.03, fullPad: true },
  // Tier 2: Heavy industrial & colony life-support (3×2 / 2×2)
  factory:     { scale: 1.04, padMargin: 4, yShift: -2, fullPad: true },
  habitat:     { scale: 0.88, padMargin: 4, yShift: 0, tierBoost: 0.03, fullPad: true },
  hydroponics: { scale: 0.88, padMargin: 4, yShift: 0, tierBoost: 0.025, fullPad: true },
  waterplant:  { scale: 0.86, padMargin: 5, yShift: 0, tierBoost: 0.02, fullPad: true },
  trade:       { scale: 0.84, padMargin: 6, yShift: 0 },
  solar:       { scale: 0.84, padMargin: 5, yShift: 0 },
  atmos:       { scale: 0.82, padMargin: 5, yShift: 0 },
  refinery:    { scale: 0.78, padMargin: 6, yShift: 0 },
  rig:         { scale: 0.80, padMargin: 5, yShift: 0 },
  power:       { scale: 0.74, padMargin: 6, yShift: 0 },
  drill:       { scale: 0.78, padMargin: 5, yShift: 0 },
  // Tier 3: Mid-size science & logistics (2×2)
  lab:         { scale: 0.72, padMargin: 6, yShift: 0 },
  depot:       { scale: 0.70, padMargin: 6, yShift: 0 },
  // Tier 4: Compact sensors, stabilizers, defenses & relays (2×2)
  scanner:     { scale: 0.66, padMargin: 6, yShift: 0 },
  shield:      { scale: 0.68, padMargin: 6, yShift: 0 },
  turrets:     { scale: 0.62, padMargin: 6, yShift: 0 },
  beacon:      { scale: 0.56, padMargin: 6, yShift: 0 },
};

// Monumental Clan Base megastructure scale profiles: uniform 1:1 sprite aspect ratio over reinforced decks
const clanFacilityProfiles = {
  // Capital megastructures
  shipyard: { scale: 1.24, padMargin: -5, yShift: -4, tierBoost: 0.03, fullPad: true, mega: 'shipyard' },
  dock:     { scale: 1.16, padMargin: -4, yShift: 0, fullPad: true, mega: 'dock' },
  garage:   { scale: 1.26, padMargin: -4, yShift: -8, tierBoost: 0.035, fullPad: true, mega: 'garage' },
  // Heavy Clan industry
  factory:  { scale: 1.18, padMargin: -2, yShift: -4, tierBoost: 0.025, fullPad: true, mega: 'industrial' },
  refinery: { scale: 1.04, padMargin: -1, yShift: 0, tierBoost: 0.02, fullPad: true, mega: 'industrial' },
  power:    { scale: 1.00, padMargin: 0, yShift: 0, tierBoost: 0.025, fullPad: true, mega: 'power' },
  depot:    { scale: 0.98, padMargin: 0, yShift: 0, tierBoost: 0.02, fullPad: true, mega: 'industrial' },
  // Planetary extraction megastructures
  rig:      { scale: 1.08, padMargin: -2, yShift: 0, tierBoost: 0.025, fullPad: true, mega: 'extract' },
  drill:    { scale: 1.06, padMargin: -2, yShift: 0, tierBoost: 0.025, fullPad: true, mega: 'extract' },
  atmos:    { scale: 1.08, padMargin: -2, yShift: 0, tierBoost: 0.025, fullPad: true, mega: 'extract' },
  // Fortified Clan defenses & science
  turrets:  { scale: 0.98, padMargin: -1, yShift: 0, tierBoost: 0.03, fullPad: true, mega: 'defense' },
  shield:   { scale: 0.98, padMargin: -1, yShift: 0, tierBoost: 0.03, fullPad: true, mega: 'shield' },
  lab:      { scale: 0.96, padMargin: 0, yShift: 0, fullPad: true },
  scanner:  { scale: 0.94, padMargin: 0, yShift: 0, fullPad: true },
  trade:    { scale: 0.94, padMargin: 0, yShift: 0, fullPad: true },
  beacon:   { scale: 0.84, padMargin: 2, yShift: 0, fullPad: true },
};

function facilityVisual(area, tier = 1) {
  const x = area.x * TILE, y = area.y * TILE, w = area.w * TILE, h = area.h * TILE;
  const cx = x + w / 2, cy = y + h / 2;
  const table = yardOwner ? clanFacilityProfiles : facilityProfiles;
  const prof = table[area.id] || { scale: yardOwner ? 0.96 : 0.78, padMargin: 4, yShift: 0 };
  const lvlBoostRate = prof.tierBoost ?? (yardOwner ? 0.022 : 0.024);
  const boost = Math.min(1.16, 1 + Math.max(0, (tier || 1) - 1) * lvlBoostRate);
  // Uniform square bounding box anchored to Math.min(w, h) so no sprite ever stretches on 3×2 rectangular pads!
  const baseSpan = Math.min(w, h);
  const ratio = prof.scale ?? Math.min(prof.wRatio || 0.78, prof.hRatio || 0.78);
  const side = Math.min(baseSpan * 0.98, baseSpan * ratio * boost);
  const dw = side;
  const dh = side;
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
  return { x, y, w, h, cx, cy, dw, dh, sx, sy, padX, padY, padW, padH, mega: prof.mega || '' };
}

// Always draw sprites preserving their exact naturalWidth / naturalHeight inside (maxW, maxH) centered at (cx, cy)
function drawSpriteAspectFit(ctx, sprite, cx, cy, maxW, maxH) {
  const nw = sprite.naturalWidth || sprite.width || 1;
  const nh = sprite.naturalHeight || sprite.height || 1;
  const sc = Math.min(maxW / nw, maxH / nh);
  const drawW = nw * sc;
  const drawH = nh * sc;
  ctx.drawImage(sprite, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
}

function drawFacilityFoundation(ctx, area, vis, isWater) {
  const { padX: x, padY: y, padW: w, padH: h, mega } = vis;
  const isClan = Boolean(yardOwner);

  ctx.save();
  if (isWater) {
    // Offshore marine platform with dark water shadow & corner pilings
    ctx.fillStyle = 'rgba(4,14,22,0.52)';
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
    deck.addColorStop(0, isClan ? '#3f4e5b' : '#36434e');
    deck.addColorStop(1, '#1d262f');
    ctx.fillStyle = deck;
    roundedRectPath(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = isClan ? 'rgba(242,196,112,0.42)' : 'rgba(165,205,220,0.4)';
    ctx.lineWidth = isClan ? 1.8 : 1.5;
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
      ctx.arc(px, py, isClan ? 4.8 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2b857';
      ctx.beginPath();
      ctx.arc(px, py, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Reinforced industrial deck slab sitting over the graded tarmac apron
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    roundedRectPath(ctx, x + 5, y + 7, w, h, 8);
    ctx.fill();

    const slab = ctx.createLinearGradient(x, y, x + w, y + h);
    slab.addColorStop(0, isClan ? 'rgba(42,48,58,0.88)' : 'rgba(32,37,45,0.68)');
    slab.addColorStop(1, isClan ? 'rgba(22,26,34,0.92)' : 'rgba(22,26,32,0.74)');
    ctx.fillStyle = slab;
    roundedRectPath(ctx, x, y, w, h, 7);
    ctx.fill();

    ctx.strokeStyle = isClan
      ? (mega === 'shipyard' || mega === 'dock' ? 'rgba(242,192,104,0.42)' : mega === 'defense' ? 'rgba(232,126,104,0.42)' : 'rgba(184,202,222,0.26)')
      : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = isClan ? 1.6 : 1.1;
    ctx.stroke();

    // Clan megastructure structural blast ribs / mounting stanchions
    if (isClan) {
      ctx.fillStyle = 'rgba(12,16,22,0.72)';
      const rib = 10;
      ctx.fillRect(x + w * 0.25 - rib / 2, y - 2, rib, 4);
      ctx.fillRect(x + w * 0.75 - rib / 2, y - 2, rib, 4);
      ctx.fillRect(x + w * 0.25 - rib / 2, y + h - 2, rib, 4);
      ctx.fillRect(x + w * 0.75 - rib / 2, y + h - 2, rib, 4);
    }
  }

  // Engineered flanking apron details on wide 3×2 pads (Hangar taxiways & Factory loading yards)
  if (area.w > area.h) {
    const wingW = Math.max(16, (w - vis.dw) * 0.44);
    const leftX = x + 8;
    const rightX = x + w - 8 - wingW;
    ctx.fillStyle = 'rgba(14,18,25,0.45)';
    roundedRectPath(ctx, leftX, y + 14, wingW, h - 28, 4);
    ctx.fill();
    roundedRectPath(ctx, rightX, y + 14, wingW, h - 28, 4);
    ctx.fill();

    ctx.strokeStyle = area.id === 'garage' ? 'rgba(242,192,98,0.42)' : 'rgba(164,198,218,0.34)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(leftX + 3, y + 18, Math.max(4, wingW - 6), Math.max(8, h - 36));
    ctx.strokeRect(rightX + 3, y + 18, Math.max(4, wingW - 6), Math.max(8, h - 36));
    ctx.setLineDash([]);

    // Small staging crates / service pads in flanks
    ctx.fillStyle = area.id === 'garage' ? 'rgba(242,184,87,0.35)' : 'rgba(210,148,96,0.35)';
    ctx.fillRect(leftX + 6, y + 24, Math.max(5, wingW - 12), 7);
    ctx.fillRect(rightX + 6, y + h - 31, Math.max(5, wingW - 12), 7);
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

function drawHabitatDome(ctx, vis, tier) {
  const { cx, cy, dw, dh } = vis;
  const r = Math.min(dw, dh) * (0.39 + Math.min(5, Math.max(0, tier - 1)) * 0.015);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.44)';
  ctx.beginPath();
  ctx.arc(cx + 3, cy + 5, r + 4, 0, Math.PI * 2);
  ctx.fill();

  // Satellite residential pods multiply from 0 (L1) up to 6 ringed pods (L6)
  const podCount = tier <= 1 ? 0 : tier === 2 ? 2 : tier === 3 ? 4 : tier === 4 ? 4 : 6;
  for (let i = 0; i < podCount; i++) {
    const a = (i / podCount) * Math.PI * 2 + Math.PI / 4;
    const px = cx + Math.cos(a) * (r * 0.9);
    const py = cy + Math.sin(a) * (r * 0.9);
    ctx.strokeStyle = 'rgba(170,210,224,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r * 0.55), cy + Math.sin(a) * (r * 0.55));
    ctx.lineTo(px, py);
    ctx.stroke();

    ctx.fillStyle = tier >= 5 ? '#3a4a5a' : '#313f4c';
    ctx.beginPath();
    ctx.arc(px, py, r * (tier >= 4 ? 0.27 : 0.24), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = tier >= 5 ? 'rgba(248,214,126,0.75)' : 'rgba(162,226,198,0.58)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = tier >= 4 ? 'rgba(255,232,160,0.85)' : 'rgba(255,222,150,0.68)';
    ctx.beginPath();
    ctx.arc(px, py, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = tier >= 5 ? '#364352' : '#2d3743';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = tier >= 5 ? 'rgba(246,214,132,0.78)' : tier >= 3 ? 'rgba(154,232,210,0.62)' : 'rgba(182,218,224,0.42)';
  ctx.lineWidth = tier >= 4 ? 2.2 : 1.6;
  ctx.stroke();

  const domeGrad = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.28, r * 0.08, cx, cy, r);
  domeGrad.addColorStop(0, tier >= 4 ? '#dffce8' : '#c6f0df');
  domeGrad.addColorStop(0.38, tier >= 3 ? '#5ab082' : '#589c78');
  domeGrad.addColorStop(0.75, '#2b5954');
  domeGrad.addColorStop(1, '#1b353c');
  ctx.fillStyle = domeGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Concentric residential terrace rings grow with level
  ctx.strokeStyle = 'rgba(255,220,138,' + (tier >= 3 ? '0.86' : '0.68') + ')';
  ctx.lineWidth = tier >= 4 ? 2.4 : 1.9;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
  ctx.stroke();

  if (tier >= 3) {
    ctx.strokeStyle = tier >= 5 ? 'rgba(255,234,158,0.66)' : 'rgba(170,245,220,0.52)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(222,246,240,0.34)';
  ctx.lineWidth = 1;
  const spokes = tier >= 5 ? 8 : 6;
  for (let i = 0; i < spokes; i++) {
    const ang = (i * Math.PI * 2) / spokes;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
    ctx.stroke();
  }

  ctx.fillStyle = tier >= 6 ? '#ffffff' : '#ffeab0';
  ctx.beginPath();
  ctx.arc(cx, cy, r * (tier >= 4 ? 0.2 : 0.15), 0, Math.PI * 2);
  ctx.fill();
  if (tier >= 6) {
    ctx.strokeStyle = 'rgba(255,224,132,0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.78, -Math.PI * 0.82, -Math.PI * 0.36);
  ctx.stroke();
  ctx.restore();
}

function drawWaterPlant(ctx, vis, tier) {
  const { cx, cy, dw, dh } = vis;
  const s = Math.min(dw, dh);
  const half = s * 0.44;
  ctx.save();
  // Base shadow & condenser chassis
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  roundedRectPath(ctx, cx - half + 3, cy - half + 5, half * 2, half * 2, 10);
  ctx.fill();

  const chassis = ctx.createLinearGradient(cx - half, cy - half, cx + half, cy + half);
  chassis.addColorStop(0, '#3a4958');
  chassis.addColorStop(1, '#1d2733');
  ctx.fillStyle = chassis;
  roundedRectPath(ctx, cx - half, cy - half, half * 2, half * 2, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(130,214,244,0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Open cyan filtration reservoir basin on the bottom half
  const bx = cx - half * 0.82, by = cy + half * 0.06, bw = half * 1.64, bh = half * 0.76;
  const pool = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
  pool.addColorStop(0, '#44b8dc');
  pool.addColorStop(0.55, '#257ca3');
  pool.addColorStop(1, '#154d6d');
  ctx.fillStyle = pool;
  roundedRectPath(ctx, bx, by, bw, bh, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(195,244,255,0.48)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Animated water ripple lines inside basin
  const waveShift = reducedMotion() ? 0 : Math.sin(yard.t * 2.4) * 3;
  ctx.strokeStyle = 'rgba(210,248,255,0.38)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(bx + 8 + waveShift, by + bh * 0.38); ctx.lineTo(bx + bw * 0.55 + waveShift, by + bh * 0.38);
  ctx.moveTo(bx + bw * 0.35 - waveShift, by + bh * 0.68); ctx.lineTo(bx + bw - 8 - waveShift, by + bh * 0.68);
  ctx.stroke();

  // Twin cryo-water pressure spheres on the upper half
  const tr = half * (tier >= 3 ? 0.37 : 0.34);
  for (const dir of [-1, 1]) {
    const tx = cx + dir * half * 0.43;
    const ty = cy - half * 0.36;
    const tank = ctx.createRadialGradient(tx - tr * 0.3, ty - tr * 0.3, tr * 0.1, tx, ty, tr);
    tank.addColorStop(0, '#dff8ff');
    tank.addColorStop(0.45, '#6ec5e3');
    tank.addColorStop(1, '#26536b');
    ctx.fillStyle = tank;
    ctx.beginPath();
    ctx.arc(tx, ty, tr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(215,245,255,0.52)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Central pump manifold & status beacon
  ctx.fillStyle = '#2a3644';
  ctx.fillRect(cx - 5, cy - half * 0.44, 10, half * 0.62);
  ctx.fillStyle = '#7cecff';
  ctx.beginPath();
  ctx.arc(cx, cy - half * 0.36, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHydroponics(ctx, vis, tier) {
  const { cx, cy, dw, dh } = vis;
  const s = Math.min(dw, dh);
  const half = s * 0.45;
  ctx.save();
  // Drop shadow & frame
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  roundedRectPath(ctx, cx - half + 3, cy - half + 5, half * 2, half * 2, 10);
  ctx.fill();

  ctx.fillStyle = '#253139';
  roundedRectPath(ctx, cx - half, cy - half, half * 2, half * 2, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(130,226,154,0.48)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Twin arched bio-greenhouse bays filled with lush foliage & warm grow-lamp strips
  const bayW = half * 0.80;
  const bayH = half * 1.66;
  const bayY = cy - bayH / 2;
  for (const bx of [cx - half * 0.88, cx + half * 0.08]) {
    const foliage = ctx.createLinearGradient(bx, bayY, bx + bayW, bayY + bayH);
    foliage.addColorStop(0, '#82e89c');
    foliage.addColorStop(0.45, '#3b8c56');
    foliage.addColorStop(1, '#1e4d36');
    ctx.fillStyle = foliage;
    roundedRectPath(ctx, bx, bayY, bayW, bayH, bayW * 0.46);
    ctx.fill();

    // Crop planter rows
    ctx.fillStyle = 'rgba(18,54,32,0.42)';
    const rows = 4 + Math.min(2, Math.max(0, tier - 1));
    for (let i = 1; i < rows; i++) {
      const ry = bayY + (bayH * i) / rows;
      ctx.fillRect(bx + 4, ry - 1, bayW - 8, 2);
    }

    // Translucent glass roof ribs & specular sheen
    ctx.strokeStyle = 'rgba(222,255,232,0.52)';
    ctx.lineWidth = 1.2;
    roundedRectPath(ctx, bx, bayY, bayW, bayH, bayW * 0.46);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,244,186,0.22)';
    ctx.fillRect(bx + bayW * 0.22, bayY + 6, bayW * 0.16, bayH - 12);
  }

  // Central nutrient conduit & glowing airlock hub
  ctx.fillStyle = '#33454e';
  ctx.fillRect(cx - 4, cy - half * 0.52, 8, half * 1.04);
  ctx.fillStyle = '#a8ffb8';
  ctx.beginPath();
  ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawArcology(ctx, vis, tier) {
  const { cx, cy, dw, dh } = vis;
  const r = Math.min(dw, dh) * 0.46;
  ctx.save();
  // Monumental octagonal base shadow
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.beginPath();
  ctx.arc(cx + 4, cy + 7, r + 5, 0, Math.PI * 2);
  ctx.fill();

  const drawOct = (rad) => {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  // Tier 1: Outer plaza & transit deck
  const deckGrad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
  deckGrad.addColorStop(0, '#586878');
  deckGrad.addColorStop(1, '#222c38');
  ctx.fillStyle = deckGrad;
  drawOct(r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244,210,136,0.58)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Four radial transit walkways
  ctx.strokeStyle = 'rgba(255,226,154,0.44)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.3, cy + Math.sin(a) * r * 0.3);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }

  // Tier 2: Ringed sky-garden park terrace
  const parkGrad = ctx.createRadialGradient(cx - r * 0.18, cy - r * 0.18, r * 0.08, cx, cy, r * 0.74);
  parkGrad.addColorStop(0, '#88e6a6');
  parkGrad.addColorStop(0.55, '#428e62');
  parkGrad.addColorStop(1, '#255246');
  ctx.fillStyle = parkGrad;
  drawOct(r * 0.74);
  ctx.fill();
  ctx.strokeStyle = 'rgba(218,246,232,0.5)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Tier 3: Illuminated residential tower ring
  const towerGrad = ctx.createRadialGradient(cx - r * 0.14, cy - r * 0.14, r * 0.05, cx, cy, r * 0.48);
  towerGrad.addColorStop(0, '#f4f8ff');
  towerGrad.addColorStop(0.5, '#a6c0d8');
  towerGrad.addColorStop(1, '#4c6278');
  ctx.fillStyle = towerGrad;
  drawOct(r * 0.48);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,224,142,0.82)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Upgraded orbital ring lights on L2+
  if (tier >= 2) {
    ctx.fillStyle = '#ffe59c';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Glowing golden-white apex spire
  ctx.fillStyle = '#fff5d4';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.30, -Math.PI * 0.8, -Math.PI * 0.3);
  ctx.stroke();
  ctx.restore();
}

const PROCEDURAL_FACILITIES = {
  habitat: drawHabitatDome,
  waterplant: drawWaterPlant,
  hydroponics: drawHydroponics,
  arcology: drawArcology,
};

// Soft botanical greenery beds around biospheres & across the colony as terraforming grows
function drawColonyGreenery(ctx, layout, v2, isWater) {
  if (!v2 || isWater) return;
  const tfStage = v2.tfStage || 0;
  const origWorld = v2.originalWorld || state.home?.world || 'Rocky';
  const lush = origWorld === 'Earthlike world' ? 1 : tfStage / 4;
  ctx.save();
  for (const area of layout) {
    const isBio = area.id === 'habitat' || area.id === 'hydroponics' || area.id === 'arcology';
    if (!isBio && lush < 0.25) continue;
    const cx = (area.x + area.w / 2) * TILE;
    const cy = (area.y + area.h / 2) * TILE;
    const rad = Math.max(area.w, area.h) * TILE * (isBio ? 0.62 + lush * 0.22 : 0.48 + lush * 0.16);
    const alpha = isBio ? (0.18 + lush * 0.20) : (lush * 0.16);
    const g = ctx.createRadialGradient(cx, cy, rad * 0.28, cx, cy, rad);
    g.addColorStop(0, 'rgba(68,148,86,' + alpha.toFixed(3) + ')');
    g.addColorStop(0.7, 'rgba(54,118,70,' + (alpha * 0.55).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(42,96,56,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Organic deterministic-random civilian housing clusters sprouting on free tiles inside the colony dome
function computeCivilianHousing(layout, v2) {
  if (!v2) return [];
  const plot = activePlot();
  const occupied = new Set();
  for (const a of layout) {
    for (let dx = 0; dx < a.w; dx++) {
      for (let dy = 0; dy < a.h; dy++) occupied.add((a.x + dx) + ',' + (a.y + dy));
    }
  }
  // Prefer open tiles close to Habitat / Dock / roads so neighborhoods feel naturally clustered
  const hab = layout.find(a => a.id === 'habitat') || layout.find(a => a.id === 'dock') || { x: plot.cols / 2, y: plot.rows / 2, w: 2, h: 2 };
  const hcx = hab.x + hab.w / 2, hcy = hab.y + hab.h / 2;
  const planetKey = (state.home?.planet || 'colony') + ':' + (v2.originalWorld || '');
  const free = [];
  for (let ty = 0; ty < plot.rows; ty++) {
    for (let tx = 0; tx < plot.cols; tx++) {
      if (occupied.has(tx + ',' + ty)) continue;
      const r = seeded(planetKey + ':civ:' + tx + ',' + ty);
      const dist = Math.hypot(tx + 0.5 - hcx, ty + 0.5 - hcy);
      free.push({
        tx, ty,
        score: dist * 0.65 + r() * 4.2,
        style: Math.floor(r() * 4),
        rot: Math.floor(r() * 4),
        ox: (r() - 0.5) * 6,
        oy: (r() - 0.5) * 6,
        seed: r(),
      });
    }
  }
  free.sort((a, b) => a.score - b.score);
  const pop = Math.floor(v2.population || 40);
  const tier = FrontierColony.tierForPop(pop).tier;
  const desired = Math.min(free.length, Math.max(4, Math.min(44, Math.floor(3 + Math.sqrt(pop) * 0.95))));
  return free.slice(0, desired).map(item => ({ ...item, tier }));
}

function drawCivilianHousing(ctx, layout, v2, isWater) {
  if (!v2) return;
  const clusters = computeCivilianHousing(layout, v2);
  if (!clusters.length) return;
  const openAir = !FrontierColony.needsPressureDomes(v2);
  const tfStage = v2.tfStage || 0;

  ctx.save();
  for (const c of clusters) {
    const cx = (c.tx + 0.5) * TILE + c.ox;
    const cy = (c.ty + 0.5) * TILE + c.oy;
    const x0 = c.tx * TILE + 7;
    const y0 = c.ty * TILE + 7;
    const span = TILE - 14;

    // Subtle residential lot foundation / garden courtyard
    ctx.fillStyle = isWater ? 'rgba(34,48,58,0.82)' : openAir ? 'rgba(54,88,62,0.34)' : 'rgba(32,38,48,0.52)';
    roundedRectPath(ctx, x0, y0, span, span, 7);
    ctx.fill();
    ctx.strokeStyle = isWater ? 'rgba(154,204,224,0.32)' : 'rgba(196,214,234,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Small park trees once terraforming progresses
    if (!isWater && (openAir || tfStage >= 2)) {
      ctx.fillStyle = 'rgba(84,174,104,0.72)';
      ctx.beginPath();
      ctx.arc(x0 + 9, y0 + 9, 4.2, 0, Math.PI * 2);
      ctx.arc(x0 + span - 9, y0 + span - 9, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(cx, cy);
    if (c.tier <= 1 || c.style === 0) {
      // Pioneer Hab-Pods (twin pressurized residential capsules with amber window slits)
      for (const [dx, dy] of [[-12, -8], [10, 9]]) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        roundedRectPath(ctx, dx - 10, dy - 6 + 2, 20, 14, 5);
        ctx.fill();
        ctx.fillStyle = '#5c6b7a';
        roundedRectPath(ctx, dx - 10, dy - 7, 20, 14, 5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(210,230,246,0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#ffd98a';
        ctx.fillRect(dx - 5, dy - 2, 4, 2.4);
        ctx.fillRect(dx + 2, dy - 2, 4, 2.4);
      }
      // Connecting walkway
      ctx.strokeStyle = 'rgba(182,198,214,0.45)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-4, -3); ctx.lineTo(4, 4); ctx.stroke();
    } else if (c.tier === 2 || c.style === 1) {
      // Settlement Courtyard Duplexes (3 neat gabled/modular quarters around a central plaza)
      const roofs = [[-14, -12, 14, 11], [3, -12, 13, 11], [-9, 4, 19, 11]];
      for (const [rx, ry, rw, rh] of roofs) {
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        roundedRectPath(ctx, rx + 2, ry + 3, rw, rh, 2.5);
        ctx.fill();
        ctx.fillStyle = '#68798a';
        roundedRectPath(ctx, rx, ry, rw, rh, 2.5);
        ctx.fill();
        ctx.fillStyle = '#475766';
        ctx.fillRect(rx + 2, ry + 2, rw - 4, rh * 0.42);
        ctx.fillStyle = '#ffe09c';
        ctx.fillRect(rx + 3, ry + rh - 3.5, 3, 2);
        ctx.fillRect(rx + rw - 6, ry + rh - 3.5, 3, 2);
      }
    } else if (c.tier === 3 || c.style === 2) {
      // Town Terraced Block (L-shaped mid-rise apartments + solar roof strip + courtyard)
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      roundedRectPath(ctx, -16, -15, 34, 14, 3);
      roundedRectPath(ctx, -16, -2, 14, 19, 3);
      ctx.fill();
      ctx.fillStyle = '#738598';
      roundedRectPath(ctx, -17, -17, 34, 13, 3);
      ctx.fill();
      roundedRectPath(ctx, -17, -4, 13, 19, 3);
      ctx.fill();
      ctx.fillStyle = '#2d5c84';
      ctx.fillRect(-13, -14, 24, 5);
      ctx.fillStyle = '#ffe29c';
      for (let i = 0; i < 4; i++) ctx.fillRect(-13 + i * 7, -6.5, 4, 1.8);
      // Courtyard micro-park
      ctx.fillStyle = 'rgba(92,188,118,0.68)';
      ctx.beginPath(); ctx.arc(6, 7, 6.5, 0, Math.PI * 2); ctx.fill();
    } else {
      // City / Metropolis High-Rise Residential Towers with rooftop sky-gardens & golden light grid
      ctx.fillStyle = 'rgba(0,0,0,0.44)';
      roundedRectPath(ctx, -15, -14, 32, 32, 6);
      ctx.fill();
      ctx.fillStyle = '#5c7086';
      roundedRectPath(ctx, -17, -17, 32, 32, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(244,212,138,0.58)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Upper stepped tower core
      ctx.fillStyle = '#8aa2ba';
      roundedRectPath(ctx, -11, -11, 20, 20, 4);
      ctx.fill();
      // Sky-garden center + glowing window bands
      ctx.fillStyle = '#5ec282';
      roundedRectPath(ctx, -6, -6, 10, 10, 3);
      ctx.fill();
      ctx.fillStyle = '#ffeaac';
      ctx.fillRect(-14, -14, 3, 3);
      ctx.fillRect(9, -14, 3, 3);
      ctx.fillRect(-14, 9, 3, 3);
      ctx.fillRect(9, 9, 3, 3);
    }
    ctx.restore();
  }
  ctx.restore();
}

// Visual level progression markers & architectural tiers (L1 -> L6) applied cleanly to EVERY building!
const LEVEL_LOOK_TITLES = [
  '',
  'L1 · Prefab Drop',
  'L2 · Reinforced Frame',
  'L3 · Conduit Array',
  'L4 · City Complex',
  'L5 · Hull plates Spire',
  'L6 · Metropolis Apex',
];

function drawBuildingLevelDetails(ctx, area, vis, tier, isWater) {
  if (tier <= 1) return;
  const { padX: x, padY: y, padW: w, padH: h, cx, cy } = vis;
  const pulse = 0.62 + 0.38 * Math.sin(yard.t * 2.4 + (area.x || 0) * 0.7);
  ctx.save();

  // Level 2+: Reinforced corner steel brackets & warm perimeter floodlights
  if (tier >= 2) {
    const bLen = Math.min(13, Math.min(w, h) * 0.14);
    ctx.strokeStyle = tier >= 5 ? 'rgba(248,214,126,0.82)' : tier >= 3 ? 'rgba(136,226,204,0.68)' : 'rgba(226,188,116,0.58)';
    ctx.lineWidth = tier >= 4 ? 2.2 : 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 2, y + bLen); ctx.lineTo(x + 2, y + 2); ctx.lineTo(x + bLen, y + 2);
    ctx.moveTo(x + w - bLen, y + 2); ctx.lineTo(x + w - 2, y + 2); ctx.lineTo(x + w - 2, y + bLen);
    ctx.moveTo(x + 2, y + h - bLen); ctx.lineTo(x + 2, y + h - 2); ctx.lineTo(x + bLen, y + h - 2);
    ctx.moveTo(x + w - bLen, y + h - 2); ctx.lineTo(x + w - 2, y + h - 2); ctx.lineTo(x + w - 2, y + h - bLen);
    ctx.stroke();

    // Auxiliary side equipment pod
    ctx.fillStyle = '#33404f';
    roundedRectPath(ctx, x + 5, cy - 8, 7, 16, 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,212,126,0.75)';
    ctx.fillRect(x + 7, cy - 4, 3, 8);
  }

  // Level 3+: Illuminated teal conduit strips along top/bottom deck & twin side condenser drums
  if (tier >= 3) {
    ctx.strokeStyle = tier >= 5 ? 'rgba(252,216,128,0.62)' : 'rgba(124,230,206,0.56)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.28, y + 3.5); ctx.lineTo(cx + w * 0.28, y + 3.5);
    ctx.moveTo(cx - w * 0.28, y + h - 3.5); ctx.lineTo(cx + w * 0.28, y + h - 3.5);
    ctx.stroke();

    // Right-flank dual cylindrical storage/condenser drums
    ctx.fillStyle = '#47596b';
    ctx.beginPath();
    ctx.arc(x + w - 8, cy - 6, 4, 0, Math.PI * 2);
    ctx.arc(x + w - 8, cy + 6, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(164,234,220,0.62)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Level 4+: Subtle warm architectural under-glow + twin deck expansion fins
  if (tier >= 4) {
    const glowR = Math.min(w, h) * 0.56;
    const g = ctx.createRadialGradient(cx, cy, glowR * 0.3, cx, cy, glowR);
    g.addColorStop(0, tier >= 6 ? 'rgba(255,222,136,0.16)' : 'rgba(130,228,204,0.13)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Level 5+: Pulsing corner energy beacons + golden-alloy structural ring
  if (tier >= 5) {
    ctx.fillStyle = tier >= 6
      ? 'rgba(255,232,148,' + pulse.toFixed(2) + ')'
      : 'rgba(142,240,212,' + pulse.toFixed(2) + ')';
    for (const [bx, by] of [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]]) {
      ctx.beginPath();
      ctx.arc(bx, by, tier >= 6 ? 3.2 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Level 6 (Metropolis Apex): Sovereign golden-teal double perimeter crown
  if (tier >= 6) {
    ctx.strokeStyle = 'rgba(255,224,136,0.72)';
    ctx.lineWidth = 1.6;
    roundedRectPath(ctx, x - 2, y - 2, w + 4, h + 4, 9);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(132,240,214,0.45)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 5]);
    roundedRectPath(ctx, x - 5, y - 5, w + 10, h + 10, 11);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

// Unified geodesic Colony Pressure Dome enclosing ALL active buildings on non-Earthlike worlds
function drawColonyDome(ctx, w, h, v2, rawWorld) {
  if (!v2) return;
  const cx = w / 2, cy = h / 2;
  const r = colonyDomeRadius(w, h);
  const needsDome = FrontierColony.needsPressureDomes(v2);
  const tfStage = v2.tfStage || 0;

  if (!needsDome) {
    // Stage 4 open-air world (non-Earthlike origin): show subtle retracted foundation promenade ring
    if (rawWorld !== 'Earthlike world') {
      ctx.save();
      ctx.strokeStyle = 'rgba(130,218,184,0.22)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(218,248,234,0.16)';
      ctx.lineWidth = 1;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(cx, cy, r - 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    return;
  }

  const strength = [1, 0.78, 0.54, 0.30][Math.min(3, tfStage)] ?? 0.3;
  const pulse = 0.55 + 0.45 * Math.sin(yard.t * 2.1);

  ctx.save();

  // 1. Subtle hostile-atmosphere contrast & drifting exterior dust/snow outside the dome
  const outerR = r * 2.6;
  const envColor = rawWorld === 'Ice world' ? [196, 224, 240]
    : rawWorld === 'Desert' || rawWorld === 'Iron world' ? [204, 152, 106]
    : rawWorld === 'Ammonia terrestrial world' ? [142, 198, 178]
    : rawWorld === 'Ocean world' ? [130, 192, 214]
    : [148, 144, 140];
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2, true);
  ctx.clip('evenodd');
  const veil = ctx.createRadialGradient(cx, cy, r, cx, cy, outerR);
  veil.addColorStop(0, rgbStr(envColor, 0.04 * strength));
  veil.addColorStop(0.55, rgbStr(envColor, 0.14 * strength));
  veil.addColorStop(1, rgbStr(envColor, 0.22 * strength));
  ctx.fillStyle = veil;
  ctx.fillRect(cx - outerR, cy - outerR, outerR * 2, outerR * 2);

  if (!reducedMotion()) {
    ctx.strokeStyle = rgbStr(envColor, 0.18 * strength);
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    const drift = yard.t * 28;
    for (let i = 0; i < 24; i++) {
      const sy = cy - r * 1.45 + ((i * 97 + drift * 0.35) % (r * 2.9));
      const sx = cx - r * 1.65 + ((i * 211 + drift * (0.8 + (i % 3) * 0.25)) % (r * 3.3));
      const len = 36 + (i % 4) * 18;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + len, sy + len * 0.18);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 2. Ground cast shadow & reinforced circular perimeter foundation collar
  ctx.strokeStyle = 'rgba(3,8,16,' + (0.42 * strength).toFixed(3) + ')';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(cx + 3, cy + 4, r + 2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#1b2430';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(104,132,162,0.62)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 6.5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(148,224,255,' + (0.44 * strength).toFixed(3) + ')';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 6, 0, Math.PI * 2);
  ctx.stroke();

  // 3. Crystal-clear glass canopy (transparent center so all buildings stay sharp, tinted spherical rim)
  const canopy = ctx.createRadialGradient(cx - r * 0.24, cy - r * 0.24, r * 0.12, cx, cy, r);
  canopy.addColorStop(0, 'rgba(218,246,255,' + (0.015 * strength).toFixed(3) + ')');
  canopy.addColorStop(0.62, 'rgba(156,222,250,' + (0.032 * strength).toFixed(3) + ')');
  canopy.addColorStop(0.86, 'rgba(136,210,245,' + (0.125 * strength).toFixed(3) + ')');
  canopy.addColorStop(0.96, 'rgba(164,228,255,' + (0.26 * strength).toFixed(3) + ')');
  canopy.addColorStop(1, 'rgba(204,242,255,' + (0.38 * strength).toFixed(3) + ')');
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 5, 0, Math.PI * 2);
  ctx.fill();

  // Geodesic perimeter meridian ribs (fade cleanly before entering the central 62% so artwork is unobstructed)
  const ribs = 16;
  ctx.lineWidth = 1.25;
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2;
    const x0 = cx + Math.cos(a) * (r * 0.64);
    const y0 = cy + Math.sin(a) * (r * 0.64);
    const x1 = cx + Math.cos(a) * (r - 5);
    const y1 = cy + Math.sin(a) * (r - 5);
    const rg = ctx.createLinearGradient(x0, y0, x1, y1);
    rg.addColorStop(0, 'rgba(196,238,255,0)');
    rg.addColorStop(1, 'rgba(196,238,255,' + (0.34 * strength).toFixed(3) + ')');
    ctx.strokeStyle = rg;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Outer geodesic tension ring
  ctx.strokeStyle = 'rgba(190,236,255,' + (0.20 * strength).toFixed(3) + ')';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
  ctx.stroke();

  // Curved glass specular highlight arc (upper-left sun reflection) + subtle opposite bounce rim
  ctx.strokeStyle = 'rgba(255,255,255,' + (0.40 * strength).toFixed(3) + ')';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.925, -Math.PI * 0.82, -Math.PI * 0.34);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(182,232,255,' + (0.22 * strength).toFixed(3) + ')';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.94, Math.PI * 0.16, Math.PI * 0.42);
  ctx.stroke();

  // 4. 12 perimeter structural pylons & 4 cardinal airlock bulkheads
  const lampCol = tfStage >= 3
    ? 'rgba(136,238,196,' + (0.55 + 0.4 * pulse).toFixed(2) + ')'
    : 'rgba(128,224,255,' + (0.52 + 0.4 * pulse).toFixed(2) + ')';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const cardinal = i % 3 === 0;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(a);
    if (cardinal) {
      // Cardinal airlock gatehouse
      ctx.fillStyle = '#253242';
      roundedRectPath(ctx, -11, -15, 22, 30, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(166,204,232,0.58)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#141c26';
      ctx.fillRect(-5, -9, 10, 18);
      ctx.fillStyle = lampCol;
      ctx.beginPath();
      ctx.arc(0, -11, 2.3, 0, Math.PI * 2);
      ctx.arc(0, 11, 2.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Anchor pylon buttress
      ctx.fillStyle = '#24303e';
      roundedRectPath(ctx, -7, -6, 14, 12, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(148,186,216,0.45)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.fillStyle = lampCol;
      ctx.beginPath();
      ctx.arc(0, 0, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

// Legacy no-op alias kept for compatibility with external callers/tests
function drawPressureDome(ctx, area, vis, tfStage) {
  return;
}

function drawFacility(ctx, area, isWater) {
  const tier = facilityLevel(area.id);
  const vis = facilityVisual(area, tier);
  const { cx, cy, dw, dh, sx, sy, padX, padY, padW, padH } = vis;
  const busy = facilityBusy(area.id);
  const building = busy === 'construction';
  const selected = yard.selected === area.id && !yard.mode;
  const hovered = yard.hover === area.id && !yard.mode;

  drawFacilityFoundation(ctx, area, vis, isWater);
  drawBuildingLevelDetails(ctx, area, vis, tier, isWater);

  // Subtle expanded apron bay markers for upgraded multi-bay Hangars (Lv 2-6)
  if (area.id === 'garage' && tier >= 2) {
    ctx.save();
    const bays = Math.min(5, tier);
    ctx.fillStyle = 'rgba(242,184,87,0.48)';
    for (let i = 0; i < bays; i++) {
      const oy = padY + padH - 12 - i * 11;
      ctx.fillRect(padX + 6, oy, 8, 3);
      ctx.fillRect(padX + padW - 14, oy, 8, 3);
    }
    ctx.restore();
  }

  // Draw the facility's top-down picture at true aspect ratio. Until it has loaded, a drawn structure stands in.
  const sprite = getFacilitySprite(area.id);
  const procedural = sprite ? null : PROCEDURAL_FACILITIES[area.id];
  const movingThis = yard.mode?.kind === 'move' && yard.mode.id === area.id;
  ctx.save();
  if (movingThis) ctx.globalAlpha = 0.34;
  else if (building && !tier) ctx.globalAlpha = 0.56;
  if (procedural) {
    procedural(ctx, vis, Math.max(1, tier));
  } else if (sprite) {
    ctx.shadowColor = 'rgba(0,0,0,0.48)';
    ctx.shadowBlur = 11;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 6;
    drawSpriteAspectFit(ctx, sprite, cx, sy + dh / 2, dw, dh);
    ctx.shadowColor = 'transparent';
  } else {
    drawProceduralFallback(ctx, area, vis);
  }
  ctx.restore();

  // Special live overlays per facility
  if (area.id === 'dock' && tier > 0) {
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
    const rad = Math.min(dw, dh) * (yardOwner ? 0.72 : 0.62);
    ctx.save();
    const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, rad);
    grad.addColorStop(0, 'rgba(135,195,255,0.02)');
    grad.addColorStop(0.75, 'rgba(135,195,255,' + glow.toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(170,225,255,0.38)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Clan megastructure architectural accents
  if (yardOwner && tier > 0) {
    if (area.id === 'shipyard') {
      ctx.save();
      ctx.strokeStyle = 'rgba(244,192,99,0.52)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(padX + 6, padY + 8); ctx.lineTo(padX + 6, padY + padH - 8);
      ctx.moveTo(padX + padW - 6, padY + 8); ctx.lineTo(padX + padW - 6, padY + padH - 8);
      ctx.stroke();
      ctx.restore();
    } else if (area.id === 'turrets') {
      const pulse = 0.45 + 0.45 * Math.sin(yard.t * 2.8);
      ctx.save();
      ctx.fillStyle = 'rgba(240,118,96,' + pulse.toFixed(2) + ')';
      for (const [bx, by] of [[padX + 6, padY + 6], [padX + padW - 6, padY + 6], [padX + 6, padY + padH - 6], [padX + padW - 6, padY + padH - 6]]) {
        ctx.beginPath(); ctx.arc(bx, by, 2.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    } else if (['rig', 'drill', 'atmos'].includes(area.id)) {
      const pulse = 0.4 + 0.45 * Math.sin(yard.t * 2.2 + area.x);
      ctx.save();
      ctx.fillStyle = area.id === 'atmos' ? 'rgba(126,232,210,' + pulse.toFixed(2) + ')' : 'rgba(244,194,96,' + pulse.toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(padX + padW - 8, padY + 8, 3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // Live Clan Capital Drydock hull assembly visual inside the Clan Shipyard slipway
  if (area.id === 'shipyard' && tier > 0 && yardOwner?.clan?.base?.drydock) {
    const dd = yardOwner.clan.base.drydock;
    const spec = FrontierClan.capitalSpec(dd.hull);
    const ddImg = spec ? getDrydockSprite(spec.art) : null;
    ctx.save();
    const maxDim = Math.min(dw, dh) * (spec?.sizeClass >= 5 ? 0.88 : 0.74);
    if (ddImg && ddImg.naturalWidth && ddImg.naturalHeight) {
      const sc = Math.min(maxDim / ddImg.naturalWidth, maxDim / ddImg.naturalHeight);
      const sw = ddImg.naturalWidth * sc, sh = ddImg.naturalHeight * sc;
      const hx = cx - sw / 2, hy = cy - sh / 2;
      if (dd.phase === 'funding') {
        const prog = FrontierClan.drydockProgress(dd).fundingPct;
        ctx.globalAlpha = 0.38 + prog * 0.34;
        ctx.drawImage(ddImg, hx, hy, sw, sh);
        ctx.globalAlpha = 0.55 + 0.25 * Math.sin(yard.t * 3.0);
        ctx.strokeStyle = '#6ce0ff';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 4]);
        roundedRectPath(ctx, hx - 4, hy - 4, sw + 8, sh + 8, 5);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const pct = clamp01((Date.now() - dd.startedAt) / Math.max(1, dd.endsAt - dd.startedAt));
        ctx.globalAlpha = 0.24;
        ctx.drawImage(ddImg, hx, hy, sw, sh);
        ctx.globalAlpha = 0.96;
        ctx.beginPath();
        ctx.rect(hx - 2, hy + sh * (1 - pct), sw + 4, sh * pct + 2);
        ctx.clip();
        ctx.drawImage(ddImg, hx, hy, sw, sh);
        if (!reducedMotion()) {
          const seamY = hy + sh * (1 - pct);
          const sparkX = hx + sw * (0.2 + 0.6 * ((yard.t * 0.7) % 1));
          ctx.fillStyle = '#ffe9a8';
          ctx.beginPath();
          ctx.arc(sparkX, seamY, 2.8 + Math.sin(yard.t * 28) * 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  // Tight visual bounding box (hugs scaled pad & any overhanging roof)
  const bx0 = Math.min(padX, sx) - 3;
  const by0 = Math.min(padY, sy) - 3;
  const bx1 = Math.max(padX + padW, sx + dw) + 3;
  const by1 = Math.max(padY + padH, sy + dh) + 3;
  const bw = bx1 - bx0, bht = by1 - by0;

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

  if (selected || hovered) {
    const col = selected ? '#f4c063' : 'rgba(235,242,255,0.78)';
    const arm = 11;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = selected ? 2.5 : 1.8;
    ctx.beginPath();
    ctx.moveTo(bx0, by0 + arm); ctx.lineTo(bx0, by0); ctx.lineTo(bx0 + arm, by0);
    ctx.moveTo(bx1 - arm, by0); ctx.lineTo(bx1, by0); ctx.lineTo(bx1, by0 + arm);
    ctx.moveTo(bx0, by1 - arm); ctx.lineTo(bx0, by1); ctx.lineTo(bx0 + arm, by1);
    ctx.moveTo(bx1 - arm, by1); ctx.lineTo(bx1, by1); ctx.lineTo(bx1, by1 - arm);
    ctx.stroke();
    ctx.restore();
  }

  const job = busy ? jobProgress(busy) : null;
  const maxTier = buildingMax(area.id);
  const canUpgradeNow = tier > 0 && tier < maxTier && !building && !facilityBuildQuote(area.id);
  const showFullLabel = selected || hovered || yard.showLabels || (building && !tier);

  ctx.save();
  if (showFullLabel) {
    const tag = buildingName(area.id) + (tier > 0 ? ' · ' + (area.id === 'trade' ? tier + 'B' : 'L' + tier) + (canUpgradeNow ? ' ▲' : '') : ' · Building');
    ctx.font = yardOwner ? '600 11.5px system-ui, -apple-system, sans-serif' : '600 11px system-ui, -apple-system, sans-serif';
    const tw = Math.ceil(ctx.measureText(tag).width) + 14;
    const bh = job ? 23 : 18;
    const tagX = cx - tw / 2;
    const tagY = Math.max(padY + padH, sy + dh) - bh + 4;

    ctx.fillStyle = selected ? 'rgba(18,24,34,0.94)' : 'rgba(10,14,22,0.88)';
    roundedRectPath(ctx, tagX, tagY, tw, bh, 4);
    ctx.fill();
    ctx.strokeStyle = selected ? 'rgba(244,192,99,0.88)' : canUpgradeNow ? 'rgba(244,192,99,0.52)' : 'rgba(255,255,255,0.20)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = selected ? '#ffe6b0' : '#eef3fa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(tag, cx, tagY + 3.5);

    if (job) {
      const barW = tw - 12, barX = tagX + 6, barY = tagY + 17;
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(barX, barY, barW, 3);
      ctx.fillStyle = building ? '#f2b857' : '#7ae2c5';
      ctx.fillRect(barX, barY, Math.max(2, barW * job.progress), 3);
    }
  } else {
    // Clean minimal corner level badge so roads & building silhouettes stay uncluttered
    const lvlText = (area.id === 'trade' ? tier + 'B' : 'L' + tier) + (canUpgradeNow ? ' ▲' : '');
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    const bwTag = Math.ceil(ctx.measureText(lvlText).width) + 10;
    const bhTag = 15;
    const bxTag = padX + padW - bwTag - 2;
    const byTag = padY + padH - bhTag - 2;

    ctx.fillStyle = canUpgradeNow ? 'rgba(28,22,12,0.88)' : 'rgba(10,14,22,0.78)';
    roundedRectPath(ctx, bxTag, byTag, bwTag, bhTag, 3.5);
    ctx.fill();
    ctx.strokeStyle = canUpgradeNow ? 'rgba(244,192,99,0.72)' : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = canUpgradeNow ? '#ffda8e' : '#d8e3f2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lvlText, bxTag + bwTag / 2, byTag + bhTag / 2 + 0.5);

    if (job) {
      const barW = Math.min(padW - 14, 72);
      const barX = cx - barW / 2;
      const barY = padY + padH + 2;
      ctx.fillStyle = 'rgba(8,12,20,0.82)';
      roundedRectPath(ctx, barX - 2, barY - 1, barW + 4, 6, 3);
      ctx.fill();
      ctx.fillStyle = building ? '#f2b857' : '#7ae2c5';
      ctx.fillRect(barX, barY + 0.5, Math.max(3, barW * job.progress), 3);
    }
  }
  ctx.restore();
}

function drawPlacementGhost(ctx, ghost, layout) {
  const vis = facilityVisual(ghost, facilityLevel(ghost.id) || 1);
  const { x, y, w, h, cx, cy, sy, dw, dh } = vis;
  const ok = !ghost.reason;

  ctx.save();
  ctx.fillStyle = ok ? 'rgba(92,222,175,0.22)' : 'rgba(255,104,92,0.26)';
  roundedRectPath(ctx, x + 2, y + 2, w - 4, h - 4, 8);
  ctx.fill();
  ctx.strokeStyle = ok ? '#72e8be' : '#ff7b6b';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  const sprite = getFacilitySprite(ghost.id);
  ctx.globalAlpha = 0.68;
  if (sprite) drawSpriteAspectFit(ctx, sprite, cx, sy + dh / 2, dw, dh);
  else PROCEDURAL_FACILITIES[ghost.id]?.(ctx, vis, facilityLevel(ghost.id) || 1);
  ctx.globalAlpha = 1;

  // Preview potential touching-partner synergy links when spot is valid
  if (ok) {
    const partners = isPersonalV2() ? FrontierColony.synergiesOf(ghost.id) : (logistics.synergies[ghost.id] || []);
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

function tickRovers(dt, v2) {
  const segs = yard.roadSegments || [];
  if (!segs.length) { yard.rovers = []; return; }
  const tier = v2 ? FrontierColony.tierForPop(Math.floor(v2.population || 0)).tier : 2;
  const targetCount = Math.min(9, Math.max(3, 2 + tier));
  while (yard.rovers.length < targetCount) {
    const idx = yard.rovers.length % segs.length;
    yard.rovers.push({
      seg: idx,
      t: (yard.rovers.length * 0.27) % 1,
      dir: yard.rovers.length % 2 === 0 ? 1 : -1,
      speed: 22 + (yard.rovers.length % 3) * 8,
    });
  }
  if (yard.rovers.length > targetCount) yard.rovers.length = targetCount;
  if (reducedMotion()) return;

  for (const r of yard.rovers) {
    if (r.seg >= segs.length) r.seg = r.seg % segs.length;
    const s = segs[r.seg];
    const len = Math.max(12, Math.hypot(s.x1 - s.x0, s.y1 - s.y0));
    r.t += (r.speed * dt * r.dir) / len;
    if (r.t >= 1 || r.t <= 0) {
      r.t = clamp01(r.t);
      // Hop onto a connected segment or reverse smoothly
      const endX = r.t >= 1 ? s.x1 : s.x0;
      const endY = r.t >= 1 ? s.y1 : s.y0;
      let nextIdx = -1, nextDir = 1, nextT = 0;
      for (let i = 0; i < segs.length; i++) {
        if (i === r.seg) continue;
        const cand = segs[i];
        if (Math.hypot(cand.x0 - endX, cand.y0 - endY) < 8) { nextIdx = i; nextDir = 1; nextT = 0.02; break; }
        if (Math.hypot(cand.x1 - endX, cand.y1 - endY) < 8) { nextIdx = i; nextDir = -1; nextT = 0.98; break; }
      }
      if (nextIdx >= 0) {
        r.seg = nextIdx; r.dir = nextDir; r.t = nextT;
      } else {
        r.dir *= -1;
      }
    }
  }
}

function drawRovers(ctx) {
  const segs = yard.roadSegments || [];
  if (!segs.length || !yard.rovers.length) return;
  ctx.save();
  for (const r of yard.rovers) {
    const s = segs[r.seg];
    if (!s) continue;
    const x = lerp(s.x0, s.x1, r.t);
    const y = lerp(s.y0, s.y1, r.t);
    const ang = Math.atan2((s.y1 - s.y0) * r.dir, (s.x1 - s.x0) * r.dir);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    // Tiny headlight beam
    ctx.fillStyle = 'rgba(255,232,168,0.22)';
    ctx.beginPath();
    ctx.moveTo(4, -1.5);
    ctx.lineTo(13, -4);
    ctx.lineTo(13, 4);
    ctx.lineTo(4, 1.5);
    ctx.closePath();
    ctx.fill();
    // Rover chassis
    ctx.fillStyle = '#e8c47a';
    roundedRectPath(ctx, -4.5, -2.5, 9, 5, 1.4);
    ctx.fill();
    ctx.fillStyle = '#1b2430';
    ctx.fillRect(-1.5, -1.8, 3.2, 3.6);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(3.2, -1.8, 1.3, 1.1);
    ctx.fillRect(3.2, 0.7, 1.3, 1.1);
    ctx.restore();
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
  const v2 = isPersonalV2() ? colonyV2() : null;
  const site = activeLandingSite(home);
  const layout = activeLayout();
  const cam = yard.camera;
  const rawWorld = v2 ? (v2.originalWorld || home.world) : home.world;

  preloadFacilitySprites();
  tickParticles(dt, layout);

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1. Seamless feathered planet surface + survey boundary + locked outer rings (leaves ctx translated/scaled in scene coords)
  const metrics = drawPlotGround(ctx, cw, ch, cam, home, site);

  // 2. Industrial ground development (ferro-concrete aprons, tarmac roads, steel offshore causeways)
  const effectiveWater = site.water && !(v2 && rawWorld === 'Ocean world' && (v2.tfStage || 0) >= 2);
  drawIndustrialGround(ctx, layout, effectiveWater);
  if (v2) drawColonyGreenery(ctx, layout, v2, effectiveWater);
  if (v2) drawCivilianHousing(ctx, layout, v2, effectiveWater);

  // 3. Touching-partner conduits & catwalks + automated utility rovers on the road grid
  drawSynergyLinks(ctx, layout, effectiveWater);
  tickRovers(dt, v2);
  drawRovers(ctx);

  // 4. Outpost facilities (top-down WebP sprites + bespoke procedural structures, sorted top-to-bottom)
  const orderedLayout = [...layout].sort((a, b) => (a.y + a.h) - (b.y + b.h) || a.x - b.x);
  for (const area of orderedLayout) drawFacility(ctx, area, effectiveWater);

  // 5. Particles (steam / construction sparks)
  drawParticles(ctx);

  // 6. Unified geodesic Colony Pressure Dome enclosing ALL buildings on non-Earthlike worlds
  if (v2) drawColonyDome(ctx, metrics.w, metrics.h, v2, rawWorld);

  // 7. Placement ghost preview
  const ghost = placementState();
  if (ghost) drawPlacementGhost(ctx, ghost, layout);

  // 8. Keyboard focus cursor
  if (yard.focusRing && yard.cursor && !yard.mode) {
    ctx.strokeStyle = '#8ec5ff';
    ctx.lineWidth = 2;
    ctx.strokeRect(yard.cursor.x * TILE + 2, yard.cursor.y * TILE + 2, TILE - 4, TILE - 4);
  }

  ctx.restore();

  // Subtle corner HUD telemetry overlay inside canvas (coordinates, terrain & dome/open-air state)
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const domeNote = v2 ? (FrontierColony.needsPressureDomes(v2) ? ' · Colony dome sealed' : ' · Open breathable air') : '';
  const coordLabel = formatSiteCoords(site) + (site.terrain ? ' · ' + site.terrain : '') + domeNote;
  ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  const lw = Math.ceil(ctx.measureText(coordLabel).width) + 18;
  ctx.fillStyle = 'rgba(8,12,20,0.78)';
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
    let command;
    const prefix = yardOwner ? 'clan-' : '';
    if (isPersonalV2()) {
      command = kind === 'build'
        ? { type: prefix + 'base-v2-build', target: id, x: yard.mode.x, y: yard.mode.y }
        : { type: prefix + 'base-v2-place', target: id, x: yard.mode.x, y: yard.mode.y };
    } else {
      command = kind === 'build'
        ? { type: prefix + 'base-build', target: id, x: yard.mode.x, y: yard.mode.y }
        : { type: prefix + 'base-place', target: id, x: yard.mode.x, y: yard.mode.y };
    }
    queueMicrotask(() => change(command));
    return;
  }
  const plot = activePlot();
  yard.selected = facility || yard.selected;
  const openTile = !facility && tile.x >= 0 && tile.y >= 0 && tile.x < plot.cols && tile.y < plot.rows &&
    !activeLayout().some(a => tile.x >= a.x && tile.x < a.x + a.w && tile.y >= a.y && tile.y < a.y + a.h);
  const hasV2Blueprints = !isPersonalV2() || FrontierColony.expansionIds(state).some(id => !FrontierColony.isBuilt(state, id));
  yard.menu = openTile && hasV2Blueprints;
  yard.goals = false;
  if (facility) {
    yard.menu = false;
    yard.previewLevel = null;
  }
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
      const plot = activePlot();
      yard.cursor = { x: clamp(yard.cursor.x + move[0], 0, plot.cols - 1), y: clamp(yard.cursor.y + move[1], 0, plot.rows - 1) };
      const over = activeLayout().find(a => yard.cursor.x >= a.x && yard.cursor.x < a.x + a.w && yard.cursor.y >= a.y && yard.cursor.y < a.y + a.h);
      yard.hover = over?.id || null;
      setYardNote(over ? buildingName(over.id) : 'Open ground · row ' + (yard.cursor.y + 1) + ', column ' + (yard.cursor.x + 1));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const over = activeLayout().find(a => yard.cursor.x >= a.x && yard.cursor.x < a.x + a.w && yard.cursor.y >= a.y && yard.cursor.y < a.y + a.h);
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
      if (mode === 'base-found' && typeof homeFlight === 'function') homeFlight({ type: mode, target, site: sitePayload });
      else await change({ type: mode, target, site: sitePayload });
    }
  });
}

function openLandingSitePicker({ mode = 'base-found', planetName, worldType, currentSite = null }) {
  const dialog = $('landing-site-dialog');
  if (!dialog) {
    if (mode === 'base-found' && typeof homeFlight === 'function') homeFlight({ type: mode, target: planetName });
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
    const system = mode === 'clan-base-colonize' ? state.clan?.base?.system
      : mode === 'base-site' || mode === 'base-v2-colonize' ? state.home?.system : state.location;
    const heading = {
      'base-site': 'Select Landing Site',
      'clan-base-found': 'Charter Clan Base',
      'clan-base-colonize': 'Colonize Clan World',
      'base-v2-colonize': 'Colonize World',
    }[mode] || 'Found Homebase';
    title.textContent = heading + ' · ' + orbitalName(system ?? state.location, planetName);
  }
  if (subtitle) {
    subtitle.textContent = mode === 'base-site'
      ? 'Click or drag anywhere on the planet to relocate your colony surface coordinates.'
      : 'Drops all 12 Level-1 colony prefabs on a 12×9 plot with ~40 colonists' +
        (sitePicker.worldType !== 'Earthlike world' ? ' under pressure domes.' : ' in open air.');
  }
  if (confirmBtn) {
    confirmBtn.textContent = mode === 'base-site'
      ? 'Update Landing Site'
      : mode === 'clan-base-found'
        ? 'Land & Charter Clan Base'
        : mode === 'clan-base-colonize'
          ? 'Drop Clan Colony Ship'
          : mode === 'base-v2-colonize'
            ? 'Drop Colony Ship'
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
  // The clan view reads the clan colony through the proxy state, like the other yard functions.
  if (!yardOwner && baseView === 'clan') return withYardState(updateYardMeters);
  for (const row of document.querySelectorAll('[data-yard-lane]')) {
    const lane = row.dataset.yardLane;
    const bar = row.querySelector('progress');
    if (lane === 'terraform' && isPersonalV2()) {
      const v2 = colonyV2();
      if (v2?.tfJob && bar) {
        const span = Math.max(1, v2.tfJob.endsAt - v2.tfJob.startedAt);
        bar.value = clamp01((Date.now() - v2.tfJob.startedAt) / span);
      }
      continue;
    }
    const info = jobProgress(lane);
    if (info && bar) bar.value = info.progress;
  }
  if (isPersonalV2()) {
    const v2 = colonyV2();
    if (v2) {
      FrontierColony.advance(state, Date.now());
      const popEl = document.querySelector('[data-colony-pop]');
      if (popEl) {
        const cap = FrontierColony.effectivePopCap(state);
        popEl.textContent = Math.floor(v2.population || 0).toLocaleString();
        const capEl = document.querySelector('[data-colony-cap]');
        if (capEl) capEl.textContent = '/ ' + cap.toLocaleString();
      }
    }
  }
}

const HANGAR_MAX_LEVEL = 6;
const hangarCapacity = (s = state) => {
  const tier = isPersonalV2() && s === state ? FrontierColony.levelOf(s, 'garage') : logistics.level(s, 'garage');
  return tier ? 4 + tier * 4 : 1;
};

// Dedicated Clan Base module titles & concise operational descriptions
const clanBuildingMeta = {
  dock:     { name: 'Clan Command Dock', info: 'Free clan refueling, hull repair, and direct cargo unloading to the shared treasury.' },
  garage:   { name: 'Clan Fleet Hangar', info: 'Berths capital and escort vessels for the clan. Each level adds +2 Clan Fleet berths (up to 12).' },
  shipyard: { name: 'Capital Shipyard', info: 'Constructs collaborative capital hulls (L2 Vanguard & Bulk Hauler · L3 Bastion, capital ships & carriers).' },
  factory:  { name: 'Fleet Foundry', info: 'Manufactures Ship Components for capital drydock hulls and Defense Drones for base security.' },
  depot:    { name: 'Clan Vault & Depot', info: 'Shared storehouse for crafted Ship Components and Defense Drones.' },
  power:    { name: 'Fusion Power Grid', info: 'Supplies heavy reactor capacity (+5 grid power per level) for clan megastructures.' },
  refinery: { name: 'Orbital Ore Smelter', info: 'Smelt ore for drydock construction and colony expansion in Industry.' },
  lab:      { name: 'Exo-Research Lab', info: 'Refines exotic samples and supports deep-space science operations.' },
  scanner:  { name: 'Deep-Space Array', info: 'Long-range telemetry dish scanning for rare deep-rim signatures.' },
  turrets:  { name: 'Orbital Defense Grid', info: 'Heavy AA & railgun bastion batteries. Adds +10 base defense per level against raids.' },
  shield:   { name: 'Planetary Shield', info: 'Adds +5 base defense per level and protects active construction & drydock jobs during raids.' },
  rig:      { name: 'Surface Mining Rig', info: 'Automated planetary strip-miner extracting Hull plates and Optical glass directly into the Clan Treasury.' },
  drill:    { name: 'Crustal Deep Drill', info: 'Deep-bore planetary rig extracting Optical glass and trace Flux coils every hour.' },
  atmos:    { name: 'Atmosphere Processor', info: 'Harvests Optical glass & Exotic gases and enables 3-stage Planetary Terraforming.' },
};
const CLAN_HIDDEN_BLUEPRINTS = new Set(['trade', 'beacon']);

const buildingName = id => {
  if (yardOwner && clanBuildingMeta[id]) return clanBuildingMeta[id].name;
  if (typeof FrontierColony !== 'undefined' && FrontierColony.EXTRA_BUILDINGS[id]) {
    return FrontierColony.EXTRA_BUILDINGS[id].name;
  }
  return id === 'garage' ? 'Hangar' : (logistics.buildings[id]?.name || id);
};
const buildingMax = id => {
  if (isPersonalV2()) return 6;
  return id === 'garage' ? 4 : (logistics.buildings[id]?.max || 1);
};
const buildingInfo = id => {
  if (yardOwner && clanBuildingMeta[id]) return clanBuildingMeta[id].info;
  if (typeof FrontierColony !== 'undefined' && FrontierColony.EXTRA_BUILDINGS[id]) {
    return FrontierColony.EXTRA_BUILDINGS[id].info;
  }
  return id === 'garage'
    ? 'Stores personal and trade ships. Level 1 holds 8 ships; each upgrade adds +4 hangar bays.'
    : (logistics.buildings[id]?.info || '');
};

function facilityBuildQuote(id) {
  if (isPersonalV2()) {
    if (yardOwner && !clanCan('build')) return 'Your clan role cannot build or upgrade facilities.';
    const raw = FrontierColony.levelOf(state, id) <= 0
      ? FrontierColony.buildQuote(state, id)
      : FrontierColony.upgradeQuote(state, id);
    return yardOwner && raw ? raw.replace(/homebase stock/gi, 'clan treasury') : raw;
  }
  if (id === 'garage' && logistics.level(state, 'garage') >= 1) {
    const err = logistics.remoteError(state);
    if (err) return err;
    if (state.home.jobs.construction) return 'Construction queue is busy.';
    if (logistics.level(state, 'garage') >= 4) return 'Already at maximum level.';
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
  if (hull.drydock) return 'Laid down at a clan Capital Drydock.';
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
  // Grouped by maker, smallest first.
  const makers = [...new Set(logistics.hulls.filter(Boolean).map(hull => hull.faction))];
  const order = [...logistics.hulls.keys()].filter(i => logistics.hulls[i]).sort((a, b) => {
    const [x, y] = [logistics.hulls[a], logistics.hulls[b]];
    return makers.indexOf(x.faction) - makers.indexOf(y.faction) || x.sizeClass - y.sizeClass || a - b;
  });
  return order.map(index => {
    const hull = logistics.hulls[index];
    if (hull.drydock) return '';
    const reason = shipyardHullQuote(index);
    const fees = typeof FrontierPorts !== 'undefined' ? FrontierPorts.shipyardFees(state, index) : { total: 0, license: 0, labor: 0 };
    const costText = F.debugMode(state)
      ? 'No materials'
      : materials(hull.cost) + ' · ' + hull.parts + ' ship ' + (hull.parts === 1 ? 'component' : 'components') +
        (fees.total ? ' · ' + fees.total + ' Mr.' + (fees.license ? ' (incl. license)' : '') : '');
    const mounts = [hull.hardpoints && hull.hardpoints + (hull.hardpoints === 1 ? ' turret' : ' turrets'),
      hull.largeHardpoints && hull.largeHardpoints + ' forward' + (hull.miningHardpoints ? ' (mining)' : '')].filter(Boolean).join(' · ');
    return '<div class="base-row hull-row"><img class="hull-thumb" src="' + hullSprite(hull.id) + '" alt="" loading="lazy"><div><strong>' + hull.name + '</strong><small class="hull-class">' + hull.className + ' · ' + hull.maker + '</small><p>' +
      hull.role + ' · Shipyard L' + hull.shipyardLevelReq + ' · ' + hull.hull + ' hull · ' + hull.cells + ' cells · ' + hull.inventorySlots + ' inventory slots' +
      '</p><p>' + (mounts || 'No mounts') + ' · ' + (FrontierCrew.stockStaffing(index).required-1) + ' crew included · ' + (hull.crew.max-hull.crew.required) + ' optional' + (hull.stealth ? ' · Stealth hull' : '') +
      '</p><p>' + costText + ' · ' + durationText(logistics.jobDuration(state, 'shipyard', hull.time)) + '</p>' +
      reasonText(reason) + '</div>' +
      button('Build', 'base-hull', String(index), reason, 'data-tier="' + index + '"') + '</div>';
  }).filter(Boolean).join('');
}

function jobLabel(lane) {
  if (lane === 'shipyard' && yardOwner?.clan?.base?.drydock) {
    const dd = yardOwner.clan.base.drydock;
    return (dd.phase === 'building' ? 'Assembling ' : 'Funding ') + escClan(dd.name);
  }
  const job = state.home.jobs[lane];
  if (!job) return '';
  if (lane === 'construction') return buildingName(job.id) + (job.level > 1 ? ' → level ' + job.level : '');
  if (job.recipe === 'hull') return logistics.hulls[job.index].name + ' hull';
  return logistics.recipes[job.recipe].name;
}

function linksSummary(id) {
  const useV2 = isPersonalV2();
  const rawPartners = useV2 ? FrontierColony.synergiesOf(id) : (logistics.synergies[id] || []);
  const partners = rawPartners.filter(other => !yardOwner || !CLAN_HIDDEN_BLUEPRINTS.has(other));
  if (!partners.length) return '';
  const linked = useV2 ? FrontierColony.linksOf(state, id) : logistics.links(state, id);
  const lane = Object.values(logistics.recipes).some(r => r.lane === id) || id === 'shipyard';
  const extractor = useV2 ? ['rig', 'drill'].includes(id) : ['rig', 'drill', 'atmos'].includes(id);
  const bonus = Math.round(logistics.linkBonus * Math.min(logistics.maxLinks, linked.length) * 100);
  const hint = lane
    ? 'Touching partners cut job time by ' + Math.round(logistics.linkBonus * 100) + '% each.'
    : extractor
      ? 'Touching partners boost hourly extraction yield by +10% each.'
      : id === 'trade'
        ? 'Touching the dock raises route throughput by 10%.'
        : 'Place edge to edge to connect colony conduits.';
  return '<div class="yard-links"><h4>Synergy links</h4><p class="subtle">' + hint + '</p><ul>' +
    partners.map(other => '<li class="' + (linked.includes(other) ? 'linked' : '') + '">' + (linked.includes(other) ? '● ' : '○ ') + buildingName(other) +
      (facilityLevel(other) ? '' : ' <small>not built</small>') + '</li>').join('') + '</ul>' +
    (lane && bonus ? '<p class="trade-rate">−' + bonus + '% job time</p>' : '') +
    (extractor && linked.length ? '<p class="trade-rate">+' + (linked.length * 10) + '% extraction yield</p>' : '') + '</div>';
}

function itemRows(filter) {
  const output = state.home.factoryStock || {}, stock = state.home.stock;
  return Object.entries(logistics.items).filter(([id]) => id !== 'parcel' && (id !== 'drone' || state.home.clanId)).filter(([id]) => filter(id, output[id] || 0, stock[id] || 0)).map(([id, name]) =>
    '<div class="base-row"><div><strong>' + name + '</strong><p>' + (output[id] || 0) + ' at factory · ' + (stock[id] || 0) + ' in depot · stacks of 32</p></div><div class="actions">' +
    button('Load aboard', 'base-load', id, logistics.dockError(state) || (!logistics.availableItem(state, id) ? 'None available.' :
      !logistics.roomFor(state,'i'+id) ? 'Insufficient cargo space.' : '')) +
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

const buildingTiming = id => {
  if (F.debugMode(state)) return 'Instant';
  if (isPersonalV2()) return durationText(FrontierColony.upgradeTime(state, id));
  return durationText(logistics.constructionTime(state, id));
};

function facilityThumb(id, sm = false) {
  return '<img class="yard-thumb' + (sm ? ' yard-thumb-sm' : '') + '" src="outpost/facility-' + id + '.webp" alt="" onerror="this.style.display=\'none\'">';
}

function facilityPanel(id) {
  const v2 = isPersonalV2() ? colonyV2() : null;
  const spec = facilitySpec(id) || { name: id, max: 1, power: 0 };
  const tier = facilityLevel(id), home = state.home;
  const maxTier = buildingMax(id);
  const tierInfo = v2 ? FrontierColony.tierForPop(Math.floor(v2.population || 0)) : null;
  const tierCap = tierInfo ? Math.min(maxTier, tierInfo.maxLevel) : maxTier;
  const construction = home.jobs.construction;
  const building = construction?.id === id;
  const issue = facilityBuildQuote(id);
  const [fw, fh] = facilityFootprint(id);
  let body = '';
  const tfTabAction = yardOwner ? 'clan-tab' : 'base-tab';
  if (!tier) body = '<p class="subtle">Under construction — opens automatically on completion.</p>';
  else if (['habitat', 'waterplant', 'hydroponics', 'arcology'].includes(id) && v2) {
    const housing = FrontierColony.housingCapacity(state);
    const habCap = FrontierColony.habitabilityCap(v2);
    const rate = FrontierColony.growthRatePerMin(state);
    const cappedByHab = housing >= habCap && Math.floor(v2.population || 0) >= habCap;
    const ownHousing = Array.isArray(spec.housingTable) ? (spec.housingTable[Math.min(6, tier)] || 0) : null;
    const ownGrowth = spec.growthPerLvl ? Number((FrontierColony.growthPerLevel(state, id) * tier).toFixed(1)) : null;
    body = '<div class="colony-hab-readout">' +
      '<div><span>' + (ownHousing != null ? 'This facility' : 'Housing capacity') + '</span><strong>' +
      (ownHousing != null ? '+' + ownHousing.toLocaleString() + ' housing' : housing.toLocaleString() + ' colonists') + '</strong></div>' +
      '<div><span>' + (ownGrowth != null ? 'Growth boost' : 'Habitability ceiling') + '</span><strong>' +
      (ownGrowth != null ? '+' + ownGrowth + '/min' : habCap.toLocaleString() + ' colonists') + '</strong></div>' +
      '<div><span>Colony growth</span><strong>' + (rate > 0 ? '+' + rate.toFixed(1) + '/min' : 'At cap') + '</strong></div>' +
      '</div>' +
      (cappedByHab
        ? '<p class="detail-note">Population reached the planet\'s habitability ceiling (' + habCap.toLocaleString() + '). Start the next Terraforming stage or build a Climate Stabilizer to raise it.</p><div class="actions">' + button('Open Terraforming', tfTabAction, 'terraforming', '', 'class="primary"') + '</div>'
        : '<p class="subtle">Total colony housing: <strong>' + housing.toLocaleString() + '</strong> · Habitability ceiling: <strong>' + habCap.toLocaleString() + '</strong>.</p>');
  } else if (id === 'solar' && v2) {
    const grid = FrontierColony.gridStats(state);
    body = '<div class="colony-hab-readout">' +
      '<div><span>Array output</span><strong>+' + Math.round(tier * FrontierColony.powerPerLevel(state, id)) + ' grid</strong></div>' +
      '<div><span>Grid load</span><strong>' + grid.draw + ' / ' + grid.supply + '</strong></div>' +
      '<div><span>Power draw</span><strong>0</strong></div>' +
      '</div>';
  } else if (id === 'atmos' && v2) {
    const mods = FrontierColony.terraformModifiers(state);
    const ownHousing = spec.housingTable ? (spec.housingTable[Math.min(6, tier)] || 0) : 0;
    body = '<div class="colony-hab-readout">' +
      '<div><span>Air housing</span><strong>+' + ownHousing.toLocaleString() + ' pop</strong></div>' +
      '<div><span>Terraform timer</span><strong>−' + Math.round(mods.speedDiscount * 100) + '%</strong></div>' +
      '<div><span>Terraform cost</span><strong>−' + Math.round(mods.costDiscount * 100) + '%</strong></div>' +
      '</div><div class="actions">' + button('Open Terraforming', tfTabAction, 'terraforming', '', 'class="primary"') + '</div>';
  } else if ((id === 'rig' || id === 'drill') && v2) {
    const rate = FrontierColony.facilityExtractionRate(state, id);
    const out = rate.map((n, i) => n > 0 ? '+' + n + ' ' + F.resources[i].toLowerCase() + '/h' : '').filter(Boolean).join(' · ');
    const tfPct = Math.round((v2.tfStage || 0) * 25);
    const linkPct = FrontierColony.linksOf(state, id).length * 10;
    body = '<p class="trade-rate">' + (out || 'Idle') + (id === 'drill' ? ' · +' + Math.round(tier * FrontierColony.powerPerLevel(state, id)) + ' grid power' : '') + '</p>' +
      '<p class="subtle">Passive planetary yield delivered straight into ' + (yardOwner ? 'clan treasury' : 'colony stock') +
      (tfPct ? ' · +' + tfPct + '% terraforming bonus' : '') +
      (linkPct ? ' · +' + linkPct + '% synergy links' : '') +
      (id === 'drill' ? ' · −' + Math.round(tier * 6) + '% terraforming time' : '') + '.</p>';
  } else if (id === 'shield' && v2) {
    const bonus = FrontierColony.shieldHabitabilityBonus(v2);
    const habCap = FrontierColony.habitabilityCap(v2);
    body = '<div class="colony-hab-readout">' +
      '<div><span>Ceiling boost</span><strong>+' + bonus + ' pop</strong></div>' +
      '<div><span>' + (yardOwner ? 'Raid shield' : 'Total ceiling') + '</span><strong>' + (yardOwner ? '+' + (tier * 5) + ' rating' : habCap.toLocaleString() + ' pop') + '</strong></div>' +
      '<div><span>Growth boost</span><strong>+' + (tier * (spec.growthPerLvl || 3)) + '/min</strong></div>' +
      '</div><div class="actions">' + button('Open Terraforming', tfTabAction, 'terraforming') +
      (yardOwner ? button('Open Defense', 'clan-tab', 'defense') : '') + '</div>';
  } else if (id === 'dock') {
    const docked = logistics.docked(state);
    body = '<p class="subtle">' + (docked ? 'Active vessel berthed on the pad.' : yardOwner ? 'Land here for free fuel, repairs, and direct treasury unloading.' : 'Land here to refuel, refit, repair, and move cargo.') + '</p>' +
      (!yardOwner ? '<div class="actions">' + homeSystemNameButton(home.system) +
        (docked ? button('Load probe optical glass', 'base-probe-supply', '', state.resources[1] ? logistics.cargoError(state, [0, 1, 0]) : 'No optical glass in storage.') : '') +
        '</div>' : '');
  } else if (id === 'factory') {
    body = '<h4>Production</h4>' + (progressBar('factory', jobLabel('factory')) || '<p class="subtle">Line idle.</p>') + recipeRows('factory') +
      '<h4>Output · ' + logistics.factoryUsed(state) + '/' + (logistics.factoryCapacity?.(state) ?? logistics.factorySlots) + ' slots</h4>' + (itemRows((item, out) => out > 0) || '<p class="subtle">No finished items waiting.</p>');
  } else if (id === 'depot') {
    body = '<h4>Stored parts</h4>' + (itemRows((item, out, stock) => stock > 0) || '<p class="subtle">Vault is empty.</p>');
  } else if (['refinery', 'lab', 'scanner'].includes(id)) {
    body = '<h4>Production</h4>' + (progressBar(id, jobLabel(id)) || '<p class="subtle">Line idle.</p>') + recipeRows(id) +
      (id === 'scanner' && home.research.length ? '<h4>Discoveries</h4><ul class="log">' + home.research.slice(-5).map(t => '<li>' + t + '</li>').join('') + '</ul>' : '');
  } else if (id === 'shipyard') {
    if (yardOwner) {
      const dd = yardOwner.clan.base.drydock;
      const ddSummary = dd
        ? (dd.phase === 'building'
          ? '<div class="yard-progress"><span>Assembling ' + escClan(dd.name) + '</span><progress max="1" value="' +
            clamp01((Date.now() - dd.startedAt) / Math.max(1, dd.endsAt - dd.startedAt)).toFixed(3) + '"></progress><strong data-base-clock="' + dd.endsAt + '">' + baseTime(dd.endsAt - Date.now()) + '</strong></div>'
          : '<p class="trade-rate">Funding keel · ' + escClan(dd.name) + ' (' + Math.round(FrontierClan.drydockProgress(dd).fundingPct * 100) + '%)</p>')
        : '<p class="subtle">Slipway clear · ready for a keel: Vanguard and Bulk Hauler up to capital ships and carriers.</p>';
      body = ddSummary + '<div class="actions">' + button('Open Capital Drydock', 'clan-tab', 'drydock', '', 'class="primary"') + '</div>';
    } else {
      body = (progressBar('shipyard', jobLabel('shipyard')) || '<p class="subtle">Slipway clear.</p>') +
        '<h4>Build hulls</h4>' + shipyardOrderRows() + '<div class="actions">' + button('Open hangar & shipyard', 'base-tab', 'fleet') + '</div>';
    }
  } else if (id === 'garage') {
    if (yardOwner) {
      const cBase = yardOwner.clan.base;
      body = '<p class="trade-rate">' + FrontierClan.fleetUsed(cBase) + ' / ' + FrontierClan.fleetCapacity(cBase) + ' Clan Fleet berths in use</p>' +
        '<div class="actions">' + button('Open Clan Fleet', 'clan-tab', 'drydock') + '</div>';
    } else {
      body = '<p>' + home.ships.length + ' / ' + hangarCapacity(state) + ' ships in the hangar.</p><div class="actions">' + button('Open hangar', 'base-tab', 'fleet') + '</div>';
    }
  } else if (id === 'turrets' && yardOwner) {
    body = '<p class="trade-rate">+' + (tier * 10) + ' active defense grid rating</p>' +
      '<div class="actions">' + button('Open Defense', 'clan-tab', 'defense') + '</div>';
  } else if (id === 'trade') {
    body = '<p>' + home.routes.length + ' / ' + tier + ' berths in use.</p>' + (yardOwner ? '' : '<div class="actions">' + button('Manage routes', 'base-tab', 'routes') + '</div>');
  } else if (id === 'beacon') {
    body = '<p class="trade-rate">' + logistics.beaconRange(state) + ' ly trading range</p>' + (yardOwner ? '' : '<div class="actions">' + button('Open beacon market', 'base-tab', 'market') + '</div>');
  } else if (id === 'power') {
    const grid = v2 ? FrontierColony.gridStats(state) : logistics.grid(state);
    body = '<p class="trade-rate">' + grid.draw + ' / ' + grid.supply + ' grid power in use</p>';
  }

  const nextCost = v2 ? FrontierColony.upgradeCost(state, id) : logistics.buildCost(state, id);
  const upgradeAction = v2 ? (yardOwner ? 'clan-base-v2-upgrade' : 'base-v2-upgrade') : 'base-build';
  const deltaText = tier && tier < maxTier ? upgradeDeltaSummary(id, tier, v2) : '';
  const upgradeLabel = tier
    ? (id === 'trade' ? 'Add berth (L' + (tier + 1) + ')'
      : 'Upgrade to L' + (tier + 1))
    : 'Build';
  const upgrade = tier < maxTier && !building ? '<div class="yard-upgrade">' +
    (deltaText ? '<p class="yard-delta-line"><span>L' + tier + ' → L' + (tier + 1) + '</span><strong>' + deltaText + '</strong></p>' : '') +
    '<p class="detail-note">' + upgradeLabel + ' · ' +
    (F.debugMode(state) ? 'No materials' : materials(nextCost)) + ' · ' + buildingTiming(id) + '</p><div class="actions">' +
    button(id === 'trade' ? 'Upgrade berth' : 'Upgrade to L' + (tier + 1), upgradeAction, id, issue, !issue ? 'class="primary"' : '') + '</div>' + reasonText(issue) + '</div>' : '';

  const levelReadout = building && !tier
    ? 'Under construction'
    : v2
      ? 'Level ' + tier + ' · Tier cap L' + tierCap + ' (Max L' + maxTier + ')'
      : (id === 'trade' ? tier + ' berth' + (tier === 1 ? '' : 's') : 'Level ' + tier + ' of ' + maxTier);

  const powerTag = spec.powerSupply
    ? ' · +' + FrontierColony.powerPerLevel(state, id) + ' grid/lvl'
    : (spec.power ? ' · ' + spec.power + ' power/lvl' : '');

  const levelShowcase = maxTier > 1
    ? '<div class="yard-level-showcase"><div class="yard-level-head"><span>Visual progression</span><strong>' +
      (LEVEL_LOOK_TITLES[Math.min(6, yard.previewLevel || Math.max(1, tier))] || ('Level ' + Math.max(1, tier))) +
      '</strong></div><canvas id="yard-level-canvas" data-level-id="' + id + '" data-level-cur="' + Math.max(1, tier) + '" data-level-max="' + maxTier + '" width="312" height="72" aria-label="Visual comparison of ' + buildingName(id) + ' from Level 1 to Level ' + maxTier + '"></canvas>' +
      '<div class="yard-level-btns">' + Array.from({ length: maxTier }, (_, i) => {
        const l = i + 1;
        const active = (yard.previewLevel || Math.max(1, tier)) === l;
        const isCur = tier === l;
        return '<button type="button" class="yard-lvl-btn' + (isCur ? ' is-current' : '') + '" data-action="yard-preview-lvl" data-value="' + l + '" aria-pressed="' + active + '">L' + l + '</button>';
      }).join('') + '</div></div>'
    : '';

  return '<header class="yard-title">' + facilityThumb(id) + '<div><h3>' + buildingName(id) + '</h3><p class="subtle">' +
    levelReadout + ' · ' + fw + '×' + fh + ' plot' + powerTag + '</p></div></header><p class="yard-desc">' + buildingInfo(id) + '</p>' +
    (building ? progressBar('construction', jobLabel('construction')) : '') + body + levelShowcase + linksSummary(id) + upgrade +
    (tier && !building ? '<div class="actions yard-move-row">' + button('Move facility', 'yard-move', id, logistics.remoteError(state)) + '</div>' : '');
}

// Render live side-by-side L1..L6 visual comparison strip for the currently selected building
function renderLevelShowcase() {
  const canvas = $('yard-level-canvas');
  if (!canvas?.isConnected) return;
  const id = canvas.dataset.levelId;
  const curTier = Number(canvas.dataset.levelCur) || 1;
  const maxTier = Math.max(2, Math.min(6, Number(canvas.dataset.levelMax) || 6));
  const focusTier = clamp(yard.previewLevel || curTier, 1, maxTier);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = Math.max(260, Math.round(canvas.clientWidth || 312));
  const ch = 72;
  if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);

  const bg = ctx.createLinearGradient(0, 0, cw, ch);
  bg.addColorStop(0, '#0b111c');
  bg.addColorStop(1, '#101826');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cw, ch);

  const cellW = cw / maxTier;
  const [fw, fh] = facilityFootprint(id);
  const sprite = getFacilitySprite(id);
  const procedural = sprite ? null : PROCEDURAL_FACILITIES[id];

  for (let lvl = 1; lvl <= maxTier; lvl++) {
    const cellX = (lvl - 1) * cellW;
    const isFocus = lvl === focusTier;
    const isCur = lvl === curTier;

    if (isFocus || isCur) {
      ctx.fillStyle = isFocus ? 'rgba(240,188,104,0.12)' : 'rgba(126,226,192,0.08)';
      roundedRectPath(ctx, cellX + 2, 3, cellW - 4, ch - 6, 6);
      ctx.fill();
      ctx.strokeStyle = isFocus ? 'rgba(244,192,99,0.72)' : 'rgba(126,226,192,0.42)';
      ctx.lineWidth = isFocus ? 1.4 : 1;
      ctx.stroke();
    }

    // Scale virtual tile area cleanly into each miniature slot
    const area = { id, x: 0, y: 0, w: fw, h: fh };
    const vis = facilityVisual(area, lvl);
    const scale = Math.min((cellW - 12) / (fw * TILE), (ch - 20) / (fh * TILE));
    ctx.save();
    ctx.translate(cellX + cellW / 2 - (fw * TILE * scale) / 2, (ch - 10) / 2 - (fh * TILE * scale) / 2);
    ctx.scale(scale, scale);
    drawFacilityFoundation(ctx, area, vis, false);
    drawBuildingLevelDetails(ctx, area, vis, lvl, false);
    if (procedural) {
      procedural(ctx, vis, lvl);
    } else if (sprite) {
      drawSpriteAspectFit(ctx, sprite, vis.cx, vis.sy + vis.dh / 2, vis.dw, vis.dh);
    } else {
      drawProceduralFallback(ctx, area, vis);
    }
    ctx.restore();

    ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = isFocus ? '#ffe29c' : isCur ? '#8de6c4' : 'rgba(180,196,216,0.75)';
    ctx.fillText('L' + lvl + (isCur ? '·now' : ''), cellX + cellW / 2, ch - 3);
  }
  ctx.restore();
}

function upgradeDeltaSummary(id, tier, v2) {
  const next = tier + 1;
  if (v2) {
    const spec = FrontierColony.buildingSpec(id) || {};
    if (id === 'habitat') {
      const t = [0, 70, 145, 360, 820, 1550, 2350];
      const a = t[Math.min(6, tier)] || 70, b = t[Math.min(6, next)] || a;
      return 'Housing ' + a.toLocaleString() + ' → ' + b.toLocaleString() + ' (+' + (b - a).toLocaleString() + ') · +6 pop/min';
    }
    if (id === 'power') {
      const t = [0, 20, 45, 100, 190, 320, 500];
      const a = t[Math.min(6, tier)] || 20, b = t[Math.min(6, next)] || a;
      return 'Grid ' + (8 + tier * 8) + ' → ' + (8 + next * 8) + ' (+8) · Housing +' + (b - a);
    }
    if (id === 'solar') {
      const per = FrontierColony.powerPerLevel(state, id), a = Math.round(tier * per), b = Math.round(next * per);
      return 'Grid supply ' + a + ' → ' + b + ' (+' + (b - a) + ')';
    }
    if (Array.isArray(spec.housingTable)) {
      const a = spec.housingTable[Math.min(6, tier)] || 0;
      const b = spec.housingTable[Math.min(6, next)] || a;
      const parts = ['Housing ' + a.toLocaleString() + ' → ' + b.toLocaleString() + ' (+' + (b - a).toLocaleString() + ')'];
      if (spec.growthPerLvl) parts.push('+' + FrontierColony.growthPerLevel(state, id) + ' pop/min');
      if (id === 'atmos') parts.push('−' + Math.round(10 * (FrontierColony.biomeBonus(state)?.atmosSpeedMult || 1)) + '% terraform time · −4% cost');
      return parts.join(' · ');
    }
    if (id === 'rig' || id === 'drill') {
      const mul = (1 + 0.25 * (v2.tfStage || 0)) * (1 + 0.1 * FrontierColony.linksOf(state, id).length);
      const parts = [];
      if (spec.powerSupply) parts.push('+' + FrontierColony.powerPerLevel(state, id) + ' grid');
      (spec.extractPerLvl || []).forEach((base, i) => {
        if (!base) return;
        const here = base * mul * FrontierColony.biomeExtractMult(state, id, i);
        const a = Math.round(here * tier * 10) / 10;
        const b = Math.round(here * next * 10) / 10;
        parts.push(F.resources[i] + ' ' + a + ' → ' + b + '/h');
      });
      if (id === 'drill') parts.push('−6% terraform time');
      return parts.join(' · ');
    }
    if (id === 'shield') {
      const step = spec.habCapPerLvl || 40;
      return 'Habitability cap +' + (tier * step) + ' → +' + (next * step) + ' pop · +' + (spec.growthPerLvl || 3) + ' pop/min' + (yardOwner ? ' · +5 raid shield' : '');
    }
    if (id === 'turrets' && yardOwner) return 'Defense grid ' + (tier * 10) + ' → ' + (next * 10) + ' (+10)';
    if (id === 'garage') return yardOwner ? 'Clan Fleet +2 berths' : 'Hangar ' + hangarCapacity(state) + ' → ' + (hangarCapacity(state) + 4) + ' ship bays';
    if (id === 'trade') return 'Trade berths ' + tier + ' → ' + next;
    if (id === 'beacon') return 'Wider beacon trading range';
    if (['factory', 'refinery', 'lab'].includes(id)) return '+24 support housing · faster processing';
    if (id === 'depot') return '+24 support housing · higher part storage';
    if (id === 'dock') return '+24 support housing · faster dock servicing';
    if (id === 'shipyard') {
      if (yardOwner) return next === 2 ? 'Unlocks Vanguard & Bulk Hauler keels' : next === 3 ? 'Unlocks Bastion, capital & carrier keels' : 'Faster capital assembly';
      return 'Faster hull assembly & higher tier hulls';
    }
    if (id === 'scanner') return 'Faster deep-space analysis';
    return '';
  }
  if (id === 'power') return 'Grid supply +6';
  if (id === 'garage') return yardOwner ? 'Clan Fleet +2 berths' : 'Hangar +4 ship bays';
  if (id === 'turrets') return 'Defense grid ' + (tier * 10) + ' → ' + (next * 10) + ' (+10)';
  if (id === 'shield') return 'Shield rating ' + (tier * 5) + ' → ' + (next * 5) + ' (+5)';
  if (id === 'trade') return 'Trade berths ' + tier + ' → ' + next;
  if (['rig', 'drill', 'atmos'].includes(id)) return 'Planetary extraction scales to L' + next;
  if (id === 'shipyard' && yardOwner) {
    return next === 2 ? 'Unlocks Vanguard & Bulk Hauler keels' : next === 3 ? 'Unlocks Bastion, capital & carrier keels' : 'Faster capital assembly';
  }
  return '';
}

function goalsPanel() {
  if (!isPersonalV2()) return blueprintPanel();
  const goals = FrontierColony.allBuildingGoals(state);
  const doneCount = goals.filter(g => g.built).length;
  const rows = goals.map(g => {
    const stateLabel = g.built
      ? 'Built'
      : g.unlocked
        ? 'Unlocked · ready to build'
        : g.text;
    const goalAct = g.action === 'base-tab' && yardOwner ? 'clan-tab' : g.action;
    const actionBtn = g.built
      ? button('Inspect', 'yard-focus', g.id)
      : g.unlocked
        ? button('Place now', 'yard-blueprint', g.id, facilityBuildQuote(g.id), 'class="primary"')
        : (goalAct ? button(g.actionLabel || 'Go', goalAct, g.actionTarget) : '');
    return '<div class="yard-goal-row' + (g.built ? ' is-built' : g.unlocked ? ' is-ready' : '') + '">' +
      facilityThumb(g.id, true) +
      '<div class="yard-goal-body">' +
      '<div class="bp-head-row"><b>' + g.name + '</b><span class="bp-tier-meta' + (g.built || g.unlocked ? '' : ' is-locked') + '">' + stateLabel + '</span></div>' +
      '<small class="bp-benefit">' + g.summary + '</small>' +
      (!g.built ? '<progress class="yard-goal-bar" max="1" value="' + g.pct.toFixed(3) + '"></progress>' : '') +
      '<small class="subtle">' + g.shortBenefit + '</small>' +
      (actionBtn ? '<div class="actions yard-goal-act">' + actionBtn + '</div>' : '') +
      '</div></div>';
  }).join('');

  return '<header class="yard-title"><div><h3>' + (yardOwner ? 'Clan Building Goals' : 'Colony Building Goals') + '</h3><p class="subtle">' + doneCount + ' of ' + goals.length + ' expansion buildings constructed. Complete goals to unlock new structures.</p></div></header>' +
    '<div class="yard-goals-list">' + rows + '</div>' +
    '<div class="actions">' + button('Close goals', 'yard-close', '') + '</div>';
}

function blueprintPanel() {
  if (isPersonalV2()) {
    const v2 = colonyV2();
    const curTier = FrontierColony.tierForPop(Math.floor(v2.population || 0));
    const options = FrontierColony.expansionIds(state)
      .filter(id => !FrontierColony.isBuilt(state, id) && state.home.jobs.construction?.id !== id)
      .map(id => [id, FrontierColony.EXTRA_BUILDINGS[id], FrontierColony.buildingGoalStatus(state, id)])
      .sort((a, b) => Number(!a[2].unlocked) - Number(!b[2].unlocked) || (a[1].minTier || 1) - (b[1].minTier || 1));

    const ready = options.filter(([, spec, goal]) => goal.unlocked && (spec.minTier || 1) <= curTier.tier);
    const locked = options.filter(([, spec, goal]) => !goal.unlocked || (spec.minTier || 1) > curTier.tier);
    const renderCard = ([id, spec, goal]) => {
      const reason = facilityBuildQuote(id);
      const [w, h] = spec.footprint;
      const isLocked = !goal.unlocked || (spec.minTier || 1) > curTier.tier;
      const costText = F.debugMode(state) ? 'Instant (Debug)' : materials(spec.base) + ' · ' + buildingTiming(id);
      const powerNote = spec.powerSupply ? ' · +' + FrontierColony.powerPerLevel(state, id) + ' grid' : (spec.power ? ' · ' + spec.power + ' power' : '');
      const rightMeta = isLocked ? goal.text : w + '×' + h + ' plot';
      return '<button type="button" class="yard-blueprint' + (isLocked ? ' is-locked' : '') + '" data-action="yard-blueprint" data-value="' + id + '"' + (reason ? ' aria-describedby="why-' + id + '"' : '') + '>' +
        facilityThumb(id, true) +
        '<span><div class="bp-head-row"><b>' + buildingName(id) + '</b><span class="bp-tier-meta' + (isLocked ? ' is-locked' : '') + '">' + rightMeta + '</span></div>' +
        '<small class="bp-benefit">' + spec.shortBenefit + '</small>' +
        (isLocked
          ? '<small class="bp-goal-line">Goal: ' + goal.summary + '</small><progress class="yard-goal-bar" max="1" value="' + goal.pct.toFixed(3) + '"></progress>'
          : '<small>' + costText + powerNote + '</small>') +
        (reason && !isLocked ? '<small class="yard-why" id="why-' + id + '">' + reason + '</small>' : '') + '</span></button>';
    };

    return '<header class="yard-title"><div><h3>Expansion Buildings</h3><p class="subtle">Place on open ground inside your dome or newly opened Colony Tier rings.</p></div></header>' +
      (options.length
        ? (ready.length ? '<h4 class="bp-group-title">Ready to build · ' + ready.length + '</h4><div class="yard-blueprints">' + ready.map(renderCard).join('') + '</div>' : '') +
          (locked.length ? '<h4 class="bp-group-title">Unlock via Colony Goals · ' + locked.length + '</h4><div class="yard-blueprints">' + locked.map(renderCard).join('') + '</div>' : '')
        : '<p class="subtle">Every Expansion Building has been constructed on this world.</p>') +
      '<div class="actions">' + button('View all goals', 'yard-goals', '') + button('Close blueprints', 'yard-close', '') + '</div>';
  }
  const options = Object.entries(logistics.buildings).filter(([id, spec]) =>
    (!spec.clan || state.home.clanId) &&
    (!yardOwner || !CLAN_HIDDEN_BLUEPRINTS.has(id)) &&
    !logistics.level(state, id) &&
    state.home.jobs.construction?.id !== id
  );
  return '<header class="yard-title"><div><h3>' + (yardOwner ? 'Clan Blueprints' : 'Blueprints') + '</h3><p class="subtle">Select a structure, then click open ground to place it.</p></div></header>' +
    (options.length ? '<div class="yard-blueprints">' + options.map(([id, spec]) => {
      const reason = facilityBuildQuote(id);
      const [w, h] = logistics.footprints[id];
      return '<button type="button" class="yard-blueprint" data-action="yard-blueprint" data-value="' + id + '"' + (reason ? ' aria-describedby="why-' + id + '"' : '') + '>' +
        '<img class="yard-thumb yard-thumb-sm" src="outpost/facility-' + id + '.webp" alt="" onerror="this.style.display=\'none\'"><span><b>' + buildingName(id) + '</b><small>' + w + '×' + h + ' · ' + materials(logistics.buildCost(state, id)) +
        ' · ' + buildingTiming(id) + (spec.power ? ' · ' + spec.power + ' power' : '') + '</small>' +
        (reason ? '<small class="yard-why" id="why-' + id + '">' + reason + '</small>' : '') + '</span></button>';
    }).join('') + '</div>' : '<p class="subtle">Every available facility is already built.</p>') +
    '<div class="actions">' + button('Close blueprints', 'yard-close', '') + '</div>';
}

function placementPanel() {
  const { kind, id } = yard.mode, [w, h] = facilityFootprint(id);
  const partners = (isPersonalV2() ? FrontierColony.synergiesOf(id) : (logistics.synergies[id] || [])).map(other => buildingName(other));
  const buildCost = isPersonalV2() ? FrontierColony.upgradeCost(state, id) : logistics.buildCost(state, id);
  return '<header class="yard-title">' + facilityThumb(id) + '<div><h3>' + (kind === 'build' ? 'Place ' : 'Move ') + buildingName(id) +
    '</h3><p class="subtle">' + w + '×' + h + ' footprint' + (kind === 'build' ? ' · ' + (F.debugMode(state) ? 'No materials' : materials(buildCost)) + ' · ' + buildingTiming(id) : '') +
    '</p></div></header><p>Click open ground on the plot. Green means the spot is clear.' +
    (partners.length ? ' Touching partners link up: ' + partners.join(', ') + '.' : '') + '</p>' +
    '<p class="yard-keys subtle">Keyboard: focus the plot, use the arrow keys, then press Enter. Esc cancels.</p>' +
    '<div class="actions">' + button('Cancel', 'yard-cancel', '') + '</div>';
}

function yardPanel() {
  if (yard.mode) return placementPanel();
  if (yard.goals) return goalsPanel();
  if (yard.menu) return blueprintPanel();
  const placed = activeLayout();
  if (!placed.some(a => a.id === yard.selected)) yard.selected = 'dock';
  return facilityPanel(yard.selected);
}

function yardStrip() {
  const home = state.home;
  const v2 = isPersonalV2() ? colonyV2() : null;
  const lanes = [
    ...(v2?.tfJob ? ['terraform'] : []),
    ...['construction', 'factory', 'refinery', 'lab', 'scanner', 'shipyard'].filter(lane => lane === 'construction' || facilityLevel(lane)),
  ];
  const tiles = lanes.map(lane => {
    const info = jobProgress(lane);
    if (lane === 'terraform') {
      return '<button type="button" class="yard-lane busy" data-action="' + (yardOwner ? 'clan-tab' : 'base-tab') + '" data-value="terraforming"><b>Terraforming</b>' +
        '<span>Stage ' + info.job.stage + ' · ' + escClan(info.job.title) + '</span>' +
        '<span class="yard-progress" data-yard-lane="terraform"><progress max="1" value="' + info.progress.toFixed(3) + '"></progress>' +
        '<strong data-base-clock="' + info.job.endsAt + '">' + baseTime(info.remaining) + '</strong></span></button>';
    }
    const name = lane === 'construction' ? 'Construction' : buildingName(lane);
    const target = lane === 'construction' ? home.jobs.construction?.id || 'dock' : lane;
    return '<button type="button" class="yard-lane' + (info ? ' busy' : '') + '" data-action="' +
      (lane === 'shipyard' && info?.drydock ? 'clan-tab" data-value="drydock' : 'yard-select" data-value="' + target) + '"><b>' + name + '</b>' +
      (info ? '<span>' + jobLabel(lane) + '</span><span class="yard-progress" data-yard-lane="' + lane + '"><progress max="1" value="' + info.progress.toFixed(3) + '"></progress>' +
        (info.funding ? '<strong>' + Math.round(info.progress * 100) + '%</strong>' : '<strong data-base-clock="' + info.job.endsAt + '">' + baseTime(info.remaining) + '</strong>') +
        '</span>' : '<span class="subtle">Idle</span>') + '</button>';
  }).join('');
  const items = Object.entries(logistics.items).filter(([id]) => id !== 'parcel').map(([id, name]) => [name, logistics.availableItem(state, id)]).filter(([, n]) => n);
  return '<div class="yard-lanes">' + tiles + '</div><p class="subtle yard-items">' + (items.length ? 'Parts on hand · ' + items.map(([n, c]) => c + ' ' + n.toLowerCase()).join(' · ') : 'No finished parts on hand.') + '</p>';
}

function yardHead() {
  const home = state.home, docked = logistics.docked(state), local = state.location === home.system;
  const v2 = isPersonalV2() ? colonyV2() : null;
  const grid = v2 ? FrontierColony.gridStats(state) : logistics.grid(state);
  const repair = Math.ceil((F.modules.stats(state).hull - state.hullHP) / 4);
  const rearm = logistics.rearmCost(state);
  const extractRates = v2 ? FrontierColony.extractionRatesPerHour(state) : [0, 0, 0];

  // Compact inline resource & grid bar with crisp material SVG icons
  const resInline = '<div class="colony-res-inline">' +
    F.resources.map((name, i) =>
      '<span class="colony-res-item" title="' + name + '">' + materialIcon(i) + '<strong data-base-stock="' + i + '">' + state.resources[i] + '</strong>' +
      (extractRates[i] > 0 ? '<small>+' + (Math.round(extractRates[i] * 10) / 10) + '/h</small>' : '') + '</span>'
    ).join('') +
    '<span class="colony-res-item' + (grid.draw >= grid.supply ? ' is-warn' : '') + '" title="Power Grid">' + statIcon('grid') + '<strong>' + grid.draw + '/' + grid.supply + '</strong></span>' +
    '</div>';

  // Only show actionable ship controls so the header stays razor-clean
  const shipBtns = [];
  const flightBlock = typeof homeFlightBlock === 'function' ? homeFlightBlock() : (state.scoop ? 'Finish fuel collection first.' : '');
  if (local && !docked) {
    shipBtns.push(button('Land', 'base-dock', '', flightBlock, 'class="primary"'));
  } else if (docked) {
    shipBtns.push(button('Take off', 'base-launch', '', flightBlock, 'class="primary"'));
    if (logistics.unloadable(state)||Object.values(state.cargo.goods||{}).some(Boolean)) shipBtns.push(button('Unload cargo', 'base-unload', '', '', 'class="primary"'));
    if (state.fuel < F.capacity(state)) shipBtns.push(button('Refuel', 'refuel', ''));
    if (repair > 0) shipBtns.push(button('Repair · ' + repair, 'base-repair', '', state.resources[0] < repair ? 'Not enough hull plates.' : ''));
    if (rearm > 0) shipBtns.push(button('Restock · ' + rearm, 'base-rearm', '', state.resources[0] < rearm ? 'Not enough hull plates.' : ''));
  }

  let vitalsRow = '';
  if (v2) {
    const pop = Math.floor(v2.population || 0);
    const housing = FrontierColony.housingCapacity(state);
    const habCap = FrontierColony.habitabilityCap(v2);
    const effCap = Math.min(housing, habCap);
    const rate = FrontierColony.growthRatePerMin(state);
    const tier = FrontierColony.tierForPop(pop);
    const nextTier = FrontierColony.nextTierForPop(pop);
    const habPct = FrontierColony.habitabilityPct(v2);
    const domes = FrontierColony.needsPressureDomes(v2);
    const tierPct = nextTier
      ? clamp01(((v2.population || 0) - tier.minPop) / Math.max(1, nextTier.minPop - tier.minPop))
      : 1;

    const popStatus = pop >= effCap
      ? (habCap <= housing
        ? '<button type="button" class="colony-cap-cta" data-action="base-tab" data-value="terraforming">Habitability cap · Terraform →</button>'
        : '<button type="button" class="colony-cap-cta" data-action="yard-focus" data-value="habitat">Housing full · Upgrade Habitat →</button>')
      : '<span class="colony-pop-rate">+' + rate.toFixed(1) + '/min</span>';

    const colonies = FrontierColony.allColonies(state);
    const colSwitch = colonies.length > 1
      ? '<span class="colony-mini-switch">' + colonies.map(c => button(
        escClan(orbitalName(home.system, c.planet)),
        'base-v2-switch',
        c.planet,
        '',
        'aria-pressed="' + c.active + '"'
      )).join('') + '</span>'
      : '';

    vitalsRow = '<div class="colony-slim-vitals">' +
      '<div class="colony-vital-item"><em>Pop</em> <strong data-colony-pop>' + pop.toLocaleString() + '</strong><span class="subtle" data-colony-cap>/ ' + effCap.toLocaleString() + '</span> ' + popStatus + '</div>' +
      '<div class="colony-vital-item colony-vital-tier"><strong>T' + tier.tier + ' ' + tier.name + '</strong>' +
      '<progress class="colony-tier-bar colony-tier-bar-sm" max="1" value="' + tierPct.toFixed(3) + '"></progress>' +
      '<span class="subtle">' + tier.cols + '×' + tier.rows + ' · Max L' + tier.maxLevel + (nextTier ? ' · Next ' + nextTier.minPop.toLocaleString() : '') + '</span></div>' +
      '<button type="button" class="colony-vital-hab" data-action="base-tab" data-value="terraforming" title="Open Terraforming">' +
      '<em>Habitability</em> <strong>' + habPct + '%</strong> · Stage ' + v2.tfStage + '/4 · ' + (v2.tfJob ? 'Active' : domes ? 'Dome' : 'Open air') + '</button>' +
      colSwitch +
      '</div>';
  }

  const statusWord = docked ? 'Landed' : local ? 'In orbit' : 'Remote';
  return '<div class="colony-slim-top">' +
    '<div class="colony-slim-id"><h2>' + escClan(orbitalName(home.system, home.planet)) + '</h2><span class="subtle">' + escClan(home.world) + ' · ' + escClan(systemName(F.recordAt(state.seed, home.system))) + ' · ' + statusWord + '</span></div>' +
    resInline +
    (shipBtns.length ? '<div class="colony-slim-actions">' + shipBtns.join('') + '</div>' : '') +
    '</div>' + vitalsRow;
}

function yardCanvasHud() {
  return '<div class="yard-canvas-hud" role="toolbar" aria-label="Plot camera controls">' +
    button('+', 'yard-zoom', 'in', '', 'aria-label="Zoom in" title="Zoom in"') +
    button('−', 'yard-zoom', 'out', '', 'aria-label="Zoom out" title="Zoom out"') +
    button('Fit', 'yard-zoom', 'fit', '', 'title="Fit colony to view"') +
    button('Names', 'yard-labels', '', '', 'id="yard-labels-btn" aria-pressed="' + Boolean(yard.showLabels) + '" title="Toggle all building nameplates"') +
    '</div>';
}

function renderYardPanels() {
  if (!yardOwner && baseView === 'clan') return withYardState(renderYardPanels);
  const head = $('yard-head'), panel = $('yard-inspector'), strip = $('yard-strip'), tools = $('yard-tools');
  if (!head || !panel) return false;
  head.innerHTML = yardOwner ? clanHead() : yardHead();
  if (yardOwner) {
    const ledger = $('clan-ledger'); if (ledger) ledger.innerHTML = clanLedger();
    const guard = $('clan-defense'); if (guard) guard.innerHTML = clanDefense();
  }
  panel.innerHTML = yardPanel();
  renderLevelShowcase();
  strip.innerHTML = yardStrip();
  tools.innerHTML = yardTools();
  const labelsBtn = $('yard-labels-btn');
  if (labelsBtn) labelsBtn.setAttribute('aria-pressed', String(Boolean(yard.showLabels)));
  return true;
}

function yardTools() {
  if (isPersonalV2()) {
    const v2 = colonyV2();
    const avail = FrontierColony.availableExpansionCount(state);
    const goals = FrontierColony.allBuildingGoals(state);
    const builtGoals = goals.filter(g => g.built).length;
    const nextGoal = goals.find(g => !g.built && !g.unlocked) || goals.find(g => !g.built);
    const note = state.home.jobs.construction
      ? (state.home.jobs.construction.v2Build ? 'Building: ' : 'Upgrading: ') + jobLabel('construction') + '.'
      : v2.tfJob
        ? 'Terraforming Stage ' + v2.tfJob.stage + ' in progress.'
        : nextGoal
          ? 'Next goal: ' + nextGoal.name + ' (' + nextGoal.text + ').'
          : 'All colony expansion buildings constructed · Amber ▲ marks ready upgrades.';
    const addLabel = yard.menu
      ? 'Hide blueprints'
      : 'Add building' + (avail > 0 ? ' (' + avail + ')' : '');
    const goalsLabel = yard.goals ? 'Hide goals' : 'Goals (' + builtGoals + '/' + goals.length + ')';
    return button(addLabel, yard.menu ? 'yard-close' : 'yard-build', '', yard.mode ? 'Finish placing first.' : '', 'class="primary"') +
      button(goalsLabel, yard.goals ? 'yard-close' : 'yard-goals', '', yard.mode ? 'Finish placing first.' : '', 'aria-pressed="' + Boolean(yard.goals) + '"') +
      (!yardOwner ? button('Landing site', 'yard-site', '', yard.mode ? 'Finish moving first.' : '') : '') +
      '<span id="yard-note" class="subtle" role="status" aria-live="polite">' + note + '</span>';
  }
  const reason = logistics.remoteError(state) || (yardOwner && !clanCan('build') ? 'Your clan role cannot build facilities.' : '') ||
    (state.home.jobs.construction ? 'Construction queue is busy.' : '');
  return button(yard.menu ? 'Hide blueprints' : 'Build facility', yard.menu ? 'yard-close' : 'yard-build', '', yard.mode ? 'Finish placing first.' : '', 'class="primary"' + (reason ? ' title="' + reason + '"' : '')) +
    (!yardOwner ? button('Landing site', 'yard-site', '', yard.mode ? 'Finish placing first.' : '') : '') +
    '<span id="yard-note" class="subtle" role="status" aria-live="polite">' + (state.home.jobs.construction ? 'Construction in progress: ' + jobLabel('construction') + '.' : reason || 'Drag to pan · scroll to zoom · click a facility.') + '</span>';
}

function yardAction(action, value) {
  if (!yardOwner && baseView === 'clan') return withYardState(() => yardAction(action, value));
  if (action === 'yard-select') { yard.selected = value; yard.menu = false; yard.goals = false; yard.mode = null; yard.previewLevel = null; }
  if (action === 'yard-preview-lvl') {
    const lvl = Math.max(1, Math.min(6, Number(value) || 1));
    yard.previewLevel = lvl;
    renderYardPanels();
    return;
  }
  if (action === 'yard-focus') {
    yard.selected = value;
    yard.menu = false;
    yard.goals = false;
    yard.mode = null;
    yard.previewLevel = null;
    const c = yard.canvas;
    const item = activeLayout().find(a => a.id === value);
    if (c && item) {
      const cw = c.clientWidth || 720, ch = c.clientHeight || 480;
      const cur = yard.camera || fitCamera(c);
      const zoom = clamp(Math.max(cur.zoom, 0.96), 0.72, 1.4);
      const fx = (item.x + item.w / 2) * TILE;
      const fy = (item.y + item.h / 2) * TILE;
      yard.camera = { zoom, x: cw / 2 - fx * zoom, y: ch / 2 - fy * zoom };
      yard.userCamera = true;
    }
  }
  if (action === 'yard-labels') {
    yard.showLabels = !yard.showLabels;
  }
  if (action === 'yard-goals') { yard.goals = true; yard.menu = false; yard.mode = null; }
  if (action === 'yard-build') { yard.menu = true; yard.goals = false; yard.mode = null; }
  if (action === 'yard-close') { yard.menu = false; yard.goals = false; }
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
    yard.mode = { kind: 'build', id: value }; yard.menu = false; yard.goals = false; yard.cursor ??= { x: 5, y: 4 };
  }
  if (action === 'yard-move') { yard.mode = { kind: 'move', id: value }; yard.goals = false; yard.cursor = { x: 5, y: 4 }; }
  if (action === 'yard-cancel') yard.mode = null;
  if (action === 'yard-zoom') {
    const c = yard.canvas;
    if (value === 'fit') { yard.camera = null; yard.userCamera = false; }
    else if (c) zoomAt([c.clientWidth / 2, c.clientHeight / 2], value === 'in' ? 1.25 : 0.8, yard.camera);
  }
  renderYardPanels();
  if (yard.canvas?.isConnected) drawYard(performance.now());
  if (['yard-blueprint', 'yard-move'].includes(action)) yard.canvas?.focus({ preventScroll: true });
}

function baseAfterCommand(command) {
  if (/^(clan-)?base-(build|place|v2-build|v2-upgrade|v2-place)$/.test(command.type)) {
    yard.mode = null; yard.menu = false;
    if (command.target) yard.selected = command.target;
  }
  if (command.type === 'base-v2-switch' || command.type === 'base-v2-colonize' || command.type === 'clan-base-switch' || command.type === 'clan-base-colonize') {
    yard.userCamera = false; yard.camera = null; yard.selected = 'dock';
    personalTfPreview = null;
  }
}

function baseArt() {
  if (yard.canvas?.isConnected) {
    if (!yard.userCamera) yard.camera = null;
    withYardState(() => drawYard(performance.now()));
  }
  if ($('personal-tf-canvas')?.isConnected) {
    withYardState(drawPersonalTerraformGlobe);
  }
  if ($('clan-dyson-canvas')?.isConnected) {
    withYardState(drawDysonCanvas);
  }
}

function baseFleet() {
  const { ships, routes } = state.home;
  const clanShipBlock = state.clanOrigin ? 'Return your clan vessel to the Clan Base berth before boarding a personal ship.' : '';
  const clanBanner = state.clanOrigin
    ? '<p class="clan-fleet-notice">Commanding clan vessel <strong>' + escClan(state.shipName || F.hulls[state.hull]?.name || 'Clan ship') +
      '</strong>. Return it to the Clan Base berth before switching to a personal ship.</p>'
    : '';
  const rows = clanBanner + logistics.fleet(state).map(info => {
    if (info.status === 'building') return '<div class="fleet-row"><strong>' + info.name + '</strong><p>Under construction · <span data-base-clock="' + info.buildFinishTimestamp + '">' + baseTime(info.buildFinishTimestamp - Date.now()) + '</span></p></div>';
    const ship = ships.find(s => s.id === info.id);
    const active = info.status === 'active';
    const route = routes.find(route => route.ships.includes(ship.id));
    const config = active ? state : ship;
    return '<div class="fleet-row"><div class="base-row"><img class="fleet-thumb fleet-thumb-overhead" alt="" src="' +
      shipOverheadArt(config) + '"><div><strong>' + (active ? shipDisplayName() : ship.name) + '</strong><p>' +
      (active ? 'Piloted' : route ? 'On route to ' + escClan(orbitalName(route.system, route.planet)) + (route.paused ? ' (paused)' : '') : 'Docked') + ' · ' + info.stats.range + ' ly · ' + info.stats.draw + '/' + info.stats.supply + ' power · ' + logistics.spaces(state, config) + ' slots · ' +
      F.drives[F.modules.stats(config).drive].name + (!active && ship.cargo && logistics.hasCargo(state, ship.cargo) ? ' · Cargo aboard' : '') + '</p></div>' +
      (!active && !route ? button('Board ship', 'base-select', ship.id, clanShipBlock || logistics.dockError(state)) : '') + '</div></div>';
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
    return '<article class="trade-card"><h3>' + escClan(orbitalName(route.system, route.planet)) + '</h3><p class="subtle">' + route.world + ' · ' + route.ly.toFixed(1) +
      ' ly · ' + route.ships.length + ' assigned ' + (route.ships.length === 1 ? 'ship' : 'ships') + '</p>' +
      '<p class="trade-rate">' + alloy.toFixed(2) + ' ' + FrontierPorts.goods[logistics.routeGoods(route)[0]].name + '/min · ' + crystal.toFixed(2) + ' ' + FrontierPorts.goods[logistics.routeGoods(route)[1]].name + '/min</p><div class="actions">' +
      button(route.paused ? 'Resume' : 'Pause', 'base-route-pause', route.id) +
      ['balanced', 'alloy', 'crystal', 'ore'].map(mix => button(({balanced:'Balanced',alloy:'Hull plates',crystal:'Optical glass',ore:'Raw materials'})[mix], 'base-route-mix', route.id + '/' + mix, '',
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

let personalTfPreview = null; // null = live stage, or 0..4 when previewing

function drawPersonalTerraformGlobe() {
  const canvas = $('personal-tf-canvas');
  if (!canvas || !isPersonalV2()) return;
  const v2 = colonyV2();
  const home = state.home;
  const stage = personalTfPreview !== null ? clamp(personalTfPreview, 0, 4) : (v2.tfStage || 0);
  const origWorld = v2.originalWorld || home.world || 'Rocky';
  const planetKey = home.planet || 'world';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = 216;
  if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
    canvas.width = size * dpr;
    canvas.height = size * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2, cy = size / 2, r = size * 0.40;
  const frac = stage / 4;

  // Atmospheric outer halo grows with terraforming stage
  if (stage >= 1 || origWorld === 'Earthlike world') {
    const haloAlpha = origWorld === 'Earthlike world' ? 0.38 : 0.14 + frac * 0.36;
    const halo = ctx.createRadialGradient(cx, cy, r * 0.90, cx, cy, r * (1.16 + frac * 0.14));
    halo.addColorStop(0, 'rgba(116,214,255,' + haloAlpha.toFixed(2) + ')');
    halo.addColorStop(1, 'rgba(60,150,220,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r * (1.16 + frac * 0.14), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  const rawSurface = planetFlatSurface(stage >= 4 ? 'Earthlike world' : origWorld, planetKey);
  ctx.drawImage(rawSurface, cx - r, cy - r, r * 2, r * 2);

  if (stage >= 1 && stage < 4) {
    const earthSurface = planetFlatSurface('Earthlike world', planetKey);
    ctx.save();
    ctx.globalAlpha = origWorld === 'Earthlike world' ? 0.25 : [0, 0.22, 0.50, 0.78, 1][stage];
    ctx.drawImage(earthSurface, cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
  }

  // Shrinking polar ice caps on Ice worlds (and emerging temperate bands)
  if (origWorld === 'Ice world' && stage < 4) {
    const capH = r * (0.42 - frac * 0.34);
    ctx.fillStyle = 'rgba(232,246,252,' + (0.68 - frac * 0.48).toFixed(2) + ')';
    ctx.fillRect(cx - r, cy - r, r * 2, capH);
    ctx.fillRect(cx - r, cy + r - capH, r * 2, capH);
  }

  // Progressive cloud formations
  const cloudBands = origWorld === 'Earthlike world' ? 14 + stage * 3 : stage * 6;
  if (cloudBands > 0) {
    const cloudRand = seeded('p-tf-clouds:' + planetKey + ':' + stage);
    ctx.save();
    for (let i = 0; i < cloudBands; i++) {
      const cyBand = cy - r * 0.78 + cloudRand() * r * 1.56;
      const cxBand = cx - r * 0.72 + cloudRand() * r * 1.44;
      const rw = r * (0.18 + cloudRand() * 0.38);
      const rh = r * (0.04 + cloudRand() * 0.08);
      ctx.fillStyle = 'rgba(242,250,255,' + ((0.14 + frac * 0.22) * (0.65 + cloudRand() * 0.35)).toFixed(3) + ')';
      ctx.beginPath();
      ctx.ellipse(cxBand, cyBand, rw, rh, (cloudRand() - 0.5) * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Daylight + orbital terminator shading
  const shade = ctx.createRadialGradient(cx - r * 0.34, cy - r * 0.34, r * 0.12, cx + r * 0.22, cy + r * 0.22, r * 1.24);
  shade.addColorStop(0, 'rgba(255,252,240,0.12)');
  shade.addColorStop(0.55, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(4,8,16,0.78)');
  ctx.fillStyle = shade;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Glowing golden city lights on the night hemisphere scaled to stage / population
  const previewTier = personalTfPreview !== null ? Math.min(5, stage + 1) : FrontierColony.tierForPop(Math.floor(v2.population || 0)).tier;
  const lightCount = [4, 11, 22, 38, 60][Math.min(4, Math.max(0, previewTier - 1))];
  const lightRng = seeded('city-lights:' + planetKey);
  ctx.save();
  for (let i = 0; i < lightCount; i++) {
    const lx = cx + r * (0.06 + lightRng() * 0.78);
    const ly = cy + (lightRng() - 0.5) * r * 1.32;
    if (Math.hypot(lx - cx, ly - cy) > r * 0.90) continue;
    const lr = 0.9 + lightRng() * (previewTier >= 4 ? 1.8 : 1.1);
    ctx.fillStyle = 'rgba(255,214,122,' + (0.48 + lightRng() * 0.45).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Inner rim scatter
  if (stage >= 1 || origWorld === 'Earthlike world') {
    const rim = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r);
    rim.addColorStop(0, 'rgba(120,216,255,0)');
    rim.addColorStop(1, 'rgba(130,224,255,' + (0.18 + frac * 0.32).toFixed(2) + ')');
    ctx.fillStyle = rim;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  ctx.restore();

  // Subtle orbital telemetry ring
  ctx.strokeStyle = stage >= 4 ? 'rgba(133,223,204,0.48)' : 'rgba(242,196,112,0.30)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function baseTerraforming() {
  const v2 = colonyV2();
  if (!v2) return '';
  const profile = FrontierColony.worldProfile(v2.originalWorld || state.home.world) || FrontierColony.ELIGIBLE_WORLDS.Rocky;
  const stage = v2.tfStage || 0;
  const shown = personalTfPreview !== null ? clamp(personalTfPreview, 0, 4) : stage;
  const next = FrontierColony.nextTerraformStage(v2);
  const quote = FrontierColony.terraformQuote(state);
  const debug = F.debugMode(state);
  const curTier = FrontierColony.tierForPop(Math.floor(v2.population || 0));
  const habPct = FrontierColony.habitabilityPct(v2);
  const domes = FrontierColony.needsPressureDomes(v2);
  const now = Date.now();

  const stageBtns = [0, 1, 2, 3, 4].map(n => {
    const done = stage >= n;
    const isCur = stage === n;
    const isShown = shown === n;
    const stName = n === 0 ? 'Raw surface' : profile.stages[n - 1].title;
    const cap = FrontierColony.HABITABILITY_CAPS[n];
    return '<button type="button" class="tf-node' + (done ? ' is-done' : '') + (isCur ? ' is-current' : '') + (isShown ? ' is-preview' : '') +
      '" data-action="colony-tf-preview" data-value="' + n + '" aria-pressed="' + isShown + '">' +
      '<span class="tf-dot">' + n + '</span><b>' + stName + '</b><small>Cap ' + cap.toLocaleString() + ' pop</small></button>';
  }).join('');

  const trackRows = profile.tracks.map(tr => {
    const key = tr.id;
    const clsKey = key === 'land' ? 'water' : key;
    const val = Math.round(v2.tracks[key] || 0);
    const delta = next && next.delta[key] ? next.delta[key] : 0;
    return '<div class="colony-track-row">' +
      '<div class="colony-track-head"><strong>' + tr.name + '</strong><span>' + val + '%' + (delta ? ' <em>+' + delta + '%</em>' : '') + '</span></div>' +
      '<div class="colony-track-bar"><div class="colony-track-fill is-' + clsKey + '" style="width:' + val + '%"></div>' +
      (delta ? '<div class="colony-track-next" style="left:' + val + '%;width:' + Math.min(100 - val, delta) + '%"></div>' : '') +
      '</div></div>';
  }).join('');

  let stageActionHtml = '';
  const shieldBonus = FrontierColony.shieldHabitabilityBonus(v2);
  const tfMods = FrontierColony.terraformModifiers(state);
  if (v2.tfJob) {
    const span = Math.max(1, v2.tfJob.endsAt - v2.tfJob.startedAt);
    const pct = clamp01((now - v2.tfJob.startedAt) / span);
    const targetCap = FrontierColony.HABITABILITY_CAPS[v2.tfJob.stage] + shieldBonus;
    stageActionHtml = '<div class="colony-stage-card is-running">' +
      '<div class="eyebrow">Terraforming Stage ' + v2.tfJob.stage + ' Active</div>' +
      '<h4>' + escClan(v2.tfJob.title) + '</h4>' +
      '<p class="subtle">When complete, habitability ceiling rises to <strong>' + targetCap.toLocaleString() + ' colonists</strong> and the planet visibly transforms.</p>' +
      '<div class="yard-progress" data-yard-lane="terraform"><span>Stage ' + v2.tfJob.stage + ' of 4</span><progress max="1" value="' + pct.toFixed(3) + '"></progress>' +
      '<strong data-base-clock="' + v2.tfJob.endsAt + '">' + baseTime(v2.tfJob.endsAt - now) + '</strong></div></div>';
  } else if (next) {
    const nextCap = FrontierColony.HABITABILITY_CAPS[stage + 1] + shieldBonus;
    const curCap = FrontierColony.HABITABILITY_CAPS[stage] + shieldBonus;
    const effCost = FrontierColony.effectiveTerraformCost(state, next);
    const effTime = FrontierColony.effectiveTerraformTime(state, next);
    const fuelPart = next.fuel ? ' · ' + next.fuel + ' ship fuel' : '';
    const modBits = [
      tfMods.speedDiscount > 0 ? '−' + Math.round(tfMods.speedDiscount * 100) + '% timer' : '',
      tfMods.costDiscount > 0 ? '−' + Math.round(tfMods.costDiscount * 100) + '% cost' : '',
    ].filter(Boolean).join(', ');
    const costStr = debug ? 'Instant · No materials (Debug)' : materials(effCost) + fuelPart + ' · ' + durationText(effTime) + (modBits ? ' (' + modBits + ')' : '');
    stageActionHtml = '<div class="colony-stage-card">' +
      '<div class="eyebrow">Next Terraforming Stage · ' + (stage + 1) + ' of 4</div>' +
      '<h4>' + escClan(next.title) + '</h4>' +
      '<p class="subtle">' + escClan(next.desc) + '</p>' +
      '<div class="colony-stage-meta">' +
      '<div><span>Habitability ceiling</span><strong>' + curCap.toLocaleString() + ' → ' + nextCap.toLocaleString() + ' pop' + (shieldBonus ? ' (+' + shieldBonus + ' Stabilizer)' : '') + '</strong></div>' +
      '<div><span>Stage cost &amp; timer</span><strong>' + costStr + '</strong></div>' +
      '</div>' +
      '<div class="actions">' + button('Start Stage ' + (stage + 1) + ' · ' + next.title, 'base-v2-terraform', '', quote, 'class="primary"') + '</div>' +
      reasonText(quote) + '</div>';
  } else {
    stageActionHtml = '<div class="colony-stage-card is-complete">' +
      '<div class="eyebrow">Planetary Terraforming Complete</div>' +
      '<h4>Living Biosphere · Stage 4 / 4</h4>' +
      '<p class="subtle">Open breathable air established. Grow population to <strong>1,600 (Metropolis)</strong> to reach 100% planetary completion and unlock colonizing the next planet in this system.</p></div>';
  }

  const ladder = FrontierColony.TIERS.map(t => {
    const reached = curTier.tier >= t.tier;
    const active = curTier.tier === t.tier;
    return '<div class="colony-ladder-step' + (reached ? ' is-reached' : '') + (active ? ' is-active' : '') + '">' +
      '<span class="colony-ladder-num">Tier ' + t.tier + '</span>' +
      '<strong>' + t.name + '</strong>' +
      '<small>' + t.minPop.toLocaleString() + '+ pop</small>' +
      '<small>' + t.cols + '×' + t.rows + ' ring · Max L' + t.maxLevel + '</small>' +
      '</div>';
  }).join('');

  return '<div class="colony-tf-layout">' +
    '<section class="panel colony-tf-globe-card">' +
    '<div class="eyebrow">' + escClan(v2.originalWorld || state.home.world) + '</div>' +
    '<h3>' + escClan(orbitalName(state.home.system, state.home.planet)) + '</h3>' +
    '<p class="subtle">' + escClan(profile.short) + '</p>' +
    biomeBonusLine() +
    '<div class="colony-tf-canvas-wrap"><canvas id="personal-tf-canvas" width="216" height="216" aria-label="Orbital terraforming preview stage ' + shown + ' of 4"></canvas>' +
    '<span class="tf-globe-caption">' + (shown !== stage ? 'Preview · ' : '') + 'Stage ' + shown + ' of 4 · ' + (shown === 0 ? 'Raw surface' : profile.stages[shown - 1].title) + '</span></div>' +
    '<div class="colony-tf-status-row"><div><span>Habitability</span><strong>' + habPct + '%</strong></div><div><span>Atmosphere</span><strong>' + (domes ? 'Pressure domes' : 'Open air') + '</strong></div></div>' +
    '</section>' +
    '<section class="panel colony-tf-console">' +
    '<div class="eyebrow">Planetary Terraforming Tracks</div>' +
    '<div class="colony-tracks">' + trackRows + '</div>' +
    '<div class="tf-track colony-tf-nodes" role="group" aria-label="Preview terraforming stages">' + stageBtns + '</div>' +
    stageActionHtml +
    '</section>' +
    '</div>' +
    '<section class="panel colony-ladder-panel">' +
    '<header class="clan-panel-head"><div><div class="eyebrow">Colony Growth &amp; Expanding Rings</div><h3>Colony Tier Progression</h3></div><span class="clan-layer-tag">Population decides tier</span></header>' +
    '<div class="colony-tier-ladder">' + ladder + '</div>' +
    '</section>';
}

function baseProgression() {
  if (!isPersonalV2()) {
    return card('Progression', 'Found a Personal Homebase to begin colonizing your home system.', '');
  }
  const sysRec = F.recordAt(state.seed, state.home.system);
  const sys = F.generateSystem(state.seed, sysRec);
  const colonies = FrontierColony.allColonies(state);
  const byPlanet = new Map(colonies.map(c => [c.planet, c]));
  const eligible = FrontierColony.systemEligiblePlanets(state);
  const completedCount = colonies.filter(c => FrontierColony.isColonyComplete(c.v2)).length;
  const nextCheck = FrontierColony.nextPlanetStatus(state);

  const cards = (sys.planets || []).filter(pl => !F.fieldBody(pl.type)).map(pl => {
    const settled = byPlanet.get(pl.name);
    const isElig = FrontierColony.isEligibleWorld(pl.type);
    const profile = isElig ? FrontierColony.worldProfile(pl.type) : null;
    if (settled) {
      const cv = settled.v2;
      const pop = Math.floor(cv?.population || settled.population || 0);
      const tier = FrontierColony.tierForPop(pop);
      const pct = FrontierColony.colonyCompletionPct(cv);
      const done = FrontierColony.isColonyComplete(cv);
      return '<article class="colony-world-card is-settled' + (settled.active ? ' is-active' : '') + '">' +
        '<div class="colony-world-head"><div><strong>' + escClan(orbitalName(sys, pl.name)) + '</strong><small>' + escClan(cv?.originalWorld || pl.type) + '</small></div>' +
        '<span class="colony-world-pct">' + (done ? '100% Complete' : pct + '%') + '</span></div>' +
        '<p class="subtle">Tier ' + tier.tier + ' ' + tier.name + ' · ' + pop.toLocaleString() + ' pop · Stage ' + (cv?.tfStage || 0) + '/4</p>' +
        '<progress class="colony-tier-bar" max="100" value="' + pct + '"></progress>' +
        '<div class="actions">' + (settled.active
          ? button('Active colony', 'base-tab', 'factory', '', 'aria-pressed="true"')
          : button('Switch to colony', 'base-v2-switch', pl.name, '', 'class="primary"')) + '</div></article>';
    }
    if (isElig) {
      const canNow = nextCheck.ok;
      return '<article class="colony-world-card is-eligible">' +
        '<div class="colony-world-head"><div><strong>' + escClan(orbitalName(sys, pl.name)) + '</strong><small>' + escClan(pl.type) + '</small></div>' +
        '<span class="colony-world-pct">' + (canNow ? 'Ready' : 'Locked') + '</span></div>' +
        '<p class="subtle">' + escClan(profile.short) + '</p>' +
        '<div class="actions">' + button('Colonize world', 'base-v2-colonize', pl.name, canNow ? '' : nextCheck.reason, canNow ? 'class="primary"' : '') + '</div>' +
        (!canNow ? reasonText(nextCheck.reason) : '') + '</article>';
    }
    return '<article class="colony-world-card is-ineligible">' +
      '<div class="colony-world-head"><div><strong>' + escClan(orbitalName(sys, pl.name)) + '</strong><small>' + escClan(pl.type) + '</small></div>' +
      '<span class="colony-world-pct">Ineligible</span></div>' +
      '<p class="subtle">Cannot support a Personal Homebase colony.</p></article>';
  }).join('');

  return '<section class="panel colony-system-panel">' +
    '<header class="clan-panel-head"><div><div class="eyebrow">Personal Home System · 1-System Charter</div><h3>' + escClan(systemName(sysRec)) + '</h3></div>' +
    '<span class="clan-layer-tag">' + completedCount + ' / ' + eligible.length + ' worlds completed</span></header>' +
    '<p class="subtle">Personal colonies stay within your home system. Finish each planet to <strong>100%</strong> (Terraforming Stage 4 + Metropolis at 1,600 pop) to unlock colonizing the next eligible world.</p>' +
    '<div class="colony-system-grid">' + cards + '</div>' +
    '</section>' +
    '<div class="base-split">' +
    card('Eligible Founding Worlds (7)', 'Personal colonies require a solid or oceanic terrestrial body with a solvable terraforming track.',
      '<ul class="colony-rules-list">' +
      '<li><b>Rocky</b> — Bring in water and warm the surface.</li>' +
      '<li><b>Desert</b> — Import water; breathable soil &amp; air base already present.</li>' +
      '<li><b>Ocean world</b> — Reclaim solid land with bulk hull plates and balance the air.</li>' +
      '<li><b>Ice world</b> — Melt ice sheets with fuel &amp; materials, then thicken the air.</li>' +
      '<li><b>Ammonia terrestrial</b> — Crack atmospheric ammonia while preserving continents.</li>' +
      '<li><b>Iron world</b> — Solid crust; bring in both water and breathable atmosphere.</li>' +
      '<li><b>Earthlike world</b> — Fine-tune climate temperature and atmospheric mix.</li></ul>') +
    card('Clan Multi-System Expansion', 'Clans play on a galactic scale beyond a single system.',
      '<p class="subtle">While a personal pilot colonizes planets within <strong>1 home system</strong>, a Clan can expand across <strong>multiple star systems</strong> — provided the clan first achieves <strong>100% colonization of a system</strong>, including constructing a <strong>Dyson Sphere</strong> around its stellar object.</p>' +
      '<div class="project-card"><strong>Stellar Dyson Sphere</strong><p>Clan mega-project around a claimed star that completes 100% system mastery and unlocks multi-system clan charters.</p></div>') +
    '</div>';
}

// Compact single-line Personal ↔ Clan mode switcher (only shown when pilot belongs to a clan)
function baseSwitcher() {
  const real = yardOwner || state;
  if (!real?.clan) return '';
  const isClan = baseView === 'clan';
  const personalSub = real.home ? escClan(orbitalName(real.home.system, real.home.planet)) : 'Not founded';
  const clanSub = real.clan.base ? escClan(orbitalName(real.clan.base.system, real.clan.base.planet)) : escClan(real.clan.name);
  return '<nav class="base-switcher" aria-label="Switch between personal homebase and clan base">' +
    '<button type="button" class="base-switch-btn" data-action="base-tab" data-value="factory" aria-pressed="' + (!isClan) + '">' +
    '<strong>Personal</strong><span>' + personalSub + '</span></button>' +
    '<button type="button" class="base-switch-btn" data-action="base-tab" data-value="clan" aria-pressed="' + isClan + '">' +
    '<strong>Clan</strong><span>' + clanSub + '</span></button>' +
    '</nav>';
}

function renderHomebase() {
  if (baseView === 'clan' && !state.clan || !['factory', 'industry', 'terraforming', 'fleet', 'routes', 'market', 'progression', 'clan'].includes(baseView)) baseView = 'factory';
  if (baseView === 'clan') return renderClanBase();
  const switcher = baseSwitcher();
  const home = state.home;
  if (!home) {
    yard.canvas = null;
    yard.structureKey = 'personal/none';
    $('homebase').innerHTML = switcher + card('Personal Homebase', 'Survey a system and choose an eligible world from the Star Chart to drop your colony ship.',
      '<p class="detail-note">Eligible worlds: <strong>Rocky, Desert, Ocean world, Ice world, Ammonia terrestrial world, Iron world, Volcanic / Magma,</strong> or <strong>Earthlike world</strong>.</p>' +
      '<p class="subtle">Founding drops all 12 Level-1 prefabs on a 12×9 plot with ~40 colonists (under pressure domes on non-Earthlike worlds). Upgrade habitats, push population to your habitability cap, and terraform to unlock larger rings and higher building tiers.</p>');
    return;
  }
  const signalNotice = ReceiverUI.homeNotice(state);
  const nav = baseNav() + signalNotice;
  const key = baseView + '/' + home.planet + signalNotice;
  if (yard.structureKey !== key) { yard.userCamera = false; yard.camera = null; personalTfPreview = null; }
  if (baseView === 'factory' && yard.canvas?.isConnected && yard.structureKey === key) {
    renderYardPanels();
    for (const b of document.querySelectorAll('#homebase .base-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.value === baseView));
    startYard();
    return;
  }
  yard.structureKey = key;
  if (baseView !== 'factory') {
    yard.canvas = null;
    $('homebase').innerHTML = switcher + '<div class="panel base-head yard-head" id="yard-head"></div>' + nav +
      (baseView === 'industry' ? IndustryPanel.render()
        : baseView === 'terraforming' ? baseTerraforming()
        : baseView === 'fleet' ? baseFleet()
          : baseView === 'routes' ? baseRoutes()
            : baseView === 'market' ? baseMarket()
              : baseProgression());
    $('yard-head').innerHTML = yardHead();
    if (baseView === 'terraforming') drawPersonalTerraformGlobe();
    return;
  }
  $('homebase').innerHTML = switcher + '<div class="panel base-head yard-head" id="yard-head"></div>' + nav +
    '<div class="yard-layout"><section class="panel yard-stage" aria-label="Colony plot"><div class="yard-tools" id="yard-tools"></div>' +
    '<div class="yard-canvas-wrap"><canvas id="yard-canvas" tabindex="0" aria-label="Colony plot. Drag to pan, scroll to zoom, click a facility to inspect it. With keyboard focus, use the arrow keys and Enter."></canvas>' +
    yardCanvasHud() + '</div>' +
    '<div id="yard-strip" class="yard-strip"></div></section><aside class="panel yard-inspector" id="yard-inspector" tabindex="-1"></aside></div>';
  bindYard($('yard-canvas'));
  yard.camera = yard.userCamera ? yard.camera : null;
  renderYardPanels();
  startYard();
}

// ---------- Clan base ----------
let yardOwner = null;
let clanSubView = 'plot'; // 'plot' | 'drydock' | 'ops' | 'treasury'
let terraformPreviewStage = null; // null = current actual stage, or 0..3 when previewing a stage
const drydockSprites = new Map();
const escClan = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function getDrydockSprite(src) {
  if (!src) return null;
  let entry = drydockSprites.get(src);
  if (!entry) {
    const img = new Image();
    entry = { img, loaded: false };
    img.onload = () => {
      entry.loaded = true;
      if (yard.canvas?.isConnected) withYardState(() => drawYard(performance.now()));
    };
    img.src = src;
    drydockSprites.set(src, entry);
  }
  return entry.loaded ? entry.img : null;
}

function withYardState(fn) {
  if (yardOwner || baseView !== 'clan' || !state.clan?.base) return fn();
  yardOwner = state;
  state = FrontierClan.proxy(yardOwner, yardOwner.clan.base);
  try { return fn(); } finally { state = yardOwner; yardOwner = null; }
}
const clanCan = key => !!(yardOwner || state).clan?.perms?.includes(key);
function clanCommandFor(command) {
  if (view === 'homebase' && baseView === 'clan' && /^base-(build|place|produce|store|load|v2-build|v2-upgrade|v2-place)$/.test(command.type)) {
    return { ...command, type: 'clan-' + command.type };
  }
  return command;
}
function baseNav() {
  const v2 = isPersonalV2() ? colonyV2() : null;
  const tfTag = v2 ? (v2.tfJob ? ' · Active' : ' · ' + v2.tfStage + '/4') : '';
  const sysTag = v2 ? ' · ' + FrontierColony.allColonies(state).length + '/' + Math.max(1, FrontierColony.systemEligiblePlanets(state).length) : '';
  const tabs = {
    factory: 'Colony plot',
    industry: 'Industry',
    terraforming: 'Terraforming' + tfTag,
    fleet: 'Fleet & shipyard',
    routes: 'Routes',
    market: 'Market',
    progression: 'System' + sysTag,
  };
  return '<nav class="tabs base-tabs" aria-label="Personal homebase views">' + Object.entries(tabs).map(([id, name]) => button(name, 'base-tab', id, '', 'aria-pressed="' + (baseView === id) + '"')).join('') + '</nav>';
}

const ledgerVerbs = {
  expand: 'funded the Planet layer expansion with',
  terraform: 'funded a terraforming stage with',
  'raid-repelled': 'repelled a raid and recovered',
  'raid-lost': 'lost a raid:',
  charter: 'chartered the base with',
  unload: 'unloaded',
  donate: 'donated',
  load: 'took from stores',
  build: 'started construction for',
  place: 'moved a facility',
  produce: 'queued production for',
  store: 'stored',
  refit: 'refitted for',
  paint: 'repainted',
  repair: 'repaired a clan vessel for',
  rearm: 'restocked magazines for',
  'drydock-keel': 'laid down a capital keel',
  'drydock-fund': 'funded the Capital Drydock with',
  'drydock-cancel': 'cancelled drydock order & refunded',
  'drydock-complete': 'launched from the Capital Drydock:',
  'ship-commission': 'commissioned clan vessel',
  'ship-return': 'berthed clan vessel',
  colonize: 'colonized a new clan world:',
  'dyson-fund': 'funded the Stellar Dyson Sphere with',
};

function ledgerDelta(delta, action, system) {
  const parts = (delta?.resources || []).map((n, i) => n ? (n > 0 ? '+' : '') + n + ' ' + F.resources[i].toLowerCase() : '').filter(Boolean)
    .concat(Object.entries(delta?.items || {}).map(([id, n]) => (n > 0 ? '+' : '') + n + ' ' + (logistics.items[id] || id).toLowerCase()));
  // Existing colonization entries store the planet's canonical name in the ship field.
  if (delta?.ship) parts.push(escClan(action === 'colonize' && system ? orbitalName(system, delta.ship) : delta.ship));
  if (delta?.planet) parts.push(escClan(system ? orbitalName(system, delta.planet) : delta.planet));
  return parts.join(' · ');
}

function clanLedger() {
  const clan = (yardOwner || state).clan;
  const rows = clan?.ledger || [];
  if (!rows.length) return '<p class="subtle">No activity logged yet.</p>';
  return '<ol class="clan-ledger">' + rows.map(row => '<li><span><b>' + escClan(row.pilot || (row.action.startsWith('raid') ? 'Clan defense' : row.action === 'drydock-complete' ? 'Capital Drydock' : 'Former member')) + '</b> ' + (ledgerVerbs[row.action] || escClan(row.action)) + '</span><span class="clan-delta">' +
    ledgerDelta(row.delta, row.action, clan.base?.system) + '</span><small>' + new Date(row.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) + '</small></li>').join('') + '</ol>';
}

function clanSubNav(base) {
  const real = yardOwner || state;
  const v2 = FrontierClan.ensureClanV2(real, base, Date.now());
  const dd = base.drydock;
  const fleetCnt = FrontierClan.fleetUsed(base);
  const fleetCap = FrontierClan.fleetCapacity(base);
  const ddTag = dd
    ? (dd.phase === 'building' ? ' · Building' : ' · ' + Math.round(FrontierClan.drydockProgress(dd).fundingPct * 100) + '%')
    : (fleetCnt ? ' · ' + fleetCnt + '/' + fleetCap : '');
  const tfTag = v2 ? (v2.tfJob ? ' · Active' : ' · ' + (v2.tfStage || 0) + '/4') : '';
  const defTag = base.raid ? ' · RAID' : '';
  const mastery = FrontierClan.systemMastery(real, base);
  const sysTag = ' · ' + mastery.masteryPct + '%';
  const tabs = [
    ['plot', 'Colony plot'],
    ['drydock', 'Capital drydock' + ddTag],
    ['terraforming', 'Terraforming' + tfTag],
    ['defense', 'Defense' + defTag],
    ['system', 'System & Dyson' + sysTag],
    ['treasury', 'Treasury'],
  ];
  return '<nav class="tabs clan-subtabs" aria-label="Clan base sections">' +
    tabs.map(([id, label]) => button(label, 'clan-tab', id, '', 'aria-pressed="' + (clanSubView === id) + '"' + (id === 'defense' && base.raid ? ' class="clan-tab-alert"' : ''))).join('') +
    '</nav>';
}

function clanHead() {
  const real = yardOwner || state, clan = real.clan, base = clan.base;
  const here = FrontierClan.landed(real, base), local = real.location === base.system;
  const stand = FrontierClan.proxy(real, base);
  const v2 = FrontierClan.ensureClanV2(real, base, Date.now());
  const grid = v2 ? FrontierColony.gridStats(stand) : logistics.grid(stand);
  const def = FrontierClan.defense(base);
  const rate = FrontierClan.planetYield(real, base);
  const partsCnt = logistics.availableItem(stand, 'parts');
  const repair = Math.ceil((F.modules.stats(real).hull - real.hullHP) / 4 * (F.career?.clanHas(base, 'clan-berths') ? 0.75 : 1));
  const rearm = logistics.rearmCost(real);
  const roleText = clan.leader ? 'Leader' : FrontierClan.roles[clan.role]?.name || 'Member';
  const flying = real.scoop ? 'Finish fuel collection first.' : real.battle ? 'Finish the engagement first.' : '';
  const pilotingClanShip = real.clanOrigin?.baseId === base.id;
  const flagship = (base.clanFleet || []).find(s => s.id === base.flagshipId) || base.deployedShips?.[base.flagshipId];
  const statusWord = here ? 'Landed' : local ? 'In orbit' : 'Remote';

  // Slim inline resource & vital icons (matching Personal yardHead)
  const resInline = '<div class="colony-res-inline">' +
    F.resources.map((name, i) =>
      '<span class="colony-res-item" title="Clan Treasury ' + name + '">' + materialIcon(i) + '<strong>' + base.resources[i] + '</strong>' +
      (rate[i] > 0 ? '<small>+' + (Math.round(rate[i] * 10) / 10) + '/h</small>' : '') + '</span>'
    ).join('') +
    '<span class="colony-res-item" title="Ship Parts in Clan Vault">' + statIcon('parts') + '<strong>' + partsCnt + '</strong></span>' +
    '<span class="colony-res-item' + (grid.draw >= grid.supply ? ' is-warn' : '') + '" title="Clan Power Grid">' + statIcon('grid') + '<strong>' + grid.draw + '/' + grid.supply + '</strong></span>' +
    '<span class="colony-res-item" title="Total Base Defense Rating">' + statIcon('defense') + '<strong>' + def.total + '</strong></span>' +
    '</div>';

  // Actionable ship buttons only (slim)
  const shipBtns = [];
  if (local && !here) {
    shipBtns.push(button('Land', 'clan-base-land', '', !clanCan('land') ? 'Your clan role cannot land here.' : flying, 'class="primary"'));
  } else if (here) {
    if (real.fuel < F.capacity(real)) shipBtns.push(button('Refuel', 'clan-base-refuel', '', '', 'class="primary"'));
    if (logistics.unloadable(real)) shipBtns.push(button('Unload', 'clan-base-unload', '', !clanCan('donate') ? 'Your clan role cannot unload here.' : '', 'class="primary"'));
    if (repair > 0) shipBtns.push(button('Repair · ' + repair, 'clan-base-repair', '',
      (pilotingClanShip && clanCan('stores') && base.resources[0] >= repair) || real.resources[0] >= repair ? '' : 'Not enough hull plates.'));
    if (rearm > 0) shipBtns.push(button('Restock · ' + rearm, 'clan-base-rearm', '',
      (clanCan('stores') && base.resources[0] >= rearm) || real.resources[0] >= rearm ? '' : 'Not enough hull plates.'));
    if (pilotingClanShip) {
      shipBtns.push(button('Berth ' + escClan(shipDisplayName()), 'clan-base-return-ship', '',
        logistics.hasCargo(real) || Object.keys(real.cargo?.goods || {}).length ? 'Unload all cargo first.' : real.passengerGroups?.length ? 'Disembark passengers first.' : '', 'class="primary"'));
    }
    shipBtns.push(button('Lift off', 'clan-base-launch', ''));
  }

  // Row 2: Colony v2 vitals + Habitability + System & Dyson Mastery
  let vitalsRow = '';
  if (v2) {
    const pop = Math.floor(v2.population || 0);
    const housing = FrontierColony.housingCapacity(stand);
    const habCap = FrontierColony.habitabilityCap(v2);
    const effCap = Math.min(housing, habCap);
    const popRate = FrontierColony.growthRatePerMin(stand);
    const tier = FrontierColony.tierForPop(pop);
    const nextTier = FrontierColony.nextTierForPop(pop);
    const habPct = FrontierColony.habitabilityPct(v2);
    const domes = FrontierColony.needsPressureDomes(v2);
    const tierPct = nextTier
      ? clamp01(((v2.population || 0) - tier.minPop) / Math.max(1, nextTier.minPop - tier.minPop))
      : 1;
    const mastery = FrontierClan.systemMastery(real, base);

    const popStatus = pop >= effCap
      ? (habCap <= housing
        ? '<button type="button" class="colony-cap-cta" data-action="clan-tab" data-value="terraforming">Habitability cap · Terraform →</button>'
        : '<button type="button" class="colony-cap-cta" data-action="yard-focus" data-value="habitat">Housing full · Upgrade Habitat →</button>')
      : '<span class="colony-pop-rate">+' + popRate.toFixed(1) + '/min</span>';

    const colonies = FrontierColony.allColonies(stand);
    const colSwitch = colonies.length > 1
      ? '<span class="colony-mini-switch">' + colonies.map(c => button(
        escClan(orbitalName(base.system, c.planet)),
        'clan-base-switch',
        c.planet,
        '',
        'aria-pressed="' + c.active + '"'
      )).join('') + '</span>'
      : '';

    vitalsRow = '<div class="colony-slim-vitals">' +
      '<div class="colony-vital-item"><em>Pop</em> <strong data-colony-pop>' + pop.toLocaleString() + '</strong><span class="subtle" data-colony-cap>/ ' + effCap.toLocaleString() + '</span> ' + popStatus + '</div>' +
      '<div class="colony-vital-item colony-vital-tier"><strong>T' + tier.tier + ' ' + tier.name + '</strong>' +
      '<progress class="colony-tier-bar colony-tier-bar-sm" max="1" value="' + tierPct.toFixed(3) + '"></progress>' +
      '<span class="subtle">' + tier.cols + '×' + tier.rows + ' · Max L' + tier.maxLevel + (nextTier ? ' · Next ' + nextTier.minPop.toLocaleString() : '') + '</span></div>' +
      '<div class="colony-vital-right">' +
      '<button type="button" class="colony-vital-hab" data-action="clan-tab" data-value="terraforming" title="Open Clan Terraforming">' +
      '<em>Habitability</em> <strong>' + habPct + '%</strong> · Stage ' + (v2.tfStage || 0) + '/4 · ' + (v2.tfJob ? 'Active' : domes ? 'Dome' : 'Open air') + '</button>' +
      '<button type="button" class="colony-vital-hab colony-vital-dyson" data-action="clan-tab" data-value="system" title="Open System & Stellar Dyson Sphere">' +
      statIcon('dyson') + ' <em>Dyson</em> <strong>' + mastery.dysonStage + '/4</strong> · ' + mastery.masteryPct + '%</button>' +
      colSwitch +
      '</div></div>';
  }

  const raidBanner = base.raid
    ? '<div class="clan-raid-strip ' + (def.total >= base.raid.strength ? 'held' : 'alert') + '"><strong>Iron Reaver raid incoming</strong><span>Arrives in <strong data-base-clock="' + base.raid.arrivesAt + '">' + raidTime(base.raid.arrivesAt - Date.now()) + '</strong> · strength ' + base.raid.strength + ' vs defense ' + def.total + '</span>' +
      button('Open defense', 'clan-tab', 'defense') + '</div>'
    : '';

  const subtitle = escClan(orbitalName(base.system, base.planet)) + ' · ' + escClan(base.world) + ' · ' + escClan(systemName(F.recordAt(real.seed, base.system))) +
    ' · ' + statusWord + ' · ' + roleText + (flagship ? ' · ' + escClan(flagship.name) : '');

  return '<div class="colony-slim-top">' +
    '<div class="colony-slim-id"><h2>' + escClan(clan.name) + '</h2><span class="subtle">' + subtitle + '</span></div>' +
    resInline +
    (shipBtns.length ? '<div class="colony-slim-actions">' + shipBtns.join('') + '</div>' : '') +
    '</div>' + vitalsRow + raidBanner;
}

const raidTime = ms => { const m = Math.max(0, Math.ceil(ms / 60000)); return m >= 60 ? Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min' : m + ' min'; };

function clanDrydockView() {
  const real = yardOwner || state, clan = real.clan, base = clan.base, C = FrontierClan;
  const stand = C.proxy(real, base);
  const here = C.landed(real, base);
  const shipyardLvl = base.buildings?.shipyard || 0;
  const layer = C.layerOf(base);
  const fleet = base.clanFleet || [];
  const deployed = Object.values(base.deployedShips || {});
  const fleetCap = C.fleetCapacity(base);
  const fleetUsed = C.fleetUsed(base);
  const dd = base.drydock;
  const debug = F.debugMode(real);
  const partsOnHand = logistics.availableItem(stand, 'parts');
  const pilotingClanShip = real.clanOrigin?.baseId === base.id;

  // Top section: Active slipway OR Large Ship Builder catalog
  let slipwayHtml = '';
  if (dd) {
    const spec = C.capitalSpec(dd.hull);
    const prog = C.drydockProgress(dd);
    const pct = dd.phase === 'building'
      ? Math.round(clamp01((Date.now() - dd.startedAt) / Math.max(1, dd.endsAt - dd.startedAt)) * 100)
      : Math.round(prog.fundingPct * 100);
    const contributors = Object.entries(dd.contributors || {});
    const contribHtml = contributors.length
      ? '<div class="drydock-contribs"><span class="drydock-contribs-label">Contributors</span>' + contributors.map(([pilot, c]) => {
        const tot = (c.resources || []).reduce((a, b) => a + b, 0);
        return '<span class="drydock-contrib-item"><b>' + escClan(pilot) + '</b> · ' + tot + ' mat' + (c.parts ? ' · ' + c.parts + ' parts' : '') + '</span>';
      }).join('') + '</div>'
      : '';

    let controlsHtml = '';
    if (dd.phase === 'funding') {
      const canSpend = clanCan('spend');
      const canDonate = clanCan('donate');
      const treasuryHasAny = prog.remaining.some((need, i) => need > 0 && (base.resources[i] || 0) > 0) || (prog.partsRemaining > 0 && partsOnHand > 0);
      const cargoHasAny = prog.remaining.some((need, i) => need > 0 && (logistics.components(real.cargo)[i] || 0) > 0) || (prog.partsRemaining > 0 && (real.cargo?.items?.parts || 0) > 0);
      const stockHasAny = prog.remaining.some((need, i) => need > 0 && (real.resources?.[i] || 0) > 0);
      const perResBtns = F.resources.map((name, i) => {
        if (prog.remaining[i] <= 0) return '';
        const step = Math.min(prog.remaining[i], i === 2 ? 20 : 100);
        const amt = Math.min(step, Math.floor(real.resources[i] || 0)) || step;
        return button('+' + amt + ' ' + name.toLowerCase(), 'clan-base-fund', 'stock:' + i + ':' + amt,
          !canDonate ? 'Your clan role cannot donate.' : (real.resources[i] || 0) < 1 ? 'No ' + name.toLowerCase() + ' in your homebase stock.' : '');
      }).filter(Boolean).join('');

      controlsHtml = '<div class="drydock-bars">' +
        F.resources.map((name, i) => {
          const have = dd.funded?.[i] || 0, req = dd.cost[i];
          const p = req > 0 ? Math.min(1, have / req) : 1;
          return '<div class="drydock-bar-row"><span class="mat-label">' + materialIcon(i) + ' ' + name + '</span><progress max="1" value="' + p.toFixed(3) + '"></progress><strong>' + have + ' / ' + req + '</strong></div>';
        }).join('') +
        '<div class="drydock-bar-row"><span class="mat-label">' + statIcon('parts') + ' Ship parts</span><progress max="1" value="' + (dd.partsNeed > 0 ? Math.min(1, (dd.partsFunded || 0) / dd.partsNeed) : 1).toFixed(3) + '"></progress><strong>' + (dd.partsFunded || 0) + ' / ' + dd.partsNeed + '</strong></div>' +
        '</div>' +
        '<div class="drydock-fund-box">' +
        '<div class="actions">' +
        button('Fund from Treasury', 'clan-base-fund', 'treasury', !canSpend ? 'Officers spend the clan treasury.' : !treasuryHasAny ? 'No matching treasury materials or parts.' : '', 'class="primary"') +
        button('Fund from Cargo', 'clan-base-fund', 'cargo', !canDonate ? 'Your role cannot donate.' : !here ? 'Land at the clan base first.' : !cargoHasAny ? 'No needed materials in cargo.' : '') +
        button('Fund from Home Stock', 'clan-base-fund', 'stock:all', !canDonate ? 'Your role cannot donate.' : !stockHasAny ? 'No needed materials in homebase stock.' : '') +
        perResBtns +
        (debug ? button('Debug: Launch', 'clan-base-fund', 'debug-instant', '', 'class="primary"') : '') +
        (canSpend ? button('Cancel keel', 'clan-base-keel-cancel', '') : '') +
        '</div></div>';
    } else {
      const rem = Math.max(0, dd.endsAt - Date.now());
      controlsHtml = '<div class="yard-progress"><span>Assembling hull</span><progress max="1" value="' +
        clamp01((Date.now() - dd.startedAt) / Math.max(1, dd.endsAt - dd.startedAt)).toFixed(3) + '"></progress><strong data-base-clock="' + dd.endsAt + '">' + baseTime(rem) + '</strong></div>' +
        '<p class="subtle">Shipyard L' + shipyardLvl + ' · automatically enters Clan Fleet berth upon completion.</p>';
    }

    slipwayHtml = '<section class="panel drydock-panel drydock-active">' +
      '<div class="drydock-stage-grid">' +
      '<div class="drydock-holo ' + (dd.phase === 'funding' ? 'phase-funding' : 'phase-building') + '">' +
      '<span class="drydock-holo-tag">' + (dd.phase === 'building' ? 'Assembly · ' + pct + '%' : 'Funding · ' + pct + '%') + '</span>' +
      '<img src="' + spec.art + '" alt="' + escClan(spec.name) + '">' +
      '<span class="drydock-holo-meta">L = ' + spec.length + (spec.pads ? ' · ' + spec.pads + ' hangar bays' : '') + ' · ' + spec.hardpoints + ' turrets</span>' +
      '</div>' +
      '<div class="drydock-details">' +
      '<div class="eyebrow">Active Slipway · Started by ' + escClan(dd.startedBy || 'Clan') + '</div>' +
      '<h3>' + escClan(dd.name) + ' <small>(' + escClan(spec.name) + ')</small></h3>' +
      '<p class="subtle">' + escClan(spec.summary) + '</p>' +
      controlsHtml + contribHtml +
      '</div></div></section>';
  } else {
    const cards = C.capitalOrder.map(tier => {
      const spec = C.capitalSpec(tier);
      const reason = C.keelQuote(real, base, tier, { leader: clan.leader, role: clan.role, permissions: {} }) ||
        (!clanCan('shipyard') && !clanCan('build') ? 'Officers with shipyard authority lay down capital keels.' : '');
      const buildTime = durationText(logistics.jobDuration(stand, 'shipyard', spec.time));
      const isCarrier = spec.hangar > 0;
      const reqs = [
        'Shipyard L' + spec.shipyardLevel,
        spec.layer === 'planet' ? 'Planet layer' : 'Outpost+',
        spec.garrison ? '+' + spec.garrison + ' def' : '',
      ].filter(Boolean).join(' · ');
      return '<article class="drydock-card' + (isCarrier ? ' drydock-card-carrier' : '') + '">' +
        '<div class="drydock-card-art"><img src="' + spec.art + '" alt="' + escClan(spec.name) + '" draggable="false">' +
        '<span class="drydock-scale-note">L = ' + spec.length + ' m · ' + spec.className + '</span></div>' +
        '<div class="drydock-card-head"><div><span class="drydock-role-tag">' + escClan(spec.classTag) + '</span><h4>' + escClan(spec.name) + '</h4></div>' +
        '<span class="drydock-req-note">' + reqs + '</span></div>' +
        '<p class="subtle">' + escClan(spec.summary) + '</p>' +
        '<dl class="drydock-specs">' +
        '<div><dt>Hull / Shield</dt><dd>' + logistics.hulls[tier].hull + ' / ' + (spec.shield || 0) + '</dd></div>' +
        '<div><dt>Cells / Slots</dt><dd>' + spec.cells + ' / ' + spec.inventorySlots + '</dd></div>' +
        '<div><dt>Mounts</dt><dd>' + spec.hardpoints + ' turrets' + (spec.largeHardpoints ? ' · ' + spec.largeHardpoints + ' forward' : '') + (isCarrier ? ' · ' + spec.hangar + ' hangar bays' : '') + '</dd></div>' +
        '<div><dt>Crew</dt><dd>' + (FrontierCrew.stockStaffing(tier).required-1) + ' included · ' + (spec.crew.max-spec.crew.required) + ' optional</dd></div>' +
        '<div><dt>Build time</dt><dd>' + (debug ? 'Instant' : buildTime) + '</dd></div>' +
        '</dl>' +
        '<p class="drydock-cost"><strong>Cost:</strong> ' + materials(spec.cost) + ' · ' + spec.parts + ' ship parts</p>' +
        '<form class="drydock-keel-form" data-clan-keel="' + tier + '">' +
        '<input type="text" name="shipName" maxlength="32" placeholder="' + escClan(clan.name.slice(0, 12) + ' ' + spec.name) + '" aria-label="Vessel name"' + (reason ? ' disabled' : '') + '>' +
        '<button type="submit" class="' + (isCarrier ? 'primary' : '') + '"' + (reason ? ' disabled title="' + escClan(reason) + '"' : '') + '>' + (debug ? 'Launch now' : 'Lay down keel') + '</button>' +
        '</form>' +
        (reason ? reasonText(reason) : '') +
        '</article>';
    }).join('');

    slipwayHtml = '<section class="panel drydock-panel drydock-catalog">' +
      '<header class="drydock-panel-head"><div><div class="eyebrow">Large Ship Builder</div><h3>Capital Drydock</h3>' +
      '<p class="subtle">Lay down a capital hull keel and fund it together from treasury, cargo, or personal stock.</p></div>' +
      '<div class="clan-meta-strip"><span>Shipyard L' + shipyardLvl + '/3</span><span>' + C.layers[layer].name + ' layer</span><span>' + fleetUsed + '/' + fleetCap + ' berths</span><span>' + partsOnHand + ' parts</span></div></header>' +
      (!shipyardLvl ? '<div class="clan-raid alert" role="status"><b>Shipyard required</b><span>Build a Capital Shipyard on the Colony plot first (L2 unlocks Vanguard &amp; Bulk Hauler; L3 unlocks Bastion, capital ships &amp; carriers).</span>' +
        '<div class="actions">' + button('Open Colony plot', 'clan-tab', 'plot', '', 'class="primary"') + '</div></div>' : '') +
      '<div class="drydock-grid">' + cards + '</div></section>';
  }

  // Bottom section: Clan Fleet Roster (berthed + deployed)
  const berthedRows = fleet.map(ship => {
    const spec = C.capitalSpec(ship.hull) || { name: logistics.hulls[ship.hull]?.name || 'Vessel', art: shipOverheadArt(ship), garrison: 0 };
    const stats = F.modules.calculateShipStats(ship);
    const isFlagship = base.flagshipId === ship.id;
    const commReason = !clanCan('shipyard') ? 'Requires shipyard permission.' :
      !here ? 'Land at the clan base to take command.' :
      pilotingClanShip ? 'Return your current clan vessel first.' :
      logistics.hasCargo(real) || Object.keys(real.cargo?.goods || {}).length ? 'Unload your ship’s cargo first.' :
      real.passengerGroups?.length ? 'Disembark passengers first.' : '';
    const contribCount = Object.keys(ship.contributors || {}).length;
    return '<article class="clan-ship-card' + (isFlagship ? ' is-flagship' : '') + '">' +
      '<img class="clan-ship-thumb" src="' + (spec.art || shipOverheadArt(ship)) + '" alt="' + escClan(ship.name) + '">' +
      '<div class="clan-ship-meta">' +
      '<h4>' + escClan(ship.name) + (isFlagship ? ' <span class="flagship-badge">Flagship</span>' : '') + '</h4>' +
      '<p>' + escClan(spec.name) + ' · ' + escClan(ship.id) + ' · Hull ' + (ship.hullHP ?? stats.hull) + '/' + stats.hull + ' · ' + stats.range + ' ly · ' + stats.draw + '/' + stats.supply + ' power' +
      (spec.garrison ? ' · +' + spec.garrison + ' defense' : '') + '</p>' +
      '<p class="subtle">Built by ' + escClan(ship.builtBy || 'Clan') + (contribCount > 1 ? ' +' + (contribCount - 1) : '') + ' · Berthed &amp; crew-ready</p>' +
      '</div>' +
      '<div class="actions clan-ship-actions">' +
      button('Take command', 'clan-base-commission', ship.id, commReason, 'class="primary"') +
      (!isFlagship && clanCan('shipyard') ? button('Set flagship', 'clan-base-flagship', ship.id) : '') +
      '</div></article>';
  }).join('');

  const deployedRows = deployed.map(entry => {
    const spec = C.capitalSpec(entry.hull) || { name: logistics.hulls[entry.hull]?.name || 'Vessel', art: hullSprite(logistics.hulls[entry.hull]?.id) };
    const isFlagship = base.flagshipId === entry.id;
    return '<article class="clan-ship-card is-deployed">' +
      '<img class="clan-ship-thumb" src="' + spec.art + '" alt="' + escClan(entry.name) + '">' +
      '<div class="clan-ship-meta">' +
      '<h4>' + escClan(entry.name) + ' <span class="deployed-badge">Deployed</span>' + (isFlagship ? ' <span class="flagship-badge">Flagship</span>' : '') + '</h4>' +
      '<p>' + escClan(spec.name) + ' · ' + escClan(entry.id) + ' · Piloted by <b>' + escClan(entry.pilot) + '</b></p>' +
      '</div>' +
      '<div class="actions clan-ship-actions">' +
      (real.clanOrigin?.shipId === entry.id && here
        ? button('Return to berth', 'clan-base-return-ship', '', logistics.hasCargo(real) ? 'Unload cargo first.' : '', 'class="primary"')
        : '<span class="subtle">Active patrol</span>') +
      '</div></article>';
  }).join('');

  const garrison = C.garrisonDefense(base);
  const fleetHtml = '<section class="panel drydock-panel clan-fleet-panel">' +
    '<header class="drydock-panel-head"><div><h3>Clan Fleet &amp; Berths</h3>' +
    '<p class="subtle">Berthed ships add ' + (garrison ? '+' + garrison + ' raid defense' : 'orbital garrison defense') + '. Land at the clan base to command; invite clanmates via Social as turret crew.</p></div>' +
    '<div class="clan-meta-strip"><span>' + fleetUsed + ' / ' + fleetCap + ' Berths</span><span>' + fleet.length + ' Berthed</span><span>' + deployed.length + ' Deployed</span></div></header>' +
    (berthedRows || deployedRows
      ? '<div class="clan-fleet-list">' + berthedRows + deployedRows + '</div>'
      : '<p class="detail-note">No capital vessels berthed yet. Lay down a keel above to launch your first ship.</p>') +
    '</section>';

  return '<div class="clan-drydock-wrap">' + slipwayHtml + fleetHtml + '</div>';
}

// What this kind of world gives the colony built on it.
function biomeBonusLine() {
  const bonus = FrontierColony.biomeBonus(state);
  return bonus ? '<p class="subtle"><strong>' + escClan(bonus.label) + ':</strong> ' + escClan(bonus.summary) + '</p>' : '';
}

// ---------- Clan Base v2 Terraforming, Stellar Dyson Sphere & System Mastery ----------
function clanTerraformingView() {
  const real = yardOwner || state, base = real.clan.base;
  const v2 = colonyV2();
  if (!v2) return '';
  const profile = FrontierColony.worldProfile(v2.originalWorld || base.world) || FrontierColony.ELIGIBLE_WORLDS.Rocky;
  const stage = v2.tfStage || 0;
  const shown = personalTfPreview !== null ? clamp(personalTfPreview, 0, 4) : stage;
  const next = FrontierColony.nextTerraformStage(v2);
  const debug = F.debugMode(real);
  const rawQuote = FrontierColony.terraformQuote(state);
  const quote = (!clanCan('spend') ? 'Officers spend the clan treasury on terraforming.' : '') ||
    (rawQuote ? rawQuote.replace(/homebase stock/gi, 'clan treasury') : '');
  const curTier = FrontierColony.tierForPop(Math.floor(v2.population || 0));
  const habPct = FrontierColony.habitabilityPct(v2);
  const domes = FrontierColony.needsPressureDomes(v2);
  const rate = FrontierClan.planetYield(real, base);
  const now = Date.now();

  const stageBtns = [0, 1, 2, 3, 4].map(n => {
    const done = stage >= n;
    const isCur = stage === n;
    const isShown = shown === n;
    const stName = n === 0 ? 'Raw surface' : profile.stages[n - 1].title;
    const cap = FrontierColony.HABITABILITY_CAPS[n];
    return '<button type="button" class="tf-node' + (done ? ' is-done' : '') + (isCur ? ' is-current' : '') + (isShown ? ' is-preview' : '') +
      '" data-action="colony-tf-preview" data-value="' + n + '" aria-pressed="' + isShown + '">' +
      '<span class="tf-dot">' + n + '</span><b>' + stName + '</b><small>Cap ' + cap.toLocaleString() + ' pop</small></button>';
  }).join('');

  const trackRows = profile.tracks.map(tr => {
    const key = tr.id;
    const clsKey = key === 'land' ? 'water' : key;
    const val = Math.round(v2.tracks[key] || 0);
    const delta = next && next.delta[key] ? next.delta[key] : 0;
    return '<div class="colony-track-row">' +
      '<div class="colony-track-head"><strong>' + tr.name + '</strong><span>' + val + '%' + (delta ? ' <em>+' + delta + '%</em>' : '') + '</span></div>' +
      '<div class="colony-track-bar"><div class="colony-track-fill is-' + clsKey + '" style="width:' + val + '%"></div>' +
      (delta ? '<div class="colony-track-next" style="left:' + val + '%;width:' + Math.min(100 - val, delta) + '%"></div>' : '') +
      '</div></div>';
  }).join('');

  let stageActionHtml = '';
  const shieldBonus = FrontierColony.shieldHabitabilityBonus(v2);
  const tfMods = FrontierColony.terraformModifiers(state);
  if (v2.tfJob) {
    const span = Math.max(1, v2.tfJob.endsAt - v2.tfJob.startedAt);
    const pct = clamp01((now - v2.tfJob.startedAt) / span);
    const targetCap = FrontierColony.HABITABILITY_CAPS[v2.tfJob.stage] + shieldBonus;
    stageActionHtml = '<div class="colony-stage-card is-running">' +
      '<div class="eyebrow">Clan Terraforming Stage ' + v2.tfJob.stage + ' Active</div>' +
      '<h4>' + escClan(v2.tfJob.title) + '</h4>' +
      '<p class="subtle">When complete, habitability ceiling rises to <strong>' + targetCap.toLocaleString() + ' colonists</strong>, extraction yield rises +25%, and the world visibly transforms.</p>' +
      '<div class="yard-progress" data-yard-lane="terraform"><span>Stage ' + v2.tfJob.stage + ' of 4</span><progress max="1" value="' + pct.toFixed(3) + '"></progress>' +
      '<strong data-base-clock="' + v2.tfJob.endsAt + '">' + baseTime(v2.tfJob.endsAt - now) + '</strong></div></div>';
  } else if (next) {
    const nextCap = FrontierColony.HABITABILITY_CAPS[stage + 1] + shieldBonus;
    const curCap = FrontierColony.HABITABILITY_CAPS[stage] + shieldBonus;
    const effCost = FrontierColony.effectiveTerraformCost(state, next);
    const effTime = FrontierColony.effectiveTerraformTime(state, next);
    const fuelPart = next.fuel ? ' · ' + next.fuel + ' ship fuel' : '';
    const modBits = [
      tfMods.speedDiscount > 0 ? '−' + Math.round(tfMods.speedDiscount * 100) + '% timer' : '',
      tfMods.costDiscount > 0 ? '−' + Math.round(tfMods.costDiscount * 100) + '% cost' : '',
    ].filter(Boolean).join(', ');
    const costStr = debug ? 'Instant · No materials (Debug)' : materials(effCost) + fuelPart + ' · ' + durationText(effTime) + (modBits ? ' (' + modBits + ')' : '');
    stageActionHtml = '<div class="colony-stage-card">' +
      '<div class="eyebrow">Next Clan Terraforming Stage · ' + (stage + 1) + ' of 4</div>' +
      '<h4>' + escClan(next.title) + '</h4>' +
      '<p class="subtle">' + escClan(next.desc) + ' Funded from the Clan Treasury.</p>' +
      '<div class="colony-stage-meta">' +
      '<div><span>Habitability ceiling</span><strong>' + curCap.toLocaleString() + ' → ' + nextCap.toLocaleString() + ' pop</strong></div>' +
      '<div><span>Treasury cost &amp; timer</span><strong>' + costStr + '</strong></div>' +
      '</div>' +
      '<div class="actions">' + button('Start Stage ' + (stage + 1) + ' · ' + next.title, 'clan-base-terraform', '', quote, 'class="primary"') + '</div>' +
      reasonText(quote) + '</div>';
  } else {
    stageActionHtml = '<div class="colony-stage-card is-complete">' +
      '<div class="eyebrow">Planetary Terraforming Complete</div>' +
      '<h4>Living Biosphere · Stage 4 / 4</h4>' +
      '<p class="subtle">Open breathable atmosphere established (+100% extraction yield). Grow population to <strong>1,600 (Metropolis)</strong> to complete this world toward 100% Clan System Mastery.</p></div>';
  }

  const yieldRow = '<div class="clan-yield-row">' +
    F.resources.map((name, i) => '<div class="clan-yield-cell"><span class="mat-label">' + materialIcon(i) + ' ' + name + '</span><strong>+' + (Math.round(rate[i] * 10) / 10) + '<small>/h</small></strong></div>').join('') +
    '</div>';

  const ladder = FrontierColony.TIERS.map(t => {
    const reached = curTier.tier >= t.tier;
    const active = curTier.tier === t.tier;
    return '<div class="colony-ladder-step' + (reached ? ' is-reached' : '') + (active ? ' is-active' : '') + '">' +
      '<span class="colony-ladder-num">Tier ' + t.tier + '</span>' +
      '<strong>' + t.name + '</strong>' +
      '<small>' + t.minPop.toLocaleString() + '+ pop</small>' +
      '<small>' + t.cols + '×' + t.rows + ' ring · Max L' + t.maxLevel + '</small>' +
      '</div>';
  }).join('');

  return '<div class="colony-tf-layout">' +
    '<section class="panel colony-tf-globe-card">' +
    '<div class="eyebrow">' + escClan(v2.originalWorld || base.world) + '</div>' +
    '<h3>' + escClan(orbitalName(base.system, base.planet)) + '</h3>' +
    '<p class="subtle">' + escClan(profile.short) + '</p>' +
    biomeBonusLine() +
    '<div class="colony-tf-canvas-wrap"><canvas id="personal-tf-canvas" width="216" height="216" aria-label="Orbital terraforming preview stage ' + shown + ' of 4"></canvas>' +
    '<span class="tf-globe-caption">' + (shown !== stage ? 'Preview · ' : '') + 'Stage ' + shown + ' of 4 · ' + (shown === 0 ? 'Raw surface' : profile.stages[shown - 1].title) + '</span></div>' +
    '<div class="colony-tf-status-row"><div><span>Habitability</span><strong>' + habPct + '%</strong></div><div><span>Atmosphere</span><strong>' + (domes ? 'Pressure domes' : 'Open air') + '</strong></div></div>' +
    yieldRow +
    '</section>' +
    '<section class="panel colony-tf-console">' +
    '<div class="eyebrow">Clan Planetary Terraforming Tracks</div>' +
    '<div class="colony-tracks">' + trackRows + '</div>' +
    '<div class="tf-track colony-tf-nodes" role="group" aria-label="Preview terraforming stages">' + stageBtns + '</div>' +
    stageActionHtml +
    '</section>' +
    '</div>' +
    '<section class="panel colony-ladder-panel">' +
    '<header class="clan-panel-head"><div><div class="eyebrow">Colony Growth &amp; Expanding Rings</div><h3>Clan Colony Tier Progression</h3></div><span class="clan-layer-tag">Population decides tier</span></header>' +
    '<div class="colony-tier-ladder">' + ladder + '</div>' +
    '</section>';
}

// Live procedural Stellar Dyson Sphere visualizer (Stages 0..4 around the claimed system's star)
function drawDysonCanvas() {
  const canvas = $('clan-dyson-canvas');
  const real = yardOwner || state;
  const base = real?.clan?.base;
  if (!canvas || !base) return;
  const dyson = FrontierClan.ensureDyson(base);
  const stage = dyson.stage || 0;
  const prog = FrontierClan.dysonProgress(base);
  const sysRec = F.recordAt(real.seed, base.system);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = 224;
  if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
    canvas.width = size * dpr;
    canvas.height = size * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2, cy = size / 2, sr = 36;
  const rng = seeded('dyson-star:' + base.system);

  // Deep starfield
  const bg = ctx.createRadialGradient(cx, cy, 8, cx, cy, size * 0.65);
  bg.addColorStop(0, 'rgba(255,196,92,0.16)');
  bg.addColorStop(0.5, 'rgba(18,28,46,0.65)');
  bg.addColorStop(1, 'rgba(7,10,16,0.98)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = 'rgba(225,238,255,' + (0.16 + rng() * 0.45).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(rng() * size, rng() * size, 0.5 + rng() * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stellar corona glow
  const starHex = sysRec?.star?.color || '#ffcf74';
  const corona = ctx.createRadialGradient(cx, cy, sr * 0.4, cx, cy, sr * 2.45);
  corona.addColorStop(0, '#fff7de');
  corona.addColorStop(0.28, starHex);
  corona.addColorStop(0.58, 'rgba(246,168,68,0.24)');
  corona.addColorStop(1, 'rgba(246,168,68,0)');
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(cx, cy, sr * 2.45, 0, Math.PI * 2);
  ctx.fill();

  // Back arcs of Dyson lattice (behind star)
  const drawOrbitRing = (rx, ry, rot, color, lw, dash = []) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };
  const drawFrontOrbitRing = (rx, ry, rot, color, lw, dash = []) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI);
    ctx.stroke();
    ctx.restore();
  };

  // Faint blueprint guide ring when stage 0
  drawOrbitRing(sr * 1.9, sr * 0.62, -0.22, 'rgba(240,188,104,0.22)', 1, [4, 4]);
  if (stage >= 1) drawOrbitRing(sr * 1.9, sr * 0.62, -0.22, 'rgba(240,196,112,0.55)', 2.4);
  if (stage >= 2) drawOrbitRing(sr * 1.95, sr * 0.72, 0.42, 'rgba(126,226,192,0.52)', 2);
  if (stage >= 3) {
    drawOrbitRing(sr * 1.85, sr * 1.55, -0.18, 'rgba(130,208,255,0.45)', 1.8);
    drawOrbitRing(sr * 1.85, sr * 1.55, 0.92, 'rgba(240,196,112,0.42)', 1.6);
  }

  // Stellar photosphere
  const starGrad = ctx.createRadialGradient(cx - sr * 0.25, cy - sr * 0.25, sr * 0.1, cx, cy, sr);
  starGrad.addColorStop(0, '#fffdf2');
  starGrad.addColorStop(0.55, starHex);
  starGrad.addColorStop(1, '#c76822');
  ctx.fillStyle = starGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, sr, 0, Math.PI * 2);
  ctx.fill();

  // Stage 4: Hexagonal Dyson Shell enclosure facets glowing around star
  if (stage >= 4) {
    ctx.save();
    ctx.strokeStyle = 'rgba(126,226,192,0.72)';
    ctx.fillStyle = 'rgba(14,26,38,0.42)';
    ctx.lineWidth = 1.3;
    const shellR = sr * 1.58;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 12;
      const x = cx + Math.cos(a) * shellR, y = cy + Math.sin(a) * shellR;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner energy aperture conduits
    ctx.strokeStyle = 'rgba(255,214,122,0.65)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (sr * 1.06), cy + Math.sin(a) * (sr * 1.06));
      ctx.lineTo(cx + Math.cos(a) * shellR, cy + Math.sin(a) * shellR);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Front arcs & collector nodes
  const liveFrac = stage < 4 ? prog.fundingPct : 1;
  drawFrontOrbitRing(sr * 1.9, sr * 0.62, -0.22, stage >= 1 ? '#f3c46e' : 'rgba(240,188,104,' + (0.25 + liveFrac * 0.55).toFixed(2) + ')', stage >= 1 ? 2.8 : 1.5, stage >= 1 ? [] : [5, 4]);
  if (stage >= 2) drawFrontOrbitRing(sr * 1.95, sr * 0.72, 0.42, '#7ee2c0', 2.2);
  if (stage >= 3) {
    drawFrontOrbitRing(sr * 1.85, sr * 1.55, -0.18, 'rgba(130,214,255,0.75)', 2);
    drawFrontOrbitRing(sr * 1.85, sr * 1.55, 0.92, 'rgba(244,198,112,0.68)', 1.8);
  }

  // Collector satellite beacons along active orbit
  const satCount = stage === 0 ? Math.max(2, Math.round(liveFrac * 8)) : 8 + stage * 5;
  for (let i = 0; i < satCount; i++) {
    const a = (i / satCount) * Math.PI * 2 + 0.3;
    const rx = sr * 1.9, ry = sr * 0.62, rot = -0.22;
    const ex = Math.cos(a) * rx, ey = Math.sin(a) * ry;
    const sx = cx + ex * Math.cos(rot) - ey * Math.sin(rot);
    const sy = cy + ex * Math.sin(rot) + ey * Math.cos(rot);
    ctx.fillStyle = i % 2 === 0 ? '#ffe5a3' : '#8ef0d0';
    ctx.beginPath();
    ctx.arc(sx, sy, stage >= 2 ? 2.1 : 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function clanSystemDysonView() {
  const real = yardOwner || state, clan = real.clan, base = clan.base, C = FrontierClan;
  const stand = C.proxy(real, base);
  const here = C.landed(real, base);
  const debug = F.debugMode(real);
  const sysRec = F.recordAt(real.seed, base.system);
  const sys = F.generateSystem(real.seed, sysRec);
  const mastery = C.systemMastery(real, base);
  const dyson = C.ensureDyson(base);
  const prog = C.dysonProgress(base);
  const nextStage = prog.next;
  const canSpend = clanCan('spend');
  const canDonate = clanCan('donate');

  // Dyson stage pills / nodes
  const dysonStagesHtml = C.DYSON_STAGES.map(st => {
    const done = dyson.stage >= st.stage;
    const active = dyson.stage + 1 === st.stage;
    return '<div class="dyson-stage-step' + (done ? ' is-done' : active ? ' is-active' : '') + '">' +
      '<span class="dyson-stage-num">Stage ' + st.stage + '</span>' +
      '<strong>' + escClan(st.title || st.name) + '</strong>' +
      '<small>' + escClan(st.bonus) + '</small></div>';
  }).join('');

  let dysonFundingHtml = '';
  if (nextStage) {
    const partsOnHand = logistics.availableItem(stand, 'parts');
    const treasuryHasAny = prog.remaining.some((need, i) => need > 0 && (base.resources[i] || 0) > 0) || (prog.partsRemaining > 0 && partsOnHand > 0);
    const cargoHasAny = prog.remaining.some((need, i) => need > 0 && (logistics.components(real.cargo)[i] || 0) > 0) || (prog.partsRemaining > 0 && (real.cargo?.items?.parts || 0) > 0);
    const stockHasAny = prog.remaining.some((need, i) => need > 0 && (real.resources?.[i] || 0) > 0);
    const bars = F.resources.map((name, i) => {
      const have = dyson.funded?.[i] || 0, req = nextStage.cost[i] || 0;
      const p = req > 0 ? Math.min(1, have / req) : 1;
      return '<div class="drydock-bar-row"><span class="mat-label">' + materialIcon(i) + ' ' + name + '</span><progress max="1" value="' + p.toFixed(3) + '"></progress><strong>' + have + ' / ' + req + '</strong></div>';
    }).join('') +
      (nextStage.parts ? '<div class="drydock-bar-row"><span class="mat-label">' + statIcon('parts') + ' Ship parts</span><progress max="1" value="' + Math.min(1, (dyson.partsFunded || 0) / nextStage.parts).toFixed(3) + '"></progress><strong>' + (dyson.partsFunded || 0) + ' / ' + nextStage.parts + '</strong></div>' : '');
    const contribs = Object.entries(dyson.contributors || {});
    const contribHtml = contribs.length
      ? '<div class="drydock-contribs"><span class="drydock-contribs-label">Dyson Builders</span>' + contribs.map(([pilot, c]) => {
        const resArr = Array.isArray(c) ? c : (c?.resources || []);
        const tot = resArr.reduce((a, b) => a + b, 0);
        const pts = !Array.isArray(c) ? (c?.parts || 0) : 0;
        return '<span class="drydock-contrib-item"><b>' + escClan(pilot) + '</b> · ' + tot + ' mat' + (pts ? ' · ' + pts + ' parts' : '') + '</span>';
      }).join('') + '</div>'
      : '';
    dysonFundingHtml = '<div class="eyebrow">Stage ' + nextStage.stage + ' of 4 · ' + Math.round(prog.fundingPct * 100) + '% Funded</div>' +
      '<h4>' + escClan(nextStage.title || nextStage.name) + '</h4>' +
      '<p class="subtle">Reward: <strong>' + escClan(nextStage.bonus) + '</strong>. All clan members can contribute from Treasury, Cargo, or Homebase Stock.</p>' +
      '<div class="drydock-bars">' + bars + '</div>' +
      '<div class="actions">' +
      button('Fund from Treasury', 'clan-base-dyson-fund', 'treasury', !canSpend ? 'Officers spend the clan treasury.' : !treasuryHasAny ? 'No matching treasury materials or parts.' : '', 'class="primary"') +
      button('Fund from Cargo', 'clan-base-dyson-fund', 'cargo', !canDonate ? 'Your role cannot donate.' : !here ? 'Land at the clan base first.' : !cargoHasAny ? 'No needed materials or parts in cargo.' : '') +
      button('Fund from Home Stock', 'clan-base-dyson-fund', 'stock:all', !canDonate ? 'Your role cannot donate.' : !stockHasAny ? 'No needed materials in home stock.' : '') +
      (debug ? button('Debug: Complete stage', 'clan-base-dyson-fund', 'debug-instant', '', 'class="primary"') : '') +
      '</div>' + contribHtml;
  } else {
    dysonFundingHtml = '<div class="colony-stage-card is-complete"><div class="eyebrow">Stellar Megastructure Complete</div>' +
      '<h4>Complete Dyson Sphere · Stage 4 / 4</h4>' +
      '<p class="subtle">Star harnessed: +20 Grid power across clan worlds, +25% extraction yield, and Dyson requirement satisfied for Multi-System Clan Charters.</p></div>';
  }

  // System planets grid (colonize every eligible planet in the claimed system)
  const colonies = FrontierColony.allColonies(stand);
  const byPlanet = new Map(colonies.map(c => [c.planet, c]));
  const nextCheck = FrontierColony.nextPlanetStatus(stand);
  const canColonizePerm = clanCan('build');

  const planetCards = (sys.planets || []).filter(pl => !F.fieldBody(pl.type)).map(pl => {
    const settled = byPlanet.get(pl.name);
    const isElig = FrontierColony.isEligibleWorld(pl.type);
    const profile = isElig ? FrontierColony.worldProfile(pl.type) : null;
    if (settled) {
      const cv = settled.v2;
      const pop = Math.floor(cv?.population || settled.population || 0);
      const tier = FrontierColony.tierForPop(pop);
      const pct = FrontierColony.colonyCompletionPct(cv);
      const done = FrontierColony.isColonyComplete(cv);
      return '<article class="colony-world-card is-settled' + (settled.active ? ' is-active' : '') + '">' +
        '<div class="colony-world-head"><div><strong>' + escClan(orbitalName(sys, pl.name)) + '</strong><small>' + escClan(cv?.originalWorld || pl.type) + '</small></div>' +
        '<span class="colony-world-pct">' + (done ? '100% Complete' : pct + '%') + '</span></div>' +
        '<p class="subtle">Tier ' + tier.tier + ' ' + tier.name + ' · ' + pop.toLocaleString() + ' pop · Stage ' + (cv?.tfStage || 0) + '/4</p>' +
        '<progress class="colony-tier-bar" max="100" value="' + pct + '"></progress>' +
        '<div class="actions">' + (settled.active
          ? button('Active clan world', 'clan-tab', 'plot', '', 'aria-pressed="true"')
          : button('Switch to world', 'clan-base-switch', pl.name, '', 'class="primary"')) + '</div></article>';
    }
    if (isElig) {
      const blockReason = !canColonizePerm ? 'Officers expand clan colonies.' : (nextCheck.ok ? '' : nextCheck.reason);
      return '<article class="colony-world-card is-eligible">' +
        '<div class="colony-world-head"><div><strong>' + escClan(orbitalName(sys, pl.name)) + '</strong><small>' + escClan(pl.type) + '</small></div>' +
        '<span class="colony-world-pct">' + (!blockReason ? 'Ready' : 'Locked') + '</span></div>' +
        '<p class="subtle">' + escClan(profile.short) + '</p>' +
        '<div class="actions">' + button('Colonize for clan', 'clan-base-colonize', pl.name, blockReason, !blockReason ? 'class="primary"' : '') + '</div>' +
        (blockReason ? reasonText(blockReason) : '') + '</article>';
    }
    return '<article class="colony-world-card is-ineligible">' +
      '<div class="colony-world-head"><div><strong>' + escClan(orbitalName(sys, pl.name)) + '</strong><small>' + escClan(pl.type) + '</small></div>' +
      '<span class="colony-world-pct">Ineligible</span></div>' +
      '<p class="subtle">Cannot support a terrestrial clan colony.</p></article>';
  }).join('');

  return '<section class="panel clan-mastery-panel">' +
    '<header class="clan-panel-head"><div><div class="eyebrow">Clan Galactic Expansion · Multi-System Mastery</div><h3>' + escClan(systemName(sysRec)) + ' · ' + mastery.masteryPct + '% Mastered</h3></div>' +
    '<span class="clan-layer-tag">' + (mastery.multiSystemUnlocked ? 'Multi-System Charter Unlocked' : 'Complete 100% to unlock next system') + '</span></header>' +
    '<div class="clan-mastery-strip">' +
    '<div><span>System Worlds</span><strong>' + mastery.completedPlanets + ' / ' + mastery.eligibleCount + ' completed</strong></div>' +
    '<div><span>Stellar Dyson Sphere</span><strong>Stage ' + mastery.dysonStage + ' / 4 (' + mastery.dysonPct + '%)</strong></div>' +
    '<div><span>Overall Mastery</span><strong>' + mastery.masteryPct + '%</strong></div>' +
    '</div>' +
    '<progress class="colony-tier-bar" max="100" value="' + mastery.masteryPct + '"></progress>' +
    '</section>' +
    '<section class="panel dyson-panel">' +
    '<div class="dyson-layout">' +
    '<div class="dyson-visual-col">' +
    '<div class="eyebrow">Stellar Megastructure</div>' +
    '<h3>' + escClan(sysRec?.star?.name || systemName(sysRec)) + ' Dyson Sphere</h3>' +
    '<canvas id="clan-dyson-canvas" width="224" height="224" aria-label="Stellar Dyson Sphere Stage ' + dyson.stage + ' of 4"></canvas>' +
    '<span class="tf-globe-caption">Stage ' + dyson.stage + ' of 4 · ' + (dyson.stage === 0 ? 'Unbuilt star' : (C.DYSON_STAGES[dyson.stage - 1].title || C.DYSON_STAGES[dyson.stage - 1].name)) + '</span>' +
    '</div>' +
    '<div class="dyson-console-col">' +
    '<div class="dyson-stage-list">' + dysonStagesHtml + '</div>' +
    dysonFundingHtml +
    '</div></div></section>' +
    '<section class="panel colony-system-panel">' +
    '<header class="clan-panel-head"><div><div class="eyebrow">Claimed System Worlds</div><h3>Colonize Every Eligible World</h3></div>' +
    '<span class="clan-layer-tag">' + mastery.settledPlanets + ' / ' + mastery.eligibleCount + ' settled</span></header>' +
    '<p class="subtle">Finish each clan world to <strong>100%</strong> (Terraforming Stage 4 + Metropolis at 1,600 pop) to unlock colonizing the next planet in ' + escClan(systemName(sysRec)) + '. Complete every eligible world plus Stage 4 Dyson Sphere to unlock Multi-System Clan Charters.</p>' +
    '<div class="colony-system-grid">' + planetCards + '</div>' +
    '</section>';
}

function clanDefense() {
  const real = yardOwner || state, clan = real.clan, base = clan.base, d = FrontierClan.defense(base), raid = base.raid, now = Date.now();
  const postures = Object.entries(FrontierClan.postures).map(([id, info]) => button(info.name, 'clan-base-posture', id,
    clanCan('command') ? (d.posture === id ? 'Current posture.' : '') : 'Officers set the defense posture.', 'aria-pressed="' + (d.posture === id) + '"')).join('');
  const sortieReason = !clanCan('defend') ? 'Your clan role cannot fly defense.' : real.location !== base.system ? 'Fly to the clan base system to defend it.' :
    real.weapon === null ? 'Install a weapon first.' : real.battle || real.scoop ? 'Finish the current flight action first.' : '';
  const stats = [
    ['Defense grid', d.grid],
    ['Shields', d.shield],
    ['Fleet garrison', d.garrison || 0],
    ['Drones', d.posture === 'intercept' ? d.droneValue + ' (' + d.drones + ')' : FrontierClan.droneCount(base) + ' stored'],
    ...(raid ? [['Sortie kills', d.killValue + ' (' + d.kills + ')']] : []),
    ...(d.veteranValue ? [['Veterans', '+' + d.veteranValue]] : []),
    ...(d.gridBonus ? [['Clan grid', '+' + d.gridBonus]] : []),
    ['Total defense', '<b>' + d.total + '</b>'],
  ];
  let status;
  if (raid) {
    const ready = d.total >= raid.strength;
    status = '<div class="clan-raid ' + (ready ? 'held' : 'alert') + '" role="status"><b>Iron Reaver raid incoming</b><span>Arrives in <strong data-base-clock="' + raid.arrivesAt + '">' + raidTime(raid.arrivesAt - now) + '</strong> · strength ' + raid.strength + ' vs defense ' + d.total + ' · ' + (ready ? 'holding' : 'at risk') + '</span></div>' +
      '<div class="actions">' + button('Fly defense sortie', 'clan-base-sortie', '', sortieReason, 'class="primary"') + '</div>';
  } else {
    const nextH = Math.max(1, Math.round((base.nextRaidAt - now) / 3600000));
    status = '<p class="subtle">Perimeter clear · next raid window in ~' + nextH + ' h (' + (FrontierClan.raidTiming.warning / 3600000) + ' h advance alert). Facilities are never destroyed.</p>';
  }
  const recent = (base.raidLog || []).slice(0, 3).map(r => '<li><span><b>' + (r.held ? 'Repelled' : 'Breached') + '</b> · ' + r.strength + ' vs ' + r.defense +
    (r.kills ? ' · ' + r.kills + ' downed' : '') + (r.held ? ' · salvage won' : ' · −' + r.share + '% stores') + '</span><small>' +
    new Date(r.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) + '</small></li>').join('');
  const test = clan.leader && F.debugMode(real) && !raid ? '<div class="actions">' + button('Test raid · 3 min', 'clan-base-raid-test', '') + '</div>' : '';
  return '<header class="clan-panel-head"><div><div class="eyebrow">Orbital Security</div><h3>Base Defense</h3></div><span class="clan-layer-tag">Rating ' + d.total + '</span></header>' +
    status + '<dl class="clan-defense-stats">' + stats.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>' +
    '<div class="clan-posture-block"><h4>Defense posture</h4><div class="actions clan-postures">' + postures + '</div><p class="subtle">' + FrontierClan.postures[d.posture].info + '</p></div>' +
    (recent ? '<h4>Recent raids</h4><ol class="clan-raids">' + recent + '</ol>' : '') + test;
}

function clanTreasuryView() {
  const real = yardOwner || state, clan = real.clan, base = clan.base;
  const stand = FrontierClan.proxy(real, base);
  const here = FrontierClan.landed(real, base);
  const canDonate = clanCan('donate');
  const quickDonate = F.resources.map((name, i) => '<div class="clan-donate-row"><span><strong class="mat-label">' + materialIcon(i) + ' ' + name + '</strong><small>Your stock: ' + real.resources[i] + '</small></span><div class="actions">' +
    [10, 50, 200].map(n => button('+' + n, 'clan-base-donate', i + ':' + n, !canDonate ? 'Your clan role cannot donate.' : real.resources[i] < n ? 'Not enough ' + name.toLowerCase() + ' in your homebase stock.' : '')).join('') +
    '</div></div>').join('');
  const stores = Object.entries(logistics.items).filter(([id]) => id !== 'parcel').map(([id, name]) => {
    const qty = logistics.availableItem(stand, id);
    if (!qty) return '';
    return '<div class="base-row"><div><strong>' + name + '</strong><p>' + qty + ' in clan vault</p></div>' +
      (here ? button('Load aboard', 'clan-base-load', id, !clanCan('stores') ? 'Your clan role cannot use clan stores.' :
        !logistics.roomFor(real,'i'+id) ? 'No free cargo space.' : '') : '<span class="subtle">Land to withdraw</span>') + '</div>';
  }).filter(Boolean).join('');
  const contribs = Object.entries(base.contributions || {})
    .map(([pilot, arr]) => ({ pilot, alloy: arr[0] || 0, crystal: arr[1] || 0, exotics: arr[2] || 0, parts: arr[3] || 0, score: (arr[0] || 0) + (arr[1] || 0) * 1.5 + (arr[2] || 0) * 6 + (arr[3] || 0) * 25 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
  const contribRows = contribs.length
    ? '<ol class="clan-contrib-board">' + contribs.map(c => '<li><strong>' + escClan(c.pilot) + '</strong><small>' +
      [c.alloy ? c.alloy + ' hull plates' : '', c.crystal ? c.crystal + ' optical glass' : '', c.exotics ? c.exotics + ' flux coils' : '', c.parts ? c.parts + ' parts' : ''].filter(Boolean).join(' · ') +
      '</small></li>').join('') + '</ol>'
    : '<p class="subtle">Donate materials, fund a drydock hull, or build the Dyson Sphere to appear here.</p>';

  return '<div class="clan-treasury-grid">' +
    '<section class="panel clan-section-panel"><h3>Donate from Homebase Stock</h3><p class="subtle">Fund colony upgrades, terraforming stages, Dyson rings, and capital hulls.' +
    (F.career?.has(real, 'clan-engineer') ? ' <strong>Clan engineer +20% bonus active.</strong>' : '') + '</p>' +
    '<div class="clan-donate-grid">' + quickDonate + '</div>' +
    '<h4>Clan Vault Stores</h4>' + (stores || '<p class="subtle">No parts or defense drones stored yet.</p>') +
    '<h4>Top Contributors</h4>' + contribRows + '</section>' +
    '<section class="panel clan-section-panel"><h3>Treasury &amp; Fleet Ledger</h3><p class="subtle">Charters, donations, drydock funding, Dyson construction, ship commissions, and raids.</p>' +
    '<div id="clan-ledger">' + clanLedger() + '</div></section>' +
    '</div>';
}

function renderClanBase() {
  const clan = state.clan, base = clan.base, switcher = baseSwitcher();
  if (!base) {
    yard.canvas = null; yard.structureKey = 'clan/none';
    const charter = FrontierClan.charter;
    $('homebase').innerHTML = switcher + card(escClan(clan.name) + ' · Clan Base', clan.members + ' member' + (clan.members === 1 ? '' : 's') + ' · not chartered yet.',
      '<p>Shared clan colony on the Colony v2 architecture: 12 Level-1 prefabs, expanding colony rings, world-specific terraforming, Stellar Dyson Sphere, raid defense, and collaborative <strong>Capital Drydock</strong> including dreadnoughts and carriers.</p>' +
      '<p class="detail-note">' + (clan.leader ? 'Fly to an unclaimed surveyed system, pick an eligible terrestrial world, and choose “Found clan base”.' :
        'Only the clan leader can charter the clan base.') + ' Charter: ' + materials(charter.cost) + ' · ' + charter.members + ' members.</p>');
    return;
  }
  FrontierClan.ensureClanV2(state, base, Date.now());
  if (clanSubView === 'ops') clanSubView = 'defense';
  if (!['plot', 'drydock', 'terraforming', 'defense', 'system', 'treasury'].includes(clanSubView)) clanSubView = 'plot';
  const subNav = clanSubNav(base);
  const key = 'clan/' + clanSubView + '/' + base.planet;

  if (clanSubView === 'plot' && yard.canvas?.isConnected && yard.structureKey === key) {
    renderYardPanels();
    const subEl = $('clan-subnav');
    if (subEl) subEl.innerHTML = subNav;
    startYard();
    return;
  }
  if (yard.structureKey !== key) {
    yard.userCamera = false; yard.camera = null; yard.mode = null; yard.menu = false; yard.goals = false;
    personalTfPreview = null;
  }
  yard.structureKey = key;

  if (clanSubView !== 'plot') {
    yard.canvas = null;
    const bodyHtml = withYardState(() =>
      clanSubView === 'drydock' ? clanDrydockView()
        : clanSubView === 'terraforming' ? clanTerraformingView()
          : clanSubView === 'defense' ? '<section class="panel clan-section-panel clan-defense" id="clan-defense" aria-live="polite">' + clanDefense() + '</section>'
            : clanSubView === 'system' ? clanSystemDysonView()
              : clanTreasuryView()
    );
    $('homebase').innerHTML = switcher + '<div class="panel base-head yard-head clan-head" id="yard-head"></div><div id="clan-subnav">' + subNav + '</div>' + bodyHtml;
    $('yard-head').innerHTML = withYardState(clanHead);
    if (clanSubView === 'terraforming') withYardState(drawPersonalTerraformGlobe);
    if (clanSubView === 'system') withYardState(drawDysonCanvas);
    return;
  }

  $('homebase').innerHTML = switcher + '<div class="panel base-head yard-head clan-head" id="yard-head"></div><div id="clan-subnav">' + subNav + '</div>' +
    '<div class="yard-layout"><section class="panel yard-stage" aria-label="Clan base plot"><div class="yard-tools" id="yard-tools"></div>' +
    '<div class="yard-canvas-wrap"><canvas id="yard-canvas" tabindex="0" aria-label="Clan base plot. Drag to pan, scroll to zoom, click a facility to inspect it. With keyboard focus, use the arrow keys and Enter."></canvas>' +
    yardCanvasHud() + '</div>' +
    '<div id="yard-strip" class="yard-strip"></div></section><aside class="panel yard-inspector" id="yard-inspector" tabindex="-1"></aside></div>';
  bindYard($('yard-canvas'));
  renderYardPanels();
  startYard();
}
