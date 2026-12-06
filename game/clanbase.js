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
  };
  const recruit = ['land', 'donate', 'defend'];
  const member = [...recruit, 'stores', 'refit', 'produce'];
  const officer = [...member, 'build', 'move', 'spend', 'routes', 'roles', 'invite'];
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
  function advance(state, base, now) {
    if (!base) return false;
    const stand = proxy(state, base, true);
    const changed = L.advance(stand, now);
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
        resources: [...charter.treasury], shipParts: {}, log: [], founded: now, founder: m.pilot || '' };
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
        next.fuel = F.capacity(next);
        return done('Refueled at the clan base. Clan fuel is free for members.');
      }
      case 'clan-base-repair': {
        const reason = need('land') || needLanded();
        if (reason) return fail(reason);
        const max = F.modules.stats(next).hull, cost = Math.ceil((max - next.hullHP) / 4);
        if (cost <= 0) return fail('Hull is already repaired.');
        if (next.resources[0] < cost) return fail('Repair requires ' + cost + ' alloy from your homebase stock.');
        next.resources[0] -= cost; next.hullHP = max;
        return done('Repaired the hull at the clan base for ' + cost + ' alloy.');
      }
      case 'clan-base-unload': {
        const reason = need('donate') || needLanded();
        if (reason) return fail(reason);
        if (!L.hasCargo(next)) return fail('Cargo hold is empty.');
        yardBase.resources = yardBase.resources.map((n, i) => n + next.cargo.materials[i]);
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
        yardBase.resources[index] += amount;
        record('donate');
        return done('Donated ' + amount + ' ' + F.resources[index].toLowerCase() + ' to the clan treasury.');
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
      default: return fail('Unknown clan base command.');
    }
  }
  return { neutral, permissions, roles, charter, roleOf, roleName, effective, can, canManage, landed, proxy, advance, foundQuote, act, materials };
});
