'use strict';
// Ship bay: the active ship in 3D with its sections, systems and module rows. Rendered by renderShip() in app.js.

const shipBay = { viewer: null, explode: false, camera: null };

function shipBayStatus() {
  if (state.battle) return ['alert', 'Engaged in combat'];
  if (state.scoop) return ['busy', 'Collecting fuel at ' + state.scoop.name];
  if (logistics.docked(state)) return ['home', 'Landed at ' + state.home.planet + ' · refuel and refit available'];
  if (state.clan?.base && FrontierClan.landed(state, state.clan.base)) return ['home', 'Landed at the ' + state.clan.name + ' clan base · free refuel'];
  if (state.portDock) return ['home', 'Docked at port'];
  if (state.home && state.location === state.home.system) return ['flight', 'In orbit over homebase'];
  return ['flight', 'In flight' + (state.home ? ' · homebase on remote command' : '')];
}
function shipBayRowName(index) {
  const M = F.modules, seg = M.assemblyOf(state).spine[index], P = M.shipParts;
  if (!seg) return 'Row ' + (index + 1);
  return [P.spine[seg.part]?.name, seg.radial !== 'none' ? P.radial[seg.radial]?.name : '', seg.hardpoint !== 'none' ? P.hardpoint[seg.hardpoint]?.name : ''].filter(Boolean).join(' · ');
}
function shipBayMeter(label, value, max, tone, note) {
  const pct = max ? Math.max(0, Math.min(100, value / max * 100)) : 0;
  return '<div class="bay-meter ' + tone + '"><div><span>' + label + '</span><strong>' + value + ' / ' + max + '</strong></div>' +
    '<div class="bay-bar" role="meter" aria-label="' + label + '" aria-valuemin="0" aria-valuemax="' + max + '" aria-valuenow="' + value + '"><i style="width:' + pct + '%"></i></div>' +
    (note ? '<small>' + note + '</small>' : '') + '</div>';
}
function shipBayHead(name, stats) {
  const M = F.modules, frame = logistics.hulls[state.hull ?? 0], paint = M.paintOf(state), [tone, text] = shipBayStatus();
  return '<header class="bay-head"><div><div class="eyebrow">' + frame.name + ' frame · ' + frame.role + '</div><h2>' + name +
    (paint.registry ? ' <span class="bay-registry">' + paint.registry + '</span>' : '') + '</h2></div>' +
    '<span class="bay-status ' + tone + '">' + text + '</span></header>';
}
function shipBayStats(stats) {
  const fuelNote = state.fuel < stats.fuel ? (logistics.docked(state) ? 'Refuel on the pad' : 'Refuel at homebase or a port') : 'Tank full';
  const hullNote = state.hullHP < stats.hull ? (logistics.docked(state) ? 'Repair on the pad' : 'Repair at homebase or a port') : 'Hull intact';
  const grid = [['Jump range', stats.range + ' ly'], ['Mass', (stats.mass ?? '–') + ' t'], ['Thrust', stats.thrust ?? '–'],
    ['Agility', stats.agility ?? '–'], ['Shield', stats.shield || 'None'], ['Item slots', logistics.occupied(state) + ' / ' + stats.slots],
    ['Route yield', (stats.efficiency ?? 1) + '×'], ['Seats', F.peopleAboard(state) + ' / ' + stats.people]];
  return '<div class="bay-meters">' + shipBayMeter('Hull', state.hullHP, stats.hull, state.hullHP < stats.hull * .4 ? 'bad' : 'hull', hullNote) +
    shipBayMeter('Fuel', state.fuel, stats.fuel, state.fuel < stats.fuel * .25 ? 'bad' : 'fuel', fuelNote) +
    shipBayMeter('Power', stats.draw, stats.supply, stats.draw > stats.supply ? 'bad' : 'power', stats.supply - stats.draw + ' spare') + '</div>' +
    '<dl class="bay-stats">' + grid.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
}
// Section list: bow, segments, engine, read from the bow forward like a spec sheet.
function shipBaySections() {
  const M = F.modules, a = M.assemblyOf(state), P = M.shipParts;
  const row = (label, part, detail) => '<li><span>' + label + '</span><b>' + part + '</b>' + (detail ? '<small>' + detail + '</small>' : '') + '</li>';
  return '<h3>Sections</h3><ol class="bay-sections">' + row('Bow', P.bow[a.bow]?.name || a.bow, P.bow[a.bow]?.info) +
    a.spine.map((seg, i) => row('Row ' + (i + 1), shipBayRowName(i), rowModules(i))).join('') +
    row('Engine', P.engine[a.engine]?.name || a.engine, P.engine[a.engine]?.info) + '</ol>';
}
// Weapon points mount on the ship's turret hardpoints (alternating), so name where each one sits.
function shipBayMount(point) {
  const a = F.modules.assemblyOf(state);
  const rows = a.spine.map((seg, i) => seg.hardpoint === 'turret' && i % 2 === point ? i + 1 : null).filter(Boolean);
  return rows.length ? 'Turret on row ' + rows.join(', ') : 'Internal mount';
}
function shipBayDamage(stats) {
  const hurt = stats.hull ? 1 - state.hullHP / stats.hull : 0;
  if (hurt < .05) return null;
  const sections = F.modules.assemblyOf(state).spine.flatMap((_, i) => ['spine:' + i, 'radial:' + i, 'hardpoint:' + i]).concat(['bow', 'engine']);
  return Object.fromEntries(sections.map(id => [id, hurt * .7]));
}
function mountShipBay(stats) {
  const canvas = $('ship-3d');
  if (!canvas || !globalThis.ShipMesh) return;
  const old = shipBay.viewer;
  if (old?.canvas !== canvas) {
    if (old) { shipBay.camera = { yaw: old.yaw, pitch: old.pitch, zoom: old.zoom }; old.destroy(); }
    shipBay.viewer = ShipMesh.viewer(canvas, { onPick: shipBayPick });
    if (shipBay.camera) Object.assign(shipBay.viewer, shipBay.camera);
    shipBay.viewer.explode = shipBay.viewer.explodeTarget = shipBay.explode ? 1 : 0;
  }
  const labels = Object.fromEntries(F.modules.assemblyOf(state).spine.map((_, i) => ['spine:' + i, 'Row ' + (i + 1)]));
  shipBay.viewer.set(F.modules.assemblyOf(state), F.modules.paintOf(state), { weapons: hangarWeapons(), labels, damage: shipBayDamage(stats) });
  shipBay.viewer.start();
}
// Clicking the model jumps the fitting panel to that part of the ship.
function shipBayPick(id) {
  if (!id) return;
  const [kind, index] = id.split(':');
  if (kind === 'hardpoint') {
    const seg = F.modules.assemblyOf(state).spine[Number(index)];
    if (seg?.hardpoint === 'turret') { fitPoint = Number(index) % 2; slot = 'weapon'; moving = null; renderShip(); return; }
  }
  if (kind === 'spine' || kind === 'radial' || kind === 'hardpoint') {
    fitCell = Number(index) * 4;
    const item = F.modules.layout(state).grid.find(m => F.modules.covered(m).includes(fitCell));
    if (item && moving === null) slot = item.kind;
    else if (!item && slot === 'weapon') slot = 'cargo';
    renderShip();
    document.querySelector('[data-action=fit-select][data-value="' + fitCell + '"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}
function shipBayAction(action) {
  if (action === 'ship-explode') {
    shipBay.explode = !shipBay.explode;
    shipBay.viewer?.setExplode(shipBay.explode);
    const toggle = document.querySelector('[data-action=ship-explode]');
    if (toggle) { toggle.textContent = shipBay.explode ? 'Assemble' : 'Exploded view'; toggle.setAttribute('aria-pressed', String(shipBay.explode)); }
    return;
  }
  if (action === 'ship-hangar') { baseView = 'hangar'; view = 'homebase'; render(); }
}
