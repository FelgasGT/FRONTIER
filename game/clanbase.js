'use strict';
// Clan bases: roles, permissions, the shared treasury and landing services.
// Shared by the client (quotes and UI) and the server (authoritative rules). Facility construction and
// production reuse the homebase rules in logistics.js by running them against the clan base as the "home".
(function (factory) {
  if (typeof module === 'object') module.exports = factory;
  else globalThis.FrontierClan = factory(Frontier);
})(function (F) {
  const L = F.logistics;
  const permissions = {
    land: 'Land, refuel and repair',
    donate: 'Unload and donate',
    stores: 'Use clan stores',
    refit: 'Refit at the clan yard',
    produce: 'Queue production',
    defend: 'Fly base defense',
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
  const officer = [...member, 'build', 'move', 'spend', 'routes', 'roles', 'invite', 'command'];
  const roles = {
    recruit: { name: 'Recruit', rank: 1, perms: recruit },
    member: { name: 'Member', rank: 2, perms: member },
    officer: { name: 'Officer', rank: 3, perms: officer },
  };
  const charter = { cost: [160, 90, 10], members: 3, plot: { cols: 16, rows: 12 }, buildings: { dock: 1, power: 1, depot: 1 }, treasury: [40, 24, 0] };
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
  // ---------- Raids ----------
  // Iron Reaver raids are announced hours ahead and resolved lazily whenever the clan base is loaded.
  const HOUR = 3600000;
  const raidTiming = { grace: 24 * HOUR, warning: 4 * HOUR, cooldown: 20 * HOUR, spread: 10 * HOUR, sorties: 2 };
  const postures = {
    hold: { name: 'Hold', info: 'Turrets and shields only.' },
    intercept: { name: 'Intercept', info: 'Launch up to 3 patrol drones for +5 defense each. Half are lost if the raid is repelled, all if it breaks through.' },
    call: { name: 'Call to arms', info: 'Every raider a member shoots down in a defense sortie counts 8 defense instead of 5.' },
  };
  // Clan perks unlock with the clan level (computed by the server from the members' careers).
  const clanPerk = (base, id) => !!F.career?.clanHas(base, id);
  const pilotPerk = (state, id) => !!F.career?.has(state, id);
  const sortieLimit = base => raidTiming.sorties + (clanPerk(base, 'clan-wing') ? 1 : 0);
  const droneCount = base => (base.stock?.drone || 0) + (base.factoryStock?.drone || 0);
  function raidStrength(base, key) {
    const levels = Object.values(base.buildings).reduce((sum, n) => sum + n, 0);
    const wealth = base.resources[0] + base.resources[1] + base.resources[2] * 5;
    return Math.round((8 + levels * 2 + Math.floor(wealth / 50)) * (.8 + .4 * F.random(key)));
  }
  function defense(base) {
    const b = base.buildings, posture = postures[base.posture] ? base.posture : 'hold', raid = base.raid || {};
    const parts = { grid: (b.turrets || 0) * 10, shield: (b.shield || 0) * 5, drones: posture === 'intercept' ? Math.min(3, droneCount(base)) : 0, kills: raid.kills || 0 };
    parts.droneValue = parts.drones * 5;
    parts.killValue = parts.kills * (posture === 'call' ? 8 : 5);
    parts.veteranValue = (raid.veteran || 0) * 3;
    parts.total = parts.grid + parts.shield + parts.droneValue + parts.killValue + parts.veteranValue;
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
        for (const job of Object.values(base.jobs)) if (job.endsAt > raid.arrivesAt) job.endsAt += delay;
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
  // Expanding to the Planet layer grows the plot and unlocks extraction sites that feed the treasury every hour.
  const layers = { outpost: { name: 'Outpost', plot: { cols: 16, rows: 12 } }, planet: { name: 'Planet', plot: { cols: 24, rows: 18 } } };
  const expansion = { planet: { cost: [450, 260, 30], time: 6 * HOUR, needs: { turrets: 1 } } };
  const terraforming = { stages: 3, cost: [200, 140, 25], time: 8 * HOUR, bonus: .25, result: 'Earthlike world', excluded: ['Earthlike world', 'Anomalous / Ruin'] };
  const yieldRates = { rig: [6, 1, 0], drill: [0, 4, .3], atmos: [0, 2, .4] };
  const worldYield = {
    Rocky: [1, 1, 1], 'Iron world': [1.5, .7, 1], 'Barren / Airless': [1.2, .8, .6], Desert: [1, 1.1, .8], 'Ice world': [.6, 1.4, 1],
    'Ocean world': [.5, 1.2, 1], 'Volcanic / Magma': [1.3, .9, 1.4], 'Toxic / Greenhouse': [.8, 1.2, 1.3], 'Anomalous / Ruin': [.9, 1, 2],
    'Ammonia ocean world': [.5, 1.3, 1.1], 'Ammonia terrestrial world': [.8, 1.2, 1.1], 'Earthlike world': [1, 1, 1.2],
  };
  const layerOf = base => (base?.layer === 'planet' ? 'planet' : 'outpost');
  // Output per hour from every extraction site: level × rate × world mix × (1 + 10% per linked partner) × terraforming bonus.
  function planetYield(state, base) {
    const world = worldYield[base.world] || worldYield.Rocky, stand = { seed: state.seed, home: base }, boost = (1 + terraforming.bonus * (base.terraform || 0)) * (clanPerk(base, 'clan-extraction') ? 1.15 : 1);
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
    const job = base.project;
    if (!job || now < job.endsAt) return false;
    if (job.kind === 'expand') {
      base.layer = job.target;
      base.plot = { ...layers[job.target].plot };
      base.yieldAt = job.endsAt;
      base.log = [{ text: 'The clan base expanded to the ' + layers[job.target].name + ' layer.', kind: 'flight' }, ...(base.log || [])].slice(0, 20);
    } else if (job.kind === 'terraform') {
      base.terraform = job.stage;
      if (job.stage >= terraforming.stages) { base.originalWorld = base.world; base.world = terraforming.result; }
      base.log = [{ text: 'Terraforming stage ' + job.stage + ' of ' + terraforming.stages + ' complete.', kind: 'flight' }, ...(base.log || [])].slice(0, 20);
    }
    delete base.project;
    return true;
  }
  const canAfford = (base, cost) => cost.every((n, i) => base.resources[i] >= n);
  function expandQuote(base, m) {
    const next = expansion.planet;
    if (m && !can(m, 'spend')) return 'Officers spend the treasury on expansion.';
    if (layerOf(base) === 'planet') return 'The clan base already spans the planet.';
    if (base.project) return 'Another development project is under way.';
    if (!(base.buildings.turrets >= next.needs.turrets)) return 'Build a Defense grid first: a bigger base draws bigger raids.';
    if (!canAfford(base, next.cost)) return 'The treasury needs ' + materials(next.cost) + '.';
    return '';
  }
  function terraformQuote(base, m) {
    const stage = base.terraform || 0;
    if (m && !can(m, 'spend')) return 'Officers spend the treasury on terraforming.';
    if (layerOf(base) !== 'planet') return 'Expand to the Planet layer first.';
    if (terraforming.excluded.includes(base.world) && stage < terraforming.stages) return base.world === terraforming.result ? 'This world is already habitable.' : 'This world resists terraforming.';
    if (stage >= terraforming.stages) return 'Terraforming is complete.';
    if (base.project) return 'Another development project is under way.';
    if (!(base.buildings.atmos || base.world === 'Barren / Airless' && base.buildings.drill)) return base.world === 'Barren / Airless' ? 'Build a Deep drill to outgas an atmosphere first.' : 'Build an Atmosphere processor first.';
    if (!canAfford(base, terraforming.cost)) return 'The treasury needs ' + materials(terraforming.cost) + '.';
    return '';
  }
  function advance(state, base, now) {
    if (!base) return false;
    base.id ??= 'clan-local';
    const raided = raids(base, now);
    const developed = projects(base, now);
    const mined = extract(state, base, now);
    const stand = proxy(state, base, true);
    const changed = L.advance(stand, now) || raided || developed || mined;
    base.resources = stand.resources;
    base.log = (stand.log || []).slice(0, 20);
    delete base.docked;
    return changed;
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
    if (state.resources.some((n, i) => n < charter.cost[i])) return 'The charter needs ' + materials(charter.cost) + ' from your homebase stock.';
    return '';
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
      const planet = F.generateSystem(next.seed, F.recordAt(next.seed, next.location) || F.originFor(next)).planets.find(p => p.name === command.target && F.landableBody(p.type));
      if (!planet) return fail('Choose a landable planet in this system.');
      if (next.home?.system === next.location && next.home.planet === planet.name) return fail('Your homebase already occupies this planet.');
      const created = { id: ctx.baseId || 'clan-local', clanId: clan.id, clanName: clan.name, system: next.location, planet: planet.name, world: planet.type,
        plot: { ...charter.plot }, buildings: { ...charter.buildings }, stock: {}, factoryStock: {}, jobs: {}, serial: 1, routes: [], research: [], ships: [],
        resources: [...charter.treasury], shipParts: {}, log: [], founded: now, founder: m.pilot || '', posture: 'hold', nextRaidAt: now + raidTiming.grace };
      created.layout = Object.fromEntries(L.layout(proxy(next, created, true)).filter(a => !a.site).map(a => [a.id, [a.x, a.y]]));
      delete created.docked;
      next.resources = next.resources.map((n, i) => n - charter.cost[i]);
      ledger.push({ action: 'charter', delta: { resources: [...charter.treasury], items: {} } });
      const result = done('Founded the ' + clan.name + ' clan base on ' + planet.name + '. The system now belongs to the clan.', 'charter');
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
        return done('Landed at the ' + clan.name + ' clan base on ' + yardBase.planet + '.');
      }
      case 'clan-base-launch':
        if (!here) return fail('You are not landed at the clan base.');
        delete next.clanDocked;
        return done('Lifted off from ' + yardBase.planet + '.');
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
        if (next.resources[0] < cost) return fail('Repair requires ' + cost + ' alloy from your homebase stock.');
        next.resources[0] -= cost; next.hullHP = max;
        return done('Repaired the hull at the clan base for ' + cost + ' alloy.');
      }
      case 'clan-base-unload': {
        const reason = need('donate') || needLanded();
        if (reason) return fail(reason);
        if (!L.hasCargo(next)) return fail('Cargo hold is empty.');
        const share = pilotPerk(next, 'clan-engineer') ? 1.2 : 1;
        yardBase.resources = yardBase.resources.map((n, i) => n + Math.floor(next.cargo.materials[i] * share));
        for (const id of Object.keys(L.items).filter(id => id !== 'parcel')) if (next.cargo.items[id]) yardBase.stock[id] = (yardBase.stock[id] || 0) + next.cargo.items[id];
        const parcel = next.cargo.items.parcel;
        next.cargo = { materials: [0, 0, 0], items: parcel ? { parcel } : {}, ...(next.cargo.goods ? { goods: next.cargo.goods } : {}) };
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
        record('donate');
        return done('Donated ' + amount + ' ' + F.resources[index].toLowerCase() + ' to the clan treasury' + (bonus ? ' (+' + bonus + ' Clan engineer)' : '') + '.');
      }
      case 'clan-base-load': {
        const reason = need('stores') || needLanded();
        if (reason) return fail(reason);
        const id = command.target;
        const stand = proxy(next, yardBase, true);
        if (!Object.hasOwn(L.items, id) || id === 'parcel' || !L.availableItem(stand, id)) return fail('That item is not in clan stores.');
        if (L.occupied(next) + L.itemSpace[id] > L.spaces(next)) return fail('Insufficient free cargo spaces.');
        L.spendItem(stand, id);
        next.cargo.items[id] = (next.cargo.items[id] || 0) + 1;
        record('load');
        return done('Loaded ' + L.items[id].toLowerCase() + ' from clan stores.');
      }
      case 'clan-base-build': case 'clan-base-place': case 'clan-base-produce': case 'clan-base-store': {
        const key = { 'clan-base-build': 'build', 'clan-base-place': 'move', 'clan-base-produce': 'produce', 'clan-base-store': 'produce' }[type];
        const reason = need(key);
        if (reason) return fail(reason);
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
      case 'clan-base-expand': {
        const reason = expandQuote(yardBase, m);
        if (reason) return fail(reason);
        const plan = expansion.planet;
        yardBase.resources = yardBase.resources.map((n, i) => n - plan.cost[i]);
        yardBase.project = { kind: 'expand', target: 'planet', startedAt: now, endsAt: now + plan.time };
        record('expand');
        return done('Expansion to the Planet layer started. It completes in ' + plan.time / HOUR + ' hours.');
      }
      case 'clan-base-terraform': {
        const reason = terraformQuote(yardBase, m);
        if (reason) return fail(reason);
        const stage = (yardBase.terraform || 0) + 1;
        yardBase.resources = yardBase.resources.map((n, i) => n - terraforming.cost[i]);
        yardBase.project = { kind: 'terraform', stage, startedAt: now, endsAt: now + terraforming.time };
        record('terraform');
        return done('Terraforming stage ' + stage + ' of ' + terraforming.stages + ' started.');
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
  return { sortieLimit, layers, expansion, terraforming, layerOf, planetYield, extract, projects, expandQuote, terraformQuote, postures, raidTiming, defense, raids, raidKill, droneCount, neutral, permissions, roles, charter, roleOf, roleName, effective, can, canManage, landed, proxy, advance, foundQuote, act, materials };
});
