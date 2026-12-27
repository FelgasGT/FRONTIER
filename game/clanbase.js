'use strict';
// Clan bases: roles, permissions, shared treasury, landing services, raids, planet development,
// and the Capital Drydock (collaborative large-ship builder including the Fleet Supercarrier).
// Shared by the client (quotes and UI) and the server (authoritative rules). Facility construction and
// production reuse the homebase rules in logistics.js by running them against the clan base as the "home".
(function (factory) {
  if (typeof module === 'object') module.exports = factory;
  else globalThis.FrontierClan = factory(Frontier);
})(function (F) {
  const L = F.logistics;
  const getColony = () => F.colony || (typeof FrontierColony !== 'undefined' ? FrontierColony : null);
  const permissions = {
    land: 'Land, refuel and repair',
    donate: 'Unload, donate and fund hulls',
    stores: 'Use clan stores',
    refit: 'Refit at the clan yard',
    produce: 'Queue production',
    defend: 'Fly base defense',
    shipyard: 'Commission & build clan ships',
    build: 'Build and upgrade facilities',
    move: 'Move facilities',
    spend: 'Spend the treasury',
    routes: 'Manage trade routes',
    roles: 'Set roles below officer',
    invite: 'Invite and remove members',
    command: 'Set defense posture',
  };
  const recruit = ['land', 'donate', 'defend'];
  const member = [...recruit, 'stores', 'refit', 'produce'];
  const officer = [...member, 'shipyard', 'build', 'move', 'spend', 'routes', 'roles', 'invite', 'command'];
  const roles = {
    recruit: { name: 'Recruit', rank: 1, perms: recruit },
    member: { name: 'Member', rank: 2, perms: member },
    officer: { name: 'Officer', rank: 3, perms: officer },
  };
  const charter = { cost: [160, 90, 10], members: 3, plot: { cols: 12, rows: 9 }, buildings: { dock: 1, power: 1, depot: 1 }, treasury: [40, 24, 0] };
  const HANGAR_MAX_LEVEL = 6;

  // ---------- Stellar Dyson Sphere Mega-Project ----------
  // Clans must reach 100% planetary colonization in their home system AND complete a 4-stage Dyson Sphere
  // around the stellar object to unlock multi-system clan charters.
  const DYSON_STAGES = [
    {
      stage: 1,
      title: 'Solar Collector Ring',
      short: 'Equatorial orbital collector swarm around the system star.',
      bonus: '+10 Clan Grid power',
      cost: [320, 220, 40],
      parts: 2,
    },
    {
      stage: 2,
      title: 'Equatorial Power Lattice',
      short: 'Beamed stellar microwave relays feeding all colonies in-system.',
      bonus: '+20 Clan Grid power · +15% faster assembly',
      cost: [480, 320, 75],
      parts: 4,
    },
    {
      stage: 3,
      title: 'Meridian Orbital Cage',
      short: 'Tri-axial stellar containment ribs harvesting high-energy plasma.',
      bonus: '+25% system-wide extraction yield',
      cost: [640, 440, 110],
      parts: 6,
    },
    {
      stage: 4,
      title: 'Complete Dyson Sphere',
      short: 'Full stellar enclosure completing 100% stellar mastery.',
      bonus: 'Unlocks Multi-System Clan Charters (with 100% system planets)',
      cost: [840, 600, 160],
      parts: 8,
    },
  ];

  function ensureDyson(base) {
    if (!base) return null;
    if (!base.dyson || typeof base.dyson !== 'object') {
      base.dyson = { stage: 0, funded: [0, 0, 0], partsFunded: 0, contributors: {}, completedAt: null };
    }
    base.dyson.stage = Math.max(0, Math.min(DYSON_STAGES.length, Number(base.dyson.stage) || 0));
    if (!Array.isArray(base.dyson.funded) || base.dyson.funded.length < 3) base.dyson.funded = [0, 0, 0];
    base.dyson.partsFunded = Number(base.dyson.partsFunded) || 0;
    base.dyson.contributors ??= {};
    return base.dyson;
  }

  function dysonProgress(base) {
    const d = ensureDyson(base);
    if (!d) return { stage: 0, totalStages: DYSON_STAGES.length, complete: false, next: DYSON_STAGES[0], remaining: [0, 0, 0], partsRemaining: 0, pct: 0, fundingPct: 0, totalPct: 0 };
    const complete = d.stage >= DYSON_STAGES.length;
    const next = complete ? null : DYSON_STAGES[d.stage];
    if (!next) {
      return { stage: d.stage, totalStages: DYSON_STAGES.length, complete: true, next: null, remaining: [0, 0, 0], partsRemaining: 0, pct: 1, fundingPct: 1, totalPct: 100 };
    }
    const remaining = next.cost.map((c, i) => Math.max(0, c - (d.funded[i] || 0)));
    const partsRemaining = Math.max(0, next.parts - (d.partsFunded || 0));
    const totalUnits = next.cost.reduce((a, b) => a + b, 0) + next.parts * 25;
    const fundedUnits = next.cost.reduce((a, c, i) => a + Math.min(c, d.funded[i] || 0), 0) + Math.min(next.parts, d.partsFunded || 0) * 25;
    const pct = totalUnits > 0 ? Math.min(1, fundedUnits / totalUnits) : 1;
    const totalPct = Math.round(((d.stage + pct) / DYSON_STAGES.length) * 100);
    return { stage: d.stage, totalStages: DYSON_STAGES.length, complete: false, next, remaining, partsRemaining, pct, fundingPct: pct, totalPct };
  }

  function syncClanBuildingsFromV2(base) {
    if (!base?.v2?.levels) return;
    base.buildings = base.buildings || {};
    for (const [id, lvl] of Object.entries(base.v2.levels)) {
      if (id === 'habitat') continue;
      if (lvl > 0) base.buildings[id] = Math.max(base.buildings[id] || 0, lvl);
    }
    if (base.v2.plot) {
      base.plot = { cols: base.v2.plot.cols, rows: base.v2.plot.rows };
    }
    base.terraform = base.v2.tfStage || 0;
    const Col = getColony();
    if (Col) {
      const t = Col.tierForPop(Math.floor(base.v2.population || 0));
      if (t.tier >= 2) base.layer = 'planet';
    }
  }

  function ensureClanV2(state, base, now = Date.now()) {
    if (!base) return null;
    ensureDyson(base);
    const Col = getColony();
    if (!Col) return null;
    const stand = proxy(state || { seed: 'frontier', resources: base.resources || [0, 0, 0] }, base, true);
    const hadV2 = Boolean(base.v2 && base.v2.version === 2);
    const v2 = Col.ensureV2(stand, now);
    if (!hadV2 && !base._v2Migrated) {
      // Preserve legacy clan progression (Planet layer / Shipyard L3 / terraforming) so existing bases keep Fleet Carrier access
      const legacyTf = Math.max(0, Math.min(4, Number(base.terraform) || 0));
      if (legacyTf > v2.tfStage) {
        v2.tfStage = legacyTf;
        const prof = Col.worldProfile(v2.originalWorld) || Col.ELIGIBLE_WORLDS.Rocky;
        for (const stg of prof.stages) {
          if (stg.stage <= v2.tfStage) {
            for (const [k, dv] of Object.entries(stg.delta || {})) {
              v2.tracks[k] = Math.min(100, (v2.tracks[k] || 0) + (dv || 0));
            }
          }
        }
      }
      if (base.layer === 'planet' || (base.buildings?.shipyard || 0) >= 3) {
        v2.levels.habitat = Math.max(v2.levels.habitat || 1, 3);
        v2.levels.power = Math.max(v2.levels.power || 1, 3);
        v2.tfStage = Math.max(v2.tfStage, 2);
        const prof = Col.worldProfile(v2.originalWorld) || Col.ELIGIBLE_WORLDS.Rocky;
        v2.tracks = { ...prof.start };
        for (const stg of prof.stages) {
          if (stg.stage <= v2.tfStage) {
            for (const [k, dv] of Object.entries(stg.delta || {})) {
              v2.tracks[k] = Math.min(100, (v2.tracks[k] || 0) + (dv || 0));
            }
          }
        }
        v2.population = Math.max(v2.population || 40, 380);
        const t = Col.tierForPop(Math.floor(v2.population));
        v2.plot = { cols: t.cols, rows: t.rows };
        Col.ensureV2(stand, now);
      }
      base._v2Migrated = true;
    }
    syncClanBuildingsFromV2(base);
    delete base.docked;
    return v2;
  }

  function systemMastery(state, base) {
    const Col = getColony();
    const dyson = dysonProgress(base);
    if (!base || !Col || !state) {
      const pct = Math.round(dyson.totalPct * 0.4);
      return {
        eligible: [], colonies: [], planetsDone: 0, planetsTotal: 1, completedPlanets: 0, settledPlanets: 0, eligibleCount: 1,
        allPlanetsComplete: false, dyson, dysonStage: dyson.stage, dysonPct: dyson.totalPct, pct, masteryPct: pct, multiSystemUnlocked: false,
      };
    }
    const stand = proxy(state, base, false);
    const eligible = Col.systemEligiblePlanets(stand, base.system);
    const colonies = Col.allColonies(stand);
    const planetsTotal = Math.max(1, eligible.length);
    const planetsDone = colonies.filter(c => c.completed).length;
    const planetPctSum = colonies.reduce((sum, c) => sum + Col.colonyCompletionPct(c.v2), 0);
    const planetMasteryPct = Math.min(100, Math.round(planetPctSum / planetsTotal));
    const allPlanetsComplete = eligible.length > 0 ? planetsDone >= eligible.length : planetsDone >= 1;
    const pct = Math.min(100, Math.round(planetMasteryPct * 0.6 + dyson.totalPct * 0.4));
    return {
      eligible,
      colonies,
      planetsDone,
      planetsTotal,
      completedPlanets: planetsDone,
      settledPlanets: colonies.length,
      eligibleCount: planetsTotal,
      allPlanetsComplete,
      planetMasteryPct,
      dyson,
      dysonStage: dyson.stage,
      dysonPct: dyson.totalPct,
      pct,
      masteryPct: pct,
      multiSystemUnlocked: allPlanetsComplete && dyson.complete,
    };
  }
  // The starting system is neutral ground: nobody owns it and no clan base can be founded there.
  const starts = new Map();
  const neutral = (seed, id) => { if (!starts.has(seed)) starts.set(seed, F.create(seed).location); return starts.get(seed) === id; };
  const roleOf = m => (m?.leader ? 'leader' : roles[m?.role] ? m.role : 'member');
  const roleName = m => (m?.leader ? 'Leader' : roles[roleOf(m)].name);
  // Effective permissions: role defaults with per-member overrides ({perm: true|false}). The leader has everything.
  function effective(m) {
    if (!m) return [];
    if (m.leader) return [...Object.keys(permissions), 'manage'];
    const set = new Set(roles[roleOf(m)].perms);
    for (const [key, allow] of Object.entries(m.permissions || {})) {
      if (!permissions[key] || key === 'roles' && allow && roleOf(m) !== 'officer') continue;
      if (allow === true) set.add(key);
      if (allow === false) set.delete(key);
    }
    return Object.keys(permissions).filter(key => set.has(key));
  }
  const can = (m, key) => effective(m).includes(key);
  // Who may change whose role. Leaders change anyone; officers with "roles" manage recruits and members only.
  function canManage(actor, target, role) {
    if (!actor || !target || target.leader) return false;
    if (actor.leader) return true;
    if (!can(actor, 'roles')) return false;
    return roles[roleOf(target)].rank < 3 && (!role || roles[role] && roles[role].rank < 3);
  }
  const landed = (state, base) => !!base && state.clanDocked === base.id && state.location === base.system;
  // A stand-in pilot state whose "home" is the clan base, so logistics rules and the colony view work unchanged.
  function proxy(state, base, live = false) {
    const home = live ? base : { ...base, docked: landed(state, base) };
    if (live) home.docked = landed(state, base);
    return { ...state, home, resources: base.resources, log: base.log || [], deepScans: live ? {} : state.deepScans };
  }

  // ---------- Capital Drydock (Large Ship Builder) ----------
  // Large and capital hulls built collaboratively on the clan base slipway, including the Fleet Supercarrier.
  const capitalHulls = {
    3: {
      hull: 3, id: 'vanguard', classTag: 'Escort Frigate', length: 137, shipyardLevel: 2, layer: 'outpost',
      garrison: 6, art: 'ship-sprites/vanguard-ion.webp',
      summary: 'Fast multi-turret escort frigate with underslung heavy mount for clan patrol & raid screening.',
    },
    2: {
      hull: 2, id: 'bulk-hauler', classTag: 'Fleet Freighter', length: 172, shipyardLevel: 2, layer: 'outpost',
      garrison: 3, art: 'ship-sprites/bulk-hauler.webp',
      summary: 'Heavy 16-cell bulk logistics freighter built to supply deep-rim clan operations and trade runs.',
    },
    4: {
      hull: 4, id: 'bastion', classTag: 'Battleship', length: 169, shipyardLevel: 3, layer: 'outpost',
      garrison: 15, art: 'ship-sprites/bastion-ion.webp',
      summary: 'Twin-mount capital warship with heavy armor facings and +15 orbital garrison defense when berthed.',
    },
    5: {
      hull: 5, id: 'supercarrier', classTag: 'Fleet Carrier', length: 648, shipyardLevel: 3, layer: 'planet',
      garrison: 40, art: 'ship-sprites/supercarrier.webp',
      summary: 'Flattop command carrier, nearly four Bastions long. Four launch pads for tiny craft and eight turret positions.',
    },
    7: {
      hull: 7, id: 'citadel', classTag: 'Dreadnought', length: 330, shipyardLevel: 3, layer: 'outpost',
      garrison: 26, art: 'ship-sprites/citadel.webp',
      summary: 'Ironworks line-breaker: twin rails on the keel, four turrets and heavy plating on every side.',
    },
    14: {
      hull: 14, id: 'sovereign', classTag: 'Diplomatic Flagship', length: 330, shipyardLevel: 3, layer: 'outpost',
      garrison: 22, art: 'ship-sprites/sovereign.webp',
      summary: 'Halcyon flagship with the strongest shields in its class, a twin prow and room for guests.',
    },
    20: {
      hull: 20, id: 'foundry', classTag: 'Refinery Dreadnought', length: 340, shipyardLevel: 3, layer: 'outpost',
      garrison: 24, art: 'ship-sprites/foundry.webp',
      summary: 'Vane-Krupp smelter with a warship built round it. Two forward mounts that take the largest mining tools.',
    },
    21: {
      hull: 21, id: 'mammoth', classTag: 'Super-freighter', length: 360, shipyardLevel: 3, layer: 'outpost',
      garrison: 14, art: 'ship-sprites/mammoth.webp',
      summary: 'The biggest hold in the galaxy on a spine of girders, with four turrets to keep it.',
    },
    15: {
      hull: 15, id: 'ark', classTag: 'Civic Carrier', length: 620, shipyardLevel: 3, layer: 'planet',
      garrison: 36, art: 'ship-sprites/ark.webp',
      summary: 'A twin-hulled Halcyon city ship. Four launch pads for tiny craft, sixty passenger seats and eight turrets.',
    },
    22: {
      hull: 22, id: 'gantry', classTag: 'Drydock Carrier', length: 640, shipyardLevel: 3, layer: 'planet',
      garrison: 34, art: 'ship-sprites/gantry.webp',
      summary: 'A Vane-Krupp drydock that flies. Four launch pads for tiny craft, six turrets and a deep hold.',
    },
  };
  const capitalOrder = [3, 2, 4, 7, 14, 20, 21, 5, 15, 22];

  function capitalSpec(tier) {
    const meta = capitalHulls[tier];
    const baseHull = L.hulls[tier];
    if (!meta || !baseHull) return null;
    return { ...baseHull, ...meta, pads: baseHull.hangar || 0, cost: [...baseHull.cost] };
  }

  function fleetCapacity(base) {
    if (!base) return 0;
    const hangar = base.buildings?.garage || 0;
    const planetBonus = layerOf(base) === 'planet' ? 2 : 0;
    return Math.min(12, 2 + hangar * 2 + planetBonus);
  }

  function fleetUsed(base) {
    if (!base) return 0;
    return (base.clanFleet?.length || 0) + Object.keys(base.deployedShips || {}).length;
  }

  function sanitizeShipName(raw, fallback) {
    const clean = typeof raw === 'string'
      ? raw.normalize('NFKC').trim().replace(/\s+/g, ' ')
      : '';
    if (!clean) return fallback;
    if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .’'\-]{1,31}$/u.test(clean)) return null;
    return clean;
  }

  function createClanShipRecord(id, tier, name, meta = {}) {
    const hull = L.hulls[tier];
    const ship = {
      id,
      name: name || hull.name,
      hull: tier,
      hullHP: hull.hull,
      drive: 0,
      tank: 0,
      weapon: 0,
      cargoTier: 0,
      fuel: 42,
      clanShip: true,
      builtAt: meta.builtAt || Date.now(),
      builtBy: meta.builtBy || '',
      contributors: meta.contributors || {},
    };
    if (hull.sizeClass > 1) {
      ship.assembly = F.modules.presetAssembly(tier);
      ship.assembly.engine = 'ion';
      ship.hullHP = F.modules.hullSpec(ship).hull;
      const fit = F.modules.layout(ship);
      const powerBay = F.modules.equipmentBays(ship).find(bay => bay.kind === 'power');
      if (powerBay) {
        fit.grid.push({ kind: 'power', tier: 1, at: powerBay.start + 1 });
        if (tier === 4 || hull.sizeClass >= 4) fit.grid.push({ kind: 'power', tier: 1, at: powerBay.start + 2 });
        if (hull.sizeClass >= 4 && powerBay.width >= 4) fit.grid.push({ kind: 'power', tier: 1, at: powerBay.start + 3 });
      }
      fit.grid.push({ kind: 'cargo', tier: hull.tag === 'bulk' || tier === 2 ? 3 : 1, at: 0 });
      ship.layout = fit;
      ship.fuel = F.modules.stats(ship).fuel;
    }
    return ship;
  }

  function drydockProgress(project) {
    if (!project) return { fundingPct: 0, remaining: [0, 0, 0], partsRemaining: 0, ready: false };
    const remaining = project.cost.map((c, i) => Math.max(0, c - (project.funded?.[i] || 0)));
    const partsRemaining = Math.max(0, (project.partsNeed || 0) - (project.partsFunded || 0));
    const totalUnits = project.cost.reduce((a, b) => a + b, 0) + (project.partsNeed || 0) * 20;
    const fundedUnits = project.cost.reduce((a, c, i) => a + Math.min(c, project.funded?.[i] || 0), 0) +
      Math.min(project.partsNeed || 0, project.partsFunded || 0) * 20;
    const fundingPct = totalUnits > 0 ? Math.min(1, fundedUnits / totalUnits) : 1;
    const ready = remaining.every(v => v <= 0) && partsRemaining <= 0;
    return { fundingPct, remaining, partsRemaining, ready };
  }

  function keelQuote(state, base, tier, m) {
    const spec = capitalSpec(tier);
    if (!spec) return 'Choose a large or capital hull.';
    if (m && !can(m, 'shipyard') && !can(m, 'build')) return 'Officers with shipyard authority lay down capital keels.';
    if (!base) return 'Found a clan base first.';
    if (base.drydock) return 'The Capital Drydock slipway is occupied.';
    const debug = F.debugMode(state);
    const shipyardLvl = base.v2?.levels?.shipyard ?? base.buildings?.shipyard ?? 0;
    if (!debug) {
      if (!shipyardLvl) return 'Build a Shipyard on the clan base first.';
      if (shipyardLvl < spec.shipyardLevel) return 'Requires Clan Shipyard level ' + spec.shipyardLevel + '.';
      if (spec.layer === 'planet' && layerOf(base) !== 'planet') return 'Reach Settlement tier (120+ pop) or expand to Planet scale to construct a carrier.';
    } else if (!shipyardLvl) {
      return 'Build a Shipyard on the clan base first.';
    }
    if (fleetUsed(base) >= fleetCapacity(base)) {
      return 'Clan fleet berths are full (' + fleetUsed(base) + '/' + fleetCapacity(base) + '). Upgrade the Clan Hangar or grow the colony.';
    }
    return '';
  }

  function recordContribution(base, pilot, matDelta, partsDelta = 0) {
    if (!pilot) return;
    base.contributions ??= {};
    const prev = base.contributions[pilot] || [0, 0, 0, 0];
    base.contributions[pilot] = [
      (prev[0] || 0) + (matDelta[0] || 0),
      (prev[1] || 0) + (matDelta[1] || 0),
      (prev[2] || 0) + (matDelta[2] || 0),
      (prev[3] || 0) + (partsDelta || 0),
    ];
  }

  function finalizeDrydockShip(base, project, now) {
    base.clanShipSerial = (base.clanShipSerial || 0) + 1;
    const id = 'C-' + String(base.clanShipSerial).padStart(2, '0');
    const ship = createClanShipRecord(id, project.hull, project.name, {
      builtAt: now,
      builtBy: project.startedBy || '',
      contributors: project.contributors || {},
    });
    base.clanFleet = [...(base.clanFleet || []), ship];
    if (!base.flagshipId && (project.hull === 4 || L.hulls[project.hull]?.sizeClass >= 4)) {
      base.flagshipId = ship.id;
    }
    base.log = [{ text: 'Capital Drydock launched ' + ship.name + ' (' + capitalSpec(project.hull).name + ') into the Clan Fleet.', kind: 'flight' }, ...(base.log || [])].slice(0, 20);
    base.pendingLedger = [...(base.pendingLedger || []), { action: 'drydock-complete', delta: { resources: [0, 0, 0], items: {}, ship: ship.name } }];
    delete base.drydock;
    return ship;
  }

  // ---------- Raids ----------
  // Iron Reaver raids are announced hours ahead and resolved lazily whenever the clan base is loaded.
  const HOUR = 3600000;
  const raidTiming = { grace: 24 * HOUR, warning: 4 * HOUR, cooldown: 20 * HOUR, spread: 10 * HOUR, sorties: 2 };
  const postures = {
    hold: { name: 'Hold', info: 'Turrets, shields and berthed capital ships only.' },
    intercept: { name: 'Intercept', info: 'Launch up to 3 patrol drones for +5 defense each. Half are lost if the raid is repelled, all if it breaks through.' },
    call: { name: 'Call to arms', info: 'Every raider a member shoots down in a defense sortie counts 8 defense instead of 5.' },
  };
  // Clan perks unlock with the clan level (computed by the server from the members' careers).
  const clanPerk = (base, id) => !!F.career?.clanHas(base, id);
  const pilotPerk = (state, id) => !!F.career?.has(state, id);
  const sortieLimit = base => raidTiming.sorties + (clanPerk(base, 'clan-wing') ? 1 : 0);
  const droneCount = base => (base.stock?.drone || 0) + (base.factoryStock?.drone || 0);
  function raidStrength(base, key) {
    // The free Level-1 prefabs every v2 colony starts with don't draw bigger raids; levels built on top of them do.
    const starters = base.v2 ? (getColony()?.PREFAB_IDS || []).filter(id => id !== 'habitat' && (base.buildings[id] || 0) > 0).length : 0;
    const levels = Object.values(base.buildings).reduce((sum, n) => sum + n, 0) - starters;
    const wealth = base.resources[0] + base.resources[1] + base.resources[2] * 5;
    return Math.round((8 + levels * 2 + Math.floor(wealth / 50)) * (.8 + .4 * F.random(key)));
  }
  function garrisonDefense(base) {
    return (base?.clanFleet || []).reduce((sum, ship) => sum + (capitalHulls[ship.hull]?.garrison || 0), 0);
  }
  function defense(base) {
    const b = base.buildings, posture = postures[base.posture] ? base.posture : 'hold', raid = base.raid || {};
    const parts = {
      grid: (b.turrets || 0) * 10,
      shield: (b.shield || 0) * 5,
      garrison: garrisonDefense(base),
      drones: posture === 'intercept' ? Math.min(3, droneCount(base)) : 0,
      kills: raid.kills || 0,
    };
    parts.droneValue = parts.drones * 5;
    parts.killValue = parts.kills * (posture === 'call' ? 8 : 5);
    parts.veteranValue = (raid.veteran || 0) * 3;
    parts.total = parts.grid + parts.shield + parts.garrison + parts.droneValue + parts.killValue + parts.veteranValue;
    if (clanPerk(base, 'clan-grid')) { parts.gridBonus = Math.round(parts.total * .1); parts.total += parts.gridBonus; }
    parts.posture = posture;
    return parts;
  }
  function resolveRaid(base) {
    const raid = base.raid, d = defense(base), held = d.total >= raid.strength, before = snapshot(base);
    const lost = held ? Math.ceil(d.drones / 2) : d.drones;
    if (lost) L.spendItem({ home: base }, 'drone', lost);
    let share = 0, delay = 0;
    if (held) {
      const boost = clanPerk(base, 'clan-banner') ? 1.5 : 1;
      const salvage = [raid.strength, Math.floor(raid.strength / 2), Math.floor(raid.strength / 10)].map(n => Math.floor(n * boost));
      base.raidsHeld = (base.raidsHeld ?? (base.raidLog || []).filter(r => r.held).length) + 1;
      base.resources = base.resources.map((n, i) => n + salvage[i]);
    } else {
      const gap = raid.strength - d.total;
      share = Math.min(.25, Math.max(.05, gap / raid.strength * .3));
      base.resources = base.resources.map(n => n - Math.floor(n * share));
      for (const pile of [base.stock, base.factoryStock || {}]) for (const id of Object.keys(pile)) pile[id] -= Math.floor(pile[id] * share);
      if (!base.buildings.shield) {
        delay = Math.min(30, gap * 2) * 60000;
        for (const job of Object.values(base.jobs || {})) if (job.endsAt > raid.arrivesAt) job.endsAt += delay;
        if (base.drydock?.phase === 'building' && base.drydock.endsAt > raid.arrivesAt) base.drydock.endsAt += delay;
      }
    }
    const result = { id: raid.id, at: raid.arrivesAt, strength: raid.strength, defense: d.total, held, kills: d.kills, dronesLost: lost, share: Math.round(share * 100), delay: delay / 60000 };
    base.raidLog = [result, ...(base.raidLog || [])].slice(0, 5);
    base.pendingLedger = [...(base.pendingLedger || []), { action: held ? 'raid-repelled' : 'raid-lost', delta: delta(before, base) }];
    delete base.raid;
    base.nextRaidAt = raid.arrivesAt + raidTiming.cooldown + Math.round(raidTiming.spread * F.random(raid.id + '/next'));
  }
  function raids(base, now) {
    let changed = false;
    if (!base.nextRaidAt) { base.nextRaidAt = (base.founded || now) + raidTiming.grace; changed = true; }
    for (let step = 0; step < 6; step++) {
      if (!base.raid && now >= base.nextRaidAt) {
        const at = base.nextRaidAt;
        base.raidCount = (base.raidCount || 0) + 1;
        const id = base.id + '/raid/' + base.raidCount;
        base.raid = { id, announcedAt: at, arrivesAt: at + raidTiming.warning, strength: raidStrength(base, id), kills: 0, sorties: {} };
        changed = true;
      }
      if (base.raid && now >= base.raid.arrivesAt) { resolveRaid(base); changed = true; continue; }
      break;
    }
    return changed;
  }
  // A member shot down a raider in a defense sortie.
  function raidKill(base, raidId, veteran = false) {
    if (!base?.raid || base.raid.id !== raidId) return false;
    base.raid.kills = (base.raid.kills || 0) + 1;
    if (veteran) base.raid.veteran = (base.raid.veteran || 0) + 1;
    return true;
  }

  // ---------- Planet layer ----------
  // Expanding to the Planet layer grows the plot, opens extraction sites, and unlocks Fleet Carrier drydock assembly.
  const layers = { outpost: { name: 'Outpost', plot: { cols: 16, rows: 12 } }, planet: { name: 'Planet', plot: { cols: 24, rows: 18 } } };
  const expansion = { planet: { cost: [450, 260, 30], time: 6 * HOUR, needs: { turrets: 1 } } };
  const terraforming = { stages: 3, cost: [200, 140, 25], time: 8 * HOUR, bonus: .25, result: 'Earthlike world', excluded: ['Earthlike world', 'Anomalous / Ruin'] };
  const yieldRates = { rig: [6, 1, 0], drill: [0, 4, .3], atmos: [0, 2, .4] };
  const worldYield = {
    Rocky: [1, 1, 1], 'Iron world': [1.5, .7, 1], 'Barren / Airless': [1.2, .8, .6], Desert: [1, 1.1, .8], 'Ice world': [.6, 1.4, 1],
    'Ocean world': [.5, 1.2, 1], 'Volcanic / Magma': [1.3, .9, 1.4], 'Toxic / Greenhouse': [.8, 1.2, 1.3], 'Anomalous / Ruin': [.9, 1, 2],
    'Ammonia ocean world': [.5, 1.3, 1.1], 'Ammonia terrestrial world': [.8, 1.2, 1.1], 'Earthlike world': [1, 1, 1.2],
  };
  const layerOf = base => {
    if (base?.layer === 'planet') return 'planet';
    const Col = getColony();
    if (Col && base?.v2) {
      return Col.tierForPop(Math.floor(base.v2.population || 0)).tier >= 2 ? 'planet' : 'outpost';
    }
    return 'outpost';
  };
  // Output per hour from every extraction site: v2 extraction + world mix + terraforming + Dyson Stage 3 (+25%).
  function planetYield(state, base) {
    const Col = getColony();
    const dysonBonus = (base?.dyson?.stage || 0) >= 3 ? 1.25 : 1;
    const perkBonus = clanPerk(base, 'clan-extraction') ? 1.15 : 1;
    if (Col && base?.v2) {
      const stand = proxy(state, base, false);
      const baseRates = Col.extractionRatesPerHour(stand);
      return baseRates.map(n => Math.round(n * dysonBonus * perkBonus * 100) / 100);
    }
    const world = worldYield[base.world] || worldYield.Rocky, stand = { seed: state.seed, home: base }, boost = (1 + terraforming.bonus * (base.terraform || 0)) * perkBonus * dysonBonus;
    const total = [0, 0, 0];
    for (const [id, rate] of Object.entries(yieldRates)) {
      const level = base.buildings[id] || 0;
      if (!level) continue;
      const linked = 1 + .1 * L.links(stand, id).length;
      rate.forEach((n, i) => { total[i] += level * n * world[i] * linked * boost; });
    }
    return total.map(n => Math.round(n * 100) / 100);
  }
  function extract(state, base, now) {
    if (layerOf(base) !== 'planet') return false;
    if (!base.yieldAt) { base.yieldAt = now; return true; }
    const hours = Math.min(48, (now - base.yieldAt) / HOUR);
    if (hours <= 0) return false;
    const rate = planetYield(state, base), buffer = base.yieldBuffer || [0, 0, 0];
    const acc = rate.map((n, i) => buffer[i] + n * hours), whole = acc.map(Math.floor);
    if (!whole.some(Boolean)) return false;
    base.resources = base.resources.map((n, i) => n + whole[i]);
    base.extracted = (base.extracted || [0, 0, 0]).map((n, i) => n + whole[i]);
    base.yieldBuffer = acc.map((n, i) => n - whole[i]);
    base.yieldAt = now;
    return true;
  }
  function projects(base, now) {
    let changed = false;
    const job = base.project;
    if (job && now >= job.endsAt) {
      if (job.kind === 'expand') {
        base.layer = job.target;
        base.plot = { ...layers[job.target].plot };
        base.yieldAt = job.endsAt;
        base.log = [{ text: 'The clan base expanded to the ' + layers[job.target].name + ' layer. Carrier drydock assembly is now unlocked.', kind: 'flight' }, ...(base.log || [])].slice(0, 20);
      } else if (job.kind === 'terraform') {
        base.terraform = job.stage;
        if (job.stage >= terraforming.stages) { base.originalWorld = base.world; base.world = terraforming.result; }
        base.log = [{ text: 'Terraforming stage ' + job.stage + ' of ' + terraforming.stages + ' complete.', kind: 'flight' }, ...(base.log || [])].slice(0, 20);
      }
      delete base.project;
      changed = true;
    }
    if (base.drydock?.phase === 'building' && now >= base.drydock.endsAt) {
      finalizeDrydockShip(base, base.drydock, now);
      changed = true;
    }
    return changed;
  }
  const canAfford = (base, cost) => cost.every((n, i) => base.resources[i] >= n);
  function expandQuote(base, m, debug = false) {
    const next = expansion.planet;
    if (m && !can(m, 'spend')) return 'Officers spend the treasury on expansion.';
    if (layerOf(base) === 'planet') return 'The clan base already spans the planet.';
    if (base.project) return 'Another development project is under way.';
    if (!debug && !(base.buildings.turrets >= next.needs.turrets)) return 'Build a Defense grid first: a bigger base draws bigger raids.';
    if (!debug && !canAfford(base, next.cost)) return 'The treasury needs ' + materials(next.cost) + '.';
    return '';
  }
  function terraformQuote(base, m, debug = false) {
    const stage = base.terraform || 0;
    if (m && !can(m, 'spend')) return 'Officers spend the treasury on terraforming.';
    if (layerOf(base) !== 'planet') return 'Expand to the Planet layer first.';
    if (terraforming.excluded.includes(base.world) && stage < terraforming.stages) return base.world === terraforming.result ? 'This world is already habitable.' : 'This world resists terraforming.';
    if (stage >= terraforming.stages) return 'Terraforming is complete.';
    if (base.project) return 'Another development project is under way.';
    if (!debug && !(base.buildings.atmos || base.world === 'Barren / Airless' && base.buildings.drill)) return base.world === 'Barren / Airless' ? 'Build a Deep drill to outgas an atmosphere first.' : 'Build an Atmosphere processor first.';
    if (!debug && !canAfford(base, terraforming.cost)) return 'The treasury needs ' + materials(terraforming.cost) + '.';
    return '';
  }
  function advance(state, base, now) {
    if (!base) return false;
    base.id ??= 'clan-local';
    ensureClanV2(state, base, now);
    const raided = raids(base, now);
    const developed = projects(base, now);
    const stand = proxy(state, base, true);
    const Col = getColony();
    const v2Changed = Col ? Col.finishJobs(stand, now) : false;
    const mined = (!Col || !base.v2) ? extract(state, base, now) : false;
    const logChanged = L.advance(stand, now);
    base.resources = stand.resources;
    base.log = (stand.log || []).slice(0, 20);
    syncClanBuildingsFromV2(base);
    delete base.docked;
    return Boolean(logChanged || v2Changed || raided || developed || mined);
  }
  const materials = list => list.map((n, i) => n ? n + ' ' + F.resources[i].toLowerCase() : '').filter(Boolean).join(', ') || 'nothing';
  function snapshot(base) { return { resources: [...base.resources], stock: { ...base.stock }, factory: { ...(base.factoryStock || {}) } }; }
  function delta(before, base) {
    const items = {};
    for (const id of new Set([...Object.keys(before.stock), ...Object.keys(base.stock), ...Object.keys(before.factory), ...Object.keys(base.factoryStock || {})])) {
      const d = (base.stock[id] || 0) + (base.factoryStock?.[id] || 0) - (before.stock[id] || 0) - (before.factory[id] || 0);
      if (d) items[id] = d;
    }
    return { resources: base.resources.map((n, i) => n - before.resources[i]), items };
  }
  const changed = d => d.resources.some(Boolean) || Object.keys(d.items).length > 0;
  function foundQuote(state, clan, m, ctx = {}) {
    if (!clan) return 'Join a clan first.';
    if (!m?.leader) return 'Only the clan leader can found the clan base.';
    if (clan.base) return 'Your clan already has a clan base.';
    if ((ctx.members ?? clan.members ?? 0) < charter.members && !F.debugMode(state)) return 'A clan base needs at least ' + charter.members + ' members.';
    if (state.scoop || state.battle || state.interstice) return 'Finish the current flight action first.';
    if (!F.surveys(state).includes(state.location)) return 'Survey this system first.';
    if (neutral(state.seed, state.location)) return 'This starting system is neutral ground. Choose another system for the clan base.';
    if (!F.debugMode(state) && state.resources.some((n, i) => n < charter.cost[i])) return 'The charter needs ' + materials(charter.cost) + ' from your homebase stock.';
    return '';
  }

  // Helper: capture/restore active ship fields identically to logistics.js carriedShipFields.
  const carriedShipFields = ['powerRouting', 'systemFault', 'shipWatch', 'hull', 'drive', 'tank', 'weapon', 'cargoTier', 'fuel', 'cargo', 'layout', 'assembly', 'hullHP', 'passengerGroups', 'ammo', 'shipName', 'clanOrigin'];
  function snapshotPilotShip(state) {
    const id = state.activeShip || 'P-01';
    const existing = state.home?.ships?.find(item => item.id === id);
    const snap = { id, name: state.shipName || existing?.name || L.hulls[state.hull ?? 0]?.name || 'Ship' };
    for (const field of carriedShipFields) {
      if (state[field] !== undefined) snap[field] = structuredClone(state[field]);
    }
    return snap;
  }
  function applyShipToPilot(state, ship) {
    for (const field of carriedShipFields) {
      if (ship[field] === undefined) delete state[field];
      else state[field] = structuredClone(ship[field]);
    }
    state.activeShip = ship.id;
    state.shipName = ship.name || L.hulls[ship.hull ?? 0]?.name || 'Ship';
    state.cargo ??= {};
    L.migrateHold(state.cargo);
    state.passengerGroups ??= [];
    const fit = F.modules.sync(state);
    state.hullHP = Math.min(fit.hull, Math.max(1, state.hullHP ?? fit.hull));
  }

  // Commands. `ctx` is supplied by the server: member count, the new base id and system ownership checks.
  function act({ state, base, member: m, clan, command = {}, ctx = {}, now = Date.now() }) {
    const next = structuredClone(state);
    const yardBase = base ? structuredClone(base) : null;
    const fail = error => ({ error });
    const type = String(command.type || '');
    const ledger = [];
    const done = (message, action) => {
      if (yardBase) delete yardBase.docked;
      next.log = [{ text: message, kind: 'flight' }, ...(next.log || [])].slice(0, 60);
      return { state: next, base: yardBase, message, ledger: ledger.map(entry => ({ action: entry.action || action || type, delta: entry.delta })) };
    };
    const need = key => can(m, key) ? '' : 'Your clan role does not allow this (' + permissions[key].toLowerCase() + ').';

    if (type === 'clan-base-found') {
      const reason = foundQuote(next, { ...clan, base }, m, ctx);
      if (reason) return fail(reason);
      const Col = getColony();
      const planet = F.generateSystem(next.seed, F.recordAt(next.seed, next.location) || F.originFor(next)).planets.find(p => p.name === command.target && F.landableBody(p.type));
      if (!planet) return fail('Choose a landable planet in this system.');
      if (Col && !Col.isEligibleWorld(planet.type)) {
        return fail('Clan colonies require an eligible world: ' + Col.eligibleWorldNames().join(', ') + '.');
      }
      if (next.home?.system === next.location && next.home.planet === planet.name) return fail('Your homebase already occupies this planet.');
      const created = {
        id: ctx.baseId || 'clan-local', clanId: clan.id, clanName: clan.name, system: next.location, planet: planet.name, world: planet.type,
        plot: { ...charter.plot }, buildings: { ...charter.buildings }, stock: {}, factoryStock: {}, jobs: {}, serial: 1, routes: [], research: [], ships: [],
        colonies: [],
        clanFleet: [], deployedShips: {}, memberBerths: {}, contributions: {}, clanShipSerial: 0,
        resources: [...charter.treasury], shipParts: {}, log: [], founded: now, founder: m.pilot || '', posture: 'hold', nextRaidAt: now + raidTiming.grace,
      };
      if (Col) {
        ensureClanV2(next, created, now);
      } else {
        created.layout = Object.fromEntries(L.layout(proxy(next, created, true)).filter(a => !a.site).map(a => [a.id, [a.x, a.y]]));
      }
      delete created.docked;
      if (!F.debugMode(next)) next.resources = next.resources.map((n, i) => n - charter.cost[i]);
      ledger.push({ action: 'charter', delta: { resources: [...charter.treasury], items: {} } });
      const result = done('Founded the ' + clan.name + ' clan colony on ' + F.orbitalNameAt(next,next.location,planet.name) + ' (' + planet.type + '). All 12 Level-1 prefabs deployed under colony control.', 'charter');
      return { ...result, base: created };
    }
    if (!clan) return fail('Join a clan first.');
    if (!yardBase) return fail('Your clan has no clan base yet.');
    const here = landed(next, yardBase);
    const needLanded = () => here ? '' : 'Land at the clan base first.';
    const before = snapshot(yardBase);
    const record = action => { const d = delta(before, yardBase); if (changed(d)) ledger.push({ action, delta: d }); };

    switch (type) {
      case 'clan-base-land': {
        const reason = need('land') || (next.location !== yardBase.system ? 'Fly to the clan base system first.' : '') ||
          (next.scoop || next.battle || next.interstice ? 'Finish the current flight action first.' : '') || (here ? 'Already landed at the clan base.' : '');
        if (reason) return fail(reason);
        next.clanDocked = yardBase.id;
        if (next.home) next.home.docked = false;
        return done('Landed at the ' + clan.name + ' clan base on ' + F.orbitalNameAt(next,yardBase.system,yardBase.planet) + '.');
      }
      case 'clan-base-launch':
        if (!here) return fail('You are not landed at the clan base.');
        delete next.clanDocked;
        return done('Lifted off from ' + F.orbitalNameAt(next,yardBase.system,yardBase.planet) + '.');
      case 'clan-base-refuel': {
        const reason = need('land') || needLanded() || (next.fuel >= F.capacity(next) ? 'Fuel tank is full.' : '');
        if (reason) return fail(reason);
        next.fuel = F.capacity(next); next.fuelled = true;
        return done('Refueled at the clan base. Clan fuel is free for members.');
      }
      case 'clan-base-repair': {
        const reason = need('land') || needLanded();
        if (reason) return fail(reason);
        const max = F.modules.stats(next).hull, cost = Math.ceil((max - next.hullHP) / 4 * (clanPerk(yardBase, 'clan-berths') ? .75 : 1));
        if (cost <= 0) return fail('Hull is already repaired.');
        // Clan ships repair directly from the clan treasury if available; personal ships use pilot alloy.
        const useTreasury = next.clanOrigin?.baseId === yardBase.id && can(m, 'stores') && yardBase.resources[0] >= cost;
        if (useTreasury) {
          yardBase.resources[0] -= cost;
          next.hullHP = max;
          record('repair');
          return done('Repaired the clan vessel for ' + cost + ' treasury hull plates.');
        }
        if (next.resources[0] < cost) return fail('Repair requires ' + cost + ' hull plates from your homebase stock.');
        next.resources[0] -= cost; next.hullHP = max;
        return done('Repaired the hull at the clan base for ' + cost + ' hull plates.');
      }
      case 'clan-base-rearm': {
        const reason = need('land') || needLanded();
        if (reason) return fail(reason);
        const cost = L.rearmCost(next);
        if (cost <= 0) return fail('Magazines are already full.');
        const useTreasury = (next.clanOrigin?.baseId === yardBase.id || can(m, 'stores')) && yardBase.resources[0] >= cost;
        if (useTreasury) {
          yardBase.resources[0] -= cost;
          next.ammo = { ...(next.ammo ?? {}), ...F.modules.magazines(next) };
          record('rearm');
          return done('Restocked magazines from clan stores for ' + cost + ' hull plates.');
        }
        if (next.resources[0] < cost) return fail('Restocking requires ' + cost + ' hull plates.');
        next.resources[0] -= cost;
        next.ammo = { ...(next.ammo ?? {}), ...F.modules.magazines(next) };
        return done('Restocked ammunition for ' + cost + ' personal hull plates.');
      }
      case 'clan-base-unload': {
        const reason = need('donate') || needLanded();
        if (reason) return fail(reason);
        if (!L.unloadable(next)) return fail('No construction supplies or equipment to unload.');
        const share = pilotPerk(next, 'clan-engineer') ? 1.2 : 1;
        const supplies=L.components(next.cargo);
        const gained = supplies.map(n => Math.floor(n * share));
        yardBase.resources = yardBase.resources.map((n, i) => n + gained[i]);
        let partsAdded = 0;
        for (const id of Object.keys(L.items).filter(id => id !== 'parcel')) {
          if (next.cargo.items[id]) {
            yardBase.stock[id] = (yardBase.stock[id] || 0) + next.cargo.items[id];
            if (id === 'parts') partsAdded += next.cargo.items[id];
          }
        }
        recordContribution(yardBase, m.pilot, gained, partsAdded);
        const parcel = next.cargo.items.parcel;
        next.cargo.items=parcel?{parcel}:{};
        L.addCargo(next,supplies.map(n=>-n));
        record('unload');
        return done('Unloaded your cargo into the clan treasury.');
      }
      case 'clan-base-donate': {
        const reason = need('donate');
        if (reason) return fail(reason);
        const [index, amount] = String(command.target || '').split(':').map(Number);
        if (!Number.isInteger(index) || index < 0 || index > 2 || !Number.isInteger(amount) || amount < 1 || amount > 100000) return fail('Choose an amount to donate.');
        if (next.resources[index] < amount) return fail('Not enough ' + F.resources[index].toLowerCase() + ' in your homebase stock.');
        next.resources[index] -= amount;
        const bonus = pilotPerk(next, 'clan-engineer') ? Math.floor(amount * .2) : 0;
        yardBase.resources[index] += amount + bonus;
        const matDelta = [0, 0, 0];
        matDelta[index] = amount + bonus;
        recordContribution(yardBase, m.pilot, matDelta, 0);
        record('donate');
        return done('Donated ' + amount + ' ' + F.resources[index].toLowerCase() + ' to the clan treasury' + (bonus ? ' (+' + bonus + ' Clan engineer)' : '') + '.');
      }
      case 'clan-base-load': {
        const reason = need('stores') || needLanded();
        if (reason) return fail(reason);
        const id = command.target;
        const stand = proxy(next, yardBase, true);
        if (!Object.hasOwn(L.items, id) || id === 'parcel' || !L.availableItem(stand, id)) return fail('That item is not in clan stores.');
        if (!L.roomFor(next,'i'+id)) return fail('Insufficient free cargo spaces.');
        L.spendItem(stand, id);
        next.cargo.items[id] = (next.cargo.items[id] || 0) + 1;
        record('load');
        return done('Loaded ' + L.items[id].toLowerCase() + ' from clan stores.');
      }
      case 'clan-base-v2-build': case 'clan-base-v2-upgrade': case 'clan-base-v2-place': {
        const key = type === 'clan-base-v2-place' ? 'move' : 'build';
        const reason = need(key);
        if (reason) return fail(reason);
        const Col = getColony();
        if (!Col) return fail('Colony v2 rules unavailable.');
        ensureClanV2(next, yardBase, now);
        const stand = proxy(next, yardBase, true);
        const v2Type = type.replace('clan-', '');
        const res = Col.act(stand, { ...command, type: v2Type }, now);
        if (res.error) return fail(res.error);
        yardBase.resources = res.state.resources;
        yardBase.v2 = res.state.home.v2;
        yardBase.jobs = res.state.home.jobs;
        yardBase.buildings = res.state.home.buildings;
        yardBase.layout = res.state.home.layout;
        yardBase.plot = res.state.home.plot;
        syncClanBuildingsFromV2(yardBase);
        record(v2Type === 'base-v2-place' ? 'place' : 'build');
        return done(res.message);
      }
      case 'clan-base-build': case 'clan-base-place': case 'clan-base-produce': case 'clan-base-store': {
        const key = { 'clan-base-build': 'build', 'clan-base-place': 'move', 'clan-base-produce': 'produce', 'clan-base-store': 'produce' }[type];
        const reason = need(key);
        if (reason) return fail(reason);
        const Col = getColony();
        if (Col && (type === 'clan-base-build' || type === 'clan-base-place')) {
          ensureClanV2(next, yardBase, now);
          const stand = proxy(next, yardBase, true);
          let mappedCmd;
          if (type === 'clan-base-place') {
            mappedCmd = { ...command, type: 'base-v2-place' };
          } else if (Col.expansionIds(stand).includes(command.target) && !Col.isBuilt(stand, command.target)) {
            // Auto-find an open tile if x/y not supplied (e.g. demo seeder)
            let x = command.x, y = command.y;
            if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) {
              const [fw, fh] = Col.footprintOf(command.target);
              outer: for (let py = 0; py <= yardBase.v2.plot.rows - fh; py++) {
                for (let px = 0; px <= yardBase.v2.plot.cols - fw; px++) {
                  if (!Col.canPlace(stand, command.target, px, py)) { x = px; y = py; break outer; }
                }
              }
            }
            mappedCmd = { ...command, type: 'base-v2-build', x, y };
          } else {
            mappedCmd = { ...command, type: 'base-v2-upgrade' };
          }
          const res = Col.act(stand, mappedCmd, now);
          if (res.error) return fail(res.error);
          yardBase.resources = res.state.resources;
          yardBase.v2 = res.state.home.v2;
          yardBase.jobs = res.state.home.jobs;
          yardBase.buildings = res.state.home.buildings;
          yardBase.layout = res.state.home.layout;
          yardBase.plot = res.state.home.plot;
          syncClanBuildingsFromV2(yardBase);
          record(type.replace('clan-base-', ''));
          return done(res.message);
        }
        const stand = proxy(next, yardBase, true);
        const result = L.handle(stand, { ...command, type: type.replace('clan-', '') }, now);
        if (result.error) return fail(result.error);
        yardBase.resources = stand.resources;
        record(type.replace('clan-base-', ''));
        return done(result.message.replace('homebase', 'clan base'));
      }
      case 'clan-base-refit': case 'clan-base-paint': {
        const reason = need('refit') || needLanded();
        if (reason) return fail(reason);
        const stand = proxy(next, yardBase, true);
        const result = L.handle(stand, { ...command, type: type.replace('clan-', '') }, now);
        if (result.error) return fail(result.error);
        for (const key of ['assembly', 'hullHP']) if (stand[key] !== undefined) next[key] = stand[key];
        if (!stand.assembly) delete next.assembly;
        yardBase.resources = stand.resources;
        record(type.replace('clan-base-', ''));
        return done(result.message + ' Paid from the clan treasury.');
      }

      // ---------- Capital Drydock (Large Ship Builder) commands ----------
      case 'clan-base-keel': {
        const tier = Number(command.tier);
        const reason = keelQuote(next, yardBase, tier, m);
        if (reason) return fail(reason);
        const spec = capitalSpec(tier);
        const defaultName = clan.name.slice(0, 12) + ' ' + spec.name;
        const shipName = sanitizeShipName(command.name, defaultName);
        if (!shipName) return fail('Enter a 2–32 character ship name using letters, numbers, spaces, apostrophes, periods, or hyphens.');
        const project = {
          id: 'keel-' + now,
          hull: tier,
          name: shipName,
          phase: 'funding',
          cost: [...spec.cost],
          partsNeed: spec.parts,
          funded: [0, 0, 0],
          partsFunded: 0,
          contributors: {},
          startedBy: m.pilot || '',
          createdAt: now,
        };
        if (F.debugMode(next)) {
          project.funded = [...spec.cost];
          project.partsFunded = spec.parts;
          project.contributors[m.pilot || 'pilot'] = { resources: [...spec.cost], parts: spec.parts };
          const ship = finalizeDrydockShip(yardBase, project, now);
          ledger.push({ action: 'drydock-keel', delta: { resources: [0, 0, 0], items: {}, ship: ship.name } });
          return done('Debug drydock launched ' + ship.name + ' (' + spec.name + ') into the Clan Fleet.', 'drydock-keel');
        }
        yardBase.drydock = project;
        ledger.push({ action: 'drydock-keel', delta: { resources: [0, 0, 0], items: {}, ship: shipName } });
        return done('Laid down the keel for ' + shipName + ' (' + spec.name + '). Members can now fund the hull from cargo, personal stock, or the clan treasury.', 'drydock-keel');
      }
      case 'clan-base-fund': {
        const project = yardBase.drydock;
        if (!project) return fail('No capital hull is on the drydock slipway.');
        if (project.phase !== 'funding') return fail('This hull is already fully funded and under assembly.');
        const spec = capitalSpec(project.hull);
        const mode = String(command.target || '');
        const pilot = m.pilot || 'pilot';
        const prog = drydockProgress(project);
        let addedMat = [0, 0, 0];
        let addedParts = 0;

        if (mode === 'treasury') {
          const reason = need('spend');
          if (reason) return fail(reason);
          const stand = proxy(next, yardBase, true);
          for (let i = 0; i < 3; i++) {
            const take = Math.min(prog.remaining[i], Math.floor(yardBase.resources[i] || 0));
            if (take > 0) {
              yardBase.resources[i] -= take;
              project.funded[i] += take;
              addedMat[i] = take;
            }
          }
          const availParts = L.availableItem(stand, 'parts');
          const takeParts = Math.min(prog.partsRemaining, availParts);
          if (takeParts > 0) {
            L.spendItem(stand, 'parts', takeParts);
            project.partsFunded += takeParts;
            addedParts = takeParts;
          }
          if (!addedMat.some(Boolean) && !addedParts) return fail('Clan treasury and depot have no matching materials or ship components to allocate.');
        } else if (mode === 'cargo') {
          const reason = need('donate') || needLanded();
          if (reason) return fail(reason);
          const share = pilotPerk(next, 'clan-engineer') ? 1.2 : 1;
          for (let i = 0; i < 3; i++) {
            const have = Math.floor(L.components(next.cargo)[i] || 0);
            if (!have || prog.remaining[i] <= 0) continue;
            // Spend just enough cargo to fill remaining need (respecting Clan Engineer +20% bonus).
            const rawNeed = Math.min(have, Math.ceil(prog.remaining[i] / share));
            const credit = Math.min(prog.remaining[i], Math.floor(rawNeed * share));
            if (credit > 0) {
              L.adjustGood(next.cargo,i,-rawNeed);
              project.funded[i] += credit;
              addedMat[i] = credit;
            }
          }
          const haveParts = next.cargo?.items?.parts || 0;
          const takeParts = Math.min(prog.partsRemaining, haveParts);
          if (takeParts > 0) {
            next.cargo.items.parts -= takeParts;
            if (!next.cargo.items.parts) delete next.cargo.items.parts;
            project.partsFunded += takeParts;
            addedParts = takeParts;
          }
          if (!addedMat.some(Boolean) && !addedParts) return fail('No needed materials or ship components in your cargo hold.');
        } else if (mode.startsWith('stock:')) {
          const reason = need('donate');
          if (reason) return fail(reason);
          const parts = mode.split(':');
          const share = pilotPerk(next, 'clan-engineer') ? 1.2 : 1;
          if (parts[1] === 'all') {
            for (let i = 0; i < 3; i++) {
              const have = Math.floor(next.resources[i] || 0);
              if (!have || prog.remaining[i] <= 0) continue;
              const rawNeed = Math.min(have, Math.ceil(prog.remaining[i] / share));
              const credit = Math.min(prog.remaining[i], Math.floor(rawNeed * share));
              if (credit > 0) {
                next.resources[i] -= rawNeed;
                project.funded[i] += credit;
                addedMat[i] = credit;
              }
            }
            if (!addedMat.some(Boolean)) return fail('No matching materials in your personal homebase stock.');
          } else {
            const idx = Number(parts[1]), amt = Number(parts[2]);
            if (!Number.isInteger(idx) || idx < 0 || idx > 2 || !Number.isInteger(amt) || amt < 1 || amt > 100000) return fail('Choose a valid resource and amount.');
            if (prog.remaining[idx] <= 0) return fail(F.resources[idx] + ' requirement is already fulfilled.');
            if ((next.resources[idx] || 0) < amt) return fail('Not enough ' + F.resources[idx].toLowerCase() + ' in your homebase stock.');
            const rawSpend = Math.min(amt, Math.ceil(prog.remaining[idx] / share));
            const credit = Math.min(prog.remaining[idx], Math.floor(rawSpend * share));
            if (credit <= 0) return fail('Nothing left to fund for ' + F.resources[idx].toLowerCase() + '.');
            next.resources[idx] -= rawSpend;
            project.funded[idx] += credit;
            addedMat[idx] = credit;
          }
        } else if (mode === 'debug-instant') {
          if (!F.debugMode(next)) return fail('Debug mode only.');
          addedMat = [...prog.remaining];
          addedParts = prog.partsRemaining;
          project.funded = [...project.cost];
          project.partsFunded = project.partsNeed;
        } else {
          return fail('Choose a funding source.');
        }

        project.contributors ??= {};
        const prevC = project.contributors[pilot] || { resources: [0, 0, 0], parts: 0 };
        project.contributors[pilot] = {
          resources: prevC.resources.map((v, i) => v + addedMat[i]),
          parts: prevC.parts + addedParts,
        };
        if (mode !== 'treasury' && mode !== 'debug-instant') {
          recordContribution(yardBase, pilot, addedMat, addedParts);
        }
        ledger.push({
          action: 'drydock-fund',
          delta: {
            resources: mode === 'treasury' ? addedMat.map(n => -n) : addedMat,
            items: addedParts ? { parts: mode === 'treasury' ? -addedParts : addedParts } : {},
          },
        });

        const afterProg = drydockProgress(project);
        if (afterProg.ready) {
          if (F.debugMode(next)) {
            const ship = finalizeDrydockShip(yardBase, project, now);
            return done('Hull funded & launched: ' + ship.name + ' (' + spec.name + ') is ready in the Clan Fleet.', 'drydock-fund');
          }
          const stand = proxy(next, yardBase, true);
          const duration = L.jobDuration(stand, 'shipyard', spec.time);
          project.phase = 'building';
          project.startedAt = now;
          project.endsAt = now + duration;
          return done('Hull funding complete! Capital Drydock began assembly of ' + project.name + ' (' + Math.ceil(duration / 60000) + ' min).', 'drydock-fund');
        }
        const summary = [materials(addedMat), addedParts ? addedParts + ' ship ' + (addedParts === 1 ? 'component' : 'components') : ''].filter(s => s && s !== 'nothing').join(' · ');
        return done('Allocated ' + summary + ' to ' + project.name + ' (' + Math.round(afterProg.fundingPct * 100) + '% funded).', 'drydock-fund');
      }
      case 'clan-base-keel-cancel': {
        const reason = need('spend');
        if (reason) return fail(reason);
        const project = yardBase.drydock;
        if (!project) return fail('No hull is on the drydock slipway.');
        if (project.phase !== 'funding') return fail('Hull assembly has already started and cannot be scrapped.');
        yardBase.resources = yardBase.resources.map((n, i) => n + (project.funded?.[i] || 0));
        if (project.partsFunded > 0) {
          yardBase.stock.parts = (yardBase.stock.parts || 0) + project.partsFunded;
        }
        const name = project.name;
        delete yardBase.drydock;
        record('drydock-cancel');
        return done('Cancelled ' + name + ' drydock order. All funded materials and components were returned to the clan treasury.');
      }
      case 'clan-base-commission': {
        const reason = need('shipyard') || needLanded();
        if (reason) return fail(reason);
        if (next.scoop || next.battle || next.interstice) return fail('Finish the current flight action first.');
        if (next.clanOrigin) return fail('Return your current clan vessel to berth before commissioning another.');
        if (L.hasCargo(next) || Object.keys(next.cargo?.goods || {}).length) return fail('Unload your current ship’s cargo before switching into a clan vessel.');
        if (next.passengerGroups?.length) return fail('Drop off your passengers before switching into a clan vessel.');
        const fleet = yardBase.clanFleet || [];
        const idx = fleet.findIndex(item => item.id === command.target);
        if (idx < 0) return fail('That clan vessel is not currently berthed here.');
        const ship = fleet[idx];
        const pilot = m.pilot || 'pilot';
        // Park the pilot's current personal ship cleanly so it can never be lost.
        const outgoing = snapshotPilotShip(next);
        if (next.home?.ships) {
          const curIdx = next.home.ships.findIndex(item => item.id === outgoing.id);
          if (curIdx >= 0) next.home.ships[curIdx] = outgoing;
          else next.home.ships.push(outgoing);
        }
        yardBase.memberBerths ??= {};
        yardBase.memberBerths[pilot] = outgoing;
        // Remove from clan fleet and mark deployed.
        fleet.splice(idx, 1);
        yardBase.clanFleet = fleet;
        yardBase.deployedShips ??= {};
        yardBase.deployedShips[ship.id] = {
          id: ship.id,
          name: ship.name,
          hull: ship.hull,
          pilot,
          since: now,
          builtAt: ship.builtAt || now,
          builtBy: ship.builtBy || '',
          contributors: ship.contributors || {},
        };
        const commissioned = {
          ...ship,
          clanOrigin: { baseId: yardBase.id, clanId: clan.id, shipId: ship.id, returnShipId: outgoing.id },
        };
        applyShipToPilot(next, commissioned);
        ledger.push({ action: 'ship-commission', delta: { resources: [0, 0, 0], items: {}, ship: ship.name } });
        return done('Commissioned ' + ship.name + ' (' + (L.hulls[ship.hull]?.name || 'Vessel') + '). You now hold the helm.', 'ship-commission');
      }
      case 'clan-base-return-ship': {
        const reason = need('land') || needLanded();
        if (reason) return fail(reason);
        if (!next.clanOrigin || next.clanOrigin.baseId !== yardBase.id) return fail('You are not piloting a ship from this clan base.');
        if (L.hasCargo(next) || Object.keys(next.cargo?.goods || {}).length) return fail('Unload all cargo before returning the clan vessel to berth.');
        if (next.passengerGroups?.length) return fail('Disembark passengers before returning the clan vessel to berth.');
        const pilot = m.pilot || 'pilot';
        const origin = next.clanOrigin;
        const deployedMeta = yardBase.deployedShips?.[origin.shipId] || {};
        const returning = snapshotPilotShip(next);
        delete returning.clanOrigin;
        delete returning.cargo;
        returning.id = origin.shipId;
        returning.clanShip = true;
        returning.builtAt = deployedMeta.builtAt || now;
        returning.builtBy = deployedMeta.builtBy || '';
        returning.contributors = deployedMeta.contributors || {};

        yardBase.clanFleet = [...(yardBase.clanFleet || []), returning];
        if (yardBase.deployedShips) delete yardBase.deployedShips[origin.shipId];

        // Restore pilot's original personal ship from their homebase roster or clan member berth.
        const savedPersonal = (origin.returnShipId && next.home?.ships?.find(item => item.id === origin.returnShipId))
          || yardBase.memberBerths?.[pilot]
          || next.home?.ships?.[0]
          || createClanShipRecord('P-01', 0, 'Pathfinder');
        if (yardBase.memberBerths) delete yardBase.memberBerths[pilot];
        delete savedPersonal.clanOrigin;
        delete savedPersonal.clanShip;
        applyShipToPilot(next, savedPersonal);
        ledger.push({ action: 'ship-return', delta: { resources: [0, 0, 0], items: {}, ship: returning.name } });
        return done('Returned ' + returning.name + ' to the Clan Fleet berth and re-boarded ' + savedPersonal.name + '.', 'ship-return');
      }
      case 'clan-base-flagship': {
        const reason = need('shipyard');
        if (reason) return fail(reason);
        const ship = (yardBase.clanFleet || []).find(item => item.id === command.target)
          || yardBase.deployedShips?.[command.target];
        if (!ship) return fail('Choose a vessel in the Clan Fleet.');
        yardBase.flagshipId = ship.id;
        return done('Designated ' + ship.name + ' as the clan flagship.');
      }
      case 'clan-base-rename-ship': {
        const reason = need('shipyard');
        if (reason) return fail(reason);
        const ship = (yardBase.clanFleet || []).find(item => item.id === command.target);
        if (!ship) return fail('Only berthed clan ships can be renamed.');
        const clean = sanitizeShipName(command.name, '');
        if (!clean) return fail('Enter a 2–32 character ship name using letters, numbers, spaces, apostrophes, periods, or hyphens.');
        const oldName = ship.name;
        ship.name = clean;
        return done('Renamed ' + oldName + ' to ' + clean + '.');
      }

      case 'clan-base-expand': {
        const reason = expandQuote(yardBase, m, F.debugMode(next));
        if (reason) return fail(reason);
        const plan = expansion.planet;
        if (!F.debugMode(next)) yardBase.resources = yardBase.resources.map((n, i) => n - plan.cost[i]);
        if (F.debugMode(next)) {
          yardBase.layer = 'planet';
          ensureClanV2(next, yardBase, now);
          if (yardBase.v2) {
            yardBase.v2.population = Math.max(yardBase.v2.population || 40, 380);
            const Col = getColony();
            if (Col) {
              const stand = proxy(next, yardBase, true);
              Col.advance(stand, now);
            }
            syncClanBuildingsFromV2(yardBase);
          } else {
            yardBase.plot = { ...layers.planet.plot };
          }
          yardBase.yieldAt = now;
          record('expand');
          return done('Expanded the clan colony to Planet scale. Carrier assembly is now unlocked.');
        }
        yardBase.project = { kind: 'expand', target: 'planet', startedAt: now, endsAt: now + plan.time };
        record('expand');
        return done('Expansion to Planet scale started. It completes in ' + plan.time / HOUR + ' hours.');
      }
      case 'clan-base-terraform': {
        const reason = need('spend');
        if (reason) return fail(reason);
        const Col = getColony();
        if (Col) {
          ensureClanV2(next, yardBase, now);
          const stand = proxy(next, yardBase, true);
          const res = Col.act(stand, { type: 'base-v2-terraform' }, now);
          if (res.error) return fail(res.error.replace('homebase stock', 'clan treasury'));
          yardBase.resources = res.state.resources;
          yardBase.v2 = res.state.home.v2;
          yardBase.world = res.state.home.world;
          if (res.state.fuel !== undefined) next.fuel = res.state.fuel;
          syncClanBuildingsFromV2(yardBase);
          record('terraform');
          return done(res.message);
        }
        const legReason = terraformQuote(yardBase, m, F.debugMode(next));
        if (legReason) return fail(legReason);
        const stage = (yardBase.terraform || 0) + 1;
        if (!F.debugMode(next)) yardBase.resources = yardBase.resources.map((n, i) => n - terraforming.cost[i]);
        if (F.debugMode(next)) {
          yardBase.terraform = stage;
          if (stage >= terraforming.stages) { yardBase.originalWorld = yardBase.world; yardBase.world = terraforming.result; }
          record('terraform');
          return done('Completed terraforming stage ' + stage + ' of ' + terraforming.stages + '.');
        }
        yardBase.project = { kind: 'terraform', stage, startedAt: now, endsAt: now + terraforming.time };
        record('terraform');
        return done('Terraforming stage ' + stage + ' of ' + terraforming.stages + ' started.');
      }
      case 'clan-base-colonize': {
        const reason = need('spend');
        if (reason) return fail(reason);
        const Col = getColony();
        if (!Col) return fail('Colony v2 rules unavailable.');
        ensureClanV2(next, yardBase, now);
        const stand = proxy(next, yardBase, true);
        const res = Col.act(stand, { type: 'base-v2-colonize', target: command.target, site: command.site }, now);
        if (res.error) return fail(res.error);
        yardBase.planet = res.state.home.planet;
        yardBase.world = res.state.home.world;
        yardBase.site = res.state.home.site;
        yardBase.v2 = res.state.home.v2;
        yardBase.colonies = res.state.home.colonies;
        yardBase.buildings = res.state.home.buildings;
        yardBase.layout = res.state.home.layout;
        yardBase.plot = res.state.home.plot;
        yardBase.jobs = res.state.home.jobs;
        syncClanBuildingsFromV2(yardBase);
        ledger.push({ action: 'colonize', delta: { resources: [0, 0, 0], items: {}, ship: yardBase.planet } });
        return done('Clan colonized ' + F.orbitalNameAt(next,yardBase.system,yardBase.planet) + ' (' + yardBase.world + ') with 12 Level-1 prefabs.', 'colonize');
      }
      case 'clan-base-switch': {
        const Col = getColony();
        if (!Col) return fail('Colony v2 rules unavailable.');
        ensureClanV2(next, yardBase, now);
        const stand = proxy(next, yardBase, true);
        const res = Col.act(stand, { type: 'base-v2-switch', target: command.target }, now);
        if (res.error) return fail(res.error);
        yardBase.planet = res.state.home.planet;
        yardBase.world = res.state.home.world;
        yardBase.site = res.state.home.site;
        yardBase.v2 = res.state.home.v2;
        yardBase.colonies = res.state.home.colonies;
        yardBase.buildings = res.state.home.buildings;
        yardBase.layout = res.state.home.layout;
        yardBase.plot = res.state.home.plot;
        syncClanBuildingsFromV2(yardBase);
        return done('Switched clan colony command to ' + F.orbitalNameAt(next,yardBase.system,yardBase.planet) + '.');
      }
      case 'clan-base-dyson-fund': {
        const dyson = ensureDyson(yardBase);
        const prog = dysonProgress(yardBase);
        if (prog.complete) return fail('The Stellar Dyson Sphere is already complete in this system.');
        const mode = String(command.target || '');
        const pilot = m.pilot || 'pilot';
        const stand = proxy(next, yardBase, true);
        let addedMat = [0, 0, 0];
        let addedParts = 0;

        if (mode === 'treasury') {
          const reason = need('spend');
          if (reason) return fail(reason);
          for (let i = 0; i < 3; i++) {
            const take = Math.min(prog.remaining[i], Math.floor(yardBase.resources[i] || 0));
            if (take > 0) {
              yardBase.resources[i] -= take;
              dyson.funded[i] += take;
              addedMat[i] = take;
            }
          }
          const availParts = L.availableItem(stand, 'parts');
          const takeParts = Math.min(prog.partsRemaining, availParts);
          if (takeParts > 0) {
            L.spendItem(stand, 'parts', takeParts);
            dyson.partsFunded += takeParts;
            addedParts = takeParts;
          }
          if (!addedMat.some(Boolean) && !addedParts) return fail('Clan treasury and vault have no matching materials or ship parts for the Dyson Sphere.');
        } else if (mode === 'cargo') {
          const reason = need('donate') || needLanded();
          if (reason) return fail(reason);
          const share = pilotPerk(next, 'clan-engineer') ? 1.2 : 1;
          for (let i = 0; i < 3; i++) {
            const have = Math.floor(L.components(next.cargo)[i] || 0);
            if (!have || prog.remaining[i] <= 0) continue;
            const rawNeed = Math.min(have, Math.ceil(prog.remaining[i] / share));
            const credit = Math.min(prog.remaining[i], Math.floor(rawNeed * share));
            if (credit > 0) {
              L.adjustGood(next.cargo,i,-rawNeed);
              dyson.funded[i] += credit;
              addedMat[i] = credit;
            }
          }
          const haveParts = next.cargo?.items?.parts || 0;
          const takeParts = Math.min(prog.partsRemaining, haveParts);
          if (takeParts > 0) {
            next.cargo.items.parts -= takeParts;
            if (!next.cargo.items.parts) delete next.cargo.items.parts;
            dyson.partsFunded += takeParts;
            addedParts = takeParts;
          }
          if (!addedMat.some(Boolean) && !addedParts) return fail('No needed Dyson Sphere materials or parts in your cargo hold.');
        } else if (mode === 'stock:all') {
          const reason = need('donate');
          if (reason) return fail(reason);
          const share = pilotPerk(next, 'clan-engineer') ? 1.2 : 1;
          for (let i = 0; i < 3; i++) {
            const have = Math.floor(next.resources?.[i] || 0);
            if (!have || prog.remaining[i] <= 0) continue;
            const rawNeed = Math.min(have, Math.ceil(prog.remaining[i] / share));
            const credit = Math.min(prog.remaining[i], Math.floor(rawNeed * share));
            if (credit > 0) {
              next.resources[i] -= rawNeed;
              dyson.funded[i] += credit;
              addedMat[i] = credit;
            }
          }
          if (!addedMat.some(Boolean)) return fail('No matching materials in your personal homebase stock.');
        } else if (mode === 'debug-instant') {
          if (!F.debugMode(next)) return fail('Debug mode only.');
          addedMat = [...prog.remaining];
          addedParts = prog.partsRemaining;
          dyson.funded = [...prog.next.cost];
          dyson.partsFunded = prog.next.parts;
        } else {
          return fail('Choose a funding source for the Dyson Sphere.');
        }

        const prevC = dyson.contributors[pilot] || { resources: [0, 0, 0], parts: 0 };
        dyson.contributors[pilot] = {
          resources: prevC.resources.map((v, i) => v + addedMat[i]),
          parts: prevC.parts + addedParts,
        };
        if (mode !== 'treasury' && mode !== 'debug-instant') {
          recordContribution(yardBase, pilot, addedMat, addedParts);
        }
        ledger.push({
          action: 'dyson-fund',
          delta: {
            resources: mode === 'treasury' ? addedMat.map(n => -n) : addedMat,
            items: addedParts ? { parts: mode === 'treasury' ? -addedParts : addedParts } : {},
          },
        });

        const after = dysonProgress(yardBase);
        if (after.remaining.every(v => v <= 0) && after.partsRemaining <= 0) {
          const completedTitle = prog.next.title;
          dyson.stage += 1;
          dyson.funded = [0, 0, 0];
          dyson.partsFunded = 0;
          if (dyson.stage >= DYSON_STAGES.length) dyson.completedAt = now;
          yardBase.log = [{ text: 'Stellar Dyson Sphere completed Stage ' + dyson.stage + ': ' + completedTitle + '.', kind: 'flight' }, ...(yardBase.log || [])].slice(0, 20);
          return done('Dyson Sphere Stage ' + dyson.stage + ' complete: ' + completedTitle + '!', 'dyson-fund');
        }
        const summary = [materials(addedMat), addedParts ? addedParts + ' parts' : ''].filter(s => s && s !== 'nothing').join(' · ');
        return done('Allocated ' + summary + ' to Dyson Sphere Stage ' + (dyson.stage + 1) + ' (' + Math.round(after.pct * 100) + '%).', 'dyson-fund');
      }
      case 'clan-base-posture': {
        const reason = need('command') || (postures[command.target] ? '' : 'Choose a defense posture.');
        if (reason) return fail(reason);
        yardBase.posture = command.target;
        return done('Defense posture set to ' + postures[command.target].name.toLowerCase() + '.');
      }
      case 'clan-base-sortie': {
        const raid = yardBase.raid, pilot = m.pilot || 'pilot';
        const reason = need('defend') || (!raid ? 'No raid is incoming.' : '') || (next.location !== yardBase.system ? 'Fly to the clan base system to defend it.' : '') ||
          (next.weapon === null ? 'Install a weapon before flying a sortie.' : '') || (next.scoop || next.battle || next.interstice ? 'Finish the current flight action first.' : '') ||
          ((raid.sorties?.[pilot] || 0) >= sortieLimit(yardBase) + (pilotPerk(next, 'warlord') ? 1 : 0) ? 'You have flown every sortie allowed for this raid.' : '');
        if (reason) return fail(reason);
        raid.sorties = { ...(raid.sorties || {}), [pilot]: (raid.sorties?.[pilot] || 0) + 1 };
        delete next.clanDocked;
        if (next.home) next.home.docked = false;
        next.battle = { enemy: 'Pirate', hp: F.opponents.Pirate.hp, hull: next.hullHP, shield: F.modules.stats(next).shield, turn: 1, focused: false, raid: raid.id };
        return done('Launched a defense sortie against the Iron Reaver vanguard.');
      }
      case 'clan-base-raid-test': {
        const reason = (m.leader && F.debugMode(next) ? '' : 'Debug Mode and the clan leader only.') || (yardBase.raid ? 'A raid is already incoming.' : '');
        if (reason) return fail(reason);
        yardBase.nextRaidAt = now;
        raids(yardBase, now);
        yardBase.raid.arrivesAt = now + 180000;
        return done('Test raid announced. It arrives in 3 minutes.');
      }
      default: return fail('Unknown clan base command.');
    }
  }
  return {
    HANGAR_MAX_LEVEL, DYSON_STAGES, ensureDyson, dysonProgress, ensureClanV2, systemMastery,
    capitalHulls, capitalOrder, capitalSpec, fleetCapacity, fleetUsed,
    drydockProgress, keelQuote, garrisonDefense,
    sortieLimit, layers, expansion, terraforming, layerOf, planetYield, extract, projects,
    expandQuote, terraformQuote, postures, raidTiming, defense, raids, raidKill, droneCount,
    neutral, permissions, roles, charter, roleOf, roleName, effective, can, canManage,
    landed, proxy, advance, foundQuote, act, materials,
  };
});
